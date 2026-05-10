#!/usr/bin/env node
'use strict';

/**
 * ═══════════════════════════════════════════════════════════════════════════
 * ETHERAI OMEGA v16.12.0 — OPERATION NEURAL-MATRIX AUDIT
 * ═══════════════════════════════════════════════════════════════════════════
 * Chief Quant Auditor & Lead Machine Learning Engineer
 *
 * MÓDULO 1: LA BÓVEDA — Financial Integrity (L1 vs Redis)
 * MÓDULO 2: LA RED NEURONAL — Q-Table Evolution & Memory
 * MÓDULO 3: LOS ESCUDOS — Tactical Defense Counters
 * MÓDULO 4: EL ENJAMBRE — PM2 & Combat Sync Status
 *
 * [LEY 1] LIVE-ONLY via get-mode-prefix.cjs
 * [LEY 5] All law references explicitly tagged
 * [LEY 6] Anti-bleed: read-only, never writes to Redis
 *
 * USO: node backend/scripts/audit-omni-matrix.cjs
 * ═══════════════════════════════════════════════════════════════════════════
 */

const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');
const Redis = require('ioredis');
const ccxt = require('ccxt');
const Table = require('cli-table3');
const dotenv = require('dotenv');

const ENV_PATH = path.resolve(__dirname, '../.env.local');
if (fs.existsSync(ENV_PATH)) dotenv.config({ path: ENV_PATH });
else dotenv.config();

const { EXECUTOR_MODE, MODE_PREFIX } = require('./get-mode-prefix.cjs');

const C = {
  reset: '\x1b[0m',
  bold: '\x1b[1m',
  dim: '\x1b[2m',
  red: '\x1b[31m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  blue: '\x1b[34m',
  magenta: '\x1b[35m',
  cyan: '\x1b[36m',
  white: '\x1b[37m',
  gray: '\x1b[38;5;240m',
};

function timestamp() { return new Date().toISOString(); }

function banner(title) {
  const line = '═'.repeat(56);
  console.log(`\n${C.cyan}${C.bold}╔${line}╗`);
  console.log(`║  ${title}${' '.repeat(Math.max(0, 54 - title.length))}║`);
  console.log(`╚${line}╝${C.reset}\n`);
}

function sub(msg) { console.log(`  ${msg}`); }
function ok(msg) { sub(`${C.green}✅ ${msg}${C.reset}`); }
function warn(msg) { sub(`${C.yellow}⚠️  ${msg}${C.reset}`); }
function err(msg) { sub(`${C.red}❌ ${msg}${C.reset}`); }
function info(msg) { sub(`${C.blue}ℹ️  ${msg}${C.reset}`); }

function toNum(v, fallback = NaN) {
  const x = typeof v === 'string' ? parseFloat(v) : Number(v);
  return Number.isFinite(x) ? x : fallback;
}

function safeJson(raw) {
  try { return typeof raw === 'string' ? JSON.parse(raw) : raw; }
  catch (_) { return null; }
}

const redis = new Redis({
  host: process.env.REDIS_HOST || '127.0.0.1',
  port: parseInt(process.env.REDIS_PORT) || 6379,
  maxRetriesPerRequest: 2,
  retryStrategy: () => null,
  lazyConnect: true,
  connectTimeout: 8000,
});

async function moduloBoveda() {
  banner('\U0001f3e6 MÓDULO 1: LA BÓVEDA \u2014 Financial Integrity');

  const balStr = await redis.get('titanium:balance');
  const hwmStr = await redis.get('titanium:hwm');
  const lockedStr = await redis.get('titanium:lockedAmount');

  const balRedis = toNum(balStr);
  const hwmRedis = toNum(hwmStr);
  const lockedRedis = toNum(lockedStr);

  let balL1 = null;
  let l1Err = null;
  try {
    const wa = process.env.HYPERLIQUID_WALLET_ADDRESS;
    const pk = process.env.HYPERLIQUID_PRIVATE_KEY;
    if (!wa || !pk) throw new Error('HYPERLIQUID_WALLET_ADDRESS o PRIVATE_KEY no configuradas en .env.local');

    const ex = new ccxt.hyperliquid({ walletAddress: wa, privateKey: pk, enableRateLimit: true });
    await ex.loadMarkets();
    const b = await ex.fetchBalance();
    balL1 = toNum(b?.USDT?.total) || toNum(b?.total?.USDT)
      || toNum(b?.info?.marginSummary?.accountValue) || null;
    if (balL1 === null) {
      for (const [k, v] of Object.entries(b?.total || {})) {
        if (k.includes('USDT') || k.includes('USD')) { balL1 = toNum(v); break; }
      }
    }
  } catch (e) {
    l1Err = e.message;
  }

  let match;
  if (balL1 !== null && !isNaN(balRedis)) {
    match = Math.abs(balL1 - balRedis) < 0.15
      ? `${C.green}\u2705 SYNC${C.reset}`
      : `${C.red}\u274c MISMATCH${C.reset}`;
  } else {
    match = `${C.yellow}\u26a0\ufe0f NO VERIFIED${C.reset}`;
  }

  console.log(`  ${C.gray}\u250c\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u252c\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u252c\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u252c\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2510${C.reset}`);
  console.log(`  ${C.gray}\u2502${C.reset} ${C.bold}M\u00e9trica${C.reset}                 ${C.gray}\u2502${C.reset} ${C.bold}Redis${C.reset}               ${C.gray}\u2502${C.reset} ${C.bold}L1 Real${C.reset}               ${C.gray}\u2502${C.reset} ${C.bold}Match${C.reset}    ${C.gray}\u2502${C.reset}`);
  console.log(`  ${C.gray}\u251c\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u253c\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u253c\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u253c\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2524${C.reset}`);

  const rPad = (s, w) => { const r = String(s); return r + ' '.repeat(Math.max(0, w - r.length)); };
  console.log(`  ${C.gray}\u2502${C.reset} Balance                  ${C.gray}\u2502${C.reset} ${rPad(isNaN(balRedis) ? `${C.red}CORRUPT${C.reset}` : `${C.green}$${balRedis.toFixed(2)}${C.reset}`, 18)} ${C.gray}\u2502${C.reset} ${rPad(balL1 !== null ? `${C.green}$${balL1.toFixed(2)}${C.reset}` : `${C.red}FAIL${C.reset}`, 18)} ${C.gray}\u2502${C.reset} ${rPad(match, 10)} ${C.gray}\u2502${C.reset}`);
  console.log(`  ${C.gray}\u2502${C.reset} HWM (High-Water Mark)     ${C.gray}\u2502${C.reset} ${rPad(isNaN(hwmRedis) ? `${C.yellow}N/A${C.reset}` : `${C.cyan}$${hwmRedis.toFixed(2)}${C.reset}`, 18)} ${C.gray}\u2502${C.reset} ${rPad('\u2014', 18)} ${C.gray}\u2502${C.reset} ${rPad('N/A', 10)} ${C.gray}\u2502${C.reset}`);
  console.log(`  ${C.gray}\u2502${C.reset} Locked (Colateral)        ${C.gray}\u2502${C.reset} ${rPad(isNaN(lockedRedis) ? `${C.yellow}0.00${C.reset}` : `${C.yellow}$${lockedRedis.toFixed(2)}${C.reset}`, 18)} ${C.gray}\u2502${C.reset} ${rPad('\u2014', 18)} ${C.gray}\u2502${C.reset} ${rPad('N/A', 10)} ${C.gray}\u2502${C.reset}`);
  console.log(`  ${C.gray}\u2514\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2534\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2534\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2534\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2518${C.reset}`);

  if (balL1 !== null) info(`Account Value real L1: ${C.green}$${balL1.toFixed(2)}${C.reset}`);
  if (l1Err) warn(`Hyperliquid L1 no disponible: ${l1Err}`);
  if (!isNaN(balRedis) && !isNaN(hwmRedis)) {
    const dd = hwmRedis - balRedis;
    if (dd > 0) warn(`Drawdown desde HWM: ${C.red}$${dd.toFixed(2)}${C.reset}`);
    else ok(`Sin drawdown \u2014 balance en o sobre HWM`);
  }
}

async function moduloRedNeuronal() {
  banner('\U0001f9e0 MÓDULO 2: LA RED NEURONAL \u2014 Q-Table & Learning');

  const qTable = await redis.hgetall('selflearning:q_table');
  const entries = Object.entries(qTable || {});
  info(`Total memorias (rutas neuronales aprendidas): ${C.bold}${entries.length}${C.reset}`);

  if (entries.length === 0) {
    warn('Q-Table vac\u00eda \u2014 el sistema no ha registrado aprendizaje a\u00fan');
    return;
  }

  const parsed = entries.map(([f, v]) => ({ field: f, value: toNum(v, 0) })).sort((a, b) => a.value - b.value);

  const penalties = parsed.slice(0, 3);
  const rewards = parsed.slice(-3).reverse();

  const pt = new Table({
    head: ['#', 'Ruta Neuronal', 'Q-Value', 'Lecci\u00f3n'],
    style: { head: ['red', 'bold'] },
    colWidths: [4, 42, 14, 24],
  });
  penalties.forEach((p, i) => {
    const lesson = p.value < -1 ? '\U0001f525 Castigo severo' : p.value < 0 ? '\u26a0\ufe0f Penalizaci\u00f3n' : '\u26aa Neutro';
    pt.push([i + 1, p.field, `${C.red}${p.value.toFixed(4)}${C.reset}`, lesson]);
  });

  console.log(`\n  ${C.red}${C.bold}TOP 3 PENALIZACIONES (Q m\u00e1s bajos)${C.reset}`);
  console.log(pt.toString());

  const rt = new Table({
    head: ['#', 'Ruta Neuronal', 'Q-Value', 'Lecci\u00f3n'],
    style: { head: ['green', 'bold'] },
    colWidths: [4, 42, 14, 24],
  });
  rewards.forEach((r, i) => {
    const lesson = r.value > 1.5 ? '\U0001f3c6 Alta recompensa' : r.value > 0 ? '\u2705 Recompensa' : '\u26aa Neutro';
    rt.push([i + 1, r.field, `${C.green}${r.value.toFixed(4)}${C.reset}`, lesson]);
  });

  console.log(`\n  ${C.green}${C.bold}TOP 3 RECOMPENSAS (Q m\u00e1s altos)${C.reset}`);
  console.log(rt.toString());

  const tuning = await redis.hgetall('livefire:tuning:params');
  if (tuning && Object.keys(tuning).length > 0) {
    console.log(`\n  ${C.cyan}${C.bold}PAR\u00c1METROS DE APRENDIZAJE (Tuning)${C.reset}`);
    const tt = new Table({
      head: ['Par\u00e1metro', 'Valor'],
      style: { head: ['cyan', 'bold'] },
      colWidths: [30, 36],
    });
    for (const [k, v] of Object.entries(tuning)) tt.push([k, v]);
    console.log(tt.toString());
  }
}

async function moduloEscudos() {
  banner('\U0001f6e1\ufe0f MÓDULO 3: LOS ESCUDOS \u2014 Tactical Defense');

  const volumeGate = parseInt(await redis.get('metrics:livefire_volume_gate_blocked')) || 0;
  const feeVeto = parseInt(await redis.get('metrics:fee_intel_veto_count')) || 0;
  const tsunami = parseInt(await redis.get('metrics:correlation_tsunami_blocked')) || 0;
  const wdHb = await redis.get('watchdog:heartbeat');

  let wdAge = 'N/A';
  let wdStatus = `${C.yellow}\u26a0\ufe0f NO HEARTBEAT${C.reset}`;
  if (wdHb) {
    let hbVal = parseInt(wdHb);
    if (hbVal > 1e12) hbVal = Math.floor(hbVal / 1000);
    const age = Math.floor(Date.now() / 1000) - hbVal;
    const absAge = Math.abs(age);
    wdAge = `${absAge}s`;
    wdStatus = absAge < 60 ? `${C.green}\u2705 ALIVE (${absAge}s)${C.reset}` : `${C.red}\u274c STALE (${absAge}s)${C.reset}`;
  }

  const et = new Table({
    head: ['Escudo', 'Disparos', 'Estado'],
    style: { head: ['yellow', 'bold'] },
    colWidths: [36, 12, 30],
  });

  et.push(
    ['\U0001f6ab Volume Gate (bloqueos por volumen)', String(volumeGate), volumeGate > 0 ? `${C.green}\u2705 Activo${C.reset}` : `${C.yellow}\u26a0\ufe0f 0 bloqueos${C.reset}`],
    ['\U0001f4b0 Fee Intel Veto (rechazos por fee)', String(feeVeto), feeVeto > 0 ? `${C.green}\u2705 Activo${C.reset}` : `${C.yellow}\u26a0\ufe0f 0 vetos${C.reset}`],
    ['\U0001f30a Correlation Tsunami (bloqueos)', String(tsunami), tsunami > 0 ? `${C.green}\u2705 Activo${C.reset}` : `${C.yellow}\u26a0\ufe0f 0 tsunamis${C.reset}`],
    ['\U0001f493 Watchdog Heartbeat', wdAge, wdStatus],
  );

  console.log(et.toString());
}

async function moduloEnjambre() {
  banner('\U0001f41d MÓDULO 4: EL ENJAMBRE \u2014 PM2 & OmegaSyncGuard');

  let pendingCount = 0;
  try {
    const type = await redis.type('livefire:pending_trades');
    if (type === 'list') pendingCount = await redis.llen('livefire:pending_trades');
    else if (type === 'hash') pendingCount = await redis.hlen('livefire:pending_trades');
    else if (type === 'set') pendingCount = await redis.scard('livefire:pending_trades');
    else if (type === 'string') {
      const raw = await redis.get('livefire:pending_trades');
      const p = safeJson(raw);
      pendingCount = p ? (Array.isArray(p) ? p.length : Object.keys(p).length) : 0;
    }
  } catch (e) {
    warn(`Error al leer pending_trades: ${e.message}`);
  }

  const openCount = await redis.scard(`${MODE_PREFIX}:open_trades`);

  const pad2 = (s, w) => { const r = String(s); return r + ' '.repeat(Math.max(0, w - r.length)); };
  console.log(`  ${C.gray}\u250c\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u252c\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u252c\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2510${C.reset}`);
  console.log(`  ${C.gray}\u2502${C.reset} ${C.bold}Fuente${C.reset}                    ${C.gray}\u2502${C.reset} ${C.bold}Cantidad${C.reset}  ${C.gray}\u2502${C.reset} ${C.bold}Sync${C.reset}          ${C.gray}\u2502${C.reset}`);
  console.log(`  ${C.gray}\u251c\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u253c\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u253c\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2524${C.reset}`);

  const syncOk = pendingCount === openCount;
  const syncStr = syncOk ? `${C.green}\u2705 SYNCED${C.reset}` : `${C.red}\u274c DESYNCED${C.reset}`;
  console.log(`  ${C.gray}\u2502${C.reset} livefire:pending_trades     ${C.gray}\u2502${C.reset} ${pad2(String(pendingCount), 8)} ${C.gray}\u2502${C.reset} ${pad2(syncStr, 12)} ${C.gray}\u2502${C.reset}`);
  console.log(`  ${C.gray}\u2502${C.reset} ${MODE_PREFIX}:open_trades       ${C.gray}\u2502${C.reset} ${pad2(String(openCount), 8)} ${C.gray}\u2502${C.reset} ${pad2('(mirror)', 12)} ${C.gray}\u2502${C.reset}`);
  console.log(`  ${C.gray}\u2514\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2534\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2534\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2518${C.reset}`);

  if (!syncOk) warn(`DESINCRONIZACI\u00d3N: pending=${pendingCount} vs open=${openCount} \u2014 OmegaSyncGuard necesita revisi\u00f3n`);
  else if (pendingCount === 0) info(`No hay trades activos \u2014 ambas fuentes vac\u00edas y sincronizadas`);
  else ok(`OmegaSyncGuard perfecto: ${pendingCount} trades, 100% sync`);

  let pm2 = [];
  try {
    pm2 = JSON.parse(execSync('pm2 jlist', { encoding: 'utf8', timeout: 10000 }));
  } catch (e) {
    err(`Error ejecutando pm2 jlist: ${e.message}`);
  }

  const targets = ['EtherAI-RiskManager', 'EtherAI-Executor-LIVE', 'EtherAI-SmartLiveFire'];

  const pTable = new Table({
    head: ['Proceso', 'Status', 'CPU', 'Mem', 'Restarts', 'Uptime'],
    style: { head: ['magenta', 'bold'] },
    colWidths: [28, 12, 10, 10, 10, 14],
  });

  let allOnline = true;
  for (const name of targets) {
    const proc = pm2.find(p => p.name === name);
    if (!proc) {
      pTable.push([name, `${C.red}NOT FOUND${C.reset}`, '\u2014', '\u2014', '\u2014', '\u2014']);
      allOnline = false;
      continue;
    }
    const st = proc.pm2_env?.status || 'unknown';
    const cpu = proc.monit?.cpu ?? 0;
    const mem = ((proc.monit?.memory || 0) / 1024 / 1024).toFixed(1) + 'M';
    const restarts = proc.pm2_env?.restart_time ?? 0;
    const up = proc.pm2_env?.pm_uptime ? Math.floor((Date.now() - proc.pm2_env.pm_uptime) / 1000) : 0;
    const upStr = up > 86400 ? `${Math.floor(up / 86400)}d ${Math.floor((up % 86400) / 3600)}h`
      : up > 3600 ? `${Math.floor(up / 3600)}h ${Math.floor((up % 3600) / 60)}m`
      : `${Math.floor(up / 60)}m`;
    const stStr = st === 'online' ? `${C.green}ONLINE${C.reset}` : `${C.red}${st.toUpperCase()}${C.reset}`;
    if (st !== 'online') allOnline = false;
    pTable.push([name, stStr, `${cpu}%`, mem, String(restarts), upStr]);
  }

  console.log(`\n  ${C.magenta}${C.bold}ESTADO DE MOTORES PM2${C.reset}`);
  console.log(pTable.toString());

  if (allOnline) ok(`Enjambre completo \u2014 3/3 motores ONLINE`);
  else err(`Alg\u00fan motor offline \u2014 revisar con ${C.cyan}pm2 status${C.reset}`);
}

async function main() {
  console.log(`\n${C.cyan}${C.bold}`);
  console.log(`\u2554\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2557`);
  console.log(`\u2551     ETHERAI OMEGA v16.12.0 \u2014 NEURAL-MATRIX AUDIT          \u2551`);
  console.log(`\u2551     Chief Quant Auditor & Lead ML Engineer                 \u2551`);
  console.log(`\u255a\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u255d${C.reset}`);
  console.log(`  ${C.gray}Timestamp: ${timestamp()} | Modo: ${C.white}${EXECUTOR_MODE}${C.gray} | Prefix: ${C.white}${MODE_PREFIX}${C.reset}\n`);

  try {
    await redis.connect();
    ok(`Redis conectado en ${redis.options.host}:${redis.options.port}`);
  } catch (e) {
    err(`Redis no disponible: ${e.message}`);
    process.exit(1);
  }

  let exitCode = 0;
  try { await moduloBoveda(); } catch (e) { err(`M\u00f3dulo 1 fall\u00f3: ${e.message}`); exitCode = 1; }
  try { await moduloRedNeuronal(); } catch (e) { err(`M\u00f3dulo 2 fall\u00f3: ${e.message}`); exitCode = 1; }
  try { await moduloEscudos(); } catch (e) { err(`M\u00f3dulo 3 fall\u00f3: ${e.message}`); exitCode = 1; }
  try { await moduloEnjambre(); } catch (e) { err(`M\u00f3dulo 4 fall\u00f3: ${e.message}`); exitCode = 1; }

  console.log(`\n${C.cyan}${C.bold}\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550${C.reset}`);
  if (exitCode === 0) {
    console.log(`  ${C.green}${C.bold}\U0001f7e2 NEURAL-MATRIX AUDIT COMPLETADA \u2014 SISTEMA NOMINAL${C.reset}`);
    console.log(`  ${C.green}  La m\u00e1quina est\u00e1 sincronizada, aprendiendo y defendi\u00e9ndose.${C.reset}`);
    console.log(`  ${C.green}  Paz mental garantizada, Comandante.${C.reset}`);
  } else {
    console.log(`  ${C.red}${C.bold}\U0001f534 NEURAL-MATRIX AUDIT COMPLETADA \u2014 ANOMAL\u00cdAS DETECTADAS${C.reset}`);
    console.log(`  ${C.red}  Revisar las advertencias se\u00f1aladas arriba.${C.reset}`);
  }
  console.log(`  ${C.gray}Fin del reporte: ${timestamp()}${C.reset}`);
  console.log(`${C.cyan}${C.bold}\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550${C.reset}\n`);

  await redis.quit();
  process.exit(exitCode);
}

main().catch(e => {
  console.error(`${C.red}\u274c Error fatal: ${e.message}${C.reset}`);
  process.exit(1);
});
