const Redis = require('ioredis');
const redis = new Redis({ host: '127.0.0.1', port: 6379 });

const PREDATOR_KEY = 'predator:v10:';

async function getDashboard() {
  const [capital, trades, wins, winrate, timestamp, paramsStr, topsStr] = await Promise.all([
    redis.get(PREDATOR_KEY + 'capital'),
    redis.get(PREDATOR_KEY + 'trades'),
    redis.get(PREDATOR_KEY + 'wins'),
    redis.get(PREDATOR_KEY + 'winrate'),
    redis.get(PREDATOR_KEY + 'timestamp'),
    redis.get(PREDATOR_KEY + 'params'),
    redis.get(PREDATOR_KEY + 'tops')
  ]);

  const capitalNum = parseFloat(capital || '1000');
  const tradesNum = parseInt(trades || '0');
  const winsNum = parseInt(wins || '0');
  const winRateNum = parseFloat(winrate || '0');
  const params = paramsStr ? JSON.parse(paramsStr) : { riskPerTrade: 0.025, leverageBoost: 1 };
  const tops = topsStr ? JSON.parse(topsStr) : [];

  const currentPrices = await redis.keys('current_price:*');
  const signals = await redis.keys('signal_entry:*');

  const now = Date.now();
  const lastUpdate = timestamp ? new Date(parseInt(timestamp)).toLocaleString() : 'N/A';
  const uptime = timestamp ? ((now - parseInt(timestamp)) / 1000 / 60).toFixed(1) : '0';

  console.clear();
  console.log('╔════════════════════════════════════════════════════════════════════════╗');
  console.log('║  🦅 PREDATOR V10.0 ULTRA-SUPER - DASHBOARD EN TIEMPO REAL           ║');
  console.log('║  📡 Actualizado: ' + lastUpdate + ' (' + uptime + ' min ago)                      ║');
  console.log('╚════════════════════════════════════════════════════════════════════════╝');

  console.log('\n┌──────────────────────────────────────────────────────────────────┐');
  console.log('│ 📊 MÉTRICAS PRINCIPALES                                    │');
  console.log('├──────────────────────────────────────────────────────────────────┤');
  console.log('│ 💰 CAPITAL:        $' + capitalNum.toLocaleString().padStart(15) + '                      │');
  console.log('│ 📈 RENDIMIENTO:    +' + ((capitalNum / 1000 - 1) * 100).toFixed(1).padStart(14) + '%                    │');
  console.log('│ 🎯 TRADES:        ' + tradesNum.toString().padStart(15) + '                              │');
  console.log('│ ✅ VICTORIAS:     ' + winsNum.toString().padStart(15) + ' (' + winRateNum.toFixed(1) + '%)               │');
  console.log('│ ❌ DERROTAS:      ' + (tradesNum - winsNum).toString().padStart(15) + '                              │');
  console.log('│ 📊 WIN RATE:      ' + winRateNum.toFixed(1).padStart(15) + '%                      │');
  console.log('└──────────────────────────────────────────────────────────────────┘');

  console.log('\n┌──────────────────────────────────────────────────────────────────┐');
  console.log('│ 🛡️ PARÁMETROS DE RIESGO                                      │');
  console.log('├────────────────────��─────────────────────────────────────────────┤');
  console.log('│ ⚡ RIESGO/TRADE:   ' + (params.riskPerTrade * 100).toFixed(2).padStart(12) + '%                       │');
  console.log('│ 🔺 LEVERAGE:      ' + (10 * params.leverageBoost).toFixed(1).padStart(13) + 'x                        │');
  console.log('│ 🎯 TARGET WR:     72.0%                                           │');
  console.log('│ ⚠️ MIN WR:        55.0%                                           │');
  console.log('└──────────────────────────────────────────────────────────────────┘');

  console.log('\n┌──────────────────────────────────────────────────────────────────┐');
  console.log('│ 🔔 ESTADO DEL SISTEMA                                        │');
  console.log('├──────────────────────────────────────────────────────────────────┤');
  console.log('│ 📡 PRECIOS:       ' + currentPrices.length.toString().padStart(15) + '                             │');
  console.log('│ 📝 SEÑALES:       ' + signals.length.toString().padStart(15) + '                             │');
  console.log('│ 🟢 STATUS:        ONLINE                                          │');
  console.log('└──────────────────────────────────────────────────────────────────┘');

  console.log('\n┌──────────────────────────────────────────────────────────────────┐');
  console.log('│ 📈 TOP 10 ACTIVOS RENTABLES                                 │');
  console.log('├──────────────────────────────────────────────────────────────────┤');
  console.log('│ #   │ SÍMBOLO       │ WIN RATE │ P&L                        │');
  console.log('├─────┼──────────────┼──────────┼───────────────────────────┤');
  
  for (let i = 0; i < Math.min(tops.length, 10); i++) {
    const [symbol, data] = tops[i];
    const wr = data.trades > 0 ? (data.wins / data.trades * 100).toFixed(0) : 0;
    console.log('│ ' + (i + 1).toString().padStart(2) + ' │ ' + symbol.padEnd(11) + ' │ ' + wr.padStart(7) + '% │ $' + data.pnl.toFixed(0).padStart(12) + ' │');
  }
  console.log('└──────────────────────────────────────────────────────────────────┘');

  console.log('\n👆 Presiona Ctrl+C para salir\n');
}

async function startDashboard() {
  console.log('🎯 Iniciando Dashboard en tiempo real...\n');
  
  await getDashboard();
  
  setInterval(async () => {
    await getDashboard();
  }, 5000);
}

startDashboard().catch(console.error);