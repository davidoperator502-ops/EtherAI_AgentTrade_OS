import axios from 'axios';

class SentimentEngine {
    constructor() {
        this.cache = { score: 0, label: 'NEUTRAL', timestamp: 0 };
        this.localClassifier = null;
    }

    async initLocalModel() {
        console.log('[SENTIMENT v6.0] ⚠️ Modo API-only (sin BERT local)');
    }

    async getCurrentSentiment() {
        const now = Date.now();
        if (now - this.cache.timestamp < 5 * 60 * 1000) {
            return this.cache;
        }
        
        const apis = [
            { url: 'https://api.alternative.me/f Fear-and-Greed/', transform: (d) => ({ score: (d.data[0].value - 50) / 50, label: d.data[0].value > 50 ? 'Bullish' : 'Bearish' }) },
            { url: 'https://api.coincodex.com/api/coincodex/get_coin/BTC', transform: (d) => ({ score: (d.last_price_change_24h || 0) / 100, label: (d.last_price_change_24h || 0) > 0 ? 'Bullish' : 'Bearish' }) }
        ];
        
        for (const api of apis) {
            try {
                const res = await axios.get(api.url, { timeout: 5000 });
                if (res.data) {
                    const { score, label } = api.transform(res.data);
                    this.cache = { score: Math.max(-1, Math.min(1, score)), label, timestamp: now };
                    console.log(`[SENTIMENT v6.0] 📊 BTC Sentiment: ${label} (${score.toFixed(2)})`);
                    return this.cache;
                }
            } catch (e) { continue; }
        }
        
        const rsi = await this.getRSIBasedSentiment();
        this.cache = { score: rsi.score, label: rsi.label, timestamp: now };
        console.log(`[SENTIMENT v6.0] 📊 BTC Sentiment (RSI fallback): ${rsi.label} (${rsi.score.toFixed(2)})`);
        return this.cache;
    }
    
    async getRSIBasedSentiment() {
        try {
            const res = await axios.get('https://api.binance.com/api/v3/klines?symbol=BTCUSDT&interval=1h&limit=14', { timeout: 5000 });
            if (Array.isArray(res.data) && res.data.length >= 14) {
                let gains = 0, losses = 0;
                for (let i = 1; i < res.data.length; i++) {
                    const change = res.data[i][4] - res.data[i-1][4];
                    if (change > 0) gains += change;
                    else losses += Math.abs(change);
                }
                const rs = losses > 0 ? gains / losses : 100;
                const rsi = 100 - (100 / (1 + rs));
                const score = (rsi - 50) / 50;
                return { score, label: score > 0 ? 'Bullish' : 'Bearish' };
            }
        } catch (e) {}
        return { score: 0.1, label: 'NEUTRAL' };
    }
}

export default new SentimentEngine();
