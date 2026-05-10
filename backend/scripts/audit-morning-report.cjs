#!/usr/bin/env node

/**
 * ═══════════════════════════════════════════════════════════════════════════
 * ETHERAGENT v16.4.0 - OPERATION MORNING GLORY (FORENSIC AUDIT)
 * 
 * ROL: Chief Quant Architect & Forensics Analyst.
 * PROPÓSITO: Auditoría táctica matutina del sistema de Alta Frecuencia.
 * ═══════════════════════════════════════════════════════════════════════════
 */

const Redis = require('ioredis');
const { execSync } = require('child_process');
const Table = require('cli-table3');

const colors = {
  reset: '\x1b[0m',
  bright: '\x1b[1m',
  dim: '\x1b[2m',
  red: '\x1b[31m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  blue: '\x1b[34m',
  magenta: '\x1b[35m',
  cyan: '\x1b[36m',
  white: '\x1b[37m',
  bgRed: '\x1b[41m',
  bgGreen: '\x1b[42m',
};

const redis = new Redis({
  host: process.env.REDIS_HOST || '127.0.0.1',
  port: process.env.REDIS_PORT || 6379,
});

function banner(title) {
  const line = '═'.repeat(70);
  console.log(`\n${colors.cyan}${line}`);
  console.log(`  ${colors.bright}${title}${colors.reset}`);
  console.log(`${colors.cyan}${line}${colors.reset}\n`);
}

async function getPillar1_Casquillos() {
  banner('🔫 PILLAR I: CASQUILLOS PERCUTIDOS (HISTORIAL DE DISPAROS)');
  try {
    const counter = await redis.get('livefire:counter') || 0;
    
    // FIX: stats is a HASH
    const statsHash = await redis.hgetall('livefire:stats');
    let stats = { 
      wins: parseInt(statsHash.wins || 0), 
      losses: parseInt(statsHash.losses || 0), 
      totalPnl: parseFloat(statsHash.totalPnl || 0) 
    };

    const history = await redis.lrange('livefire:history', 0, 4);
    
    const table = new Table({
      head: ['Asset', 'Side', 'PnL %', 'Exit Reason', 'Time'],
      style: { head: ['cyan'] }
    });

    history.forEach(item => {
      try {
        const t = JSON.parse(item);
        const pnlValue = parseFloat(t.pnl || 0);
        const pnlColor = pnlValue >= 0 ? colors.green : colors.red;
        table.push([
          t.symbol || 'N/A',
          t.side || 'N/A',
          `${pnlColor}${pnlValue.toFixed(2)}%${colors.reset}`,
          t.exitReason || 'N/A',
          t.timestamp ? new Date(t.timestamp).toLocaleTimeString() : 'N/A'
        ]);
      } catch (e) {
        table.push(['Error parsing trade', '-', '-', '-', '-']);
      }
    });

    console.log(`📊 ${colors.bright}Total Operaciones Noche:${colors.reset} ${counter}`);
    console.log(`💰 ${colors.bright}PnL Acumulado:${colors.reset} ${stats.totalPnl >= 0 ? colors.green : colors.red}${stats.totalPnl.toFixed(4)}${colors.reset}`);
    console.log(`🏆 ${colors.bright}Win/Loss:${colors.reset} ${colors.green}${stats.wins}${colors.reset}/${colors.red}${stats.losses}${colors.reset}\n`);
    console.log(table.toString());

  } catch (error) {
    console.log(`${colors.red}❌ Error en Pillar I: ${error.message}${colors.reset}`);
  }
}

async function getPillar2_CombateEnVivo() {
  banner('⚔️ PILLAR II: COMBATE EN VIVO (POSICIONES ACTUALES)');
  try {
    const pending = await redis.lrange('livefire:pending_trades', 0, -1);
    
    if (pending.length === 0) {
      console.log(`${colors.yellow}⚠️ Sin posiciones abiertas en este momento.${colors.reset}`);
      return;
    }

    const table = new Table({
      head: ['Asset', 'Entry', 'Current', 'PnL Live', 'Max PnL', 'Chokehold'],
      style: { head: ['magenta'] }
    });

    for (const item of pending) {
      try {
        const t = JSON.parse(item);
        const currentPrice = await redis.get(`current_price:${t.symbol.replace('/', '')}`) || t.entryPrice;
        const livePnL = ((currentPrice - t.entryPrice) / t.entryPrice) * (t.side === 'LONG' ? 100 : -100);
        
        const pnlColor = livePnL >= 0 ? colors.green : colors.red;
        const maxPnl = t.maxPnLReached || 0;

        table.push([
          t.symbol,
          t.entryPrice.toFixed(4),
          parseFloat(currentPrice).toFixed(4),
          `${pnlColor}${livePnL.toFixed(2)}%${colors.reset}`,
          `${colors.cyan}${maxPnl.toFixed(2)}%${colors.reset}`,
          t.chokeholdActive ? `${colors.green}ON${colors.reset}` : 'OFF'
        ]);
      } catch (e) {
        table.push(['Parse Error', '-', '-', '-', '-', '-']);
      }
    }

    console.log(table.toString());
  } catch (error) {
    console.log(`${colors.red}❌ Error en Pillar II: ${error.message}${colors.reset}`);
  }
}

function getPillar3_Defensa() {
  banner('🛡️ PILLAR III: CASI-DISPAROS Y DEFENSA (NEAR MISSES)');
  try {
    const apps = ['EtherAI-SmartLiveFire', 'EtherAI-Analyst'];
    let rejectedCount = 0;
    let blockedCount = 0;
    let feeTrapCount = 0;
    let dryVolumeCount = 0;

    const keywords = [
      { key: 'RECHAZADO', count: () => rejectedCount++ },
      { key: 'blocked', count: () => blockedCount++ },
      { key: 'Fee check', count: () => feeTrapCount++ },
      { key: 'VOLUMEN SECO', count: () => dryVolumeCount++ }
    ];

    apps.forEach(app => {
      try {
        const logs = execSync(`pm2 logs ${app} --lines 200 --nostream`).toString();
        keywords.forEach(kw => {
          const matches = logs.match(new RegExp(kw.key, 'gi'));
          if (matches) {
            for(let i=0; i<matches.length; i++) kw.count();
          }
        });
      } catch (e) {
        // console.log(`${colors.yellow}⚠️ No se pudieron leer logs de ${app}${colors.reset}`);
      }
    });

    const table = new Table({
      head: ['Evento de Defensa', 'Impacto Bloqueado', 'Estado'],
      style: { head: ['yellow'] }
    });

    table.push(
      ['Ataques de Liquidez (Rechazados)', rejectedCount, rejectedCount > 10 ? '🔥 ALTO' : '🟢 NORMAL'],
      ['Filtro de Escudos (Blocked)', blockedCount, '🛡️ PROTEGIDO'],
      ['Trampa de Comisiones (Fee Trap)', feeTrapCount, '💸 AHORRADO'],
      ['Volumen Fantasma (Seco)', dryVolumeCount, '👻 EVADIDO']
    );

    console.log(table.toString());
    console.log(`\n${colors.bright}Total balas detenidas por el escudo:${colors.reset} ${colors.cyan}${rejectedCount + blockedCount + feeTrapCount + dryVolumeCount}${colors.reset}\n`);

  } catch (error) {
    console.log(`${colors.red}❌ Error en Pillar III: ${error.message}${colors.reset}`);
  }
}

function getPillar4_Salud() {
  banner('🔌 PILLAR IV: SALUD DEL MOTOR (STABILITY AUDIT)');
  try {
    const jlistRaw = execSync('pm2 jlist').toString();
    const list = JSON.parse(jlistRaw);
    
    const targets = ['EtherAI-SmartLiveFire', 'EtherAI-RiskManager', 'EtherAI-Executor-LIVE'];
    
    const table = new Table({
      head: ['Proceso', 'Status', 'RAM', 'Restarts', 'Uptime'],
      style: { head: ['blue'] }
    });

    targets.forEach(name => {
      const proc = list.find(p => p.name === name);
      if (proc) {
        const statusColor = proc.pm2_env.status === 'online' ? colors.green : colors.red;
        const ram = (proc.monit.memory / 1024 / 1024).toFixed(1) + ' MB';
        const restarts = proc.pm2_env.restart_time;
        const uptime = Math.floor((Date.now() - proc.pm2_env.pm_uptime) / 3600000) + 'h';

        table.push([
          name,
          `${statusColor}${proc.pm2_env.status.toUpperCase()}${colors.reset}`,
          ram,
          restarts > 0 ? `${colors.yellow}${restarts}${colors.reset}` : '0',
          uptime
        ]);
      } else {
        table.push([name, `${colors.red}OFFLINE${colors.reset}`, '-', '-', '-']);
      }
    });

    console.log(table.toString());
  } catch (error) {
    console.log(`${colors.red}❌ Error en Pillar IV: ${error.message}${colors.reset}`);
  }
}

async function main() {
  console.clear();
  await getPillar1_Casquillos();
  await getPillar2_CombateEnVivo();
  getPillar3_Defensa();
  getPillar4_Salud();
  
  console.log(`\n${colors.cyan}${'═'.repeat(70)}${colors.reset}`);
  console.log(`${colors.bright}  REPORTE FINALIZADO. BUENA CAZA, COMANDANTE.${colors.reset}`);
  console.log(`${colors.cyan}${'═'.repeat(70)}${colors.reset}\n`);
  
  redis.disconnect();
}

main();
