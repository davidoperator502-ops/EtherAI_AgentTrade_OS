/**
 * Mutation Engine v8.2
 * Aplica pesos dinámicos desde Redis a Scout/RiskManager
 * 
 * Este módulo:
 * 1. Lee Cognitive Weights desde Redis
 * 2. Aplica threshold dinámicos al Scout
 * 3. Aplica SL/TP dinámicos al RiskManager
 * 4. Responde a cambios de régimen desde Oracle Eye
 * 5. Publica métricas para Prometheus
 */
import Redis from 'ioredis';
import { createRedisClient } from '../utils/redisClient.js';

const log = (msg, data = '') => 
    console.log(`[${new Date().toISOString()}] [MUTATION] ${msg}`, data || '');

// ========================
// CONFIGURATION
// ========================
const REDIS_HOST = process.env.REDIS_HOST || '127.0.0.1';
const REDIS_PORT = parseInt(process.env.REDIS_PORT) || 6379;

const UPDATE_INTERVAL_MS = 5000;      // 5 segundos
const WEIGHTS_TTL_SECONDS = 300;         // 5 minutos

// Default weights (fallback)
const DEFAULT_WEIGHTS = {
    hot_threshold: 45,
    rsi_trigger: 30,
    atr_multiplier_sl: 1.5,
    atr_multiplier_tp: 3.0,
    max_positions: 10,
    trailing_multiplier: 1.0,
    trailing_activation: 0.015,
    break_even_activation: 0.003,
    slippage_multiplier: 0.02
};

// State
let redis = null;
let redisPub = null;
let redisSub = null;
let isRunning = false;

// In-memory cache de pesos
const cognitiveWeights = new Map();

// ========================
// INITIALIZATION
// ========================
async function init() {
    log('🚀 Iniciando Mutation Engine...');
    
    // Create Redis connections
    redis = new Redis({
        host: REDIS_HOST,
        port: REDIS_PORT,
        maxRetriesPerRequest: 3,
        retryStrategy: (times) => Math.min(times * 100, 2000),
        enableReadyCheck: true,
        lazyConnect: true
    });
    
    redisPub = new Redis({
        host: REDIS_HOST,
        port: REDIS_PORT,
        maxRetriesPerRequest: 3,
        retryStrategy: (times) => Math.min(times * 100, 2000),
        enableReadyCheck: true
    });
    
    redisSub = new Redis({
        host: REDIS_HOST,
        port: REDIS_PORT,
        maxRetriesPerRequest: 3,
        retryStrategy: (times) => Math.min(times * 100, 2000),
        enableReadyCheck: true
    });
    
    // Connect
    await redis.connect();
    await redisPub.connect();
    await redisSub.connect();
    
    log('✅ Redis conectado');
    
    // Load initial weights
    await loadCognitiveWeights();
    
    // Subscribe a canales
    await subscribeToChannels();
    
    // Subscribe a cambios de parámetros de Python servicios
    await redisSub.subscribe('COGNITIVE_PARAMS_UPDATED');
    await redisSub.subscribe('ORACLE_EYE_REGIME');
    await redisSub.subscribe('ETHERAI_BRAIN_OPTIMIZED');
    
    redisSub.on('message', handleRedisMessage);
    
    // Load last good params
    await loadLastGoodParams();
    
    log('✅ Mutation Engine inicializado');
    
    isRunning = true;
}

// ========================
// LOAD WEIGHTS FROM REDIS
// ========================
async function loadCognitiveWeights() {
    try {
        // Load todos los cognitive:* keys
        const keys = await redis.keys('cognitive:*');
        
        if (keys && keys.length > 0) {
            for (const key of keys) {
                const value = await redis.get(key);
                if (value) {
                    try {
                        const parsed = JSON.parse(value);
                        cognitiveWeights.set(key, parsed);
                    } catch {
                        // Plain value
                        cognitiveWeights.set(key, value);
                    }
                }
            }
            log(`📥 ${keys.length} pesos cargados desde Redis`);
        } else {
            // Initialize con defaults
            for (const [key, value] of Object.entries(DEFAULT_WEIGHTS)) {
                await redis.set(`cognitive:${key}`, value);
                cognitiveWeights.set(`cognitive:${key}`, value);
            }
            log('⚠️ Pesos inicializados con defaults');
        }
        
        // Also load dynamic weights por símbolo
        const dynamicKeys = await redis.keys('cognitive:dynamic:*');
        if (dynamicKeys && dynamicKeys.length > 0) {
            log(`📊 ${dynamicKeys.length} pesos dinámicos por símbolo`);
        }
        
    } catch (err) {
        log('❌ Error cargando pesos:', err.message);
    }
}

// ========================
// LOAD LAST GOOD PARAMS
// ========================
async function loadLastGoodParams() {
    try {
        const lastGood = await redis.get('cognitive:last_good_params');
        if (lastGood) {
            const parsed = JSON.parse(lastGood);
            await redis.set('cognitive:last_good_backup', lastGood, 'EX', 86400); // 24h backup
            log('📦 Last good params restaurados');
        }
    } catch (err) {
        log('⚠️ Error cargando last good params:', err.message);
    }
}

// ========================
// SUBSCRIBE TO CHANNELS
// ========================
async function subscribeToChannels() {
    // Subscribe a cambios de régimen desde Oracle Eye
    await redisSub.psubscribe('regime:*');
    await redisSub.psubscribe('cognitive:*');
}

// ========================
// HANDLE REDIS MESSAGES
// ========================
async function handleRedisMessage(channel, message) {
    try {
        if (channel === 'COGNITIVE_PARAMS_UPDATED') {
            log('📥 Params actualizados recibidos');
            await loadCognitiveWeights();
            await broadcastWeightUpdate();
            
        } else if (channel === 'ORACLE_EYE_REGIME') {
            const data = JSON.parse(message);
            await handleRegimeChange(data);
            
        } else if (channel === 'ETHERAI_BRAIN_OPTIMIZED') {
            const data = JSON.parse(message);
            await handleOptimizationResult(data);
            
        } else if (channel.startsWith('regime:')) {
            // Regime change para símbolo específico
            const symbol = channel.replace('regime:', '');
            const data = JSON.parse(message);
            await handleDynamicWeight(symbol, data);
        }
        
    } catch (err) {
        log(`❌ Error procesando mensaje ${channel}:`, err.message);
    }
}

// ========================
// HANDLE REGIME CHANGE
// ========================
async function handleRegimeChange(data) {
    const { regime, symbol, confidence } = data;
    
    log(`📊 Régimen cambiado: ${symbol} -> ${regime} (${(confidence*100).toFixed(0)}%)`);
    
    // Adjust weights según régimen
    const regimeAdjustments = {
        'HIGH_VOL_TREND': { hot_threshold: -5, atr_multiplier_tp: 0.5 },
        'LOW_VOL_RANGE': { hot_threshold: 5, atr_multiplier_tp: 1.5 },
        'CHOPPY': { hot_threshold: 10, atr_multiplier_sl: 0.8 },
        'FLASH_CRASH': { hot_threshold: 20, atr_multiplier_sl: 2.0, max_positions: 3 },
        'BREAKOUT': { hot_threshold: -8, atr_multiplier_tp: 1.2 }
    };
    
    const adjustments = regimeAdjustments[regime] || {};
    
    // Apply adjustments
    for (const [key, value] of Object.entries(adjustments)) {
        const redisKey = `cognitive:${key}`;
        const current = cognitiveWeights.get(redisKey) || DEFAULT_WEIGHTS[key] || 0;
        const newValue = current + value;
        
        await redis.set(redisKey, newValue);
        cognitiveWeights.set(redisKey, newValue);
    }
    
    // Publish cambio
    await redisPub.publish('COGNITIVE_PARAMS_UPDATED', JSON.stringify({
        regime,
        symbol,
        adjustments,
        timestamp: Date.now()
    }));
    
    // Save régimen actual
    await redis.set(`cognitive:regime:${symbol}`, regime, 'EX', 300);
}

// ========================
// HANDLE DYNAMIC WEIGHT CHANGE
// ========================
async function handleDynamicWeight(symbol, data) {
    const key = `cognitive:dynamic:${symbol}`;
    
    await redis.set(key, JSON.stringify(data), 'EX', 300);
    cognitiveWeights.set(key, data);
    
    log(`📊 Peso dinámico para ${symbol}:`, data);
    
    // Publish a channel
    await redisPub.publish('COGNITIVE_WEIGHT_CHANGED', JSON.stringify({
        symbol,
        ...data,
        timestamp: Date.now()
    }));
}

// ========================
// HANDLE OPTIMIZATION RESULT
// ========================
async function handleOptimizationResult(data) {
    const { best_params, expected_sharpe } = data;
    
    log(`🧠 Optimización completada: Sharpe ${expected_sharpe?.toFixed(4)}`);
    
    // Apply best params
    for (const [key, value] of Object.entries(best_params)) {
        const redisKey = `cognitive:${key}`;
        await redis.set(redisKey, value);
        cognitiveWeights.set(redisKey, value);
    }
    
    // Save as last good
    await redis.set('cognitive:last_good_params', JSON.stringify(best_params));
    
    // Broadcast
    await redisPub.publish('COGNITIVE_PARAMS_UPDATED', JSON.stringify({
        source: 'etherai_brain',
        expected_sharpe,
        timestamp: Date.now()
    }));
}

// ========================
// BROADCAST WEIGHT UPDATE
// ========================
async function broadcastWeightUpdate() {
    await redisPub.publish('COGNITIVE_WEIGHTS_REFRESH', JSON.stringify({
        weights: Object.fromEntries(cognitiveWeights),
        timestamp: Date.now()
    }));
}

// ========================
// GET WEIGHT FUNCTIONS (API para otros agentes)
// ========================
export function getHotScoreThreshold(symbol = null) {
    const baseKey = 'cognitive:hot_threshold';
    const baseThreshold = cognitiveWeights.get(baseKey) || DEFAULT_WEIGHTS.hot_threshold;
    
    // Si tenemos peso dinámico por símbolo, usarlo
    if (symbol) {
        const dynamicKey = `cognitive:dynamic:${symbol}`;
        const dynamic = cognitiveWeights.get(dynamicKey);
        if (dynamic?.hot_threshold) {
            return dynamic.hot_threshold;
        }
    }
    
    return baseThreshold;
}

export function getRSITrigger() {
    return cognitiveWeights.get('cognitive:rsi_trigger') || DEFAULT_WEIGHTS.rsi_trigger;
}

export function getRiskMultipliers(symbol = null) {
    const baseKeySl = 'cognitive:atr_multiplier_sl';
    const baseKeyTp = 'cognitive:atr_multiplier_tp';
    
    let sl_mult = cognitiveWeights.get(baseKeySl) || DEFAULT_WEIGHTS.atr_multiplier_sl;
    let tp_mult = cognitiveWeights.get(baseKeyTp) || DEFAULT_WEIGHTS.atr_multiplier_tp;
    
    // Ajustar según régimen si existe
    if (symbol) {
        const regimeKey = `cognitive:regime:${symbol}`;
        const regime = cognitiveWeights.get(regimeKey);
        
        if (regime === 'HIGH_VOL_TREND') {
            sl_mult *= 1.2;
            tp_mult *= 0.5;
        } else if (regime === 'FLASH_CRASH') {
            sl_mult *= 2.0;
            tp_mult *= 2.0;
        }
    }
    
    return { sl_mult, tp_mult };
}

export function getMaxPositions(mode = 'PAPER') {
    const baseKey = `cognitive:max_positions:${mode.toLowerCase()}`;
    const base = cognitiveWeights.get('cognitive:max_positions') || DEFAULT_WEIGHTS.max_positions;
    
    return cognitiveWeights.get(baseKey) || base;
}

export function getAllWeights() {
    const result = {};
    for (const [key, value] of cognitiveWeights) {
        if (key.startsWith('cognitive:') && !key.includes('dynamic:') && !key.includes(':regime:')) {
            result[key.replace('cognitive:', '')] = value;
        }
    }
    return result;
}

export async function setWeight(key, value) {
    const redisKey = `cognitive:${key}`;
    await redis.set(redisKey, value);
    cognitiveWeights.set(redisKey, value);
    
    // Publish cambio
    await redisPub.publish('COGNITIVE_WEIGHT_CHANGED', JSON.stringify({
        key,
        value,
        timestamp: Date.now()
    }));
}

// ========================
// METRICS FOR PROMETHEUS
// ========================
function getMetrics() {
    return {
        mutation_weights_loaded: cognitiveWeights.size,
        hot_threshold: cognitiveWeights.get('cognitive:hot_threshold') || DEFAULT_WEIGHTS.hot_threshold,
        rsi_trigger: cognitiveWeights.get('cognitive:rsi_trigger') || DEFAULT_WEIGHTS.rsi_trigger,
        atr_sl: cognitiveWeights.get('cognitive:atr_multiplier_sl') || DEFAULT_WEIGHTS.atr_multiplier_sl,
        atr_tp: cognitiveWeights.get('cognitive:atr_multiplier_tp') || DEFAULT_WEIGHTS.atr_multiplier_tp,
        max_positions: cognitiveWeights.get('cognitive:max_positions') || DEFAULT_WEIGHTS.max_positions
    };
}

// ========================
// MAIN LOOP
// ========================
async function main() {
    await init();
    
    // Heartbeat loop
    setInterval(async () => {
        if (!isRunning) return;
        
        try {
            const metrics = getMetrics();
            
            // Publish heartbeat
            await redisPub.publish('MUTATION_HEARTBEAT', JSON.stringify({
                agent: 'mutation-engine',
                timestamp: Date.now(),
                weights_loaded: cognitiveWeights.size,
                status: 'running'
            }));
            
            // Log every 60s
            if (Math.random() > 0.95) {
                log(`💓 Heartbeat | Hot: ${metrics.hot_threshold} | RSI: ${metrics.rsi_trigger} | Pos: ${metrics.max_positions}`);
            }
            
        } catch (err) {
            log('❌ Heartbeat error:', err.message);
        }
        
    }, UPDATE_INTERVAL_MS);
    
    // Graceful shutdown
    process.on('SIGTERM', shutdown);
    process.on('SIGINT', shutdown);
}

async function shutdown(signal) {
    log(`🛑 ${signal} recibido, cerrando...`);
    isRunning = false;
    
    if (redis) await redis.quit();
    if (redisPub) await redisPub.quit();
    if (redisSub) await redisSub.quit();
    
    process.exit(0);
}

// Run
main().catch(err => {
    log('❌ Error fatal:', err.message);
    process.exit(1);
});

// Export for other modules
export default {
    getHotScoreThreshold,
    getRSITrigger,
    getRiskMultipliers,
    getMaxPositions,
    getAllWeights,
    setWeight,
    getMetrics
};