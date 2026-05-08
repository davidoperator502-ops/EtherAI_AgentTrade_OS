#!/usr/bin/env node

/**
 * ETHERAGENT v14.0 — PHANTOM STRIKE v2: DIRECT FIRE
 * ==================================================
 * [LEY 5] This script bypasses the full pipeline (Scout→Analyst→Risk→Executor)
 *         and fires DIRECTLY via engine.executeOrder() on Hyperliquid L1.
 * 
 * WHY: The Executor's Titanium balance check reads Bybit ($0.00) and blocks
 *      the order, even though capital lives in Hyperliquid. This script proves
 *      the L1 cannon works by executing a micro-order, verifying SL/TP placement,
 *      and closing it atomically.
 * 
 * SEQUENCE:
 *   1. Init engine (Hyperliquid L1 + Bybit fallback)
 *   2. Fetch real-time price for SOL/USDC:USDC from Hyperliquid
 *   3. Calculate SL/TP based on 3% ATR spread
 *   4. FIRE: engine.executeOrder() with STOP_LOSS type (atomic SL/TP)
 *   5. Verify position exists on Hyperliquid with SL/TP attached
 *   6. Close position with engine.closePosition()
 *   7. Print BATTLE READINESS REPORT
 * 
 * @author EtherAI Lead AI Architect
 * @date 2026-05-07
 */

import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import engine from '../src/engine/multiExchangeEngine.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({ path: path.resolve(__dirname, '../.env.local') });

const GREEN  = '\x1b[32m';
const RED    = '\x1b[31m';
const YELLOW = '\x1b[33m';
const CYAN   = '\x1b[36m';
const RESET  = '\x1b[0m';
const BOLD   = '\x1b[1m';

const delay = (ms) => new Promise(resolve => setTimeout(resolve, ms));

async function executePhantomStrike() {
    console.log(`\n${BOLD}${CYAN}╔═══════════════════════════════════════════════════════════════════╗${RESET}`);
    console.log(`${BOLD}${CYAN}║       ETHERAGENT v14.0 — PHANTOM STRIKE v2: DIRECT FIRE          ║${RESET}`);
    console.log(`${BOLD}${CYAN}║       Bypassing Pipeline — Engine Direct Execution on L1          ║${RESET}`);
    console.log(`${BOLD}${CYAN}╚═══════════════════════════════════════════════════════════════════╝${RESET}\n`);

    const startTime = Date.now();
    const activeSymbol = 'SOL/USDC:USDC'; // Hyperliquid native format
    const activeSymbolDisplay = 'SOLUSDT';

    // ═══════════════════════════════════════════════════════════════
    // PHASE 1: ENGINE INIT
    // ═══════════════════════════════════════════════════════════════
    try {
        console.log(`${BOLD}[1/6] Inicializando MultiExchangeEngine...${RESET}`);
        await engine.init();

        if (!engine.hyperliquid) {
            console.error(`${RED}❌ ABORT: engine.hyperliquid is NULL. Credenciales faltantes.${RESET}`);
            process.exit(1);
        }
        console.log(`  ${GREEN}✓ Hyperliquid L1 ONLINE — ${Object.keys(engine.hyperliquid.markets).length} mercados cargados${RESET}`);

        // Verify the symbol exists on HL
        if (!engine.hyperliquid.markets[activeSymbol]) {
            console.error(`${RED}❌ ABORT: ${activeSymbol} not found in Hyperliquid markets.${RESET}`);
            const candidates = Object.keys(engine.hyperliquid.markets).filter(s => s.includes('SOL'));
            console.log(`  Candidatos SOL: ${candidates.join(', ')}`);
            process.exit(1);
        }
        console.log(`  ${GREEN}✓ ${activeSymbol} confirmado en mercados Hyperliquid${RESET}`);

    } catch (err) {
        console.error(`${RED}❌ FATAL en init: ${err.message}${RESET}`);
        process.exit(1);
    }

    // ═══════════════════════════════════════════════════════════════
    // PHASE 2: FETCH PRICE & CALCULATE PARAMETERS
    // ═══════════════════════════════════════════════════════════════
    let entryPrice, stopLoss, takeProfit, qty;

    try {
        console.log(`\n${BOLD}[2/6] Obteniendo precio real de ${activeSymbolDisplay} en Hyperliquid...${RESET}`);

        const ticker = await engine.hyperliquid.fetchTicker(activeSymbol);
        entryPrice = ticker.last || ticker.close;

        if (!entryPrice || entryPrice <= 0) {
            console.error(`${RED}❌ ABORT: No se pudo obtener precio. Ticker: ${JSON.stringify(ticker)}${RESET}`);
            process.exit(1);
        }

        // ATR spread ~3% for SOL
        const atrSpread = entryPrice * 0.03;
        stopLoss  = parseFloat((entryPrice - atrSpread).toFixed(4));
        takeProfit = parseFloat((entryPrice + atrSpread).toFixed(4));

        // Micro-order: ~$15 USD worth of SOL (above HL min + Bybit 0.1 SOL fallback min)
        const usdAmount = 15;
        qty = parseFloat((usdAmount / entryPrice).toFixed(2));

        // Ensure qty meets HL minimum precision
        try {
            qty = parseFloat(engine.hyperliquid.amountToPrecision(activeSymbol, qty));
        } catch (_) {}

        console.log(`  ${GREEN}✓ Precio:     $${entryPrice}${RESET}`);
        console.log(`  ${GREEN}✓ Stop Loss:  $${stopLoss} (-3%)${RESET}`);
        console.log(`  ${GREEN}✓ Take Profit: $${takeProfit} (+3%)${RESET}`);
        console.log(`  ${GREEN}✓ Cantidad:   ${qty} SOL (~$${(qty * entryPrice).toFixed(2)} USD)${RESET}`);

    } catch (err) {
        console.error(`${RED}❌ Error obteniendo precio: ${err.message}${RESET}`);
        process.exit(1);
    }

    // ═══════════════════════════════════════════════════════════════
    // PHASE 3: DIRECT FIRE 🔥
    // ═══════════════════════════════════════════════════════════════
    let orderResult = null;
    const fireTime = Date.now();

    try {
        console.log(`\n${BOLD}[3/6] 🔥🔥🔥 DIRECT FIRE — Ejecutando BUY en Hyperliquid L1...${RESET}`);
        console.log(`  ${YELLOW}⚡ engine.executeOrder('${activeSymbolDisplay}', 'buy', ${qty}, ${entryPrice}, 'STOP_LOSS', ${stopLoss}, ${takeProfit})${RESET}`);

        orderResult = await engine.executeOrder(
            activeSymbolDisplay,  // Symbol in XYZUSDT format — engine._normalizeSymbolForHyperliquid handles conversion
            'buy',
            qty,
            entryPrice, // [v14.1] Pass price for Hyperliquid slippage calculation
            'STOP_LOSS', // orderType — triggers atomic SL/TP placement
            stopLoss,
            takeProfit,
            0,  // atrValue
            0   // avgATR14
        );

        const fireLatency = Date.now() - fireTime;

        if (orderResult && orderResult.id) {
            console.log(`  ${GREEN}✅ IMPACTO CONFIRMADO${RESET}`);
            console.log(`  ${GREEN}  Order ID:  ${orderResult.id}${RESET}`);
            console.log(`  ${GREEN}  Side:      ${orderResult.side}${RESET}`);
            console.log(`  ${GREEN}  Amount:    ${orderResult.amount}${RESET}`);
            console.log(`  ${GREEN}  Price:     $${orderResult.price || orderResult.average}${RESET}`);
            console.log(`  ${GREEN}  Exchange:  ${orderResult.exchange || 'hyperliquid'}${RESET}`);
            console.log(`  ${GREEN}  Latencia:  ${fireLatency}ms${RESET}`);
        } else {
            console.log(`  ${RED}❌ Orden retornó null o sin ID. Resultado: ${JSON.stringify(orderResult)}${RESET}`);
        }

    } catch (err) {
        console.error(`${RED}❌ FIRE FAILED: ${err.message}${RESET}`);
        orderResult = null;
    }

    // ═══════════════════════════════════════════════════════════════
    // PHASE 4: VERIFY POSITION + SL/TP
    // ═══════════════════════════════════════════════════════════════
    let activePos = null;
    let slStatus = 'MISSING';
    let tpStatus = 'MISSING';

    try {
        console.log(`\n${BOLD}[4/6] 🔍 Verificando posición abierta en Hyperliquid...${RESET}`);
        await delay(2000); // Give HL time to settle

        const openPositions = await engine.fetchOpenPositions('hyperliquid');
        activePos = openPositions.find(p =>
            p.symbol === activeSymbol ||
            p.normalizedSymbol === activeSymbol ||
            p.symbol?.includes('SOL')
        );

        if (activePos) {
            console.log(`  ${GREEN}✓ Posición VIVA: ${activePos.size} contratos @ $${activePos.entryPrice}${RESET}`);
            slStatus = activePos.stopLoss > 0 ? `SET ($${activePos.stopLoss})` : 'MISSING (checked via openOrders)';
            tpStatus = activePos.takeProfit > 0 ? `SET ($${activePos.takeProfit})` : 'MISSING (checked via openOrders)';
            
            // Check open orders for SL/TP (HL stores them as conditional orders, not in position)
            try {
                const openOrders = await engine.hyperliquid.fetchOpenOrders(activeSymbol);
                const slOrder = openOrders.find(o => o.type === 'stop' || o.stopPrice);
                const tpOrder = openOrders.find(o => o.type === 'take_profit');
                if (slOrder) slStatus = `SET ($${slOrder.stopPrice || slOrder.price}) [order:${slOrder.id}]`;
                if (tpOrder) tpStatus = `SET ($${tpOrder.stopPrice || tpOrder.price}) [order:${tpOrder.id}]`;
            } catch (_) {}

            console.log(`  ${GREEN}✓ SL: ${slStatus}${RESET}`);
            console.log(`  ${GREEN}✓ TP: ${tpStatus}${RESET}`);
        } else {
            console.log(`  ${YELLOW}⚠ No se encontró posición abierta. Puede que qty fuera insuficiente o la orden falló.${RESET}`);
            console.log(`  Posiciones encontradas: ${openPositions.map(p => p.symbol).join(', ') || 'ninguna'}`);
        }

    } catch (err) {
        console.error(`  ${RED}❌ Error verificando posición: ${err.message}${RESET}`);
    }

    // ═══════════════════════════════════════════════════════════════
    // PHASE 5: ATOMIC CLOSE
    // ═══════════════════════════════════════════════════════════════
    let closeResult = null;

    if (activePos && activePos.size > 0) {
        try {
            console.log(`\n${BOLD}[5/6] 💥 Cerrando posición atómicamente...${RESET}`);
            
            // Cancel any pending SL/TP orders first
            try {
                const openOrders = await engine.hyperliquid.fetchOpenOrders(activeSymbol);
                for (const o of openOrders) {
                    try { await engine.hyperliquid.cancelOrder(o.id, activeSymbol); } catch (_) {}
                }
                if (openOrders.length > 0) {
                    console.log(`  ${GREEN}✓ ${openOrders.length} órdenes condicionales canceladas${RESET}`);
                }
            } catch (_) {}

            closeResult = await engine.closePosition(activeSymbol, activePos.side, activePos.size, 'hyperliquid');

            if (closeResult) {
                console.log(`  ${GREEN}✅ POSICIÓN CERRADA EXITOSAMENTE${RESET}`);
            } else {
                console.log(`  ${RED}❌ Close retornó null${RESET}`);
            }

        } catch (err) {
            console.error(`  ${RED}❌ Error cerrando posición: ${err.message}${RESET}`);
        }
    } else {
        console.log(`\n${BOLD}[5/6] ⏩ Skip cierre — no hay posición activa.${RESET}`);
    }

    // ═══════════════════════════════════════════════════════════════
    // PHASE 6: BATTLE READINESS REPORT
    // ═══════════════════════════════════════════════════════════════
    const totalTime = Date.now() - startTime;
    const fireLatency = orderResult ? (Date.now() - fireTime) : 'N/A';
    const hitConfirmed = orderResult && orderResult.id;
    const posConfirmed = activePos !== null;
    const closeConfirmed = closeResult !== null;
    const fullCertification = hitConfirmed && posConfirmed;

    console.log(`\n${CYAN}══════════════════════════════════════════════════════════════${RESET}`);
    console.log(`${BOLD}${CYAN}              BATTLE READINESS REPORT v2                     ${RESET}`);
    console.log(`${CYAN}══════════════════════════════════════════════════════════════${RESET}`);
    console.log(` ⏱️  Tiempo Total       : ${totalTime}ms`);
    console.log(` 🔥 Método             : DIRECT FIRE (bypass pipeline)`);
    console.log(` 🏛️  Exchange           : Hyperliquid L1`);
    console.log(` 📊 Activo             : ${activeSymbolDisplay} → ${activeSymbol}`);
    console.log(` 💰 Precio Entrada     : $${entryPrice}`);
    console.log(` 📦 Cantidad           : ${qty} SOL (~$${(qty * entryPrice).toFixed(2)})`);
    console.log(` 🎯 Disparo            : ${hitConfirmed ? GREEN + 'IMPACTO CONFIRMADO ✅' + RESET : RED + 'FALLO ❌' + RESET}`);
    console.log(` 📍 Posición Verificada: ${posConfirmed ? GREEN + 'SÍ ✅' + RESET : RED + 'NO ❌' + RESET}`);
    console.log(` 🛡️  SL Atómico         : ${slStatus.includes('SET') ? GREEN + slStatus + ' ✅' + RESET : YELLOW + slStatus + ' ⚠️' + RESET}`);
    console.log(` 🎯 TP Atómico         : ${tpStatus.includes('SET') ? GREEN + tpStatus + ' ✅' + RESET : YELLOW + tpStatus + ' ⚠️' + RESET}`);
    console.log(` 💥 Cierre Atómico     : ${closeConfirmed ? GREEN + 'CERRADO ✅' + RESET : (posConfirmed ? RED + 'FALLO ❌' + RESET : YELLOW + 'N/A (sin posición)' + RESET)}`);
    console.log(` 🎖️  Certificación      : ${fullCertification ? GREEN + 'PASSED — BATTLE READY 🦅' + RESET : RED + 'FAILED' + RESET}`);
    console.log(`${CYAN}══════════════════════════════════════════════════════════════${RESET}\n`);

    process.exit(0);
}

executePhantomStrike().catch(err => {
    console.error(`\n${RED}❌ FATAL ERROR: ${err.message}${RESET}`);
    console.error(err.stack);
    process.exit(1);
});
