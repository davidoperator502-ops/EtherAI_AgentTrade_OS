/**
 * 🕵️‍♂️ ETHERAI OMEGA — MATRIX AUDIT REPORT (v1.2)
 * 🚀 Purpose: Deep forensic scan of Frankfurt Infrastructure (158.180.47.254)
 * 🛠️ Execution: node backend/scripts/audit-matrix-omega.cjs
 */

const Redis = require('ioredis');
const { execSync } = require('child_process');

const C = {
    reset: "\x1b[0m",
    bright: "\x1b[1m",
    cyan: "\x1b[36m",
    green: "\x1b[32m",
    yellow: "\x1b[33m",
    red: "\x1b[31m",
    magenta: "\x1b[35m",
    white: "\x1b[37m",
    bgBlue: "\x1b[44m",
    bgRed: "\x1b[41m",
    zinc: "\x1b[38;5;240m"
};

const redis = new Redis({
    host: process.env.REDIS_HOST || '127.0.0.1',
    port: process.env.REDIS_PORT || 6379,
    retryStrategy: (times) => Math.min(times * 50, 2000)
});

async function runAudit() {
    console.log("\n" + C.bgBlue + C.white + C.bright + "  ETHERAI OMEGA — SYSTEM PANOPTICON AUDIT v1.2  " + C.reset);
    console.log(C.zinc + "Frankfurt Node: 158.180.47.254 | Timestamp: " + new Date().toISOString() + C.reset + "\n");

    try {
        console.log(C.cyan + C.bright + "[1] PULSO DE INFRAESTRUCTURA (PM2)" + C.reset);
        let pm2Data = [];
        try {
            pm2Data = JSON.parse(execSync('pm2 jlist').toString());
        } catch (e) {
            console.log(C.red + "⚠️ Error ejecutando pm2 jlist.");
        }
        
        const targetProcs = ['EtherAI-SmartLiveFire', 'EtherAI-Executor-LIVE', 'EtherAI-RiskManager', 'EtherAI-Analyst', 'EtherAI-Backend'];
        console.log(C.zinc + "┌──────────────────────────┬──────────┬──────────┬──────────┐" + C.reset);
        targetProcs.forEach(name => {
            const proc = pm2Data.find(p => p.name === name);
            if (proc) {
                const status = proc.pm2_env.status === 'online' ? C.green + "ONLINE" + C.reset : C.red + proc.pm2_env.status.toUpperCase() + C.reset;
                const mem = Math.round(proc.monit.memory / 1024 / 1024) + 'MB';
                const restarts = proc.pm2_env.restart_time;
                console.log(C.zinc + "│" + C.reset + " " + name.padEnd(24) + " " + C.zinc + "│" + C.reset + " " + status.padEnd(17) + " " + C.zinc + "│" + C.reset + " " + mem.padStart(8) + " " + C.zinc + "│" + C.reset + " " + restarts.toString().padStart(8) + " " + C.zinc + "│" + C.reset);
            }
        });
        console.log(C.zinc + "└──────────────────────────┴──────────┴──────────┴──────────┘" + C.reset);

        console.log("\n" + C.cyan + C.bright + "[2] HEARTBEATS (Redis Pulse)" + C.reset);
        const hbKeys = await redis.keys('*heartbeat*');
        for (const key of hbKeys.sort()) {
            const val = await redis.get(key);
            const ts = parseInt(val);
            const age = isNaN(ts) ? "OK" : Math.round((Date.now() - ts) / 1000) + "s";
            const ttl = await redis.ttl(key);
            console.log(" ✅ " + C.white + key.padEnd(30) + C.reset + " | Age: " + age.padStart(4) + " | TTL: " + ttl.toString().padStart(4) + "s");
        }

        console.log("\n" + C.cyan + C.bright + "[3] BÓVEDA Y EXPOSICIÓN (Capital)" + C.reset);
        const balanceRaw = await redis.get('titanium:balance');
        let balance = parseFloat(balanceRaw) || 0;
        const openTrades = await redis.smembers('executor:live:open_trades');
        let totalExposure = 0;
        for (const tStr of openTrades) {
            try {
                const t = JSON.parse(tStr);
                const detail = await redis.get('executor:live:order:' + t.tradeId);
                if (detail) totalExposure += (JSON.parse(detail).positionSizeUSD || 0);
            } catch(e) {}
        }
        const pending = await redis.lrange('livefire:pending_trades', 0, -1);
        pending.forEach(t => { try { totalExposure += (JSON.parse(t).positionSizeUSD || 0); } catch(e) {} });

        console.log(" 💰 Balance Titanium: " + (isNaN(parseFloat(balanceRaw)) ? C.red + 'CORRUPT (NaN)' : C.green + '$' + balance.toFixed(2)) + C.reset);
        console.log(" 🔥 Capital Expuesto: " + C.yellow + "$" + totalExposure.toFixed(2) + C.reset);

        console.log("\n" + C.cyan + C.bright + "[4] CEREBRO MACRO" + C.reset);
        console.log(" 🌐 Regimen BTC: " + (await redis.get('macro:regime:btc') || 'UNKNOWN'));

        console.log("\n" + C.magenta + C.bright + "[5] RECOMENDACIONES TÁCTICAS" + C.reset);
        if (isNaN(parseFloat(balanceRaw))) console.log(" • " + C.bgRed + "CRÍTICO: Balance NaN en Redis." + C.reset);
        if (totalExposure > balance * 0.5) console.log(" • " + C.yellow + "WARNING: Alta exposición." + C.reset);
        else console.log(" • " + C.green + "Sistemas nominales." + C.reset);

        console.log("\n" + C.bgBlue + C.white + "  AUDIT COMPLETED  " + C.reset + "\n");
    } catch (error) {
        console.error("Error:", error.message);
    } finally {
        await redis.quit();
        process.exit(0);
    }
}
runAudit();
