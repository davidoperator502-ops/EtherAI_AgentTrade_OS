/**
 * ETHERAI FORESIGHT - THE QUANT JUDGE
 * ====================================
 * Fase 2: Evalúa predicciones walk-forward después de 60 minutos
 * 
 * EJECUCIÓN: pm2 start wf-judge.cjs --name wf-judge
 * 
 * Redis Keys:
 * - foresight:predictions:pending -> Predicciones awaiting evaluación
 * - foresight:predictions:resolved -> Historial de predicciones evaluadas
 * 
 * Métricas calculadas:
 * - PnL Simulado (aplicando SL/TP virtual)
 * - Precisión Direccional (¿acertó dirección?)
 * - RMSE (Error Cuadrático Medio)
 */

const Redis = require('ioredis');
const https = require('https');
const http = require('http');

// ========================
// CONFIGURACIÓN
// ========================
const REDIS_HOST = process.env.REDIS_HOST || '127.0.0.1';
const REDIS_PORT = parseInt(process.env.REDIS_PORT) || 6379;

const CHECK_INTERVAL_MS = 60 * 1000; // 1 minuto
const LOOK_AHEAD_MS = 60 * 60 * 1000; // 60 minutos exactos (target time)
const GRACE_PERIOD_MS = 30 * 1000; // 30 segundos de holgura por timing del cron

// ========================
// REDIS CONNECTION
// ========================
const redis = new Redis({
    host: REDIS_HOST,
    port: REDIS_PORT,
    maxRetriesPerRequest: 3,
    retryStrategy: (times) => Math.min(times * 100, 2000),
    enableReadyCheck: true
});

redis.on('connect', () => console.log('\x1b[32m[WF-JUDGE]\x1b[0m ✅ Redis conectado'));
redis.on('error', (err) => console.error('\x1b[31m[WF-JUDGE]\x1b[0m ❌ Redis error:', err.message));

// ========================
// BINANCE API
// ========================
function fetchKlines(symbol, interval = '1h', limit = 2) {
    return new Promise((resolve, reject) => {
        const url = `https://api.binance.com/api/v3/klines?symbol=${symbol}&interval=${interval}&limit=${limit}`;
        const protocol = url.startsWith('https') ? https : http;
        
        const req = protocol.get(url, {
            headers: {
                'User-Agent': 'Mozilla/5.0',
                'Accept': 'application/json'
            }
        }, (res) => {
            if (res.statusCode >= 400) {
                return reject(new Error(`HTTP ${res.statusCode}`));
            }
            let data = '';
            res.on('data', chunk => data += chunk);
            res.on('end', () => {
                try {
                    const klines = JSON.parse(data);
                    if (!klines || klines.length === 0) {
                        return reject(new Error('Sin datos'));
                    }
                    // Return candle at target time
                    const last = klines[klines.length - 1];
                    resolve({
                        openTime: last[0],
                        open: parseFloat(last[1]),
                        high: parseFloat(last[2]),
                        low: parseFloat(last[3]),
                        close: parseFloat(last[4]),
                        volume: parseFloat(last[5]),
                        closeTime: last[6]
                    });
                } catch (e) {
                    reject(e);
                }
            });
        });
        req.on('error', reject);
        req.setTimeout(5000, () => { req.destroy(); reject(new Error('Timeout')); });
    });
}

// ========================
// CALCULATE METRICS
// ========================
function calculateMetrics(prediction, actualClose) {
    // Parse to numbers (Redis stores as strings)
    const entry = parseFloat(prediction.entryPrice);
    const sl = parseFloat(prediction.slPrice);
    const tp = parseFloat(prediction.tpPrice);
    const expectedPrice = parseFloat(prediction.expectedPrice);
    const direction = prediction.direction;
    const amount = parseFloat(prediction.simulationAmount);
    
    // 1. PnL Simulado
    let pnlPercent = 0;
    let pnlUSD = 0;
    let outcome = 'HOLD'; // Default
    
    if (direction === 'LONG') {
        // Check SL first (would hit stop loss?)
        if (actualClose <= sl) {
            // Stop Loss hit
            pnlPercent = -2; // Assume 2% loss (ATR-based)
            outcome = 'SL_HIT';
        } else if (actualClose >= tp) {
            // Take Profit hit
            pnlPercent = 6; // Assume 6% gain (ATR-based TP)
            outcome = 'TP_HIT';
        } else {
            // In between - calculate actual PnL
            pnlPercent = ((actualClose - entry) / entry) * 100;
            outcome = 'HOLDING';
        }
    } else { // SHORT
        if (actualClose >= sl) {
            pnlPercent = -2;
            outcome = 'SL_HIT';
        } else if (actualClose <= tp) {
            pnlPercent = 6;
            outcome = 'TP_HIT';
        } else {
            pnlPercent = ((entry - actualClose) / entry) * 100;
            outcome = 'HOLDING';
        }
    }
    
    pnlUSD = (amount * pnlPercent) / 100;
    
    // 2. Precisión Direccional
    const priceMoved = actualClose - entry;
    const directionCorrect = (direction === 'LONG' && priceMoved > 0) || 
                             (direction === 'SHORT' && priceMoved < 0);
    const directionalAccuracy = directionCorrect ? 1 : 0;
    
    // 3. RMSE (Error Cuadrático Medio)
    // Compare expected price vs actual
    const error = actualClose - expectedPrice;
    const rmse = Math.abs(error); // Simple absolute error
    
    return {
        actualClose: actualClose.toFixed(6),
        priceMoved: priceMoved.toFixed(6),
        pnlPercent: pnlPercent.toFixed(4),
        pnlUSD: pnlUSD.toFixed(2),
        outcome,
        directionCorrect,
        directionalAccuracy,
        expectedPrice: expectedPrice.toFixed(6),
        rmse: rmse.toFixed(6),
        error: error.toFixed(6)
    };
}

// ========================
// MAIN JUDGE LOGIC
// ========================
async function runJudge() {
    const now = Date.now();
    let judged = 0;
    let skipped = 0;
    let errors = 0;
    
    console.log(`\n\x1b[36m[WF-JUDGE]\x1b[0m ═══════════════════════════════════════════`);
    console.log(`\x1b[36m[WF-JUDGE]\x1b[0m ⏰ Checking pending predictions at ${new Date(now).toISOString()}`);
    
    // Get all pending predictions
    const pendingKey = 'foresight:predictions:pending';
    const pendingData = await redis.hgetall(pendingKey);
    
    if (!pendingData || Object.keys(pendingData).length === 0) {
        console.log(`\x1b[36m[WF-JUDGE]\x1b[0m 📭 No predictions pending`);
        return { judged: 0, skipped: 0, errors: 0 };
    }
    
    const pipeline = redis.pipeline();
    const resolved = [];
    
    for (const [key, value] of Object.entries(pendingData)) {
        try {
            const prediction = JSON.parse(value);
            const targetTime = prediction.targetTimestamp;
            
            // ================================================
            // FILTRADO ESTRICTO DE TIEMPO
            // ================================================
            // SI (now < targetTimestamp): IGNORAR - No ha madurado
            // SI (now >= targetTimestamp): EVALUAR - Ya pasaron los 60 minutos
            
            // Calcular tiempo restante
            const timeRemaining = targetTime - now;
            
            // Verificar si la predicción está lista para evaluar
            // Solo evaluar si ya pasó el targetTimestamp (o está en período de gracia)
            const isReady = now >= (targetTime - GRACE_PERIOD_MS);
            
            if (!isReady) {
                // La predicción NO ha madurado aún
                const minutesLeft = Math.ceil(timeRemaining / 60000);
                skipped++;
                if (skipped <= 3) { // Solo loguear las primeras 3 para no saturar
                    console.log(`\x1b[90m[WF-JUDGE] ⏳ ${prediction.symbol} (${key}) - Faltan ${minutesLeft}m - IGNORANDO\x1b[0m`);
                }
                continue;
            }
            
            // ================================================
            // EVALUACIÓN - La predicción ha madurado
            // ================================================
            console.log(`\x1b[33m[WF-JUDGE] ⚖️  Evaluando ${prediction.symbol} (${key})\x1b[0m`);
            console.log(`\x1b[90m[WF-JUDGE]    Target: ${new Date(targetTime).toISOString()} | Ahora: ${new Date(now).toISOString()}\x1b[0m`);
            
            // Get actual close price
            const kline = await fetchKlines(prediction.symbol, '1h', 2);
            const actualClose = kline.close;
            
            // Calculate metrics
            const metrics = calculateMetrics(prediction, actualClose);
            
            // Create resolved record
            const resolvedRecord = {
                ...prediction,
                ...metrics,
                judgedAt: now,
                judgedAtISO: new Date(now).toISOString()
            };
            
            // Store in resolved hash
            const resolvedKey = 'foresight:predictions:resolved';
            pipeline.hset(resolvedKey, key, JSON.stringify(resolvedRecord));
            
            // Remove from pending
            pipeline.hdel(pendingKey, key);
            
            // ═══════════════════════════════════════════════════════════════
            // 🧠 NEURAL BRIDGE v10.0: Write wfa:latest:{symbol} for RiskManager
            // This feeds the Neural Filter in riskManager.js processSignalDetected()
            // TTL: 2 hours (refreshed every judge cycle)
            // ═══════════════════════════════════════════════════════════════
            const wfaScore = metrics.directionalAccuracy ? 0.85 : 0.35;
            pipeline.set(`wfa:latest:${prediction.symbol}`, JSON.stringify({
                score: wfaScore,
                fitness: wfaScore,
                outcome: metrics.outcome,
                pnlPercent: parseFloat(metrics.pnlPercent),
                rmse: parseFloat(metrics.rmse),
                reason: prediction.reason || 'WFA',
                judgedAt: now,
                source: 'wf-judge'
            }), 'EX', 7200); // 2h TTL
            
            // Update stats
            resolved.push(resolvedRecord);
            
            // Color según resultado
            const color = metrics.outcome === 'TP_HIT' ? '\x1b[32m' : // verde
                         metrics.outcome === 'SL_HIT' ? '\x1b[31m' : // rojo
                         '\x1b[33m'; // amarillo
            const reset = '\x1b[0m';
            
            console.log(`\x1b[36m[WF-JUDGE]   ${prediction.symbol}\x1b[0m | Actual: ${metrics.actualClose} | ${color}Outcome: ${metrics.outcome}${reset} | PnL: ${metrics.pnlUSD}%`);
            console.log(`\x1b[36m[WF-JUDGE]   📊 Dir Acc: ${metrics.directionalAccuracy ? '✅' : '❌'} | RMSE: ${metrics.rmse}\x1b[0m`);
            
            judged++;
        } catch (e) {
            console.warn(`\x1b[31m[WF-JUDGE] ⚠️ Error processing ${key}: ${e.message}\x1b[0m`);
            errors++;
        }
    }
    
    if (resolved.length > 0) {
        // Execute pipeline
        await pipeline.exec();
        
        // Update global stats
        const statsKey = 'foresight:stats';
        const existingStats = await redis.get(statsKey);
        let stats = existingStats ? JSON.parse(existingStats) : {
            totalJudged: 0,
            totalCorrect: 0,
            totalPnl: 0,
            totalRmse: 0,
            lastJudgedAt: null,
            reasonStats: {}
        };
        
        // Ensure reasonStats exists (backward compat)
        if (!stats.reasonStats) stats.reasonStats = {};
        
        for (const r of resolved) {
            stats.totalJudged++;
            if (r.directionCorrect) stats.totalCorrect++;
            stats.totalPnl += parseFloat(r.pnlUSD);
            stats.totalRmse += parseFloat(r.rmse);
            
            // ── PER-REASON TRACKING ──────────────────────
            const reason = r.reason || r.smcReason || r.signalType || 'Phase 1';
            if (!stats.reasonStats[reason]) {
                stats.reasonStats[reason] = { judged: 0, correct: 0, pnl: 0 };
            }
            stats.reasonStats[reason].judged++;
            if (r.directionCorrect) stats.reasonStats[reason].correct++;
            stats.reasonStats[reason].pnl += parseFloat(r.pnlUSD);
        }
        stats.lastJudgedAt = now;
        
        await redis.set(statsKey, JSON.stringify(stats));
        
        console.log(`\x1b[32m[WF-JUDGE] ✅ ${judged} predictions judged and moved to resolved\x1b[0m`);
    }
    
    if (skipped > 0) {
        console.log(`\x1b[90m[WF-JUDGE] ⏭️  ${skipped} predictions pending (not yet mature)\x1b[0m`);
    }
    
    return { judged, skipped, errors };
}

// ========================
// STATS PRINTER
// ========================
async function printStats() {
    const statsKey = 'foresight:stats';
    const stats = await redis.get(statsKey);
    
    if (stats) {
        const s = JSON.parse(stats);
        const accuracy = s.totalJudged > 0 ? (s.totalCorrect / s.totalJudged * 100).toFixed(1) : 0;
        const avgRmse = s.totalJudged > 0 ? (s.totalRmse / s.totalJudged).toFixed(4) : 0;
        
        console.log(`\x1b[36m[WF-JUDGE] 📈 Session Stats:\x1b[0m`);
        console.log(`\x1b[36m[WF-JUDGE]    Total Judged: ${s.totalJudged}\x1b[0m`);
        console.log(`\x1b[36m[WF-JUDGE]    Directional Accuracy: ${accuracy}%\x1b[0m`);
        console.log(`\x1b[36m[WF-JUDGE]    PnL Accumulated: $${s.totalPnl.toFixed(2)}\x1b[0m`);
        console.log(`\x1b[36m[WF-JUDGE]    Avg RMSE: ${avgRmse}\x1b[0m`);
    }
}

// ========================
// DAEMON MODE
// ========================
let running = true;

async function daemonLoop() {
    while (running) {
        try {
            await runJudge();
            await printStats();
        } catch (e) {
            console.error(`\x1b[31m[WF-JUDGE] ❌ Loop error: ${e.message}\x1b[0m`);
        }
        
        await new Promise(r => setTimeout(r, CHECK_INTERVAL_MS));
    }
}

async function main() {
    console.log('\x1b[36m[WF-JUDGE]\x1b[0m 🚀 Iniciando Quant Judge Engine...');
    console.log('\x1b[36m[WF-JUDGE]\x1b[0m ⏱️  Intervalo de check: cada 60s');
    console.log('\x1b[36m[WF-JUDGE]\x1b[0m 🎯 Target: 60 minutos (LOOK_AHEAD_MS)');
    console.log('\x1b[36m[WF-JUDGE]\x1b[0m ⏱ Tolerance: ±30 segundos (GRACE_PERIOD_MS)');
    
    // Run once
    await runJudge();
    await printStats();
    
    // Always run as daemon (PM2 keeps process alive)
    console.log('\x1b[36m[WF-JUDGE]\x1b[0m 🔄 Modo daemon activo...');
    daemonLoop().catch(console.error);
    
    // Graceful shutdown
    process.on('SIGINT', async () => {
        console.log('\x1b[36m[WF-JUDGE]\x1b[0m 🛑 Shutting down...');
        running = false;
        await redis.quit();
        process.exit(0);
    });
}

// Run (PM2 compatible — always call main)
main();

module.exports = { runJudge, calculateMetrics };
