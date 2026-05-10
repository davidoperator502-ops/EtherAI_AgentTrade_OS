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
 * Calculates unified dynamic leverage.
 * 
 * @param {Object} params
 * @param {number} params.currentATR - Current ATR
 * @param {number} params.avgATR14 - Baseline ATR
 * @param {number} params.currentPrice - Market price
 * @param {number} params.positionSizeUSD - Intended position size
 * @param {number} params.effectiveCapital - Available capital
 * @returns {number} Dynamic leverage multiplier (2, 3, 4, 6, 8, or 10)
 */
function calculateUnifiedLeverage({ currentATR, avgATR14, currentPrice, positionSizeUSD, effectiveCapital }) {
  const maxCap = parseInt(process.env.MAX_LEVERAGE) || 10;
  
  // 1. BASE: Size-based scaling (Omega Doctrine v13.0)
  // formula: floor(positionSize / capital * 2) + 3
  let leverage = maxCap;
  if (positionSizeUSD && effectiveCapital > 0) {
     leverage = Math.max(3, Math.min(maxCap, Math.floor(positionSizeUSD / effectiveCapital * 2) + 3));
  }

  // 2. VOLATILITY PROTECTION (Neuro-Leverage v16.2)
  if (currentATR > 0 && avgATR14 > 0) {
    const atrRatio = currentATR / avgATR14;
    const absVol = currentPrice > 0 ? (currentATR / currentPrice) * 100 : 0;

    // Hyper Volatility (Memecoin crash protection)
    if (absVol > 8.0) leverage = Math.min(leverage, 2);
    // Extreme Volatility
    else if (atrRatio > 2.5 || absVol > 5.0) leverage = Math.min(leverage, 3);
    // Elevated Volatility
    else if (atrRatio > 1.8 || absVol > 2.5) leverage = Math.min(leverage, 6);
  }

  return Math.floor(leverage);
}

// Keep legacy for backward compatibility
function calculateDynamicLeverage(currentATR, avgATR14, currentPrice = 0) {
  return calculateUnifiedLeverage({ currentATR, avgATR14, currentPrice });
}

export { calculateUnifiedLeverage, calculateDynamicLeverage };
