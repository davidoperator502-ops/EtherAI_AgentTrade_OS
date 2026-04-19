#!/usr/bin/env node

import http from 'http';
import WebSocket from 'ws';

const CONFIG = {
    host: process.env.HOST || 'localhost',
    port: process.env.PORT || 3001,
    wsPort: process.env.WS_PORT || 3001,
    duration: parseInt(process.env.DURATION || '60000'),
    targetRPS: parseInt(process.env.TARGET_RPS || '100'),
    websocketClients: parseInt(process.env.WS_CLIENTS || '50'),
    apiKey: process.env.API_KEY || 'test-api-key',
    jwt: process.env.JWT || 'test-jwt-token'
};

const results = {
    totalRequests: 0,
    successfulRequests: 0,
    failedRequests: 0,
    wsMessages: 0,
    errors: [],
    latencies: [],
    wsLatencies: [],
    startTime: Date.now(),
    rps: [],
    memoryUsage: [],
    cpuUsage: []
};

function log(msg) {
    console.log(`[${new Date().toISOString()}] ${msg}`);
}

function generateUUID() {
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
        const r = Math.random() * 16 | 0;
        const v = c === 'x' ? r : (r & 0x3 | 0x8);
        return v.toString(16);
    });
}

function generateTestTrade() {
    const symbols = ['BTCUSDT', 'ETHUSDT', 'SOLUSDT', 'BNBUSDT', 'ADAUSDT', 'XRPUSDT'];
    const sides = ['buy', 'sell'];
    return {
        tradeId: generateUUID(),
        symbol: symbols[Math.floor(Math.random() * symbols.length)],
        side: sides[Math.floor(Math.random() * sides.length)],
        size: (Math.random() * 0.1 + 0.001).toFixed(4),
        price: (Math.random() * 50000 + 20000).toFixed(2)
    };
}

function makeRequest(path, method = 'GET', body = null) {
    return new Promise((resolve, reject) => {
        const startTime = Date.now();
        const options = {
            hostname: CONFIG.host,
            port: CONFIG.port,
            path,
            method,
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${CONFIG.jwt}`,
                'X-API-Key': CONFIG.apiKey
            }
        };

        const req = http.request(options, (res) => {
            let data = '';
            res.on('data', chunk => data += chunk);
            res.on('end', () => {
                const latency = Date.now() - startTime;
                results.totalRequests++;
                results.latencies.push(latency);
                
                if (res.statusCode >= 200 && res.statusCode < 300) {
                    results.successfulRequests++;
                    resolve({ status: res.statusCode, data: JSON.parse(data), latency });
                } else {
                    results.failedRequests++;
                    reject({ status: res.statusCode, error: data, latency });
                }
            });
        });

        req.on('error', (err) => {
            const latency = Date.now() - startTime;
            results.totalRequests++;
            results.failedRequests++;
            results.errors.push(err.message);
            reject({ error: err.message, latency });
        });

        if (body) {
            req.write(JSON.stringify(body));
        }
        req.end();
    });
}

async function runAPILoadTest(requestsPerSecond, durationMs) {
    const interval = 1000 / requestsPerSecond;
    const endTime = Date.now() + durationMs;
    
    log(`Starting API load test: ${requestsPerSecond} req/s for ${durationMs}ms`);
    
    while (Date.now() < endTime) {
        const promises = [];
        const batchStart = Date.now();
        
        for (let i = 0; i < requestsPerSecond; i++) {
            const endpoints = [
                '/api/shadow/state',
                '/api/shadow/prices',
                '/api/system/health'
            ];
            const endpoint = endpoints[Math.floor(Math.random() * endpoints.length)];
            promises.push(makeRequest(endpoint).catch(() => {}));
        }
        
        await Promise.all(promises);
        
        const elapsed = Date.now() - batchStart;
        const sleepTime = Math.max(0, interval - elapsed);
        
        if (sleepTime > 0) {
            await new Promise(r => setTimeout(r, sleepTime));
        }
        
        if (Date.now() % 5000 < 100) {
            const elapsed = Date.now() - results.startTime;
            const currentRPS = Math.round(results.totalRequests / (elapsed / 1000));
            results.rps.push(currentRPS);
        }
    }
}

function createWebSocketClient(id) {
    return new Promise((resolve, reject) => {
        const ws = new WebSocket(`ws://${CONFIG.host}:${CONFIG.wsPort}`, {
            headers: {
                'Authorization': `Bearer ${CONFIG.jwt}`
            }
        });
        
        const clientResult = {
            id,
            messages: 0,
            errors: 0,
            latencies: [],
            connected: false
        };
        
        const connectTime = Date.now();
        
        ws.on('open', () => {
            clientResult.connected = true;
            clientResult.connectLatency = Date.now() - connectTime;
        });
        
        ws.on('message', (data) => {
            clientResult.messages++;
            results.wsMessages++;
            clientResult.latencies.push(Date.now() - connectTime);
            results.wsLatencies.push(Date.now() - connectTime);
        });
        
        ws.on('error', (err) => {
            clientResult.errors++;
            results.errors.push(`WS Client ${id}: ${err.message}`);
        });
        
        ws.on('close', () => {
            clientResult.connected = false;
        });
        
        setTimeout(() => {
            ws.close();
            resolve(clientResult);
        }, CONFIG.duration);
    });
}

async function runWebSocketLoadTest() {
    log(`Starting WebSocket load test: ${CONFIG.websocketClients} concurrent clients`);
    
    const clients = [];
    for (let i = 0; i < CONFIG.websocketClients; i++) {
        clients.push(createWebSocketClient(i));
    }
    
    const clientResults = await Promise.all(clients);
    return clientResults;
}

async function runStressTest() {
    log('Starting stress test: Shadow trade execution');
    
    const trade = generateTestTrade();
    try {
        await makeRequest('/api/shadow/execute', 'POST', {
            ...trade,
            strategy: 'test',
            dryRun: true
        });
    } catch (e) {}
}

async function monitorSystem() {
    try {
        const state = await makeRequest('/api/system/mutex-stats');
        const ws = await makeRequest('/api/system/websocket-stats');
        
        results.memoryUsage.push({
            time: Date.now(),
            heapUsed: process.memoryUsage().heapUsed,
            heapTotal: process.memoryUsage().heapTotal,
            rss: process.memoryUsage().rss
        });
        
        return { state: state.data, ws: ws.data };
    } catch (e) {
        return null;
    }
}

function printReport() {
    const duration = (Date.now() - results.startTime) / 1000;
    const avgLatency = results.latencies.length > 0 
        ? results.latencies.reduce((a, b) => a + b, 0) / results.latencies.length 
        : 0;
    const p50Latency = results.latencies.sort((a, b) => a - b)[Math.floor(results.latencies.length * 0.5)] || 0;
    const p95Latency = results.latencies.sort((a, b) => a - b)[Math.floor(results.latencies.length * 0.95)] || 0;
    const p99Latency = results.latencies.sort((a, b) => a - b)[Math.floor(results.latencies.length * 0.99)] || 0;
    const maxLatency = Math.max(...results.latencies, 0);
    const minLatency = Math.min(...results.latencies, 0);
    
    const wsAvgLatency = results.wsLatencies.length > 0
        ? results.wsLatencies.reduce((a, b) => a + b, 0) / results.wsLatencies.length
        : 0;
    
    const successRate = results.totalRequests > 0
        ? ((results.successfulRequests / results.totalRequests) * 100).toFixed(2)
        : 0;
    
    console.log('\n' + '='.repeat(60));
    console.log('                    LOAD TEST REPORT');
    console.log('='.repeat(60));
    console.log(`\n📊 GENERAL STATS`);
    console.log(`  Duration:          ${duration.toFixed(2)}s`);
    console.log(`  Total Requests:    ${results.totalRequests}`);
    console.log(`  Successful:        ${results.successfulRequests}`);
    console.log(`  Failed:            ${results.failedRequests}`);
    console.log(`  Success Rate:      ${successRate}%`);
    console.log(`  Avg RPS:           ${Math.round(results.totalRequests / duration)}`);
    
    console.log(`\n⏱️  LATENCY (ms)`);
    console.log(`  Min:               ${minLatency.toFixed(2)}`);
    console.log(`  Avg:               ${avgLatency.toFixed(2)}`);
    console.log(`  P50:               ${p50Latency.toFixed(2)}`);
    console.log(`  P95:               ${p95Latency.toFixed(2)}`);
    console.log(`  P99:               ${p99Latency.toFixed(2)}`);
    console.log(`  Max:               ${maxLatency.toFixed(2)}`);
    
    console.log(`\n🔌 WEBSOCKET STATS`);
    console.log(`  Total Messages:    ${results.wsMessages}`);
    console.log(`  Avg Latency:       ${wsAvgLatency.toFixed(2)}ms`);
    console.log(`  Clients:           ${CONFIG.websocketClients}`);
    
    if (results.memoryUsage.length > 0) {
        const lastMem = results.memoryUsage[results.memoryUsage.length - 1];
        const firstMem = results.memoryUsage[0];
        const memGrowth = ((lastMem.heapUsed - firstMem.heapUsed) / firstMem.heapUsed * 100).toFixed(2);
        
        console.log(`\n💾 MEMORY`);
        console.log(`  Heap Used:         ${(lastMem.heapUsed / 1024 / 1024).toFixed(2)} MB`);
        console.log(`  Heap Total:        ${(lastMem.heapTotal / 1024 / 1024).toFixed(2)} MB`);
        console.log(`  Growth:            ${memGrowth}%`);
    }
    
    if (results.errors.length > 0) {
        console.log(`\n❌ ERRORS (${results.errors.length} unique)`);
        const errorCounts = {};
        results.errors.slice(0, 10).forEach(e => {
            errorCounts[e] = (errorCounts[e] || 0) + 1;
        });
        Object.entries(errorCounts).slice(0, 5).forEach(([err, count]) => {
            console.log(`  [${count}x] ${err}`);
        });
    }
    
    console.log('\n' + '='.repeat(60));
    
    const passed = successRate >= 95 && avgLatency < 500;
    console.log(`🎯 RESULT: ${passed ? '✅ PASS' : '⚠️  NEEDS ATTENTION'}`);
    console.log('='.repeat(60) + '\n');
    
    return { passed, successRate: parseFloat(successRate), avgLatency };
}

async function main() {
    console.log('\n🚀 ETHERAI LOAD TEST SUITE');
    console.log('='.repeat(40));
    console.log(`Target: ${CONFIG.targetRPS} req/s`);
    console.log(`Duration: ${CONFIG.duration}ms`);
    console.log(`WebSocket clients: ${CONFIG.websocketClients}`);
    console.log('='.repeat(60) + '\n');
    
    const monitorInterval = setInterval(() => monitorSystem(), 5000);
    
    const stressInterval = setInterval(() => runStressTest(), 100);
    
    await Promise.all([
        runAPILoadTest(CONFIG.targetRPS, CONFIG.duration),
        runWebSocketLoadTest()
    ]);
    
    clearInterval(monitorInterval);
    clearInterval(stressInterval);
    
    return printReport();
}

main()
    .then(report => {
        process.exit(report.passed ? 0 : 1);
    })
    .catch(err => {
        console.error('Load test failed:', err);
        process.exit(1);
    });
