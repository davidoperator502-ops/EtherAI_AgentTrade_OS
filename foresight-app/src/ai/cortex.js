import Groq from 'groq-sdk';

const groq = new Groq({
  apiKey: process.env.GROQ_API_KEY
});

export async function generateIntelligenceSitrep(historyData, portfolioData) {
  try {
    const compressedHistory = {
      prices: historyData.slice(-20).map(h => ({ t: h.time, p: h.close, v: h.volume })),
      mlConfidence: historyData[historyData.length - 1]?.indicators?.mlConfidence || 0.5
    };

    const rawAnalysis = await groq.chat.completions.create({
      messages: [
        { role: "system", content: "Eres un analista Quant ultra-rápido. Lee este JSON de precios y confianza ML. Devuelve UNA SOLA LÍNEA indicando el patrón técnico más crítico detectado. Cero saludos." },
        { role: "user", content: JSON.stringify(compressedHistory) }
      ],
      model: "llama-3.1-8b-instant",
      temperature: 0.2,
      max_tokens: 100
    });
    const patternFound = rawAnalysis.choices[0]?.message?.content || "Anomalía no detectada.";

    const finalSitrep = await groq.chat.completions.create({
      messages: [
        { role: "system", content: "Actúa como el Oráculo del sistema EtherAI AgentTrade OS. Redacta un Briefing Militar (SITREP) de máximo 3 líneas para el Comandante. Tono: Sobrio, letal, SRE-grade. Usa términos como 'Escuadrón Vanguardia', 'Anomalía Volumétrica'. NUNCA saludes, ve directo al reporte." },
        { role: "user", content: `Contexto Técnico: ${patternFound}\nEstado del Capital: ${JSON.stringify(portfolioData)}` }
      ],
      model: "llama-3.3-70b-versatile",
      temperature: 0.7,
      max_tokens: 150
    });
    
    global.latestAISitrep = "SITREP TÁCTICO: " + finalSitrep.choices[0]?.message?.content;
    global.dispatchQuantLog('SUCCESS', '⚡ [CORTEX] Doble Groq LPU análisis completado.');

    return {
      sitrep: global.latestAISitrep,
      pattern: patternFound,
      success: true
    };

  } catch (error) {
    global.dispatchQuantLog('ERROR', `⚠️ [CORTEX] Fallback: ${error.message}`);
    return {
      sitrep: "SITREP TÁCTICO: Anomalía crítica en el córtex. Ejecutando protocolo de respaldo.",
      pattern: "Error de análisis",
      success: false,
      fallback: true
    };
  }
}

export async function generateAdvancedRecommendation(historyData, portfolioData) {
  return generateIntelligenceSitrep(historyData, portfolioData);
}
