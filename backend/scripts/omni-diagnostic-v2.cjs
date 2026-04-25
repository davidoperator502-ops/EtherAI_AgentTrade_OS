/**
 * OMNI-DIAGNOSTIC-V2
 * Auditor Supremo DevSecOps & Director Quant Institucional
 * 
 * Propósito: Diagnóstico profundo de infraestructura Fase 1 y validación de preparación Fase 2.
 */

const Redis = require('ioredis');
const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');

// Configuración de Colores ANSI
const COLORS = {
    reset: "\x1b[0m",
    bright: "\x1b[1m",
    red: "\x1b[31m",
    green: "\x1b[32m",
    yellow: "\x1b[33m",
    blue: "\x1b[34m",
    magenta: "\x1b[35m",
    cyan: "\x1b[36m",
    white: "\x1b[37m",
    bgGreen: "\x1b[42m",
    bgRed: "\x1b[41m"
};

const SYMBOLS = {
    ok: "🟢",
    warn: "🟡",
    error: "🔴",
    info: "🔵",
    bolt: "⚡"
};

async function runDiagnostic() {
    console.log(`\n${COLORS.bright}${COLORS.cyan}═══ ETHERAI OMNI-DIAGNOSTIC V2.0 ═══${COLORS.reset}\n`);
    
    const redis = new Redis();
    let allOk = true;

    // --- CUADRANTE 1: SALUD DEL ENJAMBRE ---
    console.log(`${COLORS.bright}CUADRANTE 1: SALUD DEL ENJAMBRE (PM2 & Seguridad)${COLORS.reset}`);
    try {
        let pm2Data = [];
        try {
            pm2Data = JSON.parse(execSync('pm2 jlist', { encoding: 'utf8' }));
        } catch (e) {
            console.log(`  ${SYMBOLS.error} PM2 no disponible o error al ejecutar jlist`);
        }

        const targetProcesses = [
            'EtherAI-Scout',
            'EtherAI-Operator',
            'EtherAI-Executor-PAPER',
            'wf-judge',
            'EtherAI-DMS'
        ];

        targetProcesses.forEach(name => {
            // Intenta encontrar por nombre exacto o por alias comunes si falla
            let proc = pm2Data.find(p => p.name === name);
            
            // Mapeos de emergencia si los nombres exactos no coinciden
            if (!proc && name === 'EtherAI-DMS') proc = pm2Data.find(p => p.name === 'EtherAI-DeadMansSwitch' || p.name === 'EtherAI-Sentinel');
            if (!proc && name === 'EtherAI-Executor-PAPER') proc = pm2Data.find(p => p.name === 'EtherAI-Executor');

            if (proc) {
                const status = proc.pm2_env.status === 'online' ? `${COLORS.green}ONLINE${COLORS.reset}` : `${COLORS.red}${proc.pm2_env.status.toUpperCase()}${COLORS.reset}`;
                const memory = (proc.monit.memory / 1024 / 1024).toFixed(1) + ' MB';
                const uptime = Math.floor((Date.now() - proc.pm2_env.pm_uptime) / 1000 / 60) + ' min';
                console.log(`  ${SYMBOLS.ok} ${name.padEnd(25)} | ${status.padEnd(20)} | Mem: ${memory.padEnd(10)} | Uptime: ${uptime}`);
                if (proc.pm2_env.status !== 'online') allOk = false;
            } else {
                console.log(`  ${SYMBOLS.error} ${name.padEnd(25)} | ${COLORS.red}MISSING${COLORS.reset}`);
                allOk = false;
            }
        });

        const locked = await redis.get('system:status:locked');
        if (locked === 'true' || locked === '1') {
            console.log(`  ${SYMBOLS.error} DeadMansSwitch: ${COLORS.red}LOCKED${COLORS.reset}`);
            allOk = false;
        } else {
            console.log(`  ${SYMBOLS.ok} DeadMansSwitch: ${COLORS.green}UNLOCKED${COLORS.reset}`);
        }
    } catch (err) {
        console.log(`  ${SYMBOLS.error} Error en Cuadrante 1: ${err.message}`);
        allOk = false;
    }

    // --- CUADRANTE 2: VALIDACIÓN DEL RELOJ CUÁNTICO ---
    console.log(`\n${COLORS.bright}CUADRANTE 2: VALIDACIÓN DEL RELOJ CUÁNTICO (El parche del Juez)${COLORS.reset}`);
    try {
        const resolvedHash = await redis.hgetall('foresight:predictions:resolved');
        const operations = Object.values(resolvedHash)
            .map(v => JSON.parse(v))
            .sort((a, b) => b.judgedAt - a.judgedAt)
            .slice(0, 5);

        if (operations.length === 0) {
            console.log(`  ${SYMBOLS.warn} No hay operaciones resueltas para validar.`);
            allOk = false;
        } else {
            operations.forEach((op, i) => {
                const diffMs = op.judgedAt - op.timestamp;
                const diffMin = diffMs / 1000 / 60;
                const statusIcon = diffMin >= 59 ? SYMBOLS.ok : SYMBOLS.error;
                const statusColor = diffMin >= 59 ? COLORS.green : COLORS.red;
                console.log(`  ${statusIcon} Op #${i+1} [${op.symbol}]: Diff: ${statusColor}${diffMin.toFixed(2)} min${COLORS.reset} (judgedAt: ${new Date(op.judgedAt).toISOString()})`);
                if (diffMin < 59) allOk = false;
            });
        }
    } catch (err) {
        console.log(`  ${SYMBOLS.error} Error en Cuadrante 2: ${err.message}`);
        allOk = false;
    }

    // --- CUADRANTE 3: RENDIMIENTO HFT ---
    console.log(`\n${COLORS.bright}CUADRANTE 3: RENDIMIENTO HFT (Métricas de Combate)${COLORS.reset}`);
    try {
        const resolvedHash = await redis.hgetall('foresight:predictions:resolved');
        const allOps = Object.values(resolvedHash).map(v => JSON.parse(v));
        
        if (allOps.length > 0) {
            const totalPnL = allOps.reduce((sum, op) => sum + (parseFloat(op.pnlUSD) || 0), 0);
            const wins = allOps.filter(op => (parseFloat(op.pnlUSD) || 0) > 0).length;
            const winRate = (wins / allOps.length) * 100;
            const avgRMSE = allOps.reduce((sum, op) => sum + (parseFloat(op.rmse) || 0), 0) / allOps.length;

            console.log(`  ${SYMBOLS.bolt} PnL Virtual Total: ${totalPnL >= 0 ? COLORS.green : COLORS.red}$${totalPnL.toFixed(2)}${COLORS.reset}`);
            console.log(`  ${SYMBOLS.bolt} Win Rate:         ${COLORS.cyan}${winRate.toFixed(2)}%${COLORS.reset}`);
            console.log(`  ${SYMBOLS.bolt} RMSE Promedio:    ${COLORS.yellow}${avgRMSE.toFixed(4)}${COLORS.reset}`);
        } else {
            console.log(`  ${SYMBOLS.warn} Sin datos para calcular métricas.`);
            allOk = false;
        }
    } catch (err) {
        console.log(`  ${SYMBOLS.error} Error en Cuadrante 3: ${err.message}`);
        allOk = false;
    }

    // --- CUADRANTE 4: ESTADO DEL QUANTUM BRIDGE ---
    console.log(`\n${COLORS.bright}CUADRANTE 4: ESTADO DEL QUANTUM BRIDGE (Machine Learning)${COLORS.reset}`);
    try {
        const csvPath = path.join(process.cwd(), 'data/ml/foresight_training_data.csv');
        if (fs.existsSync(csvPath)) {
            const stats = fs.statSync(csvPath);
            const sizeKB = stats.size / 1024;
            console.log(`  ${SYMBOLS.ok} Pipeline ML: ${COLORS.green}ACTIVO${COLORS.reset}`);
            console.log(`  ${SYMBOLS.info} Peso CSV:    ${COLORS.cyan}${sizeKB.toFixed(2)} KB${COLORS.reset}`);
            if (sizeKB === 0) allOk = false;
        } else {
            console.log(`  ${SYMBOLS.error} Archivo de entrenamiento missing: ${csvPath}`);
            allOk = false;
        }
    } catch (err) {
        console.log(`  ${SYMBOLS.error} Error en Cuadrante 4: ${err.message}`);
        allOk = false;
    }

    // --- CUADRANTE 5: PREPARACIÓN PARA FASE 2 ---
    console.log(`\n${COLORS.bright}CUADRANTE 5: PREPARACIÓN PARA FASE 2 (Smart Money)${COLORS.reset}`);
    const smcDocPath = path.join(process.cwd(), '../docs/SMART_MONEY_ARCHITECTURE.md');
    const orderflowScriptPath = path.join(process.cwd(), 'scripts/wf-orderflow.cjs');

    const hasDoc = fs.existsSync(smcDocPath);
    const hasScript = fs.existsSync(orderflowScriptPath);

    console.log(`  ${hasDoc ? SYMBOLS.ok : SYMBOLS.error} Documentación SMC: ${hasDoc ? COLORS.green + 'EXISTE' : COLORS.red + 'MISSING'}${COLORS.reset}`);
    console.log(`  ${hasScript ? SYMBOLS.ok : SYMBOLS.warn} Script Orderflow:  ${hasScript ? COLORS.green + 'INICIALIZADO' : COLORS.yellow + 'PENDIENTE'}${COLORS.reset}`);

    // VEREDICTO FINAL
    console.log(`\n${COLORS.bright}═══════════════════════════════════════════════════${COLORS.reset}`);
    if (allOk && hasDoc) {
        console.log(`\n${COLORS.bgGreen}${COLORS.white}${COLORS.bright} 🟢 FASE 1 SELLADA. LISTO PARA DESPLIEGUE SMART MONEY ${COLORS.reset}\n`);
    } else {
        console.log(`\n${COLORS.bgRed}${COLORS.white}${COLORS.bright} 🔴 ESTADO CRÍTICO: REVISAR CUADRANTES FALLIDOS ANTES DE FASE 2 ${COLORS.reset}\n`);
    }

    redis.disconnect();
}

runDiagnostic();
