
import multiExchangeEngine from '../engine/multiExchangeEngine.js';
import tradeJournalService from '../services/tradeJournalService.js';
import emailSentinel from '../utils/emailSentinel.js';
import { predictMakerPreference } from '../utils/feeIntelligence.js';
import { getSharedClient, getSharedSubscriber, getSharedPublisher } from '../utils/redisClient.js';
const _gsRedis = getSharedClient();  // [LEY 10] Ghost Sniper metrics
import { 
  calculateTitaniumPositionSize, 
  syncTitaniumState, 
  updateTitaniumState,
  updateStairLock,
  loadStairLock,
  currentBalance,
  highWaterMark,
  BERSERKER_CONFIG,
  logBerserkerTelemetry,
  // ⚡ TRINITY OMEGA PROTOCOL v1.0
  OMEGA_EXIT_CONFIG,
  calculateATRTrailingShield,
  calculateSMCFrontRunTP,
  checkOracleVeto,
  // 🛡️ MARGIN SHIELD v10.13
  checkSwarmMarginExposure,
} from './riskManager.js';

const EXECUTOR_MODE = process.env.EXECUTOR_MODE || 'LIVE';
const REDIS_PREFIX = `executor:live`;
const OPEN_TRADES_SET = `${REDIS_PREFIX}:open_trades`;

const log = (msg, d = '') => console.log(`[${new Date().toISOString()}] [EXECUTOR:${EXECUTOR_MODE}] ${msg}`, d || '');

// ━━ OMNI-RECOVERY V7.2: BLINDAJE GLOBAL TOTAL ━━
// ABSORBER TODOS LOS ERRORES - NUNCA TERMINAR EL PROCESO
process.on('unhandledRejection', (reason, promise) => {
  log(`🛡️ [SAFE] Unhandled Rejection ABSORBIDA:`, reason?.message || reason);
});

process.on('uncaughtException', (err) => {
  log(`🛡️ [SAFE] Uncaught Exception ABSORBIDA (NO CRASH): ${err.message}`);
  // NUNCA llamar a gracefulShutdown - absorber TODO
  // El proceso debe seguir vivo a cualquier costo
  // 📧 EMAIL SENTINEL: Notificar al CEO de excepción crítica
  emailSentinel.notifyException(err).catch(() => {});
});

const MAX_CONCURRENT_TRADES = parseInt(process.env.MAX_CONCURRENT_TRADES);
if (isNaN(MAX_CONCURRENT_TRADES)) throw new Error('Missing required env var: MAX_CONCURRENT_TRADES');
const POSITION_SIZE_USD = parseFloat(process.env.POSITION_SIZE_USD);
if (isNaN(POSITION_SIZE_USD)) throw new Error('Missing required env var: POSITION_SIZE_USD');
const STALE_TRADE_THRESHOLD_MS = 24 * 60 * 60 * 1000;
const MAX_LEVERAGE = parseInt(process.env.MAX_LEVERAGE);
if (isNaN(MAX_LEVERAGE)) throw new Error('Missing required env var: MAX_LEVERAGE');

// ━━ OMNI-RECOVERY V7.1 ━━
let isShuttingDown = false;
let activeTradeWrites = 0;

// 🔒 TITANIUM LEASH v10.11 — REDIS MUTEX for Race Condition Prevention
// Using Distributed Atomic Lock via Redis INCR instead of RAM

// Función para backoff exponencial
// [v10.15 OMEGA-ALPHA] atrValue, avgATR14 for dynamic leverage engine
async function executeWithRetry(symbol, direction, qty, price, type, isLive, maxRetries = 5, sl = null, tp = null, atrValue = 0, avgATR14 = 0) {
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      // [v13.8 L1-FIRE-CHECK] Forward atrValue/avgATR14 for dynamic leverage calculation
      const result = await multiExchangeEngine.executeOrder(symbol, direction, qty, price, type, sl, tp, atrValue, avgATR14);
      if (result === null) {
        log(`⚠️ [RETRY] ${symbol} | Intento ${attempt}/${maxRetries} | Ejecución devolvió null`);
        await new Promise(r => setTimeout(r, 2000 * attempt));
        continue;
      }
      return result;
    } catch (err) {
      log(`❌ [RETRY] ${symbol} | Intento ${attempt}/${maxRetries} | Error: ${err.message}`);
      if (attempt === maxRetries) return null;
      await new Promise(r => setTimeout(r, 2000 * attempt));
    }
  }
  return null;
}

// ═══════════════════════════════════════════════════════════════════════════
// [LEY 5][LEY 6] MAKER PREFERENCE ENGINE v11.4.0
// Attempts a LIMIT order first when fees warrant it. If the limit doesn't fill
// within MAKER_LIMIT_TIMEOUT_MS, falls back to atomic MARKET+SL/TP (STOP_LOSS).
//
// LEY 4 compliance: If limit fills, SL/TP is attached via TradingStop immediately.
// No position is left unprotected. Same pattern as BERSERKER limit orders.
// LEY 6: No ghost trades. Cancel-on-timeout ensures no orphaned limit orders.
// ═══════════════════════════════════════════════════════════════════════════
const MAKER_LIMIT_TIMEOUT_MS = parseInt(process.env.MAKER_LIMIT_TIMEOUT_MS) || 5000;
const MAKER_SPREAD_OFFSET_PCT = parseFloat(process.env.MAKER_SPREAD_OFFSET_PCT) || 0.0001; // 0.01% inside spread

async function placeOrderWithFeeOptimization(symbol, direction, quantity, entryPrice, stopLoss, takeProfit, atrValue, avgATR14, spread) {
  const feeOpt = await predictMakerPreference({
    symbol,
    atrValue: parseFloat(atrValue) || 0,
    entryPrice: parseFloat(entryPrice) || 0,
    positionSizeUSD: parseFloat(quantity) * parseFloat(entryPrice),
    spread: parseFloat(spread) || 0,
    redis: null
  });

  if (!feeOpt.shouldTryMaker) {
    _gsRedis.incr('metrics:ghost_maker_skips').catch(() => {});
    log(`[GHOST-SNIPER] SKIP | ${symbol} | Maker SKIP: ${feeOpt.reason} | Direct MARKET+SL/TP`);
    return null;
  }

  const dynamicTimeout = multiExchangeEngine.getDynamicTimeout(
    parseFloat(atrValue) || 0,
    parseFloat(avgATR14) || 0,
    parseFloat(entryPrice) || 0
  );

  log(`[GHOST-SNIPER] ATTEMPT | ${symbol} | DynamicTimeout: ${dynamicTimeout}ms | razón: ${feeOpt.reason}`);

  for (let attempt = 1; attempt <= 2; attempt++) {
    let limitResult;
    try {
      limitResult = await executeWithRetry(
        symbol, direction, quantity, null,
        'LIMIT_MAKER_DYNAMIC', true, 1,
        stopLoss, takeProfit, parseFloat(atrValue || 0), parseFloat(avgATR14 || 0)
      );

      if (limitResult && (limitResult.status === 'closed' || limitResult.filled || limitResult.status === 'FILLED')) {
        const fillPrice = limitResult.price || limitResult.average || entryPrice;
        const savedFee = Math.abs(quantity * fillPrice) * 0.00035;
        _gsRedis.incrbyfloat('metrics:ghost_saved_fees_usd', savedFee).catch(() => {});
        log(`[GHOST-SNIPER] ✅ FEE-OPT FILLED | ${symbol} | ${direction} | ${quantity.toFixed(4)} @ $${fillPrice} | saved: $${savedFee.toFixed(2)}`);
        return limitResult;
      }

      if (limitResult && limitResult.status === 'POST_ONLY_REJECTED') {
        log(`[GHOST-SNIPER] ↻ FEE-OPT REJECTED | ${symbol} | intento: ${attempt}/2 | recalculando...`);
        await new Promise(r => setTimeout(r, 200));
        continue;
      }
    } catch (limitErr) {
      log(`[GHOST-SNIPER] ⚠️ FEE-OPT error | ${symbol} | intento: ${attempt}/2 | ${limitErr.message}`);
    }

    await new Promise(r => setTimeout(r, dynamicTimeout));

    if (limitResult && (limitResult.status === 'closed' || limitResult.status === 'FILLED' || limitResult.filled)) {
      log(`[GHOST-SNIPER] ✅ FEE-OPT FILLED after wait | ${symbol}`);
      return limitResult;
    }
  }

  log(`[GHOST-SNIPER] 🔄 FEE-OPT fallback | ${symbol} | ambos intentos agotados | MARKET+SL/TP`);
  return null;
}

// ━━ OMNI-BERSERKER V9.0 CONFIG ━━
const BERSERKER_MODE = process.env.BERSERKER_MODE === 'true';
const BERSERKER_LEVERAGE = BERSERKER_MODE ? BERSERKER_CONFIG.LEVERAGE_BONUS : MAX_LEVERAGE;
const BERSERKER_LIMIT_ORDERS = BERSERKER_CONFIG.LIMIT_ORDERS;
const ORDER_DIST = BERSERKER_CONFIG.ORDER_DISTRIBUTION;

// ━━ OMNI-BERSERKER V9.0: Función de Órdenes Límite Fraccionadas ━━
// Infiltración Maker: 3 órdenes límite en vez de mercado
async function executeBerserkerLimitOrders(symbol, direction, totalQuantity, entryPrice, stopLoss, orderBlockData, takeProfit = null) {
  const results = [];
  const filledQty = { total: 0, prices: [] };
  
  // Distribución: 30% inicio, 30% medio, 40% profundo
  const orderPrices = [];
  
  if (direction === 'buy' || direction === 'LONG') {
    // Para LONG: precios por debajo del entry, dentro del Order Block
    const buffer = entryPrice * BERSERKER_CONFIG.ORDER_BLOCK_BUFFER_PCT;
    const blockTop = orderBlockData?.top || entryPrice;
    const blockBottom = orderBlockData?.bottom || (entryPrice * 0.995);
    
    // Orden 1 (30%): Inicio del bloque (más cerca del top)
    orderPrices.push(blockTop - buffer * 2);
    // Orden 2 (30%): Medio del bloque
    orderPrices.push((blockTop + blockBottom) / 2);
    // Orden 3 (40%): Extremo profundo (más cerca del bottom)
    orderPrices.push(blockBottom + buffer);
  } else {
    // Para SHORT: precios por encima del entry, dentro del Order Block
    const buffer = entryPrice * BERSERKER_CONFIG.ORDER_BLOCK_BUFFER_PCT;
    const blockTop = orderBlockData?.top || (entryPrice * 1.005);
    const blockBottom = orderBlockData?.bottom || entryPrice;
    
    // Orden 1 (30%): Inicio del bloque (más cerca del bottom)
    orderPrices.push(blockBottom + buffer * 2);
    // Orden 2 (30%): Medio del bloque
    orderPrices.push((blockTop + blockBottom) / 2);
    // Orden 3 (40%): Extremo profundo (más cerca del top)
    orderPrices.push(blockTop - buffer);
  }
  
  const qtys = [
    totalQuantity * ORDER_DIST.BLOCK_START,
    totalQuantity * ORDER_DIST.BLOCK_MID,
    totalQuantity * ORDER_DIST.BLOCK_DEEP
  ];
  
  log(`🔥 [BERSERKER] 📋 Plan de órdenes límite | ${symbol} ${direction}`);
  log(`🔥 [BERSERKER] Ord1: ${qtys[0].toFixed(4)} @ ${orderPrices[0].toFixed(4)}`);
  log(`🔥 [BERSERKER] Ord2: ${qtys[1].toFixed(4)} @ ${orderPrices[1].toFixed(4)}`);
  log(`🔥 [BERSERKER] Ord3: ${qtys[2].toFixed(4)} @ ${orderPrices[2].toFixed(4)}`);
  
  // Ejecutar las 3 órdenes límite secuencialmente
  for (let i = 0; i < BERSERKER_LIMIT_ORDERS; i++) {
    try {
      const orderResult = await executeWithRetry(
        symbol,
        direction,
        qtys[i],
        orderPrices[i],
        'LIMIT_MAKER',
        true,
        5,
        stopLoss,
        takeProfit
      );
      
      if (!orderResult) {
        log(`🔥 [BERSERKER] ⚠️ Orden ${i + 1} fallida (null result). Continuando...`);
        results.push({ orderNum: i + 1, error: 'null result' });
        continue;
      }
      
      if (orderResult.filled || orderResult.status === 'FILLED') {
        filledQty.total += qtys[i];
        filledQty.prices.push(orderPrices[i]);
        log(`🔥 [BERSERKER] ✅ Orden ${i + 1} LLENA | ${qtys[i].toFixed(4)} @ ${orderPrices[i].toFixed(4)}`);
      } else {
        log(`🔥 [BERSERKER] ⏳ Orden ${i + 1} PENDIENTE | ${qtys[i].toFixed(4)} @ ${orderPrices[i].toFixed(4)}`);
        // Intentar cancelar y ejecutar a mercado si no se llena
        try {
          await multiExchangeEngine.cancelOrder(symbol, orderResult.orderId);
        } catch (e) { /* Ignore */ }
      }
      
      results.push({
        orderNum: i + 1,
        qty: qtys[i],
        price: orderPrices[i],
        status: orderResult.filled ? 'FILLED' : 'PENDING'
      });
    } catch (e) {
      log(`🔥 [BERSERKER] ❌ Error orden ${i + 1}: ${e.message}`);
      results.push({ orderNum: i + 1, error: e.message });
    }
  }
  
  // Calcular precio promedio de entrada
  const avgPrice = filledQty.prices.length > 0
    ? filledQty.prices.reduce((a, b) => a + b, 0) / filledQty.prices.length
    : entryPrice;
  
  return {
    filled: filledQty.total > 0,
    totalFilled: filledQty.total,
    avgEntryPrice: avgPrice,
    orders: results,
    mode: 'BESERKER_LIMIT'
  };
}

// ━━ Verificar volumen institucional para activar Berserker Mode ━━
async function checkInstitutionalVolume(symbol) {
  try {
    const volumeData = await this.redisCmd.get(`smc:volume:${symbol}`);
    if (volumeData) {
      const vol = JSON.parse(volumeData);
      const institutionalFlow = parseFloat(vol.institutionalFlow) || 0;
      return institutionalFlow > BERSERKER_CONFIG.VOLUME_THRESHOLD;
    }
  } catch (e) { /* Ignore */ }
  return false;
}

// El mercado da el slippage natural — no aplicar cálculo artificial en LIVE
const SLIPPAGE_ATR_MULTIPLIER = 0.02;

// ━━ GHOST SNIPER ELITE v1.0 — ZERO-FEE DOCTRINE [LEY 5][LEY 6] ━━
// FASE Q: Q-Learning feedback loop — cada fill/rejection/abort retroalimenta selflearning:q_table
// Cognitive Chase: 2x Maker attempts + Smart Fallback to MARKET
// Post-Only rejection is NOT a failure — it's an expected Hyperliquid response
// when the order would cross the spread. We recalculate and retry immediately.
const GHOST_SNIPER_CONFIG = {
  MAX_MAKER_ATTEMPTS: 3,
  SMART_FALLBACK_CONFIDENCE: 0.70,
  SMART_FALLBACK_SLIPPAGE_BPS: 0.0008,
  FILL_PROB_HISTORY_KEY: 'ghost:fill_prob',
};

async function updateGhostSniperQLearning(symbol, reward, outcome) {
  try {
    // [FASE Q] Adaptive Learning Rate: escalar reward según volatilidad (ATR)
    let atrScale = 1.0;
    try {
      const atrRaw = await _gsRedis.get(`atr:${symbol}`).catch(() => null);
      const atr14Raw = await _gsRedis.get(`atr:avg14:${symbol}`).catch(() => null);
      if (atrRaw && atr14Raw && parseFloat(atr14Raw) > 0) {
        const atrRatio = parseFloat(atrRaw) / parseFloat(atr14Raw);
        if (atrRatio > 2.0) atrScale = 0.7;
        else if (atrRatio < 0.5) atrScale = 1.3;
      }
    } catch (_) {}
    const adjustedReward = reward * atrScale;
    await _gsRedis.hincrbyfloat('selflearning:q_table', `ghost:${symbol}`, adjustedReward);
    _gsRedis.incr(`metrics:ghost_q_${outcome}`).catch(() => {});
  } catch (_) { /* non-blocking */ }
}

async function ghostSniperEntry(symbol, direction, qty, entryPrice, stopLoss, takeProfit, atrValue, avgATR14, hotScore = 75) {
  const isLive = true;
  const confidence = hotScore / 100;

  // [FASE Q] Ajustar MAX_MAKER_ATTEMPTS según Q-Value (historial de fills)
  let ghostQ = 0;
  try {
    const qRaw = await _gsRedis.hget('selflearning:q_table', `ghost:${symbol}`);
    ghostQ = qRaw ? parseFloat(qRaw) : 0;
  } catch (_) {}
  let maxMakerAttempts = GHOST_SNIPER_CONFIG.MAX_MAKER_ATTEMPTS;
  if (ghostQ > 0.5) {
    maxMakerAttempts = 3;
  } else if (ghostQ < -0.3) {
    maxMakerAttempts = 2;
  }
  if (maxMakerAttempts !== GHOST_SNIPER_CONFIG.MAX_MAKER_ATTEMPTS) {
    log(`[FASE Q] ⚙️ ${symbol} | Q=${ghostQ.toFixed(2)} | MAX_MAKER_ATTEMPTS: ${GHOST_SNIPER_CONFIG.MAX_MAKER_ATTEMPTS} → ${maxMakerAttempts}`);
  }

  // [FASE Q] Auto-tuning del confidence_threshold para Smart Fallback según Q-Value
  let dynamicFallbackConfidence = GHOST_SNIPER_CONFIG.SMART_FALLBACK_CONFIDENCE;
  if (ghostQ > 0.5) {
    dynamicFallbackConfidence = 0.70;
  } else if (ghostQ < -0.3) {
    dynamicFallbackConfidence = 0.50; // v18.7: 0.55→0.50 — más agresivo en castigadas
  }
  if (ghostQ < -1.0) {
    dynamicFallbackConfidence = 0.40; // v18.7: 0.45→0.40 — cazar más a mercado si Q muy negativa
  }
  _gsRedis.set('selflearning:ghost_confidence_threshold', dynamicFallbackConfidence.toString()).catch(() => {});

  log(`[GHOST-SNIPER] INICIO | ${symbol} | ${direction} | ${qty.toFixed(4)} | confianza: ${(confidence * 100).toFixed(0)}% | Q: ${ghostQ.toFixed(2)} | attempts: ${maxMakerAttempts} | fbThreshold: ${(dynamicFallbackConfidence * 100).toFixed(0)}%`);

  for (let attempt = 1; attempt <= maxMakerAttempts; attempt++) {
    _gsRedis.incr('metrics:ghost_maker_attempts').catch(() => {});
    const timeout = multiExchangeEngine.getDynamicTimeout(atrValue, avgATR14, entryPrice);

    const makerResult = await executeWithRetry(
      symbol, direction, qty, null,
      'LIMIT_MAKER_DYNAMIC', isLive, 1,
      stopLoss, takeProfit, parseFloat(atrValue || 0), parseFloat(avgATR14 || 0)
    );

    if (makerResult && (makerResult.status === 'closed' || makerResult.status === 'FILLED' || makerResult.filled)) {
      _gsRedis.incr('metrics:ghost_maker_fills').catch(() => {});
      const fillPrice = makerResult.price || makerResult.average || entryPrice;
      const savedFee = Math.abs(qty * fillPrice) * 0.00035;
      _gsRedis.incrbyfloat('metrics:ghost_saved_fees_usd', savedFee).catch(() => {});
      _gsRedis.set('ghost_sniper:last_entry', JSON.stringify({ symbol, direction, strategy: 'MAKER_FILL', confidence, timestamp: Date.now() })).catch(() => {});
      log(`[GHOST-SNIPER] ✅ MAKER FILL | ${symbol} | intento: ${attempt}/${maxMakerAttempts} | tipo: MAKER | fillProb: ${(confidence * 100).toFixed(0)}% | saved: $${savedFee.toFixed(2)}`);
      updateGhostSniperQLearning(symbol, 1.0, 'fill');
      return makerResult;
    }

    if (makerResult && makerResult.status === 'POST_ONLY_REJECTED') {
      _gsRedis.incr('metrics:ghost_maker_rejections').catch(() => {});
      const offset = makerResult._makerDebug?.makerPrice || 0;
      log(`[GHOST-SNIPER] ↻ REJECTED | ${symbol} | intento: ${attempt}/${maxMakerAttempts} | tipo: MAKER | estado: POST-ONLY RECHAZADO | offset: $${offset} | recalculando...`);
      await new Promise(r => setTimeout(r, 200));
      continue;
    }

    if (makerResult && makerResult.status === 'Q_SKIP_MAKER') {
      _gsRedis.incr('metrics:ghost_q_skip_maker').catch(() => {});
      log(`[GHOST-SNIPER] ⏩ Q_SKIP_MAKER | ${symbol} | Q=${(makerResult._qValue || 0).toFixed(2)} < -1.0 | saltando a fallback`);
      break;
    }

    log(`[GHOST-SNIPER] ⏳ TIMEOUT | ${symbol} | intento: ${attempt}/${maxMakerAttempts} | tipo: MAKER | timeout: ${timeout}ms`);
    await new Promise(r => setTimeout(r, 200));
  }

  // [LEY 6] Cancel any unfilled resting limit orders to prevent ghost trade leaks
  try {
    const openOrders = await multiExchangeEngine.hyperliquid.fetchOpenOrders(symbol).catch(() => []);
    for (const o of openOrders) {
      if (o.type === 'limit' || o.side === direction) {
        try { await multiExchangeEngine.hyperliquid.cancelOrder(o.id, symbol); } catch (_) {}
      }
    }
  } catch (_) {}

  // Smart Fallback Evaluation
  const fillProb = Math.min(confidence, 0.92);
  log(`[GHOST-SNIPER] EVALUANDO FALLBACK | ${symbol} | confianza: ${(confidence * 100).toFixed(0)}% | fillProb: ${(fillProb * 100).toFixed(0)}% | umbral: ${(dynamicFallbackConfidence * 100).toFixed(0)}% | Q-adjusted`);

  if (confidence >= dynamicFallbackConfidence) {
    _gsRedis.incr('metrics:ghost_smart_fallbacks').catch(() => {});
    _gsRedis.set('ghost_sniper:last_entry', JSON.stringify({ symbol, direction, strategy: 'SMART_FALLBACK', confidence, timestamp: Date.now() })).catch(() => {});
    log(`[GHOST-SNIPER] 🚀 SMART FALLBACK | ${symbol} | tipo: MARKET | slippageMax: ${(GHOST_SNIPER_CONFIG.SMART_FALLBACK_SLIPPAGE_BPS * 100).toFixed(2)}% | razón: momentum alto`);
    updateGhostSniperQLearning(symbol, -0.3, 'rejection');
    return await executeWithRetry(symbol, direction, qty, null, 'STOP_LOSS', isLive, 3, stopLoss, takeProfit, parseFloat(atrValue || 0), parseFloat(avgATR14 || 0));
  }

  _gsRedis.incr('metrics:ghost_aborts').catch(() => {});
  _gsRedis.set('ghost_sniper:last_entry', JSON.stringify({ symbol, direction, strategy: 'ABORT', confidence, timestamp: Date.now() })).catch(() => {});
  log(`[GHOST-SNIPER] 🛑 ABORT | ${symbol} | razón: fillProb ${(fillProb * 100).toFixed(0)}% < umbral ${(dynamicFallbackConfidence * 100).toFixed(0)}% | Q-adjusted | libro seco / señal débil`);
  updateGhostSniperQLearning(symbol, -0.5, 'abort');
  return null;
}

const tradeMutex = new Map();

// ━━ ANTI-BURST GATE v10.1: Sequential Trade Processing ━━
// Prevents race condition where N signals arrive simultaneously,
// all read openCount=0, and all bypass MAX_CONCURRENT_TRADES.
// This queue ensures executeTrade() runs sequentially.
let _tradeQueueBusy = false;
const _tradeQueue = [];

async function enqueueTradeExecution(executor, data) {
  return new Promise((resolve) => {
    _tradeQueue.push({ executor, data, resolve });
    _drainTradeQueue();
  });
}

async function _drainTradeQueue() {
  
  _tradeQueueBusy = true;
  
  while (_tradeQueue.length > 0) {
    const { executor, data, resolve } = _tradeQueue.shift();
    try {
      await executor.executeTrade(data);
    } catch (err) {
      log(`❌ [QUEUE] Error procesando trade ${data?.symbol}: ${err.message}`);
    }
    resolve();
  }
  
  _tradeQueueBusy = false;
}

// ⚡ TRINITY OMEGA PROTOCOL v1.0: Peak price tracker for ATR Trailing Shield
// Tracks P_max (LONG) / P_min (SHORT) per tradeId for time-decay trailing SL
const omegaPeakPrices = new Map();

class ExecutorAgent {
  constructor() {
    // ━━ v13.7: SHARED Redis connection pool (reduces ~75 connections → ~3 per process) ━━
    this.redisPub = getSharedSubscriber();    // Subscriber (subscribe mode)
    this.redisCmd = getSharedClient();        // Commands (GET, SET, MGET, etc.)
    this.redisPubOut = getSharedPublisher();  // Publisher (PUBLISH only — NOT in subscriber mode)

    this.killSwitchActive = false;
    this.init();
  }

  async init() {
    const VAULT_CAPITAL = process.env.VAULT_CAPITAL || '400';  // SIMETRÍA TOTAL v10.0: mismo capital para PAPER y LIVE
    log(`╔═══════════════════════════════════════════════════════════════════╗`);
    log(`║  🧠 OMNI-VOLATILITY ASIMÉTRICA v7.2 - ${EXECUTOR_MODE.padEnd(20)}║`);
    log(`║  💰 Capital: $${VAULT_CAPITAL} USD${' '.repeat(Math.max(0, 25 - String(VAULT_CAPITAL).length))}║`);
    log(`║  🛡️  Risk Gate: ${MAX_CONCURRENT_TRADES} ops simultáneas${' '.repeat(Math.max(0, 19 - String(MAX_CONCURRENT_TRADES).length))}║`);
    log(`║  💥 Munición: $${POSITION_SIZE_USD} fijos/trade${' '.repeat(Math.max(0, 18 - String(POSITION_SIZE_USD).length))}║`);
    log(`║  🎯 Max Leverage: ${MAX_LEVERAGE}x${' '.repeat(Math.max(0, 24 - String(MAX_LEVERAGE).length))}║`);
    log(`║  🔑 Redis Prefix: ${REDIS_PREFIX}${' '.repeat(Math.max(0, 19 - String(REDIS_PREFIX).length))}║`);
    log(`║  🎖️  Rol: GEMELO IDÉNTICO (Simetría Total v10.0)${' '.repeat(Math.max(0, 5))}║`);
    log(`╚═══════════════════════════════════════════════════════════════════╝`);
    
    // ━━ TITANIUM V3.0: Sincronizar estado desde Redis ━━
    try {
      await syncTitaniumState(this.redisCmd);
      log(`[TITANIUM] Estado sincronizado | Balance: $${currentBalance} | HWM: $${highWaterMark}`);
    } catch (e) {
      log(`[TITANIUM] ⚠️ Error sincronizando: ${e.message}`);
    }

    await this.rebuildSymbolLocks();
    
    // ━━ v7.0 Pipeline: Solo ejecutar trades que pasaron Analyst + RiskManager ━━
    // [LEY 1] Subscribe to mode-specific CLOSE_POSITION channel to prevent data bleed
    const CLOSE_POSITION_CHANNEL = `CLOSE_POSITION_live`;
    // Also subscribe to legacy channel for backward compatibility during transition
    await this.redisPub.subscribe('RISK_DECISION', CLOSE_POSITION_CHANNEL, 'CLOSE_POSITION' /* 'KILL_SWITCH' DISABLED FOR STABILITY */);
    log(`🎯 Suscrito a RISK_DECISION, ${CLOSE_POSITION_CHANNEL}, CLOSE_POSITION (KILL_SWITCH OFF)`);
    
    this.redisPub.on('message', async (ch, msg) => {
      try {
        if (ch === 'RISK_DECISION') {
          // ═══ FASE 1: BLINDAJE LUA ABSOLUTO (PRIMERA LÍNEA) ═══
          let symbol = null;
          try {
            const match = msg.match(/"symbol"\s*:\s*"([^"]+)"/);
            if (match?.[1]) symbol = match[1];
          } catch (e) { return; }
          
          if (!symbol) return;
          
          if (!await this.claimSymbol(symbol)) {
            log(`🛡️ [RECHAZADO ATÓMICO (LUA)] ${symbol} — Posición ya bloqueada`);
            return;
          }
          
          // Solo aquí parseamos el payload completo
          const data = JSON.parse(msg);
          if (!data?.symbol) {
            return;
          }
          
          data._symbolClaimed = true;
          // ⚡ DISPARO DIRECTO (bypass queue) — Comandante order
          try {
            await this.executeTrade(data);
          } catch (err) {
            log(`❌ Error ejecutando trade directo ${data.symbol}: ${err.message}`);
          }
        } else if (ch === 'CLOSE_POSITION' || ch === CLOSE_POSITION_CHANNEL) {
          // [LEY 1] CLOSE_POSITION_CHANNEL takes priority; legacy CLOSE_POSITION handled by mode prefix filter
          await this.handleClosePosition(msg);
        } else if (ch === 'KILL_SWITCH') {
          // ━━ v7.0: Flash Crash Guardian → Pausar trading ━━
          const killData = JSON.parse(msg);
          if (killData.engage) {
            log(`🔴🔴🔴 [KILL SWITCH] TRADING PAUSADO — ${killData.reason || 'Flash crash detectado'}`);
            this.killSwitchActive = true;
          } else {
            log(`🟢 [KILL SWITCH] Trading reanudado`);
            this.killSwitchActive = false;
          }
        }
      } catch (e) {
        log(`❌ Error procesando mensaje ${ch}:`, e.message);
      }
    });

    setInterval(() => this.cleanupStaleTrades(), 3600000);
    log(`🧹 Cleanup de trades zombies iniciado (cada 1h)`);

    // ━━ v10.3 RECONCILIATION ENGINE: Purge Ghost Trades every 5 min ━━
    // Compares Redis SET against actual order keys. If a trade is in the SET
    // but has no corresponding order key (or the order key has expired/been deleted),
    // it's a ghost trade and gets purged.
    // For LIVE mode: also cross-references Bybit open positions via CCXT.
    // ━━ v18.6 STARTUP CLEANUP: Purge ALL stale Redis trades on boot (unconditional) ━━
    // [v18.6-hotfix] No confía en exchange positions (respuesta intermitente de API).
    // Siempre purga todo. La reconciliación L1→REDIS re-inyectará posiciones reales.
    (async () => {
      try {
        const startupMembers = await this.redisCmd.smembers(OPEN_TRADES_SET);
        if (startupMembers && startupMembers.length > 0) {
          let cleaned = 0;
          for (const member of startupMembers) {
            try {
              const parsed = JSON.parse(member);
              if (parsed.executorMode !== EXECUTOR_MODE) continue;
              await this.redisCmd.srem(OPEN_TRADES_SET, member);
              await this.redisCmd.del(`${REDIS_PREFIX}:order:${parsed.tradeId}`);
              await this.redisCmd.del(`${REDIS_PREFIX}:trailing_sl:${parsed.tradeId}`);
              await this.redisCmd.del(`${REDIS_PREFIX}:trailing_tp:${parsed.tradeId}`);
              await this.redisCmd.del(`${REDIS_PREFIX}:symbol_lock:${parsed.symbol}`);
              if (parsed.symbol) await this.releaseSymbol(parsed.symbol);
              cleaned++;
              log(`🧹 [STARTUP] Purged: ${parsed.tradeId} (${parsed.symbol})`);
            } catch (_) {}
          }
          if (cleaned > 0) log(`🧹 [STARTUP] Total purged on boot: ${cleaned} trades`);
        }
      } catch (startupErr) {
        log(`⚠️ [STARTUP] Error en cleanup inicial: ${startupErr.message}`);
      }

      // ━━ v19.3 STARTUP L1→REDIS INJECTION — elimina ventana ciega de 60s ━━
      // Espera a que multiExchangeEngine.hyperliquid esté listo (init async)
      for (let retry = 0; retry < 10; retry++) {
        if (multiExchangeEngine.hyperliquid && multiExchangeEngine.initialized) break;
        await new Promise(r => setTimeout(r, 500));
      }
      if (multiExchangeEngine.hyperliquid) {
        try {
          const exchangePositions = await multiExchangeEngine.fetchOpenPositions();
          if (exchangePositions && exchangePositions.length > 0) {
            let injected = 0;
            for (const pos of exchangePositions) {
              const posBase = pos.symbol.replace(/\/.*$/, '').replace(/USDT.*$|USDC.*$|:.*$/i, '');
              const estimatedValue = parseFloat(pos.entryPrice || 0) * parseFloat(pos.size || 0);
              if (estimatedValue < 5.0) {
                await this.redisCmd.set(`${REDIS_PREFIX}:no_reinject:${posBase}`, '1', 'PX', 21600000);
                log(`🔧 [STARTUP-INJECT] Saltado (polvo<$5): ${pos.symbol} — valor $${estimatedValue.toFixed(2)}`);
                continue;
              }
              const noReinjectKey = `${REDIS_PREFIX}:no_reinject:${posBase}`;
              if (await this.redisCmd.exists(noReinjectKey)) {
                log(`🔧 [STARTUP-INJECT] Saltado (no_reinject): ${pos.symbol}`);
                continue;
              }
              const tradeId = 'live-inject-' + Date.now() + '-' + Math.random().toString(36).substr(2, 6);
              const side = (parseFloat(pos.size || pos.contracts || 0) > 0 || String(pos.side).toLowerCase() === 'buy' || String(pos.side).toLowerCase() === 'long') ? 'buy' : 'sell';
              const entryPrice = parseFloat(pos.entryPrice || 0);
              const rawSl = parseFloat(pos.stopLoss || pos.sl || 0);
              const rawTp = parseFloat(pos.takeProfit || pos.tp || 0);
              const sl = rawSl !== 0 ? rawSl : (side === 'buy' ? entryPrice * 0.97 : entryPrice * 1.03);
              const tp = rawTp !== 0 ? rawTp : (side === 'buy' ? entryPrice * 1.009 : entryPrice * 0.991);
              const order = { symbol: pos.symbol, side, entryPrice, stopLoss: sl, takeProfit: tp, size: parseFloat(pos.size || 0), exchange: 'hyperliquid' };
              await this.redisCmd.set(`${REDIS_PREFIX}:order:${tradeId}`, JSON.stringify(order));
              await this.redisCmd.sadd(OPEN_TRADES_SET, JSON.stringify({ tradeId, symbol: pos.symbol, executorMode: 'LIVE' }));
              await this.redisCmd.set(`${REDIS_PREFIX}:symbol_lock:${pos.symbol}`, '1', 'PX', 86400000);
              injected++;
              log(`🔧 [STARTUP-INJECT] Inyectado: ${pos.symbol} ${side} | Entry: ${entryPrice} | SL: ${sl}`);
            }
            if (injected > 0) log(`✅ [STARTUP-INJECT] ${injected} posiciones recuperadas desde Hyperliquid en boot`);
          }
        } catch (injectErr) {
          log(`⚠️ [STARTUP-INJECT] Error: ${injectErr.message}`);
        }
      } else {
        log(`⚠️ [STARTUP-INJECT] multiExchangeEngine no disponible en boot — primer ciclo (60s) hará la inyección`);
      }
    })();

    setInterval(async () => {
      try {
        // ━━ v15.10 OPERATION UMBILICAL CORD: Sync balance from L1 ━━
        try {
          const hlBalance = await multiExchangeEngine.getHyperliquidBalance();
          if (hlBalance !== null && hlBalance > 0) {
            await this.redisCmd.set('titanium:balance', hlBalance.toFixed(2));
            log(`[TITANIUM-SYNC] 🏦 Balance L1 actualizado desde Hyperliquid: $${hlBalance.toFixed(2)}`);
          }
        } catch (syncErr) {
          log(`⚠️ [TITANIUM-SYNC] Error: ${syncErr.message}`);
        }

        // ━━ v11.2 L1→REDIS INJECTION: Recover missing positions ━━
        // [LEY 1] Solo LIVE. Correr SIEMPRE, incluso si OPEN_TRADES_SET está vacío
        // [v19.3 PATCH] Movido ANTES del early return para romper el Deadlock de Amnesia
        try {
          const exchangePositions = await multiExchangeEngine.fetchOpenPositions();
          if (exchangePositions && exchangePositions.length > 0) {
            const redisMembersNow = await this.redisCmd.smembers(OPEN_TRADES_SET);
            const redisBases = new Set();
            for (const m of redisMembersNow) {
              try {
                const s = JSON.parse(m).symbol;
                if (s) redisBases.add(s.replace(/\/.*$/, '').replace(/USDT.*$|USDC.*$|:.*$/i, ''));
              } catch (_) {}
            }

            let injected = 0;
            for (const pos of exchangePositions) {
              const posBase = pos.symbol.replace(/\/.*$/, '').replace(/USDT.*$|USDC.*$|:.*$/i, '');
              if (redisBases.has(posBase)) continue;

              const tradeId = 'live-inject-' + Date.now() + '-' + Math.random().toString(36).substr(2, 6);
              const side = (parseFloat(pos.size || pos.contracts || 0) > 0 || String(pos.side).toLowerCase() === 'buy' || String(pos.side).toLowerCase() === 'long') ? 'buy' : 'sell';
              const entryPrice = parseFloat(pos.entryPrice || pos.avgPrice || 0);
              const rawSl = parseFloat(pos.stopLoss || pos.sl || 0);
              const rawTp = parseFloat(pos.takeProfit || pos.tp || 0);
              const sl = rawSl !== 0 ? rawSl : (side === 'buy' ? entryPrice * 0.97 : entryPrice * 1.03);
              const tp = rawTp !== 0 ? rawTp : (side === 'buy' ? entryPrice * 1.009 : entryPrice * 0.991);
              const size = parseFloat(pos.size || pos.contracts || 0);
              const estimatedValue = entryPrice * size;
              if (estimatedValue < 5.0) {
                log(`🔧 [L1→REDIS] Saltado (polvo<$5): ${pos.symbol} — valor $${estimatedValue.toFixed(2)}`);
                await this.redisCmd.set(`${REDIS_PREFIX}:no_reinject:${posBase}`, '1', 'PX', 21600000);
                continue;
              }
              const noReinjectKey = `${REDIS_PREFIX}:no_reinject:${posBase}`;
              if (await this.redisCmd.exists(noReinjectKey)) {
                log(`🔧 [L1→REDIS] Saltado (no_reinject): ${pos.symbol}`);
                continue;
              }

              const journal = {
                tradeId, symbol: pos.symbol, side,
                entryPrice, stopLoss: sl, takeProfit: tp, size,
                executorMode: EXECUTOR_MODE, openedAt: Date.now(), injected: true
              };
              await this.redisCmd.set(`journal:${EXECUTOR_MODE.toLowerCase()}:trade:${tradeId}`, JSON.stringify(journal));

              const order = { symbol: pos.symbol, side, entryPrice, stopLoss: sl, takeProfit: tp, size, exchange: 'hyperliquid' };
              await this.redisCmd.set(`${REDIS_PREFIX}:order:${tradeId}`, JSON.stringify(order));

              await this.redisCmd.sadd(OPEN_TRADES_SET, JSON.stringify({ tradeId, symbol: pos.symbol, executorMode: 'LIVE' }));

              await this.redisCmd.set(`${REDIS_PREFIX}:symbol_lock:${pos.symbol}`, '1', 'PX', 86400000);

              injected++;
              log(`🔧 [L1→REDIS] Inyectado: ${pos.symbol} ${side} | Entry: ${entryPrice} | SL: ${sl}`);
            }
            if (injected > 0) log(`✅ [L1→REDIS] ${injected} posiciones inyectadas desde Hyperliquid`);
          }
        } catch (injectErr) {
          log(`⚠️ [L1→REDIS] Error inyectando: ${injectErr.message}`);
        }

        const allMembers = await this.redisCmd.smembers(OPEN_TRADES_SET);
        if (!allMembers || allMembers.length === 0) return;

        let ghostCount = 0;
        const myTrades = [];

        for (const member of allMembers) {
          try {
            const parsed = JSON.parse(member);
            if (parsed.executorMode !== EXECUTOR_MODE) continue;
            myTrades.push({ raw: member, ...parsed });
          } catch (_) {
            // Malformed JSON in SET — remove it
            await this.redisCmd.srem(OPEN_TRADES_SET, member);
            ghostCount++;
          }
        }

        if (myTrades.length === 0) return;

        // Batch check: do all order keys exist?
        const orderKeys = myTrades.map(t => `${REDIS_PREFIX}:order:${t.tradeId}`);
        const orderValues = await this.redisCmd.mget(...orderKeys);

        for (let i = 0; i < myTrades.length; i++) {
          if (!orderValues[i]) {
            // [LEY 8] HUMAN FEEDBACK LOOP: Ghost purged = posible cierre manual
            try {
              const durationMins = (Date.now() - (myTrades[i].openedAt || myTrades[i].createdAt || Date.now())) / 60000;
              await procesarHumanOverride(myTrades[i].symbol, myTrades[i].direction || myTrades[i].side, 0, durationMins);
            } catch (hfbErr) { /* never block reconciliation */ }

            // Order key is gone but trade is still in SET → ghost trade
            await this.redisCmd.srem(OPEN_TRADES_SET, myTrades[i].raw);
            await this.redisCmd.del(`${REDIS_PREFIX}:trailing_sl:${myTrades[i].tradeId}`);
            await this.redisCmd.del(`${REDIS_PREFIX}:trailing_tp:${myTrades[i].tradeId}`);
            if (myTrades[i].symbol) await this.releaseSymbol(myTrades[i].symbol);
            ghostCount++;
            log(`👻 [RECONCILE] Ghost trade purged: ${myTrades[i].tradeId} (${myTrades[i].symbol}) — no order key`);
          }
        }

        if (ghostCount > 0) {
          log(`👻 [RECONCILE] Total ghosts purged: ${ghostCount}`);
        }

        // ━━ REDIS→L1 RECONCILIATION: Purge stale + deduplicate Redis entries ━━
        // [LEY 6] Ghost trade prevention: remove Redis entries for positions
        // that no longer exist on the exchange (manually closed or stopped out).
        // Also deduplicates: if 2+ Redis entries map to the same exchange position
        // (e.g. ETHUSDT + ETH/USDC:USDC), keep the canonical /USDC:USDC one.
        try {
          const exchangePositions = await multiExchangeEngine.fetchOpenPositions();
          if (exchangePositions && exchangePositions.length >= 0) {
            const exchangeSymbols = new Set(exchangePositions.map(p => p.symbol));
            const exchangeBases = new Map();
            for (const p of exchangePositions) {
              const base = p.symbol.replace(/\/.*$/, '').replace(/USDT.*$|USDC.*$|:.*$/i, '');
              exchangeBases.set(base, p.symbol);
            }

            const redisMembersNow = await this.redisCmd.smembers(OPEN_TRADES_SET);
            const membersByBase = new Map();
            for (const member of redisMembersNow) {
              try {
                const parsed = JSON.parse(member);
                if (parsed.executorMode !== EXECUTOR_MODE) continue;
                if (!parsed.symbol) continue;
                const base = parsed.symbol.replace(/\/.*$/, '').replace(/USDT.*$|USDC.*$|:.*$/i, '');
                if (!membersByBase.has(base)) membersByBase.set(base, []);
                membersByBase.get(base).push({ member, parsed });
              } catch (_) {}
            }

            let cleanedCount = 0;

            // Phase A: Purge entries whose base is not on exchange at all
            for (const [base, entries] of membersByBase) {
              if (!exchangeBases.has(base)) {
                for (const { member, parsed } of entries) {
                  await this.redisCmd.srem(OPEN_TRADES_SET, member);
                  await this.redisCmd.del(`${REDIS_PREFIX}:order:${parsed.tradeId}`);
                  await this.redisCmd.del(`${REDIS_PREFIX}:trailing_sl:${parsed.tradeId}`);
                  await this.redisCmd.del(`${REDIS_PREFIX}:trailing_tp:${parsed.tradeId}`);
                  if (parsed.symbol) await this.releaseSymbol(parsed.symbol);
                  const baseForNoReinject = (parsed.symbol || '').replace(/\/.*$/, '').replace(/USDT.*$|USDC.*$|:.*$/i, '');
                  if (baseForNoReinject) {
                    await this.redisCmd.set(`${REDIS_PREFIX}:no_reinject:${baseForNoReinject}`, '1', 'PX', 21600000);
                  }
                  cleanedCount++;
                  log(`🧹 [RECONCILE] Stale trade purged: ${parsed.tradeId} (${parsed.symbol}) — no position on exchange + no_reinject`);
                }
              }
            }

            // Phase B: Deduplicate — if multiple Redis entries map to same exchange position
            for (const [base, entries] of membersByBase) {
              if (!exchangeBases.has(base)) continue;
              if (entries.length <= 1) continue;

              const canonical = exchangeBases.get(base);
              const hasCanonical = entries.some(e => e.parsed.symbol === canonical);
              let kept = false;

              for (const { member, parsed } of entries) {
                if (!kept && (hasCanonical ? parsed.symbol === canonical : true)) {
                  kept = true;
                  continue;
                }
                await this.redisCmd.srem(OPEN_TRADES_SET, member);
                await this.redisCmd.del(`${REDIS_PREFIX}:order:${parsed.tradeId}`);
                await this.redisCmd.del(`${REDIS_PREFIX}:trailing_sl:${parsed.tradeId}`);
                await this.redisCmd.del(`${REDIS_PREFIX}:trailing_tp:${parsed.tradeId}`);
                if (parsed.symbol) await this.releaseSymbol(parsed.symbol);
                cleanedCount++;
                log(`🧹 [RECONCILE] Dedup purged: ${parsed.tradeId} (${parsed.symbol}) — duplicate of ${canonical}`);
              }
            }

            if (cleanedCount > 0) log(`🧹 [RECONCILE] Total cleaned: ${cleanedCount} (stale + dedup)`);
          }
        } catch (staleErr) {
          log(`⚠️ [RECONCILE] Error purging stale trades: ${staleErr.message}`);
        }
      } catch (e) {
        log(`⚠️ [RECONCILE] Error: ${e.message}`);
      }
    }, 60000); // Every 60 seconds (was 5min) — v11.2: más frecuente para inyección
    log(`👻 Reconciliation Engine v11.2 activo (cada 60s) — L1→REDIS injection enabled`);

    // ━━ OMNI-EXIT V3.0: INSTITUTIONAL GRADE EXIT ENGINE (cada 30s) ━━
    // 3 Directives: Redis Pipeline | Fee-Adjusted Trailing | Smart Reversal
    const OMNI_EXIT_FEE_TOTAL = 0.0011;        // 0.055% entry + 0.055% exit (Bybit round-trip)
    const OMNI_EXIT_TRAILING_DIST = 1.5;       // ATR multiplier for trailing distance
    const OMNI_EXIT_ACTIVATION_ATR = 1.0;      // ATR multiplier for trailing activation
    const OMNI_EXIT_TRAILING_SL_TTL = 86400;   // 24h TTL for persisted trailing SL

    setInterval(async () => {
      try {
        const trades = await this.redisCmd.smembers(OPEN_TRADES_SET);
        if (!trades || trades.length === 0) return;
        const now = Date.now();

        // ───── PHASE A: Parse trades & collect keys ─────
        const parsedTrades = [];
        const orderKeys = [];
        const trailingSLKeys = [];
        const symbolSet = new Set();

        for (const tradeStr of trades) {
          try {
            const trade = JSON.parse(tradeStr);
            if (trade.executorMode !== EXECUTOR_MODE) continue;
            parsedTrades.push({ raw: tradeStr, ...trade });
            orderKeys.push(`${REDIS_PREFIX}:order:${trade.tradeId}`);
            trailingSLKeys.push(`${REDIS_PREFIX}:trailing_sl:${trade.tradeId}`);
            if (trade.symbol) symbolSet.add(trade.symbol.replace('/', ''));
          } catch (e) { /* malformed trade entry, skip */ }
        }

        if (parsedTrades.length === 0) return;

        // ───── PHASE B: BATCH Redis fetch (single mget round-trip) ─────
        const uniqueSymbols = [...symbolSet];
        const marketKeys = [];
        for (const sym of uniqueSymbols) {
          marketKeys.push(`current_price:${sym}`);
          marketKeys.push(`atr:${sym}`);
          marketKeys.push(`regime:${sym}`);  // v10.2: Fix — was cognitive:regime (wrong key)
          marketKeys.push(`apex:orderblock:${sym}`);
        }
        // 4 keys per symbol + N order keys + N trailing SL keys = single mget
        const allKeys = [...marketKeys, ...orderKeys, ...trailingSLKeys];
        const allValues = await this.redisCmd.mget(...allKeys);

        // ───── PHASE B.1: Build lookup maps from batch results ─────
        const marketOffset = 0;
        const priceMap = new Map();   // symbol → currentPrice
        const atrMap = new Map();     // symbol → ATR
        const regimeMap = new Map();  // symbol → regime string
        const obMap = new Map();      // symbol → orderBlock object

        for (let i = 0; i < uniqueSymbols.length; i++) {
          const base = marketOffset + (i * 4);
          const sym = uniqueSymbols[i];
          if (allValues[base])     priceMap.set(sym, parseFloat(allValues[base]));
          if (allValues[base + 1]) atrMap.set(sym, parseFloat(allValues[base + 1]));
          if (allValues[base + 2]) regimeMap.set(sym, allValues[base + 2]);
          if (allValues[base + 3]) {
            try { obMap.set(sym, JSON.parse(allValues[base + 3])); } catch (_) {}
          }
        }

        const orderOffset = marketKeys.length;
        const trailOffset = orderOffset + orderKeys.length;

        // ───── Pipeline for batched trailing SL writes ─────
        const trailingSLPipeline = this.redisCmd.pipeline();
        let trailingSLWrites = 0;

        // [v10.15] Collect LIVE mode Trading Stop updates to push to Bybit
        const liveSLUpdates = [];

        // ───── PHASE C: Iterate trades with ZERO Redis calls ─────
        for (let idx = 0; idx < parsedTrades.length; idx++) {
          try {
            const trade = parsedTrades[idx];
            const orderRaw = allValues[orderOffset + idx];
            if (!orderRaw) continue;

            const order = JSON.parse(orderRaw);
            const symbol = order.symbol;
            const symbolNorm = symbol.replace('/', '');

            // Get current price (fallback to signal_entry via separate get only if missing)
            let currentPrice = priceMap.get(symbolNorm);
            if (!currentPrice) {
              const fallback = await this.redisCmd.get(`signal_entry:${symbol}`);
              if (fallback) currentPrice = parseFloat(fallback);
            }
            if (!currentPrice || isNaN(currentPrice)) continue;

            const entryPrice = parseFloat(order.entryPrice);
            const side = order.side || order.direction;
            const stopLoss = parseFloat(order.stopLoss);
            const takeProfit = parseFloat(order.takeProfit);
            const exchange = order.exchange || 'hyperliquid';

            // Load persisted trailing SL (from batch) or fall back to original SL
            const persistedSL = allValues[trailOffset + idx];
            let currentSL = persistedSL ? parseFloat(persistedSL) : stopLoss;
            if (isNaN(currentSL) || currentSL <= 0) currentSL = entryPrice ? (side === 'buy' || side === 'LONG' ? entryPrice * 0.95 : entryPrice * 1.05) : 0;
            let trailingSLUpdated = false;
            const trailingSLKey = `${REDIS_PREFIX}:trailing_sl:${trade.tradeId}`;

            let closeReason = null;
            let shouldClose = false;

            // ━━━ Pre-fetch regime & order block (needed by multiple directives) ━━━
            const atr = atrMap.get(symbolNorm) || 0;
            const regime = regimeMap.get(symbolNorm);
            const orderBlock = obMap.get(symbolNorm);

            // ━━━ DIRECTIVE 2: OMEGA ATR TRAILING SHIELD + TIME-DECAY ━━━
            // Replaces simple trailing with α-decayed ATR trailing + Prop Firm guard
            if (atr > 0 && entryPrice > 0) {
              const isLong = side === 'buy' || side === 'LONG';

              // Track peak prices (P_max for LONG, P_min for SHORT)
              const peakKey = trade.tradeId;
              if (!omegaPeakPrices.has(peakKey)) {
                omegaPeakPrices.set(peakKey, currentPrice);
              } else {
                const prev = omegaPeakPrices.get(peakKey);
                omegaPeakPrices.set(peakKey, isLong ? Math.max(prev, currentPrice) : Math.min(prev, currentPrice));
              }
              const peakPrice = omegaPeakPrices.get(peakKey);

              // OMEGA ATR Trailing Shield with Time-Decay Linear
              const shieldResult = calculateATRTrailingShield({
                direction: side,
                currentSL,
                currentPrice,
                peakPrice,
                atr,
                regime: regime || 'NEUTRAL',
                openedAt: trade.openedAt || now,
                symbol: symbolNorm,
                propFirmEnabled: false,
                propDailyDrawdownLimit: parseFloat(process.env.PROP_DAILY_DRAWDOWN_LIMIT || '5.0'),
                entryPrice,
                positionSizeUSD: order.positionSizeUSD || 0,
              });

              if (shieldResult.slUpdated) {
                currentSL = shieldResult.newSL;
                trailingSLUpdated = true;
              }

              // Check if ATR Shield or Time-Decay triggered a close
              if (shieldResult.hitSL && !shouldClose) {
                closeReason = shieldResult.exitReason; // 'ATR_SHIELD_HIT' or 'TIME_DECAY_STRANGLE'
                shouldClose = true;
                log(`⚡ [OMEGA-SHIELD] ${symbol} | ${closeReason} | α: ${shieldResult.alpha.toFixed(3)} (base: ${shieldResult.alphaBase}) | ${shieldResult.elapsedMinutes}min | SL: ${currentSL.toFixed(6)}`);
              }

              // Batch-persist updated trailing SL
              if (trailingSLUpdated) {
                trailingSLPipeline.set(trailingSLKey, currentSL.toString(), 'EX', OMNI_EXIT_TRAILING_SL_TTL);
                trailingSLWrites++;
                liveSLUpdates.push({ symbol: symbolNorm, side, stopLoss: currentSL, entryPrice, exchange });
                log(`📐 [OMEGA-TRAIL] ${symbol} | ${side} | SL: ${stopLoss.toFixed(4)} → ${currentSL.toFixed(6)} | Price: ${currentPrice.toFixed(4)} | α: ${shieldResult.alpha.toFixed(3)} | ATR: ${atr.toFixed(4)}`);
              }
            }

            // ━━━ [v10.16 STRATEGY TUNE-UP] DIRECTIVE 2.2: TIME-DECAY RELAXED ━━━
            if (!shouldClose && atr > 0 && entryPrice > 0) {
              const ageMs = now - (trade.openedAt || now);
              const ageMin = ageMs / 60000;
              const atr14Raw = await this.redisCmd.get(`atr:avg14:${symbol}`);
              const atr14 = atr14Raw ? parseFloat(atr14Raw) : (atr || 0);
              const atrRatio = (atr14 > 0 && entryPrice > 0) ? (atr14 / entryPrice) : 0.01;
              let TIME_DECAY_PARANOIC_MIN = 18; 
              if (atrRatio > 0.02) TIME_DECAY_PARANOIC_MIN = 30; 
              if (atrRatio < 0.008) TIME_DECAY_PARANOIC_MIN = 15; 
              
              const isLong = side === 'buy' || side === 'LONG';
              const pnlAbsolute = isLong
                ? (currentPrice - entryPrice) * (order.positionSizeUSD / entryPrice)
                : (entryPrice - currentPrice) * (order.positionSizeUSD / entryPrice);

              // [v19.2] TIME-DECAY V2 — zombie kill: estrangulación temprana para trades estancados
              if (ageMin > 25 && !trailingSLUpdated && atr14 > 0 && Math.abs(pnlAbsolute) < atr14 * 0.3) {
                const zombieSL = isLong
                  ? Math.max(currentSL, entryPrice - (atr14 * 0.5))
                  : Math.min(currentSL, entryPrice + (atr14 * 0.5));
                if (zombieSL !== currentSL) {
                  currentSL = zombieSL;
                  trailingSLUpdated = true;
                  trailingSLPipeline.set(trailingSLKey, currentSL.toString(), 'EX', OMNI_EXIT_TRAILING_SL_TTL);
                  trailingSLWrites++;
                  liveSLUpdates.push({ symbol: symbolNorm, side, stopLoss: currentSL, entryPrice, exchange });
                  log(`[v19.2][ZOMBIE-KILL] ${symbol} | ${ageMin.toFixed(0)}min | PnL $${pnlAbsolute.toFixed(2)} < 0.3×ATR14 | SL→0.5×ATR14: ${currentSL.toFixed(6)}`);
                }
              }

              if (ageMin > TIME_DECAY_PARANOIC_MIN) {
                
                const atrThresholdUSD = 0.5 * atr; 
                
                if (pnlAbsolute <= atrThresholdUSD) {
                  const paranoidSL = isLong
                    ? Math.max(currentSL, entryPrice - (0.8 * atr))
                    : Math.min(currentSL, entryPrice + (0.8 * atr));
                  
                  if (paranoidSL !== currentSL) {
                    currentSL = paranoidSL;
                    trailingSLUpdated = true;
                    trailingSLPipeline.set(trailingSLKey, currentSL.toString(), 'EX', OMNI_EXIT_TRAILING_SL_TTL);
                    trailingSLWrites++;
                    liveSLUpdates.push({ symbol: symbolNorm, side, stopLoss: currentSL, entryPrice, exchange });
                    log(`⏰ [TIME-DECAY] ${symbol} | ${ageMin.toFixed(0)}min | PnL: $${pnlAbsolute.toFixed(4)} < 1.5×ATR ($${atrThresholdUSD.toFixed(4)}) | SL→0.8×ATR: ${currentSL.toFixed(6)}`);
                  }
                }
              }
            }

            // ━━━ DIRECTIVE 2.3: TP/SL CHECK + TRAILING TP CONVERSION (must come before Profit Lock) ━━━
            if (!shouldClose) {
              const trailingTPActive = await this.redisCmd.exists(`${REDIS_PREFIX}:trailing_tp:${trade.tradeId}`);

              if (side === 'buy' || side === 'LONG') {
                if (takeProfit > 0 && currentPrice >= takeProfit && !trailingTPActive) {
                  const shouldTrail = await checkTrailingTPConditions(this.redisCmd, symbolNorm, side, currentPrice, atr);
                  if (shouldTrail) {
                    await this.redisCmd.set(`${REDIS_PREFIX}:trailing_tp:${trade.tradeId}`, '1', 'EX', 86400);
                    const trailSL = entryPrice * 1.003;
                    currentSL = Math.max(currentSL, trailSL);
                    trailingSLUpdated = true;
                    log(`🏁 [TRAIL-TP] ${symbol} | TP hit with momentum | Converting to trailing SL @ ${trailSL.toFixed(4)}`);
                  } else {
                    closeReason = 'TAKE_PROFIT';
                    shouldClose = true;
                  }
                } else if (currentSL > 0 && currentPrice <= currentSL) {
                  closeReason = 'STOP_LOSS';
                  shouldClose = true;
                }
              } else {
                if (takeProfit > 0 && currentPrice <= takeProfit && !trailingTPActive) {
                  const shouldTrail = await checkTrailingTPConditions(this.redisCmd, symbolNorm, side, currentPrice, atr);
                  if (shouldTrail) {
                    await this.redisCmd.set(`${REDIS_PREFIX}:trailing_tp:${trade.tradeId}`, '1', 'EX', 86400);
                    const trailSL = entryPrice * 0.997;
                    currentSL = Math.min(currentSL, trailSL);
                    trailingSLUpdated = true;
                    log(`🏁 [TRAIL-TP] ${symbol} | TP hit with momentum | Converting to trailing SL @ ${trailSL.toFixed(4)}`);
                  } else {
                    closeReason = 'TAKE_PROFIT';
                    shouldClose = true;
                  }
                } else if (currentSL > 0 && currentPrice >= currentSL) {
                  closeReason = 'STOP_LOSS';
                  shouldClose = true;
                }
              }
            }

            // ━━━ [v10.15.2] DIRECTIVE 2.4: PROFIT LOCK ━━━
            if (!shouldClose && entryPrice > 0 && order.positionSizeUSD > 0) {
              const LEVERAGE = parseFloat(order.leverage) || MAX_LEVERAGE || 10;
              const PROFIT_LOCK_PNL_PCT = 0.015; 
              const PROFIT_LOCK_BE_BONUS = 0.008;
              
              const isLong = side === 'buy' || side === 'LONG';
              const pnlPct = isLong
                ? ((currentPrice - entryPrice) / entryPrice) * LEVERAGE
                : ((entryPrice - currentPrice) / entryPrice) * LEVERAGE;
              
              if (pnlPct >= PROFIT_LOCK_PNL_PCT) {
                const beSL = isLong
                  ? entryPrice * (1 + PROFIT_LOCK_BE_BONUS)
                  : entryPrice * (1 - PROFIT_LOCK_BE_BONUS);
                try {
                  const tsResult = await multiExchangeEngine.updateTradingStop(symbolNorm, side, beSL, null, entryPrice, exchange);
                  if (tsResult === true) {
                    log(`🔒 [PROFIT-LOCK] ${symbol} | PnL: ${(pnlPct * 100).toFixed(2)}% (lev-adj) | SL movido a BE+${(PROFIT_LOCK_BE_BONUS*100).toFixed(1)}%: ${beSL.toFixed(6)} | Entry: ${entryPrice.toFixed(4)}`);
                  } else if (tsResult === 'no_position') {
                    log(`ℹ️ [PROFIT-LOCK] ${symbol} | Sin posición en exchange — saltando cierre`);
                  } else {
                    shouldClose = true;
                    closeReason = 'PROFIT_LOCK';
                  }
                } catch (tsErr) {
                  shouldClose = true;
                  closeReason = 'PROFIT_LOCK';
                }
              }
            }

            // ━━━ DIRECTIVE 2.5: SMC FRONT-RUN TP ━━━
            if (!shouldClose && orderBlock && atr > 0) {
              const smcLevel = parseFloat(orderBlock.price || orderBlock.top || 0);
              if (smcLevel > 0) {
                const smcTP = calculateSMCFrontRunTP({ smcLevel, atr, direction: side, symbol: symbolNorm });
                if (smcTP.tpFinal) {
                  const isLong = side === 'buy' || side === 'LONG';
                  const hitSMCTP = isLong ? currentPrice >= smcTP.tpFinal : currentPrice <= smcTP.tpFinal;
                  if (hitSMCTP) {
                    closeReason = 'SMC_FRONT_RUN';
                    shouldClose = true;
                  }
                }
              }
            }

            // ━━━ EXECUTE CLOSE ━━━
            if (shouldClose) {
              const exitReason = closeReason;
              log(`🎯 [OMEGA-EXIT] ${symbol} | ${exitReason} | Entry: ${entryPrice} | Current: ${currentPrice}`);
              if (multiExchangeEngine.muscle) {
                try {
                  const closeResult = await multiExchangeEngine.closePosition(symbol, side, parseFloat(order.size || (order.positionSizeUSD / entryPrice)), exchange);
                  if (closeResult && closeResult.status === 'already_closed') {
                    log(`ℹ️ [OMEGA-EXIT] ${symbol} already closed — cleaning Redis`);
                  }
                } catch (closeErr) { }
              }

              let pnl = (side === 'buy' || side === 'LONG') ? (currentPrice - entryPrice) * (order.positionSizeUSD / entryPrice) : (entryPrice - currentPrice) * (order.positionSizeUSD / entryPrice);
              pnl -= (order.entryFee || 0);

              try {
                const resolvedTrade = { tradeId: trade.tradeId, symbol, direction: side, entryPrice, exitPrice: currentPrice, pnl, exitReason, closedAt: now, openedAt: trade.openedAt || 0, executorMode: EXECUTOR_MODE, exchange };
                await this.redisCmd.lpush(`journal:${EXECUTOR_MODE.toLowerCase()}:resolved_trades`, JSON.stringify(resolvedTrade));
              } catch (_) { }

              omegaPeakPrices.delete(trade.tradeId);
              await this.redisPubOut.publish('CLOSE_POSITION', JSON.stringify({ tradeId: trade.tradeId, symbol, reason: exitReason, exitPrice: currentPrice, pnl, direction: side, exchange }));
            }
          } catch (e) { }
        }

        if (trailingSLWrites > 0) await trailingSLPipeline.exec();
        if (liveSLUpdates.length > 0 && multiExchangeEngine.muscle) {
          for (const update of liveSLUpdates) {
            try {
              await multiExchangeEngine.updateTradingStop(update.symbol, update.side, update.stopLoss, null, update.entryPrice, update.exchange || 'hyperliquid');
            } catch (e) { }
          }
        }
      } catch (e) { }
    }, 30000);
    log(`👁️ Omni-Exit V3.0 activo (cada 30s)`);
  }

  async handleClosePosition(message) {
    try {
      const data = JSON.parse(message);
      const { symbol, tradeId, reason, exitPrice, pnl, exchange } = data;
      if (!tradeId.startsWith('live-') && !tradeId.startsWith('adopted-') && !tradeId.startsWith('guard-')) return;
      log(`🚨 CIERRE RECIBIDO: ${symbol} | Razón: ${reason} | Exit: ${exitPrice}`);

      try {
        if (multiExchangeEngine.muscle) {
          const orderData = await this.redisCmd.get(`${REDIS_PREFIX}:order:${tradeId}`);
          if (orderData) {
            const order = JSON.parse(orderData);
            await multiExchangeEngine.closePosition(symbol, order.side || order.direction, parseFloat(order.size || 0), exchange || 'hyperliquid');
          }
        }
      } catch (_) { }

      const orderKey = `${REDIS_PREFIX}:order:${tradeId}`;
      const orderData = await this.redisCmd.get(orderKey);
      let pnlAmount = pnl || 0;
      
      const newBalance = currentBalance + pnlAmount;
      activeTradeWrites++;
      try {
        await updateTitaniumState(this.redisCmd, newBalance, tradeId);
      } finally {
        activeTradeWrites--;
      }
      
      activeTradeWrites++;
      try {
        const allMembers = await this.redisCmd.smembers(OPEN_TRADES_SET);
        for (const member of allMembers) {
          try {
            const parsed = JSON.parse(member);
            if (parsed.tradeId === tradeId) {
              await this.redisCmd.srem(OPEN_TRADES_SET, member);
              if (parsed.symbol) await this.releaseSymbol(parsed.symbol);
              break;
            }
          } catch (_) { }
        }
        await this.redisCmd.del(orderKey);
        await this.redisCmd.del(`${REDIS_PREFIX}:trailing_sl:${tradeId}`);
        await this.redisCmd.del(`${REDIS_PREFIX}:trailing_tp:${tradeId}`);
      } finally {
        activeTradeWrites--;
      }
      
      await tradeJournalService.updateTrade(tradeId, { status: 'CLOSED', closeReason: reason, exitPrice: parseFloat(exitPrice), pnl: pnlAmount, closeTime: Date.now() });
      log(`✅ Posición cerrada: ${symbol} | ${reason} | PnL: $${pnlAmount.toFixed(2)}`);
    } catch (e) {
      log(`❌ Error cerrando posición: ${e.message}`);
    }
  }

  async checkOpenTrades() {
    return await this.redisCmd.scard(OPEN_TRADES_SET);
  }

  async claimSymbol(symbol) {
    const lockKey = `${REDIS_PREFIX}:symbol_lock:${symbol}`;
    const result = await this.redisCmd.eval(
      `if redis.call("EXISTS", KEYS[1]) == 1 then return 0 end
       local trades = redis.call("SMEMBERS", KEYS[2])
       for _, raw in ipairs(trades) do
         local ok, trade = pcall(cjson.decode, raw)
         if ok and trade["symbol"] == ARGV[2] then return 0 end
       end
       redis.call("SET", KEYS[1], "1", "PX", ARGV[1])
       return 1`,
      2, lockKey, OPEN_TRADES_SET, '86400000', symbol
    );
    return Number(result) === 1;
  }

  async releaseSymbol(symbol) {
    await this.redisCmd.del(`${REDIS_PREFIX}:symbol_lock:${symbol}`);
  }

  async rebuildSymbolLocks() {
    try {
      const trades = await this.redisCmd.smembers(OPEN_TRADES_SET);
      for (const raw of trades) {
        try {
          const trade = JSON.parse(raw);
          if (trade.symbol) await this.redisCmd.set(`${REDIS_PREFIX}:symbol_lock:${trade.symbol}`, '1', 'PX', 86400000);
        } catch (_) {}
      }
    } catch (e) { }
  }

  async addOpenTrade(tradeId, symbol) {
    activeTradeWrites++;
    try {
      await this.redisCmd.set(`${REDIS_PREFIX}:symbol_lock:${symbol}`, '1', 'PX', 86400000);
      await this.redisCmd.sadd(OPEN_TRADES_SET, JSON.stringify({ tradeId, symbol, openedAt: Date.now(), executorMode: EXECUTOR_MODE }));
    } finally {
      activeTradeWrites--;
    }
  }

  async cleanupStaleTrades() {
    try {
      const trades = await this.redisCmd.smembers(OPEN_TRADES_SET);
      const now = Date.now();
      for (const tradeStr of trades) {
        try {
          const trade = JSON.parse(tradeStr);
          if (trade.executorMode !== EXECUTOR_MODE) continue;
          if (now - (trade.openedAt || 0) > STALE_TRADE_THRESHOLD_MS) {
            activeTradeWrites++;
            try {
              await this.redisCmd.srem(OPEN_TRADES_SET, tradeStr);
              await this.redisCmd.del(`${REDIS_PREFIX}:order:${trade.tradeId}`);
              await this.redisCmd.del(`${REDIS_PREFIX}:trailing_sl:${trade.tradeId}`);
              await this.redisCmd.del(`${REDIS_PREFIX}:trailing_tp:${trade.tradeId}`);
              if (trade.symbol) await this.releaseSymbol(trade.symbol);
            } finally {
              activeTradeWrites--;
            }
          }
        } catch (e) { }
      }
    } catch (e) { }
  }

  async executeTrade(data) {
    let { symbol, price, direction, stopLoss, qty: riskManagerQty } = data;
    const _atrValue = data.atr || data.atrValue || null;
    if ((!price || price === 0) && data.entryPrice) price = data.entryPrice;
    if (!direction && data.side) direction = data.side;
    let takeProfit = data.takeProfit || data.target;
    // [LEY 5][v18.7] OPERATION LAZARUS — Hit-Rate Optimization: TP acercado 40%
    // Fijo a 0.9% (entry*1.009/0.991) para asegurar ganancias rápidas
    if (price && price > 0) {
      takeProfit = direction === 'buy'
        ? price * (1 + 0.009)
        : price * (1 - 0.009);
    }
    if (!symbol || !direction) return;

    const mutexKey = `lock:${EXECUTOR_MODE}:${symbol}`;
    if (tradeMutex.has(mutexKey)) return;
    tradeMutex.set(mutexKey, true);
    
    let tradeOpened = false;
    try {
      if (this.killSwitchActive || isShuttingDown) return;
      if (!data._symbolClaimed && !(await this.claimSymbol(symbol))) return;

      const inFlightKey = `executor:${EXECUTOR_MODE.toLowerCase()}:in_flight_counter`;
      const currentInFlight = await this.redisCmd.incr(inFlightKey);
      await this.redisCmd.expire(inFlightKey, 10);
      
      const openCount = await this.checkOpenTrades();
      if (openCount + currentInFlight - 1 >= MAX_CONCURRENT_TRADES) {
        await this.redisCmd.decr(inFlightKey);
        return;
      }

      let useStopLoss = parseFloat(stopLoss) || price * (direction === 'buy' ? 0.98 : 1.02);
      // [LEY 5][v18.7] ANTI-TAIL RISK SHIELD — Hard cap SL al -3% máximo apalancado
      const MAX_SL_PCT_ENG = 0.03;
      if (direction === 'buy') {
        useStopLoss = Math.max(useStopLoss, price * (1 - MAX_SL_PCT_ENG));
      } else {
        useStopLoss = Math.min(useStopLoss, price * (1 + MAX_SL_PCT_ENG));
      }
      await syncTitaniumState(this.redisCmd);

      const avgATR14 = await this.redisCmd.get(`atr:avg14:${symbol}`) || '0';
      const titaniumCalc = calculateTitaniumPositionSize({ 
        capital: currentBalance, 
        entryPrice: price, 
        stopLoss: useStopLoss, 
        symbol,
        atr: _atrValue,
        avgATR14
      });
      if (titaniumCalc.error) return;

      const dynamicPositionSize = titaniumCalc.positionSizeUSD;
      const leverage = titaniumCalc.requiredLeverage;
      
      const marginCheck = await checkSwarmMarginExposure(this.redisCmd, dynamicPositionSize / leverage);
      if (!marginCheck.allowed) {
        await this.redisCmd.decr(inFlightKey);
        return;
      }

      const dynamicQuantity = riskManagerQty ? parseFloat(riskManagerQty) : dynamicPositionSize / price;
      const tradeId = `${EXECUTOR_MODE.toLowerCase()}-${Date.now()}-${Math.random().toString(36).substr(2, 6)}`;
      
      const hotScore = data.hotScore || data.confidence || 75;
      const result = await ghostSniperEntry(symbol, direction, dynamicQuantity, price, useStopLoss, takeProfit, _atrValue, avgATR14 || '0', hotScore);
      
      if (result && (result.id || result.orderId || result.status === 'FILLED')) {
        const finalEntryPrice = parseFloat(result.price || price || 0);
        const executionResult = { tradeId, symbol, side: direction, size: dynamicQuantity, positionSizeUSD: dynamicQuantity * finalEntryPrice, leverage, entryPrice: finalEntryPrice, stopLoss: useStopLoss, takeProfit, atr: _atrValue, executorMode: EXECUTOR_MODE, timestamp: Date.now(), exchange: result.exchange || 'hyperliquid' };
        
        activeTradeWrites++;
        try {
          await this.redisCmd.set(`${REDIS_PREFIX}:order:${tradeId}`, JSON.stringify(executionResult));
          await this.addOpenTrade(tradeId, symbol);
          tradeOpened = true;
        } finally {
          activeTradeWrites--;
        }
        
        await tradeJournalService.logTrade({ tradeId, symbol, side: direction, quantity: dynamicQuantity, entryPrice: finalEntryPrice, stopLoss: useStopLoss, takeProfit, positionSizeUSD: dynamicQuantity * finalEntryPrice, leverage, atr: _atrValue, executorMode: EXECUTOR_MODE, status: 'OPEN', exchange: result.exchange || 'hyperliquid' });
        log(`✅ Trade abierto: ${symbol} @ ${finalEntryPrice}`);
      }
    } catch (e) {
      log(`❌ Error Ejecución: ${e.message}`);
    } finally {
      if (!tradeOpened) await this.releaseSymbol(symbol).catch(() => {});
      await this.redisCmd.decr(`executor:${EXECUTOR_MODE.toLowerCase()}:in_flight_counter`).catch(() => {});
      tradeMutex.delete(mutexKey);
    }
  }
}

const agent = new ExecutorAgent();

async function gracefulShutdown(signal) {
  if (isShuttingDown) return;
  isShuttingDown = true;
  log(`🛑 [SHUTDOWN] Señal ${signal} recibida.`);
  try { await agent.redisPub.unsubscribe(); } catch (e) {}
  process.exit(0);
}

process.on('SIGINT', () => gracefulShutdown('SIGINT'));
process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));

const _hfbRedis = getSharedClient();
async function procesarHumanOverride(symbol, direction, realizedPnl, durationMinutes) {
  try {
    const reward = realizedPnl > 0 ? 1.5 : -1.5;
    await _hfbRedis.hincrbyfloat('selflearning:q_table', `state:${symbol}:${(direction || 'unknown').toLowerCase()}`, reward);
  } catch (e) { }
}

async function checkTrailingTPConditions(redisClient, symbol, side, currentPrice, atr) {
  try {
    const volumeData = await redisClient.get(`apex:volume:${symbol}`);
    if (!volumeData) return false;

    const vol = JSON.parse(volumeData);
    const volumeRatio = parseFloat(vol.volumeRatio) || 1.0;

    const atr14Raw = await redisClient.get(`atr:avg14:${symbol}`);
    const atr14 = atr14Raw ? parseFloat(atr14Raw) : atr || 1;
    const atrExpansion = atr14 > 0 ? (atr / atr14) : 1.0;

    const ema20Raw = await redisClient.get(`ema:20:${symbol}`);
    const ema20 = ema20Raw ? parseFloat(ema20Raw) : 0;

    const volumeSurge = volumeRatio > 2.0;
    const atrSurge = atrExpansion > 1.2;
    const isLong = side === 'buy' || side === 'LONG';
    const priceAboveEMA = ema20 > 0 ? (isLong ? currentPrice > ema20 : currentPrice < ema20) : true;
    const shouldTrail = (volumeSurge || atrSurge) && priceAboveEMA;

    if (shouldTrail) {
      log(`[TRAIL-TP] CHECK ${symbol} | volRatio: ${volumeRatio.toFixed(2)}x | atrExp: ${atrExpansion.toFixed(2)}x | emaOK: ${priceAboveEMA} → TRAILING`);
    }

    return shouldTrail;
  } catch (e) {
    return false;
  }
}
