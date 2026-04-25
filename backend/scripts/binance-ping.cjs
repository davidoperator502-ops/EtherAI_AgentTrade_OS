#!/usr/bin/env node
/**
 * ═══════════════════════════════════════════════════════════════════════════
 * ETHERAI LATENCY PROBER - FASE 1: VALIDACIÓN HFT
 * Mide latencia hacia Binance en tiempo real
 * 
 * Uso: node binance-ping.cjs
 * ═══════════════════════════════════════════════════════════════════════════
 */

const https = require('https');
const WebSocket = require('ws');
const chalk = require('chalk');

const brand = chalk.cyanBright.bold;
const highlight = chalk.greenBright.bold;
const warn = chalk.yellowBright.bold;
const danger = chalk.redBright.bold;
const dimmed = chalk.gray;

const BINARYCE_REST = 'https://api.binance.com/api/v3/time';
const BINARYCE_WS = 'wss://stream.binance.com:9443/ws/btcusdt@trade';

let pingCount = 0;
const results = {
    rest: [],
    ws: []
};

function colorForLatency(ms) {
    if (ms < 50) return chalk.green(`${ms}ms`);
    if (ms < 100) return chalk.yellow(`${ms}ms`);
    return chalk.red(`${ms}ms`);
}

function getStatus(latency) {
    if (latency < 20) return chalk.green('● EXCELENTE');
    if (latency < 50) return chalk.cyan('● BUENO');
    if (latency < 100) return chalk.yellow('● ACEPTABLE');
    return chalk.red('● CRÍTICO');
}

function measureRest() {
    return new Promise((resolve) => {
        const start = Date.now();
        
        const req = https.get(BINARYCE_REST, (res) => {
            const latency = Date.now() - start;
            results.rest.push(latency);
            res.resume(); // Drain
            resolve({ type: 'REST', latency, timestamp: Date.now() });
        });
        
        req.on('error', (err) => {
            resolve({ type: 'REST', latency: -1, error: err.message });
        });
        
        req.setTimeout(5000, () => {
            req.destroy();
            resolve({ type: 'REST', latency: -1, error: 'timeout' });
        });
    });
}

function measureWS() {
    return new Promise((resolve) => {
        const start = Date.now();
        let resolved = false;
        
        const ws = new WebSocket(BINARYCE_WS);
        
        ws.on('open', () => {
            // Wait for first message
        });
        
        ws.on('message', (data) => {
            if (!resolved) {
                const latency = Date.now() - start;
                results.ws.push(latency);
                resolved = true;
                ws.close();
                resolve({ type: 'WS', latency, timestamp: Date.now() });
            }
        });
        
        ws.on('error', (err) => {
            if (!resolved) {
                resolved = true;
                resolve({ type: 'WS', latency: -1, error: err.message });
            }
        });
        
        // Timeout after 5 seconds
        setTimeout(() => {
            if (!resolved) {
                resolved = true;
                ws.close();
                resolve({ type: 'WS', latency: -1, error: 'timeout' });
            }
        }, 5000);
    });
}

function calculateStats(data) {
    if (data.length === 0) return { avg: 0, min: 0, max: 0, p95: 0 };
    
    const sorted = [...data].sort((a, b) => a - b);
    const sum = data.reduce((a, b) => a + b, 0);
    const avg = sum / data.length;
    const p95Index = Math.floor(sorted.length * 0.95);
    
    return {
        avg: avg.toFixed(2),
        min: Math.min(...data).toFixed(2),
        max: Math.max(...data).toFixed(2),
        p95: sorted[p95Index]?.toFixed(2) || 0
    };
}

async function runPingCycle() {
    console.clear();
    console.log(brand(`
  ═══════════════════════════════════════════════════════════════════════
  ⚡ ETHERAI LATENCY PROBER v8.2 - BINANCE HFT VALIDATION
  ═══════════════════════════════════════════════════════════════════════
  `));
    
    console.log(dimmed(`  Target: api.binance.com | wss://stream.binance.com`));
    console.log(dimmed(`  Cycle: ${++pingCount} | Time: ${new Date().toLocaleString()}\n`));
    
    // Test REST API
    const restResult = await measureRest();
    console.log(highlight(`  [REST]  ${getStatus(restResult.latency)} ${colorForLatency(restResult.latency)}`));
    
    // Test WebSocket
    const wsResult = await measureWS();
    console.log(highlight(`  [WS]    ${getStatus(wsResult.latency)} ${colorForLatency(wsResult.latency)}`));
    
    // Calculate stats
    if (results.rest.length > 0) {
        const restStats = calculateStats(results.rest);
        console.log(dimmed(`\n  📊 REST Stats: avg=${restStats.avg}ms min=${restStats.min}ms max=${restStats.max}ms p95=${restStats.p95}ms`));
    }
    
    if (results.ws.length > 0) {
        const wsStats = calculateStats(results.ws);
        console.log(dimmed(`  📊 WS Stats:  avg=${wsStats.avg}ms min=${wsStats.min}ms max=${wsStats.max}ms p95=${wsStats.p95}ms`));
    }
    
    // Verdict
    const avgLatency = results.rest.length > 0 
        ? parseFloat(calculateStats(results.rest).avg) 
        : 999;
    
    console.log(brand(`\n  ═══════════════════════════════════════════════════════════════════════`));
    
    if (avgLatency < 20) {
        console.log(highlight(`  ✅ VERDICTO: VENTAJA HFT CONFIRMADA (<20ms) - Listo para producción`));
    } else if (avgLatency < 50) {
        console.log(warn(`  ⚠️ VERDICTO: LATENCIA ACEPTABLE (<50ms) - Vigilar evolución`));
    } else if (avgLatency < 100) {
        console.log(warn(`  ⚠️ VERDICTO: LATENCIA ELEVADA (<100ms) - Considerar región`));
    } else {
        console.log(danger(`  ❌ VERDICTO: LATENCIA CRÍTICA (>100ms) - Revisar conectividad`));
    }
    
    console.log(dimmed(`\n  Presiona Ctrl+C para salir | Próximo test en 10s...`));
}

// Run immediately then every 10 seconds
runPingCycle();
setInterval(runPingCycle, 10000);