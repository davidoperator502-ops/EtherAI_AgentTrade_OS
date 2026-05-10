import Redis from 'ioredis';

const REDIS_HOST = process.env.REDIS_HOST || '127.0.0.1';
const REDIS_PORT = process.env.REDIS_PORT || 6379;

const redis = new Redis({
  host: REDIS_HOST,
  port: REDIS_PORT,
  lazyConnect: true
});

const MODE_PREFIX = (process.env.EXECUTOR_MODE || 'LIVE').toLowerCase();

const c = {
  reset: '\x1b[0m',
  bold: '\x1b[1m',
  dim: '\x1b[2m',
  green: '\x1b[32m',
  red: '\x1b[31m',
  yellow: '\x1b[33m',
  blue: '\x1b[34m',
  cyan: '\x1b[36m',
  magenta: '\x1b[35m',
  white: '\x1b[37m',
  bgBlue: '\x1b[44m',
};

async function main() {
  await redis.connect();
  
  console.log(`\n${c.bold}${c.bgBlue}${c.white} 🐺 ETHERAI CEO SITREP - COMMANDER BRIEFING 🐺 ${c.reset}\n`);

  try {
    const pipeline = redis.pipeline();
    pipeline.get('selflearning:confidence_threshold');
    pipeline.get('selflearning:win_rate');
    pipeline.get('hotscore:INDICES:SPX');
    pipeline.get('hotscore:INDICES:NDX');
    pipeline.get('hotscore:FOREX:EURUSD');
    pipeline.smembers(`executor:${MODE_PREFIX}:open_trades`);
    pipeline.lrange(`journal:${MODE_PREFIX}:resolved_trades`, 0, -1);
    
    const results = await pipeline.exec();
    
    const confThresh = parseFloat(results[0][1]) || 0.50;
    const winRate = parseFloat(results[1][1]) || 0.00;
    const spxScore = parseFloat(results[2][1]) || 50.0;
    const ndxScore = parseFloat(results[3][1]) || 50.0;
    const eurusdScore = parseFloat(results[4][1]) || 50.0;
    const openTradesRaw = results[5][1] || [];
    const resolvedTradesRaw = results[6][1] || [];

    const confThreshDisp = confThresh > 1 ? confThresh.toFixed(0) : (confThresh * 100).toFixed(0);
    const winRateDisp = winRate > 1 ? winRate.toFixed(1) : (winRate * 100).toFixed(1);

    // --- COGNITIVE STATE ---
    console.log(`${c.bold}${c.cyan}🧠 ESTADO COGNITIVO (EL CEREBRO)${c.reset}`);
    console.log(`  ➤ Confidence Threshold : ${c.yellow}${confThreshDisp}%${c.reset} ${c.dim}(Mínimo exigido a las señales)${c.reset}`);
    console.log(`  ➤ Win Rate Estimado    : ${winRate > 0.5 || winRate > 50 ? c.green : c.red}${winRateDisp}%${c.reset}\n`);

    // --- MACRO STATE ---
    console.log(`${c.bold}${c.magenta}🌍 ESTADO MACROECONÓMICO (EL VIENTO)${c.reset}`);
    
    // Calcular promedio TradFi
    let validScores = 0;
    let totalScore = 0;
    if (results[2][1]) { totalScore += spxScore; validScores++; }
    if (results[3][1]) { totalScore += ndxScore; validScores++; }
    if (results[4][1]) { totalScore += eurusdScore; validScores++; }
    
    const avgTradFi = validScores > 0 ? totalScore / validScores : 50;
    
    let windStr = `${c.yellow}NEUTRAL${c.reset}`;
    if (avgTradFi > 65) windStr = `${c.green}TAILWIND (Viento a Favor)${c.reset} -> Bonus a LONGs`;
    else if (avgTradFi < 35) windStr = `${c.red}HEADWIND (Viento en Contra)${c.reset} -> Penalización a LONGs`;
    
    console.log(`  ➤ SPX (S&P 500)        : ${spxScore > 50 ? c.green : c.red}${spxScore.toFixed(1)}${c.reset}`);
    console.log(`  ➤ NDX (Nasdaq)         : ${ndxScore > 50 ? c.green : c.red}${ndxScore.toFixed(1)}${c.reset}`);
    console.log(`  ➤ EUR/USD              : ${eurusdScore > 50 ? c.green : c.red}${eurusdScore.toFixed(1)}${c.reset}`);
    console.log(`  ➤ Viento Actual        : ${windStr}\n`);

    // --- FINANCIAL STATE ---
    console.log(`${c.bold}${c.green}💰 ESTADO FINANCIERO (LA BÓVEDA)${c.reset}`);
    
    let totalPnL = 0;
    let trades24h = 0;
    let pnl24h = 0;
    const now = Date.now();
    const oneDay = 24 * 60 * 60 * 1000;

    resolvedTradesRaw.forEach(tStr => {
      try {
        const t = JSON.parse(tStr);
        const pnl = parseFloat(t.pnl) || 0;
        totalPnL += pnl;
        
        let ts = t.timestamp || t.closeTime || t.time || 0;
        if (typeof ts === 'string') ts = new Date(ts).getTime();
        
        // Si no hay timestamp válido o ocurrió en las últimas 24h
        if (ts === 0 || now - ts < oneDay) {
          trades24h++;
          pnl24h += pnl;
        }
      } catch (e) {}
    });

    console.log(`  ➤ Trades Cerrados (24h) : ${c.white}${trades24h}${c.reset}`);
    console.log(`  ➤ Net PnL (24h)         : ${pnl24h >= 0 ? c.green : c.red}$${pnl24h.toFixed(2)}${c.reset}`);
    console.log(`  ➤ Net PnL (Total Hist.) : ${totalPnL >= 0 ? c.green : c.red}$${totalPnL.toFixed(2)}${c.reset}\n`);

    console.log(`${c.bold}${c.yellow}⚔️ POSICIONES ABIERTAS (HYPERLIQUID L1)${c.reset}`);
    if (openTradesRaw.length === 0) {
      console.log(`  ➤ ${c.dim}No hay posiciones abiertas en este momento. El francotirador espera pacientemente.${c.reset}`);
    } else {
      openTradesRaw.forEach(tStr => {
        try {
          const t = JSON.parse(tStr);
          const direction = t.direction || t.side || 'N/A';
          const dirColor = direction.toUpperCase() === 'BUY' || direction.toUpperCase() === 'LONG' ? c.green : c.red;
          const uPnl = t.unrealizedPnl !== undefined ? parseFloat(t.unrealizedPnl) : 0;
          const pnlColor = uPnl >= 0 ? c.green : c.red;
          
          console.log(`  ➤ ${dirColor}${direction.toUpperCase()}${c.reset} ${c.bold}${t.symbol}${c.reset} | PnL Flotante: ${pnlColor}$${uPnl.toFixed(2)}${c.reset}`);
        } catch (e) {}
      });
    }

    console.log(`\n${c.dim}==============================================================${c.reset}`);
    console.log(`${c.dim}Reporte generado el: ${new Date().toISOString()}${c.reset}`);

  } catch (err) {
    console.error(`\n${c.red}Error ejecutando SITREP: ${err.message}${c.reset}`);
  } finally {
    redis.quit();
  }
}

main();
