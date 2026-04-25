#!/usr/bin/env node
/**
 * ═══════════════════════════════════════════════════════════════════════════
 * ETHERAI PAPER TRACKER - FASE 2: CUARENTENA DE 72 HORAS
 * Monitorea el rendimiento del modo paper en tiempo real
 * 
 * Uso: node paper-tracker.cjs
 * ═══════════════════════════════════════════════════════════════════════════
 */

const { exec } = require('child_process');
const chalk = require('chalk');

const brand = chalk.cyanBright.bold;
const highlight = chalk.greenBright.bold;
const warn = chalk.yellowBright.bold;
const danger = chalk.redBright.bold;
const dimmed = chalk.gray;

// Colors for PnL
const pnlGreen = chalk.greenBright;
const pnlRed = chalk.redBright;

// Configuration
const QUARANTINE_HOURS = 72;
const SLIPPAGE_PERCENT = 0.001; // 0.1% simulated slippage

let sessionStartTime = null;
let initialBalance = 10000; // USD virtual

function getRedisData(command) {
    return new Promise((resolve) => {
        exec(command, (err, stdout) => {
            resolve(stdout.trim());
        });
    });
}

function parseTrades(tradeStrings) {
    const trades = [];
    for (const t of tradeStrings) {
        try {
            trades.push(JSON.parse(t));
        } catch (e) {
            // Skip invalid
        }
    }
    return trades;
}

function calculateMetrics(trades) {
    if (trades.length === 0) {
        return {
            totalTrades: 0,
            pnl: 0,
            pnlPercent: 0,
            winRate: 0,
            avgWin: 0,
            avgLoss: 0,
            maxDrawdown: 0,
            slippage: 0,
            netPnl: 0
        };
    }
    
    let pnl = 0;
    let wins = 0;
    let losses = 0;
    let totalWins = 0;
    let totalLosses = 0;
    let peak = initialBalance;
    let maxDrawdown = 0;
    let runningBalance = initialBalance;
    
    for (const trade of trades) {
        const tradePnl = parseFloat(trade.pnl) || 0;
        
        // Apply simulated slippage (0.1% of trade value)
        const slippage = Math.abs(tradePnl * SLIPPAGE_PERCENT);
        
        pnl += tradePnl;
        runningBalance += tradePnl;
        
        // Track drawdown
        if (runningBalance > peak) peak = runningBalance;
        const drawdown = (peak - runningBalance) / peak * 100;
        if (drawdown > maxDrawdown) maxDrawdown = drawdown;
        
        // Win/Loss stats
        if (tradePnl > 0) {
            wins++;
            totalWins += tradePnl;
        } else if (tradePnl < 0) {
            losses++;
            totalLosses += Math.abs(tradePnl);
        }
    }
    
    const totalTrades = wins + losses;
    const winRate = totalTrades > 0 ? (wins / (wins + losses) * 100) : 0;
    const avgWin = wins > 0 ? totalWins / wins : 0;
    const avgLoss = losses > 0 ? totalLosses / losses : 0;
    const slippageTotal = Math.abs(pnl * SLIPPAGE_PERCENT);
    const netPnl = pnl - slippageTotal;
    const pnlPercent = (pnl / initialBalance * 100);
    
    return {
        totalTrades,
        pnl: pnl.toFixed(2),
        pnlPercent: pnlPercent.toFixed(2),
        winRate: winRate.toFixed(1),
        avgWin: avgWin.toFixed(2),
        avgLoss: avgLoss.toFixed(2),
        maxDrawdown: maxDrawdown.toFixed(2),
        slippage: slippageTotal.toFixed(2),
        netPnl: netPnl.toFixed(2)
    };
}

function formatTimeSince(startTime) {
    const hours = Math.floor((Date.now() - startTime) / 3600000);
    const minutes = Math.floor(((Date.now() - startTime) % 3600000) / 60000);
    return `${hours}h ${minutes}m`;
}

function getPhase(hoursElapsed) {
    if (hoursElapsed < 24) return { phase: 'DÍA 1', name: 'SUPERVIVENCIA', color: chalk.yellow };
    if (hoursElapsed < 48) return { phase: 'DÍA 2', name: 'EVOLUCIÓN', color: chalk.cyan };
    return { phase: 'DÍA 3', name: 'RENTABILIDAD', color: chalk.green };
}

async function runTracker() {
    console.clear();
    
    // Get trade history - handle quoted JSON
    const tradeData = await getRedisData("redis-cli lrange 'audit:trade_history:paper' 0 -1");
    let tradeStrings = tradeData.split('\n').filter(t => t.trim());
    
    // Unquote JSON strings if needed (redis-cli adds quotes)
    tradeStrings = tradeStrings.map(t => {
        try {
            // If it's a quoted string, unquote it
            if (t.startsWith('"') && t.endsWith('"')) {
                return JSON.parse(t);
            }
            return JSON.parse(t);
        } catch (e) {
            return t;
        }
    });
    
    const trades = parseTrades(tradeStrings);
    const metrics = calculateMetrics(trades);
    
    // Get last optimization
    const lastOpt = await getRedisData("redis-cli get 'cognitive:last_optimization'");
    
    // Get optimal params
    const params = await getRedisData("redis-cli get 'cognitive:optimal_params'");
    const paramsObj = params ? JSON.parse(params) : null;
    
    console.log(brand(`
  ═══════════════════════════════════════════════════════════════════════
  🔬 ETHERAI PAPER TRACKER v8.2 - CUARENTENA DE 72 HORAS
  ═══════════════════════════════════════════════════════════════════════
  `));
    
    // Session time
    if (!sessionStartTime) {
        sessionStartTime = Date.now() - (24 * 60 * 60 * 1000); // Assume started yesterday for demo
    }
    
    const hoursElapsed = (Date.now() - sessionStartTime) / 3600000;
    const phase = getPhase(hoursElapsed);
    
    console.log(dimmed(`  Fase: ${phase.color(phase.phase + ' - ' + phase.name)} | Tiempo: ${formatTimeSince(sessionStartTime)}`));
    console.log(dimmed(`  Objetivo: ${QUARANTINE_HOURS} horas | Inicio: ${new Date(sessionStartTime).toLocaleString()}\n`));
    
    // Main metrics
    console.log(highlight(`  📊 MÉTRICAS DE LA CUARENTENA`));
    console.log(`  ─────────────────────────────────────────────────────────────`);
    console.log(`  ${chalk.white('Total Trades:')}     ${chalk.cyan(metrics.totalTrades)}`);
    console.log(`  ${chalk.white('PnL Virtual:')}     ${parseFloat(metrics.pnl) >= 0 ? pnlGreen(metrics.pnl + ' USD') : pnlRed(metrics.pnl + ' USD')} (${metrics.pnlPercent}%)`);
    console.log(`  ${chalk.white('Win Rate:')}        ${parseFloat(metrics.winRate) >= 50 ? pnlGreen(metrics.winRate + '%') : pnlRed(metrics.winRate + '%')}`);
    console.log(`  ${chalk.white('Avg Win:')}         ${pnlGreen(metrics.avgWin)} USD`);
    console.log(`  ${chalk.white('Avg Loss:')}        ${pnlRed(metrics.avgLoss)} USD`);
    console.log(`  ${chalk.white('Max Drawdown:')}    ${parseFloat(metrics.maxDrawdown) > 10 ? danger(metrics.maxDrawdown + '%') : warn(metrics.maxDrawdown + '%')}`);
    console.log(`  ${chalk.white('Slippage (0.1%):')} ${dimmed(metrics.slippage)} USD`);
    console.log(chalk.white(`  ${'─'.repeat(64)}`));
    console.log(`  ${chalk.white('Net PnL (after slippage):')} ${parseFloat(metrics.netPnl) >= 0 ? pnlGreen(metrics.netPnl + ' USD') : pnlRed(metrics.netPnl + ' USD')}`);
    
    console.log(highlight(`\n  🧬 GENÉTICA ACTUAL`));
    if (paramsObj) {
        console.log(`      ATR Mult: ${chalk.green(paramsObj.atr_multiplier?.toFixed(2))} | RSI: ${chalk.green(paramsObj.rsi_trigger?.toFixed(2))}`);
        console.log(`      StopLoss: ${danger(paramsObj.stop_loss?.toFixed(2) + '%')} | TakeProfit: ${pnlGreen(paramsObj.take_profit?.toFixed(2) + '%')}`);
    } else {
        console.log(dimmed(`      Esperando primera mutación...`));
    }
    
    console.log(brand(`\n  ═══════════════════════════════════════════════════════════════════════`));
    
    // Verdict
    const progress = (hoursElapsed / QUARANTINE_HOURS * 100).toFixed(1);
    
    if (hoursElapsed >= QUARANTINE_HOURS) {
        if (parseFloat(metrics.netPnl) > 0) {
            console.log(highlight(`  ✅ APROBADO: 72h completadas | PnL positivo | LISTO PARA PRODUCCIÓN`));
        } else {
            console.log(danger(`  ❌ RECHAZADO: 72h completadas | PnL negativo | REVISAR ESTRATEGIA`));
        }
    } else {
        console.log(warn(`  ⏳ EN CURSO: ${progress}% completado | Faltan ${(QUARANTINE_HOURS - hoursElapsed).toFixed(1)} horas`));
    }
    
    console.log(dimmed(`\n  Presiona Ctrl+C para salir | Actualizando cada 15s...`));
}

// Run immediately then every 15 seconds
runTracker();
setInterval(runTracker, 15000);