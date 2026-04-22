/**
 * ETHERAI FORESIGHT - EVOLUTION LOOP
 * ====================================
 * Auto-ajusta la Genética basándose en resultados RMSE.
 * 
 * EJECUCIÓN: node scripts/wf-evolution.cjs
 * CRON: cada 4 horas
 */

const Redis = require('ioredis');

const REDIS_HOST = process.env.REDIS_HOST || '127.0.0.1';
const REDIS_PORT = parseInt(process.env.REDIS_PORT) || 6379;

const redis = new Redis({ host: REDIS_HOST, port: REDIS_PORT });

const EVOLUTION_CONFIG = {
    minSlMult: 1.0,
    maxSlMult: 3.0,
    minTpMult: 1.5,
    maxTpMult: 5.0,
    minRsi: 20,
    maxRsi: 50,
    evaluationWindow: 50,
    improvementThreshold: 0.05
};

async function evolveGenetics() {
    console.log('[EVOLUTION] 🧬 Iniciando ciclo de evolución...');
    
    const statsData = await redis.get('foresight:stats');
    if (!statsData) {
        console.log('[EVOLUTION] ⚠️ No hay estadísticas disponibles');
        return;
    }
    
    const stats = JSON.parse(statsData);
    
    if (stats.totalJudged < EVOLUTION_CONFIG.evaluationWindow) {
        console.log(`[EVOLUTION] ⏳ Necesitas ${EVOLUTION_CONFIG.evaluationWindow - stats.totalJudged} predicciones más`);
        return;
    }
    
    // Obtener genética actual
    const currentSl = parseFloat(await redis.get('cognitive:atr_multiplier_sl')) || 1.5;
    const currentTp = parseFloat(await redis.get('cognitive:atr_multiplier_tp')) || 3.0;
    const currentRsi = parseFloat(await redis.get('cognitive:rsi_trigger')) || 30;
    
    // Calcular métricas
    const accuracy = stats.totalCorrect / stats.totalJudged;
    const avgPnl = stats.totalPnl / stats.totalJudged;
    const avgRmse = stats.totalRmse / stats.totalJudged;
    
    console.log(`[EVOLUTION] 📊 Métricas actuales:`);
    console.log(`   Accuracy: ${(accuracy * 100).toFixed(1)}%`);
    console.log(`   PnL avg: $${avgPnl.toFixed(2)}`);
    console.log(`   RMSE avg: ${avgRmse.toFixed(4)}`);
    console.log(`   Genética: SL×${currentSl} | TP×${currentTp} | RSI:${currentRsi}`);
    
    // Lógica de evolución
    let newSl = currentSl;
    let newTp = currentTp;
    let newRsi = currentRsi;
    let changes = [];
    
    // Si accuracy es baja → hacer más conservador
    if (accuracy < 0.35) {
        newSl = Math.max(EVOLUTION_CONFIG.minSlMult, currentSl + 0.1);
        newRsi = Math.max(EVOLUTION_CONFIG.minRsi, currentRsi - 2);
        changes.push('accuracy_bajo');
    }
    
    // Si RMSE es alto → ajustar SL
    if (avgRmse > 50) {
        newSl = Math.max(EVOLUTION_CONFIG.minSlMult, currentSl - 0.1);
        changes.push('rmse_alto');
    }
    
    // Si PnL negativo → widen TP
    if (avgPnl < -5) {
        newTp = Math.min(EVOLUTION_CONFIG.maxTpMult, currentTp + 0.3);
        changes.push('pnl_negativo');
    }
    
    // Aplicar cambios si hay
    if (changes.length > 0) {
        console.log(`[EVOLUTION] 🔄 Aplicando cambios: ${changes.join(', ')}`);
        
        await redis.set('cognitive:atr_multiplier_sl', newSl.toFixed(2));
        await redis.set('cognitive:atr_multiplier_tp', newTp.toFixed(2));
        await redis.set('cognitive:rsi_trigger', Math.round(newRsi));
        
        // Log evolución
        await redis.lpush('foresight:evolution:log', JSON.stringify({
            timestamp: Date.now(),
            previous: { sl: currentSl, tp: currentTp, rsi: currentRsi },
            new: { sl: newSl, tp: newTp, rsi: newRsi },
            metrics: { accuracy, avgPnl, avgRmse },
            changes
        }));
        
        console.log(`[EVOLUTION] ✅ Genética actualizada:`);
        console.log(`   SL: ${currentSl} → ${newSl}`);
        console.log(`   TP: ${currentTp} → ${newTp}`);
        console.log(`   RSI: ${currentRsi} → ${newRsi}`);
    } else {
        console.log(`[EVOLUTION] ✅ Genética estable - sin cambios necesarios`);
    }
}

async function main() {
    await evolveGenetics();
    await redis.quit();
    process.exit(0);
}

// Run (PM2 compatible — always call main)
main();