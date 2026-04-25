/**
 * ETHERAI FORESIGHT - BALANCE SYNC
 * ================================
 * Sincroniza el balance desde Binance a Redis.
 * 
 * EJECUCIÓN: node scripts/sync-balance.cjs
 */

const Redis = require('ioredis');
const https = require('https');
const crypto = require('crypto');

// ========================
// CONFIGURACIÓN
// ========================
const REDIS_HOST = process.env.REDIS_HOST || '127.0.0.1';
const REDIS_PORT = parseInt(process.env.REDIS_PORT) || 6379;

const redis = new Redis({
    host: REDIS_HOST,
    port: REDIS_PORT,
    maxRetriesPerRequest: 3,
    retryStrategy: (times) => Math.min(times * 100, 2000),
    enableReadyCheck: true
});

// Load .env
const fs = require('fs');
const path = require('path');
const envPath = path.join(__dirname, '../.env.local');
const ENV = {};
if (fs.existsSync(envPath)) {
    fs.readFileSync(envPath, 'utf8').split('\n').forEach(line => {
        const idx = line.indexOf('=');
        if (idx > 0 && !line.startsWith('#')) {
            ENV[line.substring(0, idx).trim()] = line.substring(idx + 1).trim();
        }
    });
}

const API_KEY = ENV.BINANCE_API_KEY || ENV.BINANCE_KEY;
const API_SECRET = ENV.BINANCE_API_SECRET || ENV.BINANCE_SECRET_KEY;

console.log('╔══════════════════════════════════════════════════════════════════════╗');
console.log('║                    💰 BALANCE SYNC                                 ║');
console.log('╚══════════════════════════════════════════════════════════════════════╝\n');

async function syncBalance() {
    const timestamp = Date.now();
    const recvWindow = 60000;
    
    // Generate signature
    const queryString = `timestamp=${timestamp}&recvWindow=${recvWindow}`;
    const signature = crypto
        .createHmac('sha256', API_SECRET)
        .update(queryString)
        .digest('hex');
    
    const url = `https://api.binance.com/api/v3/account?${queryString}&signature=${signature}`;
    
    console.log('🔄 Sincronizando balance de Binance...');
    
    return new Promise((resolve, reject) => {
        const req = https.get(url, {
            headers: {
                'X-MBX-APIKEY': API_KEY,
                'Content-Type': 'application/x-www-form-urlencoded'
            }
        }, (res) => {
            if (res.statusCode >= 400) {
                reject(new Error(`HTTP ${res.statusCode}`));
            }
            let data = '';
            res.on('data', chunk => data += chunk);
            res.on('end', async () => {
                try {
                    const account = JSON.parse(data);
                    
                    // Save to Redis
                    for (const bal of account.balances) {
                        if (parseFloat(bal.free) > 0 || parseFloat(bal.locked) > 0) {
                            await redis.set(
                                `binance:balance:${bal.asset}`,
                                JSON.stringify({ free: bal.free, locked: bal.locked }),
                                'EX', 300 // 5 min cache
                            );
                        }
                    }
                    
                    // Also save as JSON
                    await redis.set(
                        'binance:balance:USDT',
                        JSON.stringify({ free: account.balances.find(b => b.asset === 'USDT') }),
                        'EX', 300
                    );
                    
                    const usdtBal = account.balances.find(b => b.asset === 'USDT');
                    console.log(`✅ Balance sincronizado:`);
                    console.log(`   USDT libre: ${usdtBal.free}`);
                    console.log(`   USDT bloqueado: ${usdtBal.locked}`);
                    
                    resolve();
                } catch (e) {
                    reject(e);
                }
            });
        });
        
        req.on('error', reject);
        req.setTimeout(10000, () => { req.destroy(); reject(new Error('Timeout')); });
    });
}

async function main() {
    try {
        await syncBalance();
    } catch (e) {
        console.log(`❌ Error: ${e.message}`);
        console.log('📋 Verificar API keys en .env.local');
    }
    
    await redis.quit();
    process.exit(0);
}

if (require.main === module) {
    main();
}