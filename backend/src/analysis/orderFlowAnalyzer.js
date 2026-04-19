import { LocalOrderBook } from '../utils/orderBook.js';

export class OrderFlowAnalyzer {
    constructor(config = {}) {
        this.config = {
            minSpreadPercent: config.minSpreadPercent || 0.01,
            maxImbalance: config.maxImbalance || 0.3,
            minVolumeRatio: config.minVolumeRatio || 1.5,
            ...config
        };
        
        this.history = new Map();
        this.signals = [];
    }

    analyze(orderBook) {
        const metrics = orderBook.getMetrics();
        const signals = [];
        
        if (metrics.spreadPercent < this.config.minSpreadPercent) {
            signals.push({
                type: 'TIGHT_SPREAD',
                severity: 'low',
                message: `Spread muy bajo: ${metrics.spreadPercent.toFixed(4)}%`,
                data: metrics
            });
        }
        
        if (Math.abs(metrics.imbalance) > this.config.maxImbalance) {
            const direction = metrics.imbalance > 0 ? 'BUY' : 'SELL';
            signals.push({
                type: 'ORDER_IMBALANCE',
                severity: 'medium',
                message: `Desequilibrio detectado: ${direction} (${(metrics.imbalance * 100).toFixed(1)}%)`,
                data: metrics
            });
        }
        
        const bidAskRatio = metrics.askVolume > 0 ? metrics.bidVolume / metrics.askVolume : 1;
        if (bidAskRatio > this.config.minVolumeRatio || bidAskRatio < 1 / this.config.minVolumeRatio) {
            signals.push({
                type: 'VOLUME_IMBALANCE',
                severity: 'medium',
                message: `Volumen asimétrico: ratio ${bidAskRatio.toFixed(2)}`,
                data: metrics
            });
        }
        
        this.history.set(orderBook.symbol, {
            timestamp: Date.now(),
            metrics,
            signals
        });
        
        if (signals.length > 0) {
            this.signals.push({
                symbol: orderBook.symbol,
                timestamp: Date.now(),
                signals
            });
        }
        
        return signals;
    }

    getRecentSignals(count = 10) {
        return this.signals.slice(-count);
    }

    clearHistory() {
        this.history.clear();
        this.signals = [];
    }

    getHistoricalMetrics(symbol) {
        return this.history.get(symbol);
    }
}

export class MarketDepthAnalyzer {
    constructor(orderBook) {
        this.ob = orderBook;
    }

    analyzeLiquidity(side, levels = 10) {
        const priceLevels = side === 'buy' 
            ? this.ob.priceLevels.bids.slice(0, levels)
            : this.ob.priceLevels.asks.slice(0, levels);
        
        if (!priceLevels || priceLevels.length === 0) {
            return { totalVolume: 0, weightedPrice: 0, liquidityScore: 0 };
        }
        
        const totalVolume = priceLevels.reduce((sum, l) => sum + l.quantity, 0);
        
        let weightedSum = 0;
        priceLevels.forEach(l => {
            weightedSum += l.price * l.quantity;
        });
        
        const weightedPrice = totalVolume > 0 ? weightedSum / totalVolume : 0;
        
        const volumeScores = priceLevels.map((l, i) => l.quantity / (i + 1));
        const liquidityScore = volumeScores.reduce((a, b) => a + b, 0);
        
        return { totalVolume, weightedPrice, liquidityScore };
    }

    getLiquidityZones(side, price, distancePercent = 1) {
        const levels = side === 'buy'
            ? this.ob.priceLevels.bids.filter(l => l.price < price * (1 - distancePercent / 100))
            : this.ob.priceLevels.asks.filter(l => l.price > price * (1 + distancePercent / 100));
        
        const totalVolume = levels.reduce((sum, l) => sum + l.quantity, 0);
        
        return {
            side,
            levels: levels.length,
            totalVolume,
            avgPrice: totalVolume > 0 
                ? levels.reduce((s, l) => s + l.price * l.quantity, 0) / totalVolume 
                : 0
        };
    }
}

export function createFlowAnalyzer(config) {
    return new OrderFlowAnalyzer(config);
}
