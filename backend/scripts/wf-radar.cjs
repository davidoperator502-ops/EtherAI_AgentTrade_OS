/**
 * ETHERAI FORESIGHT - HFT RADAR CONSOLE
 * ====================================
 * Fase 3: Monitor de consola clínicas en tiempo real
 * 
 * EJECUCIÓN: pm2 start wf-radar.cjs --name wf-radar
 * 
 * Colores: Zinc-950 (#1a1a1a), Emerald Green (#10b981), Cyan (#06b6d4)
 * 
 * display:
 * - Tabla superior: Ticker | Snapshot Price | Target | Countdown
 * - Panel inferior: RMSE Global | Directional Accuracy | PnL Accumulated
 */

const Redis = require('ioredis');

// ========================
// CONFIGURACIÓN
// ========================
const REDIS_HOST = process.env.REDIS_HOST || '127.0.0.1';
const REDIS_PORT = parseInt(process.env.REDIS_PORT) || 6379;

const REFRESH_MS = 10000; // 10 segundos

// ========================
// COLORS (ANSI)
// ========================
const COLORS = {
    reset: '\x1b[0m',
    bright: '\x1b[1m',
    dim: '\x1b[2m',
    // Foreground
    fg: {
        black: '\x1b[30m',
        red: '\x1b[31m',
        green: '\x1b[32m',
        yellow: '\x1b[33m',
        blue: '\x1b[34m',
        magenta: '\x1b[35m',
        cyan: '\x1b[36m',
        white: '\x1b[37m',
        zinc: '\x1b[90m', // Zinc-400
        zincDark: '\x1b[38;5;8m', // Zinc-800
    },
    // Background
    bg: {
        black: '\x1b[40m',
        red: '\x1b[41m',
        green: '\x1b[42m',
        yellow: '\x1b[43m',
        blue: '\x1b[44m',
        magenta: '\x1b[45m',
        cyan: '\x1b[46m',
        zinc: '\x1b[38;5;8m', // Zinc-800 → approx
        zincDark: '\x1b[48;5;235m', // Zinc-950 approx (18/18/18) → 235
    }
};

// ========================
// REDIS
// ========================
const redis = new Redis({
    host: REDIS_HOST,
    port: REDIS_PORT,
    maxRetriesPerRequest: 3,
    retryStrategy: (times) => Math.min(times * 100, 2000),
    enableReadyCheck: true
});

redis.on('connect', () => console.log('[WF-RADAR] ✅ Redis conectado'));
redis.on('error', (err) => console.error('[WF-RADAR] ❌ Redis:', err.message));

// ========================
// FORMATTERS
// ========================
function formatPrice(p) {
    const price = parseFloat(p);
    if (price > 1000) return price.toFixed(2);
    if (price > 1) return price.toFixed(4);
    return price.toFixed(6);
}

function formatPnl(pnl) {
    const val = parseFloat(pnl);
    if (val >= 0) return `+${val.toFixed(2)}`;
    return val.toFixed(2);
}

function formatPercent(val) {
    const v = parseFloat(val);
    if (v >= 0) return `+${v.toFixed(1)}%`;
    return `${v.toFixed(1)}%`;
}

function formatCountdown(targetTs) {
    const now = Date.now();
    const diff = targetTs - now;
    
    if (diff <= 0) return '⏰ READY';
    
    const minutes = Math.floor(diff / 60000);
    const seconds = Math.floor((diff % 60000) / 1000);
    
    if (minutes > 0) return `${minutes}m ${seconds}s`;
    return `${seconds}s`;
}

function formatTimeISO(ts) {
    return new Date(ts).toISOString().slice(11, 19); // HH:MM:SS
}

function truncate(str, len) {
    return str.length > len ? str.slice(0, len - 1) + '…' : str;
}

// ========================
// CLEAR SCREEN
// ========================
function clearScreen() {
    // ANSI escape to clear screen
    process.stdout.write('\x1b[2J');
    process.stdout.write('\x1b[H');
}

// ========================
// HEADER
// ========================
function printHeader(now) {
    const c = COLORS;
    const fg = c.fg;
    const bg = c.bg;
    
    console.log(`\n${bg.zinc}${fg.white}${c.bright} ╔════════════════════════════════════════════════════════════════════════════════════════════╗${c.reset}`);
    console.log(`${bg.zinc}${fg.white}${c.bright} ║${c.reset} ${fg.cyan}${c.bright}ETHERAI FORESIGHT${c.reset} ${fg.zinc}│${c.reset} ${fg.green}HFT RADAR CONSOLE${c.reset} ${fg.zinc}│${c.reset} ${c.bright}${fg.white}${now.toISOString().slice(0, 19)}${c.reset} ${fg.zinc}${c.bright}│${c.reset} ${fg.white}${c.bright}STATUS: ONLINE${c.reset}`);
    console.log(`${bg.zinc}${fg.white}${c.bright} ╚════════════════════════════════════════════════════════════════════════════════════════════════════╝${c.reset}`);
}

// ========================
// METRICS PANEL
// ========================
async function getMetrics() {
    const statsKey = 'foresight:stats';
    const resolvedKey = 'foresight:predictions:resolved';
    
    let stats = {
        totalJudged: 0,
        totalCorrect: 0,
        totalPnl: 0,
        totalRmse: 0
    };
    
    try {
        const s = await redis.get(statsKey);
        if (s) stats = JSON.parse(s);
    } catch {}
    
    // Get pending count
    let pending = 0;
    try {
        const pendingData = await redis.hgetall('foresight:predictions:pending');
        if (pendingData) pending = Object.keys(pendingData).length;
    } catch {}
    
    return { stats, pending };
}

// ========================
// PENDING TABLE
// ========================
async function printPendingTable(now) {
    const c = COLORS;
    const fg = c.fg;
    
    const pendingKey = 'foresight:predictions:pending';
    const pendingData = await redis.hgetall(pendingKey);
    
    if (!pendingData || Object.keys(pendingData).length === 0) {
        console.log(`\n${fg.zinc}┌──────────────────────────────────────────────────────────────────────────────────────┐${c.reset}`);
        console.log(`${fg.zinc}│${c.reset}  ${fg.yellow}No pending predictions. Run wf-snapshot manually or wait for cron.${c.reset}`);
        console.log(`${fg.zinc}└──────────────────────────────────────────────────────────────────────────────────────┘${c.reset}`);
        return [];
    }
    
    // Parse and sort by time remaining
    const predictions = [];
    for (const [key, value] of Object.entries(pendingData)) {
        try {
            const p = JSON.parse(value);
            p._key = key;
            predictions.push(p);
        } catch {}
    }
    
    predictions.sort((a, b) => a.targetTimestamp - b.targetTimestamp);
    
    // Table header
    console.log(`\n${fg.zinc}┌─────┬────────┬────────────────┬────────────────┬────────────────┬────────────────┐${c.reset}`);
    console.log(`${fg.zinc}│${c.reset} ${fg.cyan}#${c.reset}  ${fg.cyan}TICKER${c.reset}  ${fg.cyan}SNAPSHOT PRICE${c.reset}  ${fg.cyan}EXPECTED${c.reset}      ${fg.cyan}TARGET PRICE${c.reset}  ${fg.cyan}COUNTDOWN${c.reset}`);
    console.log(`${fg.zinc}├─────┼────────┼────────────────┼────────────────┼────────────────┼───────���─��──────┤${c.reset}`);
    
    // Table rows
    let i = 0;
    for (const p of predictions.slice(0, 10)) { // Max 10
        i++;
        const countdown = formatCountdown(p.targetTimestamp);
        const countdownColor = countdown === '⏰ READY' ? fg.green : 
                               countdown.includes('m ') ? fg.yellow : fg.red;
        
        const sym = truncate(p.symbol, 6).padEnd(6);
        
        console.log(`${fg.zinc}│${c.reset} ${fg.white}${String(i).padStart(2)}${c.reset} ${fg.green}${sym}${c.reset} ${fg.white}${formatPrice(p.entryPrice).padStart(14)}${c.reset} ${fg.yellow}${formatPrice(p.expectedPrice).padStart(14)}${c.reset} ${fg.cyan}${formatPrice(p.tpPrice).padStart(14)}${c.reset} ${countdownColor}${countdown}${c.reset}`);
    }
    
    // Footer with count
    const remaining = predictions.length - 10;
    if (remaining > 0) {
        console.log(`${fg.zinc}│${c.reset} ${fg.zinc}... and ${remaining} more${c.reset}`);
    }
    console.log(`${fg.zinc}└─────┴────────┴────────────────┴────────────────┴────────────────┴────────────────┘${c.reset}`);
    
    return predictions;
}

// ========================
// METRICS PANEL
// ========================
function printStatsPanel(stats, pending) {
    const c = COLORS;
    const fg = c.fg;
    
    const totalJudged = stats.totalJudged || 0;
    const totalCorrect = stats.totalCorrect || 0;
    const totalPnl = stats.totalPnl || 0;
    const totalRmse = stats.totalRmse || 0;
    
    const accuracy = totalJudged > 0 ? (totalCorrect / totalJudged * 100) : 0;
    const avgRmse = totalJudged > 0 ? (totalRmse / totalJudged) : 0;
    
    const pnlColor = totalPnl >= 0 ? fg.green : fg.red;
    const accColor = accuracy >= 50 ? fg.green : (accuracy >= 30 ? fg.yellow : fg.red);
    
    console.log(`\n${fg.zinc}┌─────────────────────────────┬─────────────────────────────┬─────────────────────────────┐${c.reset}`);
    console.log(`${fg.zinc}│${c.reset}     ${fg.cyan}RMSE GLOBAL${c.reset}         ${fg.cyan}DIRECTIONAL ACCURACY${c.reset}       ${fg.cyan}PNL FORESIGHT${c.reset}        ${fg.zinc}│${c.reset}`);
    console.log(`${fg.zinc}│${c.reset}   ${fg.white}${c.bright}${avgRmse.toFixed(4)}${c.reset}               ${c.bright}${accColor}${accuracy.toFixed(1)}%${c.reset}                ${pnlColor}${c.bright}$${totalPnl.toFixed(2)}${c.reset}            ${fg.zinc}│${c.reset}`);
    console.log(`${fg.zinc}├─────────────────────────────┴─────────────────────────────┴─────────────────────────────┤${c.reset}`);
    console.log(`${fg.zinc}│${c.reset}  ${fg.zinc}Total Evaluated: ${totalJudged}  │  Pending: ${pending}  │  Last Updated: ${stats.lastJudgedAt ? formatTimeISO(stats.lastJudgedAt) : 'N/A'}${c.reset}`);
    console.log(`${fg.zinc}└─────────────────────────────┴─────────────────────────────┴─────────────────────────────┘${c.reset}`);
}

// ========================
// MAIN LOOP
// ========================
let running = true;

async function main() {
    console.log('[WF-RADAR] 🚀 Starting HFT Radar Console...');
    console.log('[WF-RADAR] 📟 Refresh: cada 10s | Press Ctrl+C to stop\n');
    
    while (running) {
        try {
const now = new Date();
            
            // Get data
            const { stats, pending } = await getMetrics();
            
            // Clear and draw
            clearScreen();
            printHeader(now);
            await printPendingTable(now);
            printStatsPanel(stats, pending);
            
            // Wait
            await new Promise(r => setTimeout(r, REFRESH_MS));
        } catch (e) {
            console.error(`[WF-RADAR] ❌ Error: ${e.message}`);
            await new Promise(r => setTimeout(r, REFRESH_MS));
        }
    }
}

async function mainOnce() {
    const now = new Date();
    const { stats, pending } = await getMetrics();
    
    clearScreen();
    printHeader(now);
    await printPendingTable(now);
    printStatsPanel(stats, pending);
    
    console.log('\n[WF-RADAR] 🛑 One-shot mode complete');
    await redis.quit();
    process.exit(0);
}

// Run
if (require.main === module) {
    // Check mode
    if (process.env.ONCE === 'true') {
        mainOnce();
    } else {
        main();
    }
    
    process.on('SIGINT', async () => {
        console.log('\n[WF-RADAR] 🛑 Stopping...');
        running = false;
        await redis.quit();
        process.exit(0);
    });
}

module.exports = { getMetrics, printPendingTable, printStatsPanel };