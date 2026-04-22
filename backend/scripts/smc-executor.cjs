/**
 * ETHERAI FORESIGHT - SMC Executor Wrapper
 * =======================================
 * Wrapper para integrar SMC con el sistema de ejecución existente
 * 
 * Este script se puede ejecutar manualmente o integrar con el Executor
 * 
 * Usage:
 *   node smc-executor.cjs BTCUSDT long 75000
 *   node smc-executor.cjs ETHUSDT short 2300
 */

const Redis = require('ioredis');
const https = require('https');

// ========================
// CONFIGURATION
// ========================
const REDIS_HOST = process.env.REDIS_HOST || '127.0.0.1';
const REDIS_PORT = parseInt(process.env.REDIS_PORT) || 6379;

const CONFIG = {
    slBufferPercent: 0.5,
    minObDistance: 5.0,
    minFvgDistance: 2.0,
    defaultSlPercent: 2.0,
    defaultTpPercent: 6.0,
    minRiskReward: 1.5
};

// ========================
// REDIS
// ========================
const redis = new Redis({
    host: REDIS_HOST,
    port: REDIS_PORT,
    maxRetriesPerRequest: 3,
    enableReadyCheck: true
});

redis.on('connect', () => console.log('\x1b[32m[SMC-EXEC]\x1b[0m ✅ Redis conectado'));
redis.on('error', (err) => console.error('\x1b[31m[SMC-EXEC]\x1b[0m ❌ Redis error:', err.message));

// ========================
// SMC CALCULATOR
// ========================
async function calculateSMCLevels(symbol, direction, entryPrice) {
    // Load SMC data
    const [obsData, fvgsData, liqData] = await Promise.all([
        redis.get(`smc:orderblocks:${symbol}`),
        redis.get(`smc:fvgs:${symbol}`),
        redis.get(`smc:liquidity:${symbol}`)
    ]);
    
    const orderBlocks = obsData ? JSON.parse(obsData) : { bullish: [], bearish: [] };
    const fvgs = fvgsData ? JSON.parse(fvgsData) : [];
    const liquidity = liqData ? JSON.parse(liqData) : { highs: [], lows: [], rangeHigh: 0, rangeLow: 0 };
    
    // Filter active FVGs
    const activeFvgs = fvgs.filter(f => !f.filled);
    
    let sl, tp, slType, tpType;
    const levels = { orderBlock: null, fvg: null, liquidity: null };
    
    // Calculate SL
    if (direction === 'long') {
        const bullObs = orderBlocks.bullish
            .filter(ob => ob.top < entryPrice)
            .sort((a, b) => b.top - a.top);
        
        if (bullObs.length > 0) {
            const nearestOB = bullObs[0];
            const distance = (entryPrice - nearestOB.top) / entryPrice * 100;
            
            if (distance < CONFIG.minObDistance) {
                sl = nearestOB.bottom * (1 - CONFIG.slBufferPercent / 100);
                slType = 'STRUCTURAL_OB';
                levels.orderBlock = nearestOB;
            }
        }
    } else {
        const bearObs = orderBlocks.bearish
            .filter(ob => ob.bottom > entryPrice)
            .sort((a, b) => a.bottom - b.bottom);
        
        if (bearObs.length > 0) {
            const nearestOB = bearObs[0];
            const distance = (nearestOB.bottom - entryPrice) / entryPrice * 100;
            
            if (distance < CONFIG.minObDistance) {
                sl = nearestOB.top * (1 + CONFIG.slBufferPercent / 100);
                slType = 'STRUCTURAL_OB';
                levels.orderBlock = nearestOB;
            }
        }
    }
    
    // Fallback SL
    if (!sl) {
        const slPercent = CONFIG.defaultSlPercent;
        sl = direction === 'long' 
            ? entryPrice * (1 - slPercent / 100)
            : entryPrice * (1 + slPercent / 100);
        slType = 'ATR_DEFAULT';
    }
    
    // Calculate TP
    if (direction === 'long') {
        const bullFvgs = activeFvgs
            .filter(f => f.type === 'bullish' && f.top > entryPrice)
            .sort((a, b) => a.top - b.top);
        
        if (bullFvgs.length > 0) {
            const nearestFVG = bullFvgs[0];
            const distance = (nearestFVG.top - entryPrice) / entryPrice * 100;
            
            if (distance > CONFIG.minFvgDistance) {
                tp = nearestFVG.top;
                tpType = 'FVG_TARGET';
                levels.fvg = nearestFVG;
            }
        }
        
        if (!tp && liquidity.highs && liquidity.highs.length > 0) {
            const highLiq = liquidity.highs.sort((a, b) => b.strength - a.strength)[0];
            const distance = (highLiq.price - entryPrice) / entryPrice * 100;
            
            if (distance > CONFIG.minFvgDistance) {
                tp = highLiq.price;
                tpType = 'LIQUIDITY_ZONE';
                levels.liquidity = highLiq;
            }
        }
    } else {
        const bearFvgs = activeFvgs
            .filter(f => f.type === 'bearish' && f.bottom < entryPrice)
            .sort((a, b) => b.bottom - a.bottom);
        
        if (bearFvgs.length > 0) {
            const nearestFVG = bearFvgs[0];
            const distance = (entryPrice - nearestFVG.bottom) / entryPrice * 100;
            
            if (distance > CONFIG.minFvgDistance) {
                tp = nearestFVG.bottom;
                tpType = 'FVG_TARGET';
                levels.fvg = nearestFVG;
            }
        }
        
        if (!tp && liquidity.lows && liquidity.lows.length > 0) {
            const lowLiq = liquidity.lows.sort((a, b) => b.strength - a.strength)[0];
            const distance = (entryPrice - lowLiq.price) / entryPrice * 100;
            
            if (distance > CONFIG.minFvgDistance) {
                tp = lowLiq.price;
                tpType = 'LIQUIDITY_ZONE';
                levels.liquidity = lowLiq;
            }
        }
    }
    
    // Fallback TP
    if (!tp) {
        const risk = Math.abs(entryPrice - sl);
        tp = direction === 'long'
            ? entryPrice + risk * CONFIG.minRiskReward
            : entryPrice - risk * CONFIG.minRiskReward;
        tpType = 'ATR_DEFAULT';
    }
    
    // Calculate R/R
    const risk = Math.abs(entryPrice - sl);
    const reward = Math.abs(tp - entryPrice);
    const riskReward = reward / risk;
    
    return {
        symbol,
        direction,
        entryPrice,
        stopLoss: sl,
        takeProfit: tp,
        slType,
        tpType,
        riskReward: riskReward.toFixed(2),
        levels
    };
}

// ========================
// MAIN
// ========================
async function main() {
    const args = process.argv.slice(2);
    
    if (args.length < 3) {
        console.log('\x1b[33mUsage:\x1b[0m node smc-executor.cjs <symbol> <direction> <entry>');
        console.log('Example: node smc-executor.cjs BTCUSDT long 75000');
        console.log('        node smc-executor.cjs ETHUSDT short 2300');
        process.exit(1);
    }
    
    const symbol = args[0].toUpperCase();
    const direction = args[1].toLowerCase();
    const entryPrice = parseFloat(args[2]);
    
    if (!['long', 'short'].includes(direction)) {
        console.error('\x1b[31mDirection must be "long" or "short"\x1b[0m');
        process.exit(1);
    }
    
    console.log(`\n\x1b[36m[SMC-EXEC]\x1b[0m ════════════════════════════════════════════`);
    console.log(`\x1b[36m[SMC-EXEC]\x1b[0m Calculating SMC levels for ${symbol} ${direction.toUpperCase()} @ ${entryPrice}`);
    
    const result = await calculateSMCLevels(symbol, direction, entryPrice);
    
    console.log(`\n\x1b[32m[SMC-EXEC]\x1b[0m ════════════════════════════════════════════`);
    console.log(`\x1b[36m[SMC-EXEC]\x1b[0m Stop Loss: \x1b[31m${result.stopLoss.toFixed(2)}\x1b[0m (${result.slType})`);
    console.log(`\x1b[36m[SMC-EXEC]\x1b[0m Take Profit: \x1b[32m${result.takeProfit.toFixed(2)}\x1b[0m (${result.tpType})`);
    console.log(`\x1b[36m[SMC-EXEC]\x1b[0m Risk/Reward: \x1b[33m${result.riskReward}\x1b[0m`);
    
    // Show level details
    if (result.levels.orderBlock) {
        console.log(`\n\x1b[90m[SMC-EXEC] Order Block: ${result.levels.orderBlock.top} - ${result.levels.orderBlock.bottom} (strength: ${result.levels.orderBlock.strength.toFixed(2)})\x1b[0m`);
    }
    if (result.levels.fvg) {
        console.log(`\n\x1b[90m[SMC-EXEC] FVG: ${result.levels.fvg.top} - ${result.levels.fvg.bottom} (${result.levels.fvg.sizePercent.toFixed(2)}%)\x1b[0m`);
    }
    if (result.levels.liquidity) {
        console.log(`\n\x1b[90m[SMC-EXEC] Liquidity Zone: ${result.levels.liquidity.price} (strength: ${result.levels.liquidity.strength.toFixed(2)})\x1b[0m`);
    }
    
    // Save to Redis for integration
    await redis.set(`smc:signal:${symbol}`, JSON.stringify({
        timestamp: Date.now(),
        direction,
        entryPrice,
        stopLoss: result.stopLoss,
        takeProfit: result.takeProfit,
        slType: result.slType,
        tpType: result.tpType,
        riskReward: result.riskReward
    }));
    
    console.log(`\n\x1b[32m[SMC-EXEC]\x1b[0m ✅ Saved to Redis (smc:signal:${symbol})`);
    
    await redis.quit();
}

main().catch(console.error);
