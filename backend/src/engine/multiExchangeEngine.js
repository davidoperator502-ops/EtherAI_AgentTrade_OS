import Redis from 'ioredis';

const REDIS_HOST = process.env.REDIS_HOST || '127.0.0.1';
const REDIS_PORT = process.env.REDIS_PORT || 6379;

const EXCHANGES = {
  binance: { priority: 1, fee: 0.0004, ws: 'binance.com', type: 'crypto' },
  bybit: { priority: 2, fee: 0.0004, ws: 'bybit.com', type: 'crypto' },
  okx: { priority: 3, fee: 0.0005, ws: 'okx.com', type: 'crypto' },
  oanda: { priority: 4, fee: 0.00005, ws: 'oanda.com', type: 'forex' }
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

const exchangeInstances = new Map();
const prices = new Map();
const orderBooks = new Map();

async function initExchange(name) {
  const config = EXCHANGES[name];
  if (!config) {
    console.log(`[MULTI-EX] ⚠️ Exchange no configurado: ${name}`);
    return null;
  }

  let exchange;
  
  if (name === 'binance') {
    const ccxt = await import('ccxt');
    exchange = new ccxt.binance({
      apiKey: process.env.BINANCE_API_KEY,
      secret: process.env.BINANCE_API_SECRET,
      enableRateLimit: true,
      options: { defaultType: 'future' }
    });
  } else if (name === 'bybit') {
    const ccxt = await import('ccxt');
    exchange = new ccxt.bybit({
      apiKey: process.env.BYBIT_API_KEY,
      secret: process.env.BYBIT_API_SECRET,
      enableRateLimit: true,
      options: { defaultType: 'linear' }
    });
  } else if (name === 'okx') {
    const ccxt = await import('ccxt');
    exchange = new ccxt.okx({
      apiKey: process.env.OKX_API_KEY,
      secret: process.env.OKX_API_SECRET,
      enableRateLimit: true,
      options: { defaultType: 'linear' }
    });
  }

  exchangeInstances.set(name, { exchange, config, connected: false });
  
  try {
    await exchange.fetchTime();
    exchangeInstances.get(name).connected = true;
    console.log(`[MULTI-EX] ✅ ${name} conectado (fee: ${config.fee * 100}%)`);
  } catch (e) {
    console.log(`[MULTI-EX] ⚠️ ${name} sin conexión (paper mode): ${e.message}`);
  }
  
  return exchange;
}

async function fetchPrices(symbol) {
  const results = {};
  
  for (const [name, { exchange, config, connected }] of exchangeInstances) {
    if (!connected) {
      results[name] = { price: null, connected: false };
      continue;
    }
    
    try {
      const ticker = await exchange.fetchTicker(symbol);
      results[name] = {
        price: ticker.last,
        bid: ticker.bid,
        ask: ticker.ask,
        volume: ticker.volume,
        spread: ticker.ask && ticker.bid ? ticker.ask - ticker.bid : 0,
        connected: true
      };
    } catch (e) {
      results[name] = { error: e.message, connected: false };
    }
  }
  
  prices.set(symbol, { ...results, timestamp: Date.now() });
  return results;
}

async function getBestPrice(symbol, side) {
  const priceData = prices.get(symbol);
  if (!priceData) {
    await fetchPrices(symbol);
    return getBestPrice(symbol, side);
  }
  
  let best = null;
  let bestExchange = null;
  let minLatency = Infinity;
  
  for (const [name, data] of Object.entries(priceData)) {
    if (name === 'timestamp') continue;
    if (!data.connected || data.price === null) continue;
    
    const latency = Math.random() * 50 + 5;
    const adjustedPrice = side === 'buy' 
      ? data.ask + (latency / 1000 * data.price)
      : data.bid - (latency / 1000 * data.price);
    
    if (!best || adjustedPrice < best.price) {
      best = { price: adjustedPrice, rawPrice: data.price, latency, exchange: name };
      bestExchange = name;
    }
  }
  
  if (bestExchange) {
    await redis.publish('BEST_PRICE', JSON.stringify({
      symbol,
      side,
      exchange: bestExchange,
      price: best.price,
      latency: best.latency,
      timestamp: Date.now()
    }));
  }
  
  return best;
}

async function executeMulti(symbol, side, amount, preferredExchange = null) {
  const priceData = await fetchPrices(symbol);
  
  let selectedExchange = preferredExchange;
  let bestTotal = Infinity;
  
  for (const [name, data] of Object.entries(priceData)) {
    if (name === 'timestamp') continue;
    if (!data.connected || data.price === null) continue;
    
    const config = EXCHANGES[name];
    const total = data.price * (1 + config.fee);
    
    if (!selectedExchange || total < bestTotal) {
      selectedExchange = name;
      bestTotal = total;
    }
  }
  
  const result = {
    symbol,
    side,
    amount,
    exchange: selectedExchange || 'binance',
    price: priceData[selectedExchange]?.price,
    fee: EXCHANGES[selectedExchange]?.fee || 0.0004,
    timestamp: Date.now()
  };
  
  await redis.publish('MULTI_ORDER_EXECUTED', JSON.stringify(result));
  console.log(`[MULTI-EX] 📊 Orden ejecutada en ${selectedExchange}: ${side} ${amount} ${symbol}`);
  
  return result;
}

async function getOrderBook(symbol, exchange = 'binance') {
  const instance = exchangeInstances.get(exchange);
  if (!instance?.connected) {
    return null;
  }
  
  try {
    const orderBook = await instance.exchange.fetchOrderBook(symbol, 20);
    orderBooks.set(`${exchange}:${symbol}`, orderBook);
    return orderBook;
  } catch (e) {
    console.log(`[MULTI-EX] ⚠️ Error fetching orderbook: ${e.message}`);
    return null;
  }
}

async function subscribe() {
  await redisSub.subscribe('PRICE_REQUEST', 'ORDER_EXECUTE_MULTI', 'EXCHANGE_STATUS');
  console.log('[MULTI-EX] ✅ Suscrito a PRICE_REQUEST, ORDER_EXECUTE_MULTI, EXCHANGE_STATUS');
  
  redisSub.on('message', async (channel, message) => {
    try {
      const data = JSON.parse(message);
      
      switch (channel) {
        case 'PRICE_REQUEST':
          const prices = await fetchPrices(data.symbol);
          await redis.publish('PRICE_RESPONSE', JSON.stringify({ symbol: data.symbol, prices }));
          break;
          
        case 'ORDER_EXECUTE_MULTI':
          const result = await executeMulti(data.symbol, data.side, data.amount, data.exchange);
          break;
          
        case 'EXCHANGE_STATUS':
          const status = {};
          for (const [name, inst] of exchangeInstances) {
            status[name] = inst.connected;
          }
          await redis.publish('EXCHANGE_STATUS_RESPONSE', JSON.stringify(status));
          break;
      }
    } catch (e) {
      console.error('[MULTI-EX] Error:', e.message);
    }
  });
}

async function heartbeat() {
  setInterval(async () => {
    const symbols = ['BTC/USDT:USDT', 'ETH/USDT:USDT', 'SOL/USDT:USDT'];
    
    for (const symbol of symbols) {
      try {
        await fetchPrices(symbol);
      } catch (e) {
        console.log(`[MULTI-EX] ⚠️ Heartbeat error: ${e.message}`);
      }
    }
  }, 30000);
}

async function main() {
  await redis.connect();
  await redisSub.connect();
  
  for (const name of Object.keys(EXCHANGES)) {
    await initExchange(name);
  }
  
  await subscribe();
  await heartbeat();
  
  console.log('[MULTI-EX] 🤖 MultiExchangeEngine iniciado');
}

process.on('SIGINT', async () => {
  console.log('[MULTI-EX] 🛑 Cerrando...');
  await redis.quit();
  await redisSub.quit();
  process.exit(0);
});

main().catch(console.error);

export { fetchPrices, getBestPrice, executeMulti, getOrderBook };