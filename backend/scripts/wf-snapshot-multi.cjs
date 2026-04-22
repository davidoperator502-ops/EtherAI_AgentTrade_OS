/**
 * ETHERAI FORESIGHT - MULTI-TIMEFRAME SNAPSHOT
 * ==============================================
 * Versión configurable para múltiples timeframes
 * 
 * Usage: node scripts/wf-snapshot-multi.cjs [timeframe]
 * timeframes: 1h, 4h, 1d, 1w
 * 
 * Ejemplos:
 *   node scripts/wf-snapshot-multi.cjs 4h
 *   node scripts/wf-snapshot-multi.cjs 1d
 */

const Redis = require('ioredis');
const https = require('https');
const http = require('http');

// ========================
// CONFIGURACIÓN
// ========================
const REDIS_HOST = process.env.REDIS_HOST || '127.0.0.1';
const REDIS_PORT = parseInt(process.env.REDIS_PORT) || 6379;
const SIMULATION_AMOUNT = 100;

const TIMEFRAMES = {
    '1h': 60 * 60 * 1000,
    '4h': 4 * 60 * 60 * 1000,
    '1d': 24 * 60 * 60 * 1000,
    '1w': 7 * 24 * 60 * 60 * 1000
};

const TIMEFRAME = process.argv[2] || '1h';
const LOOK_AHEAD_MS = TIMEFRAMES[TIMEFRAME] || TIMEFRAMES['1h'];

const DEFAULT_SYMBOLS = (process.env.SYMBOLS_CRYPTO || 
    'BTCUSDT,ETHUSDT,SOLUSDT,XRPUSDT,DOGEUSDT,ADAUSDT,AVAXUSDT,LINKUSDT,BNBUSDT,TONUSDT,NEARUSDT,DOTUSDT,MATICUSDT,INJUSDT,RNDRUSDT,ARBUSDT,SUIUSDT,APTUSDT,OPUSDT,ATOMUSDT'
).split(',').slice(0, 20);

const redis = new Redis({
    host: REDIS_HOST,
    port: REDIS_PORT,
    maxRetriesPerRequest: 3,
    retryStrategy: (times) => Math.min(times * 100, 2000),
    enableReadyCheck: true
});

redis.on('connect', () => console.log(`[WF-SNAPSHOT-${TIMEFRAME}] ✅ Redis conectado`));
redis.on('error', (err) => console.error(`[WF-SNAPSHOT-${TIMEFRAME}] ❌ Redis error:`, err.message));

// ========================
// BINANCE API
// ========================
function fetchBinancePrice(symbol) {
    return new Promise((resolve, reject) => {
        const url = `https://api.binance.com/api/v3/ticker/24h?symbol=${symbol}`;
        const protocol = url.startsWith('https') ? https : http;
        
        const req = protocol.get(url, { 
            headers: { 
                'User-Agent': 'Mozilla/5.0',
                'Accept': 'application/json'
            }
        }, (res) => {
            if (res.statusCode === 404) {
                return fetchPriceFallback(symbol).then(resolve).catch(reject);
            }
            if (res.statusCode >= 400) {
                return reject(new Error(`HTTP ${res.statusCode}`));
            }
            let data = '';
            res.on('data', chunk => data += chunk);
            res.on('end', () => {
                try {
                    const json = JSON.parse(data);
                    resolve(parseFloat(json.lastPrice));
                } catch (e) {
                    fetchPriceFallback(symbol).then(resolve).catch(reject);
                }
            });
        });
        req.on('error', () => fetchPriceFallback(symbol).then(resolve).catch(reject));
        req.setTimeout(5000, () => { req.destroy(); fetchPriceFallback(symbol).then(resolve).catch(reject); });
    });
}

function fetchPriceFallback(symbol) {
    return new Promise((resolve, reject) => {
        const url = `https://api.binance.com/api/v3/ticker/price?symbol=${symbol}`;
        const protocol = url.startsWith('https') ? https : http;
        
        const req = protocol.get(url, { 
            headers: { 
                'User-Agent': 'Mozilla/5.0',
                'Accept': 'application/json'
            }
        }, (res) => {
            if (res.statusCode >= 400) return reject(new Error(`HTTP ${res.statusCode}`));
            let data = '';
            res.on('data', chunk => data += chunk);
            res.on('end', () => {
                try {
                    resolve(parseFloat(JSON.parse(data).price));
                } catch (e) { reject(e); }
            });
        });
        req.on('error', reject);
        req.setTimeout(5000, () => { req.destroy(); reject(new Error('Timeout')); });
    });
}

async function fetchATR(symbol, price) {
    const cached = await redis.get(`atr:${symbol}`);
    if (cached && parseFloat(cached) > 0) return parseFloat(cached);
    return price * 0.02;
}

async function fetchGenetics() {
    const defaults = { atr_multiplier_sl: 1.5, atr_multiplier_tp: 3.0, rsi_trigger: 30 };
    try {
        const sl = await redis.get('cognitive:atr_multiplier_sl');
        const tp = await redis.get('cognitive:atr_multiplier_tp');
        const rsi = await redis.get('cognitive:rsi_trigger');
        if (sl) defaults.atr_multiplier_sl = parseFloat(sl);
        if (tp) defaults.atr_multiplier_tp = parseFloat(tp);
        if (rsi) defaults.rsi_trigger = parseFloat(rsi);
    } catch (e) { console.warn(`[WF-SNAPSHOT-${TIMEFRAME}] ⚠️ Genetics fallback`); }
    return defaults;
}

// ========================
// SMC Filter Logic (ported from wf-snapshot.cjs)
// ========================
async function getSMCDirection(symbol, currentPrice) {
    try {
        const sweepData = await redis.get(`smc:sweeps:${symbol}`);
        const obData = await redis.get(`smc:orderblocks:${symbol}`);
        const fvgData = await redis.get(`smc:fvgs:${symbol}`);

        if (!sweepData && !obData && !fvgData) return null;

        const sweeps = sweepData ? JSON.parse(sweepData) : [];
        const obs = obData ? JSON.parse(obData) : { bullish: [], bearish: [] };
        const fvgs = fvgData ? JSON.parse(fvgData) : [];

        // 1. PRIORIDAD MÁXIMA: Liquidity Sweeps (Sniper Entry)
        if (sweeps.length > 0) {
            const lastSweep = sweeps[0];
            if (lastSweep.type === 'bullish_sweep') {
                return { direction: 'LONG', reason: '🏹 SNIPER: Bullish Liquidity Sweep' };
            } else if (lastSweep.type === 'bearish_sweep') {
                return { direction: 'SHORT', reason: '🏹 SNIPER: Bearish Liquidity Sweep' };
            }
        }

        // 2. Check Bullish Order Blocks (Demand)
        for (const ob of obs.bullish) {
            if (currentPrice >= ob.bottom * 0.998 && currentPrice <= ob.top * 1.005) {
                return { direction: 'LONG', reason: 'Bullish Order Block' };
            }
        }

        // 3. Check Bearish Order Blocks (Supply)
        for (const ob of obs.bearish) {
            if (currentPrice >= ob.bottom * 0.995 && currentPrice <= ob.top * 1.002) {
                return { direction: 'SHORT', reason: 'Bearish Order Block' };
            }
        }

        // 4. Check FVGs (Fair Value Gaps)
        for (const fvg of fvgs) {
            if (fvg.filled) continue;
            if (fvg.type === 'bullish' && currentPrice <= fvg.top && currentPrice >= fvg.bottom) {
                return { direction: 'LONG', reason: 'Bullish FVG' };
            }
            if (fvg.type === 'bearish' && currentPrice >= fvg.bottom && currentPrice <= fvg.top) {
                return { direction: 'SHORT', reason: 'Bearish FVG' };
            }
        }

        return null; // No SMC setup found
    } catch (e) {
        console.warn(`[WF-SNAPSHOT-${TIMEFRAME}] ⚠️ Error SMC para ${symbol}:`, e.message);
        return null;
    }
}

async function createSnapshot() {
    const timestamp = Date.now();
    const snapshotId = `wf_${TIMEFRAME}_${timestamp}`;
    
    console.log(`\n[WF-SNAPSHOT-${TIMEFRAME}] ═══════════════════════════════════════════`);
    console.log(`[WF-SNAPSHOT-${TIMEFRAME}] 🕐 ${TIMEFRAME.toUpperCase()} Snapshot: ${snapshotId}`);
    console.log(`[WF-SNAPSHOT-${TIMEFRAME}] 🕒 ${new Date(timestamp).toISOString()}`);
    
    const genetics = await fetchGenetics();
    console.log(`[WF-SNAPSHOT-${TIMEFRAME}] 🧬 Genética: SL×${genetics.atr_multiplier_sl} | TP×${genetics.atr_multiplier_tp}`);
    
    const predictions = [];
    const pipeline = redis.pipeline();
    const redisKey = `foresight:predictions:pending:${TIMEFRAME}`;
    let setupsFound = 0;
    
    for (const symbol of DEFAULT_SYMBOLS) {
        try {
            const price = await fetchBinancePrice(symbol);
            if (!price || price <= 0) continue;
            
            // --- SMC FILTER (replaces coin-flip) ---
            const smcSetup = await getSMCDirection(symbol, price);
            
            if (!smcSetup) {
                // Skip symbols with no Smart Money setup
                continue;
            }
            
            setupsFound++;
            const { direction, reason } = smcSetup;
            
            const atr = await fetchATR(symbol, price);
            const slDistance = atr * genetics.atr_multiplier_sl;
            const tpDistance = atr * genetics.atr_multiplier_tp;
            
            const virtualEntry = price;
            let virtualSL, virtualTP;
            
            if (direction === 'LONG') {
                virtualSL = price - slDistance;
                virtualTP = price + tpDistance;
            } else {
                virtualSL = price + slDistance;
                virtualTP = price - tpDistance;
            }
            
            const expectedMove = direction === 'LONG' ? tpDistance : -tpDistance;
            const expectedPrice = price + expectedMove;
            
            const prediction = {
                snapshotId,
                symbol,
                timeframe: TIMEFRAME,
                timestamp,
                direction,
                reason,
                entryPrice: price,
                atr: atr.toFixed(6),
                slPrice: virtualSL.toFixed(6),
                tpPrice: virtualTP.toFixed(6),
                expectedPrice: expectedPrice.toFixed(6),
                expectedMove: expectedMove.toFixed(6),
                stopLossMult: genetics.atr_multiplier_sl,
                takeProfitMult: genetics.atr_multiplier_tp,
                simulationAmount: SIMULATION_AMOUNT,
                targetTimestamp: timestamp + LOOK_AHEAD_MS,
                status: 'PENDING'
            };
            
            predictions.push(prediction);
            pipeline.hset(redisKey, snapshotId + ':' + symbol, JSON.stringify(prediction));
            
            console.log(`[WF-SNAPSHOT-${TIMEFRAME}]   ${symbol} | ${direction} (${reason}) | ${price.toFixed(2)} | TP:${virtualTP.toFixed(2)}`);
            
        } catch (e) {
            console.warn(`[WF-SNAPSHOT-${TIMEFRAME}]   ${symbol} ⚠️ ${e.message}`);
        }
    }
    
    if (predictions.length > 0) {
        await pipeline.exec();
        console.log(`[WF-SNAPSHOT-${TIMEFRAME}] ✅ ${predictions.length} predicciones guardadas`);
    }
    
    return predictions;
}

async function main() {
    console.log(`[WF-SNAPSHOT-${TIMEFRAME}] 🚀 Iniciando ${TIMEFRAME.toUpperCase()} Snapshot...`);
    
    try {
        await createSnapshot();
        console.log(`[WF-SNAPSHOT-${TIMEFRAME}] ✅ Completado`);
    } catch (e) {
        console.error(`[WF-SNAPSHOT-${TIMEFRAME}] ❌ Error: ${e.message}`);
    }
    
    await redis.quit();
    process.exit(0);
}

if (require.main === module) {
    main();
}