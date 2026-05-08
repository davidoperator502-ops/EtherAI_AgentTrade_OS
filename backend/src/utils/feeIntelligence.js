// ═══════════════════════════════════════════════════════════════════════════
// FEE INTELLIGENCE ENGINE v11.4.0 — Adaptive Fee-Viability & Maker Preference
// ═══════════════════════════════════════════════════════════════════════════
// [LEY 5] Referencia explícita a Leyes Inmutables en cada módulo
// [LEY 1] Usa MODE_PREFIX y Math.max() para separación PAPER/LIVE
// [LEY 6] Mitigación de Data Bleed y Ghost Trades documentada
//
// Módulo centralizado para:
//   1. Fee-Viability Filter: Rechaza trades donde fees > X% del profit proyectado
//   2. Dynamic Blacklist: Marca símbolos con fee-trap con TTL en Redis ZSET
//   3. Maker Preference Logic: Decide si una orden debe intentar limit primero
//   4. Fee Threshold Adaptativo: Lee umbral de SelfLearning en Redis
//
// MITIGACIÓN [LEY 6]:
//   - Fee filter es READ-ONLY: no escribe a posiciones ni a open_trades
//   - Blacklist usa ZSET con score = timestamp + TTL, no contamina PAPER/LIVE
//   - Maker preference no crea órdenes: solo decide el tipo, el Executor ejecuta
// ═══════════════════════════════════════════════════════════════════════════

import Redis from 'ioredis';

const REDIS_HOST = process.env.REDIS_HOST || '127.0.0.1';
const REDIS_PORT = process.env.REDIS_PORT || 6379;

let redisShared = null;
function getRedis() {
  if (!redisShared) {
    redisShared = new Redis({
      host: REDIS_HOST,
      port: REDIS_PORT,
      maxRetriesPerRequest: 3,
      retryStrategy: (times) => Math.min(times * 200, 5000),
      lazyConnect: true,
      enableReadyCheck: true,
      connectTimeout: 15000
    });
  }
  return redisShared;
}

// [LEY 5] Hyperliquid L1 real rates as defaults
const FEE_TAKER_DEFAULT = parseFloat(process.env.TRADE_FEE_TAKER) || 0.00035; // 0.035% (Hyperliquid)
const FEE_MAKER_DEFAULT = parseFloat(process.env.TRADE_FEE_MAKER) || 0.00010;   // 0.010% (Hyperliquid)

// ━━ CONFIGURABLE PARAMETERS ━━
const FEE_INTELLIGENCE_CONFIG = {
  FEE_VIABILITY_MIN_MULTIPLIER: 1.5,    // Scalping Mode: projected profit must cover 1.5x fees
  FEE_TRAP_BLACKLIST_TTL_HOURS: 72,     // Blacklist duration for fee-trap symbols
  MAKER_LIMIT_TIMEOUT_MS: 5000,         // Wait 5s for limit fill before market fallback
  MAKER_ATR_SPREAD_THRESHOLD: 0.003,    // If spread/ATR > 0.3%, skip maker (too wide)
  MAKER_VOLATILITY_CAP: 0.05,           // If ATR/price > 5%, skip maker (too volatile)
  MIN_POSITION_FOR_MAKER: 50,            // Min position USD to attempt limit order (sub-$50 = instant market)
  SELFLEARNING_FEE_KEY: 'selflearning:fee_threshold',
  SELFLEARNING_WEIGHTS_KEY: 'selflearning:fee_weights',
  BLACKLIST_KEY: 'blacklist:dynamic:fee_trap',
};

// ═══════════════════════════════════════════════════════════════════════════
// 1. FEE-VIABILITY FILTER — Called from RiskManager BEFORE GATE PASS
// ═══════════════════════════════════════════════════════════════════════════
//
// Retorna: { pass: boolean, reason: string, details: object }
// Si pass=false, el trade debe ser RECHAZADO.
//
// [LEY 5] Usa parámetros de env y Redis — nunca hardcodea tasas
// [LEY 6] Solo lee/escribe blacklist:fee_trap (ZSET) y metrics — no toca open_trades

export async function checkFeeViability({ symbol, positionSizeUSD, leverage, atrValue, entryPrice, redis = null }) {
  const r = redis || getRedis();

  // 1a. Verificar blacklist dinámico
  const isBlacklisted = await isSymbolBlacklisted(symbol, r);
  if (isBlacklisted) {
    return {
      pass: false,
      reason: 'FEE_TRAP_BLACKLISTED',
      details: { symbol, note: `Symbol ${symbol} is in fee-trap blacklist (72h)`, projectedProfit: 'N/A', feeRoundTrip: 'N/A', feeRatio: 'N/A' }
    };
  }

  // 1b. Obtener fee tier adaptativo desde SelfLearning
  // Si no hay dato en Redis, usar el default configurable
  let minProfitMultiplier = FEE_INTELLIGENCE_CONFIG.FEE_VIABILITY_MIN_MULTIPLIER;
  try {
    const stored = await r.get(FEE_INTELLIGENCE_CONFIG.SELFLEARNING_FEE_KEY);
    if (stored) {
      const parsed = parseFloat(stored);
      if (!isNaN(parsed) && parsed >= 1.0 && parsed <= 10.0) {
        minProfitMultiplier = parsed;
      }
    }
  } catch (_) { /* Use default */ }

  // 1c. Determinar taker fee: Hyperliquid (0.035%) si el símbolo está soportado, Bybit (0.055%) default
  let effectiveFeeTaker = parseFloat(process.env.TRADE_FEE_TAKER) || FEE_TAKER_DEFAULT;
  try {
    const hlSupported = await r.sismember('hyperliquid:symbols', symbol);
    if (hlSupported) {
      effectiveFeeTaker = parseFloat(process.env.HYPERLIQUID_TAKER_FEE) || 0.00035;
    }
  } catch (_) { /* non-blocking */ }
  const feeRoundTrip = positionSizeUSD * leverage * effectiveFeeTaker * 2;

  // 1d. Calcular projected profit usando ATR-based TP
  // TP = entry + (ATR × tp_multiplier × hotScore/100) — misma fórmula que RiskManager
  // Para el filtro, usamos conservador: ATR × 1.0 (no multiplicado por hotScore)
  const tpMultiplier = parseFloat(process.env.ATR_TP_MULTIPLIER) || 3.0;
  const atrBasedTP = atrValue > 0 && entryPrice > 0
    ? (atrValue * tpMultiplier * 0.5) // 0.5 = conservador (asumiendo hotScore ~50%)
    : (entryPrice * 0.003); // Fallback: 0.3% del precio

  const projectedProfit = positionSizeUSD * (atrBasedTP / (entryPrice || 1));

  // 1e. Fee-Viability Check
  if (projectedProfit > 0 && feeRoundTrip > 0 && projectedProfit < feeRoundTrip * minProfitMultiplier) {
    // Rechazar: fee round-trip consume más de lo permitido
    await r.incr('metrics:fee_trap_rejected_intel');

    // Agregar a blacklist dinámico con TTL
    await blacklistSymbol(symbol, FEE_INTELLIGENCE_CONFIG.FEE_TRAP_BLACKLIST_TTL_HOURS, r);

    return {
      pass: false,
      reason: 'FEE_TRAP',
      details: {
        symbol,
        projectedProfit: projectedProfit.toFixed(4),
        feeRoundTrip: feeRoundTrip.toFixed(4),
        minMultiplier: minProfitMultiplier,
        requiredMin: (feeRoundTrip * minProfitMultiplier).toFixed(4),
        feePercent: ((feeRoundTrip / (projectedProfit || 1)) * 100).toFixed(1) + '%',
      }
    };
  }

  // 1f. Fee ratio info (for telemetry, not blocking)
  const feeRatio = projectedProfit > 0 ? (feeRoundTrip / projectedProfit) : Infinity;

  return {
    pass: true,
    reason: 'OK',
    details: {
      symbol,
      projectedProfit: projectedProfit.toFixed(4),
      feeRoundTrip: feeRoundTrip.toFixed(4),
      feeRatio: feeRatio.toFixed(3),
      minMultiplier: minProfitMultiplier,
    }
  };
}

// ═══════════════════════════════════════════════════════════════════════════
// 2. DYNAMIC BLACKLIST — Redis ZSET con timestamp-score para expiración
// ═══════════════════════════════════════════════════════════════════════════
// [LEY 6] Usa ZSET no SET para permitir TTL efectivo via score = timestamp+TTL
// [LEY 1] Blacklist es MODE-agnostic: aplica igual en PAPER y LIVE (los fees son reales en ambos)

export async function blacklistSymbol(symbol, ttlHours, redis = null) {
  const r = redis || getRedis();
  const expireAt = Date.now() + (ttlHours * 3600 * 1000);
  await r.zadd(FEE_INTELLIGENCE_CONFIG.BLACKLIST_KEY, expireAt, symbol);
  // Cleanup expirados (lazy eviction)
  await cleanupBlacklist(r);
}

export async function isSymbolBlacklisted(symbol, redis = null) {
  const r = redis || getRedis();
  await cleanupBlacklist(r);
  const score = await r.zscore(FEE_INTELLIGENCE_CONFIG.BLACKLIST_KEY, symbol);
  return score !== null && parseFloat(score) > Date.now();
}

export async function cleanupBlacklist(redis = null) {
  const r = redis || getRedis();
  const now = Date.now();
  await r.zremrangebyscore(FEE_INTELLIGENCE_CONFIG.BLACKLIST_KEY, '-inf', now);
}

export async function getBlacklistedSymbols(redis = null) {
  const r = redis || getRedis();
  await cleanupBlacklist(r);
  return await r.zrange(FEE_INTELLIGENCE_CONFIG.BLACKLIST_KEY, 0, -1, 'WITHSCORES');
}

// ═══════════════════════════════════════════════════════════════════════════
// 3. MAKER PREFERENCE ENGINE — Decide si intentar Limit antes de Market
// ═══════════════════════════════════════════════════════════════════════════
//
// Criterios para intentar ORDER LIMIT (maker):
//   - Spread/ATR < MAKER_ATR_SPREAD_THRESHOLD (0.3%) → el spread no se come el savings
//   - Volatilidad < MAKER_VOLATILITY_CAP (5%) → el precio no se moverá demasiado
//   - Position > MIN_POSITION_FOR_MAKER ($50) → el savings de maker es significativo
//   - SelfLearning weights favorecen maker para este símbolo
//
// Retorna: { shouldTryMaker: boolean, reason: string }
//
// [LEY 4] Si maker se intenta y falla, el Executor FALLA a MARKET con SL/TP atomic.
// [LEY 6] No crea órdenes, solo informa al Executor.

export async function predictMakerPreference({ symbol, atrValue, entryPrice, positionSizeUSD, spread = 0, redis = null }) {
  const r = redis || getRedis();

  // 3a. SelfLearning: check si hay predicción para este símbolo
  try {
    const weightsRaw = await r.get(FEE_INTELLIGENCE_CONFIG.SELFLEARNING_WEIGHTS_KEY);
    if (weightsRaw) {
      const weights = JSON.parse(weightsRaw);
      // Si el modelo dice NO maker para este símbolo, respetar
      if (weights[symbol] === 'taker') {
        return { shouldTryMaker: false, reason: 'SELFLEARNING_TAKER_PREFERENCE' };
      }
    }
  } catch (_) { /* Continue with heuristic */ }

  // 3b. Position size check — sub-$50 trades no ameritan maker
  if (positionSizeUSD < FEE_INTELLIGENCE_CONFIG.MIN_POSITION_FOR_MAKER) {
    return { shouldTryMaker: false, reason: 'POSITION_TOO_SMALL' };
  }

  // 3c. Volatility check — ATR/price > cap → too volatile for limits
  const volatilityRatio = (atrValue > 0 && entryPrice > 0) ? (atrValue / entryPrice) : 1;
  if (volatilityRatio > FEE_INTELLIGENCE_CONFIG.MAKER_VOLATILITY_CAP) {
    return { shouldTryMaker: false, reason: `VOLATILITY_TOO_HIGH (${(volatilityRatio * 100).toFixed(1)}%)` };
  }

  // 3d. Spread check — si spread/ATR > threshold, maker savings se evaporan
  if (atrValue > 0 && spread > 0) {
    const spreadRatio = spread / atrValue;
    if (spreadRatio > FEE_INTELLIGENCE_CONFIG.MAKER_ATR_SPREAD_THRESHOLD) {
      return { shouldTryMaker: false, reason: `SPREAD_TOO_WIDE (${(spreadRatio * 100).toFixed(2)}% of ATR)` };
    }
  }

  // 3e. Maker fee savings check — solo si el ahorro es > 50% del taker fee
  const feeTaker = parseFloat(process.env.TRADE_FEE_TAKER) || FEE_TAKER_DEFAULT;
  const feeMaker = parseFloat(process.env.TRADE_FEE_MAKER) || FEE_MAKER_DEFAULT;
  const makerSavings = feeTaker - feeMaker; // Per leg
  const savingsRatio = makerSavings / feeTaker; // ~63.6% savings per leg
  if (savingsRatio < 0.5) {
    return { shouldTryMaker: false, reason: 'MAKER_SAVINGS_INSUFFICIENT' };
  }

  return { shouldTryMaker: true, reason: `VOL:${(volatilityRatio * 100).toFixed(1)}% SAVINGS:${(savingsRatio * 100).toFixed(0)}%` };
}

// ═══════════════════════════════════════════════════════════════════════════
// 4. FEE THRESHOLD CALCULATOR — Para SelfLearning Evolution Loop
// ═══════════════════════════════════════════════════════════════════════════

export function calculateAdaptiveFeeMultiplier(tradeHistory) {
  if (!tradeHistory || tradeHistory.length === 0) {
    return FEE_INTELLIGENCE_CONFIG.FEE_VIABILITY_MIN_MULTIPLIER;
  }

  // Analizar trades recientes para ajustar el umbral de fee-viability
  let totalProfit = 0;
  let totalFees = 0;
  let feeTrapCount = 0;

  for (const trade of tradeHistory) {
    try {
      const pnl = parseFloat(trade.pnl || trade.profit || 0);
      const fee = parseFloat(trade.fee || trade.totalFee || 0);
      const positionSize = parseFloat(trade.positionSizeUSD || trade.size || 0);
      const feeTaker = parseFloat(process.env.TRADE_FEE_TAKER) || FEE_TAKER_DEFAULT;

      totalProfit += Math.abs(pnl);
      totalFees += fee > 0 ? fee : (positionSize * feeTaker * 2); // Fallback: estimate

      // Si el trade tuvo PnL < 3x fees, era marginal
      if (pnl > 0 && fee > 0 && pnl < fee * 3) {
        feeTrapCount++;
      }
    } catch (_) { /* Skip malformed */ }
  }

  // Si más del 30% de trades son fee-traps, subir el umbral
  const trapRatio = tradeHistory.length > 0 ? (feeTrapCount / tradeHistory.length) : 0;
  let newMultiplier = FEE_INTELLIGENCE_CONFIG.FEE_VIABILITY_MIN_MULTIPLIER;

  if (trapRatio > 0.3) {
    newMultiplier = 2.5; // Más estricto (antes 4.0)
  } else if (trapRatio > 0.15) {
    newMultiplier = 2.0; // Intermedio
  } else if (trapRatio < 0.05 && totalProfit > totalFees * 5) {
    newMultiplier = 1.2; // Más permisivo (antes 2.5)
  }

  return newMultiplier;
}

export function calculateFeeWeightsFromHistory(tradeHistory) {
  const weights = {};
  if (!tradeHistory || tradeHistory.length === 0) return weights;

  for (const trade of tradeHistory) {
    try {
      const symbol = trade.symbol || trade.pair || '';
      if (!symbol) continue;
      const pnl = parseFloat(trade.pnl || trade.profit || 0);
      const leverage = parseFloat(trade.leverage || 10);
      const positionSize = parseFloat(trade.positionSizeUSD || trade.size || 0);
      const feeTaker = parseFloat(process.env.TRADE_FEE_TAKER) || FEE_TAKER_DEFAULT;
      const feeRoundTrip = positionSize * leverage * feeTaker * 2;

      if (!weights[symbol]) {
        weights[symbol] = { trades: 0, makerBetter: 0, avgProfit: 0 };
      }

      weights[symbol].trades++;
      weights[symbol].avgProfit += pnl;

      // Si el profit fue menor que el fee savings de maker, maker habría ayudado
      if (pnl > 0 && feeRoundTrip > 0 && pnl < feeRoundTrip * 2) {
        weights[symbol].makerBetter++;
      }
    } catch (_) { /* Skip malformed */ }
  }

  // Convertir a preferencia
  const result = {};
  for (const [symbol, data] of Object.entries(weights)) {
    if (data.trades >= 3) {
      const makerRatio = data.makerBetter / data.trades;
      result[symbol] = makerRatio > 0.4 ? 'maker' : 'taker';
    }
  }

  return result;
}

// ━━ EXPORTS ━━
export const FEE_INTELLIGENCE_CONFIG_DEFAULTS = FEE_INTELLIGENCE_CONFIG;
export default {
  checkFeeViability,
  predictMakerPreference,
  blacklistSymbol,
  isSymbolBlacklisted,
  cleanupBlacklist,
  getBlacklistedSymbols,
  calculateAdaptiveFeeMultiplier,
  calculateFeeWeightsFromHistory,
  FEE_INTELLIGENCE_CONFIG_DEFAULTS,
};