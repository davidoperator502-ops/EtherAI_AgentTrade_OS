/**
 * FORCE LIVE TRADE - DIAGNOSTIC BYPASS SCRIPT
 * ============================================
 * Propósito: Forzar una orden REAL de mercado a Bybit para capturar
 *            el error exacto que está bloqueando LIVE mientras PAPER funciona.
 * 
 * ADVERTENCIA: Esta es una orden REAL con dinero real ($5 USD).
 */

require('dotenv').config({ path: require('path').join(__dirname, '..', '.env.local') });
const ccxt = require('ccxt');

async function forceLiveTrade() {
  console.log('[FORCE-LIVE] 🔴 INICIANDO AUDITORÍA DE EJECUCIÓN LIVE');
  console.log('[FORCE-LIVE] Timestamp:', new Date().toISOString());
  console.log('');

  // Verificar credenciales
  const apiKey = process.env.BYBIT_API_KEY;
  const secret = process.env.BYBIT_API_SECRET;
  const executorMode = process.env.EXECUTOR_MODE;

  console.log('[FORCE-LIVE] 🔑 BYBIT_API_KEY:', apiKey ? `${apiKey.slice(0, 10)}...` : '❌ NO ENCONTRADA');
  console.log('[FORCE-LIVE] 🔑 BYBIT_API_SECRET:', secret ? '***' + secret.slice(-4) : '❌ NO ENCONTRADA');
  console.log('[FORCE-LIVE] ⚙️  EXECUTOR_MODE:', executorMode);
  console.log('[FORCE-LIVE] 🌍 LIVE_TRADING_ENABLED:', process.env.LIVE_TRADING_ENABLED);
  console.log('');

  if (!apiKey || !secret) {
    console.error('[FORCE-LIVE] ❌ CRÍTICO: Faltan credenciales BYBIT en .env.local');
    process.exit(1);
  }

  // Instanciar ccxt.bybit EXACTAMENTE como en multiExchangeEngine.js
  const exchange = new ccxt.bybit({
    apiKey: apiKey,
    secret: secret,
    enableRateLimit: true,
    options: { defaultType: 'linear', recvWindow: 10000 }
  });

  try {
    // 1. Verificar conexión y permisos básicos
    console.log('[FORCE-LIVE] 📡 Paso 1: Verificando conexión con Bybit...');
    const serverTime = await exchange.fetchTime();
    console.log('[FORCE-LIVE] ✅ Conexión OK. Server time:', new Date(serverTime).toISOString());
    console.log('');

    // 2. Obtener balance para verificar permisos de lectura
    console.log('[FORCE-LIVE] 💰 Paso 2: Verificando balance (permisos de lectura)...');
    const balance = await exchange.fetchBalance();
    const usdtBalance = balance.USDT ? balance.USDT.free : 0;
    console.log(`[FORCE-LIVE] ✅ Balance USDT libre: $${usdtBalance}`);
    console.log('');

    // 3. Obtener precio actual de XRPUSDT para calcular QTY
    console.log('[FORCE-LIVE] 📊 Paso 3: Obteniendo precio de XRPUSDT...');
    const ticker = await exchange.fetchTicker('XRPUSDT');
    const price = ticker.last;
    console.log(`[FORCE-LIVE] ✅ XRPUSDT precio actual: $${price}`);

    // Calcular QTY para $5 USD (respetando lotes mínimos de Bybit para XRP)
    // XRP lot size mínimo usualmente es 1 (entero), pero verificamos
    const notionalValue = 5; // $5 USD
    let qty = notionalValue / price;
    
    // Redondear hacia abajo al entero más cercano (XRP usualmente requiere lotes enteros)
    qty = Math.floor(qty);
    
    if (qty < 1) {
      console.error('[FORCE-LIVE] ❌ QTY calculada < 1. Subiendo a 1 XRP (~$' + (1 * price).toFixed(2) + ')');
      qty = 1;
    }

    console.log(`[FORCE-LIVE] 🎯 QTY calculada: ${qty} XRP (valor ~$${(qty * price).toFixed(2)})`);
    console.log('');

    // 4. FORZAR ORDEN DE MERCADO REAL
    console.log('[FORCE-LIVE] 🚀 Paso 4: ENVIANDO ORDEN REAL DE MERCADO (MARKET BUY)');
    console.log('[FORCE-LIVE] Símbolo: XRPUSDT');
    console.log('[FORCE-LIVE] Lado: BUY');
    console.log('[FORCE-LIVE] Tipo: MARKET');
    console.log('[FORCE-LIVE] QTY: ' + qty);
    console.log('');

    const order = await exchange.createOrder('XRPUSDT', 'MARKET', 'BUY', qty);

    console.log('[FORCE-LIVE] ✅ ✅ ✅ ORDEN EJECUTADA EXITOSAMENTE');
    console.log('[FORCE-LIVE] Order ID:', order.id);
    console.log('[FORCE-LIVE] Status:', order.status);
    console.log('[FORCE-LIVE] Filled:', order.filled);
    console.log('[FORCE-LIVE] Average Price:', order.average);
    console.log('');
    console.log('[FORCE-LIVE] 📋 RESPUESTA COMPLETA DE BYBIT:');
    console.log(JSON.stringify(order, null, 2));

  } catch (error) {
    console.error('');
    console.error('[FORCE-LIVE] ❌ ❌ ❌ ERROR CRÍTICO EN LA EJECUCIÓN');
    console.error('[FORCE-LIVE] Error Name:', error.name);
    console.error('[FORCE-LIVE] Error Message:', error.message);
    console.error('[FORCE-LIVE] Error Code:', error.code || 'N/A');
    console.error('');
    
    if (error.response) {
      console.error('[FORCE-LIVE] 📋 RESPUESTA CRUDA DE BYBIT:');
      console.error(JSON.stringify(error.response, null, 2));
    }
    
    if (error.request) {
      console.error('[FORCE-LIVE] 📡 Request que falló:', error.request);
    }
    
    console.error('');
    console.error('[FORCE-LIVE] 🔍 Stack trace:');
    console.error(error.stack);
    
    process.exit(1);
  }
}

forceLiveTrade();
