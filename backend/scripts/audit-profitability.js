import Redis from 'ioredis';

async function runAudit() {
  const redis = new Redis({
    host: process.env.REDIS_HOST || '127.0.0.1',
    port: process.env.REDIS_PORT || 6379,
  });

  console.log("⚡ [TRUTH SERUM] INICIANDO AUDITORÍA DE RENTABILIDAD...");

  const trades = [];

  try {
    // 1. Intentar extraer del historial principal (scan de keys)
    let cursor = '0';
    const MODE_PREFIX = (process.env.EXECUTOR_MODE || 'LIVE').toLowerCase();
    const pattern = `journal:${MODE_PREFIX}:trade:*`;
    do {
      const [newCursor, keys] = await redis.scan(cursor, 'MATCH', pattern, 'COUNT', 100);
      cursor = newCursor;
      
      if (keys.length > 0) {
        const values = await redis.mget(...keys);
        for (const val of values) {
          if (val) {
            try {
              const trade = JSON.parse(val);
              if (trade.status && trade.status.toLowerCase() === 'closed') {
                trades.push(trade);
              }
            } catch(e) {
               // ignorar errores de parseo
            }
          }
        }
      }
    } while (cursor !== '0');

    // 2. Extraer del resolved_trades (fallback/complemento)
    const list = await redis.lrange(`journal:${MODE_PREFIX}:resolved_trades`, 0, -1);
    for (const val of list) {
        if (val) {
            try {
                const trade = JSON.parse(val);
                if (trade.status && trade.status.toLowerCase() === 'closed') {
                    trades.push(trade);
                }
            } catch(e) {}
        }
    }

  } catch (e) {
    console.error("❌ Error conectando a Redis:", e.message);
    process.exit(1);
  }

  // Deduplicar trades por ID
  const uniqueTrades = [];
  const seenIds = new Set();
  for (const t of trades) {
      if (!seenIds.has(t.id)) {
          seenIds.add(t.id);
          uniqueTrades.push(t);
      }
  }

  const finalTrades = uniqueTrades.sort((a, b) => new Date(a.openedAt) - new Date(b.openedAt));

  if (finalTrades.length === 0) {
    console.log("❌ No se encontraron trades resueltos para analizar.");
    process.exit(0);
  }

  let totalGrossPnl = 0;
  let totalBybitComm = 0;
  let totalHlComm = 0;

  for (const trade of finalTrades) {
    const entryPrice = parseFloat(trade.entryPrice || trade.price);
    const exitPrice = parseFloat(trade.exitPrice);
    const size = parseFloat(trade.size || trade.quantity);
    const side = (trade.side || trade.direction || '').toLowerCase();

    if (!entryPrice || !exitPrice || !size || !side) {
      continue;
    }

    // 3. Reconstrucción del PnL Bruto sin comisiones
    let grossPnl = 0;
    if (side === 'buy' || side === 'long') {
      grossPnl = (exitPrice - entryPrice) * size;
    } else if (side === 'sell' || side === 'short') {
      grossPnl = (entryPrice - exitPrice) * size;
    }

    // Volumen Nocional
    const notionalEntry = entryPrice * size;
    const notionalExit = exitPrice * size;
    const totalNotional = notionalEntry + notionalExit;

    // 4. Aplicar Bybit Tax (0.055% Taker)
    const bybitComm = totalNotional * 0.00055;
    
    // 5. Aplicar Hyperliquid Tax (0.035% Taker)
    const hlComm = totalNotional * 0.00035;

    totalGrossPnl += grossPnl;
    totalBybitComm += bybitComm;
    totalHlComm += hlComm;
  }

  const netBybit = totalGrossPnl - totalBybitComm;
  const netHl = totalGrossPnl - totalHlComm;
  const difference = netHl - netBybit;

  // 6. Imprimir tabla gloriosa
  console.log("\n==========================================================");
  console.log(" 🛑 OPERATION TRUTH-SERUM: AUDITORÍA DE RENTABILIDAD REAL");
  console.log("==========================================================");
  console.log(` 📋 Total de Trades Analizados : ${finalTrades.length}`);
  console.log(` 💰 PnL Bruto Total (Mercado)  : $${totalGrossPnl.toFixed(4)} USD`);
  console.log("----------------------------------------------------------");
  console.log(` 🔴 Comisiones Bybit (0.055%)  : $${totalBybitComm.toFixed(4)} USD`);
  console.log(` 🔵 Comisiones Hyperliquid     : $${totalHlComm.toFixed(4)} USD`);
  console.log("----------------------------------------------------------");
  console.log(` 📉 Net PnL (Simulación Bybit) : $${netBybit.toFixed(4)} USD`);
  console.log(` 📈 Net PnL (Real Hyperliquid) : $${netHl.toFixed(4)} USD`);
  console.log("==========================================================");
  console.log(` ⚡ DIFERENCIA NETA (AHORRO)    : +$${difference.toFixed(4)} USD`);
  console.log("==========================================================\n");

  if (difference > 0) {
      console.log(`💡 Veredicto: El salto a Hyperliquid ha salvado $${difference.toFixed(2)} dólares netos del sangrado de comisiones.`);
  } else {
      console.log(`💡 Veredicto: Hyperliquid no ha mostrado ventaja en este set de datos.`);
  }
  
  redis.disconnect();
}

runAudit();
