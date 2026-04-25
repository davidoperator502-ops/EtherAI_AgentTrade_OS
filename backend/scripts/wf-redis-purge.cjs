/**
 * ETHERAI FORESIGHT - REDIS PURGE TOOL v2
 * =========================================
 * Rol: Lead Quant Database Administrator
 * Misión: Purga total de datos de predicción contaminados.
 *         Preserva: smc:* (datos de mercado en vivo), genetics:*, configs
 */

const Redis = require('ioredis');

const COLORS = {
    reset: "\x1b[0m",
    bright: "\x1b[1m",
    red: "\x1b[31m",
    green: "\x1b[32m",
    yellow: "\x1b[33m",
    cyan: "\x1b[36m",
    white: "\x1b[37m",
    bgRed: "\x1b[41m"
};

async function purgeRedis() {
    console.log(`\n${COLORS.bgRed}${COLORS.white}${COLORS.bright} 🔥 INICIANDO PURGA CUÁNTICA v2 🔥 ${COLORS.reset}\n`);

    const redis = new Redis({
        host: process.env.REDIS_HOST || '127.0.0.1',
        port: parseInt(process.env.REDIS_PORT) || 6379,
        maxRetriesPerRequest: 3
    });

    let totalDeleted = 0;

    try {
        // 1. ELIMINAR LLAVES DIRECTAS DE FORESIGHT
        const directKeys = [
            'foresight:predictions:pending',
            'foresight:predictions:resolved',
            'foresight:snapshots'
        ];

        for (const key of directKeys) {
            const exists = await redis.exists(key);
            if (exists) {
                await redis.del(key);
                totalDeleted++;
                console.log(`  ${COLORS.green}✅${COLORS.reset} Eliminada: ${COLORS.cyan}${key}${COLORS.reset}`);
            }
        }

        // 2. ELIMINAR RESOLVED BATCHES (wildcard pattern)
        const resolvedKeys = await redis.keys('foresight:predictions:resolved:*');
        if (resolvedKeys.length > 0) {
            await redis.del(...resolvedKeys);
            totalDeleted += resolvedKeys.length;
            console.log(`  ${COLORS.green}✅${COLORS.reset} ${resolvedKeys.length} resolved batches eliminados`);
        }

        // 3. ELIMINAR SNAPSHOT BATCHES (wf_*)
        const snapshotKeys = await redis.keys('wf_*');
        if (snapshotKeys.length > 0) {
            await redis.del(...snapshotKeys);
            totalDeleted += snapshotKeys.length;
            console.log(`  ${COLORS.green}✅${COLORS.reset} ${snapshotKeys.length} snapshot batches eliminados`);
        }

        // 4. RESETEAR MÉTRICAS A CERO (pizarra limpia)
        await redis.set('foresight:global:stats', JSON.stringify({
            totalEvaluated: 0,
            totalCorrect: 0,
            totalPnl: 0,
            avgRmse: 0
        }));
        console.log(`  ${COLORS.green}✅${COLORS.reset} Reseteada: ${COLORS.cyan}foresight:global:stats${COLORS.reset}`);

        await redis.set('foresight:stats', JSON.stringify({
            totalJudged: 0,
            totalCorrect: 0,
            totalPnl: 0,
            totalRmse: 0,
            lastJudgedAt: null,
            reasonStats: {}
        }));
        console.log(`  ${COLORS.green}✅${COLORS.reset} Reseteada: ${COLORS.cyan}foresight:stats${COLORS.reset} (con reasonStats vacío)`);

        // 5. LIMPIEZA DE CACHÉ ATR (forzar recalculación)
        const atrKeys = await redis.keys('atr:*');
        if (atrKeys.length > 0) {
            await redis.del(...atrKeys);
            totalDeleted += atrKeys.length;
            console.log(`  ${COLORS.green}✅${COLORS.reset} Cache ATR purgada (${atrKeys.length} activos)`);
        }

        // 6. PRESERVAR smc:* (datos del Oráculo en vivo)
        const smcKeys = await redis.keys('smc:*');
        console.log(`  ${COLORS.cyan}🛡️${COLORS.reset}  ${smcKeys.length} claves smc:* PRESERVADAS (datos de mercado en vivo)`);

        // Summary
        console.log(`\n${COLORS.bright}${COLORS.green}╔══════════════════════════════════════════════════════════╗${COLORS.reset}`);
        console.log(`${COLORS.bright}${COLORS.green}║  ✅ PURGA COMPLETA - PIZARRÓN EN BLANCO ACTIVADO         ║${COLORS.reset}`);
        console.log(`${COLORS.bright}${COLORS.green}╚══════════════════════════════════════════════════════════╝${COLORS.reset}\n`);
        console.log(`  ${COLORS.cyan}[INFO]${COLORS.reset} ${totalDeleted} claves eliminadas en total`);
        console.log(`  ${COLORS.cyan}[INFO]${COLORS.reset} Dashboard ahora: TRADES 0 | WIN RATE 0% | PNL $0.00`);
        console.log(`  ${COLORS.cyan}[INFO]${COLORS.reset} SMC market data (OBs, FVGs, Sweeps) intacta.`);
        console.log(`  ${COLORS.cyan}[INFO]${COLORS.reset} WF-Judge construirá reasonStats desde cero.\n`);

    } catch (err) {
        console.error(`\n${COLORS.red}❌ ERROR CRÍTICO DURANTE LA PURGA:${COLORS.reset}`, err.message);
    } finally {
        await redis.quit();
        process.exit(0);
    }
}

purgeRedis();
