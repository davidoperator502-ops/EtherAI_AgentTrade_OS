/**
 * ETHERAI MULTI-EXCHANGE ENGINE v10.9 — "SILVER BULLET"
 * =====================================================
 * Arquitectura Híbrida: OKX (DATA) + BYBIT (EXECUTION)
 * 
 * BRAIN  → OKX   → fetchOHLCV, fetchTicker, fetchOrderBook
 * MUSCLE → BYBIT → createOrder, executeOrder
 * 
 * v10.9 UPGRADE: Native Bybit V5 Trading Stop
 * - Replaces CCXT conditional orders (createOrder + triggerPrice) with
 *   privatePostV5PositionTradingStop endpoint.
 * - Eliminates Error 110093 (Rising/Falling direction mismatch)
 * - Eliminates Error 110009 (10 conditional order limit)
 * - SL/TP are anchored directly to the position on Bybit servers.
 * 
 * @author EtherAI Lead AI Architect
 * @date 2026-04-29
 */

import ccxt from 'ccxt';
import Redis from 'ioredis';
import { calculateDynamicLeverage } from './leverageEngine.js'; // [v10.15 OMEGA-ALPHA]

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
          options: { ...CONFIG.muscle.options, recvWindow: 10000 }
        });
        
        // Configurar apalancamiento por defecto (Doctrina Maestra: lee de env)
        const maxLeverage = parseInt(process.env.MAX_LEVERAGE);
        if (isNaN(maxLeverage)) throw new Error('[MULTI-EX ENGINE] Falta configuración crítica: MAX_LEVERAGE');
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

  // ═══════════════════════════════════════════════════════════════════════════
  // UTILITY METHODS
  // ═══════════════════════════════════════════════════════════════════════════

  /**
   * Normalizes symbol to Bybit linear perpetual format (e.g., 'BTC/USDT:USDT')
   * @param {string} s - Raw symbol
   * @returns {string} Normalized symbol
   */
  _normalizeSymbol(s) {
    let sym = String(s || '').trim().toUpperCase();
    // Remove existing :USDT or similar suffix
    sym = sym.replace(/:\w+$/, '');
    // If already has / separator
    if (sym.includes('/')) {
      const parts = sym.split('/');
      if (parts[1] === 'USDT') return `${sym}:USDT`;
      return sym;
    }
    // Raw symbol without / (e.g., BTCUSDT)
    if (sym.endsWith('USDT')) {
      const base = sym.slice(0, -4);
      return `${base}/USDT:USDT`;
    }
    return sym;
  }

  /**
   * Normalizes trade side to CCXT-compatible 'buy'/'sell'.
   * Converts 'LONG'→'buy', 'SHORT'→'sell' (case-insensitive).
   * @param {string} side - Raw side ('buy','sell','LONG','SHORT','long','short')
   * @returns {string} 'buy' or 'sell'
   */
  _normalizeSide(side) {
    const s = String(side || '').toLowerCase();
    if (s === 'long' || s === 'buy') return 'buy';
    if (s === 'short' || s === 'sell') return 'sell';
    console.warn(`⚠️ [MULTI-EX] Unknown side "${side}", defaulting to "buy"`);
    return 'buy';
  }

  /**
   * v10.9: Converts CCXT normalized symbol to raw Bybit V5 symbol format.
   * e.g. 'SOL/USDT:USDT' → 'SOLUSDT', 'BTC/USDT' → 'BTCUSDT'
   * Required for privatePostV5PositionTradingStop which uses raw Bybit symbols.
   * @param {string} normalizedSymbol - CCXT-style symbol
   * @returns {string} Raw Bybit symbol (e.g., 'SOLUSDT')
   */
  _toRawBybitSymbol(normalizedSymbol) {
    return normalizedSymbol.replace('/', '').split(':')[0];
  }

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
  async executeOrder(symbol, side, amount, price = null, orderType = 'MARKET', stopLoss = null, takeProfit = null, atrValue = 0, avgATR14 = 0) {
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// [LEY 4] BLACKLIST SHIELD v1.0 — Capa 3: rechazo final en ejecución
    // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
    // [LEY 4] Blacklist Capa 3 (Execution Engine) — sincronizada con Analyst + RiskManager
    const BLACKLIST = [
      'ZECUSDT', 'PIXELUSDT', 'NEOUSDT', 'IOTAUSDT', 'CRVUSDT', 'AXSUSDT',
      'ZEC/USDT', 'PIXEL/USDT', 'NEO/USDT', 'IOTA/USDT', 'CRV/USDT', 'AXS/USDT',
      'PEPEUSDT', '1000PEPEUSDT', 'SHIBUSDT', '1000SHIBUSDT',
      'PEPE/USDT', '1000PEPE/USDT', 'SHIB/USDT', '1000SHIB/USDT'
    ];
    const rawCheck = symbol.replace('/', '').replace(':USDT', '');
    if (BLACKLIST.includes(symbol) || BLACKLIST.includes(rawCheck)) {
      console.log(`⚠️ [BLACKLIST] SÍMBOLO BANEADO DE BYBIT: ${symbol}. ABORTANDO ORDEN.`);
      return null;
    }

    const normalizedSymbol = this._normalizeSymbol(symbol);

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
      // 🛡️ PRECISION GUARD v1.0 + LEVERAGE SETTER
      if (!this.muscle.markets || Object.keys(this.muscle.markets).length === 0) {
        console.log(`[MULTI-EX ENGINE] 📚 Cargando mercados de BYBIT para precisión...`);
        await this.muscle.loadMarkets();
      }

      // [v10.15 OMEGA-ALPHA] Set leverage dynamically (required by Bybit before order)
      // Uses Leverage Regime Engine: 10x low vol, 6x elevated, 3x extreme
      const maxLeverage = parseInt(process.env.MAX_LEVERAGE) || 10;
      let dynamicLeverage = maxLeverage;
      if (atrValue > 0 && avgATR14 > 0) {
        dynamicLeverage = calculateDynamicLeverage(atrValue, avgATR14);
        console.log(`[MULTI-EX ENGINE] 📐 Dynamic Leverage: ${dynamicLeverage}x | ATR: ${atrValue.toFixed(6)} | Avg14: ${avgATR14.toFixed(6)} | Symbol: ${normalizedSymbol}`);
      }
      const leverage = Math.min(dynamicLeverage, maxLeverage);
      try {
        await this.muscle.setLeverage(leverage, normalizedSymbol);
      } catch (leErr) {
        // Silenciar error 110043 (leverage not modified) y símbolos no soportados
        const is110043 = leErr?.body?.includes('110043') || leErr?.message?.includes('110043') || leErr?.message?.includes('not modified');
        const isNotSupported = leErr?.message?.includes('not support') || leErr?.message?.includes('not_support');
        if (!is110043 && !isNotSupported) {
          console.warn(`⚠️ [LEVERAGE] Could not set ${leverage}x for ${normalizedSymbol}: ${leErr.message}`);
        }
        // Error 110043 es éxito silencioso: ya está en 2x
      }

      // ━━ v10.4 FIX: Normalize side to CCXT-compatible 'buy'/'sell' ━━
      // Converts 'LONG'→'buy', 'SHORT'→'sell' — prevents invalid side errors on Bybit
      const orderSide = this._normalizeSide(side);
      console.log(`[${this.executorMode} EXECUTION] 🔄 Side normalized: "${side}" → "${orderSide}" | Symbol: ${normalizedSymbol}`);
      
      // 🎯 Ajustar precisión de cantidad (Qty)
      let orderAmount;
      try {
        // CCXT amountToPrecision devuelve un string formateado según el exchange
        const precisionAmount = this.muscle.amountToPrecision(normalizedSymbol, amount);
        orderAmount = parseFloat(precisionAmount);
      } catch (e) {
        console.warn(`⚠️ [PRECISION] Error calculando precisión para ${normalizedSymbol}: ${e.message}`);
        orderAmount = parseFloat(amount);
      }

      console.log(`[${this.executorMode} EXECUTION] 🚀 Orden en BYBIT: ${side} ${orderAmount} ${normalizedSymbol}`);
      
      let order;

      if (orderType === 'MARKET') {
        order = await this.muscle.createMarketOrder(normalizedSymbol, orderSide, orderAmount);
        
      } else if (orderType === 'LIMIT' && price) {
        // 🎯 Ajustar precisión de precio si es necesario
        let orderPrice;
        try {
          orderPrice = parseFloat(this.muscle.priceToPrecision(normalizedSymbol, price));
        } catch (e) {
          orderPrice = parseFloat(price);
        }
        order = await this.muscle.createLimitOrder(normalizedSymbol, orderSide, orderAmount, orderPrice);
        
      } else if (orderType === 'STOP_LOSS') {
        // ━━ FASE 2: Validación estricta de SL antes de ejecutar ━━
        if (!stopLoss || parseFloat(stopLoss) <= 0) {
          console.error(`[MULTI-EX] ❌ STOP_LOSS RECHAZADA: stopLoss=${stopLoss} es inválido`);
          return null;
        }
        
        // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
        // v10.9 "SILVER BULLET": NATIVE BYBIT V5 TRADING STOP
        // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
        // REPLACES: Sequential createOrder() calls with triggerPrice/triggerDirection
        // USES:     privatePostV5PositionTradingStop — anchors SL/TP to position
        // KILLS:    Error 110093 (Rising/Falling mismatch) — Bybit calculates direction
        // KILLS:    Error 110009 (10 conditional order limit) — Trading Stops don't count
        // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
        
        let stopPrice;
        try {
          stopPrice = parseFloat(this.muscle.priceToPrecision(normalizedSymbol, stopLoss));
        } catch (e) {
          stopPrice = parseFloat(stopLoss);
        }
        
        // ── STEP 1: MARKET ENTRY ──
        console.log(`[${this.executorMode} EXECUTION] 🎯 [v10.9] Paso 1: Entrada MARKET ${orderSide} ${orderAmount} ${normalizedSymbol}`);
        const entryOrder = await this.muscle.createMarketOrder(normalizedSymbol, orderSide, orderAmount);
        console.log(`[${this.executorMode} EXECUTION] ✅ Entrada llena: ${entryOrder.id} @ ${entryOrder.average || entryOrder.price}`);
        
        // ── STEP 2: NATIVE TRADING STOP (SL + TP in one atomic call) ──
        try {
          const rawSymbol = this._toRawBybitSymbol(normalizedSymbol);
          
          // Build the Trading Stop payload
          const tradingStopParams = {
            category: 'linear',
            symbol: rawSymbol,
            stopLoss: stopPrice.toString(),
            tpslMode: 'Full',        // Applies to the entire position
            slOrderType: 'Market',    // Market execution for guaranteed fill
            positionIdx: 0            // One-Way mode (standard). Use 1/2 for Hedge mode.
          };
          
          // Add Take-Profit if provided
          let tpPrice = null;
          if (takeProfit && parseFloat(takeProfit) > 0) {
            try {
              tpPrice = parseFloat(this.muscle.priceToPrecision(normalizedSymbol, takeProfit));
            } catch (e) {
              tpPrice = parseFloat(takeProfit);
            }
            tradingStopParams.takeProfit = tpPrice.toString();
            tradingStopParams.tpOrderType = 'Market';
          }
          
          console.log(`[${this.executorMode} EXECUTION] 🛡️ [v10.11] Paso 2: Native Trading Stop → ${rawSymbol} | SL: ${stopPrice}${tpPrice ? ` | TP: ${tpPrice}` : ''}`);
          
          // 🔧 ROBUST DELAY: Retry logic with position verification to prevent error 34040
          let tradingStopSuccess = false;
          let lastError = null;
          
          for (let attempt = 1; attempt <= 3; attempt++) {
            try {
              // Exponential backoff: 1000ms, 2000ms, 3000ms
              const delayMs = attempt * 1000;
              console.log(`[${this.executorMode} EXECUTION] ⏳ Intento ${attempt}/3: Esperando ${delayMs}ms para registro Bybit...`);
              await new Promise(resolve => setTimeout(resolve, delayMs));
              
              // Verify position exists before trying Trading Stop
              try {
                const positions = await this.muscle.privateGetV5PositionList({
                  category: 'linear',
                  symbol: rawSymbol
                });
                
                const hasPosition = positions?.result?.list?.some(p => 
                  parseFloat(p.size) > 0 && p.symbol === rawSymbol
                );
                
                if (!hasPosition && attempt < 3) {
                  console.log(`[${this.executorMode} EXECUTION] ⚠️ Posición ${rawSymbol} aún no registrada, reintentando...`);
                  continue;
                }
                
                if (hasPosition) {
                  console.log(`[${this.executorMode} EXECUTION] ✅ Posición ${rawSymbol} confirmada, aplicando Trading Stop...`);
                }
              } catch (posError) {
                console.log(`[${this.executorMode} EXECUTION] ⚠️ No se pudo verificar posición: ${posError.message}`);
              }
              
              await this.muscle.privatePostV5PositionTradingStop(tradingStopParams);
              console.log(`[${this.executorMode} EXECUTION] 🛡️✅ [v10.11] SL/TP NATIVO anclado a posición ${rawSymbol} | SL: ${stopPrice}${tpPrice ? ` | TP: ${tpPrice}` : ''} | Mode: Full | NO cuenta como orden condicional`);
              tradingStopSuccess = true;
              break;
              
            } catch (tpslError) {
              lastError = tpslError;
              console.error(`[${this.executorMode} EXECUTION] ⚠️ Intento ${attempt}/3 falló: ${tpslError.message}`);
            }
          }
          
          if (!tradingStopSuccess) {
            throw new Error(`[v10.11] Trading Stop API falló después de 3 intentos: ${lastError?.message}`);
          }
          
          order = entryOrder;
        } catch (tpslError) {
          console.error(`[${this.executorMode} EXECUTION] ❌ CRÍTICO [v10.9]: Fallo al anclar SL/TP nativo: ${tpslError.message}`);
          
          // ━━ EMERGENCY ROLLBACK: If Trading Stop fails, close position immediately ━━
          // Position without SL/TP is unprotected — must close to prevent capital loss.
          console.error(`[${this.executorMode} EXECUTION] 🚨 ROLLBACK: Cerrando posición huérfana ${entryOrder.id} (${normalizedSymbol})...`);
          try {
            const rollbackSide = orderSide === 'buy' ? 'sell' : 'buy';
            await this.muscle.createMarketOrder(normalizedSymbol, rollbackSide, orderAmount, undefined, { reduceOnly: true });
            console.log(`[${this.executorMode} EXECUTION] ✅ ROLLBACK exitoso: Posición ${entryOrder.id} cerrada. Margen recuperado.`);
          } catch (rollbackError) {
            console.error(`[${this.executorMode} EXECUTION] 🔴 ROLLBACK FALLÓ: ${rollbackError.message}. Posición ${entryOrder.id} en ${normalizedSymbol} HUÉRFANA — REQUIERE CIERRE MANUAL.`);
          }
          
          throw new Error(`[v10.9] Trading Stop API falló: ${tpslError.message}. Rollback ejecutado para ${entryOrder.id}.`);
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
      // ━━ TELEMETRÍA v10.3: Logs mejorados con Symbol, Qty, Error ━━
      const errMsg = error.message || '';
      const isBybitError = errMsg.toLowerCase().includes('bybit') || errMsg.toLowerCase().includes('170131');
      const isInsufficientFunds = errMsg.toLowerCase().includes('insufficient balance') || errMsg.toLowerCase().includes('170131');
      const isBadSymbol = errMsg.toLowerCase().includes('market symbol') || errMsg.toLowerCase().includes('does not have');
      
      // Log fatal con toda la información para auditoría (v10.4: include normalized values)
      const dbgNormSym = this._normalizeSymbol(symbol);
      const dbgNormSide = this._normalizeSide(side);
      console.error(`[BYBIT ERROR - v10.4 TELEMETRY] Symbol: ${symbol} → ${dbgNormSym} | Side: ${side} → ${dbgNormSide} | Qty: ${amount} | Price: ${price || 'N/A'} | Type: ${orderType}`);
      console.error(`[BYBIT ERROR - DETAILS] Message: ${errMsg.substring(0, 300)}`);
      
      if (isBybitError && (isBadSymbol || isInsufficientFunds)) {
        console.log(`[BYBIT] ⚠️ Known error (insufficient funds or bad symbol) — returning null`);
        return null;
      }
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
   * Places Stop-Loss and Take-Profit orders on an existing open position
   * Used after limit orders fill to protect the position
   * @param {string} symbol - Symbol (e.g., 'AAVE/USDT:USDT')
   * @param {string} entrySide - 'buy' or 'sell' (the direction of the position)
   * @param {number} amount - Quantity to protect
   * @param {number} stopLoss - Stop-loss price
   * @param {number} takeProfit - Take-profit price (optional)
   * @returns {Promise<Object>} Result with SL and TP order IDs
   */
  // [LEY 4] placeProtectiveOrders — SL/TP atómico via Bybit V5 Trading Stop (Silver Bullet v10.9)
  async placeProtectiveOrders(symbol, entrySide, amount, stopLoss, takeProfit = null) {
    if (!this.muscle || this.executorMode !== 'LIVE') {
      console.log(`[${this.executorMode} EXECUTION] 🛡️ [SIMULATED] Protective orders: SL @ ${stopLoss}` + (takeProfit ? ` | TP @ ${takeProfit}` : ''));
      return { slOrderId: 'sim-sl', tpOrderId: 'sim-tp' };
    }

    const normalizedSymbol = this._normalizeSymbol(symbol);
    const normalizedEntrySide = this._normalizeSide(entrySide);
    console.log(`[${this.executorMode} EXECUTION] 🔄 [v10.9] Protective orders (Native Trading Stop): entrySide "${entrySide}" → "${normalizedEntrySide}"`);

    try {
      // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
      // v10.9: Native Bybit V5 Trading Stop — replaces createOrder() SL/TP
      // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
      let stopPrice;
      try {
        stopPrice = parseFloat(this.muscle.priceToPrecision(normalizedSymbol, stopLoss));
      } catch (e) {
        stopPrice = parseFloat(stopLoss);
      }

      const rawSymbol = this._toRawBybitSymbol(normalizedSymbol);
      
      const tradingStopParams = {
        category: 'linear',
        symbol: rawSymbol,
        stopLoss: stopPrice.toString(),
        tpslMode: 'Full',
        slOrderType: 'Market',
        positionIdx: 0
      };

      let tpPrice = null;
      if (takeProfit && parseFloat(takeProfit) > 0) {
        try {
          tpPrice = parseFloat(this.muscle.priceToPrecision(normalizedSymbol, takeProfit));
        } catch (e) {
          tpPrice = parseFloat(takeProfit);
        }
        tradingStopParams.takeProfit = tpPrice.toString();
        tradingStopParams.tpOrderType = 'Market';
      }

      console.log(`[${this.executorMode} EXECUTION] 🛡️ [v10.9] Native Trading Stop → ${rawSymbol} | SL: ${stopPrice}${tpPrice ? ` | TP: ${tpPrice}` : ''}`);
      
      await this.muscle.privatePostV5PositionTradingStop(tradingStopParams);
      
      console.log(`[${this.executorMode} EXECUTION] 🛡️✅ [v10.9] SL/TP NATIVO anclado a posición ${rawSymbol} | SL: ${stopPrice}${tpPrice ? ` | TP: ${tpPrice}` : ''} | Mode: Full`);

      return { slOrderId: `native-tpsl-${rawSymbol}`, tpOrderId: tpPrice ? `native-tpsl-${rawSymbol}` : null };
    } catch (error) {
      console.error(`[${this.executorMode} EXECUTION] ❌ [v10.9] Error en Native Trading Stop: ${error.message}`);
      throw error;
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

  // ═══════════════════════════════════════════════════════════════════════════
  // RECONCILIATION API: Query & Manage Bybit Positions
  // ═══════════════════════════════════════════════════════════════════════════

  /**
   * Fetches all open positions from Bybit (LIVE mode only).
   * Returns an array of { symbol, side, size, entryPrice, unrealisedPnl }.
   * PAPER mode returns empty array (no exchange to query).
   */
  async fetchOpenPositions() {
    if (!this.muscle || this.executorMode !== 'LIVE') {
      return [];
    }

    try {
      if (!this.muscle.markets || Object.keys(this.muscle.markets).length === 0) {
        await this.muscle.loadMarkets();
      }

      const response = await this.muscle.privateGetV5PositionList({
        category: 'linear',
        settleCoin: 'USDT'
      });

      const positions = response?.result?.list || [];
      const openPositions = [];

      for (const pos of positions) {
        const size = parseFloat(pos.size || 0);
        if (size > 0) {
          openPositions.push({
            symbol: pos.symbol,
            normalizedSymbol: `${pos.symbol.replace('USDT', '')}/USDT:USDT`,
            side: pos.side === 'Buy' ? 'buy' : 'sell',
            size,
            entryPrice: parseFloat(pos.avgPrice || 0),
            unrealisedPnl: parseFloat(pos.unrealisedPnl || 0),
            stopLoss: parseFloat(pos.stopLoss || 0),
            takeProfit: parseFloat(pos.takeProfit || 0),
          });
        }
      }

      console.log(`[MULTI-EX ENGINE] 📊 Bybit open positions: ${openPositions.length}`);
      return openPositions;
    } catch (err) {
      console.error(`[MULTI-EX ENGINE] ❌ Error fetching Bybit positions: ${err.message}`);
      return [];
    }
  }

  /**
   * Updates the Trading Stop (SL/TP) on an existing Bybit position.
   * Called when the bot's trailing SL moves — syncs the new SL to Bybit servers.
   * @param {string} symbol - CCXT normalized symbol (e.g., 'BTC/USDT:USDT')
   * @param {string} side - 'buy' or 'sell'
   * @param {number} stopLoss - New stop-loss price
   * @param {number|null} takeProfit - New take-profit price (optional)
   */
  // [LEY 4] updateTradingStop — sync trailing SL a Bybit native Trading Stop
  async updateTradingStop(symbol, side, stopLoss, takeProfit = null) {
    if (!this.muscle || this.executorMode !== 'LIVE') {
      console.log(`[${this.executorMode}] 📐 [TRAILING STOP] Simulated update: SL @ ${stopLoss}${takeProfit ? ` | TP @ ${takeProfit}` : ''} | ${symbol}`);
      return true;
    }

    const normalizedSymbol = this._normalizeSymbol(symbol);
    const rawSymbol = this._toRawBybitSymbol(normalizedSymbol);

    try {
      let slPrice;
      try {
        slPrice = parseFloat(this.muscle.priceToPrecision(normalizedSymbol, stopLoss));
      } catch (e) {
        slPrice = parseFloat(stopLoss);
      }

      const params = {
        category: 'linear',
        symbol: rawSymbol,
        stopLoss: slPrice.toString(),
        tpslMode: 'Full',
        slOrderType: 'Market',
        positionIdx: 0
      };

      if (takeProfit && parseFloat(takeProfit) > 0) {
        let tpPrice;
        try {
          tpPrice = parseFloat(this.muscle.priceToPrecision(normalizedSymbol, takeProfit));
        } catch (e) {
          tpPrice = parseFloat(takeProfit);
        }
        params.takeProfit = tpPrice.toString();
        params.tpOrderType = 'Market';
      }

      await this.muscle.privatePostV5PositionTradingStop(params);

      console.log(`[MULTI-EX ENGINE] 📐 [TRAILING STOP] Movido a $${slPrice}${takeProfit ? ` | TP: $${takeProfit}` : ''} en Bybit para ${rawSymbol}`);
      return true;
    } catch (err) {
      console.error(`[MULTI-EX ENGINE] ❌ [TRAILING STOP] Error actualizando Trading Stop para ${rawSymbol}: ${err.message}`);
      return false;
    }
  }

  /**
   * Closes a position on Bybit with a market reduce-only order.
   * Called when the bot's exit logic triggers (TP/SL/trailing/timeout).
   * @param {string} symbol - Symbol (e.g., 'BTC/USDT:USDT' or 'BTCUSDT')
   * @param {string} side - Original position side ('buy'/'sell' or 'LONG'/'SHORT')
   * @param {number} amount - Position size to close
   */
  async closePosition(symbol, side, amount) {
    if (!this.muscle || this.executorMode !== 'LIVE') {
      console.log(`[${this.executorMode}] 📝 [SIMULATED CLOSE] ${side === 'buy' ? 'sell' : 'buy'} ${amount} ${symbol}`);
      return { status: 'simulated_close' };
    }

    const normalizedSymbol = this._normalizeSymbol(symbol);
    const normalizedSide = this._normalizeSide(side);
    const closeSide = normalizedSide === 'buy' ? 'sell' : 'buy';

    let orderAmount;
    try {
      if (!this.muscle.markets || Object.keys(this.muscle.markets).length === 0) {
        await this.muscle.loadMarkets();
      }
      orderAmount = parseFloat(this.muscle.amountToPrecision(normalizedSymbol, amount));
    } catch (e) {
      orderAmount = parseFloat(amount);
    }

    try {
      const order = await this.muscle.createMarketOrder(normalizedSymbol, closeSide, orderAmount, undefined, {
        reduceOnly: true
      });

      console.log(`[MULTI-EX ENGINE] ✅ [CLOSE POSITION] ${closeSide} ${orderAmount} ${normalizedSymbol} | Order: ${order.id}`);
      return order;
    } catch (err) {
      console.error(`[MULTI-EX ENGINE] ❌ [CLOSE POSITION] Error cerrando ${normalizedSymbol}: ${err.message}`);

      try {
        const rawSymbol = this._toRawBybitSymbol(normalizedSymbol);
        const positions = await this.muscle.privateGetV5PositionList({
          category: 'linear',
          symbol: rawSymbol
        });
        const hasPosition = positions?.result?.list?.some(p =>
          parseFloat(p.size) > 0 && p.symbol === rawSymbol
        );
        if (!hasPosition) {
          console.log(`[MULTI-EX ENGINE] ℹ️ [CLOSE POSITION] ${rawSymbol} ya cerrado en Bybit — limpiando Redis`);
          return { status: 'already_closed' };
        }
      } catch (_) {}

      return null;
    }
  }

  /**
   * Fetches the current Trading Stop (SL/TP) from Bybit for a given position.
   * Used by reconciliation to verify the native SL/TP matches what the bot expects.
   * @param {string} symbol - Raw Bybit symbol (e.g., 'BTCUSDT')
   */
  async fetchPositionTradingStop(symbol) {
    if (!this.muscle || this.executorMode !== 'LIVE') return null;

    try {
      const response = await this.muscle.privateGetV5PositionList({
        category: 'linear',
        symbol
      });

      const pos = response?.result?.list?.[0];
      if (!pos || parseFloat(pos.size) <= 0) return null;

      return {
        symbol: pos.symbol,
        side: pos.side,
        size: parseFloat(pos.size),
        stopLoss: parseFloat(pos.stopLoss || 0),
        takeProfit: parseFloat(pos.takeProfit || 0),
        entryPrice: parseFloat(pos.avgPrice || 0),
      };
    } catch (err) {
      console.error(`[MULTI-EX ENGINE] ❌ Error fetching Trading Stop for ${symbol}: ${err.message}`);
      return null;
    }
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