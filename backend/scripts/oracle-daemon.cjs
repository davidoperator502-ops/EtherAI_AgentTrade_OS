/**
 * 🧠 ETHERAI NEURAL BRIDGE v10.0 — ORACLE DAEMON
 * ================================================
 * Daemon que llama al Oracle Eye (Python FastAPI) cada 5 minutos
 * y escribe oracle:features:{symbol} a Redis para el RiskManager Neural Filter.
 * 
 * EJECUCIÓN: pm2 start scripts/oracle-daemon.cjs --name EtherAI-OracleDaemon
 * 
 * Redis Keys Escritas:
 * - oracle:features:{symbol} → { regime, confidence, features, timestamp }
 * - oracle:daemon:status → Último status del daemon
 * 
 * Dependencias:
 * - Oracle Eye Python corriendo en Docker puerto 8001 (o ORACLE_EYE_URL)
 * - Redis
 */

const Redis = require('ioredis');
const http = require('http');
const https = require('https');

// ========================
// CONFIGURACIÓN
// ========================
const REDIS_HOST = process.env.REDIS_HOST || '127.0.0.1';
const REDIS_PORT = parseInt(process.env.REDIS_PORT) || 6379;
const ORACLE_EYE_URL = process.env.ORACLE_EYE_URL || 'http://127.0.0.1:8001';
const POLL_INTERVAL_MS = parseInt(process.env.ORACLE_POLL_INTERVAL) || 5 * 60 * 1000; // 5 min
const SYMBOLS = (process.env.SYMBOLS_CRYPTO || 
    'BTCUSDT,ETHUSDT,SOLUSDT,AVAXUSDT,LINKUSDT,INJUSDT,RNDRUSDT,ARBUSDT,SUIUSDT,APTUSDT'
).split(',').slice(0, 20);

// ========================
// REDIS
// ========================
const redis = new Redis({
    host: REDIS_HOST,
    port: REDIS_PORT,
    maxRetriesPerRequest: 3,
    retryStrategy: (times) => Math.min(times * 200, 2000),
    enableReadyCheck: true
});

redis.on('connect', () => console.log('\x1b[36m[ORACLE-DAEMON]\x1b[0m ✅ Redis conectado'));
redis.on('error', (err) => console.error('\x1b[31m[ORACLE-DAEMON]\x1b[0m ❌ Redis error:', err.message));

// ========================
// HTTP CLIENT
// ========================
function httpGet(url) {
    return new Promise((resolve, reject) => {
        const protocol = url.startsWith('https') ? https : http;
        const req = protocol.get(url, {
            headers: { 'Accept': 'application/json', 'User-Agent': 'EtherAI-OracleDaemon/1.0' },
            timeout: 30000
        }, (res) => {
            if (res.statusCode >= 400) {
                return reject(new Error(`HTTP ${res.statusCode}`));
            }
            let data = '';
            res.on('data', chunk => data += chunk);
            res.on('end', () => {
                try {
                    resolve(JSON.parse(data));
                } catch (e) {
                    reject(new Error(`JSON parse error: ${e.message}`));
                }
            });
        });
        req.on('error', reject);
        req.on('timeout', () => { req.destroy(); reject(new Error('Timeout')); });
    });
}

// ========================
// POLL ORACLE EYE
// ========================
let pollCount = 0;
let lastSuccessful = 0;
let consecutiveErrors = 0;

async function pollOracleEye() {
    pollCount++;
    const now = Date.now();
    let successes = 0;
    let errors = 0;

    console.log(`\n\x1b[36m[ORACLE-DAEMON]\x1b[0m ═══════════════════════════════════════════`);
    console.log(`\x1b[36m[ORACLE-DAEMON]\x1b[0m 🔮 Poll #${pollCount} at ${new Date(now).toISOString()}`);

    // Oracle Eye solo soporta endpoints individuales /regime/{symbol}
    // El endpoint /regime/batch NO devuelve un diccionario por símbolo

    // Strategy 2: Individual requests (fallback)
    const pipeline = redis.pipeline();
    
    for (const symbol of SYMBOLS) {
        try {
            const data = await httpGet(`${ORACLE_EYE_URL}/regime/${symbol}`);
            
            const payload = {
                regime: data.regime || 'UNKNOWN',
                confidence: data.confidence || 0,
                features: data.features || [],
                volatility: data.features?.[1] || 0,
                timestamp: now,
                source: 'oracle-eye-individual',
                pollCount
            };

            pipeline.set(`oracle:features:${symbol}`, JSON.stringify(payload), 'EX', 900);
            successes++;

        } catch (err) {
            console.warn(`\x1b[33m[ORACLE-DAEMON]   ⚠️ ${symbol}: ${err.message}\x1b[0m`);
            errors++;
        }

        // Rate limit: 100ms between individual requests
        await new Promise(r => setTimeout(r, 100));
    }

    if (successes > 0) {
        await pipeline.exec();
        consecutiveErrors = 0;
        lastSuccessful = now;
    } else {
        consecutiveErrors++;
    }

    // Update daemon status
    await redis.set('oracle:daemon:status', JSON.stringify({
        status: successes > 0 ? 'degraded' : 'error',
        lastPoll: now,
        lastSuccessful,
        pollCount,
        symbolsUpdated: successes,
        consecutiveErrors,
        note: successes > 0 ? 'Batch failed, individual fallback used' : 'All requests failed'
    }), 'EX', 600);

    if (consecutiveErrors >= 3) {
        console.error(`\x1b[31m[ORACLE-DAEMON] 🚨 ${consecutiveErrors} consecutive failures! Oracle Eye may be down.\x1b[0m`);
    }

    console.log(`\x1b[36m[ORACLE-DAEMON] 📊 Results: ${successes} OK, ${errors} FAIL | Consecutive errors: ${consecutiveErrors}\x1b[0m`);
    
    return { successes, errors };
}

// ========================
// HEALTH CHECK
// ========================
async function checkOracleHealth() {
    try {
        const health = await httpGet(`${ORACLE_EYE_URL}/health`);
        return health.status === 'healthy' || health.status === 'ok';
    } catch {
        return false;
    }
}

// ========================
// DAEMON LOOP
// ========================
let running = true;

async function daemonLoop() {
    while (running) {
        try {
            // Health check before polling
            const healthy = await checkOracleHealth();
            if (!healthy) {
                console.warn(`\x1b[33m[ORACLE-DAEMON] ⚠️ Oracle Eye health check failed. Skipping poll.\x1b[0m`);
                consecutiveErrors++;
                await redis.set('oracle:daemon:status', JSON.stringify({
                    status: 'oracle_down',
                    lastPoll: Date.now(),
                    lastSuccessful,
                    consecutiveErrors
                }), 'EX', 600);
            } else {
                await pollOracleEye();
            }
        } catch (e) {
            console.error(`\x1b[31m[ORACLE-DAEMON] ❌ Loop error: ${e.message}\x1b[0m`);
        }

        await new Promise(r => setTimeout(r, POLL_INTERVAL_MS));
    }
}

// ========================
// HEARTBEAT
// ========================
function setupHeartbeat() {
    setInterval(async () => {
        try {
            if (redis.status === 'ready') {
                await redis.set('heartbeat:oracle-daemon', Date.now(), 'EX', 60);
                await redis.publish('SYSTEM_HEARTBEAT', JSON.stringify({
                    agent: 'oracle-daemon',
                    state: 'POLLING',
                    timestamp: Date.now(),
                    status: `Polls: ${pollCount} | Last OK: ${lastSuccessful ? new Date(lastSuccessful).toISOString() : 'never'}`,
                    metrics: { pollCount, consecutiveErrors, lastSuccessful }
                }));
            }
        } catch (err) {
            // Silent - heartbeat failure is non-critical
        }
    }, 15000);
}

// ========================
// MAIN
// ========================
async function main() {
    console.log('\x1b[36m[ORACLE-DAEMON]\x1b[0m 🚀 Iniciando Oracle Daemon v10.0');
    console.log(`\x1b[36m[ORACLE-DAEMON]\x1b[0m 🎯 Oracle Eye URL: ${ORACLE_EYE_URL}`);
    console.log(`\x1b[36m[ORACLE-DAEMON]\x1b[0m ⏱️  Poll interval: ${POLL_INTERVAL_MS / 1000}s`);
    console.log(`\x1b[36m[ORACLE-DAEMON]\x1b[0m 📋 Symbols: ${SYMBOLS.join(', ')}`);

    setupHeartbeat();

    // Initial poll
    await pollOracleEye();

    // Start daemon loop
    daemonLoop().catch(console.error);

    // Graceful shutdown
    process.on('SIGINT', async () => {
        console.log('\x1b[36m[ORACLE-DAEMON]\x1b[0m 🛑 Shutting down...');
        running = false;
        await redis.quit();
        process.exit(0);
    });

    process.on('SIGTERM', async () => {
        console.log('\x1b[36m[ORACLE-DAEMON]\x1b[0m 🛑 SIGTERM received...');
        running = false;
        await redis.quit();
        process.exit(0);
    });
}

main();

module.exports = { pollOracleEye, checkOracleHealth };
