#!/usr/bin/env node
const Redis = require('ioredis');
const Table = require('cli-table3');
const os = require('os');

const redis = new Redis({ host: '127.0.0.1', port: 6379, lazyConnect: true });
const log = (msg) => process.stderr.write(msg + '\n');
redis.on('connect', () => log('[Redis] Connected'));
redis.on('error', (e) => log('[Redis] Error: ' + e.message));
(async () => { await redis.connect(); })();

// === ANSI COLORS ===
const R = '\x1b[0m', B = '\x1b[1m', CYN = '\x1b[36m', GLD = '\x1b[33m';
const RED = '\x1b[31m', GRN = '\x1b[32m', GRY = '\x1b[90m', DIM = '\x1b[2m', MGTA = '\x1b[35m', WHT = '\x1b[37m';

let chalk;
try { chalk = require('chalk'); } catch { chalk = null; }
const C = {
    c: (s) => chalk ? chalk.cyan(s) : CYN + s + R,
    g: (s) => chalk ? (chalk.yellowBright ? chalk.yellowBright(s) : chalk.yellow(s)) : GLD + s + R,
    r: (s) => chalk ? chalk.redBright(s) : RED + s + R,
    gr: (s) => chalk ? chalk.greenBright(s) : GRN + s + R,
    gy: (s) => chalk ? chalk.gray(s) : GRY + s + R,
    m: (s) => chalk ? chalk.magentaBright(s) : MGTA + s + R,
    y: (s) => chalk ? (chalk.yellowBright ? chalk.yellowBright(s) : chalk.yellow(s)) : GLD + s + R,
    b: (s) => chalk ? chalk.bold(s) : B + s + R,
    w: (s) => chalk ? chalk.white(s) : WHT + s + R,
};

const BOX = { top: '─', tm: '┬', tl: '┌', tr: '┐', bt: '─', bm: '┴', bl: '└', br: '┘', v: '│', vm: '├', md: '─', mm: '┼', vr: '│', rm: '┤' };

function forceBar(n) {
    const f = Math.min(Math.max(Math.round(n), 0), 5);
    return f > 0 ? (GLD + '█'.repeat(f) + R) : (GRY + '░'.repeat(5) + R);
}

const etaCalc = () => {
    const n = Date.now(), next = Math.floor(n/60000)*60000 + 60000, rem = next - n;
    return C.g(Math.floor(rem/60000) + 'm ' + Math.floor((rem%60000)/1000) + 's');
};
const agoCalc = (ts) => {
    if (!ts) return C.gy('---');
    const d = Date.now() - ts, m = Math.floor(d/60000);
    return m < 60 ? C.gy(m + 'm △') : C.gy(Math.floor(m/60) + 'h ' + (m%60) + 'm △');
};

const IC = { long: GRN + '▲ LONG' + R, short: RED + '▼ SHORT' + R, hold: '⏳', yes: GRN + '✅' + R, no: RED + '❌' + R };

async function fetchJSON(k, d) { try { const x = await redis.get(k); return x ? JSON.parse(x) : d; } catch { return d; } }
process.on('uncaughtException', (e) => console.error('ERR:', e.message));

// === DATA FETCHERS ===
async function getSniper() {
    const eta = etaCalc();
    const t = await redis.smembers('executor:paper:open_trades');
    if (!t || !t.length) return [{ a: '---', s: 'SCAN', d: C.gy('---'), e: '---', tp: '---', sl: '---', et: eta }];
    return t.slice(0, 5).map(x => {
        const j = JSON.parse(x);
        const long = (j.direction||j.side||'BUY').toUpperCase() === 'BUY';
        const rs = j.reason||j.signal||'OB';
        return { a: (j.symbol||'---').replace('USDT',''), s: rs.toUpperCase().includes('FVG')?C.g('⚡ '+rs):C.r('🧱 '+rs), d: long?IC.long:IC.short, e: j.entryPrice?C.c(j.entryPrice.toFixed(2)):C.gy('---'), tp: j.takeProfit?C.gr(j.takeProfit.toFixed(2)):C.gy('---'), sl: j.stopLoss?C.r(j.stopLoss.toFixed(2)):C.gy('---'), et: eta };
    });
}

async function getAudit() {
    const r = await redis.smembers('executor:paper:resolved_trades');
    if (!r || !r.length) return [{ a: '---', res: 'SIN OPS', pnl: '---', st: IC.hold, win: '---' }];
    let w = 0;
    return r.slice(0, 10).map(x => {
        const j = JSON.parse(x), p = parseFloat(j.pnl)||0;
        if (p > 0) w++;
        return { a: (j.symbol||'---').replace('USDT',''), res: (j.reason||j.signal||'CLOSE').toUpperCase().substring(0,8), pnl: p>=0?C.gr('+$'+p.toFixed(2)):C.r('-$'+Math.abs(p).toFixed(2)), st: p>=0?IC.yes:IC.no, win: (w*100/r.length).toFixed(0)+'%' };
    });
}

// ═══════════════════════════════════════════════════════════════
// v10.0 COMBAT HUD: POSICIONES ACTIVAS (EN COMBATE)
// ═══════════════════════════════════════════════════════════════
function toColombiaTime(ts) {
    try {
        if (!ts && ts !== 0) return C.gy('---');
        // Force to integer if it's a numeric string or number
        const num = typeof ts === 'string' ? parseInt(ts, 10) : ts;
        const d = new Date(num);
        if (isNaN(d.getTime()) || d.getFullYear() < 2020) return C.gy('---');
        return d.toLocaleTimeString('en-US', { timeZone: 'America/Bogota', hour12: true, hour: '2-digit', minute: '2-digit', second: '2-digit' });
    } catch { return C.gy('---'); }
}

function fmtPrice(p, dec) {
    if (!p || p <= 0) return C.gy('---');
    const d = p > 1000 ? 2 : p > 1 ? 4 : 6;
    return '$' + p.toFixed(dec || d);
}

async function getActivePositions() {
    try {
        // ═══ STEP 1: Build enrichment map from executor:live:order:* and executor:paper:order:* ═══
        const liveOrderKeys = await redis.keys('executor:live:order:*').catch(() => []) || [];
        const paperOrderKeys = await redis.keys('executor:paper:order:*').catch(() => []) || [];
        const allOrderKeys = [...liveOrderKeys, ...paperOrderKeys];

        // Map: tradeId -> full order data, and also timestamp -> full order data (for cross-matching)
        const orderById = {};
        const orderByTimestamp = {};
        for (const key of allOrderKeys) {
            try {
                const raw = await redis.get(key).catch(() => null);
                if (!raw) continue;
                const order = JSON.parse(raw);
                const tid = order.tradeId || key.split(':').pop();
                orderById[tid] = order;
                // Also index by the timestamp portion for cross-matching paper→live
                const tsMatch = tid.match(/\d{13}/);
                if (tsMatch) {
                    if (!orderByTimestamp[tsMatch[0]]) orderByTimestamp[tsMatch[0]] = order;
                }
            } catch {}
        }

        // ═══ STEP 2: Read Set entries (minimal: tradeId, symbol, openedAt) ═══
        const paperTrades = await redis.smembers('executor:paper:open_trades').catch(() => []) || [];
        const liveTrades = await redis.smembers('executor:live:open_trades').catch(() => []) || [];

        const seenTimestamps = new Set(); // Dedup by base timestamp (paper+live = same trade)
        const positions = [];
        const activeSymbols = new Set(); // Track for radar cross-reference

        for (const tradeJson of [...paperTrades, ...liveTrades]) {
            try {
                const stub = JSON.parse(tradeJson);
                const tradeId = stub.tradeId || stub.id || '';
                const symbol = stub.symbol || '---';
                const openedAt = parseInt(stub.openedAt || stub.timestamp || 0, 10);
                const mode = (stub.executorMode || 'PAPER').toUpperCase();

                // Dedup: paper-1777003932235-xxx and live-1777003932235-yyy are the SAME trade
                const tsMatch = tradeId.match(/(\d{13})/);
                const baseTs = tsMatch ? tsMatch[1] : tradeId;
                if (seenTimestamps.has(baseTs + symbol)) continue;
                seenTimestamps.add(baseTs + symbol);

                // ═══ STEP 3: Enrich stub with full order data ═══
                let order = orderById[tradeId] || null;
                // Cross-match: if paper trade, try to find live order with same timestamp
                if (!order && tsMatch) {
                    order = orderByTimestamp[tsMatch[1]] || null;
                }

                // Extract fields with surgical parseFloat (handles string numbers like "98.790120")
                const entryPrice = parseFloat(order?.entryPrice || order?.rawEntryPrice || stub.entryPrice || 0);
                const sl = parseFloat(order?.stopLoss || stub.stopLoss || 0);
                const tp = parseFloat(order?.takeProfit || stub.takeProfit || 0);
                const side = (order?.side || stub.side || stub.direction || 'buy').toUpperCase();
                const isLong = side === 'BUY' || side === 'LONG';
                const timestamp = parseInt(order?.timestamp || openedAt || 0, 10);

                // Current price
                const symbolShort = symbol.replace('USDT', '').replace('/USDT', '');
                activeSymbols.add(symbolShort);
                const cpRaw = await redis.get('current_price:' + symbol).catch(() => null) || '0';
                const currentPrice = parseFloat(cpRaw);

                // Price decimals
                const dec = entryPrice > 1000 ? 2 : entryPrice > 1 ? 4 : 6;

                // PnL % (real-time)
                let pnlPct = 0;
                let pnlStr = C.gy('---');
                if (currentPrice > 0 && entryPrice > 0) {
                    pnlPct = ((currentPrice - entryPrice) / entryPrice) * 100;
                    if (!isLong) pnlPct = -pnlPct;
                    const sign = pnlPct >= 0 ? '+' : '';
                    pnlStr = pnlPct >= 0
                        ? C.gr(sign + pnlPct.toFixed(2) + '%')
                        : C.r(sign + pnlPct.toFixed(2) + '%');
                }

                // Entry + Time + Age (Cronómetro de Supervivencia)
                let ageStr = '';
                if (timestamp > 0) {
                    const diffMs = Date.now() - timestamp;
                    const hours = Math.floor(diffMs / 3600000);
                    const minutes = Math.floor((diffMs % 3600000) / 60000);
                    ageStr = hours > 0 ? `${hours}h ${minutes}m` : `${minutes}m`;
                }
                const entryStr = entryPrice > 0
                    ? C.c('$' + entryPrice.toFixed(dec)) + C.gy(' @ ') + C.w(toColombiaTime(timestamp)) + (ageStr ? C.gy(' ') + C.y('[' + ageStr + ']') : '')
                    : C.gy('---');

                // Current price
                const curStr = currentPrice > 0 ? C.w('$' + currentPrice.toFixed(dec)) : C.gy('---');

                // TP / SL (TP missing = DYNAMIC, SL from string)
                const tpStr = tp > 0 ? C.gr('↑$' + tp.toFixed(dec)) : C.y('DYNAMIC');
                const slStr = sl > 0 ? C.r('↓$' + sl.toFixed(dec)) : C.y('DYNAMIC');

                // Side display
                const sideStr = isLong ? (GRN + '▲ LONG' + R) : (RED + '▼ SHORT' + R);

                // Mode badge + ID
                const modeTag = mode === 'LIVE' ? C.gr('L') : C.y('P');
                const idShort = tradeId ? tradeId.substring(0, 8) : '---';

                positions.push({
                    label: C.b(symbolShort) + C.gy('/') + modeTag,
                    side: sideStr,
                    entry: entryStr,
                    current: curStr,
                    tpsl: tpStr + C.gy(' / ') + slStr,
                    pnl: pnlStr,
                    _pnlVal: pnlPct,
                    _symbol: symbolShort
                });
            } catch {
                // Skip invalid trade silently
            }
        }

        // Store active symbols globally for radar cross-reference
        getActivePositions._activeSymbols = activeSymbols;

        if (positions.length === 0) {
            getActivePositions._activeSymbols = new Set();
            return [{ label: C.gy('---'), side: C.gy('ESPERANDO OBJETIVO'), entry: C.gy('---'), current: C.gy('---'), tpsl: C.gy('---'), pnl: C.gy('---'), _pnlVal: 0 }];
        }

        return positions;
    } catch (e) {
        getActivePositions._activeSymbols = new Set();
        return [{ label: C.r('ERR'), side: C.gy(e.message?.substring(0,20) || 'ERROR'), entry: C.gy('---'), current: C.gy('---'), tpsl: C.gy('---'), pnl: C.gy('---'), _pnlVal: 0 }];
    }
}

// ═══════════════════════════════════════════════════════════════
// v10.0 COMBAT HUD: RADAR DE PRÓXIMOS OBJETIVOS (ACECHO)
// ═══════════════════════════════════════════════════════════════
async function getRadarTargets() {
    try {
        const oracleKeys = await redis.keys('oracle:features:*').catch(() => []) || [];
        if (oracleKeys.length === 0) {
            return [{ sym: C.gy('---'), regime: C.gy('SIN DATOS'), conf: C.gy('---'), vol: C.gy('---'), status: C.gy('📡 OFFLINE') }];
        }

        const targets = [];
        for (const key of oracleKeys) {
            try {
                const raw = await redis.get(key).catch(() => null);
                if (!raw) continue;
                const data = JSON.parse(raw);
                const symbol = key.replace('oracle:features:', '').replace('USDT', '').replace('/USDT', '');
                const confidence = parseFloat(data.confidence || data.score || 0);
                const regime = (data.regime || 'NEUTRAL').toUpperCase();
                const volatility = parseFloat(data.volatility || data.atr || 0);
                const volPct = (volatility * 100).toFixed(1) + '%';

                // Color-code regime
                let regC = C.w(regime);
                if (regime.includes('BULL')) regC = C.gr('📈 ' + regime);
                else if (regime.includes('BEAR')) regC = C.r('📉 ' + regime);
                else if (regime.includes('CRASH') || regime.includes('FLASH')) regC = C.r('💥 ' + regime);
                else if (regime.includes('VOLATIL') || regime.includes('HIGH')) regC = C.y('⚠️ ' + regime);
                else if (regime.includes('LOW_VOL') || regime.includes('RANGE')) regC = C.gy('😴 ' + regime);

                // Confidence bar
                let confStr;
                if (confidence >= 0.80) confStr = C.gr('█'.repeat(Math.round(confidence * 5)) + ' ' + (confidence * 100).toFixed(0) + '%');
                else if (confidence >= 0.50) confStr = C.y('█'.repeat(Math.round(confidence * 5)) + ' ' + (confidence * 100).toFixed(0) + '%');
                else if (confidence > 0) confStr = C.r('█'.repeat(Math.max(1, Math.round(confidence * 5))) + ' ' + (confidence * 100).toFixed(0) + '%');
                else confStr = C.gy('░░░░░ 0%');

                // Status based on confidence
                let status;
                if (confidence >= 0.80) status = C.gr('🔥 APUNTANDO');
                else if (confidence >= 0.60) status = C.y('⚡ ACERCANDO');
                else if (confidence > 0) status = C.c('👁️ OBSERVANDO');
                else status = C.gy('💤 DORMIDO');

                targets.push({
                    sym: C.b(symbol),
                    regime: regC,
                    conf: confStr,
                    vol: volatility > 0.03 ? C.r(volPct) : (volatility > 0.015 ? C.y(volPct) : C.gy(volPct)),
                    status: status,
                    _conf: confidence
                });
            } catch {
                // Skip invalid oracle entries
            }
        }

        if (targets.length === 0) {
            return [{ sym: C.gy('---'), regime: C.gy('SIN DATOS'), conf: C.gy('---'), vol: C.gy('---'), status: C.gy('📡 CALIBRANDO') }];
        }

        // Sort by confidence descending, take top 5
        targets.sort((a, b) => (b._conf || 0) - (a._conf || 0));
        return targets.slice(0, 5);
    } catch (e) {
        return [{ sym: C.r('ERR'), regime: C.gy(e.message?.substring(0,20) || 'ERROR'), conf: C.gy('---'), vol: C.gy('---'), status: C.gy('⚠️ ERROR') }];
    }
}

async function getSMC() {
    const syms = ['BTC','ETH','SOL','BNB','XRP','ADA','LINK','AVAX','DOT','NEAR','MATIC','ATOM'];
    const mat = []; let tot = { ob:0, fvg:0, sw:0, sym:0 };
    for (const s of syms) {
        try {
            const obD = await redis.get('smc:orderblocks:'+s+'USDT');
            const fvgD = await redis.get('smc:fvgs:'+s+'USDT');
            const swD = await redis.get('smc:sweeps:'+s+'USDT');
            let ob=[], fvg=[], sw=[];
            try { ob = (obD?.startsWith('['))?JSON.parse(obD):[]; fvg=(fvgD?.startsWith('['))?JSON.parse(fvgD):[]; sw=(swD?.startsWith('['))?JSON.parse(swD):[]; } catch { ob=[]; fvg=[]; sw=[]; }
            if(!Array.isArray(ob)) ob=[]; if(!Array.isArray(fvg)) fvg=[]; if(!Array.isArray(sw)) sw=[];
            const obU = ob.filter(x=>(x.type||'').indexOf('bull')>=0).length;
            const obD_ = ob.filter(x=>(x.type||'').indexOf('bear')>=0).length;
            const fvgU = fvg.filter(x=>(x.type||'').indexOf('bull')>=0).length;
            const fvgD_ = fvg.filter(x=>(x.type||'').indexOf('bear')>=0).length;
            const sweeps = sw.length;
            const f = obU + obD_ + fvgU + fvgD_ + sweeps;
            if(f > 0) tot.sym++;
            let lt = 0; [...ob,...fvg,...sw].forEach(x=>{ if(x.timestamp>lt) lt=x.timestamp; });
            tot.ob+=obU+obD_; tot.fvg+=fvgU+fvgD_; tot.sw+=sweeps;
            mat.push({ a:s, obU, obD:obD_, fvgU, fvgD:fvgD_, sw:sweeps, f:f>0?forceBar(f):forceBar(0), ago:lt>0?agoCalc(lt):C.gy('---') });
        } catch { mat.push({a:s, obU:0, obD:0, fvgU:0, fvgD:0, sw:0, f:forceBar(0), ago:C.gy('---')}); }
    }
    return { m: mat, t: tot };
}

async function getOracleML() {
    const syms = ['BTC','ETH','SOL','BNB','XRP','ADA','LINK','AVAX','DOT','NEAR','MATIC','ATOM'];
    const res = [];
    for (const s of syms) {
        try {
            const o = await fetchJSON('oracle:features:'+s+'USDT', {});
            const w = await fetchJSON('wfa:latest:'+s+'USDT', {});
            const regime = (o.regime || 'NEUTRAL').toUpperCase();
            const scoreVal = parseFloat(w.score || w.fitness || 0);
            let score = (w.score !== undefined || w.fitness !== undefined) ? scoreVal.toFixed(2) : '---';
            if (score === '---' || score === '0.00') {
                score = 'COLD_START';
            }
            const volVal = parseFloat(o.volatility || 0);
            const vol = o.volatility !== undefined ? (volVal * 100).toFixed(1) + '%' : '---';
            let act = C.gy('WAIT');
            const ra = (o.action || 'WAIT').toUpperCase();
            if (ra === 'BUY' || ra === 'LONG') act = C.gr('BUY 🚀');
            else if (ra === 'SELL' || ra === 'SHORT') act = C.r('SELL 📉');
            let regC = C.w(regime);
            if (regime.includes('BULL')) regC = C.gr('📈 ' + regime);
            else if (regime.includes('BEAR')) regC = C.r('📉 ' + regime);
            else if (regime.includes('CRASH')) regC = C.r('💥 ' + regime);
            else if (regime.includes('VOLATIL') || regime.includes('HIGH')) regC = C.y('⚠️ ' + regime);
            else if (regime.includes('LOW_VOL') || regime.includes('RANGE')) regC = C.gy('😴 ' + regime);
            let scoC = C.gy(score);
            if (score !== '---' && score !== 'COLD_START') {
                if (scoreVal >= 0.7) scoC = C.gr('🎯 ' + score);
                else if (scoreVal >= 0.5) scoC = C.y('🎯 ' + score);
                else scoC = C.r('🎯 ' + score);
            } else if (score === 'COLD_START') {
                scoC = C.gy('🧬 APRENDIENDO');
            }

            // ═══ FORESIGHT: Cálculo de Colisión Predictiva ═══
            let eta = C.gy('---');
            if (regime.includes('CRASH') || regime.includes('FLASH')) {
                eta = C.r('🛡️ Bloqueo Defensivo');
            } else if (score === 'COLD_START' && !o.regime) {
                eta = C.y('⏳ Calibrando IA...');
            } else if (regime.includes('LOW_VOL') || regime.includes('RANGE') || regime === 'NEUTRAL') {
                // Calcular tiempo hasta próxima sesión (NY 09:30 EST o London 08:00 UTC)
                const now = new Date();
                const utcH = now.getUTCHours(), utcM = now.getUTCMinutes();
                const nowMin = utcH * 60 + utcM;
                // London 08:00 UTC = 480min, NY 14:30 UTC = 870min
                const sessions = [
                    { name: 'London', min: 480 },
                    { name: 'NY', min: 870 },
                    { name: 'London', min: 480 + 1440 }, // tomorrow
                    { name: 'NY', min: 870 + 1440 }
                ];
                let bestSession = null;
                for (const sess of sessions) {
                    if (sess.min > nowMin) { bestSession = sess; break; }
                }
                if (bestSession) {
                    const diffMin = bestSession.min - nowMin;
                    const h = Math.floor(diffMin / 60);
                    const m = diffMin % 60;
                    eta = C.c('🕐 ' + bestSession.name + ' en ' + h + 'h ' + m + 'm');
                }
            } else if (scoreVal >= 0.7) {
                // WFA alta + hay datos ML → calcular colisión táctica SMC real
                const pBase = s + 'USDT';
                try {
                    const keysToGet = ['current_price:'+pBase, 'indicators:atr:'+pBase, 'atr:'+pBase, 'smc:fvgs:'+pBase, 'smc:orderblocks:'+pBase];
                    const [cpriceRaw, indAtrRaw, bAtrRaw, fvgsRaw, obsRaw] = await redis.mget(...keysToGet);
                    const cprice = parseFloat(cpriceRaw || 0);
                    const atr = parseFloat(indAtrRaw || bAtrRaw || 0);
                    
                    if (cprice > 0 && atr > 0) {
                        let fvgs = [], obs = [];
                        try { fvgs = fvgsRaw ? JSON.parse(fvgsRaw) : []; } catch {}
                        try { obs = obsRaw ? JSON.parse(obsRaw) : []; } catch {}
                        
                        let minTarget = null;
                        let minDist = Infinity;
                        
                        const checkTarget = (arr) => {
                            if (!Array.isArray(arr)) return;
                            arr.forEach(t => {
                                const targetPrice = t.midPoint || t.price || ((t.top && t.bottom) ? (t.top + t.bottom) / 2 : 0);
                                if (targetPrice > 0) {
                                    const dist = Math.abs(cprice - targetPrice);
                                    if (dist < minDist) { minDist = dist; minTarget = targetPrice; }
                                }
                            });
                        };
                        
                        checkTarget(fvgs);
                        checkTarget(obs);
                        
                        if (minDist !== Infinity && minTarget && minDist < cprice * 0.1) {
                            // Thermokinetic Multiplier: Ajustar velocidad del ATR según sesión
                            const nowUTC = new Date();
                            const uH = nowUTC.getUTCHours();
                            // Overlap London/NY: 12:00 a 16:00 UTC (velocidad x1.5)
                            // Zona muerta Asia (00:00 - 05:00 UTC) (velocidad x0.6)
                            let velocityMultiplier = 1.0;
                            if (uH >= 12 && uH <= 16) velocityMultiplier = 1.5;
                            else if (uH >= 0 && uH <= 5) velocityMultiplier = 0.6;
                            
                            // Velocidad neta ajustada por WFA (Mayor predictibilidad = mayor tracción direccional)
                            const wfaTraction = scoreVal > 0.8 ? 1.2 : 1.0;
                            const adjustedATR = atr * velocityMultiplier * wfaTraction;
                            
                            // ETA = Distancia / ATR_Ajustado * mins_por_vela
                            const velasEst = Math.max(1, minDist / adjustedATR);
                            const minEst = Math.round(velasEst * 5); // velas de 5m
                            
                            // Cálculo de Probabilidad Cuántica de Impacto
                            // Inversa de la distancia y dependiente del WFA. Tope 99%
                            const prob = Math.min(99, Math.round((0.8 / (velasEst || 1)) * scoreVal * 100) + 15);
                            
                            const priceCoord = minTarget > 1000 ? minTarget.toFixed(0) : minTarget.toFixed(4);
                            
                            if (minEst < 10) {
                                eta = C.gr(`🎯 $${priceCoord} en ~${minEst}m (${prob}%)`);
                            } else if (minEst > 480) {
                                const h_est = Math.floor(minEst / 60);
                                eta = C.gy(`📐 $${priceCoord} lejano (~${h_est}h)`);
                            } else {
                                const h = Math.floor(minEst / 60);
                                const m = minEst % 60;
                                const timeStr = h > 0 ? (h + 'h ' + m + 'm') : (m + 'm');
                                eta = C.c(`🎯 $${priceCoord} en ${timeStr}`);
                            }
                        } else {
                            eta = C.y('🔍 Mapeando Tesseract SMC');
                        }
                    } else if (atr > 0) {
                        const minFallback = Math.round((3 / (atr * 100)) * 5);
                        eta = C.gr('⚡ Convergiendo (~' + minFallback + 'm)');
                    } else {
                        eta = C.y('🔍 Analizando Ticker');
                    }
                } catch {
                    eta = C.y('🔍 Evaluando Riesgo...');
                }
            } else if (o.regime && scoreVal > 0 && scoreVal < 0.7) {
                eta = C.y('🔍 Convergiendo...');
            } else if (o.regime) {
                eta = C.gy('📡 Monitoreando');
            }

            res.push({ a:s, reg:regC, sco:scoC, vol:vol, act, eta });
        } catch { res.push({ a:s, reg:C.gy('---'), sco:C.gy('---'), vol:C.gy('---'), act:C.gy('---'), eta:C.gy('---') }); }
    }
    return res;
}

async function getScore() {
    const s = {'Bullish FVG':{t:0,w:0,p:0}, 'Bearish FVG':{t:0,w:0,p:0}, 'Bullish OB':{t:0,w:0,p:0}, 'Bearish OB':{t:0,w:0,p:0}, 'Other':{t:0,w:0,p:0}};
    const r = await redis.smembers('executor:paper:resolved_trades');
    if(r?.length) r.forEach(x=>{ const j=JSON.parse(x), rs=(j.reason||j.signal||'').toUpperCase(); let k='Other'; if(rs.includes('FVG'))k=rs.includes('BEAR')?'Bearish FVG':'Bullish FVG'; else if(rs.includes('OB')||rs.includes('ORDER'))k=rs.includes('BEAR')?'Bearish OB':'Bullish OB'; if(s[k]){s[k].t++;const p=parseFloat(j.pnl)||0;s[k].p+=p;if(p>0)s[k].w++;} });
    return Object.entries(s).map(([n,d])=>({strat:n,trd:String(d.t),wr:d.t?Math.round(d.w/d.t*100)+'%':'0%',pnl:d.p>=0?C.gr('+$'+d.p.toFixed(2)):C.r('-$'+Math.abs(d.p).toFixed(2))}));
}

async function getStats() {
    try {
        const mod = await redis.get('mode:current') || 'PAPER';
        const prefix = mod === 'LIVE' ? 'executor:live' : 'executor:paper';
        const cap = JSON.parse(await redis.get('capital:allocation')||'{}');
        const open = await redis.scard(prefix + ':open_trades');
        const res = await redis.smembers(prefix + ':resolved_trades');
        let pnl = 0; if(res) res.forEach(x=>{try{pnl+=parseFloat(JSON.parse(x).pnl||0);}catch{}});
        const maxTrades = 5;
        return { open: open, maxP: maxTrades, resolved: res?.length||0, pnl, doc: cap.doctrine||'N/A' };
    } catch { return {open:0,maxP:5,resolved:0,pnl:0,doc:'N/A'}; }
}

// === MAIN ===
async function render() {
    process.stdout.write('\x1Bc\x1b[0;0H');
    const ts = new Date().toISOString().replace('T',' ').split('.')[0];
    const mod = await redis.get('mode:current') || 'PAPER';
    const st = await getStats();
    const pnlC = st.pnl >= 0 ? C.gr : C.r;
    
    // Get BERSERKER status
    const bersActive = await redis.get('berserker:active') || 'false';
    const bersLock = await redis.get('berserker:stairlock:core') || '100';
    const bersStatus = bersActive === 'true' ? C.gr('ON ') : C.r('OFF');
    const bersStatusStr = bersActive === 'true' ? 'ON' : 'OFF';
    
    console.log(C.b(C.c('  ETHERAI QUANTUM v10.0 COMBAT HUD | ' + ts + ' | ' + (mod==='LIVE'?'●':'○') + ' ' + mod)));
    console.log(DIM + '─'.repeat(80) + R);
    
    // SNIPER
    try {
        const sn = await getSniper();
        const t1 = new Table({ head: [B+'ACTIVO',B+'SIGNAL',B+'DIRECCIÓN',B+'ENTRY',B+'TP',B+'SL',B+'ETA'], chars: BOX, style:{head:[],border:[GRY],padding:1} });
        sn.forEach(x=>t1.push([x.a,x.s,x.d,x.e,x.tp,x.sl,x.et]));
        console.log('\n' + C.b(C.r('  🏹 SETUP SNIPER (SMC)')) + C.w(' | ' + st.open + ' trades'));
        console.log(t1.toString());
    } catch {}
    
    // AUDIT
    try {
        const au = await getAudit();
        const t2 = new Table({ head: [B+'ACTIVO',B+'RESULT',B+'PNL',B+'STATUS',B+'WIN%'], chars: BOX, style:{head:[],border:[GRY],padding:1} });
        au.slice(0, 5).forEach(x=>t2.push([x.a,x.res,x.pnl,x.st,x.win]));
        console.log('\n' + C.b(C.c('  ⚖️ AUDITORÍA (RESOLVED)')) + C.w(' | ' + (au[0].a==='---'?'0':au.length) + ' trades'));
        console.log(t2.toString());
    } catch {}
    
    // ═══ v10.0 COMBAT TABLE: POSICIONES ACTIVAS (EN COMBATE) ═══
    try {
        const pos = await getActivePositions();
        const tActive = new Table({
            head: [B+'ACTIVO/ID', B+'LADO', B+'ENTRADA (PRECIO - HORA - EDAD)', B+'ACTUAL', B+'TP / SL', B+'PNL %'],
            chars: BOX,
            style: { head: [], border: [GRY], padding: 1 },
            colWidths: [16, 12, 36, 14, 26, 12]
        });
        const posCount = pos[0].label && pos[0].side && pos[0].side.toString().includes('ESPERANDO') ? 0 : pos.length;
        pos.slice(0, 5).forEach(x => tActive.push([x.label, x.side, x.entry, x.current, x.tpsl, x.pnl]));
        console.log('\n' + C.b(C.y('  ⚔️ POSICIONES ACTIVAS (EN COMBATE)')) + C.w(' | ' + posCount + ' vivas') + C.gy('  [COL/EST]'));
        console.log(tActive.toString());
    } catch {
        console.log('\n' + C.b(C.y('  ⚔️ POSICIONES ACTIVAS')) + C.gy(' | ⚠️ Error de lectura'));
    }

    // ═══ v10.0 RADAR TABLE: PRÓXIMOS OBJETIVOS (ACECHO) ═══
    try {
        const radar = await getRadarTargets();
        const tRadar = new Table({
            head: [B+'SÍMBOLO', B+'RÉGIMEN (ORACLE)', B+'CONFIANZA', B+'VOL (ATR)', B+'STATUS'],
            chars: BOX,
            style: { head: [], border: [GRY], padding: 1 },
            colWidths: [12, 22, 18, 12, 18]
        });
        radar.forEach(x => tRadar.push([x.sym, x.regime, x.conf, x.vol, x.status]));
        const topConf = radar[0]?._conf || 0;
        const radarIcon = topConf >= 0.80 ? C.gr('🔥') : (topConf >= 0.50 ? C.y('⚡') : C.gy('📡'));
        console.log('\n' + C.b(C.r('  🎯 RADAR DE PRÓXIMOS OBJETIVOS (ACECHO)')) + C.w(' | Top ' + radar.length) + ' ' + radarIcon);
        console.log(tRadar.toString());
    } catch {
        console.log('\n' + C.b(C.r('  🎯 RADAR')) + C.gy(' | ⚠️ Oracle offline'));
    }
    
    // SMC
    try {
        const sm = await getSMC();
        const t3 = new Table({ head: [B+'ACT',GRN+'OB▲',RED+'OB▼',GRN+'FVG▲',RED+'FVG▼',CYN+'SWEEP',GLD+'FUERZA',GRY+'EDAD SMC'], chars: BOX, style:{head:[],border:[GRY],padding:1} });
        sm.m.slice(0,6).forEach(x=>t3.push([C.b(x.a),C.gr(x.obU),C.r(x.obD),C.gr(x.fvgU),C.r(x.fvgD),C.c(x.sw),x.f,x.ago]));
        console.log('\n' + C.b(C.m('  🧠 SMC INTELLIGENCE MATRIX (LIVE)')));
        console.log(t3.toString());
        console.log(C.gy('  Totals: ') + sm.t.ob + ' OBs | ' + sm.t.fvg + ' FVGs | ' + sm.t.sw + ' Sweeps | Symbols: ' + sm.t.sym + R);
    } catch {}

    // ORACLE ML
    try {
        const om = await getOracleML();
        const t_ml = new Table({ head: [B+'ACTIVO',B+'REGIMEN (ML)',B+'WFA SCORE',B+'VOLATILIDAD',B+'ACCIÓN',B+'⏱️ ETA / FORECAST'], chars: BOX, style:{head:[],border:[GRY],padding:1} });
        om.slice(0, 6).forEach(x=>t_ml.push([C.b(x.a),x.reg,x.sco,x.vol,x.act,x.eta]));
        console.log('\n' + C.b(C.c('  🧠 ORACLE NEURAL BRAIN & WFA (ML)')));
        console.log(t_ml.toString());
    } catch {}
    
    // SCORE
    try {
        const sc = await getScore();
        const t4 = new Table({ head: [B+'STRATEGY',B+'TRADES',B+'WIN RATE',B+'PNL'], chars: BOX, style:{head:[],border:[GRY],padding:1} });
        sc.forEach(x=>t4.push([x.strat,x.trd,x.wr,x.pnl]));
        console.log('\n' + C.b(C.g('  🏆 SIGNAL SCOREBOARD (PER-REASON)')));
        console.log(t4.toString());
    } catch {}
    
    // FOOTER
    console.log('\n' + DIM + '─'.repeat(80) + R);
    console.log(C.gy('  Refresco: 3s | Redis: 127.0.0.1:6379 | CPU: ') + C.g(os.loadavg()[0].toFixed(1)) + C.gy(' | Engine: wf-classic-hud.cjs | Status: ') + C.gr('ONLINE'));
    console.log(DIM + '─'.repeat(80) + R);
    console.log(C.gy('  BERS: ') + bersStatus + C.gy(' | Doctrine: ') + C.c(st.doc) + C.gy(' | Trades: ') + C.c(st.open) + '/' + C.c(st.maxP) + C.gy(' | Resolved: ') + C.c(st.resolved) + C.gy(' | PnL: ') + pnlC((st.pnl>=0?'+':'') + st.pnl.toFixed(2)));
    console.log(DIM + '─'.repeat(80) + R);
}

console.log(C.c('[WF-COMBAT-HUD] v10.0 - Módulo de Combate + Radar Activo - Iniciando...'));
setInterval(render, 3000);
render();
process.on('SIGINT', () => { console.log(C.gy('\n[WF] Apagando...')); process.exit(0); });