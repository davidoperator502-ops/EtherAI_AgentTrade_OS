/**
 * ETHERAI LEVERAGE REGIME ENGINE v3.0 — [v16.2.1 UNIFIED DOCTRINE]
 * ===============================================================
 * Unified source of truth for leverage calculation.
 * Combines:
 * 1. Volatility Regime (ATR-based)
 * 2. Position Size Scaling (Omega Doctrine)
 * 3. Absolute Volatility Protection (Memecoin Shield)
 * 
 * [LEY 6] Mitigación Data Bleed: Pure math, no Redis.
 * 
 * @author Chief Quant Architect
 * @date 2026-05-08
 */

/**
 * Calculates unified dynamic leverage using ATR-based inverse formula.
 * 
 * Leverage = MIN(20, MAX(3, BASE_CONST / ATR%))
 * BASE_CONST = 30 means:
 *   - ATR% = 1.5% → 20x (low vol)
 *   - ATR% = 3.0% → 10x (medium)
 *   - ATR% = 10%  → 3x  (high vol)
 * 
 * Each trade risks ~$150 at $400 equity: $400 × 0.08 / (ATR_factor) × 0.5 / (1/lev) ≈ constant
 * 
 * @param {Object} params
 * @param {number} params.currentATR - Current ATR
 * @param {number} params.avgATR14 - Baseline ATR (unused in inverse formula, kept for API compat)
 * @param {number} params.currentPrice - Market price
 * @param {number} params.positionSizeUSD - Intended position size
 * @param {number} params.effectiveCapital - Available capital
 * @returns {number} Dynamic leverage multiplier (3-20, capped by MAX_LEVERAGE)
 */
function calculateUnifiedLeverage({ currentATR, avgATR14, currentPrice, positionSizeUSD, effectiveCapital }) {
  const maxCap = parseInt(process.env.MAX_LEVERAGE) || 10;
  const BASE_CONST = 30;

  let leverage = maxCap;

  // ATR Inverse Leverage: higher volatility = lower leverage
  if (currentATR > 0 && currentPrice > 0) {
    const atrPercent = (currentATR / currentPrice) * 100;
    leverage = Math.max(3, Math.min(20, Math.round(BASE_CONST / Math.max(atrPercent, 0.1))));
  }

  // Cap at MAX_LEVERAGE from env
  leverage = Math.min(leverage, maxCap);

  // Absolute Volatility Protection (safety override for memecoins)
  if (currentATR > 0 && currentPrice > 0) {
    const absVol = (currentATR / currentPrice) * 100;
    if (absVol > 8.0) leverage = Math.min(leverage, 2);
    else if (absVol > 5.0) leverage = Math.min(leverage, 3);
  }

  return Math.floor(leverage);
}

// Keep legacy for backward compatibility
function calculateDynamicLeverage(currentATR, avgATR14, currentPrice = 0) {
  return calculateUnifiedLeverage({ currentATR, avgATR14, currentPrice });
}

export { calculateUnifiedLeverage, calculateDynamicLeverage };
