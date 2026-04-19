/**
 * 🦅 ETHERAI AGENTTRADE OS v2.4
 * AGENTE: Liquidity Sniper (SMC — Smart Money Concepts)
 * OBJETIVO: Detectar Fair Value Gaps (FVG) y Order Blocks Institucionales
 * 
 * SIGNAL FLOW:
 *   IN  ← SIGNAL_DETECTED (from Scout)
 *   OUT → SMC_SIGNAL_DETECTED (to Analyst/Operator)
 */

import Redis from 'ioredis';
import { EventEmitter } from 'events';

// ═══════════════════════════════════════════════════════════════════════
// CONFIGURACIÓN CUÁNTICA
// ═══════════════════════════════════════════════════════════════════════
const REDIS_HOST = process.env.REDIS_HOST || '127.0.0.1';
const REDIS_PORT = parseInt(process.env.REDIS_PORT) || 6379;

const SNIPER_INTERVAL = 15000;          // Escaneo cada 15s
const FVG_MIN_SIZE_PERCENT = 0.15;      // Tamaño mínimo de vacío para ser válido
const ORDER_BLOCK_LOOKBACK = 20;        // Velas de retrospectiva para Order Blocks
const MIN_OB_VOLUME_MULTIPLIER = 1.5;   // Volumen mínimo para identificar OB
const MAX_SIGNALS_CACHE = 50;           // Máx señales en caché por símbolo
const CONFIDENCE_DECAY_MS = 300000;     // Confianza decae después de 5 min

const CHANNELS = {
  INPUT: 'SIGNAL_DETECTED',
  OUTPUT: 'SMC_SIGNAL_DETECTED',
  HEARTBEAT: 'SYSTEM_HEARTBEAT'
};

const STREAMS = {
  SMC_LOG: 'sniper:smc_log'
};

// ═══════════════════════════════════════════════════════════════════════
// LIQUIDITY SNIPER ENGINE
// ═══════════════════════════════════════════════════════════════════════
const log = (msg, data = null) => {
  const ts = new Date().toISOString();
  console.log(`[${ts}] [LIQUIDITY-SNIPER] ${msg}`, data || '');
};

class LiquiditySniper extends EventEmitter {
  constructor() {
    super();
    this.redis = null;
    this.subscriber = null;
    this.publisher = null;
    this.isRunning = false;
    this.isInitialized = false;

    // In-memory caches
    this.priceCandles = new Map();      // symbol → [{open, high, low, close, volume, ts}]
    this.detectedFVGs = new Map();      // symbol → [{type, gapStart, gapEnd, ts}]
    this.detectedOBs = new Map();       // symbol → [{type, zoneHigh, zoneLow, ts}]
    this.signalCount = 0;
    this.scanCount = 0;
  }

  async initialize() {
    try {
      log('Calibrando ópticas del francotirador...');

      this.redis = new Redis({
        host: REDIS_HOST,
        port: REDIS_PORT,
        maxRetriesPerRequest: 3,
        retryStrategy: (times) => Math.min(times * 200, 2000),
        enableReadyCheck: true,
        lazyConnect: true,
        connectTimeout: 10000
      });

      this.publisher = this.redis.duplicate();
      this.subscriber = this.redis.duplicate();

      await Promise.all([
        this.redis.connect(),
        this.publisher.connect(),
        this.subscriber.connect()
      ]);

      await this.subscribeToChannels();
      this.isInitialized = true;
      log('✅ Ópticas calibradas. Cazando vacíos de liquidez (FVG/SMC)...');
    } catch (error) {
      log('❌ Error inicializando:', error.message);
      throw error;
    }
  }

  async subscribeToChannels() {
    await this.subscriber.subscribe(CHANNELS.INPUT);
    log(`Suscrito a ${CHANNELS.INPUT}`);

    this.subscriber.on('message', async (channel, message) => {
      if (channel === CHANNELS.INPUT) {
        try {
          const signal = JSON.parse(message);
          await this.ingestSignal(signal);
        } catch (err) {
          log('Error procesando señal entrante:', err.message);
        }
      }
    });
  }

  // ═══════════════════════════════════════════════════════════════════════
  // INGEST: Build candles from incoming signals
  // ═══════════════════════════════════════════════════════════════════════
  async ingestSignal(signal) {
    const { symbol, price, volume, hotScore, timestamp } = signal;
    if (!symbol || !price) return;

    const p = parseFloat(price);
    const v = parseFloat(volume) || 0;

    if (!this.priceCandles.has(symbol)) {
      this.priceCandles.set(symbol, []);
    }

    const candles = this.priceCandles.get(symbol);
    const now = timestamp || Date.now();

    // Build synthetic candles (each signal = 1 tick → aggregate into 15s candles)
    const candleWindow = 15000; // 15s candles
    const lastCandle = candles[candles.length - 1];

    if (lastCandle && (now - lastCandle.ts) < candleWindow) {
      // Update existing candle
      lastCandle.high = Math.max(lastCandle.high, p);
      lastCandle.low = Math.min(lastCandle.low, p);
      lastCandle.close = p;
      lastCandle.volume += v;
      lastCandle.ticks++;
    } else {
      // New candle
      candles.push({
        open: p,
        high: p,
        low: p,
        close: p,
        volume: v,
        ts: now,
        ticks: 1
      });
    }

    // Keep max 100 candles per symbol
    if (candles.length > 100) {
      this.priceCandles.set(symbol, candles.slice(-100));
    }
  }

  // ═══════════════════════════════════════════════════════════════════════
  // CORE: Fair Value Gap (FVG) Detection
  // ═══════════════════════════════════════════════════════════════════════
  detectFVG(symbol) {
    const candles = this.priceCandles.get(symbol);
    if (!candles || candles.length < 3) return [];

    const fvgs = [];

    for (let i = 2; i < candles.length; i++) {
      const v1 = candles[i - 2]; // Candle 1 (oldest)
      const v2 = candles[i - 1]; // Candle 2 (middle — the impulse)
      const v3 = candles[i];     // Candle 3 (newest)

      // ── BULLISH FVG ──
      // Condition: Candle 3's low is ABOVE Candle 1's high
      // This means price moved so fast upward that a gap was left
      const bullGap = v3.low - v1.high;
      const bullGapPct = v1.high > 0 ? (bullGap / v1.high) * 100 : 0;

      if (bullGap > 0 && bullGapPct >= FVG_MIN_SIZE_PERCENT) {
        fvgs.push({
          type: 'BULLISH_FVG',
          gapStart: v1.high,
          gapEnd: v3.low,
          gapPercent: bullGapPct,
          impulseCandle: {
            open: v2.open,
            close: v2.close,
            range: v2.high - v2.low,
            volume: v2.volume
          },
          candleIndex: i,
          timestamp: v3.ts
        });
      }

      // ── BEARISH FVG ──
      // Condition: Candle 3's high is BELOW Candle 1's low
      const bearGap = v1.low - v3.high;
      const bearGapPct = v1.low > 0 ? (bearGap / v1.low) * 100 : 0;

      if (bearGap > 0 && bearGapPct >= FVG_MIN_SIZE_PERCENT) {
        fvgs.push({
          type: 'BEARISH_FVG',
          gapStart: v1.low,
          gapEnd: v3.high,
          gapPercent: bearGapPct,
          impulseCandle: {
            open: v2.open,
            close: v2.close,
            range: v2.high - v2.low,
            volume: v2.volume
          },
          candleIndex: i,
          timestamp: v3.ts
        });
      }
    }

    return fvgs;
  }

  // ═══════════════════════════════════════════════════════════════════════
  // CORE: Order Block Detection
  // ═══════════════════════════════════════════════════════════════════════
  detectOrderBlocks(symbol) {
    const candles = this.priceCandles.get(symbol);
    if (!candles || candles.length < 5) return [];

    const obs = [];
    const lookback = Math.min(ORDER_BLOCK_LOOKBACK, candles.length - 2);

    // Calculate average volume for comparison
    const avgVolume = candles.slice(-lookback).reduce((s, c) => s + c.volume, 0) / lookback;

    for (let i = candles.length - lookback; i < candles.length - 1; i++) {
      if (i < 1) continue;

      const prev = candles[i - 1];
      const current = candles[i];
      const next = candles[i + 1];

      // ── BULLISH ORDER BLOCK ──
      // Last bearish candle before a strong bullish move with elevated volume
      const isBearish = current.close < current.open;
      const nextIsBullish = next.close > next.open;
      const strongMove = next.high > current.high;
      const highVolume = current.volume > avgVolume * MIN_OB_VOLUME_MULTIPLIER;

      if (isBearish && nextIsBullish && strongMove && highVolume) {
        obs.push({
          type: 'BULLISH_OB',
          zoneHigh: current.open,
          zoneLow: current.low,
          volume: current.volume,
          volumeRatio: avgVolume > 0 ? (current.volume / avgVolume).toFixed(2) : 0,
          candleIndex: i,
          timestamp: current.ts
        });
      }

      // ── BEARISH ORDER BLOCK ──
      // Last bullish candle before a strong bearish move with elevated volume
      const isBullish = current.close > current.open;
      const nextIsBearish = next.close < next.open;
      const strongDrop = next.low < current.low;
      const highVol2 = current.volume > avgVolume * MIN_OB_VOLUME_MULTIPLIER;

      if (isBullish && nextIsBearish && strongDrop && highVol2) {
        obs.push({
          type: 'BEARISH_OB',
          zoneHigh: current.high,
          zoneLow: current.close,
          volume: current.volume,
          volumeRatio: avgVolume > 0 ? (current.volume / avgVolume).toFixed(2) : 0,
          candleIndex: i,
          timestamp: current.ts
        });
      }
    }

    return obs;
  }

  // ═══════════════════════════════════════════════════════════════════════
  // SCAN LOOP: Hunt all tracked symbols
  // ═══════════════════════════════════════════════════════════════════════
  async huntLiquidityVoids() {
    this.scanCount++;
    let totalFVGs = 0;
    let totalOBs = 0;

    for (const [symbol, candles] of this.priceCandles) {
      if (candles.length < 3) continue;

      // Detect FVGs
      const fvgs = this.detectFVG(symbol);
      if (fvgs.length > 0) {
        const latestFVG = fvgs[fvgs.length - 1];
        totalFVGs += fvgs.length;

        // Only emit if we haven't already signaled this exact gap
        const cacheKey = `${latestFVG.type}-${latestFVG.gapStart}-${latestFVG.gapEnd}`;
        const existing = this.detectedFVGs.get(symbol) || [];
        const alreadySignaled = existing.some(f => f.cacheKey === cacheKey);

        if (!alreadySignaled) {
          // Get hotScore from Redis
          const hotScoreStr = await this.redis.get(`hotscore:${symbol}`);
          const hotScore = parseFloat(hotScoreStr) || 50;

          const signalPayload = {
            symbol,
            signalType: latestFVG.type,
            gapStart: latestFVG.gapStart,
            gapEnd: latestFVG.gapEnd,
            gapPercent: parseFloat(latestFVG.gapPercent.toFixed(3)),
            direction: latestFVG.type.includes('BULLISH') ? 'buy' : 'sell',
            confidence: Math.min(99, hotScore + (latestFVG.gapPercent * 10)),
            impulseVolume: latestFVG.impulseCandle.volume,
            source: 'liquidity-sniper',
            timestamp: Date.now()
          };

          // Publish to swarm
          await this.publisher.publish(CHANNELS.OUTPUT, JSON.stringify(signalPayload));

          // Store in Redis
          await this.redis.hset('signals:smc', symbol, JSON.stringify(signalPayload));

          // Log to stream
          await this.redis.xadd(STREAMS.SMC_LOG, '*', 'signal', JSON.stringify(signalPayload));

          this.signalCount++;
          existing.push({ cacheKey, ts: Date.now() });
          this.detectedFVGs.set(symbol, existing.slice(-MAX_SIGNALS_CACHE));

          log(`🎯 ${latestFVG.type} en ${symbol}! Hueco: ${latestFVG.gapPercent.toFixed(2)}% | Rango: ${latestFVG.gapStart.toFixed(4)} → ${latestFVG.gapEnd.toFixed(4)}`);
        }
      }

      // Detect Order Blocks
      const obs = this.detectOrderBlocks(symbol);
      if (obs.length > 0) {
        const latestOB = obs[obs.length - 1];
        totalOBs += obs.length;

        const obCacheKey = `${latestOB.type}-${latestOB.zoneHigh}-${latestOB.zoneLow}`;
        const existingOBs = this.detectedOBs.get(symbol) || [];
        const alreadyDetected = existingOBs.some(o => o.cacheKey === obCacheKey);

        if (!alreadyDetected) {
          const obPayload = {
            symbol,
            signalType: latestOB.type,
            zoneHigh: latestOB.zoneHigh,
            zoneLow: latestOB.zoneLow,
            volumeRatio: latestOB.volumeRatio,
            direction: latestOB.type.includes('BULLISH') ? 'buy' : 'sell',
            source: 'liquidity-sniper-ob',
            timestamp: Date.now()
          };

          await this.publisher.publish(CHANNELS.OUTPUT, JSON.stringify(obPayload));
          await this.redis.hset('signals:orderblocks', symbol, JSON.stringify(obPayload));

          existingOBs.push({ cacheKey: obCacheKey, ts: Date.now() });
          this.detectedOBs.set(symbol, existingOBs.slice(-MAX_SIGNALS_CACHE));

          log(`🏛️ ${latestOB.type} en ${symbol}! Zona: ${latestOB.zoneLow.toFixed(4)} → ${latestOB.zoneHigh.toFixed(4)} | Vol Ratio: ${latestOB.volumeRatio}x`);
        }
      }
    }

    if (totalFVGs > 0 || totalOBs > 0) {
      log(`🩸 Scan #${this.scanCount} | FVGs: ${totalFVGs} | OBs: ${totalOBs} | Símbolos rastreados: ${this.priceCandles.size}`);
    }

    // Cleanup old cached signals (>5 min)
    const cutoff = Date.now() - CONFIDENCE_DECAY_MS;
    for (const [sym, signals] of this.detectedFVGs) {
      this.detectedFVGs.set(sym, signals.filter(s => s.ts > cutoff));
    }
    for (const [sym, signals] of this.detectedOBs) {
      this.detectedOBs.set(sym, signals.filter(s => s.ts > cutoff));
    }
  }

  // ═══════════════════════════════════════════════════════════════════════
  // HEARTBEAT & LIFECYCLE
  // ═══════════════════════════════════════════════════════════════════════
  setupHeartbeat() {
    setInterval(async () => {
      if (this.publisher?.status === 'ready') {
        await this.publisher.publish(CHANNELS.HEARTBEAT, JSON.stringify({
          agent: 'liquiditySniper',
          state: 'HUNTING',
          timestamp: Date.now(),
          status: `Cazando FVGs en ${this.priceCandles.size} activos | ${this.signalCount} señales emitidas`,
          metrics: {
            symbolsTracked: this.priceCandles.size,
            totalSignals: this.signalCount,
            totalScans: this.scanCount,
            cachedFVGs: [...this.detectedFVGs.values()].reduce((s, a) => s + a.length, 0),
            cachedOBs: [...this.detectedOBs.values()].reduce((s, a) => s + a.length, 0)
          }
        }));
      }
    }, 10000);
  }

  async start() {
    if (this.isRunning) return;

    await this.initialize();
    this.setupHeartbeat();

    // Main scan loop
    setInterval(() => this.huntLiquidityVoids(), SNIPER_INTERVAL);

    this.isRunning = true;
    log('🟢 Liquidity Sniper ONLINE — Cazando vacíos de liquidez institucional');
  }

  async stop() {
    if (!this.isRunning) return;
    this.isRunning = false;

    await Promise.all([
      this.redis?.quit(),
      this.publisher?.quit(),
      this.subscriber?.quit()
    ].filter(Boolean));

    this.isInitialized = false;
    log('🔴 Liquidity Sniper OFFLINE');
  }

  getStatus() {
    return {
      isRunning: this.isRunning,
      symbolsTracked: this.priceCandles.size,
      totalSignals: this.signalCount,
      totalScans: this.scanCount
    };
  }
}

// ═══════════════════════════════════════════════════════════════════════
// AUTO-START
// ═══════════════════════════════════════════════════════════════════════
const sniper = new LiquiditySniper();

sniper.start().catch(err => {
  log('❌ Error fatal:', err.message);
  process.exit(1);
});

process.on('SIGINT', async () => { await sniper.stop(); process.exit(0); });
process.on('SIGTERM', async () => { await sniper.stop(); process.exit(0); });

export default sniper;
export { LiquiditySniper, CHANNELS };
