import ccxt from 'ccxt';

class ExchangeEngine {
  constructor() {
    this.exchangeId = process.env.EXCHANGE_ID || 'binance';
    this.exchange = null;
    this.initialized = false;
    this.redis = null;
    this.init();
  }

  async init() {
    const executorMode = process.env.EXECUTOR_MODE || 'PAPER';
    const isLive = executorMode === 'LIVE' && (process.env.LIVE_TRADING_ENABLED === 'true' || process.env.LIVE_SHADOW_MODE === 'true');
    const isShadowMode = process.env.LIVE_SHADOW_MODE === 'true' && executorMode === 'LIVE';
    
    // ━━ SHADOW MODE v7.1: Prioridad Testnet Keys > Live Keys > Legacy Keys ━━
    let apiKey, apiSecret;
    
    if (isShadowMode) {
      // Modo SHADOW: usar llaves testnet (dinero virtual, libro real)
      apiKey = process.env.BINANCE_TESTNET_KEY;
      apiSecret = process.env.BINANCE_TESTNET_SECRET;
      console.log(`[EXCHANGE ENGINE] 🌑 SHADOW MODE (Binance Testnet)`);
    } else {
      // Modo LIVE normal: usar llaves reales
      apiKey = process.env.EXCHANGE_API_KEY || process.env.BINANCE_API_KEY;
      apiSecret = process.env.EXCHANGE_API_SECRET || process.env.BINANCE_API_SECRET;
    }

    if ((isLive || isShadowMode) && apiKey && apiSecret) {
      try {
        const exchangeClass = ccxt[this.exchangeId];
        if (!exchangeClass) {
          console.error('[EXCHANGE ENGINE] ❌ Exchange no soportado:', this.exchangeId);
          return;
        }
        
        // ━━ SHADOW MODE: tipo spot para testnet ━━
        const defaultType = isShadowMode ? 'spot' : 'future';
        
        this.exchange = new exchangeClass({
          apiKey: apiKey,
          secret: apiSecret,
          enableRateLimit: true,
          options: { defaultType: defaultType }
        });
        
        // ━━ SHADOW MODE: Activar sandbox testnet ━━
        if (isShadowMode) {
          this.exchange.setSandboxMode(true);
          console.log(`[EXCHANGE ENGINE] 🌑 TESTNET SANDBOX ACTIVADO`);
        } else {
          // LIVE REAL: configurar apalancamiento
          const maxLeverage = parseInt(process.env.LIVE_MAX_LEVERAGE);
          if (isNaN(maxLeverage)) throw new Error('[EXCHANGE ENGINE] Falta configuración crítica: LIVE_MAX_LEVERAGE');
          try {
            await this.exchange.setLeverage(maxLeverage, undefined, { marginMode: 'isolated' });
            console.log(`[EXCHANGE ENGINE] 🔒 Apalancamiento configurado: ${maxLeverage}x`);
          } catch (e) {
            // Silenciar error 110043 (leverage not modified) y no soportado
            const is110043 = e?.body?.includes('110043') || e?.message?.includes('110043') || e?.message?.includes('not modified');
            const isNotSupported = e?.message?.includes('not support') || e?.message?.includes('not_support');
            if (!is110043 && !isNotSupported) {
              console.log(`[EXCHANGE ENGINE] ⚠️ No se pudo configurar apalancamiento: ${e.message}`);
            }
          }
        }
        
        const modeTag = isShadowMode ? 'SHADOW (TESTNET)' : 'LIVE REAL';
        console.log(`[EXCHANGE ENGINE] 🔴 ${modeTag} TRADING EN ${this.exchangeId.toUpperCase()}`);
        console.log(`[EXCHANGE ENGINE] 🔑 API Key: ${apiKey.slice(0, 10)}...`);
        this.initialized = true;
      } catch (err) {
        console.error('[EXCHANGE ENGINE] ❌ Error inicializando:', err.message);
      }
    } else {
      console.log(`[EXCHANGE ENGINE] 🟢 MODO ${executorMode} (${executorMode === 'LIVE' ? 'LIVE SIMULADO' : 'PAPER TRADING'})`);
      console.log(`[EXCHANGE ENGINE] ℹ️ Para activar LIVE REAL, configura LIVE_TRADING_ENABLED=true y EXECUTOR_MODE=LIVE en .env`);
      await this.initRedis();
    }
  }

  async initRedis() {
    try {
      const Redis = require('ioredis');
      this.redis = new Redis({
        host: process.env.REDIS_HOST || '127.0.0.1',
        port: process.env.REDIS_PORT || 6379,
        lazyConnect: true
      });
      
      this.redis.on('error', (err) => {
        if (err.message.includes('EPIPE') || err.code === 'EPIPE') {
          console.log('⚠️ [SAFE] Redis EPIPE error atrapado (exchangeEngine):', err.message);
        } else {
          console.error('[EXCHANGE ENGINE] Redis error:', err.message);
        }
      });
      this.redis.on('end', () => {
        console.log('⚠️ [SAFE] Redis conexión cerrada (exchangeEngine). ioredis reintentará automáticamente');
      });
      
      await this.redis.connect();
      console.log('[EXCHANGE ENGINE] ✅ Redis conectado para precios');
    } catch (e) {
      console.log('[EXCHANGE ENGINE] ⚠️ Redis no disponible, usando fallback');
    }
  }

  normalizeSymbol(symbol) {
    if (!symbol) return symbol;
    return symbol.replace(/USDT$/i, '/USDT');
  }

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

  async checkConnection() {
    if (!this.exchange) return false;
    try {
      await this.exchange.fetchTime();
      return true;
    } catch (e) {
      console.error(`[EXCHANGE ENGINE] ⚠️ Error de conexión: ${e.message}`);
      return false;
    }
  }

  async executeOrder(symbol, side, amount, price = null, orderType = 'MARKET', forceLive = false) {
    const executorMode = process.env.EXECUTOR_MODE || 'PAPER';
    const normalizeSymbolFn = (s) => s.replace(/USDT$/i, '/USDT');
    const normalized = normalizeSymbolFn(symbol);

    const isLiveMode = forceLive || (executorMode === 'LIVE' && (process.env.LIVE_TRADING_ENABLED === 'true' || process.env.LIVE_SHADOW_MODE === 'true'));

    if (!isLiveMode || !this.exchange) {
      let currentPrice = price;
      
      if (!currentPrice && this.redis) {
        const realPrice = await this.getRealPrice(symbol);
        if (realPrice) currentPrice = realPrice;
      }
      
      currentPrice = currentPrice || 1.0;
      
      const mockOrder = {
        id: `SIM-${Date.now()}-${Math.random().toString(36).substr(2, 6)}`,
        symbol: normalized,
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
      
      console.log(`[${executorMode} EXECUTION] 📝 Orden ${orderType} ${side} ${amount} ${normalized} @ $${currentPrice.toFixed(6)}`);
      return mockOrder;
    }

    try {
      console.log(`[${executorMode} EXECUTION] 🚀 Orden real en ${this.exchangeId}: ${side} ${amount} ${normalized}`);

      let order;
      const orderSide = side.toLowerCase();
      const orderAmount = parseFloat(amount);

      if (orderType === 'MARKET') {
        order = await this.exchange.createMarketOrder(normalized, orderSide, orderAmount);
      } else if (orderType === 'LIMIT' && price) {
        order = await this.exchange.createLimitOrder(normalized, orderSide, orderAmount, parseFloat(price));
      } else if (orderType === 'STOP_LOSS' && price) {
        // 🚨 PROTOCOLO DE SEGURIDAD ABSOLUTA: Entry + Stop-Loss
        // El sistema NO puede operar sin stop-loss duro en el exchange
        const stopPrice = parseFloat(price);
        if (!stopPrice || isNaN(stopPrice)) {
          throw new Error(`STOP_LOSS requiere stopPrice válido, recibido: ${price}`);
        }
        
        // PASO 1: ORDEN DE ENTRADA (Market)
        console.log(`[${executorMode} EXECUTION] 🎯 Paso 1: Entrada MARKET ${orderSide} ${orderAmount} ${normalized}`);
        const entryOrder = await this.exchange.createMarketOrder(normalized, orderSide, orderAmount);
        console.log(`[${executorMode} EXECUTION] ✅ Entrada llena: ${entryOrder.id}`);
        
        // PASO 2: ORDEN DE STOP LOSS (Stop Market con reduceOnly)
        const slSide = orderSide === 'buy' ? 'sell' : 'buy';
        
        console.log(`[${executorMode} EXECUTION] 🛡️ Paso 2: Stop-Loss ${slSide} @ ${stopPrice}`);
        
        const slParams = {
          stopPrice: stopPrice,
          reduceOnly: true,
          workingType: 'MARK_PRICE'
        };
        
        try {
          const slOrder = await this.exchange.createOrder(
            normalized,
            'STOP_MARKET',
            slSide,
            orderAmount,
            null,
            slParams
          );
          console.log(`[${executorMode} EXECUTION] ✅ Stop-Loss creado: ${slOrder.id} @ ${stopPrice}`);
          order = entryOrder;
        } catch (slError) {
          console.error(`[${executorMode} EXECUTION] ❌ CRÍTICO: Error al crear SL: ${slError.message}`);
          console.error(`[${executorMode} EXECUTION] ⚠️ La posición quedó abierta SIN STOP LOSS. ID: ${entryOrder.id}`);
          // En un sistema ideal, aquí cerraríamos la posición, pero por ahora lanzamos el error
          // para que el Executor sepa que la operación no fue exitosa en su totalidad.
          throw new Error(`Falla crítica en Stop-Loss: ${slError.message}. Posición ID ${entryOrder.id} abierta sin protección.`);
        }
      } else {
        throw new Error(`Tipo de orden no soportado: ${orderType}`);
      }

      console.log(`[${executorMode} EXECUTION] ✅ ID: ${order.id} | ${order.side} | ${order.amount} @ $${order.average || order.price}`);
      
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
      // ━━ SHADOW MODE: Manejo de errores reales de Testnet ━━
      const isShadowMode = process.env.LIVE_SHADOW_MODE === 'true' && executorMode === 'LIVE';
      const errorStr = error.message.toLowerCase();
      
      if (isShadowMode) {
        if (errorStr.includes('insufficient')) {
          console.error(`[SHADOW ERROR] ❌ InsufficientFunds - Fondea tu cuenta Testnet en https://testnet.binance.vision/`);
        } else if (errorStr.includes('rate limit') || errorStr.includes('too many')) {
          console.error(`[SHADOW ERROR] ⚠️ RateLimitExceeded - Esperando 60s...`);
          await new Promise(r => setTimeout(r, 60000));
        } else if (errorStr.includes('network') || errorStr.includes('timeout') || errorStr.includes('closed')) {
          console.error(`[SHADOW ERROR] 🌐 NetworkError/ConnectionClosed - Reintentando en 5s...`);
          await new Promise(r => setTimeout(r, 5000));
        } else if (errorStr.includes('balance')) {
          console.error(`[SHADOW ERROR] 💰 Balance error - Verifica tu API Key de Testnet`);
        }
      }
      
      console.error(`[${executorMode} EXECUTION] ❌ Error Crítico:`, error.message);
      throw error;
    }
  }

  isReady() {
    const executorMode = process.env.EXECUTOR_MODE || 'PAPER';
    if (executorMode === 'LIVE' && process.env.LIVE_TRADING_ENABLED === 'true') {
      return this.initialized && this.exchange !== null;
    }
    return true;
  }
}

export default new ExchangeEngine();