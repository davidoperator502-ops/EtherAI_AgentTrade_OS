#!/usr/bin/env node
/**
 * ═══════════════════════════════════════════════════════════════════════════
 * ETHERAI SCALING READINESS SCANNER v1.0 — OPERATION POWDER-KEG
 * ═══════════════════════════════════════════════════════════════════════════
 * [LEY 1] LIVE-ONLY: reads only executor:live:* keys — no PAPER mode
 * [LEY 2] Never inject N/A prices — all numeric fields validated
 * [LEY 5] Every block references compliance laws
 * [LEY 6] ZERO write commands — strictly READ-ONLY audit
 * [LEY 7] Passes self-update protocol — read-only introspection
 *
 * PROPÓSITO:   Evaluar si el sistema necesita escalar trades concurrentes,
 *              apalancamiento y capital por trade.
 * EJECUTAR:    node backend/scripts/audit-scaling-readiness.cjs
 * ═══════════════════════════════════════════════════════════════════════════
 */
const Redis = require('ioredis');
const ccxt = require('ccxt');
const Table = require('cli-table3');
const { execSync } = require('child_process');
const path = require('path');
const fs = require('fs');
const dotenv = require('dotenv');

const ENV_PATH = path.resolve(__dirname, '..', '.env.local');
if (fs.existsSync(ENV_PATH)) {
  dotenv.config({ path: ENV_PATH });
} else {
  dotenv.config();
}

const SCRIPT_TAG = 'POWDER-KEG';
const C = {
  reset: '\x1b[0m', bright: '\x1b[1m', dim: '\x1b[2m',
  red: '\x1b[31m', green: '\x1b[32m', yellow: '\x1b[33m',
  blue: '\x1b[34m', magenta: '\x1b[35m', cyan: '\x1b[36m',
  white: '\x1b[37m', bgRed: '\x1b[41m', bgGreen: '\x1b[42m',
  bgYellow: '\x1b[43m',
};
const SEP = '═'.repeat(62);
const SUB = '─'.repeat(58);

function log(msg) {
  console.log(`[${new Date().toISOString()}] [${SCRIPT_TAG}] ${msg}`);
}

function safeJson(raw) {
  try { return JSON.parse(raw); } catch (_) { return null; }
}

function fmt(val, dec = 2, fallback = 'N/A') {
  const n = typeof val === 'number' && Number.isFinite(val) ? val : NaN;
  return Number.isFinite(n) ? n.toFixed(dec) : fallback;
}

function fmtDollar(val, dec = 2) {
  const n = typeof val === 'number' && Number.isFinite(val) ? val : 0;
  return (n >= 0 ? '+' : '') + n.toFixed(dec);
}

function pctColor(val) {
  if (val >= 60) return C.green;
  if (val >= 40) return C.yellow;
  return C.red;
}

function verdictWinrate(val) {
  if (val >= 60) return `${C.green}${C.bright}APEX${C.reset}`;
  if (val >= 40) return `${C.yellow}${C.bright}WARN${C.reset}`;
  return `${C.red}${C.bright}DANGER${C.reset}`;
}

function verdictLossStreak(val) {
  if (val < 4) return `${C.green}${C.bright}SAFE${C.reset}`;
  if (val <= 6) return `${C.yellow}${C.bright}WARN${C.reset}`;
  return `${C.red}${C.bright}DANGER${C.reset}`;
}

function verdictMissed(val) {
  if (val > 5) return `${C.red}${C.bright}ESCALAR YA${C.reset}`;
  if (val >= 1) return `${C.yellow}${C.bright}CAPACIDAD LÍMITE${C.reset}`;
  return `${C.green}${C.bright}HOLGADO${C.reset}`;
}

function verdictFillRate(val) {
  if (val >= 70) return `${C.green}${C.bright}APEX${C.reset}`;
  if (val >= 40) return `${C.yellow}${C.bright}WARN${C.reset}`;
  return `${C.red}${C.bright}AJUSTAR${C.reset}`;
}

function verdictUtilization(val) {
  if (val >= 90) return `${C.red}${C.bright}FULL${C.reset}`;
  if (val >= 60) return `${C.yellow}${C.bright}LÍMITE${C.reset}`;
  return `${C.green}${C.bright}HOLGADO${C.reset}`;
}

function verdictExposure(val) {
  if (val > 50) return `${C.red}${C.bright}SOBRE-EXP${C.reset}`;
  if (val > 30) return `${C.yellow}${C.bright}WARN${C.reset}`;
  return `${C.green}${C.bright}OK${C.reset}`;
}

async function createRedis() {
  const r = new Redis({
    host: process.env.REDIS_HOST || '127.0.0.1',
    port: parseInt(process.env.REDIS_PORT || '6379', 10),
    password: process.env.REDIS_PASSWORD || undefined,
    maxRetriesPerRequest: 2,
    retryStrategy: () => null,
    lazyConnect: true,
  });
  await r.connect();
  return r;
}

async function createHyperliquid() {
  const walletAddress = process.env.HYPERLIQUID_WALLET_ADDRESS;
  const privateKey = process.env.HYPERLIQUID_PRIVATE_KEY;
  if (!walletAddress || !privateKey) return null;
  const ex = new ccxt.hyperliquid({
    walletAddress,
    privateKey,
    enableRateLimit: true,
  });
  await ex.loadMarkets();
  return ex;
}

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// PILLAR 1: RENTABILIDAD PURA
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
async function pillar1_Profitability(redis) {
  log('PILLAR 1: Escaneando rentabilidad...');
  const result = { winRate: 0, totalPnl: 0, avgPnl: 0, maxLossStreak: 0,
    profitFactor: 0, totalTrades: 0, wins: 0, losses: 0,
    freeMargin: 0, totalEquity: 0, hlConnected: false, hlError: null };

  try {
    const raw = await redis.lrange('livefire:history', 0, 49);
    const trades = raw.map(safeJson).filter(Boolean);
    result.totalTrades = trades.length;

    let wins = 0, losses = 0;
    let sumWinPnl = 0, sumLossPnl = 0;
    let totalPnl = 0;
    let currentStreak = 0, maxStreak = 0;

    for (const t of trades) {
      const pnl = parseFloat(t.pnl) || 0;
      totalPnl += pnl;
      if (pnl > 0) {
        wins++;
        sumWinPnl += pnl;
        currentStreak = 0;
      } else {
        losses++;
        sumLossPnl += Math.abs(pnl);
        currentStreak++;
        if (currentStreak > maxStreak) maxStreak = currentStreak;
      }
    }

    result.wins = wins;
    result.losses = losses;
    result.totalPnl = totalPnl;
    result.avgPnl = trades.length > 0 ? totalPnl / trades.length : 0;
    result.winRate = trades.length > 0 ? (wins / trades.length) * 100 : 0;
    result.maxLossStreak = maxStreak;
    result.profitFactor = sumLossPnl > 0 ? sumWinPnl / sumLossPnl : sumWinPnl > 0 ? 999 : 0;
  } catch (e) {
    log(`PILLAR 1 error (history): ${e.message}`);
  }

  // Hyperliquid free margin
  try {
    const ex = await createHyperliquid();
    if (ex) {
      const bal = await ex.fetchBalance();
      result.freeMargin = parseFloat(bal.free?.USDC || bal.free?.USDT || 0) || 0;
      result.totalEquity = parseFloat(bal.total?.USDC || bal.total?.USDT || 0) || 0;
      result.hlConnected = true;
      if (typeof ex.close === 'function') await ex.close();
    } else {
      result.hlError = 'Credenciales faltantes en .env.local';
    }
  } catch (e) {
    result.hlConnected = false;
    result.hlError = e.message.slice(0, 120);
    log(`PILLAR 1 error (HL balance): ${e.message}`);
  }

  return result;
}

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// PILLAR 2: COSTO DE OPORTUNIDAD
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
async function pillar2_OpportunityCost(redis) {
  log('PILLAR 2: Escaneando oportunidades perdidas...');
  const result = {
    capacityBlocks: 0,
    sectorRejected: 0,
    atrRejected: 0,
    corrRejected: 0,
    volumeGateBlocks: 0,
    maxConcurrent: 4,
    pm2LogHits: 0,
    pm2LogError: null,
  };

  // Redis barrier counters
  try {
    const [
      sectorRaw, atrRaw, corrRaw, volumeRaw, maxConfRaw
    ] = await Promise.all([
      redis.get('metrics:barrier_sector_rejected').catch(() => null),
      redis.get('metrics:barrier_atr_rejected').catch(() => null),
      redis.get('metrics:barrier_correlation_rejected').catch(() => null),
      redis.get('metrics:livefire_volume_gate_blocked').catch(() => null),
      redis.get('max_concurrent_trades:live').catch(() => null),
    ]);
    result.sectorRejected = parseInt(sectorRaw) || 0;
    result.atrRejected = parseInt(atrRaw) || 0;
    result.corrRejected = parseInt(corrRaw) || 0;
    result.volumeGateBlocks = parseInt(volumeRaw) || 0;
    result.maxConcurrent = parseInt(maxConfRaw) || 4;
  } catch (e) {
    log(`PILLAR 2 error (Redis barriers): ${e.message}`);
  }

  // PM2 logs for capacity blocks
  const pm2Targets = [
    { name: 'EtherAI-RiskManager', pattern: 'capacity|max_concurrent|límite|sector|barrier' },
    { name: 'EtherAI-SmartLiveFire', pattern: 'MAX_TRADES|MAX_CONF|capacity' },
  ];

  for (const target of pm2Targets) {
    try {
      const out = execSync(
        `pm2 logs ${target.name} --lines 2000 --nostream 2>/dev/null | grep -ciE "${target.pattern}"`,
        { encoding: 'utf8', timeout: 15000 }
      );
      const count = parseInt(out.trim()) || 0;
      result.pm2LogHits += count;
    } catch (e) {
      if (!result.pm2LogError) result.pm2LogError = e.message.includes('timed out') ? 'timeout' : e.message.slice(0, 80);
    }
  }

  result.capacityBlocks = result.sectorRejected + result.atrRejected +
    result.corrRejected + result.volumeGateBlocks + result.pm2LogHits;

  return result;
}

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// PILLAR 3: GHOST SNIPER EFFICIENCY
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
async function pillar3_GhostSniper(redis) {
  log('PILLAR 3: Escaneando eficiencia del Ghost Sniper...');
  const result = {
    attempts: 0, fills: 0, rejections: 0, fallbacks: 0,
    aborts: 0, skips: 0, savedFeesUsd: 0,
    fillRate: 0, abortRate: 0, total: 0,
    qFills: 0, qRejections: 0, qAborts: 0, qSkips: 0,
  };

  try {
    const keys = [
      'metrics:ghost_maker_attempts', 'metrics:ghost_maker_fills',
      'metrics:ghost_maker_rejections', 'metrics:ghost_smart_fallbacks',
      'metrics:ghost_aborts', 'metrics:ghost_maker_skips',
      'metrics:ghost_saved_fees_usd',
      'metrics:ghost_q_fill', 'metrics:ghost_q_rejection',
      'metrics:ghost_q_abort', 'metrics:ghost_q_skip_maker',
    ];
    const vals = await redis.mget(...keys).catch(() => keys.map(() => null));

    result.attempts = parseInt(vals[0]) || 0;
    result.fills = parseInt(vals[1]) || 0;
    result.rejections = parseInt(vals[2]) || 0;
    result.fallbacks = parseInt(vals[3]) || 0;
    result.aborts = parseInt(vals[4]) || 0;
    result.skips = parseInt(vals[5]) || 0;
    result.savedFeesUsd = parseFloat(vals[6]) || 0;
    result.qFills = parseInt(vals[7]) || 0;
    result.qRejections = parseInt(vals[8]) || 0;
    result.qAborts = parseInt(vals[9]) || 0;
    result.qSkips = parseInt(vals[10]) || 0;

    const total = result.fills + result.rejections + result.fallbacks +
      result.aborts + result.skips;
    result.total = total;
    result.fillRate = total > 0 ? (result.fills / total) * 100 : 0;
    result.abortRate = total > 0 ? (result.aborts / total) * 100 : 0;
  } catch (e) {
    log(`PILLAR 3 error: ${e.message}`);
  }

  return result;
}

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// PILLAR 4: EXPOSICIÓN ACTUAL
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
async function pillar4_Exposure(redis) {
  log('PILLAR 4: Escaneando exposición actual...');
  const result = {
    openTrades: 0, maxConcurrent: 4, utilizationPct: 0,
    balance: 0, lockedAmount: 0, hwm: 0,
    pendingTrades: 0, openTradeSymbols: [],
    capUsage: '0/0',
  };

  try {
    const [openCount, maxRaw, balRaw, lockedRaw, hwmRaw, pendingRaw] = await Promise.all([
      redis.scard('executor:live:open_trades').catch(() => 0),
      redis.get('max_concurrent_trades:live').catch(() => null),
      redis.get('titanium:balance').catch(() => null),
      redis.get('titanium:lockedAmount').catch(() => null),
      redis.get('titanium:hwm').catch(() => null),
      redis.lrange('livefire:pending_trades', 0, -1).catch(() => []),
    ]);

    result.openTrades = parseInt(openCount) || 0;
    result.maxConcurrent = parseInt(maxRaw) || 4;
    result.balance = parseFloat(balRaw) || 0;
    result.lockedAmount = parseFloat(lockedRaw) || 0;
    result.hwm = parseFloat(hwmRaw) || 0;

    result.utilizationPct = result.maxConcurrent > 0
      ? (result.openTrades / result.maxConcurrent) * 100 : 0;
    result.capUsage = `${result.openTrades}/${result.maxConcurrent}`;
    result.pendingTrades = pendingRaw.length;

    // Read open trade members for symbol details
    try {
      const members = await redis.smembers('executor:live:open_trades').catch(() => []);
      result.openTradeSymbols = members.map(m => {
        if (typeof m === 'string') {
          const parsed = safeJson(m);
          return parsed?.symbol || m;
        }
        return String(m);
      });
    } catch (_) {}
  } catch (e) {
    log(`PILLAR 4 error: ${e.message}`);
  }

  return result;
}

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// MAIN
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
async function main() {
  console.log(`\n  ${C.cyan}${C.bright}╔${SEP}╗${C.reset}`);
  console.log(`  ${C.cyan}${C.bright}║  ETHERAI SCALING READINESS SCANNER v1.0        ║${C.reset}`);
  console.log(`  ${C.cyan}${C.bright}║  OPERATION POWDER-KEG — READ-ONLY CRO AUDIT     ║${C.reset}`);
  console.log(`  ${C.cyan}${C.bright}╚${SEP}╝${C.reset}`);
  console.log(`  ${C.dim}[LEY 1][LEY 2][LEY 5][LEY 6][LEY 7] ZERO WRITE COMMANDS${C.reset}\n`);

  let redis = null;
  let exitCode = 0;

  try {
    redis = await createRedis();
    await redis.ping();
    log(`${C.green}Redis conectado${C.reset}`);

    // ━━━━ EXECUTE ALL 4 PILLARS ━━━━
    const [p1, p2, p3, p4] = await Promise.all([
      pillar1_Profitability(redis),
      pillar2_OpportunityCost(redis),
      pillar3_GhostSniper(redis),
      pillar4_Exposure(redis),
    ]);

    // ━━━━ BUILD SUMMARY TABLE ━━━━
    console.log(`\n  ${C.cyan}${C.bright}┌${SUB}┐${C.reset}`);
    console.log(`  ${C.cyan}${C.bright}│  RESUMEN DE ESCALABILIDAD                      │${C.reset}`);
    console.log(`  ${C.cyan}${C.bright}└${SUB}┘${C.reset}\n`);

    const mainTable = new Table({
      head: [
        `${C.bright}MÉTRICA${C.reset}`,
        `${C.bright}VALOR${C.reset}`,
        `${C.bright}VEREDICTO${C.reset}`,
      ],
      style: { head: [], border: [ 'cyan' ] },
      colWidths: [42, 22, 24],
    });

    const wrStr = `${pctColor(p1.winRate)}${fmt(p1.winRate, 1)}%${C.reset}`;
    const pnlStr = `${p1.totalPnl >= 0 ? C.green : C.red}${fmtDollar(p1.totalPnl, 2)}${C.reset}`;
    const streakStr = `${C.yellow}${p1.maxLossStreak}${C.reset}`;
    const marginStr = p1.hlConnected
      ? `${C.green}$${fmt(p1.freeMargin, 2)}${C.reset}`
      : `${C.red}${p1.hlError || 'NO_CONNECT'}${C.reset}`;
    const missedStr = `${p2.capacityBlocks >= 5 ? C.red : p2.capacityBlocks >= 1 ? C.yellow : C.green}${p2.capacityBlocks}${C.reset}`;
    const capStr = `${p4.utilizationPct >= 90 ? C.red : p4.utilizationPct >= 60 ? C.yellow : C.green}${p4.capUsage}${C.reset}`;
    const fillStr = `${pctColor(p3.fillRate)}${fmt(p3.fillRate, 1)}%${C.reset}`;
    const abortStr = `${p3.abortRate >= 30 ? C.red : p3.abortRate >= 15 ? C.yellow : C.green}${fmt(p3.abortRate, 1)}%${C.reset}`;
    const exposureStr = `${p4.balance > 0 && p4.lockedAmount > 0
      ? ((p4.lockedAmount / p4.balance) * 100 >= 50 ? C.red : (p4.lockedAmount / p4.balance) * 100 >= 30 ? C.yellow : C.green)
      : C.dim}${p4.balance > 0 ? fmt((p4.lockedAmount / p4.balance) * 100, 1) : 'N/A'}%${C.reset}`;

    mainTable.push(
      ['Win Rate (histórico)', wrStr, verdictWinrate(p1.winRate)],
      ['PnL Neto (últimos 50 trades)', pnlStr, p1.totalPnl >= 0 ? `${C.green}${C.bright}POSITIVO${C.reset}` : `${C.red}${C.bright}NEGATIVO${C.reset}`],
      ['Racha Máx de Pérdidas', streakStr, verdictLossStreak(p1.maxLossStreak)],
      ['Profit Factor', `${p1.profitFactor >= 999 ? '∞' : fmt(p1.profitFactor, 2)}`, p1.profitFactor >= 1.5 ? `${C.green}${C.bright}SÓLIDO${C.reset}` : p1.profitFactor >= 1 ? `${C.yellow}${C.bright}MARGINAL${C.reset}` : `${C.red}${C.bright}DÉBIL${C.reset}`],
      ['Margen Libre (Hyperliquid)', marginStr, p1.freeMargin > 0 ? `${C.green}${C.bright}LIQUIDEZ${C.reset}` : `${C.red}${C.bright}NO DATA${C.reset}`],
      ['Oportunidades Perdidas (24h)', missedStr, verdictMissed(p2.capacityBlocks)],
      ['Capacidad Utilizada (Open/Max)', capStr, verdictUtilization(p4.utilizationPct)],
      ['Ghost Sniper Fill Rate', fillStr, verdictFillRate(p3.fillRate)],
      ['Ghost Sniper Abort Rate', abortStr, p3.abortRate >= 30 ? `${C.red}${C.bright}AJUSTAR${C.reset}` : p3.abortRate >= 15 ? `${C.yellow}${C.bright}WARN${C.reset}` : `${C.green}${C.bright}OK${C.reset}`],
      ['Portfolio en Riesgo', exposureStr, verdictExposure(p4.balance > 0 ? (p4.lockedAmount / p4.balance) * 100 : 0)],
      ['Total Equity (Hyperliquid)', p1.hlConnected ? `${C.green}$${fmt(p1.totalEquity, 2)}${C.reset}` : `${C.dim}N/A${C.reset}`, p1.totalEquity > 0 ? `${C.green}${C.bright}CAPITAL${C.reset}` : `${C.dim}NO DATA${C.reset}`],
    );

    console.log(mainTable.toString());

    // ━━━━ PILLAR DETAILS ━━━━
    // Pillar 1 details
    console.log(`\n  ${C.cyan}${C.bright}┌${SUB}┐${C.reset}`);
    console.log(`  ${C.cyan}${C.bright}│  PILLAR 1: RENTABILIDAD PURA                      │${C.reset}`);
    console.log(`  ${C.cyan}${C.bright}└${SUB}┘${C.reset}`);
    console.log(`  ${C.dim}Trades analizados:${C.reset} ${p1.totalTrades} (últimos 50 de livefire:history)`);
    console.log(`  ${C.dim}Wins/Losses:${C.reset} ${C.green}${p1.wins}${C.reset}/${C.red}${p1.losses}${C.reset}`);
    console.log(`  ${C.dim}Win Rate:${C.reset} ${pctColor(p1.winRate)}${fmt(p1.winRate, 1)}%${C.reset}`);
    console.log(`  ${C.dim}PnL Neto:${C.reset} ${p1.totalPnl >= 0 ? C.green : C.red}$${fmtDollar(p1.totalPnl, 2)}${C.reset}`);
    console.log(`  ${C.dim}PnL Promedio:${C.reset} ${p1.avgPnl >= 0 ? C.green : C.red}$${fmt(p1.avgPnl, 4)}${C.reset}`);
    console.log(`  ${C.dim}Profit Factor:${C.reset} ${p1.profitFactor >= 999 ? '∞' : fmt(p1.profitFactor, 3)}`);
    console.log(`  ${C.dim}Racha Máx Pérdidas:${C.reset} ${p1.maxLossStreak}`);
    console.log(`  ${C.dim}Margen Libre (HL):${C.reset} $${fmt(p1.freeMargin, 2)}`);
    console.log(`  ${C.dim}Equity Total (HL):${C.reset} $${fmt(p1.totalEquity, 2)}`);

    // Pillar 2 details
    console.log(`\n  ${C.cyan}${C.bright}┌${SUB}┐${C.reset}`);
    console.log(`  ${C.cyan}${C.bright}│  PILLAR 2: COSTO DE OPORTUNIDAD                   │${C.reset}`);
    console.log(`  ${C.cyan}${C.bright}└${SUB}┘${C.reset}`);
    console.log(`  ${C.dim}Capacity blocks (sector):${C.reset} ${p2.sectorRejected}`);
    console.log(`  ${C.dim}Capacity blocks (ATR):${C.reset} ${p2.atrRejected}`);
    console.log(`  ${C.dim}Capacity blocks (corr):${C.reset} ${p2.corrRejected}`);
    console.log(`  ${C.dim}Volume gate blocks:${C.reset} ${p2.volumeGateBlocks}`);
    console.log(`  ${C.dim}PM2 log hits (capacity):${C.reset} ${p2.pm2LogHits}`);
    console.log(`  ${C.dim}Total oportunidades perdidas:${C.reset} ${p2.capacityBlocks >= 5 ? C.red : p2.capacityBlocks >= 1 ? C.yellow : C.green}${p2.capacityBlocks}${C.reset}`);
    console.log(`  ${C.dim}Límite actual max_concurrent_trades:${C.reset} ${p2.maxConcurrent}`);

    // Pillar 3 details
    console.log(`\n  ${C.cyan}${C.bright}┌${SUB}┐${C.reset}`);
    console.log(`  ${C.cyan}${C.bright}│  PILLAR 3: GHOST SNIPER EFFICIENCY                 │${C.reset}`);
    console.log(`  ${C.cyan}${C.bright}└${SUB}┘${C.reset}`);
    console.log(`  ${C.dim}Attempts:${C.reset} ${p3.attempts}`);
    console.log(`  ${C.dim}Fills:${C.reset} ${p3.fills}`);
    console.log(`  ${C.dim}Rejections:${C.reset} ${p3.rejections}`);
    console.log(`  ${C.dim}Fallbacks:${C.reset} ${p3.fallbacks}`);
    console.log(`  ${C.dim}Aborts:${C.reset} ${p3.aborts}`);
    console.log(`  ${C.dim}Skips:${C.reset} ${p3.skips}`);
    console.log(`  ${C.dim}Fill Rate:${C.reset} ${pctColor(p3.fillRate)}${fmt(p3.fillRate, 1)}%${C.reset}`);
    console.log(`  ${C.dim}Abort Rate:${C.reset} ${p3.abortRate >= 30 ? C.red : p3.abortRate >= 15 ? C.yellow : C.green}${fmt(p3.abortRate, 1)}%${C.reset}`);
    console.log(`  ${C.dim}Saved Fees (USD):${C.reset} $${fmt(p3.savedFeesUsd, 2)}`);
    console.log(`  ${C.dim}Q-Learning fills/skip/abort:${C.reset} ${p3.qFills}/${p3.qSkips}/${p3.qAborts}`);

    // Pillar 4 details
    console.log(`\n  ${C.cyan}${C.bright}┌${SUB}┐${C.reset}`);
    console.log(`  ${C.cyan}${C.bright}│  PILLAR 4: EXPOSICIÓN ACTUAL                       │${C.reset}`);
    console.log(`  ${C.cyan}${C.bright}└${SUB}┘${C.reset}`);
    console.log(`  ${C.dim}Trades abiertos:${C.reset} ${p4.openTrades}`);
    console.log(`  ${C.dim}Max concurrent:${C.reset} ${p4.maxConcurrent}`);
    console.log(`  ${C.dim}Utilización:${C.reset} ${p4.utilizationPct >= 90 ? C.red : p4.utilizationPct >= 60 ? C.yellow : C.green}${fmt(p4.utilizationPct, 0)}%${C.reset}`);
    console.log(`  ${C.dim}Trades pendientes (livefire):${C.reset} ${p4.pendingTrades}`);
    console.log(`  ${C.dim}Capital (titanium:balance):${C.reset} $${fmt(p4.balance, 2)}`);
    console.log(`  ${C.dim}Locked (titanium:lockedAmount):${C.reset} $${fmt(p4.lockedAmount, 2)}`);
    console.log(`  ${C.dim}HWM:${C.reset} $${fmt(p4.hwm, 2)}`);
    if (p4.openTradeSymbols.length > 0) {
      console.log(`  ${C.dim}Símbolos activos:${C.reset} ${p4.openTradeSymbols.join(', ')}`);
    }

    // ━━━━ FINAL VERDICT ━━━━
    console.log(`\n  ${C.cyan}${C.bright}╔${SEP}╗${C.reset}`);
    console.log(`  ${C.cyan}${C.bright}║  VEREDICTO DE ESCALABILIDAD                      ║${C.reset}`);
    console.log(`  ${C.cyan}${C.bright}╚${SEP}╝${C.reset}\n`);

    const shouldScaleCapacity = p2.capacityBlocks > 5 || p4.utilizationPct >= 90;
    const shouldScaleLeverage = p1.freeMargin > 1000 && p1.winRate > 50 && p1.maxLossStreak < 4;
    const shouldFixGhost = p3.fillRate < 40 && p3.attempts > 10;

    if (shouldScaleCapacity) {
      console.log(`  ${C.green}${C.bright}✅ ESCALAR CAPACIDAD:${C.reset} ${C.green}El sistema está pidiendo más slots.${C.reset}`);
      console.log(`  ${C.dim}   → ${p2.capacityBlocks} oportunidades perdidas, ${p4.capUsage} de capacidad usada.${C.reset}`);
    } else {
      console.log(`  ${C.yellow}${C.bright}⏸️  CAPACIDAD:${C.reset} ${C.yellow}El límite actual parece suficiente.${C.reset}`);
      console.log(`  ${C.dim}   → ${p2.capacityBlocks} oportunidades perdidas, ${p4.capUsage} de capacidad usada.${C.reset}`);
    }

    if (shouldScaleLeverage) {
      console.log(`  ${C.green}${C.bright}✅ ESCALAR LEVERAGE:${C.reset} ${C.green}Margen libre y win rate lo soportan.${C.reset}`);
      console.log(`  ${C.dim}   → Margen libre: $${fmt(p1.freeMargin, 2)}, Win Rate: ${fmt(p1.winRate, 1)}%${C.reset}`);
    } else {
      console.log(`  ${C.yellow}${C.bright}⏸️  LEVERAGE:${C.reset} ${C.yellow}Consolidar antes de escalar apalancamiento.${C.reset}`);
      console.log(`  ${C.dim}   → Margen libre: $${fmt(p1.freeMargin, 2)}, Win Rate: ${fmt(p1.winRate, 1)}%${C.reset}`);
    }

    if (shouldFixGhost) {
      console.log(`  ${C.red}${C.bright}🔧 GHOST SNIPER:${C.reset} ${C.red}Fill Rate bajo (${fmt(p3.fillRate, 1)}%) — requiere ajuste.${C.reset}`);
    } else {
      console.log(`  ${C.green}${C.bright}✅ GHOST SNIPER:${C.reset} ${C.green}Rendimiento aceptable (fill rate: ${fmt(p3.fillRate, 1)}%).${C.reset}`);
    }

    console.log(`\n  ${C.bright}┌────────────────────────────────────────────────────────────────────────┐${C.reset}`);
    console.log(`  ${C.bright}│  RECOMENDACIÓN FINAL:${C.reset} ${shouldScaleCapacity && shouldScaleLeverage
      ? `${C.green}${C.bright}ABRIR VÁLVULAS — Escalar capacidad y leverage${C.reset}`
      : shouldScaleCapacity
        ? `${C.yellow}${C.bright}ESCALAR CAPACIDAD — Mantener leverage actual${C.reset}`
        : `${C.cyan}${C.bright}MANTENER — El sistema opera dentro de parámetros seguros${C.reset}`
    }`);
    console.log(`  ${C.bright}└────────────────────────────────────────────────────────────────────────┘${C.reset}\n`);

  } catch (e) {
    console.error(`\n  ${C.bgRed}${C.bright} ERROR CRÍTICO ${C.reset} ${e.message}`);
    console.error(`  ${C.dim}${e.stack || ''}${C.reset}`);
    exitCode = 1;
  } finally {
    if (redis && redis.status === 'ready') {
      try { await redis.quit(); } catch (_) {}
    }
    process.exit(exitCode);
  }
}

main();
