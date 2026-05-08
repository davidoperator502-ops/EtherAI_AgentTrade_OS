import Redis from 'ioredis';

async function runPolygraph() {
    const redis = new Redis({
        host: process.env.REDIS_HOST || '127.0.0.1',
        port: process.env.REDIS_PORT || 6379,
    });

    console.log("⚡ [QUANT-POLYGRAPH] INICIANDO AUDITORÍA DE INTELIGENCIA Y VELOCIDAD...\n");

    try {
        // =========================================================================
        // 1. AUDITORÍA DE INTELIGENCIA (Target Acquisition)
        // =========================================================================
        console.log("==========================================================");
        console.log(" 🧠 1. AUDITORÍA DE INTELIGENCIA (PHALANX & HOT SCORES)");
        console.log("==========================================================");
        
        let hotKeys = [];
        let cursor = '0';
        do {
            const [newCursor, keys] = await redis.scan(cursor, 'MATCH', 'hotscore:*', 'COUNT', 100);
            cursor = newCursor;
            hotKeys = hotKeys.concat(keys);
        } while (cursor !== '0');

        if (hotKeys.length === 0) {
            console.log("   ❌ No se encontraron activos en la mira del Scout.");
        } else {
            // Fetch scores
            const scoreValues = await redis.mget(...hotKeys);
            const hotTargets = [];
            for (let i = 0; i < hotKeys.length; i++) {
                if (scoreValues[i]) {
                    const symbol = hotKeys[i].replace('hotscore:', '');
                    hotTargets.push({ symbol, score: parseFloat(scoreValues[i]) });
                }
            }
            
            // Sort by highest score
            hotTargets.sort((a, b) => b.score - a.score);
            
            console.log("   🎯 TOP 5 ACTIVOS MÁS CALIENTES BAJO VIGILANCIA:");
            for (let i = 0; i < Math.min(5, hotTargets.length); i++) {
                const target = hotTargets[i];
                const atrKey = `atr:${target.symbol}`;
                const atrVal = await redis.get(atrKey);
                
                const emoji = i === 0 ? '🔥' : (i === 1 ? '⚡' : '🐺');
                console.log(`   ${i+1}. ${emoji} ${target.symbol.padEnd(15)} | Hot Score: ${target.score.toFixed(2)}${atrVal ? ` | ATR: ${atrVal}` : ''}`);
            }
            console.log(`   (Rastreando un total de ${hotTargets.length} activos en el radar)`);
        }
        
        // Tradfi Phalanx check
        const tradfiPhalanx = await redis.zrevrange('phalanx:tradfi', 0, 4, 'WITHSCORES');
        if (tradfiPhalanx && tradfiPhalanx.length > 0) {
            console.log("\n   🌍 TOP 5 ACTIVOS TRADFI (FOREX/INDICES) EN LA MIRA:");
            for (let i = 0; i < tradfiPhalanx.length; i += 2) {
                console.log(`   ${(i/2)+1}. 🏦 ${tradfiPhalanx[i].padEnd(15)} | Score: ${parseFloat(tradfiPhalanx[i+1]).toFixed(2)}`);
            }
        }

        console.log("\n");

        // =========================================================================
        // 2. AUDITORÍA DEL EMBUDO DE DISPARO (Execution Funnel)
        // =========================================================================
        console.log("==========================================================");
        console.log(" 🚰 2. AUDITORÍA DEL EMBUDO DE DISPARO (FILTROS DE RIESGO)");
        console.log("==========================================================");
        
        // Contadores de rechazo (métricas)
        const feeIntelVeto = parseInt(await redis.get('metrics:fee_intel_veto_count')) || 0;
        const feeTrapRej = parseInt(await redis.get('metrics:fee_trap_rejected')) || 0;
        const confluenceVeto = parseInt(await redis.get('metrics:confluence_veto_count')) || 0;
        const sectorRej = parseInt(await redis.get('metrics:barrier_sector_rejected')) || 0;
        const atrRej = parseInt(await redis.get('metrics:barrier_atr_rejected')) || 0;
        const oracleVeto = parseInt(await redis.get('metrics:oracle_veto_count')) || 0;
        
        const totalRejections = feeIntelVeto + feeTrapRej + confluenceVeto + sectorRej + atrRej + oracleVeto;
        
        console.log(`   🛡️ Total de señales bloqueadas por el Risk Manager: ${totalRejections}`);
        if (totalRejections > 0) {
            console.log("   Desglose del escudo:");
            if (oracleVeto > 0) console.log(`      - Veto del Oráculo (Groq/Sentido Araña) : ${oracleVeto}`);
            if (feeTrapRej > 0) console.log(`      - Trampa de Comisiones (Hyperliquid)    : ${feeTrapRej}`);
            if (feeIntelVeto > 0) console.log(`      - Veto Inteligente de Comisiones        : ${feeIntelVeto}`);
            if (confluenceVeto > 0) console.log(`      - Falta de Confluencia (Indicadores)    : ${confluenceVeto}`);
            if (sectorRej > 0) console.log(`      - Sobrecarga de Sector (Correlación)    : ${sectorRej}`);
            if (atrRej > 0) console.log(`      - Filtro ATR (Baja Volatilidad)         : ${atrRej}`);
        } else {
             console.log("   (Aún no hay métricas de rechazo registradas en esta sesión)");
        }
        
        // Count total executed trades from resolved_trades
        let execCount = 0;
        try {
            execCount = await redis.llen('journal:live:resolved_trades') || 0;
        } catch(e) {}
        
        console.log(`   🔫 Total de Disparos Reales (Hyperliquid L1)       : ${execCount}`);

        if (totalRejections > 0 && execCount > 0) {
            const passRate = (execCount / (totalRejections + execCount)) * 100;
            console.log(`   🔬 Strictness Rate (Tasa de Bloqueo)               : ${(100 - passRate).toFixed(2)}% de señales son rechazadas.`);
        }
        
        console.log("\n");

        // =========================================================================
        // 3. AUDITORÍA DE LATENCIA (Tick-to-Trade Speed)
        // =========================================================================
        console.log("==========================================================");
        console.log(" ⏱️  3. AUDITORÍA DE LATENCIA ESTRUCTURAL (SPEED TEST)");
        console.log("==========================================================");
        
        const tradesList = await redis.lrange('journal:live:resolved_trades', 0, 9);
        let latencies = [];
        
        for (const val of tradesList) {
            if (val) {
                try {
                    const trade = JSON.parse(val);
                    // Para calcular latencia, necesitamos ver si tenemos timestamps de señal y de ejecución.
                    // Generalmente openedAt indica cuando se ejecutó en la cadena.
                    // Y tenemos un signal_time que podemos sacar de redis pero es en vivo.
                    // Si no tenemos timestamp milimétrico de la señal guardado en el trade,
                    // mediremos la velocidad de retención (holding time) o buscaremos latencia estructural.
                    
                    if (trade.latencyMs) {
                        latencies.push(trade.latencyMs);
                    }
                } catch(e) {}
            }
        }
        
        if (latencies.length > 0) {
            const avgLatency = latencies.reduce((a, b) => a + b, 0) / latencies.length;
            console.log(`   ⚡ Latencia promedio de ejecución (Tick-to-Trade) : ${avgLatency.toFixed(2)} ms`);
            console.log(`   ⚡ Latencia mínima registrada                     : ${Math.min(...latencies)} ms`);
            console.log(`   ⚡ Latencia máxima (picos)                        : ${Math.max(...latencies)} ms`);
        } else {
            console.log("   ⚠️ No hay datos milimétricos de latencia inyectados en los últimos trades.");
            console.log("   (El sistema es rápido, pero la sonda de telemetría de latencia no está guardando 'latencyMs' en journal:live).");
        }

        console.log("==========================================================\n");
        console.log("💡 Veredicto: El polígrafo está completo. EtherAgent está respirando la cinta.");

    } catch (e) {
        console.error("❌ Error conectando al cerebro de EtherAgent:", e.message);
    } finally {
        redis.disconnect();
    }
}

runPolygraph();
