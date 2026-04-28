import Redis from 'ioredis';

const REDIS_HOST = process.env.REDIS_HOST || '127.0.0.1';
const REDIS_PORT = process.env.REDIS_PORT || 6379;

const BACKTEST_PARAMS = {
  initialCapital: 10000,
  slippageBase: 0.0005,
  slippageVolatile: 0.002,
  commission: 0.0004,
  minTrades: 20,
  walkForwardWindow: 28800000,
  walkForwardStep: 14400000
};

const redis = new Redis({
  host: REDIS_HOST,
  port: REDIS_PORT,
  lazyConnect: true
});

redis.on('error', (err) => {
  if (err.message.includes('EPIPE') || err.code === 'EPIPE') {
    console.log('⚠️ [SAFE] Redis EPIPE error atrapado (main):', err.message);
  } else {
    console.error('[BACKTEST] Redis error:', err.message);
  }
});
redis.on('end', () => {
  console.log('⚠️ [SAFE] Redis conexión cerrada (main). ioredis reintentará automáticamente');
});

const redisSub = new Redis({
  host: REDIS_HOST,
  port: REDIS_PORT,
  lazyConnect: true
});

redisSub.on('error', (err) => {
  if (err.message.includes('EPIPE') || err.code === 'EPIPE') {
    console.log('⚠️ [SAFE] Redis EPIPE error atrapado (sub):', err.message);
  } else {
    console.error('[BACKTEST] Redis Sub error:', err.message);
  }
});
redisSub.on('end', () => {
  console.log('⚠️ [SAFE] Redis Sub conexión cerrada. ioredis reintentará automáticamente');
});

const trades = [];
const equityCurve = [];
const signals = [];

function applySlippage(price, side, volatility) {
  const slippageRate = volatility > 0.03 
    ? BACKTEST_PARAMS.slippageVolatile 
    : BACKTEST_PARAMS.slippageBase;
  
  const slippage = price * slippageRate;
  return side === 'buy' ? price + slippage : price - slippage;
}

function calculatePnL(trade) {
  const entryPrice = applySlippage(trade.entryPrice, trade.side, trade.volatility || 0.02);
  const exitPrice = applySlippage(trade.exitPrice, trade.side === 'buy' ? 'sell' : 'buy', trade.volatility || 0.02);
  
  const grossPnL = trade.side === 'buy' 
    ? (exitPrice - entryPrice) * trade.amount
    : (entryPrice - exitPrice) * trade.amount;
  
  const fees = (entryPrice + exitPrice) * trade.amount * BACKTEST_PARAMS.commission;
  const netPnL = grossPnL - fees;
  
  return {
    grossPnL,
    fees,
    netPnL,
    netPnLPercent: (netPnL / (entryPrice * trade.amount)) * 100
  };
}

function calculateMetrics(equityCurve, trades) {
  if (equityCurve.length < 2) return null;
  
  const returns = [];
  for (let i = 1; i < equityCurve.length; i++) {
    returns.push((equityCurve[i] - equityCurve[i-1]) / equityCurve[i-1]);
  }
  
  const wins = trades.filter(t => t.pnl > 0).length;
  const losses = trades.filter(t => t.pnl <= 0).length;
  const winRate = trades.length > 0 ? wins / trades.length : 0;
  
  const avgWin = wins > 0 
    ? trades.filter(t => t.pnl > 0).reduce((a, b) => a + b.pnl, 0) / wins 
    : 0;
  const avgLoss = losses > 0 
    ? Math.abs(trades.filter(t => t.pnl <= 0).reduce((a, b) => a + b.pnl, 0) / losses)
    : 1;
  
  const profitFactor = avgLoss > 0 ? avgWin / avgLoss : 0;
  
  let peak = equityCurve[0];
  let maxDrawdown = 0;
  for (const equity of equityCurve) {
    if (equity > peak) peak = equity;
    const drawdown = (peak - equity) / peak;
    if (drawdown > maxDrawdown) maxDrawdown = drawdown;
  }
  
  const meanReturn = returns.reduce((a, b) => a + b, 0) / returns.length;
  const stdReturn = Math.sqrt(
    returns.reduce((sum, r) => sum + Math.pow(r - meanReturn, 2), 0) / returns.length
  );
  const sharpe = stdReturn > 0 ? (meanReturn * 252) / (stdReturn * Math.sqrt(252)) : 0;
  
  return {
    totalTrades: trades.length,
    wins,
    losses,
    winRate: (winRate * 100).toFixed(1),
    avgWin: avgWin.toFixed(2),
    avgLoss: avgLoss.toFixed(2),
    profitFactor: profitFactor.toFixed(2),
    maxDrawdown: (maxDrawdown * 100).toFixed(1),
    sharpeRatio: sharpe.toFixed(2),
    totalPnL: trades.reduce((a, b) => a + b.pnl, 0).toFixed(2),
    finalEquity: equityCurve[equityCurve.length - 1]
  };
}

async function simulateTrade(signal, marketData) {
  const { entryPrice, exitPrice, amount, side, volatility = 0.02 } = marketData;
  
  const trade = {
    tradeId: signal.tradeId || `bt-${Date.now()}`,
    symbol: signal.symbol,
    side,
    amount,
    entryPrice,
    exitPrice,
    volatility,
    timestamp: signal.timestamp || Date.now(),
    exitTimestamp: Date.now()
  };
  
  const pnlResult = calculatePnL(trade);
  trade.pnl = pnlResult.netPnL;
  trade.pnlPercent = pnlResult.netPnLPercent;
  
  trades.push(trade);
  
  const currentEquity = equityCurve.length > 0 
    ? equityCurve[equityCurve.length - 1] + pnlResult.netPnL
    : BACKTEST_PARAMS.initialCapital + pnlResult.netPnL;
  equityCurve.push(currentEquity);
  
  await redis.lpush('backtest:trades', JSON.stringify(trade));
  await redis.ltrim('backtest:trades', 0, 999);
  
  return { trade, metrics: calculateMetrics(equityCurve, trades) };
}

async function runBacktest(signals, marketData) {
  trades.length = 0;
  equityCurve.length = 0;
  
  let currentEquity = BACKTEST_PARAMS.initialCapital;
  
  for (const signal of signals) {
    const data = marketData.find(m => m.symbol === signal.symbol);
    if (!data) continue;
    
    const amount = signal.allocation * currentEquity / data.entryPrice;
    
    const result = await simulateTrade(signal, {
      ...data,
      amount,
      side: signal.direction,
      volatility: data.volatility || 0.02
    });
    
    currentEquity = equityCurve[equityCurve.length - 1];
    
    if (currentEquity < BACKTEST_PARAMS.initialCapital * 0.5) {
      console.log('[BACKTEST] ⚠️ Stop: capital reducido 50%');
      break;
    }
  }
  
  const metrics = calculateMetrics(equityCurve, trades);
  
  await redis.set('backtest:results', JSON.stringify({
    params: BACKTEST_PARAMS,
    metrics,
    timestamp: Date.now()
  }));
  
  return metrics;
}

async function runWalkForward(signals, marketData) {
  if (signals.length < BACKTEST_PARAMS.minTrades) {
    console.log('[BACKTEST] ⚠️ Señales insuficientes para walk-forward');
    return null;
  }
  
  const results = [];
  const totalTime = signals[signals.length - 1].timestamp - signals[0].timestamp;
  const windowCount = Math.floor(totalTime / BACKTEST_PARAMS.walkForwardStep);
  
  for (let i = 0; i < windowCount; i++) {
    const windowStart = signals[0].timestamp + (i * BACKTEST_PARAMS.walkForwardStep);
    const windowEnd = windowStart + BACKTEST_PARAMS.walkForwardWindow;
    
    const windowSignals = signals.filter(s => 
      s.timestamp >= windowStart && s.timestamp < windowEnd
    );
    
    if (windowSignals.length < BACKTEST_PARAMS.minTrades) continue;
    
    trades.length = 0;
    equityCurve.length = 0;
    
    for (const signal of windowSignals) {
      const data = marketData.find(m => m.symbol === signal.symbol);
      if (!data) continue;
      
      const amount = signal.allocation * BACKTEST_PARAMS.initialCapital / data.entryPrice;
      
      await simulateTrade(signal, {
        ...data,
        amount,
        side: signal.direction
      });
    }
    
    const metrics = calculateMetrics(equityCurve, trades);
    results.push({
      window: i,
      start: windowStart,
      end: windowEnd,
      metrics
    });
  }
  
  const avgSharpe = results.reduce((a, r) => a + (parseFloat(r.metrics?.sharpeRatio) || 0), 0) / results.length;
  const avgDrawdown = results.reduce((a, r) => a + (parseFloat(r.metrics?.maxDrawdown) || 0), 0) / results.length;
  
  return {
    windows: results,
    summary: {
      avgSharpe: avgSharpe.toFixed(2),
      avgDrawdown: avgDrawdown.toFixed(1),
      totalWindows: results.length
    }
  };
}

async function subscribe() {
  await redisSub.subscribe('BACKTEST_RUN', 'BACKTEST_SIGNAL', 'WALK_FORWARD');
  console.log('[BACKTEST] ✅ Suscrito a BACKTEST_RUN, BACKTEST_SIGNAL, WALK_FORWARD');
  
  redisSub.on('message', async (channel, message) => {
    try {
      const data = JSON.parse(message);
      
      switch (channel) {
        case 'BACKTEST_RUN':
          const metrics = await runBacktest(data.signals, data.marketData);
          await redis.publish('BACKTEST_RESULTS', JSON.stringify(metrics));
          break;
          
        case 'BACKTEST_SIGNAL':
          signals.push({ ...data, timestamp: Date.now() });
          break;
          
        case 'WALK_FORWARD':
          const wfResults = await runWalkForward(data.signals, data.marketData);
          await redis.publish('WALK_FORWARD_RESULTS', JSON.stringify(wfResults));
          break;
      }
    } catch (e) {
      console.error('[BACKTEST] Error:', e.message);
    }
  });
}

async function heartbeat() {
  setInterval(async () => {
    if (trades.length > 0) {
      const metrics = calculateMetrics(equityCurve, trades);
      await redis.set('backtest:live_metrics', JSON.stringify(metrics));
    }
  }, 60000);
}

async function main() {
  await redis.connect();
  await redisSub.connect();
  
  await subscribe();
  await heartbeat();
  
  console.log('[BACKTEST] 🤖 LiveBacktester iniciado');
}

process.on('SIGINT', async () => {
  console.log('[BACKTEST] 🛑 Cerrando...');
  const final = calculateMetrics(equityCurve, trades);
  if (final) {
    await redis.set('backtest:final', JSON.stringify(final));
  }
  await redis.quit();
  await redisSub.quit();
  process.exit(0);
});

main().catch(console.error);

export { runBacktest, runWalkForward, simulateTrade, calculateMetrics };