// test-email.js - SIMULACRO DE TRADE PARA PROBAR HALCÓN DE CORREO
const Redis = require('ioredis');

const redis = new Redis();

async function testTradeEmail() {
  console.log('🚀 Simulando trade en Redis...');
  
  const fakeTrade = {
    symbol: 'SOLUSDT',
    signal: 'LONG',
    entryPrice: '185.50',
    sl: '180.00',
    tp: '195.00',
    reason: 'TEST',
    direction: 'long',
    entryPrice: 185.50,
    exitPrice: 0,
    pnl: 0
  };
  
  // Publicar evento de entrada (CLOSE_POSITION con pnl=0 = entrada)
  await redis.publish('CLOSE_POSITION', JSON.stringify(fakeTrade));
  
  console.log('✅ Evento publicado: CLOSE_POSITION');
  console.log('📧 Revisando si el Halcón envió el correo...');
  
  await redis.quit();
  process.exit(0);
}

testTradeEmail().catch(e => {
  console.error('Error:', e.message);
  process.exit(1);
});