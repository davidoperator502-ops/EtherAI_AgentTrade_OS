/**
 * ETHERAI FORESIGHT - ORDER FLOW MODULE (SMC Phase)
 * ===============================================
 * Descarga datos OHLCV para detectar Order Blocks y Fair Value Gaps
 * 
 * EJECUCIÓN: pm2 start wf-orderflow.cjs
 * O: node scripts/wf-orderflow.cjs
 * 
 * Redis Keys:
 * - smc:history:{symbol} -> Array de velas OHLCV (últimas 50)
 * - smc:orderblocks:{symbol} -> Order Blocks detectados
 * - smc:fvgs:{symbol} -> Fair Value Gaps activos
 * - smc:liquidity:{symbol} -> Zonas de liquidez
 * - smc:sweeps:{symbol} -> Liquidity Sweeps detectados
 * 
 * Frequency: Cada 5 minutos
 */

const Redis = require('ioredis');
const https = require('https');
const http = require('http');

// ========================
// CONFIGURACIÓN
// ========================
const REDIS_HOST = process.env.REDIS_HOST || '127.0.0.1';
const REDIS_PORT = parseInt(process.env.REDIS_PORT) || 6379;

// Configuración de velas
const CONFIG = {
    LOOKBACK_CANDLES: 50,      // 50 velas hacia atrás (mínimo 20 para OB)
    INTERVAL: '15m',           // Timeframe de análisis
    REFRESH_MS: 5 * 60 * 1000 // 5 minutos
};

// Símbolos a monitorear
const DEFAULT_SYMBOLS = (process.env.SYMBOLS_CRYPTO || 
    'BTCUSDT,ETHUSDT,SOLUSDT,XRPUSDT,DOGEUSDT,ADAUSDT,AVAXUSDT,LINKUSDT,BNBUSDT,DOTUSDT'
).split(',').slice(0, 10);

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

redis.on('connect', () => console.log('\x1b[32m[WF-ORDERFLOW]\x1b[0m ✅ Redis conectado'));
redis.on('error', (err) => console.error('\x1b[31m[WF-ORDERFLOW]\x1b[0m ❌ Redis error:', err.message));

// ========================
// BINANCE API - FETCH KLINES
// ========================
function fetchKlines(symbol, interval, limit) {
    return new Promise((resolve, reject) => {
        const url = `https://api.binance.com/api/v3/klines?symbol=${symbol}&interval=${interval}&limit=${limit}`;
        
        const req = https.get(url, {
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
                    const klines = JSON.parse(data);
                    if (!klines || klines.length === 0) {
                        return reject(new Error('Sin datos de velas'));
                    }
                    // Parse a formato normalizado
                    const candles = klines.map(k => ({
                        time: k[0],
                        open: parseFloat(k[1]),
                        high: parseFloat(k[2]),
                        low: parseFloat(k[3]),
                        close: parseFloat(k[4]),
                        volume: parseFloat(k[5]),
                        closed: true
                    }));
                    resolve(candles);
                } catch (e) {
                    reject(e);
                }
            });
        });
        req.on('error', reject);
        req.setTimeout(10000, () => { req.destroy(); reject(new Error('Timeout')); });
    });
}

// ========================
// ORDER BLOCK DETECTION
// ========================
function detectOrderBlocks(candles) {
    /**
     * Detecta Order Blocks según criterios SMC:
     * 
     * Bullish OB: Vela bullish -> Vela siguiente bearish + Gap down + Alto volumen
     * Bearish OB: Vela bearish -> Vela siguiente bullish + Gap up + Alto volumen
     */
    const bullishObs = [];
    const bearishObs = [];
    
    // Calcular volumen promedio (EMA de 20)
    const volumes = candles.map(c => c.volume);
    const avgVolume = volumes.slice(-20).reduce((a, b) => a + b, 0) / Math.min(20, volumes.length);
    const volumeThreshold = avgVolume * 1.5;
    
    for (let i = 0; i < candles.length - 5; i++) {
        const current = candles[i];
        const next = candles[i + 1];
        
        // Determinar dirección de vela
        const currentBullish = current.close > current.open;
        const nextBullish = next.close > next.open;
        
        // Bullish Order Block
        if (currentBullish && !nextBullish && current.close < next.open) {
            // Verificar volumen alto
            if (current.volume > volumeThreshold) {
                // Verificar que hubo estructura rota después (precio subió por encima del OB)
                let structureBroken = false;
                for (let j = i + 1; j < Math.min(i + 6, candles.length); j++) {
                    if (candles[j].close > current.high) {
                        structureBroken = true;
                        break;
                    }
                }
                
                if (structureBroken) {
                    bullishObs.push({
                        id: `ob_bull_${current.time}`,
                        timestamp: current.time,
                        index: i,
                        direction: 'bullish',
                        top: current.high,
                        bottom: current.low,
                        volume: current.volume,
                        strength: Math.min(current.volume / (avgVolume * 3), 1)
                    });
                }
            }
        }
        
        // Bearish Order Block
        if (!currentBullish && nextBullish && current.close > next.open) {
            // Verificar volumen alto
            if (current.volume > volumeThreshold) {
                // Verificar que hubo estructura rota después (precio cayó por debajo del OB)
                let structureBroken = false;
                for (let j = i + 1; j < Math.min(i + 6, candles.length); j++) {
                    if (candles[j].close < current.low) {
                        structureBroken = true;
                        break;
                    }
                }
                
                if (structureBroken) {
                    bearishObs.push({
                        id: `ob_bear_${current.time}`,
                        timestamp: current.time,
                        index: i,
                        direction: 'bearish',
                        top: current.high,
                        bottom: current.low,
                        volume: current.volume,
                        strength: Math.min(current.volume / (avgVolume * 3), 1)
                    });
                }
            }
        }
    }
    
    // Ordenar por fuerza (más fuerte primero) y limitar a 10
    bullishObs.sort((a, b) => b.strength - a.strength);
    bearishObs.sort((a, b) => b.strength - a.strength);
    
    return {
        bullish: bullishObs.slice(0, 10),
        bearish: bearishObs.slice(0, 10)
    };
}

// ========================
// FAIR VALUE GAP DETECTION
// ========================
function detectFVGs(candles) {
    /**
     * Detecta Fair Value Gaps:
     * 
     * Bullish FVG: C[i-2].low > C[i].high (gap up entre velas)
     * Bearish FVG: C[i-2].high < C[i].low (gap down entre velas)
     */
    const fvgs = [];
    
    for (let i = 2; i < candles.length; i++) {
        const prev2 = candles[i - 2];
        const current = candles[i];
        
        // Bullish FVG: Gap up
        if (prev2.low > current.high) {
            const size = prev2.low - current.high;
            const sizePercent = (size / current.close) * 100;
            
            if (sizePercent >= 0.1) { // Mínimo 0.1%
                fvgs.push({
                    id: `fvg_bull_${current.time}`,
                    timestamp: current.time,
                    index: i,
                    type: 'bullish',
                    top: prev2.low,
                    bottom: current.high,
                    size: size,
                    sizePercent: sizePercent,
                    filled: false,
                    midPoint: (prev2.low + current.high) / 2
                });
            }
        }
        
        // Bearish FVG: Gap down
        if (prev2.high < current.low) {
            const size = current.low - prev2.high;
            const sizePercent = (size / current.close) * 100;
            
            if (sizePercent >= 0.1) {
                fvgs.push({
                    id: `fvg_bear_${current.time}`,
                    timestamp: current.time,
                    index: i,
                    type: 'bearish',
                    top: current.low,
                    bottom: prev2.high,
                    size: size,
                    sizePercent: sizePercent,
                    filled: false,
                    midPoint: (current.low + prev2.high) / 2
                });
            }
        }
    }
    
    // Marcar FVGs que ya fueron llenados por el precio actual
    const currentPrice = candles[candles.length - 1].close;
    
    for (const fvg of fvgs) {
        if (fvg.type === 'bullish' && currentPrice <= fvg.bottom) {
            fvg.filled = true;
        } else if (fvg.type === 'bearish' && currentPrice >= fvg.top) {
            fvg.filled = true;
        }
    }
    
    // Ordenar por tamaño (mayor primero) y limitar a 10
    fvgs.sort((a, b) => b.sizePercent - a.sizePercent);
    
    return fvgs.slice(0, 10);
}

// ========================
// LIQUIDITY ZONES DETECTION
// ========================
function detectLiquidityZones(candles) {
    /**
     * Detecta zonas de liquidez (swing highs/lows)
     */
    const highs = [];
    const lows = [];
    
    for (let i = 1; i < candles.length - 1; i++) {
        const prev = candles[i - 1];
        const curr = candles[i];
        const next = candles[i + 1];
        
        // Swing High
        if (curr.high > prev.high && curr.high > next.high) {
            highs.push({
                price: curr.high,
                time: curr.time,
                index: i
            });
        }
        
        // Swing Low
        if (curr.low < prev.low && curr.low < next.low) {
            lows.push({
                price: curr.low,
                time: curr.time,
                index: i
            });
        }
    }
    
    // Cluster zonas cercanas (dentro del 0.2%)
    const clusteredHighs = clusterZones(highs);
    const clusteredLows = clusterZones(lows);
    
    return {
        highs: clusteredHighs.slice(0, 5),
        lows: clusteredLows.slice(0, 5),
        rangeHigh: Math.max(...candles.map(c => c.high)),
        rangeLow: Math.min(...candles.map(c => c.low))
    };
}

function clusterZones(levels, threshold = 0.002) {
    if (levels.length === 0) return [];
    
    levels = [...levels].sort((a, b) => a.price - b.price);
    const clusters = [];
    let currentCluster = [levels[0]];
    
    for (let i = 1; i < levels.length; i++) {
        const diff = (levels[i].price - currentCluster[currentCluster.length - 1].price) / currentCluster[currentCluster.length - 1].price;
        
        if (diff < threshold) {
            currentCluster.push(levels[i]);
        } else {
            // Cerrar cluster
            const avgPrice = currentCluster.reduce((s, l) => s + l.price, 0) / currentCluster.length;
            clusters.push({
                price: avgPrice,
                sweeps: currentCluster.length,
                strength: Math.min(currentCluster.length / 5, 1)
            });
            currentCluster = [levels[i]];
        }
    }
    
    // Último cluster
    if (currentCluster.length > 0) {
        const avgPrice = currentCluster.reduce((s, l) => s + l.price, 0) / currentCluster.length;
        clusters.push({
            price: avgPrice,
            sweeps: currentCluster.length,
            strength: Math.min(currentCluster.length / 5, 1)
        });
    }
    
    return clusters;
}

// ========================
// LIQUIDITY SWEEP DETECTION
// ========================
function detectLiquiditySweeps(candles, liquidity) {
    /**
     * Detecta si la vela actual (o la anterior) barrió liquidez y rechazó.
     * Bullish Sweep: Price < Swing Low -> Reclamo de zona (Cierre arriba)
     * Bearish Sweep: Price > Swing High -> Rechazo de zona (Cierre abajo)
     */
    const last = candles[candles.length - 1];
    const prev = candles[candles.length - 2];
    const sweeps = [];

    // Bullish Sweep (Sell-Side Liquidity Taken)
    for (const low of liquidity.lows) {
        // ¿La vela previa o actual bajó del mínimo y la actual cerró por encima?
        const swept = (prev.low < low.price || last.low < low.price);
        const reclaimed = last.close > low.price;
        
        if (swept && reclaimed) {
            sweeps.push({
                type: 'bullish_sweep',
                level: low.price,
                strength: low.strength,
                timestamp: last.time
            });
        }
    }

    // Bearish Sweep (Buy-Side Liquidity Taken)
    for (const high of liquidity.highs) {
        const swept = (prev.high > high.price || last.high > high.price);
        const rejected = last.close < high.price;
        
        if (swept && rejected) {
            sweeps.push({
                type: 'bearish_sweep',
                level: high.price,
                strength: high.strength,
                timestamp: last.time
            });
        }
    }

    return sweeps;
}

// ========================
// VOLUME PROFILE
// ========================
function calculateVolumeProfile(candles) {
    /**
     * Calcula Volume Profile básico (POC y VAH/VAL)
     */
    const priceLevels = {};
    const totalVolume = candles.reduce((s, c) => s + c.volume, 0);
    
    for (const candle of candles) {
        // Usar el close como price level
        const level = Math.round(candle.close * 100) / 100;
        if (!priceLevels[level]) {
            priceLevels[level] = 0;
        }
        priceLevels[level] += candle.volume;
    }
    
    // Encontrar POC (Point of Control)
    let poc = 0;
    let maxVol = 0;
    for (const [price, vol] of Object.entries(priceLevels)) {
        if (vol > maxVol) {
            maxVol = vol;
            poc = parseFloat(price);
        }
    }
    
    // Value Area (68% del volumen)
    let cumulativeVol = 0;
    const sortedPrices = Object.entries(priceLevels).sort((a, b) => parseFloat(a[0]) - parseFloat(b[0]));
    let vah = poc;
    let val = poc;
    
    for (const [price, vol] of sortedPrices) {
        cumulativeVol += vol;
        if (cumulativeVol <= totalVolume * 0.68) {
            vah = parseFloat(price);
        }
        if (cumulativeVol <= totalVolume * 0.34) {
            val = parseFloat(price);
        }
    }
    
    return {
        totalVolume: totalVolume,
        poc: poc,
        valueAreaHigh: vah,
        valueAreaLow: val
    };
}

// ========================
// SAVE TO REDIS
// ========================
async function saveToRedis(symbol, data) {
    const pipeline = redis.pipeline();
    const now = Date.now().toString();
    
    // Guardar velas
    pipeline.hset(
        `smc:history:${symbol}`,
        now,
        JSON.stringify(data.candles)
    );
    
    // Mantener solo últimos 100 snapshots
    pipeline.hkeys(`smc:history:${symbol}`, (err, keys) => {
        if (keys && keys.length > 100) {
            keys.sort();
            const toDelete = keys.slice(0, keys.length - 100);
            toDelete.forEach(k => pipeline.hdel(`smc:history:${symbol}`, k));
        }
    });
    
    // Guardar Order Blocks
    pipeline.set(
        `smc:orderblocks:${symbol}`,
        JSON.stringify(data.orderBlocks)
    );
    
    // Guardar FVGs
    pipeline.set(
        `smc:fvgs:${symbol}`,
        JSON.stringify(data.fvgs)
    );
    
    // Guardar liquidez
    pipeline.set(
        `smc:liquidity:${symbol}`,
        JSON.stringify(data.liquidity)
    );
    
    // Guardar Volume Profile
    pipeline.set(
        `smc:volume:${symbol}`,
        JSON.stringify(data.volumeProfile)
    );
    
    // Guardar Sweeps
    pipeline.set(
        `smc:sweeps:${symbol}`,
        JSON.stringify(data.sweeps)
    );
    
    // Guardar metadata
    pipeline.set(
        `smc:meta:${symbol}`,
        JSON.stringify({
            updatedAt: now,
            candlesCount: data.candles.length,
            bullObsCount: data.orderBlocks.bullish.length,
            bearObsCount: data.orderBlocks.bearish.length,
            fvgsCount: data.fvgs.length,
            sweepsCount: data.sweeps.length
        })
    );
    
    await pipeline.exec();
}

// ========================
// MAIN PROCESSING LOOP
// ========================
async function processSymbol(symbol) {
    try {
        // 1. Descargar velas
        const candles = await fetchKlines(symbol, CONFIG.INTERVAL, CONFIG.LOOKBACK_CANDLES);
        
        if (!candles || candles.length < CONFIG.LOOKBACK_CANDLES - 5) {
            console.log(`\x1b[31m[WF-ORDERFLOW]\x1b[0m ⚠️ ${symbol}: Datos insuficientes (${candles.length})`);
            return { symbol, success: false };
        }
        
        // 2. Detectar zonas de liquidez
        const liquidity = detectLiquidityZones(candles);

        // 3. Detectar Liquidity Sweeps
        const sweeps = detectLiquiditySweeps(candles, liquidity);

        // 4. Detectar Order Blocks
        const orderBlocks = detectOrderBlocks(candles);
        
        // 5. Detectar FVGs
        const fvgs = detectFVGs(candles);
        
        // 6. Volume Profile
        const volumeProfile = calculateVolumeProfile(candles);
        
        // 7. Guardar en Redis
        await saveToRedis(symbol, { candles, orderBlocks, fvgs, liquidity, volumeProfile, sweeps });
        
        const sweepIcon = sweeps.length > 0 ? ' 🏹 SWEEP!' : '';
        console.log(`\x1b[32m[WF-ORDERFLOW]\x1b[0m ✅ ${symbol}:` +
            ` OB(${orderBlocks.bullish.length}B/${orderBlocks.bearish.length}B) ` +
            `FVG(${fvgs.length}) ` +
            `LIQ(${liquidity.highs.length}H/${liquidity.lows.length}L)${sweepIcon}`);
        
        return {
            symbol,
            success: true,
            bullObs: orderBlocks.bullish.length,
            bearObs: orderBlocks.bearish.length,
            fvgs: fvgs.length,
            sweeps: sweeps.length
        };
    } catch (e) {
        console.error(`\x1b[31m[WF-ORDERFLOW]\x1b[0m ❌ ${symbol}: ${e.message}`);
        return { symbol, success: false, error: e.message };
    }
}

// ========================
// DAEMON MODE
// ========================
let running = true;

async function daemonLoop() {
    while (running) {
        const now = Date.now();
        
        console.log(`\n\x1b[36m[WF-ORDERFLOW]\x1b[0m ══════════════════════════════════`);
        console.log(`\x1b[36m[WF-ORDERFLOW]\x1b[0m ⏰ Ciclo: ${new Date(now).toISOString()}`);
        
        // Procesar todos los símbolos
        let success = 0;
        let failed = 0;
        
        for (const symbol of DEFAULT_SYMBOLS) {
            const result = await processSymbol(symbol);
            if (result.success) {
                success++;
            } else {
                failed++;
            }
        }
        
        console.log(`\x1b[36m[WF-ORDERFLOW]\x1b[0m 📊 Resumen: ${success}✅ ${failed}❌`);
        
        // Esperar para siguiente ciclo
        await new Promise(r => setTimeout(r, CONFIG.REFRESH_MS));
    }
}

async function main() {
    console.log('\x1b[36m[WF-ORDERFLOW]\x1b[0m 🚀 Iniciando Order Flow Engine (SMC)...');
    console.log('\x1b[36m[WF-ORDERFLOW]\x1b[0m ⏱️  Intervalo: 15m | Lookback: 50 velas');
    console.log('\x1b[36m[WF-ORDERFLOW]\x1b[0m 🔄 Símbolos:', DEFAULT_SYMBOLS.join(', '));
    
    // Always run as daemon (PM2 keeps process alive)
    console.log('\x1b[36m[WF-ORDERFLOW]\x1b[0m 🔄 Modo daemon activo...');
    daemonLoop().catch(console.error);
    
    process.on('SIGINT', async () => {
        console.log('\x1b[36m[WF-ORDERFLOW]\x1b[0m 🛑 Shutdown...');
        running = false;
        await redis.quit();
        process.exit(0);
    });
}

// Run if called directly
if (require.main === module) {
    main();
}

module.exports = { processSymbol, detectOrderBlocks, detectFVGs, detectLiquidityZones };
