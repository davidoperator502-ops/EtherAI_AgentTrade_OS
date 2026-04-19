import WebSocket from 'ws';

const BINANCE_DEPTH_WS = process.env.BINANCE_FUTURES_WS || 'wss://fstream.binance.com/stream';
const UPDATE_INTERVAL = parseInt(process.env.ORDERBOOK_UPDATE_MS) || 100;

export class LocalOrderBook {
    constructor(symbol, levels = 20) {
        this.symbol = symbol.toUpperCase();
        this.levels = levels;
        this.bids = new Map();
        this.asks = new Map();
        this.lastUpdateId = 0;
        this.lastUpdate = 0;
        this.isSnapshot = false;
        
        this.spread = 0;
        this.spreadPercent = 0;
        this.midPrice = 0;
        
        this.bidVolume = 0;
        this.askVolume = 0;
        this.imbalance = 0;
        
        this.priceLevels = {
            bids: [],
            asks: []
        };
    }

    updateFromSnapshot(data) {
        if (!data.bids || !data.asks) return;
        
        this.bids.clear();
        this.asks.clear();
        
        data.bids.slice(0, this.levels).forEach(([price, qty]) => {
            const p = parseFloat(price);
            const q = parseFloat(qty);
            if (q > 0) this.bids.set(p, q);
        });
        
        data.asks.slice(0, this.levels).forEach(([price, qty]) => {
            const p = parseFloat(price);
            const q = parseFloat(qty);
            if (q > 0) this.asks.set(p, q);
        });
        
        this.lastUpdateId = data.lastUpdateId;
        this.lastUpdate = Date.now();
        this.isSnapshot = true;
        
        this.calculateMetrics();
    }

    updateFromDepth(data) {
        if (!data.bids || !data.asks) return;
        
        if (data.lastUpdateId <= this.lastUpdateId && !this.isSnapshot) {
            return;
        }
        
        this.isSnapshot = false;
        
        data.bids.forEach(([price, qty]) => {
            const p = parseFloat(price);
            const q = parseFloat(qty);
            if (q === 0) this.bids.delete(p);
            else this.bids.set(p, q);
        });
        
        data.asks.forEach(([price, qty]) => {
            const p = parseFloat(price);
            const q = parseFloat(qty);
            if (q === 0) this.asks.delete(p);
            else this.asks.set(p, q);
        });
        
        this.lastUpdateId = data.lastUpdateId;
        this.lastUpdate = Date.now();
        
        this.calculateMetrics();
    }

    calculateMetrics() {
        const sortedBids = [...this.bids.keys()].sort((a, b) => b - a);
        const sortedAsks = [...this.asks.keys()].sort((a, b) => a - b);
        
        const bestBid = sortedBids[0] || 0;
        const bestAsk = sortedAsks[0] || 0;
        
        this.spread = bestAsk > bestBid ? bestAsk - bestBid : 0;
        this.midPrice = (bestBid + bestAsk) / 2;
        this.spreadPercent = this.midPrice > 0 ? (this.spread / this.midPrice) * 100 : 0;
        
        this.bidVolume = sortedBids.slice(0, this.levels).reduce((sum, p) => sum + (this.bids.get(p) || 0), 0);
        this.askVolume = sortedAsks.slice(0, this.levels).reduce((sum, p) => sum + (this.asks.get(p) || 0), 0);
        
        const totalVol = this.bidVolume + this.askVolume;
        this.imbalance = totalVol > 0 ? (this.bidVolume - this.askVolume) / totalVol : 0;
        
        this.priceLevels = {
            bids: sortedBids.slice(0, this.levels).map(p => ({
                price: p,
                quantity: this.bids.get(p) || 0,
                total: 0
            })),
            asks: sortedAsks.slice(0, this.levels).map(p => ({
                price: p,
                quantity: this.asks.get(p) || 0,
                total: 0
            }))
        };
        
        let cumulative = 0;
        this.priceLevels.bids.forEach(level => {
            cumulative += level.quantity;
            level.total = cumulative;
        });
        
        cumulative = 0;
        this.priceLevels.asks.forEach(level => {
            cumulative += level.quantity;
            level.total = cumulative;
        });
    }

    getMetrics() {
        return {
            symbol: this.symbol,
            spread: this.spread,
            spreadPercent: this.spreadPercent,
            midPrice: this.midPrice,
            bidVolume: this.bidVolume,
            askVolume: this.askVolume,
            imbalance: this.imbalance,
            bidDepth: this.priceLevels.bids.length,
            askDepth: this.priceLevels.asks.length,
            lastUpdate: this.lastUpdate,
            lastUpdateId: this.lastUpdateId
        };
    }

    getTopLevels(count = 5) {
        return {
            bids: this.priceLevels.bids.slice(0, count),
            asks: this.priceLevels.asks.slice(0, count)
        };
    }

    getVolumeAtPrice(price, side) {
        const levels = side === 'buy' ? this.priceLevels.bids : this.priceLevels.asks;
        return levels.find(l => l.price === price)?.quantity || 0;
    }

    getCumulativeVolume(side, priceLimit) {
        const levels = side === 'buy' ? this.priceLevels.bids : this.priceLevels.asks;
        return levels
            .filter(l => side === 'buy' ? l.price >= priceLimit : l.price <= priceLimit)
            .reduce((sum, l) => sum + l.quantity, 0);
    }
}

export class OrderBookManager {
    constructor(symbols, onUpdate) {
        this.symbols = symbols.map(s => s.toUpperCase().replace('/', ''));
        this.orderBooks = new Map();
        this.ws = null;
        this.onUpdate = onUpdate;
        this.reconnectTimeout = null;
        this.isConnected = false;
        
        this.symbols.forEach(s => {
            this.orderBooks.set(s, new LocalOrderBook(s));
        });
    }

    connect() {
        const streams = this.symbols.map(s => `${s.toLowerCase()}@depth20@100ms`).join('/');
        const url = `${BINANCE_DEPTH_WS}?streams=${streams}`;
        
        console.log('[ORDERBOOK] 🔌 Conectando a:', url.substring(0, 80) + '...');
        
        this.ws = new WebSocket(url);
        
        this.ws.on('open', () => {
            console.log('[ORDERBOOK] ✅ Conectado a depth stream');
            this.isConnected = true;
        });
        
        this.ws.on('message', (data) => {
            try {
                const message = JSON.parse(data.toString());
                const streamData = message.data;
                
                if (!streamData || !streamData.s) return;
                
                const symbol = streamData.s;
                const orderBook = this.orderBooks.get(symbol);
                
                if (!orderBook) return;
                
                if (streamData.lastUpdateId === 0) {
                    orderBook.updateFromSnapshot({
                        bids: streamData.b,
                        asks: streamData.a,
                        lastUpdateId: streamData.lastUpdateId
                    });
                } else {
                    orderBook.updateFromDepth({
                        bids: streamData.b,
                        asks: streamData.a,
                        lastUpdateId: streamData.lastUpdateId
                    });
                }
                
                if (this.onUpdate) {
                    this.onUpdate(symbol, orderBook);
                }
                
            } catch (err) {
                console.error('[ORDERBOOK] Error:', err.message);
            }
        });
        
        this.ws.on('error', (err) => {
            console.error('[ORDERBOOK] WS Error:', err.message);
            this.isConnected = false;
        });
        
        this.ws.on('close', () => {
            console.log('[ORDERBOOK] ⚠️ Conexión cerrada, reconectando...');
            this.isConnected = false;
            this.reconnectTimeout = setTimeout(() => this.connect(), 5000);
        });
    }

    disconnect() {
        if (this.reconnectTimeout) {
            clearTimeout(this.reconnectTimeout);
        }
        if (this.ws) {
            this.ws.close();
        }
    }

    getOrderBook(symbol) {
        return this.orderBooks.get(symbol.toUpperCase().replace('/', ''));
    }

    getAllMetrics() {
        const metrics = {};
        this.orderBooks.forEach((ob, symbol) => {
            metrics[symbol] = ob.getMetrics();
        });
        return metrics;
    }
}

export function createOrderBookManager(symbols, onUpdate) {
    return new OrderBookManager(symbols, onUpdate);
}
