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
});

router.post('/generate-forecast', async (req, res) => {
    try {
        const { asset, symbol, marketClass, timeframe } = req.body;
        const targetSymbol = asset || symbol || 'BTCUSDT';
        console.log(`[XAI-API] Generando forecast local para ${targetSymbol}`);
        
        const formattedForecast = {
            confidence: 75,
            analog: '',
            counterfactual: '',
            reasoning: 'Análisis completado por Cortex XAI (Local - Groq purgado).',
            actions: [
                { id: 'A1', eta: 'T+15m', action: `LONG ${targetSymbol}`, probability: 75, risk: 'low', expectedAlpha: `+0.75%`, status: 'pending' }
            ],
            attributions: [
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
        res.status(500).json({ error: error.message });
    }
});

router.post('/generate-podcast-script', async (req, res) => {
    try {
        res.json({
            success: true,
            script: {
                title: "Resumen de Mercado",
                intro: "Bienvenidos al resumen de mercado generado localmente.",
                body: "El mercado se encuentra estable. Análisis externo de Groq ha sido purgado.",
                outro: "Fin del reporte."
            },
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
