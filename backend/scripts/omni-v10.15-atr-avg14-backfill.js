#!/usr/bin/env node
/**
 * ⛽ ETHERAI v10.15 OMEGA-ALPHA — ATR AVG14 BASELINE BACKFILLER
 * ================================================================
 * 
 * Popula atr:avg14:{symbol} en Redis — el baseline de volatilidad
 * que alimenta el Leverage Regime Engine y el Fractional Kelly.
 * 
 * SIN este script, atrFactor = 1.0 siempre (currentATR = baseline),
 * anulando el ajuste dinámico de leverage y posición por volatilidad.
 * 
 * ESTRATEGIA:
 *   - currentATR = atr:{symbol}      → ATR(14) en velas de 1m (reactivo)
 *   - avgATR14   = atr:avg14:{symbol} → ATR(14) en velas de 1h (baseline lento)
 * 
 *   Ratio = currentATR / avgATR14:
 *     > 2.5 → volatilidad extrema → leverage 3x, posición reducida
 *     > 1.8 → volatilidad elevada  → leverage 6x
 *     ≤ 1.8 → volatilidad normal   → leverage 10x
 * 
 * FRECUENCIA: Cada 30 minutos (PM2 cron)
 * TTL:        4 horas (suficiente para datos de 1h)
 * 
 * USO:  node scripts/omni-v10.15-atr-avg14-backfill.js
 */

import Redis from 'ioredis';
import ccxt from 'ccxt';

const REDIS_HOST = process.env.REDIS_HOST || '127.0.0.1';
const REDIS_PORT = parseInt(process.env.REDIS_PORT) || 6379;

// ━━ DICCIONARIO DE MAPEO — Memecoins usan notación ×1000 en Binance Futures ━━
const SYMBOL_MAPPING = {
  'PEPE': '1000PEPE', 'SHIB': '1000SHIB', 'BONK': '1000BONK',
  'FLOKI': '1000FLOKI', 'LUNC': '1000LUNC', 'WIF': '1000WIF'
};

function mapToInstitutional(ccxtSymbol) {
  const [base, quote] = ccxtSymbol.split('/');
  if (SYMBOL_MAPPING[base]) return `${SYMBOL_MAPPING[base]}/${quote}`;
  return ccxtSymbol;
}

// ━━ 57 ACTIVOS — Cobertura completa del universo de trading ━━
const SYMBOLS = [
  'BTC/USDT', 'ETH/USDT', 'SOL/USDT', 'AVAX/USDT', 'ADA/USDT',
  'DOT/USDT', 'ATOM/USDT', 'NEAR/USDT', 'APT/USDT', 'SUI/USDT',
  'BNB/USDT', 'ARB/USDT', 'OP/USDT', 'POL/USDT', 'STRK/USDT', 'IMX/USDT',
  'DOGE/USDT', 'PEPE/USDT', 'WIF/USDT',
  'RENDER/USDT', 'INJ/USDT', 'FET/USDT', 'TAO/USDT', 'WLD/USDT',
  'LINK/USDT', 'UNI/USDT', 'AAVE/USDT', 'CRV/USDT', 'SNX/USDT',
  'DYDX/USDT', 'JUP/USDT', 'PENDLE/USDT',
  'XRP/USDT', 'XLM/USDT',
  'GALA/USDT', 'SAND/USDT', 'AXS/USDT', 'MANA/USDT', 'ENJ/USDT',
  'FIL/USDT', 'STORJ/USDT',
  'LTC/USDT', 'TRX/USDT', 'ETC/USDT', 'BCH/USDT',
  'XTZ/USDT', 'HBAR/USDT', 'VET/USDT', 'ALGO/USDT', 'FTM/USDT',
  'SEI/USDT', 'TIA/USDT', 'AKT/USDT', 'AR/USDT',
];

const ATR_PERIOD = 14;
const ATR_BASELINE_CANDLES = 30;  // 30 velas de 1h = 30 horas de baseline
const BATCH_SIZE = 5;
const BATCH_DELAY_MS = 400;
const AVG14_TTL = 14400;          // 4 horas TTL

// ═══════════════════════════════════════════════════════════════════

function calculateATR(ohlcv) {
  if (!ohlcv || ohlcv.length < 2) return 0;

  const trueRanges = [];
  for (let i = 1; i < ohlcv.length; i++) {
    const high = ohlcv[i][2];
    const low = ohlcv[i][3];
    const closePrev = ohlcv[i - 1][4];
    trueRanges.push(Math.max(
      high - low,
      Math.abs(high - closePrev),
      Math.abs(low - closePrev)
    ));
  }

  if (trueRanges.length < ATR_PERIOD) {
    return trueRanges.reduce((a, b) => a + b, 0) / trueRanges.length;
  }

  let atr = trueRanges.slice(0, ATR_PERIOD).reduce((a, b) => a + b, 0) / ATR_PERIOD;
  for (let i = ATR_PERIOD; i < trueRanges.length; i++) {
    atr = (atr * (ATR_PERIOD - 1) + trueRanges[i]) / ATR_PERIOD;
  }
  return atr;
}

function symbolToKey(ccxtSymbol) {
  return ccxtSymbol.replace('/', '');
}

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

// ═══════════════════════════════════════════════════════════════════

async function main() {
  console.log('');
  console.log('═══════════════════════════════════════════════════════════');
  console.log('⛽  v10.15 OMEGA-ALPHA — ATR AVG14 BASELINE BACKFILLER');
  console.log('═══════════════════════════════════════════════════════════');
  console.log(`📊 Activos: ${SYMBOLS.length} | Velas: ${ATR_BASELINE_CANDLES}×1h | ATR(${ATR_PERIOD})`);
  console.log(`💾 Redis key: atr:avg14:{symbol} | TTL: ${AVG14_TTL}s (${AVG14_TTL/3600}h)`);
  console.log('');

  const redis = new Redis({
    host: REDIS_HOST, port: REDIS_PORT,
    maxRetriesPerRequest: 3,
    retryStrategy: (times) => Math.min(times * 200, 2000),
    lazyConnect: true, connectTimeout: 10000
  });

  try { await redis.connect(); console.log('✅ Redis conectado'); }
  catch (e) { console.error('❌ Redis:', e.message); process.exit(1); }

  const exchange = new ccxt.binance({
    enableRateLimit: true,
    options: { defaultType: 'future' }
  });
  console.log('✅ Binance Futures via CCXT\n');

  let success = 0, failed = 0, skipped = 0;
  const pipeline = redis.pipeline();

  for (let i = 0; i < SYMBOLS.length; i += BATCH_SIZE) {
    const batch = SYMBOLS.slice(i, i + BATCH_SIZE);

    const batchResults = await Promise.allSettled(
      batch.map(async (symbol) => {
        let mappedSymbol = symbol;
        try { mappedSymbol = mapToInstitutional(symbol); } catch (_) {}

        try {
          const ohlcv = await exchange.fetchOHLCV(mappedSymbol, '1h', undefined, ATR_BASELINE_CANDLES);
          if (!ohlcv || ohlcv.length < 10) {
            failed++;
            return { symbol, error: 'Pocas velas' };
          }

          const atrBaseline = calculateATR(ohlcv);
          const lastPrice = ohlcv[ohlcv.length - 1][4];
          const atrPct = lastPrice > 0 ? ((atrBaseline / lastPrice) * 100).toFixed(3) : '0';

          if (atrBaseline <= 0) {
            failed++;
            return { symbol, error: 'ATR=0' };
          }

          const key = symbolToKey(symbol);
          pipeline.set(`atr:avg14:${key}`, atrBaseline.toFixed(8), 'EX', AVG14_TTL);
          // También actualizar atr:1h para consistencia
          pipeline.set(`atr:1h:${key}`, atrBaseline.toFixed(8), 'EX', AVG14_TTL * 2);

          success++;
          return { symbol: key, atr: atrBaseline.toFixed(6), price: lastPrice.toFixed(2), pct: atrPct };
        } catch (e) {
          failed++;
          return { symbol, error: e.message?.substring(0, 60) };
        }
      })
    );

    for (const r of batchResults) {
      if (r.status === 'fulfilled') {
        const d = r.value;
        if (d.error) {
          console.log(`  ❌ ${d.symbol}: ${d.error}`);
        } else {
          console.log(`  ✅ ${d.symbol.padEnd(10)} | avgATR14: ${d.atr.padEnd(10)} | Price: ${d.price.padEnd(10)} | ${d.pct}%`);
        }
      }
    }

    if (i + BATCH_SIZE < SYMBOLS.length) await sleep(BATCH_DELAY_MS);
  }

  // Ejecutar pipeline batch
  try {
    await pipeline.exec();
    console.log(`\n💾 ${success} keys escritas en Redis (atr:avg14:* + atr:1h:*)`);
  } catch (e) {
    console.error(`\n❌ Error escribiendo Redis: ${e.message}`);
  }

  const total = SYMBOLS.length;
  console.log('');
  console.log('═══════════════════════════════════════════════════════════');
  console.log(`  ✅ Éxito: ${success}/${total}  |  ❌ Fallos: ${failed}  |  ⏭️ Saltados: ${skipped}`);
  if (success >= total * 0.8) {
    console.log('  🟢 COBERTURA SUFICIENTE — Leverage Engine y Kelly funcionando');
  } else {
    console.log('  🟡 COBERTURA PARCIAL — Algunos símbolos usarán fallback currentATR');
  }
  console.log('═══════════════════════════════════════════════════════════\n');

  await redis.quit();
  process.exit(0);
}

main().catch(err => {
  console.error('💥 Error fatal:', err.message);
  process.exit(1);
});
