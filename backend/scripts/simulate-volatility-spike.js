import Redis from 'ioredis';

const redis = new Redis({ host: '127.0.0.1', port: 6379 });
const redisPub = new Redis({ host: '127.0.0.1', port: 6379 });
const redisSub = new Redis({ host: '127.0.0.1', port: 6379 });

const SYMBOL = 'BTCUSDT';

async function runSimulation() {
    console.log(`\n🔥 INICIANDO SIMULACRO DE PICO DE VOLATILIDAD (VOL-SHIELD) 🔥`);
    console.log(`----------------------------------------------------------------`);

    // 1. Configurar Escenario de Riesgo Extremo
    console.log(`🧪 Paso 1: Inyectando VOLATILIDAD EXTREMA (8%) en el Oráculo para ${SYMBOL}...`);
    await redis.set(`oracle:features:${SYMBOL}`, JSON.stringify({
        regime: 'EXTREME_VOLATILITY',
        volatility: 0.08, // Supera el umbral de 0.07
        action: 'WAIT'
    }));
    await redis.set(`wfa:latest:${SYMBOL}`, JSON.stringify({ score: 0.90 })); // WFA es bueno, pero la volatilidad manda

    // 2. Intentar disparar una señal
    console.log(`🧪 Paso 2: Intentando enviar señal de compra mientras el escudo está activo...`);
    const testSignal = {
        symbol: SYMBOL,
        price: 60000,
        direction: 'buy',
        hotScore: 99,
        confirmed: true,
        timestamp: Date.now()
    };

    // Suscribirse a logs de Redis o esperar un momento
    console.log(`📡 Inyectando señal en ANALYSIS_COMPLETE...`);
    await redisPub.publish('ANALYSIS_COMPLETE', JSON.stringify(testSignal));

    console.log(`\n⏳ Esperando 3 segundos para observar la reacción del RiskManager...`);
    console.log(`(El RiskManager debería loguear: 🛑 [VOL-SHIELD] Bloqueando entrada...)`);
    
    await new Promise(resolve => setTimeout(resolve, 3000));

    // 3. Verificar estado de PAUSA GLOBAL
    const pauseStatus = await redis.get('volatility_shield:active'); // Podríamos haber añadido esto
    console.log(`\n🔍 Verificación final:`);
    console.log(`El sistema debe haber activado la pausa defensiva de 5 minutos.`);
    
    // Restaurar a la normalidad (opcional, para no dejar el sistema bloqueado)
    // console.log(`\n♻️ Restaurando valores normales...`);
    // await redis.set(`oracle:features:${SYMBOL}`, JSON.stringify({ regime: 'NORMAL', volatility: 0.01 }));
}

runSimulation().then(() => {
    console.log(`\n✅ Simulacro finalizado. Revisa los logs de 'pm2 logs EtherAI-RiskManager' para confirmar el bloqueo.`);
    redis.quit();
    redisPub.quit();
    redisSub.quit();
    process.exit(0);
});
