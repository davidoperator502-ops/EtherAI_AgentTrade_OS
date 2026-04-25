/**
 * ═══════════════════════════════════════════════════════════════════════════
 * ETHERAI OMNI-SHIELD v1.0 — GUARDIÁN MAESTRO DE AUTO-CURACIÓN
 * ═══════════════════════════════════════════════════════════════════════════
 * 
 * MISIÓN: Blindaje Zero-Touch para operaciones nocturnas autónomas.
 * 
 * CAPACIDADES:
 * 1. Redis Health — Verifica conectividad y frescura de datos
 * 2. Binance API Probe — Ping sin autenticación (0 riesgo de ban)
 * 3. Oracle Auto-Heal — Reinicia WF-OrderFlow si datos stale >15 min
 * 4. Quarantine — Detecta procesos PM2 en estado errored
 * 5. Heartbeat Telegram — Latido de vida cada 4 horas
 * 6. Restart Rate-Limiter — Máximo 1 restart por proceso por hora
 * 
 * FORMATO: CommonJS (.cjs) | Node.js v20
 * EJECUCIÓN: pm2 start scripts/wf-health-shield.cjs --name WF-HealthShield
 * CICLO: Cada 5 minutos
 * 
 * Redis Keys monitoreadas:
 * - smc:meta:{symbol} → .updatedAt (timestamp de última actualización)
 * - executor:paper:open_trades → Set de trades PAPER abiertos
 * - executor:live:open_trades → Set de trades LIVE abiertos
 * - metrics:trailing → Métricas de rendimiento
 */

const Redis = require('ioredis');
const https = require('https');
const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const os = require('os');

// ============================================================
// CARGAR ENV (.env.local)
// ============================================================
function loadEnv() {
    const scriptDir = path.dirname(require.main?.filename || __filename);
    const possiblePaths = [
        path.join(scriptDir, '..', '.env.local'),
        path.join(scriptDir, '.env.local'),
        path.join(process.cwd(), '.env.local'),
        '/home/davicho/EtherAI_AgentTrade_OS/backend/.env.local'
    ];
    
    for (const p of possiblePaths) {
        if (fs.existsSync(p)) {
            const content = fs.readFileSync(p, 'utf8');
            content.split('\n').forEach(line => {
                const trimmed = line.trim();
                if (trimmed && !trimmed.startsWith('#')) {
                    const eqIdx = trimmed.indexOf('=');
                    if (eqIdx > 0) {
                        const key = trimmed.slice(0, eqIdx).trim();
                        const val = trimmed.slice(eqIdx + 1).trim().replace(/^["']|["']$/g, '');
                        if (!process.env[key]) process.env[key] = val;
                    }
                }
            });
            return;
        }
    }
}

loadEnv();

// ============================================================
// CONFIGURACIÓN
// ============================================================
const CONFIG = {
    // Cycle
    CHECK_INTERVAL_MS: 5 * 60 * 1000,           // 5 minutos
    
    // Oracle staleness
    ORACLE_STALE_THRESHOLD_MS: 15 * 60 * 1000,  // 15 minutos
    ORACLE_PROCESS_NAME: 'EtherAI-OrderFlowTox',
    ORACLE_META_KEY: 'smc:meta:BTCUSDT',         // Key principal del oráculo
    
    // Heartbeat
    HEARTBEAT_INTERVAL_MS: 4 * 60 * 60 * 1000,  // 4 horas
    
    // Restart rate limiter / Circuit Breaker
    MAX_RESTARTS_WINDOW: 3,
    RESTART_WINDOW_MS: 15 * 60 * 1000,         // 15 minutos
    
    // Redis
    REDIS_HOST: process.env.REDIS_HOST || '127.0.0.1',
    REDIS_PORT: parseInt(process.env.REDIS_PORT) || 6379,
    
    // Telegram
    TELEGRAM_BOT_TOKEN: process.env.TELEGRAM_BOT_TOKEN,
    TELEGRAM_CHAT_ID: process.env.TELEGRAM_CHAT_ID,
    
    // Binance
    BINANCE_PING_URL: 'https://api.binance.com/api/v3/ping',
    BINANCE_PING_TIMEOUT: 5000,
};

// ============================================================
// ANSI COLORS
// ============================================================
const C = {
    reset: '\x1b[0m',
    bold: '\x1b[1m',
    dim: '\x1b[2m',
    red: '\x1b[31m',
    green: '\x1b[32m',
    yellow: '\x1b[33m',
    cyan: '\x1b[36m',
    white: '\x1b[37m',
    bgRed: '\x1b[41m',
    bgGreen: '\x1b[42m',
    bgYellow: '\x1b[43m',
    bgCyan: '\x1b[46m',
    zinc: '\x1b[90m',
};

// ============================================================
// STATE
// ============================================================
const state = {
    restartLog: {},       // { processName: [timestamp, ...] }
    lastHeartbeat: 0,     // timestamp del último heartbeat enviado
    cycleCount: 0,        // número de ciclos ejecutados
    startTime: Date.now(),
    lastCheckResults: {},  // resultados del último ciclo
};

// ============================================================
// REDIS CONNECTION
// ============================================================
const redis = new Redis({
    host: CONFIG.REDIS_HOST,
    port: CONFIG.REDIS_PORT,
    maxRetriesPerRequest: 3,
    retryStrategy: (times) => Math.min(times * 200, 3000),
    enableReadyCheck: true,
    lazyConnect: false,
});

redis.on('error', (err) => {
    log(`Redis error: ${err.message}`, 'red');
});

// ============================================================
// HELPERS
// ============================================================
function log(msg, color = 'white') {
    const now = new Date().toISOString().slice(11, 23);
    const c = C[color] || C.white;
    console.log(`${c}[SHIELD ${now}] ${msg}${C.reset}`);
}

function logSection(title) {
    console.log(`${C.cyan}${C.bold}[SHIELD] ═══ ${title} ${'═'.repeat(Math.max(0, 50 - title.length))}${C.reset}`);
}

function formatUptime(ms) {
    const hours = Math.floor(ms / 3600000);
    const mins = Math.floor((ms % 3600000) / 60000);
    return `${hours}h ${mins}m`;
}

function formatBytes(bytes) {
    if (bytes < 1024) return bytes + 'B';
    if (bytes < 1048576) return (bytes / 1024).toFixed(1) + 'KB';
    if (bytes < 1073741824) return (bytes / 1048576).toFixed(1) + 'MB';
    return (bytes / 1073741824).toFixed(2) + 'GB';
}

function formatAgo(ms) {
    if (ms < 60000) return `${(ms / 1000).toFixed(0)}s`;
    if (ms < 3600000) return `${(ms / 60000).toFixed(0)}m`;
    return `${(ms / 3600000).toFixed(1)}h`;
}

// ============================================================
// TELEGRAM MODULE
// ============================================================
function sendTelegram(message) {
    return new Promise((resolve) => {
        if (!CONFIG.TELEGRAM_BOT_TOKEN || !CONFIG.TELEGRAM_CHAT_ID) {
            log('⚠️ Telegram no configurado — salteando envío', 'yellow');
            return resolve(false);
        }
        
        const postData = JSON.stringify({
            chat_id: CONFIG.TELEGRAM_CHAT_ID,
            text: message,
            parse_mode: 'HTML',
            disable_notification: false,
        });
        
        const options = {
            hostname: 'api.telegram.org',
            path: `/bot${CONFIG.TELEGRAM_BOT_TOKEN}/sendMessage`,
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Content-Length': Buffer.byteLength(postData),
            },
            timeout: 10000,
        };
        
        const req = https.request(options, (res) => {
            let data = '';
            res.on('data', chunk => data += chunk);
            res.on('end', () => {
                if (res.statusCode === 200) {
                    log('📱 Telegram: mensaje enviado', 'green');
                    resolve(true);
                } else {
                    log(`📱 Telegram: HTTP ${res.statusCode} — ${data.slice(0, 100)}`, 'yellow');
                    resolve(false);
                }
            });
        });
        
        req.on('error', (err) => {
            log(`📱 Telegram error: ${err.message}`, 'red');
            resolve(false);
        });
        
        req.on('timeout', () => {
            req.destroy();
            log('📱 Telegram timeout', 'yellow');
            resolve(false);
        });
        
        req.write(postData);
        req.end();
    });
}

// ============================================================
// CHECK 1: REDIS HEALTH
// ============================================================
async function checkRedis() {
    try {
        const pong = await redis.ping();
        if (pong !== 'PONG') throw new Error(`Unexpected PING response: ${pong}`);
        
        // Verificar AOF persistence
        let aofEnabled = false;
        try {
            const aofConfig = await redis.config('GET', 'appendonly');
            aofEnabled = aofConfig && aofConfig[1] === 'yes';
        } catch (e) {
            // Config command may be restricted
        }
        
        // Obtener info de memoria
        const info = await redis.info('memory');
        const usedMemMatch = info.match(/used_memory_human:(.+)/);
        const usedMem = usedMemMatch ? usedMemMatch[1].trim() : 'N/A';
        
        log(`✅ Redis: OK | Mem: ${usedMem} | AOF: ${aofEnabled ? '✅' : '⚠️ DESACTIVADO'}`, 'green');
        
        return { healthy: true, memory: usedMem, aofEnabled };
    } catch (e) {
        log(`❌ Redis: ERROR — ${e.message}`, 'red');
        return { healthy: false, error: e.message };
    }
}

// ============================================================
// CHECK 2: BINANCE API PROBE
// ============================================================
function checkBinance() {
    return new Promise((resolve) => {
        const startTime = Date.now();
        
        const req = https.get(CONFIG.BINANCE_PING_URL, {
            timeout: CONFIG.BINANCE_PING_TIMEOUT,
            headers: { 'User-Agent': 'EtherAI-Shield/1.0' },
        }, (res) => {
            let data = '';
            res.on('data', chunk => data += chunk);
            res.on('end', () => {
                const latency = Date.now() - startTime;
                
                if (res.statusCode === 200) {
                    log(`✅ Binance: OK | Latency: ${latency}ms`, 'green');
                    resolve({ healthy: true, latency, statusCode: res.statusCode });
                } else if (res.statusCode === 418 || res.statusCode === 429) {
                    log(`🔴 Binance: RATE LIMITED (HTTP ${res.statusCode})`, 'red');
                    resolve({ healthy: false, latency, statusCode: res.statusCode, banned: true });
                } else {
                    log(`⚠️ Binance: HTTP ${res.statusCode}`, 'yellow');
                    resolve({ healthy: false, latency, statusCode: res.statusCode });
                }
            });
        });
        
        req.on('error', (err) => {
            log(`❌ Binance: ${err.message}`, 'red');
            resolve({ healthy: false, error: err.message });
        });
        
        req.on('timeout', () => {
            req.destroy();
            log('❌ Binance: TIMEOUT', 'red');
            resolve({ healthy: false, error: 'timeout' });
        });
    });
}

// ============================================================
// CHECK 3: ORACLE STALENESS (Auto-Heal)
// ============================================================
async function checkOracle() {
    try {
        const metaRaw = await redis.get(CONFIG.ORACLE_META_KEY);
        
        if (!metaRaw) {
            log('⚠️ Oracle: Sin datos (key smc:meta:BTCUSDT no existe)', 'yellow');
            return { healthy: false, stale: true, age: Infinity, noData: true };
        }
        
        const meta = JSON.parse(metaRaw);
        const updatedAt = parseInt(meta.updatedAt) || 0;
        const age = Date.now() - updatedAt;
        const ageStr = formatAgo(age);
        
        const isStale = age > CONFIG.ORACLE_STALE_THRESHOLD_MS;
        
        if (isStale) {
            log(`🔴 Oracle: STALE — ${ageStr} sin actualizar (umbral: 15m)`, 'red');
        } else {
            log(`✅ Oracle: ${ageStr} ago | OBs: ${meta.bullObsCount || 0}B/${meta.bearObsCount || 0}B | FVGs: ${meta.fvgsCount || 0}`, 'green');
        }
        
        return { healthy: !isStale, stale: isStale, age, ageStr };
    } catch (e) {
        log(`❌ Oracle check error: ${e.message}`, 'red');
        return { healthy: false, stale: true, age: Infinity, error: e.message };
    }
}

// ============================================================
// RESTART RATE LIMITER
// ============================================================
function canRestart(processName) {
    const now = Date.now();
    const log_ = state.restartLog[processName] || [];
    
    // Limpiar entradas viejas (> window)
    const recent = log_.filter(ts => (now - ts) < CONFIG.RESTART_WINDOW_MS);
    state.restartLog[processName] = recent;
    
    return recent.length < CONFIG.MAX_RESTARTS_WINDOW;
}

function recordRestart(processName) {
    if (!state.restartLog[processName]) {
        state.restartLog[processName] = [];
    }
    state.restartLog[processName].push(Date.now());
}

async function putInQuarantine(processName) {
    state.quarantine = state.quarantine || {};
    if (state.quarantine[processName]) return; // Ya notificado
    
    state.quarantine[processName] = true;
    log(`[CIRCUIT-BREAKER] 🛑 Agente ${processName} en Cuarentena. Intervención manual requerida.`, 'red');
    
    let agentKey = processName.replace('EtherAI-', '').replace('WF-', '').toLowerCase();
    
    try {
        await redis.hset('system:neural:weights', agentKey, '0.05');
        log(`[CIRCUIT-BREAKER] Peso de ${agentKey} forzado a 0.05`, 'red');
    } catch (e) {
        log(`[CIRCUIT-BREAKER] Error forzando peso de ${agentKey}: ${e.message}`, 'red');
    }

    await sendTelegram(
        `🚨 <b>[CIRCUIT-BREAKER] CUARENTENA ACTIVA</b>\n` +
        `━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
        `🛑 Agente: <b>${processName}</b>\n` +
        `Causa: Alcanzó límite de reinicios (${CONFIG.MAX_RESTARTS_WINDOW} en 15m).\n` +
        `Acción: Peso forzado a 0.05. Sistema de auto-sanación DETENIDO para este agente.\n` +
        `⚠️ <b>INTERVENCIÓN MANUAL REQUERIDA</b>\n` +
        `━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
        `🛡️ OMNI-SHIELD | ${new Date().toLocaleTimeString('es-CO', { timeZone: 'America/Bogota' })}`
    );
}

// ============================================================
// AUTO-HEAL: RESTART PROCESS
// ============================================================
async function autoHealOracle() {
    const processName = CONFIG.ORACLE_PROCESS_NAME;
    
    if (!canRestart(processName)) {
        await putInQuarantine(processName);
        return false;
    }
    
    log(`🔧 Auto-heal: Reiniciando ${processName}...`, 'yellow');
    
    try {
        execSync(`pm2 restart ${processName}`, {
            encoding: 'utf8',
            stdio: 'pipe',
            timeout: 15000,
        });
        
        recordRestart(processName);
        
        // Esperar 5s y verificar que arrancó
        await new Promise(r => setTimeout(r, 5000));
        
        let newStatus = 'desconocido';
        let newPid = 'N/A';
        try {
            const jlist = execSync('pm2 jlist', { encoding: 'utf8', stdio: 'pipe' });
            const procs = JSON.parse(jlist);
            const proc = procs.find(p => p.name === processName);
            if (proc) {
                newStatus = proc.pm2_env?.status || 'N/A';
                newPid = proc.pid || 'N/A';
            }
        } catch (e) { /* ignore */ }
        
        log(`✅ Auto-heal: ${processName} reiniciado — status: ${newStatus}, PID: ${newPid}`, 'green');
        
        // Alerta Telegram
        await sendTelegram(
            `🔧 <b>AUTO-CURACIÓN EJECUTADA</b>\n` +
            `━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
            `⚠️ <b>${processName}</b> estaba stale (>15min sin actualizar)\n` +
            `✅ Reinicio ejecutado con éxito\n` +
            `📊 Estado: <code>${newStatus}</code> (PID ${newPid})\n` +
            `━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
            `🛡️ OMNI-SHIELD | ${new Date().toLocaleTimeString('es-CO', { timeZone: 'America/Bogota' })}`
        );
        
        return true;
    } catch (e) {
        log(`❌ Auto-heal FALLÓ: ${e.message}`, 'red');
        
        await sendTelegram(
            `🔴 <b>AUTO-CURACIÓN FALLIDA</b>\n` +
            `━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
            `❌ No se pudo reiniciar <b>${processName}</b>\n` +
            `Error: <code>${e.message.slice(0, 100)}</code>\n` +
            `⚠️ <b>INTERVENCIÓN MANUAL REQUERIDA</b>\n` +
            `━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
            `🛡️ OMNI-SHIELD | ${new Date().toLocaleTimeString('es-CO', { timeZone: 'America/Bogota' })}`
        );
        
        return false;
    }
}

// ============================================================
// CHECK 4: PM2 ERRORED PROCESSES (Quarantine)
// ============================================================
function checkPM2Health() {
    try {
        const jlist = execSync('pm2 jlist', {
            encoding: 'utf8',
            stdio: 'pipe',
            timeout: 10000,
        });
        
        const processes = JSON.parse(jlist);
        
        const online = [];
        const errored = [];
        const stopped = [];
        let totalMemory = 0;
        
        for (const proc of processes) {
            const status = proc.pm2_env?.status || 'unknown';
            const mem = proc.monit?.memory || 0;
            totalMemory += mem;
            
            const info = {
                name: proc.name,
                status,
                pid: proc.pid,
                memory: mem,
                restarts: proc.pm2_env?.restart_time || 0,
                uptime: proc.pm2_env?.pm_uptime ? (Date.now() - proc.pm2_env.pm_uptime) : 0,
            };
            
            if (status === 'online') {
                online.push(info);
            } else if (status === 'errored') {
                errored.push(info);
            } else {
                stopped.push(info);
            }
        }
        
        log(`📊 PM2: ${online.length} online | ${errored.length} errored | ${stopped.length} stopped | RAM: ${formatBytes(totalMemory)}`, 
            errored.length > 0 ? 'red' : 'green');
        
        // Reportar procesos con muchos restarts
        const highRestarts = online.filter(p => p.restarts > 10);
        if (highRestarts.length > 0) {
            for (const p of highRestarts) {
                log(`⚠️ ${p.name}: ${p.restarts} restarts (posible inestabilidad)`, 'yellow');
            }
        }
        
        return {
            healthy: errored.length === 0,
            total: processes.length,
            online: online.length,
            errored,
            stopped: stopped.length,
            totalMemory,
            highRestarts,
        };
    } catch (e) {
        log(`❌ PM2 check error: ${e.message}`, 'red');
        return { healthy: false, error: e.message };
    }
}

// ============================================================
// CHECK 5: REDIS AOF PERSISTENCE
// ============================================================
async function checkRedisPersistence() {
    try {
        const aofConfig = await redis.config('GET', 'appendonly');
        const aofEnabled = aofConfig && aofConfig[1] === 'yes';
        
        if (!aofEnabled) {
            log('⚠️ Redis AOF: DESACTIVADO — datos en riesgo si el VPS reinicia', 'yellow');
            return { healthy: false, aofEnabled: false };
        }
        
        log('✅ Redis AOF: Activado (datos persistidos en disco)', 'green');
        return { healthy: true, aofEnabled: true };
    } catch (e) {
        log(`⚠️ Redis persistence check: ${e.message}`, 'yellow');
        return { healthy: false, error: e.message };
    }
}

// ============================================================
// COLLECT TRADE METRICS
// ============================================================
async function collectTradeMetrics() {
    try {
        // Trades abiertos
        const paperTrades = await redis.smembers('executor:paper:open_trades');
        const liveTrades = await redis.smembers('executor:live:open_trades');
        
        // Métricas de rendimiento
        let pnl = 0;
        let winRate = 0;
        let totalTrades = 0;
        
        try {
            const metricsRaw = await redis.get('metrics:trailing');
            if (metricsRaw) {
                const metrics = JSON.parse(metricsRaw);
                pnl = metrics.totalPnL || 0;
                totalTrades = metrics.totalTrades || 0;
                winRate = totalTrades > 0
                    ? ((metrics.winningTrades || 0) / totalTrades * 100)
                    : 0;
            }
        } catch (e) { /* ignore */ }
        
        return {
            paperOpen: paperTrades ? paperTrades.length : 0,
            liveOpen: liveTrades ? liveTrades.length : 0,
            pnl,
            winRate,
            totalTrades,
        };
    } catch (e) {
        return { paperOpen: 0, liveOpen: 0, pnl: 0, winRate: 0, totalTrades: 0 };
    }
}

// ============================================================
// HEARTBEAT — TELEGRAM (cada 4 horas)
// ============================================================
async function sendHeartbeat(results) {
    const now = Date.now();
    
    // Solo enviar si pasaron 4 horas desde el último
    if ((now - state.lastHeartbeat) < CONFIG.HEARTBEAT_INTERVAL_MS) {
        return;
    }
    
    state.lastHeartbeat = now;
    
    const metrics = await collectTradeMetrics();
    const uptime = formatUptime(now - state.startTime);
    const pm2 = results.pm2 || {};
    const redis_ = results.redis || {};
    const oracle = results.oracle || {};
    const binance = results.binance || {};
    
    // System info
    const totalMem = os.totalmem();
    const freeMem = os.freemem();
    const usedMem = totalMem - freeMem;
    const cpuLoad = os.loadavg()[0].toFixed(1);
    
    const timeStr = new Date().toLocaleTimeString('es-CO', {
        timeZone: 'America/Bogota',
        hour: '2-digit',
        minute: '2-digit',
        hour12: true,
    });
    
    const statusIcon = (results.allHealthy) ? '🟢' : '🟡';
    const pnlStr = metrics.pnl >= 0 ? `+$${metrics.pnl.toFixed(2)}` : `-$${Math.abs(metrics.pnl).toFixed(2)}`;
    
    const message = 
        `${statusIcon} <b>${timeStr} — Enjambre Operativo</b>\n` +
        `━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
        `📊 Trades: ${metrics.paperOpen} PAPER | ${metrics.liveOpen} LIVE\n` +
        `💰 PnL: ${pnlStr} | WR: ${metrics.winRate.toFixed(1)}%\n` +
        `🧠 Oráculo: ${oracle.ageStr || 'N/A'} ago | ${oracle.healthy ? '✅' : '⚠️ STALE'}\n` +
        `📡 Binance: ${binance.healthy ? `✅ ${binance.latency || 0}ms` : '❌ ERROR'}\n` +
        `💾 Redis: ${redis_.memory || 'N/A'} | ${redis_.aofEnabled ? 'AOF ✅' : 'AOF ⚠️'}\n` +
        `🖥️ RAM: ${formatBytes(usedMem)}/${formatBytes(totalMem)} | CPU: ${cpuLoad}\n` +
        `🐺 Procesos: ${pm2.online || 0}/${pm2.total || 0} online\n` +
        `⏱️ Shield Uptime: ${uptime}\n` +
        `━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
        `🛡️ OMNI-SHIELD v1.0 | Frankfurt`;
    
    await sendTelegram(message);
}

// ============================================================
// QUARANTINE ALERT — TELEGRAM
// ============================================================
async function sendQuarantineAlert(erroredProcesses) {
    const processList = erroredProcesses
        .map(p => `  ❌ <code>${p.name}</code> (restarts: ${p.restarts})`)
        .join('\n');
    
    const message = 
        `🔴 <b>ALERTA CRÍTICA — CUARENTENA</b>\n` +
        `━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
        `${erroredProcesses.length} proceso(s) en estado <b>errored</b>:\n\n` +
        `${processList}\n\n` +
        `⚠️ Estos procesos han dejado de funcionar.\n` +
        `PM2 intentará reiniciarlos con backoff exponencial.\n\n` +
        `🔧 Intervención manual:\n` +
        `<code>pm2 restart all --update-env</code>\n` +
        `━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
        `🛡️ OMNI-SHIELD | ${new Date().toLocaleTimeString('es-CO', { timeZone: 'America/Bogota' })}`;
    
    await sendTelegram(message);
}

// ============================================================
// BINANCE BAN ALERT — TELEGRAM
// ============================================================
async function sendBinanceBanAlert(result) {
    const message = 
        `🚨 <b>ALERTA: BINANCE RATE LIMIT</b>\n` +
        `━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
        `HTTP ${result.statusCode} detectado en ping!\n\n` +
        `⚠️ Posible baneo por exceso de requests.\n` +
        `El enjambre podría estar generando\n` +
        `demasiadas peticiones a la API.\n\n` +
        `🔧 Acciones sugeridas:\n` +
        `1. Verificar logs del Scout\n` +
        `2. <code>pm2 stop EtherAI-Scout</code>\n` +
        `3. Esperar cooldown de Binance (~5min)\n` +
        `━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
        `🛡️ OMNI-SHIELD | ${new Date().toLocaleTimeString('es-CO', { timeZone: 'America/Bogota' })}`;
    
    await sendTelegram(message);
}

// ============================================================
// MAIN CHECK CYCLE
// ============================================================
async function runCycle() {
    state.cycleCount++;
    
    console.log('');
    logSection(`CICLO #${state.cycleCount} — ${new Date().toISOString()}`);
    
    const results = {};
    
    // 1. Redis Health
    results.redis = await checkRedis();
    
    // 2. Binance API Probe
    results.binance = await checkBinance();
    
    // 3. Oracle Staleness
    results.oracle = await checkOracle();
    
    // 4. PM2 Health
    results.pm2 = checkPM2Health();
    
    // 5. Redis Persistence
    results.persistence = await checkRedisPersistence();
    
    // ------ Evaluate & Act ------
    
    results.allHealthy = 
        results.redis.healthy &&
        results.binance.healthy &&
        results.oracle.healthy &&
        results.pm2.healthy &&
        results.persistence.healthy;
    
    // AUTO-HEAL: Oracle stale?
    if (results.oracle.stale) {
        log('🔧 Activando auto-curación del Oráculo...', 'yellow');
        await autoHealOracle();
    }
    
    // QUARANTINE: Errored processes?
    if (results.pm2.errored && results.pm2.errored.length > 0) {
        log('🔴 Procesos en cuarentena detectados!', 'red');
        await sendQuarantineAlert(results.pm2.errored);
    }
    
    // BINANCE BAN: Rate limited?
    if (results.binance.banned) {
        await sendBinanceBanAlert(results.binance);
    }
    
    // HEARTBEAT: ¿Toca enviar?
    await sendHeartbeat(results);
    
    // Store results
    state.lastCheckResults = results;
    
    // Summary line
    const status = results.allHealthy ? '🟢 SALUDABLE' : '🟡 ATENCIÓN REQUERIDA';
    logSection(`${status}`);
    
    return results;
}

// ============================================================
// DAEMON LOOP
// ============================================================
let running = true;

async function daemonLoop() {
    while (running) {
        try {
            await runCycle();
        } catch (e) {
            log(`❌ Error en ciclo: ${e.message}`, 'red');
            log(e.stack, 'zinc');
        }
        
        // Esperar para siguiente ciclo
        await new Promise(r => setTimeout(r, CONFIG.CHECK_INTERVAL_MS));
    }
}

// ============================================================
// STARTUP
// ============================================================
async function main() {
    console.log(`
${C.bgCyan}${C.bold}                                                                 ${C.reset}
${C.bgCyan}${C.bold}  🛡️  ETHERAI OMNI-SHIELD v1.0 — GUARDIÁN MAESTRO                ${C.reset}
${C.bgCyan}${C.bold}  Auto-curación • Heartbeat • Cuarentena • Zero-Touch             ${C.reset}
${C.bgCyan}${C.bold}                                                                 ${C.reset}
`);
    
    log('Configuración:', 'white');
    log(`  Ciclo: cada ${CONFIG.CHECK_INTERVAL_MS / 60000} minutos`, 'cyan');
    log(`  Heartbeat: cada ${CONFIG.HEARTBEAT_INTERVAL_MS / 3600000} horas`, 'cyan');
    log(`  Oracle stale threshold: ${CONFIG.ORACLE_STALE_THRESHOLD_MS / 60000} minutos`, 'cyan');
    log(`  Circuit Breaker: ${CONFIG.MAX_RESTARTS_WINDOW} restarts en ${CONFIG.RESTART_WINDOW_MS / 60000} minutos`, 'cyan');
    log(`  Telegram: ${CONFIG.TELEGRAM_BOT_TOKEN ? '✅ Configurado' : '⚠️ No configurado'}`, 
        CONFIG.TELEGRAM_BOT_TOKEN ? 'green' : 'yellow');
    log(`  Redis: ${CONFIG.REDIS_HOST}:${CONFIG.REDIS_PORT}`, 'cyan');
    console.log('');
    
    // Enviar heartbeat de arranque
    state.lastHeartbeat = 0; // Forzar heartbeat inmediato
    
    // Primer ciclo inmediato
    await runCycle();
    
    // Loop daemon
    log('🔄 Modo daemon activo — monitoreando cada 5 minutos...', 'green');
    
    // Resetear para que el siguiente heartbeat real sea en 4 horas
    // (el primer ciclo ya envió uno)
    
    daemonLoop().catch((e) => {
        log(`❌ Error fatal en daemon: ${e.message}`, 'red');
        process.exit(1);
    });
}

// ============================================================
// SIGNAL HANDLERS
// ============================================================
process.on('SIGINT', async () => {
    log('Recibido SIGINT — deteniendo...', 'yellow');
    running = false;
    try { await redis.quit(); } catch (e) { /* ignore */ }
    process.exit(0);
});

process.on('SIGTERM', async () => {
    log('Recibido SIGTERM — deteniendo...', 'yellow');
    running = false;
    try { await redis.quit(); } catch (e) { /* ignore */ }
    process.exit(0);
});

process.on('uncaughtException', (e) => {
    log(`❌ Uncaught exception: ${e.message}`, 'red');
    // NO morir — somos un guardián, sobrevivir es prioridad
});

process.on('unhandledRejection', (reason) => {
    log(`❌ Unhandled rejection: ${reason}`, 'red');
});

// ============================================================
// RUN
// ============================================================
// Always run — PM2 may break require.main === module check
main().catch(e => {
    console.error(`[SHIELD] FATAL: ${e.message}`);
    process.exit(1);
});

module.exports = { runCycle, checkRedis, checkBinance, checkOracle, checkPM2Health, sendTelegram };
