/**
 * ETHERAI LEVERAGE REGIME ENGINE v1.0 — [v10.15 OMEGA-ALPHA]
 * =============================================================
 * Dynamic leverage calculation based on ATR volatility regimes.
 * Replaces static leverage with regime-adaptive multiplier.
 * 
 * [LEY 6] Mitigación Data Bleed:
 * - Pure math — no mode-dependent Redis keys read or written
 * - No Redis sets modified — no Ghost Trade risk
 * - Single pure function export, no side effects
 * 
 * @author EtherAI Lead AI Architect
 * @date 2026-05-02
 */

/**
 * Calculates dynamic leverage based on current volatility vs 14-period average ATR.
 * 
 * Regime thresholds:
 *   - Low/Medium vol (currentATR <= 1.8 * avgATR14) → 10x
 *   - Elevated vol  (currentATR > 1.8 * avgATR14)  → 6x
 *   - Extreme vol   (currentATR > 2.5 * avgATR14)  → 3x
 * 
 * @param {number} currentATR - Current ATR value for the symbol
 * @param {number} avgATR14 - 14-period average ATR (baseline)
 * @returns {number} Dynamic leverage multiplier (3, 6, or 10)
 */
function calculateDynamicLeverage(currentATR, avgATR14) {
  if (!currentATR || currentATR <= 0 || !avgATR14 || avgATR14 <= 0) {
    return 10; // No ATR data → default to max leverage (conservative)
  }

  const atrRatio = currentATR / avgATR14;

  if (atrRatio > 2.5) {
    return 3; // Extreme volatility — reduce to minimum
  }

  if (atrRatio > 1.8) {
    return 6; // Elevated volatility — moderate reduction
  }

  return 10; // Low/medium volatility — full leverage
}

export { calculateDynamicLeverage };
