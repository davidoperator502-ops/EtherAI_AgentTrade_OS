/**
 * 🦅 ETHERAI AGENTTRADE OS v2.4
 * AGENTE: Correlation Engine
 * OBJETIVO: Cruzar TradFi (Nasdaq, S&P500, VIX) vs Crypto
 * OUT → CORRELATION_ALERT
 */

import Redis from 'ioredis';
import { EventEmitter } from 'events';

const REDIS_HOST = process.env.REDIS_HOST || '127.0.0.1';
const REDIS_PORT = parseInt(process.env.REDIS_PORT) || 6379;
const SCAN_INTERVAL = 30000;
const CORRELATION_WINDOW = 30;
const DIVERGENCE_THRESHOLD = 0.3;

const TRADFI_KEYS = ['SPX500', 'NAS100', 'DJI30', 'VIX'];
const CRYPTO_KEYS = ['BTCUSDT', 'ETHUSDT', 'SOLUSDT'];
const CHANNELS = { OUTPUT: 'CORRELATION_ALERT', HEARTBEAT: 'SYSTEM_HEARTBEAT' };

const log = (msg) => console.log(`[${new Date().toISOString()}] [CORRELATION-ENGINE] ${msg}`);

class CorrelationEngine extends EventEmitter {
  constructor() {
    super();
    this.redis = null; this.publisher = null;
    this.isRunning = false; this.isInitialized = false;
    this.priceHistory = new Map();
    this.correlationMatrix = new Map();
    this.alertCount = 0;
  }

  async initialize() {
    log('Inicializando motor de correlación...');
    this.redis = new Redis({ host: REDIS_HOST, port: REDIS_PORT, maxRetriesPerRequest: 3, retryStrategy: (t) => Math.min(t * 200, 2000), enableReadyCheck: true, lazyConnect: true, connectTimeout: 10000 });
    this.publisher = this.redis.duplicate();
    await Promise.all([this.redis.connect(), this.publisher.connect()]);
    this.isInitialized = true;
    log('✅ Motor de correlación activo');
  }

  async collectPrices() {
    const allSymbols = [...TRADFI_KEYS, ...CRYPTO_KEYS];
    for (const sym of allSymbols) {
      try {
        const priceStr = await this.redis.get(`current_price:${sym}`);
        if (!priceStr) continue;
        const price = parseFloat(priceStr);
        if (isNaN(price)) continue;
        if (!this.priceHistory.has(sym)) this.priceHistory.set(sym, []);
        const hist = this.priceHistory.get(sym);
        hist.push({ price, ts: Date.now() });
        if (hist.length > 100) this.priceHistory.set(sym, hist.slice(-100));
      } catch (_) {}
    }
  }

  calculatePearson(arr1, arr2) {
    const n = Math.min(arr1.length, arr2.length);
    if (n < 5) return 0;
    const s1 = arr1.slice(-n), s2 = arr2.slice(-n);
    const m1 = s1.reduce((a, b) => a + b, 0) / n;
    const m2 = s2.reduce((a, b) => a + b, 0) / n;
    let num = 0, d1 = 0, d2 = 0;
    for (let i = 0; i < n; i++) {
      const dx = s1[i] - m1, dy = s2[i] - m2;
      num += dx * dy; d1 += dx * dx; d2 += dy * dy;
    }
    const den = Math.sqrt(d1 * d2);
    return den > 0 ? num / den : 0;
  }

  async analyzeCorrelations() {
    await this.collectPrices();

    for (const crypto of CRYPTO_KEYS) {
      const cryptoHist = this.priceHistory.get(crypto);
      if (!cryptoHist || cryptoHist.length < CORRELATION_WINDOW) continue;
      const cryptoPrices = cryptoHist.slice(-CORRELATION_WINDOW).map(h => h.price);

      for (const tradfi of TRADFI_KEYS) {
        const tradfiHist = this.priceHistory.get(tradfi);
        if (!tradfiHist || tradfiHist.length < CORRELATION_WINDOW) continue;
        const tradfiPrices = tradfiHist.slice(-CORRELATION_WINDOW).map(h => h.price);

        const corr = this.calculatePearson(cryptoPrices, tradfiPrices);
        const key = `${crypto}-${tradfi}`;
        const prevCorr = this.correlationMatrix.get(key) || corr;
        this.correlationMatrix.set(key, corr);

        await this.redis.hset('correlations:matrix', key, JSON.stringify({ correlation: parseFloat(corr.toFixed(3)), crypto, tradfi, timestamp: Date.now() }));

        // Detect correlation breakdown (divergence)
        const corrDelta = Math.abs(corr - prevCorr);
        if (corrDelta > DIVERGENCE_THRESHOLD) {
          this.alertCount++;
          const alert = {
            crypto, tradfi, previousCorrelation: parseFloat(prevCorr.toFixed(3)),
            currentCorrelation: parseFloat(corr.toFixed(3)),
            correlationDelta: parseFloat(corrDelta.toFixed(3)),
            divergenceType: corr < prevCorr ? 'DECOUPLING' : 'RECOUPLING',
            actionable: true, timestamp: Date.now(), source: 'correlation-engine'
          };
          await this.publisher.publish(CHANNELS.OUTPUT, JSON.stringify(alert));
          log(`🔗 ${alert.divergenceType}: ${crypto}↔${tradfi} | Corr: ${prevCorr.toFixed(2)} → ${corr.toFixed(2)} | Δ${corrDelta.toFixed(2)}`);
        }
      }
    }
  }

  setupHeartbeat() {
    setInterval(async () => {
      if (this.publisher?.status === 'ready') {
        await this.publisher.publish(CHANNELS.HEARTBEAT, JSON.stringify({ agent: 'correlationEngine', state: 'ANALYZING', timestamp: Date.now(), status: `${this.correlationMatrix.size} pares de correlación | ${this.alertCount} alertas`, metrics: { pairs: this.correlationMatrix.size, alerts: this.alertCount, symbolsTracked: this.priceHistory.size } }));
      }
    }, 10000);
  }

  async start() {
    if (this.isRunning) return;
    await this.initialize();
    this.setupHeartbeat();
    await this.analyzeCorrelations();
    setInterval(() => this.analyzeCorrelations(), SCAN_INTERVAL);
    this.isRunning = true;
    log('🟢 Correlation Engine ONLINE');
  }

  async stop() {
    if (!this.isRunning) return;
    this.isRunning = false;
    await Promise.all([this.redis?.quit(), this.publisher?.quit()].filter(Boolean));
    log('🔴 Correlation Engine OFFLINE');
  }
}

const engine = new CorrelationEngine();
engine.start().catch(err => { log(`❌ Fatal: ${err.message}`); process.exit(1); });
process.on('SIGINT', async () => { await engine.stop(); process.exit(0); });
process.on('SIGTERM', async () => { await engine.stop(); process.exit(0); });
export default engine;
export { CorrelationEngine, CHANNELS };
