const fs = require('fs');
const path = require('path');

const statePath = path.join(__dirname, '../data/shadow-state.json');
const backupDir = path.join(__dirname, '../data/backup');
const backupPath = path.join(backupDir, `shadow-state-${Date.now()}.json`);

if (!fs.existsSync(backupDir)) {
    fs.mkdirSync(backupDir, { recursive: true });
}

if (fs.existsSync(statePath)) {
    fs.copyFileSync(statePath, backupPath);
    console.log(`📦 [BACKUP] Estado anterior guardado en: ${backupPath}`);
}

let state = {};
if (fs.existsSync(statePath)) {
    state = JSON.parse(fs.readFileSync(statePath, 'utf8'));
}

state.bank = { balance: 1000, equity: 1000 };
state.total = { USDT: 1000 };
state.equity = 1000;
state.positions = [];
state.tradesHistory = [];
state.totalRealizedPnL = 0;
state.lastReset = new Date().toISOString();

fs.writeFileSync(statePath, JSON.stringify(state, null, 2), 'utf8');

console.log('💰 [BANK] Bóveda reiniciada con $1,000 USD. Backup creado. Listo para QUANT PHALANX V239.0');