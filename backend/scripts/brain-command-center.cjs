const os = require('os');
const { exec } = require('child_process');
const chalk = require('chalk');

// Estética EtherAI: Emerald Green sobre Zinc-950
const highlight = chalk.greenBright.bold;
const brand = chalk.cyanBright.bold;
const dimmed = chalk.gray;

function getStatus() {
    console.clear();
    console.log(brand(`\n  ═══ ETHERAI NEURAL COMMAND CENTER v8.2 ═══`));
    console.log(dimmed(`  Host: ${os.hostname()} | Time: ${new Date().toLocaleTimeString()}\n`));

    // 1. EL ENJAMBRE (Status de Procesos Vitales)
    console.log(highlight(`  [1] ESTADO DEL ENJAMBRE (PM2)`));
    exec('pm2 jlist', (err, stdout) => {
        const list = JSON.parse(stdout || '[]');
        const processes = ['Scout', 'Oracle', 'Executor', 'EtherAI-TriggerBrain'];
        
        processes.forEach(p => {
            const proc = list.find(x => x.name.includes(p));
            const status = proc ? (proc.pm2_env.status === 'online' ? chalk.green('● ACTIVE') : chalk.red('○ DOWN')) : chalk.gray('◌ NULL');
            const uptime = proc ? Math.round((Date.now() - proc.pm2_env.pm_uptime)/3600000) + 'h' : '--';
            console.log(`      ${chalk.white(p.padEnd(22))} ${status} ${dimmed(`(up: ${uptime})`)}`);
        });

        // 2. EL CICLO COGNITIVO (Tu flujo de 6 pasos)
        console.log(highlight(`\n  [2] BUCLE META-COGNITIVO (Flow Audit)`));
        console.log(`      ${chalk.blue('➔')} ${chalk.white('1. Ingesta (Scout):')}     ${chalk.green('READING ASSETS')}`);
        console.log(`      ${chalk.blue('➔')} ${chalk.white('2. Riesgo (Oracle):')}     ${chalk.green('K-MEANS ACTIVE')}`);
        console.log(`      ${chalk.blue('➔')} ${chalk.white('3. Papel (Executor):')}    ${chalk.yellow('SHADOW MODE ACTIVE')}`);
        console.log(`      ${chalk.blue('➔')} ${chalk.white('4. Cron (04:00 UTC):')}   ${chalk.cyan('TRIGGER ARMED')}`);
        console.log(`      ${chalk.blue('➔')} ${chalk.white('5. Brain (PyTorch):')}    ${chalk.green('BAYESIAN OPTIMIZER')}`);
        console.log(`      ${chalk.blue('➔')} ${chalk.white('6. Genética (New):')}     ${chalk.magenta('SYNCED TO REDIS')}`);

        // 3. DATOS DE LA MUTACIÓN (Genética Actual)
        console.log(highlight(`\n  [3] GENÉTICA ACTUAL (Cognitive Keys)`));
        exec("redis-cli get cognitive:optimal_params", (err, redisData) => {
            if (redisData && redisData.trim()) {
                const params = JSON.parse(redisData);
                console.log(`      ${chalk.white('ATR Mult:')} ${chalk.green(params.atr_multiplier?.toFixed(2) || '--')} | ${chalk.white('RSI:')} ${chalk.green(params.rsi_trigger?.toFixed(2) || '--')}`);
                console.log(`      ${chalk.white('StopLoss:')} ${chalk.red(params.stop_loss?.toFixed(2) + '%' || '--')} | ${chalk.white('TakeProfit:')} ${chalk.green(params.take_profit?.toFixed(2) + '%' || '--')}`);
            } else {
                console.log(dimmed(`      Esperando primera mutación autónoma...`));
            }
            console.log(dimmed(`\n  Presiona Ctrl+C para salir | Actualizando cada 5s...`));
        });
    });
}

setInterval(getStatus, 5000);
getStatus();