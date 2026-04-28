/**
 * ETHERAI PROP FIRM ENGINE v1.1 (MT5 BRIDGE)
 * ==========================================
 * Conexión Headless a MetaTrader 5 mediante MetaApi.cloud
 * Diseñado para Debian 13 (Linux)
 * 
 * @author EtherAI Lead Quant Architect
 * @date 2026-04-27
 */

import { createRequire } from 'module';
const require = createRequire(import.meta.url);

console.log('[DEBUG-PROP-FIRM] Loading with polyfills and createRequire v2');

let MetaApi = null;
import Redis from 'ioredis';

class PropFirmEngine {
  constructor() {
    this.token = process.env.META_API_TOKEN;
    this.accountId = process.env.META_API_ACCOUNT_ID;
    this.api = null;
    this.account = null;
    this.connection = null;
    this.initialized = false;
    this.redis = null;
    
    console.log(`[PROP-FIRM] 🦅 Iniciando Motor de Fondeo (MT5 Bridge)...`);
    // init() is called by executorAgent or manually, but we keep it here for backward compatibility
    // However, we will ensure it doesn't crash if credentials are missing
    this.init();
  }

  async init() {
    if (!this.token || !this.accountId) {
      console.log(`[PROP-FIRM] 🟡 Faltan credenciales (META_API_TOKEN / META_API_ACCOUNT_ID). Modo simulación activado.`);
      return;
    }

    try {
      // ━━ LAZY LOAD POLYFILLS & SDK ━━
      if (!MetaApi) {
        console.log('[DEBUG-PROP-FIRM] Loading MetaApi with headless polyfills...');
        if (typeof global.window === 'undefined') global.window = global;
        if (typeof global.navigator === 'undefined') global.navigator = { userAgent: 'node.js' };
        if (typeof global.document === 'undefined') {
          global.document = {
            createElement: () => ({ setAttribute: () => {}, style: {} }),
            getElementsByTagName: () => []
          };
        }
        MetaApi = require('metaapi.cloud-sdk');
      }

      this.api = new MetaApi.default(this.token);
      this.account = await this.api.metatraderAccountApi.getAccount(this.accountId);
      
      // Esperar a que la cuenta esté desplegada y conectada
      if (this.account.state !== 'DEPLOYED') {
        console.log(`[PROP-FIRM] 🔄 Desplegando cuenta en MetaApi...`);
        await this.account.deploy();
      }
      await this.account.waitConnected();
      
      this.connection = this.account.getRPCConnection();
      await this.connection.connect();
      await this.connection.waitSynchronized();
      
      this.initialized = true;
      console.log(`[PROP-FIRM] ✅ Conexión MT5 Establecida con Cuenta: ${this.accountId}`);
      
      this.initRedis();
    } catch (err) {
      console.error(`[PROP-FIRM] ❌ Error de conexión MetaApi:`, err.message);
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
          console.log('⚠️ [SAFE] Redis EPIPE error atrapado (propFirmEngine):', err.message);
        } else {
          console.error('[PROP-FIRM] Redis error:', err.message);
        }
      });
      this.redis.on('end', () => {
        console.log('⚠️ [SAFE] Redis conexión cerrada (propFirmEngine). ioredis reintentará automáticamente');
      });
      
      await this.redis.connect();
    } catch (e) {
      console.log(`[PROP-FIRM] ⚠️ Redis no disponible`);
    }
  }

  /**
   * Obtiene datos de la cuenta (Balance, Equity, Drawdown)
   */
  async getAccountData() {
    if (!this.initialized) return { balance: 0, equity: 0, margin: 0 };
    
    try {
      const accountInfo = await this.connection.getAccountInformation();
      
      // Publicar equidad en Redis para el RiskManager
      if (this.redis) {
        await this.redis.set('titanium:equity', accountInfo.equity.toFixed(2));
        await this.redis.set('titanium:balance', accountInfo.balance.toFixed(2));
      }

      return {
        balance: accountInfo.balance,
        equity: accountInfo.equity,
        margin: accountInfo.margin,
        freeMargin: accountInfo.freeMargin,
        leverage: accountInfo.leverage,
        broker: accountInfo.broker
      };
    } catch (err) {
      console.error(`[PROP-FIRM] ❌ Error getAccountInformation:`, err.message);
      return null;
    }
  }

  /**
   * Traduce símbolos de Cripto/Forex a la nomenclatura del Broker
   */
  mapSymbol(symbol) {
    const s = symbol.replace('/', '').toUpperCase();
    const mapping = {
      'BTCUSDT': 'BTCUSD',
      'ETHUSDT': 'ETHUSD',
      'XAUUSD': 'XAUUSD',
      'GOLD': 'XAUUSD'
    };
    
    const suffix = process.env.PROP_SYMBOL_SUFFIX || '';
    let mapped = mapping[s] || s;
    
    return mapped + suffix;
  }

  /**
   * Ajusta la cantidad (qty) a lotes permitidos por el broker
   */
  async calculateMT5Lots(symbol, amount) {
    try {
      const mappedSymbol = this.mapSymbol(symbol);
      const specification = await this.connection.getSymbolSpecification(mappedSymbol);
      
      let lots = parseFloat(amount);
      
      // Si es Oro (XAUUSD) y el Executor mandó Qty basada en 1:1, pero MT5 usa 1 lote = 100 onzas
      if (mappedSymbol.includes('XAU') && specification.contractSize === 100 && lots > 10) {
        lots = lots / 100; // Ajuste de contrato masivo
      }

      // Ajustar a límites del broker
      lots = Math.max(specification.minVolume, Math.min(specification.maxVolume, lots));
      
      // Redondear al step permitido (ej: 0.01)
      const step = specification.volumeStep || 0.01;
      lots = Math.floor(lots / step) * step;
      
      return parseFloat(lots.toFixed(2));
    } catch (err) {
      console.error(`[PROP-FIRM] ❌ Error calculando lotaje:`, err.message);
      return 0.01; 
    }
  }

  /**
   * Ejecuta orden en MT5 (Mismo contrato que MultiExchangeEngine)
   */
  async executeOrder(symbol, side, amount, price = null, orderType = 'MARKET', stopLoss = null, takeProfit = null) {
    if (!this.initialized) {
      const mockPrice = price || 2300;
      console.log(`[PROP-FIRM] 🟢 MODO SIMULACIÓN: ${side} ${symbol} ${amount} @ ${mockPrice}`);
      return { 
        orderId: 'SIM-' + Date.now(), 
        status: 'FILLED',
        filled: true,
        price: mockPrice,
        timestamp: Date.now()
      };
    }

    try {
      const mappedSymbol = this.mapSymbol(symbol);
      const action = side.toUpperCase() === 'BUY' ? 'BUY' : 'SELL';
      
      // 1. Calcular Lotes
      const lots = await this.calculateMT5Lots(symbol, amount);
      
      console.log(`[PROP-FIRM] 🚀 Enviando ${action} ${lots} lotes en ${mappedSymbol} (Type: ${orderType})`);

      let result;
      if (orderType === 'LIMIT' && price) {
        result = await this.connection.createLimitOrder(mappedSymbol, action, lots, parseFloat(price), stopLoss, takeProfit);
      } else {
        // MARKET por defecto
        result = await this.connection.createMarketOrder(mappedSymbol, action, lots, stopLoss, takeProfit);
      }

      console.log(`[PROP-FIRM] ✅ Orden Ejecutada Ticket: ${result.orderId}`);
      
      return {
        orderId: result.orderId,
        symbol: symbol,
        side: side.toLowerCase(),
        amount: lots,
        price: price || 0, // MetaApi result suele tener el precio de llenado
        status: 'FILLED',
        filled: true,
        timestamp: Date.now()
      };
    } catch (err) {
      console.error(`[PROP-FIRM] ❌ Error ejecutando orden MT5:`, err.message);
      throw err;
    }
  }

  /**
   * Cierra una posición por Ticket ID
   */
  async closePosition(positionId) {
    if (!this.initialized) return { status: 'closed' };
    try {
      const result = await this.connection.closePosition(positionId);
      return result;
    } catch (err) {
      console.error(`[PROP-FIRM] ❌ Error cerrando posición ${positionId}:`, err.message);
      throw err;
    }
  }
}

export default new PropFirmEngine();
