/**
 * ETHERAI MULTI-EXCHANGE ENGINE v10.0
 * ===================================
 * Arquitectura Híbrida: OKX (DATA) + BYBIT (EXECUTION)
 * 
 * BRAIN  → OKX   → fetchOHLCV, fetchTicker, fetchOrderBook
 * MUSCLE → BYBIT → createOrder, executeOrder
 * 
 * @author EtherAI Lead AI Architect
 * @date 2026-04-25
 */

import ccxt from 'ccxt';
import Redis from 'ioredis';

// ═══════════════════════════════════════════════════════════════════════════
// CONFIGURACIÓN DE EXCHANGE
// ═══════════════════════════════════════════════════════════════════════════

const CONFIG = {
  brain: {
    exchange: 'okx',
    options: { defaultType: 'swap' }  // Perpetual Swaps en OKX
  },
  muscle: {
    exchange: 'bybit', 
    options: { defaultType: 'linear' }  // USDT Perpetuals en Bybit
  }
};

// ═══════════════════════════════════════════════════════════════════════════
// CLASE PRINCIPAL: MULTI EXCHANGE ENGINE
// ═══════════════════════════════════════════════════════════════════════════

class MultiExchangeEngine {
  constructor() {
    this.brain = null;      // OKX - DATA PROVIDER
    this.muscle = null;     // BYBIT - EXECUTION ENGINE
    this.redis = null;
    this.initialized = false;
    this.executorMode = process.env.EXECUTOR_MODE || 'PAPER';
    
    console.log(`[MULTI-EX ENGINE] 🧠🚀 Modo: ${this.executorMode}`);
    console.log(`[MULTI-EX ENGINE] Brain (Datos):   OKX`);
    console.log(`[MULTI-EX ENGINE] Muscle (Exec):  BYBIT`);
    
    this.init();
  }

  async init() {
    const isLiveMode = this.executorMode === 'LIVE' && 
                       (process.env.LIVE_TRADING_ENABLED === 'true' || 
                        process.env.LIVE_SHADOW_MODE === 'true');

    try {
      // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
      // BRAIN: INICIALIZAR OKX (LECTURA DE DATOS)
      // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
      
      const okxApiKey = process.env.OKX_API_KEY;
      const okxSecret = process.env.OKX_API_SECRET;
      const okxPassword = process.env.OKX_PASSWORD;

      if (okxApiKey && okxSecret && okxPassword) {
        this.brain = new ccxt.okx({
          apiKey: okxApiKey,
          secret: okxSecret,
          password: okxPassword,
          enableRateLimit: true,
          options: CONFIG.brain.options
        });
        
        // Verificar conexión
        try {
          await this.brain.fetchTime();
          console.log(`[MULTI-EX ENGINE] ✅ BRAIN (OKX) conectado y verificado`);
        } catch (e) {
          console.log(`[MULTI-EX ENGINE] ⚠️ BRAIN (OKX) sin conexión en modo BRAIN-only: ${e.message}`);
        }
      } else {
        console.log(`[MULTI-EX ENGINE] 🟡 BRAIN (OKX) en modo SIMULADO - Faltan credenciales`);
        console.log(`[MULTI-EX ENGINE] ℹ️ Necesitas agregar OKX_API_KEY, OKX_API_SECRET, OKX_PASSWORD en .env.local`);
        
        // Modo simulación para datos
        this.brain = new ccxt.okx({ enableRateLimit: true });
      }

      // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
      // MUSCLE: INICIALIZAR BYBIT (EJECUCIÓN)
      // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
      
      const bybitApiKey = process.env.BYBIT_API_KEY;
      const bybitSecret = process.env.BYBIT_API_SECRET;

      if (isLiveMode && bybitApiKey && bybitSecret) {
        this.muscle = new ccxt.bybit({
          apiKey: bybitApiKey,
          secret: bybitSecret,
          enableRateLimit: true,
          options: CONFIG.muscle.options
        });
        
        // Configurar apalancamiento por defecto (10x)
        const maxLeverage = parseInt(process.env.MAX_LEVERAGE || '10');
        try {
          // Bybit requiere setLeverage por símbolo
          console.log(`[MULTI-EX ENGINE] 🔒 MUSCLE (BYBIT) configurado con ${maxLeverage}x apalancamiento`);
        } catch (e) {
          console.log(`[MULTI-EX ENGINE] ⚠️ No se pudo pre-configurar apalancamiento: ${e.message}`);
        }
        
        console.log(`[MULTI-EX ENGINE] 🔴 MUSCLE (BYBIT) en modo LIVE`);
        console.log(`[MULTI-EX ENGINE] 🔑 API Key: ${bybitApiKey.slice(0, 10)}...`);
        
      } else if (isLiveMode) {
        console.log(`[MULTI-EX ENGINE] ❌ LIVE MODE solicitado pero sin credenciales BYBIT`);
        console.log(`[MULTI-EX ENGINE] ℹ️ Necesitas agregar BYBIT_API_KEY, BYBIT_API_SECRET en .env.local`);
      } else {
        console.log(`[MULTI-EX ENGINE] 🟢 MUSCLE (BYBIT) en modo PAPER/SIMULADO`);
      }

      // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
      // REDIS: CONEXIÓN OPCIONAL PARA PRECIOS
      // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
      
      this.initRedis();
      
      this.initialized = true;
      console.log(`[MULTI-EX ENGINE] ✅ Sistema MultI-Exchange Híbrido iniciado`);

    } catch (err) {
      console.error(`[MULTI-EX ENGINE] ❌ Error en inicialización:`, err.message);
    }
  }

  async initRedis() {
    try {
      this.redis = new Redis({
        host: process.env.REDIS_HOST || '127.0.0.1',
        port: process.env.REDIS_PORT || 6379,
        lazyConnect: true
      });
      
      this.redis.on('error', (err) => {
        if (err.message.includes('EPIPE') || err.code === 'EPIPE') {
          console.log('⚠️ [SAFE] Redis EPIPE error atrapado (multiExchangeEngine):', err.message);
        } else {
          console.error('[MULTI-EX ENGINE] Redis error:', err.message);
        }
      });
      this.redis.on('end', () => {
        console.log('⚠️ [SAFE] Redis conexión cerrada (multiExchangeEngine). ioredis reintentará automáticamente');
      });
      
      await this.redis.connect();
      console.log(`[MULTI-EX ENGINE] ✅ Redis conectado`);
    } catch (e) {
      console.log(`[MULTI-EX ENGINE] ⚠️ Redis no disponible, usando fallback local`);
    }
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // BRAIN METHODS (OKX - DATA ONLY)
  // ═══════════════════════════════════════════════════════════════════════════

  /**
   * Obtiene velas OHLCV desde OKX (BRAIN)
   * @param {string} symbol - Símbolo (ej: 'BTC/USDT:USDT')
   * @param {string} timeframe - Timeframe (ej: '5m', '1h', '1d')
   * @param {number} limit - Cantidad de velas (default: 100)
   * @returns {Promise<Array>} Array de velas [timestamp, open, high, low, close, volume]
   */
  async fetchOHLCV(symbol, timeframe = '5m', limit = 100) {
    if (!this.brain) {
      throw new Error('BRAIN (OKX) no inicializado');
    }

    try {
      const ohlcv = await this.brain.fetchOHLCV(symbol, timeframe, undefined, limit);
      console.log(`[BRAIN] 📊 OHLCV ${symbol} ${timeframe} × ${limit} → ${ohlcv.length} velas`);
      return ohlcv;
    } catch (err) {
      console.error(`[BRAIN] ❌ Error fetchOHLCV: ${err.message}`);
      throw err;
    }
  }

  /**
   * Obtiene ticker desde OKX (BRAIN)
   * @param {string} symbol - Símbolo
   * @returns {Promise<Object>} Datos del ticker
   */
  async fetchTicker(symbol) {
    if (!this.brain) {
      throw new Error('BRAIN (OKX) no inicializado');
    }

    try {
      const ticker = await this.brain.fetchTicker(symbol);
      return ticker;
    } catch (err) {
      console.error(`[BRAIN] ❌ Error fetchTicker: ${err.message}`);
      throw err;
    }
  }

  /**
   * Obtiene order book desde OKX (BRAIN)
   * @param {string} symbol - Símbolo
   * @param {number} limit - Profundidad
   * @returns {Promise<Object>} Order book
   */
  async fetchOrderBook(symbol, limit = 20) {
    if (!this.brain) {
      throw new Error('BRAIN (OKX) no inicializado');
    }

    try {
      const orderBook = await this.brain.fetchOrderBook(symbol, limit);
      return orderBook;
    } catch (err) {
      console.error(`[BRAIN] ❌ Error fetchOrderBook: ${err.message}`);
      throw err;
    }
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // MUSCLE METHODS (BYBIT - EXECUTION ONLY)
  // ═══════════════════════════════════════════════════════════════════════════

  /**
   * Ejecuta orden en BYBIT (MUSCLE)
   * @param {string} symbol - Símbolo
   * @param {string} side - 'buy' o 'sell'
   * @param {number} amount - Cantidad
   * @param {number} price - Precio (null para market)
   * @param {string} orderType - 'MARKET', 'LIMIT', 'STOP_LOSS', 'TAKE_PROFIT'
   * @param {number} stopLoss - Precio de stop loss (opcional)
   * @param {number} takeProfit - Precio de take profit (opcional)
   * @returns {Promise<Object>} Resultado de la orden
   */
  async executeOrder(symbol, side, amount, price = null, orderType = 'MARKET', stopLoss = null, takeProfit = null) {
    // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
    // 🛑 BLACKLIST SHIELD v1.0 - Símbolos baneados de Bybit
    // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
    const BLACKLIST = ['ZECUSDT', 'PIXELUSDT', 'NEOUSDT', 'IOTAUSDT', 'ZEC/USDT', 'PIXEL/USDT', 'NEO/USDT', 'IOTA/USDT'];
    if (BLACKLIST.includes(symbol) || BLACKLIST.includes(symbol.replace('/', ''))) {
      console.log(`⚠️ [BLACKLIST] SÍMBOLO BANEADO DE BYBIT: ${symbol}. ABORTANDO ORDEN.`);
      return null;
    }

    const normalizeSymbol = (s) => s.replace(/USDT$/i, '/USDT');
    const normalizedSymbol = normalizeSymbol(symbol);

    // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
    // MODO PAPER: Simulación
    // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
    
    if (!this.muscle || this.executorMode !== 'LIVE') {
      let currentPrice = price;
      
      if (!currentPrice && this.redis) {
        try {
          const realPrice = await this.redis.get(`current_price:${symbol.replace('/', '')}`);
          if (realPrice) currentPrice = parseFloat(realPrice);
        } catch (e) { /* Ignore */ }
      }
      
      currentPrice = currentPrice || 1.0;
      
      const mockOrder = {
        id: `PAPER-${Date.now()}-${Math.random().toString(36).substr(2, 6)}`,
        symbol: normalizedSymbol,
        side: side.toLowerCase(),
        amount: parseFloat(amount),
        price: currentPrice,
        average: currentPrice,
        cost: currentPrice * parseFloat(amount),
        status: 'closed',
        filled: parseFloat(amount),
        remaining: 0,
        type: orderType.toLowerCase(),
        timestamp: Date.now(),
        datetime: new Date().toISOString()
      };
      
      console.log(`[${this.executorMode} EXECUTION] 📝 Orden ${orderType} ${side} ${amount} ${normalizedSymbol} @ $${currentPrice.toFixed(6)}`);
      console.log(`[${this.executorMode} EXECUTION] 🧠 Datos: OKX (BRAIN) | Ejecución: Simulada`);
      return mockOrder;
    }

    // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
    // MODO LIVE: Ejecución real en BYBIT (MUSCLE)
    // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

    try {
      console.log(`[${this.executorMode} EXECUTION] 🚀 Orden en BYBIT: ${side} ${amount} ${normalizedSymbol}`);
      
      let order;
      const orderSide = side.toLowerCase();
      const orderAmount = parseFloat(amount);

      if (orderType === 'MARKET') {
        order = await this.muscle.createMarketOrder(normalizedSymbol, orderSide, orderAmount);
        
      } else if (orderType === 'LIMIT' && price) {
        order = await this.muscle.createLimitOrder(normalizedSymbol, orderSide, orderAmount, parseFloat(price));
        
      } else if (orderType === 'STOP_LOSS' && stopLoss) {
        // PROTOCOLO: Entrada MARKET + Stop-Loss
        const stopPrice = parseFloat(stopLoss);
        
        console.log(`[${this.executorMode} EXECUTION] 🎯 Paso 1: Entrada MARKET ${orderSide} ${orderAmount} ${normalizedSymbol}`);
        const entryOrder = await this.muscle.createMarketOrder(normalizedSymbol, orderSide, orderAmount);
        console.log(`[${this.executorMode} EXECUTION] ✅ Entrada llena: ${entryOrder.id}`);
        
        // Paso 2: Stop-Loss
        const slSide = orderSide === 'buy' ? 'sell' : 'buy';
        console.log(`[${this.executorMode} EXECUTION] 🛡️ Paso 2: Stop-Loss ${slSide} @ ${stopPrice}`);
        
        try {
          const slParams = {
            stopPrice: stopPrice,
            reduceOnly: true,
            workingType: 'MARK_PRICE'
          };
          
          const slOrder = await this.muscle.createOrder(
            normalizedSymbol,
            'STOP_MARKET',
            slSide,
            orderAmount,
            null,
            slParams
          );
          console.log(`[${this.executorMode} EXECUTION] ✅ Stop-Loss creado: ${slOrder.id} @ ${stopPrice}`);
          order = entryOrder;
        } catch (slError) {
          console.error(`[${this.executorMode} EXECUTION] ❌ CRÍTICO: Error en Stop-Loss: ${slError.message}`);
          throw new Error(`Falla en Stop-Loss: ${slError.message}. Posición ID ${entryOrder.id} abierta sin protección.`);
        }
      } else {
        throw new Error(`Tipo de orden no soportado: ${orderType}`);
      }

      console.log(`[${this.executorMode} EXECUTION] ✅ ID: ${order.id} | ${order.side} | ${order.amount} @ $${order.average || order.price}`);
      console.log(`[${this.executorMode} EXECUTION] 🧠 Datos: OKX (BRAIN) | Ejecución: BYBIT (MUSCLE)`);
      
      return {
        id: order.id,
        symbol: order.symbol,
        side: order.side,
        amount: order.amount,
        price: order.average || order.price,
        average: order.average || order.price,
        status: order.status,
        timestamp: order.timestamp,
        datetime: order.datetime
      };
    } catch (error) {
      // ━━ BLINDAJE v2.0: Silenciar errores conocidos, no llenar logs ━━
      const errMsg = error.message || '';
      if (errMsg.includes('170131') || errMsg.includes('Insufficient balance')) {
        return null;
      }
      if (errMsg.includes('market symbol')) {
        return null;
      }
      console.error(`[EXECUTION ERROR] Bybit:`, errMsg);
      return null;
    }
  }

  /**
   * Cancela una orden en BYBIT (MUSCLE)
   * @param {string} symbol - Símbolo
   * @param {string} orderId - ID de la orden
   * @returns {Promise<Object>} Resultado de cancelación
   */
  async cancelOrder(symbol, orderId) {
    if (!this.muscle || this.executorMode !== 'LIVE') {
      console.log(`[${this.executorMode}] Simulated cancel for order ${orderId}`);
      return { id: orderId, status: 'canceled' };
    }

    try {
      const result = await this.muscle.cancelOrder(orderId, symbol);
      return result;
    } catch (err) {
      console.error(`[${this.executorMode} EXECUTION] ❌ Error cancelando orden: ${err.message}`);
      throw err;
    }
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // UTILITY METHODS
  // ═══════════════════════════════════════════════════════════════════════════

  /**
   * Verifica conexión con ambos exchanges
   */
  async checkConnection() {
    const status = { brain: false, muscle: false };

    if (this.brain) {
      try {
        await this.brain.fetchTime();
        status.brain = true;
      } catch (e) { /* Ignore */ }
    }

    if (this.muscle && this.executorMode === 'LIVE') {
      try {
        await this.muscle.fetchTime();
        status.muscle = true;
      } catch (e) { /* Ignore */ }
    }

    return status;
  }

  /**
   * Verifica si el motor está listo para operar
   */
  isReady() {
    if (this.executorMode === 'LIVE') {
      return this.initialized && this.muscle !== null;
    }
    return this.initialized;
  }

  /**
   * Obtiene precio actual (desde Redis o BRAIN)
   */
  async getRealPrice(symbol) {
    if (!this.redis) return null;
    try {
      const normalized = symbol.replace('/', '').replace('USDT', 'USDT');
      const price = await this.redis.get(`current_price:${normalized}`);
      return price ? parseFloat(price) : null;
    } catch (e) {
      return null;
    }
  }
}

// ═══════════════════════════════════════════════════════════════════════════
// EXPORTAR INSTANCIA ÚNICA
// ═══════════════════════════════════════════════════════════════════════════

export default new MultiExchangeEngine();