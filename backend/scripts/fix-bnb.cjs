const Redis = require('ioredis');
const r = new Redis({host: '127.0.0.1', port: 6379});

async function main() {
  // Remove BNB from open_trades set so startup injection re-creates it fresh
  const members = await r.smembers('executor:live:open_trades');
  for (const m of members) {
    try {
      const p = JSON.parse(m);
      if (p.symbol.includes('BNB')) {
        console.log('Removing BNB from SET to force clean re-injection:', p.tradeId);
        await r.srem('executor:live:open_trades', m);
      }
    } catch(e) {}
  }

  // Clean up stale locks that don't belong to BNB
  const locks = await r.keys('*:symbol_lock:*');
  for (const l of locks) {
    if (!l.includes('BNB')) {
      console.log('Removing stale lock:', l);
      await r.del(l);
    } else {
      console.log('Keeping BNB lock:', l);
    }
  }

  // Clean any trailing/order keys that aren't BNB
  const allKeys = await r.keys('executor:live:*');
  for (const k of allKeys) {
    if (k.includes('in_flight') || k.includes('open_trades')) continue;
    if (!k.includes('BNB')) {
      console.log('Removing stale key:', k);
      await r.del(k);
    }
  }

  const remaining = await r.smembers('executor:live:open_trades');
  console.log('\nFinal SET members:', remaining.length);
  remaining.forEach(m => { try { const p = JSON.parse(m); console.log('  ' + p.symbol + ' ' + p.tradeId); } catch(e) {} });

  const finalKeys = await r.keys('executor:live:*');
  console.log('\nFinal keys:', finalKeys.length);
  finalKeys.sort().forEach(k => console.log('  ' + k));

  await r.quit();
}

main().catch(e => { console.error(e); process.exit(1); });
