/**
 * ETHERAI FORESIGHT - BACKUP SYSTEM
 * =================================
 * Realiza backup de datos y modelos.
 * 
 * EJECUCIÓN: node scripts/wf-backup.cjs
 * CRON: cada día a las 3 AM
 */

const Redis = require('ioredis');
const fs = require('fs');
const path = require('path');

const REDIS_HOST = process.env.REDIS_HOST || '127.0.0.1';
const REDIS_PORT = parseInt(process.env.REDIS_PORT) || 6379;

const redis = new Redis({ 
    host: REDIS_HOST, 
    port: REDIS_PORT,
    maxRetriesPerRequest: 3,
    retryStrategy: (times) => Math.min(times * 100, 2000),
    enableReadyCheck: true
});

const BASE_DIR = '/home/davicho/EtherAI_AgentTrade_OS/backend';
const BACKUP_DIR = `${BASE_DIR}/backups`;

// Redis keys to backup
const BACKUP_KEYS = [
    'foresight:predictions:pending',
    'foresight:predictions:resolved',
    'foresight:stats',
    'foresight:snapshots',
    'cognitive:atr_multiplier_sl',
    'cognitive:atr_multiplier_tp',
    'cognitive:rsi_trigger',
    'foresight:evolution:log'
];

async function createBackup() {
    const timestamp = new Date().toISOString().slice(0, 10);
    const backupPath = `${BACKUP_DIR}/${timestamp}`;
    
    console.log('[BACKUP] ═══════════════════════════════════════════');
    console.log('[BACKUP] 💾 FORESIGHT BACKUP SYSTEM');
    console.log('[BACKUP] ═══════════════════════════════════════════\n');
    
    // Ensure directory
    if (!fs.existsSync(BACKUP_DIR)) {
        fs.mkdirSync(BACKUP_DIR, { recursive: true });
    }
    if (!fs.existsSync(backupPath)) {
        fs.mkdirSync(backupPath, { recursive: true });
    }
    
    console.log(`[BACKUP] 📁 Backup path: ${backupPath}`);
    
    let keysBackedUp = 0;
    let totalKeys = BACKUP_KEYS.length;
    
    for (const key of BACKUP_KEYS) {
        try {
            console.log(`[BACKUP] 📦 Respaldando: ${key}...`);
            
            const data = await redis.hgetall(key);
            
            if (data) {
                const safeKey = key.replace(/:/g, '_');
                const filePath = `${backupPath}/${safeKey}.json`;
                fs.writeFileSync(filePath, JSON.stringify(data, null, 2));
                console.log(`[BACKUP]   ✅ ${Object.keys(data).length} entradas`);
            } else {
                // Try as string key
                const stringData = await redis.get(key);
                if (stringData) {
                    const safeKey = key.replace(/:/g, '_');
                    const filePath = `${backupPath}/${safeKey}.json`;
                    fs.writeFileSync(filePath, stringData);
                    console.log(`[BACKUP]   ✅ (string)`);
                } else {
                    console.log(`[BACKUP]   ⚠️ Vacío`);
                }
            }
            
            keysBackedUp++;
            
        } catch (e) {
            console.log(`[BACKUP]   ❌ Error: ${e.message}`);
        }
    }
    
    // Backup ML models
    const mlDir = `${BASE_DIR}/data/ml`;
    if (fs.existsSync(mlDir)) {
        console.log(`\n[BACKUP] 🤖 Respaldando modelos ML...`);
        
        const mlBackupPath = `${backupPath}/ml`;
        fs.mkdirSync(mlBackupPath, { recursive: true });
        
        const mlFiles = fs.readdirSync(mlDir);
        for (const file of mlFiles) {
            const src = path.join(mlDir, file);
            const dst = path.join(mlBackupPath, file);
            fs.copyFileSync(src, dst);
            console.log(`[BACKUP]   ✅ ${file}`);
        }
    }
    
    // Create archive
    console.log(`\n[BACKUP] 📦 Creando archivo tar.gz...`);
    
    const archiveName = `foresight_backup_${timestamp}.tar.gz`;
    const archivePath = `${BACKUP_DIR}/${archiveName}`;
    
    // Using tar command
    const { execSync } = require('child_process');
    try {
        execSync(`cd ${BACKUP_DIR} && tar -czf ${archiveName} ${timestamp}`, { stdio: 'ignore' });
        console.log(`[BACKUP] ✅ Archivo creado: ${archiveName}`);
        
        // Get size
        const stats = fs.statSync(archivePath);
        const sizeMB = (stats.size / 1024 / 1024).toFixed(2);
        console.log(`[BACKUP] 📊 Tamaño: ${sizeMB} MB`);
        
    } catch (e) {
        console.log(`[BACKUP] ⚠️ tar error (continuando): ${e.message}`);
    }
    
    console.log('\n[BACKUP] ═══════════════════════════════════════════');
    console.log(`[BACKUP] ✅ BACKUP COMPLETADO`);
    console.log(`[BACKUP] 📁 Ubicación: ${backupPath}`);
    console.log('[BACKUP] ═══════════════════════════════════════════\n');
    
    return { keysBackedUp, totalKeys, backupPath };
}

async function main() {
    try {
        await createBackup();
    } catch (e) {
        console.error('[BACKUP] ❌ Error:', e.message);
    }
    
    await redis.quit();
    process.exit(0);
}

// Run (PM2 compatible — always call main)
main();