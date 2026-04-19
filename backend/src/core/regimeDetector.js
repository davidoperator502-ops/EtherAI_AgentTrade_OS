export class QuantMath {
    static calculateEMA(data, period, key = 'close') {
        if (!data || data.length < period) return null;
        
        const prices = key === 'close' ? data.map(d => d[4]) : data.map(d => d[key]);
        
        const k = 2 / (period + 1);
        let ema = prices.slice(0, period).reduce((sum, val) => sum + val, 0) / period;
        
        for (let i = period; i < prices.length; i++) {
            ema = (prices[i] - ema) * k + ema;
        }
        
        return ema;
    }

    static calculateATR(data, period) {
        if (!data || data.length < period + 1) return 0;
        
        const trs = [];
        for (let i = 1; i < data.length; i++) {
            const high = data[i][2];
            const low = data[i][3];
            const prevClose = data[i - 1][4];
            
            const tr = Math.max(
                high - low,
                Math.abs(high - prevClose),
                Math.abs(low - prevClose)
            );
            trs.push(tr);
        }
        
        let atr = trs.slice(0, period).reduce((sum, val) => sum + val, 0) / period;
        
        for (let i = period; i < trs.length; i++) {
            atr = (atr * (period - 1) + trs[i]) / period;
        }
        
        return atr;
    }

    static calculateTrendStrength(data, period) {
        if (!data || data.length < period * 2) return 20;
        
        const recentClose = data[data.length - 1][4];
        const oldClose = data[data.length - period][4];
        
        const roc = Math.abs((recentClose - oldClose) / oldClose) * 100;
        return Math.min(100, roc * 5);
    }
}

export class RegimeDetector {
    static getRegime(price, klines_1D) {
        if (!klines_1D || klines_1D.length < 200) {
            return { allowed: false, regime: "INSUFFICIENT_DATA", reason: "Se requieren al menos 200 velas" };
        }
        
        const ema200 = QuantMath.calculateEMA(klines_1D, 200);
        const atr14 = QuantMath.calculateATR(klines_1D, 14);
        const adxSim = QuantMath.calculateTrendStrength(klines_1D, 14);
        
        if (!ema200) {
            return { allowed: false, regime: "CALC_ERROR", reason: "Error en cálculo EMA" };
        }
        
        const trend = price > ema200 ? "BULL" : "BEAR";
        const strength = adxSim > 25 ? "TRENDING" : "LATERAL";
        const volatilityFactor = Math.max(0.5, Math.min(2.0, (atr14 / price) * 100));
        
        if (strength === "LATERAL") {
            // V224.0: Override агрессивный - permitir trading en mercados laterales
            return {
                regime: "LATERAL",
                allowed: true, // OVERRIDE: Permitir operaciones en rango
                sizeMultiplier: 0.5,
                reason: "Mercado lateral - operando con señal RSI"
            };
        }
        
        return {
            regime: trend,
            allowed: true,
            sizeMultiplier: volatilityFactor,
            directionFilter: trend === "BULL" ? "LONG_ONLY" : "SHORT_ONLY",
            metrics: {
                ema200: parseFloat(ema200.toFixed(2)),
                atr14: parseFloat(atr14.toFixed(2)),
                trendStrength: parseFloat(adxSim.toFixed(2))
            }
        };
    }
}

export default { QuantMath, RegimeDetector };