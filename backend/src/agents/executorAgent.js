import multiExchangeEngine from '../engine/multiExchangeEngine.js';
import propFirmEngine from '../engine/propFirmEngine.js';
import Redis from 'ioredis';
import { 
  calculateTitaniumPositionSize, 
  syncTitaniumState, 
  updateTitaniumState,
  updateStairLock,
  loadStairLock,
  currentBalance,
  highWaterMark,
  BERSERKER_CONFIG,
  logBerserkerTelemetry
} from './riskManager.js';

const log = (msg, d = '') => console.log(`[${new Date().toISOString()}] [EXECUTOR:${EXECUTOR_MODE}] ${msg}`, d || '');

const EXECUTOR_MODE = process.env.EXECUTOR_MODE || 'PAPER';
const PROP_FIRM_ENABLED = process.env.PROP_FIRM_ENABLED === 'true';
const REDIS_PREFIX = EXECUTOR_MODE === 'LIVE' ? 'executor:live' : 'executor:paper';
const OPEN_TRADES_SET = `${REDIS_PREFIX}:open_trades`;

// ━━ OMNI-RECOVERY V7.2: BLINDAJE GLOBAL ━━
process.on('unhandledRejection', (reason, promise) => {
  log(`🚨 [FATAL] Unhandled Rejection:`, reason);
  // No matamos el proceso, dejamos que el health check intente sanar si es conexión
});

process.on('uncaughtException', (err) => {
  log(`🚨 [FATAL] Uncaught Exception:`, err.message);
  if (!err.message.includes('closed') && !err.message.includes('ECONNRESET')) {
    // Si no es un error de conexión conocido, mejor salir para que PM2 reinicie
    // pero intentando un shutdown limpio.
    gracefulShutdown('UNCAUGHT_EXCEPTION');
  }
});

// ━━ Omni-Volatility Asimétrica v7.0 ━━
// PAPER: 50 trades (Aspiradora Masiva) | LIVE: 15 trades (Francotirador Élite)
// BERSERKER: x10 con 3 órdenes límite si volumen institucional alto
const MAX_CONCURRENT_TRADES = parseInt(
  process.env.MAX_CONCURRENT_TRADES 
  || (EXECUTOR_MODE === 'LIVE' ? 5 : 5)  // 5 trades max for both modes
);
const POSITION_SIZE_USD = parseFloat(process.env.POSITION_SIZE_USD || '20');  // $20 per trade for $100 capital / 5 max
const STALE_TRADE_THRESHOLD_MS = 24 * 60 * 60 * 1000;
const MAX_LEVERAGE = parseInt(process.env.MAX_LEVERAGE || '2');

// ━━ OMNI-RECOVERY V7.1 ━━
let isShuttingDown = false;
let activeTradeWrites = 0;

// Función para backoff exponencial
async function executeWithRetry(symbol, direction, qty, price, type, isLive, maxRetries = 5, sl = null, tp = null) {
  let attempt = 0;
  let delay = 1000; // 1s
  
  while (attempt <= maxRetries) {
    try {
      // ━━ PROP FIRM INJECTION ━━
      if (PROP_FIRM_ENABLED && isLive) {
        log(`[PROP FIRM] 🌉 Redirigiendo orden a MT5...`);
        return await propFirmEngine.executeOrder(symbol, direction, qty, price, type, sl, tp);
      }
      return await multiExchangeEngine.executeOrder(symbol, direction, qty, price, type, isLive);
    } catch (e) {
      const errorMsg = e.message ? e.message.toLowerCase() : '';
      const isConnectionError = errorMsg.includes('closed') || 
                                errorMsg.includes('socket') || 
                                errorMsg.includes('timeout') ||
                                errorMsg.includes('network') ||
                                errorMsg.includes('econnreset');
      
      if (!isConnectionError || attempt === maxRetries) {
        log(`❌ [RETRY] Error fatal o máximo de reintentos: ${e.message}`);
        throw e;
      }
      
      attempt++;
      log(`🔄 [RETRY] Falló Binance API (Intento ${attempt}/${maxRetries}): ${e.message}`);
      log(`⏳ [RETRY] Backoff: Esperando ${delay}ms...`);
      await new Promise(r => setTimeout(r, delay));
      delay *= 2; // Exponencial: 1s, 2s, 4s, 8s, 16s
    }
  }
}

// ━━ OMNI-BERSERKER V9.0 CONFIG ━━
const BERSERKER_MODE = process.env.BERSERKER_MODE === 'true';
const BERSERKER_LEVERAGE = BERSERKER_MODE ? BERSERKER_CONFIG.LEVERAGE_BONUS : MAX_LEVERAGE;
const BERSERKER_LIMIT_ORDERS = BERSERKER_CONFIG.LIMIT_ORDERS;
const ORDER_DIST = BERSERKER_CONFIG.ORDER_DISTRIBUTION;

// ━━ OMNI-BERSERKER V9.0: Función de Órdenes Límite Fraccionadas ━━
// Infiltración Maker: 3 órdenes límite en vez de mercado
async function executeBerserkerLimitOrders(symbol, direction, totalQuantity, entryPrice, stopLoss, orderBlockData, takeProfit = null) {
  const results = [];
  const filledQty = { total: 0, prices: [] };
  
  // Distribución: 30% inicio, 30% medio, 40% profundo
  const orderPrices = [];
  
  if (direction === 'buy' || direction === 'LONG') {
    // Para LONG: precios por debajo del entry, dentro del Order Block
    const buffer = entryPrice * BERSERKER_CONFIG.ORDER_BLOCK_BUFFER_PCT;
    const blockTop = orderBlockData?.top || entryPrice;
    const blockBottom = orderBlockData?.bottom || (entryPrice * 0.995);
    
    // Orden 1 (30%): Inicio del bloque (más cerca del top)
    orderPrices.push(blockTop - buffer * 2);
    // Orden 2 (30%): Medio del bloque
    orderPrices.push((blockTop + blockBottom) / 2);
    // Orden 3 (40%): Extremo profundo (más cerca del bottom)
    orderPrices.push(blockBottom + buffer);
  } else {
    // Para SHORT: precios por encima del entry, dentro del Order Block
    const buffer = entryPrice * BERSERKER_CONFIG.ORDER_BLOCK_BUFFER_PCT;
    const blockTop = orderBlockData?.top || (entryPrice * 1.005);
    const blockBottom = orderBlockData?.bottom || entryPrice;
    
    // Orden 1 (30%): Inicio del bloque (más cerca del bottom)
    orderPrices.push(blockBottom + buffer * 2);
    // Orden 2 (30%): Medio del bloque
    orderPrices.push((blockTop + blockBottom) / 2);
    // Orden 3 (40%): Extremo profundo (más cerca del top)
    orderPrices.push(blockTop - buffer);
  }
  
  const qtys = [
    totalQuantity * ORDER_DIST.BLOCK_START,
    totalQuantity * ORDER_DIST.BLOCK_MID,
    totalQuantity * ORDER_DIST.BLOCK_DEEP
  ];
  
  log(`🔥 [BERSERKER] 📋 Plan de órdenes límite | ${symbol} ${direction}`);
  log(`🔥 [BERSERKER] Ord1: ${qtys[0].toFixed(4)} @ ${orderPrices[0].toFixed(4)}`);
  log(`🔥 [BERSERKER] Ord2: ${qtys[1].toFixed(4)} @ ${orderPrices[1].toFixed(4)}`);
  log(`🔥 [BERSERKER] Ord3: ${qtys[2].toFixed(4)} @ ${orderPrices[2].toFixed(4)}`);
  
  // Ejecutar las 3 órdenes límite secuencialmente
  for (let i = 0; i < BERSERKER_LIMIT_ORDERS; i++) {
    try {
      const orderResult = await executeWithRetry(
        symbol,
        direction,
        qtys[i],
        orderPrices[i],
        'LIMIT',
        EXECUTOR_MODE === 'LIVE',
        5,
        stopLoss,
        takeProfit
      );
      
      if (orderResult.filled || orderResult.status === 'FILLED') {
        filledQty.total += qtys[i];
        filledQty.prices.push(orderPrices[i]);
        log(`🔥 [BERSERKER] ✅ Orden ${i + 1} LLENA | ${qtys[i].toFixed(4)} @ ${orderPrices[i].toFixed(4)}`);
      } else {
        log(`🔥 [BERSERKER] ⏳ Orden ${i + 1} PENDIENTE | ${qtys[i].toFixed(4)} @ ${orderPrices[i].toFixed(4)}`);
        // Intentar cancelar y ejecutar a mercado si no se llena
        try {
          await multiExchangeEngine.cancelOrder(symbol, orderResult.orderId);
        } catch (e) { /* Ignore */ }
      }
      
      results.push({
        orderNum: i + 1,
        qty: qtys[i],
        price: orderPrices[i],
        status: orderResult.filled ? 'FILLED' : 'PENDING'
      });
    } catch (e) {
      log(`🔥 [BERSERKER] ❌ Error orden ${i + 1}: ${e.message}`);
      results.push({ orderNum: i + 1, error: e.message });
    }
  }
  
  // Calcular precio promedio de entrada
  const avgPrice = filledQty.prices.length > 0
    ? filledQty.prices.reduce((a, b) => a + b, 0) / filledQty.prices.length
    : entryPrice;
  
  return {
    filled: filledQty.total > 0,
    totalFilled: filledQty.total,
    avgEntryPrice: avgPrice,
    orders: results,
    mode: 'BESERKER_LIMIT'
  };
}

// ━━ Verificar volumen institucional para activar Berserker Mode ━━
async function checkInstitutionalVolume(symbol) {
  try {
    const volumeData = await this.redisCmd.get(`smc:volume:${symbol}`);
    if (volumeData) {
      const vol = JSON.parse(volumeData);
      const institutionalFlow = parseFloat(vol.institutionalFlow) || 0;
      return institutionalFlow > BERSERKER_CONFIG.VOLUME_THRESHOLD;
    }
  } catch (e) { /* Ignore */ }
  return false;
}

// ━━ FRICCIÓN DEL MUNDO REAL - PAPER ONLY ━━
// Simula comisiones Binance VIP 0 (0.1% entrada + 0.1% salida = 0.2% total)
const TAKER_FEE_PCT = 0.001; // 0.1% por lado (0.2% total)
const SLIPPAGE_ATR_MULTIPLIER = 0.02; // 2% del ATR como slippage

// Función: Slippage dinámico basado en ATR
async function calculateSlippagePrice(symbol, currentPrice, direction, atrValue) {
  // Solo aplicar slippage en modo PAPER
  if (EXECUTOR_MODE !== 'PAPER') return currentPrice;
  
  const atr = parseFloat(atrValue) || 0;
  const slippage = atr * SLIPPAGE_ATR_MULTIPLIER;
  
  // Peor caso: para LONG, sumamos slippage (precio worse)
  // para SHORT, restamos slippage (precio worse)
  const slippagePrice = direction === 'buy' || direction === 'LONG'
    ? currentPrice + slippage
    : currentPrice - slippage;
  
  log(`📉 [SLIPPAGE] ${symbol}: ${direction} | Price: ${currentPrice} -> ${slippagePrice.toFixed(6)} | ATR: ${atr} | Slip: ${slippage.toFixed(6)}`);
  
  return slippagePrice;
}

// Función: Calcular comisiones (0.2% total)
function calculateFees(positionSizeUSD) {
  // Solo en modo PAPER
  if (EXECUTOR_MODE !== 'PAPER') return 0;
  
  // Comisión: 0.1% entrada + 0.1% salida = 0.2%
  const totalFee = positionSizeUSD * (TAKER_FEE_PCT * 2);
  log(`💰 [FEES] Comisión simulada: $${totalFee.toFixed(4)} (0.2% total)`);
  return totalFee;
}

const tradeMutex = new Map();

class ExecutorAgent {
  constructor() {
    this.redisPub = new Redis({ host: '127.0.0.1', port: 6379 });
    this.redisCmd = new Redis({ host: '127.0.0.1', port: 6379 });
    this.killSwitchActive = false;
    this.init();
  }

  async init() {
    const VAULT_CAPITAL = process.env.VAULT_CAPITAL || (EXECUTOR_MODE === 'LIVE' ? '100' : '100');  // $100 for both PAPER and LIVE
    log(`╔═══════════════════════════════════════════════════════════════════╗`);
    log(`║  🧠 OMNI-VOLATILITY ASIMÉTRICA v7.2 - ${EXECUTOR_MODE.padEnd(20)}║`);
    log(`║  💰 Capital: $${VAULT_CAPITAL} USD${' '.repeat(Math.max(0, 25 - String(VAULT_CAPITAL).length))}║`);
    log(`║  🛡️  Risk Gate: ${MAX_CONCURRENT_TRADES} ops simultáneas${' '.repeat(Math.max(0, 19 - String(MAX_CONCURRENT_TRADES).length))}║`);
    log(`║  💥 Munición: $${POSITION_SIZE_USD} fijos/trade${' '.repeat(Math.max(0, 18 - String(POSITION_SIZE_USD).length))}║`);
    log(`║  🎯 Max Leverage: ${MAX_LEVERAGE}x${' '.repeat(Math.max(0, 24 - String(MAX_LEVERAGE).length))}║`);
    log(`║  🔑 Redis Prefix: ${REDIS_PREFIX}${' '.repeat(Math.max(0, 19 - String(REDIS_PREFIX).length))}║`);
    log(`║  🎖️  Rol: ${EXECUTOR_MODE === 'PAPER' ? 'ASPIRADORA MASIVA (50)' : 'FRANCOTIRADOR ÉLITE (15)'}${' '.repeat(Math.max(0, 11))}║`);
    log(`╚═══════════════════════════════════════════════════════════════════╝`);
    
    // ━━ TITANIUM V3.0: Sincronizar estado desde Redis ━━
    try {
      await syncTitaniumState(this.redisCmd);
      log(`[TITANIUM] Estado sincronizado | Balance: $${currentBalance} | HWM: $${highWaterMark}`);
    } catch (e) {
      log(`[TITANIUM] ⚠️ Error sincronizando: ${e.message}`);
    }
    
    // ━━ v7.0 Pipeline: Solo ejecutar trades que pasaron Analyst + RiskManager ━━
    // SIGNAL_DETECTED → Analyst → ANALYSIS_COMPLETE → RiskManager → RISK_DECISION → Executor
    await this.redisPub.subscribe('RISK_DECISION', 'CLOSE_POSITION', 'KILL_SWITCH');
    log(`🎯 Suscrito a RISK_DECISION, CLOSE_POSITION, KILL_SWITCH`);
    
    this.redisPub.on('message', async (ch, msg) => {
      try {
        if (ch === 'RISK_DECISION') {
          // Solo ejecutar trades que pasaron TODAS las barreras
          const data = JSON.parse(msg);
          await this.executeTrade(data);
        } else if (ch === 'CLOSE_POSITION') {
          await this.handleClosePosition(msg);
        } else if (ch === 'KILL_SWITCH') {
          // ━━ v7.0: Flash Crash Guardian → Pausar trading ━━
          const killData = JSON.parse(msg);
          if (killData.engage) {
            log(`🔴🔴🔴 [KILL SWITCH] TRADING PAUSADO — ${killData.reason || 'Flash crash detectado'}`);
            this.killSwitchActive = true;
          } else {
            log(`🟢 [KILL SWITCH] Trading reanudado`);
            this.killSwitchActive = false;
          }
        }
      } catch (e) {
        log(`❌ Error procesando mensaje ${ch}:`, e.message);
      }
    });

    setInterval(() => this.cleanupStaleTrades(), 3600000);
    log(`🧹 Cleanup de trades zombies iniciado (cada 1h)`);

    // ━━ v7.2: OMNI-RECOVERY AUTO-HEALING ━━
    setInterval(async () => {
      if (EXECUTOR_MODE !== 'LIVE' || !multiExchangeEngine.muscle) return;
      
      const isConnected = await multiExchangeEngine.checkConnection();
      if (!isConnected.muscle) {
        log(`⚠️ [HEALTH CHECK] Conexión perdida con BYBIT (MUSCLE). Intentando reconexión...`);
        try {
          await multiExchangeEngine.init(); 
          const status = await multiExchangeEngine.checkConnection();
          if (status.muscle) {
            log(`✅ [HEALTH CHECK] Reconexión exitosa a BYBIT.`);
          } else {
            log(`❌ [HEALTH CHECK] Reconexión fallida. Reintentando en 30s...`);
          }
        } catch(err) {
          log(`❌ [HEALTH CHECK] Error crítico en reconexión: ${err.message}`);
        }
      }
    }, 30000);
    log(`🩺 Health Check de BYBIT activo (cada 30s)`);
  }

  async handleClosePosition(message) {
    try {
      const data = JSON.parse(message);
      const { symbol, tradeId, reason, exitPrice, pnl } = data;
      log(`🚨 CIERRE RECIBIDO: ${symbol} | Razón: ${reason} | Exit: ${exitPrice}`);
      
      // ━━ TITANIUM V3.0: Actualizar balance tras cierre ━━
      const orderKey = `${REDIS_PREFIX}:order:${tradeId}`;
      const orderData = await this.redisCmd.get(orderKey);
      let pnlAmount = 0;
      
      if (orderData && pnl === undefined) {
        try {
          const order = JSON.parse(orderData);
          const entryPrice = parseFloat(order.entryPrice) || 0;
          const positionSizeUSD = parseFloat(order.positionSizeUSD) || 100;
          const direction = order.side || order.direction;
          
          // Calcular PnL
          if (direction === 'buy' || direction === 'LONG') {
            pnlAmount = (parseFloat(exitPrice) - entryPrice) * (positionSizeUSD / entryPrice);
          } else {
            pnlAmount = (entryPrice - parseFloat(exitPrice)) * (positionSizeUSD / entryPrice);
          }
          
          // Restar fees
          const fees = order.entryFee || 0;
          pnlAmount -= fees;
        } catch (e) {
          log(`[TITANIUM] ⚠️ Error calculando PnL: ${e.message}`);
        }
      } else if (pnl !== undefined) {
        pnlAmount = pnl;
      }
      
      // Actualizar balance de Titanium
      const newBalance = currentBalance + pnlAmount;
      activeTradeWrites++;
      try {
        await updateTitaniumState(this.redisCmd, newBalance, tradeId);
        log(`[TITANIUM] Balance actualizado: $${currentBalance.toFixed(2)} → $${newBalance.toFixed(2)} | PnL: ${pnlAmount >= 0 ? '+' : ''}$${pnlAmount.toFixed(2)}`);
      } catch (e) {
        log(`[TITANIUM] ⚠️ Error actualizando estado: ${e.message}`);
      } finally {
        activeTradeWrites--;
      }
      
      // ━━ OMNI-BERSERKER V9.0: StairLock Update ━━
      try {
        const stairLockState = await updateStairLock(newBalance, pnlAmount);
        if (stairLockState && stairLockState.coreCapital > 100) {
          log(`🔥 [BERSERKER] 🔒 StairLock actualizado | CORE: $${stairLockState.coreCapital} | HMO: $${stairLockState.houseMoney.toFixed(2)}`);
        }
      } catch (e) {
        log(`[BERSERKER] ⚠️ Error actualizando StairLock: ${e.message}`);
      }
      
      activeTradeWrites++;
      try {
        await this.redisCmd.srem(OPEN_TRADES_SET, JSON.stringify({ tradeId, symbol }));
        await this.redisCmd.del(orderKey);
      } finally {
        activeTradeWrites--;
      }
      
      await this.redisPub.publish('POSITION_CLOSED', JSON.stringify({
        tradeId,
        symbol,
        reason,
        exitPrice,
        pnl: pnlAmount,
        closedAt: Date.now(),
        executorMode: EXECUTOR_MODE
      }));
      
      // 🧠 NEURAL BRIDGE bridge
      await this.redisPub.publish('TRADE_COMPLETE', JSON.stringify({
        tradeId,
        symbol,
        reason,
        exitPrice,
        pnl: pnlAmount,
        direction: data.direction || 'unknown',
        closedAt: Date.now(),
        executorMode: EXECUTOR_MODE,
        source: 'executor-neural-bridge'
      }));
      
      log(`✅ Posición cerrada: ${symbol} | ${reason} | PnL: ${pnlAmount >= 0 ? '+' : ''}$${pnlAmount.toFixed(2)}`);
    } catch (e) {
      log(`❌ Error cerrando posición: ${e.message}`);
    }
  }

  async checkOpenTrades() {
    const count = await this.redisCmd.scard(OPEN_TRADES_SET);
    return count;
  }

  async addOpenTrade(tradeId, symbol) {
    activeTradeWrites++;
    try {
      await this.redisCmd.sadd(OPEN_TRADES_SET, JSON.stringify({ 
        tradeId, 
        symbol, 
        openedAt: Date.now(),
        executorMode: EXECUTOR_MODE 
      }));
    } finally {
      activeTradeWrites--;
    }
  }

  async cleanupStaleTrades() {
    try {
      const trades = await this.redisCmd.smembers(OPEN_TRADES_SET);
      const now = Date.now();
      let cleaned = 0;
      
      for (const tradeStr of trades) {
        try {
          const trade = JSON.parse(tradeStr);
          if (trade.executorMode !== EXECUTOR_MODE) continue;
          
          const age = now - (trade.openedAt || 0);
          if (age > STALE_TRADE_THRESHOLD_MS) {
            activeTradeWrites++;
            try {
              await this.redisCmd.srem(OPEN_TRADES_SET, tradeStr);
              await this.redisCmd.del(`${REDIS_PREFIX}:order:${trade.tradeId}`);
            } finally {
              activeTradeWrites--;
            }
            cleaned++;
            log(`🧹 [ZOMBIE CLEANUP] Trade eliminado: ${trade.tradeId} (${Math.round(age/3600000)}h)`);
          }
        } catch (e) {
        }
      }
      
      if (cleaned > 0) {
        log(`🧹 [ZOMBIE CLEANUP] Total limpiados: ${cleaned}/${trades.length}`);
      }
    } catch (e) {
      log(`⚠️ Error en cleanup: ${e.message}`);
    }
  }

  async executeTrade(data) {
    const { symbol, price, direction, stopLoss, atr } = data;
    const takeProfit = data.takeProfit || data.target;
    if (!symbol || !direction) return;

    const mutexKey = `lock:${EXECUTOR_MODE}:${symbol}`;
    if (tradeMutex.has(mutexKey)) {
      log(`🛡️ [MUTEX] Bloqueado por operación pendiente: ${symbol}`);
      return;
    }

    tradeMutex.set(mutexKey, true);
    try {
      // ━━ KILL SWITCH CHECK ━━
      if (this.killSwitchActive || isShuttingDown) {
        log(`🔴 [KILL SWITCH/SHUTDOWN] BLOQUEADO: ${symbol} — Trading pausado / Proceso apagándose`);
        return;
      }

      const openCount = await this.checkOpenTrades();
      if (openCount >= MAX_CONCURRENT_TRADES) {
        log(`🛡️ [RISK GATE] BLOQUEADO: ${symbol} — ${openCount}/${MAX_CONCURRENT_TRADES} trades abiertos`);
        return;
      }
      
      const slPrice = parseFloat(stopLoss) || 0;
      const entryPriceRaw = parseFloat(price) || 0;
      const useStopLoss = slPrice > 0 ? slPrice : (direction === 'buy' || direction === 'LONG' 
        ? entryPriceRaw * 0.98 : entryPriceRaw * 1.02);
      
      const titaniumCalc = calculateTitaniumPositionSize({
        capital: currentBalance,
        entryPrice: entryPriceRaw,
        stopLoss: useStopLoss,
        symbol: symbol
      });
      
      if (titaniumCalc.error) {
        log(`🚫 [TITANIUM] ${titaniumCalc.error}`);
        return;
      }
      
      const dynamicPositionSize = titaniumCalc.positionSizeUSD;
      const leverage = titaniumCalc.requiredLeverage;
      
      let atrValue = '0';
      try {
        atrValue = await this.redisCmd.get(`atr:5m:${symbol}`) || await this.redisCmd.get(`atr:${symbol}`) || '0';
      } catch (e) { /* Ignorar */ }
      
      const entryPrice = await calculateSlippagePrice(symbol, entryPriceRaw, direction, atrValue);
      
      let isBerserkerMode = false;
      let executionModeType = EXECUTOR_MODE;
      
      if (BERSERKER_MODE) {
        try {
          const volumeData = await this.redisCmd.get(`smc:volume:${symbol}`);
          if (volumeData) {
            const vol = JSON.parse(volumeData);
            const institutionalFlow = parseFloat(vol.institutionalFlow) || 0;
            if (institutionalFlow > BERSERKER_CONFIG.VOLUME_THRESHOLD) {
              isBerserkerMode = true;
              executionModeType = 'BERSERKER';
              log(`🔥 [BERSERKER] ⚡ MODO BERSERKER ACTIVADO | Vol: ${institutionalFlow.toFixed(2)} | ${symbol}`);
            }
          }
        } catch (e) { /* Ignore */ }
      }
      
      const effectiveLeverage = isBerserkerMode ? BERSERKER_LEVERAGE : leverage;
      const berserkerPositionSize = isBerserkerMode 
        ? dynamicPositionSize * BERSERKER_CONFIG.LEVERAGE_BONUS 
        : dynamicPositionSize;
      
      const dynamicQuantity = berserkerPositionSize / (entryPrice > 0 ? entryPrice : 1);
      const marginUsed = berserkerPositionSize / effectiveLeverage;

      if (entryPrice <= 0) {
        log(`🛡️ [RISK GATE] Precio inválido: ${symbol} @ ${entryPrice}`);
        return;
      }

      const tradeId = `${executionModeType.toLowerCase()}-${Date.now()}-${Math.random().toString(36).substr(2, 6)}`;
      let result;
      
      if (isBerserkerMode) {
        let orderBlockData = null;
        try {
          const obData = await this.redisCmd.get(`apex:orderblock:${symbol}`);
          if (obData) orderBlockData = JSON.parse(obData);
        } catch (e) { /* Ignore */ }
        
        result = await executeBerserkerLimitOrders(symbol, direction, dynamicQuantity, entryPrice, useStopLoss, orderBlockData, takeProfit);
        
        if (result.filled && result.avgEntryPrice) {
          result.price = result.avgEntryPrice;
          if (EXECUTOR_MODE === 'LIVE') {
             try {
               log(`🔥 [BERSERKER] 🛡️ Colocando Stop-Loss tras entrada LIMIT`);
               await executeWithRetry(symbol, direction, dynamicQuantity, useStopLoss, 'STOP_LOSS', true, 5, useStopLoss, takeProfit);
             } catch (e) {
               log(`🔥 [BERSERKER] ❌ Error poniendo SL pos-limit: ${e.message}`);
             }
          }
        } else {
          log(`🔥 [BERSERKER] ⚠️ Ninguna orden límite llena → MARKET + SL`);
          result = await executeWithRetry(symbol, direction, dynamicQuantity, useStopLoss, 'STOP_LOSS', EXECUTOR_MODE === 'LIVE', 5, useStopLoss, takeProfit);
        }
      } else {
        result = await executeWithRetry(symbol, direction, dynamicQuantity, useStopLoss, 'STOP_LOSS', EXECUTOR_MODE === 'LIVE', 5, useStopLoss, takeProfit);
      }
      
      const entryFeeApplied = EXECUTOR_MODE === 'PAPER' ? calculateFees(berserkerPositionSize) / 2 : 0;
      
      const executionResult = {
        tradeId, symbol, side: direction, size: dynamicQuantity,
        positionSizeUSD: berserkerPositionSize, marginUsed, leverage: effectiveLeverage,
        entryPrice: result.price || entryPrice, entryFee: entryFeeApplied,
        stopLoss, takeProfit, atr: atr || null,
        executorMode: EXECUTOR_MODE, executionMode: executionModeType, success: true, timestamp: Date.now()
      };

      activeTradeWrites++;
      try {
        await this.redisCmd.set(`${REDIS_PREFIX}:order:${tradeId}`, JSON.stringify(executionResult));
        await this.addOpenTrade(tradeId, symbol);
      } finally {
        activeTradeWrites--;
      }
      
      await this.redisPub.publish('POSITION_OPEN', JSON.stringify({
        tradeId, symbol, direction, size: dynamicQuantity, positionSizeUSD: berserkerPositionSize,
        entryPrice: result.price || entryPrice, stopLoss, takeProfit, openedAt: Date.now(),
        executorMode: EXECUTOR_MODE, isBerserker: isBerserkerMode
      }));
      
      log(`✅ Trade abierto [${executionModeType}]: ${symbol} @ ${result.price || entryPrice} | $${berserkerPositionSize.toFixed(2)}`);
    } catch (e) {
      log(`❌ Error Ejecución: ${e.message}`);
    } finally {
      tradeMutex.delete(mutexKey);
    }
  }
}

const agent = new ExecutorAgent();

// ━━ v7.2 GRACEFUL SHUTDOWN REFORZADO ━━
async function gracefulShutdown(signal) {
  if (isShuttingDown) return;
  isShuttingDown = true;
  log(`🛑 [SHUTDOWN] Señal ${signal} recibida. Preparando apagado seguro...`);
  
  // 1. Desuscribir de nuevos señales
  try {
    await agent.redisPub.unsubscribe();
    log(`✅ [SHUTDOWN] Desuscrito de canales Redis.`);
  } catch (e) {}

  // 2. Esperar escrituras pendientes
  let waitLoops = 0;
  while (activeTradeWrites > 0 && waitLoops < 20) {
    log(`⏳ [SHUTDOWN] Esperando ${activeTradeWrites} escrituras a Redis...`);
    await new Promise(r => setTimeout(r, 250));
    waitLoops++;
  }
  
  log(activeTradeWrites === 0 ? `✅ [SHUTDOWN] Redis sincronizado.` : `⚠️ [SHUTDOWN] Timeout. Forzando cierre.`);
  process.exit(0);
}

process.on('SIGINT', () => gracefulShutdown('SIGINT'));
process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));