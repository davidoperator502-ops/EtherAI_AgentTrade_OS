const Redis = require('ioredis');
const redis = new Redis({ host: '127.0.0.1', port: 6379 });

const CONFIG = {
  alertThresholds: {
    profit: 5,
    loss: -5,
    winStreak: 5,
    lossStreak: 3
  },
  checkInterval: 60000
};

const ALERTS_KEY = 'predator:alerts:';

class AlertSystem {
  constructor() {
    this.alerts = [];
    this.lastWinStreak = 0;
    this.lastLossStreak = 0;
  }

  async checkAlerts(stats) {
    const alerts = [];
    const now = new Date().toLocaleTimeString();
    
    if (stats.profitPercent >= CONFIG.alertThresholds.profit) {
      alerts.push({
        type: 'PROFIT',
        level: 'success',
        message: '🎉 Meta de ganancia alcanzada: +' + stats.profitPercent.toFixed(1) + '%',
        timestamp: now
      });
    }
    
    if (stats.profitPercent <= CONFIG.alertThresholds.loss) {
      alerts.push({
        type: 'LOSS',
        level: 'warning',
        message: '⚠️ Alerta de pérdida: ' + stats.profitPercent.toFixed(1) + '%',
        timestamp: now
      });
    }
    
    if (stats.winStreak >= CONFIG.alertThresholds.winStreak && stats.winStreak > this.lastWinStreak) {
      alerts.push({
        type: 'WIN_STREAK',
        level: 'success',
        message: '🔥 Racha ganadora: ' + stats.winStreak + ' trades seguidos',
        timestamp: now
      });
      this.lastWinStreak = stats.winStreak;
    }
    
    if (stats.lossStreak >= CONFIG.alertThresholds.lossStreak && stats.lossStreak > this.lastLossStreak) {
      alerts.push({
        type: 'LOSS_STREAK',
        level: 'error',
        message: '🛑 Racha perdedora: ' + stats.lossStreak + ' trades seguidos',
        timestamp: now
      });
      this.lastLossStreak = stats.lossStreak;
    }
    
    if (alerts.length > 0) {
      this.alerts.push(...alerts);
      
      for (const alert of alerts) {
        await this.sendAlert(alert);
      }
      
      await this.saveAlerts();
    }
    
    return alerts;
  }

  async sendAlert(alert) {
    console.log('\n' + '='.repeat(50));
    console.log('🔔 ALERTA ' + alert.type + ' - ' + alert.timestamp);
    console.log('   ' + alert.message);
    console.log('='.repeat(50));
    
    await redis.lpush(ALERTS_KEY + 'history', JSON.stringify(alert));
    await redis.ltrim(ALERTS_KEY + 'history', 0, 99);
  }

  async getAlertHistory() {
    const history = await redis.lrange(ALERTS_KEY + 'history', 0, 9);
    return history.map(h => JSON.parse(h));
  }

  async saveAlerts() {
    await redis.set(ALERTS_KEY + 'lastCheck', Date.now().toString());
  }
}

async function startAlertSystem() {
  console.log('🔔 PREDATOR V10.0 - SISTEMA DE ALERTAS');
  console.log('============================================================\n');
  console.log('📊 Umbrales:');
  console.log('   Ganancia: >' + CONFIG.alertThresholds.profit + '%');
  console.log('   Pérdida: <' + CONFIG.alertThresholds.loss + '%');
  console.log('   Racha ganadora: ' + CONFIG.alertThresholds.winStreak);
  console.log('   Racha perdedora: ' + CONFIG.alertThresholds.lossStreak);
  console.log('\n🚀 Monitoreando cada ' + (CONFIG.checkInterval / 1000) + 's...\n');
  
  const alertSystem = new AlertSystem();
  let checkCount = 0;
  
  const check = async () => {
    checkCount++;
    
    const capitalKey = 'predator:v10:capital';
    const tradesKey = 'predator:v10:trades';
    const winsKey = 'predator:v10:wins';
    
    const capital = parseFloat(await redis.get(capitalKey) || '1000');
    const trades = parseInt(await redis.get(tradesKey) || '0');
    const wins = parseInt(await redis.get(winsKey) || '0');
    
    const profitPercent = ((capital - 1000) / 1000) * 100;
    
    let winStreak = 0;
    let lossStreak = 0;
    
    const recentHistory = await redis.lrange('predator:v10:history', 0, 9);
    for (const entry of recentHistory) {
      const trade = JSON.parse(entry);
      if (trade.hitTarget) winStreak++;
      else lossStreak++;
    }
    
    const stats = { profitPercent, trades, wins, winStreak, lossStreak };
    
    await alertSystem.checkAlerts(stats);
    
    if (checkCount % 5 === 0) {
      console.log('📡 Check #' + checkCount + ': Capital $' + capital.toFixed(0) + ' | ' + trades + ' trades | +' + profitPercent.toFixed(0) + '%');
    }
  };
  
  setInterval(check, CONFIG.checkInterval);
  
  await check();
  
  process.on('SIGINT', async () => {
    console.log('\n🛑 Deteniendo sistema de alertas...');
    process.exit(0);
  });
}

startAlertSystem().catch(console.error);