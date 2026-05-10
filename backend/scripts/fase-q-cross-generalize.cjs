#!/usr/bin/env node
// [FASE Q] PASO 8: Cross-Symbol Generalization
// Inicializa Q-Values para símbolos nuevos basado en Q de símbolos correlacionados
// Se ejecuta cada 6h (autorestart: false, cron_restart: '0 */6 * * *')
// [LEY 5][LEY 6]

const Redis = require('ioredis');

const REDIS_HOST = process.env.REDIS_HOST || '127.0.0.1';
const REDIS_PORT = parseInt(process.env.REDIS_PORT) || 6379;
const QTABLE_KEY = 'selflearning:q_table';
const CORRELATION_KEY = 'assets:correlation';

const redis = new Redis({ host: REDIS_HOST, port: REDIS_PORT, lazyConnect: true, connectTimeout: 10000 });

const SECTOR_MAP = {
  'BTC': 'L1', 'ETH': 'L1', 'SOL': 'L1',
  'AVAX': 'L1', 'ADA': 'L1', 'DOT': 'L1', 'ATOM': 'L1', 'NEAR': 'L1',
  'ARB': 'L2', 'OP': 'L2', 'MATIC': 'L2',
  'LINK': 'ORACLE', 'INJ': 'DEFI', 'RNDR': 'AI',
  'DOGE': 'MEME', 'PEPE': 'MEME', 'WIF': 'MEME', 'SHIB': 'MEME',
  'XRP': 'PAYMENTS', 'APT': 'L1', 'SUI': 'L1',
};

const SECTOR_FALLBACK_Q = {
  'L1': 0.3, 'L2': 0.0, 'ORACLE': 0.1, 'DEFI': 0.1,
  'AI': 0.0, 'MEME': -0.5, 'PAYMENTS': 0.0,
};

async function crossGeneralize() {
  try {
    const qTable = await redis.hgetall(QTABLE_KEY).catch(() => ({}));
    const ghostEntries = Object.entries(qTable)
      .filter(([k]) => k.startsWith('ghost:'))
      .map(([k, v]) => ({ symbol: k.replace('ghost:', ''), qValue: parseFloat(v) || 0 }));

    if (ghostEntries.length === 0) {
      console.log('[FASE-Q-CROSS] ⚠️ No hay ghost entries para generalizar');
      process.exit(0);
    }

    const allSymbols = Array.from(new Set(ghostEntries.map(e => e.symbol)));
    const corrRaw = await redis.get(CORRELATION_KEY).catch(() => null);
    const correlationMatrix = corrRaw ? JSON.parse(corrRaw) : {};

    let initialized = 0;
    const pipeline = redis.pipeline();

    // Buscar símbolos que están en SECTOR_MAP pero no tienen Q-Value
    const symbolsWithoutQ = Object.keys(SECTOR_MAP).filter(s => !allSymbols.includes(s));

    for (const symbol of symbolsWithoutQ) {
      let bestQ = null;
      let bestCorr = 0;

      // 1. Intentar por correlación directa
      for (const existing of ghostEntries) {
        const corrKey = `${symbol}:${existing.symbol}`;
        const corrVal = correlationMatrix[corrKey] ?? correlationMatrix[`${existing.symbol}:${symbol}`] ?? 0;
        if (Math.abs(corrVal) > Math.abs(bestCorr)) {
          bestCorr = corrVal;
          bestQ = existing.qValue * Math.abs(corrVal);
        }
      }

      // 2. Fallback por sector
      if (bestQ === null || Math.abs(bestCorr) < 0.3) {
        const sector = SECTOR_MAP[symbol] || 'OTHER';
        bestQ = SECTOR_FALLBACK_Q[sector] ?? -0.1;
        console.log(`[FASE-Q-CROSS] 🏗️ ${symbol} → sector ${sector} q=${bestQ.toFixed(2)} (sin correlación fuerte)`);
      } else {
        console.log(`[FASE-Q-CROSS] 🔗 ${symbol} → q=${bestQ.toFixed(2)} (corr=${bestCorr.toFixed(2)})`);
      }

      pipeline.hset(QTABLE_KEY, `ghost:${symbol}`, bestQ.toFixed(4));
      initialized++;
    }

    if (initialized > 0) {
      await pipeline.exec();
      console.log(`[FASE-Q-CROSS] ✅ ${initialized} símbolos inicializados via transfer learning`);
    } else {
      console.log('[FASE-Q-CROSS] ℹ️ Todos los símbolos ya tienen Q-Value');
    }
  } catch (err) {
    console.error(`[FASE-Q-CROSS] ❌ Error: ${err.message}`);
    process.exit(1);
  } finally {
    await redis.quit();
  }
}

crossGeneralize();
