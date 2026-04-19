/**
 * 🦅 ETHERAI AGENTTRADE OS v2.4
 * AGENTE: Quantum Backtester
 * OBJETIVO: Simulación en tiempo real (paper trading) para optimización del sistema
 * IN  ← SIGNAL_DETECTED | OUT → BACKTEST_METRICS
 */

import Redis from 'ioredis';
import { EventEmitter } from 'events';

const REDIS_HOST = process.env.REDIS_HOST || '127.0.0.1';
const REDIS_PORT = parseInt(process.env.REDIS_PORT) || 6379;
const METRICS_INTERVAL = 60000;
const INITIAL_PAPER_CAPITAL = 1000;
const MAX_PAPER_POSITIONS = 10;
const POSITION_TIMEOUT_MS = 3600000; // 1h max position duration

const CHANNELS = { INPUT: 'SIGNAL_DETECTED', OUTPUT: 'BACKTEST_METRICS', HEARTBEAT: 'SYSTEM_HEARTBEAT' };
const log = (msg) => console.log(`[${new Date().toISOString()}] [QUANTUM-BACKTESTER] ${msg}`);

class QuantumBacktester extends EventEmitter {
  constructor() {
    super();
    this.redis = null; this.subscriber = null; this.publisher = null;
    this.isRunning = false; this.isInitialized = false;

    // Paper trading state
    this.paperCapital = INITIAL_PAPER_CAPITAL;
    this.peakCapital = INITIAL_PAPER_CAPITAL;
    this.openPositions = new Map();
    this.closedTrades = [];
    this.metrics = { totalTrades: 0, wins: 0, losses: 0, totalPnL: 0, maxDrawdown: 0, sharpeNumerator: 0 };
    this.returns = [];
  }

  async initialize() {
    log('Inicializando simulador cuántico...');
    this.redis = new Redis({ host: REDIS_HOST, port: REDIS_PORT, maxRetriesPerRequest: 3, retryStrategy: (t) => Math.min(t * 200, 2000), enableReadyCheck: true, lazyConnect: true, connectTimeout: 10000 });
    this.publisher = this.redis.duplicate();
    this.subscriber = this.redis.duplicate();
    await Promise.all([this.redis.connect(), this.publisher.connect(), this.subscriber.connect()]);

    await this.subscriber.subscribe(CHANNELS.INPUT);
    this.subscriber.on('message', async (ch, msg) => {
      if (ch !== CHANNELS.INPUT) return;
      try { await this.processSignal(JSON.parse(msg)); } catch (_) {}
    });
    this.isInitialized = true;
    log('✅ Simulador cuántico activo');
  }

  async processSignal(signal) {
    const { symbol, price, hotScore, direction, target, stopLoss, timestamp } = signal;
    if (!symbol || !price) return;
    const p = parseFloat(price);
    const hs = parseFloat(hotScore) || 50;

    // Only take high-confidence signals
    if (hs < 60) return;

    // Check if we already have this position or are at capacity
    if (this.openPositions.has(symbol) || this.openPositions.size >= MAX_PAPER_POSITIONS) return;

    // Open paper position
    const posSize = this.paperCapital * 0.05; // 5% per position
    const tp = parseFloat(target) || p * (direction === 'buy' ? 1.03 : 0.97);
    const sl = parseFloat(stopLoss) || p * (direction === 'buy' ? 0.985 : 1.015);

    this.openPositions.set(symbol, {
      symbol, entryPrice: p, direction: direction || 'buy',
      targetPrice: tp, stopLoss: sl,
      positionSize: posSize, entryTime: Date.now(),
      hotScore: hs
    });
  }

  async updateOpenPositions() {
    const now = Date.now();
    const toClose = [];

    for (const [symbol, pos] of this.openPositions) {
      const currentPriceStr = await this.redis.get(`current_price:${symbol}`);
      if (!currentPriceStr) continue;
      const currentPrice = parseFloat(currentPriceStr);

      let shouldClose = false;
      let closeReason = '';

      // Check target hit
      if (pos.direction === 'buy' && currentPrice >= pos.targetPrice) { shouldClose = true; closeReason = 'TARGET_HIT'; }
      else if (pos.direction === 'sell' && currentPrice <= pos.targetPrice) { shouldClose = true; closeReason = 'TARGET_HIT'; }

      // Check stop loss
      if (pos.direction === 'buy' && currentPrice <= pos.stopLoss) { shouldClose = true; closeReason = 'STOP_LOSS'; }
      else if (pos.direction === 'sell' && currentPrice >= pos.stopLoss) { shouldClose = true; closeReason = 'STOP_LOSS'; }

      // Timeout
      if (now - pos.entryTime > POSITION_TIMEOUT_MS) { shouldClose = true; closeReason = 'TIMEOUT'; }

      if (shouldClose) {
        const pnlPct = pos.direction === 'buy'
          ? ((currentPrice - pos.entryPrice) / pos.entryPrice) * 100
          : ((pos.entryPrice - currentPrice) / pos.entryPrice) * 100;
        const pnlUSD = pos.positionSize * (pnlPct / 100);

        toClose.push({ symbol, pos, currentPrice, pnlPct, pnlUSD, closeReason });
      }
    }

    for (const trade of toClose) {
      this.openPositions.delete(trade.symbol);
      this.paperCapital += trade.pnlUSD;
      this.metrics.totalTrades++;
      this.metrics.totalPnL += trade.pnlUSD;

      if (trade.pnlUSD > 0) this.metrics.wins++;
      else this.metrics.losses++;

      // Track drawdown
      if (this.paperCapital > this.peakCapital) this.peakCapital = this.paperCapital;
      const drawdown = ((this.peakCapital - this.paperCapital) / this.peakCapital) * 100;
      if (drawdown > this.metrics.maxDrawdown) this.metrics.maxDrawdown = drawdown;

      // Track returns for Sharpe
      this.returns.push(trade.pnlPct);
      if (this.returns.length > 200) this.returns = this.returns.slice(-200);

      this.closedTrades.push({ ...trade, closedAt: Date.now() });
      if (this.closedTrades.length > 500) this.closedTrades = this.closedTrades.slice(-500);

      const emoji = trade.pnlUSD > 0 ? '✅' : '❌';
      log(`${emoji} ${trade.closeReason}: ${trade.symbol} | PnL: ${trade.pnlPct.toFixed(2)}% ($${trade.pnlUSD.toFixed(2)}) | Capital: $${this.paperCapital.toFixed(2)}`);
    }
  }

  calculateSharpe() {
    if (this.returns.length < 10) return 0;
    const mean = this.returns.reduce((a, b) => a + b, 0) / this.returns.length;
    const variance = this.returns.reduce((sum, r) => sum + Math.pow(r - mean, 2), 0) / this.returns.length;
    const stddev = Math.sqrt(variance);
    return stddev > 0 ? (mean / stddev) * Math.sqrt(252) : 0; // Annualized
  }

  async publishMetrics() {
    await this.updateOpenPositions();

    const winRate = this.metrics.totalTrades > 0 ? (this.metrics.wins / this.metrics.totalTrades) * 100 : 0;
    const sharpe = this.calculateSharpe();

    const payload = {
      paperCapital: parseFloat(this.paperCapital.toFixed(2)),
      initialCapital: INITIAL_PAPER_CAPITAL,
      totalReturn: parseFloat(((this.paperCapital - INITIAL_PAPER_CAPITAL) / INITIAL_PAPER_CAPITAL * 100).toFixed(2)),
      totalTrades: this.metrics.totalTrades,
      wins: this.metrics.wins, losses: this.metrics.losses,
      winRate: parseFloat(winRate.toFixed(1)),
      totalPnL: parseFloat(this.metrics.totalPnL.toFixed(2)),
      maxDrawdown: parseFloat(this.metrics.maxDrawdown.toFixed(2)),
      sharpeRatio: parseFloat(sharpe.toFixed(3)),
      openPositions: this.openPositions.size,
      timestamp: Date.now(), source: 'quantum-backtester'
    };

    await this.publisher.publish(CHANNELS.OUTPUT, JSON.stringify(payload));
    await this.redis.set('backtest:metrics', JSON.stringify(payload));
    log(`📊 Capital: $${this.paperCapital.toFixed(2)} | WR: ${winRate.toFixed(0)}% | Trades: ${this.metrics.totalTrades} | Sharpe: ${sharpe.toFixed(2)} | DD: ${this.metrics.maxDrawdown.toFixed(1)}% | Open: ${this.openPositions.size}`);
  }

  setupHeartbeat() {
    setInterval(async () => {
      if (this.publisher?.status === 'ready') {
        await this.publisher.publish(CHANNELS.HEARTBEAT, JSON.stringify({ agent: 'quantumBacktester', state: 'SIMULATING', timestamp: Date.now(), status: `Paper: $${this.paperCapital.toFixed(2)} | WR: ${this.metrics.totalTrades > 0 ? ((this.metrics.wins / this.metrics.totalTrades) * 100).toFixed(0) : 0}%`, metrics: { paperCapital: this.paperCapital, trades: this.metrics.totalTrades, openPositions: this.openPositions.size } }));
      }
    }, 10000);
  }

  async start() {
    if (this.isRunning) return;
    await this.initialize();
    this.setupHeartbeat();
    setInterval(() => this.publishMetrics(), METRICS_INTERVAL);
    this.isRunning = true;
    log('🟢 Quantum Backtester ONLINE');
  }

  async stop() {
    if (!this.isRunning) return;
    this.isRunning = false;
    await Promise.all([this.redis?.quit(), this.publisher?.quit(), this.subscriber?.quit()].filter(Boolean));
    log('🔴 Quantum Backtester OFFLINE');
  }
}

const backtester = new QuantumBacktester();
backtester.start().catch(err => { log(`❌ Fatal: ${err.message}`); process.exit(1); });
process.on('SIGINT', async () => { await backtester.stop(); process.exit(0); });
process.on('SIGTERM', async () => { await backtester.stop(); process.exit(0); });
export default backtester;
export { QuantumBacktester, CHANNELS };
