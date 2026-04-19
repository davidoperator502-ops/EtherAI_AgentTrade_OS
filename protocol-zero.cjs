const fs = require('fs');
const path = require('path');

console.log("🧹 PROTOCOLO ZERO - PURGA COMPLETA...");

const files = [
    path.join(__dirname, 'data', 'shadow-state.json'),
    path.join(__dirname, 'backend', 'data', 'shadow-state.json'),
    path.join(__dirname, 'backend', 'data', 'shadow-state.backup.json')
];

const cleanState = {
    bank: { balance: 100, equity: 100 },
    positions: [],
    tradesHistory: [],
    currentPrices: {},
    totalRealizedPnL: 0,
    auditLogs: [],
    portfolios: [
        { id: 'F-100', name: 'Micro Scout', balance: 100, initialBalance: 100, mode: 'Conservative', symbols: ['BTCUSDT', 'ETHUSDT'], maxDrawdownPct: 5, isActive: true, strategy: 'Micro Scalper', pnl: 0, pnlPct: 0, maxDrawdown: 0, totalTrades: 0 },
        { id: 'F-1K', name: 'Tactical Squad', balance: 1000, initialBalance: 1000, mode: 'Balanced', symbols: ['BTCUSDT', 'SOLUSDT'], maxDrawdownPct: 10, isActive: false, strategy: 'Swing Hunter', pnl: 0, pnlPct: 0, maxDrawdown: 0, totalTrades: 0 },
        { id: 'F-10K', name: 'Strike Fleet', balance: 10000, initialBalance: 10000, mode: 'Aggressive', symbols: ['ETHUSDT', 'BNBUSDT'], maxDrawdownPct: 15, isActive: false, strategy: 'Momentum Rider', pnl: 0, pnlPct: 0, maxDrawdown: 0, totalTrades: 0 },
        { id: 'F-1M', name: 'Leviathan Core', balance: 1000000, initialBalance: 1000000, mode: 'Aggressive', symbols: ['BTCUSDT', 'ETHUSDT', 'SOLUSDT', 'BNBUSDT'], maxDrawdownPct: 20, isActive: false, strategy: 'Institutional', pnl: 0, pnlPct: 0, maxDrawdown: 0, totalTrades: 0 }
    ],
    lastIgnition: { confidence: 0, rsi: 50, adx: 0, timestamp: 0 },
    totalRealizedPnl: 0
};

files.forEach(f => {
    if (fs.existsSync(f)) {
        fs.writeFileSync(f, JSON.stringify(cleanState, null, 2));
        console.log(`✅ Purgado: ${f}`);
    }
});

console.log("\n✅ PROTOCOLO ZERO COMPLETADO.");
console.log("   - Balance: $100");
console.log("   - Solo Micro Scout ACTIVO");
