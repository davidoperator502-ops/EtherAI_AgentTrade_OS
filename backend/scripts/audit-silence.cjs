#!/usr/bin/env node
/**
 * audit-silence.js — v15.3 OPERATION SILENCE-BREAKER
 *
 * Función:    Auditoría de inactividad nocturna.
 *             Determina si el sistema está congelado o simplemente
 *             siendo selectivo con los filtros inmunológicos.
 *
 * [LEY 5] — Todo diagnóstico referencia qué ley inmemorial cumple.
 * [LEY 6] — READ-ONLY: jamás escribe en posiciones, trades ni señales.
 *
 * Uso:
 *   node backend/scripts/audit-silence.js
 *   node backend/scripts/audit-silence.js --hours 12
 *   node backend/scripts/audit-silence.js --json        (output RAW JSON)
 *
 * Autor:     EtherAI Chief Data Scientist & QA Auditor
 */

'use strict';

const Redis = require('ioredis');
const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// CONFIG
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

const HOURS = parseInt(process.argv.find(a => a.startsWith('--hours='))?.split('=')[1]) ||
             parseInt(process.argv[process.argv.indexOf('--hours') + 1]) || 10;
const OUTPUT_JSON = process.argv.includes('--json');
const MS_WINDOW = HOURS * 60 * 60 * 1000;
const CUTOFF = Date.now() - MS_WINDOW;
const CUTOFF_STR = new Date(CUTOFF).toISOString();

const REDIS_HOST = process.env.REDIS_HOST || '127.0.0.1';
const REDIS_PORT = parseInt(process.env.REDIS_PORT) || 6379;

// Mapeo de claves metrics:* a nombre humano
const METRICS_MAP = {
  'metrics:barrier_atr_rejected':      { label: 'ATR_FUERA_TOP50',       emoji: '📉', desc: 'Volatilidad insuficiente (ATR fuera del Top 50%)' },
  'metrics:macro_trend_blocked':       { label: 'MACRO_TREND_BLOCK',     emoji: '🌍', desc: 'Filtro macro: BTC bearish o EMA200 bloquea Long' },
  'metrics:choppiness_rejected':       { label: 'CHOPPY_MARKET',         emoji: '🔀', desc: 'Mercado lateral (directionalRatio < 0.3)' },
  'metrics:barrier_sector_rejected':   { label: 'SECTOR_LIMIT',          emoji: '🚧', desc: 'Límite de 2 trades por sector alcanzado' },
  'metrics:barrier_correlation_rejected': { label: 'CORRELATION_TSUNAMI', emoji: '🌊', desc: 'Tsunami de correlación (>0.65), todo bloqueado' },
  'metrics:correlation_tsunami_blocked':  { label: 'TSUNAMI_KILL_SWITCH', emoji: '☠️', desc: 'Kill-switch por correlación activado' },
  'metrics:fee_trap_rejected':         { label: 'FEE_TRAP_ANALYST',      emoji: '🪤', desc: 'Fee Trap: comisión > 30% del profit esperado' },
  'metrics:confidence_veto_count':     { label: 'CONFIDENCE_VETO',       emoji: '🎯', desc: 'Confianza compuesta < umbral dinámico (68% base)' },
  'metrics:regime_veto_count':         { label: 'REGIME_VETO',           emoji: '🚫', desc: 'Régimen no permitido (VOLATILE, CRASH)' },
  'metrics:confluence_veto_count':     { label: 'CONFLUENCE_VETO',       emoji: '🔬', desc: 'Señales SMC < 1 (sin confluencia)' },
  'metrics:fee_intel_veto_count':      { label: 'FEE_INTEL_VETO',        emoji: '🪤', desc: 'Fee Intelligence: comisión round-trip inviable' },
  'metrics:vol_floor_veto_count':      { label: 'VOL_FLOOR_VETO',        emoji: '📊', desc: 'ATR < 0.3% del precio (volatility floor)' },
  'metrics:titanium_leash_block_count': { label: 'TITANIUM_LEASH',       emoji: '🛡️', desc: 'Titanium Leash: máx 8 concurrentes' },
};

// Static heartbeat keys we always check (some may not exist — that's OK)
const HEARTBEAT_KEYS_STATIC = [
  { key: 'riskmanager:heartbeat',   name: 'RiskManager',    emoji: '🧠', ttl: 120 },
  { key: 'watchdog:heartbeat',      name: 'Watchdog',       emoji: '🐺', ttl: 60 },
  { key: 'selflearning:heartbeat',  name: 'SelfLearning',   emoji: '🧬', ttl: 60 },
  { key: 'institutional:heartbeat', name: 'Institutional',  emoji: '🏛️', ttl: 60 },
  { key: 'heartbeat:operator',      name: 'Operator',       emoji: '🎛️', ttl: 60 },
  { key: 'heartbeat:oracle-daemon', name: 'OracleDaemon',   emoji: '🔮', ttl: 60 },
  { key: 'predictor:heartbeat',     name: 'Predictor',      emoji: '📡', ttl: 60 },
];

// FOCUS PROCESSES for log scanning (most relevant to silence audit)
const FOCUS_LOG_PATTERNS = [
  'Analyst', 'RiskManager', 'Scout', 'Executor', 'Watchdog',
  'Sentinel', 'SelfLearning',
];

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// UTILITY
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

function shortTs(ts) {
  if (!ts) return '—';
  const d = new Date(ts);
  return d.toISOString().replace('T', ' ').substring(0, 19) + ' UTC';
}

function fmtTime(ms) {
  if (ms < 1000) return `${ms.toFixed(0)}ms`;
  if (ms < 60000) return `${(ms / 1000).toFixed(1)}s`;
  const mins = Math.floor(ms / 60000);
  const secs = Math.floor((ms % 60000) / 1000);
  return `${mins}m ${secs}s`;
}

function ageStr(ts) {
  if (!ts) return 'SIN LATIDO';
  const age = Date.now() - ts;
  if (age < 10000) return `HACE ${(age / 1000).toFixed(0)}s ✅`;
  if (age < 60000) return `HACE ${(age / 1000).toFixed(0)}s ⚠️`;
  return `HACE ${fmtTime(age)} 🔴`;
}

function bar(len, max, ch = '█') {
  if (!max) return '';
  const w = Math.round((len / max) * 30);
  return ch.repeat(Math.max(1, Math.min(w, 30)));
}

function borderLine(title) {
  const w = 66;
  const t = title ? ` ${title} ` : '';
  const side = Math.max(0, Math.floor((w - t.length) / 2));
  return `┌${'─'.repeat(side)}${t}${'─'.repeat(w - side - t.length)}┐`;
}

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// REDIS CONNECTION
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

async function connectRedis() {
  const r = new Redis({ host: REDIS_HOST, port: REDIS_PORT, retryStrategy: () => null, lazyConnect: true });
  try {
    await r.connect();
    return r;
  } catch (e) {
    console.error(`❌ No se pudo conectar a Redis ${REDIS_HOST}:${REDIS_PORT} — ${e.message}`);
    process.exit(1);
  }
}

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// 1. HEALTH CHECK — Heartbeat freshness
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

async function checkHeartbeats(redis) {
  // Also dynamically discover any extra *heartbeat* keys in Redis
  let dynamicKeys = [];
  try {
    const allHb = await redis.keys('*heartbeat*');
    for (const k of allHb) {
      // Skip :json suffixed keys (contain detailed status, not heartbeats)
      if (k.endsWith(':json') || k.endsWith(':status')) continue;
      if (k.endsWith(':capital_status') || k.includes(':final')) continue;
      if (!HEARTBEAT_KEYS_STATIC.some(s => s.key === k)) {
        const ttl = await redis.ttl(k);
        dynamicKeys.push({ key: k, name: k.replace(':heartbeat', '').replace('heartbeat:', ''), emoji: '💓', ttl: ttl > 0 ? ttl : 60 });
      }
    }
  } catch (_) {}

  const allKeys = [...HEARTBEAT_KEYS_STATIC, ...dynamicKeys];
  const results = [];
  for (const hb of allKeys) {
    try {
      const raw = await redis.get(hb.key);
      let ts = raw ? parseInt(raw) : null;
      // If parseInt fails, try extracting timestamp from JSON
      if (raw && isNaN(ts)) {
        try { const j = JSON.parse(raw); ts = j.timestamp || j.ts || null; } catch (_) { ts = null; }
      }
      results.push({ ...hb, ts, alive: ts && (Date.now() - ts) < hb.ttl * 1000 * 2 });
    } catch (e) {
      results.push({ ...hb, ts: null, alive: false, error: e.message });
    }
  }
  return results;
}

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// 2. FUNNEL AUDIT — metrics:* counters
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

async function auditFunnel(redis) {
  const entries = [];
  for (const [key, meta] of Object.entries(METRICS_MAP)) {
    try {
      const val = await redis.get(key);
      const count = val ? parseInt(val) : 0;
      if (count > 0) {
        entries.push({ key, count, ...meta });
      }
    } catch (_) { /* skip */ }
  }
  entries.sort((a, b) => b.count - a.count);
  return entries;
}

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// 3. NEAR-MISS — analyst:analysis Redis Stream
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

async function findNearMiss(redis) {
  try {
    // Try to get stream length
    const len = await redis.xlen('analyst:analysis');
    if (!len || len === 0) return null;

    // Read last 3000 entries from the stream
    const entries = await redis.xrevrange('analyst:analysis', '+', '-', 'COUNT', 3000);
    if (!entries || entries.length === 0) return null;

    let bestMiss = null;
    let bestConfidence = 0;
    let nearMissCount = 0;
    const reasonBreakdown = {};   // { reason: count }
    const hourlyCount = {};       // { 'HH': count }

    for (const [id, fields] of entries) {
      // Stream ID format: timestamp-seq
      const entryTs = parseInt(id.split('-')[0]);
      if (entryTs < CUTOFF) continue; // skip old entries

      const fieldsObj = {};
      for (let i = 0; i < fields.length; i += 2) {
        fieldsObj[fields[i]] = fields[i + 1];
      }
      if (!fieldsObj.result) continue;

      try {
        const result = JSON.parse(fieldsObj.result);
        nearMissCount++;

        // Tally rejection reasons
        if (result.rejectionReason) {
          reasonBreakdown[result.rejectionReason] = (reasonBreakdown[result.rejectionReason] || 0) + 1;
        } else if (result.confirmed === false) {
          reasonBreakdown['CONFIANZA_INSUFICIENTE'] = (reasonBreakdown['CONFIANZA_INSUFICIENTE'] || 0) + 1;
        } else if (result.confirmed === true) {
          reasonBreakdown['CONFIRMADA'] = (reasonBreakdown['CONFIRMADA'] || 0) + 1;
        }

        // Hourly tally
        const hour = new Date(result.timestamp || entryTs).getUTCHours().toString().padStart(2, '0');
        hourlyCount[hour] = (hourlyCount[hour] || 0) + 1;

        // Calculate effective confidence
        let conf = 0;
        if (result.confidenceScore && result.confidenceScore > 0) {
          conf = result.confidenceScore * 100;
        } else if (result.confidence > 0) {
          conf = result.confidence * 100;
        } else if (result.analysis?.hotScore) {
          conf = result.analysis.hotScore;
        }

        // Determine if rejected and why
        let isRejected = false;
        let effectiveReason = result.rejectionReason || null;

        if (result.confirmed === false) {
          isRejected = true;
          // If no explicit rejectionReason, it was killed by analyst's dynamic threshold
          if (!effectiveReason) {
            effectiveReason = `CONFIANZA_INSUFICIENTE (confianza ${conf.toFixed(0)}% < umbral dinámico)`;
          }
        } else if (result.rejectionReason) {
          // confirmed: true but has rejectionReason (edge case: Fee Trap after analysis)
          isRejected = true;
        }

        // Only track signals that actually had a chance (passed barriers)
        // ATR/Macro/Chop/Correlation rejections have confidenceScore=0 — skip those
        if (isRejected && conf > bestConfidence && conf > 0) {
          bestConfidence = conf;
          bestMiss = {
            streamId: id,
            timestamp: result.timestamp || entryTs,
            symbol: result.symbol,
            direction: result.direction || (result.analysis?.hotScore >= 50 ? 'buy' : 'sell'),
            confidence: conf,
            hotScore: result.analysis?.hotScore || result.hotScore || 0,
            rejectionReason: effectiveReason,
            price: result.price || result.analysis?.price || 0,
            processingTimeMs: result.processingTimeMs,
            regime: result.regime,
            choppinessData: result.choppinessData || null,
          };
        }
      } catch (_) { /* skip malformed */ }
    }

    return { nearMissEntry: bestMiss, totalEvaluated: nearMissCount, streamLength: len, reasonBreakdown, hourlyCount };

  } catch (e) {
    return { error: e.message, nearMissEntry: null, totalEvaluated: 0, streamLength: 0 };
  }
}

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// 4. LOG SCANNER — PM2 log files for contextual enrichment
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

function findLogFiles() {
  // Try PM2 jlist first (Frankfurt server)
  try {
    const raw = execSync('pm2 jlist 2>/dev/null', { timeout: 5000, encoding: 'utf8' });
    const processes = JSON.parse(raw);
    const files = [];
    for (const p of processes) {
      const name = p.name || '';
      if (!FOCUS_LOG_PATTERNS.some(f => name.includes(f))) continue;
      const outPath = p.pm2_env?.pm_out_log_path;
      if (outPath) {
        try {
          if (fs.statSync(outPath).size > 0) files.push(outPath);
        } catch (_) {}
      }
    }
    if (files.length > 0) return files;
  } catch (_) { /* pm2 not available */ }

  // Fallback: try common paths directly (local dev)
  const home = process.env.HOME || '/home/ubuntu';
  const fallbacks = FOCUS_LOG_PATTERNS.flatMap(p => [
    path.join(home, '.pm2', 'logs', `EtherAI-${p}-out.log`),
  ]);
  return fallbacks.filter(f => {
    try { return fs.statSync(f).size > 0; } catch (_) { return false; }
  });
}

function scanLogs(logFiles, timeCutoff) {
  const patterns = {
    feeTrap:         /FEE.TRAP|FEE.INTEL|feeTrap|fee_intel/i,
    atrRejected:     /ATR.*insuficiente|ATR_FUERA_TOP50|ATR_INVALIDO|VOL.FLOOR|VOLATILITY_TOO_LOW/i,
    macroBlocked:    /MACRO.*BLOCKED|MACRO_CRASH|MACRO_BEARISH|macroTrendGate|macro.*bear/i,
    choppiness:      /CHOP.*MARKET|CHOPPINESS|Mercado lateral|directionalRatio/i,
    correlation:     /CORRELACIÓN|TSUNAMI|CORRELATION|correlation/i,
    confidenceVeto:  /CONFIDENCE.*BLOQUEADO|confidence.*threshold|GATE.*Confidence/i,
    regimeVeto:      /Regime.*no.*permitido|REGIME_VETO/i,

    sectorLimit:     /SECTOR.*ALCANZADO|sector.*limit|sector_rejected/i,
    titaniumLeash:   /TITANIUM.*LEASH|titanium_leash/i,
    signalReceived:  /Analizando:|📊 Analizando:|scout.*hot|HOT.*target/i,
    confirmed:       /GATE PASS|aprobado|✅.*aprobado|EXECUTING|executing/i,
    heartbeat:       /heartbeat|KEEP.ALIVE/i,
  };

  const counts = {};
  for (const k of Object.keys(patterns)) counts[k] = 0;

  const cutoffMs = timeCutoff || (Date.now() - MS_WINDOW);
  let totalLines = 0;
  let nearMissLines = [];

  for (const logFile of logFiles) {
    try {
      const stat = fs.statSync(logFile);
      // Read last 500KB efficiently
      const readSize = Math.min(stat.size, 500 * 1024);
      const fd = fs.openSync(logFile, 'r');
      const buf = Buffer.alloc(readSize);
      fs.readSync(fd, buf, 0, readSize, Math.max(0, stat.size - readSize));
      fs.closeSync(fd);

      const lines = buf.toString('utf8').split('\n').filter(l => l.trim());
      totalLines += lines.length;

      for (const line of lines) {
        // Extract timestamp from log line
        const tsMatch = line.match(/(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})/);
        if (tsMatch) {
          const lineTs = new Date(tsMatch[1] + 'Z').getTime();
          if (lineTs < cutoffMs) continue;
        }

        for (const [key, re] of Object.entries(patterns)) {
          if (re.test(line)) {
            counts[key]++;
            break; // count each line once
          }
        }

        // Capture near-miss candidates: rejection lines with confidence/score values
        const isRejectLine = /rechazado|RECHAZADO|BLOQUEADO|REJECTED|VETO|FEE.TRAP|FEE.INTEL/i.test(line);
        if (isRejectLine) {
          const symMatch = line.match(/[A-Z]{2,8}USDT/);
          const confMatch = line.match(/Confidence\s+(\d+\.?\d*)/i) || line.match(/confianza.*?(\d+\.?\d*)/i);
          const scoreMatch = line.match(/score:\s*(\d+\.?\d*)/i) || line.match(/hotScore.*?(\d+)/i);
          if (symMatch && (confMatch || scoreMatch)) {
            nearMissLines.push({
              line: line.substring(0, 200),
              symbol: symMatch[0],
              confidence: confMatch ? parseFloat(confMatch[1]) : (scoreMatch ? parseFloat(scoreMatch[1]) : 0),
              logFile: path.basename(logFile),
            });
          }
        }
      }
    } catch (_) { /* skip unreadable */ }
  }

  // Sort near-miss lines by confidence descending, take top 3
  nearMissLines.sort((a, b) => b.confidence - a.confidence);

  return { counts, totalLines, nearMissLines: nearMissLines.slice(0, 5), logFilesFound: logFiles.map(f => path.basename(f)) };
}

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// 5. REGIME/PRICE CONTEXT
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

async function getContext(redis) {
  const ctx = {};
  try {
    ctx.regime = await redis.get('analyst:current_regime');
    if (ctx.regime) {
      try { ctx.regime = JSON.parse(ctx.regime); } catch (_) { /* keep string */ }
    }
  } catch (_) {}
  try { ctx.btcPrice = await redis.get('macro:btc_price'); } catch (_) {}
  try { ctx.btcEma200 = await redis.get('macro:btc_ema200'); } catch (_) {}
  try { ctx.openTrades = await redis.scard('open_trades'); } catch (_) {}
  try { ctx.titaniumBalance = await redis.get('titanium:balance'); } catch (_) {}
  try { ctx.defcon = await redis.get('defcon'); } catch (_) {}
  try { ctx.tsunamiActive = await redis.get('correlation:tsunami:active'); } catch (_) {}
  return ctx;
}

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// 6. NARRATIVE GENERATOR
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

function generateNarrative(heartbeats, funnel, nearMiss, logScan, ctx) {
  const parts = [];

  // Health status
  const aliveCount = heartbeats.filter(h => h.alive).length;
  const totalHB = heartbeats.length;
  const systemAlive = aliveCount >= 2;

  // Funnel analysis
  const totalRejected = funnel.reduce((s, e) => s + e.count, 0);
  const top3 = funnel.slice(0, 3);

  // Total evaluations from analyst stream
  const evalCount = nearMiss?.totalEvaluated || logScan?.counts?.signalReceived || 0;

  // Near miss details
  const nm = nearMiss?.nearMissEntry;

  // Narrative building
  const lines = [];

  // Intro
  if (systemAlive) {
    lines.push(`🟢 SISTEMA VIVO Y ALERTA — No hay congelamiento.`);
  } else {
    lines.push(`🔴 SISTEMA CONGELADO — Solo ${aliveCount}/${totalHB} procesos responden.`);
  }

  if (evalCount > 0) {
    const topSymbol = nm?.symbol?.replace('USDT', '') || 'los mercados';
    lines.push(`Evalué a ${topSymbol} ${evalCount} veces en las últimas ${HOURS} horas.`);
  }

  // Top funnel
  if (top3.length > 0) {
    const reasons = top3.map((e, i) => {
      const pct = totalRejected > 0 ? ((e.count / totalRejected) * 100).toFixed(0) : 0;
      return `${e.label} (${pct}% de todos los rechazos)`;
    });
    lines.push(`El embudo de rechazos: ${reasons.join(', ')}.`);
  }

  // Near miss narrative
  if (nm) {
    const dirMap = { buy: 'LONG', sell: 'SHORT', long: 'LONG', short: 'SHORT' };
    const dir = dirMap[nm.direction?.toLowerCase()] || nm.direction || '—';
    const symbol = nm.symbol?.replace('USDT', '') || '—';
    const time = shortTs(nm.timestamp);
    const conf = nm.confidence?.toFixed(0) || '?';

    // Map rejection reason to human language
    let reasonStr = '';
    const reason = nm.rejectionReason || '';
    if (reason.includes('CONFIANZA_INSUFICIENTE')) {
      reasonStr = `su confianza del ${conf}% no alcanzó mi umbral dinámico (régimen ${nm.regime || 'actual'})`;
    } else if (reason.includes('ATR')) reasonStr = 'el ATR no alcanzaba el Top 50% de volatilidad';
    else if (reason.includes('MACRO')) reasonStr = 'el filtro Macro (BTC/EMA200) bloqueó la operación';
    else if (reason.includes('CHOP')) reasonStr = 'el mercado estaba lateral (Choppiness)';
    else if (reason.includes('FEE')) reasonStr = 'la comisión se comía más del 30% del profit esperado (Fee Trap)';
    else if (reason.includes('CONFIDENCE')) reasonStr = `la confianza del ${conf}% no alcanzó el umbral del ${funnel.find(e => e.key === 'metrics:confidence_veto_count')?.count || 68}%`;
    else if (reason.includes('CORRELATION') || reason.includes('TSUNAMI')) reasonStr = 'el Tsunami de Correlación (>0.65) bloqueó todo el sistema';
    else if (reason.includes('SECTOR')) reasonStr = 'el límite de 2 trades por sector ya estaba alcanzado';

    else if (reason.includes('REGIME')) reasonStr = `el régimen ${nm.regime || 'desconocido'} no está en la whitelist`;
    else if (reason.includes('VOL')) reasonStr = 'la volatilidad ATR era < 0.3% del precio';
    else reasonStr = `el filtro "${reason}" lo detuvo`;

    const hotScore = nm.hotScore ? `HotScore: ${nm.hotScore.toFixed(0)}` : '';

    lines.push(`A las ${time.split(' ')[1]} casi disparo un ${dir} en ${symbol}, la confianza llegó al ${conf}% (${hotScore}), pero ${reasonStr}.`);
  } else {
    lines.push('No se encontró ningún "casi disparo" significativo en la ventana analizada — el mercado estuvo completamente plano para nuestros filtros.');
  }

  // System context
  if (ctx.regime) {
    const regimeStr = typeof ctx.regime === 'object' ? ctx.regime.regime || ctx.regime.currentRegime : ctx.regime;
    if (regimeStr) lines.push(`El régimen de mercado era: ${regimeStr}.`);
  }
  if (ctx.openTrades !== undefined) {
    lines.push(`Posiciones abiertas: ${ctx.openTrades}.`);
  }
  if (ctx.tsunamiActive === 'true' || ctx.tsunamiActive === '1') {
    lines.push(`🌊 CORRELATION TSUNAMI ACTIVO — trading bloqueado por alta correlación.`);
  }
  // Hour with most activity
  if (nearMiss?.hourlyCount) {
    const entries = Object.entries(nearMiss.hourlyCount);
    const peak = entries.reduce((a, b) => a[1] > b[1] ? a : b);
    lines.push(`Pico de actividad a las ${peak[0]}:00 UTC con ${peak[1]} señales evaluadas.`);
  }

  // Closing verdict
  if (systemAlive && evalCount > 0) {
    lines.push(`Tu francotirador está vivo, alerta, y simplemente esperando a que el mercado le ponga la presa perfecta en la mira.`);
  } else if (systemAlive && evalCount === 0) {
    lines.push(`El sistema está vivo pero el Scout no encontró candidatos — posiblemente todos los activos están en cooldown o el mercado está completamente quieto.`);
  }

  return lines.join('\n');
}

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// REPORT RENDERER
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

function renderReport(health, funnel, nearMiss, logScan, ctx) {
  const now = new Date().toISOString().replace('T', ' ').substring(0, 19) + ' UTC';
  const startTime = new Date(CUTOFF).toISOString().replace('T', ' ').substring(0, 19) + ' UTC';

  const lines = [];
  const W = 68;

  lines.push('');
  lines.push(`╔${'═'.repeat(W)}╗`);
  lines.push(`║${' '.repeat(W)}║`);
  let title = 'ETHERAGENT v15.3 — SILENCE BREAKER AUDIT';
  let pad = Math.floor((W - title.length) / 2);
  lines.push(`║${' '.repeat(pad)}${title}${' '.repeat(W - pad - title.length)}║`);
  title = 'Diagnóstico de Inactividad Nocturna';
  pad = Math.floor((W - title.length) / 2);
  lines.push(`║${' '.repeat(pad)}${title}${' '.repeat(W - pad - title.length)}║`);
  lines.push(`║${' '.repeat(W)}║`);
  lines.push(`╚${'═'.repeat(W)}╝`);
  lines.push('');

  // ── Period ──
  lines.push(`  Período:  Últimas ${HOURS} horas (${startTime} → ${now.split(' ')[1]})`);
  lines.push('');

  // ── 1. HEALTH CHECK ──
  lines.push(`  ${borderLine(' SISTEMA VIVO ')}`);
  lines.push(`  │ ${'Proceso'.padEnd(18)} ${'Latido'.padEnd(22)} ${'Estado'}`);
  lines.push(`  │ ${'─'.repeat(56)}`);
  const aliveCount = health.filter(h => h.alive).length;
  const totalHB = health.length;
  for (const h of health) {
    const status = h.alive ? '🟢 VIVO' : '🔴 MUERTO';
    const tsStr = h.ts ? shortTs(h.ts) : '—';
    const age = h.ts ? ageStr(h.ts) : '—';
    lines.push(`  │ ${(h.emoji + ' ' + h.name).padEnd(18)} ${tsStr.padEnd(22)} ${status}`);
  }
  lines.push(`  │`);
  lines.push(`  │ 🩺 Procesos vivos: ${aliveCount}/${health.length}`);
  if (ctx.regime) {
    const r = typeof ctx.regime === 'object' ? (ctx.regime.regime || ctx.regime.currentRegime || JSON.stringify(ctx.regime)) : ctx.regime;
    lines.push(`  │ 📊 Régimen actual: ${r}`);
  }
  if (ctx.btcPrice) {
    const ema = ctx.btcEma200 ? ` | EMA200: $${parseFloat(ctx.btcEma200).toLocaleString()}` : '';
    lines.push(`  │ ₿ BTC: $${parseFloat(ctx.btcPrice).toLocaleString('en-US', { minimumFractionDigits: 0 })}${ema}`);
  }
  if (ctx.defcon) lines.push(`  │ 🚨 DEFCON: ${ctx.defcon}`);
  if (ctx.tsunamiActive === 'true' || ctx.tsunamiActive === '1') lines.push(`  │ 🌊 TSUNAMI ACTIVO — Correlación > 0.65`);
  lines.push(`  └${'─'.repeat(58)}┘`);
  lines.push('');

  // ── 2. FUNNEL AUDIT ──
  lines.push(`  ${borderLine(' EMBUDO DE RECHAZOS ')}`);
  if (funnel.length === 0) {
    lines.push(`  │ 📭 No hay contadores de rechazo en Redis.`);
    lines.push(`  │    (posiblemente el sistema usa otro conjunto de métricas)`);
  } else {
    const maxCount = funnel[0]?.count || 1;
    lines.push(`  │ Total de eventos registrados: ${funnel.reduce((s, e) => s + e.count, 0).toLocaleString()}`);
    lines.push(`  │`);
    for (let i = 0; i < Math.min(funnel.length, 8); i++) {
      const e = funnel[i];
      const pct = ((e.count / funnel.reduce((s, f) => s + f.count, 0)) * 100).toFixed(1);
      const rank = i === 0 ? '🏆' : i === 1 ? '🥈' : i === 2 ? '🥉' : '  ';
      const b = bar(e.count, maxCount);
      lines.push(`  │ ${rank} ${(e.label + ' ' + e.desc).padEnd(48)} ${b}`);
      lines.push(`  │    ${e.count.toLocaleString().padStart(8)} rechazos (${pct}%)`);
    }
  }
  lines.push(`  └${'─'.repeat(58)}┘`);
  lines.push('');

  // ── 2.5 STREAM BREAKDOWN (last 10 hours) ──
  if (nearMiss?.reasonBreakdown && Object.keys(nearMiss.reasonBreakdown).length > 0) {
    lines.push(`  ${borderLine(' FLUJO DE SEÑALES (10h) ')}`);
    const total = nearMiss.totalEvaluated;
    const reasons = Object.entries(nearMiss.reasonBreakdown).sort((a, b) => b[1] - a[1]);
    const maxR = reasons[0][1];
    for (const [reason, count] of reasons) {
      const pct = ((count / total) * 100).toFixed(1);
      const b = bar(count, maxR);
      const shortReason = reason.length > 28 ? reason.substring(0, 26) + '…' : reason;
      lines.push(`  │ ${shortReason.padEnd(30)} ${String(count).padStart(5)} (${pct}%) ${b}`);
    }
    lines.push(`  │`);
    if (nearMiss.hourlyCount) {
      const hours = Object.keys(nearMiss.hourlyCount).sort();
      lines.push(`  │ ⏰ Por hora UTC: ${hours.map(h => `${h}:${nearMiss.hourlyCount[h]}`).join(' | ')}`);
    }
    lines.push(`  └${'─'.repeat(58)}┘`);
    lines.push('');
  }

  // ── 3. NEAR-MISS ──
  lines.push(`  ${borderLine(' EL CASI DISPARO (NEAR-MISS) ')}`);
  const nm = nearMiss?.nearMissEntry;
  if (nm) {
    const dirMap = { buy: 'LONG 📈', sell: 'SHORT 📉', long: 'LONG 📈', short: 'SHORT 📉' };
    const dir = dirMap[nm.direction?.toLowerCase()] || nm.direction || '—';
    lines.push(`  │ 🔍 Símbolo:      ${nm.symbol?.replace('USDT', '') || '—'}USDT`);
    lines.push(`  │ 📐 Dirección:    ${dir}`);
    lines.push(`  │ 🎯 Confianza:    ${nm.confidence?.toFixed(1) || '—'}%`);
    lines.push(`  │ 🔥 HotScore:     ${nm.hotScore?.toFixed(0) || '—'}`);
    lines.push(`  │ ⏰ Hora:         ${shortTs(nm.timestamp)}`);
    lines.push(`  │ 💀 Asesinado por: ${nm.rejectionReason}`);
    lines.push(`  │ 📋 Régimen:      ${nm.regime || '—'}`);
    if (nm.price) {
      lines.push(`  │ 💰 Precio:       $${parseFloat(nm.price).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 6 })}`);
    }
    if (nm.processingTimeMs) {
      lines.push(`  │ ⚡ Latencia:     ${nm.processingTimeMs}ms`);
    }
    if (nearMiss.totalEvaluated > 0) {
      const scanned = nearMiss.streamLength || nearMiss.totalEvaluated;
      lines.push(`  │ 📊 Señales evaluadas en ventana: ${nearMiss.totalEvaluated} (stream total: ~${scanned})`);
    }
  } else {
    lines.push(`  │ 🔍 No se encontró ningún "casi disparo"`);
    lines.push(`  │    en el stream analyst:analysis para`);
    lines.push(`  │    las últimas ${HOURS} horas.`);
    if (nearMiss?.error) {
      lines.push(`  │ ⚠️  Error: ${nearMiss.error}`);
    }
  }
  lines.push(`  └${'─'.repeat(58)}┘`);
  lines.push('');

  // ── 4. LOG SCAN (opcional) ──
  if (logScan && logScan.counts) {
    lines.push(`  ${borderLine(' ESCANEO DE LOGS (PM2) ')}`);
    if (logScan.logFilesFound?.length > 0) {
      lines.push(`  │ 📁 Archivos: ${logScan.logFilesFound.join(', ')}`);
      lines.push(`  │ 📄 Líneas escaneadas: ~${logScan.totalLines}`);
      lines.push(`  │`);

      const logEntries = [];
      for (const [key, count] of Object.entries(logScan.counts)) {
        if (count > 0 && key !== 'heartbeat') {
          logEntries.push({ key, count });
        }
      }
      logEntries.sort((a, b) => b.count - a.count);

      if (logEntries.length > 0) {
        const maxL = logEntries[0].count;
        for (let i = 0; i < Math.min(logEntries.length, 8); i++) {
          const e = logEntries[i];
          const b = bar(e.count, maxL, '▌');
          lines.push(`  │ ${(e.key + ':').padEnd(22)} ${String(e.count).padStart(6)} ${b}`);
        }
      }

      // Near-miss from logs
      if (logScan.nearMissLines?.length > 0) {
        lines.push(`  │`);
        lines.push(`  │ 🔍 Top casi-disparos en logs:`);
        for (const nl of logScan.nearMissLines.slice(0, 3)) {
          lines.push(`  │   • ${nl.symbol} | confianza: ${nl.confidence.toFixed(0)}% | ${nl.logFile}`);
        }
      }
    } else {
      lines.push(`  │ 📭 No se encontraron archivos de log PM2 legibles.`);
      lines.push(`  │    (esto es normal si los logs están en ~/.pm2/logs/ y`);
      lines.push(`  │     el script se ejecuta desde una máquina diferente)`);
    }
    lines.push(`  └${'─'.repeat(58)}┘`);
    lines.push('');
  }

    // ── Hourly activity heatmap ──
  if (nearMiss?.hourlyCount && Object.keys(nearMiss.hourlyCount).length > 1) {
    lines.push(`  ${borderLine(' TERMÓGRAFO DE ACTIVIDAD ') }`);
    const hours = Object.keys(nearMiss.hourlyCount).sort();
    const maxH = Math.max(...Object.values(nearMiss.hourlyCount));
    for (const h of hours) {
      const c = nearMiss.hourlyCount[h];
      const block = c > maxH * 0.8 ? '🟥' : c > maxH * 0.5 ? '🟧' : c > maxH * 0.2 ? '🟨' : '⬛';
      lines.push(`  │ ${h}:00  ${block} ${String(c).padStart(4)} señales`);
    }
    lines.push(`  └${'─'.repeat(58)}┘`);
    lines.push('');
  }

  // ── 5. NARRATIVE ──
  lines.push(`  ${borderLine(' RESUMEN DEL COMANDANTE ')}`);
  const narrative = generateNarrative(health, funnel, nearMiss, logScan, ctx);
  for (const line of narrative.split('\n')) {
    lines.push(`  │ ${line}`);
  }
  lines.push(`  └${'─'.repeat(58)}┘`);
  lines.push('');

  // ── 6. VERDICT ──
  lines.push(`  ${borderLine(' VEREDICTO ')}`);
  if (aliveCount >= 3 && (nearMiss?.nearMissEntry || funnel.length > 0)) {
    lines.push(`  │ ✅ SISTEMA VIVO Y ALERTA`);
    lines.push(`  │    No hay congelamiento. El mercado simplemente`);
    lines.push(`  │    no ha ofrecido una presa que supere nuestros`);
    lines.push(`  │    filtros inmunológicos.`);
  } else if (aliveCount >= 2) {
    lines.push(`  │ ⚠️  SISTEMA PARCIALMENTE OPERATIVO`);
    lines.push(`  │    ${aliveCount}/${totalHB} procesos vivos. Revisar PM2.`);
  } else {
    lines.push(`  │ 🔴 SISTEMA CONGELADO`);
    lines.push(`  │    Solo ${aliveCount}/${totalHB} procesos responden.`);
    lines.push(`  │    Se requiere intervención inmediata.`);
  }
  lines.push(`  └${'─'.repeat(58)}┘`);
  lines.push('');
  lines.push(`  Reporte generado: ${now}`);
  lines.push('');

  return lines.join('\n');
}

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// MAIN
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

async function main() {
  console.error(`🔍 Operation SILENCE-BREAKER — Auditando últimas ${HOURS} horas...`);

  const redis = await connectRedis();

  // Parallel: health, funnel, near-miss, context
  const [health, funnel, nearMiss, ctx] = await Promise.all([
    checkHeartbeats(redis),
    auditFunnel(redis),
    findNearMiss(redis),
    getContext(redis),
  ]);

  // Log scan (non-blocking, file I/O)
  let logScan = null;
  try {
    const logFiles = findLogFiles();
    if (logFiles.length > 0) {
      logScan = scanLogs(logFiles, CUTOFF);
    }
  } catch (_) { /* log scan is optional */ }

  await redis.quit();

  if (OUTPUT_JSON) {
    console.log(JSON.stringify({
      timestamp: Date.now(),
      periodHours: HOURS,
      cutoff: CUTOFF_STR,
      health,
      funnel,
      nearMiss,
      logScan,
      context: ctx,
    }, null, 2));
    return;
  }

  const report = renderReport(health, funnel, nearMiss, logScan, ctx);
  console.log(report);
}

main().catch(err => {
  console.error('💥 Error fatal:', err.message);
  process.exit(1);
});
