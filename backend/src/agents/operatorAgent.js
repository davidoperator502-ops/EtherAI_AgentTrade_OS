import Redis from 'ioredis';
import WebSocket from 'ws';

const REDIS_HOST = process.env.REDIS_HOST || '127.0.0.1';
const REDIS_PORT = process.env.REDIS_PORT || 6379;
const MAX_CONCURRENT_WS = parseInt(process.env.MAX_CONCURRENT_WS) || 12;
const BINANCE_KLINES_WS = process.env.BINANCE_KLINES_WS || 'wss://stream.binance.com:9443/ws';

const redis = new Redis({
  host: REDIS_HOST,
  port: REDIS_PORT,
  maxRetriesPerRequest: 3,
  retryStrategy: (times) => Math.min(times * 200, 2000),
  enableReadyCheck: true,
  lazyConnect: true
});

// ═══════════════════════════════════════════════════════════════════════
// 🛡️ ANTI-EPIPE SHIELD v1.0 — Resiliencia ante micro-cortes de Redis
// ═══════════════════════════════════════════════════════════════════
redis.on('error', (err) => {
  if (err.code === 'EPIPE' || err.message.includes('Connection is closed')) {
    console.warn('[OPERATOR] ⚠️ Micro-corte de Redis (EPIPE). Ignorando y reintentando...');
  } else {
    console.error('[OPERATOR] Redis error:', err.message);
  }
});

redis.on('connect', () => {
  console.log('[OPERATOR] Conectado a Redis en', REDIS_HOST + ':' + REDIS_PORT);
});

redis.on('ready', () => {
  console.log('[OPERATOR] Redis READY');
});

redis.on('end', () => {
  console.warn('[OPERATOR] ⚠️ Redis desconectado. Reconectando...');
});

redis.on('reconnecting', () => {
  console.log('[OPERATOR] 🔄 Reconectando a Redis...');
});

const activeConnections = new Map();
const pendingSymbols = [];

function subscribeToSymbol(symbol) {
  if (activeConnections.size >= MAX_CONCURRENT_WS) {
    if (!pendingSymbols.includes(symbol)) {
      pendingSymbols.push(symbol);
    }
    return;
  }

  if (activeConnections.has(symbol)) {
    return;
  }

  const wsUrl = `${BINANCE_KLINES_WS}/${symbol.toLowerCase()}@kline_1m`;
  const ws = new WebSocket(wsUrl);

  const connection = {
    ws,
    symbol,
    lastUpdate: Date.now(),
    klineData: null
  };

  ws.on('open', () => {
    console.log(`[OPERATOR] ✅ Suscrito a ${symbol} Klines 1m`);
  });

  ws.on('message', (data) => {
    try {
      const payload = JSON.parse(data.toString());
      const kline = payload.k;

      connection.lastUpdate = Date.now();
      connection.klineData = {
        symbol,
        openTime: kline.t,
        open: parseFloat(kline.o),
        high: parseFloat(kline.h),
        low: parseFloat(kline.l),
        close: parseFloat(kline.c),
        volume: parseFloat(kline.v),
        closeTime: kline.T,
        isClosed: kline.x
      };

      publishMarketPulse(connection.klineData);
      
      // ━━ v7.0: Cuando la vela cierra, calcular ATR y escribir a Redis ━━
      if (kline.x && connection.klineData.close > 0) {
        calculateAndStoreATR(symbol);
      }
      
      if (Math.random() > 0.95) {
        const activeList = Array.from(activeConnections.keys()).slice(0, 5).join(', ');
        redis.publish('OPERATOR_TELEMETRY', JSON.stringify({
          message: `[OPERATOR] Monitoreando ${activeConnections.size} símbolos: ${activeList}...`
        }));
      }
    } catch (err) {
      console.error(`[OPERATOR] Error procesando Klines para ${symbol}:`, err.message);
    }
  });

  ws.on('error', (err) => {
    if (err.message.includes('WebSocket was closed before the connection was established')) {
        // Binance limits - silent fail, auto-healing handles it
        return;
    }
    console.error(`[OPERATOR] WS Error para ${symbol}:`, err.message);
  });

  ws.on('close', () => {
    console.log(`[OPERATOR] ⚠️ Conexión cerrada para ${symbol}`);
    activeConnections.delete(symbol);
    processNextPending();
  });

  activeConnections.set(symbol, connection);
}

function processNextPending() {
  if (pendingSymbols.length > 0 && activeConnections.size < MAX_CONCURRENT_WS) {
    const nextSymbol = pendingSymbols.shift();
    subscribeToSymbol(nextSymbol);
  }
}

function unsubscribeFromSymbol(symbol) {
  const connection = activeConnections.get(symbol);
  if (connection) {
    connection.ws.close();
    activeConnections.delete(symbol);
    console.log(`[OPERATOR] 🔌 Desuscrito de ${symbol}`);
    processNextPending();
  }
}

async function publishMarketPulse(klineData) {
  try {
    // Verificar que redis esté listo antes de publicar
    if (redis.status !== 'ready') {
      console.warn('[OPERATOR] ⚠️ Redis no listo para publicar, saltando...');
      return;
    }
    const message = JSON.stringify({
      timestamp: Date.now(),
      kline: klineData
    });
    await redis.publish('MARKET_PULSE', message);
  } catch (err) {
    // Silenciar errores de conexión - no son críticos
    if (err.code === 'EPIPE' || err.message.includes('Connection is closed')) {
      console.warn('[OPERATOR] ⚠️ Error publish (EPIPE): reconectando...');
    } else {
      console.error('[OPERATOR] Error publicando MARKET_PULSE:', err.message);
    }
  }
}

// ═══════════════════════════════════════════════════════════════════
// 🛡️ v7.0: CALCULAR ATR REAL DESDE KLINES Y ESCRIBIR A REDIS
// Esto complementa el ATR estimado del Scout con datos reales de velas
// ═══════════════════════════════════════════════════════════════════
const klineHistory = new Map(); // symbol → [{high, low, close}]

async function calculateAndStoreATR(symbol) {
  try {
    const conn = activeConnections.get(symbol);
    if (!conn?.klineData) return;
    
    const { high, low, close } = conn.klineData;
    
    if (!klineHistory.has(symbol)) {
      klineHistory.set(symbol, []);
    }
    const hist = klineHistory.get(symbol);
    hist.push({ high, low, close, ts: Date.now() });
    if (hist.length > 30) klineHistory.set(symbol, hist.slice(-30));
    
    // Necesitamos al menos 15 velas para ATR(14)
    if (hist.length < 15) return;
    
    const recent = hist.slice(-15);
    let atrSum = 0;
    for (let i = 1; i < recent.length; i++) {
      const tr = Math.max(
        recent[i].high - recent[i].low,
        Math.abs(recent[i].high - recent[i - 1].close),
        Math.abs(recent[i].low - recent[i - 1].close)
      );
      atrSum += tr;
    }
    const atr = atrSum / 14;
    
    // Escribir a Redis para RiskManager y Analyst
    await redis.set(`atr:${symbol}`, atr.toFixed(6), 'EX', 600);
    await redis.zadd('atr:ranked', atr, symbol);
    
  } catch (err) {
    // Silent — no interrumpir el flujo
  }
}

function cleanupStaleConnections() {
  const now = Date.now();
  const staleThreshold = 120000;

  for (const [symbol, conn] of activeConnections.entries()) {
    if (now - conn.lastUpdate > staleThreshold) {
      console.log(`[OPERATOR] 🧹 Limpiando conexión stale: ${symbol}`);
      unsubscribeFromSymbol(symbol);
    }
  }
}

async function handleHotTargets(message) {
  try {
    if (global.GLOBAL_HUNT_STATUS === false) {
      console.log("[OPERATOR] 🛑 STANDBY - Ignorando nuevos HOT_TARGETS");
      return;
    }
    
    const data = JSON.parse(message);
    const targets = data.targets || [];

    console.log(`[OPERATOR] 📥 HOT_TARGETS recibidos: ${targets.map(t => t.symbol).join(', ')}`);

    const currentSymbols = new Set(activeConnections.keys());
    const targetSymbols = new Set(targets.map(t => t.symbol));

    for (const symbol of currentSymbols) {
      if (!targetSymbols.has(symbol)) {
        unsubscribeFromSymbol(symbol);
      }
    }

    for (const target of targets.slice(0, MAX_CONCURRENT_WS)) {
      subscribeToSymbol(target.symbol);
    }

  } catch (err) {
    console.error('[OPERATOR] Error procesando HOT_TARGETS:', err.message);
  }
}

let redisSubscriber;
let reconnectTimeout;

async function connectToRedis() {
  redisSubscriber = new Redis({
    host: REDIS_HOST,
    port: REDIS_PORT,
    maxRetriesPerRequest: 3,
    retryStrategy: (times) => Math.min(times * 200, 2000),
    enableReadyCheck: true
  });

  await redisSubscriber.subscribe('HOT_TARGETS', 'HUNT_STATUS_CHANGED');

  redisSubscriber.on('message', (channel, message) => {
    if (channel === 'HOT_TARGETS') {
      handleHotTargets(message);
    }
    if (channel === 'HUNT_STATUS_CHANGED') {
      try {
        const { hunting } = JSON.parse(message);
        global.GLOBAL_HUNT_STATUS = hunting;
        if (!hunting) {
          console.log("🎛️ [OPERATOR] Sistema en STANDBY - Cancelando análisis...");
        } else {
          console.log("🎛️ [OPERATOR] Sistema ARMADO - Reanudando análisis...");
        }
      } catch (err) {
        console.error('[OPERATOR] Error parseando HUNT_STATUS:', err.message);
      }
    }
  });

  console.log('[OPERATOR] ✅ Suscrito al canal HOT_TARGETS');
}

async function checkRedisHealth() {
  try {
    await redis.ping();
    return true;
  } catch {
    return false;
  }
}

async function main() {
  await redis.connect();
  await connectToRedis();

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // 🫀 ANTI-STALE HEARTBEAT SHIELD v3.0 (ULTRA-ROBUST)
  // Independiente, con timeout y escritura directa en Redis
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  const heartbeatInterval = setInterval(async () => {
    try {
      if (redis.status === 'ready') {
        const timestamp = Date.now();
        const status = `Monitoreando ${activeConnections.size} símbolos. Activo.`;
        
        // 1. Escritura directa en Redis para DeadMansSwitch (Cura la inestabilidad)
        await redis.set('heartbeat:operator', timestamp, 'EX', 60);
        
        // 2. Publicación en canal para Global Health Matrix
        await redis.publish('SYSTEM_HEARTBEAT', JSON.stringify({
          agent: 'operator',
          timestamp: timestamp,
          status: status
        }));
        
        // console.log('[OPERATOR] ❤️ Heartbeat enviado');
      } else {
        console.warn('[OPERATOR] ⚠️ Redis no listo para heartbeat');
      }
    } catch (err) {
      console.error('[OPERATOR] ❌ Error crítico en heartbeat:', err.message);
    }
  }, 15000); 

  setInterval(cleanupStaleConnections, 30000);

  setInterval(async () => {
    const redisOk = await checkRedisHealth();
    if (!redisOk) {
      console.error('[OPERATOR] ❌ Redis no disponible, reconectando...');
      await connectToRedis();
    }
  }, 30000);

  process.on('SIGTERM', async () => {
    console.log('[OPERATOR] 🛑 SIGTERM recibido, cerrando...');
    clearInterval(heartbeatInterval);
    for (const symbol of activeConnections.keys()) {
      unsubscribeFromSymbol(symbol);
    }
    await redis.quit();
    if (redisSubscriber) await redisSubscriber.quit();
    process.exit(0);
  });

  process.on('SIGINT', async () => {
    console.log('[OPERATOR] 🛑 SIGINT recibido, cerrando...');
    clearInterval(heartbeatInterval);
    for (const symbol of activeConnections.keys()) {
      unsubscribeFromSymbol(symbol);
    }
    await redis.quit();
    if (redisSubscriber) await redisSubscriber.quit();
    process.exit(0);
  });
}

main().catch(err => {
  console.error('[OPERATOR] Error fatal:', err);
  process.exit(1);
});