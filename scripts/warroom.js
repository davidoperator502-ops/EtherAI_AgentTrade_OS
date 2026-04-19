#!/usr/bin/env node
import yargs from 'yargs/yargs';
import { hideBin } from 'yargs/helpers';
import backtesterEngine from '../src/services/backtesterEngine.js';
import mlPredictor from '../src/core/mlPredictor.js';
import EmailAlerts from '../src/core/emailAlerts.js';
import ccxt from 'ccxt';
import dotenv from 'dotenv';
dotenv.config();

const argv = yargs(hideBin(process.argv))
    .option('symbol', { alias: 's', default: 'BTC/USDT' })
    .option('days', { alias: 'd', type: 'number', default: 30 })
    .option('balance', { alias: 'b', type: 'number', default: 100 })
    .option('strategy', { alias: 'st', default: 'volatility' })
    .option('train', { alias: 't', type: 'boolean', default: true })
    .option('train-massive', { alias: 'tm', type: 'boolean', default: false })
    .help().argv;

async function fetchKlines(symbol, days, timeframe = '1d') {
    const binance = new ccxt.binance({ enableRateLimit: true });
    const since = Date.now() - (days * 24 * 60 * 60 * 1000);
    const klines = await binance.fetchOHLCV(symbol, timeframe, since, 1000);
    return klines;
}

async function runWarroom() {
    if (argv['train-massive']) {
        console.log(`\n🧠 [QUANTUM SYNAPSE] Modo Entrenamiento Masivo Activado`);
        console.log(`📡 Símbolo: ${argv.symbol} | Días: ${argv.days}\n`);
        
        await mlPredictor.loadModel();
        const klines = await fetchKlines(argv.symbol, argv.days);
        await mlPredictor.trainMassive(klines);
        
        console.log(`\n✅ ENTRENAMIENTO MASIVO COMPLETADO`);
        process.exit(0);
    }

    console.log(`\n\x1b[36m======================================================\x1b[0m`);
    console.log(`🚀 WARROOM CLI PRO v50.0 - SKYNET COMMAND CENTER`);
    console.log(`\x1b[36m======================================================\x1b[0m`);
    console.log(`📡 Símbolo: ${argv.symbol} | Días: ${argv.days} | Capital: $${argv.balance}`);
    console.log(`🛡️ Iron Shield: ACTIVADO | ML Training: ${argv.train ? 'ON' : 'OFF'}\n`);

    const startTime = Date.now();
    let progress = 0;
    
    const interval = setInterval(() => {
        progress = Math.min(progress + 5, 100);
        process.stdout.write(`\r🔄 Procesando datos cuánticos... [${'█'.repeat(progress/10)}${' '.repeat(10-progress/10)}] ${progress}%`);
    }, 150);

    try {
        const results = await backtesterEngine.runBacktest(argv.symbol, argv.days, argv.balance, '1d', argv.strategy);
        clearInterval(interval);
        process.stdout.write(`\r✅ PROCESAMIENTO COMPLETADO EN ${((Date.now() - startTime)/1000).toFixed(2)}s\n\n`);

        const metrics = results.metrics;

        if (argv.train && results.trades && results.trades.length > 0) {
            console.log(`🧠 Entrenando Red Neuronal con ${results.trades.length} operaciones históricas...`);
            
            const trainingTrades = results.trades.slice(-20).map(t => ({
                rsi: 50,
                emaDistance: (t.pnl > 0 ? 0.5 : -0.5),
                adx: 25,
                atr: 0.01,
                volumeRatio: 1,
                sentimentScore: 0,
                regime: t.pnl > 0 ? 'BULL' : 'BEAR',
                trendStrength: 25,
                profitPercent: t.pnl > 0 ? 1 : 0
            }));
            
            trainingTrades.forEach(t => mlPredictor.addTradeToTraining(t));
            mlPredictor.save();
            console.log(`✅ Cerebro actualizado y guardado.`);
        }

        const returnColor = metrics.totalReturn >= 0 ? '\x1b[32m' : '\x1b[31m';
        console.log(`\n📊 REPORTE DE AUTOPSIA TÁCTICA:`);
        console.log(`------------------------------------------------------`);
        console.log(`💰 Balance Final:     $${metrics.finalBalance?.toFixed(2)}`);
        console.log(`📈 Retorno Total:     ${returnColor}${metrics.totalReturn?.toFixed(2)}%\x1b[0m`);
        console.log(`🎯 Win Rate:          ${metrics.winRate?.toFixed(1)}%`);
        console.log(`📉 Max Drawdown:      ${metrics.maxDrawdown?.toFixed(1)}%`);
        console.log(`------------------------------------------------------`);

        const targetReturn = parseFloat(process.env.EMAIL_ALERT_THRESHOLD_RETURN || 5);
        if (Math.abs(metrics.totalReturn) >= targetReturn) {
            await EmailAlerts.sendSmartAlert(`Simulación ${argv.days}d Completada`, metrics, 'N/A', false);
        }

    } catch (error) {
        clearInterval(interval);
        console.error(`\n❌ ERROR CRÍTICO EN WARROOM:`, error.message);
        process.exit(1);
    }
}
runWarroom();
