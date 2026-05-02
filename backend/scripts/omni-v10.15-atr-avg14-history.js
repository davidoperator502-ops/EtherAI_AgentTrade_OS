#!/usr/bin/env node
/**
 * ⛽ ETHERAI v10.15 — ATR AVG14 HISTORICAL BACKFILL (7 días)
 * ========================================================
 * 
 * Descarga 7 días de velas 1h desde Binance, calcula ATR(14)
 * para cada día, y persiste la serie temporal en Redis:
 *   atr:avg14:history:{symbol} → JSON [{date, atr, atrPct}, ...]
 * 
 * Útil para:
 *   - Análisis retroactivo del Kelly y Leverage Regime Engine
 *   - Validación de thresholds (1.8x, 2.5x)
 *   - Visualización de regímenes de volatilidad
 * 
 * USO: node scripts/omni-v10.15-atr-avg14-history.js
 */

import Redis from 'ioredis';
import ccxt from 'ccxt';

const REDIS_HOST = process.env.REDIS_HOST || '127.0.0.1';
const REDIS_PORT = parseInt(process.env.REDIS_PORT) || 6379;

// 20 activos principales (suficiente para análisis)
const SYMBOLS = [
  'BTC/USDT', 'ETH/USDT', 'SOL/USDT', 'AVAX/USDT', 'ADA/USDT',
  'DOT/USDT', 'NEAR/USDT', 'SUI/USDT', 'APT/USDT', 'BNB/USDT',
  'ARB/USDT', 'OP/USDT', 'DOGE/USDT', 'PEPE/USDT',
  'RENDER/USDT', 'INJ/USDT', 'LINK/USDT', 'UNI/USDT',
  'XRP/USDT', 'FIL/USDT',
];

const DAYS = 7;
const CANDLES_PER_DAY = 24;
const TOTAL_CANDLES = DAYS * CANDLES_PER_DAY;
const HISTORY_TTL = 7 * 86400; // 7 días

function calculateATR(ohlcv, period = 14) {
  if (!ohlcv || ohlcv.length < 2) return 0;
  const trs = [];
  for (let i = 1; i < ohlcv.length; i++) {
    trs.push(Math.max(
      ohlcv[i][2] - ohlcv[i][3],
      Math.abs(ohlcv[i][2] - ohlcv[i-1][4]),
      Math.abs(ohlcv[i][3] - ohlcv[i-1][4])
    ));
  }
  if (trs.length < period) return trs.reduce((a, b) => a + b, 0) / trs.length;
  let atr = trs.slice(0, period).reduce((a, b) => a + b, 0) / period;
  for (let i = period; i < trs.length; i++) {
    atr = (atr * (period - 1) + trs[i]) / period;
  }
  return atr;
}

async function main() {
  console.log('═══════════════════════════════════════════════');
  console.log('⛽  v10.15 ATR AVG14 HISTORICAL BACKFILL (7d)');
  console.log('═══════════════════════════════════════════════');
  console.log(`Símbolos: ${SYMBOLS.length} | Días: ${DAYS} | Velas: ${TOTAL_CANDLES}×1h\n`);

  const redis = new Redis({ host: REDIS_HOST, port: REDIS_PORT, lazyConnect: true });
  try { await redis.connect(); } catch (e) { console.error('Redis:', e.message); process.exit(1); }

  const exchange = new ccxt.binance({ enableRateLimit: true });

  let success = 0;
  for (const symbol of SYMBOLS) {
    try {
      const ohlcv = await exchange.fetchOHLCV(symbol, '1h', undefined, TOTAL_CANDLES);
      if (!ohlcv || ohlcv.length < 30) { console.log(`  ⚠️  ${symbol}: pocas velas (${ohlcv?.length || 0})`); continue; }

      const history = [];
      for (let day = 0; day < DAYS; day++) {
        const start = day * CANDLES_PER_DAY;
        const end = start + CANDLES_PER_DAY;
        const dayCandles = ohlcv.slice(Math.max(0, start - 13), end); // +14 for ATR calc
        const atr = calculateATR(dayCandles, 14);
        const price = dayCandles[dayCandles.length - 1]?.[4] || 0;
        const date = new Date(dayCandles[dayCandles.length - 1]?.[0] || Date.now()).toISOString().split('T')[0];
        history.push({ date, atr: parseFloat(atr.toFixed(8)), atrPct: price > 0 ? parseFloat(((atr / price) * 100).toFixed(3)) : 0 });
      }

      const key = symbol.replace('/', '');
      await redis.set(`atr:avg14:history:${key}`, JSON.stringify(history), 'EX', HISTORY_TTL);
      success++;
      console.log(`  ✅ ${key.padEnd(10)} | ${history.map(h => `${h.date}: ${h.atrPct}%`).join(' | ')}`);
    } catch (e) {
      console.log(`  ❌ ${symbol}: ${e.message?.substring(0, 60)}`);
    }
    await new Promise(r => setTimeout(r, 200)); // rate limit
  }

  console.log(`\n✅ ${success}/${SYMBOLS.length} símbolos con historial ATR de 7 días\n`);
  await redis.quit();
  process.exit(0);
}

main().catch(e => { console.error(e.message); process.exit(1); });
