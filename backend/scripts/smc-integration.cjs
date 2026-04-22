/**
 * ETHERAI FORESIGHT - SMC Integration Module
 * ===========================================
 * Integración SMC con RiskManager existente
 * 
 * Este módulo lee las zonas SMC desde Redis y proporciona
 * niveles de SL/TP alternativos basados en estructura del mercado
 * 
 * Uso desde RiskManager:
 *   import { getSMCSignal } from './smc-integration.js';
 *   const smcLevels = await getSMCSignal(symbol, direction, entryPrice);
 */

const Redis = require('ioredis');
const https = require('https');

// ========================
// CONFIGURATION
// ========================
const REDIS_HOST = process.env.REDIS_HOST || '127.0.0.1';
const REDIS_PORT = parseInt(process.env.REDIS_PORT) || 6379;

const CONFIG = {
    useSMC: process.env.USE_SMC !== 'false',  // Default: ON (set USE_SMC=false to disable)
    smcPriority: parseFloat(process.env.SMC_PRIORITY) || 0.7,  // 70% peso para SMC
    atrPriority: parseFloat(process.env.ATR_PRIORITY) || 0.3,    // 30% peso para ATR
    slBufferPercent: 0.5,
    minObDistance: 3.0,      // % del precio
    minFvgDistance: 2.0,     // % del precio
    defaultSlPercent: 2.0,
    defaultTpPercent: 6.0,
    minRiskReward: 1.5
};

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

/**
 * Obtiene niveles SMC para un símbolo
 */
async function getSMCLevels(symbol) {
    const r = getRedis();
    
    const [obsData, fvgsData, liqData] = await Promise.all([
        r.get(`smc:orderblocks:${symbol}`),
        r.get(`smc:fvgs:${symbol}`),
        r.get(`smc:liquidity:${symbol}`)
    ]);
    
    return {
        orderBlocks: obsData ? JSON.parse(obsData) : { bullish: [], bearish: [] },
        fvgs: fvgsData ? JSON.parse(fvgsData) : [],
        liquidity: liqData ? JSON.parse(liqData) : { highs: [], lows: [], rangeHigh: 0, rangeLow: 0 }
    };
}

/**
 * Calcula niveles de trading usando SMC
 */
async function calculateSMCSignal(symbol, direction, entryPrice) {
    if (!CONFIG.useSMC) {
        return null;
    }
    
    try {
        const smcData = await getSMCLevels(symbol);
        
        const activeFvgs = smcData.fvgs.filter(f => !f.filled);
        
        let sl = null, tp = null;
        let slSource = null;
        
        // ========================
        // CALCULATE SL - Estructural
        // ========================
        if (direction === 'long') {
            const bullObs = smcData.orderBlocks.bullish
                .filter(ob => ob.top < entryPrice)
                .sort((a, b) => b.top - a.top);
            
            if (bullObs.length > 0) {
                const nearestOB = bullObs[0];
                const distance = (entryPrice - nearestOB.top) / entryPrice * 100;
                
                if (distance < CONFIG.minObDistance) {
                    sl = nearestOB.bottom * (1 - CONFIG.slBufferPercent / 100);
                    slSource = 'SMC_OB';
                }
            }
        } else {
            const bearObs = smcData.orderBlocks.bearish
                .filter(ob => ob.bottom > entryPrice)
                .sort((a, b) => a.bottom - b.bottom);
            
            if (bearObs.length > 0) {
                const nearestOB = bearObs[0];
                const distance = (nearestOB.bottom - entryPrice) / entryPrice * 100;
                
                if (distance < CONFIG.minObDistance) {
                    sl = nearestOB.top * (1 + CONFIG.slBufferPercent / 100);
                    slSource = 'SMC_OB';
                }
            }
        }
        
        // ========================
        // CALCULATE TP - FVG
        // ========================
        if (direction === 'long') {
            const bullFvgs = activeFvgs
                .filter(f => f.type === 'bullish' && f.top > entryPrice)
                .sort((a, b) => a.top - b.top);
            
            if (bullFvgs.length > 0) {
                const nearestFVG = bullFvgs[0];
                const distance = (nearestFVG.top - entryPrice) / entryPrice * 100;
                
                if (distance > CONFIG.minFvgDistance) {
                    tp = nearestFVG.top;
                }
            }
            
            if (!tp && smcData.liquidity.highs && smcData.liquidity.highs.length > 0) {
                const highLiq = smcData.liquidity.highs.sort((a, b) => b.strength - a.strength)[0];
                tp = highLiq.price;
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
                }
            }
            
            if (!tp && smcData.liquidity.lows && smcData.liquidity.lows.length > 0) {
                const lowLiq = smcData.liquidity.lows.sort((a, b) => b.strength - a.strength)[0];
                tp = lowLiq.price;
            }
        }
        
        // Fallback TP si no hay FVG
        if (!tp) {
            const risk = CONFIG.defaultSlPercent;
            tp = direction === 'long'
                ? entryPrice * (1 + risk * CONFIG.minRiskReward / 100)
                : entryPrice * (1 - risk * CONFIG.minRiskReward / 100);
        }
        
        // Calcular R/R
        const risk = Math.abs(entryPrice - sl);
        const reward = Math.abs(tp - entryPrice);
        const riskReward = reward / risk;
        
        return {
            symbol,
            direction,
            entryPrice,
            stopLoss: sl,
            takeProfit: tp,
            slSource: slSource || 'SMC_DEFAULT',
            riskReward: riskReward.toFixed(2),
            smcActive: true
        };
        
    } catch (e) {
        console.error('[SMC-INTEGRATION] Error:', e.message);
        return null;
    }
}

/**
 * Combina señales SMC con ATR
 * Retorna la mejor opción basada en configuración
 */
async function getSMCSignal(symbol, direction, entryPrice, atrLevels = null) {
    // Obtener niveles SMC
    const smcLevels = await calculateSMCSignal(symbol, direction, entryPrice);
    
    if (!smcLevels || !smcLevels.stopLoss) {
        // No hay datos SMC, usar ATR
        return atrLevels;
    }
    
    // Comparar y elegir mejor opción
    if (atrLevels) {
        const atrSL = parseFloat(atrLevels.stopLoss);
        const smcSL = smcLevels.stopLoss;
        
        // Para LONG: elegir SL más lejano (más seguro)
        // Para SHORT: elegir SL más cercano (más seguro)
        let chosenSL, chosenTP, chosenSource;
        
        if (direction === 'long') {
            if (smcSL < atrSL) {
                // SMC SL es más abajo = más seguro
                chosenSL = smcSL;
                chosenTP = smcLevels.takeProfit;
                chosenSource = 'SMC';
            } else {
                chosenSL = atrSL;
                chosenTP = atrLevels.takeProfit;
                chosenSource = 'ATR';
            }
        } else {
            if (smcSL > atrSL) {
                // SMC SL es más arriba = más seguro
                chosenSL = smcSL;
                chosenTP = smcLevels.takeProfit;
                chosenSource = 'SMC';
            } else {
                chosenSL = atrSL;
                chosenTP = atrLevels.takeProfit;
                chosenSource = 'ATR';
            }
        }
        
        // Calcular R/R
        const risk = Math.abs(entryPrice - chosenSL);
        const reward = Math.abs(chosenTP - entryPrice);
        const riskReward = reward / risk;
        
        return {
            ...atrLevels,
            stopLoss: chosenSL.toFixed(6),
            takeProfit: chosenTP.toFixed(6),
            slSource: chosenSource,
            smcActive: smcLevels.smcActive,
            riskReward: riskReward.toFixed(2)
        };
    }
    
    return smcLevels;
}

/**
 * Obtiene las zonas SMC actuales para un símbolo
 */
async function getMarketStructure(symbol) {
    const smcData = await getSMCLevels(symbol);
    
    const activeFvgs = smcData.fvgs.filter(f => !f.filled);
    
    return {
        symbol,
        orderBlocks: {
            bullish: smcData.orderBlocks.bullish.length,
            bearish: smcData.orderBlocks.bearish.length,
            nearestBull: smcData.orderBlocks.bullish[0] || null,
            nearestBear: smcData.orderBlocks.bearish[0] || null
        },
        fvgs: {
            bullish: activeFvgs.filter(f => f.type === 'bullish').length,
            bearish: activeFvgs.filter(f => f.type === 'bearish').length,
            nearestBull: activeFvgs.find(f => f.type === 'bullish') || null,
            nearestBear: activeFvgs.find(f => f.type === 'bearish') || null
        },
        liquidity: smcData.liquidity
    };
}

// Test
async function test() {
    console.log('\x1b[36m[SMC-INTEGRATION]\x1b[0m ════════════════════════════════════');
    
    // Test con ETH (tiene Order Blocks)
    const ethStructure = await getMarketStructure('ETHUSDT');
    console.log(`\nETHUSDT Market Structure:`);
    console.log(`  Order Blocks: ${ethStructure.orderBlocks.bullish} bullish, ${ethStructure.orderBlocks.bearish} bearish`);
    console.log(`  FVGs: ${ethStructure.fvgs.bullish} bullish, ${ethStructure.fvgs.bearish} bearish`);
    
    // Test signal
    const signal = await calculateSMCSignal('ETHUSDT', 'long', 2310);
    if (signal && signal.stopLoss) {
        console.log(`\nETHUSDT LONG @ 2310:`);
        console.log(`  SL: ${signal.stopLoss.toFixed(2)} (${signal.slSource})`);
        console.log(`  TP: ${signal.takeProfit.toFixed(2)}`);
        console.log(`  R/R: ${signal.riskReward}`);
    } else {
        console.log(`\nNo SMC signal available (fallback to ATR)`);
    }
    
    await getRedis().quit();
}

if (require.main === module) {
    test().catch(console.error);
}

module.exports = {
    getSMCSignal,
    calculateSMCSignal,
    getMarketStructure,
    getSMCLevels,
    CONFIG
};