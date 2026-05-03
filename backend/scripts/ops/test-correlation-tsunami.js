const Redis = require('ioredis');
require('dotenv').config({ path: __dirname + '/../../.env.local' });

const redis = new Redis(process.env.REDIS_URL || 'redis://localhost:6379');

async function testCorrelationTsunami() {
  console.log('🌊 [TEST] INICIANDO SIMULACIÓN DE CORRELATION TSUNAMI 🌊');
  console.log('Este script inyectará una correlación extrema (>0.65) en Redis para probar el Kill-Switch del Analyst Agent.\n');

  try {
    const symbols = ['BTCUSDT', 'ETHUSDT', 'SOLUSDT', 'BNBUSDT', 'XRPUSDT', 'ADAUSDT'];
    const fakeCorrData = {
      meanCorrelation: 0.85, // > 0.65 (Trigger)
      trend: 'UP',
      timestamp: Date.now(),
      pairs: symbols.reduce((acc, sym) => ({ ...acc, [sym]: 0.85 }), {})
    };

    console.log(`[+] Inyectando correlación media de ${fakeCorrData.meanCorrelation}...`);
    await redis.set('market:correlation', JSON.stringify(fakeCorrData));
    
    // Publicamos para que Panopticon se entere si está escuchando
    await redis.publish('panopticon:alerts', JSON.stringify({
      level: 'CRITICAL',
      type: 'CORRELATION_TSUNAMI_TEST',
      message: 'SIMULACIÓN: Tsunami de correlación inyectado manualmentte (>0.65).',
      timestamp: Date.now()
    }));

    console.log('[+] Inyección exitosa.');
    console.log('\n=========================================================');
    console.log('➡️ ACCIÓN REQUERIDA:');
    console.log('Verifica los logs del Analyst Agent para confirmar el bloqueo:');
    console.log('   pm2 logs EtherAI-Analyst --lines 100 | grep TSUNAMI');
    console.log('=========================================================\n');
    console.log('Restaurando correlación normal en 15 segundos...');
    
    setTimeout(async () => {
      await redis.set('market:correlation', JSON.stringify({
        meanCorrelation: 0.20,
        trend: 'MIXED',
        timestamp: Date.now(),
        pairs: {}
      }));
      console.log('✅ Correlación restaurada a la normalidad (0.20). Simulación terminada.');
      process.exit(0);
    }, 15000);

  } catch (err) {
    console.error('Error inyectando tsunami:', err);
    process.exit(1);
  }
}

testCorrelationTsunami();
