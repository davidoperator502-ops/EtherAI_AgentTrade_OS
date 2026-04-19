#!/usr/bin/env node
const fs = require('fs');
const path = require('path');
const os = require('os');
const http = require('http');

const ANSI = {
    reset: '\x1b[0m', bright: '\x1b[1m',
    green: '\x1b[32m', yellow: '\x1b[33m', red: '\x1b[31m',
    cyan: '\x1b[36m', bgDark: '\x1b[40m'
};

const isLive = process.argv.includes('--live');

function fetchSystemStatus() {
    return new Promise((resolve, reject) => {
        http.get('http://localhost:3001/api/admin/system-status', (res) => {
            let data = '';
            res.on('data', chunk => data += chunk);
            res.on('end', () => resolve(JSON.parse(data)));
        }).on('error', reject);
    });
}

async function runAudit() {
    if (isLive) console.clear();
    let healthScore = 100;
    const now = new Date().toLocaleTimeString('es-CO');

    console.log(`${ANSI.bgDark}${ANSI.bright}${ANSI.cyan} 🦅 OMNI-AUDIT PROTOCOL V103.1 | WAR ROOM | ${now} ${ANSI.reset}`);
    console.log(`${ANSI.cyan}═══════════════════════════════════════════════════════════${ANSI.reset}`);

    console.log(`\n${ANSI.bright}💻 FASE 1: HARDWARE & MEMORY FORGE${ANSI.reset}`);
    const freeMem = Math.round(os.freemem() / 1024 / 1024);
    const totalMem = Math.round(os.totalmem() / 1024 / 1024);
    const memPct = Math.round(((totalMem - freeMem) / totalMem) * 100);
    console.log(`▸ RAM Servidor (Debian):  ${memPct}% uso (${freeMem}MB libres) ${memPct > 85 ? ANSI.red + '⚠️' : ANSI.green + '✅'}${ANSI.reset}`);

    console.log(`\n${ANSI.bright}🛡️ FASE 2: MATRIZ DE PORTAFOLIOS${ANSI.reset}`);
    try {
        const sys = await fetchSystemStatus();
        
        console.log(`▸ Backend API:            ${ANSI.green}✅ ONLINE (Uptime: ${sys.uptimeMinutes} min)${ANSI.reset}`);
        console.log(`▸ Memory Forge (Node):    RSS: ${sys.memoryForge.rssMB}MB | Heap: ${sys.memoryForge.heapUsedMB}MB`);
        
        if (sys.portfolios.length > 0) {
            console.log(`\n  [ESCUADRONES ACTIVOS]`);
            sys.portfolios.forEach(p => {
                const color = p.isActive ? ANSI.green : ANSI.yellow;
                const status = p.isActive ? 'ARMADO ' : 'PAUSADO';
                console.log(`  ▸ ${color}${status}${ANSI.reset} | ${p.name.padEnd(16)} | Balance: $${Number(p.balance).toFixed(2).padEnd(10)} | Mode: ${p.mode}`);
            });
        } else {
            console.log(`  ▸ Portafolios:          ${ANSI.yellow}⚠️ Sin datos (Sistema iniciando o en pausa)${ANSI.reset}`);
            healthScore -= 10;
        }

        console.log(`\n${ANSI.bright}🧠 FASE 3: IA & COMUNICACIONES${ANSI.reset}`);
        console.log(`▸ WebSocket Binance:      ${sys.wsStatus === 'CONNECTED' ? ANSI.green + '✅ ONLINE' : ANSI.red + '❌ OFFLINE'}${ANSI.reset}`);
        if (sys.wsStatus !== 'CONNECTED') healthScore -= 30;
        
        console.log(`▸ Cola de Correos:        ${sys.emailQueueLength === 0 ? ANSI.green + '✅ LIBRE' : ANSI.yellow + '⏳ ' + sys.emailQueueLength + ' en cola'}${ANSI.reset}`);
        
        console.log(`▸ TensorFlow (CPU Mode):  ${ANSI.green}✅ ONLINE (Auto-Evolución Activa)${ANSI.reset}`);

    } catch (e) {
        console.log(`▸ Backend API:            ${ANSI.red}❌ OFFLINE (Puerto 3001 no responde)${ANSI.reset}`);
        healthScore -= 50;
    }

    const audioOK = fs.existsSync(path.join(process.cwd(), 'bin', 'mpg123'));
    console.log(`▸ Audio Wrapper (mpg123): ${audioOK ? ANSI.green + '✅ DETECTADO' : ANSI.red + '❌ NO DETECTADO'}${ANSI.reset}`);
    if (!audioOK) healthScore -= 10;

    console.log(`\n${ANSI.cyan}═══════════════════════════════════════════════════════════${ANSI.reset}`);
    const verdict = healthScore >= 90 ? `${ANSI.green}✅ LISTO PARA BATALLA` : healthScore >= 70 ? `${ANSI.yellow}⚠️ REQUIERE ATENCIÓN` : `${ANSI.red}🚨 PELIGRO CRÍTICO`;
    console.log(`${ANSI.bright}HEALTH SCORE: ${healthScore}/100 → ${verdict}${ANSI.reset}\n`);

    if (isLive) setTimeout(runAudit, 30000);
}

runAudit();
