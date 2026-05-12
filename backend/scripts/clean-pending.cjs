const Redis = require('ioredis');
const r = new Redis({host:'127.0.0.1',port:6379});

async function main() {
  // Inspect pending queue
  const len = await r.llen('livefire:pending_trades');
  console.log('Pending trades length:', len);
  const all = await r.lrange('livefire:pending_trades', 0, -1);
  for (let i = 0; i < all.length; i++) {
    try {
      const p = JSON.parse(all[i]);
      console.log('  [' + i + ']', p.symbol, p.side, 'value:', p.positionSizeUSD);
    } catch(e) {
      console.log('  [' + i + ']', all[i]);
    }
  }
  // Nuke it if it has ghost entries
  if (len > 0) {
    const ghostSymbols = ['TAO', 'XRP', 'DOT', 'NEAR', 'INJ'];
    let hasGhost = false;
    for (const x of all) {
      try {
        const p = JSON.parse(x);
        if (ghostSymbols.some(g => (p.symbol || '').toUpperCase().includes(g))) {
          hasGhost = true;
          break;
        }
      } catch(e) {}
    }
    if (hasGhost) {
      console.log('\nGhosts detectados en pending queue. Purgando...');
      await r.del('livefire:pending_trades');
      console.log('livefire:pending_trades eliminada.');
    }
  }
  // Clean stale no_reinject keys (may have old ones from previous cycles)
  const noReinjectKeys = await r.keys('executor:live:no_reinject:*');
  if (noReinjectKeys.length > 0) {
    console.log('\nNo-reinject keys encontradas:', noReinjectKeys.length);
    for (const k of noReinjectKeys) {
      console.log('  ' + k + ' TTL:' + (await r.ttl(k)));
    }
  }
  // Clean stale symbol locks from ghosts
  const locks = await r.keys('*:symbol_lock:*');
  for (const l of locks) {
    const sym = l.split(':').pop();
    if (['TAOUSDT','XRPUSDT','DOTUSDT','NEARUSDT','INJUSDT'].includes(sym)) {
      console.log('\nEliminando lock stale:', l);
      await r.del(l);
    }
  }
  // Final clean: remove orphan trailing keys for non-existent trades
  const trailKeys = await r.keys('executor:live:trailing_*');
  for (const tk of trailKeys) {
    const tradeId = tk.split(':').pop();
    const orderKey = 'executor:live:order:' + tradeId;
    if (!(await r.exists(orderKey))) {
      console.log('\nEliminando trailing huérfano:', tk);
      await r.del(tk);
    }
  }
  console.log('\nDone.');
  await r.quit();
}
main().catch(e => { console.error(e); process.exit(1); });
