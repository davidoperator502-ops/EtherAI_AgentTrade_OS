#!/usr/bin/env node
/**
 * 🛡️ ETHERAI OMNI-VOLATILITY v7.0 — INICIALIZACIÓN REDIS
 * 
 * Este script seedea las estructuras Redis que los agentes v7.0 necesitan:
 *   - correlations:crypto_matrix  (hash)
 *   - atr:ranked                   (sorted set)
 *   - sector:*                     (lookup para Analyst Anti-Clumping)
 *   - Limpia ranked sets expirados
 * 
 * USO:  node scripts/omni-v7-redis-init.js
 * 
 * Debe ejecutarse ANTES de iniciar los agentes con PM2.
 */

import Redis from 'ioredis';

const redis = new Redis({
  host: process.env.REDIS_HOST || '127.0.0.1',
  port: parseInt(process.env.REDIS_PORT) || 6379,
  lazyConnect: true,
  connectTimeout: 5000
});

// ━━ MAPA DE SECTORES v7.0 — ACTUALIZADO Abril 2026 ━━
// Símbolos corregidos: MATIC→POL, RNDR→RENDER, OCEAN mergeado con FET
const SECTOR_MAP = {
  // ── L1 Mayor (Blue Chips) ──
  'BTCUSDT': 'L1_Mayor', 'ETHUSDT': 'L1_Mayor', 'SOLUSDT': 'L1_Mayor',
  'AVAXUSDT': 'L1_Mayor', 'ADAUSDT': 'L1_Mayor', 'DOTUSDT': 'L1_Mayor',
  'ATOMUSDT': 'L1_Mayor', 'NEARUSDT': 'L1_Mayor', 'APTUSDT': 'L1_Mayor',
  'SUIUSDT': 'L1_Mayor', 'ALGOUSDT': 'L1_Mayor', 'FTMUSDT': 'L1_Mayor',
  'SEIUSDT': 'L1_Mayor', 'TIAUSDT': 'L1_Mayor',

  // ── Exchange Token ──
  'BNBUSDT': 'Exchange_Token',

  // ── L2 / Rollups ──
  'ARBUSDT': 'L2', 'OPUSDT': 'L2', 'POLUSDT': 'L2',
  'STRKUSDT': 'L2', 'IMXUSDT': 'L2',

  // ── Memecoins ──
  'DOGEUSDT': 'Memecoin', 'SHIBUSDT': 'Memecoin', 'PEPEUSDT': 'Memecoin',
  'WIFUSDT': 'Memecoin', 'BONKUSDT': 'Memecoin', 'PEOPLEUSDT': 'Memecoin',

  // ── IA / DePIN / Compute ──
  'RENDERUSDT': 'AI_DePIN', 'INJUSDT': 'AI_DePIN', 'FETUSDT': 'AI_DePIN',
  'AKTUSDT': 'AI_DePIN', 'TAOUSDT': 'AI_DePIN', 'WLDUSDT': 'AI_DePIN',
  'ARUSDT': 'AI_DePIN',

  // ── DeFi ──
  'LINKUSDT': 'DeFi', 'UNIUSDT': 'DeFi', 'AAVEUSDT': 'DeFi',
  'CRVUSDT': 'DeFi', 'SNXUSDT': 'DeFi', 'DYDXUSDT': 'DeFi',
  'JUPUSDT': 'DeFi', 'PENDLEUSDT': 'DeFi',

  // ── Remesa / Payment ──
  'XRPUSDT': 'Remesa', 'XLMUSDT': 'Remesa',

  // ── Gaming / Metaverso ──
  'GALAUSDT': 'Gaming', 'SANDUSDT': 'Gaming', 'AXSUSDT': 'Gaming',
  'MANAUSDT': 'Gaming', 'ENJUSDT': 'Gaming',

  // ── Storage ──
  'FILUSDT': 'Storage', 'STORJUSDT': 'Storage',

  // ── Extra — Alta liquidez ──
  'LTCUSDT': 'L1_Mayor', 'TRXUSDT': 'L1_Mayor', 'ETCUSDT': 'L1_Mayor',
  'BCHUSDT': 'L1_Mayor', 'XTZUSDT': 'L1_Mayor',
  'HBARUSDT': 'L1_Mayor', 'VETUSDT': 'L1_Mayor',
};

async function main() {
  console.log('');
  console.log('═══════════════════════════════════════════════════════════════');
  console.log('🛡️  OMNI-VOLATILITY v7.0 — INICIALIZACIÓN REDIS');
  console.log('═══════════════════════════════════════════════════════════════');
  console.log('');

  try {
    await redis.connect();
    console.log('✅ Conectado a Redis');
  } catch (e) {
    console.error('❌ No se pudo conectar a Redis:', e.message);
    process.exit(1);
  }

  // ━━ 1. Escribir sector de cada activo ━━
  const sectorPipeline = redis.pipeline();
  const sectors = {};
  for (const [symbol, sector] of Object.entries(SECTOR_MAP)) {
    sectorPipeline.set(`sector:${symbol}`, sector);
    if (!sectors[sector]) sectors[sector] = [];
    sectors[sector].push(symbol);
  }
  await sectorPipeline.exec();
  console.log(`📋 Sectores escritos: ${Object.keys(SECTOR_MAP).length} activos en ${Object.keys(sectors).length} sectores`);
  for (const [sector, symbols] of Object.entries(sectors)) {
    console.log(`   ${sector}: ${symbols.length} activos (${symbols.slice(0, 3).join(', ')}${symbols.length > 3 ? ', ...' : ''})`);
  }

  // ━━ 2. Inicializar atr:ranked (sorted set vacío con TTL) ━━
  const existingRanked = await redis.zcard('atr:ranked');
  if (existingRanked === 0) {
    // Seed con precios dummy — el Scout sobreescribirá con datos reales
    const seedPipeline = redis.pipeline();
    for (const symbol of Object.keys(SECTOR_MAP).slice(0, 20)) {
      seedPipeline.zadd('atr:ranked', 0, symbol);
    }
    await seedPipeline.exec();
    console.log(`📊 atr:ranked inicializado: ${Object.keys(SECTOR_MAP).slice(0, 20).length} activos (el Scout actualizará con datos reales)`);
  } else {
    console.log(`📊 atr:ranked ya existe: ${existingRanked} activos rankeados`);
  }
  await redis.expire('atr:ranked', 600);

  // ━━ 3. Inicializar correlations:crypto_matrix (hash vacío) ━━
  const existingMatrix = await redis.hlen('correlations:crypto_matrix');
  console.log(`🔗 correlations:crypto_matrix: ${existingMatrix} pares existentes (el CorrelationEngine actualizará)`);

  // ━━ 4. Limpiar sets de trades abiertos huérfanos ━━
  const [paperOpen, liveOpen] = await Promise.all([
    redis.scard('executor:paper:open_trades'),
    redis.scard('executor:live:open_trades')
  ]);
  console.log(`📌 Trades abiertos PAPER: ${paperOpen} | LIVE: ${liveOpen}`);

  // ━━ 5. Verificar health general ━━
  const info = await redis.info('memory');
  const usedMemoryMatch = info.match(/used_memory_human:(\S+)/);
  const usedMemory = usedMemoryMatch ? usedMemoryMatch[1] : 'unknown';
  const totalKeys = await redis.dbsize();
  console.log(`💾 Redis Memory: ${usedMemory} | Total Keys: ${totalKeys}`);

  // ━━ 6. Escribir configuración v7.0 ━━
  await redis.set('system:version', 'omni-volatility-v7.0');
  await redis.set('system:defcon_config', JSON.stringify({
    liquidationDelayMs: 150,
    flashCrashThreshold: -0.09,
    sectorMaxConcurrent: 2  // [v10.15 OMEGA-ALPHA] reduced 3→2 for diversification
  }));

  console.log('');
  console.log('═══════════════════════════════════════════════════════════════');
  console.log('✅ INICIALIZACIÓN COMPLETADA — Listo para: pm2 start ecosystem.config.cjs');
  console.log('═══════════════════════════════════════════════════════════════');
  console.log('');

  await redis.quit();
  process.exit(0);
}

main().catch(err => {
  console.error('❌ Error fatal:', err.message);
  process.exit(1);
});
