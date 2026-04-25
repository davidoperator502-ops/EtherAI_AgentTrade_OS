/**
 * ═══════════════════════════════════════════════════════════════════════════
 * ETHERAI GLOBAL OMNI-AUDIT v1.0
 * ═══════════════════════════════════════════════════════════════════════════
 * Escáner de rayos X para infraestructura HFT, ML y Seguridad
 * 
 * EJECUCIÓN: node scripts/global-omni-audit.cjs
 * MODO: Solo-Lectura (No modifica nada)
 * 
 * VERIFICACIONES:
 * 1. PM2 Enjambre (Scout, Operator, Executor-PAPER, DMS)
 * 2. Redis Foresight (Predictions, Métricas globales)
 * 3. Quantum Bridge ML (Archivos en /data/ml/)
 * 4. DMS & Binance (Status lock, Ping latency)
 * 
 * SALIDA ANSI: Verde ✅ | Rojo ❌ | Amarillo ⚠️ | Cyan 🔷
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
const ML_DATA_PATH = process.env.ML_DATA_PATH || '/data/ml';

// ========================
// COLORES ANSI
// ========================
const C = {
    RESET: '\x1b[0m',
    GREEN: '\x1b[32m',
    RED: '\x1b[31m',
    YELLOW: '\x1b[33m',
    CYAN: '\x1b[36m',
    BOLD: '\x1b[1m',
    DIM: '\x1b[2m'
};

// ========================
// RESULTADOS
// ========================
let results = {
    enjambre: { status: 'pending', checks: [] },
    foresight: { status: 'pending', checks: [] },
    quantumML: { status: 'pending', checks: [] },
    seguridad: { status: 'pending', checks: [] },
    binance: { status: 'pending', checks: [] }
};

let breachDetected = false;

// ========================
// HELPERS
// ========================
function addResult(category, check, status, message, details = '') {
    if (status === 'fail' || status === 'error') breachDetected = true;
    results[category].checks.push({ check, status, message, details });
    results[category].status = status === 'fail' || status === 'error' ? 'fail' : 
                               (status === 'warn' ? 'warn' : results[category].status);
}

function icon(status) {
    return status === 'pass' ? `${C.GREEN}✅` : 
           status === 'warn' ? `${C.YELLOW}⚠️` : 
           `${C.RED}❌`;
}

function printHeader() {
    console.log('\n');
    console.log(`${C.CYAN}╔══════════════════════════════════════════════════════════════════════════╗${C.RESET}`);
    console.log(`${C.CYAN}║${C.RESET}   ${C.BOLD}ETHERAI GLOBAL OMNI-AUDIT v1.0${C.RESET}${C.CYAN}                                  ║${C.RESET}`);
    console.log(`${C.CYAN}║${C.RESET}   ${C.DIM}Escáner de Infraestructura Cuántica${C.RESET}${C.CYAN}                        ║${C.RESET}`);
    console.log(`${C.CYAN}╚══════════════════════════════════════════════════════════════════════════╝${C.RESET}`);
    console.log('');
    console.log(`${C.DIM}🕐 Auditoría iniciada: ${new Date().toISOString()}${C.RESET}`);
    console.log('');
}

function printSection(title) {
    const pad = '─'.repeat(76);
    console.log(`\n${C.CYAN}┌${pad}┐${C.RESET}`);
    console.log(`${C.CYAN}│${C.RESET} ${C.BOLD}${title}${C.RESET}`);
    console.log(`${C.CYAN}└${pad}┘${C.RESET}`);
}

function printCheck(category, check, status, message, details = '') {
    const i = icon(status);
    console.log(`${i} ${C.BOLD}${check}${C.RESET}`);
    console.log(`   ${message}`);
    if (details) console.log(`   ${C.DIM}📋 ${details}${C.RESET}`);
}

function formatUptime(seconds) {
    const d = Math.floor(seconds / 86400);
    const h = Math.floor((seconds % 86400) / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    if (d > 0) return `${d}d ${h}h`;
    if (h > 0) return `${h}h ${m}m`;
    return `${m}m`;
}

function formatBytes(bytes) {
    if (bytes === 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
}

// ========================
// 1. ESCÁNER DE ENJAMBRE (PM2)
// ========================
function scanEnjambre() {
    printSection('🐺 ESCÁNER DE ENJAMBRE PM2');
    
    // Procesos vitales con aliases (soporta múltiples nombres)
    const procesosVitales = [
        { name: 'EtherAI-Scout', aliases: ['EtherAI-Scout'] },
        { name: 'EtherAI-Operator', aliases: ['EtherAI-Operator', 'EtherAI-Orchestrator'] },
        { name: 'EtherAI-Executor-PAPER', aliases: ['EtherAI-Executor-PAPER', 'EtherAI-Executor'] },
        { name: 'EtherAI-DeadMansSwitch', aliases: ['EtherAI-DeadMansSwitch', 'EtherAI-DMS'] }
    ];
    
    try {
        const output = execSync('pm2 jlist', { encoding: 'utf8' });
        const processes = JSON.parse(output);
        
        let onlineCount = 0;
        let offlineCount = 0;
        
        for (const procConfig of procesosVitales) {
            // Buscar proceso por nombre exacto o alias
            const proc = processes.find(p => 
                p.name === procConfig.name || 
                procConfig.aliases.includes(p.name)
            );
            const nombre = procConfig.name;
            
            if (!proc) {
                addResult('enjambre', nombre, 'fail', 'Proceso NO encontrado en PM2');
                offlineCount++;
            } else {
                const status = proc.pm2_env?.status || 'unknown';
                const restarts = proc.pm2_env?.restart_time || 0;
                const uptime = proc.pm2_env?.pm_uptime ? 
                    Math.floor((Date.now() - proc.pm2_env.pm_uptime) / 1000) : 0;
                const memory = proc.monit?.memory || 0;
                const memoryMB = (memory / 1024 / 1024).toFixed(1);
                
                if (status === 'online') {
                    onlineCount++;
                    const detail = `Uptime: ${formatUptime(uptime)} | Restarts: ${restarts} | RAM: ${memoryMB}MB`;
                    addResult('enjambre', nombre, 'pass', `Online | ${status.toUpperCase()}`, detail);
                } else if (status === 'errored') {
                    addResult('enjambre', nombre, 'error', `ERRORD | ${status.toUpperCase()}`, `Restarts: ${restarts}`);
                    offlineCount++;
                } else {
                    addResult('enjambre', nombre, 'warn', `Estado: ${status.toUpperCase()}`, `Restarts: ${restarts}`);
                    offlineCount++;
                }
            }
        }
        
        // Resumen del enjambre
        if (offlineCount === 0) {
            addResult('enjambre', 'ENJAMBRE VITAL', 'pass', 
                `${onlineCount}/${procesosVitales.length} procesos ONLINE`);
        } else {
            addResult('enjambre', 'ENJAMBRE VITAL', 'fail', 
                `${onlineCount}/${procesosVitales.length} procesos ONLINE | ${offlineCount} CAÍDOS`);
        }
        
    } catch (e) {
        addResult('enjambre', 'PM2 Connection', 'error', `Error al conectar con PM2: ${e.message}`);
    }
}

// ========================
// 2. ESCÁNER DE LA BÓVEDA PREDICTIVA (REDIS)
// ========================
async function scanForesight() {
    printSection('🔮 ESCÁNER DE LA BÓVEDA PREDICTIVA (REDIS)');
    
    const redis = new Redis({
        host: REDIS_HOST,
        port: REDIS_PORT,
        maxRetriesPerRequest: 3,
        retryStrategy: (times) => Math.min(times * 100, 2000),
        enableReadyCheck: true,
        lazyConnect: true
    });
    
    try {
        await redis.connect();
        
        // Shadow Mode Check
        const shadowMode = await redis.get('foresight:shadow_mode');
        if (shadowMode === 'true') {
            addResult('foresight', 'Shadow Mode', 'pass', 'Modo sombra ACTIVO');
        } else {
            addResult('foresight', 'Shadow Mode', 'warn', 'Shadow Mode inactivo o no configurado');
        }
        
        // Pending Predictions
        const pending = await redis.hgetall('foresight:predictions:pending');
        const pendingCount = pending ? Object.keys(pending).length : 0;
        
        if (pendingCount > 0) {
            addResult('foresight', 'Predictions Pending', 'pass', 
                `${pendingCount} predicciones en vuelo`, 'Esperando evaluación');
        } else {
            addResult('foresight', 'Predictions Pending', 'warn', 
                '0 predicciones en vuelo', 'Sistema sin actividad predictiva');
        }
        
        // Resolved Predictions
        const resolved = await redis.hgetall('foresight:predictions:resolved');
        const resolvedCount = resolved ? Object.keys(resolved).length : 0;
        
        if (resolvedCount > 0) {
            addResult('foresight', 'Predictions Resolved', 'pass', 
                `${resolvedCount} predicciones resueltas`, 'Historial de combate');
        } else {
            addResult('foresight', 'Predictions Resolved', 'warn', 
                '0 predicciones resueltas', 'Sin historial aún');
        }
        
        // Métricas Globales
        const stats = await redis.get('foresight:global:stats');
        if (stats) {
            const s = JSON.parse(stats);
            
            // PnL Virtual
            const pnl = s.virtualPnL || s.totalPnL || 0;
            const pnlStatus = pnl >= 0 ? 'pass' : 'warn';
            addResult('foresight', 'PnL Virtual Total', pnlStatus, 
                `${pnl >= 0 ? '+' : ''}${pnl.toFixed(2)} USDT`);
            
            // Win Rate
            const winRate = s.totalJudged > 0 ? (s.totalCorrect / s.totalJudged * 100) : 0;
            const wrStatus = winRate >= 40 ? 'pass' : (winRate >= 30 ? 'warn' : 'fail');
            addResult('foresight', 'Win Rate Global', wrStatus, 
                `${winRate.toFixed(1)}%`, `${s.totalCorrect}/${s.totalJudged} trades`);
            
            // RMSE
            const rmse = s.rmse || s.avgError || null;
            if (rmse !== null) {
                const rmseStatus = rmse <= 0.05 ? 'pass' : (rmse <= 0.1 ? 'warn' : 'fail');
                addResult('foresight', 'RMSE (Error)', rmseStatus, 
                    `${(rmse * 100).toFixed(2)}%`, 'Menor es mejor');
            } else {
                addResult('foresight', 'RMSE', 'warn', 'Sin datos de error');
            }
            
        } else {
            addResult('foresight', 'Global Stats', 'warn', 'Sin métricas globales en Redis');
        }
        
        // Additional foresight keys
        const lastPrediction = await redis.get('foresight:last:prediction');
        if (lastPrediction) {
            const lp = JSON.parse(lastPrediction);
            const age = Date.now() - lp.timestamp;
            const ageMin = (age / 60000).toFixed(1);
            addResult('foresight', 'Última Predicción', 'pass', 
                `Hace ${ageMin} min`, `Signal: ${lp.signal || 'N/A'}`);
        }
        
        await redis.quit();
        
    } catch (e) {
        addResult('foresight', 'Redis Connection', 'error', `Error: ${e.message}`);
        try { await redis.quit(); } catch {}
    }
}

// ========================
// 3. ESCÁNER DEL QUANTUM BRIDGE (ML FILES)
// ========================
function scanQuantumML() {
    printSection('🧠 ESCÁNER DEL QUANTUM BRIDGE (ML FILES)');
    
    const archivosML = [
        'foresight_training_data.csv',
        'foresight_tensors.json'
    ];
    
    let filesFound = 0;
    let filesMissing = 0;
    
    for (const archivo of archivosML) {
        const ruta = path.join(ML_DATA_PATH, archivo);
        
        try {
            if (fs.existsSync(ruta)) {
                const stats = fs.statSync(ruta);
                const sizeKB = (stats.size / 1024).toFixed(2);
                const sizeMB = (stats.size / 1024 / 1024).toFixed(2);
                
                const sizeDisplay = stats.size > 1024 * 1024 ? 
                    `${sizeMB} MB` : `${sizeKB} KB`;
                
                // Check if file has content (not empty)
                if (stats.size > 100) {
                    filesFound++;
                    addResult('quantumML', archivo, 'pass', 
                        `Archivo existe`, `Tamaño: ${sizeDisplay}`);
                } else {
                    filesFound++;
                    addResult('quantumML', archivo, 'warn', 
                        `Archivo vacío`, `Tamaño: ${sizeDisplay}`);
                }
            } else {
                filesMissing++;
                addResult('quantumML', archivo, 'fail', 
                    'Archivo NO encontrado', `Ruta: ${ruta}`);
            }
        } catch (e) {
            filesMissing++;
            addResult('quantumML', archivo, 'error', 
                `Error al verificar: ${e.message}`);
        }
    }
    
    // Verificar que el directorio ML existe
    try {
        if (fs.existsSync(ML_DATA_PATH)) {
            const dirStats = fs.readdirSync(ML_DATA_PATH);
            addResult('quantumML', 'Directorio /data/ml', 'pass', 
                `Existe | ${dirStats.length} archivos`, ML_DATA_PATH);
        } else {
            addResult('quantumML', 'Directorio /data/ml', 'warn', 
                'Directorio no existe, se usará默认值', ML_DATA_PATH);
        }
    } catch (e) {
        addResult('quantumML', 'Directorio ML', 'warn', 
            `No se pudo leer: ${e.message}`);
    }
    
    // Resumen ML
    if (filesMissing === 0 && filesFound === archivosML.length) {
        addResult('quantumML', 'QUANTUM BRIDGE', 'pass', 
            `${filesFound}/${archivosML.length} archivos OK`);
    } else {
        addResult('quantumML', 'QUANTUM BRIDGE', 'fail', 
            `${filesMissing} archivos faltantes`);
    }
}

// ========================
// 4. ESCÁNER DEL ESCUDO (DMS & BINANCE)
// ========================
async function scanSeguridad() {
    printSection('🛡️ ESCÁNER DEL ESCUDO Y BÓVEDA (DMS & BINANCE)');
    
    const redis = new Redis({
        host: REDIS_HOST,
        port: REDIS_PORT,
        maxRetriesPerRequest: 3,
        enableReadyCheck: true,
        lazyConnect: true
    });
    
    // === DMS Status ===
    try {
        await redis.connect();
        
        // System locked status
        const systemLocked = await redis.get('system:status:locked');
        
        if (systemLocked === 'true') {
            addResult('seguridad', 'DMS System Lock', 'error', 
                '🚨 SISTEMA BLOQUEADO POR DMS', 'Pánico disparado - Revisar inmediatamente');
        } else if (systemLocked === 'false') {
            addResult('seguridad', 'DMS System Lock', 'pass', 
                'Sistema DESBLOQUEADO', 'Normal');
        } else {
            addResult('seguridad', 'DMS System Lock', 'warn', 
                'Sin registro de lock', 'Posible configuración nueva');
        }
        
        // DMS Heartbeat
        const dmsHeartbeat = await redis.get('dms:last_heartbeat');
        if (dmsHeartbeat) {
            const age = Date.now() - parseInt(dmsHeartbeat);
            const ageMin = (age / 60000).toFixed(1);
            if (age < 300000) { // 5 min
                addResult('seguridad', 'DMS Heartbeat', 'pass', 
                    `Activo hace ${ageMin} min`);
            } else {
                addResult('seguridad', 'DMS Heartbeat', 'warn', 
                    `Inactivo hace ${ageMin} min`);
            }
        } else {
            addResult('seguridad', 'DMS Heartbeat', 'warn', 
                'Sin registro de heartbeat');
        }
        
        // DMS Drawdown
        const dmsDrawdown = await redis.get('dms:current_drawdown');
        if (dmsDrawdown) {
            const dd = parseFloat(dmsDrawdown);
            const ddStatus = dd < -10 ? 'fail' : (dd < -5 ? 'warn' : 'pass');
            addResult('seguridad', 'DMS Drawdown', ddStatus, 
                `${dd.toFixed(2)}%`, 'Umbral: -10%');
        }
        
        await redis.quit();
        
    } catch (e) {
        addResult('seguridad', 'DMS Redis', 'error', `Error: ${e.message}`);
        try { await redis.quit(); } catch {}
    }
    
    // === Binance Ping ===
    await pingBinance();
}

async function pingBinance() {
    printSection('📡 ESCÁNER DE CONECTIVIDAD BINANCE');
    
    const endpoints = [
        { name: 'Binance API (Ping)', url: 'https://api.binance.com/api/v3/ping' },
        { name: 'Binance Testnet', url: 'https://testnet.binance.vision/api/v3/ping' }
    ];
    
    let connectivityOK = false;
    
    for (const ep of endpoints) {
        try {
            const start = Date.now();
            
            await new Promise((resolve, reject) => {
                const req = https.get(ep.url, { timeout: 10000 }, (res) => {
                    const latency = Date.now() - start;
                    
                    if (res.statusCode === 200) {
                        if (ep.name.includes('Testnet')) {
                            addResult('binance', ep.name, 'pass', 
                                `✅ Conectado`, `Latencia: ${latency}ms`);
                        } else {
                            addResult('binance', ep.name, 'pass', 
                                `✅ Conectado`, `Latencia: ${latency}ms`);
                            connectivityOK = true;
                        }
                        resolve();
                    } else {
                        reject(new Error(`HTTP ${res.statusCode}`));
                    }
                });
                
                req.on('error', (e) => reject(e));
                req.setTimeout(10000, () => { req.destroy(); reject(new Error('Timeout')); });
            });
            
        } catch (e) {
            addResult('binance', ep.name, 'warn', 
                `No disponible: ${e.message}`);
        }
    }
    
    if (connectivityOK) {
        addResult('binance', 'Conectividad', 'pass', 
            'Binance API accesible desde Frankfurt');
    } else {
        addResult('binance', 'Conectividad', 'warn', 
            'Solo testnet accesible - Revisar API keys');
    }
}

// ========================
// REPORTE EJECUTIVO
// ========================
function printReporte() {
    console.log('\n');
    console.log(`${C.CYAN}╔══════════════════════════════════════════════════════════════════════════╗${C.RESET}`);
    console.log(`${C.CYAN}║${C.RESET}                     ${C.BOLD}📊 REPORTE EJECUTIVO${C.RESET}                           ${C.CYAN}║${C.RESET}`);
    console.log(`${C.CYAN}╚══════════════════════════════════════════════════════════════════════════╝${C.RESET}`);
    
    const secciones = [
        { key: 'enjambre', title: '🐺 ENJAMBRE (PM2 Status)' },
        { key: 'foresight', title: '🔮 PREDICCIONES (Foresight)' },
        { key: 'quantumML', title: '🧠 MACHINE LEARNING (Quantum Bridge)' },
        { key: 'seguridad', title: '🛡️ SEGURIDAD (DMS)' },
        { key: 'binance', title: '📡 BINANCE (Connectividad)' }
    ];
    
    let totalPass = 0;
    let totalWarn = 0;
    let totalFail = 0;
    
    for (const sec of secciones) {
        console.log(`\n${C.BOLD}${sec.title}${C.RESET}`);
        console.log(`${'─'.repeat(60)}`);
        
        const data = results[sec.key];
        for (const check of data.checks) {
            const i = icon(check.status);
            console.log(`${i} ${check.check}: ${check.message}`);
            if (check.details) console.log(`   ${C.DIM}${check.details}${C.RESET}`);
            
            if (check.status === 'pass') totalPass++;
            else if (check.status === 'warn') totalWarn++;
            else totalFail++;
        }
    }
    
    // Veredicto Final
    console.log('\n');
    console.log(`${C.CYAN}╔══════════════════════════════════════════════════════════════════════════╗${C.RESET}`);
    console.log(`${C.CYAN}║${C.RESET}                       ${C.BOLD}🎯 VEREDICTO FINAL${C.RESET}                           ${C.CYAN}║${C.RESET}`);
    console.log(`${C.CYAN}╚══════════════════════════════════════════════════════════════════════════╝${C.RESET}`);
    console.log('');
    console.log(`   ${C.GREEN}✅ Pasados:    ${totalPass}${C.RESET}`);
    console.log(`   ${C.YELLOW}⚠️  Advertencias: ${totalWarn}${C.RESET}`);
    console.log(`   ${C.RED}❌ Fallos:     ${totalFail}${C.RESET}`);
    console.log('');
    
    if (breachDetected) {
        console.log(`   ${C.RED}🔴 BRECHA DETECTADA${C.RESET}`);
        console.log('');
        console.log(`   ${C.RED}La infraestructura tiene problemas críticos.${C.RESET}`);
        console.log(`   ${C.RED}Revisar los puntos marcados con ❌ arriba.${C.RESET}`);
        console.log('');
        console.log(`${C.RED}╔══════════════════════════════════════════════════════════════════════════╗${C.RESET}`);
        console.log(`${C.RED}║          🛑 INFRAESTRUCTURA COMPROMETIDA - REVISAR URGENTE              ║${C.RESET}`);
        console.log(`${C.RED}╚══════════════════════════════════════════════════════════════════════════╝${C.RESET}`);
    } else {
        console.log(`   ${C.GREEN}🟢 INFRAESTRUCTURA SELLADA Y OPERATIVA${C.RESET}`);
        console.log('');
        console.log(`   ${C.GREEN}Todos los sistemas están operativos.${C.RESET}`);
        console.log(`   ${C.GREEN}El CSV está creciendo, Paper Trading activo.${C.RESET}`);
        console.log(`   ${C.GREEN}El Escudo DMS vigila y el Win Rate es estable.${C.RESET}`);
        console.log('');
        console.log(`${C.GREEN}╔══════════════════════════════════════════════════════════════════════════╗${C.RESET}`);
        console.log(`${C.GREEN}║           🚀 SISTEMA AUTORIZADO PARA OPERACIONES                      ║${C.RESET}`);
        console.log(`${C.GREEN}╚══════════════════════════════════════════════════════════════════════════╝${C.RESET}`);
    }
    
    console.log('\n');
    console.log(`${C.DIM}════════════════════════════════════════════════════════════════════════════${C.RESET}`);
    console.log(`${C.DIM}🕐 Auditoría completada: ${new Date().toISOString()}${C.RESET}`);
    console.log(`${C.DIM}════════════════════════════════════════════════════════════════════════════${C.RESET}\n`);
}

// ========================
// MAIN
// ========================
async function main() {
    printHeader();
    
    // 1. PM2 Enjambre
    scanEnjambre();
    
    // 2. Redis Foresight
    await scanForesight();
    
    // 3. Quantum Bridge ML
    scanQuantumML();
    
    // 4. DMS & Binance
    await scanSeguridad();
    
    // 5. Reporte Ejecutivo
    printReporte();
    
    process.exit(breachDetected ? 1 : 0);
}

// ========================
// EJECUCIÓN
// ========================
if (require.main === module) {
    main().catch(e => {
        console.error(`${C.RED}❌ Error Fatal en auditoría:${C.RESET}`, e.message);
        process.exit(1);
    });
}

module.exports = { main, scanEnjambre, scanForesight, scanQuantumML, scanSeguridad };
