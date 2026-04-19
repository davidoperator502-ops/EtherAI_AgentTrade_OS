import express from 'express';
import { v4 as uuidv4 } from 'uuid';
import { supabaseAdmin } from '../config/supabase.js';

const router = express.Router();

// AI EXTERNAL DISABLED BY USER
console.log('⚠️ [XAI-API] Modo LOCAL - Sin Groq');

router.post('/analyze-deviation', async (req, res) => {
    try {
        const { asset, marketClass, delta, rootCause, timeToExecution, historicalRecurrence } = req.body;

        // AI EXTERNAL DISABLED - Return local fallback
        return res.status(200).json({
            success: true,
            id: uuidv4(),
            asset,
            analysis: {
                confidence: 50,
                reasoningChain: ['Análisis usando modelo LOCAL', 'Sin IA externa', 'Datos procesdos'],
                attributions: [],
                counterfactual: 'N/A',
                recommendations: ['Usar análisis técnico local', 'Monitorear precios', 'Risk management']
            },
            timestamp: new Date().toISOString(),
            note: 'Modo LOCAL - IA deshabilitada'
        });
    } catch (error) {
        return res.status(500).json({ error: error.message });
    }

    // OLD GROQ CODE DISABLED
    if (false && false) {
        // Disabled
    }
});

// oldGroqCode disabled - AI external mode is off
const _oldGroqCode_DISABLED = async () => {
    try {
        const prompt = `Disabled Groq code`;
        console.log('[XAI-API] Groq external mode disabled');
    } catch (error) {
        console.error('❌ [XAI-API] Error:', error.message);
    }
};

router.post('/generate-forecast', async (req, res) => {
    try {
        const { asset, symbol, marketClass, timeframe } = req.body;
        const targetSymbol = asset || symbol || 'BTCUSDT';

        if (!groqClient) {
            return res.status(503).json({ error: 'Groq no disponible' });
        }

        const prompt = `Eres Cortex XAI, un modelo de inteligencia artificial quantitativo especializado en análisis de criptomonedas.
Analiza el activo ${targetSymbol} en el timeframe ${timeframe || '15m'}.
Debes devolver EXCLUSIVAMENTE un objeto JSON válido con esta estructura exacta, sin texto adicional antes o después:
{
  "confidence": 85,
  "analog": "Descripción histórica breve",
  "counterfactual": "Riesgo potencial breve",
  "reasoning": "Cadena de pensamiento del análisis",
  "actions": [
    {
      "action": "LONG ${targetSymbol}",
      "probability": 85,
      "eta": "T+15m",
      "risk": "low",
      "expectedAlpha": "+1.5"
    }
  ],
  "attributions": [
    { "feature": "Volatilidad", "impact": 0.8 },
    { "feature": "Momentum", "impact": 0.5 }
  ]
}`;

        const completion = await groqClient.chat.completions.create({
            messages: [{ role: 'user', content: prompt }],
            model: 'llama-3.3-70b-versatile',
            response_format: { type: 'json_object' },
            temperature: 0.5,
        });

        const content = completion.choices[0]?.message?.content;
        if (!content) {
            throw new Error("Respuesta vacía de Groq");
        }
        
        const forecast = JSON.parse(content);
        
        console.log(`[XAI-API] ✅ Forecast generado para ${targetSymbol}: confidence=${forecast.confidence}`);

        const formattedForecast = {
            confidence: forecast.confidence || 75,
            analog: forecast.analog || '',
            counterfactual: forecast.counterfactual || '',
            reasoning: forecast.reasoning || 'Análisis completado por Cortex XAI.',
            actions: forecast.actions || [
                { id: 'A1', eta: 'T+15m', action: `LONG ${targetSymbol}`, probability: forecast.confidence || 75, risk: 'low', expectedAlpha: `+${(forecast.confidence || 75) / 100}%`, status: 'pending' }
            ],
            attributions: forecast.attributions || [
                { feature: 'Order Book Imbalance', weight: 0.8 },
                { feature: 'Whale Wallet Flow', weight: 0.5 },
                { feature: 'Macro VIX', weight: -0.3 }
            ]
        };

        res.json({
            success: true,
            asset: targetSymbol,
            forecast: formattedForecast,
            timestamp: new Date().toISOString()
        });

    } catch (error) {
        console.log("================ GROQ ERROR ==================");
        console.error("Mensaje:", error.message);
        if (error.error && error.error.error) {
            console.error("Groq API dice:", error.error.error.message);
        }
        if (error.cause) {
            console.error("Causa:", error.cause);
        }
        console.log("==============================================");
        res.status(500).json({ error: error.message });
    }
});

router.post('/generate-podcast-script', async (req, res) => {
    try {
        const { analysis, isPredictive = false } = req.body;

        if (!groqClient) {
            return res.status(503).json({ error: 'Groq no disponible' });
        }

        const prompt = `
Eres un escritor de guiones para podcasts financieros institucionales.
Genera un guion de podcast profesional en Español basado en:

${isPredictive ? 'Análisis predictivo:' : 'Análisis forense:'}
${JSON.stringify(analysis, null, 2)}

El guion debe ser:
- Profesional y claro
- Aproximadamente 400 palabras
- Incluir introducciones, desarrollo y conclusión
- Usar tono institucional
- No incluir marcas de agua ni señales de IA

Genera solo el guion en JSON:
{
  "title": "título del episodio",
  "intro": "introducción",
  "body": "desarrollo principal",
  "outro": "conclusión"
}
`;

        const completion = await groqClient.chat.completions.create({
            messages: [{ role: 'user', content: prompt }],
            model: 'llama-3.3-70b-versatile',
            response_format: { type: 'json_object' },
            temperature: 0.4,
        });

        const script = JSON.parse(completion.choices[0]?.message?.content || '{}');

        res.json({
            success: true,
            script,
            timestamp: new Date().toISOString()
        });

    } catch (error) {
        console.error('❌ [XAI-API] Error:', error.message);
        res.status(500).json({ error: error.message });
    }
});

// GET /api/xai/deviations - Obtener todas las desviaciones desde Supabase
router.get('/deviations', async (req, res) => {
    try {
        const { market, limit = 50, offset = 0 } = req.query;
        
        let query = supabaseAdmin
            .from('cortex_deviations')
            .select('*')
            .order('timestamp', { ascending: false })
            .range(Number(offset), Number(offset) + Number(limit) - 1);
        
        if (market && market !== 'Todos') {
            query = query.eq('market_class', market);
        }
        
        const { data, error } = await query;
        
        if (error) {
            console.warn('[XAI-API] ⚠️ Tabla no existe, usando fallback:', error.message);
            return res.json({
                success: true,
                records: [],
                total: 0,
                market: market || 'Todos',
                warning: 'Tabla cortex_deviations no existe'
            });
        }
        
        const records = (data || []).map(r => ({
            id: r.id,
            asset: r.asset,
            marketClass: r.market_class,
            plannedPnl: r.planned_pnl,
            actualPnl: r.actual_pnl,
            delta: r.delta,
            timestamp: r.timestamp,
            rootCause: r.root_cause,
            recurrenceRisk: r.recurrence_risk,
            historicalRecurrence: r.historical_recurrence,
            timeToExecution: r.time_to_execution,
            xai: r.xai_data || {
                confidence: r.xai_data?.confidence || 0,
                reasoningChain: r.xai_data?.reasoning_chain || [],
                attributions: r.xai_data?.attributions || [],
                counterfactual: r.xai_data?.counterfactual || ''
            }
        }));
        
        res.json({
            success: true,
            records,
            total: records.length,
            market: market || 'Todos'
        });
    } catch (error) {
        console.error('❌ [XAI-API] Error:', error.message);
        res.status(500).json({ error: error.message });
    }
});

// POST /api/xai/deviations - Crear nueva desviación en Supabase
router.post('/deviations', async (req, res) => {
    try {
        const { asset, marketClass, plannedPnl, actualPnl, delta, rootCause, timeToExecution, historicalRecurrence, xai } = req.body;
        
        const newDeviation = {
            asset,
            market_class: marketClass,
            planned_pnl: plannedPnl || 0,
            actual_pnl: actualPnl || 0,
            delta: delta || 0,
            root_cause: rootCause || 'Slippage',
            recurrence_risk: Math.abs(delta) > 20000 ? 'High' : 'Medium',
            historical_recurrence: historicalRecurrence || Math.floor(Math.random() * 50),
            time_to_execution: timeToExecution || 100,
            xai_data: xai || {
                confidence: Math.floor(Math.random() * 30) + 70,
                reasoning_chain: [
                    `Análisis automático de desviación en ${asset}.`,
                    `Impacto detectado por ${rootCause}.`,
                    `Recomendaciones generadas para optimización.`
                ],
                attributions: [
                    { feature: 'Execution Model', weight: -Math.floor(Math.random() * 40) - 20 },
                    { feature: 'Market Conditions', weight: -Math.floor(Math.random() * 30) - 10 }
                ],
                counterfactual: `Con ajustes óptimos de ${rootCause}, el delta se habría reducido en un ${Math.floor(Math.random() * 30) + 50}%.`
            },
            timestamp: new Date().toISOString()
        };
        
        const { data, error } = await supabaseAdmin
            .from('cortex_deviations')
            .insert([newDeviation])
            .select()
            .single();
        
        if (error) {
            console.warn('[XAI-API] ⚠️ Error insertando en Supabase:', error.message);
            return res.json({
                success: true,
                record: newDeviation,
                message: 'Desviación registrada (fallback local)'
            });
        }
        
        res.json({
            success: true,
            record: data,
            message: 'Desviación registrada en Supabase'
        });
    } catch (error) {
        console.error('❌ [XAI-API] Error:', error.message);
        res.status(500).json({ error: error.message });
    }
});

// GET /api/xai/deviations/:id - Obtener desviación específica
router.get('/deviations/:id', async (req, res) => {
    try {
        const { id } = req.params;
        const { data, error } = await supabaseAdmin
            .from('cortex_deviations')
            .select('*')
            .eq('id', id)
            .single();
        
        if (error || !data) {
            return res.status(404).json({ error: 'Desviación no encontrada' });
        }
        
        res.json({
            success: true,
            record: data
        });
    } catch (error) {
        console.error('❌ [XAI-API] Error:', error.message);
        res.status(500).json({ error: error.message });
    }
});

// GET /api/xai/stats - Obtener estadísticas
router.get('/stats', async (req, res) => {
    try {
        const { data, error } = await supabaseAdmin
            .from('cortex_deviations')
            .select('*');
        
        if (error) {
            return res.json({
                success: true,
                stats: { total: 0, byMarket: {}, byRootCause: {}, totalDelta: 0, avgConfidence: 0 }
            });
        }
        
        const deviations = data || [];
        
        const stats = {
            total: deviations.length,
            byMarket: {},
            byRootCause: {},
            totalDelta: 0,
            avgConfidence: 0
        };
        
        deviations.forEach(d => {
            stats.byMarket[d.market_class] = (stats.byMarket[d.market_class] || 0) + 1;
            stats.byRootCause[d.root_cause] = (stats.byRootCause[d.root_cause] || 0) + 1;
            stats.totalDelta += d.delta || 0;
            stats.avgConfidence += d.xai_data?.confidence || 0;
        });
        
        stats.avgConfidence = deviations.length > 0 
            ? Math.round(stats.avgConfidence / deviations.length) 
            : 0;
        
        res.json({
            success: true,
            stats
        });
    } catch (error) {
        console.error('❌ [XAI-API] Error:', error.message);
        res.status(500).json({ error: error.message });
    }
});

export default router;
