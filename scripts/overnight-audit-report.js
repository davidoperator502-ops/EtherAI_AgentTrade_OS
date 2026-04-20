#!/usr/bin/env node
// ╔══════════════════════════════════════════════════════════════════════════════╗
// ║  ETHERAI SHADOW MIRROR AUDIT — OVERNIGHT POST-MORTEM REPORT v4.0          ║
// ║                                                                              ║
// ║  Reporte Forense de Paridad: PAPER vs LIVE                                  ║
// ║  Capital Delta · Extracción Forense · Slippage · Gatillos · Cronobiología   ║
// ║  SIN API EXTERNA — SOLO REDIS                                                ║
// ╚══════════════════════════════════════════════════════════════════════════════╝

import Redis from 'ioredis';
import Table from 'cli-table3';
import chalk from 'chalk';
import { format } from 'date-fns';

// ━━ Configuración de Conexión Redis ━━
const REDIS_HOST = process.env.REDIS_HOST || '127.0.0.1';
const REDIS_PORT = parseInt(process.env.REDIS_PORT) || 6379;
const REDIS_PASSWORD = process.env.REDIS_PASSWORD || undefined;
const BASELINE_CAPITAL = parseFloat(process.env.BASELINE_CAPITAL) || 100.00;
const TIME_MATCH_TOLERANCE_MS = 5 * 60 * 1000; // 5 minutos de tolerancia para emparejar trades

// ━━ Paleta de Colores — Inteligencia Militar ━━
const C = {
  bg:         chalk.bgHex('#0a0a12'),
  header:     chalk.hex('#00ffaa').bold,
  accent:     chalk.hex('#00c8ff'),
  profit:     chalk.hex('#00ff88').bold,
  loss:       chalk.hex('#ff3355').bold,
  warn:       chalk.hex('#ffaa00').bold,
  dim:        chalk.hex('#555577'),
  muted:      chalk.hex('#3a3a5c'),
  border:     chalk.hex('#1a1a2e'),
  white:      chalk.hex('#e0e0f0'),
  alpha:      chalk.hex('#8888aa'),
  gold:       chalk.hex('#ffd700').bold,
  crimson:    chalk.hex('#dc143c').bold,
  neuro:      chalk.hex('#bf5fff').bold,
  section:    chalk.hex('#00e5ff').bold,
  divider:    chalk.hex('#222244'),
  ok:         chalk.hex('#00ff88').bgHex('#001a0a'),
  danger:     chalk.hex('#ff2222').bgHex('#1a0000'),
};

// ━━ Borde táctico ━━
const W = 80; // Ancho del reporte

function bannerLine() { return C.divider('═'.repeat(W)); }
function thinLine()  { return C.divider('─'.repeat(W)); }
function spacer(n = 1) { return '\n'.repeat(n); }

function centerText(text, width = W) {
  const pad = Math.max(0, width - text.length);
  const left = Math.floor(pad / 2);
  const right = pad - left;
  return ' '.repeat(left) + text + ' '.repeat(right);
}

// ━━ Tabla base estilo militar ━━
function milTable(headers, colWidths) {
  return new Table({
    head: headers.map(h => C.header(h)),
    colWidths,
    style: {
      head: [],
      border: [],
      'padding-left': 1,
      'padding-right': 1,
    },
    chars: {
      'top': '─', 'top-mid': '┬', 'top-left': '╭', 'top-right': '╮',
      'bottom': '─', 'bottom-mid': '┴', 'bottom-left': '╰', 'bottom-right': '╯',
      'left': '│', 'left-mid': '├', 'mid': '─', 'mid-mid': '┼',
      'right': '│', 'right-mid': '┤', 'middle': '│',
    },
  });
}

// ━━ Formato de duración ━━
function fmtDuration(minutesRaw) {
  const m = parseFloat(minutesRaw);
  if (isNaN(m) || m === 0) return '—';
  if (m >= 60) {
    const h = Math.floor(m / 60);
    const min = Math.round(m % 60);
    return `${h}h ${min}m`;
  }
  return `${m.toFixed(1)}m`;
}

function fmtTimestamp(ts) {
  if (!ts) return '—';
  try {
    return format(new Date(ts), 'HH:mm:ss');
  } catch {
    return '—';
  }
}

function fmtTimestampFull(ts) {
  if (!ts) return '—';
  try {
    return format(new Date(ts), 'yyyy-MM-dd HH:mm:ss');
  } catch {
    return '—';
  }
}

function fmtPnl(value) {
  const n = parseFloat(value);
  if (isNaN(n)) return C.dim('—');
  return n >= 0 ? C.profit(`+${n.toFixed(4)}%`) : C.loss(`${n.toFixed(4)}%`);
}

function fmtMoney(value) {
  const n = parseFloat(value);
  if (isNaN(n)) return C.dim('—');
  return n >= 0 ? C.profit(`+$${n.toFixed(2)}`) : C.loss(`-$${Math.abs(n).toFixed(2)}`);
}

function fmtDelta(pct) {
  const n = parseFloat(pct);
  if (isNaN(n)) return C.dim('—');
  return n >= 0 ? C.profit(`+${n.toFixed(2)}%`) : C.loss(`${n.toFixed(2)}%`);
}

function pnlColor(value) {
  return parseFloat(value) >= 0 ? C.profit : C.loss;
}

function pnlIcon(value) {
  return parseFloat(value) >= 0 ? '📈' : '📉';
}

function pnlDirection(value) {
  const n = parseFloat(value);
  if (n > 0) return C.profit('LONG ▲');
  if (n < 0) return C.loss('SHORT ▼');
  return C.warn('FLAT ─');
}

// ━━ Trigger Icons ━━
const TRIGGER_ICONS = {
  'TRAILING_STOP':  '🐺 Trailing Stop',
  'STOP_LOSS':      '💀 Stop Loss',
  'TAKE_PROFIT':    '🎯 Take Profit',
  'MAX_RISK':       '⚠️  Max Risk',
  'TIMEOUT':        '⏰ Timeout',
  'ALREADY_CLOSED': '🔒 Already Closed',
  'MANUAL':         '✋ Manual Close',
};

function fmtTrigger(trigger) {
  return TRIGGER_ICONS[trigger] || trigger || '—';
}

// ━━ Conexión a Redis ━━
const redis = new Redis({
  host: REDIS_HOST,
  port: REDIS_PORT,
  password: REDIS_PASSWORD,
  maxRetriesPerRequest: 3,
  retryStrategy: (times) => Math.min(times * 200, 5000),
  lazyConnect: true,
  connectTimeout: 10000,
  enableReadyCheck: true,
});

redis.on('error', (err) => {
  if (err.message.includes('ECONNREFUSED')) {
    console.error(C.crimson(`\n  🚨 REDIS ECONNREFUSED — ¿Está Redis corriendo en ${REDIS_HOST}:${REDIS_PORT}?`));
    console.error(C.crimson(`     Ejecuta: redis-server o docker-compose -f docker-compose.redis.yml up -d\n`));
  } else {
    console.error(C.crimson(`[SHADOW AUDIT] Redis error: ${err.message}`));
  }
});

// ════════════════════════════════════════════════════════════════════════════
// 📊 SECCIÓN 1: BALANCE DE SANGRE Y ORO (CAPITAL DELTA)
// ════════════════════════════════════════════════════════════════════════════
async function section1_CapitalDelta(paperCapital, liveCapital) {
  const paperPnl = paperCapital - BASELINE_CAPITAL;
  const livePnl  = liveCapital  - BASELINE_CAPITAL;
  const paperPct = ((paperCapital - BASELINE_CAPITAL) / BASELINE_CAPITAL * 100);
  const livePct  = ((liveCapital  - BASELINE_CAPITAL) / BASELINE_CAPITAL * 100);
  const mirrorDelta = Math.abs(paperPnl - livePnl);
  const mirrorDeltaPct = paperPnl !== 0 ? (mirrorDelta / Math.abs(paperPnl) * 100) : 0;

  const paperHealth = paperPct >= 0 ? '✅ RENTABLE' : '📉 EN PÉRDIDA';
  const liveHealth  = livePct >= 0  ? '✅ RENTABLE' : '📉 EN PÉRDIDA';
  const parityStatus = mirrorDeltaPct < 1 ? C.ok(' ✅ ESPEJO PERFECTO ') : 
                       mirrorDeltaPct < 5 ? C.warn(' ⚠️  DIVERGENCIA MENOR ') : 
                                             C.danger(' 🚨 DIVERGENCIA CRÍTICA ');

  console.log(C.section('\n  💰 SECCIÓN 1: BALANCE DE SANGRE Y ORO — CAPITAL DELTA'));
  console.log(thinLine());

  const tbl = milTable(
    ['MÉTRICA', 'PAPER (SIM)', 'LIVE (REAL)', 'DELTA'],
    [22, 18, 18, 18]
  );

  tbl.push(
    [
      C.white('Capital Actual'),
      C.gold(`$${paperCapital.toFixed(2)}`),
      C.gold(`$${liveCapital.toFixed(2)}`),
      C.alpha(`$${(liveCapital - paperCapital).toFixed(2)}`),
    ],
    [
      C.white('PnL Neto Nocturno'),
      fmtMoney(paperPnl),
      fmtMoney(livePnl),
      fmtMoney(livePnl - paperPnl),
    ],
    [
      C.white('Crecimiento (%)'),
      fmtDelta(paperPct),
      fmtDelta(livePct),
      fmtDelta(livePct - paperPct),
    ],
    [
      C.white('Baseline Referencia'),
      C.dim(`$${BASELINE_CAPITAL.toFixed(2)}`),
      C.dim(`$${BASELINE_CAPITAL.toFixed(2)}`),
      C.dim('—'),
    ],
    [
      C.white('Diagnóstico'),
      C.alpha(paperHealth),
      C.alpha(liveHealth),
      parityStatus,
    ],
  );

  console.log(tbl.toString());
}

// ════════════════════════════════════════════════════════════════════════════
// 🔬 SECCIÓN 2: EXTRACCIÓN FORENSE — LOS RECIBOS
// ════════════════════════════════════════════════════════════════════════════
function section2_ForensicExtraction(paperTrades, liveTrades) {
  console.log(C.section('\n  🔬 SECCIÓN 2: EXTRACCIÓN FORENSE — RECIBOS DE OPERACIONES'));
  console.log(thinLine());

  // Paper trades
  console.log(C.accent(`\n  📄 PAPER (Entorno Simulado) — ${paperTrades.length} registros`));
  renderTradeTable(paperTrades, 'PAPER');

  // Live trades
  console.log(C.accent(`\n  ⚡ LIVE (Entorno Real) — ${liveTrades.length} registros`));
  renderTradeTable(liveTrades, 'LIVE');

  if (paperTrades.length === 0 && liveTrades.length === 0) {
    console.log(C.warn('\n  ⚠️  Sin registros forenses — El sistema no ejecutó operaciones esta noche.'));
  }
}

function renderTradeTable(trades, mode) {
  if (trades.length === 0) {
    console.log(C.dim('     (Sin datos)'));
    return;
  }

  const tbl = milTable(
    ['#', 'ACTIVO', 'DIR', 'ENTRADA', 'SALIDA', 'PnL%', 'DURACIÓN', 'GATILLO', 'HORA SALIDA'],
    [3, 11, 6, 12, 12, 10, 10, 16, 11]
  );

  trades.slice(0, 20).forEach((t, i) => {
    const pnl = parseFloat(t.pnl) || 0;
    const pnlStr = pnl >= 0 ? C.profit(`+${pnl.toFixed(2)}%`) : C.loss(`${pnl.toFixed(2)}%`);
    const dirIcon = t.direction === 'buy' ? C.profit('BUY') : C.loss('SELL');

    tbl.push([
      C.alpha(`${i + 1}`),
      C.white(t.symbol || '—'),
      dirIcon,
      C.alpha(parseFloat(t.entryPrice).toFixed(2)),
      C.alpha(parseFloat(t.exitPrice).toFixed(2)),
      pnlStr,
      C.white(fmtDuration(t.durationMinutes)),
      C.white(fmtTrigger(t.trigger)),
      C.dim(fmtTimestamp(t.exitTime)),
    ]);
  });

  console.log(tbl.toString());
  if (trades.length > 20) {
    console.log(C.dim(`     ... y ${trades.length - 20} registros más`));
  }
}

// ════════════════════════════════════════════════════════════════════════════
// 🪞 SECCIÓN 3: ANÁLISIS DE PARIDAD — SLIPPAGE & MIRROR HEALTH
// ════════════════════════════════════════════════════════════════════════════
function section3_ParityAnalysis(paperTrades, liveTrades) {
  console.log(C.section('\n  🪞 SECCIÓN 3: ANÁLISIS DE PARIDAD — SLIPPAGE & MIRROR HEALTH'));
  console.log(thinLine());

  // Emparejar trades por símbolo y hora aproximada
  const pairs = matchTrades(paperTrades, liveTrades);
  const unmatchedPaper = paperTrades.filter(pt => !pairs.some(p => p.paper === pt));
  const unmatchedLive  = liveTrades.filter(lt => !pairs.some(p => p.live === lt));

  // Estadísticas generales de paridad
  console.log(C.white('\n  📊 Resumen de Paridad:'));
  const tradeCountDelta = paperTrades.length - liveTrades.length;
  const countDiagnosis = tradeCountDelta === 0 ? C.ok(' ✅ PARIDAD PERFECTA ') :
                         Math.abs(tradeCountDelta) <= 2 ? C.warn(' ⚠️  DIVERGENCIA MENOR ') :
                                                          C.danger(' 🚨 DIVERGENCIA CRÍTICA ');

  console.log(`     Trades PAPER: ${C.accent(paperTrades.length)}  |  Trades LIVE: ${C.accent(liveTrades.length)}  |  Delta: ${tradeCountDelta >= 0 ? C.profit(tradeCountDelta.toString()) : C.loss(tradeCountDelta.toString())}`);
  console.log(`     Diagnóstico de conteo: ${countDiagnosis}`);

  if (pairs.length === 0 && paperTrades.length === 0 && liveTrades.length === 0) {
    console.log(C.dim('\n     (Sin datos de paridad — ningún trade ejecutado)'));
    return;
  }

  // Tabla de slippage
  if (pairs.length > 0) {
    const tbl = milTable(
      ['ACTIVO', 'PnL PAPER', 'PnL LIVE', 'SLIPPAGE $', 'SLIPPAGE %', 'ENTRADA Δ', 'SALIDA Δ', 'VEREDICTO'],
      [11, 11, 11, 12, 12, 11, 11, 12]
    );

    let totalSlippagePct = 0;
    let criticalCount = 0;

    pairs.forEach(pair => {
      const { paper: p, live: l, entrySlippagePct, exitSlippagePct, pnlSlippagePct } = pair;
      const pnlSlippage = parseFloat(p.pnl) - parseFloat(l.pnl);
      const entryDelta = Math.abs(parseFloat(p.entryPrice) - parseFloat(l.entryPrice));
      const exitDelta   = Math.abs(parseFloat(p.exitPrice)  - parseFloat(l.exitPrice));
      const entryDeltaPct = parseFloat(p.entryPrice) > 0 ? (entryDelta / parseFloat(p.entryPrice) * 100) : 0;
      const exitDeltaPct   = parseFloat(p.exitPrice) > 0 ? (exitDelta / parseFloat(p.exitPrice) * 100) : 0;

      const totalSlippage = Math.abs(pnlSlippage);
      const slipPct = Math.abs(pnlSlippagePct);

      totalSlippagePct += slipPct;
      if (slipPct > 2) criticalCount++;

      const verdict = slipPct < 0.5 ? C.ok('  ✅ ALINEADO  ') :
                      slipPct < 2   ? C.warn('  ⚠️  SLIPPAGE  ') :
                                      C.danger('  🚨 DESVIADO  ');

      tbl.push([
        C.white(p.symbol),
        `${pnlColor(p.pnl)(parseFloat(p.pnl).toFixed(2) + '%')}`,
        `${pnlColor(l.pnl)(parseFloat(l.pnl).toFixed(2) + '%')}`,
        C.white(`${pnlSlippage >= 0 ? '+' : ''}${pnlSlippage.toFixed(4)}%`),
        slipPct < 0.5 ? C.profit(`${slipPct.toFixed(3)}%`) :
        slipPct < 2   ? C.warn(`${slipPct.toFixed(3)}%`) :
                         C.loss(`${slipPct.toFixed(3)}%`),
        entryDeltaPct < 1 ? C.profit(`${entryDeltaPct.toFixed(3)}%`) : C.warn(`${entryDeltaPct.toFixed(3)}%`),
        exitDeltaPct < 1  ? C.profit(`${exitDeltaPct.toFixed(3)}%`)  : C.warn(`${exitDeltaPct.toFixed(3)}%`),
        verdict,
      ]);
    });

    console.log(C.accent('\n  🪞 Espejo de Paridad — Trades Emparejados:'));
    console.log(tbl.toString());

    // Diagnóstico global de slippage
    const avgSlippage = pairs.length > 0 ? totalSlippagePct / pairs.length : 0;
    const mirrorHealth = avgSlippage < 0.5 ? '✅ ESPEJO SALUDABLE' :
                         avgSlippage < 2   ? '⚠️  DIVERGENCIA MENOR' :
                                              '🚨 ESPEJO COMPROMETIDO';
    
    console.log(C.white(`\n     Slippage promedio: ${avgSlippage.toFixed(4)}%  |  Desviaciones críticas: ${criticalCount}/${pairs.length}`));
    console.log(C.white(`     Diagnóstico Mirror Health: ${mirrorHealth}`));
  }

  // Trades no emparejados
  if (unmatchedPaper.length > 0) {
    console.log(C.warn('\n  ⚠️  Trades PAPER sin espejo LIVE:'));
    unmatchedPaper.slice(0, 5).forEach(t => {
      console.log(C.loss(`     → ${t.symbol} | ${fmtTimestamp(t.exitTime)} | ${t.trigger} | PnL: ${t.pnl}%`));
    });
    if (unmatchedPaper.length > 5) console.log(C.dim(`     ... y ${unmatchedPaper.length - 5} más`));
  }

  if (unmatchedLive.length > 0) {
    console.log(C.warn('\n  ⚠️  Trades LIVE sin espejo PAPER:'));
    unmatchedLive.slice(0, 5).forEach(t => {
      console.log(C.loss(`     → ${t.symbol} | ${fmtTimestamp(t.exitTime)} | ${t.trigger} | PnL: ${t.pnl}%`));
    });
    if (unmatchedLive.length > 5) console.log(C.dim(`     ... y ${unmatchedLive.length - 5} más`));
  }
}

function matchTrades(paperTrades, liveTrades) {
  const pairs = [];
  const usedLive = new Set();

  for (const pt of paperTrades) {
    let bestMatch = null;
    let bestTimeDiff = Infinity;

    for (let i = 0; i < liveTrades.length; i++) {
      if (usedLive.has(i)) continue;
      const lt = liveTrades[i];

      // Mismo símbolo
      if (pt.symbol !== lt.symbol) continue;

      // Misma dirección
      if (pt.direction !== lt.direction) continue;

      // Hora aproximada (dentro de la ventana de tolerancia)
      const ptTime = pt.entryTime || pt.exitTime || 0;
      const ltTime = lt.entryTime || lt.exitTime || 0;
      const timeDiff = Math.abs(ptTime - ltTime);

      if (timeDiff < TIME_MATCH_TOLERANCE_MS && timeDiff < bestTimeDiff) {
        bestMatch = { index: i, trade: lt, timeDiff };
        bestTimeDiff = timeDiff;
      }
    }

    if (bestMatch) {
      const lt = bestMatch.trade;
      const entrySlippagePct = parseFloat(pt.entryPrice) > 0
        ? Math.abs(parseFloat(pt.entryPrice) - parseFloat(lt.entryPrice)) / parseFloat(pt.entryPrice) * 100
        : 0;
      const exitSlippagePct = parseFloat(pt.exitPrice) > 0
        ? Math.abs(parseFloat(pt.exitPrice) - parseFloat(lt.exitPrice)) / parseFloat(pt.exitPrice) * 100
        : 0;
      const pnlSlippagePct = Math.abs(parseFloat(pt.pnl) - parseFloat(lt.pnl));

      pairs.push({
        paper: pt,
        live: lt,
        entrySlippagePct,
        exitSlippagePct,
        pnlSlippagePct,
        timeDiffMs: bestTimeDiff,
      });
      usedLive.add(bestMatch.index);
    }
  }

  return pairs;
}

// ════════════════════════════════════════════════════════════════════════════
// 🎯 SECCIÓN 4: ANATOMÍA DE LOS GATILLOS — TRIGGER ANALYSIS
// ════════════════════════════════════════════════════════════════════════════
function section4_TriggerAnalysis(paperTrades, liveTrades) {
  console.log(C.section('\n  🎯 SECCIÓN 4: ANATOMÍA DE LOS GATILLOS — ¿CÓMO MURIERON LOS TRADES?'));
  console.log(thinLine());

  const allTrades = [...paperTrades, ...liveTrades];
  if (allTrades.length === 0) {
    console.log(C.dim('     (Sin datos de gatillos)'));
    return;
  }

  // Contar gatillos
  const triggers = {};
  for (const t of allTrades) {
    const trigger = t.trigger || 'UNKNOWN';
    if (!triggers[trigger]) triggers[trigger] = { count: 0, pnlTotal: 0 };
    triggers[trigger].count++;
    triggers[trigger].pnlTotal += parseFloat(t.pnl) || 0;
  }

  // Ordenar por frecuencia
  const sorted = Object.entries(triggers).sort((a, b) => b[1].count - a[1].count);
  const totalTrades = allTrades.length;

  // Determinar postura del bot
  const trailingCount = triggers['TRAILING_STOP']?.count || 0;
  const stopLossCount = triggers['STOP_LOSS']?.count || 0;
  const maxRiskCount  = triggers['MAX_RISK']?.count || 0;
  const tpCount       = triggers['TAKE_PROFIT']?.count || 0;
  const defensiveCount = trailingCount + stopLossCount + maxRiskCount;
  const offensiveCount = tpCount;

  const posture = defensiveCount > offensiveCount * 2 ? '🛡️  DEFENSIVO — El bot cerró por protección en la mayoría de operaciones' :
                  offensiveCount > defensiveCount     ? '⚔️  OFENSIVO — El bot alcanzó metas de ganancia' :
                                                        '⚖️  EQUILIBRADO — Mix de defensa y ataque';

  const tbl = milTable(
    ['GATILLO', 'ICONO', 'CONTEO', 'PnL TOTAL', '% DEL TOTAL', 'POSTURA'],
    [18, 22, 8, 12, 12, 20]
  );

  sorted.forEach(([trigger, data]) => {
    const pct = ((data.count / totalTrades) * 100).toFixed(1);
    const pnlColor = data.pnlTotal >= 0 ? C.profit : C.loss;
    const label = fmtTrigger(trigger);
    const postureLabel = ['TRAILING_STOP', 'STOP_LOSS', 'MAX_RISK'].includes(trigger)
      ? C.accent('Defensivo')
      : trigger === 'TAKE_PROFIT'
        ? C.profit('Ofensivo')
        : C.alpha('Neutral');

    tbl.push([
      C.white(trigger),
      C.white(label),
      C.gold(data.count.toString()),
      pnlColor(`${data.pnlTotal >= 0 ? '+' : ''}${data.pnlTotal.toFixed(2)}%`),
      C.white(`${pct}%`),
      postureLabel,
    ]);
  });

  console.log(tbl.toString());
  console.log(C.white(`\n     Total: ${totalTrades} trades  |  Postura del Bot: ${posture}`));

  // Diagnóstico separado por modo
  if (paperTrades.length > 0 && liveTrades.length > 0) {
    const paperTriggers = {};
    const liveTriggers = {};
    for (const t of paperTrades) {
      const tr = t.trigger || 'UNKNOWN';
      if (!paperTriggers[tr]) paperTriggers[tr] = 0;
      paperTriggers[tr]++;
    }
    for (const t of liveTrades) {
      const tr = t.trigger || 'UNKNOWN';
      if (!liveTriggers[tr]) liveTriggers[tr] = 0;
      liveTriggers[tr]++;
    }

    const allTriggerTypes = new Set([...Object.keys(paperTriggers), ...Object.keys(liveTriggers)]);
    const comparisonTbl = milTable(
      ['GATILLO', 'PAPER', 'LIVE', 'DELTA'],
      [18, 12, 12, 12]
    );

    allTriggerTypes.forEach(trigger => {
      const pCount = paperTriggers[trigger] || 0;
      const lCount = liveTriggers[trigger] || 0;
      const delta = lCount - pCount;
      const deltaStr = delta === 0 ? C.ok(' ✅ ') :
                       Math.abs(delta) <= 1 ? C.warn(` ${delta > 0 ? '+' : ''}${delta} `) :
                                              C.danger(` ${delta > 0 ? '+' : ''}${delta} `);

      comparisonTbl.push([
        C.white(fmtTrigger(trigger)),
        C.accent(pCount.toString()),
        C.accent(lCount.toString()),
        deltaStr,
      ]);
    });

    console.log(C.accent('\n  📊 Comparación de Gatillos PAPER vs LIVE:'));
    console.log(comparisonTbl.toString());
  }
}

// ════════════════════════════════════════════════════════════════════════════
// ⏱️ SECCIÓN 5: CRONOBIOLOGÍA — DURACIÓN PROMEDIO
// ════════════════════════════════════════════════════════════════════════════
function section5_Chronobiology(paperTrades, liveTrades) {
  console.log(C.section('\n  ⏱️  SECCIÓN 5: CRONOBIOLOGÍA — DURACIÓN DE OPERACIONES'));
  console.log(thinLine());

  function calcStats(trades, label) {
    if (trades.length === 0) {
      console.log(C.dim(`     ${label}: Sin datos`));
      return { avg: 0, min: 0, max: 0, median: 0, count: 0 };
    }

    const durations = trades
      .map(t => parseFloat(t.durationMinutes))
      .filter(d => !isNaN(d) && d > 0);

    if (durations.length === 0) {
      console.log(C.dim(`     ${label}: Sin datos de duración válidos`));
      return { avg: 0, min: 0, max: 0, median: 0, count: 0 };
    }

    durations.sort((a, b) => a - b);
    const avg = durations.reduce((s, d) => s + d, 0) / durations.length;
    const min = durations[0];
    const max = durations[durations.length - 1];
    const median = durations[Math.floor(durations.length / 2)];

    return { avg, min, max, median, count: durations.length };
  }

  const paperStats = calcStats(paperTrades, 'PAPER');
  const liveStats = calcStats(liveTrades, 'LIVE');

  if (paperStats.count === 0 && liveStats.count === 0) {
    console.log(C.dim('\n     (Sin datos de cronobiología)'));
    return;
  }

  const tbl = milTable(
    ['MÉTRICA', 'PAPER (SIM)', 'LIVE (REAL)', 'DELTA'],
    [16, 18, 18, 18]
  );

  function fmtMin(m) {
    if (m >= 60) {
      const h = Math.floor(m / 60);
      const min = Math.round(m % 60);
      return `${h}h ${min}m`;
    }
    return `${m.toFixed(1)}m`;
  }

  function addRow(label, paperVal, liveVal, fmt = fmtMin) {
    const pStr = paperVal > 0 ? fmt(paperVal) : '—';
    const lStr = liveVal > 0 ? fmt(liveVal) : '—';
    const delta = (paperVal > 0 && liveVal > 0) ? fmt(Math.abs(paperVal - liveVal)) : '—';
    tbl.push([
      C.white(label),
      C.accent(pStr),
      C.accent(lStr),
      C.alpha(delta),
    ]);
  }

  addRow('Duración Media', paperStats.avg, liveStats.avg);
  addRow('Mediana', paperStats.median, liveStats.median);
  addRow('Más Corta', paperStats.min, liveStats.min);
  addRow('Más Larga', paperStats.max, liveStats.max);
  tbl.push([
    C.white('Num. Trades'),
    C.gold(paperStats.count.toString()),
    C.gold(liveStats.count.toString()),
    C.alpha(Math.abs(paperStats.count - liveStats.count).toString() || '—'),
  ]);

  console.log(tbl.toString());

  // Diagnóstico de cronobiología
  if (paperStats.avg > 0) {
    const avgMin = paperStats.avg;
    const chronoDiag = avgMin < 5  ? '⚡ SCALPING EXTREMO — Operaciones relámpago' :
                       avgMin < 15 ? '🏹 INTRADAY AGRESIVO — Trades cortos y rápidos' :
                       avgMin < 60 ? '⏳ SWING MODERADO — Manteniendo posiciones' :
                                     '🏦 POSICIONAL — Trades de larga duración';
    console.log(C.white(`\n     Diagnóstico Cronobiológico: ${chronoDiag}`));
  }
}

// ════════════════════════════════════════════════════════════════════════════
// 🏁 SECCIÓN 6: DIAGNÓSTICO FINAL Y VEREDICTO
// ════════════════════════════════════════════════════════════════════════════
function section6_FinalVerdict(data) {
  console.log(C.section('\n  🏁 SECCIÓN 6: DIAGNÓSTICO FINAL Y VEREDICTO'));
  console.log(thinLine());

  const { paperCapital, liveCapital, paperTrades, liveTrades, pairs } = data;

  const paperPnl = paperCapital - BASELINE_CAPITAL;
  const livePnl = liveCapital - BASELINE_CAPITAL;
  const totalTrades = paperTrades.length + liveTrades.length;
  const tradeDelta = Math.abs(paperTrades.length - liveTrades.length);

  // Puntuación de salud (0-100)
  let healthScore = 100;

  // Penalizar por divergencia de capital
  const capitalDivergencePct = paperPnl !== 0 ? Math.abs((livePnl - paperPnl) / Math.abs(paperPnl) * 100) : 0;
  if (capitalDivergencePct > 5) healthScore -= 30;
  else if (capitalDivergencePct > 2) healthScore -= 15;
  else if (capitalDivergencePct > 1) healthScore -= 5;

  // Penalizar por desbalance de trades
  if (tradeDelta > 3) healthScore -= 20;
  else if (tradeDelta > 1) healthScore -= 10;

  // Penalizar por slippage en pares
  if (pairs && pairs.length > 0) {
    const avgSlippage = pairs.reduce((sum, p) => sum + p.pnlSlippagePct, 0) / pairs.length;
    if (avgSlippage > 2) healthScore -= 20;
    else if (avgSlippage > 0.5) healthScore -= 10;
  }

  // ━━ Modo Francotirador: El sistema no debe ser castigado por tener disciplina ━━
  // Si no hay trades PERO el capital está intacto, el sistema está sano — solo espera.
  // Si no hay trades Y el capital se movió, eso es una anomalía grave.
  let idleMode = false;
  if (totalTrades === 0) {
    if (paperPnl === 0 && livePnl === 0) {
      // Cero trades y capital intacto: El sistema está sano, solo está esperando.
      healthScore = 100;
      idleMode = true;
    } else {
      // Cero trades pero el capital se movió sin registrar recibos (ANOMALÍA GRAVE)
      healthScore -= 50;
    }
  }

  healthScore = Math.max(0, healthScore);

  let verdict, verdictColor;

  if (idleMode) {
    verdict = '⏸️  SISTEMA EN STANDBY (IDLE) — Escuadrón en posición, esperando volatilidad';
    verdictColor = C.accent;
  } else {
    verdict = healthScore >= 90 ? '✅ SISTEMA SALUDABLE — El espejo PAPER/LIVE está alineado' :
              healthScore >= 70 ? '⚠️  SISTEMA FUNCIONAL — Divergencias menores detectadas' :
              healthScore >= 50 ? '🟡 SISTEMA DEGRADADO — Revisar desviaciones' :
                                  '🚨 SISTEMA COMPROMETIDO — Intervención requerida';
    verdictColor = healthScore >= 90 ? C.profit :
                   healthScore >= 70 ? C.warn :
                   healthScore >= 50 ? C.gold : C.crimson;
  }

  console.log(verdictColor(`  ${'█'.repeat(Math.floor(healthScore / 2))}${'░'.repeat(50 - Math.floor(healthScore / 2))} ${healthScore}/100`));
  console.log(verdictColor(`\n  VEREDICTO: ${verdict}`));

  console.log(C.white('\n  Métricas Clave:'));
  console.log(`    • Capital Mirror Delta:   ${capitalDivergencePct.toFixed(2)}% de divergencia`);
  console.log(`    • Trade Count Delta:      ${tradeDelta} trades de diferencia`);
  console.log(`    • PnL Neto PAPER:          ${fmtMoney(paperPnl)}`);
  console.log(`    • PnL Neto LIVE:           ${fmtMoney(livePnl)}`);
  console.log(`    • Total Trades Ejecutados:  ${totalTrades} (${paperTrades.length} PAPER + ${liveTrades.length} LIVE)`);

  if (pairs && pairs.length > 0) {
    const avgSlip = pairs.reduce((sum, p) => sum + p.pnlSlippagePct, 0) / pairs.length;
    console.log(`    • Slippage Promedio:       ${avgSlip.toFixed(4)}%`);
    console.log(`    • Pares Emparejados:       ${pairs.length}/${Math.max(paperTrades.length, liveTrades.length)}`);
  }

  // Recomendaciones
  console.log(C.section('\n  📋 RECOMENDACIONES:'));

  if (idleMode) {
    console.log(C.accent('    ⏸️  El sistema está en modo Standby (IDLE) — Sin operaciones nocturnas registradas.'));
    console.log(C.accent('    ⏸️  El escuadrón mantiene disciplina: capital intacto, cero disparos en falso.'));
    console.log(C.accent('    ⏸️  Ejecutar de nuevo cuando riskManager haya registrado trades.'));
    console.log(C.alpha('    💡 Comando: redis-cli LLEN audit:trade_history:paper  para verificar actividad.'));
  } else if (healthScore >= 90) {
    console.log(C.profit('    ✅ ¡Integración perfecta! El sistema PAPER/LIVE opera en paridad.'));
    console.log(C.profit('    ✅ El slippage está dentro de márgenes aceptables.'));
    console.log(C.profit('    ✅ Continuar con la configuración actual del bot.'));
  } else if (healthScore >= 70) {
    console.log(C.warn('    ⚠️  Verificar los trades no emparejados en LIVE.'));
    console.log(C.warn('    ⚠️  Monitorear el slippage en los próximos ciclos nocturnos.'));
    console.log(C.warn('    ⚠️  Considerar ajustar el offset de ejecución entre PAPER y LIVE.'));
  } else if (healthScore >= 50) {
    console.log(C.gold('    🟡 Investigar las desviaciones de precio de entrada/salida.'));
    console.log(C.gold('    🟡 Revisar la latencia entre la señal y la ejecución LIVE.'));
    console.log(C.gold('    🟡 Considerar usar limit orders en lugar de market orders.'));
  } else {
    console.log(C.crimson('    🚨 DIVERGENCIA CRÍTICA DETECTADA — Requiere intervención inmediata.'));
    console.log(C.crimson('    🚨 Ejecutar: redis-cli LRANGE audit:trade_history:live 0 -1 para inspección manual.'));
    console.log(C.crimson('    🚨 Comparar manualmente los recibos PAPER vs LIVE para identificar la fuente del desvío.'));
    console.log(C.crimson('    🚨 Verificar conectividad con el exchange y logs de error en el backend.'));
  }
}

// ════════════════════════════════════════════════════════════════════════════
// 📤 EXPORTACIÓN JSON/CSV + 💾 HEALTH SCORE EN REDIS + 📲 TELEGRAM ALERTS
// ════════════════════════════════════════════════════════════════════════════
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function generateJSON(data) {
  const { paperCapital, liveCapital, paperTrades, liveTrades, pairs, healthScore, verdict, idleMode } = data;
  const paperPnl = paperCapital - BASELINE_CAPITAL;
  const livePnl  = liveCapital  - BASELINE_CAPITAL;
  const paperPct = ((paperCapital - BASELINE_CAPITAL) / BASELINE_CAPITAL * 100);
  const livePct  = ((liveCapital  - BASELINE_CAPITAL) / BASELINE_CAPITAL * 100);

  // Trigger analysis
  const allTrades = [...paperTrades, ...liveTrades];
  const triggerCounts = {};
  for (const t of allTrades) {
    const trigger = t.trigger || 'UNKNOWN';
    if (!triggerCounts[trigger]) triggerCounts[trigger] = { count: 0, pnlTotal: 0 };
    triggerCounts[trigger].count++;
    triggerCounts[trigger].pnlTotal += parseFloat(t.pnl) || 0;
  }

  // Duration stats
  const durations = allTrades.map(t => parseFloat(t.durationMinutes)).filter(d => !isNaN(d) && d > 0);
  const avgDuration = durations.length > 0 ? durations.reduce((a, b) => a + b, 0) / durations.length : 0;

  // Slippage stats
  const avgSlippage = pairs && pairs.length > 0
    ? pairs.reduce((sum, p) => sum + p.pnlSlippagePct, 0) / pairs.length
    : 0;

  return {
    timestamp: new Date().toISOString(),
    version: '4.0',
    baseline: BASELINE_CAPITAL,
    capital: {
      paper: { value: paperCapital, pnl: paperPnl, pnlPercent: paperPct },
      live: { value: liveCapital, pnl: livePnl, pnlPercent: livePct },
      delta: { pnl: livePnl - paperPnl, percent: livePct - paperPct },
    },
    trades: {
      paperCount: paperTrades.length,
      liveCount: liveTrades.length,
      totalCount: allTrades.length,
      paper: paperTrades,
      live: liveTrades,
    },
    parity: {
      pairsMatched: pairs ? pairs.length : 0,
      avgSlippagePct: avgSlippage,
      pairs: pairs || [],
    },
    triggers: triggerCounts,
    chronobiology: {
      avgDurationMinutes: avgDuration,
      medianDurationMinutes: durations.length > 0 ? durations.sort((a, b) => a - b)[Math.floor(durations.length / 2)] : 0,
      minDurationMinutes: durations.length > 0 ? Math.min(...durations) : 0,
      maxDurationMinutes: durations.length > 0 ? Math.max(...durations) : 0,
    },
    health: {
      score: healthScore,
      verdict: verdict,
      idleMode: idleMode || false,
    },
  };
}

function generateCSV(data) {
  const json = generateJSON(data);
  const rows = [];
  // Header
  rows.push(['timestamp', 'symbol', 'mode', 'direction', 'entryPrice', 'exitPrice', 'pnlPercent', 'pnlAbsolute', 'trigger', 'durationMinutes', 'entryTime', 'exitTime']);
  // Paper trades
  for (const t of json.trades.paper) {
    rows.push([json.timestamp, t.symbol || '', 'PAPER', t.direction || '', t.entryPrice || '', t.exitPrice || '', t.pnl || '', t.pnlAbsolute || '', t.trigger || '', t.durationMinutes || '', t.entryTime || '', t.exitTime || '']);
  }
  // Live trades
  for (const t of json.trades.live) {
    rows.push([json.timestamp, t.symbol || '', 'LIVE', t.direction || '', t.entryPrice || '', t.exitPrice || '', t.pnl || '', t.pnlAbsolute || '', t.trigger || '', t.durationMinutes || '', t.entryTime || '', t.exitTime || '']);
  }
  return rows.map(r => r.map(cell => {
    const s = String(cell);
    return s.includes(',') || s.includes('"') ? `"${s.replace(/"/g, '""')}"` : s;
  }).join(','));
}

async function saveHealthScoreToRedis(data) {
  try {
    const json = generateJSON(data);
    await redis.set('audit:overnight:health_score', json.health.score.toString());
    await redis.set('audit:overnight:last_timestamp', Date.now().toString());
    await redis.set('audit:overnight:last_verdict', json.health.verdict);
    await redis.set('audit:overnight:last_report', JSON.stringify(json));
    await redis.set('audit:overnight:paper_capital', data.paperCapital.toString());
    await redis.set('audit:overnight:live_capital', data.liveCapital.toString());
    await redis.set('audit:overnight:trade_count_paper', data.paperTrades.length.toString());
    await redis.set('audit:overnight:trade_count_live', data.liveTrades.length.toString());
    await redis.set('audit:overnight:avg_slippage', (json.parity.avgSlippagePct || 0).toFixed(4));
    await redis.set('audit:overnight:avg_duration', (json.chronobiology.avgDurationMinutes || 0).toFixed(2));
    return true;
  } catch (err) {
    console.error(C.crimson(`  🚨 Error guardando Health Score en Redis: ${err.message}`));
    return false;
  }
}

async function sendTelegramAlert(data) {
  const TELEGRAM_BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN;
  const TELEGRAM_CHAT_ID = process.env.TELEGRAM_CHAT_ID;

  if (!TELEGRAM_BOT_TOKEN || !TELEGRAM_CHAT_ID) return false;

  const { paperCapital, liveCapital, paperTrades, liveTrades, healthScore, verdict } = data;
  const paperPnl = paperCapital - BASELINE_CAPITAL;
  const livePnl  = liveCapital  - BASELINE_CAPITAL;

  const emoji = healthScore >= 90 ? '✅' : healthScore >= 70 ? '⚠️' : healthScore >= 50 ? '🟡' : '🚨';

  const message = [
    `${emoji} ETHERAI Overnight Audit`,
    `Health: ${healthScore}/100`,
    `PAPER: $${paperCapital.toFixed(2)} (${paperPnl >= 0 ? '+' : ''}${paperPnl.toFixed(2)})`,
    `LIVE: $${liveCapital.toFixed(2)} (${livePnl >= 0 ? '+' : ''}${livePnl.toFixed(2)})`,
    `Trades: ${paperTrades.length}P / ${liveTrades.length}L`,
    `Verdict: ${verdict}`,
  ].join('\n');

  try {
    const url = `https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendMessage`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: TELEGRAM_CHAT_ID, text: message, parse_mode: 'HTML' }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

// ════════════════════════════════════════════════════════════════════════════
// 🚀 MAIN — PUNTO DE ENTRADA
// ════════════════════════════════════════════════════════════════════════════
async function main() {
  const startTime = Date.now();
  const reportTime = format(new Date(), "yyyy-MM-dd HH:mm:ss");

  // ━━ Modo silencioso para JSON/CSV ━━
  const isSilent = FLAGS.json || FLAGS.csv;

  // Banner principal (solo modo interactivo)
  if (!isSilent) {
    console.clear();
    console.log(C.border('╔' + '═'.repeat(W - 2) + '╗'));
    console.log(C.border('║') + C.header(centerText('⚔️  ETHERAI SHADOW MIRROR AUDIT v4.0 ⚔️')) + C.border('║'));
    console.log(C.border('║') + C.neuro(centerText('REPORTE FORENSE DE PARIDAD — PAPER vs LIVE')) + C.border('║'));
    console.log(C.border('║') + C.dim(centerText(`Generado: ${reportTime} UTC`)) + C.border('║'));
    console.log(C.border('║') + C.alpha(centerText(`Baseline: $${BASELINE_CAPITAL.toFixed(2)} | Redis: ${REDIS_HOST}:${REDIS_PORT}`)) + C.border('║'));
    console.log(C.border('╚' + '═'.repeat(W - 2) + '╝'));
    console.log(bannerLine());
  }

  // Conectar a Redis
  if (!isSilent) console.log(C.accent('  🔗 Conectando a Redis...'));
  try {
    await redis.connect();
    if (!isSilent) {
      const pong = await redis.ping();
      console.log(C.profit(`  ✅ Redis ${pong} — ${REDIS_HOST}:${REDIS_PORT}\n`));
    }
  } catch (err) {
    if (isSilent) {
      process.stderr.write(`FATAL: Cannot connect to Redis ${REDIS_HOST}:${REDIS_PORT}: ${err.message}\n`);
      process.exit(1);
    }
    console.error(C.crimson(`  🚨 ERROR: No se pudo conectar a Redis en ${REDIS_HOST}:${REDIS_PORT}`));
    console.error(C.crimson(`  🚨 ${err.message}`));
    console.error(C.warn('  💡 Ejecuta: redis-server o docker-compose -f docker-compose.redis.yml up -d'));
    process.exit(1);
  }

  // ── Extracción de datos ──
  if (!isSilent) console.log(C.accent('  📡 Extrayendo datos forenses de Redis...'));

  const [
    paperCapitalRaw,
    liveCapitalRaw,
    paperHistoryRaw,
    liveHistoryRaw,
  ] = await Promise.all([
    redis.get('executor:paper:capital'),
    redis.get('executor:live:capital'),
    redis.lrange('audit:trade_history:paper', 0, -1),
    redis.lrange('audit:trade_history:live', 0, -1),
  ]);

  // Parsear capital
  const paperCapital = parseFloat(paperCapitalRaw) || BASELINE_CAPITAL;
  const liveCapital  = parseFloat(liveCapitalRaw) || BASELINE_CAPITAL;

  // Parsear historiales
  const paperTrades = paperHistoryRaw
    .map(t => { try { return JSON.parse(t); } catch { return null; } })
    .filter(Boolean);

  const liveTrades = liveHistoryRaw
    .map(t => { try { return JSON.parse(t); } catch { return null; } })
    .filter(Boolean);

  if (!isSilent) {
    console.log(C.profit(`  ✅ ${paperTrades.length} recibos PAPER extraídos`));
    console.log(C.profit(`  ✅ ${liveTrades.length} recibos LIVE extraídos`));
    console.log(C.profit(`  ✅ Capital PAPER: $${paperCapital.toFixed(2)} | Capital LIVE: $${liveCapital.toFixed(2)}\n`));
  }

  // ── Emparejar trades para análisis de paridad ──
  const pairs = matchTrades(paperTrades, liveTrades);

  // ━━ Calcular Health Score para todas las exportaciones ━━
  const totalTrades = paperTrades.length + liveTrades.length;
  const tradeDelta = Math.abs(paperTrades.length - liveTrades.length);
  const paperPnl = paperCapital - BASELINE_CAPITAL;
  const livePnl  = liveCapital  - BASELINE_CAPITAL;
  const capitalDivergencePct = paperPnl !== 0 ? Math.abs((livePnl - paperPnl) / paperPnl * 100) : 0;

  let healthScore = 100;
  if (capitalDivergencePct > 5) healthScore -= 30;
  else if (capitalDivergencePct > 2) healthScore -= 15;
  else if (capitalDivergencePct > 1) healthScore -= 5;
  if (tradeDelta > 3) healthScore -= 20;
  else if (tradeDelta > 1) healthScore -= 10;
  if (pairs && pairs.length > 0) {
    const avgSlippage = pairs.reduce((sum, p) => sum + p.pnlSlippagePct, 0) / pairs.length;
    if (avgSlippage > 2) healthScore -= 20;
    else if (avgSlippage > 0.5) healthScore -= 10;
  }
  let idleMode = false;
  let verdict, verdictColor;
  if (totalTrades === 0 && paperPnl === 0 && livePnl === 0) {
    healthScore = 100;
    idleMode = true;
    verdict = '⏸️  SISTEMA EN STANDBY (IDLE) — Escuadrón en posición, esperando volatilidad';
    verdictColor = 'accent';
  } else {
    if (totalTrades === 0 && (paperPnl !== 0 || livePnl !== 0)) healthScore -= 50;
    healthScore = Math.max(0, healthScore);
    verdict = healthScore >= 90 ? '✅ SISTEMA SALUDABLE — El espejo PAPER/LIVE está alineado' :
              healthScore >= 70 ? '⚠️  SISTEMA FUNCIONAL — Divergencias menores detectadas' :
              healthScore >= 50 ? '🟡 SISTEMA DEGRADADO — Revisar desviaciones' :
                                  '🚨 SISTEMA COMPROMETIDO — Intervención requerida';
  }

  const dataForExport = {
    paperCapital, liveCapital, paperTrades, liveTrades, pairs,
    healthScore, verdict, idleMode,
  };

  // ━━ MODO JSON ━━
  if (FLAGS.json) {
    const jsonData = generateJSON(dataForExport);
    if (FLAGS.output) {
      fs.writeFileSync(FLAGS.output, JSON.stringify(jsonData, null, 2));
      if (!isSilent) console.log(C.profit(`  ✅ Reporte JSON guardado en: ${FLAGS.output}`));
    } else {
      process.stdout.write(JSON.stringify(jsonData, null, 2));
    }
    await saveHealthScoreToRedis(dataForExport);
    if (healthScore < 70) await sendTelegramAlert(dataForExport);
    await redis.quit();
    process.exit(0);
  }

  // ━━ MODO CSV ━━
  if (FLAGS.csv) {
    const csvData = generateCSV(dataForExport);
    if (FLAGS.output) {
      fs.writeFileSync(FLAGS.output, csvData);
      if (!isSilent) console.log(C.profit(`  ✅ Reporte CSV guardado en: ${FLAGS.output}`));
    } else {
      process.stdout.write(csvData + '\n');
    }
    await saveHealthScoreToRedis(dataForExport);
    if (healthScore < 70) await sendTelegramAlert(dataForExport);
    await redis.quit();
    process.exit(0);
  }

  // ── Renderizar secciones (modo interactivo) ──
  section1_CapitalDelta(paperCapital, liveCapital);
  section2_ForensicExtraction(paperTrades, liveTrades);
  section3_ParityAnalysis(paperTrades, liveTrades);
  section4_TriggerAnalysis(paperTrades, liveTrades);
  section5_Chronobiology(paperTrades, liveTrades);
  section6_FinalVerdict(dataForExport);

  // ━━ Guardar Health Score en Redis ━━
  const saved = await saveHealthScoreToRedis(dataForExport);
  if (saved) {
    console.log(C.dim(centerText(`💾 Health Score guardado en Redis: audit:overnight:*`)));
  }

  // ━━ Alerta Telegram ━━
  if (healthScore < 70 && !idleMode) {
    const sent = await sendTelegramAlert(dataForExport);
    if (sent) {
      console.log(C.warn(centerText(`📲 Alerta Telegram enviada (Health Score: ${healthScore}/100)`)));
    }
  }

  // ── Pie de reporte ──
  const elapsed = ((Date.now() - startTime) / 1000).toFixed(2);
  console.log(spacer(1));
  console.log(bannerLine());
  console.log(C.dim(centerText(`Reporte generado en ${elapsed}s | EtherAI AgentTrade OS v4.0 | Shadow Mirror Audit`)));
  console.log(C.dim(centerText(`Comando: npm run audit:overnight [-- --baseline <monto>] [--json] [--csv] [--watch]`)));
  console.log(C.border('╚' + '═'.repeat(W - 2) + '╝'));

  // ── Cerrar conexión ──
  await redis.quit();

  // ━━ MODO WATCH ━━
  if (FLAGS.watch) {
    const REFRESH_MS = 30000; // 30 segundos
    console.log(C.accent(`\n  🔄 Modo WATCH activo — Actualizando cada ${REFRESH_MS/1000}s... (Ctrl+C para salir)\n`));
    const watchLoop = async () => {
      try {
        await redis.connect().catch(() => {});
        const [pc, lc, ph, lh] = await Promise.all([
          redis.get('executor:paper:capital'),
          redis.get('executor:live:capital'),
          redis.lrange('audit:trade_history:paper', 0, -1),
          redis.lrange('audit:trade_history:live', 0, -1),
        ]);
        const pCap = parseFloat(pc) || BASELINE_CAPITAL;
        const lCap = parseFloat(lc) || BASELINE_CAPITAL;
        const pTrades = ph.map(t => { try { return JSON.parse(t); } catch { return null; } }).filter(Boolean);
        const lTrades = lh.map(t => { try { return JSON.parse(t); } catch { return null; } }).filter(Boolean);
        const wPairs = matchTrades(pTrades, lTrades);

        console.clear();
        section1_CapitalDelta(pCap, lCap);
        console.log(C.dim(centerText(`[${format(new Date(), 'HH:mm:ss')}] Watch Mode — ${REFRESH_MS/1000}s — Ctrl+C para salir`)));
        await redis.quit().catch(() => {});
      } catch (err) {
        console.error(C.crimson(`[WATCH] Error: ${err.message}`));
      }
    };
    setInterval(watchLoop, REFRESH_MS);
  } else {
    process.exit(0);
  }
}

// ━━ Parsear argumentos ━━
const FLAGS = { json: false, csv: false, watch: false, output: null };
const args = process.argv.slice(2);
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--baseline' && args[i + 1]) {
    process.env.BASELINE_CAPITAL = args[i + 1];
    i++;
  }
  if (args[i] === '--redis-host' && args[i + 1]) {
    process.env.REDIS_HOST = args[i + 1];
    i++;
  }
  if (args[i] === '--redis-port' && args[i + 1]) {
    process.env.REDIS_PORT = args[i + 1];
    i++;
  }
  if (args[i] === '--json') FLAGS.json = true;
  if (args[i] === '--csv') FLAGS.csv = true;
  if (args[i] === '--watch') FLAGS.watch = true;
  if (args[i] === '--output' && args[i + 1]) {
    FLAGS.output = args[i + 1];
    i++;
  }
}

main().catch(err => {
  console.error(C.crimson(`\n  🚨 ERROR FATAL: ${err.message}`));
  console.error(C.crimson(`  ${err.stack}`));
  redis.quit().catch(() => {});
  process.exit(1);
});