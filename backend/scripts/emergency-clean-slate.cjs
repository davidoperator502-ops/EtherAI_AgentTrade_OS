#!/usr/bin/env node
/**
 * EMERGENCY CLEAN SLATE v1.0 — v19.7.1
 * Comando único de purga rápida para el Comandante.
 *
 * Uso: node scripts/emergency-clean-slate.cjs
 *
 * Secuencia:
 *   1. Detener OmegaSyncGuard (evita recreación de fantasmas)
 *   2. Purgar Redis: ghost trades, orders, symbol_locks, trailing keys
 *   3. Recargar Executor-LIVE (STARTUP-INJECT con True Sight Patch)
 *   4. Verificar estado final (ghost detector)
 */

const { execSync } = require('child_process');
const path = require('path');

const BACKEND_DIR = path.resolve(__dirname);
const PM2 = 'pm2';
const REDIS_CLI = 'redis-cli';
const NODE = 'node';

function run(cmd, label) {
  console.log(`\n▶ ${label}`);
  console.log(`  $ ${cmd}`);
  try {
    const out = execSync(cmd, { cwd: BACKEND_DIR, timeout: 30000, stdio: 'pipe' });
    const str = out.toString().trim();
    if (str) console.log(`  ${str.replace(/\n/g, '\n  ')}`);
    console.log(`  ✅ OK`);
    return str;
  } catch (e) {
    console.log(`  ⚠️  ${e.message}`);
    return null;
  }
}

async function main() {
  console.log(`
╔══════════════════════════════════════════╗
║  EMERGENCY CLEAN SLATE v1.0             ║
║  Operation Clean Slate — v19.7.1        ║
╚══════════════════════════════════════════╝
  `);

  // Step 1: Stop OmegaSyncGuard
  run(`${PM2} stop EtherAI-OmegaSyncGuard`, 'Deteniendo OmegaSyncGuard...');
  run(`${PM2} status EtherAI-OmegaSyncGuard --no-color | grep OmegaSyncGuard`, 'Verificando estado...');

  // Step 2: Purge Redis — all ghost symbols
  const GHOST_SYMBOLS = ['TAOUSDT', 'XRPUSDT', 'DOTUSDT', 'NEARUSDT', 'INJUSDT',
                         'TAO', 'XRP', 'DOT', 'NEAR', 'INJ'];
  for (const sym of GHOST_SYMBOLS) {
    run(`${REDIS_CLI} keys '*${sym}*' | ${REDIS_CLI} del 2>/dev/null || true`,
        `Purgando llaves con ${sym}...`);
  }

  // Step 3: Clean OPEN_TRADES_SET via node script
  run(`${NODE} -e "
    const Redis = require('./node_modules/ioredis');
    const r = new Redis({host:'127.0.0.1',port:6379});
    (async()=>{
      const members = await r.smembers('executor:live:open_trades');
      let removed = 0;
      for(const m of members) {
        try {
          const p = JSON.parse(m);
          const ghosts = ['TAOUSDT','XRPUSDT','DOTUSDT','NEARUSDT','INJUSDT'];
          if(ghosts.some(g=>p.symbol.toUpperCase().includes(g))) {
            await r.srem('executor:live:open_trades', m);
            await r.del('executor:live:order:'+p.tradeId);
            await r.del('executor:live:trailing_sl:'+p.tradeId);
            await r.del('executor:live:trailing_tp:'+p.tradeId);
            removed++;
          }
        } catch(e) {}
      }
      console.log('Ghost trades removed from SET: '+removed);
      const remaining = await r.smembers('executor:live:open_trades');
      console.log('Remaining in SET: '+remaining.length);
      await r.quit();
    })();
  "`, 'Purgando ghost trades del OPEN_TRADES_SET...');

  // Step 4: Reload Executor-LIVE
  run(`${PM2} reload EtherAI-Executor-LIVE`, 'Recargando Executor-LIVE...');
  run(`sleep 15 && ${NODE} -e "
    const Redis = require('./node_modules/ioredis');
    const r = new Redis({host:'127.0.0.1',port:6379});
    (async()=>{
      const members = await r.smembers('executor:live:open_trades');
      console.log('Trades after restart: '+members.length);
      for(const m of members) {
        try {
          const p = JSON.parse(m);
          const order = await r.get('executor:live:order:'+p.tradeId);
          const o = JSON.parse(order||'{}');
          console.log('  '+p.symbol+' | side: '+o.side+' | entry: '+o.entryPrice+' | SL: '+o.stopLoss);
        } catch(e) { console.log('  '+m); }
      }
      await r.quit();
    })();
  "`, 'Esperando STARTUP-INJECT (15s) y verificando...');

  // Step 5: Run ghost detector
  run(`${NODE} scripts/detect-ghost-trades.cjs --live 2>&1`, 'Ejecutando detect-ghost-trades...');

  console.log(`

╔══════════════════════════════════════════╗
║  ✅ CLEAN SLATE COMPLETE                ║
║  Revisar outputs arriba para confirmar  ║
╚══════════════════════════════════════════╝
  `);
}

main().catch(console.error);
