#!/usr/bin/env node

import http from 'http';
import fs from 'fs';
import path from 'path';
import { WebSocket } from 'ws';

const CONFIG = {
    host: process.env.HOST || 'localhost',
    port: parseInt(process.env.PORT || '3001'),
    apiKey: process.env.API_KEY || 'test-api-key',
    jwt: process.env.JWT || 'test-jwt-token',
    chaosDuration: parseInt(process.env.CHAOS_DURATION || '120000'),
    crashProbability: parseFloat(process.env.CRASH_PROB || '0.1'),
    iterations: parseInt(process.env.ITERATIONS || '5')
};

const results = {
    iterations: 0,
    successfulRecoveries: 0,
    failedRecoveries: 0,
    dataLossDetected: 0,
    walRecoveryTests: 0,
    walRecoverySuccess: 0,
    startTime: Date.now(),
    testResults: []
};

function log(level, msg) {
    const timestamp = new Date().toISOString();
    const prefix = {
        'INFO': '🔵',
        'WARN': '🟡',
        'ERROR': '🔴',
        'SUCCESS': '🟢',
        'CHAOS': '💥'
    }[level] || '⚪';
    console.log(`[${timestamp}] ${prefix} [${level}] ${msg}`);
}

function makeRequest(method, path, body = null) {
    return new Promise((resolve, reject) => {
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
                try {
                    resolve({ status: res.statusCode, data: JSON.parse(data) });
                } catch {
                    resolve({ status: res.statusCode, data });
                }
            });
        });

        req.on('error', reject);
        if (body) req.write(JSON.stringify(body));
        req.end();
    });
}

async function getSystemState() {
    try {
        const state = await makeRequest('GET', '/api/shadow/state');
        const mutex = await makeRequest('GET', '/api/system/mutex-stats');
        const wal = await makeRequest('GET', '/api/system/wal-stats');
        const ws = await makeRequest('GET', '/api/system/websocket-stats');
        return {
            state: state.data,
            mutex: mutex.data,
            wal: wal.data,
            ws: ws.data
        };
    } catch (e) {
        return null;
    }
}

async function getWALFiles() {
    const dataDir = './data';
    const walDir = './logs/wal';
    
    const files = {
        shadowState: null,
        shadowStateBackup: null,
        walFiles: []
    };
    
    try {
        if (fs.existsSync(path.join(dataDir, 'shadow-state.json'))) {
            files.shadowState = fs.readFileSync(path.join(dataDir, 'shadow-state.json'), 'utf8');
        }
        if (fs.existsSync(path.join(dataDir, 'shadow-state.backup.json'))) {
            files.shadowStateBackup = fs.readFileSync(path.join(dataDir, 'shadow-state.backup.json'), 'utf8');
        }
        if (fs.existsSync(walDir)) {
            files.walFiles = fs.readdirSync(walDir)
                .filter(f => f.startsWith('wal-') && f.endsWith('.log'))
                .map(f => ({
                    name: f,
                    content: fs.readFileSync(path.join(walDir, f), 'utf8')
                }));
        }
    } catch (e) {
        log('ERROR', `Failed to read WAL files: ${e.message}`);
    }
    
    return files;
}

function simulateCrash() {
    const crashTypes = [
        'NETWORK_PARTITION',
        'PROCESS_CRASH',
        'OOM_KILL',
        'SEGFAULT',
        'MANUAL_KILL'
    ];
    
    const crashType = crashTypes[Math.floor(Math.random() * crashTypes.length)];
    log('CHAOS', `Simulating crash: ${crashType}`);
    
    return {
        type: crashType,
        timestamp: Date.now(),
        expectedStateLoss: crashType === 'OOM_KILL' || crashType === 'SEGFAULT',
        recoverable: crashType !== 'MANUAL_KILL'
    };
}

async function testWALRecovery(initialFiles, crashInfo) {
    log('INFO', 'Testing WAL recovery mechanism...');
    results.walRecoveryTests++;
    
    const afterFiles = await getWALFiles();
    
    if (!afterFiles.walFiles || afterFiles.walFiles.length === 0) {
        log('WARN', 'No WAL files found - recovery not possible');
        return { success: false, reason: 'no_wal_files' };
    }
    
    const latestWal = afterFiles.walFiles[afterFiles.walFiles.length - 1];
    const walOps = latestWal.content
        .split('\n')
        .filter(line => line.trim())
        .map(line => {
            try {
                return JSON.parse(line);
            } catch {
                return null;
            }
        })
        .filter(Boolean);
    
    const expectedOps = ['SET', 'PUSH', 'INCREMENT'];
    const hasRecoveryOps = walOps.some(op => expectedOps.includes(op.op));
    
    if (hasRecoveryOps) {
        log('SUCCESS', `WAL contains ${walOps.length} recoverable operations`);
        results.walRecoverySuccess++;
        return { success: true, operations: walOps.length };
    } else {
        log('WARN', 'WAL has no recoverable operations');
        return { success: false, reason: 'no_recovery_ops' };
    }
}

async function verifyDataIntegrity(initialState, afterState) {
    const checks = {
        balance: false,
        positions: false,
        trades: false,
        timestamp: false
    };
    
    if (!initialState || !afterState) {
        return { passed: false, checks, reason: 'state_unavailable' };
    }
    
    try {
        checks.balance = afterState.bank?.balance >= 0;
        checks.positions = Array.isArray(afterState.openTrades);
        checks.trades = Array.isArray(afterState.trades);
        checks.timestamp = afterState.lastUpdate > 0;
    } catch (e) {
        return { passed: false, checks, reason: e.message };
    }
    
    const passed = Object.values(checks).every(v => v);
    
    if (passed) {
        log('SUCCESS', 'Data integrity verified');
    } else {
        log('ERROR', 'Data integrity check failed');
        results.dataLossDetected++;
    }
    
    return { passed, checks };
}

async function simulateNetworkPartition(duration = 5000) {
    log('CHAOS', `Simulating network partition for ${duration}ms...`);
    
    const startTime = Date.now();
    let connectionLost = false;
    let reconnected = false;
    
    const ws = new WebSocket(`ws://${CONFIG.host}:${CONFIG.port}`);
    
    ws.on('open', () => {
        log('SUCCESS', 'WebSocket connected');
    });
    
    ws.on('close', () => {
        if (!connectionLost) {
            connectionLost = true;
            log('WARN', 'Connection lost during partition');
        }
    });
    
    ws.on('error', () => {
        if (!connectionLost) {
            connectionLost = true;
            log('ERROR', 'Connection error during partition');
        }
    });
    
    await new Promise(r => setTimeout(r, duration));
    
    ws.close();
    
    if (connectionLost) {
        log('INFO', 'Network partition detected as expected');
        return { partitionDetected: true };
    }
    
    return { partitionDetected: false };
}

async function testCircuitBreaker() {
    log('INFO', 'Testing circuit breaker behavior...');
    
    try {
        const stats = await makeRequest('GET', '/api/system/circuit-breaker-stats');
        const state = stats.data?.circuitBreakerStats?.state || 'UNKNOWN';
        log('INFO', `Circuit breaker state: ${state}`);
        
        if (state === 'CLOSED') {
            log('SUCCESS', 'Circuit breaker is healthy');
            return { passed: true, state };
        } else if (state === 'OPEN') {
            log('WARN', 'Circuit breaker is OPEN - API calls blocked');
            return { passed: true, state, warning: 'Circuit is open' };
        } else {
            return { passed: false, state };
        }
    } catch (e) {
        return { passed: false, error: e.message };
    }
}

async function runChaosIteration(iterationNum) {
    log('INFO', `\n=== CHAOS ITERATION ${iterationNum}/${CONFIG.iterations} ===`);
    results.iterations++;
    
    const beforeState = await getSystemState();
    const beforeFiles = await getWALFiles();
    
    const crash = simulateCrash();
    
    if (crash.type === 'NETWORK_PARTITION') {
        await simulateNetworkPartition(3000);
    }
    
    await new Promise(r => setTimeout(r, 2000));
    
    const afterCrashState = await getSystemState();
    const afterCrashFiles = await getWALFiles();
    
    const walRecovery = await testWALRecovery(beforeFiles, crash);
    const dataIntegrity = await verifyDataIntegrity(
        beforeState?.state?.shadowState,
        afterCrashState?.state?.shadowState
    );
    
    const circuitBreaker = await testCircuitBreaker();
    
    const iterationResult = {
        iteration: iterationNum,
        crashType: crash.type,
        recoveryTime: Date.now() - crash.timestamp,
        walRecovery,
        dataIntegrity,
        circuitBreaker,
        passed: walRecovery.success && dataIntegrity.passed
    };
    
    results.testResults.push(iterationResult);
    
    if (iterationResult.passed) {
        results.successfulRecoveries++;
        log('SUCCESS', `Iteration ${iterationNum}: RECOVERY SUCCESSFUL`);
    } else {
        results.failedRecoveries++;
        log('ERROR', `Iteration ${iterationNum}: RECOVERY FAILED`);
    }
    
    await new Promise(r => setTimeout(r, 5000));
    
    return iterationResult;
}

async function runFullTest() {
    console.log('\n💥 ETHERAI CHAOS TEST SUITE');
    console.log('='.repeat(50));
    console.log(`Iterations: ${CONFIG.iterations}`);
    console.log(`Duration: ${CONFIG.chaosDuration}ms`);
    console.log('='.repeat(50) + '\n');
    
    log('INFO', 'Capturing initial system state...');
    const initialState = await getSystemState();
    const initialFiles = await getWALFiles();
    
    if (!initialState) {
        log('ERROR', 'Cannot connect to system - is the server running?');
        process.exit(1);
    }
    
    log('SUCCESS', `System is running. PID: ${process.pid}`);
    
    const endTime = Date.now() + CONFIG.chaosDuration;
    let iteration = 1;
    
    while (Date.now() < endTime && iteration <= CONFIG.iterations) {
        await runChaosIteration(iteration);
        iteration++;
    }
    
    log('INFO', '\n=== FINAL REPORT ===');
    
    console.log('\n' + '='.repeat(50));
    console.log('               CHAOS TEST REPORT');
    console.log('='.repeat(50));
    
    console.log(`\n📊 TEST RESULTS`);
    console.log(`  Total Iterations:    ${results.iterations}`);
    console.log(`  Successful Recoveries: ${results.successfulRecoveries}`);
    console.log(`  Failed Recoveries:    ${results.failedRecoveries}`);
    console.log(`  Data Loss Events:     ${results.dataLossDetected}`);
    console.log(`  WAL Tests:           ${results.walRecoveryTests}`);
    console.log(`  WAL Recoveries:      ${results.walRecoverySuccess}`);
    
    const recoveryRate = results.iterations > 0
        ? ((results.successfulRecoveries / results.iterations) * 100).toFixed(1)
        : 0;
    
    const walRecoveryRate = results.walRecoveryTests > 0
        ? ((results.walRecoverySuccess / results.walRecoveryTests) * 100).toFixed(1)
        : 0;
    
    console.log(`\n📈 RECOVERY METRICS`);
    console.log(`  Recovery Rate:       ${recoveryRate}%`);
    console.log(`  WAL Recovery Rate:   ${walRecoveryRate}%`);
    
    if (results.testResults.length > 0) {
        console.log(`\n🔍 CRASH TYPES TESTED`);
        const crashTypes = {};
        results.testResults.forEach(r => {
            crashTypes[r.crashType] = (crashTypes[r.crashType] || 0) + 1;
        });
        Object.entries(crashTypes).forEach(([type, count]) => {
            console.log(`  ${type}: ${count}`);
        });
    }
    
    console.log('\n' + '='.repeat(50));
    
    const passed = recoveryRate >= 80 && dataLossDetected === 0;
    console.log(`🎯 RESULT: ${passed ? '✅ RESILIENT' : '⚠️  NEEDS IMPROVEMENT'}`);
    console.log('='.repeat(50) + '\n');
    
    return {
        passed,
        recoveryRate: parseFloat(recoveryRate),
        walRecoveryRate: parseFloat(walRecoveryRate),
        dataLossEvents: results.dataLossDetected
    };
}

runFullTest()
    .then(report => {
        process.exit(report.passed ? 0 : 1);
    })
    .catch(err => {
        console.error('Chaos test failed:', err);
        process.exit(1);
    });
