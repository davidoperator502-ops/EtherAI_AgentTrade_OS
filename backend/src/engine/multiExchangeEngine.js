/**
 * ETHERAI HYPERLIQUID ENGINE v14.0 — "L1-ONLY"
 * =============================================
 * [LEY 1] LIVE-ONLY: PAPER mode eliminado. Solo ejecución LIVE.
 * [LEY 2] Smart Router valida precios antes de enviar a Hyperliquid.
 * [LEY 4] SL/TP se colocan post-fill como órdenes condicionales en HL.
 * [LEY 5] Todas las secciones críticas referencian su LEY aplicable.
 * [LEY 6] Blacklist evita Data Bleed. OMNI-EXIT routing impide Ghost Trades.
 * 
 * BRAIN    → OKX         → fetchOHLCV, fetchTicker, fetchOrderBook (datos)
 * L1 EXEC  → HYPERLIQUID → createOrder (comisión 0.035% Taker)
 * 
 * Bybit ELIMINADO. Solo Hyperliquid.
 * 
 * @author EtherAI Lead AI Architect + Comandante Davicho
 * @date 2026-05-07
 */

import ccxt from 'ccxt';
import { config as dotenvConfig } from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import { calculateDynamicLeverage } from './leverageEngine.js';
import { getSharedClient } from '../utils/redisClient.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenvConfig({ path: path.resolve(__dirname, '../../.env.local') });

const HL_TAKER_FEE = parseFloat(process.env.HYPERLIQUID_TAKER_FEE) || 0.00035;

class MultiExchangeEngine {
  constructor() {
    this.brain = null;
    this.hyperliquid = null;
    this.redis = null;
    this.initialized = false;
    this.executorMode = 'LIVE';
    
    console.log(`[HYPERLIQUID ENGINE] 🧠🚀 Modo: ${this.executorMode}`);
    console.log(`[HYPERLIQUID ENGINE] Brain (Datos):   OKX`);
    console.log(`[HYPERLIQUID ENGINE] L1 Exec: HYPERLIQUID (0.035%)`);
    
    this.init();
  }

  async init() {
    try {
      // BRAIN: OKX (datos de mercado)
      this.brain = new ccxt.okx({ enableRateLimit: true });
      
      try {
        await this.brain.fetchTime();
        console.log(`[HYPERLIQUID ENGINE] ✅ BRAIN (OKX) conectado`);
      } catch (e) {
        console.log(`[HYPERLIQUID ENGINE] ⚠️ BRAIN (OKX) sin conexión: ${e.message}`);
      }

      // L1: HYPERLIQUID (ejecución)
      const hlWallet = process.env.HYPERLIQUID_WALLET_ADDRESS;
      const hlKey = process.env.HYPERLIQUID_PRIVATE_KEY;

      if (hlWallet && hlKey) {
        try {
          this.hyperliquid = new ccxt.hyperliquid({
            walletAddress: hlWallet,
            privateKey: hlKey,
            enableRateLimit: true,
            options: { defaultSlippage: 0.05 },
          });
          await this.hyperliquid.loadMarkets();
          
          const hlSymbols = Object.keys(this.hyperliquid.markets);
          if (this.redis && hlSymbols.length > 0) {
            try {
              await this.redis.sadd('hyperliquid:symbols', ...hlSymbols);
              await this.redis.expire('hyperliquid:symbols', 86400);
            } catch (_) {}
          }
          
          console.log(`[HYPERLIQUID ENGINE] ✅ L1 (HYPERLIQUID) activo — ${hlSymbols.length} mercados`);
          this.muscle = true;
        } catch (e) {
          console.log(`[HYPERLIQUID ENGINE] ❌ HYPERLIQUID no disponible: ${e.message}`);
        }
      } else {
        console.log(`[HYPERLIQUID ENGINE] ❌ HYPERLIQUID_WALLET_ADDRESS y HYPERLIQUID_PRIVATE_KEY requeridos`);
      }

      this.initRedis();
      this.initialized = true;
      console.log(`[HYPERLIQUID ENGINE] ✅ Sistema listo`);

    } catch (err) {
      console.error(`[HYPERLIQUID ENGINE] ❌ Error init:`, err.message);
    }
  }

  async initRedis() {
    try {
      this.redis = getSharedClient();
      console.log('[HYPERLIQUID ENGINE] ✅ Redis conectado');
    } catch (err) {
      console.warn('[HYPERLIQUID ENGINE] ⚠️ Redis:', err.message);
    }
  }

  // BRAIN METHODS (OKX)
  async fetchOHLCV(symbol, timeframe = '5m', limit = 100) {
    if (!this.brain) throw new Error('BRAIN (OKX) no inicializado');
    try {
      return await this.brain.fetchOHLCV(symbol, timeframe, undefined, limit);
    } catch (err) {
      console.error(`[BRAIN] ❌ fetchOHLCV: ${err.message}`);
      throw err;
    }
  }

  async fetchTicker(symbol) {
    if (!this.brain) throw new Error('BRAIN (OKX) no inicializado');
    try {
      return await this.brain.fetchTicker(symbol);
    } catch (err) {
      console.error(`[BRAIN] ❌ fetchTicker: ${err.message}`);
      throw err;
    }
  }

  async fetchOrderBook(symbol, limit = 20) {
    if (!this.brain) throw new Error('BRAIN (OKX) no inicializado');
    try {
      return await this.brain.fetchOrderBook(symbol, limit);
    } catch (err) {
      console.error(`[BRAIN] ❌ fetchOrderBook: ${err.message}`);
      throw err;
    }
  }

  // UTILITY
  _normalizeSymbol(s) {
    let sym = String(s || '').trim().toUpperCase();
    sym = sym.replace(/:\w+$/, '');
    if (sym.includes('/')) {
      const parts = sym.split('/');
      if (parts[1] === 'USDT') return `${sym}:USDT`;
      return sym;
    }
    if (sym.endsWith('USDT')) {
      const base = sym.slice(0, -4);
      return `${base}/USDT:USDT`;
    }
    return sym;
  }

  _normalizeSymbolForHyperliquid(s) {
    let sym = String(s || '').trim().toUpperCase();
    sym = sym.replace(/:\w+$/, '');
    if (sym.includes('/')) {
      const parts = sym.split('/');
      if (parts[1] === 'USDT') return `${parts[0]}/USDC:USDC`;
      return sym;
    }
    if (sym.endsWith('USDT')) {
      const base = sym.slice(0, -4);
      return `${base}/USDC:USDC`;
    }
    return sym;
  }

  _normalizeSide(side) {
    const s = String(side || '').toLowerCase();
    if (s === 'long' || s === 'buy') return 'buy';
    if (s === 'short' || s === 'sell') return 'sell';
    return 'buy';
  }

  // ━━ GHOST SNIPER ELITE v1.0 — MAKER PRIMITIVES [LEY 5][LEY 6] ━━

  _calcImbalance(orderbook) {
    try {
      const bids = orderbook.bids || [];
      const asks = orderbook.asks || [];
      let bidVol = 0, askVol = 0;
      const depth = Math.min(10, bids.length, asks.length);
      for (let i = 0; i < depth; i++) {
        bidVol += parseFloat(bids[i][1] || 0);
        askVol += parseFloat(asks[i][1] || 0);
      }
      const total = bidVol + askVol;
      return total > 0 ? (bidVol - askVol) / total : 0;
    } catch (_) { return 0; }
  }

  calculateOptimalMakerPrice(symbol, side, bestBid, bestAsk, volatility, orderbookImbalance = 0, qValue = 0) {
    const spread = bestAsk - bestBid;
    if (spread <= 0) return side === 'buy' ? bestBid : bestAsk;

    // [FASE Q] Si Q < -1.0, skip maker entirely
    if (qValue < -1.0) return null;

    let volFactor = Math.max(0.2, 1 - Math.min(volatility * 10, 0.8));
    // [v19.4] HYBRID OFFSET & ZERO-FEE RADAR: absoluto para tight spreads, porcentual para wide
    let baseOffset;
    let currentTickSize = 0;
    if (spread < 0.0005) {
      currentTickSize = bestAsk > 1000 ? 0.1 : bestAsk > 100 ? 0.01 : bestAsk > 1 ? 0.001 : bestAsk > 0.1 ? 0.0001 : 0.00001;
      baseOffset = currentTickSize * 1; // v19.4: 3→1 tick — 3 ticks cruza el spread en mercados líquidos
    } else {
      baseOffset = spread * 0.35 * volFactor;
    }

    // [FASE Q] Ajustar offset según Q-Value
    if (qValue > 0.5) {
      baseOffset *= 0.6; // más agresivo — Q alta indica buena fill rate
    } else if (qValue < -0.3) {
      baseOffset *= 0.8; // v18.6: 1.3→0.8 — Q negativa no debe hacer más conservador, al revés
    }

    // [v19.4] ZERO-FEE RADAR: debug logging obligatorio
    console.log(`📡 [ZERO-FEE RADAR] ${symbol.replace('/USDC:USDC', 'USDT')} | Bid: $${bestBid.toFixed(4)} | Ask: $${bestAsk.toFixed(4)} | Spread: ${(spread * 100 / ((bestBid + bestAsk) / 2)).toFixed(3)}% | TickSize: $${currentTickSize || 'N/A'} | Offset: $${baseOffset.toFixed(4)}`);

    let imbalanceSkew = 0;
    if (Math.abs(orderbookImbalance) > 0.3) {
      imbalanceSkew = spread * 0.10 * Math.min(Math.abs(orderbookImbalance), 0.8);
    }

    if (side === 'buy') {
      let price = bestBid + baseOffset;
      if (orderbookImbalance > 0.3) price += imbalanceSkew;
      return Math.min(price, bestAsk - (spread * 0.01));
    }
    let price = bestAsk - baseOffset;
    if (orderbookImbalance < -0.3) price -= imbalanceSkew;
    return Math.max(price, bestBid + (spread * 0.01));
  }

  getDynamicTimeout(atrValue, avgATR14, currentPrice) {
    if (atrValue <= 0 || currentPrice <= 0) return 8000;
    const atrRatio = avgATR14 > 0 ? atrValue / avgATR14 : 1;
    if (atrRatio > 2.0) return 5000;
    if (atrRatio > 1.5) return 7000;
    if (atrRatio < 0.5) return 12000;
    return 9000;
  }

  // EXECUTE ORDER — HYPERLIQUID ÚNICO [LEY 1][L1-PURIST]
  async executeOrder(symbol, side, amount, price = null, orderType = 'MARKET', stopLoss = null, takeProfit = null, atrValue = 0, avgATR14 = 0, exchangeId = 'hyperliquid') {
    // [LEY 1][L1-PURIST] Hard-Lock: Solo Hyperliquid para ejecución
    if (exchangeId !== 'hyperliquid') {
      throw new Error(`[L1-PURIST] EJECUCIÓN BLOQUEADA: exchangeId="${exchangeId}" no permitido. El CEO ha prohibido operar fuera de Hyperliquid.`);
    }
    const BLACKLIST = [
      'ZECUSDT', 'PIXELUSDT', 'NEOUSDT', 'IOTAUSDT', 'CRVUSDT', 'AXSUSDT',
      'ZEC/USDT', 'PIXEL/USDT', 'NEO/USDT', 'IOTA/USDT', 'CRV/USDT', 'AXS/USDT',
      'PEPEUSDT', '1000PEPEUSDT', 'SHIBUSDT', '1000SHIBUSDT',
      'PEPE/USDT', '1000PEPE/USDT', 'SHIB/USDT', '1000SHIB/USDT'
    ];
    const rawCheck = symbol.replace('/', '').replace(':USDT', '');
    if (BLACKLIST.includes(symbol) || BLACKLIST.includes(rawCheck)) {
      console.log(`⚠️ [BLACKLIST] ${symbol} BANEADO. ABORTANDO.`);
      return null;
    }

    if (!this.hyperliquid) {
      console.error(`[HYPERLIQUID] ❌ Hyperliquid no disponible`);
      return null;
    }

    const hlSymbol = this._normalizeSymbolForHyperliquid(symbol);
    if (!this.hyperliquid.markets || !this.hyperliquid.markets[hlSymbol]) {
      console.error(`[HYPERLIQUID] ❌ Símbolo no soportado en HL: ${hlSymbol}`);
      return null;
    }

    try {
      const result = await this._hyperliquidExecuteOrder(
        hlSymbol, this._normalizeSide(side), amount, price, orderType, stopLoss, takeProfit, atrValue, avgATR14
      );
      if (result) {
        result.exchange = 'hyperliquid';
        this.redis?.incr('metrics:trades:hyperliquid').catch(() => {});
      }
      return result;
    } catch (error) {
      console.error(`[HYPERLIQUID] ❌ Error ejecutando ${symbol}: ${error.message}`);
      return null;
    }
  }

  async _hyperliquidExecuteOrder(symbol, side, amount, price = null, orderType = 'MARKET', stopLoss = null, takeProfit = null, atrValue = 0, avgATR14 = 0) {
    return this._withRetry(() => this.__hyperliquidExecuteOrderInner(symbol, side, amount, price, orderType, stopLoss, takeProfit, atrValue, avgATR14), 'HYPERLIQUID', 3);
  }

  async __hyperliquidExecuteOrderInner(symbol, side, amount, price = null, orderType = 'MARKET', stopLoss = null, takeProfit = null, atrValue = 0, avgATR14 = 0) {
    const maxLeverage = parseInt(process.env.MAX_LEVERAGE) || 10;
    let dynamicLeverage = maxLeverage;
    
    let marketPrice = price ? parseFloat(price) : null;
    if (!marketPrice || marketPrice <= 0) {
      try {
        const ticker = await this.hyperliquid.fetchTicker(symbol);
        marketPrice = ticker.last || ticker.close || ticker.ask;
      } catch (_) {}
    }

    try {
      if (atrValue > 0 && avgATR14 > 0) {
        dynamicLeverage = calculateDynamicLeverage(atrValue, avgATR14, marketPrice);
      }
      await this.hyperliquid.setLeverage(Math.min(dynamicLeverage, maxLeverage), symbol);
    } catch (_) {}

    let safeAmount;
    try {
      safeAmount = parseFloat(this.hyperliquid.amountToPrecision(symbol, amount));
    } catch (e) {
      safeAmount = parseFloat(amount);
    }

    const slValue = (stopLoss && parseFloat(stopLoss) > 0) ? parseFloat(stopLoss) : null;
    const tpValue = (takeProfit && parseFloat(takeProfit) > 0) ? parseFloat(takeProfit) : null;

    let order;
    if (orderType === 'MARKET' || orderType === 'STOP_LOSS') {
      let marketPrice = price ? parseFloat(price) : null;
      if (!marketPrice || marketPrice <= 0) {
        try {
          const ticker = await this.hyperliquid.fetchTicker(symbol);
          marketPrice = ticker.last || ticker.close || ticker.ask;
        } catch (tickerErr) {
          console.warn(`[HYPERLIQUID] ⚠️ Sin precio referencia: ${tickerErr.message}`);
        }
      }
      order = await this.hyperliquid.createMarketOrder(symbol, side, safeAmount, marketPrice);
    } else if (orderType === 'LIMIT' && price) {
      let safePrice;
      try {
        safePrice = parseFloat(this.hyperliquid.priceToPrecision(symbol, price));
      } catch (e) {
        safePrice = parseFloat(price);
      }
      order = await this.hyperliquid.createLimitOrder(symbol, side, safeAmount, safePrice);
    } else if (orderType === 'LIMIT_MAKER' && price) {
      // GHOST SNIPER — Post-Only limit with user-specified price (no dynamic calc)
      let safeMakerPrice;
      try {
        safeMakerPrice = parseFloat(this.hyperliquid.priceToPrecision(symbol, price));
      } catch (e) {
        safeMakerPrice = parseFloat(price);
      }
      try {
        order = await this.hyperliquid.createOrder(symbol, 'limit', side, safeAmount, safeMakerPrice, { postOnly: true });
        const isFilled = order && (order.status === 'closed' || order.status === 'FILLED' || order.filled);
        console.log(`[GHOST-SNIPER] ${isFilled ? '✅ MAKER FILLED' : '📌 MAKER PLACED'} | ${symbol} | ${side} | ${safeAmount} @ $${safeMakerPrice}${isFilled ? '' : ' (resting)'}`);
      } catch (err) {
        const isPostOnlyReject = err?.message?.match(/post.?only|would.?cross|immediately.?match|Alo/i);
        if (isPostOnlyReject) {
          console.log(`[GHOST-SNIPER] ↻ POST-ONLY REJECTED | ${symbol} | price: $${safeMakerPrice} | recalculating...`);
          return {
            status: 'POST_ONLY_REJECTED',
            price: safeMakerPrice, symbol, side, amount: safeAmount,
            _makerDebug: { makerPrice: safeMakerPrice }
          };
        }
        throw err;
      }
    } else if (orderType === 'LIMIT_MAKER_DYNAMIC') {
      // ━━ GHOST SNIPER ELITE v1.0 — DYNAMIC MAKER ORDER [LEY 5] ━━
      // [FASE Q] Leer Q-Value para ajuste dinámico de offset
      let ghostQ = 0;
      try {
        // v18.6: Normalizar a SYMBOLUSDT para que coincida con el formato de ghostSniperEntry/updateGhostSniperQLearning
        const baseSymbol = symbol.replace(/\/.*$/, '').replace(/USDC|:.*$/i, '') + 'USDT';
        const qRaw = await this.redis.hget('selflearning:q_table', `ghost:${baseSymbol}`);
        ghostQ = qRaw ? parseFloat(qRaw) : 0;
      } catch (_) {}
      let makerPrice;
      let volatility = 0.01;
      let imbalance = 0;
      try {
        // v18.6: Usar Hyperliquid (no OKX) — el símbolo normalizado no existe en OKX
        const ob = await this.hyperliquid.fetchOrderBook(symbol, 10);
        const bestBid = ob.bids?.[0]?.[0] || 0;
        const bestAsk = ob.asks?.[0]?.[0] || 0;
        volatility = (atrValue > 0 && marketPrice > 0) ? atrValue / marketPrice : 0.01;
        imbalance = this._calcImbalance(ob);
        makerPrice = this.calculateOptimalMakerPrice(symbol, side, bestBid, bestAsk, volatility, imbalance, ghostQ);
      } catch (_) {
        makerPrice = price || marketPrice;
      }
      // [FASE Q] Q < -1.0 → saltar Maker directo a fallback
      if (makerPrice === null) {
        return {
          status: 'Q_SKIP_MAKER',
          price: 0, symbol, side, amount: safeAmount,
          _qValue: ghostQ,
          _makerDebug: { qValue: ghostQ, reason: 'Q_TABLE_SKIP' }
        };
      }
      let safeMakerPrice;
      try {
        safeMakerPrice = parseFloat(this.hyperliquid.priceToPrecision(symbol, makerPrice));
      } catch (e) {
        safeMakerPrice = parseFloat(makerPrice);
      }
      try {
        order = await this.hyperliquid.createOrder(symbol, 'limit', side, safeAmount, safeMakerPrice, { postOnly: true });
        const isFilled = order && (order.status === 'closed' || order.status === 'FILLED' || order.filled);
        console.log(`[GHOST-SNIPER] ${isFilled ? '✅ MAKER FILLED' : '📌 MAKER PLACED'} | ${symbol} | ${side} | ${safeAmount} @ $${safeMakerPrice}${isFilled ? '' : ' (resting)'}`);
      } catch (err) {
        const isPostOnlyReject = err?.message?.match(/post.?only|would.?cross|immediately.?match|Alo/i);
        if (isPostOnlyReject) {
          console.log(`[GHOST-SNIPER] ↻ POST-ONLY REJECTED | ${symbol} | price: $${safeMakerPrice} | recalculating...`);
          return {
            status: 'POST_ONLY_REJECTED',
            price: safeMakerPrice,
            symbol,
            side,
            amount: safeAmount,
            _makerDebug: { makerPrice: safeMakerPrice, volatility, bestBid: makerPrice }
          };
        }
        throw err;
      }
    } else {
      throw new Error(`Tipo de orden no soportado: ${orderType}`);
    }

    const isActuallyFilled = order && (order.status === 'closed' || order.status === 'FILLED' || order.filled);
    const isLimitMaker = orderType === 'LIMIT_MAKER' || orderType === 'LIMIT_MAKER_DYNAMIC';
    console.log(`[HYPERLIQUID] ✅ ID: ${order.id} | ${order.side} | ${order.amount} @ $${order.average || order.price}${isLimitMaker && !isActuallyFilled ? ' (resting — SL/TP skipped)' : ''}`);

    // [LEY 4] Only attach SL/TP on actual fills—not on resting limit maker orders
    if (isLimitMaker && !isActuallyFilled) {
      return order;
    }

    // Post-fill SL/TP
    const closeSide = side === 'buy' ? 'sell' : 'buy';
    const filledAmount = parseFloat(order.filled || order.amount || safeAmount);
    let safeFillAmount;
    try {
      safeFillAmount = parseFloat(this.hyperliquid.amountToPrecision(symbol, filledAmount));
    } catch (e) {
      safeFillAmount = filledAmount;
    }

    if (slValue && slValue > 0) {
      try {
        let safeSlPrice;
        try {
          safeSlPrice = parseFloat(this.hyperliquid.priceToPrecision(symbol, slValue));
        } catch (e) {
          safeSlPrice = slValue;
        }
        await this.hyperliquid.createOrder(symbol, 'stop', closeSide, safeFillAmount, safeSlPrice, {
          stopPrice: safeSlPrice, reduceOnly: true, triggerType: 'mark',
        });
        console.log(`[HYPERLIQUID] 🛡️ SL: $${safeSlPrice}`);
      } catch (slErr) {
        console.error(`[HYPERLIQUID] ⚠️ Error SL: ${slErr.message}`);
      }
    }

    if (tpValue && tpValue > 0) {
      try {
        let safeTpPrice;
        try {
          safeTpPrice = parseFloat(this.hyperliquid.priceToPrecision(symbol, tpValue));
        } catch (e) {
          safeTpPrice = tpValue;
        }
        await this.hyperliquid.createOrder(symbol, 'limit', closeSide, safeFillAmount, safeTpPrice, {
          postOnly: true, reduceOnly: true,
        });
        console.log(`[HYPERLIQUID] 🎯 TP: $${safeTpPrice}`);
      } catch (tpErr) {
        console.error(`[HYPERLIQUID] ⚠️ Error TP: ${tpErr.message}`);
      }
    }

    return {
      id: order.id, symbol: order.symbol, side: order.side,
      amount: order.amount, price: order.average || order.price,
      average: order.average || order.price, status: order.status,
      timestamp: order.timestamp, datetime: order.datetime
    };
  }

  async _withRetry(fn, label, maxRetries = 3) {
    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      try {
        return await fn();
      } catch (err) {
        const isRetryable = err?.statusCode >= 500 ||
                            err?.message?.includes('timeout') ||
                            err?.message?.includes('ECONNRESET') ||
                            err?.message?.includes('rate limit') ||
                            err?.message?.includes('502') ||
                            err?.message?.includes('503') ||
                            err?.message?.includes('Gateway') ||
                            err?.message?.includes('Service Unavailable');
        if (attempt === maxRetries || !isRetryable) throw err;
        const delay = Math.min(1000 * Math.pow(2, attempt - 1), 10000);
        console.log(`[RETRY] ${label} attempt ${attempt}/${maxRetries} — ${err.message.substring(0, 80)} — ${delay}ms`);
        await new Promise(r => setTimeout(r, delay));
      }
    }
  }

  isReady() {
    return this.initialized && this.hyperliquid !== null;
  }

  async checkConnection() {
    const status = { brain: false, hyperliquid: false };
    if (this.brain) {
      try { await this.brain.fetchTime(); status.brain = true; } catch (_) {}
    }
    if (this.hyperliquid) {
      try { await this.hyperliquid.fetchTime(); status.hyperliquid = true; } catch (_) {}
    }
    return status;
  }

  // POSITION MANAGEMENT
  async fetchOpenPositions(exchange = 'hyperliquid') {
    if (!this.hyperliquid) return [];
    try {
      const positions = await this.hyperliquid.fetchPositions();
      return positions
        .filter(p => parseFloat(p.size || p.contracts || 0) > 0)
        .map(pos => ({
          symbol: pos.symbol,
          normalizedSymbol: pos.symbol,
          side: pos.side || (pos.direction || '').toLowerCase(),
          size: parseFloat(pos.size || pos.contracts || 0),
          entryPrice: parseFloat(pos.entryPrice || 0),
          unrealisedPnl: parseFloat(pos.unrealisedPnl || pos.unrealizedPnl || 0),
          stopLoss: parseFloat(pos.stopLoss || 0),
          takeProfit: parseFloat(pos.takeProfit || 0),
          exchange: 'hyperliquid',
        }));
    } catch (err) {
      console.error(`[HYPERLIQUID] ❌ fetchOpenPositions: ${err.message}`);
      return [];
    }
  }

  async updateTradingStop(symbol, side, stopLoss, takeProfit = null, entryPrice = null, exchange = 'hyperliquid') {
    if (!this.hyperliquid) return false;
    const normalizedSide = this._normalizeSide(side);
    const closeSide = normalizedSide === 'buy' ? 'sell' : 'buy';

    try {
      const currentPrice = await this.getRealPrice(symbol);
      const basePrice = entryPrice ? parseFloat(entryPrice) : null;
      const slPrice = parseFloat(stopLoss);

      if (normalizedSide === 'buy') {
        if (currentPrice && currentPrice > 0 && slPrice >= currentPrice) return false;
        if (basePrice && basePrice > 0 && slPrice >= basePrice) return false;
      } else {
        if (currentPrice && currentPrice > 0 && slPrice <= currentPrice) return false;
        if (basePrice && basePrice > 0 && slPrice <= basePrice) return false;
      }

      let posAmount;
      try {
        const positions = await this.hyperliquid.fetchPositions([symbol]);
        const pos = positions.find(p => parseFloat(p.contracts || p.contractSize || 0) > 0);
        posAmount = pos ? parseFloat(pos.contracts || pos.contractSize || 0) : null;
      } catch (_) {}
      if (!posAmount || posAmount <= 0) {
        console.warn(`[HL-TRAIL] ⚠️ Sin posición para ${symbol}`);
        return 'no_position';
      }

      const openOrders = await this.hyperliquid.fetchOpenOrders(symbol);
      for (const o of openOrders) {
        if (o.type === 'stop' || o.stopPrice) {
          try { await this.hyperliquid.cancelOrder(o.id, symbol); } catch (_) {}
        }
      }

      let safeSlPrice;
      try { safeSlPrice = parseFloat(this.hyperliquid.priceToPrecision(symbol, slPrice)); } catch (e) { safeSlPrice = slPrice; }
      let safeAmount;
      try { safeAmount = parseFloat(this.hyperliquid.amountToPrecision(symbol, posAmount)); } catch (e) { safeAmount = posAmount; }

      await this.hyperliquid.createOrder(symbol, 'stop', closeSide, safeAmount, safeSlPrice, {
        stopPrice: safeSlPrice, reduceOnly: true, triggerType: 'mark',
      });
      console.log(`[HL-TRAIL] ✅ SL movido a $${safeSlPrice} para ${symbol}`);
      return true;
    } catch (e) {
      console.error(`[HL-TRAIL] ❌ Error: ${e.message}`);
      return false;
    }
  }

  async closePosition(symbol, side, amount, exchange = 'hyperliquid') {
    if (!this.hyperliquid) return { status: 'no_hyperliquid' };
    const closeSide = this._normalizeSide(side) === 'buy' ? 'sell' : 'buy';
    const hlSymbol = this._normalizeSymbolForHyperliquid(symbol);
    let safeAmount, marketPrice;

    try { safeAmount = parseFloat(this.hyperliquid.amountToPrecision(hlSymbol, amount)); } catch (e) { safeAmount = parseFloat(amount); }

    const positionExists = await this._positionExistsOnExchange(hlSymbol);
    if (!positionExists) {
      console.warn(`[HL-CLOSE] ⚠️ Saltando cierre de ${hlSymbol} — sin posición en exchange`);
      return { status: 'already_closed', symbol: hlSymbol };
    }

    try { marketPrice = await this.getRealPrice(symbol); } catch (_) {}
    if (!marketPrice) {
      try {
        const pos = (await this.hyperliquid.fetchPositions([hlSymbol])).find(p => parseFloat(p.contracts || 0) > 0);
        marketPrice = pos ? parseFloat(pos.markPrice || pos.lastPrice) : null;
      } catch (_) {}
    }
    try {
      const order = await this.hyperliquid.createMarketOrder(hlSymbol, closeSide, safeAmount, marketPrice, { reduceOnly: true });
      console.log(`[HL-CLOSE] ✅ ${closeSide} ${safeAmount} ${hlSymbol} @ ${marketPrice || 'MARKET'}`);
      return order;
    } catch (e) {
      if (e.message && e.message.includes('Reduce only order would increase position')) {
        console.warn(`[HL-CLOSE] ⚠️ ${hlSymbol} ya cerrada (race condition) — tratando como already_closed`);
        return { status: 'already_closed', symbol: hlSymbol };
      }
      console.error(`[HL-CLOSE] ❌ Error: ${e.message}`);
      return null;
    }
  }

  async _positionExistsOnExchange(hlSymbol) {
    try {
      const positions = await this.hyperliquid.fetchPositions([hlSymbol]);
      return positions.some(p => parseFloat(p.contracts || p.size || 0) > 0);
    } catch (_) {
      return true;
    }
  }

  async getRealPrice(symbol) {
    if (!this.redis) return null;
    try {
      const normalized = symbol.replace('/', '').replace('USDT', 'USDT');
      const price = await this.redis.get(`current_price:${normalized}`);
      return price ? parseFloat(price) : null;
    } catch (_) { return null; }
  }

  // ━━ v15.10 OPERATION UMBILICAL CORD ━━
  async getHyperliquidBalance() {
    if (!this.hyperliquid) return null;
    try {
      const balance = await this.hyperliquid.fetchBalance();
      // En Hyperliquid CCXT, el total se reporta usualmente en USDC o USDT
      const total = balance?.total?.USDC || balance?.total?.USDT || 0;
      return parseFloat(total);
    } catch (err) {
      console.error(`[HYPERLIQUID] ❌ getHyperliquidBalance: ${err.message}`);
      return null;
    }
  }
}

export default new MultiExchangeEngine();
