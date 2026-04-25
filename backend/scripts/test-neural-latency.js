import Redis from 'ioredis';

const redis = new Redis({ host: '127.0.0.1', port: 6379 });
const redisPub = new Redis({ host: '127.0.0.1', port: 6379 });
const redisSub = new Redis({ host: '127.0.0.1', port: 6379 });

const SYMBOL = 'BTCUSDT';
const TEST_ID = `latency-test-${Date.now()}`;
const TEST_SIGNAL = {
    symbol: SYMBOL,
    price: 65000.50,
    direction: 'buy',
    hotScore: 95,
    atr: 500.25,
    timestamp: Date.now(),
    testId: TEST_ID
};

async function setupTestData() {
    console.log('🧪 Configurando datos de prueba en Redis...');
    await redis.set(`oracle:features:${SYMBOL}`, JSON.stringify({
        regime: 'BULLISH_TREND',
        volatility: 0.02,
        action: 'BUY'
    }));
    await redis.set(`wfa:latest:${SYMBOL}`, JSON.stringify({
        score: 0.85,
        fitness: 0.85
    }));
    await redis.set(`atr:${SYMBOL}`, '500.25');
    console.log('✅ Datos configurados.');
}

async function runLatencyTest() {
    await setupTestData();

    console.log('\n🚀 Iniciando Stress-Test de Latencia (Neural Filter)...');
    
    let startTime;
    let endTime;

    return new Promise((resolve) => {
        redisSub.subscribe('RISK_DECISION', (err) => {
            if (err) {
                console.error('❌ Error suscribiéndose a RISK_DECISION:', err);
                process.exit(1);
            }
        });

        redisSub.on('message', (channel, message) => {
            if (channel === 'RISK_DECISION') {
                const data = JSON.parse(message);
                
                // Solo procesar si es NUESTRO test signal
                if (data.testId === TEST_ID) {
                    endTime = process.hrtime.bigint();
                    const latencyNs = endTime - startTime;
                    const latencyMs = Number(latencyNs) / 1_000_000;
                    
                    console.log(`\n🎯 RISK_DECISION RECIBIDO PARA TEST_ID: ${TEST_ID}`);
                    console.log(`⏱️ Latencia Total Pipeline: ${latencyMs.toFixed(4)} ms`);
                    
                    console.log(`📊 Asset: ${data.symbol} | Direction: ${data.direction} | Confirmed: PASS`);
                    
                    if (latencyMs < 10) {
                        console.log('⚡ ESTADO: FUEGO DE PRECISION (Ultra-Low Latency)');
                    } else if (latencyMs < 50) {
                        console.log('🟢 ESTADO: OPTIMO');
                    } else {
                        console.log('⚠️ ESTADO: LATENCIA DETECTADA');
                    }
                    
                    resolve();
                } else {
                    console.log(`[IGNORADO] Señal de otro proceso detectada (${data.symbol})`);
                }
            }
        });

        setTimeout(async () => {
            console.log(`📡 Inyectando señal simulada (${SYMBOL}) con TEST_ID: ${TEST_ID}...`);
            startTime = process.hrtime.bigint();
            
            const analysisSignal = {
                ...TEST_SIGNAL,
                confirmed: true
            };
            
            await redisPub.publish('ANALYSIS_COMPLETE', JSON.stringify(analysisSignal));
        }, 1000);
    });
}

runLatencyTest().then(() => {
    console.log('\n✅ Test finalizado. Cerrando conexiones...');
    redis.quit();
    redisPub.quit();
    redisSub.quit();
    process.exit(0);
});
