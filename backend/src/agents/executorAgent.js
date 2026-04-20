import exchangeEngine from '../engine/exchangeEngine.js';
import Redis from 'ioredis';

const log = (msg, d = '') => console.log(`[${new Date().toISOString()}] [EXECUTOR:${process.env.EXECUTOR_MODE}] ${msg}`, d || '');

const EXECUTOR_MODE = process.env.EXECUTOR_MODE || 'PAPER';
const REDIS_PREFIX = EXECUTOR_MODE === 'LIVE' ? 'executor:live' : 'executor:paper';
const OPEN_TRADES_SET = `${REDIS_PREFIX}:open_trades`;

// ━━ Omni-Volatility Asimétrica v7.0 ━━
// PAPER: 50 trades (Aspiradora Masiva) | LIVE: 15 trades (Francotirador Élite)
// Munición Perforante: $100 USD fijos por trade
const MAX_CONCURRENT_TRADES = parseInt(
  process.env.MAX_CONCURRENT_TRADES 
  || (EXECUTOR_MODE === 'LIVE' ? 15 : 50)
);
const POSITION_SIZE_USD = parseFloat(process.env.POSITION_SIZE_USD || '100');
const STALE_TRADE_THRESHOLD_MS = 24 * 60 * 60 * 1000;
const MAX_LEVERAGE = parseInt(process.env.MAX_LEVERAGE || '2');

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
    const VAULT_CAPITAL = process.env.VAULT_CAPITAL || (EXECUTOR_MODE === 'LIVE' ? '1500' : '5000');
    log(`╔═══════════════════════════════════════════════════════════════════╗`);
    log(`║  🧠 OMNI-VOLATILITY ASIMÉTRICA v7.0 - ${EXECUTOR_MODE.padEnd(20)}║`);
    log(`║  💰 Capital: $${VAULT_CAPITAL} USD${' '.repeat(Math.max(0, 25 - String(VAULT_CAPITAL).length))}║`);
    log(`║  🛡️  Risk Gate: ${MAX_CONCURRENT_TRADES} ops simultáneas${' '.repeat(Math.max(0, 19 - String(MAX_CONCURRENT_TRADES).length))}║`);
    log(`║  💥 Munición: $${POSITION_SIZE_USD} fijos/trade${' '.repeat(Math.max(0, 18 - String(POSITION_SIZE_USD).length))}║`);
    log(`║  🎯 Max Leverage: ${MAX_LEVERAGE}x${' '.repeat(Math.max(0, 24 - String(MAX_LEVERAGE).length))}║`);
    log(`║  🔑 Redis Prefix: ${REDIS_PREFIX}${' '.repeat(Math.max(0, 19 - String(REDIS_PREFIX).length))}║`);
    log(`║  🎖️  Rol: ${EXECUTOR_MODE === 'PAPER' ? 'ASPIRADORA MASIVA (50)' : 'FRANCOTIRADOR ÉLITE (15)'}${' '.repeat(Math.max(0, 11))}║`);
    log(`╚═══════════════════════════════════════════════════════════════════╝`);
    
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
  }

  async handleClosePosition(message) {
    try {
      const data = JSON.parse(message);
      const { symbol, tradeId, reason, exitPrice } = data;
      log(`🚨 CIERRE RECIBIDO: ${symbol} | Razón: ${reason} | Exit: ${exitPrice}`);
      
      await this.redisCmd.srem(OPEN_TRADES_SET, JSON.stringify({ tradeId, symbol }));
      await this.redisCmd.del(`${REDIS_PREFIX}:order:${tradeId}`);
      
      await this.redisPub.publish('POSITION_CLOSED', JSON.stringify({
        tradeId,
        symbol,
        reason,
        exitPrice,
        closedAt: Date.now(),
        executorMode: EXECUTOR_MODE
      }));
      
      log(`✅ Posición cerrada: ${symbol} | ${reason}`);
    } catch (e) {
      log(`❌ Error cerrando posición: ${e.message}`);
    }
  }

  async checkOpenTrades() {
    const count = await this.redisCmd.scard(OPEN_TRADES_SET);
    return count;
  }

  async addOpenTrade(tradeId, symbol) {
    await this.redisCmd.sadd(OPEN_TRADES_SET, JSON.stringify({ 
      tradeId, 
      symbol, 
      openedAt: Date.now(),
      executorMode: EXECUTOR_MODE 
    }));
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
            await this.redisCmd.srem(OPEN_TRADES_SET, tradeStr);
            await this.redisCmd.del(`${REDIS_PREFIX}:order:${trade.tradeId}`);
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
    const { symbol, price, direction, stopLoss, takeProfit, atr } = data;
    if (!symbol || !direction) return;

    const mutexKey = `lock:${EXECUTOR_MODE}:${symbol}`;
    if (tradeMutex.has(mutexKey)) {
      log(`🛡️ [MUTEX] Bloqueado por operación pendiente: ${symbol}`);
      return;
    }

    tradeMutex.set(mutexKey, true);
    try {
      // ━━ KILL SWITCH CHECK ━━
      if (this.killSwitchActive) {
        log(`🔴 [KILL SWITCH] BLOQUEADO: ${symbol} — Trading pausado por Flash Crash`);
        return;
      }

      const openCount = await this.checkOpenTrades();
      if (openCount >= MAX_CONCURRENT_TRADES) {
        log(`🛡️ [RISK GATE] BLOQUEADO: ${symbol} — ${openCount}/${MAX_CONCURRENT_TRADES} trades abiertos`);
        return;
      }

      // ━━ MUNICIÓN PERFORANTE v7.0 ━━
      // position_size = $100 USD fijos. La cantidad del token se calcula
      // según el precio de entrada y el apalancamiento configurado.
      // Notional = $100 → quantity = $100 / price
      // Con leverage, el margen real = $100 / leverage
      
      // Obtener ATR para slippage (solo en PAPER)
      let atrValue = '0';
      try {
        atrValue = await this.redisCmd.get(`atr:5m:${symbol}`) || await this.redisCmd.get(`atr:${symbol}`) || '0';
      } catch (e) { /* Ignorar */ }
      
      // Calcular precio con slippage (solo PAPER)
      const rawEntryPrice = parseFloat(price) || 0;
      const entryPrice = await calculateSlippagePrice(symbol, rawEntryPrice, direction, atrValue);
      
      // Calcular comisión de entrada (solo PAPER)
      const entryFee = EXECUTOR_MODE === 'PAPER' 
        ? POSITION_SIZE_USD * TAKER_FEE_PCT 
        : 0;
      
      const leverage = MAX_LEVERAGE;
      
      // Cantidad de token: $100 notional / precio de entrada (con slippage)
      // El leverage lo aplica el exchange automáticamente sobre la posición
      const fixedQuantity = POSITION_SIZE_USD / (entryPrice > 0 ? entryPrice : 1);
      const marginUsed = POSITION_SIZE_USD / leverage;

      if (entryPrice <= 0) {
        log(`🛡️ [RISK GATE] Precio inválido: ${symbol} @ ${entryPrice}`);
        return;
      }

      log(`💥 [MUNICIÓN] ${symbol} | $${POSITION_SIZE_USD} fijos | Qty: ${fixedQuantity.toFixed(6)} | Margen: $${marginUsed.toFixed(2)} | Leverage: ${leverage}x`);

      const tradeId = `${EXECUTOR_MODE.toLowerCase()}-${Date.now()}-${Math.random().toString(36).substr(2, 6)}`;
      
      const result = await exchangeEngine.executeOrder(
        symbol,
        direction,
        fixedQuantity,
        price,
        stopLoss ? 'STOP_LOSS' : 'MARKET',
        EXECUTOR_MODE === 'LIVE'
      );
      
      // Guardar precio ajustado (con slippage) y comisión de entrada
      const entryFeeApplied = calculateFees(POSITION_SIZE_USD) / 2; // 0.1% entrada
      
      const executionResult = {
        tradeId,
        symbol,
        side: direction,
        size: fixedQuantity,
        positionSizeUSD: POSITION_SIZE_USD,
        marginUsed,
        leverage,
        rawEntryPrice: rawEntryPrice,
        entryPrice: entryPrice,
        entryFee: entryFeeApplied,
        stopLoss,
        takeProfit,
        atr: atr || null,
        executorMode: EXECUTOR_MODE,
        executionMode: process.env.LIVE_SHADOW_MODE === 'true' && EXECUTOR_MODE === 'LIVE' ? 'SHADOW' : EXECUTOR_MODE,
        success: true,
        timestamp: Date.now()
      };

      await this.redisCmd.set(`${REDIS_PREFIX}:order:${tradeId}`, JSON.stringify(executionResult));
      await this.addOpenTrade(tradeId, symbol);
      
      await this.redisPub.publish('POSITION_OPEN', JSON.stringify({
        tradeId,
        symbol,
        direction: direction,
        size: fixedQuantity,
        positionSizeUSD: POSITION_SIZE_USD,
        marginUsed,
        leverage,
        entryPrice: result.price,
        stopLoss,
        takeProfit,
        atr: atr || null,
        openedAt: Date.now(),
        executorMode: EXECUTOR_MODE
      }));
      
      log(`✅ Trade abierto [${EXECUTOR_MODE}]: ${symbol} @ ${result.price} | $${POSITION_SIZE_USD} | ${openCount + 1}/${MAX_CONCURRENT_TRADES}`);
    } catch (e) {
      log(`❌ Error: ${e.message}`);
    } finally {
      tradeMutex.delete(mutexKey);
    }
  }
}

new ExecutorAgent();

process.on('SIGTERM', () => process.exit(0));