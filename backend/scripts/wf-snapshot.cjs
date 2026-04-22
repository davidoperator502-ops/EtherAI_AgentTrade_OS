/**
 * ETHERAI FORESIGHT - THE SNAPSHOT ENGINE
 * ====================================
 * Fase 1: Captura predicciones walk-forward cada hora
 * 
 * EJECUCIÓN: pm2 start wf-snapshot.cjs --cron "0 * * * *"
 * O CRON: 0 * * * * cd /home/davicho/EtherAI_AgentTrade_OS/backend && node scripts/wf-snapshot.cjs
 * 
 * Redis Keys:
 * - foresight:predictions:pending -> Hash de predicciones activas
 * - cognitive:atr_multiplier_sl -> StopLoss dinámico (default 1.5)
 * - cognitive:atr_multiplier_tp -> TakeProfit dinámico (default 3.0)
 * - cognitive:rsi_trigger -> RSI trigger (default 30)
 * - atr:${symbol} -> ATR actual del activo
 */

const Redis = require('ioredis');
const https = require('https');
const http = require('http');

// ========================
// CONFIGURACIÓN
// ========================
const REDIS_HOST = process.env.REDIS_HOST || '127.0.0.1';
const REDIS_PORT = parseInt(process.env.REDIS_PORT) || 6379;

const SIMULATION_AMOUNT = 100; // USD
const LOOK_AHEAD_MS = 60 * 60 * 1000; // 60 minutos

// Símbolos prioritarios (del .env o fallback)
const DEFAULT_SYMBOLS = (process.env.SYMBOLS_CRYPTO || 
    'BTCUSDT,ETHUSDT,SOLUSDT,XRPUSDT,DOGEUSDT,ADAUSDT,AVAXUSDT,LINKUSDT,BNBUSDT,TONUSDT,NEARUSDT,DOTUSDT,MATICUSDT,INJUSDT,RNDRUSDT,ARBUSDT,SUIUSDT,APTUSDT,OPUSDT,ATOMUSDT'
).split(',').slice(0, 20); // Top-20 para no saturar

// ========================
// REDIS CONNECTION
// ========================
const redis = new Redis({
    host: REDIS_HOST,
    port: REDIS_PORT,
    maxRetriesPerRequest: 3,
    retryStrategy: (times) => Math.min(times * 100, 2000),
    enableReadyCheck: true
});

redis.on('connect', () => console.log('[WF-SNAPSHOT] ✅ Redis conectado'));
redis.on('error', (err) => console.error('[WF-SNAPSHOT] ❌ Redis error:', err.message));

// ========================
// BINANCE API HELPER
// ========================
function fetchBinancePrice(symbol) {
    return new Promise((resolve, reject) => {
        // Try primary endpoint: /api/v3/ticker/24h
        const url = `https://api.binance.com/api/v3/ticker/24h?symbol=${symbol}`;
        const protocol = url.startsWith('https') ? https : http;
        
        const req = protocol.get(url, { 
            headers: { 
                'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
                'Accept': 'application/json'
            }
        }, (res) => {
            if (res.statusCode === 404) {
                // Try fallback endpoint for non-USDT pairs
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
        req.on('error', (e) => {
            fetchPriceFallback(symbol).then(resolve).catch(reject);
        });
        req.setTimeout(5000, () => { req.destroy(); fetchPriceFallback(symbol).then(resolve).catch(reject); });
    });
}

// Fallback: use ticker price endpoint
function fetchPriceFallback(symbol) {
    return new Promise((resolve, reject) => {
        const url = `https://api.binance.com/api/v3/ticker/price?symbol=${symbol}`;
        const protocol = url.startsWith('https') ? https : http;
        
        const req = protocol.get(url, { 
            headers: { 
                'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
                'Accept': 'application/json'
            }
        }, (res) => {
            if (res.statusCode >= 400) {
                return reject(new Error(`HTTP ${res.statusCode}`));
            }
            let data = '';
            res.on('data', chunk => data += chunk);
            res.on('end', () => {
                try {
                    const json = JSON.parse(data);
                    resolve(parseFloat(json.price));
                } catch (e) {
                    reject(e);
                }
            });
        });
        req.on('error', reject);
        req.setTimeout(5000, () => { req.destroy(); reject(new Error('Timeout')); });
    });
}

function fetchKlines(symbol, interval = '1h', limit = 2) {
    return new Promise((resolve, reject) => {
        const url = `https://api.binance.com/api/v3/klines?symbol=${symbol}&interval=${interval}&limit=${limit}`;
        const protocol = url.startsWith('https') ? https : http;
        
        const req = protocol.get(url, {
            headers: {
                'User-Agent': 'Mozilla/5.0',
                'Accept': 'application/json'
            }
        }, (res) => {
            if (res.statusCode >= 400) {
                return reject(new Error(`HTTP ${res.statusCode}`));
            }
            let data = '';
            res.on('data', chunk => data += chunk);
            res.on('end', () => {
                try {
                    const klines = JSON.parse(data);
                    if (!klines || klines.length === 0) {
                        return reject(new Error('Sin datos'));
                    }
                    // Return [openTime, open, high, low, close, volume, ...]
                    const last = klines[klines.length - 1];
                    resolve({
                        open: parseFloat(last[1]),
                        high: parseFloat(last[2]),
                        low: parseFloat(last[3]),
                        close: parseFloat(last[4]),
                        volume: parseFloat(last[5])
                    });
                } catch (e) {
                    reject(e);
                }
            });
        });
        req.on('error', reject);
        req.setTimeout(5000, () => { req.destroy(); reject(new Error('Timeout')); });
    });
}

// ========================
// GENÉTICA Fetcher
// ========================
async function fetchGenetics() {
    const defaults = {
        atr_multiplier_sl: 1.5,
        atr_multiplier_tp: 3.0,
        rsi_trigger: 30
    };
    
    try {
        const sl = await redis.get('cognitive:atr_multiplier_sl');
        const tp = await redis.get('cognitive:atr_multiplier_tp');
        const rsi = await redis.get('cognitive:rsi_trigger');
        
        if (sl) defaults.atr_multiplier_sl = parseFloat(sl);
        if (tp) defaults.atr_multiplier_tp = parseFloat(tp);
        if (rsi) defaults.rsi_trigger = parseFloat(rsi);
    } catch (e) {
        console.warn('[WF-SNAPSHOT] ⚠️ Error leyendo genética, usando defaults:', e.message);
    }
    
    return defaults;
}

// ========================
// ATR Fetcher
// ========================
async function fetchATR(symbol, price) {
    // 1. Try Redis cache
    const cached = await redis.get(`atr:${symbol}`);
    if (cached && parseFloat(cached) > 0) {
        return parseFloat(cached);
    }
    
    // 2. Calculate from klines (approx 14 periods)
    try {
        const klines = await fetchKlines(symbol, '1h', 15);
        // Calculate ATR manually
        let atrSum = 0;
        for (let i = 1; i < klines.length; i++) {
            const prev = klines[i - 1];
            const curr = klines[i];
            const high = parseFloat(curr[2]);
            const low = parseFloat(curr[3]);
            const prevClose = parseFloat(prev[4]);
            const tr = Math.max(
                high - low,
                Math.abs(high - prevClose),
                Math.abs(low - prevClose)
            );
            atrSum += tr;
        }
        const atr = atrSum / 14;
        
        // Cache it
        if (atr > 0) {
            await redis.set(`atr:${symbol}`, atr.toFixed(6), 'EX', 3600);
        }
        return atr;
    } catch (e) {
        // Fallback: 2% ATR estimation
        return price * 0.02;
    }
}

// ========================
// SMC Filter Logic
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
            const lastSweep = sweeps[0]; // El más reciente o fuerte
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
        console.warn(`[WF-SNAPSHOT] ⚠️ Error SMC para ${symbol}:`, e.message);
        return null;
    }
}

// ========================
// MAIN SNAPSHOT LOGIC
// ========================
async function createSnapshot() {
    const timestamp = Date.now();
    const snapshotId = `wf_${timestamp}`;
    
    console.log(`\n[WF-SNAPSHOT] ═══════════════════════════════════════════`);
    console.log(`[WF-SNAPSHOT] 🕐 Snapshot ID: ${snapshotId}`);
    console.log(`[WF-SNAPSHOT] 🕒 Hora: ${new Date(timestamp).toISOString()}`);
    
    // Fetch Genética actual
    const genetics = await fetchGenetics();
    console.log(`[WF-SNAPSHOT] 🧬 Genética: SL×${genetics.atr_multiplier_sl} | TP×${genetics.atr_multiplier_tp} | RSI:${genetics.rsi_trigger}`);
    
    const predictions = [];
    const pipeline = redis.pipeline();
    let setupsFound = 0;
    
    for (const symbol of DEFAULT_SYMBOLS) {
        try {
            // Get current price
            const price = await fetchBinancePrice(symbol);
            if (!price || price <= 0) continue;

            // --- INYECCIÓN FASE 2: SMC FILTER ---
            const smcSetup = await getSMCDirection(symbol, price);
            
            if (!smcSetup) {
                // Omitir si no hay Smart Money setup claro
                continue; 
            }
            
            setupsFound++;
            const { direction, reason } = smcSetup;
            
            // Get ATR
            const atr = await fetchATR(symbol, price);
            
            // Calculate virtual levels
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
            
            // Calculate expected target
            const expectedMove = direction === 'LONG' ? tpDistance : -tpDistance;
            const expectedPrice = price + expectedMove;
            
            const prediction = {
                snapshotId,
                symbol,
                timestamp,
                direction,
                reason, // Guardamos por qué se tomó el trade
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
            
            // Store in Redis hash
            const key = `foresight:predictions:pending`;
            pipeline.hset(key, snapshotId + ':' + symbol, JSON.stringify(prediction));
            
            console.log(`[WF-SNAPSHOT]   ${symbol} | ${direction} (${reason}) | Price: ${price.toFixed(2)} | TP:${virtualTP.toFixed(2)} | SL:${virtualSL.toFixed(2)}`);
            
        } catch (e) {
            console.warn(`[WF-SNAPSHOT]   ${symbol} ⚠️ ${e.message}`);
        }
    }
    
    if (predictions.length > 0) {
        // Execute pipeline
        await pipeline.exec();
        
        // Also store metadata
        await redis.hset('foresight:snapshots', snapshotId, JSON.stringify({
            timestamp,
            symbolCount: predictions.length,
            genetics,
            status: 'CREATED',
            phase: 'SMART_MONEY'
        }));
        
        console.log(`[WF-SNAPSHOT] ✅ ${predictions.length} predicciones SMC guardadas en Redis`);
    } else {
        console.log(`[WF-SNAPSHOT] ⚠️ No se encontraron setups SMC válidos en este ciclo (${DEFAULT_SYMBOLS.length} analizados)`);
    }
    
    return predictions;
}

// ========================
// CLI MODE (Cron)
// ========================
async function main() {
    console.log('[WF-SNAPSHOT] 🚀 Iniciando Snapshot Engine...');
    
    try {
        await createSnapshot();
        console.log('[WF-SNAPSHOT] ✅ Snapshot completado');
    } catch (e) {
        console.error('[WF-SNAPSHOT] ❌ Error:', e.message);
        process.exit(1);
    }
    
    // Exit cleanly
    await redis.quit();
    process.exit(0);
}

// Run if called directly
if (require.main === module) {
    main();
}

module.exports = { createSnapshot, fetchGenetics, fetchATR };