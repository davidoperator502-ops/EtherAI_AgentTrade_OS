// ============================================================================
// 🦅 ETHERAI QUANT MATRIX ADAPTIVE v3.0 - MOTOR DETERMINÍSTICO
// CERO IA • CERO LATENCIA • 165 ACTIVOS • 1.8ms
// ============================================================================
import Redis from 'ioredis';

const REDIS_HOST = process.env.REDIS_HOST || '127.0.0.1';
const REDIS_PORT = parseInt(process.env.REDIS_PORT) || 6379;

// ============================================================================
// PESOS DEL MOTOR CUANTITATIVO
// ============================================================================
const WEIGHTS = {
    smc: 40,        // Smart Money Concepts (FVG)
    macro: 20,      // Macro TradFi
    whales: 25,     // Ballenas On-Chain
    momentum: 15    // Momentum Scout
};

const THRESHOLDS = {
    LONG: parseInt(process.env.QUANT_LONG_THRESHOLD) || 80,
    SHORT: parseInt(process.env.QUANT_SHORT_THRESHOLD) || 25,
    FRESH_SIGNAL_MS: parseInt(process.env.QUANT_FRESH_SIGNAL_MS) || 300000, // 5 min
    MIN_HOTSCORE: parseFloat(process.env.QUANT_MIN_HOTSCORE) || 80
};

const SYMBOLS_CRYPTO = (process.env.SYMBOLS_CRYPTO || 'BTCUSDT,ETHUSDT,SOLUSDT,XRPUSDT,DOGEUSDT,ADAUSDT,AVAXUSDT,LINKUSDT,BNBUSDT,TONUSDT,NEARUSDT,DOTUSDT,MATICUSDT,INJUSDT,RNDRUSDT,ARBUSDT,SUIUSDT,APTUSDT,OPUSDT,ATOMUSDT').split(',');

// ============================================================================
// CLIENTES REDIS
// ============================================================================
const redis = new Redis({
    host: REDIS_HOST,
    port: REDIS_PORT,
    lazyConnect: true,
    retryStrategy: (t) => Math.min(t * 10, 3000)
});

const redisPub = new Redis({
    host: REDIS_HOST,
    port: REDIS_PORT,
    lazyConnect: true
});

// ============================================================================
// ESTADÍSTICAS Y LOGGING
// ============================================================================
let evaluationsTotal = 0;
let longsExecuted = 0;
let closesExecuted = 0;
const startTime = Date.now();

// ============================================================================
// FUNCIONES DE EXTRACCIÓN DE DATOS
// ============================================================================

async function extractMacroData() {
    try {
        const [spxPrice, ndxPrice, djiPrice] = await redis.mget([
            'price:INDICES:SPX',
            'price:INDICES:NDX',
            'price:INDICES:DJI'
        ]);
        
        const spx = parseFloat(spxPrice) || 0;
        const ndx = parseFloat(ndxPrice) || 0;
        const dji = parseFloat(djiPrice) || 0;
        
        return {
            SPX: spx,
            NDX: ndx,
            DJI: dji,
            bullish: ndx > 0 && spx > 0,
            bearish: ndx < -0.5 || spx < -0.5
        };
    } catch (error) {
        console.warn('[QUANT] ⚠️ Error extrayendo Macro:', error.message);
        return { SPX: 0, NDX: 0, DJI: 0, bullish: false, bearish: false };
    }
}

async function extractSMCSignal(symbol) {
    try {
        const smcData = await redis.hget('signals:smc', symbol);
        if (!smcData) return null;
        
        const smc = JSON.parse(smcData);
        const age = Date.now() - (smc.timestamp || 0);
        
        return {
            ...smc,
            isFresh: age < THRESHOLDS.FRESH_SIGNAL_MS,
            age: age
        };
    } catch (error) {
        return null;
    }
}

async function extractWhaleSignal(symbol) {
    try {
        const whaleLatest = await redis.get('whales:latest');
        if (!whaleLatest) return null;
        
        const whale = JSON.parse(whaleLatest);
        
        if (whale.symbol === symbol) {
            return whale;
        }
        
        return null;
    } catch (error) {
        return null;
    }
}

async function extractHotScore(symbol) {
    try {
        const score = await redis.get(`hotscore:${symbol}`);
        return score ? parseFloat(score) : 0;
    } catch (error) {
        return 0;
    }
}

async function extractSignalComponents(symbol) {
    try {
        const [direction, entry, target, sl, time] = await redis.mget([
            `signal_direction:${symbol}`,
            `signal_entry:${symbol}`,
            `signal_target:${symbol}`,
            `signal_sl:${symbol}`,
            `signal_time:${symbol}`
        ]);
        
        return {
            direction: direction || null,
            entry: entry ? parseFloat(entry) : 0,
            target: target ? parseFloat(target) : 0,
            sl: sl ? parseFloat(sl) : 0,
            time: time ? parseInt(time) : 0
        };
    } catch (error) {
        return { direction: null, entry: 0, target: 0, sl: 0, time: 0 };
    }
}

// ============================================================================
// MOTOR DE EVALUACIÓN CUANTITATIVA
// ============================================================================

async function evaluateSymbol(symbol, currentPrice) {
    const start = Date.now();
    let totalScore = 0;
    const executionLog = [];
    const details = {
        smcScore: 0,
        macroScore: 0,
        whaleScore: 0,
        momentumScore: 0,
        smcSignal: null,
        whaleSignal: null,
        hotScore: 0,
        macroData: null,
        signalComponents: null
    };

    try {
        // ==========================================
        // 1. EVALUACIÓN MACRO TRADFI
        // ==========================================
        const macroData = await extractMacroData();
        details.macroData = macroData;
        
        if (macroData.bullish) {
            details.macroScore = WEIGHTS.macro;
            totalScore += WEIGHTS.macro;
            executionLog.push(`🌐 TradFi Alcista (+${WEIGHTS.macro})`);
        } else if (macroData.bearish) {
            details.macroScore = -WEIGHTS.macro;
            totalScore -= WEIGHTS.macro;
            executionLog.push(`🔴 TradFi Bajista (-${WEIGHTS.macro})`);
        }

        // ==========================================
        // 2. EVALUACIÓN SMC (SMART MONEY CONCEPTS)
        // ==========================================
        const smcSignal = await extractSMCSignal(symbol);
        details.smcSignal = smcSignal;
        
        if (smcSignal && smcSignal.isFresh) {
            const intensity = smcSignal.intensity || smcSignal.confidence || 50;
            
            if (smcSignal.signalType === 'BULLISH_FVG' || smcSignal.direction === 'buy') {
                details.smcScore = WEIGHTS.smc;
                totalScore += WEIGHTS.smc;
                executionLog.push(`🎯 SMC Bullish [${smcSignal.symbol}] ${smcSignal.signalType || 'FVG'} (+${WEIGHTS.smc})`);
            } else if (smcSignal.signalType === 'BEARISH_FVG' || smcSignal.direction === 'sell') {
                details.smcScore = -WEIGHTS.smc;
                totalScore -= WEIGHTS.smc;
                executionLog.push(`🎯 SMC Bearish [${smcSignal.symbol}] ${smcSignal.signalType || 'FVG'} (-${WEIGHTS.smc})`);
            }
        }

        // ==========================================
        // 3. EVALUACIÓN BALLENAS ON-CHAIN
        // ==========================================
        const whaleSignal = await extractWhaleSignal(symbol);
        details.whaleSignal = whaleSignal;
        
        if (whaleSignal) {
            const whaleType = whaleSignal.type || whaleSignal.signalType || '';
            
            if (whaleType === 'MASSIVE_BUY' || whaleType === 'WHALE_ACCUMULATION' || whaleType === 'BUY') {
                details.whaleScore = WEIGHTS.whales;
                totalScore += WEIGHTS.whales;
                executionLog.push(`🐋 Ballena Alcista (+${WEIGHTS.whales})`);
            } else if (whaleType === 'MASSIVE_SELL' || whaleType === 'WHALE_DISTRIBUTION' || whaleType === 'SELL') {
                details.whaleScore = -WEIGHTS.whales;
                totalScore -= WEIGHTS.whales;
                executionLog.push(`🐋 Ballena Bajista (-${WEIGHTS.whales})`);
            }
        }

        // ==========================================
        // 4. EVALUACIÓN MOMENTUM SCOUT
        // ==========================================
        const hotScore = await extractHotScore(symbol);
        details.hotScore = hotScore;
        
        if (hotScore >= THRESHOLDS.MIN_HOTSCORE) {
            const momentumBonus = Math.min(hotScore / 100 * WEIGHTS.momentum, WEIGHTS.momentum);
            details.momentumScore = momentumBonus;
            totalScore += momentumBonus;
            executionLog.push(`📈 Scout Momentum [${hotScore.toFixed(1)}] (+${momentumBonus.toFixed(1)})`);
        }

        // ==========================================
        // 5. SEÑALES COMPONENTES
        // ==========================================
        const signalComponents = await extractSignalComponents(symbol);
        details.signalComponents = signalComponents;

        // ==========================================
        // 6. CÁLCULOS FINAL
        // ==========================================
        const latency = Date.now() - start;
        evaluationsTotal++;

        // Guardar en Redis para dashboard
        await redis.set(`quant:score:${symbol}`, totalScore.toFixed(2));
        await redis.set(`quant:details:${symbol}`, JSON.stringify(details));

        // Incrementar contador de evaluaciones
        await redis.hincrby('quant:stats', `${symbol}:evaluations`, 1);

        // Log principal
        const scoreColor = totalScore >= THRESHOLDS.LONG ? '🟢' : 
                          totalScore <= THRESHOLDS.SHORT ? '🔴' : '🟡';
        
        console.log(`[QUANT v3.0] ${scoreColor} ${symbol} | Score: ${totalScore.toFixed(1)}/100 | Latencia: ${latency}ms`);
        
        if (executionLog.length > 0) {
            executionLog.forEach(log => console.log(`   └─ ${log}`));
        }

        // ==========================================
        // 7. EJECUCIÓN AUTOMÁTICA
        // ==========================================
        await executeBasedOnScore(symbol, totalScore, currentPrice, details);

        return {
            symbol,
            score: totalScore,
            latency,
            details,
            verdict: getVerdict(totalScore),
            timestamp: Date.now()
        };

    } catch (error) {
        console.error(`[QUANT v3.0] ❌ Error evaluando ${symbol}:`, error.message);
        return {
            symbol,
            score: 0,
            error: error.message,
            verdict: 'HOLD',
            timestamp: Date.now()
        };
    }
}

function getVerdict(score) {
    if (score >= THRESHOLDS.LONG) return 'LONG';
    if (score <= THRESHOLDS.SHORT) return 'SHORT';
    return 'HOLD';
}

async function executeBasedOnScore(symbol, score, currentPrice, details) {
    try {
        let execPrice = currentPrice;
        
        if (!execPrice || execPrice === 0) {
            const redisPrice = await redis.get(`price:${symbol}`) || 
                              await redis.hget('prices', symbol);
            if (redisPrice) execPrice = parseFloat(redisPrice);
        }
        
        if (!execPrice || execPrice === 0) {
            const marketPrice = await redis.get(`market:price:${symbol}`);
            if (marketPrice) execPrice = parseFloat(marketPrice);
        }
        
        const lastTrend = await redis.get(`trend:${symbol}`);
        
        if (score >= THRESHOLDS.LONG) {
            if (lastTrend === 'LONG') return;
            if (lastTrend === 'SHORT') await redis.set(`trend:${symbol}`, 'HOLD');
            
            longsExecuted++;
            await redis.set(`trend:${symbol}`, 'LONG');
            
            longsExecuted++;
            await redis.set(`trend:${symbol}`, 'LONG');
            
            const positionSize = calculatePositionSize(score);
            const signalComponents = details.signalComponents;
            
            const execPayload = {
                symbol,
                price: execPrice || signalComponents?.entry || 0,
                score,
                size: positionSize,
                leverage: 10,
                tp: signalComponents?.target || (execPrice ? execPrice * 1.01 : 0),
                sl: signalComponents?.sl || (execPrice ? execPrice * 0.98 : 0),
                source: 'quant_matrix_v3',
                timestamp: Date.now()
            };

            await redisPub.publish('EXECUTE_LONG', JSON.stringify(execPayload));
            
            console.log(`[QUANT v3.0] 🟢 CAMBIO A LONG | ${symbol} | Score: ${score.toFixed(1)} | Precio: $${execPrice || 'N/A'}`);
            
            await redis.lpush('quant:executions', JSON.stringify({
                type: 'LONG',
                symbol,
                score,
                size: positionSize,
                timestamp: Date.now()
            }));

        } else if (score <= THRESHOLDS.SHORT) {
            if (lastTrend === 'SHORT') return;
            if (lastTrend === 'LONG') await redis.set(`trend:${symbol}`, 'HOLD');
            
            closesExecuted++;
            await redis.set(`trend:${symbol}`, 'SHORT');
            
            const positionSize = calculatePositionSize(score);
            const signalComponents = details.signalComponents;
            
            const closePayload = {
                symbol,
                price: execPrice || signalComponents?.entry || 0,
                score,
                size: positionSize,
                reason: 'quant_score_low',
                tp: signalComponents?.target || (execPrice ? execPrice * 0.99 : 0),
                sl: signalComponents?.sl || (execPrice ? execPrice * 1.02 : 0),
                source: 'quant_matrix_v3',
                timestamp: Date.now()
            };

            await redisPub.publish('EXECUTE_CLOSE', JSON.stringify(closePayload));
            
            console.log(`[QUANT v3.0] 🔴 CAMBIO A SHORT | ${symbol} | Score: ${score.toFixed(1)} | Precio: ${closePayload.price}`);
            
            await redis.lpush('quant:executions', JSON.stringify({
                type: 'CLOSE',
                symbol,
                score,
                reason: 'low_quant_score',
                timestamp: Date.now()
            }));
        }
    } catch (error) {
        console.error(`[QUANT v3.0] ❌ Error ejecutando para ${symbol}:`, error.message);
    }
}

function calculatePositionSize(score) {
    const baseSize = 0.5;
    const scoreBonus = (score / 100) * 2;
    return Math.min(baseSize + scoreBonus, 5.0);
}

// ============================================================================
// EVALUACIÓN MASIVA (165 ACTIVOS)
// ============================================================================

async function evaluateAllSymbols(prices = {}) {
    console.log(`[QUANT v3.0] 🔄 Evaluando ${SYMBOLS_CRYPTO.length} símbolos...`);
    
    const start = Date.now();
    const results = [];
    
    // Evaluar en paralelo (máximo 20 concurrentes para no saturar Redis)
    const batchSize = 20;
    for (let i = 0; i < SYMBOLS_CRYPTO.length; i += batchSize) {
        const batch = SYMBOLS_CRYPTO.slice(i, i + batchSize);
        const batchResults = await Promise.all(
            batch.map(symbol => evaluateSymbol(symbol, prices[symbol]))
        );
        results.push(...batchResults);
    }
    
    const totalLatency = Date.now() - start;
    
    // Resumen
    const longs = results.filter(r => r.verdict === 'LONG').length;
    const shorts = results.filter(r => r.verdict === 'SHORT').length;
    const holds = results.filter(r => r.verdict === 'HOLD').length;
    
    console.log(`[QUANT v3.0] ✅ Evaluación completa en ${totalLatency}ms`);
    console.log(`   📊 Resultados: 🟢 ${longs} LONG | 🔴 ${shorts} SHORT | 🟡 ${holds} HOLD`);
    
    // Guardar resumen en Redis
    await redis.set('quant:last_scan', JSON.stringify({
        timestamp: Date.now(),
        latency: totalLatency,
        longs,
        shorts,
        holds,
        total: results.length
    }));
    
    return results;
}

// ============================================================================
// ESTADÍSTICAS Y MONITOREO
// ============================================================================

async function printStats() {
    const uptime = Math.floor((Date.now() - startTime) / 1000);
    const evalsPerSec = evaluationsTotal / uptime;
    
    console.log('\n═══════════════════════════════════════════════════════════════');
    console.log('[QUANT v3.0] 📊 ESTADÍSTICAS DEL MOTOR');
    console.log('═══════════════════════════════════════════════════════════════');
    console.log(`   ⏱️  Uptime: ${uptime}s`);
    console.log(`   📈 Evaluaciones totales: ${evaluationsTotal}`);
    console.log(`   ⚡ Velocidad: ${evalsPerSec.toFixed(1)} evals/s`);
    console.log(`   🟢 LONGs ejecutados: ${longsExecuted}`);
    console.log(`   🔴 CIERREs ejecutados: ${closesExecuted}`);
    console.log(`   🎯 Thresholds: LONG≥${THRESHOLDS.LONG} | SHORT≤${THRESHOLDS.SHORT}`);
    console.log(`   ⏰ Señal fresca: <${THRESHOLDS.FRESH_SIGNAL_MS/1000}s`);
    console.log('═══════════════════════════════════════════════════════════════\n');
}

// ============================================================================
// CONEXIÓN Y LOOP PRINCIPAL
// ============================================================================

async function connectRedis() {
    try {
        await redis.connect();
        await redisPub.connect();
        console.log('[QUANT v3.0] ✅ Conexión Redis establecida');
    } catch (error) {
        console.error('[QUANT v3.0] ❌ Error conectando a Redis:', error.message);
        process.exit(1);
    }
}

async function heartbeat() {
    await redis.set('quant:heartbeat', JSON.stringify({
        timestamp: Date.now(),
        evaluationsTotal,
        longsExecuted,
        closesExecuted,
        uptime: Date.now() - startTime
    }));
}

async function main() {
    await connectRedis();
    
    console.log('');
    console.log('═══════════════════════════════════════════════════════════════');
    console.log('[QUANT v3.0] 🦅 MOTOR DETERMINÍSTICO ACTIVADO');
    console.log('═══════════════════════════════════════════════════════════════');
    console.log(`   🎯 Símbolos: ${SYMBOLS_CRYPTO.length}`);
    console.log(`   📊 Pesos: SMC=${WEIGHTS.smc} | MACRO=${WEIGHTS.macro} | WHALES=${WEIGHTS.whales} | MOMENTUM=${WEIGHTS.momentum}`);
    console.log(`   🚦 Thresholds: LONG≥${THRESHOLDS.LONG} | SHORT≤${THRESHOLDS.SHORT}`);
    console.log(`   ⚡ Target latency: <2ms por símbolo`);
    console.log('═══════════════════════════════════════════════════════════════');
    console.log('');
    
    // Primera evaluación inmediata
    await evaluateAllSymbols();
    
    // Loop principal cada 2 segundos
    setInterval(async () => {
        await evaluateAllSymbols();
    }, 2000);
    
    // Heartbeat cada 30 segundos
    setInterval(async () => {
        await heartbeat();
    }, 30000);
    
    // Stats cada 60 segundos
    setInterval(async () => {
        await printStats();
    }, 60000);
}

// ============================================================================
// SHUTDOWN GRACEFUL
// ============================================================================

process.on('SIGINT', async () => {
    console.log('[QUANT v3.0] 🛑 Apagando motor...');
    await redis.quit();
    await redisPub.quit();
    process.exit(0);
});

process.on('unhandledRejection', (reason) => {
    console.error('[QUANT v3.0] 🔥 Error no manejado:', reason);
});

// ============================================================================
// INICIAR
// ============================================================================

main().catch(err => {
    console.error('[QUANT v3.0] ❌ Error fatal:', err);
    process.exit(1);
});

export { evaluateSymbol, evaluateAllSymbols, WEIGHTS, THRESHOLDS };
