import Redis from 'ioredis';
import WebSocket from 'ws';
import { readFileSync, existsSync } from 'fs';
import https from 'https';
import http from 'http';

// v8.2: Cognitive Weights Adapter (dinámico)
import { getDynamicThreshold, getDynamicSymmetricThreshold } from '../utils/cognitiveAdapter.js';

function httpGet(url, options = {}) {
  return new Promise((resolve, reject) => {
    const protocol = url.startsWith('https') ? https : http;
    const req = protocol.get(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        'Accept': 'application/json',
        ...options.headers
      }
    }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        return httpGet(res.headers.location, options).then(resolve).catch(reject);
      }
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => resolve({ status: res.statusCode, data, headers: res.headers }));
    });
    req.on('error', reject);
    req.setTimeout(10000, () => { req.destroy(); reject(new Error('Timeout')); });
  });
}
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const envPath = resolve(__dirname, '../../.env.local');
if (existsSync(envPath)) {
  const envContent = readFileSync(envPath, 'utf8');
  envContent.split('\n').forEach(line => {
    const idx = line.indexOf('=');
    if (idx > 0 && !line.startsWith('#')) {
      const key = line.substring(0, idx).trim();
      const value = line.substring(idx + 1).trim();
      process.env[key] = value; // Always override with .env.local values
    }
  });
}

const REDIS_HOST = process.env.REDIS_HOST || '127.0.0.1';
const REDIS_PORT = process.env.REDIS_PORT || 6379;

const BINANCE_WS = process.env.BINANCE_WS || 'wss://stream.binance.com:9443/ws/!miniTicker@arr';
const BINANCE_DEPTH_WS = process.env.BINANCE_FUTURES_WS || 'wss://fstream.binance.com/stream';

const USE_DEPTH_STREAM = process.env.USE_DEPTH_STREAM === 'true';
const NUM_DEPTH_CONNECTIONS = parseInt(process.env.NUM_DEPTH_CONNECTIONS) || 4;

// ═══════════════════════════════════════════════════════════════════════
// ULTIMATE GLOBAL PREDATOR SWARM V10.0 - 282 ACTIVOS
// ═══════════════════════════════════════════════════════════════════════
const RISK_PER_TRADE = parseFloat(process.env.RISK_PER_TRADE);
if (isNaN(RISK_PER_TRADE)) throw new Error('ScoutAgent: Missing RISK_PER_TRADE');
const MAX_LEVERAGE = parseFloat(process.env.MAX_LEVERAGE);
if (isNaN(MAX_LEVERAGE)) throw new Error('ScoutAgent: Missing MAX_LEVERAGE');

const SYMBOLS = {
  crypto: (process.env.SYMBOLS_CRYPTO || '').split(',').filter(Boolean),
  forex: (process.env.SYMBOLS_FOREX || '').split(',').filter(Boolean),
  indices: (process.env.SYMBOLS_INDICES || '').split(',').filter(Boolean),
  commodities: (process.env.SYMBOLS_COMMODITIES || '').split(',').filter(Boolean)
};

const ALL_SYMBOLS = [...SYMBOLS.crypto, ...SYMBOLS.forex, ...SYMBOLS.indices, ...SYMBOLS.commodities];
const SYMBOLS_CRYPTO = SYMBOLS.crypto;
const SYMBOLS_FOREX = SYMBOLS.forex;
const SYMBOLS_INDICES = SYMBOLS.indices;
const SYMBOLS_FUTURES = SYMBOLS.commodities;
const FALLBACK_INTERVAL_MS = parseInt(process.env.FALLBACK_INTERVAL_MS) || 3000;
const HOT_SCORE_THRESHOLD_DEFAULT = parseFloat(process.env.HOT_SCORE_THRESHOLD) || 45;

// [v10.17 STRICT SHORT-ONLY] Kill-switch to force all signals to 'sell'
const STRICT_SHORT_ONLY = process.env.STRICT_SHORT_ONLY === 'true';

// v8.2: Dynamic threshold (se actualiza cada 30s)
let DYNAMIC_HOT_THRESHOLD = HOT_SCORE_THRESHOLD_DEFAULT;

setInterval(async () => {
    try {
        DYNAMIC_HOT_THRESHOLD = await getDynamicThreshold('BTCUSDT') || HOT_SCORE_THRESHOLD_DEFAULT;
    } catch {}
}, 30000);

const TOP_PHALANX_COUNT = parseInt(process.env.TOP_PHALANX_COUNT) || 30;
const MIN_VOLUME_USD = parseFloat(process.env.MIN_VOLUME_USD) || 100000;
const DEPTH_STREAM_SYMBOLS = SYMBOLS_CRYPTO;

console.log(`🚀 ULTIMATE GLOBAL PREDATOR SWARM V10.0 - ${ALL_SYMBOLS.length} ACTIVOS MONITOREADOS`);

// ═══════════════════════════════════════════════════════════════════════
// ORDER BOOK ENGINE
// ═══════════════════════════════════════════════════════════════════════
class OrderBook {
  constructor(symbol) {
    this.symbol = symbol;
    this.bids = new Map();
    this.asks = new Map();
    this.lastUpdate = 0;
    this.spread = 0;
    this.imbalance = 0;
  }

  updateFromDepth(data) {
    data.bids?.forEach(([price, qty]) => {
      if (parseFloat(qty) === 0) this.bids.delete(price);
      else this.bids.set(price, parseFloat(qty));
    });
    
    data.asks?.forEach(([price, qty]) => {
      if (parseFloat(qty) === 0) this.asks.delete(price);
      else this.asks.set(price, parseFloat(qty));
    });
    
    this.lastUpdate = Date.now();
    this.calculateMetrics();
  }

  calculateMetrics() {
    const sortedBids = [...this.bids.keys()].map(Number).sort((a, b) => b - a);
    const sortedAsks = [...this.asks.keys()].map(Number).sort((a, b) => a - b);
    
    const bestBid = sortedBids[0] || 0;
    const bestAsk = sortedAsks[0] || 0;
    
    this.spread = bestAsk > 0 ? bestAsk - bestBid : 0;
    this.spreadPercent = bestAsk > 0 ? (this.spread / bestAsk) * 100 : 0;
    
    const totalBidVol = sortedBids.slice(0, 10).reduce((sum, p) => sum + (this.bids.get(String(p)) || 0), 0);
    const totalAskVol = sortedAsks.slice(0, 10).reduce((sum, p) => sum + (this.asks.get(String(p)) || 0), 0);
    
    const totalVol = totalBidVol + totalAskVol;
    this.imbalance = totalVol > 0 ? (totalBidVol - totalAskVol) / totalVol : 0;
  }

  getMetrics() {
    return {
      spread: this.spread,
      spreadPercent: this.spreadPercent,
      imbalance: this.imbalance,
      bidVolume: [...this.bids.values()].reduce((a, b) => a + b, 0),
      askVolume: [...this.asks.values()].reduce((a, b) => a + b, 0)
    };
  }
}

const orderBooks = new Map();

// ═══════════════════════════════════════════════════════════════════════
// REDIS CONNECTIONS
// ═══════════════════════════════════════════════════════════════════════
const redis = new Redis({
  host: REDIS_HOST,
  port: REDIS_PORT,
  maxRetriesPerRequest: 3,
  retryStrategy: (times) => Math.min(times * 200, 2000),
  enableReadyCheck: true,
  lazyConnect: true
});

process.on('unhandledRejection', (reason) => {
  console.error('[SCOUT] 🛑 Unhandled Rejection:', reason instanceof Error ? reason.message : reason);
});

redis.on('error', (err) => {
  console.error('[SCOUT] Redis error:', err.message);
});

redis.on('connect', () => {
  console.log('[SCOUT] Conectado a Redis en', REDIS_HOST + ':' + REDIS_PORT);
});

global.warRoomConfig = { rsiTrigger: 30, minVolume: 1000000 };

const redisSubscriber = new Redis({
  host: REDIS_HOST,
  port: REDIS_PORT,
  maxRetriesPerRequest: 3,
  retryStrategy: (times) => Math.min(times * 200, 2000),
  enableReadyCheck: true
});

redisSubscriber.on('error', (err) => {
  console.error('[SCOUT] Subscriber Redis error:', err.message);
});

const redisPublisher = new Redis({
  host: REDIS_HOST,
  port: REDIS_PORT,
  maxRetriesPerRequest: 3,
  retryStrategy: (times) => Math.min(times * 200, 2000),
  enableReadyCheck: true
});

redisPublisher.on('error', (err) => {
  console.error('[SCOUT] Publisher Redis error:', err.message);
});

redisSubscriber.subscribe('WAR_ROOM_CONFIG', 'HUNT_STATUS_CHANGED');
redisSubscriber.on('message', (channel, message) => {
  if (channel === 'WAR_ROOM_CONFIG') {
    try {
      const config = JSON.parse(message);
      global.warRoomConfig = { ...global.warRoomConfig, ...config };
      console.log("🎛️ [SCOUT] Neural Override Recibido:", global.warRoomConfig);
    } catch (err) {
      console.error('[SCOUT] Error parseando config:', err.message);
    }
  }
  if (channel === 'HUNT_STATUS_CHANGED') {
    try {
      const { hunting } = JSON.parse(message);
      global.GLOBAL_HUNT_STATUS = hunting;
      if (hunting) {
        console.log("🎛️ [SCOUT] Sistema ARMADO - Reanudando escaneo...");
      } else {
        console.log("🎛️ [SCOUT] Sistema en STANDBY - Pausando escaneo...");
      }
    } catch (err) {
      console.error('[SCOUT] Error parseando HUNT_STATUS:', err.message);
    }
  }
});

// ═══════════════════════════════════════════════════════════════════════
// MOMENTUM & ORDER FLOW SCORING ENGINE
// ═══════════════════════════════════════════════════════════════════════
const priceHistory = new Map();
const volumeHistory = new Map();

const MOMENTUM_WINDOWS = {
  short: 60000,
  long: 300000
};

function calculateOrderFlowScore(symbol, tickerData, depthMetrics = null) {
  const price = parseFloat(tickerData.c);
  const volume = parseFloat(tickerData.v);
  const timestamp = Date.now();
  
  let orderFlowScore = 0;
  let flowDetails = {};
  
  if (depthMetrics && USE_DEPTH_STREAM) {
    const { spreadPercent, imbalance, bidVolume, askVolume } = depthMetrics;
    
    const spreadScore = Math.max(0, 10 - spreadPercent * 100);
    const imbalanceScore = Math.abs(imbalance) * 30;
    const volumeScore = Math.min(20, Math.log10(volume + 1) * 2);
    
    orderFlowScore = spreadScore + imbalanceScore + volumeScore;
    flowDetails = {
      spreadPercent,
      imbalance,
      bidVolume,
      askVolume,
      spreadScore,
      imbalanceScore,
      volumeScore
    };
  } else {
    const hotScore = calculateHotScore(symbol, price, volume, timestamp);
    orderFlowScore = hotScore;
  }
  
  return { score: orderFlowScore, details: flowDetails };
}

function calculateHotScore(symbol, currentPrice, currentVolume, timestamp) {
  if (!priceHistory.has(symbol)) {
    priceHistory.set(symbol, []);
    volumeHistory.set(symbol, []);
  }

  const priceArr = priceHistory.get(symbol);
  const volumeArr = volumeHistory.get(symbol);

  priceArr.push({ price: currentPrice, time: timestamp });
  volumeArr.push({ volume: currentVolume, time: timestamp });

  const cutoffShort = timestamp - MOMENTUM_WINDOWS.short;
  const cutoffLong = timestamp - MOMENTUM_WINDOWS.long;

  const shortPrices = priceArr.filter(p => p.time > cutoffShort);
  const longPrices = priceArr.filter(p => p.time > cutoffLong);

  const shortVolumes = volumeArr.filter(v => v.time > cutoffShort);
  const longVolumes = volumeArr.filter(v => v.time > cutoffLong);

  let momentumDelta = 0;
  let volumeDelta = 0;

  if (shortPrices.length >= 2 && longPrices.length >= 2) {
    const shortChange = ((shortPrices[shortPrices.length - 1].price - shortPrices[0].price) / shortPrices[0].price) * 100;
    const longChange = ((longPrices[longPrices.length - 1].price - longPrices[0].price) / longPrices[0].price) * 100;
    momentumDelta = (shortChange * 0.7) + (longChange * 0.3);
  }

  if (longVolumes.length >= 2) {
    const avgRecentVolume = longVolumes.slice(-5).reduce((sum, v) => sum + v.volume, 0) / Math.min(longVolumes.length, 5);
    const avgOldVolume = longVolumes.slice(0, Math.min(longVolumes.length, 20)).reduce((sum, v) => sum + v.volume, 0) / Math.min(longVolumes.length, 20);
    if (avgOldVolume > 0) {
      volumeDelta = ((avgRecentVolume - avgOldVolume) / avgOldVolume) * 100;
    }
  }

  const hotScore = (momentumDelta * 2) + (volumeDelta * 0.5);
  return Math.max(0, Math.min(100, hotScore + 50));
}

let lastCleanupTime = 0;
const CLEANUP_INTERVAL_MS = 30000;

function cleanupOldHistory(timestamp) {
  if (timestamp - lastCleanupTime < CLEANUP_INTERVAL_MS) return;
  lastCleanupTime = timestamp;
  
  const cutoffLong = timestamp - MOMENTUM_WINDOWS.long;
  let cleanedSymbols = 0;
  
  for (const [symbol, priceArr] of priceHistory.entries()) {
    if (priceArr.length > 100) {
      const filtered = priceArr.filter(p => p.time > cutoffLong);
      if (filtered.length < priceArr.length) {
        priceHistory.set(symbol, filtered);
        cleanedSymbols++;
      }
    }
  }
  
  for (const [symbol, volumeArr] of volumeHistory.entries()) {
    if (volumeArr.length > 100) {
      const filtered = volumeArr.filter(v => v.time > cutoffLong);
      if (filtered.length < volumeArr.length) {
        volumeHistory.set(symbol, filtered);
      }
    }
  }
  
  if (cleanedSymbols > 0) {
    console.log(`[SCOUT] 🧹 Cleanup: ${cleanedSymbols} símbolos limpiados de historial`);
  }
}

// ═══════════════════════════════════════════════════════════════════════
// ASSET CLASSES
// ═══════════════════════════════════════════════════════════════════════
const TARGET_SYMBOLS = SYMBOLS_CRYPTO.slice(0, 100); // Top-100 high priority (Expansión Doctrina ATR Top 100)

const ALL_ASSET_CLASSES = {
  crypto: SYMBOLS_CRYPTO,
  forex: SYMBOLS_FOREX,
  indices: SYMBOLS_INDICES,
  futures: SYMBOLS_FUTURES
};

let openSymbols = [];
let fallbackTimer = null;

export function updateOpenSymbols(symbols) {
  openSymbols = symbols;
}

export default { updateOpenSymbols };

function filterRelevantTickers(tickers) {
  const currentConfig = global.warRoomConfig || { rsiTrigger: 30, minVolume: 1000000 };
  return tickers.filter(t => {
    const symbol = t.s;
    const isCrypto = SYMBOLS_CRYPTO.includes(symbol);
    const isTarget = TARGET_SYMBOLS.includes(symbol);
    const minVolume = isCrypto ? currentConfig.minVolume : 50000;
    const isVolumeOk = parseFloat(t.v) > 100000; // CORREGIDO: era 1000000 para crypto
    const hasVolume = parseFloat(t.v) > minVolume;
    return (isTarget || isCrypto) && isVolumeOk;
  });
}

// ═══════════════════════════════════════════════════════════════════════
// DUAL-PUBLISH ENGINE (HOT_TARGETS + SIGNAL_DETECTED)
// ═══════════════════════════════════════════════════════════════════════
async function publishHotTargets(targets, totalCandidates) {
  // [v10.16 STRATEGY TUNE-UP] Macro Trend Filter — read BTC regime for Short Bias
  let btcTrend = 'NEUTRAL';
  try {
    const btcRegime = await redis.get('regime:BTCUSDT');
    if (btcRegime) {
      const reg = String(btcRegime).toUpperCase();
      if (reg.includes('DOWN') || reg.includes('TRENDING_DOWN')) btcTrend = 'BEARISH';
      else if (reg.includes('UP') || reg.includes('TRENDING_UP')) btcTrend = 'BULLISH';
      else btcTrend = 'NEUTRAL';
    }
    // [v10.16 STRATEGY TUNE-UP] Also check BTC price vs EMA200 proxy from Redis
    // NULL-SAFETY: If EMA200 is null/0/NaN, NEVER assume BULLISH. Only use regime string.
    const btcEma200Raw = await redis.get('macro:btc_ema200');
    const btcPriceRaw = await redis.get('current_price:BTCUSDT');
    const btcEma200 = btcEma200Raw ? parseFloat(btcEma200Raw) : NaN;
    const btcPrice = btcPriceRaw ? parseFloat(btcPriceRaw) : NaN;
    const emaValid = btcEma200 && !isNaN(btcEma200) && btcEma200 > 0;
    const priceValid = btcPrice && !isNaN(btcPrice) && btcPrice > 0;

    if (emaValid && priceValid) {
      // Both valid — use EMA200 comparison
      if (btcPrice < btcEma200 * 0.99) btcTrend = 'BEARISH';
      else if (btcPrice > btcEma200 * 1.01) btcTrend = 'BULLISH';
    } else {
      // EMA200 missing or invalid — IGNORE price comparison, rely ONLY on regime string
      // NEVER default to BULLISH when data is missing
      if (!emaValid) {
        console.log(`[SCOUT] ⚠️ [MACRO] EMA200 inválido/null (raw: ${btcEma200Raw}) — usando SOLO regime string: ${btcTrend}`);
      }
    }
  } catch (_) { /* non-blocking — default to NEUTRAL */ }

  try {
    for (const target of targets) {
      const price = parseFloat(target.price) || 0;
      const hot = parseFloat(target.hotScore) || 50;
      const riskFactor = hot / 100;

      // [v16.0] ADAPTIVE HUNTING: Fetch dynamic symmetric threshold per symbol
      const { threshold: SYMMETRIC_THRESHOLD } = await getDynamicSymmetricThreshold(target.symbol);
      if (SYMMETRIC_THRESHOLD <= 1.0) {
        console.log(`[SCOUT][v18.7] ${target.symbol} hot=${hot.toFixed(1)} threshold=${SYMMETRIC_THRESHOLD.toFixed(1)} (${hot > 50 + SYMMETRIC_THRESHOLD ? 'PASARÁ ✓' : 'BLOQUEADO'})`);
      }

      // [v13.5.4] ABSOLUTE SYMMETRY: Threshold 52/48 for both directions
      // Direction depends purely on momentum (hotScore > 50 = bullish, < 50 = bearish)
      let direction;
      
      if (hot > 50 + SYMMETRIC_THRESHOLD) {
        direction = 'buy';
      } else if (hot < 50 - SYMMETRIC_THRESHOLD) {
        direction = 'sell';
      } else {
        // Momentum neutral/weak — skip
        continue;
      }

      // [v10.17 STRICT SHORT-ONLY] Kill-switch: force ALL signals to 'sell' regardless of macro
      if (STRICT_SHORT_ONLY) {
        direction = 'sell';
      }

      let targetPrice, stopLoss;
      if (direction === 'buy') {
        targetPrice = price * (1 + 0.03 * riskFactor);
        stopLoss = price * (1 - 0.015 * riskFactor);
      } else {
        targetPrice = price * (1 - 0.03 * riskFactor);
        stopLoss = price * (1 + 0.015 * riskFactor);
      }

      const signal = {
        tradeId: `trade-${Date.now()}-${Math.random().toString(36).substr(2, 6)}`,
        symbol: target.symbol,
        price: price,
        volume: target.volume,
        entry: price.toFixed(4),
        target: targetPrice.toFixed(4),
        stopLoss: stopLoss.toFixed(4),
        hotScore: hot,
        direction: direction,
        atr: target.atr14 ? target.atr14.toFixed(6) : null,
        depthMetrics: target.depthMetrics,
        timestamp: Date.now(),
        source: 'scout-phase10'
      };

      await redis.set(`current_price:${target.symbol}`, price.toFixed(4), 'EX', 600);
      await redis.set(`signal_entry:${target.symbol}`, price.toFixed(4), 'EX', 600);
      await redis.set(`signal_target:${target.symbol}`, targetPrice.toFixed(4), 'EX', 600);
      await redis.set(`signal_sl:${target.symbol}`, stopLoss.toFixed(4), 'EX', 600);
      await redis.set(`signal_direction:${target.symbol}`, direction, 'EX', 600);
      await redis.set(`hotscore:${target.symbol}`, hot.toFixed(1), 'EX', 600);
      await redis.set(`signal_time:${target.symbol}`, new Date().toISOString().slice(11, 19), 'EX', 600);
      await redis.set(`signal_ts:${target.symbol}`, Date.now().toString(), 'EX', 600); // ⏱️ Telemetry Probe
      // ━━ OMNI-VOLATILITY v7.0 — ATR en Redis para RiskManager/Analyst ━━
      if (target.atr14) {
        await redis.set(`atr:${target.symbol}`, target.atr14.toFixed(6), 'EX', 600);
      }

      const signalMessage = JSON.stringify(signal);
      await redis.publish('SIGNAL_DETECTED', signalMessage);
    }
    await redis.publish('HOT_TARGETS', JSON.stringify({
      timestamp: Date.now(),
      targets: targets,
      totalCandidates: totalCandidates,
      phase: 10,
      totalAssets: SYMBOLS_CRYPTO.length,
      depthConnections: USE_DEPTH_STREAM ? depthConnections.length : 0
    }));
    console.log(`[SCOUT] Top-15 Phalanx enviado (${targets.length} activos elite de ${SYMBOLS_CRYPTO.length} monitorizados)`);
  } catch (err) {
    console.error('[SCOUT] Error publicando:', err.message);
  }
}

// ═══════════════════════════════════════════════════════════════════════
// MINI-TICKER WEBSOCKET (Single stream — all symbols)
// ═══════════════════════════════════════════════════════════════════════
let ws;
let reconnectTimeout;
let isConnected = false;
let wsReconnectAttempts = 0;
const WS_MAX_RECONNECT_DELAY = 60000;
const WS_BASE_RECONNECT_DELAY = 3000;

function getExponentialBackoff(attempt) {
  const delay = Math.min(WS_BASE_RECONNECT_DELAY * Math.pow(2, attempt), WS_MAX_RECONNECT_DELAY);
  return delay + Math.random() * 1000;
}

function connectWebSocket() {
  if (ws) {
    try { ws.close(); } catch (_) {}
  }

  wsReconnectAttempts++;
  const delay = getExponentialBackoff(wsReconnectAttempts);
  console.log(`[SCOUT] 🔌 Conectando WebSocket (intento #${wsReconnectAttempts}, delay: ${Math.round(delay/1000)}s)`);
  
  ws = new WebSocket(BINANCE_WS);

  ws.on('open', () => {
    console.log(`[SCOUT] ✅ WebSocket conectado a Binance miniTicker stream (${SYMBOLS_CRYPTO.length} activos monitorizados)`);
    isConnected = true;
    wsReconnectAttempts = 0;
    if (reconnectTimeout) {
      clearTimeout(reconnectTimeout);
      reconnectTimeout = null;
    }
  });

  ws.on('message', async (data) => {
    try {
      if (global.GLOBAL_HUNT_STATUS === false) {
        return;
      }
      
      const tickers = JSON.parse(data.toString());
      if (!Array.isArray(tickers)) return;

      const relevantTickers = filterRelevantTickers(tickers);

      const hotTargets = relevantTickers.map(t => {
        const symbol = t.s;
        const price = parseFloat(t.c);
        const volume = parseFloat(t.v);
        const timestamp = Date.now();

        let depthMetrics = null;
        if (USE_DEPTH_STREAM && orderBooks.has(symbol)) {
          depthMetrics = orderBooks.get(symbol).getMetrics();
        }

        const { score: hotScore, details } = calculateOrderFlowScore(symbol, t, depthMetrics);
        const atr14 = (price * 0.02);

        return {
          symbol,
          price,
          volume,
          hotScore,
          atr14,
          timestamp,
          depthMetrics
        };
      });

      const marketVol = hotTargets.reduce((acc, t) => acc + (t.atr14 || 1), 0) / hotTargets.length || 1;
      const adaptiveHotThreshold = DYNAMIC_HOT_THRESHOLD;
      
      // [v16.0] DYNAMIC SECTOR-AWARE SENSITIVITY
      const filteredHot = [];
      for (const t of hotTargets) {
        const { threshold, delta } = await getDynamicSymmetricThreshold(t.symbol);
        if (Math.abs(t.hotScore - 50) > delta) {
          filteredHot.push(t);
        }
      }

      filteredHot.sort((a, b) => Math.abs(b.hotScore - 50) - Math.abs(a.hotScore - 50))
        .slice(0, TOP_PHALANX_COUNT);

      const filtered = filteredHot.filter(target => {
        if (openSymbols.includes(target.symbol)) return false;
        return true;
      });

      const top15Targets = filtered.slice(0, TOP_PHALANX_COUNT);

      if (top15Targets.length > 0) {
        console.log(`[SCOUT] 🚀 Umbral adaptativo: ${adaptiveHotThreshold.toFixed(1)} | Enviando ${top15Targets.length} élite (de ${SYMBOLS_CRYPTO.length} activos)`);
        console.log(`[SCOUT] 📊 Top 15 Phalanx: ${top15Targets.map(t => t.symbol + ':' + t.hotScore.toFixed(1)).join(', ')}`);

        // ━━ OMNI-VOLATILITY v7.0 — ALIMENTAR ATR A REDIS ━━
        // Escribir ATR individual y ranking para las barreras del Analyst y RiskManager
        // TTL: 3600s (1h) — complementado por atr-backfill script al inicio
        try {
          const atrPipeline = redis.pipeline();
          for (const target of top15Targets) {
            const atrPercent = target.atr14 && target.price ? (target.atr14 / target.price) * 100 : 0;
            atrPipeline.set(`atr:${target.symbol}`, target.atr14.toFixed(6), 'EX', 3600);
            atrPipeline.set(`atr_pct:${target.symbol}`, atrPercent.toFixed(6), 'EX', 3600);
            atrPipeline.zadd('atr:ranked', atrPercent, target.symbol);
          }
          atrPipeline.expire('atr:ranked', 3600);
          await atrPipeline.exec();
        } catch (e) {
          // No interrumpir el flujo si Redis falla aquí
        }

        publishHotTargets(top15Targets, relevantTickers.length);
      }

      if (Math.random() > 0.8) {
        const randomScans = relevantTickers.slice(0, 3).map(t => `${t.s} (${t.c})`);
        redis.publish('SCOUT_TELEMETRY', JSON.stringify({
          message: `[SCOUT] Analizando sector: ${randomScans.join(', ')}...`,
          totalMonitored: SYMBOLS_CRYPTO.length,
          depthActive: USE_DEPTH_STREAM,
          depthConnections: depthConnections.length
        }));
      }

    } catch (err) {
      console.error('[SCOUT] Error procesando tickers:', err.message);
    }
  });

  ws.on('error', (err) => {
    console.error('[SCOUT] WS Error:', err.message);
    isConnected = false;
  });

  ws.on('close', () => {
    console.log('[SCOUT] ⚠️ WebSocket cerrado, intentando reconectar...');
    isConnected = false;
    if (reconnectTimeout) clearTimeout(reconnectTimeout);
    const delay = getExponentialBackoff(wsReconnectAttempts);
    console.log(`[SCOUT] ⏳ Próximo intento en ${Math.round(delay/1000)}s`);
    reconnectTimeout = setTimeout(connectWebSocket, delay);
  });
}

// ═══════════════════════════════════════════════════════════════════════
// MULTI-WS DEPTH STREAM ENGINE (4 WS connections — sharded)
// ═══════════════════════════════════════════════════════════════════════
const depthConnections = [];
const depthReconnectTimeouts = new Map();

function buildDepthStreamUrl(symbols) {
  const streams = symbols.map(s => `${s.toLowerCase()}@depth20@100ms`).join('/');
  return `${BINANCE_DEPTH_WS}?streams=${streams}`;
}

function connectDepthShard(shardIndex, symbols) {
  const url = buildDepthStreamUrl(symbols);
  console.log(`[SCOUT] 🔌 Depth Shard #${shardIndex + 1} conectando (${symbols.length} activos): ${symbols.slice(0, 5).join(',')}...`);
  
  const wsDepth = new WebSocket(url);
  
  wsDepth._shardIndex = shardIndex;
  wsDepth._symbols = symbols;
  wsDepth._isConnected = false;

  wsDepth.on('open', () => {
    console.log(`[SCOUT] ✅ Depth Shard #${shardIndex + 1} conectado (${symbols.length} activos)`);
    wsDepth._isConnected = true;
    const timeout = depthReconnectTimeouts.get(shardIndex);
    if (timeout) {
      clearTimeout(timeout);
      depthReconnectTimeouts.delete(shardIndex);
    }
  });

  wsDepth.on('message', (data) => {
    try {
      const message = JSON.parse(data.toString());
      const streamData = message.data;
      
      if (!streamData || !streamData.s) return;
      
      const symbol = streamData.s;
      
      if (!orderBooks.has(symbol)) {
        orderBooks.set(symbol, new OrderBook(symbol));
      }
      
      const orderBook = orderBooks.get(symbol);
      orderBook.updateFromDepth({
        bids: streamData.b,
        asks: streamData.a
      });
      
    } catch (err) {
      console.error(`[SCOUT] Error Depth Shard #${shardIndex + 1}:`, err.message);
    }
  });

  wsDepth.on('error', (err) => {
    console.error(`[SCOUT] Depth Shard #${shardIndex + 1} Error:`, err.message);
    wsDepth._isConnected = false;
  });

  wsDepth.on('close', () => {
    console.log(`[SCOUT] ⚠️ Depth Shard #${shardIndex + 1} cerrado, reconectando...`);
    wsDepth._isConnected = false;
    const timeout = setTimeout(() => connectDepthShardReplace(shardIndex, symbols), 5000);
    depthReconnectTimeouts.set(shardIndex, timeout);
  });

  return wsDepth;
}

function connectDepthShardReplace(shardIndex, symbols) {
  if (depthConnections[shardIndex]) {
    try { depthConnections[shardIndex].close(); } catch (_) {}
  }
  depthConnections[shardIndex] = connectDepthShard(shardIndex, symbols);
}

function connectAllDepthStreams() {
  if (!USE_DEPTH_STREAM) {
    console.log('[SCOUT] ℹ️ Depth stream deshabilitado (USE_DEPTH_STREAM=false)');
    return;
  }

  const numConnections = Math.min(NUM_DEPTH_CONNECTIONS, DEPTH_STREAM_SYMBOLS.length);
  const chunkSize = Math.ceil(DEPTH_STREAM_SYMBOLS.length / numConnections);
  
  console.log(`[SCOUT] 🌐 Iniciando ${numConnections} Depth Shards para ${DEPTH_STREAM_SYMBOLS.length} activos...`);

  for (let i = 0; i < numConnections; i++) {
    const chunk = DEPTH_STREAM_SYMBOLS.slice(i * chunkSize, (i + 1) * chunkSize);
    if (chunk.length === 0) break;
    const wsDepth = connectDepthShard(i, chunk);
    depthConnections.push(wsDepth);
  }
  
  console.log(`[SCOUT] ✅ ${depthConnections.length} Depth Shards inicializados`);
}

// ═══════════════════════════════════════════════════════════════════════
// FALLBACK POLLING & HEALTH
// ═══════════════════════════════════════════════════════════════════════
let wsFailureCount = 0;
const WS_FAILURE_THRESHOLD = 10; // Raised from 5: more patience before REST fallback

function startFallbackPolling() {
  if (fallbackTimer) clearInterval(fallbackTimer);
  console.log(`[SCOUT] 🔄 Fallback polling iniciado cada ${FALLBACK_INTERVAL_MS}ms`);
  fallbackTimer = setInterval(async () => {
    try {
      if (ws && ws.readyState === WebSocket.OPEN) {
        wsFailureCount = 0;
        // WS activo, sin acción
      } else {
        wsFailureCount++;
        console.log(`[SCOUT] ⚠️ WebSocket inactivo (intento #${wsFailureCount}), esperando reconexión...`);
        
        if (wsFailureCount >= WS_FAILURE_THRESHOLD && USE_REST_FALLBACK && !restPollingActive) {
          console.log('[SCOUT] 🔄 Activando REST fallback después de ' + wsFailureCount + ' fallos de WS');
          startRESTPolling();
        }
        
        // DON'T call connectWebSocket() here — the on('close') handler already
        // schedules reconnection via exponential backoff. Calling it here creates
        // duplicate connections that trigger Binance rate limits.
        // connectWebSocket(); ← REMOVED: was causing 700+ parallel reconnects
      }
      
      // Check depth shard health
      if (USE_DEPTH_STREAM) {
        for (let i = 0; i < depthConnections.length; i++) {
          const shard = depthConnections[i];
          if (!shard || shard.readyState !== WebSocket.OPEN) {
            console.log(`[SCOUT] ⚠️ Depth Shard #${i + 1} inactivo, reconectando...`);
            connectDepthShardReplace(i, shard?._symbols || []);
          }
        }
      }
    } catch (err) {
      console.error('[SCOUT] ❌ Fallback error:', err.message);
    }
  }, FALLBACK_INTERVAL_MS);
}

async function checkRedisHealth() {
  try {
    await redis.ping();
    return true;
  } catch {
    return false;
  }
}

// ═══════════════════════════════════════════════════════════════════════
// REST POLLING FALLBACK (NUEVO - Cuando WS falla)
// ═══════════════════════════════════════════════════════════════════════
const USE_REST_FALLBACK = process.env.USE_REST_FALLBACK !== 'false';
// FIXED: Raised from 2000ms to 30000ms to prevent Binance HTTP 418/400 (IP ban)
// Binance rate limit is 1200 requests/min. Using batching + delay for safety.
const REST_POLL_INTERVAL = parseInt(process.env.REST_POLL_INTERVAL) || 30000;
const BINANCE_REST_API = 'https://api.binance.com/api/v3/ticker/24hr';
// FIXED: Batching strategy to avoid HTTP 400 - request in chunks of 20 symbols
const BATCH_SIZE = 20;
const BATCH_DELAY_MS = 2000; // 2s delay between batches to respect rate limits

let restPollingActive = false;
let restPollingTimer = null;
let consecutiveErrors = 0; // FIXED: Track consecutive errors for exponential backoff
let currentBackoffMs = 0; // FIXED: Dynamic backoff

// FIXED: Batch processing to avoid HTTP 400 from rate limit
async function fetchPricesViaREST() {
  try {
    // Process symbols in batches to respect Binance rate limits
    const allResults = [];
    const symbols = SYMBOLS_CRYPTO;
    const batches = [];
    
    for (let i = 0; i < symbols.length; i += BATCH_SIZE) {
      batches.push(symbols.slice(i, i + BATCH_SIZE));
    }
    
    // Process each batch with delay
    for (let i = 0; i < batches.length; i++) {
      const batch = batches[i];
      const symbolsParam = JSON.stringify(batch);
      const url = `${BINANCE_REST_API}?symbols=${encodeURIComponent(symbolsParam)}`;
      
      const response = await httpGet(url);
      
      if (response.status !== 200) {
        // FIXED: Handle rate limit with exponential backoff
        if (response.status === 418 || response.status === 429 || response.status === 400) {
          consecutiveErrors++;
          const backoffTime = Math.min(300000, currentBackoffMs || 60000 * Math.pow(2, consecutiveErrors - 1));
          currentBackoffMs = backoffTime;
          console.log(`[SCOUT-REST] ⏳ Rate limit (HTTP ${response.status}). Error #${consecutiveErrors}. Esperando ${backoffTime/1000}s antes del próximo intento.`);
          stopRESTPolling();
          setTimeout(startRESTPolling, backoffTime);
          return;
        }
        throw new Error(`HTTP ${response.status}`);
      }
      
      // Reset error count on success
      consecutiveErrors = 0;
      currentBackoffMs = 0;
      
      const batchData = JSON.parse(response.data);
      if (Array.isArray(batchData)) {
        allResults.push(...batchData);
      }
      
      // FIXED: Delay between batches to avoid rate limit
      if (i < batches.length - 1) {
        await new Promise(r => setTimeout(r, BATCH_DELAY_MS));
      }
    }
    
    // FIXED: Use allResults instead of relevantTickers
    const relevantTickers = allResults;
    
    if (!Array.isArray(relevantTickers) || relevantTickers.length === 0) {
      console.log('[SCOUT-REST] ⚠️ Sin tickers relevantes');
      return;
    }

    const hotTargets = relevantTickers.map(t => {
      const price = parseFloat(t.lastPrice) || 0;
      const volume = parseFloat(t.quoteVolume) || 0;
      const priceChange = parseFloat(t.priceChangePercent) || 0;
      const hotScore = Math.min(100, Math.max(0, 50 + priceChange * 2 + Math.log10(volume + 1) * 0.5));
      
      return {
        symbol: t.symbol,
        price,
        volume,
        hotScore,
        atr14: price * 0.02,
        timestamp: Date.now(),
        depthMetrics: null
      };
    });

    const filteredHot = hotTargets
      .filter(t => t.hotScore > HOT_SCORE_THRESHOLD)
      .sort((a, b) => b.hotScore - a.hotScore)
      .slice(0, TOP_PHALANX_COUNT);

    if (filteredHot.length > 0) {
      console.log(`[SCOUT-REST] 📊 Enviando ${filteredHot.length} señales via REST`);
      publishHotTargets(filteredHot, relevantTickers.length);
    }
  } catch (err) {
    console.error('[SCOUT-REST] ❌ Error:', err.message);
  }
}

function startRESTPolling() {
  if (!USE_REST_FALLBACK) {
    console.log('[SCOUT-REST] ℹ️ REST fallback deshabilitado');
    return;
  }
  
  if (restPollingActive) return;
  
  restPollingActive = true;
  console.log(`[SCOUT-REST] 🚀 Polling REST iniciado cada ${REST_POLL_INTERVAL / 1000}s (${SYMBOLS_CRYPTO.length} símbolos)`);
  
  restPollingTimer = setInterval(fetchPricesViaREST, REST_POLL_INTERVAL);
  fetchPricesViaREST();
}

function stopRESTPolling() {
  if (restPollingTimer) {
    clearInterval(restPollingTimer);
    restPollingTimer = null;
  }
  restPollingActive = false;
  console.log('[SCOUT-REST] ⏹️ Polling REST detenido');
}

// ═══════════════════════════════════════════════════════════════════════
// MAIN — GLOBAL SWARM ACTIVATION
// ═══════════════════════════════════════════════════════════════════════
async function main() {
  await redis.connect();
  
  redisSubscriber.subscribe('WAR_ROOM_CONFIG', 'HUNT_STATUS_CHANGED');
  
  connectWebSocket();
  connectAllDepthStreams();
  startFallbackPolling();

  console.log('');
  console.log('═══════════════════════════════════════════════════════════════');
  console.log('[SCOUT] 🚀 FASE 10 — GLOBAL SWARM MODE ACTIVATED');
  console.log('═══════════════════════════════════════════════════════════════');
  console.log(`[SCOUT]    Crypto     : ${SYMBOLS_CRYPTO.length} activos`);
  console.log(`[SCOUT]    Forex      : ${SYMBOLS_FOREX.join(', ')}`);
  console.log(`[SCOUT]    Indices    : ${SYMBOLS_INDICES.join(', ')}`);
  console.log(`[SCOUT]    Futures    : ${SYMBOLS_FUTURES.join(', ')}`);
    console.log(`[SCOUT]    TOTAL      : ${ALL_SYMBOLS.length} activos`); // CORREGIDO: SYMBOLS_ENV → ALL_SYMBOLS
  console.log(`[SCOUT]    Depth WS   : ${USE_DEPTH_STREAM ? `${depthConnections.length} shards activos` : 'Deshabilitado'}`);
  console.log(`[SCOUT]    Phalanx    : Top-15`);
  console.log('═══════════════════════════════════════════════════════════════');
  console.log('');

  // Heartbeat every 10s + memory cleanup + Redis key for Watchdog
  setInterval(() => {
    const now = Date.now();
    cleanupOldHistory(now);
    
    if (redis.status === 'ready') {
      redis.set('scout:heartbeat', String(now), 'EX', 120).catch(() => {});
      const depthStatus = USE_DEPTH_STREAM 
        ? `Depth: ${depthConnections.filter(c => c?._isConnected).length}/${depthConnections.length} shards OK` 
        : 'Depth disabled';
      redis.publish('SYSTEM_HEARTBEAT', JSON.stringify({
        agent: 'scout',
        timestamp: now,
        phase: 10,
        status: isConnected ? `Cazando ${SYMBOLS_CRYPTO.length} activos... | ${depthStatus}` : `Reconectando a WS...`,
        metrics: {
          totalAssets: ALL_SYMBOLS.length,
          cryptoAssets: SYMBOLS_CRYPTO.length,
          depthShards: depthConnections.length,
          depthShardsOnline: depthConnections.filter(c => c?._isConnected).length,
          orderBooksActive: orderBooks.size,
          wsConnected: isConnected,
          priceHistoryEntries: priceHistory.size,
          memoryCleanup: true
        }
      }));
    }
  }, 10000);

  // ═══════════════════════════════════════════════════════════════════════
  // 🦅 CABEZA 2: MOTOR FINANCIERO TRADICIONAL (TRADFI)
  // ═══════════════════════════════════════════════════════════════════════
  const TRADFI_API_KEY = process.env.TRADFI_API_KEY || '';
  const TRADFI_POLL_INTERVAL = parseInt(process.env.TRADFI_POLL_INTERVAL) || 15000;
  const TRADFI_SYMBOLS = [...SYMBOLS_FOREX, ...SYMBOLS_INDICES, ...SYMBOLS_FUTURES];
  let tradFiRunning = false;
  let tradFiInitialized = false;
  
  async function fetchWithRetry(url, retries = 3, delay = 2000) {
    for (let i = 0; i < retries; i++) {
      try {
        const response = await httpGet(url);
        
        if (response.status === 429) {
          const retryAfter = response.headers['retry-after'] || delay;
          console.log(`[SCOUT-TRADFI] ⏳ Rate limit (429), esperando ${retryAfter}ms...`);
          await new Promise(r => setTimeout(r, parseInt(retryAfter)));
          continue;
        }
        
        if (response.status !== 200) {
          console.log(`[SCOUT-TRADFI] ⚠️ HTTP ${response.status} para ${url}`);
          await new Promise(r => setTimeout(r, delay));
          continue;
        }
        
        try {
          return { ok: true, json: () => JSON.parse(response.data) };
        } catch {
          return { ok: false };
        }
      } catch (e) {
        if (i === retries - 1) {
          console.log(`[SCOUT-TRADFI] ❌ Error fetching ${url}: ${e.message}`);
        }
        await new Promise(r => setTimeout(r, delay));
      }
    }
    return null;
  }
  
  async function scanTradFiMarket() {
    if (tradFiRunning || !TWELVEDATA_API_KEY) return;
    tradFiRunning = true;
    
    const tradFiThreshold = parseFloat(process.env.TRADFI_THRESHOLD) || 35;
    
    const allTradFiSymbols = [
      ...SYMBOLS_FOREX.filter(s => s),
      ...SYMBOLS_FUTURES.filter(s => s)
    ];
    
    const symbolsToQuery = allTradFiSymbols.map(s => {
      if (s.includes('/')) return s;
      if (s.length === 6) return `${s.slice(0,3)}/${s.slice(3,6)}`;
      return s;
    });
    
    console.log(`[SCOUT-TRADFI] 📡 Data Fusion Layer V2: ${symbolsToQuery.length} activos (Forex + Commodities)`);

    function translateToTwelveData(symbol) {
      if (symbol.includes('/')) return symbol;
      if (symbol.length === 6) return `${symbol.slice(0,3)}/${symbol.slice(3,6)}`;
      return symbol;
    }

    try {
      const tradFiTargets = [];
      const chunks = [];
      for (let i = 0; i < symbolsToQuery.length; i += 4) {
        chunks.push(symbolsToQuery.slice(i, i + 4));
      }
      
      for (const chunk of chunks) {
        const batchSymbols = chunk.map(s => translateToTwelveData(s)).join(',');
        const url = `https://api.twelvedata.com/quote?symbol=${encodeURIComponent(batchSymbols)}&apikey=${TWELVEDATA_API_KEY}`;
        
        const response = await fetchWithRetry(url, 3, 3000);
        
        if (response && response.ok) {
          const data = await response.json();
          const quotes = chunk.length === 1 ? { [chunk[0]]: data } : data;
          
          for (const symbol of chunk) {
            const tdSymbol = translateToTwelveData(symbol);
            const quoteData = quotes[tdSymbol];
            
            if (quoteData && quoteData.status !== "error" && quoteData.close) {
              const price = parseFloat(quoteData.close);
              const percentChange = parseFloat(quoteData.percent_change);
              
              if (isNaN(price) || isNaN(percentChange)) {
                console.log(`[SCOUT-TRADFI] ⚠️ NaN detectado en ${tdSymbol}, omitiendo`);
                continue;
              }

              const priceDelta = Math.abs(percentChange);
              const hotScore = Math.min(100, priceDelta * 100);
              
              console.log(`[SCOUT-TRADFI] DEBUG ${tdSymbol}: price=${price}, pct=${percentChange.toFixed(4)}, score=${hotScore.toFixed(2)}`);
              
              if (hotScore >= tradFiThreshold) {
                const signal = {
                  symbol: tdSymbol,
                  type: percentChange > 0 ? 'buy' : 'sell',
                  score: hotScore,
                  price: price,
                  changePercent: percentChange,
                  source: 'TWELVEDATA_TRADFI',
                  timestamp: Date.now()
                };
                
                await redis.hset(`signal:${tdSymbol.replace('/', '')}`, { 
                  symbol: signal.symbol,
                  type: signal.type,
                  score: signal.score.toString(), 
                  price: signal.price.toString(),
                  changePercent: signal.changePercent.toString(),
                  source: signal.source,
                  timestamp: signal.timestamp.toString()
                });
                await redis.expire(`signal:${tdSymbol.replace('/', '')}`, 300);
                await redis.set(`hotscore:FOREX:${tdSymbol.replace('/', '')}`, hotScore.toFixed(2), 'EX', 600);
                await redis.set(`price:FOREX:${tdSymbol.replace('/', '')}`, price.toFixed(price < 10 ? 5 : 2), 'EX', 600);
                
                tradFiTargets.push({
                  symbol: tdSymbol,
                  type: 'FOREX',
                  score: hotScore,
                  price: price,
                  changePercent: percentChange
                });
                
                // 🛡️ BLOQUEO TRADFI→PIPELINE: TradFi signals stored in Redis for dashboards only.
                // They must NOT enter the crypto trading pipeline (Scout→Analyst→Executor).
                // await redisPublisher.publish('SIGNAL_DETECTED', JSON.stringify(signal));
                console.log(`[SCOUT-TRADFI] 📊 ${tdSymbol} Score: ${hotScore.toFixed(2)} (dashboard only, no pipeline)`);
              }
            } else if (quoteData && quoteData.status === "error") {
              console.log(`[SCOUT-TRADFI] ⚠️ Ignorando ${tdSymbol}: ${quoteData.message}`);
            }
          }
        } else {
          console.log(`[SCOUT-TRADFI] ⚠️ HTTP ${response?.status || 'unknown'} para batch: ${chunk.join(',')}`);
        }
        
        await new Promise(r => setTimeout(r, 9000));
      }
      
      if (tradFiTargets.length > 0) {
        const sortedTargets = tradFiTargets.sort((a, b) => b.score - a.score);
        const topTargets = sortedTargets.slice(0, 15);
        
        await redis.del('phalanx:tradfi');
        for (const t of topTargets) {
          await redis.zadd('phalanx:tradfi', t.score, `${t.symbol}:${t.type}`);
        }
        
        await redisPublisher.publish('HOT_TARGETS_TRADFI', JSON.stringify({
          timestamp: Date.now(),
          targets: topTargets,
          totalCandidates: tradFiTargets.length,
          phase: 'FUSION_v2_BLINDADO'
        }));
        
        console.log(`[SCOUT-TRADFI] ✅ Phalanx TradFi: Top ${topTargets.length} activos de ${tradFiTargets.length} evaluados`);
      } else {
        console.log(`[SCOUT-TRADFI] ✅ Ráfaga completada. 0 activos sobre threshold ${tradFiThreshold}`);
      }
      
    } catch (error) {
      console.error('[SCOUT-TRADFI] ❌ Error en Data Fusion Layer:', error.message);
    }
    
    tradFiRunning = false;
  }
  
  // ============================================================================
  // 🦅 DATA FUSION LAYER V2: YAHOO FINANCE TRADFI HUNTER
  // ============================================================================
  const TRADFI_INDICES = [
    { symbol: '%5EGSPC', name: 'S&P 500', displayName: 'SPX' },
    { symbol: '%5ENDX', name: 'Nasdaq 100', displayName: 'NDX' },
    { symbol: '%5EDJI', name: 'Dow Jones', displayName: 'DJI' }
  ];
  
  async function fetchTradFiIndices() {
    console.log(`[SCOUT-TRADFI-IDX] 🦅 Escaneando Índices Globales vía Yahoo Finance...`);
    const tradFiThreshold = parseFloat(process.env.TRADFI_THRESHOLD) || 35;
    const results = [];
    
    for (const index of TRADFI_INDICES) {
      try {
        const url = `https://query1.finance.yahoo.com/v8/finance/chart/${index.symbol}?interval=1d&range=1d`;
        
        const response = await fetch(url, {
          headers: { 'User-Agent': 'Mozilla/5.0' },
          timeout: 10000
        });
        
        if (!response.ok) {
          console.warn(`[SCOUT-TRADFI-IDX] ⚠️ Falla en ${index.name}: Status ${response.status}`);
          continue;
        }

        const data = await response.json();
        
        if (data?.chart?.result?.[0]?.meta) {
          const meta = data.chart.result[0].meta;
          const price = meta.regularMarketPrice || 0;
          const previousClose = meta.previousClose || meta.chartPreviousClose || price;
          const changePercent = previousClose > 0 ? ((price - previousClose) / previousClose) * 100 : 0;
          
          if (price === 0 || isNaN(price)) {
            console.log(`[SCOUT-TRADFI-IDX] ⚠️ Datos inválidos para ${index.name}`);
            continue;
          }

          const priceDelta = Math.abs(changePercent);
          const hotScore = Math.min(100, priceDelta * 50 + 30);
          
          console.log(`[SCOUT-TRADFI-IDX] 🎯 ${index.name} | Precio: ${price.toFixed(2)} | Cambio: ${changePercent.toFixed(2)}% | Score: ${hotScore.toFixed(2)}`);
          
          if (hotScore >= tradFiThreshold) {
            const signal = {
              symbol: index.displayName,
              fullSymbol: index.symbol,
              name: index.name,
              type: changePercent > 0 ? 'buy' : 'sell',
              score: hotScore,
              price: price,
              changePercent: changePercent,
              source: 'YAHOO_FINANCE',
              timestamp: Date.now()
            };
            
            await redis.hset(`signal:INDICES:${index.displayName}`, {
              symbol: signal.symbol,
              name: signal.name,
              type: signal.type,
              score: signal.score.toString(),
              price: signal.price.toString(),
              changePercent: signal.changePercent.toString(),
              source: signal.source,
              timestamp: signal.timestamp.toString()
            });
            await redis.expire(`signal:INDICES:${index.displayName}`, 300);
            await redis.set(`hotscore:INDICES:${index.displayName}`, hotScore.toFixed(2), 'EX', 600);
            await redis.set(`price:INDICES:${index.displayName}`, price.toFixed(2), 'EX', 600);
            
            // 🛡️ BLOQUEO INDICES→PIPELINE: Index signals stored in Redis for dashboards only.
            // SPX/NDX/DJI cannot be traded on Bybit. No pipeline injection.
            // await redisPublisher.publish('SIGNAL_DETECTED', JSON.stringify(signal));
            console.log(`[SCOUT-TRADFI-IDX] 📊 ${index.displayName} Score: ${hotScore.toFixed(2)} (dashboard only, no pipeline)`);
            
            results.push(signal);
          }
        }

        await new Promise(r => setTimeout(r, 1000));

      } catch (error) {
        console.error(`[SCOUT-TRADFI-IDX] ❌ Error con ${index.name}:`, error.message);
      }
    }
    
    if (results.length > 0) {
      console.log(`[SCOUT-TRADFI-IDX] ✅ ${results.length} índice(s) sobre threshold`);
    } else {
      console.log(`[SCOUT-TRADFI-IDX] ℹ️ 0 índices sobre threshold (threshold: ${tradFiThreshold})`);
    }
    
    return results;
  }
  
  const TWELVEDATA_API_KEY = process.env.TWELVEDATA_API_KEY || '';
  const FINNHUB_API_KEY = process.env.FINNHUB_API_KEY || '';
  const POLYGON_API_KEY = process.env.POLYGON_API_KEY || '';
  const POLYGON_BASE_URL = 'https://api.polygon.io';
  const BINANCE_DEMO_API = 'https://testnet.binance.vision';
  
  async function fetchBinanceSpotData() {
    if (tradFiRunning) return;
    tradFiRunning = true;
    
    const tradFiThreshold = parseFloat(process.env.TRADFI_THRESHOLD) || 35;
    const cryptoSymbols = SYMBOLS_CRYPTO.filter(s => s.includes('USDT'));
    
    console.log(`[SCOUT-BINANCE] 📡 Escaneando ${cryptoSymbols.length} cryptos via Binance Spot Demo API...`);
    
    try {
      for (const symbol of cryptoSymbols) {
        try {
          const url = `${BINANCE_DEMO_API}/api/v3/ticker/24hr?symbol=${symbol}`;
          const response = await fetchWithRetry(url, 2, 200);
          
          if (response && response.ok) {
            const data = response.json;
            if (data && data.priceChangePercent) {
              const changePercent = parseFloat(data.priceChangePercent);
              const price = parseFloat(data.lastPrice);
              const priceDelta = Math.abs(changePercent);
              const volume = parseFloat(data.quoteVolume) || 0;
              const volumeFactor = Math.log10(Math.max(volume, 1000000)) / 6;
              const hotScore = Math.min(100, (priceDelta * 15) + (volumeFactor * 5) + 50);
              
              if (hotScore >= tradFiThreshold) {
                const signal = {
                  symbol: symbol,
                  type: changePercent > 0 ? 'buy' : 'sell',
                  score: hotScore,
                  price: price,
                  changePercent: changePercent,
                  source: 'BINANCE_SPOT_DEMO',
                  timestamp: Date.now()
                };
                
                await redis.hset(`signal:${symbol}`, {
                  symbol: signal.symbol,
                  type: signal.type,
                  score: signal.score.toString(),
                  price: signal.price.toString(),
                  changePercent: signal.changePercent.toString(),
                  source: signal.source,
                  timestamp: signal.timestamp.toString()
                });
                await redis.expire(`signal:${symbol}`, 300);
                
                await redisPublisher.publish('SIGNAL_DETECTED', JSON.stringify(signal));
                console.log(`[SCOUT-BINANCE] 🎯 ${symbol} | Score: ${hotScore.toFixed(2)} | ${changePercent > 0 ? '📈' : '📉'} ${changePercent.toFixed(2)}% | Vol: \$${(volume/1000000).toFixed(1)}M`);
              }
            }
          }
        } catch (e) {}
        
        await new Promise(r => setTimeout(r, 50));
      }
      
      console.log(`[SCOUT-BINANCE] ✅ Scan completado para ${cryptoSymbols.length} cryptos`);
    } catch (error) {
      console.error('[SCOUT-BINANCE] ❌ Error:', error.message);
    }
    
    tradFiRunning = false;
  }
  
  if (BINANCE_DEMO_API) {
    console.log(`[SCOUT-BINANCE] 📡 Binance Spot Demo API listo (backup crypto)`);
    setInterval(fetchBinanceSpotData, 30000);
    setTimeout(fetchBinanceSpotData, 10000);
  }
  
  if (TWELVEDATA_API_KEY) {
    console.log(`[SCOUT-TRADFI] 📡 Motor TwelveData Listo. Ráfaga activa.`);
    setInterval(scanTradFiMarket, 60000);
    setTimeout(scanTradFiMarket, 5000);
  } else if (FINNHUB_API_KEY) {
    console.log(`[SCOUT-TRADFI] 📡 Finnhub activo (${TRADFI_SYMBOLS.length} activos TradFi)`);
  }
  
  console.log(`[SCOUT-TRADFI-IDX] 🦅 Yahoo Finance Indices Hunter activo (S&P 500, Nasdaq, Dow Jones)`);
  setInterval(fetchTradFiIndices, 60000);
  setTimeout(fetchTradFiIndices, 3000);

  // Redis health check every 30s
  setInterval(async () => {
    const redisOk = await checkRedisHealth();
    if (!redisOk) {
      console.error('[SCOUT] ❌ Redis no disponible, reconectando...');
      await redis.connect();
    }
  }, 30000);

  // Graceful shutdown
  const shutdown = async (signal) => {
    console.log(`[SCOUT] 🛑 ${signal} recibido, cerrando ${1 + depthConnections.length} conexiones WS...`);
    if (fallbackTimer) clearInterval(fallbackTimer);
    stopRESTPolling();
    if (ws) ws.close();
    depthConnections.forEach(c => { if (c) c.close(); });
    depthReconnectTimeouts.forEach(t => clearTimeout(t));
    await redis.quit();
    process.exit(0);
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

main().catch(err => {
  console.error('[SCOUT] Error fatal:', err);
  process.exit(1);
});