import exchangeEngine from '../engine/exchangeEngine.js';
import Redis from 'ioredis';

const log = (msg, d = '') => console.log(`[${new Date().toISOString()}] [EXECUTOR:${process.env.EXECUTOR_MODE}] ${msg}`, d || '');

const EXECUTOR_MODE = process.env.EXECUTOR_MODE || 'PAPER';
const REDIS_PREFIX = EXECUTOR_MODE === 'LIVE' ? 'executor:live' : 'executor:paper';
const OPEN_TRADES_SET = `${REDIS_PREFIX}:open_trades`;
// ━━ Shadow Mirror v6.0 — Paridad 1:1 ━━
// Ambos brazos (PAPER/LIVE) leen la misma lógica de env vars
// ecosystem.config.cjs inyecta MAX_CONCURRENT_TRADES y MIN_POSITION_SIZE
const MAX_CONCURRENT_TRADES = parseInt(
  process.env.MAX_CONCURRENT_TRADES 
  || (EXECUTOR_MODE === 'LIVE' ? process.env.LIVE_MAX_CONCURRENT_TRADES : process.env.PAPER_MAX_CONCURRENT_TRADES) 
  || 3
);
const STALE_TRADE_THRESHOLD_MS = 24 * 60 * 60 * 1000;
const MIN_POSITION_SIZE = parseFloat(
  process.env.MIN_POSITION_SIZE 
  || process.env.LIVE_MIN_POSITION_SIZE 
  || process.env.PAPER_MIN_POSITION_SIZE 
  || 33
);
const MAX_LEVERAGE = parseInt(process.env.MAX_LEVERAGE || process.env.LIVE_MAX_LEVERAGE || '2');

const tradeMutex = new Map();

class ExecutorAgent {
  constructor() {
    this.redisPub = new Redis({ host: '127.0.0.1', port: 6379 });
    this.redisCmd = new Redis({ host: '127.0.0.1', port: 6379 });
    this.init();
  }

  async init() {
    const VAULT_CAPITAL = process.env.VAULT_CAPITAL || (EXECUTOR_MODE === 'LIVE' ? process.env.LIVE_CAPITAL : process.env.PAPER_VAULT_CAPITAL) || '100';
    log(`╔═══════════════════════════════════════════════════════════════════╗`);
    log(`║  🧠 SHADOW TRADING MODE v6.0 - ${EXECUTOR_MODE.padEnd(20)}║`);
    log(`║  💰 Capital: $${VAULT_CAPITAL} USD${' '.repeat(Math.max(0, 25 - String(VAULT_CAPITAL).length))}║`);
    log(`║  🛡️  Risk Gate: ${MAX_CONCURRENT_TRADES} ops simultáneas${' '.repeat(Math.max(0, 19 - String(MAX_CONCURRENT_TRADES).length))}║`);
    log(`║  🎯 Max Leverage: ${MAX_LEVERAGE}x${' '.repeat(Math.max(0, 24 - String(MAX_LEVERAGE).length))}║`);
    log(`║  📏 Min Position: $${MIN_POSITION_SIZE}${' '.repeat(Math.max(0, 21 - String(MIN_POSITION_SIZE).length))}║`);
    log(`║  🔑 Redis Prefix: ${REDIS_PREFIX}${' '.repeat(Math.max(0, 19 - String(REDIS_PREFIX).length))}║`);
    log(`╚═══════════════════════════════════════════════════════════════════╝`);
    
    await this.redisPub.subscribe('SIGNAL_DETECTED', 'CLOSE_POSITION');
    log(`🎯 Suscrito a SIGNAL_DETECTED, CLOSE_POSITION`);
    
    this.redisPub.on('message', async (ch, msg) => {
      try {
        if (ch === 'SIGNAL_DETECTED') {
          const data = JSON.parse(msg);
          await this.executeTrade(data);
        } else if (ch === 'CLOSE_POSITION') {
          await this.handleClosePosition(msg);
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
    const { symbol, price, direction, size = 0.01, stopLoss, takeProfit } = data;
    if (!symbol || !direction) return;

    const mutexKey = `lock:${EXECUTOR_MODE}:${symbol}`;
    if (tradeMutex.has(mutexKey)) {
      log(`🛡️ [MUTEX] Bloqueado por operación pendiente: ${symbol}`);
      return;
    }

    tradeMutex.set(mutexKey, true);
    try {
      const openCount = await this.checkOpenTrades();
      if (openCount >= MAX_CONCURRENT_TRADES) {
        log(`🛡️ [RISK GATE] BLOQUEADO: ${symbol} — ${openCount}/${MAX_CONCURRENT_TRADES} trades abiertos`);
        return;
      }

      const finalSize = EXECUTOR_MODE === 'LIVE' 
        ? Math.max(parseFloat(size), MIN_POSITION_SIZE / parseFloat(price || 1))
        : parseFloat(size);

      if (EXECUTOR_MODE === 'LIVE' && finalSize * (price || 1) < MIN_POSITION_SIZE) {
        log(`🛡️ [RISK GATE] Tamaño menor al mínimo permitido: $${(finalSize * (price || 1)).toFixed(2)} < $${MIN_POSITION_SIZE}`);
        return;
      }

      log(`⚡ Ejecutando [${EXECUTOR_MODE}]: ${symbol} ${direction} @ ${price} (size: ${finalSize})`);

      const tradeId = `${EXECUTOR_MODE.toLowerCase()}-${Date.now()}-${Math.random().toString(36).substr(2, 6)}`;
      
      const result = await exchangeEngine.executeOrder(
        symbol,
        direction,
        finalSize,
        price,
        stopLoss ? 'STOP_LOSS' : 'MARKET',
        EXECUTOR_MODE === 'LIVE'
      );
      
      const executionResult = {
        tradeId,
        symbol,
        side: direction,
        size: finalSize,
        entryPrice: result.price,
        stopLoss,
        takeProfit,
        executionMode: EXECUTOR_MODE,
        success: true,
        timestamp: Date.now()
      };

      await this.redisCmd.set(`${REDIS_PREFIX}:order:${tradeId}`, JSON.stringify(executionResult));
      await this.addOpenTrade(tradeId, symbol);
      
      await this.redisPub.publish('POSITION_OPEN', JSON.stringify({
        tradeId,
        symbol,
        direction: direction,
        size: finalSize,
        entryPrice: result.price,
        stopLoss,
        takeProfit,
        openedAt: Date.now(),
        executorMode: EXECUTOR_MODE
      }));
      
      log(`✅ Trade abierto [${EXECUTOR_MODE}]: ${symbol} @ ${result.price} (${openCount + 1}/${MAX_CONCURRENT_TRADES})`);
    } catch (e) {
      log(`❌ Error: ${e.message}`);
    } finally {
      tradeMutex.delete(mutexKey);
    }
  }
}

new ExecutorAgent();

process.on('SIGTERM', () => process.exit(0));