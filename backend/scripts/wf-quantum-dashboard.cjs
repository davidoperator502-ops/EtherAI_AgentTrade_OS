const Redis = require('ioredis');
const redis = new Redis({ host: '127.0.0.1', port: 6379, lazyConnect: true });

const log = (msg) => process.stderr.write(msg + '\n');
redis.on('connect', () => log('[Redis] Connected'));
redis.on('error', (e) => log('[Redis] Error: ' + e.message));

(async () => { await redis.connect(); })();

// === COLORS (ANSI + chalk fallback) ===
const F = { reset: '\x1b[0m', cyan: '\x1b[36m', gold: '\x1b[33m', red: '\x1b[31m', green: '\x1b[32m', gray: '\x1b[90m', magenta: '\x1b[35m', yellow: '\x1b[33m', dim: '\x1b[2m', bold: '\x1b[1m' };
let chalk;
try { chalk = require('chalk'); } catch { chalk = null; }
const C = {
    cyan: (s) => chalk ? chalk.cyan(s) : F.cyan + s + F.reset,
    gold: (s) => chalk ? (chalk.yellowBright ? chalk.yellowBright(s) : chalk.yellow(s)) : F.gold + s + F.reset,
    red: (s) => chalk ? chalk.redBright(s) : F.red + s + F.reset,
    green: (s) => chalk ? chalk.greenBright(s) : F.green + s + F.reset,
    gray: (s) => chalk ? chalk.gray(s) : F.gray + s + F.reset,
    magenta: (s) => chalk ? chalk.magentaBright(s) : F.magenta + s + F.reset,
    yellow: (s) => chalk ? (chalk.yellowBright ? chalk.yellowBright(s) : chalk.yellow(s)) : F.yellow + s + F.reset,
    bold: (s) => chalk ? chalk.bold(s) : F.bold + s + F.reset,
};

// === BOX (CLASSIC ASCII - WORKS EVERYWHERE) ===
const BOX = { tl: '+', tm: '+', tr: '+', bl: '+', bm: '+', br: '+', v: '|', h: '-' };

// === FORCE BAR ===
const forceBar = (n) => { const f = Math.min(n, 10); return F.gold + '🟧'.repeat(Math.round(f/2)).padEnd(6) + F.gray + '⬜'.repeat(5-Math.round(f/2)) + F.reset; };

async function fetchJSON(k, d) { try { const x = await redis.get(k); return x ? JSON.parse(x) : d; } catch { return d; } }
async function fetchFloat(k, f=0) { try { const x = await redis.get(k); return x ? parseFloat(x) : f; } catch { return f; } }
process.on('uncaughtException', (e) => console.error('Error:', e.message));

// === DATA ===
async function getSniper() { 
    try { 
        const trades = await redis.smembers('executor:paper:open_trades');
        if (trades && trades.length > 0) {
            const t = JSON.parse(trades[0]);
            return { s: t.symbol || '---', sig: t.executorMode || 'MARKET', e: t.entry || '---', sl: t.sl || '---', st: 'OPEN' };
        }
    } catch {}
    return { s:'---', sig:'Buscando setup...', e:'---', sl:'---', st:'SEARCHING' };
}

async function getOpenTradesCount() {
    try { return await redis.scard('executor:paper:open_trades'); } catch { return 0; }
}

async function getCapitalData() {
    try {
        const cap = JSON.parse(await redis.get('capital:allocation') || '{}');
        return { doctrine: cap.doctrine || 'N/A', paperOpen: cap.paper?.openTrades || 0, paperMax: cap.paper?.maxTrades || 50, liveOpen: cap.live?.openTrades || 0, liveMax: cap.live?.maxTrades || 15, exposure: cap.totalExposure || 0, capital: cap.totalCapital || 10000 };
    } catch { return { doctrine: 'N/A', paperOpen: 0, paperMax: 50, liveOpen: 0, liveMax: 15, exposure: 0, capital: 10000 }; }
}

async function getOpenTradesCount() {
    try {
        return await redis.scard('executor:paper:open_trades');
    } catch { return 0; }
}
async function getAudit() { try { return (await fetchJSON('executor:resolved_trades_list', [])).slice(0,6).map(r=>({s:r.symbol||'---',r:r.signal||r.reason||'CLOSE',p:r.pnl||0,st:Number(r.pnl)>=0?'HIT':'MISS'})); } catch { return []; }}
async function getSMC() {
    const tickers = ['BTCUSDT','ETHUSDT','SOLUSDT','BNBUSDT','XRPUSDT','ADAUSDT'];
    const matrix = [];
    for (const sym of tickers) {
        try {
            // Parse array format
            const obRaw = await redis.get(`smc:orderblocks:${sym}`) || '[]';
            const fvgRaw = await redis.get(`smc:fvgs:${sym}`) || '[]';
            const ob = JSON.parse(obRaw);
            const fvg = JSON.parse(fvgRaw);
            const obU = Array.isArray(ob) ? ob.filter(x=>x.type==='bullish').length : 0;
            const obD = Array.isArray(ob) ? ob.filter(x=>x.type==='bearish').length : 0;
            const fvgU = Array.isArray(fvg) ? fvg.filter(x=>x.type==='bullish').length : 0;
            const fvgD = Array.isArray(fvg) ? fvg.filter(x=>x.type==='bearish').length : 0;
            const f = obU + obD + fvgU + fvgD;
            matrix.push({ sym: sym.replace('USDT',''), obU, obD, fvgU, fvgD, f });
        } catch { matrix.push({ sym: sym.replace('USDT',''), obU:0, obD:0, fvgU:0, fvgD:0, f:0 }); }
    }
    return matrix;
}
async function getSignals() { try { return (await fetchJSON('analyst:analysis',null))?.signals?.slice(0,6) || [{s:'BTC',r:'WAIT',st:'SCANNING'}]; } catch { return [{s:'BTC',r:'WAIT',st:'SCANNING'}]; }}

// === RENDER ===
async function render() {
    try {
        console.clear(); process.stdout.write('\x1B[2J\x1B[H');
        const ts = new Date().toISOString().replace('T', ' ').split('.')[0];
        const mode = await redis.get('mode:current') || 'PAPER';
        const sl = await fetchFloat('berserker:stairlock:core',100);
        const b = await redis.get('berserker:active')==='true' ? C.red('ON ') : C.gray('OFF');
        // const op = await fetchJSON('executor:open_trades_list',[]); // Removed - use set instead
        const rs = await fetchJSON('executor:paper:resolved_trades',[]);
        
        console.log(F.dim + ' '.repeat(78) + F.reset);
        console.log(C.bold(C.cyan('  ETHERAI QUANTUM v9.0 CLASSIC | ' + ts + ' | ' + (mode==='LIVE'?'●':'○') + ' ' + mode)));
        console.log(F.dim + BOX.h.repeat(80) + F.reset);
        
        // SNIPER
        console.log('\n' + C.bold(C.red('  🏹 SETUP SNIPER (SMC) ')) + C.gray('│ Active Setup'));
        console.log(`  ${BOX.tl}${'─'.repeat(10)}${BOX.tm}${'─'.repeat(18)}${BOX.tm}${'─'.repeat(10)}${BOX.tm}${'─'.repeat(10)}${BOX.tm}${'─'.repeat(10)}${BOX.tr}`);
        console.log(`  ${BOX.v} ${C.bold('SIMBOLO')}    ${BOX.v} ${C.bold('SEÑAL / TIPO')}        ${BOX.v} ${C.bold('ENTRY')}   ${BOX.v} ${C.bold('SL')}       ${BOX.v} ${C.bold('STATE')} ${BOX.v}`);
        console.log(`  ${BOX.tl}${'─'.repeat(10)}${BOX.bm}${'─'.repeat(18)}${BOX.bm}${'─'.repeat(10)}${BOX.bm}${'─'.repeat(10)}${BOX.bm}${'─'.repeat(10)}${BOX.br}`);
        const sn = await getSniper();
        const s = sn.s?.padEnd(11)||'---'.padEnd(11);
        const si = (sn.sig||'MARKET').padEnd(17);
        const e = (sn.e||'---').substring(0,9).padEnd(9);
        const slx = (sn.sl||'---').substring(0,9).padEnd(9);
        const st = (sn.st==='TRAILING'?C.gray('TRAILING'):C.gray('SEARCHING')).padEnd(9);
        console.log(`  ${BOX.v} ${s} ${BOX.v} ${si} ${BOX.v} ${e} ${BOX.v} ${slx} ${BOX.v} ${st} ${BOX.v}`);
        console.log(`  ${BOX.bl}${'─'.repeat(10)}${BOX.bm}${'─'.repeat(18)}${BOX.bm}${'─'.repeat(10)}${BOX.bm}${'─'.repeat(10)}${BOX.bm}${'─'.repeat(10)}${BOX.br}`);
        
        // AUDIT
        console.log('\n' + C.bold(C.cyan('  ⚖️ AUDITORÍA (RESOLVED) ')) + C.gray('│ PnL Audit'));
        console.log(`  ${BOX.tl}${'─'.repeat(9)}${BOX.tm}${'─'.repeat(12)}${BOX.tm}${'─'.repeat(10)}${BOX.tm}${'─'.repeat(8)}${BOX.tr}`);
        console.log(`  ${BOX.v} ${C.bold('SYM')}   ${BOX.v} ${C.bold('REASON')}  ${BOX.v} ${C.bold('PnL')}     ${BOX.v} ${C.bold('STS')} ${BOX.v}`);
        console.log(`  ${BOX.tl}${'─'.repeat(9)}${BOX.bm}${'─'.repeat(12)}${BOX.bm}${'─'.repeat(10)}${BOX.bm}${'─'.repeat(8)}${BOX.br}`);
        const au = await getAudit();
        if (au.length===0) console.log(`  ${BOX.v} ${C.gray('---').padEnd(8)} ${BOX.v} ${C.gray('Sin ops').padEnd(11)} ${BOX.v} ${C.gray('---').padEnd(9)} ${BOX.v} ${C.gray('WAIT').padEnd(7)} ${BOX.v}`);
        else {
            au.forEach(a=>{
                const pnlVal = Number(a.p) >= 0 ? '+' + Number(a.p).toFixed(2) : '-' + Math.abs(Number(a.p)).toFixed(2);
                const pnlStr = Number(a.p) >= 0 ? C.green(pnlVal) : C.red(pnlVal);
                const stsStr = a.st === 'HIT' ? C.green('HIT') : C.red('MISS');
                console.log(`  ${BOX.v} ${(a.s||'---').padEnd(8)} ${BOX.v} ${(a.r||'CLOSE').padEnd(11)} ${BOX.v} ${pnlStr.padEnd(9)} ${BOX.v} ${stsStr.padEnd(7)} ${BOX.v}`);
            });
        }
        console.log(`  ${BOX.bl}${'─'.repeat(9)}${BOX.bm}${'─'.repeat(12)}${BOX.bm}${'─'.repeat(10)}${BOX.bm}${'─'.repeat(8)}${BOX.br}`);
        
        // SMC MATRIX
        console.log('\n' + C.bold(C.magenta('  🧠 SMC MATRIX (LIVE) ')) + C.gray('│ Order Flow'));
        console.log(`  ${BOX.tl}${'─'.repeat(6)}${BOX.tm}${'─'.repeat(4)}${BOX.tm}${'─'.repeat(4)}${BOX.tm}${'─'.repeat(4)}${BOX.tm}${'─'.repeat(4)}${BOX.tm}${'─'.repeat(6)}${BOX.tr}`);
        console.log(`  ${BOX.v} ${C.bold('ASSET')} ${BOX.v} ${C.bold('OB▲')}${BOX.v} ${C.bold('OB▼')}${BOX.v} ${C.bold('FVG▲')}${BOX.v} ${C.bold('FVG▼')}${BOX.v} ${C.bold('PWR')} ${BOX.v}`);
        console.log(`  ${BOX.tl}${'─'.repeat(6)}${BOX.bm}${'─'.repeat(4)}${BOX.bm}${'─'.repeat(4)}${BOX.bm}${'─'.repeat(4)}${BOX.bm}${'─'.repeat(4)}${BOX.bm}${'─'.repeat(6)}${BOX.br}`);
        const sm = await getSMC();
        sm.slice(0,6).forEach(m=>{ console.log(`  ${BOX.v} ${C.bold(m.sym.padEnd(5))} ${BOX.v} ${C.green(m.obU.toString().padEnd(3))} ${BOX.v} ${C.red(m.obD.toString().padEnd(3))} ${BOX.v} ${C.green(m.fvgU.toString().padEnd(3))} ${BOX.v} ${C.red(m.fvgD.toString().padEnd(3))} ${BOX.v} ${C.yellow(m.f>5?'FUERTE':(m.f>2?'MEDIO':'DEBIL')).padEnd(5)} ${BOX.v}`); });
        console.log(`  ${BOX.bl}${'─'.repeat(6)}${BOX.bm}${'─'.repeat(4)}${BOX.bm}${'─'.repeat(4)}${BOX.bm}${'─'.repeat(4)}${BOX.bm}${'─'.repeat(4)}${BOX.bm}${'─'.repeat(6)}${BOX.br}`);
        
        // SIGNALS
        console.log('\n' + C.bold(C.gold('  🏆 SIGNALS ')) + C.gray('│ Per-Reason'));
        console.log(`  ${BOX.tl}${'─'.repeat(9)}${BOX.tm}${'─'.repeat(12)}${BOX.tm}${'─'.repeat(8)}${BOX.tr}`);
        console.log(`  ${BOX.v} ${C.bold('SYM')}   ${BOX.v} ${C.bold('SIGNAL')} ${BOX.v} ${C.bold('STATE')} ${BOX.v}`);
        console.log(`  ${BOX.tl}${'─'.repeat(9)}${BOX.bm}${'─'.repeat(12)}${BOX.bm}${'─'.repeat(8)}${BOX.br}`);
        const sg = await getSignals();
        sg.slice(0,6).forEach(s=>{ console.log(`  ${BOX.v} ${(s.s||'---').padEnd(8)} ${BOX.v} ${(s.r||'WAIT').padEnd(11)} ${BOX.v} ${(s.st==='READY'?C.green(s.st):C.gray(s.st||'WAIT')).padEnd(7)} ${BOX.v}`); });
        console.log(`  ${BOX.bl}${'─'.repeat(9)}${BOX.bm}${'─'.repeat(12)}${BOX.bm}${'─'.repeat(8)}${BOX.br}`);
        
        // FOOTER
        const tp = rs.reduce((a,t)=>a+(parseFloat(t.pnl)||0),0);
        const openCount = await getOpenTradesCount();
        const cap = await getCapitalData();
        console.log('\n' + F.dim + BOX.h.repeat(80) + F.reset);
        console.log(C.gray('  TOTAL: ') + (tp>=0?C.green('+$'+tp.toFixed(2)):C.red('-$'+Math.abs(tp).toFixed(2))) + C.gray(' | BERS: ') + b + C.gray(' | Lock: $') + C.gold(sl.toFixed(0)) + C.gray(' | Trades: ') + openCount + C.gray('/') + cap.paperMax);
        console.log(C.gray('  DOCTRINE: ') + cap.doctrine + C.gray(' | EXPOSURE: $') + cap.exposure + C.gray(' | CAPITAL: $') + cap.capital);
        console.log(F.dim + BOX.h.repeat(80) + F.reset);
    } catch(e) { console.error('[ERR]', e.message); }
}

// === LOOP ===
console.log(C.cyan('[WF] Iniciando HUD clásico...'));
setInterval(render, 4000);
render();
process.on('SIGINT', () => { console.log(C.gray('\n[WF] Apagando...')); process.exit(0); });