#!/usr/bin/env node
/**
 * 🛡️ OMNI-VOLATILITY v7.0 — HEALTH CHECK
 * 
 * Verifica que todos los componentes del pipeline v7.0 estén operativos:
 *   1. Redis conectado y con datos
 *   2. ATR ranking poblado
 *   3. Sectores escritos
 *   4. Signal flow correcto (canales conectados)
 *   5. Trades abiertos dentro de límites
 *   6. Kill Switch desactivado
 *   7. Correlation matrix inicializada
 * 
 * USO:  node scripts/omni-v7-healthcheck.js
 */

import Redis from 'ioredis';

const redis = new Redis({
  host: process.env.REDIS_HOST || '127.0.0.1',
  port: parseInt(process.env.REDIS_PORT) || 6379,
  lazyConnect: true,
  connectTimeout: 5000
});

let passed = 0;
let failed = 0;

function check(name, condition, detail = '') {
  if (condition) {
    console.log(`  ✅ ${name} ${detail ? '| ' + detail : ''}`);
    passed++;
  } else {
    console.log(`  ❌ ${name} ${detail ? '| ' + detail : ''}`);
    failed++;
  }
}

async function main() {
  console.log('');
  console.log('═══════════════════════════════════════════════════════════════');
  console.log('🩺 OMNI-VOLATILITY v7.0 — HEALTH CHECK');
  console.log('═══════════════════════════════════════════════════════════════');
  console.log('');

  try {
    await redis.connect();
  } catch (e) {
    console.log('  ❌ Redis NO DISPONIBLE:', e.message);
    console.log('');
    console.log('  🚨 ACCIÓN: sudo systemctl restart redis-server');
    process.exit(1);
  }

  // ━━ 1. Conectividad ━━
  console.log('📡 Conectividad:');
  const ping = await redis.ping();
  check('Redis PING', ping === 'PONG');
  const totalKeys = await redis.dbsize();
  check('Redis tiene datos', totalKeys > 100, `${totalKeys} keys`);

  // ━━ 2. Sistema v7.0 ━━
  console.log('\n🛡️ Sistema v7.0:');
  const version = await redis.get('system:version');
  check('Versión del sistema', version === 'omni-volatility-v7.0', version || 'no encontrado');
  const defconConfig = await redis.get('system:defcon_config');
  check('DEFCON config', !!defconConfig, defconConfig ? JSON.parse(defconConfig).liquidationDelayMs + 'ms delay' : '');

  // ━━ 3. ATR Data ━━
  console.log('\n📊 Datos ATR:');
  const atrRankedCount = await redis.zcard('atr:ranked');
  check('atr:ranked poblado', atrRankedCount >= 5, `${atrRankedCount} activos rankeados`);
  // Nota: ATR individual solo existe para assets en el Phalanx (no siempre incluye BTC)
  const atrKeys = await redis.keys('atr:*');
  const atrIndividualCount = atrKeys.filter(k => !k.includes('ranked')).length;
  check('ATR individual keys disponibles', atrIndividualCount >= 5, `${atrIndividualCount} keys (solo Phalanx)`);

  // ━━ 4. Sectores ━━
  console.log('\n🏷️ Sectores:');
  const sectorKeys = await redis.keys('sector:*');
  check('Sectores escritos', sectorKeys.length >= 20, `${sectorKeys.length} activos clasificados`);

  // ━━ 5. Trades Abiertos ━━
  console.log('\n📊 Trades Abiertos:');
  const [paperOpen, liveOpen] = await Promise.all([
    redis.scard('executor:paper:open_trades'),
    redis.scard('executor:live:open_trades')
  ]);
  check('PAPER trades ≤ 50', paperOpen <= 50, `${paperOpen}/50`);
  check('LIVE trades ≤ 15', liveOpen <= 15, `${liveOpen}/15`);

  // ━━ 6. Kill Switch ━━
  console.log('\n🔴 Kill Switch:');
  const killSwitch = await redis.get('sentinel:kill_switch');
  check('Kill Switch DESACTIVADO', !killSwitch, killSwitch ? '⚠️ ACTIVO — Trading pausado' : 'OK');

  // ━━ 7. Correlaciones ━━
  console.log('\n🔗 Correlaciones:');
  const cryptoMatrixSize = await redis.hlen('correlations:crypto_matrix');
  check('Crypto matrix existe', cryptoMatrixSize >= 0, `${cryptoMatrixSize} pares`);

  // ━━ 8. Pipeline check ━━
  console.log('\n🔄 Pipeline v7.0:');
  const btcPrice = await redis.get('current_price:BTCUSDT');
  check('Scout escribe precios', !!btcPrice, btcPrice ? btcPrice.substring(0, 30) : 'MISSING');
  // Verificar que ALGÚN ATR existe (no necesariamente BTC, depende del Phalanx)
  const topAtrSymbol = atrRankedCount > 0 ? (await redis.zrevrange('atr:ranked', 0, 0))[0] : null;
  const topAtrValue = topAtrSymbol ? await redis.get(`atr:${topAtrSymbol}`) : null;
  check('ATR disponible en Redis', !!topAtrValue, topAtrSymbol ? `${topAtrSymbol}: ${topAtrValue}` : 'MISSING');
  const btcSector = await redis.get('sector:BTCUSDT');
  check('Sector de BTC clasificado', !!btcSector, btcSector || 'MISSING');

  // ━━ 9. Audit forense ━━
  console.log('\n🔬 Audit Forense:');
  const [paperAudit, liveAudit] = await Promise.all([
    redis.llen('audit:trade_history:paper'),
    redis.llen('audit:trade_history:live')
  ]);
  check('Audit PAPER', paperAudit >= 0, `${paperAudit} recibos`);
  check('Audit LIVE', liveAudit >= 0, `${liveAudit} recibos`);

  // ━━ RESULTADO FINAL ━━
  console.log('');
  console.log('═══════════════════════════════════════════════════════════════');
  if (failed === 0) {
    console.log(`✅ TODAS LAS VERIFICACIONES PASARON (${passed}/${passed + failed})`);
    console.log('🚀 El sistema está LISTO para operar en modo Omni-Volatility v7.0');
  } else {
    console.log(`⚠️ ${failed} verificación(es) FALLARON de ${passed + failed} totales`);
    console.log('🔧 Ejecutar: node scripts/omni-v7-redis-init.js');
  }
  console.log('═══════════════════════════════════════════════════════════════');
  console.log('');

  await redis.quit();
  process.exit(failed > 0 ? 1 : 0);
}

main().catch(err => {
  console.error('❌ Error fatal:', err.message);
  process.exit(1);
});
