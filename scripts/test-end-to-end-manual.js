#!/usr/bin/env bun
import { createClient } from 'redis';

const redis = createClient({ url: 'redis://127.0.0.1:6379' });
await redis.connect();

console.log('🧪 Iniciando TEST END-TO-END MANUAL...');
console.log('='.repeat(50));

const signal = {
  tradeId: `test-${Date.now()}`,
  symbol: 'BTCUSDT',
  price: 68234.50,
  volume: 0.45,
  hotScore: 87,
  direction: 'buy',
  depthMetrics: { imbalance: 0.68, bidDepth: 1245000, askDepth: 890000 },
  timestamp: Date.now(),
  source: 'manual_test'
};

console.log('📤 Publicando señal de prueba (PUBLICACIÓN DUAL)...');
console.log(JSON.stringify(signal, null, 2));

await redis.publish('SIGNAL_DETECTED', JSON.stringify(signal));
console.log('✅ SIGNAL_DETECTED');

await redis.publish('HOT_TARGETS', JSON.stringify({ targets: [signal], totalCandidates: 1 }));
console.log('✅ HOT_TARGETS (legacy)');

console.log('');
console.log('👀 EN OTRAS TERMINALES, VERIFICA:');
console.log('   pm2 logs orchestrator --lines 30');
console.log('   pm2 logs scout --lines 20');
console.log('');
console.log('🔄 FLUJO ESPERADO:');
console.log('   1. Scout detecta señal');
console.log('   2. publishDual() → HOT_TARGETS + SIGNAL_DETECTED');
console.log('   3. Bridge convierte (si no hay listeners nuevos)');
console.log('   4. Orchestrator recibe SIGNAL_DETECTED');
console.log('   5. → ANALYZING → RISK_CHECK → EXECUTING');
console.log('='.repeat(50));

console.log('');
console.log('🌐 Verificación de suscriptores:');

try {
  const subs = await Promise.all([
    redis.pubSubNumSub('HOT_TARGETS'),
    redis.pubSubNumSub('SIGNAL_DETECTED'),
    redis.pubSubNumSub('ANALYSIS_COMPLETE'),
    redis.pubSubNumSub('RISK_DECISION')
  ]);
  
  console.log(`   HOT_TARGETS: ${subs[0][0].count} subscribers`);
  console.log(`   SIGNAL_DETECTED: ${subs[1][0].count} subscribers`);
  console.log(`   ANALYSIS_COMPLETE: ${subs[2][0].count} subscribers`);
  console.log(`   RISK_DECISION: ${subs[3][0].count} subscribers`);
} catch (e) {
  console.log('   ℹ️ 使用 redis-cli PUBSUB NUMSUB 查看');
}

await redis.quit();
process.exit(0);