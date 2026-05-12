const Redis = require('ioredis');
const r = new Redis({host: '127.0.0.1', port: 6379});

async function main() {
  // Check all executor:live keys
  const keys = await r.keys('executor:live:*');
  keys.sort();
  console.log('\n=== ALL executor:live KEYS ===');
  for (const k of keys) {
    const t = await r.type(k);
    const ttl = await r.ttl(k);
    let val = '';
    if (t === 'string') {
      val = await r.get(k);
      if (k.includes('order:')) {
        try { val = JSON.stringify(JSON.parse(val)); } catch(e) {}
      }
    } else if (t === 'set') {
      const members = await r.smembers(k);
      val = members.length + ' members';
      if (members.length > 0) {
        val += '\n';
        for (const m of members) {
          try { const p = JSON.parse(m); val += '    ' + p.symbol + ' ' + p.tradeId + '\n'; }
          catch(e) { val += '    ' + m + '\n'; }
        }
      }
    }
    console.log('  ' + k + ' [' + t + '] TTL:' + ttl + ' ' + val);
  }

  // Check for ANY stale symbol locks across all prefixes
  const allLocks = await r.keys('*:symbol_lock:*');
  if (allLocks.length > 0) {
    console.log('\n=== ALL symbol_locks (any prefix) ===');
    for (const l of allLocks) {
      console.log('  ' + l + ' TTL:' + (await r.ttl(l)));
    }
  }

  // Check what positions are OPEN on Hyperliquid right now
  console.log('\n=== EXCHANGE STATE (via multiExchangeEngine) ===');
  try {
    const mem = require('./src/engine/multiExchangeEngine');
    // Can't instantiate easily, skip
    console.log('  (check via pm2 logs EtherAI-Executor-LIVE for [STARTUP-INJECT]/[L1→REDIS])');
  } catch(e) {
    console.log('  (multiExchangeEngine load skipped)');
  }

  // Show consolidated report
  console.log('\n=== CONSOLIDATED REPORT ===');
  const setMembers = await r.smembers('executor:live:open_trades');
  const ghostSymbols = ['TAO', 'XRP', 'DOT', 'NEAR', 'INJ'];
  let ghostFound = false;
  for (const m of setMembers) {
    try {
      const p = JSON.parse(m);
      for (const g of ghostSymbols) {
        if (p.symbol.toUpperCase().includes(g)) {
          console.log('  ❌ GHOST DETECTED: ' + p.symbol + ' ' + p.tradeId);
          ghostFound = true;
        }
      }
    } catch(e) {}
  }
  if (!ghostFound) console.log('  ✅ No ghost symbols in OPEN_TRADES_SET');

  // Check order direction
  const orderKeys = keys.filter(k => k.includes(':order:'));
  for (const ok of orderKeys) {
    const orderVal = await r.get(ok);
    if (orderVal) {
      try {
        const o = JSON.parse(orderVal);
        console.log('  ✅ Order ' + ok.split(':').pop() + ' -> ' + o.symbol + ' ' + o.side + ' @ ' + o.entryPrice + ' SL:' + o.stopLoss);
      } catch(e) { console.log('  ⚠️ Cannot parse order: ' + ok); }
    }
  }

  await r.quit();
}

main().catch(e => { console.error(e); process.exit(1); });
