#!/usr/bin/env node
/**
 * ═══════════════════════════════════════════════════════════════════════════
 * ETHERAI AGENTTRADE OS v10.0 - PROP FIRM HUD (MILITARY GRADE)
 * "Apple Silent Luxury" Style Terminal Monitor
 * 
 * Author: Lead Quant Architect
 * Date: 2026-04-27
 * ═══════════════════════════════════════════════════════════════════════════
 */

const Redis = require('ioredis');
const chalk = require('chalk');
const Table = require('cli-table3');
const dotenv = require('dotenv');
const path = require('path');

// Load environment variables
dotenv.config({ path: path.resolve(__dirname, '../.env.local') });
dotenv.config({ path: path.resolve(__dirname, '../.env') });

// Configuration
const CONFIG = {
    INITIAL_BALANCE: parseFloat(process.env.PROP_INITIAL_BALANCE || 100000),
    DAILY_DRAWDOWN_LIMIT: parseFloat(process.env.PROP_DAILY_DRAWDOWN_LIMIT || 5.0),
    MAX_DRAWDOWN_LIMIT: parseFloat(process.env.PROP_MAX_DRAWDOWN_LIMIT || 10.0),
    PROFIT_TARGET: parseFloat(process.env.PROP_PROFIT_TARGET || 8.0),
    REFRESH_RATE: 3000, // 3 seconds
    EXECUTOR_MODE: process.env.EXECUTOR_MODE || 'PAPER'
};

const REDIS_PREFIX = (CONFIG.EXECUTOR_MODE === 'LIVE' || CONFIG.EXECUTOR_MODE === 'LIVE_SIMULATED') 
    ? `executor:${CONFIG.EXECUTOR_MODE.toLowerCase()}` 
    : 'executor:paper';

const OPEN_TRADES_SET = `${REDIS_PREFIX}:open_trades`;

// Styles
const STYLES = {
    header: chalk.hex('#00ff9f').bold,
    accent: chalk.hex('#00c8ff'),
    profit: chalk.hex('#00ff88').bold,
    loss: chalk.hex('#ff3355').bold,
    warn: chalk.hex('#ffaa00').bold,
    dim: chalk.hex('#555577'),
    border: chalk.hex('#1a1a2e'),
    white: chalk.hex('#e0e0f0'),
    gold: chalk.hex('#ffd700').bold,
    bg: chalk.bgHex('#0a0a12')
};

const redis = new Redis({
    host: process.env.REDIS_HOST || '127.0.0.1',
    port: process.env.REDIS_PORT || 6379,
    retryStrategy: (times) => Math.min(times * 100, 2000)
});

function createProgressBar(current, target, length = 20, color = chalk.green) {
    const progress = Math.min(Math.max(current / target, 0), 1);
    const filledLength = Math.round(length * progress);
    const emptyLength = length - filledLength;
    
    return `[${color('█'.repeat(filledLength))}${STYLES.dim('░'.repeat(emptyLength))}] ${(progress * 100).toFixed(1)}%`;
}

async function getPositions() {
    try {
        const members = await redis.smembers(OPEN_TRADES_SET);
        const positions = [];
        for (const member of members) {
            try {
                const parsed = JSON.parse(member);
                const orderKey = `${REDIS_PREFIX}:order:${parsed.tradeId}`;
                const orderData = await redis.get(orderKey);
                if (orderData) {
                    const fullData = JSON.parse(orderData);
                    // Get current price if available
                    const currentPrice = await redis.get(`current_price:${fullData.symbol.replace('/','')}`);
                    fullData.currentPrice = parseFloat(currentPrice) || fullData.entryPrice;
                    positions.push(fullData);
                }
            } catch (e) {
                // Skip malformed entries
            }
        }
        return positions;
    } catch (e) {
        return [];
    }
}

async function renderHUD() {
    try {
        // Fetch data from Redis
        const balanceRaw = await redis.get('titanium:balance');
        const equityRaw = await redis.get('titanium:equity');
        const dailyStartRaw = await redis.get('prop:daily_start_balance');
        
        const balance = parseFloat(balanceRaw) || CONFIG.INITIAL_BALANCE;
        const equity = parseFloat(equityRaw) || balance;
        const dailyStartBalance = parseFloat(dailyStartRaw) || CONFIG.INITIAL_BALANCE;
        const positions = await getPositions();

        // Calculations
        const dailyDrawdown = Math.max(0, ((dailyStartBalance - equity) / dailyStartBalance) * 100);
        const totalDrawdown = Math.max(0, ((CONFIG.INITIAL_BALANCE - equity) / CONFIG.INITIAL_BALANCE) * 100);
        const profit = equity - CONFIG.INITIAL_BALANCE;
        const profitPct = (profit / CONFIG.INITIAL_BALANCE) * 100;

        process.stdout.write('\x1Bc'); // Alternative clear for some terminals
        
        // Header
        console.log(STYLES.header(`
  ╔══════════════════════════════════════════════════════════════════════╗
  ║             ETHERAI AGENTTRADE OS v10.0 - PROP FIRM HUD              ║
  ║        VISIÓN DE ARQUITECTO: EL "HUD INSTITUCIONAL" PARA PROP FIRMS  ║
  ╚══════════════════════════════════════════════════════════════════════╝`));

        const statusTable = new Table({
            chars: { 'top': '═' , 'top-mid': '╤' , 'top-left': '╔' , 'top-right': '╗'
                   , 'bottom': '═' , 'bottom-mid': '╧' , 'bottom-left': '╚' , 'bottom-right': '╝'
                   , 'left': '║' , 'left-mid': '╟' , 'mid': '─' , 'mid-mid': '┼'
                   , 'right': '║' , 'right-mid': '╢' , 'middle': '│' },
            style: { head: [], border: [] }
        });

        statusTable.push(
            [{ colSpan: 3, content: STYLES.accent('ESTADO DE EVALUACIÓN (CHALLENGE STATUS)'), hAlign: 'center' }],
            [
                `${STYLES.dim('Initial:')} ${STYLES.white('$' + CONFIG.INITIAL_BALANCE.toLocaleString())}`,
                `${STYLES.dim('Balance:')} ${STYLES.white('$' + balance.toFixed(2))}`,
                `${STYLES.dim('Equity:') } ${equity >= balance ? STYLES.profit('$' + equity.toFixed(2)) : STYLES.loss('$' + equity.toFixed(2))}`
            ]
        );

        console.log(statusTable.toString());

        // Risk Shields Table
        const riskTable = new Table({
            head: [STYLES.accent('Métrica'), STYLES.accent('Límite'), STYLES.accent('Actual'), STYLES.accent('Progreso / Riesgo')],
            chars: statusTable.chars,
            style: { head: [], border: [] }
        });

        const ddColor = dailyDrawdown > CONFIG.DAILY_DRAWDOWN_LIMIT * 0.7 ? STYLES.warn : STYLES.profit;
        const totalDdColor = totalDrawdown > CONFIG.MAX_DRAWDOWN_LIMIT * 0.7 ? STYLES.warn : STYLES.profit;
        const targetColor = profitPct >= CONFIG.PROFIT_TARGET ? STYLES.gold : STYLES.accent;

        riskTable.push(
            [
                'Drawdown Diario', 
                `${CONFIG.DAILY_DRAWDOWN_LIMIT}%`, 
                ddColor(dailyDrawdown.toFixed(2) + '%'), 
                createProgressBar(dailyDrawdown, CONFIG.DAILY_DRAWDOWN_LIMIT, 20, ddColor)
            ],
            [
                'Drawdown Total', 
                `${CONFIG.MAX_DRAWDOWN_LIMIT}%`, 
                totalDdColor(totalDrawdown.toFixed(2) + '%'), 
                createProgressBar(totalDrawdown, CONFIG.MAX_DRAWDOWN_LIMIT, 20, totalDdColor)
            ],
            [
                'Meta de Fondeo', 
                `${CONFIG.PROFIT_TARGET}%`, 
                targetColor(Math.max(0, profitPct).toFixed(2) + '%'), 
                createProgressBar(Math.max(0, profitPct), CONFIG.PROFIT_TARGET, 20, targetColor)
            ]
        );

        console.log(riskTable.toString());

        // Active Positions
        if (positions.length > 0) {
            const posTable = new Table({
                head: [STYLES.accent('Símbolo'), STYLES.accent('Lado'), STYLES.accent('Tamaño'), STYLES.accent('Entrada'), STYLES.accent('Actual'), STYLES.accent('PnL USD')],
                chars: statusTable.chars,
                style: { head: [], border: [] }
            });

            positions.forEach(pos => {
                const pnl = (pos.side.toLowerCase() === 'buy' ? 1 : -1) * (pos.currentPrice - pos.entryPrice) * pos.size;
                posTable.push([
                    STYLES.white(pos.symbol),
                    pos.side.toUpperCase() === 'BUY' ? STYLES.profit('BUY') : STYLES.loss('SELL'),
                    pos.size.toFixed(2),
                    pos.entryPrice.toFixed(2),
                    pos.currentPrice.toFixed(2),
                    pnl >= 0 ? STYLES.profit('+$' + pnl.toFixed(2)) : STYLES.loss('-$' + Math.abs(pnl).toFixed(2))
                ]);
            });
            console.log(STYLES.accent('\n  POSICIONES MT5 ACTIVAS:'));
            console.log(posTable.toString());
        } else {
            console.log(STYLES.dim('\n  (Sin posiciones activas en MT5)'));
        }

        console.log(STYLES.dim(`\n  Actualizado: ${new Date().toLocaleTimeString()} | Refresco: ${CONFIG.REFRESH_RATE/1000}s | Mode: ${CONFIG.EXECUTOR_MODE}`));
        console.log(STYLES.dim('  Presiona Ctrl+C para desconectar el HUD...'));
    } catch (err) {
        console.error(chalk.red('\n  [HUD ERROR]'), err.message);
    }
}

// Start loop
renderHUD();
const interval = setInterval(renderHUD, CONFIG.REFRESH_RATE);

// Handle exit
process.on('SIGINT', () => {
    clearInterval(interval);
    redis.quit();
    console.log(STYLES.accent('\n  [HUD] Desconectado. Regresando al Comando Central.'));
    process.exit();
});
