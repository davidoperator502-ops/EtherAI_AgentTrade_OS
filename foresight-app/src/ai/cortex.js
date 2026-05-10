export async function generateIntelligenceSitrep(historyData, portfolioData) {
  try {
    const data = (historyData || []).slice(-5);
    const lastClose = data.length > 0 ? data[data.length - 1]?.close || 0 : 0;
    const firstClose = data.length > 0 ? data[0]?.close || 0 : 0;
    const pctChange = firstClose > 0 ? ((lastClose - firstClose) / firstClose * 100).toFixed(2) : '0.00';

    const patternFound = parseFloat(pctChange) > 2 ? 'MOMENTO ALCISTA FUERTE' :
      parseFloat(pctChange) < -2 ? 'MOMENTO BAJISTA FUERTE' :
      'RANGO LATERAL';
    const sitrep = `SITREP TÁCTICO: ${patternFound} | Cambio: ${pctChange}% | Activos: ${portfolioData?.assets?.length || 0}`;
    return { sitrep, pattern: patternFound, success: true };
  } catch (error) {
    return {
      sitrep: "SITREP TÁCTICO: Error en análisis local.",
      pattern: "Error de análisis",
      success: false,
      fallback: true
    };
  }
}

export async function generateAdvancedRecommendation(historyData, portfolioData) {
  return generateIntelligenceSitrep(historyData, portfolioData);
}
