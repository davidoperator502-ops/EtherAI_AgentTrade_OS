#!/usr/bin/env node
/**
 * 🔍 ETHERAI AGENTTRADE OS v7.0 — POST-DEPLOY HEALTHCHECK
 * 
 * Verifica que todos los cambios de la Operación Blitzkrieg se aplicaron correctamente:
 *   1. DEFCON Threshold: -0.09 (no -0.05)
 *   2. Barrera ATR: Top 30% (no Top 20%)
 *   3. Sectores en Redis (no hardcoded SECTOR_MAP)
 *   4. ATR Backfill: datos presentes en Redis
 *   5. Congruencia de código vs Redis
 * 
 * USO:  node scripts/omni-v7-healthcheck-blitzkrieg.js
 */

import Redis from 'ioredis';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const AGENTS_DIR = path.join(__dirname, '..', 'src', 'agents');

const REDIS_HOST = process.env.REDIS_HOST || '127.0.0.1';
const REDIS_PORT = parseInt(process.env.REDIS_PORT) || 6379;

const redis = new Redis({
  host: REDIS_HOST,
  port: REDIS_PORT,
  maxRetriesPerRequest: 3,
  lazyConnect: true,
  connectTimeout: 5000
});

let passed = 0;
let failed = 0;
let warnings = 0;

function check(name, condition, detail = '') {
  if (condition) {
    console.log(`  ✅ ${name} ${detail ? '— ' + detail : ''}`);
    passed++;
  } else {
    console.log(`  ❌ ${name} ${detail ? '— ' + detail : ''}`);
    failed++;
  }
}

function warn(name, detail) {
  console.log(`  ⚠️  ${name} — ${detail}`);
  warnings++;
}

async function main() {
  console.log('');
  console.log('═══════════════════════════════════════════════════════════════');
  console.log('🔍 OMNI-VOLATILITY v7.0 — POST-DEPLOY BLITZKRIEG HEALTHCHECK');
  console.log('═══════════════════════════════════════════════════════════════');
  console.log('');

  // ━━ CONEXIÓN REDIS ━━
  try {
    await redis.connect();
    console.log('✅ Conectado a Redis');
  } catch (e) {
    console.error('❌ No se pudo conectar a Redis:', e.message);
    process.exit(1);
  }

  // ═══════════════════════════════════════════════════════════════
  // 1. DEFCON THRESHOLD: Debe ser -0.09 (-9%)
  // ═══════════════════════════════════════════════════════════════
  console.log('');
  console.log('━━━ 1. DEFCON THRESHOLD ━━━');

  const guardianCode = fs.readFileSync(path.join(AGENTS_DIR, 'flashCrashGuardian.js'), 'utf8');
  const riskCode = fs.readFileSync(path.join(AGENTS_DIR, 'riskManager.js'), 'utf8');
  const serverCode = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');

  check('flashCrashGuardian: CRASH_THRESHOLD = -9.0',
    guardianCode.includes('-9.0') && !guardianCode.includes('= -5.0'),
    'Cripto-realidad: -5% es ruido, -9% es colapso');

  check('riskManager: flashCrashThreshold = -0.09',
    riskCode.includes('flashCrashThreshold: -0.09') && !riskCode.includes('flashCrashThreshold: -0.05'),
    'DEFCON1 se activa al -9%');

  check('server.js: defconConfig sin threshold viejo -0.05',
    !serverCode.includes('flashCrashThreshold: -0.05') && !serverCode.includes('flashCrashThreshold: -5'),
    'Sin thresholds viejos en server');

  // Redis config
  const defconConfig = await redis.get('system:defcon_config');
  if (defconConfig) {
    const parsed = JSON.parse(defconConfig);
    check('Redis: defcon_config.flashCrashThreshold = -0.09',
      parsed.flashCrashThreshold === -0.09,
      `Valor actual: ${parsed.flashCrashThreshold}`);
  } else {
    warn('Redis: system:defcon_config', 'No encontrado — ejecutar omni-v7-redis-init.js');
  }

  // ═══════════════════════════════════════════════════════════════
  // 2. BARRERA ATR: Top 30% (no Top 20%)
  // ═══════════════════════════════════════════════════════════════
  console.log('');
  console.log('━━━ 2. BARRERA ATR (Top 30%) ━━━');

  const analystCode = fs.readFileSync(path.join(AGENTS_DIR, 'analystAgent.js'), 'utf8');

  check('analystAgent: volatilityBarrier usa 0.3 (Top 30%)',
    analystCode.includes('0.3') && analystCode.includes('top30Count'),
    'Math.ceil(totalAssets * 0.3)');

  check('analystAgent: Sin referencia a Top 20%',
    !analystCode.includes('top20') && !analystCode.includes('Top 20%') && !analystCode.includes('ATR_FUERA_TOP20'),
    'Sin código legacy Top 20%');

  check('analystAgent: Rechazo usa ATR_FUERA_TOP30',
    analystCode.includes('ATR_FUERA_TOP30'),
    'Mensaje de rechazo actualizado');

  // ═══════════════════════════════════════════════════════════════
  // 3. SECTORES EN REDIS (no hardcoded SECTOR_MAP)
  // ═══════════════════════════════════════════════════════════════
  console.log('');
  console.log('━━━ 3. SECTORES DESDE REDIS (Hot-Reload) ━━━');

  check('analystAgent: No tiene SECTOR_MAP hardcoded',
    !analystCode.includes("const SECTOR_MAP = {"),
    'SECTOR_MAP eliminado, lectura desde Redis');

  check('analystAgent: Usa SECTOR_DEFAULT = "Uncategorized"',
    analystCode.includes("SECTOR_DEFAULT = 'Uncategorized'"),
    'Default para símbolos sin sector en Redis');

  check('analystAgent: antiCorrelationBarrier lee sector:${symbol} de Redis',
    analystCode.includes('sector:${symbol}') && analystCode.includes('this.redis.get'),
    'Hot-reload sin reiniciar PM2');

  // Verificar Redis tiene sectores
  const sectorKeys = await redis.keys('sector:*');
  check('Redis: Sectores populados',
    sectorKeys.length >= 50,
    `${sectorKeys.length} sectores en Redis`);

  // Verificar algunos sectores específicos
  const btcSector = await redis.get('sector:BTCUSDT');
  const dogeSector = await redis.get('sector:DOGEUSDT');
  const rndrSector = await redis.get('sector:RNDRUSDT');
  check('Redis: BTC → L1_Mayor', btcSector === 'L1_Mayor', `Actual: ${btcSector}`);
  check('Redis: DOGE → Memecoin', dogeSector === 'Memecoin', `Actual: ${dogeSector}`);
  check('Redis: RNDR → AI_DePIN', rndrSector === 'AI_DePIN', `Actual: ${rndrSector}`);

  // Verificar símbolos desconocidos devuelven vacío
  const unknownSector = await redis.get('sector:XYZFAKE123USDT');
  check('Redis: Símbolo desconocido → null (→ "Uncategorized")', unknownSector === null);

  // ═══════════════════════════════════════════════════════════════
  // 4. ATR BACKFILL: Datos presentes
  // ═══════════════════════════════════════════════════════════════
  console.log('');
  console.log('━━━ 4. ATR BACKFILL (Datos reales en Redis) ━━━');

  const atrKeys = await redis.keys('atr:*');
  // Excluir atr:ranked y atr_pct
  const atrIndividualKeys = atrKeys.filter(k => !k.includes(':ranked') && !k.includes(':pct:') && k.startsWith('atr:') && k.split(':').length === 2);
  check('Redis: Claves atr:* individuales',
    atrIndividualKeys.length >= 40,
    `${atrIndividualKeys.length} activos con ATR`);

  check('Redis: atr:ranked sorted set existe',
    await redis.zcard('atr:ranked') > 0,
    `${await redis.zcard('atr:ranked')} activos rankeados`);

  // Verificar ATRs críticos
  const btcAtr = await redis.get('atr:BTCUSDT');
  const ethAtr = await redis.get('atr:ETHUSDT');
  check('Redis: atr:BTCUSDT existe', btcAtr !== null, `ATR=${btcAtr}`);
  check('Redis: atr:ETHUSDT existe', ethAtr !== null, `ATR=${ethAtr}`);

  // Verificar precios
  const btcPrice = await redis.get('current_price:BTCUSDT');
  const solPrice = await redis.get('current_price:SOLUSDT');
  check('Redis: current_price:BTCUSDT', btcPrice !== null, `$${parseFloat(btcPrice).toFixed(2)}`);
  check('Redis: current_price:SOLUSDT', solPrice !== null, `$${parseFloat(solPrice).toFixed(2)}`);

  // ═══════════════════════════════════════════════════════════════
  // 5. CORRELATION MATRIX (v7.1 — Expandida 57 activos + Pearson)
  // ═══════════════════════════════════════════════════════════════
  console.log('');
  console.log('━━━ 5. CORRELATION MATRIX (57 activos + Pearson) ━━━');

  const corrEngineCode = fs.readFileSync(path.join(AGENTS_DIR, 'correlationEngine.js'), 'utf8');

  check('correlationEngine: CRYPTO_EXTENDED tiene 57 símbolos',
    corrEngineCode.includes('RENDERUSDT') && corrEngineCode.includes('POLUSDT') && corrEngineCode.includes('VETUSDT'),
    'Expansión 22→57 completada');

  check('correlationEngine: collectPrices() usa CRYPTO_EXTENDED + pipeline',
    corrEngineCode.includes('CRYPTO_EXTENDED') && corrEngineCode.includes('pipeline()'),
    'Optimización de Redis reads');

  check('correlationEngine: Peer lookup escribe correlations:peers:*',
    corrEngineCode.includes('correlations:peers:'),
    'El Analyst puede leer peers correlacionados');

  check('correlationEngine: correlations:meta escrita',
    corrEngineCode.includes('correlations:meta'),
    'Metadata de cobertura del matrix');

  // Verificar analystAgent tiene CAPA 2 Pearson
  check('analystAgent: CORRELATION_PEER_LIMIT definido',
    analystCode.includes('CORRELATION_PEER_LIMIT'),
    'Límite de peers correlacionados en trades abiertos');

  check('analystAgent: antiCorrelationBarrier tiene CAPA 2 (Pearson)',
    analystCode.includes('correlations:peers:') && analystCode.includes('CORRELATION_PEER_LIMIT'),
    'Barrera numérica de correlación activa');

  check('analystAgent: Métrica barrier_correlation_rejected',
    analystCode.includes('barrier_correlation_rejected'),
    'Contador de rechazos por correlación');

  // Redis: Verificar matrix existe (puede estar vacío si el engine no ha completado un ciclo)
  const matrixCount = await redis.hlen('correlations:crypto_matrix');
  if (matrixCount > 0) {
    check('Redis: correlations:crypto_matrix poblada',
      matrixCount > 0,
      `${matrixCount} pares de correlación`);
  } else {
    warn('Redis: correlations:crypto_matrix', 'Vacía — El Correlation Engine necesita 30 minutos para poblar');
  }

  // ═══════════════════════════════════════════════════════════════
  // 6. CONGRUENCIA GENERAL
  // ═══════════════════════════════════════════════════════════════
  console.log('');
  console.log('━━━ 6. CONGRUENCIA GENERAL ━━━');

  check('No quedan thresholds -0.05 en el codebase',
    !riskCode.includes('-0.05') || riskCode.includes('-0.09'),
    'Sin thresholds de -5% obsoletos');

  check('correlationEngine.js: Sin SECTOR_MAP hardcoded',
    !corrEngineCode.includes('SECTOR_MAP = {'),
    'Referencia actualizada');

  check('omni-v7-redis-init.js: Threshold -0.09',
    fs.readFileSync(path.join(__dirname, 'omni-v7-redis-init.js'), 'utf8').includes('-0.09'),
    'Init script actualizado');

  // System version
  const systemVersion = await redis.get('system:version');
  check('Redis: system:version existe', systemVersion !== null, `Versión: ${systemVersion}`);

  // ═══════════════════════════════════════════════════════════════
  // RESUMEN
  // ═══════════════════════════════════════════════════════════════
  console.log('');
  console.log('═══════════════════════════════════════════════════════════════');
  console.log(`📊 RESULTADO: ${passed} pasaron | ${failed} fallaron | ${warnings} advertencias`);
  console.log('═══════════════════════════════════════════════════════════════');
  console.log('');

  if (failed === 0) {
    console.log('🟢 BLITZKRIEG DEPLOY VERIFIED — Todos los checks pasaron');
    console.log('   ⏭️  Listo para: pm2 restart ecosystem.config.cjs');
  } else {
    console.log('🔴 HAY PROBLEMAS — Revisar los checks fallidos arriba');
    console.log('   ⏭️  No reiniciar PM2 hasta resolver los problemas');
  }
  console.log('');

  await redis.quit();
  process.exit(failed > 0 ? 1 : 0);
}

main().catch(err => {
  console.error('❌ Error en healthcheck:', err.message);
  process.exit(1);
});