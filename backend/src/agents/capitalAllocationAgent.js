import Redis from 'ioredis';

const REDIS_HOST = process.env.REDIS_HOST || '127.0.0.1';
const REDIS_PORT = process.env.REDIS_PORT || 6379;

const RISK_PARAMS = {
  maxPortfolioRisk: 0.05,
  maxPositionSize: 0.10,
  maxDrawdownStop: 0.10,
  minKellyFraction: 0.01,
  varConfidence: 0.95,
  correlationThreshold: 0.7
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
    for (const key in currentAllocation) {
      currentAllocation[key].weight *= 0.5;
    }
    return { emergency: true, reason: 'max_drawdown' };
  }
  
  const newAllocation = {};
  const kellyValues = {};
  
  for (const [name, strategy] of Object.entries(strategies)) {
    const kelly = await calculateKelly(strategy);
    kellyValues[name] = kelly;
  }
  
  const totalKelly = Object.values(kellyValues).reduce((a, b) => a + b, 0);
  
  for (const [name, strategy] of Object.entries(strategies)) {
    const normalizedWeight = totalKelly > 0 ? kellyValues[name] / totalKelly : strategy.weight;
    newAllocation[name] = {
      ...strategy,
      weight: normalizedWeight,
      kelly: kellyValues[name]
    };
  }
  
  const var95 = await calculatePortfolioVaR(newAllocation, portfolioValue);
  const riskLevel = portfolioValue > 0 ? var95 / portfolioValue : 0;
  
  currentAllocation = newAllocation;
  
  const result = {
    strategies: Object.fromEntries(
      Object.entries(newAllocation).map(([k, v]) => [k, v.weight])
    ),
    totalCapital: portfolioValue,
    riskLevel,
    kellyOptimal: Math.max(...Object.values(kellyValues)),
    adjustedKelly: totalKelly / Object.keys(strategies).length,
    var_95: var95,
    timestamp: Date.now()
  };
  
  await redis.set('capital:allocation', JSON.stringify(result));
  await redis.publish('CAPITAL_REALLOCATED', JSON.stringify(result));
  
  console.log('[CAPITAL] 📊 Reasignación:', JSON.stringify(result).substring(0, 100));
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