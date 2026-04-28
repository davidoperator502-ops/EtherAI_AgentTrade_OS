/**
 * Cognitive Weights Utility
 * API unificada para acceder a pesos dinámicos en Redis
 */
import Redis from 'ioredis';

const REDIS_HOST = process.env.REDIS_HOST || '127.0.0.1';
const REDIS_PORT = parseInt(process.env.REDIS_PORT) || 6379;

// Defaults
const DEFAULTS = {
    hot_threshold: 45,
    rsi_trigger: 30,
    atr_multiplier_sl: 1.5,
    atr_multiplier_tp: 3.0,
    max_positions: 10,
    trailing_multiplier: 1.0,
    slippage_multiplier: 0.02
};

let redis = null;
let weightsCache = new Map();
let lastLoad = 0;
const CACHE_TTL = 5000;

async function connect() {
    if (redis && redis.status === 'ready') return redis;
    redis = new Redis({
        host: REDIS_HOST,
        port: REDIS_PORT,
        maxRetriesPerRequest: 3,
        retryStrategy: (times) => Math.min(times * 100, 2000),
        enableReadyCheck: true,
        lazyConnect: true
    });
    
    redis.on('error', (err) => {
      if (err.message.includes('EPIPE') || err.code === 'EPIPE') {
        console.log('⚠️ [SAFE] Redis EPIPE error atrapado (cognitiveWeights):', err.message);
      } else {
        console.error('[WEIGHTS] Redis error:', err.message);
      }
    });
    redis.on('end', () => {
      console.log('⚠️ [SAFE] Redis conexión cerrada (cognitiveWeights). ioredis reintentará automáticamente');
    });
    
    await redis.connect();
    return redis;
}

async function loadWeights(force = false) {
    const now = Date.now();
    if (!force && now - lastLoad < CACHE_TTL && weightsCache.size > 0) return weightsCache;
    
    try {
        const r = await connect();
        const keys = await r.keys('cognitive:*');
        
        if (keys && keys.length > 0) {
            for (const key of keys) {
                const value = await r.get(key);
                if (value !== null) {
                    try {
                        const parsed = JSON.parse(value);
                        weightsCache.set(key, parsed);
                    } catch (e) {
                        weightsCache.set(key, value);
                    }
                }
            }
        } else {
            for (const [key, value] of Object.entries(DEFAULTS)) {
                const redisKey = 'cognitive:' + key;
                await r.set(redisKey, value);
                weightsCache.set(redisKey, value);
            }
        }
        lastLoad = now;
    } catch (err) {
        console.error('[CognitiveWeights] Error:', err.message);
    }
    return weightsCache;
}

export async function getHotThreshold(symbol = null) {
    await loadWeights();
    const base = weightsCache.get('cognitive:hot_threshold') || DEFAULTS.hot_threshold;
    
    if (symbol) {
        const regime = weightsCache.get('cognitive:regime:' + symbol);
        if (regime === 'HIGH_VOL_TREND') return base * 0.8;
        if (regime === 'FLASH_CRASH') return base * 1.5;
        if (regime === 'CHOPPY') return base * 1.2;
    }
    return parseFloat(base);
}

export async function getRSITrigger() {
    await loadWeights();
    return parseFloat(weightsCache.get('cognitive:rsi_trigger') || DEFAULTS.rsi_trigger);
}

export async function getAtrMultipliers(symbol = null) {
    await loadWeights();
    let sl = parseFloat(weightsCache.get('cognitive:atr_multiplier_sl') || DEFAULTS.atr_multiplier_sl);
    let tp = parseFloat(weightsCache.get('cognitive:atr_multiplier_tp') || DEFAULTS.atr_multiplier_tp);
    
    if (symbol) {
        const regime = weightsCache.get('cognitive:regime:' + symbol);
        if (regime === 'HIGH_VOL_TREND') { sl *= 1.2; tp *= 0.5; }
        else if (regime === 'FLASH_CRASH') { sl *= 2.0; tp *= 2.0; }
    }
    return { sl_mult: sl, tp_mult: tp };
}

export async function getMaxPositions(mode = 'PAPER') {
    await loadWeights();
    const base = weightsCache.get('cognitive:max_positions') || DEFAULTS.max_positions;
    const key = 'cognitive:max_positions:' + mode.toLowerCase();
    return parseFloat(weightsCache.get(key) || base);
}

export async function getTrailingConfig() {
    await loadWeights();
    return {
        trailing_multiplier: parseFloat(weightsCache.get('cognitive:trailing_multiplier') || DEFAULTS.trailing_multiplier),
        trailing_activation: 0.015,
        break_even_activation: 0.003
    };
}

export async function getSlippageMultiplier() {
    await loadWeights();
    const base = parseFloat(weightsCache.get('cognitive:slippage_multiplier') || DEFAULTS.slippage_multiplier);
    const regime = weightsCache.get('cognitive:regime:BTCUSDT');
    if (regime === 'HIGH_VOL_TREND') return base * 1.5;
    if (regime === 'FLASH_CRASH') return base * 2.0;
    return base;
}

export async function getAllWeights() {
    await loadWeights();
    const result = {};
    for (const [key, value] of weightsCache) {
        if (key.startsWith('cognitive:')) {
            result[key.replace('cognitive:', '')] = value;
        }
    }
    return result;
}

export async function setWeight(key, value) {
    const r = await connect();
    const redisKey = 'cognitive:' + key;
    await r.set(redisKey, value);
    weightsCache.set(redisKey, value);
    lastLoad = 0;
}

export async function setDynamicWeight(symbol, weights) {
    const r = await connect();
    await r.set('cognitive:dynamic:' + symbol, JSON.stringify(weights));
    weightsCache.set('cognitive:dynamic:' + symbol, weights);
}

export function getDefaults() {
    return Object.assign({}, DEFAULTS);
}

export async function refresh() {
    await loadWeights(true);
}

export async function subscribeToChanges(callback) {
    const r = await connect();
    const sub = r.duplicate();
    await sub.subscribe('COGNITIVE_PARAMS_UPDATED');
    await sub.subscribe('COGNITIVE_WEIGHTS_REFRESH');
    sub.on('message', (channel, message) => {
        if (channel === 'COGNITIVE_PARAMS_UPDATED') {
            loadWeights(true).then(() => callback(JSON.parse(message)));
        }
    });
}

export default {
    getHotThreshold,
    getRSITrigger,
    getAtrMultipliers,
    getMaxPositions,
    getTrailingConfig,
    getSlippageMultiplier,
    getAllWeights,
    setWeight,
    setDynamicWeight,
    getDefaults,
    refresh,
    subscribeToChanges
};