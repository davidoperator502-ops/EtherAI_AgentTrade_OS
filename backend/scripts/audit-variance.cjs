#!/usr/bin/env node
// ═══════════════════════════════════════════════════════════════════════════
// [LEY 5][LEY 6] AUDIT-VARIANCE v1.0 — Monitor de Varianza / Math-Pulse
// ═══════════════════════════════════════════════════════════════════════════
// Demuestra matemáticamente que el sistema procesa Tick-Data en tiempo real.
// Lee datos de Redis 3 veces con pausas de 5s, calcula deltas, y emite
// veredicto: DATOS VIVOS o DATOS CONGELADOS.
//
// [LEY 6] READ-ONLY: No escribe a Redis, no modifica ningún estado.
// ═══════════════════════════════════════════════════════════════════════════

const Redis = require('ioredis');

const REDIS_HOST = process.env.REDIS_HOST || '127.0.0.1';
const REDIS_PORT = parseInt(process.env.REDIS_PORT || '6379');
const PAUSE_MS = parseInt(process.env.PAUSE_MS || '5000');
const READINGS = parseInt(process.env.READINGS || '3');

// Symbols to monitor — most liquid first
const SYMBOLS = (process.env.SYMBOLS || 'BTCUSDT,ETHUSDT,SOLUSDT').split(',');

// Redis keys per symbol
const KEY_MAP = {
  price:      s => `current_price:${s}`,
  hotscore:   s => `hotscore:${s}`,
  atr:        s => `atr:${s}`,
  atr5m:      s => `atr:5m:${s}`,
  atrAvg14:   s => `atr:avg14:${s}`,
  entry:      s => `signal_entry:${s}`,
  target:     s => `signal_target:${s}`,
  sl:         s => `signal_sl:${s}`,
  direction:  s => `signal_dir:${s}`,
  regime:     s => `regime:${s}`,
};

// Colors
const C = {
  R: '\x1b[31m', G: '\x1b[32m', Y: '\x1b[33m', B: '\x1b[34m',
  M: '\x1b[35m', C: '\x1b[36m', W: '\x1b[37m', DIM: '\x1b[2m',
  BOLD: '\x1b[1m', RST: '\x1b[0m',
  BG_R: '\x1b[41m', BG_G: '\x1b[42m',
};

function header(title) {
  const line = '═'.repeat(70);
  console.log(`\n${C.C}${C.BOLD}╔${line}╗${C.RST}`);
  console.log(`${C.C}${C.BOLD}║  ${title.padEnd(68)}║${C.RST}`);
  console.log(`${C.C}${C.BOLD}╚${line}╝${C.RST}`);
}

function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

async function readSnapshot(redis, symbol) {
  const keys = Object.values(KEY_MAP).map(fn => fn(symbol));
  const values = await redis.mget(...keys);
  const names = Object.keys(KEY_MAP);
  const snap = { ts: Date.now() };
  for (let i = 0; i < names.length; i++) {
    snap[names[i]] = values[i]; // raw string, preserve full precision
  }
  return snap;
}

function fmtVal(v, maxLen = 22) {
  if (v === null || v === undefined) return '(null)'.padStart(maxLen);
  return String(v).padStart(maxLen);
}

function calcDelta(a, b) {
  const na = parseFloat(a);
  const nb = parseFloat(b);
  if (isNaN(na) || isNaN(nb)) return { delta: 'N/A', changed: a !== b };
  const d = nb - na;
  return { delta: d, changed: d !== 0 };
}

async function main() {
  const redis = new Redis({
    host: REDIS_HOST, port: REDIS_PORT,
    maxRetriesPerRequest: 3, connectTimeout: 5000,
    lazyConnect: true,
  });

  try { await redis.connect(); }
  catch (e) {
    console.error(`${C.R}❌ Redis connection failed: ${e.message}${C.RST}`);
    process.exit(1);
  }

  header('📊 AUDIT-VARIANCE v1.0 — Monitor de Varianza en Tiempo Real');
  console.log(`  ${C.C}ℹ️  Símbolos: ${SYMBOLS.join(', ')}${C.RST}`);
  console.log(`  ${C.C}ℹ️  Lecturas: ${READINGS} | Pausa: ${PAUSE_MS / 1000}s${C.RST}`);
  console.log(`  ${C.C}ℹ️  Timestamp: ${new Date().toISOString()}${C.RST}`);

  // Also read global macro keys once
  console.log(`\n${C.Y}${C.BOLD}━━ MACRO STATE (snapshot) ━━${C.RST}`);
  const macroKeys = [
    'macro:btc_ema200', 'macro:btc_dominance', 'macro:regime:btc',
    'macro:fear_greed_index', 'macro:sentiment',
  ];
  const macroVals = await redis.mget(...macroKeys);
  for (let i = 0; i < macroKeys.length; i++) {
    const v = macroVals[i] || '(null)';
    console.log(`  ${C.DIM}${macroKeys[i].padEnd(30)}${C.RST} = ${C.W}${v}${C.RST}`);
  }

  // ═══ MAIN LOOP: Per-symbol variance analysis ═══
  for (const symbol of SYMBOLS) {
    console.log(`\n${C.M}${C.BOLD}${'═'.repeat(72)}${C.RST}`);
    console.log(`${C.M}${C.BOLD}  🎯 ${symbol} — VARIANCE ANALYSIS${C.RST}`);
    console.log(`${C.M}${C.BOLD}${'═'.repeat(72)}${C.RST}`);

    const snapshots = [];

    for (let r = 0; r < READINGS; r++) {
      if (r > 0) {
        process.stdout.write(`  ${C.DIM}⏳ Esperando ${PAUSE_MS / 1000}s...${C.RST}`);
        await sleep(PAUSE_MS);
        process.stdout.write(`\r${' '.repeat(40)}\r`);
      }
      const snap = await readSnapshot(redis, symbol);
      snapshots.push(snap);

      const readNum = r + 1;
      const elapsed = r > 0 ? `+${((snap.ts - snapshots[0].ts) / 1000).toFixed(1)}s` : 't=0';
      console.log(`\n  ${C.C}${C.BOLD}── Lectura ${readNum}/${READINGS} (${elapsed}) ──${C.RST}`);

      const fields = Object.keys(KEY_MAP);
      for (const f of fields) {
        const val = snap[f] !== null ? snap[f] : '(null)';
        console.log(`    ${C.DIM}${f.padEnd(12)}${C.RST} ${val}`);
      }
    }

    // ═══ DELTA TABLE ═══
    const first = snapshots[0];
    const last = snapshots[snapshots.length - 1];
    const elapsedSec = ((last.ts - first.ts) / 1000).toFixed(1);

    console.log(`\n  ${C.Y}${C.BOLD}── DELTA TABLE (Lectura 1 → Lectura ${READINGS}, ${elapsedSec}s) ──${C.RST}`);
    console.log(`  ${'Field'.padEnd(12)} ${'Lectura 1'.padStart(22)} ${'Lectura ' + READINGS.toString().padStart(22)} ${'Delta'.padStart(22)} ${'Status'.padStart(10)}`);
    console.log(`  ${C.DIM}${'─'.repeat(90)}${C.RST}`);

    let anyChanged = false;
    let priceChanged = false;
    let hotscoreChanged = false;
    const numericFields = ['price', 'hotscore', 'atr', 'atr5m', 'entry', 'target', 'sl'];

    const fields = Object.keys(KEY_MAP);
    for (const f of fields) {
      const v1 = first[f];
      const v3 = last[f];
      const { delta, changed } = calcDelta(v1, v3);

      if (changed) anyChanged = true;
      if (f === 'price' && changed) priceChanged = true;
      if (f === 'hotscore' && changed) hotscoreChanged = true;

      let deltaStr;
      let statusIcon;
      if (typeof delta === 'number') {
        const sign = delta > 0 ? '+' : '';
        deltaStr = `${sign}${delta.toFixed(10)}`;
        statusIcon = delta !== 0 ? `${C.G}✅ VIVO${C.RST}` : `${C.Y}⏸ STATIC${C.RST}`;
      } else {
        // string comparison (regime, direction)
        deltaStr = changed ? '(CHANGED)' : '(SAME)';
        statusIcon = changed ? `${C.G}✅ VIVO${C.RST}` : `${C.DIM}─${C.RST}`;
      }

      const v1Str = fmtVal(v1);
      const v3Str = fmtVal(v3);

      console.log(`  ${f.padEnd(12)} ${v1Str} ${v3Str} ${deltaStr.padStart(22)} ${statusIcon}`);
    }

    // Per-reading price micro-deltas
    if (snapshots.length >= 2) {
      console.log(`\n  ${C.C}${C.BOLD}── MICRO-DELTAS (precio tick-a-tick) ──${C.RST}`);
      for (let i = 1; i < snapshots.length; i++) {
        const prev = parseFloat(snapshots[i - 1].price) || 0;
        const curr = parseFloat(snapshots[i].price) || 0;
        const d = curr - prev;
        const dPct = prev > 0 ? ((d / prev) * 100).toFixed(6) : '0.000000';
        const sign = d >= 0 ? '+' : '';
        const icon = d !== 0 ? `${C.G}⚡${C.RST}` : `${C.Y}⏸${C.RST}`;
        const dtMs = snapshots[i].ts - snapshots[i - 1].ts;
        console.log(`    ${icon} L${i}→L${i + 1} | Δ = ${sign}${d.toFixed(10)} (${sign}${dPct}%) | ${dtMs}ms apart`);
      }
    }
  }

  // ═══════════════════════════════════════════════════════════════
  // VEREDICTO FINAL
  // ═══════════════════════════════════════════════════════════════
  header('🎯 VEREDICTO MATH-PULSE');

  // Collect results per symbol
  // (re-read not needed, we have all data in snapshots per symbol — but we
  //  collected per-symbol. Let's aggregate.)
  // For simplicity, the main check: did ANY numeric field change across ANY symbol?

  // Quick re-scan: read all symbols' price one more time vs stored
  let globalAlive = false;
  let frozenSymbols = [];
  let aliveSymbols = [];

  for (const symbol of SYMBOLS) {
    const p1 = await redis.get(KEY_MAP.price(symbol));
    await sleep(2000);
    const p2 = await redis.get(KEY_MAP.price(symbol));
    const d = parseFloat(p2) - parseFloat(p1);
    if (d !== 0 && !isNaN(d)) {
      globalAlive = true;
      aliveSymbols.push({ symbol, delta: d });
    } else {
      frozenSymbols.push(symbol);
    }
  }

  if (globalAlive) {
    console.log(`\n  ${C.BG_G}${C.BOLD}                                                                       ${C.RST}`);
    console.log(`  ${C.BG_G}${C.BOLD}   ✅ MATEMÁTICAS VIVAS CONFIRMADAS                                     ${C.RST}`);
    console.log(`  ${C.BG_G}${C.BOLD}   El motor procesa Tick-Data en tiempo real.                            ${C.RST}`);
    console.log(`  ${C.BG_G}${C.BOLD}                                                                       ${C.RST}`);
    console.log('');
    for (const a of aliveSymbols) {
      const sign = a.delta > 0 ? '+' : '';
      console.log(`  ${C.G}⚡ ${a.symbol}: Δprice = ${sign}${a.delta.toFixed(10)} — TICK VIVO${C.RST}`);
    }
    if (frozenSymbols.length > 0) {
      console.log(`  ${C.Y}⚠️  Estáticos (posible baja liquidez): ${frozenSymbols.join(', ')}${C.RST}`);
    }
    console.log(`\n  ${C.DIM}El Binance WebSocket alimenta Redis → Scout → Analyst → Executor.${C.RST}`);
    console.log(`  ${C.DIM}Los datos fluyen. La máquina piensa. 🧠${C.RST}`);
  } else {
    console.log(`\n  ${C.BG_R}${C.BOLD}                                                                       ${C.RST}`);
    console.log(`  ${C.BG_R}${C.BOLD}   🚨 CÓDIGO ROJO: DATOS CONGELADOS                                     ${C.RST}`);
    console.log(`  ${C.BG_R}${C.BOLD}   Delta = 0.00000000 en TODOS los símbolos.                             ${C.RST}`);
    console.log(`  ${C.BG_R}${C.BOLD}                                                                       ${C.RST}`);
    console.log('');
    console.log(`  ${C.R}${C.BOLD}Símbolos congelados: ${frozenSymbols.join(', ')}${C.RST}`);
    console.log(`\n  ${C.Y}ACCIÓN REQUERIDA:${C.RST}`);
    console.log(`  ${C.Y}1. Verificar Scout: pm2 logs EtherAI-Scout --lines 20${C.RST}`);
    console.log(`  ${C.Y}2. Verificar WebSocket Binance: pm2 restart EtherAI-Scout${C.RST}`);
    console.log(`  ${C.Y}3. Verificar Redis: redis-cli INFO keyspace${C.RST}`);
  }

  console.log('');
  await redis.quit();
  process.exit(globalAlive ? 0 : 1);
}

main().catch(e => {
  console.error(`\n${C.R}❌ Error fatal: ${e.message}${C.RST}`);
  process.exit(2);
});
