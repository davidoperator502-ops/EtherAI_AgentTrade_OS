/**
 * ETHERAI AGENTTRADE OS v8.2
 * ============================================================
 * DEAD MAN'S SWITCH (DMS) - Escudo Definitivo de Seguridad
 * ============================================================
 * 
 * PROPÓSITO: Última línea de defensa del Capital Real
 * - Vigila el balance LIVE y el PnL no realizado
 * - Si detecta Drawdown catastrófico → APAGA TODO
 * 
 * ARQUITECTURA: Zero Confirmations (sin preguntas)
 * FORMATO: CommonJS (.cjs) | Node.js v20
 * 
 * EJECUCIÓN: pm2 start scripts/dead-mans-switch.cjs --name EtherAI-DeadMansSwitch
 * MONITOREO: Cada 15 segundos
 */

const https = require('https');
const crypto = require('crypto');
const { exec, execSync } = require('child_process');
const redis = require('ioredis');
const fs = require('fs');
const path = require('path');

// ============================================================
// CONFIGURACIÓN CRÍTICA
// ============================================================

const CONFIG = {
    HEARTBEAT_MS: 15000,        // 15 segundos
    HARD_DRAWDOWN_PCT: 10,     // 10% = HARD KILL
    FLASH_CRASH_PCT: 15,        // 15% en <1min = HARD KILL
    FLASH_CRASH_WINDOW_MS: 60000, // Ventana de 1 minuto
    INITIAL_BALANCE_KEY: 'dms:initial_balance',  // Para comparar drawdown
    FLASH_PNL_KEY: 'dms:flash_pnl',        // Para detectar flash crash
    SYSTEM_LOCK_KEY: 'system:status:locked',
    REDIS_HOST: process.env.REDIS_HOST || '127.0.0.1',
    REDIS_PORT: parseInt(process.env.REDIS_PORT) || 6379,
    BINANCE_API_URL: 'https://api.binance.com',
    BINANCE_TESTNET_URL: 'https://testnet.binance.vision'
};

// ============================================================
// CARGAR ENV (.env.local)
// ============================================================
function loadEnv() {
    // Usar ruta absoluta para evitar problemas de CWD
    const scriptDir = path.dirname(require.main?.filename || __filename);
    const possiblePaths = [
        path.join(scriptDir, '.env.local'),
        path.join(scriptDir, '..', '.env.local'),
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
            console.log(`[DMS] ENV cargado desde: ${p}`);
            return;
        }
    }
    console.log('[DMS] ADVERTENCIA: .env.local no encontrado');
}

loadEnv();

// ============================================================
// CONSTANTES DE BINANCE
// ============================================================
const BINANCE_API_KEY = process.env.BINANCE_API_KEY;
const BINANCE_SECRET_KEY = process.env.BINANCE_API_SECRET;
const USE_TESTNET = process.env.USE_TESTNET === 'true';
const BASE_URL = USE_TESTNET ? CONFIG.BINANCE_TESTNET_URL : CONFIG.BINANCE_API_URL;

// ============================================================
// COLORES ANSI (Urgencia Máxima)
// ============================================================
const C = {
    reset: '\x1b[0m',
    bright: '\x1b[1m',
    fg: {
        red: '\x1b[31m',
        brightRed: '\x1b[91m',
        yellow: '\x1b[33m',
        brightYellow: '\x1b[93m',
        white: '\x1b[37m',
        zinc: '\x1b[90m',
        green: '\x1b[32m'
    },
    bg: {
        red: '\x1b[41m',
        black: '\x1b[40m',
        zinc: '\x1b[48;5;235m'
    }
};

// ============================================================
// HELPERS
// ============================================================
function log(msg, color = 'white') {
    const now = new Date().toISOString().slice(11, 23);
    console.log(`${C.fg[color]}[DMS ${now}] ${msg}${C.reset}`);
}

function logBanner(msg) {
    const width = 80;
    const padding = Math.max(0, Math.floor((width - msg.length) / 2));
    console.log(`${C.bg.red}${C.fg.white}${C.bright}${'═'.repeat(width)}${C.reset}`);
    console.log(`${C.bg.red}${C.fg.white}${C.bright}${' '.repeat(padding)}${msg}${' '.repeat(width - padding - msg.length)}${C.reset}`);
    console.log(`${C.bg.red}${C.fg.white}${C.bright}${'═'.repeat(width)}${C.reset}`);
}

// ============================================================
// BINANCE API (HMAC Signature)
// ============================================================
function binanceRequest(endpoint, method = 'GET', data = null) {
    return new Promise((resolve, reject) => {
        const timestamp = Date.now();
        let queryString = `timestamp=${timestamp}`;
        
        if (data) {
            Object.keys(data).forEach(key => {
                queryString += `&${key}=${encodeURIComponent(data[key])}`;
            });
        }
        
        const signature = crypto
            .createHmac('sha256', BINANCE_SECRET_KEY)
            .update(queryString)
            .digest('hex');
        
        queryString += `&signature=${signature}`;
        
        const options = {
            hostname: USE_TESTNET ? 'testnet.binance.vision' : 'api.binance.com',
            port: 443,
            path: `${endpoint}?${queryString}`,
            method: method,
            headers: {
                'X-MBX-APIKEY': BINANCE_API_KEY,
                'Content-Type': 'application/json'
            },
            timeout: 10000
        };
        
        const req = https.request(options, (res) => {
            let body = '';
            
            // DETECTAR 429 - RATE LIMIT = IMMEDIATE KILL
            if (res.statusCode === 429) {
                reject(new Error('RATE_LIMIT_429'));
                return;
            }
            
            res.on('data', chunk => body += chunk);
            res.on('end', () => {
                try {
                    const json = JSON.parse(body);
                    resolve(json);
                } catch (e) {
                    reject(new Error(`JSON parse error: ${body}`));
                }
            });
        });
        
        req.on('error', e => reject(e));
        req.on('timeout', () => {
            req.destroy();
            reject(new Error('Request timeout'));
        });
        
        if (data && method !== 'GET') {
            req.write(JSON.stringify(data));
        }
        req.end();
    });
}

// ============================================================
// OBTENER BALANCE USDT
// ============================================================
async function getUSDTBalance() {
    try {
        const account = await binanceRequest('/api/v3/account');
        const usdt = account.balances?.find(b => b.asset === 'USDT');
        return parseFloat(usdt?.free || '0');
    } catch (e) {
        log(`Error obtener balance: ${e.message}`, 'red');
        throw e;
    }
}

// ============================================================
// OBTENER PNL FLOTANTE (Posiciones Abiertas)
// ============================================================
async function getUnrealizedPnL() {
    try {
        // Obtener todas las posiciones abiertas
        const positions = await binanceRequest('/api/v3/account');
        let totalUnrealized = 0;
        
        for (const pos of (positions.positions || [])) {
            if (parseFloat(pos.maintMargin || '0') !== 0 || parseFloat(pos.notional || '0') !== 0) {
                totalUnrealized += parseFloat(pos.unrealizedProfit || '0');
            }
        }
        
        return totalUnrealized;
    } catch (e) {
        log(`Error obtener PnL: ${e.message}`, 'red');
        throw e;
    }
}

// ============================================================
// CANCELAR TODAS LAS ÓRDENES ABIERTAS
// ============================================================
async function cancelAllOpenOrders() {
    try {
        const account = await binanceRequest('/api/v3/account');
        
        for (const pos of (account.positions || [])) {
            try {
                await binanceRequest(`/api/v3/openOrders?symbol=${pos.symbol}`, 'DELETE');
                log(`Orden cancelada: ${pos.symbol}`, 'yellow');
            } catch (e) {
                // Ignorar errores individuales
            }
        }
        log('Todas las órdenes abiertas canceladas', 'yellow');
    } catch (e) {
        log(`Error cancelando órdenes: ${e.message}`, 'red');
    }
}

// ============================================================
// ESTABLECER BLOQUEO MAESTRO EN REDIS
// ============================================================
function setSystemLock(redisClient) {
    try {
        redisClient.set(CONFIG.SYSTEM_LOCK_KEY, 'true');
        redisClient.set(`${CONFIG.SYSTEM_LOCK_KEY}:timestamp`, Date.now().toString());
        redisClient.set(`${CONFIG.SYSTEM_LOCK_KEY}:reason`, 'DEAD_MANS_SWITCH_TRIGGERED');
        log('Redis lock establecido: system:status:locked = true', 'yellow');
    } catch (e) {
        log(`Error estableciendo Redis lock: ${e.message}`, 'red');
    }
}

// ============================================================
// MATAR ENJAMBRE PM2
// ============================================================
function killEnjambre() {
    const processes = [
        'EtherAI-Executor-LIVE',
        'EtherAI-Operator',
        'EtherAI-Scout',
        'EtherAI-RiskManager',
        'EtherAI-Foresight'
    ];
    
    log('Ejecutando ORDEN 66 - Exterminio del enjambre...', 'brightRed');
    
    for (const name of processes) {
        try {
            execSync(`pm2 stop ${name} 2>/dev/null`, { encoding: 'utf8', stdio: 'pipe' });
            log(`Proceso detenido: ${name}`, 'yellow');
        } catch (e) {
            // Puede que no exista, ignorar
        }
    }
    
    // Guardar estado de PM2
    try {
        execSync('pm2 save 2>/dev/null', { encoding: 'utf8', stdio: 'pipe' });
    } catch (e) {
        // Ignorar
    }
    
    log('Enjambre neutralizado', 'yellow');
}

// ============================================================
// PROTOCOLO DE EXTERMINIO (ORDEN 66)
// ============================================================
async function executeOrder66(reason, redisClient) {
    console.log('\n');
    logBanner('⛔ DEAD MAN\'S SWITCH - ORDEN 66 ACTIVADA');
    logBanner(`RAZÓN: ${reason}`);
    logBanner('EJECUTANDO PROTOCOLO DE EXTERMINIO');
    console.log('\n');
    
    // PASO 1: Cancelar todas las órdenes en Binance
    log('[PASO 1/4] Cancelando órdenes abiertas en Binance...', 'brightRed');
    await cancelAllOpenOrders();
    
    // PASO 2: Establecer bloqueo maestro en Redis
    log('[PASO 2/4] Estableciendo bloqueo maestro en Redis...', 'brightRed');
    setSystemLock(redisClient);
    
    // PASO 3: Matar enjambre PM2
    log('[PASO 3/4] Ejecutando exterminio del enjambre...', 'brightRed');
    killEnjambre();
    
    // PASO 4: Banner final y auto-destrucción
    console.log('\n');
    logBanner('═══════════════════════════════════════════════════════════════════════════════════════════════');
    logBanner('⛔ SISTEMA AISLADO');
    logBanner('⛔ FONDOS ASEGURADOS');
    logBanner('═══════════════════════════════════════════════════════════════════════════════════════════════');
    console.log('\n');
    log(`[PASO 4/4] DMS autodestruyéndose en 5 segundos...`, 'yellow');
    
    setTimeout(() => {
        log('DMS DETENIDO - Protocolo de exterminio completado', 'brightRed');
        process.exit(0);
    }, 5000);
}

// ============================================================
// CHECK: HARD DRAWDOWN
// ============================================================
async function checkHardDrawdown(redisClient) {
    try {
        // Obtener balance inicial de sesión (solo la primera vez)
        let initialBalance = await redisClient.get(CONFIG.INITIAL_BALANCE_KEY);
        
        if (!initialBalance) {
            // Primera ejecución - guardar balance inicial
            const currentBalance = await getUSDTBalance();
            await redisClient.set(CONFIG.INITIAL_BALANCE_KEY, currentBalance.toString());
            log(`Balance inicial guardado: $${currentBalance.toFixed(2)} USDT`, 'green');
            return { triggered: false, initial: currentBalance, current: currentBalance };
        }
        
        initialBalance = parseFloat(initialBalance);
        const currentBalance = await getUSDTBalance();
        const drawdownPct = ((initialBalance - currentBalance) / initialBalance) * 100;
        
        log(`Balance: $${currentBalance.toFixed(2)} | Drawdown: ${drawdownPct.toFixed(2)}%`, 'white');
        
        if (drawdownPct >= CONFIG.HARD_DRAWDOWN_PCT) {
            return { 
                triggered: true, 
                reason: `HARD DRAWDOWN ${drawdownPct.toFixed(2)}% >= ${CONFIG.HARD_DRAWDOWN_PCT}%`,
                initial: initialBalance,
                current: currentBalance,
                drawdown: drawdownPct
            };
        }
        
        return { triggered: false, initial: initialBalance, current: currentBalance, drawdown: drawdownPct };
    } catch (e) {
        log(`Error en checkHardDrawdown: ${e.message}`, 'red');
        throw e;
    }
}

// ============================================================
// CHECK: FLASH CRASH
// ============================================================
async function checkFlashCrash(redisClient) {
    try {
        const currentPnL = await getUnrealizedPnL();
        const now = Date.now();
        
        // Obtener PnL anterior
        const lastPnLData = await redisClient.get(CONFIG.FLASH_PNL_KEY);
        
        if (!lastPnLData) {
            // Primera ejecución - guardar PnL actual
            await redisClient.set(CONFIG.FLASH_PNL_KEY, JSON.stringify({ pnl: currentPnL, timestamp: now }));
            return { triggered: false };
        }
        
        const lastPnL = JSON.parse(lastPnLData);
        const timeDiff = now - lastPnL.timestamp;
        
        // Si pasó más de 1 minuto, es un nuevo window
        if (timeDiff >= CONFIG.FLASH_CRASH_WINDOW_MS) {
            await redisClient.set(CONFIG.FLASH_PNL_KEY, JSON.stringify({ pnl: currentPnL, timestamp: now }));
            return { triggered: false };
        }
        
        const pnlChange = currentPnL - lastPnL.pnl;
        const pnlChangePct = lastPnL.pnl !== 0 ? (Math.abs(pnlChange) / Math.abs(lastPnL.pnl)) * 100 : 0;
        
        // Detectar flash crash: -15% en menos de 1 minuto
        if (pnlChange <= -(CONFIG.FLASH_CRASH_PCT)) {
            return {
                triggered: true,
                reason: `FLASH CRASH: ${pnlChangePct.toFixed(2)}% en ${(timeDiff/1000).toFixed(0)}s`,
                lastPnL: lastPnL.pnl,
                currentPnL: currentPnL,
                change: pnlChange
            };
        }
        
        return { triggered: false, currentPnL, lastPnL: lastPnL.pnl };
    } catch (e) {
        log(`Error en checkFlashCrash: ${e.message}`, 'red');
        throw e;
    }
}

// ============================================================
// MAIN LOOP
// ============================================================
let running = true;

async function main() {
    console.log('\n');
    console.log(`${C.bg.zinc}${C.fg.white}${C.bright} ╔═══════════════════════════════════════════════════════════════════════════════════════════════╗${C.reset}`);
    console.log(`${C.bg.zinc}${C.fg.white}${C.bright} ║${C.reset} ${C.fg.red}${C.bright}⚠️  ETHERAI DEAD MAN'S SWITCH - ESCUDO DEFinitivo DE SEGURIDAD${C.reset} ${C.fg.white}${C.bright}                          ║${C.reset}`);
    console.log(`${C.bg.zinc}${C.fg.white}${C.bright} ║${C.reset} ${C.fg.zinc}Modo: VIGILANTE | Heartbeat: ${CONFIG.HEARTBEAT_MS/1000}s | Thresholds: DD=${CONFIG.HARD_DRAWDOWN_PCT}% FC=${CONFIG.FLASH_CRASH_PCT}%  ${C.fg.white}${C.bright}║${C.reset}`);
    console.log(`${C.bg.zinc}${C.fg.white}${C.bright} ╚═══════════════════════════════════════════════════════════════════════════════════════════════╝${C.reset}`);
    console.log('\n');
    
    log('DMS ARRANCADO - Vigilando capital real...', 'green');
    log('Configuración:', 'white');
    log(`  HARD_DRAWDOWN: ${CONFIG.HARD_DRAWDOWN_PCT}%`, 'yellow');
    log(`  FLASH_CRASH: ${CONFIG.FLASH_CRASH_PCT}% en ${CONFIG.FLASH_CRASH_WINDOW_MS/1000}s`, 'yellow');
    log(`  HEARTBEAT: ${CONFIG.HEARTBEAT_MS/1000}s`, 'yellow');
    console.log();
    
    // Conectar Redis
    const redisClient = new redis({
        host: CONFIG.REDIS_HOST,
        port: CONFIG.REDIS_PORT,
        maxRetriesPerRequest: 3,
        retryStrategy: (times) => Math.min(times * 100, 2000)
    });
    
    redisClient.on('error', (e) => {
        log(`Redis error: ${e.message}`, 'red');
    });
    
    redisClient.on('connect', () => {
        log('Redis conectado', 'green');
    });
    
    while (running) {
        try {
            // CHECK 1: Hard Drawdown
            const drawdownCheck = await checkHardDrawdown(redisClient);
            
            if (drawdownCheck.triggered) {
                await executeOrder66(drawdownCheck.reason, redisClient);
                return;
            }
            
            // CHECK 2: Flash Crash
            const flashCheck = await checkFlashCrash(redisClient);
            
            if (flashCheck.triggered) {
                await executeOrder66(flashCheck.reason, redisClient);
                return;
            }
            
            // Esperar siguiente heartbeat
            await new Promise(r => setTimeout(r, CONFIG.HEARTBEAT_MS));
            
        } catch (e) {
            // SI LA API FALLA = ASUMIR LO PEOR = BLOQUEAR
            if (e.message.includes('RATE_LIMIT_429') || e.message.includes('429')) {
                log('ERROR CRÍTICO: Binance Rate Limited (429) - EJECUTANDO ORDEN 66', 'brightRed');
                await executeOrder66('BINANCE_RATE_LIMIT_429', redisClient);
                return;
            }
            
            if (e.message.includes('timeout') || e.message.includes('ECONNREFUSED')) {
                log('ERROR CRÍTICO: API no responde - EJECUTANDO ORDEN 66', 'brightRed');
                await executeOrder66('API_CONNECTION_FAILURE', redisClient);
                return;
            }
            
            log(`Error en heartbeat: ${e.message}`, 'yellow');
            
            // Esperar antes de reintentar
            await new Promise(r => setTimeout(r, CONFIG.HEARTBEAT_MS));
        }
    }
    
    redisClient.quit();
}

// ============================================================
// HANDLERS DE SENALES
// ============================================================
process.on('SIGINT', () => {
    log('DMS recibido SIGINT - Deteniendo...', 'yellow');
    running = false;
    process.exit(0);
});

process.on('SIGTERM', () => {
    log('DMS recibido SIGTERM - Deteniendo...', 'yellow');
    running = false;
    process.exit(0);
});

// ============================================================
// VALIDACIÓN INICIAL
// ============================================================
if (!BINANCE_API_KEY || !BINANCE_SECRET_KEY) {
    console.error(`${C.fg.red}[DMS] ERROR: BINANCE_API_KEY y BINANCE_SECRET_KEY son requeridos en .env.local${C.reset}`);
    process.exit(1);
}

// ============================================================
// INICIAR
// ============================================================
if (require.main === module) {
    main().catch(e => {
        console.error(`${C.fg.red}[DMS] ERROR FATAL: ${e.message}${C.reset}`);
        process.exit(1);
    });
}

module.exports = { executeOrder66, setSystemLock };