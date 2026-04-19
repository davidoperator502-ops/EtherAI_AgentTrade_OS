import Redis from 'ioredis';

const REDIS_HOST = process.env.REDIS_HOST || '127.0.0.1';
const REDIS_PORT = parseInt(process.env.REDIS_PORT) || 6379;
// AI EXTERNAL DISABLED BY USER
const GROK_API_KEY = '';
const OPTIMIZATION_INTERVAL = parseInt(process.env.OPTIMIZATION_INTERVAL) || 28800000;

const CHANNELS = {
  OUTPUT: 'OPTIMIZATION_RESULT',
  STRATEGY_UPDATE: 'STRATEGY_UPDATE',
  TELEMETRY: 'OPTIMIZER_TELEMETRY'
};

const STREAMS = {
  OPTIMIZATIONS: 'optimizer:optimizations',
  BACKTESTS: 'optimizer:backtests'
};

const STATE_KEYS = {
  STRATEGIES: 'optimizer:strategies',
  PERFORMANCE: 'optimizer:performance',
  LAST_RUN: 'optimizer:last_run',
  GROK_SUGGESTIONS: 'optimizer:grok_suggestions'
};

const log = (message, data = null) => {
  const timestamp = new Date().toISOString();
  console.log(`[${timestamp}] [OPTIMIZER] ${message}`, data || '');
};

class OptimizerAgent {
  constructor(options = {}) {
    this.options = {
      interval: options.interval || OPTIMIZATION_INTERVAL,
      minTradesForOptimization: options.minTrades || 20,
      minSignalsForOptimization: options.minSignals || 50,
      useGrok: false, // AI disabled by user
      grokModel: options.grokModel || 'llama-3.3-70b-versatile',
      ...options
    };

    this.redis = null;
    this.publisher = null;

    this.lastOptimization = 0;
    this.optimizationHistory = [];
    this.currentStrategy = {
      name: 'default',
      params: {
        minHotScore: 50,
        maxPositionSize: 0.1,
        stopLossPercent: 2,
        takeProfitPercent: 5,
        riskPerTrade: 0.02
      }
    };

    this.isRunning = false;
    this.isInitialized = false;
  }

  async initialize() {
    try {
      log('Inicializando Optimizer Agent...');

      this.redis = new Redis({
        host: REDIS_HOST,
        port: REDIS_PORT,
        maxRetriesPerRequest: 3,
        retryStrategy: (times) => Math.min(times * 200, 2000),
        enableReadyCheck: true,
        lazyConnect: true,
        connectTimeout: 10000
      });

      this.publisher = this.redis.duplicate();

      await Promise.all([
        this.redis.connect(),
        this.publisher.connect()
      ]);

      await this.loadSavedState();
      this.isInitialized = true;

      log(`✅ Optimizer Agent inicializado (Grok: ${this.options.useGrok ? 'ON' : 'OFF'})`);
    } catch (error) {
      log('❌ Error:', error.message);
      throw error;
    }
  }

  async loadSavedState() {
    try {
      const lastRun = await this.redis.get(STATE_KEYS.LAST_RUN);
      if (lastRun) {
        this.lastOptimization = JSON.parse(lastRun).timestamp;
      }

      const strategy = await this.redis.get(STATE_KEYS.STRATEGIES);
      if (strategy) {
        this.currentStrategy = JSON.parse(strategy);
      }
    } catch (error) {
      log('Error cargando estado:', error.message);
    }
  }

  async gatherPerformanceData() {
    try {
      const [trades, signals, metrics] = await Promise.all([
        this.redis.lrange('trades:recent', 0, this.options.minTradesForOptimization - 1),
        this.redis.lrange('signals:recent', 0, this.options.minSignalsForOptimization - 1),
        this.redis.hgetall('metrics:daily')
      ]);

      const parsedTrades = trades.map(t => JSON.parse(t)).filter(Boolean);
      const parsedSignals = signals.map(s => JSON.parse(s)).filter(Boolean);

      return {
        trades: parsedTrades,
        signals: parsedSignals,
        metrics: metrics || {},
        timestamp: Date.now()
      };
    } catch (error) {
      log('Error recolectando datos:', error.message);
      return { trades: [], signals: [], metrics: {}, timestamp: Date.now() };
    }
  }

  calculatePerformanceStatistics(data) {
    const { trades, signals } = data;

    const winRate = trades.length > 0
      ? trades.filter(t => (t.profitPercent || 0) > 0).length / trades.length
      : 0;

    const avgProfit = trades.length > 0
      ? trades.reduce((sum, t) => sum + (t.profitPercent || 0), 0) / trades.length
      : 0;

    const totalVolume = trades.reduce((sum, t) => sum + (t.volume || 0), 0);
    
    const avgLatency = trades.length > 0
      ? trades.reduce((sum, t) => sum + (t.latencyMs || 0), 0) / trades.length
      : 0;

    const signalConfirmationRate = signals.length > 0
      ? signals.filter(s => s.confirmed).length / signals.length
      : 0;

    return {
      totalTrades: trades.length,
      totalSignals: signals.length,
      winRate: parseFloat((winRate * 100).toFixed(2)),
      avgProfit: parseFloat(avgProfit.toFixed(2)),
      totalVolume,
      avgLatencyMs: parseFloat(avgLatency.toFixed(0)),
      signalConfirmationRate: parseFloat((signalConfirmationRate * 100).toFixed(2))
    };
  }

  async runGrokOptimization(data) {
    if (!this.options.useGrok) {
      return this.runLocalOptimization(data);
    }

    const Groq = (await import('groq-sdk')).default;
    const groq = new Groq({ apiKey: GROK_API_KEY });

    const stats = this.calculatePerformanceStatistics(data);
    
    const prompt = `Eres un experto en trading algorítmico de alto rendimiento. Analiza los siguientes datos de rendimiento y sugiere mejoras para la estrategia.

MÉTRICAS ACTUALES:
- Total trades: ${stats.totalTrades}
- winRate: ${stats.winRate}%
- avgProfit: ${stats.avgProfit}%
- signalConfirmationRate: ${stats.signalConfirmationRate}%
- avgLatency: ${stats.avgLatencyMs}ms

ÚLTIMOS TRADES (últimos 10):
${JSON.stringify(data.trades.slice(-10).map(t => ({
  symbol: t.symbol,
  profit: t.profitPercent,
  side: t.side
})), null, 2)}

Parámetros actuales:
${JSON.stringify(this.currentStrategy.params, null, 2)}

Responde EXCLUSIVAMENTE con un objeto JSON válido (sin markdown, sin texto adicional) con esta estructura:
{
  "parameter_adjustments": {
    "minHotScore": <número 0-100>,
    "maxPositionSize": <número 0-1>,
    "stopLossPercent": <número 0-10>,
    "takeProfitPercent": <número 0-20>,
    "riskPerTrade": <número 0-0.1>
  },
  "new_conditions": {
    "preferred_regimes": [<array de regímenes>],
    "avoid_symbols": [<array de símbolos>],
    "min_correlation_for_entry": <número -1 a 1>
  },
  "symbol_recommendations": {
    "prioritize": [<array>],
    "avoid": [<array>]
  },
  "market_insights": "<texto breve>",
  "confidence": <número 0-1>
}`;

    try {
      const chat = await groq.chat.completions.create({
        model: this.options.grokModel,
        messages: [{ role: 'user', content: prompt }],
        temperature: 0.7,
        max_tokens: 2048
      });

      const response = chat.choices[0]?.message?.content;
      
      if (response) {
        const parsed = JSON.parse(response);
        log('✅ Respuesta de Grok recibida');
        return parsed;
      }
    } catch (error) {
      log('Error en Grok API:', error.message);
    }

    return this.runLocalOptimization(data);
  }

  runLocalOptimization(data) {
    const stats = this.calculatePerformanceStatistics(data);
    
    const adjustments = {};

    if (stats.winRate < 40) {
      adjustments.minHotScore = Math.min(70, this.currentStrategy.params.minHotScore + 5);
      adjustments.riskPerTrade = Math.max(0.01, this.currentStrategy.params.riskPerTrade * 0.8);
    } else if (stats.winRate > 60) {
      adjustments.minHotScore = Math.max(40, this.currentStrategy.params.minHotScore - 3);
      adjustments.riskPerTrade = Math.min(0.05, this.currentStrategy.params.riskPerTrade * 1.1);
    }

    if (stats.avgLatencyMs > 500) {
      adjustments.stopLossPercent = Math.max(1, this.currentStrategy.params.stopLossPercent * 0.9);
    }

    return {
      parameter_adjustments: adjustments,
      new_conditions: {
        preferred_regimes: stats.winRate > 50 ? ['TRENDING_UP'] : [],
        avoid_symbols: [],
        min_correlation_for_entry: 0
      },
      symbol_recommendations: { prioritize: [], avoid: [] },
      market_insights: `Auto-optimización basada en ${stats.totalTrades} trades. winRate: ${stats.winRate}%`,
      confidence: 0.6
    };
  }

  async runOptimization() {
    const startTime = Date.now();
    log('🔄 Iniciando ciclo de optimización...');

    const performanceData = await this.gatherPerformanceData();

    if (performanceData.trades.length < this.options.minTradesForOptimization) {
      log(`⚠️ Datos insuficientes (${performanceData.trades.length}/${this.options.minTradesForOptimization})`);
      return null;
    }

    const suggestions = await this.runGrokOptimization(performanceData);
    const stats = this.calculatePerformanceStatistics(performanceData);

    const result = {
      timestamp: Date.now(),
      processingTimeMs: Date.now() - startTime,
      performance: stats,
      suggestions,
      previousStrategy: { ...this.currentStrategy }
    };

    this.lastOptimization = result.timestamp;
    this.optimizationHistory.push(result);

    await this.saveOptimizationResult(result);
    await this.publish(CHANNELS.OUTPUT, result);

    if (suggestions?.parameter_adjustments) {
      this.applyParameterAdjustments(suggestions.parameter_adjustments);
    }

    log(`✅ Optimización completada en ${result.processingTimeMs}ms`);
    log(`   winRate: ${stats.winRate}%, trades: ${stats.totalTrades}, confianza: ${suggestions?.confidence?.toFixed(2) || 'N/A'}`);

    return result;
  }

  applyParameterAdjustments(adjustments) {
    const previousParams = { ...this.currentStrategy.params };
    
    this.currentStrategy.params = {
      ...this.currentStrategy.params,
      ...adjustments
    };

    this.currentStrategy.lastUpdate = Date.now();

    log('📊 Parámetros actualizados:', adjustments);

    this.emit('STRATEGY_UPDATED', {
      previous: previousParams,
      current: this.currentStrategy.params
    });
  }

  async saveOptimizationResult(result) {
    try {
      await this.redis.set(STATE_KEYS.LAST_RUN, JSON.stringify({
        timestamp: result.timestamp,
        processingTimeMs: result.processingTimeMs
      }));

      await this.redis.set(STATE_KEYS.STRATEGIES, JSON.stringify(this.currentStrategy));

      await this.redis.xadd(
        STREAMS.OPTIMIZATIONS,
        '*',
        'result',
        JSON.stringify(result)
      );
    } catch (error) {
      log('Error guardando resultado:', error.message);
    }
  }

  async publish(channel, data) {
    if (this.publisher?.status === 'ready') {
      await this.publisher.publish(channel, JSON.stringify(data));
    }
  }

  emit(event, data) {
    if (event === 'STRATEGY_UPDATED') {
      this.publish(CHANNELS.STRATEGY_UPDATE, data);
    }
  }

  setupTelemetry() {
    setInterval(async () => {
      if (this.publisher?.status === 'ready') {
        await this.publish(CHANNELS.TELEMETRY, {
          agent: 'optimizer',
          lastRun: this.lastOptimization,
          timestamp: Date.now(),
          status: this.isRunning ? 'Optimizando' : 'Inactivo'
        });
      }
    }, 10000);
  }

  async start() {
    if (this.isRunning) return;

    await this.initialize();
    this.setupTelemetry();

    await this.runOptimization();

    setInterval(async () => {
      await this.runOptimization();
    }, this.options.interval);

    this.isRunning = true;
    log('🟢 Optimizer Agent iniciado');
  }

  async stop() {
    if (!this.isRunning) return;

    this.isRunning = false;

    await Promise.all([
      this.redis?.quit(),
      this.publisher?.quit()
    ].filter(Boolean));

    this.isInitialized = false;
    log('🔴 Optimizer Agent detenido');
  }

  getStatus() {
    return {
      isRunning: this.isRunning,
      isInitialized: this.isInitialized,
      useGrok: this.options.useGroK,
      lastOptimization: this.lastOptimization,
      optimizationHistoryLength: this.optimizationHistory.length,
      currentStrategy: this.currentStrategy
    };
  }

  getCurrentStrategy() {
    return this.currentStrategy;
  }

  getOptimizationHistory(limit = 10) {
    return this.optimizationHistory.slice(-limit);
  }
}

const optimizer = new OptimizerAgent();

// Auto-start when executed directly by PM2
optimizer.start().catch(err => {
  log('Error fatal:', err.message);
  process.exit(1);
});

process.on('SIGINT', async () => {
  await optimizer.stop();
  process.exit(0);
});

process.on('SIGTERM', async () => {
  await optimizer.stop();
  process.exit(0);
});

export default optimizer;
export { OptimizerAgent, CHANNELS, STREAMS };