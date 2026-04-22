/**
 * ETHERAI FORESIGHT - HEALTH CHECK
 * =================================
 * Verifica salud del sistema y envía alertas.
 * 
 * EJECUCIÓN: node scripts/wf-health.cjs
 * CRON: cada 15 minutos
 */

const Redis = require('ioredis');
const https = require('https');

const REDIS_HOST = process.env.REDIS_HOST || '127.0.0.1';
const REDIS_PORT = parseInt(process.env.REDIS_PORT) || 6379;

const TELEGRAM_BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN;
const TELEGRAM_CHAT_ID = process.env.TELEGRAM_CHAT_ID;

const redis = new Redis({ 
    host: REDIS_HOST, 
    port: REDIS_PORT,
    maxRetriesPerRequest: 3,
    retryStrategy: (times) => Math.min(times * 100, 2000),
    enableReadyCheck: true
});

const HEALTH_CONFIG = {
    maxPendingAge: 2 * 60 * 60 * 1000,    // 2 horas
    minPredictionsPerDay: 10,
    alertAccuracyBelow: 0.30,
    alertConsecutiveLosses: 5
};

function sendTelegram(message) {
    return new Promise((resolve) => {
        if (!TELEGRAM_BOT_TOKEN || !TELEGRAM_CHAT_ID) {
            console.log('[HEALTH] ⚠️ Telegram no configurado');
            return resolve();
        }
        
        const postData = JSON.stringify({
            chat_id: TELEGRAM_CHAT_ID,
            text: message,
            parse_mode: 'HTML'
        });
        
        const options = {
            hostname: 'api.telegram.org',
            path: `/bot${TELEGRAM_BOT_TOKEN}/sendMessage`,
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Content-Length': Buffer.byteLength(postData)
            }
        };
        
        const req = https.request(options, (res) => {
            let data = '';
            res.on('data', chunk => data += chunk);
            res.on('end', () => resolve());
        });
        
        req.on('error', () => resolve());
        req.write(postData);
        req.end();
    });
}

async function checkHealth() {
    console.log('[HEALTH] ═══════════════════════════════════════════');
    console.log('[HEALTH] 🏥 FORESIGHT HEALTH CHECK');
    console.log('[HEALTH] ═══════════════════════════════════════════\n');
    
    const checks = {
        redis: false,
        snapshotRecent: false,
        pendingNotStuck: false,
        judgeWorking: false,
        accuracyOk: true,
        evolutionLog: false
    };
    
    // 1. Redis connectivity
    try {
        await redis.ping();
        checks.redis = true;
        console.log('[HEALTH] ✅ Redis: CONECTADO');
    } catch (e) {
        console.log('[HEALTH] ❌ Redis: ERROR - ' + e.message);
    }
    
    // 2. Recent snapshot
    try {
        const snapshots = await redis.hgetall('foresight:snapshots');
        if (snapshots) {
            const times = Object.values(snapshots).map(s => JSON.parse(s).timestamp);
            const lastSnapshot = Math.max(...times);
            const age = Date.now() - lastSnapshot;
            
            checks.snapshotRecent = age < HEALTH_CONFIG.maxPendingAge;
            console.log(`[HEALTH] ${checks.snapshotRecent ? '✅' : '❌'} Snapshot: ${(age/60000).toFixed(0)} min ago`);
        } else {
            console.log('[HEALTH] ⚠️ Snapshot: SIN DATOS');
        }
    } catch (e) {
        console.log('[HEALTH] ❌ Snapshot check failed');
    }
    
    // 3. Pending not stuck
    try {
        const pending = await redis.hgetall('foresight:predictions:pending');
        const pendingCount = pending ? Object.keys(pending).length : 0;
        
        // Check if pending are too old
        let stuckCount = 0;
        if (pending) {
            for (const [key, value] of Object.entries(pending)) {
                const p = JSON.parse(value);
                const age = Date.now() - p.targetTimestamp;
                if (age > HEALTH_CONFIG.maxPendingAge) stuckCount++;
            }
        }
        
        checks.pendingNotStuck = stuckCount === 0;
        console.log(`[HEALTH] ${checks.pendingNotStuck ? '✅' : '❌'} Pending: ${pendingCount} (stuck: ${stuckCount})`);
    } catch (e) {
        console.log('[HEALTH] ❌ Pending check failed');
    }
    
    // 4. Judge working (recent evaluations)
    try {
        const stats = await redis.get('foresight:stats');
        if (stats) {
            const s = JSON.parse(stats);
            const lastJudged = s.lastJudgedAt;
            const age = Date.now() - lastJudged;
            
            checks.judgeWorking = age < HEALTH_CONFIG.maxPendingAge;
            console.log(`[HEALTH] ${checks.judgeWorking ? '✅' : '❌'} Judge: ${(age/60000).toFixed(0)} min ago`);
            console.log(`[HEALTH]    Evaluated: ${s.totalJudged}, Acc: ${(s.totalCorrect/s.totalJudged*100).toFixed(1)}%`);
        } else {
            console.log('[HEALTH] ⚠️ Judge: SIN DATOS');
        }
    } catch (e) {
        console.log('[HEALTH] ❌ Stats check failed');
    }
    
    // 5. Accuracy check
    try {
        const stats = await redis.get('foresight:stats');
        if (stats) {
            const s = JSON.parse(stats);
            const accuracy = s.totalJudged > 0 ? s.totalCorrect / s.totalJudged : 1;
            checks.accuracyOk = accuracy >= HEALTH_CONFIG.alertAccuracyBelow;
            
            const status = checks.accuracyOk ? '✅' : '⚠️';
            console.log(`${status} Accuracy: ${(accuracy*100).toFixed(1)}% ${!checks.accuracyOk ? '(BAJA!)' : ''}`);
        }
    } catch (e) {}
    
    // 6. Evolution log
    try {
        const evoLog = await redis.lrange('foresight:evolution:log', 0, 0);
        checks.evolutionLog = evoLog && evoLog.length > 0;
        console.log(`[HEALTH] ${checks.evolutionLog ? '✅' : '⚠️'} Evolution: ${checks.evolutionLog ? 'ACTIVO' : 'SIN HISTORIAL'}`);
    } catch (e) {}
    
    // Summary
    const allPassed = Object.values(checks).every(v => v === true);
    const warnings = Object.entries(checks).filter(([k, v]) => !v).map(([k]) => k);
    
    console.log('\n[HEALTH] ═══════════════════════════════════════════');
    
    if (allPassed) {
        console.log('[HEALTH] ✅ STATUS: SALUDABLE');
    } else {
        console.log('[HEALTH] ⚠️ STATUS: ATENCIÓN REQUERIDA');
        console.log(`[HEALTH] ⚠️ Problemas: ${warnings.join(', ')}`);
        
        // Send alert
        if (TELEGRAM_BOT_TOKEN && TELEGRAM_CHAT_ID) {
            await sendTelegram(`⚠️ <b>Foresight Health Alert</b>\n\nProblemas: ${warnings.join(', ')}\nTimestamp: ${new Date().toISOString()}`);
        }
    }
    
    console.log('[HEALTH] ═══════════════════════════════════════════\n');
    
    return { checks, allPassed, warnings };
}

async function main() {
    try {
        await checkHealth();
    } catch (e) {
        console.error('[HEALTH] ❌ Error:', e.message);
    }
    
    await redis.quit();
    process.exit(0);
}

// Run (PM2 compatible — always call main)
main();