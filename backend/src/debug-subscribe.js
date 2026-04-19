#!/usr/bin/env bun
import Redis from 'ioredis';

const REDIS_HOST = '127.0.0.1';
const REDIS_PORT = 6379;

console.log('🧪 TEST: Verificar suscripción de Redis...\n');

const redisSub = new Redis({
  host: REDIS_HOST,
  port: REDIS_PORT,
  lazyConnect: true,
  maxRetriesPerRequest: 3
});

await redisSub.connect();
console.log('✅ Redis conectado');

const CHANNELS = ['SIGNAL_DETECTED', 'HOT_TARGETS'];

for (const channel of CHANNELS) {
  await redisSub.subscribe(channel);
  console.log(`✅ Suscrito a ${channel}`);
}

console.log('\n👂 Escuchando...');

let received = false;
redisSub.on('message', (channel, msg) => {
  received = true;
  console.log(`📩 ${channel}: ${msg.substring(0, 60)}`);
});

const redisPub = redisSub.duplicate();
await redisPub.connect();

await redisPub.publish('SIGNAL_DETECTED', JSON.stringify({ symbol: 'BTCUSDT', price: 69000, hotScore: 92, tradeId: 'test' }));
console.log('📤 Señal publicada');

setTimeout(async () => {
  console.log(received ? '\n🎉 OK - Funciona!' : '\n❌ No收到了');
  await redisSub.quit();
  await redisPub.quit();
  process.exit(received ? 0 : 1);
}, 2500);