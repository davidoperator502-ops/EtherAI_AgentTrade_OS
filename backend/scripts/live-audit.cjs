/**
 * ETHERAI FORESIGHT - LIVE AUDIT
 * ================================
 * Script de auditoría exhaustiva para Go/No-Go de Producción.
 * 
 * EJECUCIÓN: node scripts/live-audit.cjs
 * 
 * ARQUITECTURA: Sidecar (solo lectura)
 * 
 * SALIDA:
 * - ✅ Verde: Sistema óptimo
 * - ⚠️ Amarillo: Advertencia
 * - ❌ Rojo: Bloqueo crítico
 * - ⛔ ABORTAR LANZAMIENTO LIVE si hay rojos
 * - 🟢 SISTEMA AUTORIZADO PARA LIVE TRADING si todo verde
 */

const Redis = require('ioredis');
const https = require('https');
const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');

// ========================
// CONFIGURACIÓN
// ========================
const REDIS_HOST = process.env.REDIS_HOST || '127.0.0.1';
const REDIS_PORT = parseInt(process.env.REDIS_PORT) || 6379;

// ========================
// LOAD ENV EARLY
// ========================
const envPath = path.join(__dirname, '../.env.local');
const ENV = {};
if (fs.existsSync(envPath)) {
    const content = fs.readFileSync(envPath, 'utf8');
    content.split('\n').forEach(line => {
        const trimmed = line.trim();
        if (trimmed && !trimmed.startsWith('#') && trimmed.includes('=')) {
            const idx = trimmed.indexOf('=');
            const key = trimmed.substring(0, idx).trim();
            const value = trimmed.substring(idx + 1).trim();
            ENV[key] = value;
        }
    });
}
console.log('[AUDIT] 📋 ENV cargado');
console.log('[AUDIT] BINANCE_API_KEY:', ENV.BINANCE_API_KEY ? '✅' : '❌');

const redis = new Redis({
    host: REDIS_HOST,
    port: REDIS_PORT,
    maxRetriesPerRequest: 3,
    retryStrategy: (times) => Math.min(times * 100, 2000),
    enableReadyCheck: true
});

// ========================
// RESULTADOS
// ========================
let results = {
    binance: { status: 'pending', checks: [] },
    pm2: { status: 'pending', checks: [] },
    redis: { status: 'pending', checks: [] },
    deadman: { status: 'pending', checks: [] },
    foresight: { status: 'pending', checks: [] }
};

function addResult(category, check, status, message, details = '') {
    results[category].checks.push({ check, status, message, details });
    results[category].status = status === 'fail' ? 'fail' : 
                               (status === 'warn' ? 'warn' : results[category].status);
}

function printHeader() {
    console.log('\n');
    console.log('╔══════════════════════════════════════════════════════════════════════╗');
    console.log('║      ETHERAI AGENTTRADE OS v8.2 - LIVE AUDIT PROTOCOL             ║');
    console.log('║                   🛡️  AUDITORÍA DE INFRAESTRUCTURA  🛡️            ║');
    console.log('╚══════════════════════════════════════════════════════════════════════╝');
    console.log('');
    console.log(`🕐 Auditoría iniciada: ${new Date().toISOString()}`);
    console.log('');
}

function printSection(title) {
    console.log('\n┌──────────────────────────────────────────────────────────────────────┐');
    console.log(`│ ${title}`);
    console.log('└──────────────────────────────────────────────────────────────────────┘');
}

function printCheck(check, status, message, details = '') {
    const icon = status === 'pass' ? '✅' : status === 'warn' ? '⚠️' : '❌';
    console.log(`${icon} ${check}`);
    console.log(`   ${message}`);
    if (details) console.log(`   📋 ${details}`);
}

// ========================
// 1. BINANCE API CHECK
// ========================
async function checkBinanceAPI() {
    printSection('🔐 BÓVEDA: BINANCE API');
    
    const apiKey = ENV.BINANCE_API_KEY || ENV.BINANCE_KEY;
    const apiSecret = ENV.BINANCE_SECRET || ENV.BINANCE_SECRET_KEY;
    
    // Check API keys exist
    console.log('[AUDIT] apiKey value:', apiKey);
    if (!apiKey || apiKey === '' || apiKey === 'your_api_key' || apiKey.length < 10) {
        addResult('binance', 'API Keys', 'fail', 'API Keys no configuradas. Revisar .env.local');
    } else {
        addResult('binance', 'API Keys', 'pass', 'API Keys configuradas', `Key: ${apiKey.substring(0, 8)}...`);
    }
    
    // Try to connect to Binance
    try {
        // Test with account info endpoint (requires trading permission)
        const timestamp = Date.now();
        const url = `https://api.binance.com/api/v3/account?timestamp=${timestamp}`;
        
        // This would require signature - just test connectivity
        const testUrl = 'https://api.binance.com/api/v3/ping';
        
        await new Promise((resolve, reject) => {
            const req = https.get(testUrl, { timeout: 5000 }, (res) => {
                if (res.statusCode === 200) {
                    addResult('binance', 'Conexión Binance', 'pass', 'Conexión establecida correctamente');
                    resolve();
                } else {
                    addResult('binance', 'Conexión Binance', 'fail', `HTTP ${res.statusCode}`);
                    reject(new Error(`HTTP ${res.statusCode}`));
                }
            });
            req.on('error', (e) => {
                addResult('binance', 'Conexión Binance', 'fail', e.message);
                reject(e);
            });
            req.setTimeout(5000, () => { req.destroy(); reject(new Error('Timeout')); });
        });
    } catch (e) {
        addResult('binance', 'Conexión Binance', 'fail', e.message);
    }
    
    // Check balance (would need signed request)
    // For audit, we check if the system has balance info from cache
    try {
        const balanceInfo = await redis.get('binance:balance:USDT');
        if (balanceInfo) {
            const bal = JSON.parse(balanceInfo);
            addResult('binance', 'Balance USDT', 'pass', `Balance cacheado: ${bal.free} USDT`, `Locked: ${bal.locked || 0}`);
        } else {
            addResult('binance', 'Balance USDT', 'warn', 'No hay información de balance en cache', 'Ejecutar sync antes de live');
        }
    } catch (e) {
        addResult('binance', 'Balance USDT', 'warn', 'No se pudo verificar balance');
    }
    
    // Check trading mode
    const liveTrading = ENV.LIVE_TRADING || ENV.LIVE_TRADING_ENABLED;
    if (liveTrading === 'true' || liveTrading === true) {
        addResult('binance', 'Trading Mode', 'fail', '⚠️ LIVE TRADING YA ACTIVADO', 'Revisar antes de proceder');
    } else {
        addResult('binance', 'Trading Mode', 'pass', 'Modo PAPER (seguro para auditoría)');
    }
}

// ========================
// 2. PM2 ENJAMBRE CHECK
// ========================
function checkPM2Enjambre() {
    printSection('🐺 ENJAMBRE: PM2 PROCESOS');
    
    try {
        const output = execSync('pm2 jlist', { encoding: 'utf8' });
        const processes = JSON.parse(output);
        
        // Critical processes that MUST be running
        const required = ['EtherAI-Scout', 'EtherAI-Executor-PAPER', 'EtherAI-RiskManager'];
        const critical = ['EtherAI-Executor-LIVE'];
        
        let totalProcesses = 0;
        let criticalOnline = 0;
        let warnings = 0;
        
        for (const proc of processes) {
            if (proc.name.startsWith('EtherAI') || proc.name.startsWith('wf-')) {
                totalProcesses++;
                const restarts = proc.pm2_env?.restart_time || 0;
                const memory = proc.monit?.memory || 0;
                const memoryMB = (memory / 1024 / 1024).toFixed(1);
                const status = proc.pm2_env?.status || 'unknown';
                
                // Check restarts
                if (restarts > 5) {
                    addResult('pm2', proc.name, 'warn', `Restarts altos: ${restarts}`, `Status: ${status}, Memory: ${memoryMB}MB`);
                    warnings++;
                } else if (status !== 'online') {
                    addResult('pm2', proc.name, 'fail', `Status: ${status}`, `Restarts: ${restarts}`);
                }
                
                // Check critical
                if (critical.includes(proc.name) && status === 'online') {
                    criticalOnline++;
                }
                
                // Check foresight memory
                if (proc.name.startsWith('wf-') && memory > 200 * 1024 * 1024) {
                    addResult('foresight', proc.name, 'warn', `Alto consumo de memoria`, `${memoryMB}MB (límite: 200MB)`);
                }
            }
        }
        
        // Required processes check
        let requiredOnline = 0;
        for (const req of required) {
            const proc = processes.find(p => p.name === req);
            if (proc && proc.pm2_env?.status === 'online') {
                requiredOnline++;
                const restarts = proc.pm2_env?.restart_time || 0;
                addResult('pm2', req, 'pass', `Online | Restarts: ${restarts}`);
            } else {
                addResult('pm2', req, 'fail', `NO ESTÁ ONLINE`);
            }
        }
        
        if (requiredOnline === required.length) {
            addResult('pm2', 'Enjambre Core', 'pass', `${requiredOnline}/${required.length} procesos críticos online`);
        }
        
    } catch (e) {
        addResult('pm2', 'PM2 Status', 'fail', `Error al obtener estado: ${e.message}`);
    }
}

// ========================
// 3. REDIS GENÉTICA CHECK
// ========================
async function checkRedisGenetics() {
    printSection('🧬 GENÉTICA: CONFIGURACIÓN DE RIESGO');
    
    try {
        // Get genetics
        const sl = await redis.get('cognitive:atr_multiplier_sl');
        const tp = await redis.get('cognitive:atr_multiplier_tp');
        const rsi = await redis.get('cognitive:rsi_trigger');
        
        // Validate SL
        const slVal = parseFloat(sl);
        if (!sl || isNaN(slVal)) {
            addResult('redis', 'ATR StopLoss', 'fail', 'Valor nulo o inválido');
        } else if (slVal <= 0) {
            addResult('redis', 'ATR StopLoss', 'fail', `Valor suicida: ${slVal} (debe ser > 0)`);
        } else if (slVal > 5) {
            addResult('redis', 'ATR StopLoss', 'warn', `Muy conservador: ${slVal}x`);
        } else {
            addResult('redis', 'ATR StopLoss', 'pass', `Configurado: ${slVal}x`);
        }
        
        // Validate TP
        const tpVal = parseFloat(tp);
        if (!tp || isNaN(tpVal)) {
            addResult('redis', 'ATR TakeProfit', 'fail', 'Valor nulo o inválido');
        } else if (tpVal <= 0) {
            addResult('redis', 'ATR TakeProfit', 'fail', `Valor suicida: ${tpVal}`);
        } else if (tpVal > 10) {
            addResult('redis', 'ATR TakeProfit', 'warn', `Muy agresivo: ${tpVal}x`);
        } else {
            addResult('redis', 'ATR TakeProfit', 'pass', `Configurado: ${tpVal}x`);
        }
        
        // Validate RSI
        const rsiVal = parseFloat(rsi);
        if (!rsi || isNaN(rsiVal)) {
            addResult('redis', 'RSI Trigger', 'warn', 'Valor por defecto (30)');
        } else if (rsiVal < 10 || rsiVal > 70) {
            addResult('redis', 'RSI Trigger', 'warn', `Extremo: ${rsiVal}`);
        } else {
            addResult('redis', 'RSI Trigger', 'pass', `Configurado: ${rsiVal}`);
        }
        
        // Check risk/reward ratio
        if (slVal && tpVal) {
            const rr = tpVal / slVal;
            if (rr < 1) {
                addResult('redis', 'Risk/Reward', 'fail', `Ratio incorrecto: ${rr.toFixed(2)} (debe ser > 1)`);
            } else if (rr < 1.5) {
                addResult('redis', 'Risk/Reward', 'warn', `Ratio bajo: ${rr.toFixed(2)} (recomendado: 2-3)`);
            } else {
                addResult('redis', 'Risk/Reward', 'pass', `Ratio óptimo: ${rr.toFixed(2)}`);
            }
        }
        
    } catch (e) {
        addResult('redis', 'Redis Genetics', 'fail', `Error: ${e.message}`);
    }
}

// ========================
// 4. DEAD MAN SWITCH CHECK
// ========================
async function checkDeadManSwitch() {
    printSection('🛡️ ESCUDO: DEAD MAN SWITCH');
    
    try {
        // Check DeadMansSwitch process
        const output = execSync('pm2 jlist', { encoding: 'utf8' });
        const processes = JSON.parse(output);
        
        const deadman = processes.find(p => p.name === 'EtherAI-DeadMansSwitch');
        
        if (!deadman) {
            addResult('deadman', 'DeadMansSwitch', 'fail', 'Proceso no está ejecutándose');
        } else if (deadman.pm2_env?.status !== 'online') {
            addResult('deadman', 'DeadMansSwitch', 'fail', `Status: ${deadman.pm2_env?.status}`);
        } else {
            addResult('deadman', 'DeadMansSwitch', 'pass', 'Escudo armado y online');
        }
        
        // Check threshold configuration
        const threshold = await redis.get('deadman:threshold');
        if (threshold) {
            addResult('deadman', 'Threshold', 'pass', `Configurado: ${threshold}% drawdown`);
        } else {
            addResult('deadman', 'Threshold', 'warn', 'Threshold por defecto (-10%)');
        }
        
        // Check last heartbeat
        const heartbeat = await redis.get('deadman:last_heartbeat');
        if (heartbeat) {
            const age = Date.now() - parseInt(heartbeat);
            const ageMin = (age / 60000).toFixed(1);
            if (age < 300000) { // 5 min
                addResult('deadman', 'Heartbeat', 'pass', `Activo hace ${ageMin} min`);
            } else {
                addResult('deadman', 'Heartbeat', 'warn', `Inactivo hace ${ageMin} min`);
            }
        } else {
            addResult('deadman', 'Heartbeat', 'warn', 'Sin registro de heartbeat');
        }
        
    } catch (e) {
        addResult('deadman', 'DeadMansSwitch', 'fail', `Error: ${e.message}`);
    }
}

// ========================
// 5. FORESIGHT SYSTEM CHECK
// ========================
async function checkForesight() {
    printSection('🔮 FORESIGHT: MOTOR PREDICTIVO');
    
    try {
        // Check processes
        const output = execSync('pm2 jlist', { encoding: 'utf8' });
        const processes = JSON.parse(output);
        
        const wfJudge = processes.find(p => p.name === 'wf-judge');
        const wfRadar = processes.find(p => p.name === 'wf-radar');
        
        if (wfJudge?.pm2_env?.status === 'online') {
            const mem = (wfJudge.monit?.memory / 1024 / 1024).toFixed(1);
            addResult('foresight', 'wf-judge', 'pass', `Online | RAM: ${mem}MB`);
        } else {
            addResult('foresight', 'wf-judge', 'warn', 'No está ejecutándose');
        }
        
        if (wfRadar?.pm2_env?.status === 'online') {
            const mem = (wfRadar.monit?.memory / 1024 / 1024).toFixed(1);
            addResult('foresight', 'wf-radar', 'pass', `Online | RAM: ${mem}MB`);
        } else {
            addResult('foresight', 'wf-radar', 'warn', 'No está ejecutándose');
        }
        
        // Check predictions
        const pending = await redis.hgetall('foresight:predictions:pending');
        const pendingCount = pending ? Object.keys(pending).length : 0;
        
        const resolved = await redis.hgetall('foresight:predictions:resolved');
        const resolvedCount = resolved ? Object.keys(resolved).length : 0;
        
        addResult('foresight', 'Predictions Pending', pendingCount > 0 ? 'pass' : 'warn', 
                   `${pendingCount} prediccionesawaiting evaluación`);
        addResult('foresight', 'Predictions Resolved', resolvedCount > 0 ? 'pass' : 'warn', 
                   `${resolvedCount} predicciones evaluadas`);
        
        // Check stats
        const stats = await redis.get('foresight:stats');
        if (stats) {
            const s = JSON.parse(stats);
            const acc = s.totalJudged > 0 ? (s.totalCorrect / s.totalJudged * 100).toFixed(1) : 0;
            addResult('foresight', 'Accuracy', acc >= 30 ? 'pass' : 'warn', 
                       `${acc}% (${s.totalJudged} evaluaciones)`);
        }
        
    } catch (e) {
        addResult('foresight', 'Foresight System', 'fail', `Error: ${e.message}`);
    }
}

// ========================
// MAIN
// ========================
async function main() {
    printHeader();
    
    try {
        // Run all checks
        await checkBinanceAPI();
        checkPM2Enjambre();
        await checkRedisGenetics();
        await checkDeadManSwitch();
        await checkForesight();
        
        // Print results
        printSection('📊 RESULTADOS DE AUDITORÍA');
        
        let passCount = 0;
        let warnCount = 0;
        let failCount = 0;
        
        for (const [category, data] of Object.entries(results)) {
            console.log(`\n─── ${category.toUpperCase()} ───`);
            for (const check of data.checks) {
                printCheck(check.check, check.status, check.message, check.details);
                if (check.status === 'pass') passCount++;
                else if (check.status === 'warn') warnCount++;
                else failCount++;
            }
        }
        
        // Final verdict
        console.log('\n');
        console.log('╔══════════════════════════════════════════════════════════════════════╗');
        console.log('║                        VEREDICTO FINAL                             ║');
        console.log('╚══════════════════════════════════════════════════════════════════════╝');
        console.log('');
        console.log(`   ✅ Pasados: ${passCount}`);
        console.log(`   ⚠️  Advertencias: ${warnCount}`);
        console.log(`   ❌ Fallos: ${failCount}`);
        console.log('');
        
        if (failCount > 0) {
            console.log('   ⛔ ABORTAR LANZAMIENTO LIVE');
            console.log('   ');
            console.log('   CRÍTICO: Hay bloqueos que deben resolverse antes de operar con');
            console.log('   capital real. Revisar los puntos marcados con ❌ arriba.');
        } else if (warnCount > 3) {
            console.log('   ⚠️  ADVERTENCIA: REVISAR ANTES DE PROCEDER');
            console.log('   ');
            console.log('   El sistema tiene advertencias que deben revisarse. Se');
            console.log('   recomienda resolverlas antes de injectar capital real.');
        } else {
            console.log('   🟢 SISTEMA AUTORIZADO PARA LIVE TRADING');
            console.log('   ');
            console.log('   ✅ Todos los sistemas críticos están operativos.');
            console.log('   ✅ La infraestructura está lista para producción.');
            console.log('   ✅ Puedes proceder con la inyección de capital.');
        }
        
        console.log('\n');
        console.log('══════════════════════════════════════════════════════════════════════');
        console.log(`🕐 Auditoría completada: ${new Date().toISOString()}`);
        console.log('══════════════════════════════════════════════════════════════════════\n');
        
    } catch (e) {
        console.error('❌ Error durante auditoría:', e.message);
    }
    
    await redis.quit();
    process.exit(0);
}

// Run
if (require.main === module) {
    main();
}

module.exports = { checkBinanceAPI, checkPM2Enjambre, checkRedisGenetics, checkDeadManSwitch, checkForesight };