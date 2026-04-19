import { emailCitadel } from './backend/src/core/emailCitadel.js';
import { exec } from 'child_process';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

console.log("🚀 Iniciando Simulacro DEFCON 1...");

const soundsPath = join(__dirname, 'backend', 'sounds');

const mpg123Path = `"${join(__dirname, 'bin', 'mpg123')}"`;
exec(`${mpg123Path} strike.wav`, (error, stdout, stderr) => {
    if (error) {
        console.error("⚠️ Error de audio:", error.message);
    } else {
        console.log("🔊 Audio físico OK.");
    }
});

emailCitadel.add('Leviathan Core', 'CLOSE', { 
    symbol: 'BTCUSDT', 
    netPnl: 500.50, 
    tierName: 'TIER_3',
    exitPrice: 71000,
    entryPrice: 70500,
    side: 'BUY',
    size: 0.01,
    leverage: 10,
    balance: 10000,
    portfolioPnL: 500.50,
    portfolioPnLPct: 5.26,
    winRate: 65.5,
    totalTrades: 23,
    avgWin: 150,
    avgLoss: 75,
    maxDrawdown: 3.2,
    mlConfidence: 85,
    rsi: 58,
    ema12: 70800,
    ema50: 70500,
    ema200: 69000,
    adx: 28,
    atr: 450,
    sentiment: 'BULLISH',
    riskReward: '2.5',
    holdingTime: '45m',
    roe: 7.15
});

console.log("📧 Correo encolado. Revisa tu bandeja de Gmail en 10 segundos.");
setTimeout(() => {
    console.log("✅ Simulacro completado.");
    process.exit(0);
}, 10000);
