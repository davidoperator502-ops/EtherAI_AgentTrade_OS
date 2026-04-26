/**
 * ETHERAI AGENTTRADE OS V10.0 - PROP FIRM ORCHESTRATOR (TRADFI)
 * Motor paralelo e independiente para Mercados Tradicionales.
 * 
 * 15 ACTIVOS DE ÉLITE: Forex, Índices, Commodities.
 * BÓVEDA AISLADA: $100.00 USD.
 */
import { EventEmitter } from 'events';
import Redis from 'ioredis';

// ━━ BLINDAJE NODE.JS PARA SDK NATIVO BROWSER ━━
if (typeof window === 'undefined') {
    global.window = {
        setTimeout: setTimeout,
        clearTimeout: clearTimeout,
        WebSocket: null 
    };
}

let MetaApi;
try {
    const MetaApiPkg = await import('metaapi.cloud-sdk');
    MetaApi = MetaApiPkg.default || MetaApiPkg;
} catch (e) {
    // Silencio táctico: operaremos en MOCK mode si no hay SDK
}

class PropFirmEngine extends EventEmitter {
    constructor() {
        super();
        this.apiToken = process.env.META_API_TOKEN;
        this.accountId = process.env.MT5_ACCOUNT_ID;
        this.api = null;
        this.connection = null;
        this.initialized = false;

        // Redis para comunicación inter-proceso (PM2)
        this.redis = new Redis({
            host: process.env.REDIS_HOST || '127.0.0.1',
            port: process.env.REDIS_PORT || 6379,
            retryStrategy: (times) => Math.min(times * 100, 2000)
        });

        // ━━ BÓVEDA AISLADA TRADFI ━━
        this.state = {
            bank: { balance: 100.00, equity: 100.00 },
            positions: [],
            history: [],
            currentPrices: {},
            totalRealizedPnL: 0,
            lastUpdate: Date.now()
        };

        // ━━ 15 ACTIVOS DE ÉLITE ━━
        this.assets = [
            'EURUSD', 'GBPUSD', 'USDJPY', 'AUDUSD', 'USDCAD', // FOREX
            'US100', 'US500', 'US30', 'GER40', 'UK100',       // INDICES
            'XAUUSD', 'XAGUSD', 'WTI', 'BRENT', 'NATGAS'      // COMMODITIES
        ];

        // Inicializar precios base
        this.assets.forEach(asset => {
            this.state.currentPrices[asset] = this.getBasePrice(asset);
        });

        this.startEngine();
    }

    getBasePrice(asset) {
        const prices = {
            'EURUSD': 1.0850, 'GBPUSD': 1.2640, 'USDJPY': 151.20, 'AUDUSD': 0.6540, 'USDCAD': 1.3580,
            'US100': 18200.50, 'US500': 5200.20, 'US30': 39100.80, 'GER40': 18400.10, 'UK100': 7950.40,
            'XAUUSD': 2350.50, 'XAGUSD': 28.20, 'WTI': 85.40, 'BRENT': 89.60, 'NATGAS': 1.75
        };
        return prices[asset] || 100.00;
    }

    async init() {
        if (!this.apiToken || !this.accountId) {
            console.log(`[TRADFI ENGINE] ⚠️ MT5 Credentials missing. Mode: SIMULATED.`);
            return;
        }

        try {
            this.api = new MetaApi(this.apiToken);
            const account = await this.api.metatraderAccountApi.getAccount(this.accountId);
            await account.waitConnected();
            this.connection = account.getRPCConnection();
            this.initialized = true;
            console.log(`[TRADFI ENGINE] ✅ MT5 Live Link Active.`);
        } catch (error) {
            console.error(`[TRADFI ENGINE] ❌ MT5 Connection Error:`, error.message);
        }
    }

    startEngine() {
        // Ciclo de alta frecuencia (Simulación de precios y SMC)
        setInterval(() => {
            this.tick();
        }, 1000);

        // Ciclo de emisión de estado (Paralelo a Crypto)
        setInterval(() => {
            this.emitState();
        }, 100);
    }

    tick() {
        // Simular movimiento de precios (Random Walk con bias ligero)
        this.assets.forEach(asset => {
            const current = this.state.currentPrices[asset];
            const volatility = asset.includes('USD') ? 0.0002 : 0.001; // Forex menos volátil que índices
            const change = current * volatility * (Math.random() - 0.495); // Bias ligeramente alcista
            this.state.currentPrices[asset] = parseFloat((current + change).toFixed(5));
        });

        // Actualizar PnL de posiciones abiertas
        this.state.positions.forEach(pos => {
            const currentPrice = this.state.currentPrices[pos.symbol];
            const isLong = pos.side.toUpperCase() === 'BUY' || pos.side.toUpperCase() === 'LONG';
            const diff = isLong ? (currentPrice - pos.entryPrice) : (pos.entryPrice - currentPrice);
            pos.unrealizedPnl = (diff * pos.size) / (pos.entryPrice || 1) * 100; // PnL %
            pos.currentPrice = currentPrice;
        });

        // Simular SMC: Abrir trade aleatorio si no hay posiciones (para demo)
        if (this.state.positions.length < 3 && Math.random() > 0.98) {
            this.openSmartTrade();
        }

        // Simular Cierres (TP/SL)
        this.state.positions.forEach((pos, index) => {
            if (pos.unrealizedPnl > 2.0 || pos.unrealizedPnl < -1.0) {
                this.closeTrade(index, pos.unrealizedPnl > 0 ? 'TAKE_PROFIT' : 'STOP_LOSS');
            }
        });

        this.state.bank.equity = this.state.bank.balance + this.state.positions.reduce((acc, p) => acc + (p.unrealizedPnl / 100 * 10), 0); // Simplificación de margen
    }

    openSmartTrade() {
        const symbol = this.assets[Math.floor(Math.random() * this.assets.length)];
        const side = Math.random() > 0.5 ? 'BUY' : 'SELL';
        const price = this.state.currentPrices[symbol];
        
        const newPos = {
            id: `TF-${Date.now()}`,
            symbol,
            side,
            entryPrice: price,
            currentPrice: price,
            size: 0.1, // Lotes mini
            unrealizedPnl: 0,
            timestamp: Date.now()
        };

        this.state.positions.push(newPos);
    }

    closeTrade(index, reason) {
        const pos = this.state.positions[index];
        const pnlUSD = (pos.unrealizedPnl / 100) * 10; // Simulación de $10 de margen
        
        this.state.bank.balance += pnlUSD;
        this.state.totalRealizedPnL += pnlUSD;
        
        this.state.history.push({
            ...pos,
            exitPrice: this.state.currentPrices[pos.symbol],
            realizedPnl: pos.unrealizedPnl,
            reason,
            closedAt: Date.now()
        });

        if (this.state.history.length > 20) this.state.history.shift();
        this.state.positions.splice(index, 1);
    }

    emitState() {
        const payload = {
            ...this.state,
            timestamp: Date.now()
        };
        this.emit('state_update', payload);
        
        // Publicar a Redis para retransmisión
        this.redis.publish('TRADFI_STATE', JSON.stringify(payload)).catch(() => {});

        if (global.io) {
            global.io.emit('tradfi_state_update', payload);
        }
    }

    async executeOrder(symbol, side, cryptoSize, price = null, orderType = 'MARKET', stopLoss = null, takeProfit = null) {
        if (this.initialized && this.connection) {
            return this.executeRealMT5(symbol, side, cryptoSize, price, orderType, stopLoss, takeProfit);
        }
        
        return {
            id: `TF-MOCK-${Date.now()}`,
            symbol,
            side,
            amount: cryptoSize,
            price: price || this.state.currentPrices[symbol],
            status: 'open',
            timestamp: Date.now()
        };
    }

    async executeRealMT5(symbol, side, cryptoSize, price, orderType, stopLoss, takeProfit) {
        try {
            const lotSize = parseFloat(cryptoSize).toFixed(2);
            let result;
            if (orderType === 'MARKET') {
                result = await this.connection.createMarketOrder(symbol, lotSize, stopLoss, takeProfit);
            } else {
                result = await this.connection.createLimitOrder(symbol, lotSize, price, stopLoss, takeProfit);
            }
            return { id: result.orderId, symbol, side, status: 'closed', timestamp: Date.now() };
        } catch (e) {
            console.error(`[TRADFI] MT5 Exec Error:`, e.message);
            throw e;
        }
    }
}

const engine = new PropFirmEngine();
if (process.env.META_API_TOKEN && process.env.MT5_ACCOUNT_ID) {
    engine.init().catch(err => console.error('[TRADFI] Autostart error:', err.message));
}

export default engine;
