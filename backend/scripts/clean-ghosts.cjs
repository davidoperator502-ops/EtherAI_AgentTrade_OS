const Redis = require('ioredis');
const r = new Redis({host: '127.0.0.1', port: 6379});

async function main() {
  const members = await r.smembers('executor:live:open_trades');
  const ghosts = members.filter(m => {
    try {
      const p = JSON.parse(m);
      return p.tradeId && p.tradeId.startsWith('guard-');
    } catch(e) { return false; }
  });
  console.log('Ghosts found:', ghosts.length);
  for (const g of ghosts) {
    const p = JSON.parse(g);
    console.log('  Purging:', p.symbol, p.tradeId);
    await r.srem('executor:live:open_trades', g);
    await r.del('executor:live:order:' + p.tradeId);
    await r.del('executor:live:trailing_sl:' + p.tradeId);
    await r.del('executor:live:trailing_tp:' + p.tradeId);
    await r.del('executor:live:symbol_lock:' + p.symbol);
  }

  const locks = await r.keys('executor:live:symbol_lock:*');
  const ghostSymbols = ['TAOUSDT', 'XRPUSDT', 'DOTUSDT', 'NEARUSDT', 'INJUSDT'];
  for (const lock of locks) {
    for (const gs of ghostSymbols) {
      if (lock.endsWith(gs)) {
        console.log('  Deleting stale lock:', lock);
        await r.del(lock);
      }
    }
  }

  const remaining = await r.smembers('executor:live:open_trades');
  console.log('\nRemaining in SET:', remaining.length);
  remaining.forEach(m => {
    try { const p = JSON.parse(m); console.log('  KEEP:', p.symbol, p.tradeId); }
    catch(e) { console.log('  KEEP:', m); }
  });

  const keys = await r.keys('executor:live:*');
  console.log('\nTotal executor:live keys:', keys.length);
  keys.sort().forEach(k => console.log('  ' + k));

  await r.quit();
}

main().catch(e => { console.error(e); process.exit(1); });
