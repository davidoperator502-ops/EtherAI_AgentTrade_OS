/**
 * ETHERAI QUANTUM DASHBOARD V2 — INSTITUTIONAL SMC EDITION
 * =========================================================
 * UX/UI Terminal Designer & Lead Quant Analyst
 * 
 * Three-panel HUD:
 *   1. SETUP SNIPER EN CURSO   — Pending predictions with SMC signal reason
 *   2. AUDITORÍA DE PRECISIÓN  — Resolved predictions history with outcome
 *   3. SMC INTELLIGENCE MATRIX — Live Order Block / FVG / Sweep telemetry
 * 
 * Reads from Redis:
 *   foresight:predictions:pending   → Pending predictions (with `reason`)
 *   foresight:predictions:resolved  → Judged predictions   (with `reason`)
 *   foresight:stats                 → Global accuracy metrics
 *   smc:orderblocks:{symbol}        → Live Order Block data
 *   smc:fvgs:{symbol}               → Live Fair Value Gap data
 *   smc:sweeps:{symbol}             → Live Liquidity Sweep data
 *   smc:meta:{symbol}               → Metadata/timestamps
 * 
 * Refresh: 5 seconds, flicker-free (process.stdout.write '\x1Bc')
 */

const Redis = require('ioredis');

// ═══════════════════════════════════════════════════
//  ANSI COLOR PALETTE — Zinc-950 terminal aesthetic
// ═══════════════════════════════════════════════════
const C = {
    // Reset
    R: "\x1b[0m",
    // Modifiers
    B: "\x1b[1m",       // Bold/Bright
    D: "\x1b[2m",       // Dim
    U: "\x1b[4m",       // Underline
    // Foreground — Institutional palette
    white:   "\x1b[97m",
    zinc:    "\x1b[38;5;244m",
    zincDk:  "\x1b[38;5;240m",
    zincLt:  "\x1b[38;5;250m",
    emerald: "\x1b[38;5;82m",
    green:   "\x1b[38;5;46m",
    red:     "\x1b[38;5;196m",
    crimson: "\x1b[38;5;160m",
    gold:    "\x1b[38;5;220m",
    amber:   "\x1b[38;5;214m",
    cyan:    "\x1b[38;5;45m",
    blue:    "\x1b[38;5;39m",
    magenta: "\x1b[38;5;201m",
    purple:  "\x1b[38;5;141m",
    orange:  "\x1b[38;5;208m",
    // Background
    bgDark:  "\x1b[48;5;232m",
    bgZinc:  "\x1b[48;5;235m",
};

// ═══════════════════════════════════════════════════
//  REDIS
// ═══════════════════════════════════════════════════
const redis = new Redis({
    host: process.env.REDIS_HOST || '127.0.0.1',
    port: parseInt(process.env.REDIS_PORT) || 6379,
    maxRetriesPerRequest: 3,
    retryStrategy: (times) => Math.min(times * 100, 2000),
    enableReadyCheck: true,
    lazyConnect: false
});

redis.on('error', () => {}); // Suppress noisy reconnects

// Symbols tracked by the SMC Order Flow engine
const SMC_SYMBOLS = (process.env.SYMBOLS_CRYPTO ||
    'BTCUSDT,ETHUSDT,SOLUSDT,XRPUSDT,DOGEUSDT,ADAUSDT,AVAXUSDT,LINKUSDT,BNBUSDT,DOTUSDT'
).split(',').slice(0, 10);

// ═══════════════════════════════════════════════════
//  HELPERS
// ═══════════════════════════════════════════════════

/** Strip ANSI escape sequences for accurate string-length measurement */
function stripAnsi(str) {
    return str.replace(/\x1b\[[0-9;]*m/g, '');
}

/** Pad a string (may contain ANSI codes) to exactly `width` visible chars, right-aligned */
function padR(str, width) {
    const visible = stripAnsi(str).length;
    const need = width - visible;
    return need > 0 ? str + ' '.repeat(need) : str;
}

/** Pad a string left-aligned (right-padded with spaces) */
function padL(str, width) {
    const visible = stripAnsi(str).length;
    const need = width - visible;
    return need > 0 ? ' '.repeat(need) + str : str;
}

/** Center a string */
function center(str, width) {
    const visible = stripAnsi(str).length;
    const total = width - visible;
    if (total <= 0) return str;
    const left = Math.floor(total / 2);
    const right = total - left;
    return ' '.repeat(left) + str + ' '.repeat(right);
}

/** Relative time helper */
function relativeTime(timestamp) {
    const diff = timestamp - Date.now();
    const mins = Math.floor(Math.abs(diff) / 60000);
    const secs = Math.floor((Math.abs(diff) % 60000) / 1000);
    if (diff > 0) return `en ${mins}m${secs}s`;
    return `hace ${mins}m`;
}

/** Format price dynamically based on magnitude */
function fmtPrice(p) {
    const n = parseFloat(p);
    if (isNaN(n)) return '—';
    if (n >= 1000) return n.toFixed(2);
    if (n >= 1) return n.toFixed(4);
    return n.toFixed(6);
}

/** Strength bar like ▓▓▓░░ for 0..1 float */
function strengthBar(val, width = 5) {
    const v = Math.max(0, Math.min(1, val || 0));
    const filled = Math.round(v * width);
    return '▓'.repeat(filled) + '░'.repeat(width - filled);
}

/** SMC reason → shortened badge with color */
function smcBadge(direction, reason) {
    const dir = (direction || '').toUpperCase();
    const dirColor = dir === 'LONG' ? C.emerald : C.red;
    const dirIcon = dir === 'LONG' ? '▲' : '▼';

    // Normalize the reason text
    let tag = reason || 'Phase 1';

    // Shorten common patterns for table fit
    const SHORT_MAP = {
        '🏹 SNIPER: Bullish Liquidity Sweep': '🏹 Sweep',
        '🏹 SNIPER: Bearish Liquidity Sweep': '🏹 Sweep',
        'Bullish Liquidity Sweep': '🏹 Sweep',
        'Bearish Liquidity Sweep': '🏹 Sweep',
        'Bullish Order Block': '🧱 OB',
        'Bearish Order Block': '🧱 OB',
        'Bullish FVG': '⚡ FVG',
        'Bearish FVG': '⚡ FVG',
    };

    // Match against known keys
    for (const [key, short] of Object.entries(SHORT_MAP)) {
        if (tag.includes(key)) {
            tag = short;
            break;
        }
    }

    return `${dirColor}${C.B}${dirIcon} ${dir}${C.R} ${C.zinc}(${C.R}${C.white}${tag}${C.R}${C.zinc})${C.R}`;
}

/** Extract SMC reason from a prediction object (handles multiple field names) */
function extractReason(obj) {
    return obj.reason || obj.smcReason || obj.signalType || obj.smcSignal || null;
}

// ═══════════════════════════════════════════════════
//  BOX-DRAWING TOOLKIT
// ═══════════════════════════════════════════════════
const BOX = {
    tl: '╔', tr: '╗', bl: '╚', br: '╝',
    h: '═', v: '║',
    tl2: '┌', tr2: '┐', bl2: '└', br2: '┘',
    h2: '─', v2: '│',
    cross: '┼', tDown: '┬', tUp: '┴', tLeft: '┤', tRight: '├',
};

function hLine(w, char = BOX.h2) {
    return C.zincDk + char.repeat(w) + C.R;
}

// ═══════════════════════════════════════════════════
//  RENDER ENGINE
// ═══════════════════════════════════════════════════
async function render() {
    try {
        // ── 1. FETCH ALL DATA ───────────────────────────
        const [statsRaw, pendingRaw, resolvedRaw] = await Promise.all([
            redis.get('foresight:stats'),
            redis.hgetall('foresight:predictions:pending'),
            redis.hgetall('foresight:predictions:resolved')
        ]);

        const stats = statsRaw
            ? JSON.parse(statsRaw)
            : { totalJudged: 0, totalCorrect: 0, totalPnl: 0, totalRmse: 0 };

        const pending = Object.values(pendingRaw || {})
            .map(v => { try { return JSON.parse(v); } catch { return null; } })
            .filter(Boolean)
            .sort((a, b) => a.targetTimestamp - b.targetTimestamp);

        const resolved = Object.values(resolvedRaw || {})
            .map(v => { try { return JSON.parse(v); } catch { return null; } })
            .filter(Boolean)
            .sort((a, b) => (b.judgedAt || 0) - (a.judgedAt || 0))
            .slice(0, 10);

        // Fetch SMC intelligence for each symbol
        const smcIntel = {};
        for (const sym of SMC_SYMBOLS) {
            try {
                const [obRaw, fvgRaw, sweepRaw, metaRaw] = await Promise.all([
                    redis.get(`smc:orderblocks:${sym}`),
                    redis.get(`smc:fvgs:${sym}`),
                    redis.get(`smc:sweeps:${sym}`),
                    redis.get(`smc:meta:${sym}`)
                ]);

                const obs = obRaw ? JSON.parse(obRaw) : { bullish: [], bearish: [] };
                const fvgs = fvgRaw ? JSON.parse(fvgRaw) : [];
                const sweeps = sweepRaw ? JSON.parse(sweepRaw) : [];
                const meta = metaRaw ? JSON.parse(metaRaw) : {};

                smcIntel[sym] = {
                    bullOB: obs.bullish?.length || 0,
                    bearOB: obs.bearish?.length || 0,
                    topOBStrength: obs.bullish?.[0]?.strength || obs.bearish?.[0]?.strength || 0,
                    fvgBull: fvgs.filter(f => f.type === 'bullish' && !f.filled).length,
                    fvgBear: fvgs.filter(f => f.type === 'bearish' && !f.filled).length,
                    sweepBull: sweeps.filter(s => s.type === 'bullish_sweep').length,
                    sweepBear: sweeps.filter(s => s.type === 'bearish_sweep').length,
                    updatedAt: meta.updatedAt ? parseInt(meta.updatedAt) : null
                };
            } catch {
                smcIntel[sym] = null;
            }
        }

        // ── 2. COMPUTE METRICS ──────────────────────────
        const winRate = stats.totalJudged > 0
            ? (stats.totalCorrect / stats.totalJudged * 100).toFixed(1)
            : '0.0';
        const avgRmse = stats.totalJudged > 0
            ? (stats.totalRmse / stats.totalJudged).toFixed(4)
            : '0.0000';
        const pnlColor = stats.totalPnl >= 0 ? C.emerald : C.red;
        const wrColor = parseFloat(winRate) >= 55 ? C.emerald
            : parseFloat(winRate) >= 40 ? C.gold : C.red;

        // ── 3. ANTI-FLICKER CLEAR ───────────────────────
        process.stdout.write('\x1Bc');

        const W = 96; // total HUD width

        // ══════════════════════════════════════════════════
        //  HEADER — INSTITUTIONAL BANNER
        // ══════════════════════════════════════════════════
        const now = new Date();
        const timeStr = now.toISOString().slice(11, 19);

        console.log('');
        console.log(`  ${C.cyan}${C.B}${BOX.tl}${BOX.h.repeat(W - 2)}${BOX.tr}${C.R}`);
        console.log(`  ${C.cyan}${C.B}${BOX.v}${C.R} ${C.cyan}${C.B}⟁  ETHERAI QUANTUM DASHBOARD${C.R}  ${C.zincDk}│${C.R}  ${C.white}${C.B}V2.0 INSTITUTIONAL SMC HUD${C.R}  ${C.zincDk}│${C.R}  ${C.zinc}${timeStr} UTC${C.R}  ${C.zincDk}│${C.R}  ${C.green}${C.B}● ONLINE${C.R}   ${C.cyan}${C.B}${BOX.v}${C.R}`);
        console.log(`  ${C.cyan}${C.B}${BOX.bl}${BOX.h.repeat(W - 2)}${BOX.br}${C.R}`);

        // ── METRICS RIBBON ──────────────────────────────
        const pnlStr = `$${(stats.totalPnl || 0).toFixed(2)}`;
        console.log(`  ${C.zinc}${BOX.tl2}${BOX.h2.repeat(W - 2)}${BOX.tr2}${C.R}`);
        console.log(`  ${C.zinc}${BOX.v2}${C.R}  ${C.white}WIN RATE ${wrColor}${C.B}${winRate}%${C.R}   ${C.zincDk}│${C.R}   ${C.white}PNL VIRTUAL ${pnlColor}${C.B}${pnlStr}${C.R}   ${C.zincDk}│${C.R}   ${C.white}TRADES ${C.gold}${C.B}${stats.totalJudged}${C.R}   ${C.zincDk}│${C.R}   ${C.white}RMSE ${C.zinc}${avgRmse}${C.R}   ${C.zincDk}│${C.R}   ${C.white}PENDING ${C.cyan}${C.B}${pending.length}${C.R}  ${C.zinc}${BOX.v2}${C.R}`);
        console.log(`  ${C.zinc}${BOX.bl2}${BOX.h2.repeat(W - 2)}${BOX.br2}${C.R}`);

        // ══════════════════════════════════════════════════
        //  TABLE 1 — SETUP SNIPER EN CURSO (PENDING)
        // ══════════════════════════════════════════════════
        //  Columns: ACTIVO(10) | SMC SIGNAL(24) | ENTRADA(12) | TP(12) | SL(12) | ETA(10)
        const COL = { sym: 10, signal: 24, entry: 12, tp: 12, sl: 12, eta: 10 };
        const TW = COL.sym + COL.signal + COL.entry + COL.tp + COL.sl + COL.eta + 7; // +7 for separators

        console.log('');
        console.log(`  ${C.white}${C.B} 🏹 SETUP SNIPER EN CURSO (SMC)${C.R}`);

        // Header row
        console.log(`  ${C.zinc}${BOX.tl2}${BOX.h2.repeat(COL.sym)}${BOX.tDown}${BOX.h2.repeat(COL.signal)}${BOX.tDown}${BOX.h2.repeat(COL.entry)}${BOX.tDown}${BOX.h2.repeat(COL.tp)}${BOX.tDown}${BOX.h2.repeat(COL.sl)}${BOX.tDown}${BOX.h2.repeat(COL.eta)}${BOX.tr2}${C.R}`);
        console.log(`  ${C.zinc}${BOX.v2}${C.R}${padR(`${C.white} ACTIVO`, COL.sym)}${C.zinc}${BOX.v2}${C.R}${padR(`${C.white} SMC SIGNAL`, COL.signal)}${C.zinc}${BOX.v2}${C.R}${padR(`${C.white}   ENTRADA`, COL.entry)}${C.zinc}${BOX.v2}${C.R}${padR(`${C.white}      TP`, COL.tp)}${C.zinc}${BOX.v2}${C.R}${padR(`${C.white}      SL`, COL.sl)}${C.zinc}${BOX.v2}${C.R}${padR(`${C.white}   ETA`, COL.eta)}${C.zinc}${BOX.v2}${C.R}`);
        console.log(`  ${C.zinc}${BOX.tRight}${BOX.h2.repeat(COL.sym)}${BOX.cross}${BOX.h2.repeat(COL.signal)}${BOX.cross}${BOX.h2.repeat(COL.entry)}${BOX.cross}${BOX.h2.repeat(COL.tp)}${BOX.cross}${BOX.h2.repeat(COL.sl)}${BOX.cross}${BOX.h2.repeat(COL.eta)}${BOX.tLeft}${C.R}`);

        if (pending.length === 0) {
            const emptyMsg = `${C.D}Esperando señal institucional del enjambre...${C.R}`;
            console.log(`  ${C.zinc}${BOX.v2}${C.R}  ${emptyMsg}${' '.repeat(Math.max(0, TW - 48))}${C.zinc}${BOX.v2}${C.R}`);
        } else {
            for (const p of pending.slice(0, 12)) {
                const reason = extractReason(p);
                const badge = smcBadge(p.direction, reason);
                const eta = relativeTime(p.targetTimestamp);
                const etaColor = (p.targetTimestamp - Date.now()) <= 0 ? C.green : C.amber;
                const sym = (p.symbol || '???').replace('USDT', '');

                const row = `  ${C.zinc}${BOX.v2}${C.R}`
                    + `${padR(` ${C.white}${sym}`, COL.sym)}`
                    + `${C.zinc}${BOX.v2}${C.R}`
                    + `${padR(` ${badge}`, COL.signal)}`
                    + `${C.zinc}${BOX.v2}${C.R}`
                    + `${padL(`${C.white}${fmtPrice(p.entryPrice)} `, COL.entry)}`
                    + `${C.zinc}${BOX.v2}${C.R}`
                    + `${padL(`${C.emerald}${fmtPrice(p.tpPrice)} `, COL.tp)}`
                    + `${C.zinc}${BOX.v2}${C.R}`
                    + `${padL(`${C.red}${fmtPrice(p.slPrice)} `, COL.sl)}`
                    + `${C.zinc}${BOX.v2}${C.R}`
                    + `${padL(`${etaColor}${eta} `, COL.eta)}`
                    + `${C.zinc}${BOX.v2}${C.R}`;

                console.log(row);
            }
        }

        console.log(`  ${C.zinc}${BOX.bl2}${BOX.h2.repeat(COL.sym)}${BOX.tUp}${BOX.h2.repeat(COL.signal)}${BOX.tUp}${BOX.h2.repeat(COL.entry)}${BOX.tUp}${BOX.h2.repeat(COL.tp)}${BOX.tUp}${BOX.h2.repeat(COL.sl)}${BOX.tUp}${BOX.h2.repeat(COL.eta)}${BOX.br2}${C.R}`);

        // ══════════════════════════════════════════════════
        //  TABLE 2 — AUDITORÍA DE PRECISIÓN (RESOLVED)
        // ══════════════════════════════════════════════════
        //  Columns: ACTIVO(10) | SMC RESULT(24) | PNL USD(12) | OUTCOME(10) | PRECISION(10)
        const COL2 = { sym: 10, signal: 24, pnl: 12, outcome: 12, acc: 12 };

        console.log('');
        console.log(`  ${C.white}${C.B} ⚖️  AUDITORÍA DE PRECISIÓN (RESOLVED)${C.R}`);

        console.log(`  ${C.zinc}${BOX.tl2}${BOX.h2.repeat(COL2.sym)}${BOX.tDown}${BOX.h2.repeat(COL2.signal)}${BOX.tDown}${BOX.h2.repeat(COL2.pnl)}${BOX.tDown}${BOX.h2.repeat(COL2.outcome)}${BOX.tDown}${BOX.h2.repeat(COL2.acc)}${BOX.tr2}${C.R}`);
        console.log(`  ${C.zinc}${BOX.v2}${C.R}${padR(`${C.white} ACTIVO`, COL2.sym)}${C.zinc}${BOX.v2}${C.R}${padR(`${C.white} SMC RESULT`, COL2.signal)}${C.zinc}${BOX.v2}${C.R}${padR(`${C.white}   PNL USD`, COL2.pnl)}${C.zinc}${BOX.v2}${C.R}${padR(`${C.white}  OUTCOME`, COL2.outcome)}${C.zinc}${BOX.v2}${C.R}${padR(`${C.white} PRECISIÓN`, COL2.acc)}${C.zinc}${BOX.v2}${C.R}`);
        console.log(`  ${C.zinc}${BOX.tRight}${BOX.h2.repeat(COL2.sym)}${BOX.cross}${BOX.h2.repeat(COL2.signal)}${BOX.cross}${BOX.h2.repeat(COL2.pnl)}${BOX.cross}${BOX.h2.repeat(COL2.outcome)}${BOX.cross}${BOX.h2.repeat(COL2.acc)}${BOX.tLeft}${C.R}`);

        if (resolved.length === 0) {
            console.log(`  ${C.zinc}${BOX.v2}${C.R}  ${C.D}Historial purgado. Esperando maduración de predicciones...${C.R}${' '.repeat(12)}${C.zinc}${BOX.v2}${C.R}`);
        } else {
            for (const r of resolved) {
                const reason = extractReason(r);
                const badge = smcBadge(r.direction, reason);
                const pnlVal = parseFloat(r.pnlUSD || 0);
                const pnlStr = (pnlVal >= 0 ? '+' : '') + pnlVal.toFixed(2);
                const pnlC = pnlVal >= 0 ? C.emerald : C.red;

                // Outcome badge
                let outcomeStr = r.outcome || 'HOLD';
                let outcomeC = C.zinc;
                if (outcomeStr === 'TP_HIT') { outcomeC = C.emerald; outcomeStr = '🎯 TP_HIT'; }
                else if (outcomeStr === 'SL_HIT') { outcomeC = C.red; outcomeStr = '💀 SL_HIT'; }
                else if (outcomeStr === 'HOLDING') { outcomeC = C.amber; outcomeStr = '⏳ HOLD'; }

                // Accuracy
                const accStr = r.directionCorrect ? `${C.emerald}✅ YES` : `${C.red}❌ NO`;
                const sym = (r.symbol || '???').replace('USDT', '');

                const row = `  ${C.zinc}${BOX.v2}${C.R}`
                    + `${padR(` ${C.white}${sym}`, COL2.sym)}`
                    + `${C.zinc}${BOX.v2}${C.R}`
                    + `${padR(` ${badge}`, COL2.signal)}`
                    + `${C.zinc}${BOX.v2}${C.R}`
                    + `${padL(`${pnlC}${C.B}${pnlStr} `, COL2.pnl)}`
                    + `${C.zinc}${BOX.v2}${C.R}`
                    + `${padR(` ${outcomeC}${outcomeStr}`, COL2.outcome)}`
                    + `${C.zinc}${BOX.v2}${C.R}`
                    + `${padR(` ${accStr}`, COL2.acc)}`
                    + `${C.zinc}${BOX.v2}${C.R}`;

                console.log(row);
            }
        }

        console.log(`  ${C.zinc}${BOX.bl2}${BOX.h2.repeat(COL2.sym)}${BOX.tUp}${BOX.h2.repeat(COL2.signal)}${BOX.tUp}${BOX.h2.repeat(COL2.pnl)}${BOX.tUp}${BOX.h2.repeat(COL2.outcome)}${BOX.tUp}${BOX.h2.repeat(COL2.acc)}${BOX.br2}${C.R}`);

        // ══════════════════════════════════════════════════
        //  TABLE 3 — SMC INTELLIGENCE MATRIX
        // ══════════════════════════════════════════════════
        //  Live OB / FVG / Sweep data per symbol
        //  Columns: ACTIVO(10) | OB Bull(7) | OB Bear(7) | FVG Bull(8) | FVG Bear(8) | SWEEP(10) | STRENGTH(8) | AGO(10)
        const COL3 = { sym: 10, oBull: 7, oBear: 7, fBull: 8, fBear: 8, sweep: 10, str: 8, ago: 10 };

        console.log('');
        console.log(`  ${C.white}${C.B} 🧠 SMC INTELLIGENCE MATRIX (LIVE)${C.R}`);

        console.log(`  ${C.zinc}${BOX.tl2}${BOX.h2.repeat(COL3.sym)}${BOX.tDown}${BOX.h2.repeat(COL3.oBull)}${BOX.tDown}${BOX.h2.repeat(COL3.oBear)}${BOX.tDown}${BOX.h2.repeat(COL3.fBull)}${BOX.tDown}${BOX.h2.repeat(COL3.fBear)}${BOX.tDown}${BOX.h2.repeat(COL3.sweep)}${BOX.tDown}${BOX.h2.repeat(COL3.str)}${BOX.tDown}${BOX.h2.repeat(COL3.ago)}${BOX.tr2}${C.R}`);
        console.log(`  ${C.zinc}${BOX.v2}${C.R}${padR(`${C.white} ACTIVO`, COL3.sym)}${C.zinc}${BOX.v2}${C.R}${padR(`${C.emerald}OB${C.white}▲`, COL3.oBull)}${C.zinc}${BOX.v2}${C.R}${padR(`${C.red}OB${C.white}▼`, COL3.oBear)}${C.zinc}${BOX.v2}${C.R}${padR(`${C.emerald} FVG▲`, COL3.fBull)}${C.zinc}${BOX.v2}${C.R}${padR(`${C.red} FVG▼`, COL3.fBear)}${C.zinc}${BOX.v2}${C.R}${padR(`${C.cyan} SWEEPS`, COL3.sweep)}${C.zinc}${BOX.v2}${C.R}${padR(`${C.gold} FUERZA`, COL3.str)}${C.zinc}${BOX.v2}${C.R}${padR(`${C.zinc}  AGO`, COL3.ago)}${C.zinc}${BOX.v2}${C.R}`);
        console.log(`  ${C.zinc}${BOX.tRight}${BOX.h2.repeat(COL3.sym)}${BOX.cross}${BOX.h2.repeat(COL3.oBull)}${BOX.cross}${BOX.h2.repeat(COL3.oBear)}${BOX.cross}${BOX.h2.repeat(COL3.fBull)}${BOX.cross}${BOX.h2.repeat(COL3.fBear)}${BOX.cross}${BOX.h2.repeat(COL3.sweep)}${BOX.cross}${BOX.h2.repeat(COL3.str)}${BOX.cross}${BOX.h2.repeat(COL3.ago)}${BOX.tLeft}${C.R}`);

        let totalOB = 0, totalFVG = 0, totalSweep = 0;

        for (const sym of SMC_SYMBOLS) {
            const intel = smcIntel[sym];
            const shortSym = sym.replace('USDT', '');

            if (!intel) {
                console.log(`  ${C.zinc}${BOX.v2}${C.R}${padR(` ${C.zincDk}${shortSym}`, COL3.sym)}${C.zinc}${BOX.v2}${C.R}${padR(`${C.zincDk}  —`, COL3.oBull)}${C.zinc}${BOX.v2}${C.R}${padR(`${C.zincDk}  —`, COL3.oBear)}${C.zinc}${BOX.v2}${C.R}${padR(`${C.zincDk}   —`, COL3.fBull)}${C.zinc}${BOX.v2}${C.R}${padR(`${C.zincDk}   —`, COL3.fBear)}${C.zinc}${BOX.v2}${C.R}${padR(`${C.zincDk}   —`, COL3.sweep)}${C.zinc}${BOX.v2}${C.R}${padR(`${C.zincDk}  —`, COL3.str)}${C.zinc}${BOX.v2}${C.R}${padR(`${C.zincDk}  N/A`, COL3.ago)}${C.zinc}${BOX.v2}${C.R}`);
                continue;
            }

            totalOB += intel.bullOB + intel.bearOB;
            totalFVG += intel.fvgBull + intel.fvgBear;
            totalSweep += intel.sweepBull + intel.sweepBear;

            const sweepTotal = intel.sweepBull + intel.sweepBear;
            const sweepStr = sweepTotal > 0
                ? `${C.cyan}${C.B}${intel.sweepBull}▲${C.R}${C.zincDk}/${C.R}${C.magenta}${C.B}${intel.sweepBear}▼${C.R}`
                : `${C.zincDk}—`;
            const bar = `${C.gold}${strengthBar(intel.topOBStrength)}`;

            // Time ago
            let agoStr = `${C.zincDk}N/A`;
            if (intel.updatedAt) {
                const mins = Math.floor((Date.now() - intel.updatedAt) / 60000);
                agoStr = mins <= 5 ? `${C.emerald}${mins}m ✓` : (mins <= 15 ? `${C.amber}${mins}m` : `${C.red}${mins}m ⚠`);
            }

            const row = `  ${C.zinc}${BOX.v2}${C.R}`
                + `${padR(` ${C.white}${C.B}${shortSym}`, COL3.sym)}`
                + `${C.zinc}${BOX.v2}${C.R}`
                + `${padR(` ${C.emerald}${C.B}${intel.bullOB}`, COL3.oBull)}`
                + `${C.zinc}${BOX.v2}${C.R}`
                + `${padR(` ${C.red}${C.B}${intel.bearOB}`, COL3.oBear)}`
                + `${C.zinc}${BOX.v2}${C.R}`
                + `${padR(`  ${C.emerald}${intel.fvgBull}`, COL3.fBull)}`
                + `${C.zinc}${BOX.v2}${C.R}`
                + `${padR(`  ${C.red}${intel.fvgBear}`, COL3.fBear)}`
                + `${C.zinc}${BOX.v2}${C.R}`
                + `${padR(` ${sweepStr}`, COL3.sweep)}`
                + `${C.zinc}${BOX.v2}${C.R}`
                + `${padR(` ${bar}`, COL3.str)}`
                + `${C.zinc}${BOX.v2}${C.R}`
                + `${padR(` ${agoStr}`, COL3.ago)}`
                + `${C.zinc}${BOX.v2}${C.R}`;

            console.log(row);
        }

        console.log(`  ${C.zinc}${BOX.bl2}${BOX.h2.repeat(COL3.sym)}${BOX.tUp}${BOX.h2.repeat(COL3.oBull)}${BOX.tUp}${BOX.h2.repeat(COL3.oBear)}${BOX.tUp}${BOX.h2.repeat(COL3.fBull)}${BOX.tUp}${BOX.h2.repeat(COL3.fBear)}${BOX.tUp}${BOX.h2.repeat(COL3.sweep)}${BOX.tUp}${BOX.h2.repeat(COL3.str)}${BOX.tUp}${BOX.h2.repeat(COL3.ago)}${BOX.br2}${C.R}`);

        // ── INTELLIGENCE SUMMARY ────────────────────────
        console.log(`  ${C.zinc}${C.D} SMC Totals: ${C.R}${C.white}${totalOB}${C.zinc} OBs ${C.zincDk}│${C.R} ${C.white}${totalFVG}${C.zinc} FVGs ${C.zincDk}│${C.R} ${C.white}${totalSweep}${C.zinc} Sweeps ${C.zincDk}│${C.R} ${C.zinc}Symbols: ${C.white}${SMC_SYMBOLS.length}${C.R}`);

        // ══════════════════════════════════════════════════
        //  TABLE 4 — SIGNAL SCOREBOARD (Per-Reason Performance)
        // ══════════════════════════════════════════════════
        const reasonStats = stats.reasonStats || {};
        const reasonEntries = Object.entries(reasonStats)
            .map(([reason, data]) => ({
                reason,
                judged: data.judged || 0,
                correct: data.correct || 0,
                pnl: data.pnl || 0,
                wr: data.judged > 0 ? (data.correct / data.judged * 100) : 0
            }))
            .sort((a, b) => b.judged - a.judged);

        if (reasonEntries.length > 0) {
            const COL4 = { signal: 32, trades: 8, wr: 10, pnl: 12 };

            console.log('');
            console.log(`  ${C.white}${C.B} 🏆 SIGNAL SCOREBOARD (PER-REASON)${C.R}`);

            console.log(`  ${C.zinc}${BOX.tl2}${BOX.h2.repeat(COL4.signal)}${BOX.tDown}${BOX.h2.repeat(COL4.trades)}${BOX.tDown}${BOX.h2.repeat(COL4.wr)}${BOX.tDown}${BOX.h2.repeat(COL4.pnl)}${BOX.tr2}${C.R}`);
            console.log(`  ${C.zinc}${BOX.v2}${C.R}${padR(`${C.white} SEÑAL`, COL4.signal)}${C.zinc}${BOX.v2}${C.R}${padR(`${C.white} TRADES`, COL4.trades)}${C.zinc}${BOX.v2}${C.R}${padR(`${C.white}  WIN RATE`, COL4.wr)}${C.zinc}${BOX.v2}${C.R}${padR(`${C.white}   PNL USD`, COL4.pnl)}${C.zinc}${BOX.v2}${C.R}`);
            console.log(`  ${C.zinc}${BOX.tRight}${BOX.h2.repeat(COL4.signal)}${BOX.cross}${BOX.h2.repeat(COL4.trades)}${BOX.cross}${BOX.h2.repeat(COL4.wr)}${BOX.cross}${BOX.h2.repeat(COL4.pnl)}${BOX.tLeft}${C.R}`);

            for (const r of reasonEntries.slice(0, 6)) {
                const wrC = r.wr >= 55 ? C.emerald : (r.wr >= 40 ? C.gold : C.red);
                const pnlC = r.pnl >= 0 ? C.emerald : C.red;
                const pnlStr = (r.pnl >= 0 ? '+' : '') + r.pnl.toFixed(2);
                const wrStr = r.wr.toFixed(1) + '%';
                // Shorten reason for display
                const shortReason = r.reason.length > 30 ? r.reason.slice(0, 29) + '…' : r.reason;

                const row = `  ${C.zinc}${BOX.v2}${C.R}`
                    + `${padR(` ${C.white}${shortReason}`, COL4.signal)}`
                    + `${C.zinc}${BOX.v2}${C.R}`
                    + `${padL(`${C.cyan}${C.B}${r.judged} `, COL4.trades)}`
                    + `${C.zinc}${BOX.v2}${C.R}`
                    + `${padL(`${wrC}${C.B}${wrStr} `, COL4.wr)}`
                    + `${C.zinc}${BOX.v2}${C.R}`
                    + `${padL(`${pnlC}${C.B}${pnlStr} `, COL4.pnl)}`
                    + `${C.zinc}${BOX.v2}${C.R}`;

                console.log(row);
            }

            console.log(`  ${C.zinc}${BOX.bl2}${BOX.h2.repeat(COL4.signal)}${BOX.tUp}${BOX.h2.repeat(COL4.trades)}${BOX.tUp}${BOX.h2.repeat(COL4.wr)}${BOX.tUp}${BOX.h2.repeat(COL4.pnl)}${BOX.br2}${C.R}`);
        }

        // ── FOOTER ──────────────────────────────────────
        console.log('');
        console.log(`  ${C.zincDk}${C.D}Refresco: 5s │ Redis: ${process.env.REDIS_HOST || '127.0.0.1'}:${process.env.REDIS_PORT || 6379} │ Protocol: SMC_PHASE_2 │ Engine: wf-orderflow.cjs │ Status: ${C.emerald}ONLINE${C.R}`);

    } catch (err) {
        console.error(`\n  ${C.red}${C.B}DASHBOARD CRITICAL ERROR:${C.R} ${C.red}${err.message}${C.R}`);
        if (err.stack) console.error(`  ${C.zincDk}${err.stack.split('\n').slice(1, 3).join('\n  ')}${C.R}`);
    }
}

// ═══════════════════════════════════════════════════
//  LIFECYCLE
// ═══════════════════════════════════════════════════
const REFRESH_MS = 5000;
let interval = null;

async function main() {
    console.log(`${C.cyan}[QUANTUM-DASH]${C.R} 🚀 Iniciando Institutional Dashboard V2...`);
    console.log(`${C.cyan}[QUANTUM-DASH]${C.R} ⏱️  Refresh: ${REFRESH_MS / 1000}s | Symbols: ${SMC_SYMBOLS.length}`);

    // Initial render
    await render();

    // Refresh loop
    interval = setInterval(render, REFRESH_MS);
}

// Graceful shutdown
process.on('SIGINT', async () => {
    if (interval) clearInterval(interval);
    console.log(`\n${C.cyan}[QUANTUM-DASH]${C.R} 🛑 Dashboard cerrado.`);
    await redis.quit();
    process.exit(0);
});

process.on('SIGTERM', async () => {
    if (interval) clearInterval(interval);
    await redis.quit();
    process.exit(0);
});

// Run
main().catch((err) => {
    console.error(`${C.red}FATAL:${C.R} ${err.message}`);
    process.exit(1);
});
