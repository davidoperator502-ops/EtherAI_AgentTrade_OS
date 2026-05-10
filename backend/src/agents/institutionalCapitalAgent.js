import Redis from 'ioredis';

const REDIS_HOST = process.env.REDIS_HOST || '127.0.0.1';
const REDIS_PORT = process.env.REDIS_PORT || 6379;

const INSTITUTIONAL_PARAMS = {
  initialCapital: 100000,
  maxDrawdownThreshold: 0.10,
  rebalanceThreshold: 0.05,
  targetSharpe: 1.5,
  maxExposurePerAsset: 0.15,
  minCashReserve: 0.05,
  autoRebalanceInterval: 3600000
};

const redis = new Redis({
  host: REDIS_HOST,
  port: REDIS_PORT,
  lazyConnect: true,
  retryStrategy: times => Math.min(times * 100, 3000)
});
redis.on('error', err => console.error('[INST_CAPITAL] Redis error:', err.message));

const redisSub = new Redis({
  host: REDIS_HOST,
  port: REDIS_PORT,
  lazyConnect: true,
  retryStrategy: times => Math.min(times * 100, 3000)
});
redisSub.on('error', err => console.error('[INST_CAPITAL] RedisSub error:', err.message));

const portfolioState = {
  totalValue: INSTITUTIONAL_PARAMS.initialCapital,
  cash: INSTITUTIONAL_PARAMS.initialCapital * INSTITUTIONAL_PARAMS.minCashReserve,
  positions: new Map(),
  trades: [],
  equityCurve: [],
  peakValue: INSTITUTIONAL_PARAMS.initialCapital,
  maxDrawdown: 0
};

async function calculateDrawdown() {
  if (portfolioState.peakValue === 0) return 0;
  return (portfolioState.peakValue - portfolioState.totalValue) / portfolioState.peakValue;
}

async function calculateSharpe() {
  if (portfolioState.equityCurve.length < 2) return 0;
  
  const returns = [];
  for (let i = 1; i < portfolioState.equityCurve.length; i++) {
    returns.push((portfolioState.equityCurve[i] - portfolioState.equityCurve[i-1]) / portfolioState.equityCurve[i-1]);
  }
  
  if (returns.length === 0) return 0;
  const mean = returns.reduce((a, b) => a + b, 0) / returns.length;
  const std = Math.sqrt(returns.reduce((sum, r) => sum + Math.pow(r - mean, 2), 0) / returns.length);
  
  return std > 0 ? (mean * Math.sqrt(252)) / std : 0;
}

async function rebalancePortfolio() {
  const currentDrawdown = await calculateDrawdown();
  const currentSharpe = await calculateSharpe();
  
  let rebalanceAction = 'hold';
  let newAllocation = {};
  
  if (currentDrawdown > INSTITUTIONAL_PARAMS.maxDrawdownThreshold) {
    rebalanceAction = 'emergency';
    newAllocation = {
      reduceRisk: 0.5,
      reason: `Max drawdown: ${(currentDrawdown * 100).toFixed(2)}%`
    };
  } else if (currentDrawdown > INSTITUTIONAL_PARAMS.rebalanceThreshold) {
    rebalanceAction = 'reduce';
    newAllocation = {
      reduceRisk: 0.25,
      reason: `Drawdown: ${(currentDrawdown * 100).toFixed(2)}%`
    };
  } else if (currentSharpe < INSTITUTIONAL_PARAMS.targetSharpe) {
    rebalanceAction = 'optimize';
    newAllocation = {
      adjustStrategy: true,
      reason: `Sharpe bajo: ${currentSharpe.toFixed(2)}`
    };
  }
  
  if (rebalanceAction !== 'hold') {
    console.log(`[INST_CAPITAL] 🔄 Rebalance: ${rebalanceAction} - ${newAllocation.reason || ''}`);
    await redis.publish('PORTFOLIO_REBALANCE', JSON.stringify({
      action: rebalanceAction,
      ...newAllocation,
      timestamp: Date.now()
    }));
  }
  
  return { rebalanceAction, currentDrawdown, currentSharpe };
}

async function handleOrderExecuted(message) {
  try {
    const trade = JSON.parse(message);
    const { symbol, side, amount, price, pnl } = trade;
    
    const tradeValue = parseFloat(amount) * parseFloat(price);
    
    if (side === 'buy') {
      portfolioState.cash -= tradeValue;
      portfolioState.positions.set(symbol, {
        amount: (portfolioState.positions.get(symbol)?.amount || 0) + parseFloat(amount),
        entryPrice: price
      });
    } else {
      portfolioState.cash += tradeValue;
      const pos = portfolioState.positions.get(symbol);
      if (pos) {
        pos.amount -= parseFloat(amount);
        if (pos.amount <= 0) portfolioState.positions.delete(symbol);
      }
    }
    
    if (pnl !== undefined) {
      portfolioState.totalValue += pnl;
      portfolioState.trades.push({ ...trade, timestamp: Date.now() });
      portfolioState.equityCurve.push(portfolioState.totalValue);
      
      if (portfolioState.totalValue > portfolioState.peakValue) {
        portfolioState.peakValue = portfolioState.totalValue;
      }
      
      const drawdown = await calculateDrawdown();
      if (drawdown > portfolioState.maxDrawdown) {
        portfolioState.maxDrawdown = drawdown;
      }
    }
    
    const capitalStatus = {
      totalValue: portfolioState.totalValue,
      cash: portfolioState.cash,
      positions: portfolioState.positions.size,
      drawdown: (await calculateDrawdown() * 100).toFixed(2),
      sharpe: (await calculateSharpe()).toFixed(2),
      maxDrawdown: (portfolioState.maxDrawdown * 100).toFixed(2),
      timestamp: Date.now()
    };
    
    await redis.publish('CAPITAL_STATUS', JSON.stringify(capitalStatus));
    await redis.set('institutional:capital_status', JSON.stringify(capitalStatus));
    
    console.log(`[INST_CAPITAL] 💰 Capital: $${portfolioState.totalValue.toFixed(2)} | Drawdown: ${capitalStatus.drawdown}% | Sharpe: ${capitalStatus.sharpe}`);
    
  } catch (e) {
    console.error('[INST_CAPITAL] Error:', e.message);
  }
}

async function subscribe() {
  await redisSub.subscribe('ORDER_EXECUTED', 'TRADE_UPDATE', 'POSITION_OPEN');
  console.log('[INST_CAPITAL] ✅ Suscrito a ORDER_EXECUTED, TRADE_UPDATE, POSITION_OPEN');
  
  redisSub.on('message', async (channel, message) => {
    if (channel === 'ORDER_EXECUTED' || channel === 'TRADE_UPDATE') {
      await handleOrderExecuted(message);
    }
  });
}

async function heartbeat() {
  setInterval(async () => {
    try {
      // [MISIÓN 1] Plain timestamp for Watchdog/Audit compatibility
      await redis.set('institutional:heartbeat', String(Date.now()), 'EX', 120);
      // Detailed JSON status for telemetry
      const status = {
        totalValue: portfolioState.totalValue,
        cash: portfolioState.cash,
        positions: portfolioState.positions.size,
        trades: portfolioState.trades.length,
        drawdown: (await calculateDrawdown() * 100).toFixed(2),
        sharpe: (await calculateSharpe()).toFixed(2),
        timestamp: Date.now()
      };
      await redis.set('institutional:heartbeat:json', JSON.stringify(status));
    } catch (err) {
      console.error('[INST_CAPITAL] Heartbeat error:', err.message);
    }
  }, 30000);
}

async function autoRebalance() {
  setInterval(async () => {
    await rebalancePortfolio();
  }, INSTITUTIONAL_PARAMS.autoRebalanceInterval);
}

async function main() {
  await redis.connect();
  await redisSub.connect();
  
  await subscribe();
  await heartbeat();
  await autoRebalance();
  
  console.log('[INST_CAPITAL] 🏦 Institutional Capital Agent iniciado');
  console.log(`[INST_CAPITAL]    Capital inicial: $${INSTITUTIONAL_PARAMS.initialCapital}`);
  console.log(`[INST_CAPITAL]    Rebalance automático: cada ${INSTITUTIONAL_PARAMS.autoRebalanceInterval/1000}s`);
}

process.on('unhandledRejection', (reason, promise) => {
  console.error('[INST_CAPITAL] ⚠️ Unhandled Rejection:', reason);
});

process.on('SIGINT', async () => {
  console.log('[INST_CAPITAL] 🛑 Cerrando...');
  await redis.set('institutional:final', JSON.stringify({
    totalValue: portfolioState.totalValue,
    trades: portfolioState.trades.length,
    maxDrawdown: portfolioState.maxDrawdown
  }));
  await redis.quit();
  await redisSub.quit();
  process.exit(0);
});

main().catch(err => {
  console.error('[INST_CAPITAL] Error fatal:', err);
  process.exit(1);
});

export { portfolioState, rebalancePortfolio };