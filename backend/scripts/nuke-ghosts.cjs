const Redis = require('ioredis');
const r = new Redis({host: '127.0.0.1', port: 6379});

const GHOST_SYMBOLS = ['TAOUSDT', 'XRPUSDT', 'DOTUSDT', 'NEARUSDT', 'INJUSDT', 'TAO', 'XRP', 'DOT', 'NEAR', 'INJ'];

async function main() {
  console.log('=== FASE 1: PURGAR OPEN_TRADES_SET ===');
  const members = await r.smembers('executor:live:open_trades');
  let nuked = 0;
  for (const m of members) {
    try {
      const p = JSON.parse(m);
      const shouldNuke = GHOST_SYMBOLS.some(g => p.symbol.toUpperCase().includes(g));
      if (shouldNuke) {
        console.log('  💀 Nuking from SET:', p.symbol, p.tradeId);
        await r.srem('executor:live:open_trades', m);
        nuked++;
      } else {
        console.log('  ✅ Keeping in SET:', p.symbol, p.tradeId);
      }
    } catch(e) {
      console.log('  ⚠️ Cannot parse member:', m);
    }
  }
  console.log('  Removed ' + nuked + ' ghost members');

  console.log('\n=== FASE 2: BARRER ORDER KEYS ===');
  const orderKeys = await r.keys('executor:live:order:*');
  for (const k of orderKeys) {
    const val = await r.get(k);
    try {
      const o = JSON.parse(val);
      const shouldNuke = GHOST_SYMBOLS.some(g => o.symbol.toUpperCase().includes(g) || k.toUpperCase().includes(g));
      if (shouldNuke && !k.includes('BNB')) {
        console.log('  💀 Nuking order:', k.split(':').pop(), o.symbol);
        await r.del(k);
      } else {
        console.log('  ✅ Keeping order:', k.split(':').pop(), o.symbol);
      }
    } catch(e) {
      console.log('  ⚠️ Cannot parse order:', k, val);
    }
  }

  console.log('\n=== FASE 3: BARRER SYMBOL LOCKS ===');
  const lockKeys = await r.keys('*:symbol_lock:*');
  for (const k of lockKeys) {
    const shouldNuke = GHOST_SYMBOLS.some(g => k.toUpperCase().includes(g));
    if (shouldNuke && !k.includes('BNB')) {
      console.log('  💀 Nuking lock:', k);
      await r.del(k);
    } else {
      console.log('  ✅ Keeping lock:', k);
    }
  }

  console.log('\n=== FASE 4: BARRER TRAILING KEYS ===');
  const trailKeys = await r.keys('executor:live:trailing_*');
  for (const k of trailKeys) {
    const shouldNuke = GHOST_SYMBOLS.some(g => k.toUpperCase().includes(g));
    if (shouldNuke) {
      console.log('  💀 Nuking trailing:', k);
      await r.del(k);
    } else {
      console.log('  ✅ Keeping trailing:', k);
    }
  }

  console.log('\n=== ESTADO FINAL ===');
  const remaining = await r.smembers('executor:live:open_trades');
  console.log('  Trades in SET:', remaining.length);
  for (const m of remaining) {
    try {
      const p = JSON.parse(m);
      console.log('    ' + p.symbol + ' ' + p.tradeId + ' (side: ' + ((await getTradeSide(p.tradeId)) || 'unknown') + ')');
    } catch(e) { console.log('    ' + m); }
  }

  const allKeys = await r.keys('executor:live:*');
  console.log('  Total executor:live keys:', allKeys.length);
  allKeys.sort().forEach(k => console.log('    ' + k));

  await r.quit();
  console.log('\n✅ Cleanup complete');
}

async function getTradeSide(tradeId) {
  const orderVal = await r.get('executor:live:order:' + tradeId);
  if (!orderVal) return null;
  try { return JSON.parse(orderVal).side; } catch(e) { return null; }
}

main().catch(e => { console.error(e); process.exit(1); });
