import Redis from 'ioredis';

const REDIS_HOST = process.env.REDIS_HOST || '127.0.0.1';
const REDIS_PORT = process.env.REDIS_PORT || 6379;

const HEDGE_PARAMS = {
  correlationThreshold: 0.7,
  maxHedgeRatio: 0.3,
  hedgeInterval: 300000,
  rebalanceThreshold: 0.15,
  minCorrelation: -0.3
};

const redis = new Redis({
  host: REDIS_HOST,
  port: REDIS_PORT,
  lazyConnect: true
});

const redisSub = new Redis({
  host: REDIS_HOST,
  port: REDIS_PORT,
  lazyConnect: true
});

const positions = new Map();
const correlations = new Map();
const hedgeBook = new Map();
const symbolPairs = new Map([
  ['BTCUSDT', { hedge: 'ETHUSDT', correlation: 0.65 }],
  ['ETHUSDT', { hedge: 'BTCUSDT', correlation: 0.65 }],
  ['SOLUSDT', { hedge: 'RAYUSDT', correlation: 0.72 }],
  ['BNBUSDT', { hedge: 'ETHUSDT', correlation: 0.58 }],
  ['LINKUSDT', { hedge: 'ETHUSDT', correlation: 0.62 }],
  ['AVAXUSDT', { hedge: 'SOLUSDT', correlation: 0.68 }]
]);

async function calculateCorrelation(prices1, prices2) {
  if (!prices1 || !prices2 || prices1.length < 10 || prices2.length < 10) {
    return 0;
  }
  
  const n = Math.min(prices1.length, prices2.length);
  const slice1 = prices1.slice(-n);
  const slice2 = prices2.slice(-n);
  
  const mean1 = slice1.reduce((a, b) => a + b, 0) / n;
  const mean2 = slice2.reduce((a, b) => a + b, 0) / n;
  
  let numerator = 0;
  let denom1 = 0;
  let denom2 = 0;
  
  for (let i = 0; i < n; i++) {
    const diff1 = slice1[i] - mean1;
    const diff2 = slice2[i] - mean2;
    numerator += diff1 * diff2;
    denom1 += diff1 * diff1;
    denom2 += diff2 * diff2;
  }
  
  const denominator = Math.sqrt(denom1 * denom2);
  if (denominator === 0) return 0;
  
  return numerator / denominator;
}

async function updatePriceHistory(symbol, price) {
  if (!symbol || !price) return;
  
  const history = await redis.lrange(`hedge:prices:${symbol}`, 0, 99);
  const prices = history.map(h => JSON.parse(h).price);
  prices.push(price);
  
  await redis.del(`hedge:prices:${symbol}`);
  for (const p of prices.slice(-100)) {
    await redis.rpush(`hedge:prices:${symbol}`, JSON.stringify({ price: p, timestamp: Date.now() }));
  }
  
  return prices;
}

async function getHedgeSuggestion(symbol) {
  const pair = symbolPairs.get(symbol.replace('USDT', 'USDT'));
  if (!pair) return null;
  
  const hedgeSymbol = pair.hedge;
  
  const prices1Str = await redis.lrange(`hedge:prices:${symbol}`, 0, 99);
  const prices2Str = await redis.lrange(`hedge:prices:${hedgeSymbol}`, 0, 99);
  
  const prices1 = prices1Str.map(h => JSON.parse(h).price).filter(p => p > 0);
  const prices2 = prices2Str.map(h => JSON.parse(h).price).filter(p => p > 0);
  
  const correlation = await calculateCorrelation(prices1, prices2);
  
  let action = 'hold';
  let hedgeRatio = 0;
  
  if (correlation > HEDGE_PARAMS.correlationThreshold) {
    action = 'hedge';
    hedgeRatio = Math.min(correlation * HEDGE_PARAMS.maxHedgeRatio, HEDGE_PARAMS.maxHedgeRatio);
  } else if (correlation < HEDGE_PARAMS.minCorrelation) {
    action = 'unwind';
    hedgeRatio = 0;
  }
  
  return {
    symbol,
    hedgeSymbol,
    correlation,
    action,
    hedgeRatio,
    confidence: Math.abs(correlation),
    timestamp: Date.now()
  };
}

function calculateHedgePosition(position, hedgeRatio) {
  const hedgeAmount = position.amount * hedgeRatio;
  const side = position.side === 'long' ? 'sell' : 'buy';
  
  return {
    symbol: position.hedgeSymbol || position.symbol,
    side,
    amount: hedgeAmount,
    type: 'hedge',
    linkedTo: position.tradeId
  };
}

async function rebalancePortfolio(portfolioPositions) {
  const results = [];
  
  if (!portfolioPositions || !Array.isArray(portfolioPositions)) {
    console.log('[HEDGE] ℹ️ No hay posiciones para rebalancear');
    return results;
  }
  
  for (const position of portfolioPositions) {
    const suggestion = await getHedgeSuggestion(position.symbol);
    if (!suggestion || suggestion.action === 'hold') continue;
    
    const hedgePosition = calculateHedgePosition(position, suggestion.hedgeRatio);
    results.push(hedgePosition);
    
    await redis.publish('HEDGE_RECOMMENDATION', JSON.stringify({
      ...suggestion,
      hedgePosition,
      timestamp: Date.now()
    }));
  }
  
  return results;
}

async function checkCorrelationRisk(symbol1, symbol2) {
  const prices1Str = await redis.lrange(`hedge:prices:${symbol1}`, 0, 99);
  const prices2Str = await redis.lrange(`hedge:prices:${symbol2}`, 0, 99);
  
  const prices1 = prices1Str.map(h => JSON.parse(h).price).filter(p => p > 0);
  const prices2 = prices2Str.map(h => JSON.parse(h).price).filter(p => p > 0);
  
  const correlation = await calculateCorrelation(prices1, prices2);
  
  let riskLevel = 'LOW';
  if (correlation > 0.8) riskLevel = 'CRITICAL';
  else if (correlation > HEDGE_PARAMS.correlationThreshold) riskLevel = 'HIGH';
  else if (correlation > 0.5) riskLevel = 'MEDIUM';
  
  return {
    symbol1,
    symbol2,
    correlation,
    riskLevel,
    recommendation: correlation > HEDGE_PARAMS.correlationThreshold ? 'HEDGE' : 'MONITOR',
    timestamp: Date.now()
  };
}

async function subscribe() {
  await redisSub.subscribe('PRICE_UPDATE', 'POSITION_OPEN', 'PORTFOLIO_REBALANCE', 'HEDGE_CHECK');
  console.log('[HEDGE] ✅ Suscrito a PRICE_UPDATE, POSITION_OPEN, PORTFOLIO_REBALANCE, HEDGE_CHECK');
  
  redisSub.on('message', async (channel, message) => {
    try {
      const data = JSON.parse(message);
      
      switch (channel) {
        case 'PRICE_UPDATE':
          await updatePriceHistory(data.symbol, data.price);
          break;
          
        case 'POSITION_OPEN':
          positions.set(data.tradeId, data);
          const suggestion = await getHedgeSuggestion(data.symbol);
          if (suggestion?.action !== 'hold') {
            await redis.publish('HEDGE_RECOMMENDATION', JSON.stringify(suggestion));
          }
          break;
          
        case 'PORTFOLIO_REBALANCE':
          if (data?.positions) {
            const results = await rebalancePortfolio(data.positions);
            await redis.publish('HEDGE_RESULTS', JSON.stringify(results));
          }
          break;
          
        case 'HEDGE_CHECK':
          const risk = await checkCorrelationRisk(data.symbol1, data.symbol2);
          await redis.publish('HEDGE_RISK', JSON.stringify(risk));
          break;
      }
    } catch (e) {
      console.error('[HEDGE] Error:', e.message);
    }
  });
}

async function heartbeat() {
  setInterval(async () => {
    const allSymbols = [...new Set([...symbolPairs.keys(), ...[...symbolPairs.values()].map(p => p.hedge)])];
    
    console.log(`[HEDGE] 💓 Verificando ${allSymbols.length} pares de correlación...`);
    
    for (const [symbol, pair] of symbolPairs) {
      const { hedge } = pair;
      
      const prices1Str = await redis.lrange(`hedge:prices:${symbol}`, 0, 99);
      const prices2Str = await redis.lrange(`hedge:prices:${hedge}`, 0, 99);
      
      if (prices1Str.length >= 10 && prices2Str.length >= 10) {
        const prices1 = prices1Str.map(h => JSON.parse(h).price);
        const prices2 = prices2Str.map(h => JSON.parse(h).price);
        const correlation = await calculateCorrelation(prices1, prices2);
        correlations.set(`${symbol}-${hedge}`, correlation);
      }
    }
  }, HEDGE_PARAMS.hedgeInterval);
}

async function main() {
  await redis.connect();
  await redisSub.connect();
  
  await subscribe();
  await heartbeat();
  
  console.log('[HEDGE] 🤖 HedgingAgent iniciado');
}

process.on('SIGINT', async () => {
  console.log('[HEDGE] 🛑 Cerrando...');
  const final = Object.fromEntries(correlations);
  await redis.set('hedging:correlations', JSON.stringify(final));
  console.log('[HEDGE] 📊 Correlaciones guardadas');
  await redis.quit();
  await redisSub.quit();
  process.exit(0);
});

main().catch(console.error);

export { calculateCorrelation, getHedgeSuggestion, calculateHedgePosition };