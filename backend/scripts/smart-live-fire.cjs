#!/usr/bin/env node
const Redis = require('ioredis');
require('dotenv').config({ path: __dirname + '/../.env.local' });
const { EXECUTOR_MODE, MODE_PREFIX } = require('./get-mode-prefix.cjs');

const SL_MULT = 1.5;
const TP_MULT = 2.5;
const LEVERAGE = 3;
const MIN_NOTIONAL_USD = 16;
const MIN_QTY = 0.001;
const BANNED = new Set(['ZECUSDT','PIXELUSDT','NEOUSDT','IOTAUSDT','CRVUSDT','AXSUSDT','PEPEUSDT','1000PEPEUSDT','SHIBUSDT','1000SHIBUSDT']);

function getPrecision(p) {
  if (p < 0.0001) return 10;
  if (p < 0.01) return 8;
  if (p < 1) return 6;
  if (p < 100) return 4;
  return 2;
}

async function main() {
  console.log('═══════════════════════════════════════════════════════════════');
  console.log('  ETHERAI SMART LIVE-FIRE — ORÁCULO TÁCTICO DE UN SOLO USO');
  console.log(`  Modo: ${EXECUTOR_MODE} | Prefijo: ${MODE_PREFIX}`);
  console.log('═══════════════════════════════════════════════════════════════\n');

  const redisCmd = new Redis({ host: '127.0.0.1', port: 6379, lazyConnect: true });
  const redisPub = new Redis({ host: '127.0.0.1', port: 6379, lazyConnect: true });
  await Promise.all([redisCmd.connect(), redisPub.connect()]);
  console.log('✅ Redis conectado\n');

  try {
    const macroRegime = (await redisCmd.get('macro:regime:btc')) || 'NEUTRAL';
    const btcPrice = (await redisCmd.get('current_price:BTCUSDT')) || 'N/A';
    console.log(`📡 MACRO REGIMEN: ${macroRegime} | BTC: $${btcPrice}\n`);

    console.log('🔍 Escaneando hotspots del mercado...');
    let cursor = '0';
    const candidates = [];
    do {
      const [next, keys] = await redisCmd.scan(cursor, 'MATCH', 'hotscore:*', 'COUNT', 200);
      cursor = next;
      for (const k of keys) {
        const sym = k.replace('hotscore:', '');
        if (BANNED.has(sym)) continue;
        const s = parseFloat(await redisCmd.get(k));
        if (!isNaN(s) && s > 0) candidates.push({ symbol: sym, score: s });
      }
    } while (cursor !== '0');

    if (!candidates.length) {
      console.log('❌ No hay hot scores. ¿Scout funcionando?');
      return;
    }

    candidates.sort((a, b) => b.score - a.score);
    console.log('🏆 Top-5 activos más calientes:');
    candidates.slice(0, 5).forEach((c, i) => console.log(`   ${i+1}. ${c.symbol} — HotScore: ${c.score.toFixed(1)}`));

    let sel = null;
    for (const c of candidates) {
      const [ps, a5, a1] = await Promise.all([
        redisCmd.get(`current_price:${c.symbol}`),
        redisCmd.get(`atr:5m:${c.symbol}`),
        redisCmd.get(`atr:${c.symbol}`),
      ]);
      const p = parseFloat(ps);
      const atr = parseFloat(a5) || parseFloat(a1) || 0;
      if (!p || p <= 0 || !atr || atr <= 0) {
        console.log(`   ⏭️ ${c.symbol}: datos incompletos (price=${ps}, atr=${a5||a1})`);
        continue;
      }
      sel = { symbol: c.symbol, score: c.score, price: p, atr };
      break;
    }

    if (!sel) {
      console.log('\n❌ Ningún activo tiene datos completos. ¿Scout y ATR backfill activos?');
      return;
    }

    const { symbol, score: hotScore, price, atr } = sel;
    const prec = getPrecision(price);
    const atrPct = (atr / price * 100);

    console.log(`\n🎯 ACTIVO SELECCIONADO: ${symbol}`);
    console.log(`   Precio: $${price.toFixed(prec)}`);
    console.log(`   HotScore: ${hotScore.toFixed(1)}`);
    console.log(`   ATR(14): ${atr.toFixed(6)} (${atrPct.toFixed(3)}%)`);

    let direction;
    if (macroRegime === 'BULLISH' || (macroRegime !== 'BEARISH' && hotScore > 50)) {
      direction = 'buy';
    } else if (macroRegime === 'BEARISH' || hotScore < 50) {
      direction = 'sell';
    } else {
      direction = 'buy';
    }

    const dEmoji = direction === 'buy' ? '🟢 LONG' : '🔴 SHORT';
    const rationale = direction === 'buy'
      ? (macroRegime === 'BULLISH' ? 'Macro BULLISH' : 'HotScore > 50')
      : (macroRegime === 'BEARISH' ? 'Macro BEARISH' : 'HotScore < 50');
    console.log(`\n🧠 DECISIÓN TÁCTICA: ${dEmoji}`);
    console.log(`   Macro: ${macroRegime} | HotScore: ${hotScore.toFixed(1)} → ${rationale}`);

    const stopLoss = direction === 'buy' ? price - (atr * SL_MULT) : price + (atr * SL_MULT);
    const target = direction === 'buy' ? price + (atr * TP_MULT) : price - (atr * TP_MULT);

    if (stopLoss <= 0 || target <= 0) {
      console.log(`\n❌ SL/TP inválido. ATR demasiado grande para el precio.`);
      return;
    }

    const slPct = ((stopLoss - price) / price * 100);
    const tpPct = ((target - price) / price * 100);

    console.log(`\n📐 CÁLCULO CUANTITATIVO:`);
    console.log(`   SL (${SL_MULT}×ATR): $${stopLoss.toFixed(prec)} (${slPct.toFixed(2)}%)`);
    console.log(`   TP (${TP_MULT}×ATR): $${target.toFixed(prec)} (${tpPct.toFixed(2)}%)`);
    console.log(`   R:R Ratio: ${Math.abs(tpPct / slPct).toFixed(2)}`);

    let qty = MIN_NOTIONAL_USD / price;
    let posUSD = MIN_NOTIONAL_USD;
    if (qty < MIN_QTY) {
      qty = MIN_QTY;
      posUSD = qty * price;
    }
    qty = parseFloat(qty.toFixed(6));

    console.log(`\n💰 POSICIÓN:`);
    console.log(`   Nocional: $${posUSD.toFixed(2)}`);
    console.log(`   Leverage: ${LEVERAGE}x`);
    console.log(`   QTY: ${qty}`);
    console.log(`   Margen: $${(posUSD / LEVERAGE).toFixed(2)}`);

    const tradeId = `live-fire-${Date.now()}-${Math.random().toString(36).substr(2,6)}`;
    const atrP = Math.max(prec, 6);

    const signal = {
      tradeId,
      symbol,
      price: price.toFixed(prec),
      volume: 0,
      entry: price.toFixed(prec),
      target: target.toFixed(prec),
      stopLoss: stopLoss.toFixed(prec),
      hotScore: hotScore.toFixed(1),
      direction,
      atr: atr.toFixed(atrP),
      depthMetrics: null,
      timestamp: Date.now(),
      source: 'smart-live-fire',
    };

    const payload = {
      ...signal,
      direction,
      entry: price.toFixed(prec),
      target: target.toFixed(prec),
      stopLoss: stopLoss.toFixed(prec),
      atr: atr.toFixed(atrP),
      atrSource: 'redis',
      slDistance: Math.abs(price - stopLoss).toFixed(prec),
      tpDistance: Math.abs(target - price).toFixed(prec),
      volatilityRank: Math.round(hotScore),
      timestamp: Date.now(),
      positionSizeUSD: posUSD,
      qty,
      kellyFraction: 1.0,
      atrFactor: 1.0,
      availableBalance: 0,
      takeProfit: target.toFixed(prec),
      entryPrice: price.toFixed(prec),
      side: direction,
      qtyCalculationInfo: `LiveFire: $${posUSD.toFixed(2)} / $${price.toFixed(prec)} = ${qty} coins`,
    };

    console.log(`\n🚀 INYECTANDO SEÑAL A RISK_DECISION...`);
    await redisPub.publish('RISK_DECISION', JSON.stringify(payload));
    console.log(`   ✅ Publicado en canal RISK_DECISION`);

    await Promise.all([
      redisCmd.set(`signal_entry:${symbol}`, payload.entry),
      redisCmd.set(`signal_target:${symbol}`, payload.target),
      redisCmd.set(`signal_sl:${symbol}`, payload.stopLoss),
      redisCmd.set(`hotscore:${symbol}`, payload.hotScore),
      redisCmd.set(`atr:${symbol}`, payload.atr),
      redisCmd.set(`signal_time:${symbol}`, new Date().toLocaleTimeString()),
      redisCmd.set(`signal_direction:${symbol}`, direction),
      redisCmd.set(`current_price:${symbol}`, price.toFixed(prec)),
      redisCmd.set(`signal_ts:${symbol}`, String(Date.now())),
    ]);
    console.log(`   ✅ Claves auxiliares estampadas en Redis`);

    console.log(`\n═══════════════════════════════════════════════════════════════`);
    console.log(`  ✅ SMART LIVE-FIRE COMPLETADO`);
    console.log(`  🆔 Trade ID: ${tradeId}`);
    console.log(`  🎯 ${symbol} | ${dEmoji} | Entry: $${price.toFixed(prec)}`);
    console.log(`  🛡️ SL: $${stopLoss.toFixed(prec)} | 🎯 TP: $${target.toFixed(prec)}`);
    console.log(`  💰 QTY: ${qty} | Nocional: $${posUSD.toFixed(2)} @ ${LEVERAGE}x`);
    console.log(`  ⏱️ ${new Date().toISOString()}`);
    console.log('═══════════════════════════════════════════════════════════════\n');

  } catch (err) {
    console.error(`\n❌ Error crítico: ${err.message}`);
    console.error(err.stack);
  } finally {
    await Promise.all([redisCmd.quit(), redisPub.quit()]);
    console.log('🔌 Conexiones Redis cerradas.');
  }
}

main();
