#!/usr/bin/env node
/**
 * ⛽ ETHERAI AGENTTRADE OS v7.0 — ATR BACKFILLER (Gasolina para el Oráculo)
 * 
 * Script de un solo uso que prepara el terreno ANTES de arrancar los agentes con PM2.
 * Descarga las últimas 15 velas de 1m de los 60 activos principales desde Binance,
 * calcula ATR(14) real de cada uno, y los escribe masivamente en Redis:
 *   - atr:${symbol}           → ATR(14) en precio absoluto
 *   - atr:ranked (sorted set) → Ranking de ATR% para la Barrera de Volatilidad
 * 
 * PROPÓSITO: Que Analyst y RiskManager tengan datos REALES desde el milisegundo cero,
 * sin esperar minutos a que el Scout los calcule.
 * 
 * USO:  node scripts/omni-v7-atr-backfill.js
 */

import Redis from 'ioredis';
import ccxt from 'ccxt';

const REDIS_HOST = process.env.REDIS_HOST || '127.0.0.1';
const REDIS_PORT = parseInt(process.env.REDIS_PORT) || 6379;

// ━━ DICCIONARIO DE MAPEO INSTITUCIONAL (Memecoins) ━━
// Binance Futures usa notación con multiplicador (1000PEPE en vez de PEPE)
const SYMBOL_MAPPING = {
  'PEPE': '1000PEPE',
  'SHIB': '1000SHIB',
  'BONK': '1000BONK',
  'FLOKI': '1000FLOKI',
  'LUNC': '1000LUNC',
  'WIF': '1000WIF'
};

function mapSymbolToInstitutional(ccxtSymbol) {
  // 'PEPE/USDT' → '1000PEPE/USDT', 'BTC/USDT' → 'BTC/USDT'
  const [base, quote] = ccxtSymbol.split('/');
  if (SYMBOL_MAPPING[base]) {
    return `${SYMBOL_MAPPING[base]}/${quote}`;
  }
  return ccxtSymbol;
}

// ━━ 60 ACTIVOS PRINCIPALES — Cobertura completa del sistema ━━
// NOTA: Símbolos actualizados a tickers vigentes de Binance (Abril 2026)
// CRO/USDT → delistado, MATIC/USDT → POL/USDT, SHIB/PEPE/FLOKI/BONK → notación sin "/"
// RNDR → RENDER, OCEAN → mergeado con FET (ASI), MKR → bajo volumen en 1m
const SYMBOLS = [
  // ── L1 Mayor (Blue Chips) ──
  'BTC/USDT', 'ETH/USDT', 'SOL/USDT', 'AVAX/USDT', 'ADA/USDT',
  'DOT/USDT', 'ATOM/USDT', 'NEAR/USDT', 'APT/USDT', 'SUI/USDT',
  'ALGO/USDT', 'FTM/USDT', 'SEI/USDT', 'TIA/USDT',
  // ── Exchange Token ──
  'BNB/USDT',
  // ── L2 / Rollups ──
  'ARB/USDT', 'OP/USDT', 'POL/USDT', 'STRK/USDT', 'IMX/USDT',
  // ── Memecoins (Notación institucional: 1000PEPE/USDT ya no existe, usar PEPE/USDT por CF)
  // CCXT maneja automáticamente el mapeo, el diccionario es para logging/Fallback
  'DOGE/USDT', 'PEPE/USDT', 'WIF/USDT', 'BONK/USDT',
  // ── IA / DePIN / Compute ──
  'RENDER/USDT', 'INJ/USDT', 'FET/USDT', 'AKT/USDT',
  'TAO/USDT', 'WLD/USDT', 'AR/USDT',
  // ── DeFi ──
  'LINK/USDT', 'UNI/USDT', 'AAVE/USDT', 'CRV/USDT',
  'SNX/USDT', 'DYDX/USDT', 'JUP/USDT', 'PENDLE/USDT',
  // ── Remesa / Payment ──
  'XRP/USDT', 'XLM/USDT',
  // ── Gaming / Metaverso ──
  'GALA/USDT', 'SAND/USDT', 'AXS/USDT', 'MANA/USDT', 'ENJ/USDT',
  // ── Storage ──
  'FIL/USDT', 'STORJ/USDT',
  // ── Extra — Alta liquidez ──
  'LTC/USDT', 'TRX/USDT', 'ETC/USDT', 'BCH/USDT',
  'XTZ/USDT', 'HBAR/USDT', 'VET/USDT',
];

const ATR_PERIOD = 14;           // ATR(14) estándar
const CANDLES_TO_FETCH = 15;     // Últimas 15 velas (suficiente para ATR(14))
const BATCH_SIZE = 5;             // Requests paralelos (respetar rate limit)
const BATCH_DELAY_MS = 300;       // Delay entre batches (ms)
const ATR_TTL_SECONDS = 3600;     // TTL 1h para claves ATR individuales
const RANKED_TTL_SECONDS = 3600;  // TTL 1h para sorted set (coincide con Scout)

// ━━ TIMEFRAMES ADICIONALES (PASO 10: ATR Multi-Timeframe) ━━
// Además del 1m estándar, calculamos ATR en 5m, 15m y 1h para señales más robustas
const ATR_TIMEFRAMES = [
  { tf: '1m', key: 'atr',         candles: 15, label: '1m' },
  { tf: '5m', key: 'atr:5m',      candles: 20, label: '5m' },
  { tf: '15m', key: 'atr:15m',    candles: 20, label: '15m' },
  { tf: '1h', key: 'atr:1h',      candles: 20, label: '1h' },
];

// ═══════════════════════════════════════════════════════════════════════
// 📊 Cálculo de ATR(14) — Wilder's Smoothing Method
// ═══════════════════════════════════════════════════════════════════════
function calculateATR(ohlcv) {
  if (!ohlcv || ohlcv.length < 2) return 0;

  const trueRanges = [];
  for (let i = 1; i < ohlcv.length; i++) {
    const high = ohlcv[i][2];
    const low = ohlcv[i][3];
    const closePrev = ohlcv[i - 1][4];
    const tr = Math.max(
      high - low,
      Math.abs(high - closePrev),
      Math.abs(low - closePrev)
    );
    trueRanges.push(tr);
  }

  if (trueRanges.length < ATR_PERIOD) {
    // Si no hay suficientes velas, promedio simple
    const sum = trueRanges.reduce((a, b) => a + b, 0);
    return sum / trueRanges.length;
  }

  // Wilder's smoothing: primera media simple, luego EMA-like
  let atr = trueRanges.slice(0, ATR_PERIOD).reduce((a, b) => a + b, 0) / ATR_PERIOD;
  for (let i = ATR_PERIOD; i < trueRanges.length; i++) {
    atr = (atr * (ATR_PERIOD - 1) + trueRanges[i]) / ATR_PERIOD;
  }

  return atr;
}

// ═══════════════════════════════════════════════════════════════════════
// 🔧 Utilidades
// ═══════════════════════════════════════════════════════════════════════
const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));

function symbolToRedisKey(ccxtSymbol) {
  // 'BTC/USDT' → 'BTCUSDT'
  return ccxtSymbol.replace('/', '');
}

function formatATR(atr, price) {
  // ATR como porcentaje del precio para comparabilidad
  if (!price || price === 0) return 0;
  return (atr / price) * 100;
}

// ═══════════════════════════════════════════════════════════════════════
// 🚀 MAIN — Orquestador del Backfill
// ═══════════════════════════════════════════════════════════════════════
async function main() {
  console.log('');
  console.log('═══════════════════════════════════════════════════════════════');
  console.log('⛽  OMNI-VOLATILITY v7.0 — ATR BACKFILLER');
  console.log('═══════════════════════════════════════════════════════════════');
  console.log(`📊 Activos a procesar: ${SYMBOLS.length}`);
  console.log(`📈 Velas: ${CANDLES_TO_FETCH} x 1m | ATR Period: ${ATR_PERIOD}`);
  console.log(`⚡ Batch size: ${BATCH_SIZE} | Delay: ${BATCH_DELAY_MS}ms`);
  console.log('');

  // ━━ Conectar a Redis ━━
  const redis = new Redis({
    host: REDIS_HOST,
    port: REDIS_PORT,
    maxRetriesPerRequest: 3,
    retryStrategy: (times) => Math.min(times * 200, 2000),
    lazyConnect: true,
    connectTimeout: 10000
  });

  try {
    await redis.connect();
    console.log('✅ Conectado a Redis');
  } catch (e) {
    console.error('❌ No se pudo conectar a Redis:', e.message);
    process.exit(1);
  }

  // ━━ Inicializar Binance via CCXT ━━
  const exchange = new ccxt.binance({
    enableRateLimit: true,
    options: { defaultType: 'future' } // Futures por defecto (más volatilidad = más ATR)
  });

  console.log('✅ Conectado a Binance via CCXT');
  console.log('');

  // ━━ FASE 1: Descargar velas y calcular ATR por timeframe ━━
  const results = [];
  let success = 0;
  let failed = 0;

  for (let i = 0; i < SYMBOLS.length; i += BATCH_SIZE) {
    const batch = SYMBOLS.slice(i, i + BATCH_SIZE);

    const batchResults = await Promise.allSettled(
      batch.map(async (symbol) => {
        // APLICAR MAPEO INSTITUCIONAL (1000PEPE/USDT en vez de PEPE/USDT)
        let mappedSymbol = symbol;
        try {
          mappedSymbol = mapSymbolToInstitutional(symbol);
        } catch (mappingErr) {
          // Silencioso — usar símbolo original como fallback
        }

        try {
          // ━━ Descargar velas para el timeframe principal (1m) ━━
          const ohlcv1m = await exchange.fetchOHLCV(mappedSymbol, '1m', undefined, CANDLES_TO_FETCH);
          
          if (!ohlcv1m || ohlcv1m.length < 2) {
            throw new Error(`Sin datos de velas para ${symbol}`);
          }

          const atr1m = calculateATR(ohlcv1m);
          const lastPrice = ohlcv1m[ohlcv1m.length - 1][4]; // close de última vela
          const atrPercent1m = formatATR(atr1m, lastPrice);
          const redisKey = symbolToRedisKey(symbol);

          const result = {
            symbol,
            redisKey,
            lastPrice,
            candlesUsed: ohlcv1m.length,
            timeframes: {}
          };

          // Almacenar ATR del timeframe principal
          result.timeframes['1m'] = {
            atr: atr1m,
            atrPercent: atrPercent1m,
            key: `atr:${redisKey}`
          };

          // ━━ Timeframes adicionales: 5m, 15m, 1h ━━
          for (const tfConfig of ATR_TIMEFRAMES.slice(1)) {
            try {
              const ohlcv = await exchange.fetchOHLCV(mappedSymbol, tfConfig.tf, undefined, tfConfig.candles);
              if (ohlcv && ohlcv.length >= ATR_PERIOD) {
                const atr = calculateATR(ohlcv);
                const atrPct = formatATR(atr, lastPrice);
                result.timeframes[tfConfig.label] = {
                  atr,
                  atrPercent: atrPct,
                  key: `${tfConfig.key}:${redisKey}`
                };
              }
            } catch (tfErr) {
              // Silencioso — timeframe secundario falla sin afectar el principal
              console.log(`  ⚠️ [ATR SHIELD] ⚽ Timeframe ${tfConfig.tf} ignorado para ${symbol}: ${tfErr.message}`);
            }
          }

          return result;
        } catch (err) {
          // ═══════════════════════════════════════════════════════════════════════════════
          // ESCUDO ANTI-CRASH: No crashear, solo ignorar y continuar
          // ═══════════════════════════════════════════════════════════════════════════════
          const errorMessage = err.message || '';
          if (errorMessage.includes('does not have market symbol') || 
              errorMessage.includes('market symbol does not exist') ||
              errorMessage.includes('symbol not found') ||
              errorMessage.includes('ECONN') ||
              errorMessage.includes('timeout')) {
            console.log(`  ⚠️ [ATR SHIELD] 🛡️ Símbolo ignorado por el exchange: ${symbol}. Saltando al siguiente...`);
            return {
              symbol,
              redisKey: symbolToRedisKey(symbol),
              lastPrice: 0,
              error: errorMessage,
              candlesUsed: 0,
              timeframes: {}
            };
          }
          // Para otros errores, también retornar sin crashear
          console.log(`  ⚠️ [ATR SHIELD] 🛡️ Error en ${symbol}: ${errorMessage}. Continuando...`);
          return {
            symbol,
            redisKey: symbolToRedisKey(symbol),
            lastPrice: 0,
            error: errorMessage,
            candlesUsed: 0,
            timeframes: {}
          };
        }
      })
    );

    for (const result of batchResults) {
      if (result.status === 'fulfilled') {
        const data = result.value;
        const tf1m = data.timeframes['1m'];
        if (tf1m && tf1m.atr > 0) {
          results.push(data);
          success++;
          const tfInfo = Object.entries(data.timeframes).map(([k, v]) => `${k}=${v.atr.toFixed(4)}`).join(' | ');
          console.log(`  ✅ ${data.redisKey} | Price=${data.lastPrice.toFixed(2)} | ${tfInfo}`);
        } else {
          failed++;
          console.log(`  ❌ ${data.redisKey} | ${data.error || 'ATR=0'}`);
        }
      } else {
        failed++;
        console.log(`  ❌ Error inesperado en batch`);
      }
    }

    // Respetar rate limit entre batches
    if (i + BATCH_SIZE < SYMBOLS.length) {
      await sleep(BATCH_DELAY_MS);
    }
  }

  console.log('');
  console.log(`📊 FASE 1 completada: ${success} exitosos, ${failed} fallidos de ${SYMBOLS.length} total`);
  console.log('');

  if (results.length === 0) {
    console.error('❌ No se obtuvieron datos de ATR. Abortando.');
    await redis.quit();
    process.exit(1);
  }

// ━━ FASE 2: Escritura masiva en Redis (multi-timeframe) ━━
  console.log('');
  console.log('━'.repeat(63));
  console.log('💾 FASE 2: Escribiendo ATR masivamente en Redis (multi-timeframe)...');
  console.log('━'.repeat(63));

  // Pipeline para escrituras individuales
  const atrPipeline = redis.pipeline();
  for (const r of results) {
    // Escribir todos los timeframes disponibles
    for (const [tfLabel, tfData] of Object.entries(r.timeframes)) {
      if (tfData.atr > 0) {
        // Clave por timeframe: atr:BTCUSDT, atr:5m:BTCUSDT, atr:15m:BTCUSDT, atr:1h:BTCUSDT
        atrPipeline.set(tfData.key, tfData.atr.toFixed(8), 'EX', ATR_TTL_SECONDS);
      }
    }

    // Precio (solo una vez)
    if (r.lastPrice > 0) {
      atrPipeline.set(`current_price:${r.redisKey}`, r.lastPrice.toFixed(8), 'EX', ATR_TTL_SECONDS);
    }

    // ATR% del timeframe 1m (para ranked set)
    const tf1m = r.timeframes['1m'];
    if (tf1m && tf1m.atrPercent > 0) {
      atrPipeline.set(`atr_pct:${r.redisKey}`, tf1m.atrPercent.toFixed(6), 'EX', ATR_TTL_SECONDS);
    }
  }
  await atrPipeline.exec();
  const tfCount = results.reduce((sum, r) => sum + Object.keys(r.timeframes).length, 0);
  console.log(`  ✅ ${tfCount} claves ATR escritas (${results.length} activos × ${Object.keys(results[0]?.timeframes || {}).length || '?'} timeframes)`);

  // ━━ FASE 3: Reconstruir sorted set atr:ranked ━━
  console.log('');
  console.log('📈 Reconstruyendo atr:ranked (sorted set por ATR%)...');

  // Limpiar el sorted set existente
  await redis.del('atr:ranked');

  // Añadir miembros con score = ATR% (mayor ATR% = más volátil = más interesante)
  const rankedMembers = [];
  for (const r of results) {
    const tf1m = r.timeframes['1m'];
    if (tf1m && tf1m.atrPercent > 0) {
      rankedMembers.push(tf1m.atrPercent, r.redisKey);
    }
  }

  if (rankedMembers.length > 0) {
    await redis.zadd('atr:ranked', ...rankedMembers);
    await redis.expire('atr:ranked', RANKED_TTL_SECONDS);
    console.log(`  ✅ atr:ranked: ${rankedMembers.length / 2} activos rankeados por ATR%`);

    // Mostrar Top 10 más volátiles
    const top10 = await redis.zrevrange('atr:ranked', 0, 9, 'WITHSCORES');
    console.log('');
    console.log('🏆 TOP 10 ACTIVOS MÁS VOLÁTILES (ATR%):');
    for (let i = 0; i < top10.length; i += 2) {
      console.log(`   ${(i / 2 + 1).toString().padStart(2)}. ${top10[i].padEnd(12)} ${parseFloat(top10[i + 1]).toFixed(3)}%`);
    }

    // Mostrar Top 30% (barrera del Analyst)
    const totalRanked = await redis.zcard('atr:ranked');
    const top30Count = Math.max(1, Math.ceil(totalRanked * 0.3));
    const top30 = await redis.zrevrange('atr:ranked', 0, top30Count - 1);
    console.log('');
    console.log(`🎯 TOP 30% (${top30Count}/${totalRanked} activos) — Pasarán la Barrera de Volatilidad:`);
    console.log(`   ${top30.join(', ')}`);
  }

  // ━━ FASE 4: Verificación de integridad ━━
  console.log('');
  console.log('━'.repeat(63));
  console.log('🔍 FASE 4: Verificación de integridad...');
  console.log('━'.repeat(63));

  // Verificar algunas claves críticas
  const criticalSymbols = ['BTCUSDT', 'ETHUSDT', 'SOLUSDT'];
  for (const sym of criticalSymbols) {
    const atr = await redis.get(`atr:${sym}`);
    const price = await redis.get(`current_price:${sym}`);
    const atrPct = await redis.get(`atr_pct:${sym}`);
    if (atr && price) {
      console.log(`  ✅ ${sym}: ATR=${parseFloat(atr).toFixed(6)} | Price=${parseFloat(price).toFixed(2)} | ATR%=${atrPct ? parseFloat(atrPct).toFixed(3) + '%' : 'N/A'}`);
    } else {
      console.log(`  ⚠️  ${sym}: Faltan datos — ATR=${atr || 'MISSING'} | Price=${price || 'MISSING'}`);
    }
  }

  // Contar claves escritas
  const allKeys = await redis.keys('atr:*');
  const priceKeys = await redis.keys('current_price:*');
  console.log('');
  console.log(`📊 Total claves atr:* = ${allKeys.length}`);
  console.log(`📊 Total claves current_price:* = ${priceKeys.length}`);
  console.log(`📊 Total en sorted set atr:ranked = ${await redis.zcard('atr:ranked')}`);

  // ━━ FIN ━━
  console.log('');
  console.log('═══════════════════════════════════════════════════════════════');
  console.log('✅ ATR BACKFILLER COMPLETADO');
  console.log(`   ${success}/${SYMBOLS.length} activos procesados`);
  console.log(`   ${failed} fallos (sin impacto en sistema)`);
  console.log('   Redis listo — Agentes pueden arrancar con datos REALES');
  console.log('');
  console.log('⏭️  Siguiente: pm2 start ecosystem.config.cjs');
  console.log('═══════════════════════════════════════════════════════════════');
  console.log('');

  await redis.quit();
  process.exit(0);
}

main().catch(err => {
  console.error('❌ Error fatal en ATR Backfiller:', err.message);
  console.error(err.stack);
  process.exit(1);
});