#!/usr/bin/env node

/**
 * ═══════════════════════════════════════════════════════════════════════════
 * ETHERAI HYPERLIQUID BALANCE SYNC v1.0
 * ═══════════════════════════════════════════════════════════════════════════
 * Sincroniza el balance real de la L1 (Hyperliquid) con el estado de Redis.
 * ═══════════════════════════════════════════════════════════════════════════
 */

import multiExchangeEngine from '../src/engine/multiExchangeEngine.js';
import { getSharedClient } from '../src/utils/redisClient.js';

/**
 * ═══════════════════════════════════════════════════════════════════════════
 * ETHERAI HYPERLIQUID BALANCE SYNC v1.1
 * ═══════════════════════════════════════════════════════════════════════════
 * [LEY 5] HWM solo se actualiza si L1 supera el récord anterior.
 *          Balance siempre se sincroniza con L1 real.
 * ═══════════════════════════════════════════════════════════════════════════
 */

async function sync() {
  console.log(`\n\u{1F3E6} [SYNC] Iniciando sincronizaci\u00f3n de balance real...`);
  
  try {
    await multiExchangeEngine.init();
    
    const realBalance = await multiExchangeEngine.getHyperliquidBalance();
    
    if (realBalance === null || isNaN(realBalance)) {
      throw new Error("No se pudo obtener el balance desde Hyperliquid.");
    }
    
    console.log(`\u2705 [L1] Balance verificado en Hyperliquid: $${realBalance.toFixed(2)}`);
    
    const redis = getSharedClient();
    
    // Leer HWM actual
    const currentHwmStr = await redis.get('titanium:hwm');
    const currentHwm = parseFloat(currentHwmStr);
    const currentBalanceStr = await redis.get('titanium:balance');
    const currentBalance = parseFloat(currentBalanceStr);
    const balanceDelta = !isNaN(currentBalance) ? realBalance - currentBalance : 0;
    
    // Siempre actualizar balance
    await redis.set('titanium:balance', realBalance.toFixed(2));
    console.log(`\u2705 [REDIS] titanium:balance: $${currentBalanceStr || 'N/A'} \u2192 $${realBalance.toFixed(2)} (${balanceDelta >= 0 ? '+' : ''}$${balanceDelta.toFixed(2)})`);
    
    // HWM: solo actualizar si hay nuevo m\u00e1ximo hist\u00f3rico
    if (!isNaN(currentHwm) && realBalance > currentHwm) {
      await redis.set('titanium:hwm', realBalance.toFixed(2));
      console.log(`\u2705 [REDIS] titanium:hwm: $${currentHwm.toFixed(2)} \u2192 $${realBalance.toFixed(2)} (\u{1F4C8} NUEVO M\u00c1XIMO!)`);
    } else if (isNaN(currentHwm)) {
      await redis.set('titanium:hwm', realBalance.toFixed(2));
      console.log(`\u2705 [REDIS] titanium:hwm inicializado en $${realBalance.toFixed(2)}`);
    } else {
      const drawdown = currentHwm - realBalance;
      console.log(`\u26a0\uFE0F [REDIS] titanium:hwm SIN CAMBIOS: $${currentHwm.toFixed(2)} (drawdown: -$${drawdown.toFixed(2)})`);
    }
    
    console.log(`\u{1F680} [STATUS] Sistema sincronizado con la realidad financiera.\n`);
    process.exit(0);
  } catch (err) {
    console.error(`\n\u274C [ERROR] Falla en la sincronizaci\u00f3n: ${err.message}`);
    process.exit(1);
  }
}

sync();
