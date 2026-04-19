import fs from 'fs';
import https from 'https';
import http from 'http';

const BACKEND_URL = process.env.BACKEND_URL || 'http://localhost:3001';
const GREEN = '\x1b[32m';
const RED = '\x1b[31m';
const YELLOW = '\x1b[33m';
const RESET = '\x1b[0m';

const DATA_DIR = './data';
const STATE_DIR = './state';
const LOGS_DIR = './logs';

const checks = {
    passed: 0,
    failed: 0,
    warnings: 0
};

function log(message, status = 'INFO') {
    const timestamp = new Date().toISOString();
    const prefix = {
        'INFO': '[INFO]',
        'SUCCESS': '[OK]',
        'WARN': '[WARN]',
        'FAIL': '[FAIL]'
    }[status] || '[INFO]';
    
    const color = status === 'SUCCESS' ? GREEN : status === 'FAIL' ? RED : status === 'WARN' ? YELLOW : RESET;
    console.log(`${color}${timestamp} ${prefix} ${message}${RESET}`);
}

function checkFile(filePath, description) {
    try {
        if (fs.existsSync(filePath)) {
            const stats = fs.statSync(filePath);
            const content = fs.readFileSync(filePath, 'utf8');
            
            try {
                JSON.parse(content);
                log(`${description}: ✅ EXISTS & VALID JSON (${stats.size} bytes)`, 'SUCCESS');
                checks.passed++;
                return true;
            } catch (e) {
                log(`${description}: ⚠️ EXISTS BUT INVALID JSON`, 'WARN');
                checks.warnings++;
                return false;
            }
        } else {
            log(`${description}: ❌ NOT FOUND`, 'FAIL');
            checks.failed++;
            return false;
        }
    } catch (e) {
        log(`${description}: ❌ ERROR - ${e.message}`, 'FAIL');
        checks.failed++;
        return false;
    }
}

function checkDirectory(dirPath, description) {
    try {
        if (fs.existsSync(dirPath)) {
            const stats = fs.statSync(dirPath);
            if (stats.isDirectory()) {
                log(`${description}: ✅ EXISTS`, 'SUCCESS');
                checks.passed++;
                return true;
            }
        }
        log(`${description}: ❌ NOT FOUND`, 'FAIL');
        checks.failed++;
        return false;
    } catch (e) {
        log(`${description}: ❌ ERROR - ${e.message}`, 'FAIL');
        checks.failed++;
        return false;
    }
}

function checkHttpEndpoint(url, description) {
    return new Promise((resolve) => {
        const client = url.startsWith('https') ? https : http;
        
        const req = client.get(url, (res) => {
            if (res.statusCode === 200) {
                log(`${description}: ✅ HTTP ${res.statusCode}`, 'SUCCESS');
                checks.passed++;
            } else {
                log(`${description}: ⚠️ HTTP ${res.statusCode}`, 'WARN');
                checks.warnings++;
            }
            resolve(true);
        });
        
        req.on('error', (e) => {
            log(`${description}: ❌ ${e.message}`, 'FAIL');
            checks.failed++;
            resolve(false);
        });
        
        req.setTimeout(5000, () => {
            req.destroy();
            log(`${description}: ❌ TIMEOUT`, 'FAIL');
            checks.failed++;
            resolve(false);
        });
    });
}

async function runHealthCheck() {
    console.log('\n');
    log('═══════════════════════════════════════════════════════════════', 'INFO');
    log('🛡️  ETHERAI AGENT-TRADE OS - HEALTH CHECK V1.0', 'INFO');
    log('═══════════════════════════════════════════════════════════════\n', 'INFO');
    
    log('📁 Verificando estructura de directorios...', 'INFO');
    checkDirectory(DATA_DIR, 'Data Directory');
    checkDirectory(STATE_DIR, 'State Directory');
    checkDirectory(LOGS_DIR, 'Logs Directory');
    
    log('\n📄 Verificando archivos de estado...', 'INFO');
    checkFile('./data/shadow-state.json', 'Shadow State');
    checkFile('./data/shadow-state.backup.json', 'Shadow State Backup');
    checkFile('./data/activeStrategy.json', 'Active Strategy');
    checkFile('./data/forecast-history.json', 'Forecast History');
    checkFile('./state/skynet-state.json', 'Skynet State');
    
    log('\n🤖 Verificando modelo ML (opcional)...', 'INFO');
    if (fs.existsSync('./state/ml-model.json')) {
        checkFile('./state/ml-model.json', 'ML Model');
    } else {
        log('ML Model: ⚠️ NO EXISTE (se creará automáticamente)', 'WARN');
        checks.warnings++;
    }
    
    log('\n🌐 Verificando endpoints del servidor...', 'INFO');
    await checkHttpEndpoint(`${BACKEND_URL}/health`, 'Health Endpoint');
    await checkHttpEndpoint(`${BACKEND_URL}/api/admin/health`, 'Admin Health');
    await checkHttpEndpoint(`${BACKEND_URL}/api/admin/status`, 'Admin Status');
    
    log('\n📊 Resumen de verificación:', 'INFO');
    log(`   ✅ Pasados:    ${checks.passed}`, 'SUCCESS');
    log(`   ⚠️  Advertencias: ${checks.warnings}`, 'WARN');
    log(`   ❌ Fallidos:   ${checks.failed}`, 'FAIL');
    
    log('\n═══════════════════════════════════════════════════════════════', 'INFO');
    
    if (checks.failed === 0) {
        log('🎉 SISTEMA OPERATIVO - Ready for Trading', 'SUCCESS');
        log('═══════════════════════════════════════════════════════════════\n', 'INFO');
        process.exit(0);
    } else {
        log('⚠️  ATENCIÓN: Existen problemas que requieren atención', 'WARN');
        log('═══════════════════════════════════════════════════════════════\n', 'INFO');
        process.exit(1);
    }
}

runHealthCheck().catch(e => {
    log(`Error ejecutando health check: ${e.message}`, 'FAIL');
    process.exit(1);
});
