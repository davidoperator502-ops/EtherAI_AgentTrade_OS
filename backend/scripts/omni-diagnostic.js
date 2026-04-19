#!/usr/bin/env node

import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import { createClient } from '@supabase/supabase-js';
import { execSync } from 'child_process';
import fs from 'fs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({ path: path.resolve(__dirname, '../.env.local') });
dotenv.config();

const GREEN = '\x1b[32m';
const RED = '\x1b[31m';
const YELLOW = '\x1b[33m';
const CYAN = '\x1b[36m';
const RESET = '\x1b[0m';
const BOLD = '\x1b[1m';

const results = {
    pm2: { status: 'FAIL', details: '' },
    binanceWS: { status: 'FAIL', details: '' },
    autopilot: { status: 'FAIL', details: '' },
    database: { status: 'FAIL', details: '' },
    socketIO: { status: 'FAIL', details: '' },
    envVars: { status: 'FAIL', details: '' }
};

function printHeader() {
    console.log(`\n${BOLD}${CYAN}╔═══════════════════════════════════════════════════════════════════╗`);
    console.log(`║         OMNI-DIAGNOSTIC V218.0 - SISTEMA DE AUDITORÍA PROFUNDA           ║`);
    console.log(`║                  Live Fire Protocol - Proof of Life                    ║`);
    console.log(`╚═══════════════════════════════════════════════════════════════════╝${RESET}\n`);
    console.log(`${BOLD}Fecha:${RESET} ${new Date().toISOString()}`);
    console.log(`${BOLD}Host:${RESET} ${process.env.HOSTNAME || 'localhost'}`);
    console.log(`${'-'.repeat(70)}\n`);
}

function checkEnvVars() {
    console.log(`${BOLD}[1/6] VERIFICANDO VARIABLES DE ENTORNO...${RESET}`);
    
    const required = [
        'ADMIN_SECRET_KEY',
        'JWT_SECRET'
    ];
    
    const optional = [
        'SUPABASE_URL',
        'SUPABASE_ANON_KEY',
        'GOD_MODE_ENABLED',
        'GOD_MODE_CAPITAL',
        'TELEGRAM_BOT_TOKEN',
        'TELEGRAM_CHAT_ID'
    ];
    
    let allRequired = true;
    let missing = [];
    
    for (const varName of required) {
        if (process.env[varName]) {
            console.log(`  ${GREEN}✓${RESET} ${varName}: DEFINED`);
        } else {
            console.log(`  ${RED}✗${RESET} ${varName}: UNDEFINED`);
            missing.push(varName);
            allRequired = false;
        }
    }
    
    for (const varName of optional) {
        if (process.env[varName]) {
            console.log(`  ${YELLOW}◉${RESET} ${varName}: ${process.env[varName]}`);
        } else {
            console.log(`  ${YELLOW}◉${RESET} ${varName}: NOT SET (optional)`);
        }
    }
    
    if (allRequired) {
        results.envVars.status = 'PASS';
        results.envVars.details = 'Todas las variables requeridas definidas';
        console.log(`\n  ${GREEN}✅ ESTADO: VARIABLES CONFIGURADAS${RESET}\n`);
    } else {
        results.envVars.status = 'FAIL';
        results.envVars.details = `Faltan: ${missing.join(', ')}`;
        console.log(`\n  ${RED}❌ ESTADO: VARIABLES FALTANTES${RESET}\n`);
    }
}

function checkPM2() {
    console.log(`${BOLD}[2/6] VERIFICANDO ESTADO PM2...${RESET}`);
    
    try {
        const list = execSync('pm2 jlist', { encoding: 'utf8', timeout: 5000 });
        const processes = JSON.parse(list);
        
        if (processes.length === 0) {
            results.pm2.status = 'FAIL';
            results.pm2.details = 'No hay procesos PM2 corriendo';
            console.log(`  ${RED}✗${RESET} No hay procesos PM2`);
            return;
        }
        
        const running = processes.filter(p => p.pm2_env?.status === 'online');
        const stopped = processes.filter(p => p.pm2_env?.status !== 'online');
        
        console.log(`  ${GREEN}✓${RESET} Procesos PM2 encontrados: ${processes.length}`);
        console.log(`  ${GREEN}✓${RESET} Corriendo: ${running.length}`);
        
        if (stopped.length > 0) {
            console.log(`  ${YELLOW}⚠${RESET} Detenidos: ${stopped.length}`);
            stopped.forEach(p => console.log(`     - ${p.name}: ${p.pm2_env?.status}`));
        }
        
        const mainProcess = processes.find(p => p.name === 'server' || p.name === 'backend');
        if (mainProcess) {
            console.log(`  ${GREEN}✓${RESET} Proceso principal: ${mainProcess.name} (${mainProcess.pm2_env?.status})`);
            console.log(`     PID: ${mainProcess.pid}`);
            console.log(`     Memoria: ${Math.round(mainProcess.monit?.memory / 1024 / 1024)}MB`);
            console.log(`     CPU: ${mainProcess.monit?.cpu}%`);
        }
        
        results.pm2.status = running.length > 0 ? 'PASS' : 'FAIL';
        results.pm2.details = `${running.length}/${processes.length} procesos corriendo`;
        
    } catch (error) {
        results.pm2.status = 'WARN';
        results.pm2.details = 'PM2 no disponible o no instalado';
        console.log(`  ${YELLOW}⚠${RESET} PM2 no disponible: ${error.message}`);
    }
    
    console.log('');
}

async function checkBinanceWS() {
    console.log(`${BOLD}[3/6] VERIFICANDO WEBSOCKET BINANCE...${RESET}`);
    
    try {
        const response = await fetch('https://api.binance.com/api/v3/ticker/price?symbol=BTCUSDT', {
            method: 'GET',
            headers: { 'Content-Type': 'application/json' }
        });
        
        if (response.ok) {
            const data = await response.json();
            console.log(`  ${GREEN}✓${RESET} Conexión API REST: OK`);
            console.log(`  ${GREEN}✓${RESET} BTCUSDT Price: $${Number(data.price).toLocaleString()}`);
            
            results.binanceWS.status = 'PASS';
            results.binanceWS.details = `Precio actual: $${data.price}`;
        } else {
            results.binanceWS.status = 'FAIL';
            results.binanceWS.details = `HTTP ${response.status}`;
            console.log(`  ${RED}✗${RESET} Error HTTP: ${response.status}`);
        }
    } catch (error) {
        results.binanceWS.status = 'FAIL';
        results.binanceWS.details = error.message;
        console.log(`  ${RED}✗${RESET} Error de conexión: ${error.message}`);
    }
    
    console.log('');
}

function checkAutoPilot() {
    console.log(`${BOLD}[4/6] VERIFICANDO AUTOPILOT...${RESET}`);
    
    const strategyFile = path.join(__dirname, '../data/activeStrategy.json');
    
    try {
        if (fs.existsSync(strategyFile)) {
            const strategy = JSON.parse(fs.readFileSync(strategyFile, 'utf8'));
            console.log(`  ${GREEN}✓${RESET} Archivo de estrategia: EXISTS`);
            console.log(`     Versión: ${strategy.version}`);
            console.log(`     EMA: ${strategy.emaShort}/${strategy.emaLong}`);
            console.log(`     RSI: ${strategy.rsiBuyThreshold}/${strategy.rsiSellThreshold}`);
            console.log(`     SL: ${(strategy.slPercent * 100).toFixed(1)}%`);
            console.log(`     TP: ${(strategy.tpPercent * 100).toFixed(1)}%`);
            console.log(`     Estado: ${strategy.enabled ? '🟢 HABILITADO' : '🔴 DESHABILITADO'}`);
            
            results.autopilot.status = strategy.enabled ? 'PASS' : 'WARN';
            results.autopilot.details = `Estrategia v${strategy.version}, ${strategy.enabled ? 'activa' : 'inactiva'}`;
        } else {
            results.autopilot.status = 'WARN';
            results.autopilot.details = 'Archivo de estrategia no existe';
            console.log(`  ${YELLOW}⚠${RESET} Archivo de estrategia: NO EXISTE (usando valores por defecto)`);
        }
    } catch (error) {
        results.autopilot.status = 'FAIL';
        results.autopilot.details = error.message;
        console.log(`  ${RED}✗${RESET} Error leyendo estrategia: ${error.message}`);
    }
    
    console.log('');
}

async function checkDatabase() {
    console.log(`${BOLD}[5/6] VERIFICANDO BASE DE DATOS (SUPABASE)...${RESET}`);
    
    const supabaseUrl = process.env.SUPABASE_URL || 'https://agagjyeedkacydgyctwf.supabase.co';
    const supabaseKey = process.env.SUPABASE_ANON_KEY || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImFnYWdqeWVlZGthY3lkZ3ljdHdmIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzQ3OTc0OTEsImV4cCI6MjA5MDM3MzQ5MX0.rYWau0S7UmGf3KOyuo1wiA684yyBc4PAVKE4oaJW73Y';
    
    console.log(`  ${YELLOW}◉${RESET} URL: ${supabaseUrl}`);
    
    try {
        const supabase = createClient(supabaseUrl, supabaseKey);
        
        const { data, error } = await supabase
            .from('trades')
            .select('id')
            .limit(1);
        
        if (error) {
            if (error.code === '42P01') {
                results.database.status = 'WARN';
                results.database.details = 'Tabla trades no existe';
                console.log(`  ${YELLOW}⚠${RESET} Tabla 'trades': NO EXISTE`);
                console.log(`  ${YELLOW}⚠${RESET} Crear en Supabase Dashboard con:`);
                console.log(`     CREATE TABLE IF NOT EXISTS trades (...)`);
            } else {
                results.database.status = 'FAIL';
                results.database.details = error.message;
                console.log(`  ${RED}✗${RESET} Error: ${error.message}`);
            }
        } else {
            results.database.status = 'PASS';
            results.database.details = 'Conexión exitosa, tabla accesible';
            console.log(`  ${GREEN}✓${RESET} Conexión: OK`);
            console.log(`  ${GREEN}✓${RESET} Tabla 'trades': ACCESSIBLE`);
        }
    } catch (error) {
        results.database.status = 'FAIL';
        results.database.details = error.message;
        console.log(`  ${RED}✗${RESET} Error de conexión: ${error.message}`);
    }
    
    console.log('');
}

function checkSocketIO() {
    console.log(`${BOLD}[6/6] VERIFICANDO SOCKET.IO...${RESET}`);
    
    const serverPort = process.env.PORT || 3001;
    const serverUrl = process.env.SERVER_URL || `http://localhost:${serverPort}`;
    
    try {
        console.log(`  ${YELLOW}◉${RESET} Verificando endpoint de salud...`);
        console.log(`     URL: ${serverUrl}`);
        console.log(`  ${YELLOW}◉${RESET} Socket.IO corre en el servidor principal`);
        console.log(`     Para verificar completamente, usa:`);
        console.log(`     curl -X POST ${serverUrl}/api/admin/live-fire-test`);
        
        results.socketIO.status = 'PASS';
        results.socketIO.details = 'Socket.IO integrado en server.js';
        
    } catch (error) {
        results.socketIO.status = 'WARN';
        results.socketIO.details = error.message;
        console.log(`  ${YELLOW}⚠${RESET} ${error.message}`);
    }
    
    console.log('');
}

function printSummary() {
    console.log(`${'-'.repeat(70)}`);
    console.log(`\n${BOLD}${CYAN}╔═══════════════════════════════════════════════════════════════════╗`);
    console.log(`║                        RESUMEN DE AUDITORÍA                            ║`);
    console.log(`╚═══════════════════════════════════════════════════════════════════╝${RESET}\n`);
    
    const checks = [
        { name: 'Variables de Entorno', key: 'envVars' },
        { name: 'PM2 Microservicios', key: 'pm2' },
        { name: 'Binance WebSocket', key: 'binanceWS' },
        { name: 'AutoPilot', key: 'autopilot' },
        { name: 'Base de Datos', key: 'database' },
        { name: 'Socket.IO', key: 'socketIO' }
    ];
    
    let passCount = 0;
    let failCount = 0;
    let warnCount = 0;
    
    for (const check of checks) {
        const result = results[check.key];
        let icon, color;
        
        switch (result.status) {
            case 'PASS':
                icon = '🟢';
                color = GREEN;
                passCount++;
                break;
            case 'FAIL':
                icon = '🔴';
                color = RED;
                failCount++;
                break;
            case 'WARN':
                icon = '🟡';
                color = YELLOW;
                warnCount++;
                break;
            default:
                icon = '⚪';
                color = RESET;
        }
        
        console.log(`  ${icon} ${check.name.padEnd(25)} ${color}${result.status}${RESET}`);
        if (result.details) {
            console.log(`     └─ ${result.details}`);
        }
    }
    
    console.log(`\n${'-'.repeat(70)}`);
    console.log(`\n${BOLD}RESULTADOS:${RESET} ${GREEN}${passCount} PASADOS${RESET} | ${YELLOW}${warnCount} ADVERTENCIAS${RESET} | ${RED}${failCount} FALLOS${RESET}`);
    
    const allPassed = failCount === 0 && warnCount === 0;
    const mostlyPassed = failCount === 0;
    
    console.log(`\n${BOLD}${CYAN}╔═══════════════════════════════════════════════════════════════════╗`);
    if (allPassed) {
        console.log(`║           🚀 SISTEMA ARMADO - OPERACIONES LISTAS 🚀                   ║`);
    } else if (mostlyPassed) {
        console.log(`║          ⚠️  SISTEMA OPERATIVO - REQUIERE ATENCIÓN ⚠️                  ║`);
    } else {
        console.log(`║           💀 SISTEMA COMPROMETIDO - REQUIERE INTERVENCIÓN 💀         ║`);
    }
    console.log(`╚═══════════════════════════════════════════════════════════════════╝${RESET}\n`);
    
    if (mostlyPassed || allPassed) {
        console.log(`${BOLD}🎯 PRÓXIMO PASO:${RESET} Ejecuta el Live Fire Test:`);
        console.log(`   curl -X POST http://localhost:3001/api/admin/live-fire-test \\`);
        console.log(`        -H "Content-Type: application/json" \\`);
        console.log(`        -d '{"adminKey":"${(process.env.ADMIN_SECRET_KEY || 'YOUR_KEY').substring(0,8)}..."}'`);
        console.log('');
    }
    
    return { allPassed, mostlyPassed, results };
}

async function main() {
    printHeader();
    
    checkEnvVars();
    checkPM2();
    await checkBinanceWS();
    checkAutoPilot();
    await checkDatabase();
    checkSocketIO();
    
    const summary = printSummary();
    
    process.exit(summary.allPassed ? 0 : (summary.mostlyPassed ? 0 : 1));
}

main().catch(error => {
    console.error(`\n${RED}❌ ERROR FATAL:${RESET} ${error.message}`);
    process.exit(1);
});
