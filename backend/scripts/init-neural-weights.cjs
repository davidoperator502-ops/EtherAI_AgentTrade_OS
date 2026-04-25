/**
 * 🧠 ETHERAI NEURAL LEDGER v10.0 — WEIGHT INITIALIZER
 * ====================================================
 * One-shot script to initialize system:neural:weights in Redis
 * with default balanced weights for the Neural Consensus Engine.
 * 
 * Run once: node scripts/init-neural-weights.cjs
 */

const Redis = require('ioredis');

const REDIS_HOST = process.env.REDIS_HOST || '127.0.0.1';
const REDIS_PORT = parseInt(process.env.REDIS_PORT) || 6379;

const DEFAULT_WEIGHTS = {
    oracle:    '0.20',   // Oracle Eye Python ML regime detection
    wfa:       '0.25',   // Walk-Forward Analysis score
    orderflow: '0.15',   // OrderFlowTox toxicity analysis
    sentiment: '0.10',   // SentimentNews Fear & Greed
    whale:     '0.10',   // WhaleTracker pressure
    analyst:   '0.20',   // Analyst base confidence
};

// Bounds for auto-evolution
const WEIGHT_BOUNDS = {
    MIN: 0.05,   // No agent can be fully ignored
    MAX: 0.40,   // No agent can dominate
};

async function main() {
    const redis = new Redis({ host: REDIS_HOST, port: REDIS_PORT });
    
    console.log('[NEURAL-INIT] 🧠 Initializing Neural Weights...');
    
    // Check if weights already exist
    const existing = await redis.hgetall('system:neural:weights');
    if (existing && Object.keys(existing).length > 0) {
        console.log('[NEURAL-INIT] ⚠️ Weights already exist:');
        for (const [k, v] of Object.entries(existing)) {
            console.log(`  ${k}: ${v}`);
        }
        console.log('[NEURAL-INIT] Use --force to overwrite');
        
        if (!process.argv.includes('--force')) {
            await redis.quit();
            process.exit(0);
        }
        console.log('[NEURAL-INIT] 🔄 --force detected, overwriting...');
    }
    
    // Set weights
    const pipeline = redis.pipeline();
    for (const [key, value] of Object.entries(DEFAULT_WEIGHTS)) {
        pipeline.hset('system:neural:weights', key, value);
    }
    
    // Store metadata
    pipeline.set('system:neural:meta', JSON.stringify({
        version: '10.0',
        initialized: Date.now(),
        bounds: WEIGHT_BOUNDS,
        learningRate: 0.02,
        totalUpdates: 0,
        note: 'Neural Ledger v10.0 — Weights auto-evolve after each trade'
    }));
    
    await pipeline.exec();
    
    // Verify
    const weights = await redis.hgetall('system:neural:weights');
    console.log('[NEURAL-INIT] ✅ Neural Weights initialized:');
    let sum = 0;
    for (const [k, v] of Object.entries(weights)) {
        console.log(`  ${k}: ${v}`);
        sum += parseFloat(v);
    }
    console.log(`  Σ = ${sum.toFixed(2)} (should be 1.00)`);
    console.log(`[NEURAL-INIT] 📏 Bounds: [${WEIGHT_BOUNDS.MIN}, ${WEIGHT_BOUNDS.MAX}]`);
    
    await redis.quit();
    process.exit(0);
}

main().catch(err => {
    console.error('[NEURAL-INIT] ❌ Error:', err.message);
    process.exit(1);
});
