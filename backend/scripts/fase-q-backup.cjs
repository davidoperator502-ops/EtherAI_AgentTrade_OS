#!/usr/bin/env node
// [FASE Q] PASO 6: Q-Table Persistence — backup automático de selflearning:q_table a disco
// Se ejecuta cada 24h cron-style (autorestart: false, cron_restart: '0 4 * * *')
// [LEY 5][LEY 6] — Toda modificación de inmutables debe referenciar ley

const fs = require('fs');
const path = require('path');
const Redis = require('ioredis');

const REDIS_HOST = process.env.REDIS_HOST || '127.0.0.1';
const REDIS_PORT = parseInt(process.env.REDIS_PORT) || 6379;
const BACKUP_DIR = path.resolve(__dirname, '..', 'backups');
const QTABLE_KEY = 'selflearning:q_table';
const GHOST_CONF_KEY = 'selflearning:ghost_confidence_threshold';
const GHOST_METRICS = [
  'metrics:ghost_q_fill', 'metrics:ghost_q_rejection',
  'metrics:ghost_q_abort', 'metrics:ghost_q_skip_maker',
  'metrics:ghost_maker_attempts', 'metrics:ghost_maker_fills',
  'metrics:ghost_maker_rejections', 'metrics:ghost_smart_fallbacks',
  'metrics:ghost_aborts', 'metrics:ghost_saved_fees_usd',
];

const redis = new Redis({ host: REDIS_HOST, port: REDIS_PORT, lazyConnect: true, connectTimeout: 10000 });

async function backupQTable() {
  try {
    const dateStr = new Date().toISOString().split('T')[0];
    const dir = path.join(BACKUP_DIR, dateStr);
    fs.mkdirSync(dir, { recursive: true });

    const qTable = await redis.hgetall(QTABLE_KEY).catch(() => null);
    if (qTable && Object.keys(qTable).length > 0) {
      fs.writeFileSync(path.join(dir, 'q_table.json'), JSON.stringify(qTable, null, 2));
      console.log(`[FASE-Q-BACKUP] ✅ Q-Table guardada: ${Object.keys(qTable).length} entries → ${dir}/q_table.json`);
    } else {
      console.log('[FASE-Q-BACKUP] ⚠️ Q-Table vacía o no disponible');
    }

    const ghostConf = await redis.get(GHOST_CONF_KEY).catch(() => null);
    if (ghostConf) {
      fs.writeFileSync(path.join(dir, 'ghost_confidence.json'), JSON.stringify({ threshold: parseFloat(ghostConf), timestamp: Date.now() }, null, 2));
    }

    const metrics = {};
    for (const key of GHOST_METRICS) {
      const val = await redis.get(key).catch(() => null);
      if (val) metrics[key] = parseInt(val) || 0;
    }
    if (Object.keys(metrics).length > 0) {
      fs.writeFileSync(path.join(dir, 'ghost_metrics.json'), JSON.stringify(metrics, null, 2));
    }

    console.log(`[FASE-Q-BACKUP] ✅ Backup completo → ${dir}`);
  } catch (err) {
    console.error(`[FASE-Q-BACKUP] ❌ Error: ${err.message}`);
    process.exit(1);
  } finally {
    await redis.quit();
  }
}

backupQTable();
