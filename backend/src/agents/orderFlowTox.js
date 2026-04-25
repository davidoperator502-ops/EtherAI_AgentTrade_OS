/**
 * 🦅 ETHERAI AGENTTRADE OS v2.4
 * AGENTE: Order Flow Toxicity
 * OBJETIVO: Detectar toxicidad en libro de órdenes (spoofing, layering)
 * IN  ← SIGNAL_DETECTED | OUT → TOXICITY_ALERT
 */

import Redis from 'ioredis';
import { EventEmitter } from 'events';

const REDIS_HOST = process.env.REDIS_HOST || '127.0.0.1';
const REDIS_PORT = parseInt(process.env.REDIS_PORT) || 6379;
const SCAN_INTERVAL = 15000;
const IMBALANCE_VELOCITY_THRESHOLD = 0.5;
const VPIN_THRESHOLD = 0.7;
const SPOOF_THRESHOLD = 3.0;

const CHANNELS = { INPUT: 'SIGNAL_DETECTED', OUTPUT: 'TOXICITY_ALERT', HEARTBEAT: 'SYSTEM_HEARTBEAT' };
const log = (msg) => console.log(`[${new Date().toISOString()}] [ORDER-FLOW-TOX] ${msg}`);

class OrderFlowTox extends EventEmitter {
  constructor() {
    super();
    this.redis = null; this.subscriber = null; this.publisher = null;
    this.isRunning = false; this.isInitialized = false;
    this.tradeFlow = new Map();
    this.imbalanceHistory = new Map();
    this.alertCount = 0;
  }

  async initialize() {
    log('Inicializando detector de toxicidad...');
    this.redis = new Redis({ host: REDIS_HOST, port: REDIS_PORT, maxRetriesPerRequest: 3, retryStrategy: (t) => Math.min(t * 200, 2000), enableReadyCheck: true, lazyConnect: true, connectTimeout: 10000 });
    this.publisher = this.redis.duplicate();
    this.subscriber = this.redis.duplicate();
    await Promise.all([this.redis.connect(), this.publisher.connect(), this.subscriber.connect()]);

    await this.subscriber.subscribe(CHANNELS.INPUT);
    this.subscriber.on('message', async (ch, msg) => {
      if (ch !== CHANNELS.INPUT) return;
      try { await this.ingestTrade(JSON.parse(msg)); } catch (_) {}
    });
    this.isInitialized = true;
    log('✅ Detector de toxicidad activo');
  }

  async ingestTrade(signal) {
    const { symbol, price, volume, hotScore, timestamp } = signal;
    if (!symbol || !price) return;
    const p = parseFloat(price), v = parseFloat(volume) || 0;
    if (!this.tradeFlow.has(symbol)) this.tradeFlow.set(symbol, []);
    const flow = this.tradeFlow.get(symbol);
    const direction = hotScore > 55 ? 'buy' : hotScore < 45 ? 'sell' : 'neutral';
    flow.push({ price: p, volume: v, direction, ts: timestamp || Date.now() });
    if (flow.length > 200) this.tradeFlow.set(symbol, flow.slice(-200));
  }

  calculateVPIN(trades) {
    if (trades.length < 20) return 0;
    const recent = trades.slice(-50);
    let buyVol = 0, sellVol = 0;
    for (const t of recent) {
      if (t.direction === 'buy') buyVol += t.volume;
      else if (t.direction === 'sell') sellVol += t.volume;
    }
    const totalVol = buyVol + sellVol;
    return totalVol > 0 ? Math.abs(buyVol - sellVol) / totalVol : 0;
  }

  calculateImbalanceVelocity(symbol) {
    if (!this.imbalanceHistory.has(symbol)) this.imbalanceHistory.set(symbol, []);
    const hist = this.imbalanceHistory.get(symbol);
    if (hist.length < 3) return 0;
    const recent = hist.slice(-5);
    let totalDelta = 0;
    for (let i = 1; i < recent.length; i++) {
      totalDelta += Math.abs(recent[i].imbalance - recent[i - 1].imbalance);
    }
    return totalDelta / (recent.length - 1);
  }

  detectSpoofing(trades) {
    if (trades.length < 10) return { detected: false };
    const recent = trades.slice(-20);
    const first10 = recent.slice(0, 10);
    const last10 = recent.slice(-10);

    const firstBuyVol = first10.filter(t => t.direction === 'buy').reduce((s, t) => s + t.volume, 0);
    const lastBuyVol = last10.filter(t => t.direction === 'buy').reduce((s, t) => s + t.volume, 0);
    const firstSellVol = first10.filter(t => t.direction === 'sell').reduce((s, t) => s + t.volume, 0);
    const lastSellVol = last10.filter(t => t.direction === 'sell').reduce((s, t) => s + t.volume, 0);

    // Spoof: Large volume appears and disappears (ratio > 3x change)
    const buyRatio = firstBuyVol > 0 ? lastBuyVol / firstBuyVol : 1;
    const sellRatio = firstSellVol > 0 ? lastSellVol / firstSellVol : 1;
    const maxRatio = Math.max(buyRatio, 1 / buyRatio, sellRatio, 1 / sellRatio);

    return { detected: maxRatio > SPOOF_THRESHOLD, ratio: maxRatio, side: buyRatio > sellRatio ? 'buy' : 'sell' };
  }

  async scanToxicity() {
    for (const [symbol, trades] of this.tradeFlow) {
      if (trades.length < 10) continue;

      const vpin = this.calculateVPIN(trades);
      const spoof = this.detectSpoofing(trades);

      // Update imbalance history
      if (!this.imbalanceHistory.has(symbol)) this.imbalanceHistory.set(symbol, []);
      this.imbalanceHistory.get(symbol).push({ imbalance: vpin, ts: Date.now() });
      if (this.imbalanceHistory.get(symbol).length > 50) {
        this.imbalanceHistory.set(symbol, this.imbalanceHistory.get(symbol).slice(-50));
      }

      const velocity = this.calculateImbalanceVelocity(symbol);
      const toxicityScore = (vpin * 40) + (velocity * 30) + (spoof.detected ? 30 : 0);

      await this.redis.hset('toxicity:score', symbol, JSON.stringify({ vpin: parseFloat(vpin.toFixed(3)), velocity: parseFloat(velocity.toFixed(3)), spoofDetected: spoof.detected, toxicityScore: parseFloat(toxicityScore.toFixed(1)), timestamp: Date.now() }));

      // ═══════════════════════════════════════════════════════════════════════════
      // 📊 APEX V5.0: Escribir datos para RiskManager
      // ═══════════════════════════════════════════════════════════════════════════
      
      // 1. Volume data para V-ATR trailing
      const recentTrades = trades.slice(-20);
      const buyVol = recentTrades.filter(t => t.direction === 'buy').reduce((s, t) => s + t.volume, 0);
      const sellVol = recentTrades.filter(t => t.direction === 'sell').reduce((s, t) => s + t.volume, 0);
      const totalVol = buyVol + sellVol;
      const institutionalFlow = totalVol > 0 ? (buyVol - sellVol) / totalVol : 0;
      
      await this.redis.set(`apex:volume:${symbol}`, JSON.stringify({
        volumeRatio: vpin,
        institutionalFlow: parseFloat(institutionalFlow.toFixed(3)),
        buyVolume: buyVol,
        sellVolume: sellVol,
        timestamp: Date.now()
      }), 'EX', 30);
      
      // 2. Order Block Detection para Liquidity Wall Ejection
      // Detectar spoofing como Order Block masivo
      if (spoof.detected) {
        const blockSize = spoof.side === 'buy' ? buyVol : sellVol;
        if (blockSize > 10000) { // $10k mínimo para detectar
          await this.redis.set(`apex:orderblock:${symbol}`, JSON.stringify({
            size: blockSize,
            direction: spoof.side,
            isSpoof: true,
            timestamp: Date.now()
          }), 'EX', 60);
          log(`[APEX-DATA] 📊 Order Block: ${symbol} | $${blockSize.toFixed(0)} | ${spoof.side} | (spoof detected)`);
        }
      }

      // Alert on high toxicity
      if (vpin > VPIN_THRESHOLD || spoof.detected || velocity > IMBALANCE_VELOCITY_THRESHOLD) {
        this.alertCount++;
        const alertType = spoof.detected ? 'SPOOFING_DETECTED' : vpin > VPIN_THRESHOLD ? 'HIGH_VPIN' : 'RAPID_IMBALANCE';
        const alert = {
          symbol, alertType, toxicityScore: parseFloat(toxicityScore.toFixed(1)),
          vpin: parseFloat(vpin.toFixed(3)), imbalanceVelocity: parseFloat(velocity.toFixed(3)),
          spoofing: spoof, recommendation: toxicityScore > 50 ? 'AVOID_ENTRY' : 'CAUTION',
          timestamp: Date.now(), source: 'order-flow-tox'
        };
        await this.publisher.publish(CHANNELS.OUTPUT, JSON.stringify(alert));
        log(`🕵️ ${alertType}: ${symbol} | VPIN: ${vpin.toFixed(2)} | Tox: ${toxicityScore.toFixed(0)} | ${alert.recommendation}`);
      }
    }
  }

  setupHeartbeat() {
    setInterval(async () => {
      if (this.publisher?.status === 'ready') {
        await this.publisher.publish(CHANNELS.HEARTBEAT, JSON.stringify({ agent: 'orderFlowTox', state: 'SCANNING', timestamp: Date.now(), status: `Escaneando ${this.tradeFlow.size} activos | ${this.alertCount} alertas de toxicidad`, metrics: { symbolsScanned: this.tradeFlow.size, alerts: this.alertCount } }));
      }
    }, 10000);
  }

  async start() {
    if (this.isRunning) return;
    await this.initialize();
    this.setupHeartbeat();
    setInterval(() => this.scanToxicity(), SCAN_INTERVAL);
    this.isRunning = true;
    log('🟢 Order Flow Toxicity ONLINE');
  }

  async stop() {
    if (!this.isRunning) return;
    this.isRunning = false;
    await Promise.all([this.redis?.quit(), this.publisher?.quit(), this.subscriber?.quit()].filter(Boolean));
    log('🔴 Order Flow Toxicity OFFLINE');
  }
}

const tox = new OrderFlowTox();
tox.start().catch(err => { log(`❌ Fatal: ${err.message}`); process.exit(1); });
process.on('SIGINT', async () => { await tox.stop(); process.exit(0); });
process.on('SIGTERM', async () => { await tox.stop(); process.exit(0); });
export default tox;
export { OrderFlowTox, CHANNELS };
