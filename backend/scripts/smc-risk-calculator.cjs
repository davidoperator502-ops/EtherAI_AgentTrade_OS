/**
 * ETHERAI FORESIGHT - SMC Risk Calculator
 * ======================================
 * Calcula Stop Loss estructural y Take Profit basado en FVG
 * 
 * Este módulo se integra con el sistema existente para proporcionar
 * niveles de SL/TP basados en Smart Money Concepts
 * 
 * Usage:
 *   const smc = require('./smc-risk-calculator.js');
 *   const levels = await smc.calculateLevels(symbol, direction, entryPrice);
 */

const Redis = require('ioredis');
const https = require('https');

// ========================
// CONFIGURATION
// ========================
const REDIS_HOST = process.env.REDIS_HOST || '127.0.0.1';
const REDIS_PORT = parseInt(process.env.REDIS_PORT) || 6379;

// Configuración SMC
const SMC_CONFIG = {
    slBufferPercent: 0.5,    // Buffer adicional para SL (% del precio)
    minObDistance: 5.0,     // Distancia mínima al OB (% del precio)
    minFvgDistance: 2.0,     // Distancia mínima al FVG (% del precio)
    defaultSlPercent: 2.0,   // SL por defecto (% del precio)
    defaultTpPercent: 6.0,   // TP por defecto (% del precio)
    minRiskReward: 1.5       // Ratio mínimo riesgo/beneficio
};

// ========================
// REDIS CONNECTION
// ========================
let redis = null;

function getRedis() {
    if (!redis) {
        redis = new Redis({
            host: REDIS_HOST,
            port: REDIS_PORT,
            maxRetriesPerRequest: 3,
            retryStrategy: (times) => Math.min(times * 100, 2000),
            enableReadyCheck: true
        });
    }
    return redis;
}

// ========================
// SMC CALCULATIONS
// ========================

/**
 * Calcula niveles de trading basados en SMC
 * 
 * @param {string} symbol - Símbolo (ej: BTCUSDT)
 * @param {string} direction - 'long' o 'short'
 * @param {number} entryPrice - Precio de entrada
 * @param {number} atrPercent - ATR como porcentaje (opcional, para fallback)
 * @returns {Promise<Object>} { sl, tp, slType, tpType, levels }
 */
async function calculateLevels(symbol, direction, entryPrice, atrPercent = null) {
    const r = getRedis();
    
    // Cargar datos SMC
    const [obsData, fvgsData, liqData] = await Promise.all([
        r.get(`smc:orderblocks:${symbol}`),
        r.get(`smc:fvgs:${symbol}`),
        r.get(`smc:liquidity:${symbol}`)
    ]);
    
    const orderBlocks = obsData ? JSON.parse(obsData) : { bullish: [], bearish: [] };
    const fvgs = fvgsData ? JSON.parse(fvgsData) : [];
    const liquidity = liqData ? JSON.parse(liqData) : { highs: [], lows: [], rangeHigh: 0, rangeLow: 0 };
    
    // Filtrar FVGs no llenados
    const activeFvgs = fvgs.filter(f => !f.filled);
    
    let sl, tp, slType, tpType;
    let levels = {
        orderBlock: null,
        fvg: null,
        liquidity: null,
        atr: null
    };
    
    // ========================
    // CALCULATE STRUCTURAL SL
    // ========================
    if (direction === 'long') {
        // Para longs: SL va por debajo del OB bullish
        const bullObs = orderBlocks.bullish
            .filter(ob => ob.top < entryPrice)
            .sort((a, b) => b.top - a.top); // Mayor top = más cercano
        
        if (bullObs.length > 0) {
            const nearestOB = bullObs[0];
            const distance = (entryPrice - nearestOB.top) / entryPrice * 100;
            
            if (distance < SMC_CONFIG.minObDistance) {
                // OB suficientemente cerca - usar como SL
                sl = nearestOB.bottom * (1 - SMC_CONFIG.slBufferPercent / 100);
                slType = 'structural';
                levels.orderBlock = nearestOB;
            }
        }
    } else {
        // Para shorts: SL va por encima del OB bearish
        const bearObs = orderBlocks.bearish
            .filter(ob => ob.bottom > entryPrice)
            .sort((a, b) => a.bottom - b.bottom); // Menor bottom = más cercano
        
        if (bearObs.length > 0) {
            const nearestOB = bearObs[0];
            const distance = (nearestOB.bottom - entryPrice) / entryPrice * 100;
            
            if (distance < SMC_CONFIG.minObDistance) {
                sl = nearestOB.top * (1 + SMC_CONFIG.slBufferPercent / 100);
                slType = 'structural';
                levels.orderBlock = nearestOB;
            }
        }
    }
    
    // Fallback: SL basado en ATR
    if (!sl) {
        const slPercent = atrPercent || SMC_CONFIG.defaultSlPercent;
        if (direction === 'long') {
            sl = entryPrice * (1 - slPercent / 100);
        } else {
            sl = entryPrice * (1 + slPercent / 100);
        }
        slType = 'atr';
        levels.atr = slPercent;
    }
    
    // ========================
    // CALCULATE TP BASED ON FVG
    // ========================
    if (direction === 'long') {
        // Para longs: TP en FVG bullish o zona de liquidez
        const bullFvgs = activeFvgs
            .filter(f => f.type === 'bullish' && f.top > entryPrice)
            .sort((a, b) => a.top - b.top); // Menor top = más cercano
        
        if (bullFvgs.length > 0) {
            const nearestFVG = bullFvgs[0];
            const distance = (nearestFVG.top - entryPrice) / entryPrice * 100;
            
            if (distance > SMC_CONFIG.minFvgDistance) {
                tp = nearestFVG.top;
                tpType = 'fvg';
                levels.fvg = nearestFVG;
            }
        }
        
        // Fallback: zona de liquidez alta
        if (!tp && liquidity.highs && liquidity.highs.length > 0) {
            const highLiquidity = liquidity.highs.sort((a, b) => b.strength - a.strength)[0];
            const distance = (highLiquidity.price - entryPrice) / entryPrice * 100;
            
            if (distance > SMC_CONFIG.minFvgDistance) {
                tp = highLiquidity.price;
                tpType = 'liquidity';
                levels.liquidity = highLiquidity;
            }
        }
    } else {
        // Para shorts: TP en FVG bearish o zona de liquidez
        const bearFvgs = activeFvgs
            .filter(f => f.type === 'bearish' && f.bottom < entryPrice)
            .sort((a, b) => b.bottom - a.bottom);
        
        if (bearFvgs.length > 0) {
            const nearestFVG = bearFvgs[0];
            const distance = (entryPrice - nearestFVG.bottom) / entryPrice * 100;
            
            if (distance > SMC_CONFIG.minFvgDistance) {
                tp = nearestFVG.bottom;
                tpType = 'fvg';
                levels.fvg = nearestFVG;
            }
        }
        
        // Fallback: zona de liquidez baja
        if (!tp && liquidity.lows && liquidity.lows.length > 0) {
            const lowLiquidity = liquidity.lows.sort((a, b) => b.strength - a.strength)[0];
            const distance = (entryPrice - lowLiquidity.price) / entryPrice * 100;
            
            if (distance > SMC_CONFIG.minFvgDistance) {
                tp = lowLiquidity.price;
                tpType = 'liquidity';
                levels.liquidity = lowLiquidity;
            }
        }
    }
    
    // Fallback: TP basado en ratio R/R
    if (!tp) {
        const risk = Math.abs(entryPrice - sl);
        tp = direction === 'long' 
            ? entryPrice + risk * SMC_CONFIG.minRiskReward
            : entryPrice - risk * SMC_CONFIG.minRiskReward;
        tpType = 'atr';
    }
    
    // Calcular risk/reward real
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

/**
 * Obtiene las zonas SMC actuales para un símbolo
 */
async function getSMCZones(symbol) {
    const r = getRedis();
    
    const [obsData, fvgsData, liqData, volData] = await Promise.all([
        r.get(`smc:orderblocks:${symbol}`),
        r.get(`smc:fvgs:${symbol}`),
        r.get(`smc:liquidity:${symbol}`),
        r.get(`smc:volume:${symbol}`)
    ]);
    
    return {
        orderBlocks: obsData ? JSON.parse(obsData) : { bullish: [], bearish: [] },
        fvgs: fvgsData ? JSON.parse(fvgsData) : [],
        liquidity: liqData ? JSON.parse(liqData) : { highs: [], lows: [] },
        volumeProfile: volData ? JSON.parse(volData) : {}
    };
}

/**
 * Calcula distancia a zonas SMC más cercanas
 */
async function getDistances(symbol, currentPrice, direction) {
    const zones = await getSMCZones(symbol);
    
    const result = {
        currentPrice,
        direction,
        bullObDistance: 999,
        bearObDistance: 999,
        bullFvgDistance: 999,
        bearFvgDistance: 999,
        bullObStrength: 0,
        bullFvgSize: 0,
        liquidityRange: 0,
        pricePosition: 0.5
    };
    
    // Distance a OB bullish
    if (direction === 'long') {
        const validObs = zones.orderBlocks.bullish.filter(ob => ob.top < currentPrice);
        if (validObs.length > 0) {
            const nearest = validObs.reduce((a, b) => a.top > b.top ? a : b);
            result.bullObDistance = (currentPrice - nearest.top) / currentPrice * 100;
            result.bullObStrength = nearest.strength;
        }
    } else {
        const validObs = zones.orderBlocks.bearish.filter(ob => ob.bottom > currentPrice);
        if (validObs.length > 0) {
            const nearest = validObs.reduce((a, b) => a.bottom < b.bottom ? a : b);
            result.bearObDistance = (nearest.bottom - currentPrice) / currentPrice * 100;
        }
    }
    
    // Distance a FVG
    const activeFvgs = zones.fvgs.filter(f => !f.filled);
    
    if (direction === 'long') {
        const validFvgs = activeFvgs.filter(f => f.type === 'bullish' && f.bottom < currentPrice);
        if (validFvgs.length > 0) {
            const nearest = validFvgs.reduce((a, b) => a.top > b.top ? a : b);
            result.bullFvgDistance = (currentPrice - nearest.bottom) / currentPrice * 100;
            result.bullFvgSize = nearest.sizePercent;
        }
    } else {
        const validFvgs = activeFvgs.filter(f => f.type === 'bearish' && f.top > currentPrice);
        if (validFvgs.length > 0) {
            const nearest = validFvgs.reduce((a, b) => a.bottom < b.bottom ? a : b);
            result.bearFvgDistance = (nearest.top - currentPrice) / currentPrice * 100;
        }
    }
    
    // Liquidity
    if (zones.liquidity.rangeHigh && zones.liquidity.rangeLow) {
        result.liquidityRange = (zones.liquidity.rangeHigh - zones.liquidity.rangeLow) / currentPrice * 100;
        result.pricePosition = (currentPrice - zones.liquidity.rangeLow) / 
                              (zones.liquidity.rangeHigh - zones.liquidity.rangeLow);
    }
    
    return result;
}

// ========================
// TEST
// ========================
async function test() {
    console.log('\x1b[36m[SMC-RISK]\x1b[0m ════════════════════════════════════════');
    
    // Test con BTC
    const btcLevels = await calculateLevels('BTCUSDT', 'long', 75000, 0.5);
    console.log(`\nBTCUSDT LONG @ 75000:`);
    console.log(`  SL: ${btcLevels.stopLoss.toFixed(2)} (${btcLevels.slType})`);
    console.log(`  TP: ${btcLevels.takeProfit.toFixed(2)} (${btcLevels.tpType})`);
    console.log(`  R/R: ${btcLevels.riskReward}`);
    
    // Test distancias
    const dist = await getDistances('BTCUSDT', 75000, 'long');
    console.log(`\nBTCUSDT Distances:`);
    console.log(`  Bull OB Distance: ${dist.bullObDistance.toFixed(2)}%`);
    console.log(`  Bull FVG Distance: ${dist.bullFvgDistance.toFixed(2)}%`);
    console.log(`  Liquidity Range: ${dist.liquidityRange.toFixed(2)}%`);
    console.log(`  Price Position: ${(dist.pricePosition * 100).toFixed(1)}%`);
    
    await getRedis().quit();
}

// Run if called directly
if (require.main === module) {
    test().catch(console.error);
}

module.exports = {
    calculateLevels,
    getSMCZones,
    getDistances,
    SMC_CONFIG
};