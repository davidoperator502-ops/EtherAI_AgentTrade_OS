import nodemailer from 'nodemailer';
import cron from 'node-cron';
import { 
    getActiveSubscribers, 
    hasFeatureAccess, 
    shouldReceiveSitrep, 
    shouldReceivePrecog, 
    shouldReceiveQuantumSleep,
    PLANS 
} from '../models/sentinelDb.js';
import { isInQuantumSleepHours } from '../models/subscribers.js';

let emailSystemHealthy = false;
let consecutiveEmailFailures = 0;
const MAX_EMAIL_FAILURES = 3;

function notifyHealthSentinel(status) {
    if (global.healthSentinel) {
        global.healthSentinel.setEmailHealth(status);
    }
}

function logEmailError(source, error) {
    consecutiveEmailFailures++;
    console.error(`❌ [EMAIL SENTINEL] ${source}: ${error.message}`);
    
    if (consecutiveEmailFailures >= MAX_EMAIL_FAILURES) {
        console.error(`🚨 [EMAIL SENTINEL] ALERTA CRÍTICA: ${consecutiveEmailFailures} fallos consecutivos`);
        notifyHealthSentinel(false);
        
        if (global.io) {
            global.io.emit('system_alert', {
                type: 'EMAIL_SYSTEM_FAILURE',
                message: `Sistema de email caído: ${error.message}`,
                failures: consecutiveEmailFailures,
                timestamp: Date.now()
            });
        }
    }
}

function resetEmailHealth() {
    if (!emailSystemHealthy && consecutiveEmailFailures > 0) {
        console.log('✅ [EMAIL SENTINEL] Sistema de email recuperado');
    }
    consecutiveEmailFailures = 0;
    emailSystemHealthy = true;
    notifyHealthSentinel(true);
}

const defaultPrices = {
    'BTCUSDT': 68000,
    'ETHUSDT': 3500,
    'SOLUSDT': 150,
    'BNBUSDT': 600
};

const defaultRSI = {
    'BTC': 50,
    'ETH': 50,
    'SOL': 50,
    'BNB': 50
};

let priceHistory1h = {
    BTC: null,
    ETH: null,
    SOL: null
};

let priceHistory24h = {
    BTC: null,
    ETH: null,
    SOL: null
};

function generateSparklineSVG(prices, width = 120, height = 40, color = '#00ff88') {
    if (!prices || prices.length < 2) return '';
    
    const min = Math.min(...prices);
    const max = Math.max(...prices);
    const range = max - min || 1;
    
    const stepX = width / (prices.length - 1);
    
    let points = '';
    prices.forEach((price, i) => {
        const x = i * stepX;
        const y = height - ((price - min) / range) * (height - 4) - 2;
        points += `${x},${y} `;
    });
    
    const gradientId = `grad${Math.abs(Math.random() * 10000).toFixed(0)}`;
    const isPositive = prices[prices.length - 1] >= prices[0];
    const lineColor = isPositive ? '#32D74B' : '#FF453A';
    
    return `
    <svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg">
        <defs>
            <linearGradient id="${gradientId}" x1="0%" y1="0%" x2="0%" y2="100%">
                <stop offset="0%" style="stop-color:${lineColor};stop-opacity:0.3" />
                <stop offset="100%" style="stop-color:${lineColor};stop-opacity:0" />
            </linearGradient>
        </defs>
        <polygon fill="url(#${gradientId})" points="0,${height} ${points} ${width},${height}" />
        <polyline fill="none" stroke="${lineColor}" stroke-width="1.5" points="${points}" stroke-linecap="round" stroke-linejoin="round"/>
    </svg>`;
}

let transporter = null;
let transporterInitialized = false;

function initTransporter(force = false) {
    if (transporterInitialized && transporter && !force) {
        return transporter;
    }
    
    if (!process.env.EMAIL_USER || !process.env.EMAIL_APP_PASSWORD) {
        console.error('🚨 [EMAIL SENTINEL] ERROR CRÍTICO: EMAIL_USER o EMAIL_APP_PASSWORD no configurados');
        console.error('📧 [EMAIL SENTINEL] Los correos SITREP NO se enviarán hasta que se configure el .env');
        
        if (global.io) {
            global.io.emit('system_alert', {
                type: 'EMAIL_CONFIG_MISSING',
                message: 'EMAIL_USER o EMAIL_APP_PASSWORD no configurados en variables de entorno',
                timestamp: Date.now()
            });
        }
        
        emailSystemHealthy = false;
        notifyHealthSentinel(false);
        return null;
    }
    
    try {
        transporter = nodemailer.createTransport({
            service: 'gmail',
            auth: {
                user: process.env.EMAIL_USER,
                pass: process.env.EMAIL_APP_PASSWORD
            },
            pool: true,
            maxConnections: 2,
            maxMessages: 100,
            rateDelta: 1000,
            rateLimit: 5
        });
        
        transporterInitialized = true;
        console.log('✅ [EMAIL SENTINEL] Transportador inicializado correctamente');
        resetEmailHealth();
        return transporter;
    } catch (error) {
        console.error('🚨 [EMAIL SENTINEL] Error al crear transportador:', error.message);
        emailSystemHealthy = false;
        notifyHealthSentinel(false);
        return null;
    }
}

global.reinitEmailSystem = function() {
    console.log('🔄 [EMAIL SENTINEL] Reintentando inicializar sistema de email...');
    transporterInitialized = false;
    transporter = null;
    return initTransporter(true);
};

function calculateDelta(currentPrice, oldPrice) {
    if (!oldPrice || oldPrice === 0) return { value: 0, formatted: '0.00%' };
    const delta = ((currentPrice - oldPrice) / oldPrice) * 100;
    return {
        value: delta,
        formatted: (delta >= 0 ? '+' : '') + delta.toFixed(2) + '%'
    };
}

function calculateVolatility(prices, period = 20) {
    if (!prices || prices.length < 2) return { level: 'BAJA', color: '#32D74B', description: 'Movimiento estable' };
    
    const returns = [];
    for (let i = 1; i < prices.length; i++) {
        returns.push((prices[i] - prices[i-1]) / prices[i-1] * 100);
    }
    
    if (returns.length < 2) return { level: 'BAJA', color: '#32D74B', description: 'Datos insuficientes' };
    
    const mean = returns.reduce((a, b) => a + b, 0) / returns.length;
    const variance = returns.reduce((a, b) => a + Math.pow(b - mean, 2), 0) / returns.length;
    const stdDev = Math.sqrt(variance);
    
    if (stdDev > 2.5) return { level: 'ALTA', color: '#FF453A', description: 'Alta volatilidad - precaución' };
    if (stdDev > 1.0) return { level: 'MEDIA', color: '#FFD60A', description: 'Volatilidad moderada' };
    return { level: 'BAJA', color: '#32D74B', description: 'Mercado estable' };
}

function detectMarketRegime(marketData) {
    const { adx, rsi, priceChange1h, volatility } = marketData;
    
    if (adx < 20) {
        return {
            regime: 'CHOP ZONE',
            emoji: '🌊',
            color: '#FFD60A',
            verdict: 'HOLD',
            reason: 'Mercado lateral sin tendencia clara. ADX < 20 indica consolidación.'
        };
    }
    
    if (adx >= 20 && adx < 30) {
        return {
            regime: 'SEMI_TENDENCIAL',
            emoji: '↔️',
            color: '#0A84FF',
            verdict: 'CAUTELA',
            reason: 'Tendencia débil. Requiere confirmación adicional de volumen.'
        };
    }
    
    if (adx >= 30) {
        if (rsi < 30) {
            return {
                regime: 'TREND_START',
                emoji: '🚀',
                color: '#32D74B',
                verdict: 'POSIBLE ENTRADA',
                reason: 'Fuerte tendencia con RSI sobrevendido - posible reversión.'
            };
        }
        if (rsi > 70) {
            return {
                regime: 'EXTREME_MOMENTUM',
                emoji: '⚠️',
                color: '#FF453A',
                verdict: 'HOLD',
                reason: 'RSI sobrecomprado. Mejor esperar retroceso.'
            };
        }
        return {
            regime: 'TRENDING',
            emoji: '📈',
            color: '#32D74B',
            verdict: 'SEGUIMIENTO',
            reason: 'Mercado en tendencia establecida. Buscando puntos de entrada.'
        };
    }
    
    return {
        regime: 'NEUTRAL',
        emoji: '⚖️',
        color: '#888888',
        verdict: 'HOLD',
        reason: 'Sin señal clara. Esperando confirmación del mercado.'
    };
}

function isDataStale() {
    if (!global.healthSentinel) return false;
    
    const status = global.healthSentinel.getStatus();
    if (status.staleDataDetected) return true;
    
    if (status.lastPriceUpdate > 0) {
        const timeSinceUpdate = Date.now() - status.lastPriceUpdate;
        if (timeSinceUpdate > 120000) return true;
    }
    
    return false;
}

function getMarketSnapshot() {
    const dataStale = isDataStale();
    
    const snapshot = {
        btc: defaultPrices.BTCUSDT,
        eth: defaultPrices.ETHUSDT,
        sol: defaultPrices.SOLUSDT,
        btcChange24h: { value: 0, formatted: '0.00%', color: '#FF3D00', trend: 'BAJA' },
        ethChange24h: { value: 0, formatted: '0.00%', color: '#FF3D00', trend: 'BAJA' },
        solChange24h: { value: 0, formatted: '0.00%', color: '#FF3D00', trend: 'BAJA' },
        btcVolatility: { level: 'BAJA', color: '#00E676', description: 'Mercado estable' },
        ethVolatility: { level: 'BAJA', color: '#00E676', description: 'Mercado estable' },
        solVolatility: { level: 'BAJA', color: '#00E676', description: 'Mercado estable' },
        btcHistory: [],
        ethHistory: [],
        solHistory: [],
        dataStale: dataStale
    };
    
    if (global.shadowState?.currentPrices) {
        if (global.shadowState.currentPrices.BTCUSDT) {
            snapshot.btc = global.shadowState.currentPrices.BTCUSDT;
        }
        if (global.shadowState.currentPrices.ETHUSDT) {
            snapshot.eth = global.shadowState.currentPrices.ETHUSDT;
        }
        if (global.shadowState.currentPrices.SOLUSDT) {
            snapshot.sol = global.shadowState.currentPrices.SOLUSDT;
        }
    }
    
    if (global.shadowState?.change24h) {
        const btcChange = global.shadowState.change24h.BTC || 0;
        const ethChange = global.shadowState.change24h.ETH || 0;
        const solChange = global.shadowState.change24h.SOL || 0;
        
        snapshot.btcChange24h = {
            value: btcChange,
            formatted: (btcChange >= 0 ? '+' : '') + btcChange.toFixed(2) + '%',
            color: btcChange >= 0 ? '#00E676' : '#FF3D00',
            trend: btcChange >= 0 ? 'ALTA' : 'BAJA'
        };
        
        snapshot.ethChange24h = {
            value: ethChange,
            formatted: (ethChange >= 0 ? '+' : '') + ethChange.toFixed(2) + '%',
            color: ethChange >= 0 ? '#00E676' : '#FF3D00',
            trend: ethChange >= 0 ? 'ALTA' : 'BAJA'
        };
        
        snapshot.solChange24h = {
            value: solChange,
            formatted: (solChange >= 0 ? '+' : '') + solChange.toFixed(2) + '%',
            color: solChange >= 0 ? '#00E676' : '#FF3D00',
            trend: solChange >= 0 ? 'ALTA' : 'BAJA'
        };
    }
    
    if (global.shadowState?.priceHistory) {
        const btcHistory = global.shadowState.priceHistory.BTC || [];
        const ethHistory = global.shadowState.priceHistory.ETH || [];
        const solHistory = global.shadowState.priceHistory.SOL || [];
        
        snapshot.btcHistory = btcHistory.slice(-24);
        snapshot.ethHistory = ethHistory.slice(-24);
        snapshot.solHistory = solHistory.slice(-24);
        
        snapshot.btcVolatility = calculateVolatility(btcHistory.slice(-20));
        snapshot.ethVolatility = calculateVolatility(ethHistory.slice(-20));
        snapshot.solVolatility = calculateVolatility(solHistory.slice(-20));
    }
    
    return snapshot;
}

function getActiveSignals() {
    const signals = [];
    const rsiData = global.shadowState?.indicators || defaultRSI;
    const assets = ['BTC', 'ETH', 'SOL'];
    
    for (const asset of assets) {
        const rsi = rsiData[asset] || 50;
        if (rsi < 30) {
            signals.push({
                asset,
                signal: 'buy',
                confidence: Math.round((30 - rsi) * 3.33 + 50),
                reason: `RSI sobrevendido: ${rsi.toFixed(1)}`
            });
        } else if (rsi > 70) {
            signals.push({
                asset,
                signal: 'sell',
                confidence: Math.round((rsi - 70) * 3.33 + 50),
                reason: `RSI sobrecomprado: ${rsi.toFixed(1)}`
            });
        }
    }
    
    return signals;
}

function getOpenPositions() {
    const positions = [];
    if (global.shadowState?.positions) {
        const positionsArray = Array.isArray(global.shadowState.positions) 
            ? global.shadowState.positions 
            : Object.values(global.shadowState.positions).flat();
        
        for (const pos of positionsArray) {
            if (pos && pos.size > 0) {
                positions.push({
                    asset: pos.symbol || 'UNK',
                    side: (pos.side || 'buy').toUpperCase(),
                    entry: (pos.entryPrice || 0).toFixed(2),
                    pnl: ((pos.unrealizedPnl / (pos.entryPrice * pos.size)) * 100 || 0).toFixed(2)
                });
            }
        }
    }
    return positions;
}

function getIntelligenceBias() {
    const indicators = global.shadowState?.indicators || {};
    const rsi = indicators.BTC || 50;
    const adx = indicators.adx || 25;
    const sentiment = global.shadowState?.sentiment || 'NEUTRAL';
    
    let bias = 'NEUTRAL';
    let details = [];
    
    if (rsi < 35) {
        bias = 'COMPRAR';
        details.push('RSI sobrevendido');
    } else if (rsi > 65) {
        bias = 'VENDER';
        details.push('RSI sobrecomprado');
    }
    
    if (adx < 20) {
        details.push('Mercado lateral (ADX bajo)');
    } else if (adx > 30) {
        details.push('Fuerte tendencia');
    }
    
    return {
        bias,
        details: details.join(' • ') || 'Sin sesgo claro',
        sentiment
    };
}

async function sendSmartSitRep(retryCount = 0, maxRetries = 3) {
    const maxRet = maxRetries || 3;
    
    if (!transporter || !transporterInitialized) {
        initTransporter();
        if (!transporter) {
            logEmailError('sendSmartSitRep (init)', new Error('Transporter no disponible'));
            return { success: false, error: 'EMAIL_SYSTEM_OFFLINE' };
        }
    }
    
    try {
        await new Promise(resolve => setTimeout(resolve, 800));
        
        const snapshot = getMarketSnapshot();
        const signals = getActiveSignals();
        const positions = getOpenPositions();
        const marketBias = global.shadowState?.indicators?.marketBias || 'NEUTRAL';
        
        const adx = global.shadowState?.indicators?.adx || 25;
        const rsi = global.shadowState?.indicators?.BTC || 50;
        
        const regime = detectMarketRegime({
            adx,
            rsi,
            priceChange1h: snapshot.btcChange24h,
            volatility: snapshot.btcVolatility
        });
        
        const intelligence = getIntelligenceBias();
        
        const btcSparkline = generateSparklineSVG(snapshot.btcHistory);
        const ethSparkline = generateSparklineSVG(snapshot.ethHistory);
        const solSparkline = generateSparklineSVG(snapshot.solHistory);
        
        const confidenceScore = Math.min(95, Math.max(50, Math.round(80 + (adx - 20) * 0.5 - Math.abs(rsi - 50) * 0.3)));
        
        const now = new Date();
        const timestamp = now.toLocaleString('es-CO', { 
            timeZone: 'America/Bogota', 
            weekday: 'short', 
            day: 'numeric', 
            month: 'short', 
            hour: '2-digit', 
            minute: '2-digit'
        });
        
        const positionCount = positions.length;
        const capitalProtected = positionCount === 0 ? '100%' : `${(100 - (positionCount * 15)).toFixed(0)}%`;
        
        const holdReason = regime.verdict === 'HOLD' 
            ? `ADX: ${adx.toFixed(1)} (${adx < 20 ? 'Mercado lateral' : 'Sin confirmación'}) | RSI: ${rsi.toFixed(1)} | Volatilidad: ${snapshot.btcVolatility.level}`
            : `Buscando punto de entrada óptimo`;
        
        const html = `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <style>
    @import url('https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;600;700&family=Inter:wght@400;500;600;700&display=swap');
    body { background:#050505; color:#F3F4F6; font-family:'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif; margin:0; padding:0; -webkit-font-smoothing: antialiased; }
    .container { max-width:600px; margin:0 auto; background:#050505; }
    
    .header { 
        background:#050505; 
        border-top: 4px solid #00E676; 
        padding: 24px 20px; 
        text-align:center;
    }
    .header h1 { color:#00E676; font-family:'JetBrains Mono', monospace; font-size:20px; margin:0; letter-spacing:1px; font-weight:700; }
    .header .subtitle { color:#9CA3AF; font-size:11px; margin-top:8px; font-family:'JetBrains Mono',monospace; letter-spacing:0.5px; }
    .mode-badge { 
        display:inline-block; 
        background:rgba(0,230,118,0.12); 
        border:1px solid #00E676; 
        color:#00E676; 
        padding:5px 14px; 
        border-radius:20px; 
        font-size:10px; 
        font-family:'JetBrains Mono',monospace;
        margin-top:12px;
        font-weight:600;
    }
    .mode-badge-stale {
        display:inline-block; 
        background:rgba(255,61,0,0.12); 
        border:1px solid #FF3D00; 
        color:#FF3D00; 
        padding:5px 14px; 
        border-radius:20px; 
        font-size:10px; 
        font-family:'JetBrains Mono',monospace;
        margin-top:12px;
        font-weight:600;
    }
    .confidence-badge {
        display:inline-block;
        background:rgba(59,130,246,0.12);
        border:1px solid #3B82F6;
        color:#3B82F6;
        padding:4px 10px;
        border-radius:12px;
        font-size:10px;
        font-family:'JetBrains Mono',monospace;
        margin-left:6px;
        font-weight:600;
    }
    
    .card { 
        background:#111111; 
        border: 1px solid #222222; 
        padding: 20px; 
        margin:0;
    }
    .card-title { 
        color:#F3F4F6; 
        font-size:12px; 
        font-weight:600; 
        margin:0 0 16px; 
        padding-bottom:10px; 
        border-bottom:1px solid #2a2a2a;
        font-family:'JetBrains Mono',monospace;
        text-transform:uppercase;
        letter-spacing:1px;
    }
    
    .price-grid { display:grid; gap:12px; }
    .price-row { 
        display:flex; 
        justify-content:space-between; 
        align-items:center; 
        padding:12px 14px; 
        background:#0a0a0a; 
        border:1px solid #1a1a1a; 
        border-radius:8px;
    }
    .price-asset { color:#F3F4F6; font-size:14px; font-weight:700; width:45px; letter-spacing:0.5px; }
    .price-value { font-family:'JetBrains Mono',monospace; font-size:14px; font-weight:600; flex:1; text-align:right; color:#F3F4F6; }
    .price-delta { font-family:'JetBrains Mono',monospace; font-size:12px; margin-left:10px; min-width:55px; text-align:right; font-weight:600; }
    .delta-positive { color:#00E676 !important; }
    .delta-negative { color:#FF3D00 !important; }
    .price-24h { font-size:10px; color:#6B7280; margin-left:6px; }
    .volatility-badge { 
        font-size:9px; 
        padding:3px 6px; 
        border-radius:4px; 
        margin-left:8px;
        font-family:'JetBrains Mono',monospace;
        font-weight:600;
    }
    .vol-low { background:rgba(0,230,118,0.15); color:#00E676; }
    .vol-medium { background:rgba(255,214,10,0.15); color:#FFD60A; }
    .vol-high { background:rgba(255,61,0,0.15); color:#FF3D00; }
    
    .sparkline-cell { width:70px; text-align:right; }
    
    .regime-card { 
        background:#111111;
        border: 1px solid #222222;
    }
    .regime-box {
        text-align:center;
        padding:20px;
        background:#0a0a0a;
        border-radius:8px;
        border:1px solid #1a1a1a;
    }
    .regime-badge { 
        display:inline-block;
        background:rgba(0,230,118,0.12);
        border:1px solid #00E676;
        color:#00E676;
        padding:8px 18px;
        border-radius:6px;
        font-size:12px;
        font-weight:700;
        font-family:'JetBrains Mono',monospace;
        letter-spacing:0.5px;
    }
    .verdict { 
        font-size:24px; 
        font-weight:700; 
        margin:18px 0 12px;
        font-family:'JetBrains Mono',monospace;
        color:#F3F4F6;
        letter-spacing:1px;
    }
    .reason { 
        color:#9CA3AF; 
        font-size:13px; 
        line-height:1.5;
    }
    .hold-explanation {
        background:#0a0a0a;
        padding:14px;
        border-radius:6px;
        margin-top:14px;
        font-size:11px;
        color:#6B7280;
        font-family:'JetBrains Mono',monospace;
        text-align:left;
        line-height:1.6;
        border-left:2px solid #00E676;
    }
    
    .positions-card { background:#111111; }
    .positions-hero {
        text-align:center;
        padding:20px;
        background:#0a0a0a;
        border-radius:8px;
        border:1px solid #1a1a1a;
    }
    .positions-count { 
        font-size:48px; 
        font-weight:700; 
        font-family:'JetBrains Mono',monospace;
        color:#F3F4F6;
        line-height:1;
    }
    .positions-label {
        color:#9CA3AF;
        font-size:11px;
        margin-top:8px;
        text-transform:uppercase;
        letter-spacing:1px;
    }
    .capital-protected {
        color:#3B82F6;
        font-family:'JetBrains Mono',monospace;
        font-size:18px;
        font-weight:700;
        margin-top:16px;
    }
    .capital-label { color:#6B7280; font-size:10px; margin-top:4px; }
    
    .position-item { 
        padding:10px 12px; 
        background:#0a0a0a; 
        border-radius:6px; 
        margin-top:10px;
        border:1px solid #1a1a1a;
    }
    .position-item .asset { color:#F3F4F6; font-weight:700; font-size:13px; }
    .position-item .details { color:#9CA3AF; font-size:11px; margin-top:4px; font-family:'JetBrains Mono',monospace; }
    
    .signals-list { padding-left:0; margin:0; list-style:none; }
    .signal-item { 
        padding:12px 14px; 
        background:#0a0a0a; 
        border-radius:6px; 
        margin-bottom:8px;
        border:1px solid #1a1a1a;
        border-left:3px solid;
    }
    .signal-buy { border-left-color:#00E676; }
    .signal-sell { border-left-color:#FF3D00; }
    .signal-none { border-left-color:#4B5563; }
    .signal-asset { color:#F3F4F6; font-weight:700; font-size:13px; }
    .signal-action { font-weight:700; font-size:13px; margin-left:8px; }
    .signal-buy .signal-action { color:#00E676; }
    .signal-sell .signal-action { color:#FF3D00; }
    .signal-meta { color:#6B7280; font-size:10px; margin-left:10px; font-family:'JetBrains Mono',monospace; }
    
    .cta-section {
        background:#111111;
        border: 1px solid #222222;
        padding: 24px 20px;
        text-align:center;
    }
    .cta-title {
        color:#F3F4F6;
        font-size:14px;
        font-weight:700;
        font-family:'JetBrains Mono',monospace;
        margin-bottom:8px;
    }
    .cta-subtitle { color:#6B7280; font-size:11px; margin-bottom:16px; }
    .cta-btn {
        display:inline-block;
        background:#00E676;
        color:#050505;
        padding:14px 28px;
        border-radius:8px;
        text-decoration:none;
        font-weight:700;
        font-family:'JetBrains Mono',monospace;
        font-size:13px;
    }
    .cta-note { color:#4B5563; font-size:10px; margin-top:12px; }
    
    .footer { 
        text-align:center; 
        padding:24px 20px; 
        color:#4B5563; 
        font-size:10px;
        font-family:'JetBrains Mono',monospace;
        background:#050505;
    }
    .nfa {
        background:#0a0a0a;
        padding:12px;
        border-radius:6px;
        font-size:9px;
        color:#4B5563;
        line-height:1.5;
        margin-top:12px;
        border:1px solid #1a1a1a;
    }
    
    @media (max-width: 480px) {
      .header h1 { font-size:16px; }
      .price-row { padding:10px 12px; }
      .price-asset { font-size:12px; }
      .price-value { font-size:12px; }
      .verdict { font-size:20px; }
      .positions-count { font-size:36px; }
    }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <h1>🛡️ ETHERAI LEVIATHAN - SITREP V200.0</h1>
      <div class="subtitle">${timestamp} | BOGOTÁ | UTC ${now.getUTCHours().toString().padStart(2,'0')}:${now.getUTCMinutes().toString().padStart(2,'0')}</div>
      <div>
        ${snapshot.dataStale ? `
        <div class="mode-badge-stale">⚠️ DATOS RETRASADOS / WS DESCONECTADO</div>
        ` : `
        <div class="mode-badge">🟢 VIGILANCIA TÁCTICA</div>
        `}
        <span class="confidence-badge">IA ${confidenceScore}%</span>
      </div>
    </div>
    
    <div class="card">
      <div class="card-title">📊 RADAR DE PRECIOS</div>
      <div class="price-grid">
        <div class="price-row">
          <span class="price-asset">BTC</span>
          <span class="price-value" style="color: ${snapshot.btcChange24h.color};">
            $${snapshot.btc.toLocaleString('en-US', {minimumFractionDigits: 2})}
            <span style="font-weight: 700;">${snapshot.btcChange24h.formatted}</span>
          </span>
          <span class="volatility-badge" style="background: ${snapshot.btcChange24h.color}20; color: ${snapshot.btcChange24h.color};">${snapshot.btcChange24h.trend}</span>
        </div>
        <div class="price-row">
          <span class="price-asset">ETH</span>
          <span class="price-value" style="color: ${snapshot.ethChange24h.color};">
            $${snapshot.eth.toLocaleString('en-US', {minimumFractionDigits: 2})}
            <span style="font-weight: 700;">${snapshot.ethChange24h.formatted}</span>
          </span>
          <span class="volatility-badge" style="background: ${snapshot.ethChange24h.color}20; color: ${snapshot.ethChange24h.color};">${snapshot.ethChange24h.trend}</span>
        </div>
        <div class="price-row">
          <span class="price-asset">SOL</span>
          <span class="price-value" style="color: ${snapshot.solChange24h.color};">
            $${snapshot.sol.toLocaleString('en-US', {minimumFractionDigits: 2})}
            <span style="font-weight: 700;">${snapshot.solChange24h.formatted}</span>
          </span>
          <span class="volatility-badge" style="background: ${snapshot.solChange24h.color}20; color: ${snapshot.solChange24h.color};">${snapshot.solChange24h.trend}</span>
        </div>
      </div>
    </div>
    
    <div class="card regime-card">
      <div class="card-title">🧠 INTELIGENCIA DE MERCADO</div>
      <div class="regime-box">
        <div class="regime-badge">${regime.emoji} ${regime.regime}</div>
        <div class="verdict">${regime.verdict}</div>
        <div class="reason">${regime.reason}</div>
        ${regime.verdict === 'HOLD' ? `
        <div class="hold-explanation">
          📊 ANÁLISIS: ${holdReason}<br>
          💡 DECISIÓN: Protegiendo capital. Esperando confirmación de volumen institucional.
        </div>
        ` : ''}
        <div style="margin-top:16px; padding-top:14px; border-top:1px solid #2a2a2a; color:#9CA3AF; font-size:11px;">
          <strong style="color:#F3F4F6;">Bias IA:</strong> ${intelligence.bias} | ${intelligence.details}
        </div>
      </div>
    </div>
    
    <div class="card positions-card">
      <div class="card-title">💼 POSICIONES Y EXPOSICIÓN</div>
      <div class="positions-hero">
        <div class="positions-count">${positionCount}</div>
        <div class="positions-label">Posiciones Activas</div>
        <div class="capital-protected">${capitalProtected}</div>
        <div class="capital-label">Capital Protegido</div>
        ${positionCount > 0 ? `
        <div>
          ${positions.map(p => `
          <div class="position-item">
            <div class="asset">${p.asset} ${p.side.toUpperCase()}</div>
            <div class="details">$${p.entry} (${p.pnl >= 0 ? '+' : ''}${p.pnl}%)</div>
          </div>
          `).join('')}
        </div>
        ` : '<div style="color:#4B5563; font-size:11px; margin-top:16px;">🎯 Esperando señales en 1H/4H</div>'}
      </div>
    </div>
    
    <div class="card">
      <div class="card-title">🎯 SEÑALES DETECTADAS</div>
      <ul class="signals-list">
        ${signals.length ? signals.map(s => `
        <li class="signal-item ${s.signal === 'buy' ? 'signal-buy' : 'signal-sell'}">
          <span class="signal-asset">${s.asset}</span>
          <span class="signal-action">${s.signal.toUpperCase()}</span>
          <span class="signal-meta">Conf: ${s.confidence}% • ${s.reason}</span>
        </li>
        `).join('') : '<li class="signal-item signal-none">Sin señales claras. Mercados en rango.</li>'}
      </ul>
    </div>
    
    <div class="cta-section">
      <div class="cta-title">🐺 ÚNETE A LA LEGIÓN LEVIATHAN</div>
      <div class="cta-subtitle">Acceso VIP a señales institucionales y análisis en tiempo real</div>
      <a href="https://t.me/etherai" class="cta-btn">📨 UNIRSE A LA LEGIÓN</a>
      <div class="cta-note">30+ Legionarios | Señales 87% precisión histórica</div>
    </div>
    
    <div class="footer">
      ETHERAI LEVIATHAN V200.0 | INSTITUTIONAL EDITION | 100% ALGORÍTMICO<br>
      🐺 "El radar no calla. Habla como un general."
      <div class="nfa">
        ⚠️ NFA: Este sistema es SaaS de análisis predictivo. No constituye consejo financiero. 
        Resultados pasados no garantizan rendimientos futuros. Operar con riesgo controlado.
      </div>
    </div>
    </div>
  </div>
</body>
</html>`;
        
        const mailOptions = {
            from: `"EtherAI Leviathan" <${process.env.EMAIL_USER}>`,
            to: process.env.COMMANDER_EMAIL || process.env.EMAIL_USER,
            subject: `🛡️ LEVIATHAN SITREP V200.0 | ${timestamp} | ${regime.emoji} ${regime.verdict} | ${positionCount} posiciones | ${confidenceScore}% Conf`,
            html
        };
        
        await transporter.sendMail(mailOptions);
        console.log(`📨 SMART SITREP V200.0 INSTITUTIONAL EDITION enviado - Regime: ${regime.regime}, Verdict: ${regime.verdict}, Confianza: ${confidenceScore}%`);
        
        resetEmailHealth();
        consecutiveEmailFailures = 0;
        
        if (global.healthSentinel) {
            global.healthSentinel.recordSitrepSent();
            global.healthSentinel.clearErrorCount('EMAIL');
        }
        
        const currentTime = Date.now();
        const demoLeads = global.demoLeads || [];
        const activeDemoLeads = demoLeads.filter(l => l.expiresAt > currentTime && l.status === 'active');
        
        if (activeDemoLeads.length > 0) {
            console.log(`👻 [GHOST NODE] Enviando SITREP a ${activeDemoLeads.length} nodos fantasma activos...`);
            
            for (const lead of activeDemoLeads) {
                try {
                    const demoHtml = generateDemoSitrepHtml(lead, snapshot, regime, confidenceScore, timestamp, capitalProtected);
                    
                    const demoMailOptions = {
                        from: `"EtherAI Ghost Node" <${process.env.EMAIL_USER}>`,
                        to: lead.email,
                        subject: `👻 GHOST NODE | Simulación ${lead.capital} | ${regime.emoji} ${regime.verdict}`,
                        html: demoHtml
                    };
                    
                    await transporter.sendMail(demoMailOptions);
                    lead.sitrepCount = (lead.sitrepCount || 0) + 1;
                    
                    if (lead.sitrepCount >= 24) {
                        lead.status = 'expired';
                        console.log(`⏰ [GHOST NODE] Nodo ${lead.email} expirado después de 24 SITREPs`);
                    }
                } catch (error) {
                    console.error(`❌ [GHOST NODE] Error enviando a ${lead.email}:`, error.message);
                }
            }
        }
        
    } catch (error) {
        const code = error.responseCode;
        const isAuthError = code === 535 || error.message.includes('Invalid login');
        const isTransient = code === 421 || code === 429 || code === 503;
        
        logEmailError('sendSmartSitRep', error);
        
        if (isAuthError) {
            console.log(`🛡️ [EMAIL SENTINEL] Error de auth — NO se reintenta (credenenciales bloqueadas por Google)`);
            
            if (global.healthSentinel) {
                global.healthSentinel.recordError('EMAIL', error);
            }
            
            return { success: false, error: error.message, retries: retryCount, authBlocked: true };
        }
        
        if (!isTransient && retryCount >= maxRet) {
            console.error(`🚨 [EMAIL SENTINEL] FALLO DEFINITIVO después de ${maxRet} intentos (no es error transitorio):`, error.message);
            
            if (global.healthSentinel) {
                global.healthSentinel.recordError('EMAIL', error);
            }
            
            return { success: false, error: error.message, retries: maxRet };
        }
        
        if (retryCount < maxRet) {
            const delay = Math.min(5000 * Math.pow(2, retryCount), 30000);
            console.log(`🔄 [EMAIL SENTINEL] Reintentando en ${delay/1000}s (error transitorio #${retryCount + 1}/${maxRet})...`);
            
            await new Promise(resolve => setTimeout(resolve, delay));
            return sendSmartSitRep(retryCount + 1, maxRet);
        }
        
        console.error(`🚨 [EMAIL SENTINEL] FALLO DEFINITIVO después de ${maxRet} intentos:`, error.message);
        
        if (global.healthSentinel) {
            global.healthSentinel.recordError('EMAIL', error);
        }
        
        return { success: false, error: error.message, retries: maxRet };
    }
}

function generateDemoSitrepHtml(lead, snapshot, regime, confidenceScore, timestamp, capitalProtected) {
    const { capital, startTime } = lead;
    const hoursActive = Math.floor((Date.now() - startTime) / (1000 * 60 * 60));
    
    return `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <style>
    @import url('https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;600;700&family=Inter:wght@400;500;600;700&display=swap');
    body { background:#0a0a0a; color:#e0f2fe; font-family:'Inter',sans-serif; margin:0; padding:20px; }
    .container { max-width:520px; margin:0 auto; }
    .header { 
        background: linear-gradient(135deg, #0a0a0a 0%, #1a1a2e 100%); 
        border-top: 4px solid #00e5ff; 
        border-radius: 12px 12px 0 0; 
        padding: 20px; 
        text-align:center;
    }
    .header h1 { color:#00e5ff; font-family:'JetBrains Mono',monospace; font-size:20px; margin:0; letter-spacing:1px; }
    .ghost-badge { 
        display:inline-block; 
        background:rgba(0,229,255,0.15); 
        border:1px solid #00e5ff; 
        color:#00e5ff; 
        padding:4px 12px; 
        border-radius:20px; 
        font-size:11px; 
        font-family:'JetBrains Mono',monospace;
        margin-top:8px;
    }
    .capital-box { 
        background:#111; 
        border:1px solid #333; 
        border-radius:8px; 
        padding:16px; 
        margin:16px 0;
        text-align:center;
    }
    .capital-amount { 
        font-family:'JetBrains Mono',monospace; 
        font-size:28px; 
        color:#00e5ff; 
        font-weight:700;
    }
    .capital-label { 
        color:#666; 
        font-size:11px; 
        font-family:'JetBrains Mono',monospace;
        margin-top:4px;
    }
    .regime-box { 
        background:#111; 
        border-radius:8px; 
        padding:16px; 
        margin:12px 0;
        text-align:center;
    }
    .regime-emoji { font-size:32px; }
    .regime-text { 
        font-family:'JetBrains Mono',monospace; 
        font-size:16px; 
        color:#fff;
        margin-top:8px;
    }
    .regime-reason {
        color:#888;
        font-size:12px;
        margin-top:4px;
    }
    .stats { 
        display:flex; 
        justify-content:space-between; 
        margin:16px 0;
    }
    .stat { 
        text-align:center; 
        flex:1;
    }
    .stat-value { 
        font-family:'JetBrains Mono',monospace; 
        font-size:16px; 
        color:#00e5ff;
    }
    .stat-label { 
        color:#666; 
        font-size:10px;
        font-family:'JetBrains Mono',monospace;
    }
    .cta-button {
        display:block;
        background:linear-gradient(135deg, #00ff41 0%, #00cc33 100%);
        color:#000;
        text-decoration:none;
        padding:14px 24px;
        border-radius:8px;
        text-align:center;
        font-weight:700;
        font-family:'JetBrains Mono',monospace;
        margin:20px 0;
    }
    .footer {
        text-align:center;
        padding:20px;
        color:#444;
        font-size:11px;
        font-family:'JetBrains Mono',monospace;
        border-top:1px solid #222;
        margin-top:20px;
    }
    .nfa { margin-top:12px; color:#333; font-size:10px; }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <h1>👻 GHOST NODE</h1>
      <div class="ghost-badge">SIMULACIÓN ACTIVA</div>
    </div>
    
    <div class="capital-box">
      <div class="capital-amount">$${capital.toLocaleString()}</div>
      <div class="capital-label">CAPITAL SIMULADO</div>
    </div>
    
    <div class="regime-box">
      <div class="regime-emoji">${regime.emoji}</div>
      <div class="regime-text">${regime.verdict}</div>
      <div class="regime-reason">${regime.reason}</div>
    </div>
    
    <div class="stats">
      <div class="stat">
        <div class="stat-value">${confidenceScore}%</div>
        <div class="stat-label">CONFIANZA</div>
      </div>
      <div class="stat">
        <div class="stat-value">${hoursActive}h</div>
        <div class="stat-label">TIEMPO ACTIVO</div>
      </div>
      <div class="stat">
        <div class="stat-value">${capitalProtected}</div>
        <div class="stat-label">CAPITAL PROTEGIDO</div>
      </div>
    </div>
    
    <a href="https://agenttrade.ai/checkout" class="cta-button">
      🚀 ÚNETE A LA LEGIÓN
    </a>
    
    <div class="footer">
      ETHERAI GHOST NODE V183.0 | Simulación de ${hoursActive} horas<br>
      ${timestamp}
      <div class="nfa">
        ⚠️ Esta es una simulación con fines educativos. No constituye consejo financiero.
      </div>
    </div>
  </div>
</body>
</html>`;
}

function startTacticalMailer() {
    if (!process.env.EMAIL_USER || !process.env.EMAIL_APP_PASSWORD) {
        console.log('⚠️ SMART SITREP V200.0: Configura EMAIL_USER y EMAIL_APP_PASSWORD en .env.local');
        return;
    }
    
    initTransporter();
    
    console.log('📩 SMART SITREP V200.0 INSTITUTIONAL EDITION INICIADO - Reporte cada hora en punto');
    
    cron.schedule('0 * * * *', () => sendToSubscribers('sitrep'));
    
    cron.schedule('0 23 * * *', () => {
        if (isInQuantumSleepHours()) {
            sendToSubscribers('quantum_sleep_summary');
        }
    });
    
    setTimeout(() => {
        console.log('📨 Generando primer SMART SITREP V200.0 INSTITUTIONAL EDITION...');
        sendSmartSitRep();
    }, 5000);
}

async function sendToSubscribers(alertType, data = {}) {
    if (!transporter) {
        initTransporter();
        if (!transporter) return;
    }
    
    try {
        const subscribers = await getActiveSubscribers();
        
        const safeSubscribers = subscribers || [];
        if (safeSubscribers.length === 0) {
            console.log('📧 [SENTINEL] No hay suscriptores activos');
            return;
        }
        
        console.log(`📧 [SENTINEL] Enviando ${alertType} a ${safeSubscribers.length} suscriptores...`);
        
        const snapshot = getMarketSnapshot();
        const regime = detectMarketRegime({
            adx: global.shadowState?.indicators?.adx || 25,
            rsi: global.shadowState?.indicators?.BTC || 50,
            priceChange1h: snapshot.btcChange24h,
            volatility: snapshot.btcVolatility
        });
        
        for (const subscriber of safeSubscribers) {
            try {
                let shouldSend = false;
                let html = '';
                let subject = '';
                
                switch (alertType) {
                    case 'chop_shield':
                        if (hasFeatureAccess(subscriber, 'chop_shield') && regime.regime === 'CHOP ZONE') {
                            shouldSend = true;
                            html = generateChopShieldEmail(regime);
                            subject = `🛡️ CHOP ZONE DETECTADO | EtherAI Sentinel`;
                        }
                        break;
                        
                    case 'precog_crash':
                        if (shouldReceivePrecog(subscriber)) {
                            shouldSend = true;
                            html = generatePrecogCrashEmail(data);
                            subject = `🚨 PRECOG ALERT: CRASH DETECTADO | EtherAI Sentinel`;
                        }
                        break;
                        
                    case 'sitrep':
                        if (shouldReceiveSitrep(subscriber)) {
                            shouldSend = true;
                            const hasSparklines = hasFeatureAccess(subscriber, 'sitrep_sparklines');
                            html = generateSentinelSitrepEmail(subscriber, snapshot, regime, hasSparklines);
                            subject = `📊 ETHERAI SENTINEL SITREP | ${regime.emoji} ${regime.verdict}`;
                        }
                        break;
                        
                    case 'quantum_sleep_summary':
                        if (shouldReceiveQuantumSleep(subscriber)) {
                            const hour = new Date().getHours();
                            if (hour === 23 || hour === 6) {
                                shouldSend = true;
                                html = generateQuantumSleepSummary(snapshot, regime);
                                subject = `🔮 QUANTUM SLEEP SUMMARY | Apertura de mercados`;
                            }
                        }
                        break;
                        
                    default:
                        shouldSend = true;
                }
                
                if (shouldSend && html && subject) {
                    const mailOptions = {
                        from: `"EtherAI Sentinel" <${process.env.EMAIL_USER}>`,
                        to: subscriber.email,
                        subject,
                        html
                    };
                    
                    await transporter.sendMail(mailOptions);
                    
                    console.log(`📧 [SENTINEL] Enviado a ${subscriber.email} (${subscriber.plan})`);
                }
            } catch (error) {
                console.error(`❌ [SENTINEL] Error enviando a ${subscriber.email}:`, error.message);
            }
        }
        
        console.log(`✅ [SENTINEL] ${alertType} completado`);
        
    } catch (error) {
        console.error('❌ [SENTINEL] Error en sendToSubscribers:', error.message);
    }
}

function generateChopShieldEmail(regime) {
    const timestamp = new Date().toLocaleString('es-CO', { timeZone: 'America/Bogota' });
    
    return `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <style>
    body { background:#0a0a0a; color:#e0f2fe; font-family:'Inter',sans-serif; margin:0; padding:20px; }
    .container { max-width:520px; margin:0 auto; }
    .header { background:linear-gradient(135deg, #7f1d1d 0%, #1a0a0a 100%); border-top:4px solid #ef4444; border-radius:12px 12px 0 0; padding:20px; text-align:center; }
    .header h1 { color:#ef4444; font-size:22px; margin:0; }
    .content { background:rgba(15,23,42,0.8); padding:20px; border:1px solid #333; }
    .warning { font-size:32px; text-align:center; margin:20px 0; }
    .message { color:#fff; font-size:16px; text-align:center; line-height:1.6; }
    .submessage { color:#888; font-size:12px; text-align:center; margin-top:20px; }
    .footer { text-align:center; padding:20px; color:#444; font-size:10px; }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <h1>🛡️ CHOP SHIELD ACTIVADO</h1>
    </div>
    <div class="content">
      <div class="warning">🚫</div>
      <div class="message">
        <strong>CHOP ZONE DETECTADO.</strong><br><br>
        Cierra todo.<br>
        Yo vigilo por ti.
      </div>
      <div class="submessage">
        Mercado lateral detectado. Las señales serán filtradas.<br>
        ${timestamp}
      </div>
    </div>
    <div class="footer">
      🛡️ ETHERAI SENTINEL V185.0 | Tu Guardaespaldas Cuántico
    </div>
  </div>
</body>
</html>`;
}

function generateSentinelSitrepEmail(subscriber, snapshot, regime, hasSparklines) {
    const timestamp = new Date().toLocaleString('es-CO', { timeZone: 'America/Bogota' });
    const btcSparkline = hasSparklines ? generateSparklineSVG(snapshot.btcHistory) : '';
    const ethSparkline = hasSparklines ? generateSparklineSVG(snapshot.ethHistory) : '';
    
    return `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <style>
    @import url('https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;600;700&family=Inter:wght@400;500;600;700&display=swap');
    body { background:#0a0a0a; color:#e0f2fe; font-family:'Inter',sans-serif; margin:0; padding:20px; }
    .container { max-width:580px; margin:0 auto; }
    .header { background:linear-gradient(135deg, #0a0a0a 0%, #1a1a2e 100%); border-top:4px solid #00ff41; border-radius:12px 12px 0 0; padding:20px; text-align:center; }
    .header h1 { color:#00ff41; font-family:'JetBrains Mono',monospace; font-size:20px; margin:0; }
    .badge { display:inline-block; background:rgba(0,255,65,0.15); border:1px solid #00ff41; color:#00ff41; padding:4px 12px; border-radius:20px; font-size:11px; margin-top:10px; }
    .card { background:rgba(15,23,42,0.6); border:1px solid #1c1c1e; padding:20px; margin:0; }
    .card-title { color:#fff; font-size:13px; font-weight:600; margin:0 0 15px; border-bottom:1px solid #333; padding-bottom:10px; }
    .price-row { display:flex; justify-content:space-between; align-items:center; padding:10px 0; }
    .price-asset { color:#888; font-size:13px; font-weight:600; width:50px; }
    .price-value { font-family:'JetBrains Mono',monospace; font-size:13px; }
    .price-delta { font-family:'JetBrains Mono',monospace; font-size:11px; margin-left:8px; }
    .delta-positive { color:#32D74B; }
    .delta-negative { color:#FF453A; }
    .regime-box { text-align:center; padding:20px; background:linear-gradient(135deg, rgba(15,23,42,0.8) 0%, rgba(30,30,50,0.8) 100%); border:1px solid ${regime.color}40; border-radius:8px; }
    .regime-badge { display:inline-block; background:${regime.color}20; border:1px solid ${regime.color}; color:${regime.color}; padding:6px 14px; border-radius:6px; font-size:12px; font-weight:600; }
    .verdict { font-size:20px; font-weight:700; margin:15px 0 10px; color:${regime.color}; font-family:'JetBrains Mono',monospace; }
    .reason { color:#888; font-size:12px; line-height:1.5; }
    .footer { text-align:center; padding:20px; color:#444; font-size:10px; }
    .cta { display:block; background:linear-gradient(135deg, #00ff41 0%, #00cc33 100%); color:#000; text-decoration:none; padding:12px 24px; border-radius:8px; text-align:center; font-weight:700; margin:20px 0; }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <h1>🛡️ ETHERAI SENTINEL</h1>
      <div class="badge">SITREP V185.0</div>
    </div>
    
    <div class="card">
      <div class="card-title">📊 RADAR DE PRECIOS</div>
      <div class="price-row">
        <span class="price-asset">BTC</span>
        <span class="price-value" style="color: ${snapshot.btcChange24h.color};">
          $${snapshot.btc.toLocaleString('en-US', {minimumFractionDigits: 2})}
          <span style="font-weight: 700;">${snapshot.btcChange24h.formatted}</span>
        </span>
        ${btcSparkline}
      </div>
      <div class="price-row">
        <span class="price-asset">ETH</span>
        <span class="price-value" style="color: ${snapshot.ethChange24h.color};">
          $${snapshot.eth.toLocaleString('en-US', {minimumFractionDigits: 2})}
          <span style="font-weight: 700;">${snapshot.ethChange24h.formatted}</span>
        </span>
        ${ethSparkline}
      </div>
    </div>
    
    <div class="card">
      <div class="regime-box">
        <div class="regime-badge">${regime.emoji} ${regime.regime}</div>
        <div class="verdict">${regime.verdict}</div>
        <div class="reason">${regime.reason}</div>
      </div>
    </div>
    
    <a href="https://agenttrade.ai/sentinel" class="cta">🛡️ ACCEDER AL DASHBOARD</a>
    
    <div class="footer">
      🛡️ ETHERAI SENTINEL V185.0 | ${timestamp}<br>
      Protegiendo tu capital mientras duermes.
    </div>
  </div>
</body>
</html>`;
}

function generatePrecogCrashEmail(crashData) {
    const timestamp = new Date().toLocaleString('es-CO', { timeZone: 'America/Bogota' });
    
    return `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <style>
    body { background:#0a0a0a; color:#e0f2fe; font-family:'Inter',sans-serif; margin:0; padding:20px; }
    .container { max-width:520px; margin:0 auto; }
    .header { background:linear-gradient(135deg, #7f1d1d 0%, #1a0a0a 100%); border-top:4px solid #ef4444; border-radius:12px 12px 0 0; padding:20px; text-align:center; }
    .header h1 { color:#ef4444; font-size:22px; margin:0; }
    .alert-icon { font-size:48px; text-align:center; margin:20px 0; }
    .content { background:rgba(15,23,42,0.8); padding:20px; border:1px solid #333; }
    .message { color:#fff; font-size:16px; text-align:center; line-height:1.6; }
    .details { background:rgba(0,0,0,0.3); padding:12px; border-radius:6px; margin-top:15px; font-family:'JetBrains Mono',monospace; font-size:12px; }
    .footer { text-align:center; padding:20px; color:#444; font-size:10px; }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <h1>🚨 PRECOG CRASH ALERT</h1>
    </div>
    <div class="content">
      <div class="alert-icon">⚠️</div>
      <div class="message">
        <strong>CRASH DETECTADO</strong><br><br>
        Movimiento significativo detectado en el mercado.<br>
        Protocolo de protección activado.
      </div>
      <div class="details">
        📉 Caída: ${crashData?.dropPercent?.toFixed(2) || '>2%'}<br>
        ⏱️ Tiempo: ${crashData?.timeframe || '5 min'}<br>
        🕐 ${timestamp}
      </div>
    </div>
    <div class="footer">
      🛡️ ETHERAI SENTINEL V185.0 | PreCog Protection Active
    </div>
  </div>
</body>
</html>`;
}

function generateQuantumSleepSummary(snapshot, regime) {
    const timestamp = new Date().toLocaleString('es-CO', { timeZone: 'America/Bogota' });
    
    return `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <style>
    body { background:#0a0a0a; color:#e0f2fe; font-family:'Inter',sans-serif; margin:0; padding:20px; }
    .container { max-width:520px; margin:0 auto; }
    .header { background:linear-gradient(135deg, #1e0a2e 0%, #0a1a2e 100%); border-top:4px solid #a855f7; border-radius:12px 12px 0 0; padding:20px; text-align:center; }
    .header h1 { color:#a855f7; font-size:20px; margin:0; }
    .badge { display:inline-block; background:rgba(168,85,247,0.15); border:1px solid #a855f7; color:#a855f7; padding:4px 12px; border-radius:20px; font-size:11px; margin-top:10px; }
    .content { background:rgba(15,23,42,0.8); padding:20px; border:1px solid #333; }
    .summary { color:#fff; font-size:14px; line-height:1.6; }
    .regime-box { text-align:center; padding:15px; background:rgba(0,0,0,0.3); border-radius:8px; margin:15px 0; }
    .regime-badge { display:inline-block; background:${regime.color}20; border:1px solid ${regime.color}; color:${regime.color}; padding:6px 14px; border-radius:6px; font-size:12px; }
    .footer { text-align:center; padding:20px; color:#444; font-size:10px; }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <h1>🔮 QUANTUM SLEEP</h1>
      <div class="badge">RESUMEN DE RIESGO DE APERTURA</div>
    </div>
    <div class="content">
      <div class="summary">
        <strong>Resumen nocturno mientras dormías:</strong><br><br>
        BTC: $${snapshot.btc.toLocaleString()} (${snapshot.btcChange24h.formatted})<br>
        ETH: $${snapshot.eth.toLocaleString()} (${snapshot.ethChange24h.formatted})<br>
        Volatilidad: ${snapshot.btcVolatility.level}
      </div>
      <div class="regime-box">
        <div class="regime-badge">${regime.emoji} ${regime.regime}</div>
        <div style="color:#fff; margin-top:8px;">${regime.verdict}</div>
      </div>
    </div>
    <div class="footer">
      🛡️ ETHERAI SENTINEL V185.0 | ${timestamp}<br>
      Quantum Sleep Mode - Alertas menores pausadas
    </div>
  </div>
</body>
</html>`;
}

export { startTacticalMailer, sendSmartSitRep, sendToSubscribers };
