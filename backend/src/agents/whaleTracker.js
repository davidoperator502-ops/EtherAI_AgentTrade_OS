/**
 * 🦅 ETHERAI AGENTTRADE OS v2.4
 * AGENTE: Whale Tracker
 * OBJETIVO: Rastrear movimientos masivos y detectar actividad institucional
 * IN  ← SIGNAL_DETECTED | OUT → WHALE_ALERT
 */

import Redis from 'ioredis';
import { EventEmitter } from 'events';

const REDIS_HOST = process.env.REDIS_HOST || '127.0.0.1';
const REDIS_PORT = parseInt(process.env.REDIS_PORT) || 6379;

const PRICE_JUMP_THRESHOLD = 1.0;
const VOLUME_SPIKE_MULTIPLIER = 3.0;
const TRACKING_WINDOW_MS = 30000;
const VOLUME_HISTORY_SIZE = 50;
const WHALE_COOLDOWN_MS = 60000;

const CHANNELS = { INPUT: 'SIGNAL_DETECTED', OUTPUT: 'WHALE_ALERT', HEARTBEAT: 'SYSTEM_HEARTBEAT' };
const STREAMS = { WHALE_LOG: 'whales:events' };

const log = (msg, data = null) => {
  console.log(`[${new Date().toISOString()}] [WHALE-TRACKER] ${msg}`, data || '');
};

class WhaleTracker extends EventEmitter {
  constructor() {
    super();
    this.redis = null; this.subscriber = null; this.publisher = null;
    this.isRunning = false; this.isInitialized = false;
    this.priceHistory = new Map();
    this.volumeBaseline = new Map();
    this.whaleAlerts = new Map();
    this.alertCount = 0;
  }

  async initialize() {
    log('Inicializando sonar de ballenas...');
    this.redis = new Redis({ host: REDIS_HOST, port: REDIS_PORT, maxRetriesPerRequest: 3, retryStrategy: (t) => Math.min(t * 200, 2000), enableReadyCheck: true, lazyConnect: true, connectTimeout: 10000 });
    this.publisher = this.redis.duplicate();
    this.subscriber = this.redis.duplicate();
    await Promise.all([this.redis.connect(), this.publisher.connect(), this.subscriber.connect()]);
    await this.subscriber.subscribe(CHANNELS.INPUT);
    this.subscriber.on('message', async (ch, msg) => {
      if (ch !== CHANNELS.INPUT) return;
      try { await this.trackMovement(JSON.parse(msg)); } catch (_) {}
    });
    this.isInitialized = true;
    log('✅ Sonar de ballenas activo');
  }

  async trackMovement(signal) {
    const { symbol, price, volume, timestamp } = signal;
    if (!symbol || !price) return;
    const p = parseFloat(price), v = parseFloat(volume) || 0, now = timestamp || Date.now();

    if (!this.priceHistory.has(symbol)) this.priceHistory.set(symbol, []);
    const history = this.priceHistory.get(symbol);
    history.push({ price: p, volume: v, ts: now });
    this.priceHistory.set(symbol, history.filter(h => h.ts > now - TRACKING_WINDOW_MS));

    if (!this.volumeBaseline.has(symbol)) this.volumeBaseline.set(symbol, { samples: [], avg: 0 });
    const baseline = this.volumeBaseline.get(symbol);
    baseline.samples.push(v);
    if (baseline.samples.length > VOLUME_HISTORY_SIZE) baseline.samples = baseline.samples.slice(-VOLUME_HISTORY_SIZE);
    baseline.avg = baseline.samples.reduce((a, b) => a + b, 0) / baseline.samples.length;

    await this.detectWhaleActivity(symbol, p, v, now);
  }

  async detectWhaleActivity(symbol, currentPrice, currentVolume, now) {
    const lastAlert = this.whaleAlerts.get(symbol) || 0;
    if (now - lastAlert < WHALE_COOLDOWN_MS) return;
    const history = this.priceHistory.get(symbol);
    if (!history || history.length < 2) return;

    const oldest = history[0];
    const priceChangePct = ((currentPrice - oldest.price) / oldest.price) * 100;
    const absPriceChange = Math.abs(priceChangePct);
    const baseline = this.volumeBaseline.get(symbol);
    const volumeRatio = baseline?.avg > 0 ? currentVolume / baseline.avg : 1;

    let whaleDetected = false, whaleType = '', severity = 'LOW';

    if (absPriceChange >= PRICE_JUMP_THRESHOLD) {
      whaleDetected = true;
      whaleType = priceChangePct > 0 ? 'WHALE_BUY_PRESSURE' : 'WHALE_SELL_PRESSURE';
      severity = absPriceChange >= 3 ? 'CRITICAL' : absPriceChange >= 2 ? 'HIGH' : 'MEDIUM';
    }
    if (volumeRatio >= VOLUME_SPIKE_MULTIPLIER) {
      whaleDetected = true;
      whaleType = whaleType || 'VOLUME_ANOMALY';
      severity = volumeRatio >= 5 ? 'CRITICAL' : volumeRatio >= 4 ? 'HIGH' : 'MEDIUM';
    }
    if (absPriceChange >= PRICE_JUMP_THRESHOLD * 0.7 && volumeRatio >= VOLUME_SPIKE_MULTIPLIER * 0.7) {
      whaleDetected = true; whaleType = 'INSTITUTIONAL_ACCUMULATION'; severity = 'HIGH';
    }
    if (!whaleDetected) return;

    this.alertCount++;
    this.whaleAlerts.set(symbol, now);
    const alert = { symbol, whaleType, severity, priceChangePct: parseFloat(priceChangePct.toFixed(3)), volumeRatio: parseFloat(volumeRatio.toFixed(2)), currentPrice, direction: priceChangePct > 0 ? 'buy' : 'sell', timestamp: now, source: 'whale-tracker' };

    await this.publisher.publish(CHANNELS.OUTPUT, JSON.stringify(alert));
    await this.redis.hset('whales:latest', symbol, JSON.stringify(alert));
    await this.redis.xadd(STREAMS.WHALE_LOG, '*', 'alert', JSON.stringify(alert));
    log(`🐋 ${whaleType} en ${symbol} | Cambio: ${priceChangePct.toFixed(2)}% | Vol: ${volumeRatio.toFixed(1)}x | ${severity}`);
  }

  setupHeartbeat() {
    setInterval(async () => {
      if (this.publisher?.status === 'ready') {
        await this.publisher.publish(CHANNELS.HEARTBEAT, JSON.stringify({ agent: 'whaleTracker', state: 'TRACKING', timestamp: Date.now(), status: `Rastreando ${this.priceHistory.size} activos | ${this.alertCount} ballenas`, metrics: { assetsTracked: this.priceHistory.size, totalAlerts: this.alertCount } }));
      }
    }, 10000);
  }

  async start() {
    if (this.isRunning) return;
    await this.initialize();
    this.setupHeartbeat();
    setInterval(() => {
      const cutoff = Date.now() - TRACKING_WINDOW_MS * 2;
      for (const [sym, hist] of this.priceHistory) {
        this.priceHistory.set(sym, hist.filter(h => h.ts > cutoff));
        if (this.priceHistory.get(sym).length === 0) this.priceHistory.delete(sym);
      }
    }, 30000);
    this.isRunning = true;
    log('🟢 Whale Tracker ONLINE');
  }

  async stop() {
    if (!this.isRunning) return;
    this.isRunning = false;
    await Promise.all([this.redis?.quit(), this.publisher?.quit(), this.subscriber?.quit()].filter(Boolean));
    log('🔴 Whale Tracker OFFLINE');
  }
}

const tracker = new WhaleTracker();
tracker.start().catch(err => { log('❌ Fatal:', err.message); process.exit(1); });
process.on('SIGINT', async () => { await tracker.stop(); process.exit(0); });
process.on('SIGTERM', async () => { await tracker.stop(); process.exit(0); });
export default tracker;
export { WhaleTracker, CHANNELS };
