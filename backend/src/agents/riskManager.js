import Redis from 'ioredis';
import ccxt from 'ccxt';

const REDIS_HOST = process.env.REDIS_HOST || '127.0.0.1';
const REDIS_PORT = process.env.REDIS_PORT || 6379;

const redis = new Redis({
  host: REDIS_HOST,
  port: REDIS_PORT,
  maxRetriesPerRequest: 3,
  retryStrategy: (times) => Math.min(times * 200, 5000),
  lazyConnect: true,
  enableReadyCheck: true,
  connectTimeout: 15000
});

redis.on('error', (err) => {
  // Fencing: solo logear, NUNCA crashear el proceso por errores de Redis
  if (err.message.includes('ECONNREFUSED')) {
    console.error('[RISK] Redis ECONNREFUSED — reintentando automáticamente...');
  } else {
    console.error('[RISK] Redis error:', err.message);
  }
});

redis.on('connect', () => {
  console.log('[RISK] Conectado a Redis en', REDIS_HOST + ':' + REDIS_PORT);
});

redis.on('ready', () => {
  console.log('[RISK] Redis READY — conexión establecida');
});

redis.on('close', () => {
  console.log('[RISK] Redis conexión cerrada — ioredis reintentará automáticamente');
});

redis.on('reconnecting', () => {
  console.log('[RISK] Redis reconectando...');
});

const exchange = new ccxt.binance({ enableRateLimit: true });

// ━━ OMNI-VOLATILITY ASIMÉTRICA v7.0 — ESCUDOS DINÁMICOS ATR ━━
// SL = Entry ± (ATR * 1.5)  |  TP = Entry ± (ATR * 3)
// ATR se lee desde Redis (CERO llamadas a APIs externas en evaluación)
// Solo fallback a exchange API si Redis no tiene datos
// v8.2: Cognitive Weights Adapter
import { getDynamicAtrSl, getDynamicAtrTp, getDynamicTrailing, getDynamicSlippage } from '../utils/cognitiveAdapter.js';

const RISK_PARAMS = {
  maxRiskPerTrade: parseFloat(process.env.RISK_PER_TRADE) || 0.025,
  rewardRiskRatio: 2.5,
  atrMultiplierTarget: 3.0,   // TP = Entry ± (ATR * 3) — dinámico
  atrMultiplierStop: 1.5,     // SL = Entry ± (ATR * 1.5) — dinámico
};

// v8.2: Dynamic config (actualizado periódicamente)
let DYNAMIC_ATR_TP = 3.0;
let DYNAMIC_ATR_SL = 1.5;
let DYNAMIC_TRAILING = 0.005;
let DYNAMIC_SLIPPAGE = 0.02;

setInterval(async () => {
    try {
        DYNAMIC_ATR_SL = await getDynamicAtrSl() || 1.5;
        DYNAMIC_ATR_TP = await getDynamicAtrTp() || 3.0;
        DYNAMIC_TRAILING = await getDynamicTrailing() || 0.005;
    } catch {}
}, 30000);

const TRAILING_CONFIG = {
  breakEvenActivation: 0.003,
  trailingActivation: 0.015,
  trailingStep: 0.005,   // será dinámico
  checkInterval: 3000,
  useVolatilityAdapter: true,
  volatilityMultiplier: 0.5,
};

// ━━ DEFCON 1 — COLA DE LIQUIDACIÓN PRIORIZADA ━━
// En Flash Crash: cerrar posiciones en orden de pérdida más rápida
// Delay de 150ms entre cada cierre para respetar Rate Limit
const DEFCON_CONFIG = {
  liquidationDelayMs: 150,       // 150ms entre cada cierre
  flashCrashThreshold: -0.09,    // -9% activa DEFCON (cripto-realidad: -5% es ruido intradía)
  maxConcurrentClosures: 1,       // Cerrar de 1 en 1
};

const MAX_LEVERAGE = parseFloat(process.env.MAX_LEVERAGE) || 10;

// ━━ FRICCIÓN DEL MUNDO REAL v8.2 — SMART FEES ━━
// Usar función centralizada desde smartFees.js
// Config: Maker vs Taker | Spot vs Futures | Símbolo especial
const EXECUTOR_MODE = process.env.EXECUTOR_MODE || 'PAPER';

// ═══════════════════════════════════════════════════════════════
// 🧠 SMART FEE CALCULATOR v8.2 (delegado a smartFees.js)
// ═══════════════════════════════════════════════════════
// Función wrapper para compatibilidad
function getSmartFee(symbol, isMaker = false) {
  // Importado desde smartFees.js
  return (require('../utils/smartFees.js')).getSmartFeeRate(symbol, isMaker);
}

// Función para calcular comisión con smart fees
function calculateSmartFee(positionSizeUSD, symbol, isMaker = false) {
  if (EXECUTOR_MODE !== 'PAPER') return 0;
  const feeRate = getSmartFee(symbol, isMaker);
  return positionSizeUSD * feeRate;
}

// Función legacy para compatibilidad
function calculateExitFee(positionSizeUSD, entryFeeAlreadyPaid = 0) {
  return calculateSmartFee(positionSizeUSD, 'BTCUSDT', false) + entryFeeAlreadyPaid;
}

// Log de fee aplicado
function logAppliedFee(symbol, sizeUSD, side, isMaker, fee) {
  const rate = getSmartFee(symbol, isMaker);
  log(`💰 [SMART FEE] ${symbol} ${side} | ${isMaker ? 'MAKER' : 'TAKER'} | $${sizeUSD.toFixed(2)} | Fee: $${fee.toFixed(4)} (${(rate * 100).toFixed(2)}%)`);
}

const COMMODITY_FUTURES = ['XAU', 'XAG', 'CL', 'WTI', 'COFFEE', 'KC', 'NG', 'GOLD', 'SILVER', 'BRENT', 'NGL'];

const positionStates = new Map();
const atrCache = new Map();

const POSITION_STATE = {
  INITIAL: 0,
  BREAKEVEN: 1,
  TRAILING: 2,
  CLOSED: 3,
};

function log(msg, d = '') {
  console.log(`[${new Date().toISOString()}] [RISK] ${msg}`, d || '');
}

// ═══════════════════════════════════════════════════════════════
// 🛡️ INYECCIÓN FORENSE — Quant Audit Dashboard 🛡️
// Cada cierre autónomo genera un recibo inmutable en Redis
// ═══════════════════════════════════════════════════════════════
async function saveTradeReceipt(position, exitPrice, reason) {
  try {
    const entryPrice = parseFloat(position.entryPrice) || 0;
    const positionSizeUSD = parseFloat(position.positionSizeUSD) || 100;
    
    // ━━ CALCULAR PnL CON FRICCIÓN (solo PAPER) ━━
    // 1. Calcular PnL bruto sin comisiones
    const pnlAbsoluteRaw = position.direction === 'buy'
      ? exitPrice - entryPrice
      : entryPrice - exitPrice;
    
    // 2. Calcular comisiones (entrada + salida) con Smart Fees
    const entryFee = parseFloat(position.entryFee) || 0; // Ya pagada en apertura
    // Usar smart fee: assume taker por defecto (más conservador)
    const exitFee = calculateSmartFee(positionSizeUSD, position.symbol || 'BTCUSDT', false);
    const totalFees = entryFee + exitFee;
    
    // 3. PnL neto (restar comisiones)
    const pnlAbsolute = pnlAbsoluteRaw - totalFees;
    const pnlPercent = entryPrice > 0 ? ((pnlAbsolute / entryPrice) * 100).toFixed(4) : '0.0000';
    
    const durationMinutes = position.openedAt || position.createdAt
      ? ((Date.now() - (position.openedAt || position.createdAt)) / 60000).toFixed(2)
      : '0.00';

    const receipt = {
      tradeId: position.tradeId || 'unknown',
      symbol: position.symbol || 'unknown',
      mode: position.executionMode === 'SHADOW' ? 'SHADOW' : (position.executorMode || 'UNKNOWN'),
      direction: position.direction || 'unknown',
      entryTime: position.openedAt || position.createdAt || Date.now(),
      exitTime: Date.now(),
      durationMinutes,
      entryPrice,
      rawEntryPrice: position.rawEntryPrice || entryPrice,
      exitPrice: parseFloat(exitPrice) || 0,
      pnlAbsoluteRaw: parseFloat(pnlAbsoluteRaw.toFixed(6)),
      feesSimulated: parseFloat(totalFees.toFixed(6)),
      pnlAbsolute: parseFloat(pnlAbsolute.toFixed(6)),
      pnl: pnlPercent,
      trigger: reason,
      stateAtClose: position.state !== undefined ? position.state : -1,
      slippageApplied: position.rawEntryPrice ? (parseFloat(position.entryPrice) - parseFloat(position.rawEntryPrice)) : 0,
      isShadowTest: position.executionMode === 'SHADOW' || false,
    };

    const redisKey = `audit:trade_history:${(position.executorMode || 'unknown').toLowerCase()}`;

    await redis.lpush(redisKey, JSON.stringify(receipt));
    await redis.ltrim(redisKey, 0, 99); // Mantener últimos 100 recibos

    log(`🔬 [FORENSICS] Recibo guardado: ${receipt.symbol} | PnL: ${receipt.pnl}% | Gatillo: ${receipt.trigger} | Duración: ${receipt.durationMinutes}min`);
  } catch (error) {
    console.error('[RISK] [FORENSICS] Error guardando recibo:', error.message);
  }
}

function getLeverageForSymbol(symbol) {
  const isFuture = COMMODITY_FUTURES.some(c => symbol.includes(c));
  return isFuture ? MAX_LEVERAGE : 1;
}

function calculatePositionSize(capital, price, distanceToSL, symbol) {
  const leverage = getLeverageForSymbol(symbol);
  const riskAmount = capital * RISK_PARAMS.maxRiskPerTrade;
  return (riskAmount * leverage) / (distanceToSL / price);
}

async function calculateRiskLevels(signal) {
  const symbol = signal.symbol;
  const price = parseFloat(signal.price) || 0;
  const hotScore = parseFloat(signal.hotScore) || 50;
  const direction = signal.direction;

  // ━━ ESCUDOS DINÁMICOS v7.0 — ATR DESDE REDIS ━━
  // Prioridad: 1) Redis atr:${symbol}  2) Señal entrante  3) Fallback API
  let atr = 0;
  try {
    const atrFromRedis = await redis.get(`atr:${symbol}`);
    if (atrFromRedis && parseFloat(atrFromRedis) > 0) {
      atr = parseFloat(atrFromRedis);
      log(`📡 [ATR-REDIS] ${symbol}: ATR=${atr.toFixed(6)} (leído de Redis)`);
    } else if (signal.atr && parseFloat(signal.atr) > 0) {
      atr = parseFloat(signal.atr);
      log(`📡 [ATR-SIGNAL] ${symbol}: ATR=${atr.toFixed(6)} (de señal entrante)`);
    } else {
      // Fallback de emergencia: API externa (solo si Redis no tiene datos)
      const ohlcv = await exchange.fetchOHLCV(symbol, '15m', undefined, 50);
      atr = calculateATR(ohlcv, 14);
      log(`📡 [ATR-API] ${symbol}: ATR=${atr.toFixed(6)} (fallback API — actualizar Redis)`);
      // Guardar en Redis para la próxima vez
      if (atr > 0) await redis.set(`atr:${symbol}`, atr.toFixed(6), 'EX', 3600);
    }
  } catch (e) {
    atr = price * 0.008; // Último recurso: estimación
    log(`⚠️ [ATR-FALLBACK] ${symbol}: ATR estimado=${atr.toFixed(6)} (sin Redis ni API)`);
  }

  if (atr <= 0) atr = price * 0.008; // Seguridad absoluta

  // ━━ ESCUDOS DINÁMICOS: SL = ATR * 1.5 | TP = ATR * 3 ━━
  const strength = hotScore / 100;
  let entry = price;
  let target, stopLoss;

  // v8.2: Usar valores dinámicos
  const sl_mult = DYNAMIC_ATR_SL || RISK_PARAMS.atrMultiplierStop;
  const tp_mult = DYNAMIC_ATR_TP || RISK_PARAMS.atrMultiplierTarget;

  if (direction === 'buy') {
    stopLoss = price - (atr * sl_mult);
    target = price + (atr * tp_mult * strength);
  } else {
    stopLoss = price + (atr * sl_mult);
    target = price - (atr * tp_mult * strength);
  }

  const refined = {
    ...signal,
    entry: entry.toFixed(6),
    target: target.toFixed(6),
    stopLoss: stopLoss.toFixed(6),
    atr: atr.toFixed(6),
    atrSource: atr > 0 ? 'redis' : 'estimated',
    slDistance: Math.abs(price - stopLoss).toFixed(6),
    tpDistance: Math.abs(target - price).toFixed(6),
    volatilityRank: Math.round(strength * 100),
    timestamp: Date.now()
  };

  await redis.set(`signal_entry:${symbol}`, refined.entry);
  await redis.set(`signal_target:${symbol}`, refined.target);
  await redis.set(`signal_sl:${symbol}`, refined.stopLoss);
  await redis.set(`hotscore:${symbol}`, refined.hotScore);
  await redis.set(`atr:${symbol}`, refined.atr);
  await redis.set(`signal_time:${symbol}`, new Date().toLocaleTimeString());
  await redis.set(`signal_direction:${symbol}`, direction);
  await redis.set(`current_price:${symbol}`, price.toFixed(6));

  return refined;
}

function calculateATR(ohlcv, period) {
  if (!ohlcv || ohlcv.length < period) return 0;
  let trSum = 0;
  for (let i = 1; i < ohlcv.length; i++) {
    const high = ohlcv[i][2];
    const low = ohlcv[i][3];
    const closePrev = ohlcv[i-1][4];
    const tr = Math.max(high - low, Math.abs(high - closePrev), Math.abs(low - closePrev));
    trSum += tr;
  }
  return trSum / period;
}

async function calculateTrailingStop(position, currentPrice) {
  const state = position.state;
  const entry = position.entryPrice;
  const direction = position.direction;
  const initialSL = position.initialSL;
  const highWater = position.highWater || entry;
  const config = TRAILING_CONFIG;

  const pnlPercent = direction === 'buy' 
    ? (currentPrice - entry) / entry 
    : (entry - currentPrice) / entry;

  if (state >= POSITION_STATE.CLOSED) {
    return { shouldClose: true, reason: 'ALREADY_CLOSED' };
  }

  if (state === POSITION_STATE.INITIAL) {
    if (pnlPercent >= config.breakEvenActivation) {
      position.state = POSITION_STATE.BREAKEVEN;
      position.stopLoss = entry;
      log(`🛡️ [ESTRANGULADOR] ${position.symbol} -> BREAKEVEN | PnL: ${(pnlPercent * 100).toFixed(2)}%`);
      return { shouldClose: false, stopLoss: entry, state: POSITION_STATE.BREAKEVEN };
    }
    if (pnlPercent < -RISK_PARAMS.maxRiskPerTrade * 2) {
      log(`💀 [ESTRANGULADOR] ${position.symbol} -> CUT | PnL: ${(pnlPercent * 100).toFixed(2)}%`);
      return { shouldClose: true, reason: 'MAX_RISK', stopLoss: initialSL };
    }
    return { shouldClose: false, stopLoss: initialSL, state: POSITION_STATE.INITIAL };
  }

  if (state === POSITION_STATE.BREAKEVEN) {
    if (pnlPercent >= config.trailingActivation) {
      position.state = POSITION_STATE.TRAILING;
      position.highWater = currentPrice;
      
      let trailDist = config.trailingStep;
      if (config.useVolatilityAdapter && position.atr) {
        trailDist = position.atr * config.volatilityMultiplier / position.entryPrice;
        trailDist = Math.max(config.trailingStep * 0.5, Math.min(config.trailingStep * 2, trailDist));
      }
      
      const newTrailSL = direction === 'buy' 
        ? currentPrice * (1 - trailDist)
        : currentPrice * (1 + trailDist);
      position.stopLoss = newTrailSL;
      position.trailDistance = trailDist;
      log(`🐺 [ESTRANGULADOR] ${position.symbol} -> PERSECUCIÓN | HW: ${currentPrice} | SL: ${newTrailSL} | Dist: ${(trailDist * 100).toFixed(2)}%`);
      return { shouldClose: false, stopLoss: newTrailSL, state: POSITION_STATE.TRAILING, trailDistance: trailDist };
    }
    if (pnlPercent < config.breakEvenActivation * 0.5) {
      position.state = POSITION_STATE.INITIAL;
      return { shouldClose: false, stopLoss: initialSL, state: POSITION_STATE.INITIAL };
    }
    return { shouldClose: false, stopLoss: entry, state: POSITION_STATE.BREAKEVEN };
  }

  if (state === POSITION_STATE.TRAILING) {
    const newHigh = direction === 'buy' 
      ? Math.max(highWater, currentPrice)
      : Math.min(highWater, currentPrice);
    
    let trailDist = position.trailDistance || config.trailingStep;
    if (config.useVolatilityAdapter && position.atr && !position.trailDistance) {
      trailDist = position.atr * config.volatilityMultiplier / position.entryPrice;
      trailDist = Math.max(config.trailingStep * 0.5, Math.min(config.trailingStep * 2, trailDist));
      position.trailDistance = trailDist;
    }
    
    const newTrailSL = direction === 'buy'
      ? newHigh * (1 - trailDist)
      : newHigh * (1 + trailDist);

    const currentSL = position.stopLoss;
    const effectiveMove = direction === 'buy'
      ? (currentPrice - currentSL) / currentSL
      : (currentSL - currentPrice) / currentSL;

    if (effectiveMove <= 0) {
      log(`✂️ [ESTRANGULADOR] ${position.symbol} -> CORTE | HW: ${newHigh} | Diff: ${(effectiveMove * 100).toFixed(2)}%`);
      await redis.publish('CLOSE_POSITION', JSON.stringify({ ...position, reason: 'TRAILING_STOP' }));
      await saveTradeReceipt(position, currentPrice, 'TRAILING_STOP');
      position.state = POSITION_STATE.CLOSED;
      return { shouldClose: true, reason: 'TRAILING_STOP', stopLoss: currentSL };
    }

    position.highWater = newHigh;
    position.stopLoss = newTrailSL;
    return { shouldClose: false, stopLoss: newTrailSL, state: POSITION_STATE.TRAILING, highWater: newHigh };
  }

  return { shouldClose: false, stopLoss: initialSL, state: POSITION_STATE.INITIAL };
}

async function processSignalDetected(message) {
  try {
    const signal = JSON.parse(message);
    const refined = await calculateRiskLevels(signal);
    await redis.publish('RISK_DECISION', JSON.stringify(refined));
    console.log(`[RISK] Risk refined -> ${refined.symbol} | ${refined.direction} | Entry:${refined.entry} | Target:${refined.target} | SL:${refined.stopLoss} | ATR:${refined.atr}`);
  } catch (err) {
    console.error('[RISK] Error:', err.message);
  }
}

let redisSubscriber;

async function connectToRedis() {
  // Subscriber: conexion simple con ioredis
  redisSubscriber = new Redis({
    host: REDIS_HOST,
    port: REDIS_PORT,
    maxRetriesPerRequest: 3,
    retryStrategy: (times) => Math.min(times * 200, 5000),
    lazyConnect: true,
    enableReadyCheck: true,
    connectTimeout: 15000
  });

  try {
    await redisSubscriber.connect();
    console.log('[RISK] Subscriber Redis conectado');
  } catch (err) {
    console.error('[RISK] Error conectando subscriber:', err.message);
    // ioredis se reconecta automáticamente
  }

  await redisSubscriber.subscribe('ANALYSIS_COMPLETE', 'PRICE_UPDATE', 'POSITION_OPEN', 'DEFCON_TRIGGER');
  
  redisSubscriber.on('message', async (channel, message) => {
    if (channel === 'ANALYSIS_COMPLETE') {
      // ━━ v7.0: Solo procesar señales que PASARON las barreras del Analyst ━━
      try {
        const analysisResult = JSON.parse(message);
        // Rechazar señales que no pasaron las barreras
        if (!analysisResult.confirmed) {
          log(`🚫 [GATE] Señal RECHAZADA por Analyst: ${analysisResult.symbol} | Razón: ${analysisResult.rejectionReason || 'baja confianza'}`);
          return;
        }
        await processSignalDetected(message);
      } catch (e) {
        log(`⚠️ Error procesando ANALYSIS_COMPLETE: ${e.message}`);
      }
    } else if (channel === 'PRICE_UPDATE') {
      await processPriceUpdate(message);
    } else if (channel === 'POSITION_OPEN') {
      await registerPosition(message);
    } else if (channel === 'DEFCON_TRIGGER') {
      // ━━ v7.0: Flash Crash Guardian → Activar DEFCON 1 inmediatamente ━━
      try {
        const defconData = JSON.parse(message);
        log(`🚨 [DEFCON TRIGGER RECIBIDO] De: ${defconData.source} | Severidad: ${defconData.severity} | Activos: ${defconData.crashingAssets}`);
        // Forzar verificación inmediata de todas las posiciones
        await checkDefconTrigger();
      } catch (e) {
        log(`⚠️ Error procesando DEFCON_TRIGGER: ${e.message}`);
      }
    }
  });

  console.log('[RISK] Suscrito a ANALYSIS_COMPLETE, PRICE_UPDATE, POSITION_OPEN, DEFCON_TRIGGER');
}

async function processPriceUpdate(message) {
  try {
    const data = JSON.parse(message);
    const { symbol, price } = data;
    if (!symbol || !price) return;

    const position = positionStates.get(symbol);
    if (!position) return;

    const currentPrice = parseFloat(price);
    const result = await calculateTrailingStop(position, currentPrice);

    if (result.shouldClose) {
      log(`🚨 CIERRE: ${symbol} | Razón: ${result.reason}`);
      await redis.publish('CLOSE_POSITION', JSON.stringify({
        symbol: position.symbol,
        tradeId: position.tradeId,
        reason: result.reason,
        exitPrice: currentPrice,
        finalSL: result.stopLoss,
        state: position.state,
        pnl: position.direction === 'buy'
          ? currentPrice - position.entryPrice
          : position.entryPrice - currentPrice
      }));
      
      await saveTradeReceipt(position, currentPrice, result.reason);
      await trackPnLMetrics(position, currentPrice, result.reason);
      positionStates.delete(symbol);
    } else if (result.stopLoss !== position.stopLoss) {
      position.stopLoss = result.stopLoss;
      position.state = result.state;
      if (result.highWater) position.highWater = result.highWater;
      await redis.set(`trailing_sl:${symbol}`, result.stopLoss.toString());
      log(`📊 SL actualitzado: ${symbol} -> ${result.stopLoss} [Estado: ${result.state}]`);
    }
  } catch (e) {
    log(`Error procesando precio: ${e.message}`);
  }
}

async function registerPosition(message) {
  try {
    const pos = JSON.parse(message);
    const atr = pos.atr ? parseFloat(pos.atr) : await fetchATR(pos.symbol);
    
    positionStates.set(pos.symbol, {
      ...pos,
      state: POSITION_STATE.INITIAL,
      initialSL: pos.stopLoss,
      entryPrice: pos.entryPrice,
      highWater: pos.entryPrice,
      atr,
      createdAt: Date.now()
    });
    log(`📌 Posición registrada: ${pos.symbol} | Entry: ${pos.entryPrice} | SL: ${pos.stopLoss} | ATR: ${atr}`);
  } catch (e) {
    log(`Error registering posición: ${e.message}`);
  }
}

async function fetchATR(symbol) {
  // ━━ Priorizar Redis sobre API externa ━━
  try {
    const atrFromRedis = await redis.get(`atr:${symbol}`);
    if (atrFromRedis && parseFloat(atrFromRedis) > 0) {
      return parseFloat(atrFromRedis);
    }
  } catch (_) {}

  try {
    const ohlcv = await exchange.fetchOHLCV(symbol, '15m', undefined, 50);
    const atr = calculateATR(ohlcv, 14);
    if (atr > 0) await redis.set(`atr:${symbol}`, atr.toFixed(6), 'EX', 3600);
    return atr;
  } catch (e) {
    return 0;
  }
}

const pnlMetrics = {
  totalTrades: 0,
  winningTrades: 0,
  losingTrades: 0,
  totalPnL: 0,
  byReason: {},
  lastUpdate: 0
};

async function trackPnLMetrics(position, exitPrice, reason) {
  const pnl = position.direction === 'buy'
    ? exitPrice - position.entryPrice
    : position.entryPrice - exitPrice;
  
  pnlMetrics.totalTrades++;
  pnlMetrics.totalPnL += pnl;
  
  if (pnl > 0) {
    pnlMetrics.winningTrades++;
  } else {
    pnlMetrics.losingTrades++;
  }
  
  if (!pnlMetrics.byReason[reason]) {
    pnlMetrics.byReason[reason] = { count: 0, pnl: 0 };
  }
  pnlMetrics.byReason[reason].count++;
  pnlMetrics.byReason[reason].pnl += pnl;
  
  pnlMetrics.lastUpdate = Date.now();
  
  await redis.set('metrics:trailing', JSON.stringify(pnlMetrics));
  await redis.set(`metrics:trailing:${position.symbol}`, JSON.stringify({
    ...pnlMetrics,
    lastSymbol: position.symbol,
    lastExit: exitPrice,
    lastPnL: pnl,
    lastReason: reason
  }));
  
  const winRate = pnlMetrics.totalTrades > 0 
    ? (pnlMetrics.winningTrades / pnlMetrics.totalTrades * 100).toFixed(1) 
    : '0';
  log(`📊 [MÉTRICAS] Trades: ${pnlMetrics.totalTrades} | WinRate: ${winRate}% | PnL Total: ${pnlMetrics.totalPnL.toFixed(2)}`);
}

// ═══════════════════════════════════════════════════════════════════
// 🚨 DEFCON 1 — COLA DE LIQUIDACIÓN PRIORIZADA
// En Flash Crash: cerrar posiciones en orden de pérdida más rápida
// Delay de 150ms entre cada cierre para respetar Rate Limit
// ═══════════════════════════════════════════════════════════════════
let isDefconActive = false;

async function defconLiquidationQueue(positionsToClose, reason = 'DEFCON_FLASH_CRASH') {
  if (isDefconActive) {
    log(`🚨 [DEFCON] Ya hay una liquidación en curso — encolando ${positionsToClose.length} posiciones`);
    return;
  }
  isDefconActive = true;

  log(`🚨═══════════════════════════════════════════════════════════════🚨`);
  log(`🚨 [DEFCON 1] FLASH CRASH DETECTADO — Cola de Liquidación Activada`);
  log(`🚨 Posiciones a cerrar: ${positionsToClose.length} | Delay: ${DEFCON_CONFIG.liquidationDelayMs}ms`);
  log(`🚨═══════════════════════════════════════════════════════════════🚨`);

  // ━━ PRIORIZACIÓN: Ordenar por PnL descendente (peores primero) ━━
  const prioritized = positionsToClose
    .map(pos => {
      const entryPrice = parseFloat(pos.entryPrice) || 0;
      const currentPrice = parseFloat(pos.currentPrice) || entryPrice;
      const pnl = pos.direction === 'buy'
        ? currentPrice - entryPrice
        : entryPrice - currentPrice;
      const pnlPercent = entryPrice > 0 ? (pnl / entryPrice) * 100 : 0;
      return { ...pos, pnl, pnlPercent, currentPrice };
    })
    .sort((a, b) => a.pnl - b.pnl); // Ascendente: los que pierden más van primero

  let closed = 0;
  let errors = 0;

  for (const pos of prioritized) {
    try {
      log(`🔴 [DEFCON] Cerrando #${closed + 1}/${prioritized.length}: ${pos.symbol} | PnL: ${pos.pnlPercent.toFixed(2)}% | $${pos.pnl.toFixed(4)}`);

      // Publicar cierre ordenado
      await redis.publish('CLOSE_POSITION', JSON.stringify({
        symbol: pos.symbol,
        tradeId: pos.tradeId,
        reason,
        exitPrice: pos.currentPrice,
        finalSL: pos.stopLoss,
        state: pos.state,
        pnl: pos.pnl,
        defconPriority: closed + 1
      }));

      // Guardar recibo forense
      await saveTradeReceipt(pos, pos.currentPrice, reason);
      await trackPnLMetrics(pos, pos.currentPrice, reason);

      // Limpiar estado
      positionStates.delete(pos.symbol);

      closed++;

      // ━━ DELAY DE 150MS — Respetar Rate Limit del Exchange ━━
      if (closed < prioritized.length) {
        await new Promise(resolve => setTimeout(resolve, DEFCON_CONFIG.liquidationDelayMs));
      }
    } catch (e) {
      log(`❌ [DEFCON] Error cerrando ${pos.symbol}: ${e.message}`);
      errors++;
    }
  }

  isDefconActive = false;
  log(`🚨 [DEFCON] Liquidación completada: ${closed} cerradas, ${errors} errores de ${prioritized.length} total`);
}

async function checkDefconTrigger() {
  const losingPositions = [];

  for (const [symbol, position] of positionStates) {
    if (position.state === POSITION_STATE.CLOSED) continue;

    try {
      // Leer precio actual desde Redis (CERO API calls)
      const priceStr = await redis.get(`current_price:${symbol}`);
      if (!priceStr) continue;
      const currentPrice = parseFloat(priceStr);
      const entryPrice = parseFloat(position.entryPrice) || 0;

      const pnl = position.direction === 'buy'
        ? currentPrice - entryPrice
        : entryPrice - currentPrice;
      const pnlPercent = entryPrice > 0 ? (pnl / entryPrice) * 100 : 0;

      // Activar DEFCON si la pérdida excede el threshold
      if (pnlPercent <= DEFCON_CONFIG.flashCrashThreshold * 100) {
        losingPositions.push({
          ...position,
          currentPrice,
          pnl,
          pnlPercent
        });
      }
    } catch (_) {}
  }

  // Si hay múltiples posiciones en pérdida profunda, activar DEFCON
  if (losingPositions.length >= 3) {
    await defconLiquidationQueue(losingPositions, 'DEFCON_FLASH_CRASH');
  } else if (losingPositions.length > 0) {
    // Cierre individual normal para 1-2 posiciones
    for (const pos of losingPositions) {
      log(`⚠️ [RISK] Posición en pérdida: ${pos.symbol} PnL: ${pos.pnlPercent.toFixed(2)}% — cierre individual`);
      await redis.publish('CLOSE_POSITION', JSON.stringify({
        symbol: pos.symbol,
        tradeId: pos.tradeId,
        reason: 'MAX_RISK',
        exitPrice: pos.currentPrice,
        pnl: pos.pnl
      }));
      await saveTradeReceipt(pos, pos.currentPrice, 'MAX_RISK');
      positionStates.delete(pos.symbol);
    }
  }
}

async function main() {
  // Conexion Redis principal — ioredis con lazyConnect, conectar explicitamente
  try {
    await redis.connect();
    console.log('[RISK] Redis principal conectado');
  } catch (err) {
    console.error('[RISK] Error conectando Redis principal:', err.message);
    // ioredis reintentara automaticamente con retryStrategy
  }

  await connectToRedis();

  // ━━ OMNI-VOLATILITY v7.0 — LOOP PRINCIPAL ━━
  // Monitoreo con precios desde Redis (CERO API calls en evaluación)
  // DEFCON 1 check integrado cada ciclo
  setInterval(async () => {
    if (redis.status === 'ready') {
      redis.publish('SYSTEM_HEARTBEAT', JSON.stringify({
        agent: 'riskManager',
        timestamp: Date.now(),
        status: 'Omni-Volatility v7.0 | Escudos Dinámicos ATR | DEFCON 1 Activo'
      }));

      for (const [symbol, position] of positionStates) {
        if (position.state === POSITION_STATE.CLOSED) continue;
        try {
          // ━━ LEER PRECIO DESDE REDIS — CERO API CALLS ━━
          let currentPrice = null;
          const priceFromRedis = await redis.get(`current_price:${symbol}`);
          if (priceFromRedis) {
            currentPrice = parseFloat(priceFromRedis);
          } else {
            // Fallback: API externa solo si Redis no tiene precio
            const ticker = await exchange.fetchTicker(symbol);
            currentPrice = ticker.last;
          }

          const result = await calculateTrailingStop(position, currentPrice);

          if (result.shouldClose) {
            log(`🚨 CIERRE: ${symbol} | Razón: ${result.reason}`);
            await redis.publish('CLOSE_POSITION', JSON.stringify({
              symbol: position.symbol,
              tradeId: position.tradeId,
              reason: result.reason,
              exitPrice: currentPrice,
              finalSL: result.stopLoss,
              state: position.state
            }));
            await saveTradeReceipt(position, currentPrice, result.reason);
            await trackPnLMetrics(position, currentPrice, result.reason);
            positionStates.delete(symbol);
          } else if (result.stopLoss !== position.stopLoss) {
            position.stopLoss = result.stopLoss;
            position.state = result.state;
            if (result.highWater) position.highWater = result.highWater;
            await redis.set(`trailing_sl:${symbol}`, result.stopLoss.toString());
          }
        } catch (e) {
          log(`Error en monitoreo: ${symbol} - ${e.message}`);
        }
      }

      // ━━ DEFCON 1 CHECK — Detectar Flash Crash cada ciclo ━━
      await checkDefconTrigger();
    }
  }, TRAILING_CONFIG.checkInterval);

  process.on('SIGTERM', async () => {
    await redis.quit();
    if (redisSubscriber) await redisSubscriber.quit();
    process.exit(0);
  });

  process.on('SIGINT', async () => {
    await redis.quit();
    if (redisSubscriber) await redisSubscriber.quit();
    process.exit(0);
  });
}

main().catch(err => {
  console.error('[RISK] Error fatal:', err);
  process.exit(1);
});