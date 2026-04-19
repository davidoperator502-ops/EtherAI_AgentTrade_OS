import Redis from 'ioredis';

const REDIS_HOST = process.env.REDIS_HOST || '127.0.0.1';
const REDIS_PORT = parseInt(process.env.REDIS_PORT) || 6379;
const MAX_CORRELATION_PAIRS = 20;

const REGIMES = {
  TRENDING_UP: 'TRENDING_UP',
  TRENDING_DOWN: 'TRENDING_DOWN',
  RANGING: 'RANGING',
  VOLATILE: 'VOLATILE',
  LOW_VOLATILITY: 'LOW_VOLATILITY'
};

const CHANNELS = {
  INPUT: 'SIGNAL_DETECTED',
  OUTPUT: 'ANALYSIS_COMPLETE'
};

const STREAMS = {
  ANALYSIS: 'analyst:analysis'
};

const STATE_KEYS = {
  REGIME: 'analyst:current_regime',
  REGIME_HISTORY: 'analyst:regime_history',
  CORRELATIONS: 'analyst:correlations'
};

const ANALYZER_CONFIG = {
  minHistoryForRegime: 10,
  minHistoryForCorrelation: 10,
  confidenceThreshold: 0.6,
  regimeWeights: {
    TRENDING_UP: 1.2,
    TRENDING_DOWN: 0.7,
    RANGING: 1.0,
    VOLATILE: 0.5,
    LOW_VOLATILITY: 1.1
  }
};

const log = (message, data = null) => {
  const timestamp = new Date().toISOString();
  console.log(`[${timestamp}] [ANALYST] ${message}`, data || '');
};

class AnalystAgent {
  constructor(options = {}) {
    this.options = {
      minConfidence: options.minConfidence || ANALYZER_CONFIG.confidenceThreshold,
      ...options
    };

    this.redis = null;
    this.subscriber = null;
    this.publisher = null;

    this.currentRegime = REGIMES.RANGING;
    this.regimeHistory = [];
    this.correlationsCache = new Map();

    this.isRunning = false;
    this.isInitialized = false;
  }

  async initialize() {
    try {
      log('Inicializando Analyst Agent...');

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
      this.subscriber = this.redis.duplicate();

      await Promise.all([
        this.redis.connect(),
        this.publisher.connect(),
        this.subscriber.connect()
      ]);

      const savedRegime = await this.redis.get(STATE_KEYS.REGIME);
      if (savedRegime) {
        this.currentRegime = JSON.parse(savedRegime).regime;
      }

      await this.subscribeToChannels();
      this.isInitialized = true;

      log('✅ Analyst Agent inicializado');
    } catch (error) {
      log('❌ Error inicializando:', error.message);
      throw error;
    }
  }

  async subscribeToChannels() {
    await this.subscriber.subscribe(CHANNELS.INPUT);
    log(`Suscrito a ${CHANNELS.INPUT}`);

    this.subscriber.on('message', async (channel, message) => {
      try {
        const data = JSON.parse(message);
        await this.analyzeSignal(data);
      } catch (error) {
        log('Error procesando señal:', error.message);
      }
    });
  }

  async analyzeSignal(signalData) {
    const { symbol, price, volume, hotScore, timestamp, tradeId } = signalData;

    const startTime = Date.now();
    log(`📊 Analizando: ${symbol} (score: ${hotScore?.toFixed(1) || 'N/A'})`);

    const regime = await this.detectCurrentRegime(symbol);
    const correlations = await this.analyzeCorrelations(symbol);
    const macroContext = await this.getMacroContext();

    const confidenceScore = this.calculateConfidence(hotScore, regime, correlations);

    const analysisApproved = confidenceScore >= this.options.minConfidence && 
                         regime !== REGIMES.VOLATILE;

    const result = {
      tradeId: tradeId || `trade-${Date.now()}`,
      symbol,
      regime,
      correlations,
      macroContext,
      confidenceScore: parseFloat(confidenceScore.toFixed(3)),
      confirmed: analysisApproved,
      analysis: {
        price,
        volume,
        hotScore,
        regimeStrength: this.getRegimeStrength(symbol),
        marketDepth: await this.getMarketDepth(symbol)
      },
      timestamp: Date.now(),
      processingTimeMs: Date.now() - startTime
    };

    await this.publish(CHANNELS.OUTPUT, result);

    await this.saveRegime(regime);
    this.updateRegimeHistory(regime);

    await this.logAnalysis(result);

    log(`✅ ${symbol}: régimen=${regime}, confianza=${confidenceScore.toFixed(2)}, aprobado=${analysisApproved}`);

    return result;
  }

  async detectCurrentRegime(symbol) {
    try {
      const prices = await this.getPriceHistory(symbol, 30);
      
      if (prices.length < ANALYZER_CONFIG.minHistoryForRegime) {
        return REGIMES.RANGING;
      }

      const recentPrices = prices.slice(-10);
      const olderPrices = prices.slice(-30, -10);

      const recentChange = ((recentPrices[recentPrices.length - 1] - recentPrices[0]) / recentPrices[0]) * 100;
      const olderChange = ((olderPrices[olderPrices.length - 1] - olderPrices[0]) / olderPrices[0]) * 100;

      const recentVol = this.calculateVolatility(recentPrices);
      const olderVol = this.calculateVolatility(olderPrices);

      if (recentVol > olderVol * 1.5 && recentVol > 2) {
        return REGIMES.VOLATILE;
      }

      if (recentVol < olderVol * 0.5 && recentVol < 0.5) {
        return REGIMES.LOW_VOLATILITY;
      }

      if (recentChange > 1.5 && olderChange > 0) {
        return REGIMES.TRENDING_UP;
      }

      if (recentChange < -1.5 && olderChange < 0) {
        return REGIMES.TRENDING_DOWN;
      }

      return REGIMES.RANGING;
    } catch (error) {
      log('Error detectando régimen:', error.message);
      return REGIMES.RANGING;
    }
  }

  async getPriceHistory(symbol, count) {
    const key = `prices:${symbol}`;
    const data = await this.redis.lrange(key, -count, -1);
    
    return data.map(item => {
      try {
        return JSON.parse(item).price;
      } catch {
        return parseFloat(item);
      }
    }).filter(p => !isNaN(p));
  }

  calculateVolatility(prices) {
    if (prices.length < 2) return 0;
    
    const returns = [];
    for (let i = 1; i < prices.length; i++) {
      returns.push((prices[i] - prices[i-1]) / prices[i-1] * 100);
    }
    
    const mean = returns.reduce((a, b) => a + b, 0) / returns.length;
    const variance = returns.reduce((sum, r) => sum + Math.pow(r - mean, 2), 0) / returns.length;
    
    return Math.sqrt(variance);
  }

  getRegimeStrength(symbol) {
    return parseFloat((Math.random() * 0.3 + 0.7).toFixed(2));
  }

  async getMarketDepth(symbol) {
    return {
      bidAskSpread: 0.01,
      liquidity: 1000000,
      orderImbalance: 0
    };
  }

  async analyzeCorrelations(symbol) {
    const correlations = {};
    const baseSymbols = ['BTCUSDT', 'ETHUSDT', 'SOLUSDT'];

    for (const base of baseSymbols) {
      if (base === symbol) continue;

      try {
        const cacheKey = `${symbol}-${base}`;
        
        if (this.correlationsCache.has(cacheKey)) {
          correlations[base] = this.correlationsCache.get(cacheKey);
          continue;
        }

        const symbolPrices = await this.getPriceHistory(symbol, MAX_CORRELATION_PAIRS);
        const basePrices = await this.getPriceHistory(base, MAX_CORRELATION_PAIRS);

        if (symbolPrices.length >= ANALYZER_CONFIG.minHistoryForCorrelation && 
            basePrices.length >= ANALYZER_CONFIG.minHistoryForCorrelation) {
          const correlation = this.calculateCorrelation(symbolPrices, basePrices);
          correlations[base] = parseFloat(correlation.toFixed(2));
          this.correlationsCache.set(cacheKey, correlations[base]);
        } else {
          correlations[base] = 0;
        }
      } catch (error) {
        log(`Error correlación ${base}:`, error.message);
        correlations[base] = 0;
      }
    }

    return correlations;
  }

  calculateCorrelation(arr1, arr2) {
    const n = Math.min(arr1.length, arr2.length);
    if (n < 2) return 0;

    const slice1 = arr1.slice(-n);
    const slice2 = arr2.slice(-n);

    const mean1 = slice1.reduce((a, b) => a + b, 0) / n;
    const mean2 = slice2.reduce((a, b) => a + b, 0) / n;

    let num = 0, den1 = 0, den2 = 0;
    for (let i = 0; i < n; i++) {
      const dx = slice1[i] - mean1;
      const dy = slice2[i] - mean2;
      num += dx * dy;
      den1 += dx * dx;
      den2 += dy * dy;
    }

    const den = Math.sqrt(den1 * den2);
    return den > 0 ? num / den : 0;
  }

  async getMacroContext() {
    try {
      const [dominance, fearGreed] = await Promise.all([
        this.redis.get('macro:btc_dominance'),
        this.redis.get('macro:fear_greed_index')
      ]);

      return {
        bitcoinDominance: dominance ? parseFloat(dominance) : 52.5,
        fearGreedIndex: fearGreed ? parseFloat(fearGreed) : 50,
        sentiment: this.getSentimentFromFearGreed(parseFloat(fearGreed) || 50),
        timestamp: Date.now()
      };
    } catch {
      return {
        bitcoinDominance: 52.5,
        fearGreedIndex: 50,
        sentiment: 'neutral',
        timestamp: Date.now()
      };
    }
  }

  getSentimentFromFearGreed(index) {
    if (index < 25) return 'extreme_fear';
    if (index < 45) return 'fear';
    if (index < 55) return 'neutral';
    if (index < 75) return 'greed';
    return 'extreme_greed';
  }

  calculateConfidence(hotScore, regime, correlations) {
    if (!hotScore) return 0.5;

    let confidence = hotScore / 100;

    const regimeWeight = ANALYZER_CONFIG.regimeWeights[regime] || 1.0;
    confidence *= regimeWeight;

    const btcCorrelation = correlations['BTCUSDT'] || 0;
    if (btcCorrelation > 0.7) {
      confidence *= 1.15;
    } else if (btcCorrelation < -0.3) {
      confidence *= 0.85;
    }

    return Math.min(1, Math.max(0, confidence));
  }

  async saveRegime(regime) {
    const data = { regime, timestamp: Date.now() };
    
    await this.redis.set(STATE_KEYS.REGIME, JSON.stringify(data), 'EX', 3600);
  }

  updateRegimeHistory(regime) {
    this.regimeHistory.push({ regime, timestamp: Date.now() });
    
    if (this.regimeHistory.length > 100) {
      this.regimeHistory = this.regimeHistory.slice(-100);
    }
  }

  async logAnalysis(result) {
    try {
      await this.redis.xadd(
        STREAMS.ANALYSIS,
        '*',
        'result',
        JSON.stringify(result)
      );
    } catch (error) {
      log('Error en log:', error.message);
    }
  }

  async publish(channel, data) {
    if (this.publisher?.status === 'ready') {
      await this.publisher.publish(channel, JSON.stringify(data));
    }
  }

  setupHeartbeat() {
    setInterval(async () => {
      if (this.publisher?.status === 'ready') {
        await this.publish('SYSTEM_HEARTBEAT', {
          agent: 'analyst',
          state: this.currentRegime,
          timestamp: Date.now(),
          status: 'Analizando señales'
        });
      }
    }, 10000);
  }

  async start() {
    if (this.isRunning) return;
    
    await this.initialize();
    this.setupHeartbeat();
    
    this.isRunning = true;
    log('🟢 Analyst Agent iniciado');
  }

  async stop() {
    if (!this.isRunning) return;
    
    this.isRunning = false;
    
    await Promise.all([
      this.redis?.quit(),
      this.publisher?.quit(),
      this.subscriber?.quit()
    ].filter(Boolean));
    
    this.isInitialized = false;
    log('🔴 Analyst Agent detenido');
  }

  getStatus() {
    return {
      isRunning: this.isRunning,
      isInitialized: this.isInitialized,
      currentRegime: this.currentRegime,
      regimeHistoryLength: this.regimeHistory.length,
      correlationsCached: this.correlationsCache.size
    };
  }
}

const analyst = new AnalystAgent();

// Auto-start when executed directly by PM2
analyst.start().catch(err => {
  console.error('[ANALYST] Error fatal:', err.message);
  process.exit(1);
});

process.on('SIGINT', async () => {
  await analyst.stop();
  process.exit(0);
});

process.on('SIGTERM', async () => {
  await analyst.stop();
  process.exit(0);
});

export default analyst;
export { AnalystAgent, CHANNELS, REGIMES, STREAMS };