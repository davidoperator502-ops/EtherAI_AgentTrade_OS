/**
 * 🦅 ETHERAI AGENTTRADE OS v2.4
 * AGENTE: Portfolio Rebalancer
 * OBJETIVO: Ajuste dinámico de los $1,000 rotativos entre posiciones
 * OUT → REBALANCE_SIGNAL
 */

import Redis from 'ioredis';
import { EventEmitter } from 'events';

const REDIS_HOST = process.env.REDIS_HOST || '127.0.0.1';
const REDIS_PORT = parseInt(process.env.REDIS_PORT) || 6379;
const REBALANCE_INTERVAL = 60000;
const MAX_POSITION_WEIGHT = 0.25;
const MIN_POSITION_WEIGHT = 0.02;
const DRIFT_THRESHOLD = 0.20;
const BASE_CAPITAL = (() => {
  const v = parseFloat(process.env.VAULT_CAPITAL);
  if (isNaN(v)) {
    console.warn('⚠️ [PORTFOLIO-REBALANCER] Missing VAULT_CAPITAL, falling back to 1000');
    return 1000;
  }
  return v;
})();

const CHANNELS = { OUTPUT: 'REBALANCE_SIGNAL', HEARTBEAT: 'SYSTEM_HEARTBEAT' };
const log = (msg) => console.log(`[${new Date().toISOString()}] [PORTFOLIO-REBALANCER] ${msg}`);

class PortfolioRebalancer extends EventEmitter {
  constructor() {
    super();
    this.redis = null; this.publisher = null;
    this.isRunning = false; this.isInitialized = false;
    this.targetAllocations = new Map();
    this.currentAllocations = new Map();
    this.rebalanceCount = 0;
    this.assessmentCount = 0;
  }

  async initialize() {
    log('Inicializando motor de rebalanceo...');
    this.redis = new Redis({ host: REDIS_HOST, port: REDIS_PORT, maxRetriesPerRequest: 3, retryStrategy: (t) => Math.min(t * 200, 2000), enableReadyCheck: true, lazyConnect: true, connectTimeout: 10000 });
    this.publisher = this.redis.duplicate();
    await Promise.all([this.redis.connect(), this.publisher.connect()]);
    this.isInitialized = true;
    log('✅ Motor de rebalanceo activo');
  }

  async assessPortfolio() {
    this.assessmentCount++;
    try {
      // Read active positions from Redis
      const positionsStr = await this.redis.get('portfolio:active_positions');
      const positions = positionsStr ? JSON.parse(positionsStr) : [];

      if (positions.length === 0) {
        // Try reading from individual keys
        const keys = await this.redis.keys('position:*');
        for (const key of keys.slice(0, 20)) {
          try {
            const posData = await this.redis.get(key);
            if (posData) positions.push(JSON.parse(posData));
          } catch (_) {}
        }
      }

      if (positions.length === 0) return;

      // Calculate current weights
      let totalValue = 0;
      const currentWeights = new Map();

      for (const pos of positions) {
        const symbol = pos.symbol || pos.ticker;
        const currentPriceStr = await this.redis.get(`current_price:${symbol}`);
        const currentPrice = parseFloat(currentPriceStr) || parseFloat(pos.entryPrice) || 0;
        const qty = parseFloat(pos.quantity) || parseFloat(pos.size) || 0;
        const posValue = currentPrice * qty;
        totalValue += posValue;
        currentWeights.set(symbol, posValue);
      }

      if (totalValue === 0) return;

      // Calculate target weights (equal weight for now)
      const n = positions.length;
      const equalWeight = Math.min(MAX_POSITION_WEIGHT, Math.max(MIN_POSITION_WEIGHT, 1 / n));

      // Check for drift
      const drifted = [];
      for (const [symbol, value] of currentWeights) {
        const currentWeight = value / totalValue;
        const drift = Math.abs(currentWeight - equalWeight);

        this.currentAllocations.set(symbol, { weight: currentWeight, value, drift });

        if (drift > DRIFT_THRESHOLD * equalWeight) {
          drifted.push({
            symbol, currentWeight: parseFloat(currentWeight.toFixed(4)),
            targetWeight: parseFloat(equalWeight.toFixed(4)),
            drift: parseFloat(drift.toFixed(4)),
            action: currentWeight > equalWeight ? 'REDUCE' : 'INCREASE',
            adjustmentUSD: parseFloat(((equalWeight - currentWeight) * totalValue).toFixed(2))
          });
        }
      }

      if (drifted.length > 0) {
        this.rebalanceCount++;
        const signal = {
          totalPositions: n, totalValue: parseFloat(totalValue.toFixed(2)),
          baseCapital: BASE_CAPITAL,
          driftedPositions: drifted, rebalanceNeeded: true,
          timestamp: Date.now(), source: 'portfolio-rebalancer'
        };

        await this.publisher.publish(CHANNELS.OUTPUT, JSON.stringify(signal));
        await this.redis.set('portfolio:rebalance_signal', JSON.stringify(signal));
        log(`⚖️ REBALANCEO: ${drifted.length}/${n} posiciones con drift | Total: $${totalValue.toFixed(2)}`);
        for (const d of drifted) {
          log(`   ${d.action} ${d.symbol}: ${(d.currentWeight * 100).toFixed(1)}% → ${(d.targetWeight * 100).toFixed(1)}% | Adj: $${d.adjustmentUSD}`);
        }
      }
    } catch (err) {
      log(`Error en assessment: ${err.message}`);
    }
  }

  setupHeartbeat() {
    setInterval(async () => {
      if (this.publisher?.status === 'ready') {
        await this.publisher.publish(CHANNELS.HEARTBEAT, JSON.stringify({ agent: 'portfolioRebalancer', state: 'MONITORING', timestamp: Date.now(), status: `${this.currentAllocations.size} posiciones | ${this.rebalanceCount} rebalanceos`, metrics: { positions: this.currentAllocations.size, rebalances: this.rebalanceCount, assessments: this.assessmentCount } }));
      }
    }, 10000);
  }

  async start() {
    if (this.isRunning) return;
    await this.initialize();
    this.setupHeartbeat();
    await this.assessPortfolio();
    setInterval(() => this.assessPortfolio(), REBALANCE_INTERVAL);
    this.isRunning = true;
    log('🟢 Portfolio Rebalancer ONLINE');
  }

  async stop() {
    if (!this.isRunning) return;
    this.isRunning = false;
    await Promise.all([this.redis?.quit(), this.publisher?.quit()].filter(Boolean));
    log('🔴 Portfolio Rebalancer OFFLINE');
  }
}

const rebalancer = new PortfolioRebalancer();
rebalancer.start().catch(err => { log(`❌ Fatal: ${err.message}`); process.exit(1); });
process.on('SIGINT', async () => { await rebalancer.stop(); process.exit(0); });
process.on('SIGTERM', async () => { await rebalancer.stop(); process.exit(0); });
export default rebalancer;
export { PortfolioRebalancer, CHANNELS };
