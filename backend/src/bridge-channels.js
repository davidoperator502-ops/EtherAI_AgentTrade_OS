#!/usr/bin/env bun
import { createClient } from 'redis';

const REDIS_HOST = process.env.REDIS_HOST || '127.0.0.1';
const REDIS_PORT = parseInt(process.env.REDIS_PORT) || 6379;

console.log('🌉 Bridge mejorado iniciado - Reconexión automática + logging');

const redisPub = createClient({ host: REDIS_HOST, port: REDIS_PORT });
const redisSub = createClient({ host: REDIS_HOST, port: REDIS_PORT });

try {
  await Promise.all([redisPub.connect(), redisSub.connect()]);
  console.log('✅ Conexiones Redis establecidas');
} catch (e) {
  console.log('⚠️ Error inicial, intentando reconectar...');
}

const CHANNEL_MAPPING = {
  'HOT_TARGETS': 'SIGNAL_DETECTED',
  'ENTRY_VOTE': 'RISK_DECISION',
  'EXECUTE_CLOSE': 'ORDER_EXECUTED'
};

const reconnect = async () => {
  try {
    console.log('🔄 Bridge reconectando...');
    await redisSub.connect();
    await redisSub.subscribe(Object.keys(CHANNEL_MAPPING));
    console.log('✅ Bridge reconectado');
  } catch (e) {
    console.error('❌ Error en reconexión:', e.message);
  }
};

redisSub.on('error', (err) => {
  console.error('❌ Bridge error:', err.message);
  setTimeout(reconnect, 1000);
});

redisSub.on('ready', () => {
  console.log('✅ Bridge subscribed a canales legacy');
  redisSub.subscribe(Object.keys(CHANNEL_MAPPING));
});

redisSub.on('message', async (channel, message) => {
  const newChannel = CHANNEL_MAPPING[channel];
  if (!newChannel) return;

  try {
    await redisPub.publish(newChannel, message);
    
    let parsed;
    try { parsed = JSON.parse(message); } catch {}
    
    console.log(`🔄 Bridge: ${channel} → ${newChannel} | ${parsed?.symbol || parsed?.targets?.[0]?.symbol || 'unknown'}`);
  } catch (err) {
    console.error('❌ Bridge error:', err.message);
  }
});

console.log('🌉 BRIDGE activo:');
console.log('   HOT_TARGETS → SIGNAL_DETECTED');
console.log('   ENTRY_VOTE → RISK_DECISION');
console.log('   EXECUTE_CLOSE → ORDER_EXECUTED');

console.log('💓 Heartbeat activo...');
setInterval(async () => {
  try {
    await redisPub.ping();
  } catch (e) {
    console.log('⚠️ Bridge reconectando...');
    reconnect();
  }
}, 25000);

process.on('SIGINT', async () => {
  console.log('🛑 Cerrando bridge...');
  await redisPub.quit();
  await redisSub.quit();
  process.exit(0);
});

process.on('SIGTERM', async () => {
  console.log('🛑 Cerrando bridge...');
  await redisPub.quit();
  await redisSub.quit();
  process.exit(0);
});