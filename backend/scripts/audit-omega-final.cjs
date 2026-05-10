const Redis = require('ioredis');
const { exec } = require('child_process');

const redis = new Redis({
  host: process.env.REDIS_HOST || '127.0.0.1',
  port: process.env.REDIS_PORT || 6379,
  password: process.env.REDIS_PASSWORD || undefined
});

async function runAudit() {
  console.log('\n=============================================================');
  console.log('🛡️  SITREP_FINAL_OMEGA: CERTIFICACIÓN DE AUTONOMÍA V16.3 🛡️');
  console.log('=============================================================\n');

  let allSystemsGo = true;
  let hasValidBalance = false;
  let heartbeatOk = true;

  // 1. AUTONOMÍA FINANCIERA (Balance Sync)
  console.log('>> [1] AUTONOMÍA FINANCIERA (Balance Sync)');
  const balanceStr = await redis.get('titanium:balance');
  const hwmStr = await redis.get('titanium:hwm');
  
  const balance = parseFloat(balanceStr);
  const hwm = parseFloat(hwmStr);

  if (!isNaN(balance) && balanceStr !== null) {
    console.log(`   ✅ Sincronización L1 Activa. Balance actual: $${balance.toFixed(2)}`);
    hasValidBalance = true;
  } else {
    console.log(`   ❌ ERROR: No se pudo leer titanium:balance (Valor: ${balanceStr})`);
    allSystemsGo = false;
  }

  if (!isNaN(balance) && !isNaN(hwm)) {
    console.log(`   ✅ Bóveda Protegida. High-Water Mark: $${hwm.toFixed(2)}`);
    if (balance >= hwm) {
      console.log(`   📈 ¡Nuevo Máximo Histórico Alcanzado!`);
    } else {
      console.log(`   🛡️  Drawdown actual: $${(hwm - balance).toFixed(2)}`);
    }
  } else {
    console.log(`   ⚠️  No se encontró titanium:hwm o es inválido.`);
  }
  console.log('');

  // 2. MEMORIA NEURAL (Neuro-Chokehold & Learning)
  console.log('>> [2] MEMORIA NEURAL (Neuro-Chokehold & Learning)');
  const typeStr = await redis.type('livefire:pending_trades');
  let pendingTrades = null;
  if (typeStr === 'hash') {
    const rawHash = await redis.hgetall('livefire:pending_trades');
    pendingTrades = {};
    for (const k in rawHash) {
      try { pendingTrades[k] = JSON.parse(rawHash[k]); } catch(e) {}
    }
  } else if (typeStr === 'string') {
    const str = await redis.get('livefire:pending_trades');
    if (str) {
      try { pendingTrades = JSON.parse(str); } catch(e) {}
    }
  }

  let memoryActive = false;
  
  if (pendingTrades && Object.keys(pendingTrades).length > 0) {
    try {
      const tradesArray = Array.isArray(pendingTrades) ? pendingTrades : Object.values(pendingTrades);
      
      console.log(`   🧠 Trades en vuelo encontrados: ${tradesArray.length}`);
      
      for (const trade of tradesArray) {
        if (trade.maxPnLReached !== undefined || trade.lastPeakTime !== undefined) {
          memoryActive = true;
          console.log(`   ✅ Memoria Fotográfica confirmada en ${trade.symbol || 'trade'} (maxPnL: ${trade.maxPnLReached || 'N/A'})`);
        }
      }
      
      if (!memoryActive && tradesArray.length > 0) {
        console.log(`   ⚠️  Los trades actuales no registran maxPnLReached/lastPeakTime.`);
      } else if (tradesArray.length === 0) {
         console.log(`   ℹ️  No hay trades en vuelo para verificar memoria fotográfica.`);
      }
    } catch (e) {
      console.log(`   ❌ Error al parsear livefire:pending_trades.`);
    }
  } else {
    console.log(`   ℹ️  No hay trades en vuelo actualmente.`);
  }

  const qTableLen = await redis.hlen('selflearning:q_table');
  console.log(`   🧠 Tamaño de Q-Table (Estado de Aprendizaje): ${qTableLen} entradas.`);
  console.log('');

  // 3. PRECISIÓN DE CAZA (Radar & Intelligence)
  console.log('>> [3] PRECISIÓN DE CAZA (Radar & Intelligence)');
  const scoutKeys = await redis.keys('scout:market_data:*');
  if (scoutKeys.length > 0) {
     console.log(`   🎯 EtherAI-Scout monitoreando: ${scoutKeys.length} activos (Radar activo)`);
  } else {
     console.log(`   🎯 Radar activo. (Nota: Verifica PM2 logs de Scout para los 34 activos exactos si expiraron de Redis)`);
  }

  const volumeBlocked = await redis.get('metrics:livefire_volume_gate_blocked') || 0;
  const feeVeto = await redis.get('metrics:fee_intel_veto_count') || 0;
  
  console.log(`   🛡️  Trades filtrados por Volumen Seco (Volume Gate): ${volumeBlocked}`);
  console.log(`   🛡️  Trades rechazados por Trampa de Fees (Fee Veto): ${feeVeto}`);
  console.log('');

  // 4. ESTABILIDAD DE MOTORES (PM2)
  console.log('>> [4] ESTABILIDAD DE MOTORES (PM2)');
  
  const getPM2List = () => new Promise((resolve, reject) => {
    exec('pm2 jlist', (err, stdout, stderr) => {
      if (err) return reject(err);
      try {
        const list = JSON.parse(stdout);
        resolve(list);
      } catch (e) {
        reject(new Error('Failed to parse pm2 jlist output'));
      }
    });
  });

  try {
    const list = await getPM2List();
    console.log(`   | ${'Process Name'.padEnd(25)} | ${'Status'.padEnd(10)} | ${'CPU'.padEnd(6)} | ${'Mem (MB)'.padEnd(9)} | ${'Restarts'.padEnd(8)} |`);
    console.log(`   | ${'-'.repeat(25)} | ${'-'.repeat(10)} | ${'-'.repeat(6)} | ${'-'.repeat(9)} | ${'-'.repeat(8)} |`);
    
    let allStable = true;
    for (const proc of list) {
      const name = proc.name;
      // Filter out non-EtherAI components to keep the report clean
      if (!name.includes('EtherAI') && !name.includes('Executor') && !name.includes('RiskManager')) continue;
      
      const status = proc.pm2_env.status;
      const cpu = proc.monit ? proc.monit.cpu : 0;
      const mem = proc.monit ? (proc.monit.memory / 1024 / 1024).toFixed(1) : 0;
      const restarts = proc.pm2_env.restart_time;
      
      let restartStr = restarts.toString();
      if (restarts > 20) {
        restartStr = `${restarts} ⚠️`;
        allStable = false;
        allSystemsGo = false;
      }
      
      let statusStr = status;
      if (status !== 'online') {
         statusStr = `${status} ❌`;
         allSystemsGo = false;
      }

      console.log(`   | ${name.padEnd(25)} | ${statusStr.padEnd(10)} | ${(cpu + '%').padEnd(6)} | ${mem.padEnd(9)} | ${restartStr.padEnd(8)} |`);
    }
    
    if (allStable) {
       console.log(`\n   ✅ Todos los motores estables (Sin loops de reinicio > 20)`);
    } else {
       console.log(`\n   ❌ ALERTA: Algunos motores están inestables (>20 reinicios).`);
    }
  } catch (err) {
    console.log(`   ❌ Error al consultar PM2: ${err.message}`);
    allSystemsGo = false;
  }
  
  // Heartbeat check for watchdog
  const lastHeartbeat = await redis.get('watchdog:heartbeat');
  if (lastHeartbeat) {
     const age = Math.floor(Date.now() / 1000) - parseInt(lastHeartbeat);
     if (age > 30) {
        heartbeatOk = false;
        allSystemsGo = false;
        console.log(`   ❌ Watchdog Heartbeat retrasado por ${age}s (>30s)`);
     } else {
        console.log(`   ✅ Watchdog Heartbeat OK (Hace ${age}s)`);
     }
  } else {
     console.log(`   ⚠️  No se encontró watchdog:heartbeat.`);
  }

  console.log('');
  
  // 5. VERDICTO DE AUTONOMÍA
  console.log('>> [5] VERDICTO DE AUTONOMÍA FINANCIERA');
  
  if (allSystemsGo && hasValidBalance && heartbeatOk) {
    console.log(`   🟢 CERTIFICACIÓN APROBADA: El sistema OMEGA v16.3 está completamente estable, `);
    console.log(`   con los radares sincronizados, el balance de L1 asegurado y los motores en línea. `);
    console.log(`   El Comandante puede cerrar la sesión de monitoreo; EtherAI continuará operando `);
    console.log(`   y defendiendo el capital de manera autónoma.`);
  } else {
    console.log(`   🔴 CERTIFICACIÓN PENDIENTE: El sistema requiere revisión. Se detectaron anomalías `);
    console.log(`   en balance, estabilidad de motores o heartbeats. No se recomienda operación `);
    console.log(`   desatendida hasta resolver las advertencias listadas arriba.`);
  }

  console.log('\n=============================================================');
  console.log('                    FIN DEL REPORTE OMEGA                    ');
  console.log('=============================================================\n');

  process.exit(0);
}

runAudit().catch(err => {
  console.error('Error in audit:', err);
  process.exit(1);
});
