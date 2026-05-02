import Redis from 'ioredis';

const REDIS_HOST = process.env.REDIS_HOST || '127.0.0.1';
const REDIS_PORT = process.env.REDIS_PORT || 6379;

// ━━ DOCTRINA MAESTRA — MUNICIÓN FIJA ━━
// Posición fija inyectada por .env. Sin fallback peligroso.
const POSITION_SIZE_USD = parseFloat(process.env.POSITION_SIZE_USD);
if (isNaN(POSITION_SIZE_USD)) throw new Error('CapitalAllocation: Falta configuración crítica: POSITION_SIZE_USD');

const RISK_PARAMS = {
  maxPortfolioRisk: 0.05,
  maxDrawdownStop: 0.10,
  // v7.0: Máximo de trades simultáneos (leído de env)
  paperMaxTrades: (() => {
    const val = parseInt(process.env.PAPER_MAX_CONCURRENT_TRADES);
    if (isNaN(val)) throw new Error('CapitalAllocation: Missing PAPER_MAX_CONCURRENT_TRADES');
    return val;
  })(),
  liveMaxTrades: (() => {
    const val = parseInt(process.env.LIVE_MAX_CONCURRENT_TRADES);
    if (isNaN(val)) throw new Error('CapitalAllocation: Missing LIVE_MAX_CONCURRENT_TRADES');
    return val;
  })(),
};

const redis = new Redis({
  host: REDIS_HOST,
  port: REDIS_PORT,
  maxRetriesPerRequest: 3,
  retryStrategy: (times) => Math.min(times * 200, 2000),
  enableReadyCheck: true,
  lazyConnect: true
});

const redisSub = new Redis({
  host: REDIS_HOST,
  port: REDIS_PORT,
  maxRetriesPerRequest: 3,
  lazyConnect: true
});

redis.on('error', (err) => console.error('[CAPITAL] Redis error:', err.message));
redis.on('connect', () => console.log('[CAPITAL] Conectado a Redis en', REDIS_HOST + ':' + REDIS_PORT));

const strategies = {
  momentum: { weight: 0.25, winRate: 0.52, avgWin: 0.04, avgLoss: 0.02 },
  meanReversion: { weight: 0.25, winRate: 0.55, avgWin: 0.03, avgLoss: 0.015 },
  breakout: { weight: 0.20, winRate: 0.48, avgWin: 0.06, avgLoss: 0.025 },
  trendFollowing: { weight: 0.20, winRate: 0.50, avgWin: 0.05, avgLoss: 0.02 },
  hedging: { weight: 0.10, winRate: 0.60, avgWin: 0.02, avgLoss: 0.01 }
};

let currentAllocation = { ...strategies };

async function calculateKelly(strategy) {
  const { winRate, avgWin, avgLoss } = strategy;
  const bp = winRate;
  const q = 1 - winRate;
  const b = avgWin / avgLoss;
  
  if (b <= 0 || !isFinite(b)) return RISK_PARAMS.minKellyFraction;
  
  let kelly = (bp * b - q) / b;
  kelly = Math.max(0, kelly);
  kelly = Math.min(kelly, RISK_PARAMS.maxPositionSize);
  
  const adjustedKelly = kelly * (RISK_PARAMS.maxPortfolioRisk / RISK_PARAMS.maxDrawdownStop);
  return Math.max(adjustedKelly, RISK_PARAMS.minKellyFraction);
}

async function calculateVaR(returns, confidence = 0.95) {
  if (!returns || returns.length < 10) return 0;
  
  const sorted = [...returns].sort((a, b) => a - b);
  const index = Math.floor((1 - confidence) * sorted.length);
  return Math.abs(sorted[index] || 0);
}

async function calculatePortfolioVaR(strategiesData, totalCapital) {
  const returns = [];
  
  for (const strat of Object.values(strategiesData)) {
    for (let i = 0; i < 100; i++) {
      const outcome = Math.random() < strat.winRate 
        ? strat.avgWin * (1 + (Math.random() - 0.5) * 0.5)
        : -strat.avgLoss * (1 + (Math.random() - 0.5) * 0.5);
      returns.push(outcome);
    }
  }
  
  return calculateVaR(returns, RISK_PARAMS.varConfidence) * totalCapital;
}

async function calculateDrawdown(currentEquity, peakEquity) {
  if (peakEquity <= 0) return 0;
  return (peakEquity - currentEquity) / peakEquity;
}

async function reallocateCapital(metrics) {
  const { portfolioValue = 10000, equityCurve = [], maxDrawdown = 0 } = metrics;
  
  if (maxDrawdown >= RISK_PARAMS.maxDrawdownStop) {
    console.log('[CAPITAL] ⚠️ Drawdown máximo alcanzado, reduciendo exposición');
    await redis.set('capital:allocation', JSON.stringify({ emergency: true, reason: 'max_drawdown', timestamp: Date.now() }));
    return { emergency: true, reason: 'max_drawdown' };
  }
  
  // ━━ v10.15: Calcular capacidad del sistema con Kelly dinámico ━━
  const [paperOpen, liveOpen] = await Promise.all([
    redis.scard('executor:paper:open_trades'),
    redis.scard('executor:live:open_trades')
  ]);
  
  const paperExposure = paperOpen * POSITION_SIZE_USD;
  const liveExposure = liveOpen * POSITION_SIZE_USD;
  
  const result = {
    doctrine: 'OMNI-VOLATILITY_V7',
    positionSizeUSD: POSITION_SIZE_USD,
    paper: {
      openTrades: paperOpen,
      maxTrades: RISK_PARAMS.paperMaxTrades,
      exposure: paperExposure,
      remainingCapacity: (RISK_PARAMS.paperMaxTrades - paperOpen) * POSITION_SIZE_USD,
      headroom: RISK_PARAMS.paperMaxTrades - paperOpen
    },
    live: {
      openTrades: liveOpen,
      maxTrades: RISK_PARAMS.liveMaxTrades,
      exposure: liveExposure,
      remainingCapacity: (RISK_PARAMS.liveMaxTrades - liveOpen) * POSITION_SIZE_USD,
      headroom: RISK_PARAMS.liveMaxTrades - liveOpen
    },
    totalExposure: paperExposure + liveExposure,
    totalCapital: portfolioValue,
    riskLevel: portfolioValue > 0 ? (paperExposure + liveExposure) / portfolioValue : 0,
    timestamp: Date.now()
  };
  
  await redis.set('capital:allocation', JSON.stringify(result));
  await redis.publish('CAPITAL_REALLOCATED', JSON.stringify(result));
  
  console.log(`[CAPITAL] 📊 v7.0 PAPER:${paperOpen}/${RISK_PARAMS.paperMaxTrades} ($${paperExposure}) | LIVE:${liveOpen}/${RISK_PARAMS.liveMaxTrades} ($${liveExposure}) | Risk: ${(result.riskLevel * 100).toFixed(1)}%`);
  return result;
}

async function handleTradeOutcome(trade) {
  const { symbol, pnl, exitReason, duration } = trade;
  
  const history = await redis.lrange('capital:history', 0, 99);
  const historyData = history.map(h => JSON.parse(h));
  
  historyData.push({ ...trade, timestamp: Date.now() });
  if (historyData.length > 100) historyData.shift();
  
  await redis.del('capital:history');
  for (const h of historyData) {
    await redis.rpush('capital:history', JSON.stringify(h));
  }
  
  const wins = historyData.filter(h => h.pnl > 0).length;
  const total = historyData.length;
  const winRate = total > 0 ? wins / total : 0.5;
  
  for (const [name, strategy] of Object.entries(strategies)) {
    strategy.winRate = winRate;
  }
}

async function loadAllocation() {
  const saved = await redis.get('capital:allocation');
  if (saved) {
    try {
      const data = JSON.parse(saved);
      console.log('[CAPITAL] 📂 Carga asignaciones guardadas');
      return data;
    } catch (e) {
      console.log('[CAPITAL] ⚠️ Error parseando asignación guardada');
    }
  }
  return null;
}

async function subscribe() {
  await redisSub.subscribe('TRADE_OUTCOME', 'MARKET_REGIME', 'PORTFOLIO_METRICS');
  console.log('[CAPITAL] ✅ Suscrito a TRADE_OUTCOME, MARKET_REGIME, PORTFOLIO_METRICS');
  
  redisSub.on('message', async (channel, message) => {
    try {
      const data = JSON.parse(message);
      
      switch (channel) {
        case 'TRADE_OUTCOME':
          await handleTradeOutcome(data);
          break;
        case 'MARKET_REGIME':
          console.log('[CAPITAL] 📈 Cambio de régimen:', data.regime);
          break;
        case 'PORTFOLIO_METRICS':
          await reallocateCapital(data);
          break;
      }
    } catch (e) {
      console.error('[CAPITAL] Error procesando mensaje:', e.message);
    }
  });
}

async function heartbeat() {
  const saved = await loadAllocation();
  if (saved) currentAllocation = saved;
  
  await reallocateCapital({ portfolioValue: 10000, maxDrawdown: 0 });
  
  setInterval(async () => {
    try {
      const metricsStr = await redis.get('portfolio:metrics');
      if (metricsStr) {
        const metrics = JSON.parse(metricsStr);
        await reallocateCapital(metrics);
      }
    } catch (e) {
      console.log('[CAPITAL] ⚠️ Heartbeat error:', e.message);
    }
  }, 30000);
}

async function main() {
  await redis.connect();
  await subscribe();
  await heartbeat();
  
  console.log('[CAPITAL] 🤖 CapitalAllocationAgent iniciado');
}

process.on('SIGINT', async () => {
  console.log('[CAPITAL] 🛑 Cerrando...');
  const final = await redis.get('capital:allocation');
  if (final) console.log('[CAPITAL] 📊 Asignación final:', final.substring(0, 200));
  await redis.quit();
  await redisSub.quit();
  process.exit(0);
});

main().catch(console.error);

export { reallocateCapital, calculateKelly, calculateVaR };