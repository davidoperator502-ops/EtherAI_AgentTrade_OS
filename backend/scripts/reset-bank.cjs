const fs = require('fs');
const path = require('path');

const statePath = path.join(__dirname, '../data/shadow-state.json');

try {
    const state = JSON.parse(fs.readFileSync(statePath, 'utf8'));

    state.bank = { balance: 1000, equity: 1000 };
    state.total = { USDT: 1000 };
    state.equity = 1000;
    state.positions = [];
    state.tradesHistory = [];
    state.totalRealizedPnL = 0;

    fs.writeFileSync(statePath, JSON.stringify(state, null, 2));
    console.log('💰 [BANK] Bóveda reiniciada: $1,000 USD inyectados. Historial purgado. Listo para Operación Phalanx.');
} catch (err) {
    console.error('❌ [BANK] Error:', err.message);
    process.exit(1);
}