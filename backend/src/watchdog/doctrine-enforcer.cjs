// ═══════════════════════════════════════════════════════════════════════════
// 🛡️ IMMORTAL DOCTRINE SHIELD v2.0 — Watchdog 2.0 (PROTOCOLO OMEGA)
// ═══════════════════════════════════════════════════════════════════════════
// [LEY 5] Enforces immutable doctrine parameters via Redis + PM2 env.
// [LEY 9] Auto-clean de logs que superen 50MB.
// [LEY 7] Autopreservación: healthchecks cada 15s, auto-restart, memory watch.
// Runs as standalone PM2 process (EtherAI-Watchdog).
// ═══════════════════════════════════════════════════════════════════════════

const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');
const dotenv = require('dotenv');
dotenv.config({ path: path.resolve(__dirname, '../../.env') });
dotenv.config({ path: path.resolve(__dirname, '../../.env.local') });

const Redis = require('ioredis');
const r = new Redis({ host: '127.0.0.1', port: 6379, maxRetriesPerRequest: 3 });
r.on('error', (err) => { if (!err.message.includes('ECONNREFUSED')) console.error('[WATCHDOG] Redis error:', err.message); });

// ─── CONFIG ───
const DOCTRINE = {
  CHECK_INTERVAL_MS: 15000,
  PROBE_INTERVAL_MS: 30000,
  MAX_CONCURRENT_TRADES: parseInt(process.env.MAX_CONCURRENT_TRADES) || 10,
  MAX_LEVERAGE_FLOOR: parseInt(process.env.FORCE_LEVERAGE_MINIMUM) || 3,
  DISK_AUTO_CLEAN_MAX_BYTES: 50 * 1024 * 1024,
  MEMORY_WARN_MB: 1024,
  MEMORY_RESTART_MB: 1536,
  STALE_HEARTBEAT_SEC: 120,
  DISK_WATCHED_LOGS: [
    path.resolve(__dirname, '../../logs/wf-judge.log'),
    path.resolve(__dirname, '../../logs/wf-snapshot.log'),
    path.resolve(__dirname, '../../logs/wf-health.log'),
    path.resolve(__dirname, '../../logs/etherai-out.log'),
  ],
  // Pipeline crítico: si cualquiera de estos está caído, el sistema no tradea
  CRITICAL_PROCESSES: [
    'EtherAI-Scout',
    'EtherAI-Analyst',
    'EtherAI-RiskManager',
    'EtherAI-Executor-LIVE',
  ],
  // Secundarios: importantes pero no bloquean el pipeline
  SECONDARY_PROCESSES: [
    'EtherAI-Backend',
    'EtherAI-SelfLearning',
    'EtherAI-Capital',
    'EtherAI-Sentinel',
    'EtherAI-Panopticon',
    'EtherAI-Panopticon-Alerts',
    'EtherAI-OracleDaemon',
    'EtherAI-DeadMansSwitch',
    'EtherAI-Watchdog',
  ],
};

// Monitoreo de heartbeats por proceso (Redis key → process name)
const HEARTBEAT_KEYS = {
  'watchdog:heartbeat': 'EtherAI-Watchdog',
  'analyst:heartbeat': 'EtherAI-Analyst',
  'executor:heartbeat': 'EtherAI-Executor-LIVE',
  'scout:heartbeat': 'EtherAI-Scout',
  'riskmanager:heartbeat': 'EtherAI-RiskManager',
  'selflearning:heartbeat': 'EtherAI-SelfLearning',
  'sentinel:heartbeat': 'EtherAI-Sentinel',
};

let violations = 0;
let lastHealthLog = 0;
const HEALTH_LOG_INTERVAL = 300000; // 5 min

// ─── HELPER: Ejecutar pm2 list y parsear JSON ───
function getPM2Status() {
  try {
    const raw = execSync('pm2 jlist 2>/dev/null', { timeout: 10000 }).toString();
    const data = JSON.parse(raw);
    const processes = {};
    
    for (const proc of data) {
      const name = proc.name;
      const status = proc.pm2_env.status;
      const memMB = proc.monit ? proc.monit.memory / 1024 / 1024 : 0;
      const cpu = proc.monit ? proc.monit.cpu : 0;
      processes[name] = { status, cpu, memMB };
    }
    return processes;
  } catch (e) {
    console.error('[WATCHDOG] Error ejecutando pm2 jlist:', e.message);
    return {};
  }
}

function pm2Restart(name) {
  try {
    console.log(`[WATCHDOG] 🔄 Auto-restarting ${name}...`);
    execSync(`pm2 restart ${name} --update-env 2>/dev/null`, { timeout: 15000 });
    console.log(`[WATCHDOG] ✅ ${name} restarted`);
    return true;
  } catch (e) {
    console.error(`[WATCHDOG] ❌ Failed to restart ${name}:`, e.message);
    return false;
  }
}

// ─── CICLO PRINCIPAL ───
async function enforceDoctrine() {
  try {
    // ═══════════════════════════════════════════════════════════════
    // 1. DOCTRINAL ENFORCEMENT (v1 legacy)
    // ═══════════════════════════════════════════════════════════════
    const liveMax = await r.get('max_concurrent_trades:live');
    const limit = DOCTRINE.MAX_CONCURRENT_TRADES;
    if (parseInt(liveMax || '0') > limit) {
      console.log(`[WATCHDOG] 🚨 DOCTRINA VIOLADA: max_concurrent_trades:live=${liveMax} > ${limit} → Auto-revertido`);
      await r.set('max_concurrent_trades:live', String(limit));
      violations++;
      await r.incr('metrics:watchdog_violations');
    }

    const forceLev = await r.get('force_leverage_minimum');
    if (parseInt(forceLev || '0') < DOCTRINE.MAX_LEVERAGE_FLOOR) {
      console.log(`[WATCHDOG] 🚨 LEVERAGE FLOOR: force_leverage_minimum=${forceLev} < ${DOCTRINE.MAX_LEVERAGE_FLOOR} → Auto-corregido`);
      await r.set('force_leverage_minimum', String(DOCTRINE.MAX_LEVERAGE_FLOOR));
      violations++;
      await r.incr('metrics:watchdog_violations');
    }

    // ═══════════════════════════════════════════════════════════════
    // 2. LEY 9 — DISK AUTO-CLEAN
    // ═══════════════════════════════════════════════════════════════
    for (const logFile of DOCTRINE.DISK_WATCHED_LOGS) {
      try {
        const stat = fs.statSync(logFile);
        if (stat.size > DOCTRINE.DISK_AUTO_CLEAN_MAX_BYTES) {
          const mb = (stat.size / 1024 / 1024).toFixed(1);
          fs.truncateSync(logFile, 0);
          console.log(`🧹 [AUTO-CLEAN] ${path.basename(logFile)} superó ${mb}MB. Truncado a 0. [LEY 9]`);
          await r.incr('metrics:disk_auto_clean_count');
        }
      } catch (_) { /* skip */ }
    }

    // ═══════════════════════════════════════════════════════════════
    // 3. HEALTH PROBES + AUTO-RESTART (Watchdog 2.0)
    // ═══════════════════════════════════════════════════════════════
    const now = Date.now();
    const triggerHealthLog = (now - lastHealthLog > HEALTH_LOG_INTERVAL);

    // 3a. Stale heartbeat detection via Redis
    for (const [redisKey, processName] of Object.entries(HEARTBEAT_KEYS)) {
      try {
        const hb = await r.get(redisKey);
        if (hb) {
          const ageSec = (now - parseInt(hb)) / 1000;
          if (ageSec > DOCTRINE.STALE_HEARTBEAT_SEC) {
            console.log(`[WATCHDOG] ⚰️ Heartbeat STALE for ${processName} (${redisKey}): ${ageSec.toFixed(0)}s > ${DOCTRINE.STALE_HEARTBEAT_SEC}s`);
            pm2Restart(processName);
          }
        }
      } catch (_) { /* skip */ }
    }

    // 3b. PM2 process list health check
    const processes = getPM2Status();
    let restartedCount = 0;
    const allMonitored = [...DOCTRINE.CRITICAL_PROCESSES, ...DOCTRINE.SECONDARY_PROCESSES];

    for (const name of allMonitored) {
      const proc = processes[name];
      if (!proc || proc.status !== 'online') {
        console.log(`[WATCHDOG] ⚰️ ${name} NO ESTÁ ONLINE (status: ${proc?.status || 'NOT_FOUND'}) — reiniciando`);
        if (pm2Restart(name)) restartedCount++;
        continue;
      }

      // Memory watch
      if (proc.memMB > DOCTRINE.MEMORY_RESTART_MB) {
        console.log(`[WATCHDOG] 🐘 ${name} MEMORIA CRÍTICA: ${proc.memMB.toFixed(0)}MB > ${DOCTRINE.MEMORY_RESTART_MB}MB — reiniciando`);
        if (pm2Restart(name)) restartedCount++;
        continue;
      }

      if (proc.memMB > DOCTRINE.MEMORY_WARN_MB && triggerHealthLog) {
        console.log(`[WATCHDOG] ⚠️ ${name} memoria alta: ${proc.memMB.toFixed(0)}MB (umbral: ${DOCTRINE.MEMORY_WARN_MB}MB)`);
      }
    }

    if (triggerHealthLog) {
      const criticalOK = DOCTRINE.CRITICAL_PROCESSES.every(p => processes[p]?.status === 'online');
      const onlineCount = allMonitored.filter(p => processes[p]?.status === 'online').length;
      console.log(`[WATCHDOG] 📊 Health: ${onlineCount}/${allMonitored.length} online | critical: ${criticalOK ? '✅' : '❌'} | restarts: ${restartedCount} | violations: ${violations}`);
      lastHealthLog = now;
    }

    // ═══════════════════════════════════════════════════════════════
    // 4. HEARTBEAT (always at end)
    // ═══════════════════════════════════════════════════════════════
    await r.set('watchdog:heartbeat', String(now), 'EX', 60);

  } catch (e) {
    console.error('[WATCHDOG] Error en enforcement:', e.message);
  }
}

// ─── INICIO ───
setInterval(enforceDoctrine, DOCTRINE.CHECK_INTERVAL_MS);
enforceDoctrine();

console.log(`🛡️ IMMORTAL DOCTRINE SHIELD v2.0 ACTIVADO | interval: ${DOCTRINE.CHECK_INTERVAL_MS/1000}s | max_trades: ${DOCTRINE.MAX_CONCURRENT_TRADES} | lev_floor: x${DOCTRINE.MAX_LEVERAGE_FLOOR} | mem_restart: >${DOCTRINE.MEMORY_RESTART_MB}MB | heartbeats: ${Object.keys(HEARTBEAT_KEYS).length} keys | processes: ${DOCTRINE.CRITICAL_PROCESSES.length + DOCTRINE.SECONDARY_PROCESSES.length} monitored`);
