/**
 * ETHERAI OMNI v10.16 — MACRO EMA200 DAEMON
 * ==============================================
 * Downloads 250 hourly candles of BTC/USDT from Binance Futures,
 * calculates EMA(200), and injects the value into Redis.
 *
 * [LEY 1] Mode-agnostic: writes to shared Redis key `macro:btc_ema200`
 * [LEY 5] Complies with Immutable Law: data bleed prevention (single Redis key)
 * [LEY 6] No ghost trades — read-only market data, no orders
 *
 * Usage: node backend/scripts/omni-v10.16-macro-ema200.js
 * PM2: Can be added to ecosystem.config.cjs as a cron task (every 1h)
 *
 * @date 2026-05-02
 */

import Redis from 'ioredis';
import https from 'https';

const REDIS_HOST = process.env.REDIS_HOST || '127.0.0.1';
const REDIS_PORT = process.env.REDIS_PORT || 6379;
const REDIS_KEY = 'macro:btc_ema200';
const TTL_SECONDS = 3600; // 1 hour — refreshed by cron or manual run

// ━━ Calculate EMA for a given period ━━
function calculateEMA(closes, period) {
  if (closes.length < period) return null;

  const k = 2 / (period + 1);
  // Start with SMA for first 'period' values
  let ema =
    closes.slice(0, period).reduce((sum, p) => sum + p, 0) / period;

  // Apply EMA formula for remaining values
  for (let i = period; i < closes.length; i++) {
    ema = closes[i] * k + ema * (1 - k);
  }
  return ema;
}

// ━━ Fetch 250 1h candles from Binance Futures public API ━━
async function fetchBTCEMACandles() {
  const url =
    'https://fapi.binance.com/fapi/v1/klines?symbol=BTCUSDT&interval=1h&limit=250';

  return new Promise((resolve, reject) => {
    https
      .get(url, { timeout: 10000 }, (res) => {
        let data = '';
        res.on('data', (chunk) => (data += chunk));
        res.on('end', () => {
          try {
            const candles = JSON.parse(data);
            if (!Array.isArray(candles)) {
              return reject(new Error('Invalid response from Binance'));
            }
            // Each candle: [openTime, open, high, low, close, volume, ...]
            const closes = candles.map((c) => parseFloat(c[4]));
            resolve(closes);
          } catch (e) {
            reject(e);
          }
        });
      })
      .on('error', reject)
      .on('timeout', () => reject(new Error('Timeout fetching BTC candles')));
  });
}

async function main() {
  console.log('[MACRO-EMA200] 🧠 Iniciando cálculo de EMA200 para BTC/USDT...');

  const redis = new Redis({
    host: REDIS_HOST,
    port: REDIS_PORT,
    lazyConnect: true,
  });

  try {
    await redis.connect();
    console.log('[MACRO-EMA200] ✅ Redis conectado');

    // ━━ Fetch candles ━━
    const closes = await fetchBTCEMACandles();
    if (!closes || closes.length < 200) {
      throw new Error(
        `Insuficientes velas: ${closes?.length || 0} (necesitas ≥200)`
      );
    }
    console.log(
      `[MACRO-EMA200] 📊 ${closes.length} velas 1h obtenidas de Binance Futures`
    );

    // ━━ Calculate EMA(200) ━━
    const ema200 = calculateEMA(closes, 200);
    if (!ema200 || isNaN(ema200) || ema200 <= 0) {
      throw new Error(`EMA200 inválido: ${ema200}`);
    }

    const currentPrice = closes[closes.length - 1];
    let regime = 'NEUTRAL';
    if (currentPrice > ema200) {
      regime = 'BULLISH';
    } else if (currentPrice < ema200) {
      regime = 'BEARISH';
    }

    console.log(
      `[MACRO-EMA200] 📐 EMA(200) calculado: $${ema200.toFixed(2)} | Precio Actual: $${currentPrice.toFixed(2)} | Régimen: ${regime}`
    );

    // ━━ Inject into Redis with TTL ━━
    await redis.set(REDIS_KEY, ema200.toString(), 'EX', TTL_SECONDS);
    await redis.set('regime:BTCUSDT', regime, 'EX', TTL_SECONDS);
    await redis.set('macro:regime:btc', regime, 'EX', TTL_SECONDS);
    await redis.set('price:BTCUSDT', currentPrice.toString(), 'EX', TTL_SECONDS);

    console.log(
      `[MACRO-EMA200] ✅ Inyectado en Redis: ${REDIS_KEY} = ${ema200.toFixed(2)} (TTL: ${TTL_SECONDS}s)`
    );
    console.log(`[MACRO-EMA200] ✅ Inyectado en Redis: regime:BTCUSDT = ${regime}`);
    console.log(`[MACRO-EMA200] ✅ Inyectado en Redis: price:BTCUSDT = ${currentPrice.toFixed(2)}`);

    // ━━ Also store some metadata ━━
    await redis.set(
      'macro:btc_ema200_updated',
      new Date().toISOString(),
      'EX',
      TTL_SECONDS
    );
    await redis.set(
      'macro:btc_ema200_source',
      'BINANCE_FUTURES_1H',
      'EX',
      TTL_SECONDS
    );

    // ━━ Verify ━━
    const verify = await redis.get(REDIS_KEY);
    if (verify) {
      console.log(
        `[MACRO-EMA200] 🔍 Verificación: Redis devolvió $${parseFloat(verify).toFixed(2)}`
      );
    }
  } catch (err) {
    console.error('[MACRO-EMA200] ❌ Error:', err.message);
    process.exit(1);
  } finally {
    try {
      await redis.quit();
    } catch (_) {}
  }
}

main();
