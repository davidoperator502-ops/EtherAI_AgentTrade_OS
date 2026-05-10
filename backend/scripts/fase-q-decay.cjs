#!/usr/bin/env node
// [FASE Q] PASO 7: Q-Table Decay — multiplica todos los ghost Q-Values por 0.99 cada 24h
// Evita que experiencia muy antigua domine el comportamiento actual
// Se ejecuta cada 24h cron-style (autorestart: false, cron_restart: '0 5 * * *')
// [LEY 5][LEY 6]

const Redis = require('ioredis');

const REDIS_HOST = process.env.REDIS_HOST || '127.0.0.1';
const REDIS_PORT = parseInt(process.env.REDIS_PORT) || 6379;
const DECAY_FACTOR = parseFloat(process.env.QTABLE_DECAY_FACTOR) || 0.99;
const QTABLE_KEY = 'selflearning:q_table';

const redis = new Redis({ host: REDIS_HOST, port: REDIS_PORT, lazyConnect: true, connectTimeout: 10000 });

async function decayQTable() {
  try {
    const qTable = await redis.hgetall(QTABLE_KEY);
    if (!qTable || Object.keys(qTable).length === 0) {
      console.log('[FASE-Q-DECAY] ⚠️ Q-Table vacía, nada que decaer');
      process.exit(0);
    }

    let decayed = 0;
    let skipped = 0;
    const pipeline = redis.pipeline();

    for (const [field, value] of Object.entries(qTable)) {
      if (!field.startsWith('ghost:')) {
        skipped++;
        continue;
      }
      const current = parseFloat(value) || 0;
      const newVal = current * DECAY_FACTOR;
      if (Math.abs(newVal) < 0.001) {
        pipeline.hdel(QTABLE_KEY, field);
      } else {
        pipeline.hset(QTABLE_KEY, field, newVal.toFixed(4));
      }
      decayed++;
    }

    await pipeline.exec();
    console.log(`[FASE-Q-DECAY] ✅ Decay ×${DECAY_FACTOR} aplicado: ${decayed} ghost entries decayed, ${skipped} non-ghost skipped`);
  } catch (err) {
    console.error(`[FASE-Q-DECAY] ❌ Error: ${err.message}`);
    process.exit(1);
  } finally {
    await redis.quit();
  }
}

decayQTable();
