/**
 * Cognitive Weights Adapter for Scout/RiskManager
 * 
 * Este archivo permite integrar los pesos dinámicos
 * en el código existente sin modificarlo demasiado.
 * 
 * USO:
 * Importar al inicio del agente y usar las funciones
 * getDynamicThreshold() en lugar de HOT_SCORE_THRESHOLD
 */
import Redis from 'ioredis';

const REDIS_HOST = process.env.REDIS_HOST || '127.0.0.1';
const REDIS_PORT = parseInt(process.env.REDIS_PORT) || 6379;

// Cache
let redis = null;
let lastFetch = 0;
const CACHE_TTL = 5000;

const defaults = {
    hot_threshold: 45,
    rsi_trigger: 30,
    atr_multiplier_sl: 1.5,
    atr_multiplier_tp: 3.0,
    max_positions: 10,
    trailing_multiplier: 1.0,
    slippage_multiplier: 0.02,
    defcon_threshold: -0.09
};

// ========================
// FETCH FROM REDIS
// ========================
async function fetchWeights() {
    const now = Date.now();
    if (!redis) {
        redis = new Redis({
            host: REDIS_HOST,
            port: REDIS_PORT,
            maxRetriesPerRequest: 3,
            retryStrategy: (times) => Math.min(times * 100, 2000),
            enableReadyCheck: true
        });
        
        redis.on('error', (err) => {
          if (err.message.includes('EPIPE') || err.code === 'EPIPE') {
            console.log('⚠️ [SAFE] Redis EPIPE error atrapado (cognitiveAdapter):', err.message);
          } else {
            console.error('[COGNITIVE] Redis error:', err.message);
          }
        });
        redis.on('end', () => {
          console.log('⚠️ [SAFE] Redis conexión cerrada (cognitiveAdapter). ioredis reintentará automáticamente');
        });
    }
    
    if (now - lastFetch < CACHE_TTL) {
        return; // Use cached
    }
    
    try {
        // Fetch hot_threshold
        const hot = await redis.get('cognitive:hot_threshold');
        if (hot) defaults.hot_threshold = parseFloat(hot);
        
        // Fetch rsi_trigger
        const rsi = await redis.get('cognitive:rsi_trigger');
        if (rsi) defaults.rsi_trigger = parseFloat(rsi);
        
        // Fetch ATR multipliers
        const sl = await redis.get('cognitive:atr_multiplier_sl');
        if (sl) defaults.atr_multiplier_sl = parseFloat(sl);
        
        const tp = await redis.get('cognitive:atr_multiplier_tp');
        if (tp) defaults.atr_multiplier_tp = parseFloat(tp);
        
        // Fetch max positions
        const max = await redis.get('cognitive:max_positions');
        if (max) defaults.max_positions = parseFloat(max);
        
        // Fetch trailing
        const trail = await redis.get('cognitive:trailing_multiplier');
        if (trail) defaults.trailing_multiplier = parseFloat(trail);
        
        lastFetch = now;
        
    } catch (e) {
        console.warn('[Cognition] Redis fetch error:', e.message);
    }
}

// ========================
// EXPORTED FUNCTIONS
// ========================
export async function getDynamicThreshold(symbol = null) {
    await fetchWeights();
    
    let threshold = defaults.hot_threshold;
    
    // Adjust por régimen si hay
    if (symbol && redis) {
        try {
            const regime = await redis.get(`cognitive:regime:${symbol}`);
            
            if (regime === 'HIGH_VOL_TREND') {
                threshold *= 0.8;
            } else if (regime === 'FLASH_CRASH') {
                threshold *= 1.5;
            } else if (regime === 'CHOPPY') {
                threshold *= 1.2;
            } else if (regime === 'LOW_VOL_RANGE') {
                threshold *= 1.1;
            }
        } catch {}
    }
    
    return threshold;
}

export async function getDynamicSymmetricThreshold(symbol = null) {
    await fetchWeights();
    
    let baseThreshold = 1.5; // [v18.7] LAZARUS — default distance from 50 (51.5/48.5)
    let delta = 0.5;         // Default sensitivity
    
    if (symbol && redis) {
        try {
            const [btcRegime, sector] = await Promise.all([
                redis.get('macro:regime:btc'),
                redis.get(`sector:${symbol}`)
            ]);
            
            const isGlobalBullish = btcRegime === 'BULLISH';
            const isHighAlphaSector = ['Memecoin', 'AI_DePIN', 'L2', 'DeFi', 'L1_Mayor'].includes(sector);
            
            if (isGlobalBullish && isHighAlphaSector) {
                baseThreshold = 0.4; // [v18.7] LAZARUS — ultra aggressive (50.4/49.6)
                delta = 0.2;        // Maximum sensitivity
            } else if (isGlobalBullish) {
                baseThreshold = 1.0; // [v18.7] LAZARUS — aggressive (51/49)
                delta = 0.3;
            }
        } catch {}
    }
    
    return { threshold: baseThreshold, delta };
}

export async function getDynamicRSI() {
    await fetchWeights();
    return defaults.rsi_trigger;
}

export async function getDynamicAtrSl() {
    await fetchWeights();
    return defaults.atr_multiplier_sl;
}

export async function getDynamicAtrTp() {
    await fetchWeights();
    return defaults.atr_multiplier_tp;
}

export async function getDynamicMaxPositions() {
    await fetchWeights();
    return defaults.max_positions;
}

export async function getDynamicTrailing() {
    await fetchWeights();
    return defaults.trailing_multiplier;
}

export async function getDynamicSlippage() {
    await fetchWeights();
    return defaults.slippage_multiplier;
}

export function getDefaults() {
    return { ...defaults };
}

// Inicializar al importar
fetchWeights().catch(console.error);

export default {
    getDynamicThreshold,
    getDynamicRSI,
    getDynamicAtrSl,
    getDynamicAtrTp,
    getDynamicMaxPositions,
    getDynamicTrailing,
    getDynamicSlippage,
    getDefaults
};