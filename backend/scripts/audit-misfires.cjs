#!/usr/bin/env node
// ═══════════════════════════════════════════════════════════════════════════
// [LEY 5][LEY 6] AUDIT-MISFIRES v1.0 — "Escáner de Balas Atascadas"
// ═══════════════════════════════════════════════════════════════════════════
// Audita el pipeline Scout → Analyst → RiskManager → Executor para detectar
// señales que pasaron TODOS los filtros cognitivos pero fallaron en la
// última milla (API de Bybit/Hyperliquid).
//
// VEREDICTO:
//   A) "Arma sana, mercado aburrido" — 0 señales pasaron al Executor
//   B) "Arma encasquillada" — X señales aprobadas pero fallaron en exchange
//
// [LEY 6] Mitigación:
//   - READ-ONLY: No escribe a Redis, no modifica open_trades, no crea orders
//   - Data Bleed: Lee ambos modos pero reporta separado
//   - Ghost Trades: No modifica SETs ni symbol locks
// ═══════════════════════════════════════════════════════════════════════════

const Redis = require('ioredis');
const fs = require('fs');
const path = require('path');

// ━━ CONFIG ━━
const REDIS_HOST = process.env.REDIS_HOST || '127.0.0.1';
const REDIS_PORT = parseInt(process.env.REDIS_PORT || '6379');
const HOURS_BACK = parseInt(process.env.AUDIT_HOURS || '6');
const LOG_LINES = parseInt(process.env.LOG_LINES || '300');

// PM2 log paths
const PM2_LOG_DIR = path.join(process.env.HOME || '/home/ubuntu', '.pm2', 'logs');
const EXECUTOR_LOG_PATTERNS = [
  'EtherAI-Executor-LIVE-out.log',
  'EtherAI-Executor-LIVE-error.log',
  'EtherAI-Executor-PAPER-out.log',
  'EtherAI-Executor-PAPER-error.log',
];

// Error keywords to scan in logs
const CRITICAL_KEYWORDS = [
  'EXECUTION ERROR', 'InsufficientFunds', 'NetworkError',
  'rejected', 'ccxt', 'MARGIN_ERROR', 'BadRequest',
  'ExchangeError', 'InvalidOrder', 'OrderNotFound',
  'RateLimitExceeded', 'AuthenticationError', 'PermissionDenied',
  'InsufficientBalance', 'NULL-SHIELD', 'Ejecución fallida',
  'Error Ejecución', 'BYBIT-SYNC', 'updateTradingStop error',
  'Emergency Rollback', 'Error poniendo SL/TP',
  'zero position', '10001', '110093',
];

// ━━ COLORS ━━
const C = {
  R: '\x1b[31m', G: '\x1b[32m', Y: '\x1b[33m', B: '\x1b[34m',
  M: '\x1b[35m', C: '\x1b[36m', W: '\x1b[37m', DIM: '\x1b[2m',
  BOLD: '\x1b[1m', RST: '\x1b[0m',
  BG_R: '\x1b[41m', BG_G: '\x1b[42m', BG_Y: '\x1b[43m',
};

function header(title) {
  const line = '═'.repeat(70);
  console.log(`\n${C.C}${C.BOLD}╔${line}╗${C.RST}`);
  console.log(`${C.C}${C.BOLD}║  ${title.padEnd(68)}║${C.RST}`);
  console.log(`${C.C}${C.BOLD}╚${line}╝${C.RST}`);
}

function section(title) {
  console.log(`\n${C.Y}${C.BOLD}━━ ${title} ━━${C.RST}`);
}

function ok(msg) { console.log(`  ${C.G}✅ ${msg}${C.RST}`); }
function warn(msg) { console.log(`  ${C.Y}⚠️  ${msg}${C.RST}`); }
function fail(msg) { console.log(`  ${C.R}❌ ${msg}${C.RST}`); }
function info(msg) { console.log(`  ${C.C}ℹ️  ${msg}${C.RST}`); }
function bullet(msg) { console.log(`  ${C.DIM}   → ${msg}${C.RST}`); }

async function main() {
  const redis = new Redis({
    host: REDIS_HOST, port: REDIS_PORT,
    maxRetriesPerRequest: 3, connectTimeout: 5000,
    lazyConnect: true,
  });

  try {
    await redis.connect();
  } catch (e) {
    fail(`No se pudo conectar a Redis (${REDIS_HOST}:${REDIS_PORT}): ${e.message}`);
    process.exit(1);
  }

  const now = Date.now();
  const cutoff = now - (HOURS_BACK * 3600000);
  let totalMisfires = 0;
  let totalApproved = 0;

  header(`🔫 AUDIT-MISFIRES v1.0 — Escáner de Balas Atascadas`);
  info(`Ventana de auditoría: últimas ${HOURS_BACK} horas`);
  info(`Timestamp: ${new Date().toISOString()}`);

  // ═══════════════════════════════════════════════════════════════
  // FASE 1: ANALYST REJECTION FUNNEL
  // ═══════════════════════════════════════════════════════════════
  section('FASE 1: EMBUDO DEL ANALISTA (Barreras Cognitivas)');

  const analystMetrics = [
    ['metrics:barrier_atr_rejected',          'ATR / Volatilidad insuficiente'],
    ['metrics:macro_trend_long_blocked',      'Macro: Long bloqueado en Bear'],
    ['metrics:macro_trend_blocked',           'Macro: Tendencia contraria'],
    ['metrics:choppiness_rejected',           'Choppiness: Mercado lateral'],
    ['metrics:barrier_sector_rejected',       'Sector: Límite alcanzado'],
    ['metrics:barrier_correlation_rejected',  'Correlación: Peers abiertos'],
    ['metrics:correlation_tsunami_blocked',   'Tsunami: Corr media > 0.65'],
    ['metrics:fee_trap_rejected',             'Fee Trap: Fees > 30% profit'],
  ];

  const analystKeys = analystMetrics.map(m => m[0]);
  const analystValues = await redis.mget(...analystKeys);
  let totalAnalystBlocks = 0;

  for (let i = 0; i < analystMetrics.length; i++) {
    const count = parseInt(analystValues[i]) || 0;
    totalAnalystBlocks += count;
    const label = analystMetrics[i][1];
    if (count > 0) {
      warn(`${label}: ${count.toLocaleString()} rechazos`);
    } else {
      ok(`${label}: 0`);
    }
  }
  info(`Total señales bloqueadas por Analyst: ${totalAnalystBlocks.toLocaleString()}`);

  // ═══════════════════════════════════════════════════════════════
  // FASE 2: RISK MANAGER REJECTION FUNNEL
  // ═══════════════════════════════════════════════════════════════
  section('FASE 2: EMBUDO DEL RISK MANAGER (Filtros Neurales + SWARM)');

  const riskMetrics = [
    ['metrics:titanium_leash_block_count',  'Titanium Leash: Máx 8 trades'],
    ['metrics:confidence_veto_count',       'Neural: Confianza < threshold'],
    ['metrics:regime_veto_count',           'Neural: Régimen no permitido'],
    ['metrics:confluence_veto_count',       'Neural: Confluencia insuficiente'],
    ['metrics:fee_intel_veto_count',        'Fee Intelligence: No viable'],

    ['metrics:vol_floor_veto_count',        'Vol Floor: ATR/price < 0.3%'],
  ];

  const riskKeys = riskMetrics.map(m => m[0]);
  const riskValues = await redis.mget(...riskKeys);
  let totalRiskBlocks = 0;

  for (let i = 0; i < riskMetrics.length; i++) {
    const count = parseInt(riskValues[i]) || 0;
    totalRiskBlocks += count;
    const label = riskMetrics[i][1];
    if (count > 0) {
      warn(`${label}: ${count.toLocaleString()} rechazos`);
    } else {
      ok(`${label}: 0`);
    }
  }
  info(`Total señales bloqueadas por RiskManager: ${totalRiskBlocks.toLocaleString()}`);

  // ═══════════════════════════════════════════════════════════════
  // FASE 3: SALA DE ESPERA (Señales aprobadas pendientes)
  // ═══════════════════════════════════════════════════════════════
  section('FASE 3: SALA DE ESPERA TÁCTICA (Pending Setups)');

  const pendingSetups = await redis.hgetall('titanium:pending_setups');
  const pendingEntries = Object.entries(pendingSetups || {});

  if (pendingEntries.length === 0) {
    ok('Sala de espera vacía — ningún setup pendiente');
  } else {
    warn(`${pendingEntries.length} setup(s) pendiente(s) en la Sala de Espera:`);
    for (const [sym, json] of pendingEntries) {
      try {
        const setup = JSON.parse(json);
        const ageMin = Math.floor((now - (setup.timestamp || 0)) / 60000);
        bullet(`${sym} | ${setup.direction} | Entry: $${setup.entry} | SL: $${setup.stopLoss} | Edad: ${ageMin}min`);
        if (ageMin > 60) {
          fail(`  ↑ STALE: Lleva ${ageMin}min sin ejecutar — posible fallo de ejecución`);
          totalMisfires++;
        }
        totalApproved++;
      } catch (_) {
        bullet(`${sym}: JSON corrupto`);
      }
    }
  }

  // ═══════════════════════════════════════════════════════════════
  // FASE 4: POSICIONES ABIERTAS (Evidencia de ejecución exitosa)
  // ═══════════════════════════════════════════════════════════════
  section('FASE 4: POSICIONES ABIERTAS (Evidencia de Ejecución)');

  for (const mode of ['live', 'paper']) {
    const openTrades = await redis.smembers(`executor:${mode}:open_trades`);
    if (openTrades.length === 0) {
      info(`${mode.toUpperCase()}: 0 posiciones abiertas`);
    } else {
      ok(`${mode.toUpperCase()}: ${openTrades.length} posiciones abiertas`);
      for (const raw of openTrades) {
        try {
          const t = JSON.parse(raw);
          const ageMin = Math.floor((now - (t.openedAt || t.createdAt || 0)) / 60000);
          bullet(`${t.symbol || '?'} | tradeId: ${t.tradeId || '?'} | Edad: ${ageMin}min`);
        } catch (_) {
          bullet(`(malformed entry)`);
        }
      }
      if (mode === 'live') totalApproved += openTrades.length;
    }
  }

  // ═══════════════════════════════════════════════════════════════
  // FASE 5: TRADES RESUELTOS RECIENTES
  // ═══════════════════════════════════════════════════════════════
  section('FASE 5: TRADES RESUELTOS (Últimas ejecuciones completadas)');

  const MODE_PREFIX = (process.env.EXECUTOR_MODE || 'LIVE').toLowerCase();
  const resolvedRaw = await redis.lrange(`journal:${MODE_PREFIX}:resolved_trades`, 0, 19);
  if (resolvedRaw.length === 0) {
    info('No hay trades resueltos en el journal');
  } else {
    ok(`${resolvedRaw.length} trades resueltos recientes encontrados:`);
    let recentCount = 0;
    for (const raw of resolvedRaw) {
      try {
        const t = JSON.parse(raw);
        const closedAgo = Math.floor((now - (t.closedAt || 0)) / 60000);
        const pnlStr = t.pnl >= 0 ? `+$${t.pnl.toFixed(2)}` : `-$${Math.abs(t.pnl).toFixed(2)}`;
        const icon = t.pnl >= 0 ? '💚' : '🔴';
        bullet(`${icon} ${t.symbol} ${t.direction} | ${pnlStr} | Razón: ${t.exitReason} | Hace ${closedAgo}min`);
        if (t.closedAt > cutoff) recentCount++;
      } catch (_) {}
    }
    if (recentCount > 0) {
      totalApproved += recentCount;
      ok(`${recentCount} trades cerrados en las últimas ${HOURS_BACK}h — el Executor SÍ ha disparado`);
    }
  }

  // ═══════════════════════════════════════════════════════════════
  // FASE 6: ESCANEO DE LOGS DEL EXECUTOR (Fallos de última milla)
  // ═══════════════════════════════════════════════════════════════
  section('FASE 6: ESCANEO DE LOGS DEL EXECUTOR (Fallos Técnicos)');

  const logErrors = [];

  for (const logFile of EXECUTOR_LOG_PATTERNS) {
    const logPath = path.join(PM2_LOG_DIR, logFile);
    if (!fs.existsSync(logPath)) {
      info(`Log no encontrado: ${logFile} (puede no existir aún)`);
      continue;
    }

    try {
      const stat = fs.statSync(logPath);
      const sizeMB = (stat.size / (1024 * 1024)).toFixed(1);
      info(`Escaneando ${logFile} (${sizeMB} MB)...`);

      // Read last N lines efficiently
      const content = fs.readFileSync(logPath, 'utf8');
      const lines = content.split('\n');
      const tail = lines.slice(-LOG_LINES);

      let fileHits = 0;
      for (const line of tail) {
        for (const kw of CRITICAL_KEYWORDS) {
          if (line.includes(kw)) {
            // Check if the line is recent enough
            const tsMatch = line.match(/\d{4}-\d{2}-\d{2}T[\d:.]+Z?/);
            let lineTs = 0;
            if (tsMatch) {
              lineTs = new Date(tsMatch[0]).getTime();
            }

            // Only count if within our audit window or no timestamp
            if (lineTs === 0 || lineTs > cutoff) {
              logErrors.push({
                file: logFile,
                keyword: kw,
                line: line.trim().substring(0, 200),
                timestamp: tsMatch ? tsMatch[0] : 'unknown',
              });
              fileHits++;
            }
            break; // One keyword match per line is enough
          }
        }
      }

      if (fileHits > 0) {
        warn(`${logFile}: ${fileHits} líneas con errores críticos`);
      } else {
        ok(`${logFile}: Limpio — 0 errores críticos en últimas ${LOG_LINES} líneas`);
      }
    } catch (e) {
      warn(`Error leyendo ${logFile}: ${e.message}`);
    }
  }

  // Dedup and summarize log errors
  if (logErrors.length > 0) {
    section('DETALLE: ERRORES CRÍTICOS EN LOGS');
    const byKeyword = {};
    for (const err of logErrors) {
      byKeyword[err.keyword] = (byKeyword[err.keyword] || 0) + 1;
    }

    for (const [kw, count] of Object.entries(byKeyword).sort((a, b) => b[1] - a[1])) {
      fail(`"${kw}" — ${count} ocurrencia(s)`);
    }

    // Show last 5 unique errors
    console.log(`\n  ${C.DIM}Últimos errores (máx 5):${C.RST}`);
    const shown = new Set();
    let showCount = 0;
    for (const err of logErrors.slice(-10)) {
      const key = err.keyword + err.line.substring(0, 80);
      if (shown.has(key)) continue;
      shown.add(key);
      bullet(`[${err.timestamp}] ${err.line.substring(0, 150)}`);
      showCount++;
      if (showCount >= 5) break;
    }

    totalMisfires += logErrors.length;
  }

  // ═══════════════════════════════════════════════════════════════
  // FASE 7: JOURNAL DE TRADES POR CLAVE (Inyecciones recientes)
  // ═══════════════════════════════════════════════════════════════
  section(`FASE 7: JOURNAL DE TRADES VIVOS (journal:${(process.env.EXECUTOR_MODE || 'LIVE').toLowerCase()}:trade:*)`);

  let journalCursor = '0';
  let journalCount = 0;
  let journalRecent = 0;
  do {
    const [next, keys] = await redis.scan(journalCursor, 'MATCH', `journal:${MODE_PREFIX}:trade:*`, 'COUNT', 100);
    journalCursor = next;
    journalCount += keys.length;
    for (const key of keys) {
      try {
        const raw = await redis.get(key);
        if (!raw) continue;
        const t = JSON.parse(raw);
        if ((t.openedAt || 0) > cutoff) journalRecent++;
      } catch (_) {}
    }
  } while (journalCursor !== '0');

  info(`Total journal entries: ${journalCount}`);
  if (journalRecent > 0) {
    ok(`${journalRecent} trades abiertos en las últimas ${HOURS_BACK}h`);
    totalApproved += journalRecent;
  } else {
    info(`0 trades abiertos en las últimas ${HOURS_BACK}h`);
  }

  // ═══════════════════════════════════════════════════════════════
  // VEREDICTO FINAL
  // ═══════════════════════════════════════════════════════════════
  header('🎯 VEREDICTO DE VERDAD ABSOLUTA');

  console.log(`\n  ${C.BOLD}Resumen del Embudo:${C.RST}`);
  console.log(`  ${C.DIM}────────────────────────────────────────${C.RST}`);
  console.log(`  ${C.C}Scout → Señales emitidas${C.RST}       ${C.DIM}(no tracked)${C.RST}`);
  console.log(`  ${C.Y}Analyst → Bloqueadas:${C.RST}          ${totalAnalystBlocks.toLocaleString()}`);
  console.log(`  ${C.Y}RiskManager → Bloqueadas:${C.RST}      ${totalRiskBlocks.toLocaleString()}`);
  console.log(`  ${C.G}Executor → Trades ejecutados:${C.RST}  ${totalApproved}`);
  console.log(`  ${C.R}Misfires (fallos técnicos):${C.RST}    ${totalMisfires}`);
  console.log(`  ${C.DIM}────────────────────────────────────────${C.RST}`);

  console.log('');

  if (totalMisfires === 0 && totalApproved === 0) {
    // VEREDICTO A: Arma sana, mercado aburrido
    console.log(`  ${C.BG_G}${C.BOLD}                                                               ${C.RST}`);
    console.log(`  ${C.BG_G}${C.BOLD}   ✅ VEREDICTO A: ARMA SANA — MERCADO ABURRIDO               ${C.RST}`);
    console.log(`  ${C.BG_G}${C.BOLD}                                                               ${C.RST}`);
    console.log('');
    console.log(`  ${C.G}El sistema NO ha disparado porque el Analyst y RiskManager${C.RST}`);
    console.log(`  ${C.G}han bloqueado el 100% de las señales LEGÍTIMAMENTE.${C.RST}`);
    console.log(`  ${C.G}El arma está limpia. El francotirador simplemente no ha${C.RST}`);
    console.log(`  ${C.G}visto una oportunidad digna de su calibre.${C.RST}`);
    console.log(`  ${C.DIM}Puedes dormir tranquilo, Comandante. 🛏️${C.RST}`);
  } else if (totalMisfires === 0 && totalApproved > 0) {
    // VEREDICTO A+: Arma en perfecto estado, ha disparado correctamente
    console.log(`  ${C.BG_G}${C.BOLD}                                                               ${C.RST}`);
    console.log(`  ${C.BG_G}${C.BOLD}   ✅ VEREDICTO A+: ARMA OPERATIVA — DISPAROS CONFIRMADOS     ${C.RST}`);
    console.log(`  ${C.BG_G}${C.BOLD}                                                               ${C.RST}`);
    console.log('');
    console.log(`  ${C.G}El sistema ha ejecutado ${totalApproved} trade(s) sin fallos técnicos.${C.RST}`);
    console.log(`  ${C.G}CERO misfires detectados. Pipeline Scout→Executor operacional.${C.RST}`);
    console.log(`  ${C.DIM}El francotirador está cazando, Comandante. 🎯${C.RST}`);
  } else {
    // VEREDICTO B: Arma encasquillada
    console.log(`  ${C.BG_R}${C.BOLD}                                                               ${C.RST}`);
    console.log(`  ${C.BG_R}${C.BOLD}   🚨 VEREDICTO B: ARMA ENCASQUILLADA — ${totalMisfires} MISFIRE(S)        ${C.RST}`);
    console.log(`  ${C.BG_R}${C.BOLD}                                                               ${C.RST}`);
    console.log('');
    console.log(`  ${C.R}${C.BOLD}ALERTA: ${totalMisfires} señal(es) pasaron TODOS los filtros${C.RST}`);
    console.log(`  ${C.R}${C.BOLD}pero FALLARON en la última milla (exchange API).${C.RST}`);
    console.log('');

    if (logErrors.length > 0) {
      const topError = Object.entries(
        logErrors.reduce((a, e) => { a[e.keyword] = (a[e.keyword] || 0) + 1; return a; }, {})
      ).sort((a, b) => b[1] - a[1])[0];
      console.log(`  ${C.R}Error predominante: "${topError[0]}" (${topError[1]}x)${C.RST}`);
    }

    console.log(`\n  ${C.Y}${C.BOLD}ACCIÓN REQUERIDA:${C.RST}`);
    console.log(`  ${C.Y}1. Revisar logs del Executor: ~/.pm2/logs/EtherAI-Executor-LIVE-*.log${C.RST}`);
    console.log(`  ${C.Y}2. Verificar API keys y balance en Bybit${C.RST}`);
    console.log(`  ${C.Y}3. Ejecutar: pm2 restart EtherAI-Executor-LIVE${C.RST}`);
  }

  console.log('');
  await redis.quit();
  process.exit(totalMisfires > 0 ? 1 : 0);
}

main().catch(e => {
  console.error(`\n${C.R}❌ Error fatal: ${e.message}${C.RST}`);
  process.exit(2);
});
