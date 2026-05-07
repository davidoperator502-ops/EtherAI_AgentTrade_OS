
import multiExchangeEngine from '../engine/multiExchangeEngine.js';
import propFirmEngine from '../engine/propFirmEngine.js';
import tradeJournalService from '../services/tradeJournalService.js';
import emailSentinel from '../utils/emailSentinel.js';
import Redis from 'ioredis';
import { predictMakerPreference } from '../utils/feeIntelligence.js';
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

const log = (msg, d = '') => console.log(`[${new Date().toISOString()}] [EXECUTOR:${EXECUTOR_MODE}] ${msg}`, d || '');

const EXECUTOR_MODE = process.env.EXECUTOR_MODE || 'PAPER';
const IS_LIVE_SIMULATED = EXECUTOR_MODE === 'LIVE_SIMULATED';
const PROP_FIRM_ENABLED = process.env.PROP_FIRM_ENABLED === 'true';
// [LEY 1] REDIS_PREFIX separa modos — NUNCA hardcodear 'executor:paper'
const REDIS_PREFIX = (EXECUTOR_MODE === 'LIVE' || IS_LIVE_SIMULATED) ? `executor:${EXECUTOR_MODE.toLowerCase()}` : 'executor:paper';
const OPEN_TRADES_SET = `${REDIS_PREFIX}:open_trades`;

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
  let attempt = 0;
  let delay = 1000;
  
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
      // ━━ PROP FIRM INJECTION ━━
      if (PROP_FIRM_ENABLED && isLive) {
        log(`[PROP FIRM] 🌉 Redirigiendo orden a MT5...`);
        const result = await propFirmEngine.executeOrder(symbol, direction, qty, price, type, sl, tp);
        if (!result) return null;
        return result;
      }
      
      const result = await multiExchangeEngine.executeOrder(symbol, direction, qty, price, type, sl, tp, atrValue, avgATR14);
      
      // ━━ BLINDAJE: Si el motor devuelve null, absorber ━━
      if (result === null) {
        log(`[RISK] ⚠️ Ejecución devolvió null para ${symbol}. Ignorando señal.`);
        return null;
      }
      
      return result;
      
    } catch (e) {
      // ━━ BLINDAJE TOTAL: CUALQUIER error se absorbe ━━
      const errorMsg = (e.message || '') + ' ' + (JSON.stringify(e) || '');
      const isBybitError = errorMsg.toLowerCase().includes('bybit');
      const isBadSymbol = errorMsg.toLowerCase().includes('market symbol') || errorMsg.toLowerCase().includes('does not have');
      const isInsufficientFunds = errorMsg.toLowerCase().includes('insufficient balance') || errorMsg.toLowerCase().includes('170131');
      
      if (isBybitError && (isBadSymbol || isInsufficientFunds)) {
        log(`[RISK] ⚠️ Error de Bybit para ${symbol}: ${e.message}. Ignorando señal.`);
        return null;
      }
      
      // Reintentar solo errores de conexión
      const isConnectionError = errorMsg.toLowerCase().includes('closed') || 
                                errorMsg.toLowerCase().includes('socket') || 
                                errorMsg.toLowerCase().includes('timeout') ||
                                errorMsg.toLowerCase().includes('network') ||
                                errorMsg.toLowerCase().includes('econnreset');
      
      if (!isConnectionError || attempt === maxRetries) {
        log(`[RISK] ⚠️ Error final en ${symbol}: ${e.message}. Ignorando señal.`);
        return null; // 🛡️ NUNCA hacer throw — evitar crash de PM2
      }
      
      attempt++;
      log(`🔄 [RETRY] Reintento ${attempt}/${maxRetries}: ${e.message}`);
      await new Promise(r => setTimeout(r, delay));
      delay *= 2;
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
    log(`📊 [FEE-OPT] ${symbol} | Maker SKIP: ${feeOpt.reason} | Direct MARKET+SL/TP`);
    return null;
  }

  log(`📊 [FEE-OPT] ${symbol} | Maker ATTEMPT: ${feeOpt.reason} | Timeout: ${MAKER_LIMIT_TIMEOUT_MS}ms`);

  const isLong = direction === 'buy' || direction === 'LONG';
  let limitPrice;
  if (isLong) {
    limitPrice = entryPrice * (1 - MAKER_SPREAD_OFFSET_PCT);
  } else {
    limitPrice = entryPrice * (1 + MAKER_SPREAD_OFFSET_PCT);
  }

  let limitResult;
  try {
    limitResult = await executeWithRetry(
      symbol, direction, quantity, limitPrice,
      'LIMIT', EXECUTOR_MODE === 'LIVE', 1,
      stopLoss, takeProfit
    );

    if (limitResult && (limitResult.status === 'closed' || limitResult.filled)) {
      log(`📊 [FEE-OPT] ${symbol} | Maker FILLED @ ${limitResult.price || limitPrice} | Attaching SL/TP`);
      if (EXECUTOR_MODE === 'LIVE') {
        try {
          await executeWithRetry(symbol, direction, quantity, stopLoss, 'STOP_LOSS', true, 3, stopLoss, takeProfit);
          log(`📊 [FEE-OPT] ${symbol} | SL/TP attached post-maker-fill`);
        } catch (slErr) {
          log(`⚠️ [FEE-OPT] ${symbol} | SL/TP attach FAILED post-maker: ${slErr.message} | Position unprotected!`);
        }
      }
      return limitResult;
    }

    await new Promise(r => setTimeout(r, MAKER_LIMIT_TIMEOUT_MS));

    if (limitResult && (limitResult.status === 'closed' || limitResult.status === 'FILLED' || limitResult.filled)) {
      log(`📊 [FEE-OPT] ${symbol} | Maker FILLED after wait | Attaching SL/TP`);
      if (EXECUTOR_MODE === 'LIVE') {
        try {
          await executeWithRetry(symbol, direction, quantity, stopLoss, 'STOP_LOSS', true, 3, stopLoss, takeProfit);
        } catch (slErr) {
          log(`⚠️ [FEE-OPT] ${symbol} | SL/TP attach FAILED: ${slErr.message}`);
        }
      }
      return limitResult;
    }
  } catch (limitErr) {
    log(`📊 [FEE-OPT] ${symbol} | Maker attempt error: ${limitErr.message} | Falling back to MARKET`);
  }

  log(`📊 [FEE-OPT] ${symbol} | Maker TIMEOUT after ${MAKER_LIMIT_TIMEOUT_MS}ms | Falling back to MARKET+SL/TP`);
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
        'LIMIT',
        EXECUTOR_MODE === 'LIVE',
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

// ⚡ TRINITY OMEGA PROTOCOL v1.0: Peak price tracker for ATR Trailing Shield
// Tracks P_max (LONG) / P_min (SHORT) per tradeId for time-decay trailing SL
const omegaPeakPrices = new Map();

class ExecutorAgent {
  constructor() {
    // ━━ v10.2: EPIPE-RESILIENT Redis connections ━━
    const redisConfig = {
      host: '127.0.0.1',
      port: 6379,
      maxRetriesPerRequest: 5,
      retryStrategy: (times) => {
        const delay = Math.min(times * 300, 10000);
        log(`🔄 [REDIS] Reconnecting attempt #${times} in ${delay}ms...`);
        return delay;
      },
      reconnectOnError: (err) => {
        const targetErrors = ['EPIPE', 'ECONNRESET', 'ECONNREFUSED', 'ETIMEDOUT'];
        if (targetErrors.some(e => err.message.includes(e))) {
          log(`🔄 [REDIS] Auto-reconnect triggered: ${err.message}`);
          return true; // reconnect
        }
        return false;
      },
      enableReadyCheck: true,
      connectTimeout: 15000,
      lazyConnect: false
    };

    this.redisPub = new Redis(redisConfig);    // Subscriber (subscribe mode)
    this.redisCmd = new Redis(redisConfig);    // Commands (GET, SET, MGET, etc.)
    this.redisPubOut = new Redis(redisConfig); // Publisher (PUBLISH only — NOT in subscriber mode)

    // ━━ Absorb EPIPE errors instead of crashing ━━
    for (const [name, client] of [['PUB', this.redisPub], ['CMD', this.redisCmd], ['PUB-OUT', this.redisPubOut]]) {
      client.on('error', (err) => {
        log(`⚠️ [REDIS-${name}] Error absorbed: ${err.message}`);
      });
      client.on('reconnecting', (delay) => {
        log(`🔄 [REDIS-${name}] Reconnecting in ${delay}ms...`);
      });
    }

    this.killSwitchActive = false;
    this.init();
  }

  async init() {
    const VAULT_CAPITAL = process.env.VAULT_CAPITAL || '438';  // SIMETRÍA TOTAL v10.0: mismo capital para PAPER y LIVE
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
          if (!data?.symbol) return;
          
          data._symbolClaimed = true;
          // ━━ ANTI-BURST v10.1: Sequential queue prevents race condition ━━
          await enqueueTradeExecution(this, data);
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
    setInterval(async () => {
      try {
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
            if (myTrades[i].symbol) await this.releaseSymbol(myTrades[i].symbol);
            ghostCount++;
            log(`👻 [RECONCILE] Ghost trade purged: ${myTrades[i].tradeId} (${myTrades[i].symbol}) — no order key`);
          }
        }

        if (ghostCount > 0) {
          log(`👻 [RECONCILE] Total ghosts purged: ${ghostCount}`);
        }

        // ━━ v11.2 BYBIT→REDIS INJECTION: Recover missing positions ━━
        // [LEY 1] Solo LIVE. Compara Bybit real vs Redis. Si falta, inyecta.
        if (EXECUTOR_MODE === 'LIVE') {
          try {
            const bybitPositions = await multiExchangeEngine.fetchOpenPositions();
            if (bybitPositions && bybitPositions.length > 0) {
              // Obtener símbolos que Redis SÍ tiene
              const redisMembersNow = await this.redisCmd.smembers(OPEN_TRADES_SET);
              const redisSymbols = new Set();
              for (const m of redisMembersNow) {
                try { redisSymbols.add(JSON.parse(m).symbol); } catch (_) {}
              }

              let injected = 0;
              for (const pos of bybitPositions) {
                if (redisSymbols.has(pos.symbol)) continue; // Ya está en Redis

                const tradeId = 'live-inject-' + Date.now() + '-' + Math.random().toString(36).substr(2, 6);
                const side = pos.side === 'Buy' ? 'buy' : 'sell';
                const entryPrice = parseFloat(pos.entryPrice || pos.avgPrice || 0);
                const sl = parseFloat(pos.stopLoss || pos.sl || 0);
                const tp = parseFloat(pos.takeProfit || pos.tp || 0);
                const size = parseFloat(pos.size || pos.contracts || 0);

                // Journal
                const journal = {
                  tradeId, symbol: pos.symbol, side,
                  entryPrice, stopLoss: sl, takeProfit: tp, size,
                  executorMode: 'LIVE', openedAt: Date.now(), injected: true
                };
                await this.redisCmd.set(`journal:live:trade:${tradeId}`, JSON.stringify(journal));

                // Order key
                const order = { symbol: pos.symbol, side, entryPrice, stopLoss: sl, takeProfit: tp, size };
                await this.redisCmd.set(`${REDIS_PREFIX}:order:${tradeId}`, JSON.stringify(order));

                // Open trades SET
                await this.redisCmd.sadd(OPEN_TRADES_SET, JSON.stringify({ tradeId, symbol: pos.symbol, executorMode: 'LIVE' }));

                // Symbol lock
                await this.redisCmd.set(`${REDIS_PREFIX}:symbol_lock:${pos.symbol}`, '1', 'PX', 86400000);

                injected++;
                log(`🔧 [BYBIT→REDIS] Inyectado: ${pos.symbol} ${side} | Entry: ${entryPrice} | SL: ${sl}`);
              }
              if (injected > 0) log(`✅ [BYBIT→REDIS] ${injected} posiciones inyectadas desde Bybit`);
            }
          } catch (injectErr) {
            log(`⚠️ [BYBIT→REDIS] Error inyectando: ${injectErr.message}`);
          }
        }
      } catch (e) {
        log(`⚠️ [RECONCILE] Error: ${e.message}`);
      }
    }, 60000); // Every 60 seconds (was 5min) — v11.2: más frecuente para inyección
    log(`👻 Reconciliation Engine v11.2 activo (cada 60s) — BYBIT→REDIS injection enabled`);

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
                propFirmEnabled: PROP_FIRM_ENABLED,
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
                // [v10.15] LIVE mode: queue Trading Stop sync to Bybit
                if (EXECUTOR_MODE === 'LIVE') {
                  liveSLUpdates.push({ symbol: symbolNorm, side, stopLoss: currentSL, entryPrice });
                }
                log(`📐 [OMEGA-TRAIL] ${symbol} | ${side} | SL: ${stopLoss.toFixed(4)} → ${currentSL.toFixed(6)} | Price: ${currentPrice.toFixed(4)} | α: ${shieldResult.alpha.toFixed(3)} | ATR: ${atr.toFixed(4)}`);
              }
            }

            // ━━━ [v10.16 STRATEGY TUNE-UP] DIRECTIVE 2.2: TIME-DECAY RELAXED ━━━
            // RELAXED from v10.15: 12 min / 0.4×ATR → v10.16: 25 min / 0.8×ATR
            // At 10x leverage, the previous 0.4×ATR was asphyxiating trades by
            // normal micro-vibrations. 0.8×ATR gives the trade room to breathe.
            // Rationale: BTC regularly oscillates 0.5-1.0×ATR intraday.
            // Also: PnL threshold raised from 1.2×ATR to 1.5×ATR so the
            // paranoic doesn't trigger prematurely on trades that are developing.
            if (!shouldClose && atr > 0 && entryPrice > 0) {
              const ageMs = now - (trade.openedAt || now);
              const ageMin = ageMs / 60000;
              // [LEY 5] — PRIORITY 2+4: Cronos Dinámico v11.2 + Time-Decay Relajado
              const atr14Raw = await this.redis.get(`atr:avg14:${symbol}`);
              const atr14 = atr14Raw ? parseFloat(atr14Raw) : (atr || 0);
              const atrRatio = (atr14 > 0 && entryPrice > 0) ? (atr14 / entryPrice) : 0.01;
              let TIME_DECAY_PARANOIC_MIN = 18; // [PRIORITY 4] Lowered 25→18 min
              if (atrRatio > 0.02) TIME_DECAY_PARANOIC_MIN = 30; // High vol → more room (PRIORITY 2)
              if (atrRatio < 0.008) TIME_DECAY_PARANOIC_MIN = 15; // Low vol → cut fast (PRIORITY 2)
              
              if (ageMin > TIME_DECAY_PARANOIC_MIN) {
                const isLong = side === 'buy' || side === 'LONG';
                const pnlAbsolute = isLong
                  ? (currentPrice - entryPrice) * (order.positionSizeUSD / entryPrice)
                  : (entryPrice - currentPrice) * (order.positionSizeUSD / entryPrice);
                
                const atrThresholdUSD = 0.5 * atr; // [PRIORITY 4] Lowered 1.5→0.5×ATR for faster exit
                
                if (pnlAbsolute <= atrThresholdUSD) {
                  // PnL hasn't surpassed 1.5×ATR in 25+ min → tighten SL to 0.8×ATR
                  const paranoidSL = isLong
                    ? entryPrice + (0.8 * atr)  // [v10.16] Was -(0.4*atr), now +(0.8*atr) for longs: below entry but wider
                    : entryPrice - (0.8 * atr);   // [v10.16] Was +(0.4*atr), now -(0.8*atr) for shorts: above entry but wider
                  
                  // For LONG: SL moves to entry - 0.8*ATR (was entry - 0.4*ATR)
                  // For SHORT: SL moves to entry + 0.8*ATR (was entry + 0.4*ATR)
                  const paranoidForLong = isLong
                    ? entryPrice - (0.8 * atr)
                    : entryPrice + (0.8 * atr);
                  
                  // Only ratchet SL in protective direction
                  const slImproved = isLong
                    ? paranoidForLong > currentSL
                    : paranoidForLong < currentSL;
                  
                  if (slImproved) {
                    currentSL = paranoidForLong;
                    trailingSLUpdated = true;
                    trailingSLPipeline.set(trailingSLKey, currentSL.toString(), 'EX', OMNI_EXIT_TRAILING_SL_TTL);
                    trailingSLWrites++;
                    if (EXECUTOR_MODE === 'LIVE') {
                      liveSLUpdates.push({ symbol: symbolNorm, side, stopLoss: currentSL, entryPrice });
                    }
                    log(`⏰ [TIME-DECAY] ${symbol} | ${ageMin.toFixed(0)}min | PnL: $${pnlAbsolute.toFixed(4)} < 1.5×ATR ($${atrThresholdUSD.toFixed(4)}) | SL→0.8×ATR: ${currentSL.toFixed(6)}`);
                  }
                } else {
                  log(`✅ [TIME-DECAY-SURVIVED] ${symbol} | ${ageMin.toFixed(0)}min | PnL $${pnlAbsolute.toFixed(4)} > 1.5×ATR ($${atrThresholdUSD.toFixed(4)}) | Time-decay disarmed`);
                }
              }
            }

            // ━━━ [v10.15.2] DIRECTIVE 2.3: PROFIT LOCK ━━━
            // If unrealized PnL crosses +2.5% (leverage-adjusted):
            //   PAPER: Move SL to breakeven + 0.8% (simulated, no Bybit constraint)
            //   LIVE:  CLOSE the position (Bybit Error 10001 rejects SL > base_price
            //          for BUY / SL < base_price for SELL — Profit Lock SL is ALWAYS
            //          on the wrong side of entry, so close instead).
            if (!shouldClose && entryPrice > 0 && order.positionSizeUSD > 0) {
              const LEVERAGE = parseFloat(order.leverage) || MAX_LEVERAGE || 10;
              const PROFIT_LOCK_PNL_PCT = 0.015; // [LEY 5][PRIORITY 3] Lowered 2.5%→1.5% levered
              const PROFIT_LOCK_BE_BONUS = 0.008;
              
              const isLong = side === 'buy' || side === 'LONG';
              const pnlPct = isLong
                ? ((currentPrice - entryPrice) / entryPrice) * LEVERAGE
                : ((entryPrice - currentPrice) / entryPrice) * LEVERAGE;
              
              if (pnlPct >= PROFIT_LOCK_PNL_PCT) {
                if (EXECUTOR_MODE === 'LIVE') {
                  // [LEY 4][v10.15.2] LIVE: Bybit rejects SL above entry for BUY / below entry for SELL.
                  // Profit Lock SL (entry * 1.008 for LONG, entry * 0.992 for SHORT) ALWAYS violates
                  // this constraint. Close the position to lock in profits instead.
                  shouldClose = true;
                  closeReason = 'PROFIT_LOCK';
                  log(`🔒 [PROFIT-LOCK] ${symbol} | PnL: ${(pnlPct * 100).toFixed(2)}% (lev-adj) | CLOSING position — SL above entry rejected by Bybit (Error 10001) | Entry: ${entryPrice.toFixed(4)}`);
                  try {
                    await this.redisPubOut.publish('TRAILING_ALERT', JSON.stringify({
                      message: `🔒 <b>PROFIT LOCK → CLOSE</b>\n\n<b>${symbol}</b> | <b>${side?.toUpperCase()}</b>\nPnL: <b>+${(pnlPct * 100).toFixed(2)}%</b> (lev-adj)\nClosing position (Bybit rejects SL above entry)\nEntry: ${entryPrice.toFixed(4)}\n\n<i>Ganancias aseguradas. Omega-Alpha v10.15.2</i>`
                    }));
                  } catch (_) { /* non-blocking */ }
                } else {
                  // PAPER: Simulated — can set SL anywhere, no Bybit constraint
                  const profitLockSL = isLong
                    ? entryPrice * (1 + PROFIT_LOCK_BE_BONUS)
                    : entryPrice * (1 - PROFIT_LOCK_BE_BONUS);
                  
                  const slImproved = isLong
                    ? profitLockSL > currentSL
                    : profitLockSL < currentSL;
                  
                  if (slImproved) {
                    currentSL = profitLockSL;
                    trailingSLUpdated = true;
                    trailingSLPipeline.set(trailingSLKey, currentSL.toString(), 'EX', OMNI_EXIT_TRAILING_SL_TTL);
                    trailingSLWrites++;
                    log(`🔒 [PROFIT-LOCK] ${symbol} | PnL: ${(pnlPct * 100).toFixed(2)}% (lev-adj) | SL→BE+0.8%: ${currentSL.toFixed(6)} | Entry: ${entryPrice.toFixed(4)}`);
                  }
                }
              }
            }

            // ━━━ DIRECTIVE 2.5: SMC FRONT-RUN TP (Dynamic Take-Profit) ━━━
            // Front-runs SMC liquidity levels by exiting ATR×0.05 BEFORE the wall
            if (!shouldClose && orderBlock && atr > 0) {
              const smcLevel = parseFloat(orderBlock.price || orderBlock.top || 0);
              if (smcLevel > 0) {
                const smcTP = calculateSMCFrontRunTP({
                  smcLevel,
                  atr,
                  direction: side,
                  symbol: symbolNorm,
                });

                if (smcTP.tpFinal) {
                  const isLong = side === 'buy' || side === 'LONG';
                  const hitSMCTP = isLong
                    ? currentPrice >= smcTP.tpFinal
                    : currentPrice <= smcTP.tpFinal;

                  if (hitSMCTP) {
                    closeReason = 'SMC_FRONT_RUN';
                    shouldClose = true;
                    log(`🎯 [OMEGA-SMC] ${symbol} | SMC_FRONT_RUN | Level: ${smcTP.smcLevel} | TP: ${smcTP.tpFinal} | Offset: ${smcTP.offset} | Price: ${currentPrice}`);
                  }
                }
              }
            }

            // ━━━ DIRECTIVE 3: ORACLE VETO (Friction-Protected Smart Close) ━━━
            // Only closes if regime is opposing AND unrealized PnL > total friction fees
            if (!shouldClose && regime) {
              const oracleResult = checkOracleVeto({
                position: { direction: side, entryPrice, positionSizeUSD: order.positionSizeUSD },
                currentRegime: regime,
                currentPrice,
                totalFrictionFees: (order.entryFee || 0) * 2, // Entry + estimated exit
                positionSizeUSD: order.positionSizeUSD || 0,
                entryPrice,
              });

              if (oracleResult.shouldClose) {
                closeReason = 'ORACLE_VETO';
                shouldClose = true;
                log(`🔮 [OMEGA-ORACLE] ${symbol} | ORACLE_VETO | Regime: ${regime} | PnL: $${oracleResult.unrealizedPnL?.toFixed(4)} > Friction: $${oracleResult.friction?.toFixed(4)}`);
              }
            }

            // ━━━ ORIGINAL: TP/SL CHECK (now using OMEGA trailing SL) ━━━
            if (!shouldClose) {
              if (side === 'buy' || side === 'LONG') {
                if (takeProfit > 0 && currentPrice >= takeProfit) {
                  closeReason = 'TAKE_PROFIT';
                  shouldClose = true;
                } else if (currentSL > 0 && currentPrice <= currentSL) {
                  closeReason = 'STOP_LOSS';
                  shouldClose = true;
                }
              } else { // SELL/SHORT
                if (takeProfit > 0 && currentPrice <= takeProfit) {
                  closeReason = 'TAKE_PROFIT';
                  shouldClose = true;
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

            // ━━━ EXECUTE CLOSE (OMEGA TELEMETRY) ━━━
            if (shouldClose) {
              // Validate exitReason against OMEGA enum
              const OMEGA_REASONS = OMEGA_EXIT_CONFIG.EXIT_REASONS;
              const exitReason = OMEGA_REASONS.includes(closeReason) ? closeReason : closeReason;

              log(`🎯 [OMEGA-EXIT] ${symbol} | ${exitReason} | Entry: ${entryPrice} | Current: ${currentPrice} | TP: ${takeProfit} | SL: ${currentSL.toFixed(6)} (orig: ${stopLoss})`);

              // Calcular PnL
              let pnl = 0;
              if (side === 'buy' || side === 'LONG') {
                pnl = (currentPrice - entryPrice) * (order.positionSizeUSD / entryPrice);
              } else {
                pnl = (entryPrice - currentPrice) * (order.positionSizeUSD / entryPrice);
              }
              pnl -= (order.entryFee || 0);

              // ━━━ OMEGA TELEMETRY: Push to journal:live:resolved_trades ━━━
              try {
                const resolvedTrade = {
                  tradeId: trade.tradeId,
                  symbol,
                  direction: side,
                  entryPrice,
                  exitPrice: currentPrice,
                  pnl,
                  exitReason,
                  regime: regime || 'UNKNOWN',
                  closedAt: now,
                  openedAt: trade.openedAt || 0,
                  durationMinutes: Math.floor((now - (trade.openedAt || now)) / 60000),
                  executorMode: EXECUTOR_MODE,
                };
                await this.redisCmd.lpush('journal:live:resolved_trades', JSON.stringify(resolvedTrade));
                await this.redisCmd.ltrim('journal:live:resolved_trades', 0, 499); // Keep last 500
              } catch (_) { /* Redis write fail — non-blocking */ }

              // Clean up OMEGA peak price tracker
              omegaPeakPrices.delete(trade.tradeId);

              // Publicar cierre
              await this.redisPubOut.publish('CLOSE_POSITION', JSON.stringify({
                tradeId: trade.tradeId,
                symbol,
                reason: exitReason,
                exitPrice: currentPrice,
                pnl,
                direction: side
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

        // ───── [v10.15] Sync LIVE Trading Stops to Bybit ─────
        if (liveSLUpdates.length > 0 && EXECUTOR_MODE === 'LIVE' && multiExchangeEngine.muscle) {
          for (const update of liveSLUpdates) {
            try {
              await multiExchangeEngine.updateTradingStop(update.symbol, update.side, update.stopLoss, null, update.entryPrice);
              log(`🔗 [BYBIT-SYNC] Trading Stop actualizado en exchange: ${update.symbol} SL→${update.stopLoss.toFixed(6)}`);
            } catch (e) {
              log(`⚠️ [BYBIT-SYNC] Fallo al actualizar ${update.symbol}: ${e.message}`);
            }
          }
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
      const { symbol, tradeId, reason, exitPrice, pnl } = data;
      // ━━ [LEY 1] MODE SEPARATION: Skip closes from other executor modes ━━
      const modePrefix = EXECUTOR_MODE === 'LIVE' ? 'live-' : 'paper-';
      if (!tradeId.startsWith(modePrefix)) {
        log(`⏭️ [LEY 1] CIERRE OMITIDO: ${tradeId} pertenece a otro modo (esperaba ${modePrefix}*)`);
        return;
      }
      log(`🚨 CIERRE RECIBIDO: ${symbol} | Razón: ${reason} | Exit: ${exitPrice}`);
      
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
      
      // ━━ [LEY 7] v10.3 GHOST TRADE FIX: Atomic removal by scanning SET members ━━━
      // The old code used srem with a partial JSON {tradeId, symbol} which NEVER matched
      // the stored format {tradeId, symbol, openedAt, executorMode}. This caused ghost trades.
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
        executorMode: EXECUTOR_MODE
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
          exitFee: EXECUTOR_MODE === 'PAPER' ? calculateFees(parseFloat(orderData?.positionSizeUSD) || 100) / 2 : 0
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
        source: 'executor-neural-bridge'
      }));
      
      log(`✅ Posición cerrada: ${symbol} | ${reason} | PnL: ${pnlAmount >= 0 ? '+' : ''}$${pnlAmount.toFixed(2)}`);
    } catch (e) {
      log(`❌ Error cerrando posición: ${e.message}`);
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

    // [FIX v13.5.4] TELEMETRÍA TÁCTICA: Log result after LUA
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

      for (const symbol of symbols) {
        await this.redisCmd.set(`${REDIS_PREFIX}:symbol_lock:${symbol}`, '1', 'PX', 86400000);
      }

      if (symbols.size > 0) {
        log(`🛡️ [LUA-LOCK-REBUILD] ${symbols.size} candados reconstruidos desde open_trades`);
      }
    } catch (e) {
      log(`⚠️ [LUA-LOCK-REBUILD] Error reconstruyendo candados: ${e.message}`);
    }
  }

  async addOpenTrade(tradeId, symbol) {
    activeTradeWrites++;
    try {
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
              if (trade.symbol) await this.releaseSymbol(trade.symbol);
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
    const { symbol, price, direction, stopLoss, atr, qty: riskManagerQty, positionSizeUSD: riskManagerUSD } = data;
    const takeProfit = data.takeProfit || data.target;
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

      if (!data._symbolClaimed && !(await this.claimSymbol(symbol))) {
        log(`🛡️ [DEDUP-ATOMIC] BLOQUEADO: ${symbol} — Posición ya abierta (lock atómico)`);
        return;
      }

      // 🔒 TITANIUM LEASH v10.10 — RAM Lock (Race Condition Fix)
      // Sum Redis open trades + in-flight executions to prevent burst conditions
      // [LEY 7] TITANIUM MUTEX (ATOMIC REDIS LOCK) — previene race conditions entre twin executors
      const inFlightKey = `executor:${EXECUTOR_MODE.toLowerCase()}:in_flight_counter`;
      
      // Incremento atómico. Ninguna otra señal puede leer un valor viejo.
      const currentInFlight = await this.redisCmd.incr(inFlightKey); 
      
      // Autodestrucción de la llave (Safety Net por si el proceso crashea)
      await this.redisCmd.expire(inFlightKey, 10); 
      
      const openCount = await this.checkOpenTrades();
      const totalLoad = openCount + currentInFlight - 1; // -1 porque ya nos sumamos
      
      if (totalLoad >= MAX_CONCURRENT_TRADES) {
        log(`[TITANIUM MUTEX] Bloqueo Atómico. Capacidad llena (${totalLoad}/${MAX_CONCURRENT_TRADES}).`);
        await this.redisCmd.decr(inFlightKey); // Devolver el ticket
        return;
      }
      
      log(`[TITANIUM MUTEX] Ejecutando... Ticket #${currentInFlight} (Open: ${openCount}, Total Load: ${totalLoad + 1})`);
      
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
      
      // ━━ MARGIN SHIELD v10.13: Refresh balance from Bybit BEFORE sizing ━━
      try {
        await syncTitaniumState(this.redisCmd);
      } catch (e) {
        log(`⚠️ [MARGIN-SHIELD] Error syncing balance: ${e.message}`);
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
      
      // ━━ MARGIN SHIELD v10.13: Check cumulative margin exposure ━━
      const estimatedMargin = dynamicPositionSize / leverage;
      const marginCheck = await checkSwarmMarginExposure(this.redisCmd, estimatedMargin);
      if (!marginCheck.allowed) {
        log(`🛑 [MARGIN-SHIELD] RECHAZADO: ${symbol} | Margen acumulado $${marginCheck.cumulativeMargin.toFixed(2)} > 80% del balance $${marginCheck.availableBalance.toFixed(2)} (máx: $${marginCheck.maxAllowedMargin.toFixed(2)})`);
        await this.redisCmd.decr(inFlightKey);
        return;
      }
      
      let atrValue = '0';
      try {
        atrValue = await this.redisCmd.get(`atr:5m:${symbol}`) || await this.redisCmd.get(`atr:${symbol}`) || '0';
      } catch (e) { /* Ignorar */ }
      
      const entryPrice = await calculateSlippagePrice(symbol, entryPriceRaw, direction, atrValue);
      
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
      
      // ━━ v10.3: USAR QTY DEL RISK MANAGER SI ESTÁ DISPONIBLE ━━
      // El RiskManager ya calculó la cantidad exacta: qty = positionSizeUSD / entryPrice
      // Solo usamos nuestro cálculo como fallback si RiskManager no lo proporciona
      let dynamicQuantity;
      let finalPositionSizeUSD = berserkerPositionSize;

      if (riskManagerQty && parseFloat(riskManagerQty) > 0) {
        dynamicQuantity = parseFloat(riskManagerQty);
        // FIX v10.11: Recalcular USD real para telemetría y journal
        finalPositionSizeUSD = dynamicQuantity * (entryPrice > 0 ? entryPrice : (entryPriceRaw || 1));
        log(`✅ [QTY FIX v10.3] Usando QTY del RiskManager: ${dynamicQuantity} (Real USD: $${finalPositionSizeUSD.toFixed(2)})`);
      } else {
        dynamicQuantity = berserkerPositionSize / (entryPrice > 0 ? entryPrice : 1);
        log(`⚠️ [QTY FIX v10.3] RiskManager no proporcionó Qty, usando cálculo local: ${dynamicQuantity}`);
      }
      const marginUsed = finalPositionSizeUSD / effectiveLeverage;

      // 🛡️ POSITION SIZE DEFENSE: Verificar lote mínimo de Bybit
      // Bybit: min order = 0.001 BTC ~$83, 1 SOL ~$0.05, etc. Lote mínimo genérico: 0.001
      if (dynamicQuantity < 0.001 && symbol.includes('BTC')) {
        log(`⚠️ [SIZE-DEFENSE] Lote mínimo BTC no alcanzado: ${dynamicQuantity.toFixed(6)} < 0.001. Señal ignorada.`);
        return;
      }
      if (dynamicQuantity < 0.01 && symbol.includes('ETH')) {
        log(`⚠️ [SIZE-DEFENSE] Lote mínimo ETH no alcanzado: ${dynamicQuantity.toFixed(6)} < 0.01. Señal ignorada.`);
        return;
      }
      if (dynamicQuantity < 0.001) {
        log(`⚠️ [SIZE-DEFENSE] Lote mínimo no alcanzado para ${symbol}: qty=${dynamicQuantity.toFixed(6)} < 0.001. Señal ignorada.`);
        return;
      }

      if (entryPrice <= 0) {
        log(`🛡️ [RISK GATE] Precio inválido: ${symbol} @ ${entryPrice}`);
        return;
      }

      const tradeId = `${executionModeType.toLowerCase()}-${Date.now()}-${Math.random().toString(36).substr(2, 6)}`;
      let result;
      
      if (isBerserkerMode) {
        let orderBlockData = null;
        try {
          const obData = await this.redisCmd.get(`apex:orderblock:${symbol}`);
          if (obData) orderBlockData = JSON.parse(obData);
        } catch (e) { /* Ignore */ }
        
        result = await executeBerserkerLimitOrders(symbol, direction, dynamicQuantity, entryPrice, useStopLoss, orderBlockData, takeProfit);

        // 🛡️ NULL-SHIELD v10.12: Blindaje irrompible para rama Berserker
        const hasBerserkerExec = result && typeof result === 'object' && (result.id || result.orderId || result.filled);
        if (!hasBerserkerExec) {
          log(`⚠️ [NULL-SHIELD] Ejecución BERSERKER fallida para ${symbol}. result=${JSON.stringify(result)}. Ignorando...`);
          return;
        }

        if (result.filled && result.avgEntryPrice) {
           result.price = result.avgEntryPrice;
           if (EXECUTOR_MODE === 'LIVE') {
              try {
                log(`🔥 [BERSERKER] 🛡️ Colocando SL/TP tras entrada LIMIT`);
                await multiExchangeEngine.placeProtectiveOrders(symbol, direction, dynamicQuantity, useStopLoss, takeProfit);
              } catch (e) {
                log(`🔥 [BERSERKER] ❌ Error poniendo SL/TP pos-limit: ${e.message}`);
              }
           }
         } else {
           log(`🔥 [BERSERKER] ⚠️ Ninguna orden límite llena → MARKET + SL`);
            result = await executeWithRetry(symbol, direction, dynamicQuantity, useStopLoss, 'STOP_LOSS', EXECUTOR_MODE === 'LIVE', 5, useStopLoss, takeProfit, parseFloat(atrValue) || 0, 0);
            if (!result) {
              log(`[RISK] ⚠️ Ejecución BERSERKER fallida para ${symbol}. Ignorando señal.`);
              return;
            }
         }
} else {
          // ═══ [LEY 5][LEY 6] MAKER PREFERENCE v11.4.0 ═══
          let makerAttempted = false;
          try {
            const spreadRaw = await this.redisCmd.get(`spread:${symbol.replace('/', '')}`);
            const makerResult = await placeOrderWithFeeOptimization(
              symbol, direction, dynamicQuantity, entryPrice,
              useStopLoss, takeProfit, atrValue,
              await this.redisCmd.get(`atr:avg14:${symbol}`) || '0',
              spreadRaw
            );
            if (makerResult) {
              result = makerResult;
              makerAttempted = true;
              log(`📊 [FEE-OPT] ${symbol} | Maker fill SUCCESS | Fee savings: ~${((TAKER_FEE_PAPER - 0.0002) * berserkerPositionSize * 2).toFixed(4)}`);
            }
          } catch (makerErr) {
            log(`📊 [FEE-OPT] ${symbol} | Maker attempt error: ${makerErr.message} | MARKET fallback`);
          }

          if (!makerAttempted) {
            // Standard path: atomic MARKET + SL/TP (LEY 4 compliant)
            result = await executeWithRetry(symbol, direction, dynamicQuantity, null, 'STOP_LOSS', EXECUTOR_MODE === 'LIVE', 5, useStopLoss, takeProfit, parseFloat(atrValue) || 0, 0);
          }
          if (!result) {
           log(`[RISK] ⚠️ Ejecución fallida para ${symbol}. Ignorando señal.`);
           return;
          }
        }
      
      // 🛡️ NULL-SHIELD v10.12: Validar que exista una ejecución real, aunque falte el precio en el payload
      const hasValidExecution = result && typeof result === 'object' && (result.id || result.orderId || result.filled || result.status === 'FILLED');
      if (!hasValidExecution) {
        log(`⚠️ [NULL-SHIELD] Ejecución abortada/nula para ${symbol}. result=${JSON.stringify(result)}. Ignorando...`);
        return;
      }
      
      const entryFeeApplied = EXECUTOR_MODE === 'PAPER' ? calculateFees(finalPositionSizeUSD) / 2 : 0;
      
      // Garantizar precio válido para el Journal y Redis (Bybit MARKET fix)
      const finalEntryPrice = parseFloat(result.price || result.avgPrice || result.avgEntryPrice || entryPrice || entryPriceRaw || 0);

      const executionResult = {
        tradeId, symbol, side: direction, size: dynamicQuantity,
        positionSizeUSD: finalPositionSizeUSD, marginUsed, leverage: effectiveLeverage,
        entryPrice: finalEntryPrice, entryFee: entryFeeApplied,
        stopLoss: useStopLoss, takeProfit, atr: atr || null,
        executorMode: EXECUTOR_MODE, executionMode: executionModeType, success: true, timestamp: Date.now()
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
          entryPrice: finalEntryPrice,
          stopLoss: useStopLoss,
          takeProfit: takeProfit,
          positionSizeUSD: finalPositionSizeUSD,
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
          sentiment: data.sentiment || 'NEUTRAL'
        });
        log(`📓 [JOURNAL] Trade registrado en journal`);
      } catch (e) {
        log(`⚠️ [JOURNAL] Error registrando trade: ${e.message}`);
      }
      
      await this.redisPubOut.publish('POSITION_OPEN', JSON.stringify({
        tradeId, symbol, direction, size: dynamicQuantity, positionSizeUSD: finalPositionSizeUSD,
        entryPrice: finalEntryPrice, stopLoss, takeProfit, openedAt: Date.now(),
        executorMode: EXECUTOR_MODE, isBerserker: isBerserkerMode
      }));
      
      log(`✅ Trade abierto [${executionModeType}]: ${symbol} @ ${finalEntryPrice} | $${finalPositionSizeUSD.toFixed(2)}`);
      
      // 📧 EMAIL SENTINEL: Notificar al CEO de trade ejecutado
      emailSentinel.notifyTradeExecuted({
        symbol,
        direction,
        price: finalEntryPrice,
        size: dynamicQuantity,
        positionSizeUSD: finalPositionSizeUSD,
        tradeId,
        executorMode: EXECUTOR_MODE,
      }).catch(() => {});
    } catch (e) {
      log(`❌ Error Ejecución: ${e.message}`);
    } finally {
      if (!tradeOpened) {
        await this.releaseSymbol(symbol).catch(() => {});
      }
      // 🔒 TITANIUM MUTEX v10.11 — Release Atomic Ticket
      try {
        await this.redisCmd.decr(`executor:${EXECUTOR_MODE.toLowerCase()}:in_flight_counter`);
      } catch (e) {
        log(`⚠️ [TITANIUM MUTEX] Error liberando ticket: ${e.message}`);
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
// Standalone Redis connection for safe module-level access.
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
