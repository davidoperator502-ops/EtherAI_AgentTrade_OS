// ═══════════════════════════════════════════════════════════════════════════
// 🛡️ IMMORTAL DOCTRINE SHIELD — Watchdog v13.0 (PROTOCOLO OMEGA)
// ═══════════════════════════════════════════════════════════════════════════
// [LEY 5] Enforces immutable doctrine parameters via Redis + PM2 env.
// Runs as a standalone PM2 process (EtherAI-Watchdog).
// Protects MAX_CONCURRENT_TRADES, MAX_LEVERAGE floors, and critical params.
// ═══════════════════════════════════════════════════════════════════════════

const path = require('path');
const dotenv = require('dotenv');
dotenv.config({ path: path.resolve(__dirname, '../../.env') });
dotenv.config({ path: path.resolve(__dirname, '../../.env.local') });

const Redis = require('ioredis');
const r = new Redis({ host: '127.0.0.1', port: 6379, maxRetriesPerRequest: 3 });
r.on('error', (err) => { if (!err.message.includes('ECONNREFUSED')) console.error('[WATCHDOG] Redis error:', err.message); });

const DOCTRINE = {
  MAX_CONCURRENT_TRADES: parseInt(process.env.MAX_CONCURRENT_TRADES) || 4,
  MAX_LEVERAGE_FLOOR: parseInt(process.env.FORCE_LEVERAGE_MINIMUM) || 3,
  CHECK_INTERVAL_MS: 30000,
};

let violations = 0;

async function enforceDoctrine() {
  try {
    // [LEY 1] Enforce max concurrent trades (PAPER & LIVE symmetric)
    const liveMax = await r.get('max_concurrent_trades:live');
    const paperMax = await r.get('max_concurrent_trades:paper');

    const limit = DOCTRINE.MAX_CONCURRENT_TRADES;

    if (parseInt(liveMax || '0') > limit) {
      console.log(`[WATCHDOG] \u{1F6A8} DOCTRINA VIOLADA: max_concurrent_trades:live=${liveMax} > ${limit} → Auto-revertido`);
      await r.set('max_concurrent_trades:live', String(limit));
      await r.set('max_concurrent_trades:paper', String(limit));
      violations++;
      await r.incr('metrics:watchdog_violations');
    }

    // Enforce leverage floor
    const forceLev = await r.get('force_leverage_minimum');
    if (parseInt(forceLev || '0') < DOCTRINE.MAX_LEVERAGE_FLOOR) {
      console.log(`[WATCHDOG] \u{1F6A8} LEVERAGE FLOOR: force_leverage_minimum=${forceLev} < ${DOCTRINE.MAX_LEVERAGE_FLOOR} → Auto-corregido`);
      await r.set('force_leverage_minimum', String(DOCTRINE.MAX_LEVERAGE_FLOOR));
      violations++;
      await r.incr('metrics:watchdog_violations');
    }

    // Enforce oracle enabled
    const oracleEnabled = await r.get('oracle:groq:enabled');
    if (oracleEnabled === null) {
      await r.set('oracle:groq:enabled', 'true');
      console.log('[WATCHDOG] \u2705 oracle:groq:enabled → true (inicializado)');
    }

    // Heartbeat
    await r.set('watchdog:heartbeat', String(Date.now()), 'EX', 60);

  } catch (e) {
    console.error('[WATCHDOG] Error en enforcement:', e.message);
  }
}

setInterval(enforceDoctrine, DOCTRINE.CHECK_INTERVAL_MS);
enforceDoctrine();

console.log(`\u2705 IMMORTAL DOCTRINE SHIELD ACTIVADO | max_trades: ${DOCTRINE.MAX_CONCURRENT_TRADES} | lev_floor: x${DOCTRINE.MAX_LEVERAGE_FLOOR} | interval: ${DOCTRINE.CHECK_INTERVAL_MS / 1000}s`);