/**
 * 🦅 ETHERAI AGENTTRADE OS v2.4
 * AGENTE: Volatility Hunter
 * OBJETIVO: Detectar cambios de régimen de volatilidad (compresión → expansión)
 * IN  ← SIGNAL_DETECTED | OUT → VOLATILITY_REGIME_CHANGE
 */

import Redis from 'ioredis';
import { EventEmitter } from 'events';

const REDIS_HOST = process.env.REDIS_HOST || '127.0.0.1';
const REDIS_PORT = parseInt(process.env.REDIS_PORT) || 6379;

const SCAN_INTERVAL = parseInt(process.env.SCAN_INTERVAL) || 20000;
const BB_PERIOD = 20;
const BB_STDDEV = 2;
const ATR_PERIOD = 14;
const SQUEEZE_THRESHOLD = 0.015;
const EXPANSION_THRESHOLD = 0.04;
const MIN_CANDLES = 25;

const CHANNELS = { INPUT: 'SIGNAL_DETECTED', OUTPUT: 'VOLATILITY_REGIME_CHANGE', HEARTBEAT: 'SYSTEM_HEARTBEAT' };

const log = (msg, data = null) => {
  console.log(`[${new Date().toISOString()}] [VOLATILITY-HUNTER] ${msg}`, data || '');
};

class VolatilityHunter extends EventEmitter {
  constructor() {
    super();
    this.redis = null; this.subscriber = null; this.publisher = null;
    this.isRunning = false; this.isInitialized = false;
    this.priceCandles = new Map();
    this.currentRegimes = new Map();
    this.alertCount = 0;
  }

  async initialize() {
    log('Calibrando sensores de volatilidad...');
    this.redis = new Redis({ host: REDIS_HOST, port: REDIS_PORT, maxRetriesPerRequest: 3, retryStrategy: (t) => Math.min(t * 200, 2000), enableReadyCheck: true, lazyConnect: true, connectTimeout: 10000 });
    this.publisher = this.redis.duplicate();
    this.subscriber = this.redis.duplicate();
    await Promise.all([this.redis.connect(), this.publisher.connect(), this.subscriber.connect()]);

    await this.subscriber.subscribe(CHANNELS.INPUT);
    this.subscriber.on('message', async (ch, msg) => {
      if (ch !== CHANNELS.INPUT) return;
      try { const s = JSON.parse(msg); this.ingestPrice(s); } catch (_) {}
    });
    this.isInitialized = true;
    log('✅ Sensores de volatilidad calibrados');
  }

  ingestPrice(signal) {
    const { symbol, price, volume, timestamp } = signal;
    if (!symbol || !price) return;
    const p = parseFloat(price), v = parseFloat(volume) || 0, now = timestamp || Date.now();
    if (!this.priceCandles.has(symbol)) this.priceCandles.set(symbol, []);
    const candles = this.priceCandles.get(symbol);
    const last = candles[candles.length - 1];
    const window = 15000;
    if (last && (now - last.ts) < window) {
      last.high = Math.max(last.high, p); last.low = Math.min(last.low, p); last.close = p; last.volume += v;
    } else {
      candles.push({ open: p, high: p, low: p, close: p, volume: v, ts: now });
    }
    if (candles.length > 100) this.priceCandles.set(symbol, candles.slice(-100));
  }

  calculateBollingerWidth(closes) {
    if (closes.length < BB_PERIOD) return null;
    const slice = closes.slice(-BB_PERIOD);
    const sma = slice.reduce((a, b) => a + b, 0) / BB_PERIOD;
    const variance = slice.reduce((sum, p) => sum + Math.pow(p - sma, 2), 0) / BB_PERIOD;
    const stddev = Math.sqrt(variance);
    const upper = sma + BB_STDDEV * stddev;
    const lower = sma - BB_STDDEV * stddev;
    const width = sma > 0 ? (upper - lower) / sma : 0;
    return { width, sma, upper, lower, stddev };
  }

  calculateATR(candles) {
    if (candles.length < ATR_PERIOD + 1) return null;
    const recent = candles.slice(-(ATR_PERIOD + 1));
    let trSum = 0;
    for (let i = 1; i < recent.length; i++) {
      const high = recent[i].high, low = recent[i].low, prevClose = recent[i - 1].close;
      const tr = Math.max(high - low, Math.abs(high - prevClose), Math.abs(low - prevClose));
      trSum += tr;
    }
    return trSum / ATR_PERIOD;
  }

  calculateRealizedVol(closes) {
    if (closes.length < 10) return 0;
    const returns = [];
    for (let i = 1; i < closes.length; i++) {
      returns.push(Math.log(closes[i] / closes[i - 1]));
    }
    const mean = returns.reduce((a, b) => a + b, 0) / returns.length;
    const variance = returns.reduce((sum, r) => sum + Math.pow(r - mean, 2), 0) / returns.length;
    return Math.sqrt(variance) * 100;
  }

  async scanVolatilityRegimes() {
    for (const [symbol, candles] of this.priceCandles) {
      if (candles.length < MIN_CANDLES) continue;

      const closes = candles.map(c => c.close);
      const bb = this.calculateBollingerWidth(closes);
      const atr = this.calculateATR(candles);
      const realizedVol = this.calculateRealizedVol(closes);

      if (!bb || !atr) continue;

      const prevRegime = this.currentRegimes.get(symbol) || 'UNKNOWN';
      let newRegime = 'NORMAL';

      if (bb.width < SQUEEZE_THRESHOLD) newRegime = 'SQUEEZE';
      else if (bb.width > EXPANSION_THRESHOLD) newRegime = 'EXPANSION';
      else if (realizedVol > 5) newRegime = 'HIGH_VOLATILITY';
      else if (realizedVol < 0.5) newRegime = 'LOW_VOLATILITY';

      // Detect transition
      if (prevRegime !== newRegime && prevRegime !== 'UNKNOWN') {
        this.alertCount++;
        const payload = {
          symbol, previousRegime: prevRegime, newRegime,
          bbWidth: parseFloat(bb.width.toFixed(5)),
          atr: parseFloat(atr.toFixed(6)),
          realizedVol: parseFloat(realizedVol.toFixed(3)),
          currentPrice: closes[closes.length - 1],
          actionable: (prevRegime === 'SQUEEZE' && newRegime === 'EXPANSION'),
          timestamp: Date.now(), source: 'volatility-hunter'
        };

        await this.publisher.publish(CHANNELS.OUTPUT, JSON.stringify(payload));
        await this.redis.hset('volatility:regime', symbol, JSON.stringify(payload));

        const emoji = payload.actionable ? '🌋' : '🌪️';
        log(`${emoji} RÉGIMEN ${prevRegime} → ${newRegime} en ${symbol} | BBW: ${bb.width.toFixed(4)} | ATR: ${atr.toFixed(4)} | RVol: ${realizedVol.toFixed(2)}%`);
      }

      this.currentRegimes.set(symbol, newRegime);
    }
  }

  setupHeartbeat() {
    setInterval(async () => {
      if (this.publisher?.status === 'ready') {
        await this.publisher.publish(CHANNELS.HEARTBEAT, JSON.stringify({ agent: 'volatilityHunter', state: 'SCANNING', timestamp: Date.now(), status: `Escaneando ${this.priceCandles.size} activos | ${this.alertCount} cambios de régimen`, metrics: { symbolsTracked: this.priceCandles.size, totalAlerts: this.alertCount, regimes: Object.fromEntries([...this.currentRegimes].slice(0, 10)) } }));
      }
    }, 10000);
  }

  async start() {
    if (this.isRunning) return;
    await this.initialize();
    this.setupHeartbeat();
    setInterval(() => this.scanVolatilityRegimes(), SCAN_INTERVAL);
    this.isRunning = true;
    log('🟢 Volatility Hunter ONLINE');
  }

  async stop() {
    if (!this.isRunning) return;
    this.isRunning = false;
    await Promise.all([this.redis?.quit(), this.publisher?.quit(), this.subscriber?.quit()].filter(Boolean));
    log('🔴 Volatility Hunter OFFLINE');
  }
}

const hunter = new VolatilityHunter();
hunter.start().catch(err => { log('❌ Fatal:', err.message); process.exit(1); });
process.on('SIGINT', async () => { await hunter.stop(); process.exit(0); });
process.on('SIGTERM', async () => { await hunter.stop(); process.exit(0); });
export default hunter;
export { VolatilityHunter, CHANNELS };
