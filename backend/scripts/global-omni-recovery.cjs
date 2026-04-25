/**
 * ═══════════════════════════════════════════════════════════════════════════
 * ETHERAI GLOBAL OMNI-RECOVERY v1.0
 * ═══════════════════════════════════════════════════════════════════════════
 * Script de recuperación automática para infraestructura EtherAI
 * 
 * EJECUCIÓN: node scripts/global-omni-recovery.cjs
 * MODO: Semi-Automático (pide confirmación para acciones destructivas)
 * 
 * RECUPERA:
 * 1. Procesos PM2 faltantes
 * 2. Directorio /data/ml/
 * 3. Configuración Redis (Shadow Mode, DMS)
 * 4. Sincronización de límites
 */

const Redis = require('ioredis');
const { execSync, spawn } = require('child_process');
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
    BOLD: '\x1b[1m'
};

const CONFIG = {
    paperLimit: 50,
    liveLimit: 15,
    dmsThreshold: -10,
    shadowMode: true
};

// ========================
// HELPERS
// ========================
function log(msg, type = 'info') {
    const icon = type === 'success' ? '✅' : type === 'error' ? '❌' : type === 'warn' ? '⚠️' : '🔷';
    console.log(`${icon} ${msg}`);
}

function logSection(title) {
    console.log(`\n${C.CYAN}═══ ${title} ${'═'.repeat(60)}${C.RESET}`);
}

async function askConfirm(msg) {
    console.log(`${C.YELLOW}⚠️  ${msg}${C.RESET}`);
    console.log(`${C.YELLOW}   Escribe 'yes' para continuar o cualquier cosa para cancelar:${C.RESET} `);
    // En modo no-interactivo, retorna false
    return false;
}

// ========================
// 1. RECUPERAR DIRECTORIO ML
// ========================
function recoverMLDirectory() {
    logSection('🧠 RECUPERANDO DIRECTORIO ML');
    
    try {
        if (!fs.existsSync(ML_DATA_PATH)) {
            log(`Creando directorio ${ML_DATA_PATH}...`, 'warn');
            fs.mkdirSync(ML_DATA_PATH, { recursive: true });
            log(`Directorio ${ML_DATA_PATH} creado`, 'success');
        } else {
            log(`Directorio ${ML_DATA_PATH} ya existe`, 'info');
        }
        
        // Crear archivos de ejemplo si no existen
        const files = [
            { name: 'foresight_training_data.csv', content: 'timestamp,price,volume,signal,outcome\n' },
            { name: 'foresight_tensors.json', content: JSON.stringify({ version: 1, tensors: [] }, null, 2) }
        ];
        
        for (const f of files) {
            const fpath = path.join(ML_DATA_PATH, f.name);
            if (!fs.existsSync(fpath)) {
                fs.writeFileSync(fpath, f.content);
                log(`Archivo creado: ${f.name}`, 'success');
            } else {
                const stats = fs.statSync(fpath);
                log(`Archivo existente: ${f.name} (${(stats.size/1024).toFixed(2)} KB)`, 'info');
            }
        }
        
        return true;
    } catch (e) {
        log(`Error al crear directorio ML: ${e.message}`, 'error');
        return false;
    }
}

// ========================
// 2. RECUPERAR CONFIGURACIÓN REDIS
// ========================
async function recoverRedisConfig() {
    logSection('🔮 RECUPERANDO CONFIGURACIÓN REDIS');
    
    const redis = new Redis({
        host: REDIS_HOST,
        port: REDIS_PORT,
        maxRetriesPerRequest: 3,
        enableReadyCheck: true
    });
    
    try {
        await redis.connect();
        
        // Verificar conexión
        await redis.ping();
        log('Redis conectado', 'success');
        
        // === SHADOW MODE ===
        const currentShadow = await redis.get('foresight:shadow_mode');
        if (currentShadow !== 'true') {
            log('Configurando Shadow Mode...', 'warn');
            await redis.set('foresight:shadow_mode', CONFIG.shadowMode ? 'true' : 'false');
            log('Shadow Mode configurado', 'success');
        } else {
            log('Shadow Mode ya activo', 'info');
        }
        
        // === DMS CONFIG ===
        const dmsThreshold = await redis.get('dms:threshold');
        if (!dmsThreshold) {
            log('Configurando DMS Threshold...', 'warn');
            await redis.set('dms:threshold', CONFIG.dmsThreshold.toString());
            log(`DMS Threshold: ${CONFIG.dmsThreshold}%`, 'success');
        } else {
            log(`DMS Threshold: ${dmsThreshold}%`, 'info');
        }
        
        // === GLOBAL STATS INICIALES ===
        const globalStats = await redis.get('foresight:global:stats');
        if (!globalStats) {
            log('Inicializando estadísticas globales...', 'warn');
            const initialStats = {
                totalPredictions: 0,
                totalJudged: 0,
                totalCorrect: 0,
                virtualPnL: 0,
                winRate: 0,
                rmse: 0,
                lastUpdate: Date.now()
            };
            await redis.set('foresight:global:stats', JSON.stringify(initialStats));
            log('Estadísticas inicializadas', 'success');
        } else {
            const s = JSON.parse(globalStats);
            log(`Stats: ${s.totalPredictions} predicciones, ${s.totalJudged} juzgadas`, 'info');
        }
        
        // === LÍMITES DE TRADING ===
        const paperLimit = await redis.get('executor:paper:max_concurrent');
        const liveLimit = await redis.get('executor:live:max_concurrent');
        
        if (!paperLimit) {
            await redis.set('executor:paper:max_concurrent', CONFIG.paperLimit.toString());
            log(`Paper limit configurado: ${CONFIG.paperLimit}`, 'success');
        } else {
            log(`Paper limit: ${paperLimit}`, 'info');
        }
        
        if (!liveLimit) {
            await redis.set('executor:live:max_concurrent', CONFIG.liveLimit.toString());
            log(`Live limit configurado: ${CONFIG.liveLimit}`, 'success');
        } else {
            log(`Live limit: ${liveLimit}`, 'info');
        }
        
        // === CREAR CLAVES DE STATUS ===
        await redis.setnx('system:status:locked', 'false');
        log('Sistema desbloqueado', 'info');
        
        await redis.quit();
        return true;
        
    } catch (e) {
        log(`Error Redis: ${e.message}`, 'error');
        try { await redis.quit(); } catch {}
        return false;
    }
}

// ========================
// 3. VERIFICAR Y RECOMENDAR PROCESOS PM2
// ========================
function recoverPM2Processes() {
    logSection('🐺 VERIFICANDO PROCESOS PM2');
    
    try {
        const output = execSync('pm2 jlist', { encoding: 'utf8' });
        const processes = JSON.parse(output);
        
        // Procesos esperados
        const expected = [
            'EtherAI-Scout',
            'EtherAI-Operator',
            'EtherAI-Executor',
            'EtherAI-RiskManager',
            'EtherAI-DeadMansSwitch'
        ];
        
        const running = processes.map(p => p.name);
        const missing = expected.filter(e => !running.includes(e));
        
        console.log(`\n${C.BOLD}Procesos encontrados:${C.RESET}`);
        for (const name of expected) {
            const status = running.includes(name) ? `${C.GREEN}✓${C.RESET}` : `${C.RED}✗${C.RESET}`;
            console.log(`  ${status} ${name}`);
        }
        
        if (missing.length > 0) {
            log(`Procesos faltantes: ${missing.join(', ')}`, 'warn');
            console.log(`\n${C.YELLOW}Para recuperar, ejecutar en Frankfurt:${C.RESET}`);
            console.log(`${C.CYAN}pm2 delete all${C.RESET}`);
            console.log(`${C.CYAN}cd ~/EtherAI_AgentTrade_OS/backend && pm2 start ecosystem.config.cjs${C.RESET}`);
            return false;
        }
        
        log('Todos los procesos vitales están corriendo', 'success');
        return true;
        
    } catch (e) {
        log(`Error al verificar PM2: ${e.message}`, 'error');
        return false;
    }
}

// ========================
// 4. VERIFICAR CONECTIVIDAD BINANCE
// ========================
function checkBinanceConnectivity() {
    logSection('📡 VERIFICANDO CONECTIVIDAD BINANCE');
    
    const endpoints = [
        'https://api.binance.com/api/v3/ping',
        'https://testnet.binance.vision/api/v3/ping'
    ];
    
    let allOK = true;
    
    for (const url of endpoints) {
        try {
            const result = execSync(
                `curl -s -o /dev/null -w "%{http_code},%{time_total}" --max-time 5 "${url}"`, 
                { encoding: 'utf8' }
            ).trim();
            
            if (result.startsWith('200')) {
                const parts = result.split(',');
                const ms = parseFloat(parts[1] || 0) * 1000;
                log(`Latencia: ${ms.toFixed(0)}ms - OK`, 'success');
            } else {
                log(`Error: HTTP ${result}`, 'error');
                allOK = false;
            }
        } catch (e) {
            log(`Error: ${e.message}`, 'error');
            allOK = false;
        }
    }
    
    return allOK;
}

// ========================
// 5. RECUPERAR DESDE FRANKFURT (REMOTO)
// ========================
function remoteRecovery() {
    logSection('🌐 COMANDOS DE RECUPERACIÓN REMOTA');
    
    console.log(`
${C.CYAN}╔══════════════════════════════════════════════════════════════════════════╗${C.RESET}
${C.CYAN}║           EJECUTAR EN FRANKFURT (SSH)                                    ║${C.RESET}
${C.CYAN}╚══════════════════════════════════════════════════════════════════════════╝${C.RESET}

${C.YELLOW}1. RECUPERACIÓN COMPLETA (recomendado):${C.RESET}
${C.BOLD}   pm2 delete all && cd ~/EtherAI_AgentTrade_OS/backend && pm2 start ecosystem.config.cjs${C.RESET}

${C.YELLOW}2. SINCRONIZAR LÍMITES (si están desincronizados):${C.RESET}
${C.BOLD}   cd ~/EtherAI_AgentTrade_OS/backend && bash scripts/sync-up.sh${C.RESET}

${C.YELLOW}3. VERIFICAR DASHBOARD PREDICTIVO:${C.RESET}
${C.BOLD}   cd ~/EtherAI_AgentTrade_OS/backend && node scripts/quantum-oracle-dashboard.js${C.RESET}

${C.YELLOW}4. VERIFICAR AUDIT TRAS RECUPERACIÓN:${C.RESET}
${C.BOLD}   cd ~/EtherAI_AgentTrade_OS/backend && node scripts/global-omni-audit.cjs${C.RESET}
`);
}

// ========================
// MAIN
// ========================
async function main() {
    console.log(`
${C.CYAN}╔══════════════════════════════════════════════════════════════════════════╗${C.RESET}
${C.CYAN}║       ETHERAI GLOBAL OMNI-RECOVERY v1.0                                  ║${C.RESET}
${C.CYAN}║          Script de Recuperación Automática                               ║${C.RESET}
${C.CYAN}╚══════════════════════════════════════════════════════════════════════════╝${C.RESET}
`);
    
    console.log(`${C.YELLOW}⚠️  Este script configurará la infraestructura local${C.RESET}\n`);
    
    let recoveryResults = {
        mlDirectory: false,
        redisConfig: false,
        pm2Processes: false,
        binanceCheck: false
    };
    
    // 1. Recuperar directorio ML
    recoveryResults.mlDirectory = recoverMLDirectory();
    
    // 2. Recuperar configuración Redis
    recoveryResults.redisConfig = await recoverRedisConfig();
    
    // 3. Verificar procesos PM2
    recoveryResults.pm2Processes = recoverPM2Processes();
    
    // 4. Verificar Binance
    recoveryResults.binanceCheck = checkBinanceConnectivity();
    
    // 5. Mostrar comandos remotos
    remoteRecovery();
    
    // Resumen
    logSection('📊 RESUMEN DE RECUPERACIÓN');
    
    const passed = Object.values(recoveryResults).filter(v => v).length;
    const total = Object.entries(recoveryResults).length;
    
    console.log(`\n${C.BOLD}Resultados:${C.RESET}`);
    console.log(`  🧠 Directorio ML:     ${recoveryResults.mlDirectory ? C.GREEN + 'OK' + C.RESET : C.RED + 'FALLO' + C.RESET}`);
    console.log(`  🔮 Redis Config:      ${recoveryResults.redisConfig ? C.GREEN + 'OK' + C.RESET : C.RED + 'FALLO' + C.RESET}`);
    console.log(`  🐺 PM2 Procesos:      ${recoveryResults.pm2Processes ? C.GREEN + 'OK' + C.RESET : C.YELLOW + 'REQUIERE ATENCIÓN' + C.RESET}`);
    console.log(`  📡 Binance:           ${recoveryResults.binanceCheck ? C.GREEN + 'OK' + C.RESET : C.RED + 'FALLO' + C.RESET}`);
    
    console.log(`\n${C.BOLD}Score: ${passed}/${total} completado${C.RESET}`);
    
    if (passed === total) {
        console.log(`\n${C.GREEN}✅ Recuperación local completada${C.RESET}`);
    } else {
        console.log(`\n${C.YELLOW}⚠️  Recuperación parcial. Ejecutar comandos en Frankfurt${C.RESET}`);
    }
    
    console.log('\n' + '='.repeat(80) + '\n');
}

if (require.main === module) {
    main().catch(e => {
        console.error(`${C.RED}❌ Error Fatal:${C.RESET}`, e.message);
        process.exit(1);
    });
}

module.exports = { main, recoverMLDirectory, recoverRedisConfig, recoverPM2Processes };
