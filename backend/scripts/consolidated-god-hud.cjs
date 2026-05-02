/**
 * ETHERAI CONSOLIDATED GOD-HUD V9.0
 * ===============================
 * Dashboard unificado estilo V8.2 - Berserker Edition
 * 
 * EJECUCIÓN: node scripts/consolidated-god-hud.cjs
 * 
 * Secciones:
 * [TI] TITANIUM & BERSERKER (Capital Shield)
 * [FO] HFT RADAR CONSOLE (Foresight)  
 * [SN] SETUP SNIPER IN CURSO (SMC)
 * [AU] AUDITORÍA DE PRECISIÓN (Resolved)
 */

const Redis = require('ioredis');
const redis = new Redis({ host: '127.0.0.1', port: 6379, lazyConnect: true });

// ========================
// ANSI COLORS
// ========================
const C = {
    reset: '\x1b[0m',
    bright: '\x1b[1m',
    dim: '\x1b[2m',
    fg: {
        black: '\x1b[30m',
        red: '\x1b[31m',
        green: '\x1b[32m',
        yellow: '\x1b[33m',
        blue: '\x1b[34m',
        magenta: '\x1b[35m',
        cyan: '\x1b[36m',
        white: '\x1b[37m',
        zinc: '\x1b[90m',
    },
    bg: {
        zinc: '\x1b[38;5;235m',
    }
};

const fg = C.fg;
const bg = C.bg;

// ========================
// FORMATTERS
// ========================
const fmt = {
    price: (p) => {
        const v = parseFloat(p) || 0;
        return v > 1000 ? v.toFixed(2) : (v > 1 ? v.toFixed(4) : v.toFixed(6));
    },
    pnl: (v) => {
        const n = parseFloat(v) || 0;
        return n >= 0 ? `+$${n.toFixed(2)}` : `-$${Math.abs(n).toFixed(2)}`;
    },
    pct: (v) => {
        const n = parseFloat(v) || 0;
        return n >= 0 ? `+${n.toFixed(1)}%` : `${n.toFixed(1)}%`;
    },
    cd: (ts) => {
        const now = Date.now();
        const diff = ts - now;
        if (diff <= 0) return '⏰ READY';
        const m = Math.floor(diff / 60000);
        const s = Math.floor((diff % 60000) / 1000);
        return m > 0 ? `${m}m ${s}s` : `${s}s`;
    }
};

// ========================
// CLEAR & HEADER
// ========================
function clear() {
    process.stdout.write('\x1b[2J\x1b[H');
}

function header(ts) {
    const time = ts.toISOString().slice(0, 19);
    const mode = 'PAPER'; // Default
    
    console.log(`\n${bg.zinc}${fg.white}${C.bright} ╔════════════════════════════════════════════════════════════════════════════════════════════════════════════════════════╗${C.reset}`);
    console.log(`${bg.zinc}${fg.white}${C.bright} ║${C.reset} ${fg.cyan}${C.bright}ETHERAI QUANTUM OS${C.reset} ${fg.zinc}│${C.reset} ${fg.green}${C.bright}V9.0 BERSERKER EDITION${C.reset} ${fg.zinc}│${C.reset} ${fg.white}${time}${C.reset} ${fg.zinc}│${C.reset} ${mode === 'LIVE' ? fg.green : fg.yellow}${C.bright}${mode}${C.reset}`);
    console.log(`${bg.zinc}${fg.white}${C.bright} ╚════════════════════════════════════════════════════════════════════════════════════════════════════════════════════════╝${C.reset}`);
}

// ========================
// [TI] TITANIUM & BERSERKER
// ========================
async function tileTitanium() {
    const stairLock = await redis.get('berserker:stairlock:core') || '100';
    const houseMoney = await redis.get('berserker:house_money') || '0';
    const bActive = await redis.get('berserker:active') || 'false';
    const vaultPnL = await redis.get('vault:daily_pnl') || '0';
    const mode = await redis.get('mode:current') || 'PAPER';
    
    const wins = await redis.get('etherai:global_stats:wins') || '0';
    const losses = await redis.get('etherai:global_stats:losses') || '0';
    const wr = (parseInt(wins) + parseInt(losses)) > 0 
        ? Math.round(100 * parseInt(wins) / (parseInt(wins) + parseInt(losses))) + '%' 
        : '0%';
    
    const bMode = bActive === 'true';
    const pnlVal = parseFloat(vaultPnL);
    
    console.log(`\n${fg.yellow}${C.bright}[TI] TITANIUM & BERSERKER (CAPITAL SHIELD)${C.reset}`);
    console.log(`${fg.zinc}┌──────────────────┬──────────────────┬──────────────────┬──────────────────┬──────────────────┬──────────────────┐${C.reset}`);
    console.log(`${fg.zinc}│${C.reset} ${fg.cyan}BERSERKER:${C.reset}  ${bMode ? fg.red + C.bright + 'ON ' : fg.green + 'OFF '} ${C.reset} ${fg.zinc}│${C.reset} ${fg.cyan}STAIRLOCK:${C.reset} ${fg.white}$${stairLock}${C.reset}      ${fg.zinc}│${C.reset} ${fg.cyan}H.MONEY:${C.reset}  ${fg.white}$${parseFloat(houseMoney).toFixed(0)}${C.reset}       ${fg.zinc}│${C.reset} ${fg.cyan}LEVERAGE:${C.reset}  ${fg.red}x${process.env.MAX_LEVERAGE || '10'}${C.reset}        ${fg.zinc}│${C.reset} ${fg.cyan}RISK:${C.reset}    ${fg.yellow}5%${C.reset}         ${fg.zinc}│${C.reset} ${fg.cyan}STATUS:${C.reset}  ${mode === 'LIVE' ? fg.green + 'LIVE' : fg.yellow + 'PAPER'}${C.reset}        ${fg.zinc}│${C.reset}`);
    console.log(`${fg.zinc}├──────────────────┼──────────────────┼──────────────────┼──────────────────┼──────────────────┼──────────────────┤${C.reset}`);
    console.log(`${fg.zinc}│${C.reset} ${fg.cyan}VAULT:${C.reset}     ${fg.green}OPEN${C.reset}         ${fg.zinc}│${C.reset} ${fg.cyan}D.PNL:${C.reset}    ${pnlVal >= 0 ? fg.green + C.bright + '+' + pnlVal.toFixed(2) : fg.red + pnlVal.toFixed(2)}${C.reset}       ${fg.zinc}│${C.reset} ${fg.cyan}TARGET:${C.reset}   ${fg.yellow}+4%/-5%${C.reset}      ${fg.zinc}│${C.reset} ${fg.cyan}TRADES:${C.reset}   ${fg.white}0/3${C.reset}         ${fg.zinc}│${C.reset} ${fg.cyan}WINRATE:${C.reset}  ${fg.green}${wr}${C.reset}         ${fg.zinc}│${C.reset}`);
    console.log(`${fg.zinc}└──────────────────┴──────────────────┴──────────────────┴──────────────────┴──────────────────┴──────────────────┘${C.reset}`);
}

// ========================
// [FO] HFT RADAR CONSOLE
// ========================
async function tileForesight() {
    // Get foresight stats
    let stats = { totalJudged: 0, totalCorrect: 0, totalPnl: 0, totalRmse: 0 };
    try {
        const s = await redis.get('foresight:stats');
        if (s) stats = JSON.parse(s);
    } catch {}
    
    const avgRmse = stats.totalJudged > 0 ? (stats.totalRmse / stats.totalJudged) : 0;
    const accuracy = stats.totalJudged > 0 ? (stats.totalCorrect / stats.totalJudged * 100) : 0;
    const pnl = stats.totalPnl || 0;
    
    console.log(`\n${fg.magenta}${C.bright}[FO] HFT RADAR CONSOLE (FORESIGHT)${C.reset}`);
    console.log(`${fg.zinc}┌─────────────────────────────┬─────────────────────────────┬─────────────────────────────┐${C.reset}`);
    console.log(`${fg.zinc}│${C.reset}     ${fg.cyan}RMSE GLOBAL${C.reset}           ${fg.cyan}DIRECTIONAL ACCURACY${C.reset}         ${fg.cyan}PNL FORESIGHT${C.reset}          ${fg.zinc}│${C.reset}`);
    console.log(`${fg.zinc}│${C.reset}   ${fg.white}${C.bright}${avgRmse.toFixed(4)}${C.reset}                 ${C.bright}${accuracy >= 50 ? fg.green : (accuracy >= 30 ? fg.yellow : fg.red)}${accuracy.toFixed(1)}%${C.reset}              ${pnl >= 0 ? fg.green : fg.red}${C.bright}$${pnl.toFixed(2)}${C.reset}             ${fg.zinc}│${C.reset}`);
    console.log(`${fg.zinc}├─────────────────────────────┼─────────────────────────────┼─────────────────────────────┤${C.reset}`);
    console.log(`${fg.zinc}│${C.reset}  ${fg.zinc}Total Evaluated: ${stats.totalJudged}   │  Last: ${stats.lastJudgedAt ? new Date(stats.lastJudgedAt).toISOString().slice(11,19) : 'N/A'}${C.reset}`);
    console.log(`${fg.zinc}└─────────────────────────────┴─────────────────────────────┴─────────────────────────────┘${C.reset}`);
    
    // Pending predictions
    const pending = await redis.hgetall('foresight:predictions:pending');
    const pendingList = Object.keys(pending || {}).slice(0, 5);
    
    if (pendingList.length > 0) {
        console.log(`\n${fg.zinc}┌─────┬────────┬──────────────┬──────────────┬──────────────┬────────────┐${C.reset}`);
        console.log(`${fg.zinc}│${C.reset} ${fg.cyan}#${C.reset}  ${fg.cyan}TICKER${C.reset}  ${fg.cyan}SNAPSHOT${C.reset}    ${fg.cyan}TARGET${C.reset}     ${fg.cyan}COUNTDOWN${C.reset} ${fg.zinc}│${C.reset}`);
        
        for (let i = 0; i < pendingList.length; i++) {
            try {
                const p = JSON.parse(pending[pendingList[i]]);
                const cd = fmt.cd(p.targetTimestamp);
                const cdColor = cd === '⏰ READY' ? fg.green : (cd.includes('m ') ? fg.yellow : fg.red);
                console.log(`${fg.zinc}│${C.reset} ${fg.white}${String(i+1).padStart(2)}${C.reset} ${fg.green}${p.symbol.padEnd(6)}${C.reset} ${fg.white}${fmt.price(p.entryPrice).padEnd(10)}${C.reset} ${fg.cyan}${fmt.price(p.tpPrice).padEnd(10)}${C.reset} ${cdColor}${cd}${C.reset} ${fg.zinc}│${C.reset}`);
            } catch {}
        }
        console.log(`${fg.zinc}└─────┴────────┴──────────────┴──────────────┴──────────────┴────────────┘${C.reset}`);
    }
}

// ========================
// [SN] SETUP SNIPER (SMC)
// ========================
async function tileSniper() {
    const openTrades = await redis.lrange('executor:open_trades_list', 0, 9);
    
    console.log(`\n${fg.cyan}${C.bright}[SN] SETUP SNIPER IN CURSO (SMC)${C.reset}`);
    console.log(`${fg.zinc}┌──────────┬────────────────────┬────────────┬────────────┬────────────┬────────────┐${C.reset}`);
    console.log(`${fg.zinc}│${C.reset} ${fg.cyan}Símbolo${C.reset}  ${fg.cyan}Orden / Tipo${C.reset}      ${fg.cyan}Entrada${C.reset}  ${fg.cyan}TP${C.reset}      ${fg.cyan}SL Din.${C.reset}  ${fg.cyan}Edad${C.reset}  ${fg.zinc}│${C.reset}`);
    console.log(`${fg.zinc}├──────────┼────────────────────┼────────────┼────────────┼────────────┼────────────┤${C.reset}`);
    
    if (openTrades.length === 0) {
        console.log(`${fg.zinc}│${C.reset} ${fg.zinc}${'-'.repeat(10)}│${fg.zinc}${' '.repeat(18)}│${fg.zinc}${' '.repeat(10)}│${fg.zinc}${' '.repeat(10)}│${fg.zinc}${' '.repeat(10)}│${fg.zinc}${' '.repeat(10)}│${C.reset}`);
    } else {
        for (const t of openTrades) {
            try {
                const trade = JSON.parse(t);
                console.log(`${fg.zinc}│${C.reset} ${fg.green}${trade.symbol?.padEnd(8) || '---'}${C.reset} ${fg.white}${(trade.signal || 'MARKET').padEnd(18)}${C.reset} ${fg.cyan}${(trade.entry || '---').substring(0,8).padEnd(10)}${C.reset} ${fg.green}${(trade.tp || '---').substring(0,8).padEnd(10)}${C.reset} ${fg.red}${(trade.sl || '---').substring(0,8).padEnd(10)}${C.reset} ${fg.yellow}${(trade.age || '0m').padEnd(10)}${C.reset} ${fg.zinc}│${C.reset}`);
            } catch {}
        }
    }
    
    console.log(`${fg.zinc}└──────────┴────────────────────┴────────────┴────────────┴────────────┴────────────┘${C.reset}`);
}

// ========================
// [AU] AUDITORÍA DE PRECISIÓN
// ========================
async function tileAudit() {
    const resolved = await redis.lrange('executor:resolved_trades_list', 0, 9);
    
    console.log(`\n${fg.green}${C.bright}[AU] AUDITORÍA DE PRECISIÓN (RESOLVED)${C.reset}`);
    console.log(`${fg.zinc}┌──────────┬────────────────────┬────────────┬────────────┬────────────┐${C.reset}`);
    console.log(`${fg.zinc}│${C.reset} ${fg.cyan}Símbolo${C.reset}  ${fg.cyan}Señal${C.reset}        ${fg.cyan}PNL USD${C.reset}   ${fg.cyan}Precisión${C.reset} ${fg.zinc}│${C.reset}`);
    console.log(`${fg.zinc}├──────────┼────────────────────┼────────────┼────────────┤${C.reset}`);
    
    let totalPnL = 0;
    
    if (resolved.length === 0) {
        console.log(`${fg.zinc}│${C.reset} ${fg.zinc}Esperando primer cierre de operación en esta sesión...${C.reset}`);
    } else {
        for (const r of resolved) {
            try {
                const trade = JSON.parse(r);
                const pnl = parseFloat(trade.pnl) || 0;
                totalPnL += pnl;
                const pnlColor = pnl >= 0 ? fg.green : fg.red;
                const precision = pnl >= 0 ? fg.green + '✓ YES' : fg.red + '✗ NO';
                console.log(`${fg.zinc}│${C.reset} ${fg.white}${(trade.symbol || '---').padEnd(8)}${C.reset} ${fg.yellow}${(trade.signal || 'MARKET').padEnd(18)}${C.reset} ${pnlColor}${(pnl >= 0 ? '+' : '') + pnl.toFixed(2).padEnd(10)}${C.reset} ${precision.padEnd(10)} ${fg.zinc}│${C.reset}`);
            } catch {}
        }
    }
    
    console.log(`${fg.zinc}└──────────┴────────────────────┴────────────┴────────────┴────────────┘${C.reset}`);
    console.log(`${fg.zinc}TOTAL PnL RESUELTO: ${totalPnL >= 0 ? fg.green + C.bright + '+' + totalPnL.toFixed(2) : fg.red + totalPnL.toFixed(2)}${C.reset}`);
}

// ========================
// RENDER LOOP
// ========================
async function render() {
    try {
        if (redis.status !== 'ready') await redis.connect();
        
        const ts = new Date();
        clear();
        header(ts);
        
        await tileTitanium();
        await tileForesight();
        await tileSniper();
        await tileAudit();
        
        console.log(`\n${fg.zinc}════════════════════════════════════════════════════════════════════════════════════════════════════════════════${C.reset}`);
        console.log(`${fg.zinc}[Engine: consolidated-god-hud.cjs] [Anti-Stop: ACTIVE] [StairLock: $${await redis.get('berserker:stairlock:core')}] ═════════════════════════════════════════════════════════════════════════════════════════════════════════════════${C.reset}`);
        
    } catch (e) {
        console.error(`${fg.red}Error: ${e.message}${C.reset}`);
    }
}

// ========================
// MAIN
// ========================
(async () => {
    await redis.connect();
    console.log(`${fg.green}[CONSOLIDATED-GOD-HUD] 🚀 Starting V9.0 GOD-MODE HUD...${C.reset}`);
    
    // Render loop cada 3 segundos
    setInterval(render, 3000);
    render();
    
    process.on('SIGINT', async () => {
        console.log(`\n${fg.yellow}[CONSOLIDATED-GOD-HUD] 🛑 Apagando...${C.reset}`);
        await redis.quit();
        process.exit(0);
    });
})();