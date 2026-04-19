import { createOrderBookManager } from '../utils/orderBook.js';

let orderBookManager = null;
let isRunning = false;

const DEFAULT_SYMBOLS = ['BTCUSDT', 'ETHUSDT', 'SOLUSDT', 'BNBUSDT', 'XRPUSDT', 'ADAUSDT'];

export function initOrderBookService(symbols = DEFAULT_SYMBOLS, onUpdate = null) {
    if (isRunning) {
        console.log('[ORDERBOOK] ⚠️ Ya está inicializado');
        return orderBookManager;
    }
    
    orderBookManager = createOrderBookManager(symbols, (symbol, orderBook) => {
        if (onUpdate) {
            onUpdate(symbol, orderBook);
        }
    });
    
    orderBookManager.connect();
    isRunning = true;
    
    console.log(`[ORDERBOOK] ✅ Inicializado para ${symbols.join(', ')}`);
    
    return orderBookManager;
}

export function stopOrderBookService() {
    if (orderBookManager) {
        orderBookManager.disconnect();
        isRunning = false;
        console.log('[ORDERBOOK] ✅ Servicio detenido');
    }
}

export function getOrderBook(symbol) {
    if (!orderBookManager) return null;
    return orderBookManager.getOrderBook(symbol);
}

export function getAllOrderBooks() {
    if (!orderBookManager) return {};
    return orderBookManager.getAllMetrics();
}

export function isOrderBookRunning() {
    return isRunning;
}

export function restartOrderBookService(symbols) {
    stopOrderBookService();
    setTimeout(() => initOrderBookService(symbols), 1000);
}

export default {
    init: initOrderBookService,
    stop: stopOrderBookService,
    getOrderBook,
    getAllOrderBooks,
    isRunning,
    restart: restartOrderBookService
};
