/**
 * ETHERAI FORESIGHT - REDIS PURGE TOOL
 * ====================================
 * Rol: Lead Quant Database Administrator
 * Misión: Limpieza quirúrgica de datos legacy para el inicio de Fase 2 (SMC)
 */

const Redis = require('ioredis');

// Configuración de Colores ANSI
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
    console.log(`\n${COLORS.bgRed}${COLORS.white}${COLORS.bright} 🔥 INICIANDO PURGA CUÁNTICA 🔥 ${COLORS.reset}\n`);

    const redis = new Redis({
        host: '127.0.0.1',
        port: 6379,
        maxRetriesPerRequest: 1
    });

    try {
        // 1. ELIMINAR LLAVES DE OPERACIONES
        const keysToDelete = [
            'foresight:predictions:pending',
            'foresight:predictions:resolved',
            'foresight:snapshots'
        ];

        for (const key of keysToDelete) {
            const exists = await redis.exists(key);
            if (exists) {
                await redis.del(key);
                console.log(`  ${COLORS.green}✅${COLORS.reset} Llave eliminada: ${COLORS.cyan}${key}${COLORS.reset}`);
            } else {
                console.log(`  ${COLORS.yellow}⚪${COLORS.reset} Llave no encontrada (ya limpia): ${COLORS.cyan}${key}${COLORS.reset}`);
            }
        }

        // 2. RESETEAR MÉTRICAS GLOBALES
        const cleanStats = {
            totalEvaluated: 0,
            totalCorrect: 0,
            totalPnl: 0,
            avgRmse: 0
        };

        // Reseteamos tanto foresight:global:stats como foresight:stats (usada por el Juez)
        await redis.set('foresight:global:stats', JSON.stringify(cleanStats));
        console.log(`  ${COLORS.green}✅${COLORS.reset} Métricas reseteadas: ${COLORS.cyan}foresight:global:stats${COLORS.reset}`);
        
        await redis.set('foresight:stats', JSON.stringify({
            totalJudged: 0,
            totalCorrect: 0,
            totalPnl: 0,
            totalRmse: 0,
            lastJudgedAt: null
        }));
        console.log(`  ${COLORS.green}✅${COLORS.reset} Métricas reseteadas: ${COLORS.cyan}foresight:stats${COLORS.reset}`);

        // 3. LIMPIEZA DE CACHÉ ATR (Para forzar recalculación con SMC)
        const atrKeys = await redis.keys('atr:*');
        if (atrKeys.length > 0) {
            await redis.del(...atrKeys);
            console.log(`  ${COLORS.green}✅${COLORS.reset} Cache de ATR purgada (${atrKeys.length} activos)`);
        }

        console.log(`\n${COLORS.bright}${COLORS.green}Pizarrón en blanco. Sistema listo para cazar liquidez SMC.${COLORS.reset}\n`);

    } catch (err) {
        console.error(`\n${COLORS.red}❌ ERROR CRÍTICO DURANTE LA PURGA:${COLORS.reset}`, err.message);
    } finally {
        await redis.quit();
        process.exit(0);
    }
}

purgeRedis();
