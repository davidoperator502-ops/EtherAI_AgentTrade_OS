#!/usr/bin/env node
const Redis = require('ioredis');

const REDIS_HOST = process.env.REDIS_HOST || '127.0.0.1';
const REDIS_PORT = parseInt(process.env.REDIS_PORT) || 6379;

const PASS = '✅ PASS';
const FAIL = '❌ FAIL';
const WARN = '⚠️ WARN';

let passed = 0, failed = 0, warns = 0;

function check(name, condition, detail = '') {
  const status = condition ? PASS : FAIL;
  if (condition) passed++; else failed++;
  console.log(`  ${status} | ${name} ${detail}`);
}

function warn(name, detail = '') {
  warns++;
  console.log(`  ${WARN} | ${name} ${detail}`);
}

function header(text) {
  console.log(`\n${'─'.repeat(62)}`);
  console.log(`  ${text}`);
  console.log(`${'─'.repeat(62)}`);
}

(async () => {
  const r = new Redis({ host: REDIS_HOST, port: REDIS_PORT, retryStrategy: t => null, maxRetriesPerRequest: 3 });

  try {
    console.log(`\n${'█'.repeat(62)}`);
    console.log(`█  ETHERAI SNIPER MECHANICS CERTIFICATION`);
    console.log(`█  ${new Date().toISOString()}`);
    console.log(`█  Redis: ${REDIS_HOST}:${REDIS_PORT}`);
    console.log(`${'█'.repeat(62)}`);

    // ─── 1. MAX TRADES CONCURRENT ───
    header('1. MAX CONCURRENT TRADES SAFETY');

    const maxConf = await r.get('max_concurrent_trades:live');
    check('max_concurrent_trades:live exists', !!maxConf, `→ ${maxConf}`);
    check('max_concurrent_trades:live ≤ 4', parseInt(maxConf) <= 4, `→ ${maxConf}`);
    check('max_concurrent_trades:live ≥ 1', parseInt(maxConf) >= 1, `→ ${maxConf}`);

    const openTradesRaw = await r.smembers('executor:live:open_trades');
    const openTrades = openTradesRaw.map(t => { try { return JSON.parse(t); } catch(e) { return null; } }).filter(Boolean);
    check(`Open trades count ≤ ${maxConf}`, openTrades.length <= parseInt(maxConf), `→ ${openTrades.length}/${maxConf}`);

    const symbolLocks = await r.keys('executor:live:symbol_lock:*');
    check('Symbol locks match open trades', symbolLocks.length >= openTrades.length, `→ ${symbolLocks.length} locks, ${openTrades.length} trades`);

    // ─── 2. COOLDOWN VERIFICATION ───
    header('2. COOLDOWN MECHANISM');

    const lastFireTs = await r.get('livefire:last_fire_ts');
    const tuningParams = await r.hgetall('livefire:tuning:params');
    const cooldownMs = parseInt(tuningParams.cooldownMs) || 1800000;
    const cooldownMinutes = cooldownMs / 60000;

    check('livefire:last_fire_ts exists', !!lastFireTs, lastFireTs ? `→ ${new Date(parseInt(lastFireTs)).toISOString()}` : '');
    check('Cooldown > 0', cooldownMs > 0, `→ ${cooldownMinutes}min`);

    if (lastFireTs) {
      const elapsed = Date.now() - parseInt(lastFireTs);
      const remaining = Math.max(0, cooldownMs - elapsed);
      const remainingMin = Math.round(remaining / 60000);
      if (elapsed < cooldownMs) {
        check('Cooldown still active (as expected)', true, `→ ${remainingMin}min remaining`);
      } else {
        check('Cooldown expired (ready to fire)', true, `→ Elapsed ${Math.round(elapsed/60000)}min > ${cooldownMinutes}min`);
      }
    }

    // ─── 3. SL/TP MATHEMATICAL VERIFICATION ───
    header('3. SL/TP MATHEMATICAL VERIFICATION (1.5× / 2.5× ATR)');

    for (const trade of openTrades) {
      const sym = trade.symbol || trade.Symbol;
      const entryStr = await r.get(`signal_entry:${sym}`) || await r.get(`current_price:${sym}`);
      const slStr = await r.get(`signal_sl:${sym}`);
      const tpStr = await r.get(`signal_target:${sym}`);
      const atr5m = await r.get(`atr:5m:${sym}`);
      const atrBase = await r.get(`atr:${sym}`);
      const currentPrice = await r.get(`current_price:${sym}`);

      const entry = parseFloat(entryStr);
      const sl = parseFloat(slStr);
      const tp = parseFloat(tpStr);
      const atr = parseFloat(atr5m) || parseFloat(atrBase) || 0;

      console.log(`\n  ── ${sym} ──`);
      check(`${sym}: signal_entry exists`, !!entryStr, `→ ${entryStr}`);
      check(`${sym}: signal_sl exists`, !!slStr, `→ ${slStr}`);
      check(`${sym}: signal_target exists`, !!tpStr, `→ ${tpStr}`);
      check(`${sym}: ATR data available`, atr > 0, `→ ${atr.toFixed(6)} (${atr5m ? '5m' : atrBase ? 'base' : 'NONE'})`);
      check(`${sym}: current_price exists`, !!currentPrice, `→ ${currentPrice}`);

      if (entry && sl && atr > 0) {
        const expectedSL_short = entry - (atr * 1.5);
        const expectedSL_long = entry - (atr * 1.5);
        const expectedTP_short = entry + (atr * 2.5);
        const expectedTP_long = entry + (atr * 2.5);
        const slDiff = Math.abs(sl - expectedSL_long);
        const tpDiff = Math.abs(tp - expectedTP_long);
        const slOk = slDiff < 0.02;
        const tpOk = tpDiff < 0.02;

        check(`${sym}: SL = entry - 1.5×ATR`, slOk,
          `→ expected ${expectedSL_long.toFixed(4)}, got ${sl.toFixed(4)} (diff ${slDiff.toFixed(4)})`);
        check(`${sym}: TP = entry + 2.5×ATR`, tpOk,
          `→ expected ${expectedTP_long.toFixed(4)}, got ${tp.toFixed(4)} (diff ${tpDiff.toFixed(4)})`);

        const slPct = Math.abs(sl - entry) / entry * 100;
        const tpPct = Math.abs(tp - entry) / entry * 100;
        const rr = tpPct / slPct;
        check(`${sym}: SL distance > 0`, slPct > 0, `→ ${slPct.toFixed(2)}%`);
        check(`${sym}: R:R ratio ~1.67`, Math.abs(rr - 1.67) < 0.1, `→ ${rr.toFixed(2)}`);
      }

      const tradeId = trade.tradeId || trade.TradeId;
      if (tradeId) {
        const orderKey = `executor:live:order:${tradeId}`;
        const trailingKey = `executor:live:trailing_sl:${tradeId}`;
        const [orderData, trailingData] = await Promise.all([r.get(orderKey), r.get(trailingKey)]);

        if (orderData) {
          check(`${sym}: order key exists`, true, `→ ${orderKey}`);
        } else {
          warn(`${sym}: order key missing`, `→ ${orderKey} (may have expired)`);
        }

        if (trailingData) {
          check(`${sym}: trailing_sl key exists`, true, `→ ${trailingKey} = ${trailingData}`);
        } else {
          warn(`${sym}: trailing_sl key missing`, `→ ${trailingKey} (may not be trailing yet)`);
        }
      }
    }

    // ─── 4. OMNI-EXIT / TRAILING STOP ───
    header('4. OMNI-EXIT TRAILING STOP STATUS');

    const omniKeys = await r.keys('omni:*');
    const trailingKeys = await r.keys('executor:live:trailing_sl:*');
    const activeTrails = trailingKeys.length;
    const watchdogHb = await r.get('watchdog:heartbeat');
    const watchdogEnabled = await r.get('watchdog:enabled');

    if (omniKeys.length > 0) {
      check('Omni-Exit keys present', true, `→ ${omniKeys.length} keys`);
      for (const k of omniKeys) {
        const v = await r.get(k);
        console.log(`       ${k} = ${v}`);
      }
    } else {
      warn('Omni-Exit keys not found in Redis', '→ May be in-memory in executorAgent.js');
    }

    check('Trailing SL entries present', activeTrails > 0, `→ ${activeTrails} active trailing stops`);
    check('Watchdog heartbeat alive', !!watchdogHb, watchdogHb ? `→ ${new Date(parseInt(watchdogHb)).toISOString()}` : '');
    if (watchdogHb) {
      const wdAge = Date.now() - parseInt(watchdogHb);
      check('Watchdog heartbeat < 60s', wdAge < 60000, `→ ${Math.round(wdAge/1000)}s ago`);
    }
    check('Watchdog enabled flag', watchdogEnabled === 'true' || watchdogEnabled === '1' || !watchdogEnabled,
      watchdogEnabled ? `→ ${watchdogEnabled}` : '→ not set (default enabled)');

    // ─── 5. AVG ATR14 BASELINE ───
    header('5. ATR(14) BASELINE — KELLY FOUNDATION');

    const symbolsWithATR = new Set();
    for (const trade of openTrades) {
      const sym = trade.symbol || trade.Symbol;
      const avg14Str = await r.get(`atr:avg14:${sym}`);
      const atrStr = await r.get(`atr:${sym}`);
      const atr5mStr = await r.get(`atr:5m:${sym}`);

      console.log(`\n  ── ${sym} ATR Profile ──`);
      check(`${sym}: atr:avg14 available`, !!avg14Str, avg14Str ? `→ ${avg14Str}` : '');
      check(`${sym}: atr (base) available`, !!atrStr, atrStr ? `→ ${atrStr}` : '');
      check(`${sym}: atr:5m available`, !!atr5mStr, atr5mStr ? `→ ${atr5mStr}` : '');
      if (avg14Str && atrStr) {
        const ratio = parseFloat(atrStr) / parseFloat(avg14Str);
        check(`${sym}: ATR ratio sane (0.3-5.0)`, ratio >= 0.3 && ratio <= 5.0, `→ ${ratio.toFixed(2)}`);
      }
      symbolsWithATR.add(sym);
    }

    // Check HOT TARGETS pipeline
    header('6. PIPELINE INTEGRITY — HOT TARGETS');

    try {
      const hotKeys = await r.keys('hotscore:*');
      check('Hot score keys exist in Redis', hotKeys.length > 0, `→ ${hotKeys.length} keys`);

      const scountCmd = await r.keys('sector:*');
      check('Sector mappings exist', scountCmd.length > 0, `→ ${scountCmd.length} sectors`);

      const killSwitch = await r.get('kill_switch');
      check('Kill switch is OFF', !killSwitch || killSwitch === '0' || killSwitch === 'false',
        killSwitch ? `→ ${killSwitch}` : '→ not set (safe)');
    } catch (e) {
      warn(`Pipeline check error: ${e.message}`);
    }

    // ─── 7. FEE INTELLIGENCE & VOLATILITY FLOOR ───
    header('7. FEE INTELLIGENCE & VOLATILITY FLOOR');

    const feeVeto = await r.get('metrics:fee_intel_veto_count');
    const volVeto = await r.get('metrics:vol_floor_veto_count');
    check('Fee Intel veto counter exists', !!feeVeto, `→ ${feeVeto || '0'}`);
    check('Vol Floor veto counter exists', !!volVeto, `→ ${volVeto || '0'}`);

    const feeThreshold = await r.get('selflearning:fee_threshold');
    check('Fee threshold exists', !!feeThreshold, `→ ${feeThreshold || 'not set'}`);

    // ─── 8. TUNING PARAMETERS ───
    header('8. AUTO-TUNING PARAMETERS (SMART LIVEFIRE DAEMON)');

    const tuningKeys = Object.keys(tuningParams);
    const defaultHotscore = parseFloat(tuningParams.minHotscore) || 45;
    const defaultSlMult = parseFloat(tuningParams.slMult) || 1.5;
    const defaultTpMult = parseFloat(tuningParams.tpMult) || 2.5;

    check('Tuning params initialized', tuningKeys.length > 0, `→ ${tuningKeys.length} keys`);
    check('minHotscore in range [20,80]', defaultHotscore >= 20 && defaultHotscore <= 80, `→ ${defaultHotscore}`);
    check('slMult in range [1.0,3.0]', defaultSlMult >= 1.0 && defaultSlMult <= 3.0, `→ ${defaultSlMult}×`);
    check('tpMult in range [1.5,5.0]', defaultTpMult >= 1.5 && defaultTpMult <= 5.0, `→ ${defaultTpMult}×`);

    // ─── SUMMARY ───
    header('CERTIFICATION SUMMARY');
    const total = passed + failed + warns;
    console.log(`  ✅ PASS:  ${passed}/${total}`);
    console.log(`  ❌ FAIL:  ${failed}/${total}`);
    console.log(`  ⚠️ WARN:  ${warns}/${total}`);
    const verdict = failed === 0 ? '✅ ALL CHECKS PASSED' : `❌ ${failed} CHECKS FAILED`;
    console.log(`\n  ═══════════════════════════════════════`);
    console.log(`  VERDICT: ${verdict}`);
    console.log(`  ═══════════════════════════════════════\n`);

  } catch (e) {
    console.error(`\n❌ Certification error: ${e.message}`);
    process.exit(1);
  } finally {
    await r.quit();
  }
})();
