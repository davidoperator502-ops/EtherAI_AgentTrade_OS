#!/usr/bin/env bun
import Redis from 'ioredis';

const REDIS_HOST = process.env.REDIS_HOST || '127.0.0.1';
const REDIS_PORT = parseInt(process.env.REDIS_PORT) || 6379;

console.log('🧪 TEST: Verificar suscripción de Redis...\n');

const redisSub = new Redis({
  host: REDIS_HOST,
  port: REDIS_PORT,
  lazyConnect: true,
  maxRetriesPerRequest: 3
});

try {
  await redisSub.connect();
  console.log('✅ Redis conectado');
} catch(e) {
  console.error('❌ Error:', e.message);
  process.exit(1);
}

const CHANNELS = ['SIGNAL_DETECTED', 'HOT_TARGETS', 'ANALYSIS_COMPLETE', 'RISK_DECISION'];

for (const channel of CHANNELS) {
  const result = await redisSub.subscribe(channel);
  console.log(`✅ Suscrito a ${channel}`);
}

console.log('\n👂 Escuchando mensajes...');

let mensajeRecibido = false;

redisSub.on('message', (channel, message) => {
  mensajeRecibido = true;
  console.log(`📩 RECIBIDO en ${channel}: ${message.substring(0, 80)}...`);
});

console.log('\n📤 Enviando señal de prueba...');
const signal = { symbol: 'BTCUSDT', price: 69000, hotScore: 92, tradeId: 'test-' + Date.now() };
const redisPub = redisSub.duplicate();
await redisPub.connect();

await redisPub.publish('SIGNAL_DETECTED', JSON.stringify(signal));
console.log('✅ Señal publicada');

setTimeout(async () => {
  if (mensajeRecibido) {
    console.log('\n🎉 FUNCIONA - El suscriptor recibe mensajes!');
  } else {
    console.log('\n⚠️ NO se recibió mensaje - Problema de suscripción');
  }
  
  await redisSub.quit();
  await redisPub.quit();
  process.exit(mensajeRecibido ? 0 : 1);
}, 3000);