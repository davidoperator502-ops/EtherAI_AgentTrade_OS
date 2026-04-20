/**
 * 🦅 ETHERAI AGENTTRADE OS v7.0 — OMNI-VOLATILITY ASIMÉTRICA
 * AGENTE: Correlation Engine
 * OBJETIVO: 1) Cruzar TradFi vs Crypto  2) Crypto-Crypto matrix → Anti-Clumping
 * OUT → CORRELATION_ALERT | ESCRIBE → correlations:crypto_matrix (Redis)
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
// ━━ v7.0: Expandido 22→57 activos — Cobertura completa de todos los sectores ━━
// Símbolos alineados con omni-v7-redis-init.js y omni-v7-atr-backfill.js
// MATIC→POL, RNDR→RENDER, OCEAN→FET (mergeado), CRO eliminado (delistado)
const CRYPTO_EXTENDED = [
  // ── L1 Mayor (Blue Chips) ──
  'BTCUSDT', 'ETHUSDT', 'SOLUSDT', 'AVAXUSDT', 'ADAUSDT', 'DOTUSDT',
  'ATOMUSDT', 'NEARUSDT', 'APTUSDT', 'SUIUSDT', 'ALGOUSDT', 'FTMUSDT',
  'SEIUSDT', 'TIAUSDT',
  // ── Exchange Token ──
  'BNBUSDT',
  // ── L2 / Rollups ──
  'ARBUSDT', 'OPUSDT', 'POLUSDT', 'STRKUSDT', 'IMXUSDT',
  // ── Memecoins ──
  'DOGEUSDT', 'SHIBUSDT', 'PEPEUSDT', 'WIFUSDT', 'BONKUSDT',
  // ── IA / DePIN / Compute ──
  'RENDERUSDT', 'INJUSDT', 'FETUSDT', 'AKTUSDT', 'TAOUSDT', 'WLDUSDT', 'ARUSDT',
  // ── DeFi ──
  'LINKUSDT', 'UNIUSDT', 'AAVEUSDT', 'CRVUSDT', 'SNXUSDT', 'DYDXUSDT',
  'JUPUSDT', 'PENDLEUSDT',
  // ── Remesa / Payment ──
  'XRPUSDT', 'XLMUSDT',
  // ── Gaming / Metaverso ──
  'GALAUSDT', 'SANDUSDT', 'AXSUSDT', 'MANAUSDT', 'ENJUSDT',
  // ── Storage ──
  'FILUSDT', 'STORJUSDT',
  // ── Extra — Alta liquidez ──
  'LTCUSDT', 'TRXUSDT', 'ETCUSDT', 'BCHUSDT', 'XTZUSDT', 'HBARUSDT', 'VETUSDT'
];
const HIGH_CORRELATION_THRESHOLD = 0.75; // Correlación >0.75 = "mismo sector proxy"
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
    // ━━ v7.0: Recolectar precios de TODOS los activos (TradFi + 57 Crypto) ━━
    const allSymbols = [...TRADFI_KEYS, ...CRYPTO_EXTENDED];

    // Pipeline para efficiency: 1 Redis round-trip en lugar de 61
    const pipe = this.redis.pipeline();
    for (const sym of allSymbols) {
      pipe.get(`current_price:${sym}`);
    }
    const results = await pipe.exec();

    const now = Date.now();
    for (let i = 0; i < allSymbols.length; i++) {
      const sym = allSymbols[i];
      const [err, priceStr] = results[i];
      if (err || !priceStr) continue;
      const price = parseFloat(priceStr);
      if (isNaN(price)) continue;

      if (!this.priceHistory.has(sym)) this.priceHistory.set(sym, []);
      const hist = this.priceHistory.get(sym);
      hist.push({ price, ts: now });
      if (hist.length > 100) this.priceHistory.set(sym, hist.slice(-100));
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

    // ━━ TradFi ↔ Crypto (original) ━━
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

    // ━━ v7.0: Crypto ↔ Crypto Matrix (Anti-Clumping) ━━
    await this.analyzeCryptoCryptoMatrix();
  }

  // ═══════════════════════════════════════════════════════════════════
  // 🛡️ CRYPTO-CRYPTO CORRELATION MATRIX → Redis
  // Escribe correlations:crypto_matrix para que el AnalystAgent
  // pueda rechazar señales de activos altamente correlacionados.
  //
  // v7.1: Pase único (O(n²)) — calcula pares Y peers en la misma iteración
  // ═══════════════════════════════════════════════════════════════════
  async analyzeCryptoCryptoMatrix() {
    const availableSymbols = CRYPTO_EXTENDED.filter(sym => {
      const hist = this.priceHistory.get(sym);
      return hist && hist.length >= CORRELATION_WINDOW;
    });

    if (availableSymbols.length < 3) return;

    const matrixPipeline = this.redis.pipeline();
    let pairsCalculated = 0;

    // ━━ Pre-extraer arrays de precios para evitar re-slicing ━━
    const priceArrays = new Map();
    for (const sym of availableSymbols) {
      priceArrays.set(sym, this.priceHistory.get(sym).slice(-CORRELATION_WINDOW).map(h => h.price));
    }

    // ━━ Pase único: calcular pares + construir peers en memoria ━━
    const peerMap = new Map(); // sym → [{symbol, correlation}]
    for (const sym of availableSymbols) {
      peerMap.set(sym, []);
    }

    for (let i = 0; i < availableSymbols.length; i++) {
      const sym1 = availableSymbols[i];
      const prices1 = priceArrays.get(sym1);

      for (let j = i + 1; j < availableSymbols.length; j++) {
        const sym2 = availableSymbols[j];
        const prices2 = priceArrays.get(sym2);

        const corr = this.calculatePearson(prices1, prices2);
        const key = `${sym1}:${sym2}`;

        const corrData = {
          correlation: parseFloat(corr.toFixed(3)),
          symbol1: sym1,
          symbol2: sym2,
          highCorrelation: Math.abs(corr) > HIGH_CORRELATION_THRESHOLD,
          timestamp: Date.now()
        };

        matrixPipeline.hset('correlations:crypto_matrix', key, JSON.stringify(corrData));
        pairsCalculated++;

        // ━━ Si alta correlación, agregar a peer lists de ambos ━━
        if (Math.abs(corr) > HIGH_CORRELATION_THRESHOLD) {
          const corrEntry = { correlation: parseFloat(Math.abs(corr).toFixed(3)), direction: corr > 0 ? 'positive' : 'negative' };
          peerMap.get(sym1).push({ symbol: sym2, ...corrEntry });
          peerMap.get(sym2).push({ symbol: sym1, ...corrEntry });
        }
      }
    }

    // ━━ Escribir peer lists a Redis (para lookup rápido del Analyst) ━━
    for (const [sym, peers] of peerMap) {
      if (peers.length > 0) {
        matrixPipeline.set(`correlations:peers:${sym}`, JSON.stringify(peers), 'EX', 120);
      }
    }

    // ━━ Métrica: símbolos trackeados y cobertura ━━
    const coveragePct = ((availableSymbols.length / CRYPTO_EXTENDED.length) * 100).toFixed(1);
    matrixPipeline.set('correlations:meta', JSON.stringify({
      symbolsTracked: availableSymbols.length,
      totalSymbols: CRYPTO_EXTENDED.length,
      coverage: `${coveragePct}%`,
      pairsCalculated,
      highCorrelationThreshold: HIGH_CORRELATION_THRESHOLD,
      timestamp: Date.now()
    }), 'EX', 120);

    await matrixPipeline.exec();

    if (pairsCalculated > 0) {
      const highCorrCount = [...peerMap.values()].filter(p => p.length > 0).length;
      log(`📊 [CRYPTO-MATRIX] ${pairsCalculated} pares | ${availableSymbols.length}/${CRYPTO_EXTENDED.length} símbolos (${coveragePct}% cobertura) | ${highCorrCount} símbolos con correlación >${HIGH_CORRELATION_THRESHOLD}`);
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
