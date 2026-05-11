#!/usr/bin/env node
// v18.6 — Run this script directly on the Frankfurt server (NOT via SSH proxy)
// Usage: node backend/scripts/check-ghost-health.cjs
const { execSync } = require('child_process');
const REDIS = 'redis-cli';

function run(cmd) {
  try {
    const out = execSync(cmd, { timeout: 15000, shell: true });
    return out.toString().trim();
  } catch (e) { return `ERROR: ${e.message}`; }
}

console.log('\n═══════════════════════════════════════════');
console.log('  🦅 GHOST SNIPER HEALTH CHECK v18.6');
console.log('═══════════════════════════════════════════\n');

// 1. Ghost Sniper Metrics
const metrics = run(`${REDIS} mget metrics:ghost_maker_attempts metrics:ghost_maker_fills metrics:ghost_smart_fallbacks metrics:ghost_aborts metrics:ghost_saved_fees_usd`).split('\n');
console.log('📊 GHOST SNIPER METRICS:');
console.log(`  Attempts:       ${metrics[0] || 0}`);
console.log(`  Fills:          ${metrics[1] || 0}`);
console.log(`  Smart Fallbacks: ${metrics[2] || 0}`);
console.log(`  Aborts:         ${metrics[3] || 0}`);
console.log(`  Fees Saved:     $${parseFloat(metrics[4] || 0).toFixed(2)}`);
const fillRate = parseInt(metrics[0]) > 0 ? ((parseInt(metrics[1] || 0) / parseInt(metrics[0])) * 100).toFixed(1) : 'N/A';
console.log(`  Fill Rate:      ${fillRate}%`);
console.log();

// 2. Open Trades
const trades = run(`${REDIS} smembers executor:live:open_trades`).split('\n').filter(Boolean);
console.log(`📌 OPEN TRADES: ${trades.length} position(s)`);
for (const t of trades) {
  try {
    const p = JSON.parse(t);
    console.log(`  ${p.symbol} | ${p.executorMode} | opened ${new Date(p.openedAt).toISOString()}`);
  } catch { console.log(`  ${t}`); }
}
console.log();

// 3. Q-Table Ghost Entries (non-zero) — stored as HASH
const qtableRaw = run(`${REDIS} hgetall selflearning:q_table`).split('\n');
console.log('🧠 Q-TABLE GHOST ENTRIES:');
let found = false;
if (qtableRaw.length >= 2 && qtableRaw[0] !== 'ERROR') {
  for (let i = 0; i < qtableRaw.length; i += 2) {
    if (qtableRaw[i] && qtableRaw[i].startsWith('ghost:') && parseFloat(qtableRaw[i+1] || 0) !== 0) {
      const val = parseFloat(qtableRaw[i+1]);
      const icon = val > 0.5 ? '🟢' : val < -0.3 ? '🔴' : '🟡';
      console.log(`  ${icon} ${qtableRaw[i]} = ${val.toFixed(4)}`);
      found = true;
    }
  }
}
if (!found) console.log('  (todas en cero o vacías — sistema limpio)');
console.log();

// 4. Balance
const balance = run(`${REDIS} get titanium:balance`);
console.log(`💰 BALANCE: $${balance || 'N/A'}`);
console.log('═══════════════════════════════════════════\n');
