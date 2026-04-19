import Redis from 'ioredis';
import ccxt from 'ccxt';
import WebSocket from 'ws';

const redis = new Redis({ host: '127.0.0.1', port: 6379 });
const exchange = new ccxt.binance({ enableRateLimit: true });

const BINANCE_WS_URL = 'wss://stream.binance.com:9443/ws';
const TRACKED_SYMBOLS = new Set();
let ws = null;
let reconnectTimeout = null;
let wsConnected = false;

const log = (msg, d = '') => console.log(`[${new Date().toISOString()}] [PRICE_WS] ${msg}`, d || '');

async function connectToRedis() {
  const sub = new Redis({ host: '127.0.0.1', port: 6379 });
  
  await sub.subscribe('POSITION_OPEN', 'POSITION_CLOSED', 'SYMBOLS_TO_TRACK');
  log('Suscrito a POSITION_OPEN, POSITION_CLOSED, SYMBOLS_TO_TRACK');
  
  sub.on('message', (ch, msg) => {
    try {
      const data = JSON.parse(msg);
      if (ch === 'POSITION_OPEN') {
        addSymbol(data.symbol);
      } else if (ch === 'POSITION_CLOSED') {
        removeSymbol(data.symbol);
      } else if (ch === 'SYMBOLS_TO_TRACK') {
        if (data.symbols && Array.isArray(data.symbols)) {
          data.symbols.forEach(s => addSymbol(s));
        }
      }
    } catch (e) {
      log(`Error: ${e.message}`);
    }
  });
}

function addSymbol(symbol) {
  const normalized = symbol.toLowerCase().replace('/', '').replace(':USDT', 'usdt');
  if (!TRACKED_SYMBOLS.has(normalized)) {
    TRACKED_SYMBOLS.add(normalized);
    log(`+ Trackeando ${symbol} (${TRACKED_SYMBOLS.size} total)`);
    reconnectWebSocket();
  }
}

function removeSymbol(symbol) {
  const normalized = symbol.toLowerCase().replace('/', '').replace(':USDT', 'usdt');
  if (TRACKED_SYMBOLS.has(normalized)) {
    TRACKED_SYMBOLS.delete(normalized);
    log(`- Dejando ${symbol} (${TRACKED_SYMBOLS.size} total)`);
  }
}

function getStreamName(symbol) {
  return `${symbol}@ticker`;
}

function reconnectWebSocket() {
  if (reconnectTimeout) clearTimeout(reconnectTimeout);
  reconnectTimeout = setTimeout(() => {
    if (ws) {
      try { ws.close(); } catch (e) {}
    }
    connectWebSocket();
  }, 1000);
}

function connectWebSocket() {
  if (TRACKED_SYMBOLS.size === 0) {
    log('⏳ Sin symbols para trackear, esperando...');
    setTimeout(connectWebSocket, 5000);
    return;
  }

  const streams = Array.from(TRACKED_SYMBOLS).map(s => `${s}@ticker`).join('/');
  const url = `${BINANCE_WS_URL}/${streams}`;
  
  log(`🔌 Conectando a Binance WebSocket...`);
  
  try {
    ws = new WebSocket(url);
    
    ws.on('open', () => {
      wsConnected = true;
      log(`✅ WebSocket conectado (${TRACKED_SYMBOLS.size} streams)`);
    });
    
    ws.on('message', async (data) => {
      try {
        const msg = JSON.parse(data);
        if (msg.data) {
          const { s: symbol, c: price } = msg.data;
          const priceNum = parseFloat(price);
          
          await redis.publish('PRICE_UPDATE', JSON.stringify({
            symbol: symbol.toUpperCase(),
            price: priceNum,
            timestamp: Date.now()
          }));
          await redis.set(`price:${symbol.toUpperCase()}`, price);
        }
      } catch (e) {}
    });
    
    ws.on('close', () => {
      wsConnected = false;
      log('⚠️ WebSocket cerrado, reconectando en 5s...');
      setTimeout(connectWebSocket, 5000);
    });
    
    ws.on('error', (err) => {
      log(`❌ Error WebSocket: ${err.message}`);
    });
    
  } catch (e) {
    log(`❌ Error conectando: ${e.message}`);
    setTimeout(connectWebSocket, 10000);
  }
}

async function fallbackPolling() {
  log('🔄 Iniciando fallback polling (sin WebSocket)');
  
  async function fetchAndPublish(symbol) {
    try {
      const ticker = await exchange.fetchTicker(symbol);
      if (ticker.last) {
        await redis.publish('PRICE_UPDATE', JSON.stringify({
          symbol,
          price: ticker.last,
          timestamp: Date.now()
        }));
        await redis.set(`price:${symbol}`, ticker.last.toString());
      }
    } catch (e) {
      log(`Error ${symbol}: ${e.message}`);
    }
  }
  
  setInterval(async () => {
    if (TRACKED_SYMBOLS.size === 0) return;
    const symbols = Array.from(TRACKED_SYMBOLS).map(s => `${s.replace('usdt', '').toUpperCase()}/USDT`);
    const promises = symbols.map(fetchAndPublish);
    await Promise.all(promises);
  }, 5000);
}

async function main() {
  await connectToRedis();
  
  const existingKeys = await redis.keys('trailing_sl:*');
  for (const key of existingKeys.slice(0, 20)) {
    const symbol = key.replace('trailing_sl:', '');
    const normalized = symbol.toLowerCase().replace('/', '').replace('usdt', 'usdt');
    TRACKED_SYMBOLS.add(normalized);
  }
  
  if (TRACKED_SYMBOLS.size > 0) {
    log(`📋 Restore ${TRACKED_SYMBOLS.size} symbols desde Redis`);
    connectWebSocket();
  } else {
    setTimeout(connectWebSocket, 3000);
  }
  
  setTimeout(() => {
    if (!wsConnected && TRACKED_SYMBOLS.size > 0) {
      fallbackPolling();
    }
  }, 15000);
  
  setInterval(() => {
    redis.publish('SYSTEM_HEARTBEAT', JSON.stringify({
      agent: 'priceFeedWS',
      timestamp: Date.now(),
      status: `WS: ${wsConnected ? 'ON' : 'OFF'} | Trackeando: ${TRACKED_SYMBOLS.size}`
    }));
  }, 10000);
  
  process.on('SIGTERM', async () => {
    if (ws) ws.close();
    await redis.quit();
    process.exit(0);
  });
  
  process.on('SIGINT', async () => {
    if (ws) ws.close();
    await redis.quit();
    process.exit(0);
  });
}

main().catch(err => {
  console.error('[PRICE_WS] Error fatal:', err);
  fallbackPolling();
  process.exit(1);
});