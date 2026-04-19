import mlPredictor from './mlPredictor.js';
import { RegimeDetector, QuantMath } from './regimeDetector.js';

class PredictiveAlertsPro {
    static async scanFuture(klines) {
        if (!mlPredictor.isReady || klines.length < 60) {
            return null;
        }

        try {
            const prediction = await mlPredictor.predictNextDirection(klines);
            const currentRegime = RegimeDetector.getRegime(klines[klines.length - 1][4], klines);

            const isStrongSignal = prediction.probability > 75;
            const isAligned = (prediction.side === 'LONG' && currentRegime.regime !== 'BEAR') ||
                (prediction.side === 'SHORT' && currentRegime.regime !== 'BULL');

            if (isStrongSignal && isAligned) {
                const atr14 = QuantMath.calculateATR(klines, 14);
                const price = klines[klines.length - 1][4];
                const volatilityFactor = atr14 > 0 ? (atr14 / price) * 100 : 0.5;
                const horizonMin = Math.floor(15 + (currentRegime.sizeMultiplier * 10) + (volatilityFactor * 5));

                const alertPayload = {
                    id: Date.now().toString(),
                    side: prediction.side,
                    confidence: prediction.probability,
                    horizon: Math.min(60, Math.max(15, horizonMin)),
                    regime: currentRegime.regime,
                    message: `ALERTA PREDICTIVA: Posible reversión ${prediction.side} en ~${horizonMin} minutos. Confianza LSTM: ${prediction.probability}%.`,
                    timestamp: Date.now(),
                    explanation: prediction.explanation
                };

                if (global.io) {
                    global.io.emit('precog_alert', alertPayload);
                }

                global.dispatchQuantLog('WARN', `[PRECOG] ${alertPayload.message}`);
                
                return alertPayload;
            }

            return null;
        } catch (error) {
            console.error('❌ [PRECOG] Error en scanFuture:', error.message);
            return null;
        }
    }

    static async getSystemMetrics() {
        const os = await import('os');
        
        const totalMem = os.totalmem();
        const freeMem = os.freemem();
        const usedMem = totalMem - freeMem;
        const memUsagePercent = (usedMem / totalMem) * 100;
        
        return {
            memory: {
                total: (totalMem / (1024 * 1024 * 1024)).toFixed(2),
                free: (freeMem / (1024 * 1024 * 1024)).toFixed(2),
                used: (usedMem / (1024 * 1024 * 1024)).toFixed(2),
                percent: memUsagePercent.toFixed(1)
            },
            cpu: os.loadavg()[0].toFixed(2),
            uptime: os.uptime(),
            timestamp: Date.now()
        };
    }
}

export default PredictiveAlertsPro;
