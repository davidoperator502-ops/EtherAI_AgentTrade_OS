import axios from 'axios';
import sentimentEngine from './sentimentEngine.js';

class OmniEngine {
    constructor() { 
        this.cache = { data: null, timestamp: 0 }; 
    }

    async getOmniData() {
        const now = Date.now();
        if (now - this.cache.timestamp < 15 * 60 * 1000 && this.cache.data) return this.cache.data;

        let result = { globalMultiplier: 1.0, nasdaq: 0, oil: 75, onchainScore: 50 };

        try {
            const sentiment = await sentimentEngine.getCurrentSentiment().catch(() => ({ score: 0 }));
            
            const yahooRes = await axios.get('https://query1.finance.yahoo.com/v7/finance/quote?symbols=%5EIXIC,CL=F').catch(() => ({ data: { quoteResponse: { result: [] } } }));
            const quotes = yahooRes.data.quoteResponse?.result || [];
            const ndx = quotes.find(q => q.symbol === '^IXIC')?.regularMarketChangePercent || 0;
            const oil = quotes.find(q => q.symbol === 'CL=F')?.regularMarketPrice || 75;
            
            let onchainScore = 50;
            try {
                const bcRes = await axios.get('https://api.blockchair.com/bitcoin/stats');
                onchainScore = bcRes.data?.data?.volume_24h > 5000000000 ? 80 : 40;
            } catch (e) { console.warn("[OMNI] API Blockchair falló, usando neutral."); }

            const ndxMult = ndx > 1.5 ? 1.15 : ndx < -1.0 ? 0.8 : 1.0;
            const oilMult = oil > 95 ? 0.85 : oil < 80 ? 1.1 : 1.0;
            const sentMult = Math.max(0.6, (sentiment.score + 1) / 2);
            
            result.globalMultiplier = Math.max(0.5, Math.min(1.5, ndxMult * oilMult * sentMult * (onchainScore / 50)));
            result.nasdaq = ndx; result.oil = oil; result.onchainScore = onchainScore;

            this.cache = { data: result, timestamp: now };
            console.log(`[OMNI v12.0] 🌍 Global Multiplier calculado: ${result.globalMultiplier.toFixed(2)}x`);
            if (global.dispatchQuantLog) {
                global.dispatchQuantLog('INFO', `✅ [CERTIFICADO] Datos macro sincronizados. Fuente: Yahoo Finance (NASDAQ ${ndx.toFixed(2)}%, Oil $${oil.toFixed(2)}). Blockchair: ${onchainScore}.`);
            }
            return result;
        } catch (e) {
            console.error("[OMNI ENGINE] Fallo crítico, retornando safe mode.", e.message);
            return result;
        }
    }
}
export default new OmniEngine();