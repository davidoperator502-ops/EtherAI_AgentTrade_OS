import ccxt from 'ccxt';
import { config } from 'dotenv';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
config({ path: join(__dirname, '../.env') });

const exchange = new ccxt.bybit({
  apiKey: process.env.BYBIT_API_KEY,
  secret: process.env.BYBIT_API_SECRET,
  enableRateLimit: true,
  options: { defaultType: 'spot' }
});

const SYMBOL = 'DOGE/USDT';
const TARGET_NOTIONAL = 5;

async function fetchOrderDetails(orderId, symbol, side) {
  await new Promise(r => setTimeout(r, 3000));
  try {
    const closed = await exchange.fetchClosedOrders(symbol, undefined, 50);
    const found = closed.find(o => o.id === orderId);
    if (found) return found;
    const open = await exchange.fetchOpenOrders(symbol);
    return open.find(o => o.id === orderId) || null;
  } catch (e) {
    return null;
  }
}

async function runTest() {
  console.log('🚀 ETHERAI AGENTTRADE OS - PRUEBA DE FUEGO REAL CONTROLADO');
  
  let initLatency;
  try {
    const start = Date.now();
    const balance = await exchange.fetchBalance();
    initLatency = Date.now() - start;
    console.log(`✅ Conexión exitosa | Latencia: ${initLatency}ms`);
    console.log(`Balance USDT libre: ${balance.USDT?.free?.toFixed(2) || '0.00'}`);
  } catch (e) {
    console.error('❌ Error fase 1 (INIT):', e.message);
    process.exit(1);
  }

  let buyOrder, buyDetails;
  try {
    const ticker = await exchange.fetchTicker(SYMBOL);
    const amount = exchange.amountToPrecision(SYMBOL, TARGET_NOTIONAL / ticker.last);
    
    console.log(`\n📈 Ejecutando MARKET BUY: ${amount} DOGE`);
    const buyStart = Date.now();
    buyOrder = await exchange.createMarketBuyOrder(SYMBOL, amount);
    const buyLatency = Date.now() - buyStart;
    
    console.log(`✅ Orden BUY enviada | ID: ${buyOrder.id} | Latencia: ${buyLatency}ms`);
    
    buyDetails = await fetchOrderDetails(buyOrder.id, SYMBOL, 'buy');
    if (buyDetails) {
      console.log(`Compra ejecutada: ${buyDetails.filled} DOGE @ ${buyDetails.average?.toFixed(6)} USDT`);
    }
  } catch (e) {
    console.error('❌ Error fase 2 (BUY):', e.message);
    if (e.response) console.error('Respuesta Bybit:', e.response.text);
    process.exit(1);
  }

  console.log('\n⏳ Esperando 10000ms para liquidación...');
  await new Promise(resolve => setTimeout(resolve, 10000));

  let dogeBalance;
  try {
    const bal = await exchange.fetchBalance();
    dogeBalance = bal.DOGE?.free || 0;
    console.log(`Balance DOGE disponible: ${dogeBalance}`);
  } catch (e) {
    dogeBalance = parseFloat(buyDetails?.filled || buyOrder.amount || 46);
  }

  let sellOrder, sellDetails;
  try {
    const sellAmount = exchange.amountToPrecision(SYMBOL, Math.min(dogeBalance, parseFloat(buyDetails?.filled || 46)));
    
    console.log(`\n📉 Ejecutando MARKET SELL: ${sellAmount} DOGE`);
    const sellStart = Date.now();
    sellOrder = await exchange.createMarketSellOrder(SYMBOL, sellAmount);
    const sellLatency = Date.now() - sellStart;
    
    console.log(`✅ Orden SELL enviada | ID: ${sellOrder.id} | Latencia: ${sellLatency}ms`);
    
    sellDetails = await fetchOrderDetails(sellOrder.id, SYMBOL, 'sell');
    if (sellDetails) {
      console.log(`Venta ejecutada: ${sellDetails.filled} DOGE @ ${sellDetails.average?.toFixed(6)} USDT`);
    }
  } catch (e) {
    console.error('❌ Error fase 4 (SELL):', e.message);
    if (e.response) console.error('Respuesta Bybit:', e.response.text);
    console.error('⚠️ ALERTA: Posición abierta, revisa manualmente!');
    process.exit(1);
  }

  const buyAvg = buyDetails?.average || (buyDetails?.cost / buyDetails?.filled);
  const sellAvg = sellDetails?.average || (sellDetails?.cost / sellDetails?.filled);
  const filled = Math.min(buyDetails?.filled || 0, sellDetails?.filled || 0);
  const grossPnl = filled > 0 ? (sellAvg - buyAvg) * filled : 0;
  const buyFee = buyDetails?.fee?.cost || (buyDetails?.cost * 0.001 || 0);
  const sellFee = sellDetails?.fee?.cost || (sellDetails?.cost * 0.001 || 0);
  const fees = buyFee + sellFee;
  const netPnl = grossPnl - fees;

  console.log('\n📊 REPORTE FINAL:');
  console.log(`Par: ${SYMBOL}`);
  console.log(`Cantidad: ${filled?.toFixed(2)} DOGE`);
  console.log(`Precio Compra: ${buyAvg?.toFixed(6)} USDT`);
  console.log(`Precio Venta: ${sellAvg?.toFixed(6)} USDT`);
  console.log(`PnL Bruto: ${grossPnl?.toFixed(4)} USDT`);
  console.log(`Comisiones: ${fees?.toFixed(4)} USDT`);
  console.log(`PnL Neto: ${netPnl?.toFixed(4)} USDT`);
  console.log('\n✅ PRUEBA COMPLETADA CON ÉXITO');
  process.exit(0);
}

runTest();
