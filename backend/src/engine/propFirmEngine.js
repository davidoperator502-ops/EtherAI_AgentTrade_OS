/**
 * ETHERAI AGENTTRADE OS V10.0 - PROP FIRM ADAPTER (MT5)
 * Traduce señales cripto puras a formato institucional (Lotes).
 */
// ━━ BLINDAJE NODE.JS PARA SDK NATIVO BROWSER ━━
if (typeof window === 'undefined') {
    global.window = {
        setTimeout: setTimeout,
        clearTimeout: clearTimeout,
        WebSocket: null // Será inyectado si es necesario o usado internamente por el SDK
    };
}

let MetaApi;
try {
    const MetaApiPkg = await import('metaapi.cloud-sdk');
    MetaApi = MetaApiPkg.default || MetaApiPkg;
} catch (e) {
    console.warn(`[PROP FIRM] ⚠️ Error cargando SDK de MetaApi: ${e.message}. El sistema operará en MOCK mode.`);
}

class PropFirmEngine {
    constructor() {
        this.apiToken = process.env.META_API_TOKEN;
        this.accountId = process.env.MT5_ACCOUNT_ID;
        this.api = null;
        this.connection = null;
        this.initialized = false;
    }

    async init() {
        if (!this.apiToken || !this.accountId) {
            console.log(`[PROP FIRM] ⚠️ META_API_TOKEN o MT5_ACCOUNT_ID no configurados.`);
            return;
        }

        try {
            console.log(`[PROP FIRM] 🌉 Conectando a MetaTrader 5...`);
            this.api = new MetaApi(this.apiToken);
            const account = await this.api.metatraderAccountApi.getAccount(this.accountId);
            await account.waitConnected();
            this.connection = account.getRPCConnection();
            this.initialized = true;
            console.log(`[PROP FIRM] ✅ Conexión MT5 Establecida. Listo para combate.`);
        } catch (error) {
            console.error(`[PROP FIRM] ❌ Error crítico de conexión MT5:`, error.message);
        }
    }

    /**
     * Calcula el tamaño del lote (Lot Size) basado en el riesgo.
     * 1 Lote de BTC en MT5 usualmente = 1 BTC.
     */
    calculateLotSize(cryptoSize, symbol) {
        // En cripto MT5, el volumen mínimo suele ser 0.01 lotes.
        let lotSize = parseFloat(cryptoSize).toFixed(2);
        if (lotSize < 0.01) lotSize = 0.01; // Ajuste de seguridad institucional
        return parseFloat(lotSize);
    }

    async executeOrder(symbol, side, cryptoSize, price = null, orderType = 'MARKET', stopLoss = null, takeProfit = null) {
        const mt5Symbol = symbol.replace('USDT', 'USD').replace('/', ''); // MT5 suele usar BTCUSD
        const lotSize = this.calculateLotSize(cryptoSize, mt5Symbol);

        if (!this.initialized || !this.connection) {
            console.log(`[PROP FIRM] ⚠️ MT5 no conectado o no inicializado. Simulando ejecución...`);
            return this.mockExecute(mt5Symbol, side, lotSize, price);
        }

        console.log(`[PROP FIRM] 🎯 Disparando a MT5 -> Símbolo: ${mt5Symbol} | Lotes: ${lotSize} | TP: ${takeProfit} | SL: ${stopLoss}`);

        try {
            let result;
            if (orderType === 'MARKET') {
                // MT5 Market Order: createMarketOrder(symbol, volume, stopLoss, takeProfit, options)
                result = await this.connection.createMarketOrder(mt5Symbol, lotSize, stopLoss, takeProfit);
            } else if (orderType === 'LIMIT' && price) {
                // MT5 Limit Order
                result = await this.connection.createLimitOrder(mt5Symbol, lotSize, price, stopLoss, takeProfit);
            }
            
            console.log(`[PROP FIRM] ✅ Orden ejecutada en Prop Firm: TICKET #${result.orderId}`);
            return {
                id: result.orderId,
                symbol: mt5Symbol,
                side: side,
                amount: lotSize,
                price: price || 0,
                status: 'closed',
                timestamp: Date.now()
            };
        } catch (error) {
            console.error(`[PROP FIRM] ❌ Fuego aliado (Rechazo MT5):`, error.message);
            throw error;
        }
    }

    mockExecute(symbol, side, cryptoSize, price) {
        return {
            id: `PROP-MOCK-${Date.now()}`,
            symbol: symbol,
            side: side,
            amount: cryptoSize,
            price: price || 1.0,
            status: 'closed',
            timestamp: Date.now()
        };
    }
}

const engine = new PropFirmEngine();
// Inicialización automática si las variables están presentes
if (process.env.META_API_TOKEN && process.env.MT5_ACCOUNT_ID) {
    engine.init().catch(err => console.error('[PROP FIRM] Autostart error:', err.message));
}

export default engine;
