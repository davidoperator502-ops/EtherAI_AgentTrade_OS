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
  OMEGA_EXIT_CONFIG,
  calculateATRTrailingShield,
  checkOracleVeto,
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
  log(`🛡️ [SAFE] Uncaught Exception ABSORBIDA (NO CRASH): ${err.message} — [LEY 9] AUTOPRESERVACIÓN: el proceso NO termina`);
  // [FIX v18.6-redteam] Solo un handler uncaughtException — absorbemos todo, nunca process.exit()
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

// Función para backoff exponencial
async function executeWithRetry(symbol, direction, qty, price, type, isLive, maxRetries = 5, sl = null, tp = null) {
  let attempt = 0;
  let delay = 1000; // 1s
  
  // ━━ SHADOW LIVE: Bloqueo de ejecución real ━━
  if (IS_LIVE_SIMULATED && isLive) {
    log(`👻 [SHADOW LIVE] Simulando ejecución de orden: ${symbol} ${direction} ${qty} @ ${price}`);
    return {
      orderId: `sim-live-${Date.now()}`,
      status: 'FILLED',
      filled: true,
      price: price,
      type: type,
      timestamp: Date.now()
    };
  }

  while (attempt <= maxRetries) {
    try {
      const result = await multiExchangeEngine.executeOrder(symbol, direction, qty, price, type, sl, tp);
      if (result === null) {
        log(`[RISK] ⚠️ Ejecución devolvió null para ${symbol}. Ignorando señal.`);
        return null;
      }

      return result;
    } catch (e) {
      const errorMsg = (e.message || '') + ' ' + (JSON.stringify(e) || '');
      const lowerError = errorMsg.toLowerCase();
      const isBybitError = lowerError.includes('bybit');
      const isBadSymbol = lowerError.includes('market symbol') || lowerError.includes('does not have');
      const isInsufficientFunds = lowerError.includes('insufficient balance') || lowerError.includes('170131');

      if (isBybitError && (isBadSymbol || isInsufficientFunds)) {
        log(`[RISK] ⚠️ Error de Bybit para ${symbol}: ${e.message}. Ignorando señal.`);
        return null;
      }

      const isConnectionError = lowerError.includes('closed') || 
                                lowerError.includes('socket') || 
                                lowerError.includes('timeout') ||
                                lowerError.includes('network') ||
                                lowerError.includes('econnreset');
      
      if (!isConnectionError || attempt === maxRetries) {
        log(`[RISK] ⚠️ Error final en ${symbol}: ${e.message}. Ignorando señal.`);
        return null;
      }
      
      attempt++;
      log(`🔄 [RETRY] Falló Binance API (Intento ${attempt}/${maxRetries}): ${e.message}`);
      log(`⏳ [RETRY] Backoff: Esperando ${delay}ms...`);
      await new Promise(r => setTimeout(r, delay));
      delay *= 2; // Exponencial: 1s, 2s, 4s, 8s, 16s
    }
  }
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

  log(`[GHOST-SNIPER] FEE-OPT ATTEMPT | ${symbol} | DynamicTimeout: ${dynamicTimeout}ms | razón: ${feeOpt.reason}`);

  for (let attempt = 1; attempt <= 2; attempt++) {
    let limitResult;
    try {
      limitResult = await executeWithRetry(
        symbol, direction, quantity, null,
        'LIMIT_MAKER_DYNAMIC', EXECUTOR_MODE === 'LIVE', 1,
        stopLoss, takeProfit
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
        EXECUTOR_MODE === 'LIVE',
        5,
        stopLoss,
        takeProfit
      );
      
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

// ━━ FRICCIÓN DEL MUNDO REAL ━━
// PAPER: Binance (0.1%) | LIVE_SIMULATED: Bybit (0.055%)
const TAKER_FEE_PAPER = 0.001; 
const TAKER_FEE_BYBIT = 0.00055;
const SLIPPAGE_ATR_MULTIPLIER = 0.02;

// Función: Slippage dinámico basado en ATR
async function calculateSlippagePrice(symbol, currentPrice, direction, atrValue) {
  // No aplicar slippage en LIVE real (el mercado lo da natural)
  if (EXECUTOR_MODE === 'LIVE') return currentPrice;
  
  const atr = parseFloat(atrValue) || 0;
  const slippage = atr * SLIPPAGE_ATR_MULTIPLIER;
  
  const slippagePrice = direction === 'buy' || direction === 'LONG'
    ? currentPrice + slippage
    : currentPrice - slippage;
  
  log(`📉 [SLIPPAGE] ${symbol}: ${direction} | Price: ${currentPrice} -> ${slippagePrice.toFixed(6)} | Mode: ${EXECUTOR_MODE}`);
  
  return slippagePrice;
}

// Función: Calcular comisiones
function calculateFees(positionSizeUSD) {
  if (EXECUTOR_MODE === 'LIVE') return 0; // El exchange ya las descuenta del balance real
  
  const feeRate = IS_LIVE_SIMULATED ? TAKER_FEE_BYBIT : TAKER_FEE_PAPER;
  const totalFee = positionSizeUSD * (feeRate * 2); // Entrada + Salida
  
  log(`💰 [FEES] Comisión simulada (${IS_LIVE_SIMULATED ? 'Bybit' : 'Binance'}): $${totalFee.toFixed(4)}`);
  return totalFee;
}

// ━━ GHOST SNIPER ELITE v1.0 — ZERO-FEE DOCTRINE [LEY 5][LEY 6] ━━
// FASE Q: Q-Learning feedback loop — cada fill/rejection/abort retroalimenta selflearning:q_table
const GHOST_SNIPER_CONFIG = {
  MAX_MAKER_ATTEMPTS: 2,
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
  const isLive = EXECUTOR_MODE === 'LIVE';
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
      stopLoss, takeProfit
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
      log(`[GHOST-SNIPER] ↻ REJECTED | ${symbol} | intento: ${attempt}/${maxMakerAttempts} | tipo: MAKER | estado: POST-ONLY RECHAZADO | recalculando...`);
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

  const fillProb = Math.min(confidence, 0.92);
  log(`[GHOST-SNIPER] EVALUANDO FALLBACK | ${symbol} | confianza: ${(confidence * 100).toFixed(0)}% | fillProb: ${(fillProb * 100).toFixed(0)}% | umbral: ${(dynamicFallbackConfidence * 100).toFixed(0)}% | Q-adjusted`);

  if (confidence >= dynamicFallbackConfidence) {
    _gsRedis.incr('metrics:ghost_smart_fallbacks').catch(() => {});
    _gsRedis.set('ghost_sniper:last_entry', JSON.stringify({ symbol, direction, strategy: 'SMART_FALLBACK', confidence, timestamp: Date.now() })).catch(() => {});
    log(`[GHOST-SNIPER] 🚀 SMART FALLBACK | ${symbol} | tipo: MARKET | slippageMax: ${(GHOST_SNIPER_CONFIG.SMART_FALLBACK_SLIPPAGE_BPS * 100).toFixed(2)}% | razón: momentum alto`);
    updateGhostSniperQLearning(symbol, -0.3, 'rejection');
    return await executeWithRetry(symbol, direction, qty, null, 'STOP_LOSS', isLive, 3, stopLoss, takeProfit);
  }

  _gsRedis.incr('metrics:ghost_aborts').catch(() => {});
  _gsRedis.set('ghost_sniper:last_entry', JSON.stringify({ symbol, direction, strategy: 'ABORT', confidence, timestamp: Date.now() })).catch(() => {});
  log(`[GHOST-SNIPER] 🛑 ABORT | ${symbol} | razón: fillProb ${(fillProb * 100).toFixed(0)}% < umbral ${(dynamicFallbackConfidence * 100).toFixed(0)}% | Q-adjusted | libro seco / señal débil`);
  updateGhostSniperQLearning(symbol, -0.5, 'abort');
  return null;
}

const tradeMutex = new Map();

// ━━ ANTI-BURST GATE v10.13: Sequential Trade Processing ━━
// Prevents race condition where N signals arrive simultaneously,
// all pass claimSymbol, and all create duplicate positions.
let _tradeQueueBusy = false;
const _tradeQueue = [];

async function _drainTradeQueue() {
  if (_tradeQueueBusy || _tradeQueue.length === 0) return;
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

class ExecutorAgent {
  constructor() {
    // ━━ v13.7: SHARED Redis connection pool (reduces ~75 connections → ~3 per process) ━━
    this.redisPub = getSharedSubscriber();     // Subscriber (subscribe mode)
    this.redisCmd = getSharedClient();         // Commands (GET, SET, MGET, etc.)
    this.redisPubOut = getSharedPublisher();   // Publisher (PUBLISH only — NOT in subscriber mode)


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
    const CLOSE_POSITION_CHANNEL = `CLOSE_POSITION_${EXECUTOR_MODE.toLowerCase()}`;
    await this.redisPub.subscribe('RISK_DECISION', CLOSE_POSITION_CHANNEL, 'CLOSE_POSITION', 'KILL_SWITCH');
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
          if (!data?.symbol) return;
          
          await new Promise((resolve) => {
            _tradeQueue.push({ executor: this, data, resolve });
            _drainTradeQueue();
          });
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
    })();

    // ━━ v10.4 RECONCILIATION ENGINE: Bybit → Redis Sync ━━
    // Every 60s, queries Bybit for actual open positions and purges ghost trades
    // that exist in Redis but NOT on Bybit. Also detects orphan Bybit positions.
    setInterval(async () => {
      try {
        if (EXECUTOR_MODE === 'LIVE' && multiExchangeEngine.muscle) {
          await this.reconcileActivePositions();
        } else {
          // PAPER/LIVE_SIMULATED: Internal Redis-only reconciliation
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
              await this.redisCmd.srem(OPEN_TRADES_SET, member);
              ghostCount++;
            }
          }

          if (myTrades.length === 0) return;

          const orderKeys = myTrades.map(t => `${REDIS_PREFIX}:order:${t.tradeId}`);
          const orderValues = await this.redisCmd.mget(...orderKeys);

          for (let i = 0; i < myTrades.length; i++) {
            if (!orderValues[i]) {
              // [LEY 8] HUMAN FEEDBACK LOOP: Ghost purged = posible cierre manual
              try {
                const durationMins = (Date.now() - (myTrades[i].openedAt || myTrades[i].createdAt || Date.now())) / 60000;
                await procesarHumanOverride(myTrades[i].symbol, myTrades[i].direction || myTrades[i].side, 0, durationMins);
              } catch (hfbErr) { /* never block reconciliation */ }

              await this.redisCmd.srem(OPEN_TRADES_SET, myTrades[i].raw);
              await this.redisCmd.del(`${REDIS_PREFIX}:trailing_sl:${myTrades[i].tradeId}`);
              await this.redisCmd.del(`${REDIS_PREFIX}:trailing_tp:${myTrades[i].tradeId}`);
              if (myTrades[i].symbol) await this.releaseSymbol(myTrades[i].symbol);
              ghostCount++;
              log(`👻 [RECONCILE-INTERNAL] Ghost trade purged: ${myTrades[i].tradeId} (${myTrades[i].symbol}) — no order key`);
            }
          }

          if (ghostCount > 0) {
            log(`👻 [RECONCILE-INTERNAL] Total ghosts purged: ${ghostCount}`);
          }
        }
      } catch (e) {
        log(`⚠️ [RECONCILE] Error: ${e.message}`);
      }
    }, 60000);
    log(`🔄 Reconciliation Engine v10.4 activo (cada 60s) | ${EXECUTOR_MODE === 'LIVE' ? 'BYBIT→REDIS' : 'REDIS-INTERNAL'}`);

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
          marketKeys.push(`regime:${sym}`);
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

            // ━━━ DIRECTIVE 2: ATR TRAILING SHIELD + TIME-DECAY ━━━
            // v10.4: Trailing SL now syncs to Bybit native Trading Stop in LIVE mode
            const atr = atrMap.get(symbolNorm) || 0;
            const regime = regimeMap.get(symbolNorm);
            const orderBlock = obMap.get(symbolNorm);

            // [v16.1.0] AUTHORITY HANDOVER: If trade is 'livefire-', respect persistedSL as source of truth.
            // SmartLiveFire daemon is the Brain, Executor is the Muscle.
            if (trade.tradeId.startsWith('livefire-')) {
               if (persistedSL && parseFloat(persistedSL) !== currentSL) {
                 currentSL = parseFloat(persistedSL);
                 trailingSLUpdated = true;
               }
            } else if (atr > 0 && entryPrice > 0) {
              const feeOffset = entryPrice * OMNI_EXIT_FEE_TOTAL;
              const trailingDistance = atr * OMNI_EXIT_TRAILING_DIST;
              let trailingMovedOnBybit = false;

              if (side === 'buy' || side === 'LONG') {
                const activationPrice = entryPrice + (atr * OMNI_EXIT_ACTIVATION_ATR);
                if (currentPrice > activationPrice) {
                  let newSL = currentPrice - trailingDistance;
                  // Breakeven floor: never below entry + fees
                  if (newSL < entryPrice + feeOffset) newSL = entryPrice + feeOffset;
                  // Ratchet: SL only moves UP
                  if (newSL > currentSL) {
                    currentSL = newSL;
                    trailingSLUpdated = true;
                  }
                }
              } else {
                const activationPrice = entryPrice - (atr * OMNI_EXIT_ACTIVATION_ATR);
                if (currentPrice < activationPrice) {
                  let newSL = currentPrice + trailingDistance;
                  // Breakeven ceiling: never above entry - fees
                  if (newSL > entryPrice - feeOffset) newSL = entryPrice - feeOffset;
                  // Ratchet: SL only moves DOWN (or initializes from 0)
                  if (newSL < currentSL || currentSL <= 0) {
                    currentSL = newSL;
                    trailingSLUpdated = true;
                  }
                }
              }

              // ━━ v10.4: Sync trailing SL to Bybit native Trading Stop ━━
              if (trailingSLUpdated && EXECUTOR_MODE === 'LIVE' && multiExchangeEngine.muscle) {
                try {
                  const tpToSync = takeProfit > 0 ? takeProfit : null;
trailingMovedOnBybit = await multiExchangeEngine.updateTradingStop(
                     symbol, side, currentSL, tpToSync, entryPrice, exchange
                   );
                  if (trailingMovedOnBybit === true) {
                    log(`📐 [TRAILING STOP] Movido a $${currentSL.toFixed(6)} en ${exchange.toUpperCase()} para ${symbol} | ${side}`);
                  }
                } catch (syncErr) {
                  log(`⚠️ [TRAILING STOP] Error sincronizando SL a Bybit para ${symbol}: ${syncErr.message}`);
                }
              }

              // Batch-persist updated trailing SL to Redis
              if (trailingSLUpdated) {
                trailingSLPipeline.set(trailingSLKey, currentSL.toString(), 'EX', OMNI_EXIT_TRAILING_SL_TTL);
                trailingSLWrites++;
                log(`📐 [OMNI-EXIT] TRAIL ${symbol} | ${side} | SL: ${stopLoss.toFixed(4)} → ${currentSL.toFixed(4)} | Price: ${currentPrice.toFixed(4)} | ATR: ${atr.toFixed(4)}${trailingMovedOnBybit ? ' | SYNCED→BYBIT' : ''}`);
              }
            }

            // ━━━ DIRECTIVE 3: SMART REVERSAL (CAPITAL PROTECTION) ━━━

            if (!shouldClose && regime) {
              if (side === 'buy' || side === 'LONG') {
                const bearishOB = orderBlock && orderBlock.direction === 'sell';
                if (regime === 'FLASH_CRASH' || regime === 'BEAR' || bearishOB) {
                  closeReason = 'SMART_REVERSAL';
                  shouldClose = true;
                  log(`🔄 [OMNI-EXIT] SMART_REVERSAL ${symbol} LONG | Regime: ${regime || 'N/A'} | BearishOB: ${!!bearishOB}`);
                }
              } else {
                const bullishOB = orderBlock && orderBlock.direction === 'buy';
                if (regime === 'BULL' || regime === 'BREAKOUT' || bullishOB) {
                  closeReason = 'SMART_REVERSAL';
                  shouldClose = true;
                  log(`🔄 [OMNI-EXIT] SMART_REVERSAL ${symbol} SHORT | Regime: ${regime || 'N/A'} | BullishOB: ${!!bullishOB}`);
                }
              }
            }

            // ━━━ TP/SL CHECK + TRAILING TP CONVERSION ━━━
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

            // ━━━ TIMEOUT CHECK ━━━
            const age = now - (trade.openedAt || 0);
            if (!shouldClose && age > STALE_TRADE_THRESHOLD_MS) {
              closeReason = 'TIMEOUT';
              shouldClose = true;
            }

            // ━━━ EXECUTE CLOSE: Send close order to Bybit in LIVE mode ━━
            if (shouldClose) {
              // ━━ v10.4: Send actual close order to Bybit for LIVE positions ━━
              if (EXECUTOR_MODE === 'LIVE' && multiExchangeEngine.muscle) {
                try {
                  const closeResult = await multiExchangeEngine.closePosition(
                    symbol, side, parseFloat(order.size || (order.positionSizeUSD / entryPrice)), exchange
                  );
                  if (closeResult && closeResult.status !== 'already_closed') {
                    log(`✅ [EXCHANGE-CLOSE] Position closed on ${exchange.toUpperCase()}: ${symbol} | ${closeReason} | Order: ${closeResult.id || 'N/A'}`);
                  } else if (closeResult && closeResult.status === 'already_closed') {
                    log(`ℹ️ [EXCHANGE-CLOSE] ${symbol} already closed on ${exchange.toUpperCase()} — cleaning Redis`);
                    await this.releaseSymbol(symbol).catch(() => {});
                  } else {
                    log(`⚠️ [EXCHANGE-CLOSE] Failed to close ${symbol} on ${exchange.toUpperCase()} — will retry on next cycle`);
                  }
                } catch (closeErr) {
                  log(`⚠️ [EXCHANGE-CLOSE] Error closing ${symbol} on ${exchange.toUpperCase()}: ${closeErr.message} — will retry on next cycle`);
                }
              }

              log(`🎯 [OMNI-EXIT] ${symbol} | ${closeReason} | Entry: ${entryPrice} | Current: ${currentPrice} | TP: ${takeProfit} | SL: ${currentSL.toFixed(4)} (orig: ${stopLoss})`);

              // Calcular PnL
              let pnl = 0;
              if (side === 'buy' || side === 'LONG') {
                pnl = (currentPrice - entryPrice) * (order.positionSizeUSD / entryPrice);
              } else {
                pnl = (entryPrice - currentPrice) * (order.positionSizeUSD / entryPrice);
              }
              pnl -= (order.entryFee || 0);

              // Publicar cierre
              await this.redisPubOut.publish('CLOSE_POSITION', JSON.stringify({
                tradeId: trade.tradeId,
                symbol,
                reason: closeReason,
                exitPrice: currentPrice,
                pnl,
                direction: side,
                exchange
              }));
            }
          } catch (e) {
            // Individual trade error — continue processing others
          }
        }

        // ───── Execute batched trailing SL writes ─────
        if (trailingSLWrites > 0) {
          await trailingSLPipeline.exec();
        }
      } catch (e) {
        log(`⚠️ [OMNI-EXIT] Error: ${e.message}`);
      }
    }, 30000);
    log(`👁️ Omni-Exit V3.0 activo (cada 30s) | Trailing + Smart Reversal + Pipeline`);

    // ━━ v7.2: OMNI-RECOVERY AUTO-HEALING ━━
    setInterval(async () => {
      if (EXECUTOR_MODE !== 'LIVE' || !multiExchangeEngine.muscle) return;
      
      const isConnected = await multiExchangeEngine.checkConnection();
      if (!isConnected.muscle) {
        log(`⚠️ [HEALTH CHECK] Conexión perdida con BYBIT (MUSCLE). Intentando reconexión...`);
        try {
          await multiExchangeEngine.init(); 
          const status = await multiExchangeEngine.checkConnection();
          if (status.muscle) {
            log(`✅ [HEALTH CHECK] Reconexión exitosa a BYBIT.`);
          } else {
            log(`❌ [HEALTH CHECK] Reconexión fallida. Reintentando en 30s...`);
          }
        } catch(err) {
          log(`❌ [HEALTH CHECK] Error crítico en reconexión: ${err.message}`);
        }
      }
    }, 30000);
    log(`🩺 Health Check de BYBIT activo (cada 30s)`);
  }

  async handleClosePosition(message) {
    try {
      const data = JSON.parse(message);
      const { symbol, tradeId, reason, exitPrice, pnl, exchange } = data;
      // ━━ [LEY 1] MODE SEPARATION: Skip closes from other executor modes ━━
      const modePrefix = EXECUTOR_MODE === 'LIVE' ? 'live-' : 'paper-';
      // [v13.5.4] Auto-generate tradeId if missing to prevent startsWith crash
      let finalTradeId = tradeId;
      if (!finalTradeId) {
        finalTradeId = `${modePrefix}${symbol}-${Date.now()}`;
        log(`⚠️ [AUTO-ID] tradeId no provisto, generado: ${finalTradeId}`);
      }
      if (!finalTradeId.startsWith(modePrefix) && !finalTradeId.startsWith('adopted-') && !finalTradeId.startsWith('guard-')) {
        log(`⏭️ [LEY 1] CIERRE OMITIDO: ${finalTradeId} pertenece a otro modo (esperaba ${modePrefix}*)`);
        return;
      }
      log(`🚨 CIERRE RECIBIDO: ${symbol} | Razón: ${reason} | Exit: ${exitPrice} | Exchange: ${exchange || 'hyperliquid'}`);

      // ━━ [LEY 6] Safety net: cerrar en exchange si aún está abierto ━━
      // Puede venir de risk managers que no cierran directamente en exchange
      try {
        if (multiExchangeEngine.muscle) {
          const orderData = await this.redisCmd.get(`${REDIS_PREFIX}:order:${tradeId}`);
          if (orderData) {
            const order = JSON.parse(orderData);
            const closeSize = parseFloat(order.size || (order.positionSizeUSD / (parseFloat(order.entryPrice) || 1)) || 0);
            if (closeSize > 0) {
              const safeExchange = exchange || order.exchange || 'hyperliquid';
              await multiExchangeEngine.closePosition(symbol, order.side || order.direction, closeSize, safeExchange);
            }
          }
        }
      } catch (_) { /* non-blocking — posición ya cerrada */ }

      // ━━ TITANIUM V3.0: Actualizar balance tras cierre ━━
      const orderKey = `${REDIS_PREFIX}:order:${tradeId}`;
      const orderData = await this.redisCmd.get(orderKey);
      let pnlAmount = 0;
      
      if (orderData && pnl === undefined) {
        try {
          const order = JSON.parse(orderData);
          const entryPrice = parseFloat(order.entryPrice) || 0;
          const positionSizeUSD = parseFloat(order.positionSizeUSD) || 100;
          const direction = order.side || order.direction;
          
          // Calcular PnL
          if (direction === 'buy' || direction === 'LONG') {
            pnlAmount = (parseFloat(exitPrice) - entryPrice) * (positionSizeUSD / entryPrice);
          } else {
            pnlAmount = (entryPrice - parseFloat(exitPrice)) * (positionSizeUSD / entryPrice);
          }
          
          // Restar fees
          const fees = order.entryFee || 0;
          pnlAmount -= fees;
        } catch (e) {
          log(`[TITANIUM] ⚠️ Error calculando PnL: ${e.message}`);
        }
      } else if (pnl !== undefined) {
        pnlAmount = pnl;
      }
      
      // Actualizar balance de Titanium
      const newBalance = currentBalance + pnlAmount;
      activeTradeWrites++;
      try {
        await updateTitaniumState(this.redisCmd, newBalance, tradeId);
        log(`[TITANIUM] Balance actualizado: $${currentBalance.toFixed(2)} → $${newBalance.toFixed(2)} | PnL: ${pnlAmount >= 0 ? '+' : ''}$${pnlAmount.toFixed(2)}`);
      } catch (e) {
        log(`[TITANIUM] ⚠️ Error actualizando estado: ${e.message}`);
      } finally {
        activeTradeWrites--;
      }
      
      // ━━ OMNI-BERSERKER V9.0: StairLock Update ━━
      try {
        const stairLockState = await updateStairLock(newBalance, pnlAmount);
        if (stairLockState && stairLockState.coreCapital > 100) {
          log(`🔥 [BERSERKER] 🔒 StairLock actualizado | CORE: $${stairLockState.coreCapital} | HMO: $${stairLockState.houseMoney.toFixed(2)}`);
        }
      } catch (e) {
        log(`[BERSERKER] ⚠️ Error actualizando StairLock: ${e.message}`);
      }
      
      // ━━ v10.3 GHOST TRADE FIX: Atomic removal by scanning SET members ━━
      // The old code used srem with a partial JSON {tradeId, symbol} which NEVER
      // matched the stored format {tradeId, symbol, openedAt, executorMode}.
      activeTradeWrites++;
      try {
        const allMembers = await this.redisCmd.smembers(OPEN_TRADES_SET);
        let removed = false;
        for (const member of allMembers) {
          try {
            const parsed = JSON.parse(member);
            if (parsed.tradeId === tradeId) {
              await this.redisCmd.srem(OPEN_TRADES_SET, member);
              if (parsed.symbol) await this.releaseSymbol(parsed.symbol);
              removed = true;
              log(`🧹 [GHOST-FIX] Trade removido del SET: ${tradeId} (${symbol})`);
              break;
            }
          } catch (_) { /* malformed entry */ }
        }
        if (!removed) {
          log(`⚠️ [GHOST-FIX] Trade ${tradeId} no encontrado en SET — posible limpieza previa`);
        }
        await this.redisCmd.del(orderKey);
        // ━━ OMNI-EXIT V3.0: Cleanup persisted trailing SL ━━
        await this.redisCmd.del(`${REDIS_PREFIX}:trailing_sl:${tradeId}`);
        await this.redisCmd.del(`${REDIS_PREFIX}:trailing_tp:${tradeId}`);
      } finally {
        activeTradeWrites--;
      }
      
      await this.redisPubOut.publish('POSITION_CLOSED', JSON.stringify({
        tradeId,
        symbol,
        reason,
        exitPrice,
        pnl: pnlAmount,
        closedAt: Date.now(),
        executorMode: EXECUTOR_MODE,
        exchange: exchange || 'hyperliquid'
      }));
      
      // ━━ TRADE JOURNAL: Actualizar trade al cerrar ━━
      try {
        await tradeJournalService.updateTrade(tradeId, {
          status: 'CLOSED',
          closeReason: reason,
          exitPrice: parseFloat(exitPrice),
          pnl: pnlAmount,
          pnlUSD: pnlAmount,
          closeTime: Date.now(),
          exitFee: 0,
          exchange: exchange || 'hyperliquid'
        });
        log(`📓 [JOURNAL] Trade cerrado en journal: ${pnlAmount >= 0 ? '+' : ''}$${pnlAmount.toFixed(2)}`);
      } catch (e) {
        log(`⚠️ [JOURNAL] Error actualizando cierre: ${e.message}`);
      }
      
      // 🧠 NEURAL BRIDGE bridge
      await this.redisPubOut.publish('TRADE_COMPLETE', JSON.stringify({
        tradeId,
        symbol,
        reason,
        exitPrice,
        pnl: pnlAmount,
        direction: data.direction || 'unknown',
        closedAt: Date.now(),
        executorMode: EXECUTOR_MODE,
        source: 'executor-neural-bridge',
        exchange: exchange || 'hyperliquid'
      }));
      
      log(`✅ Posición cerrada: ${symbol} | ${reason} | PnL: ${pnlAmount >= 0 ? '+' : ''}$${pnlAmount.toFixed(2)}`);
    } catch (e) {
      log(`❌ Error cerrando posición: ${e.message}`);
    }
  }

  // [LEY 7] reconcileActivePositions — sincronía bidireccional Bybit↔Redis cada 60s (LIVE)
  async reconcileActivePositions() {
    try {
      // ━━ Step 1: Get Redis open trades for this executor mode ━━
      const allMembers = await this.redisCmd.smembers(OPEN_TRADES_SET);
      const myTrades = [];

      for (const member of allMembers) {
        try {
          const parsed = JSON.parse(member);
          if (parsed.executorMode !== EXECUTOR_MODE) continue;
          myTrades.push({ raw: member, ...parsed });
        } catch (_) {
          await this.redisCmd.srem(OPEN_TRADES_SET, member);
        }
      }

      if (myTrades.length === 0) return;

      // ━━ Step 2: Query positions from ALL exchanges ━━
      const hyperliquidPositions = await multiExchangeEngine.fetchOpenPositions('hyperliquid');
      const allExchangePositions = {};
      for (const p of hyperliquidPositions) allExchangePositions[p.symbol] = 'hyperliquid';

      // ━━ [LEY 7] Step 3: Purge ghost trades (NOT found on any exchange) ━━
      let ghostCount = 0;
      for (const trade of myTrades) {
        const orderKey = `${REDIS_PREFIX}:order:${trade.tradeId}`;
        const orderData = await this.redisCmd.get(orderKey);

        // Skip trades without order data — let the internal reconciliation handle them
        if (!orderData) {
          await this.redisCmd.srem(OPEN_TRADES_SET, trade.raw);
          await this.redisCmd.del(`${REDIS_PREFIX}:trailing_sl:${trade.tradeId}`);
          await this.redisCmd.del(`${REDIS_PREFIX}:trailing_tp:${trade.tradeId}`);
          if (trade.symbol) await this.releaseSymbol(trade.symbol);
          ghostCount++;
          log(`👻 [RECONCILE] Ghost trade (no order key): ${trade.tradeId} (${trade.symbol})`);
          continue;
        }

        // Read exchange tag from order data to check against correct exchange
        const parsedOrder = JSON.parse(orderData);
        const tradeExchange = parsedOrder.exchange || 'hyperliquid';
        const tradeSymbol = trade.symbol || '';
        const tradeSymbolRaw = tradeSymbol.replace('/', '').replace(':USDT', '').toUpperCase();

        let existsOnExchange = false;

        if (tradeExchange === 'hyperliquid') {
          // Check against Hyperliquid positions
          existsOnExchange = hlSymbolSet.has(tradeSymbol) ||
            hyperliquidPositions.some(p => p.symbol === tradeSymbol || p.symbol === tradeSymbolRaw);
        } else {
          // Check against Bybit positions
          existsOnExchange = bybitSymbolSet.has(tradeSymbolRaw) ||
            bybitSymbolSet.has(tradeSymbol) ||
            bybitNormalizedSet.has(tradeSymbol) ||
            bybitPositions.some(p =>
              p.symbol === tradeSymbolRaw ||
              p.symbol === tradeSymbol ||
              p.normalizedSymbol === tradeSymbol
            );
          // Fallback: check both exchanges if not found on Bybit
          if (!existsOnExchange) {
            existsOnExchange = hlSymbolSet.has(tradeSymbol) ||
              hyperliquidPositions.some(p => p.symbol === tradeSymbol || p.symbol === tradeSymbolRaw);
          }
        }

        if (!existsOnExchange) {
          // [LEY 8] HUMAN FEEDBACK LOOP: Reportar cierre manual a la Q-Table
          try {
            const durationMins = (Date.now() - (trade.openedAt || trade.createdAt || Date.now())) / 60000;
            const realizedPnl = parseFloat(parsedOrder.realizedPnl || trade.realizedPnl || 0);
            await procesarHumanOverride(trade.symbol, trade.direction || trade.side, realizedPnl, durationMins);
          } catch (hfbErr) { /* nunca bloquear reconciliation por feedback */ }

          // Position closed on exchange but still in Redis → GHOST TRADE
          await this.redisCmd.srem(OPEN_TRADES_SET, trade.raw);
          await this.redisCmd.del(orderKey);
          await this.redisCmd.del(`${REDIS_PREFIX}:trailing_sl:${trade.tradeId}`);
          await this.redisCmd.del(`${REDIS_PREFIX}:trailing_tp:${trade.tradeId}`);
          if (trade.symbol) await this.releaseSymbol(trade.symbol);
          ghostCount++;

          log(`🧹 [RECONCILE] GHOST PURGED: ${trade.tradeId} (${trade.symbol}) — closed on ${tradeExchange} but still in Redis`);

          // Notify that position was closed
          try {
            await this.redisPubOut.publish('POSITION_CLOSED', JSON.stringify({
              tradeId: trade.tradeId,
              symbol: trade.symbol,
              reason: 'RECONCILIATION',
              exitPrice: 0,
              pnl: 0,
              closedAt: Date.now(),
              executorMode: EXECUTOR_MODE,
              exchange: tradeExchange
            }));
          } catch (_) {}
        }
      }

      // ━━ Step 4: Detect orphan positions on ANY exchange ━━
      const redisSymbolSet = new Set(myTrades.filter(t => t.symbol).map(t => {
        const s = t.symbol || '';
        return s.replace('/', '').replace(':USDT', '').toUpperCase();
      }));

      for (const pos of [...bybitPositions, ...hyperliquidPositions]) {
        const posSymRaw = pos.symbol || pos.normalizedSymbol;
        const posSymNorm = (pos.symbol || '').replace('/USDT:USDT', '').replace('/USDT', '').toUpperCase();

        if (!redisSymbolSet.has(posSymRaw) && !redisSymbolSet.has(posSymNorm)) {
          log(`⚠️ [RECONCILE] ORPHAN on ${(pos.exchange || 'unknown').toUpperCase()}: ${pos.symbol} ${pos.side} ${pos.size} @ $${pos.entryPrice} — not tracked in Redis`);
        }
      }

      if (ghostCount > 0) {
        log(`🧹 [RECONCILE] Total ghosts purged: ${ghostCount}/${myTrades.length}`);
      }
    } catch (e) {
      log(`⚠️ [RECONCILE-BYBIT] Error: ${e.message}`);
    }
  }

  async checkOpenTrades() {
    const count = await this.redisCmd.scard(OPEN_TRADES_SET);
    return count;
  }

  async isSymbolOpen(symbol) {
    try {
      const trades = await this.redisCmd.smembers(OPEN_TRADES_SET);
      return trades.some(t => {
        try { return JSON.parse(t).symbol === symbol; } catch { return false; }
      });
    } catch { return false; }
  }

  // [LEY 7] claimSymbol — LUA atomic lock previene dedup races entre twin executors
  async claimSymbol(symbol) {
    const lockKey = `${REDIS_PREFIX}:symbol_lock:${symbol}`;
    
    // [FIX v13.5.4] TELEMETRÍA TÁCTICA: Log state before LUA
    try {
      const lockExists = await this.redisCmd.exists(lockKey);
      const openTrades = await this.redisCmd.smembers(OPEN_TRADES_SET);
      log(`🔍 [CLAIM-DEBUG] symbol=${symbol} | lockExists=${lockExists} | openTradesCount=${openTrades.length} | openTrades=${JSON.stringify(openTrades)}`);
    } catch (e) {
      log(`⚠️ [CLAIM-DEBUG] Error reading pre-LUA state: ${e.message}`);
    }
    
    // [v14.2] LUA RE-ENABLED — v13.5.4 had disabled this for debugging, but
    // without it there's ZERO duplicate protection. Re-enabled with telemetry.
    const result = await this.redisCmd.eval(
      `
      if redis.call("EXISTS", KEYS[1]) == 1 then return 0 end
      local trades = redis.call("SMEMBERS", KEYS[2])
      for _, raw in ipairs(trades) do
        local ok, trade = pcall(cjson.decode, raw)
        if ok and trade["symbol"] == ARGV[2] then return 0 end
      end
      redis.call("SET", KEYS[1], "1", "PX", ARGV[1])
      return 1
      `,
      2,
      lockKey,
      OPEN_TRADES_SET,
      '86400000',
      symbol
    );

    // [v14.2] TELEMETRÍA TÁCTICA: Log result after LUA
    log(`🔍 [CLAIM-DEBUG] symbol=${symbol} | LUA result=${result} | claimGranted=${Number(result) === 1}`);

    return Number(result) === 1;
  }

  async releaseSymbol(symbol) {
    const lockKey = `${REDIS_PREFIX}:symbol_lock:${symbol}`;
    await this.redisCmd.del(lockKey);
  }

  async rebuildSymbolLocks() {
    try {
      const trades = await this.redisCmd.smembers(OPEN_TRADES_SET);
      const symbols = new Set();
      for (const raw of trades) {
        try {
          const trade = JSON.parse(raw);
          if (trade.symbol) symbols.add(trade.symbol);
        } catch (_) {}
      }

      // [FIX v13.5.4] Si no hay trades, ELIMINAR todos los locks en lugar de asumir vivos
      if (symbols.size === 0) {
        const keys = await this.redisCmd.keys(`${REDIS_PREFIX}:symbol_lock:*`);
        if (keys.length > 0) {
          await this.redisCmd.del(...keys);
          log(`🛡️ [LUA-LOCK-REBUILD] ${keys.length} candados huérfanos ELIMINADOS (open_trades vacío)`);
        }
        return;
      }

      for (const symbol of symbols) {
        await this.redisCmd.set(`${REDIS_PREFIX}:symbol_lock:${symbol}`, '1', 'PX', 86400000);
      }

      log(`🛡️ [LUA-LOCK-REBUILD] ${symbols.size} candados reconstruidos desde open_trades`);
    } catch (e) {
      log(`⚠️ [LUA-LOCK-REBUILD] Error reconstruyendo candados: ${e.message}`);
    }
  }

  async addOpenTrade(tradeId, symbol) {
    activeTradeWrites++;
    try {
      const base = symbol.replace(/\/.*$/, '').replace(/USDT.*$|USDC.*$|:.*$/i, '');
      const existing = await this.redisCmd.smembers(OPEN_TRADES_SET);
      for (const m of existing) {
        try {
          const p = JSON.parse(m);
          if (p.executorMode !== EXECUTOR_MODE) continue;
          const existingBase = (p.symbol || '').replace(/\/.*$/, '').replace(/USDT.*$|USDC.*$|:.*$/i, '');
          if (existingBase === base && p.symbol !== symbol) {
            return;
          }
        } catch (_) {}
      }
      await this.redisCmd.set(`${REDIS_PREFIX}:symbol_lock:${symbol}`, '1', 'PX', 86400000);
      await this.redisCmd.sadd(OPEN_TRADES_SET, JSON.stringify({ 
        tradeId, 
        symbol, 
        openedAt: Date.now(),
        executorMode: EXECUTOR_MODE 
      }));
    } finally {
      activeTradeWrites--;
    }
  }

  async cleanupStaleTrades() {
    try {
      const trades = await this.redisCmd.smembers(OPEN_TRADES_SET);
      const now = Date.now();
      let cleaned = 0;
      
      for (const tradeStr of trades) {
        try {
          const trade = JSON.parse(tradeStr);
          if (trade.executorMode !== EXECUTOR_MODE) continue;
          
          const age = now - (trade.openedAt || 0);
          if (age > STALE_TRADE_THRESHOLD_MS) {
            activeTradeWrites++;
            try {
              await this.redisCmd.srem(OPEN_TRADES_SET, tradeStr);
              await this.redisCmd.del(`${REDIS_PREFIX}:order:${trade.tradeId}`);
              await this.redisCmd.del(`${REDIS_PREFIX}:trailing_sl:${trade.tradeId}`);
              await this.redisCmd.del(`${REDIS_PREFIX}:trailing_tp:${trade.tradeId}`);
              await this.releaseSymbol(trade.symbol);
            } finally {
              activeTradeWrites--;
            }
            cleaned++;
            log(`🧹 [ZOMBIE CLEANUP] Trade eliminado: ${trade.tradeId} (${Math.round(age/3600000)}h)`);
          }
        } catch (e) {
        }
      }
      
      if (cleaned > 0) {
        log(`🧹 [ZOMBIE CLEANUP] Total limpiados: ${cleaned}/${trades.length}`);
      }
    } catch (e) {
      log(`⚠️ Error en cleanup: ${e.message}`);
    }
  }

  async executeTrade(data) {
    const { symbol, price, direction, stopLoss, atr } = data;
    let takeProfit = data.takeProfit || data.target;
    if (!symbol || !direction) return;

    const mutexKey = `lock:${EXECUTOR_MODE}:${symbol}`;
    if (tradeMutex.has(mutexKey)) {
      log(`🛡️ [MUTEX] Bloqueado por operación pendiente: ${symbol}`);
      return;
    }

    tradeMutex.set(mutexKey, true);
    let tradeOpened = false;
    try {
      // ━━ KILL SWITCH CHECK ━━
      if (this.killSwitchActive || isShuttingDown) {
        log(`🔴 [KILL SWITCH/SHUTDOWN] BLOQUEADO: ${symbol} — Trading pausado / Proceso apagándose`);
        return;
      }

      const openCount = await this.checkOpenTrades();
      if (openCount >= MAX_CONCURRENT_TRADES) {
        log(`🛡️ [RISK GATE] BLOQUEADO: ${symbol} — ${openCount}/${MAX_CONCURRENT_TRADES} trades abiertos`);
        return;
      }
      
      const slPrice = parseFloat(stopLoss) || 0;
      const entryPriceRaw = parseFloat(price) || 0;
      
      // ═══ FASE 2: SECUENCIA BYBIT - Validación estricta de SL ═══
      let useStopLoss = null;
      if (slPrice > 0) {
        useStopLoss = slPrice;
      } else if (entryPriceRaw > 0) {
        useStopLoss = direction === 'buy' || direction === 'LONG' 
          ? entryPriceRaw * 0.98 : entryPriceRaw * 1.02;
      } else {
        // Fallback: usar precio actual del ticker si entryPriceRaw es inválido
        try {
          const cp = await this.redisCmd.get(`current_price:${symbol.replace('/', '')}`);
          if (cp) {
            const marketPrice = parseFloat(cp);
            useStopLoss = direction === 'buy' || direction === 'LONG' 
              ? marketPrice * 0.98 : marketPrice * 1.02;
          }
        } catch (e) {}
        if (!useStopLoss || useStopLoss <= 0) {
          log(`🛡️ [RISK GATE] SL inválido para ${symbol}. Abortando para evitar N/A...`);
          return;
        }
      }
      
      const titaniumCalc = calculateTitaniumPositionSize({
        capital: currentBalance,
        entryPrice: entryPriceRaw,
        stopLoss: useStopLoss,
        symbol: symbol
      });
      
      if (titaniumCalc.error) {
        log(`🚫 [TITANIUM] ${titaniumCalc.error}`);
        return;
      }
      
      const dynamicPositionSize = titaniumCalc.positionSizeUSD;
      const leverage = titaniumCalc.requiredLeverage;
      
      let atrValue = '0';
      try {
        atrValue = await this.redisCmd.get(`atr:5m:${symbol}`) || await this.redisCmd.get(`atr:${symbol}`) || '0';
      } catch (e) { /* Ignorar */ }
      
      const entryPrice = await calculateSlippagePrice(symbol, entryPriceRaw, direction, atrValue);
      
      // [LEY 5][v18.7] OPERATION LAZARUS — Hit-Rate Optimization: TP acercado 40%
      if (entryPrice > 0) {
        takeProfit = direction === 'buy' || direction === 'LONG'
          ? entryPrice * (1 + 0.009)
          : entryPrice * (1 - 0.009);
      }
      
      // [LEY 5][v18.7] ANTI-TAIL RISK SHIELD — Hard cap SL al -3% máximo apalancado
      const MAX_SL_PCT_AGT = 0.03;
      if (direction === 'buy' || direction === 'LONG') {
        useStopLoss = Math.max(useStopLoss, entryPrice * (1 - MAX_SL_PCT_AGT));
      } else {
        useStopLoss = Math.min(useStopLoss, entryPrice * (1 + MAX_SL_PCT_AGT));
      }
      
      let isBerserkerMode = false;
      let executionModeType = EXECUTOR_MODE;
      
      if (BERSERKER_MODE) {
        try {
          const volumeData = await this.redisCmd.get(`smc:volume:${symbol}`);
          if (volumeData) {
            const vol = JSON.parse(volumeData);
            const institutionalFlow = parseFloat(vol.institutionalFlow) || 0;
            if (institutionalFlow > BERSERKER_CONFIG.VOLUME_THRESHOLD) {
              isBerserkerMode = true;
              executionModeType = 'BERSERKER';
              log(`🔥 [BERSERKER] ⚡ MODO BERSERKER ACTIVADO | Vol: ${institutionalFlow.toFixed(2)} | ${symbol}`);
            }
          }
        } catch (e) { /* Ignore */ }
      }
      
      const effectiveLeverage = isBerserkerMode ? BERSERKER_LEVERAGE : leverage;
      const berserkerPositionSize = isBerserkerMode 
        ? dynamicPositionSize * BERSERKER_CONFIG.LEVERAGE_BONUS 
        : dynamicPositionSize;
      
      const dynamicQuantity = berserkerPositionSize / (entryPrice > 0 ? entryPrice : 1);
      const marginUsed = berserkerPositionSize / effectiveLeverage;

      if (entryPrice <= 0) {
        log(`🛡️ [RISK GATE] Precio inválido: ${symbol} @ ${entryPrice}`);
        return;
      }

      const tradeId = (data.tradeId && data.tradeId.startsWith('livefire-')) 
        ? data.tradeId 
        : `${executionModeType.toLowerCase()}-${Date.now()}-${Math.random().toString(36).substr(2, 6)}`;
      let result;
      
      if (isBerserkerMode) {
        let orderBlockData = null;
        try {
          const obData = await this.redisCmd.get(`apex:orderblock:${symbol}`);
          if (obData) orderBlockData = JSON.parse(obData);
        } catch (e) { /* Ignore */ }
        
        result = await executeBerserkerLimitOrders(symbol, direction, dynamicQuantity, entryPrice, useStopLoss, orderBlockData, takeProfit);

        const hasBerserkerExec = result && typeof result === 'object' && (result.id || result.orderId || result.filled);
        if (!hasBerserkerExec) {
          log(`⚠️ [NULL-SHIELD] Ejecución BERSERKER fallida para ${symbol}. result=${JSON.stringify(result)}. Ignorando...`);
          return;
        }
        
        if (result.filled && result.avgEntryPrice) {
          result.price = result.avgEntryPrice;
          if (EXECUTOR_MODE === 'LIVE') {
             try {
               log(`🔥 [BERSERKER] 🛡️ Colocando Stop-Loss tras entrada LIMIT`);
               await executeWithRetry(symbol, direction, dynamicQuantity, useStopLoss, 'STOP_LOSS', true, 5, useStopLoss, takeProfit);
             } catch (e) {
               log(`🔥 [BERSERKER] ❌ Error poniendo SL pos-limit: ${e.message}`);
             }
          }
        } else {
          log(`🔥 [BERSERKER] ⚠️ Ninguna orden límite llena → MARKET + SL`);
          result = await executeWithRetry(symbol, direction, dynamicQuantity, null, 'STOP_LOSS', EXECUTOR_MODE === 'LIVE', 5, useStopLoss, takeProfit);
          if (!result) {
            log(`[RISK] ⚠️ Ejecución BERSERKER fallida para ${symbol}. Ignorando señal.`);
            return;
          }
        }
      } else {
        // ═══ [GHOST SNIPER ELITE v1.0] Cognitive Chase ═══
        const hotScore = data.hotScore || data.confidence || 75;
        const avgATR14Str = await this.redisCmd.get(`atr:avg14:${symbol}`) || '0';
        result = await ghostSniperEntry(symbol, direction, dynamicQuantity, entryPrice, useStopLoss, takeProfit, atrValue, avgATR14Str, hotScore);
        if (!result) {
          log(`[GHOST-SNIPER] ⚠️ Ejecución fallida para ${symbol}. Ignorando señal.`);
          return;
        }
      }

      const hasValidExecution = result && typeof result === 'object' && (result.id || result.orderId || result.filled || result.status === 'FILLED' || result.status === 'closed');
      if (!hasValidExecution) {
        log(`⚠️ [NULL-SHIELD] Ejecución abortada/nula para ${symbol}. result=${JSON.stringify(result)}. Ignorando...`);
        return;
      }
      
      const entryFeeApplied = 0;
      
      const executionResult = {
        tradeId, symbol, side: direction, size: dynamicQuantity,
        positionSizeUSD: berserkerPositionSize, marginUsed, leverage: effectiveLeverage,
        entryPrice: result.price || entryPrice, entryFee: entryFeeApplied,
        stopLoss: useStopLoss, takeProfit, atr: atr || null,
        executorMode: EXECUTOR_MODE, executionMode: executionModeType, success: true, timestamp: Date.now(),
        exchange: result.exchange || 'hyperliquid'
      };

      activeTradeWrites++;
      try {
        await this.redisCmd.set(`${REDIS_PREFIX}:order:${tradeId}`, JSON.stringify(executionResult));
        await this.addOpenTrade(tradeId, symbol);
        tradeOpened = true;
      } finally {
        activeTradeWrites--;
      }
      
      // ━━ TRADE JOURNAL: Registrar operación ━━
      try {
        await tradeJournalService.logTrade({
          tradeId,
          symbol,
          side: direction,
          quantity: dynamicQuantity,
          entryPrice: result.price || entryPrice,
          stopLoss: useStopLoss,
          takeProfit: takeProfit,
          positionSizeUSD: berserkerPositionSize,
          marginUsed,
          leverage: effectiveLeverage,
          entryFee: entryFeeApplied,
          atr: atr || null,
          executorMode: EXECUTOR_MODE,
          executionMode: executionModeType,
          status: 'OPEN',
          regime: data.regime || 'UNKNOWN',
          sector: data.sector || 'UNKNOWN',
          score: data.score || 0,
          confidence: data.confidence || 0,
          marketCondition: data.marketCondition || 'UNKNOWN',
          sentiment: data.sentiment || 'NEUTRAL',
          exchange: result.exchange || 'hyperliquid'
        });
        log(`📓 [JOURNAL] Trade registrado en journal`);
      } catch (e) {
        log(`⚠️ [JOURNAL] Error registrando trade: ${e.message}`);
      }
      
      await this.redisPubOut.publish('POSITION_OPEN', JSON.stringify({
        tradeId, symbol, direction, size: dynamicQuantity, positionSizeUSD: berserkerPositionSize,
        entryPrice: result.price || entryPrice, stopLoss, takeProfit, openedAt: Date.now(),
        executorMode: EXECUTOR_MODE, isBerserker: isBerserkerMode,
        exchange: result.exchange || 'hyperliquid'
      }));
      
      log(`✅ Trade abierto [${executionModeType}]: ${symbol} @ ${result.price || entryPrice} | $${berserkerPositionSize.toFixed(2)}`);
    } catch (e) {
      log(`❌ Error Ejecución: ${e.message}`);
    } finally {
      if (!tradeOpened) {
        await this.releaseSymbol(symbol).catch(() => {});
      }
      tradeMutex.delete(mutexKey);
    }
  }
}

const agent = new ExecutorAgent();

// ━━ v7.2 GRACEFUL SHUTDOWN REFORZADO ━━
async function gracefulShutdown(signal) {
  if (isShuttingDown) return;
  isShuttingDown = true;
  log(`🛑 [SHUTDOWN] Señal ${signal} recibida. Preparando apagado seguro...`);
  
  // 1. Desuscribir de nuevos señales
  try {
    await agent.redisPub.unsubscribe();
  log(`✅ [SHUTDOWN] Desuscrito de canales Redis.`);
    log(`✅ [SHUTDOWN] Desuscrito de canales Redis.`);
  } catch (e) {}

  // 2. Esperar escrituras pendientes
  let waitLoops = 0;
  while (activeTradeWrites > 0 && waitLoops < 20) {
    log(`⏳ [SHUTDOWN] Esperando ${activeTradeWrites} escrituras a Redis...`);
    await new Promise(r => setTimeout(r, 250));
    waitLoops++;
  }
  
  log(activeTradeWrites === 0 ? `✅ [SHUTDOWN] Redis sincronizado.` : `⚠️ [SHUTDOWN] Timeout. Forzando cierre.`);
  process.exit(0);
}

process.on('SIGINT', () => gracefulShutdown('SIGINT'));
process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));

// ═══ [LEY 8] HUMAN FEEDBACK LOOP v2 — Aprendizaje del Comandante ═══
// When a position is closed manually (detected via reconciliation), this feeds
// the Q-Table with reward/penalty so the SelfLearning engine can adapt.
// NEVER blocks reconciliation — errors are silently caught.
// Uses standalone Redis connection (not instance-bound) for safe module-level access.
const _hfbRedis = new Redis({ host: '127.0.0.1', port: 6379, maxRetriesPerRequest: 3, lazyConnect: true });
_hfbRedis.on('error', () => {});

async function procesarHumanOverride(symbol, direction, realizedPnl, durationMinutes) {
  try {
    const enabled = await _hfbRedis.get('human_feedback:enabled');
    if (enabled === 'false') return;

    let reward = 0;
    if (realizedPnl > 0) {
      reward = (durationMinutes < 15) ? 2.0 : 1.5;
      log(`⚡ [HUMAN-OVERRIDE] Comandante aseguró ganancias en ${symbol} (+$${realizedPnl.toFixed(2)} en ${Math.round(durationMinutes)}min). Q-Table +${reward}`);
    } else {
      reward = -1.5;
      log(`🛡️ [HUMAN-OVERRIDE] Comandante abortó ${symbol} (-$${Math.abs(realizedPnl || 0).toFixed(2)}). Q-Table ${reward}`);
    }

    await _hfbRedis.hincrbyfloat('selflearning:q_table', `state:${symbol}:${(direction || 'unknown').toLowerCase()}`, reward);
  } catch (e) {
    log(`⚠️ [HUMAN-OVERRIDE] Error en feedback: ${e.message}`);
  }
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
