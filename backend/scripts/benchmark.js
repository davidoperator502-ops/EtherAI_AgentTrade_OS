import http from 'http';

const BENCHMARK_CONFIG = {
    iterations: 50,
    host: 'localhost',
    port: 3001
};

function makeRequest(path) {
    return new Promise((resolve, reject) => {
        const start = Date.now();
        
        const options = {
            hostname: BENCHMARK_CONFIG.host,
            port: BENCHMARK_CONFIG.port,
            path: path,
            method: 'GET'
        };
        
        const req = http.request(options, (res) => {
            let data = '';
            res.on('data', chunk => data += chunk);
            res.on('end', () => {
                resolve({
                    time: Date.now() - start,
                    status: res.statusCode,
                    data: data.substring(0, 100)
                });
            });
        });
        
        req.on('error', (err) => {
            reject(err);
        });
        
        req.setTimeout(5000, () => {
            req.destroy();
            reject(new Error('Timeout'));
        });
        
        req.end();
    });
}

async function benchmark() {
    console.log('🚀 EtherAI Latency Benchmark\n');
    
    const endpoints = [
        { path: '/health', name: 'Health Check' },
        { path: '/metrics', name: 'Prometheus Metrics' },
        { path: '/api/cache/status', name: 'Cache Status' },
        { path: '/api/backtest/symbols', name: 'Backtest Symbols' }
    ];
    
    for (const endpoint of endpoints) {
        const times = [];
        let errors = 0;
        
        console.log(`📡 ${endpoint.name}...`);
        
        for (let i = 0; i < BENCHMARK_CONFIG.iterations; i++) {
            try {
                const result = await makeRequest(endpoint.path);
                if (result.status === 200) {
                    times.push(result.time);
                } else {
                    errors++;
                }
            } catch (err) {
                errors++;
            }
        }
        
        if (times.length > 0) {
            const avg = times.reduce((a, b) => a + b, 0) / times.length;
            const min = Math.min(...times);
            const max = Math.max(...times);
            const p95 = times.sort((a, b) => a - b)[Math.floor(times.length * 0.95)];
            
            console.log(`  ✅ Promedio: ${avg.toFixed(2)}ms | P95: ${p95}ms | Min: ${min}ms | Max: ${max}ms`);
            console.log(`     Errors: ${errors}/${BENCHMARK_CONFIG.iterations}`);
        } else {
            console.log(`  ❌ Todos los requests fallaron (${errors} errores)`);
        }
        
        console.log('');
    }
    
    console.log('📋 RESUMEN');
    console.log('==========');
    console.log('🎯 Objetivos de latencia:');
    console.log('  - < 50ms: Excelente (HFT ready)');
    console.log('  - 50-100ms: Bueno');
    console.log('  - 100-200ms: Aceptable');
    console.log('  - > 200ms: Necesita optimización');
}

benchmark().catch(console.error);
