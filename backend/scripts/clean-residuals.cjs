const Redis = require('ioredis');
const r = new Redis({host:'127.0.0.1',port:6379});

async function main() {
  const members = await r.smembers('executor:live:open_trades');
  for (const m of members) {
    try {
      const p = JSON.parse(m);
      if (p.symbol.includes('TAO') || p.symbol.includes('DOT') || p.symbol.includes('XRP') || p.symbol.includes('NEAR') || p.symbol.includes('INJ')) {
        console.log('Eliminando:', p.symbol, p.tradeId);
        await r.srem('executor:live:open_trades', m);
        await r.del('executor:live:order:' + p.tradeId);
        await r.del('executor:live:trailing_sl:' + p.tradeId);
        await r.del('executor:live:trailing_tp:' + p.tradeId);
        await r.del('executor:live:symbol_lock:' + p.symbol);
      }
    } catch(e) {}
  }
  const ghostLocks = ['TAOUSDT','DOTUSDT','XRPUSDT','NEARUSDT','INJUSDT'];
  for (const sym of ghostLocks) {
    const keys = await r.keys('*:symbol_lock:' + sym);
    for (const k of keys) {
      console.log('Eliminando lock:', k);
      await r.del(k);
    }
  }
  const remaining = await r.smembers('executor:live:open_trades');
  console.log('\nMiembros restantes:', remaining.length);
  remaining.forEach(m => { try { const p = JSON.parse(m); console.log(' ', p.symbol, p.tradeId); } catch(e){} });
  const keys = await r.keys('executor:live:*');
  console.log('\nKeys restantes:', keys.length);
  keys.sort().forEach(k => console.log(' ', k));
  await r.quit();
}
main().catch(e => { console.error(e); process.exit(1); });
