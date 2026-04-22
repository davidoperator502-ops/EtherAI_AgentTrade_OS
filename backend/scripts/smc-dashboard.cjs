/**
 * ETHERAI FORESIGHT - SMC Dashboard
 * ================================
 * Dashboard en tiempo real para visualizar Order Blocks y FVGs
 * 
 * Usage:
 *   node smc-dashboard.cjs
 *   O en PM2: pm2 start smc-dashboard.cjs --name smc-dashboard
 */

const Redis = require('ioredis');
const http = require('http');

// ========================
// CONFIG
// ========================
const REDIS_HOST = process.env.REDIS_HOST || '127.0.0.1';
const REDIS_PORT = parseInt(process.env.REDIS_PORT) || 6379;
const PORT = process.env.PORT || 3456;

const SYMBOLS = [
    'BTCUSDT', 'ETHUSDT', 'SOLUSDT', 'XRPUSDT', 'DOGEUSDT',
    'ADAUSDT', 'AVAXUSDT', 'LINKUSDT', 'BNBUSDT', 'DOTUSDT'
];

// ========================
// REDIS
// ========================
const redis = new Redis({
    host: REDIS_HOST,
    port: REDIS_PORT,
    maxRetriesPerRequest: 3,
    enableReadyCheck: true
});

redis.on('connect', () => console.log('[SMC-DASH] ✅ Redis conectado'));
redis.on('error', (err) => console.error('[SMC-DASH] ❌ Redis error:', err.message));

// ========================
// DATA FETCHERS
// ========================
async function getSMCData(symbol) {
    const [obsData, fvgsData, liqData, volData, metaData] = await Promise.all([
        redis.get(`smc:orderblocks:${symbol}`),
        redis.get(`smc:fvgs:${symbol}`),
        redis.get(`smc:liquidity:${symbol}`),
        redis.get(`smc:volume:${symbol}`),
        redis.get(`smc:meta:${symbol}`)
    ]);
    
    const orderBlocks = obsData ? JSON.parse(obsData) : { bullish: [], bearish: [] };
    const fvgs = fvgsData ? JSON.parse(fvgsData) : [];
    const liquidity = liqData ? JSON.parse(liqData) : { highs: [], lows: [], rangeHigh: 0, rangeLow: 0 };
    const volumeProfile = volData ? JSON.parse(volData) : {};
    const meta = metaData ? JSON.parse(metaData) : {};
    
    // Get current price
    let currentPrice = 0;
    let candles = [];
    try {
        const historyKey = await redis.hkeys(`smc:history:${symbol}`);
        if (historyKey && historyKey.length > 0) {
            const historyData = await redis.hget(`smc:history:${symbol}`, historyKey[historyKey.length - 1]);
            candles = JSON.parse(historyData);
            currentPrice = candles[candles.length - 1]?.close || 0;
        }
    } catch (e) {}
    
    // Filter active FVGs
    const activeFvgs = fvgs.filter(f => !f.filled);
    
    return {
        symbol,
        currentPrice,
        updatedAt: meta.updatedAt,
        orderBlocks: {
            bullish: orderBlocks.bullish.slice(0, 5),
            bearish: orderBlocks.bearish.slice(0, 5),
            bullCount: orderBlocks.bullish.length,
            bearCount: orderBlocks.bearish.length
        },
        fvgs: {
            active: activeFvgs.slice(0, 5),
            bullCount: activeFvgs.filter(f => f.type === 'bullish').length,
            bearCount: activeFvgs.filter(f => f.type === 'bearish').length
        },
        liquidity: {
            highs: liquidity.highs.slice(0, 3),
            lows: liquidity.lows.slice(0, 3),
            rangeHigh: liquidity.rangeHigh,
            rangeLow: liquidity.rangeLow
        },
        volumeProfile
    };
}

async function getAllData() {
    const results = {};
    for (const symbol of SYMBOLS) {
        try {
            results[symbol] = await getSMCData(symbol);
        } catch (e) {
            results[symbol] = { symbol, error: e.message };
        }
    }
    return results;
}

// ========================
// HTML TEMPLATE
// ========================
function generateHTML(data) {
    const now = new Date().toISOString();
    
    let rows = '';
    
    for (const [symbol, d] of Object.entries(data)) {
        if (d.error) {
            rows += `<tr><td>${symbol}</td><td colspan="7" style="color:red">${d.error}</td></tr>`;
            continue;
        }
        
        const price = d.currentPrice ? `$${d.currentPrice.toFixed(2)}` : 'N/A';
        
        // OB status
        const bullObs = d.orderBlocks?.bullCount || 0;
        const bearObs = d.orderBlocks?.bearCount || 0;
        
        // FVG status
        const bullFvgs = d.fvgs?.bullCount || 0;
        const bearFvgs = d.fvgs?.bearCount || 0;
        
        // Price position
        let pricePos = 'N/A';
        if (d.liquidity?.rangeHigh && d.liquidity?.rangeLow && d.currentPrice) {
            const range = d.liquidity.rangeHigh - d.liquidity.rangeLow;
            if (range > 0) {
                pricePos = ((d.currentPrice - d.liquidity.rangeLow) / range * 100).toFixed(1) + '%';
            }
        }
        
        // Nearest OB
        let nearestOB = 'None';
        if (d.orderBlocks?.bullish?.length > 0 && d.currentPrice > 0) {
            const valid = d.orderBlocks.bullish.filter(ob => ob.top < d.currentPrice);
            if (valid.length > 0) {
                const nearest = valid.reduce((a, b) => a.top > b.top ? a : b);
                const dist = ((d.currentPrice - nearest.top) / d.currentPrice * 100).toFixed(2);
                nearestOB = `📈 BULL: ${dist}% (${nearest.strength.toFixed(2)})`;
            }
        }
        
        if (d.orderBlocks?.bearish?.length > 0 && d.currentPrice > 0) {
            const valid = d.orderBlocks.bearish.filter(ob => ob.bottom > d.currentPrice);
            if (valid.length > 0) {
                const nearest = valid.reduce((a, b) => a.bottom < b.bottom ? a : b);
                const dist = ((nearest.bottom - d.currentPrice) / d.currentPrice * 100).toFixed(2);
                nearestOB += ` | 📉 BEAR: ${dist}%`;
            }
        }
        
        // Nearest FVG
        let nearestFVG = 'None';
        if (d.fvgs?.active?.length > 0 && d.currentPrice > 0) {
            const bullValid = d.fvgs.active.filter(f => f.type === 'bullish' && f.bottom < d.currentPrice);
            if (bullValid.length > 0) {
                const nearest = bullValid.reduce((a, b) => a.top > b.top ? a : b);
                const dist = ((d.currentPrice - nearest.bottom) / d.currentPrice * 100).toFixed(2);
                nearestFVG = `📈 BULL: ${dist}%`;
            }
        }
        
        rows += `
            <tr>
                <td><strong>${symbol}</strong></td>
                <td>${price}</td>
                <td>${bullObs} / ${bearObs}</td>
                <td>${bullFvgs} / ${bearFvgs}</td>
                <td>${pricePos}</td>
                <td>${nearestOB}</td>
                <td>${nearestFVG}</td>
                <td>${d.updatedAt ? new Date(parseInt(d.updatedAt)).toLocaleTimeString() : 'N/A'}</td>
            </tr>
        `;
    }
    
    return `<!DOCTYPE html>
<html>
<head>
    <meta charset="UTF-8">
    <meta http-equiv="refresh" content="30">
    <title>EtherAI SMC Dashboard</title>
    <style>
        body {
            font-family: 'Segoe UI', monospace;
            background: #0d1117;
            color: #c9d1d9;
            margin: 0;
            padding: 20px;
        }
        h1 {
            color: #58a6ff;
            border-bottom: 1px solid #30363d;
            padding-bottom: 10px;
        }
        .header {
            display: flex;
            justify-content: space-between;
            align-items: center;
            margin-bottom: 20px;
        }
        .legend {
            font-size: 12px;
            color: #8b949e;
        }
        table {
            width: 100%;
            border-collapse: collapse;
            font-size: 13px;
        }
        th {
            background: #161b22;
            padding: 12px 8px;
            text-align: left;
            border-bottom: 2px solid #30363d;
            color: #58a6ff;
        }
        td {
            padding: 10px 8px;
            border-bottom: 1px solid #21262d;
        }
        tr:hover {
            background: #161b22;
        }
        .bull { color: #3fb950; }
        .bear { color: #f85149; }
        .neutral { color: #d29922; }
    </style>
</head>
<body>
    <div class="header">
        <h1>🧠 EtherAI SMC Dashboard</h1>
        <div class="legend">
            Last Update: ${now}
        </div>
    </div>
    <table>
        <thead>
            <tr>
                <th>Symbol</th>
                <th>Price</th>
                <th>Order Blocks<br>(B/B)</th>
                <th>FVGs<br>(B/B)</th>
                <th>Position</th>
                <th>Nearest OB</th>
                <th>Nearest FVG</th>
                <th>Updated</th>
            </tr>
        </thead>
        <tbody>
            ${rows}
        </tbody>
    </table>
</body>
</html>`;
}

// ========================
// HTTP SERVER
// ========================
const server = http.createServer(async (req, res) => {
    if (req.url === '/') {
        try {
            const data = await getAllData();
            const html = generateHTML(data);
            
            res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
            res.end(html);
        } catch (e) {
            res.writeHead(500);
            res.end('Error: ' + e.message);
        }
    } else if (req.url === '/api') {
        try {
            const data = await getAllData();
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify(data));
        } catch (e) {
            res.writeHead(500);
            res.end(JSON.stringify({ error: e.message }));
        }
    } else {
        res.writeHead(404);
        res.end('Not Found');
    }
});

// ========================
// MAIN
// ========================
function main() {
    console.log('\x1b[36m[SMC-DASH]\x1b[0m ════════════════════════════════════');
    console.log(`\x1b[36m[SMC-DASH]\x1b[0m 🚀 Starting SMC Dashboard on port ${PORT}`);
    console.log(`\x1b[36m[SMC-DASH]\x1b[0m 📊 Symbols: ${SYMBOLS.join(', ')}`);
    
    server.listen(PORT, () => {
        console.log(`\x1b[32m[SMC-DASH]\x1b[0m ✅ Server running at http://localhost:${PORT}`);
        console.log(`\x1b[36m[SMC-DASH]\x1b[0m 📡 API: http://localhost:${PORT}/api`);
    });
}

main();
