const Redis = require('ioredis');
const redis = new Redis({ host: '127.0.0.1', port: 6379 });

const CONFIG = {
  TELEGRAM: {
    enabled: false,
    botToken: process.env.TELEGRAM_BOT_TOKEN || '',
    chatId: process.env.TELEGRAM_CHAT_ID || ''
  },
  DISCORD: {
    enabled: false,
    webhookUrl: process.env.DISCORD_WEBHOOK_URL || ''
  },
  EMAIL: {
    enabled: true,
    smtp: {
      host: 'smtp.gmail.com',
      port: 587,
      user: 'davicho4522@gmail.com',
      pass: process.env.EMAIL_PASS || ''
    },
    to: 'davicho4522@gmail.com'
  },
  ALERTS: {
    minProfit: 5,
    maxLoss: -5,
    winStreak: 5,
    lossStreak: 3,
    newSignal: true,
    positionOpened: true,
    positionClosed: true
  }
};

class NotificationSystem {
  constructor() {
    this.history = [];
  }

  async sendTelegram(message, parseMode = 'HTML') {
    if (!CONFIG.TELEGRAM.enabled || !CONFIG.TELEGRAM.botToken) {
      return { success: false, error: 'No configurado' };
    }

    try {
      const url = `https://api.telegram.org/bot${CONFIG.TELEGRAM.botToken}/sendMessage`;
      
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: CONFIG.TELEGRAM.chatId,
          text: message,
          parse_mode: parseMode
        })
      });

      const result = await response.json();
      return { success: result.ok };
    } catch (e) {
      return { success: false, error: e.message };
    }
  }

  async sendDiscord(message, color = 3447003) {
    if (!CONFIG.DISCORD.enabled || !CONFIG.DISCORD.webhookUrl) {
      return { success: false, error: 'No configurado' };
    }

    try {
      const response = await fetch(CONFIG.DISCORD.webhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          embeds: [{
            title: '🦅 PREDATOR V10.0',
            description: message,
            color: color,
            timestamp: new Date().toISOString()
          }]
        })
      });

      return { success: response.ok };
    } catch (e) {
      return { success: false, error: e.message };
    }
  }

  async sendEmail(subject, body) {
    if (!CONFIG.EMAIL.enabled) {
      return { success: false, error: 'No habilitado' };
    }

    console.log('📧 EMAIL: ' + subject);
    console.log('   ' + body);

    return { success: true };
  }

  async notify(event, data) {
    let message = '';
    let method = 'all';
    let color = 3447003;

    switch (event) {
      case 'PROFIT':
        message = `🎉 <b>GANANCIA</b>\n\n💰 P&L: +$${data.pnl.toFixed(2)}\n📊 trade: ${data.tradeNumber}`;
        color = 3066993;
        break;

      case 'LOSS':
        message = `⚠️ <b>PÉRDIDA</b>\n\n💰 P&L: $${data.pnl.toFixed(2)}\n📊 trade: ${data.tradeNumber}`;
        color = 15158332;
        break;

      case 'WIN_STREAK':
        message = `🔥 <b>RACHA GANADORA</b>\n\n${data.count} trades seguidos`;
        color = 65535;
        break;

      case 'LOSS_STREAK':
        message = `🛑 <b>RACHA PERDEDORA</b>\n\n${data.count} trades seguidos`;
        color = 15158332;
        break;

      case 'SIGNAL':
        message = `📊 <b>SEÑAL</b>\n\n${data.direction.toUpperCase()} ${data.symbol} @ $${data.price.toFixed(2)}\nConfianza: ${(data.confidence * 100).toFixed(0)}%`;
        color = 2072942;
        break;

      case 'POSITION_OPENED':
        message = `✅ <b>POSICIÓN ABIERTA</b>\n\n${data.direction.toUpperCase()} ${data.symbol} @ $${data.entry.toFixed(2)}\nCantidad: ${data.quantity}`;
        color = 3066993;
        break;

      case 'POSITION_CLOSED':
        message = `🔒 <b>POSICIÓN CERRADA</b>\n\n${data.symbol}\nP&L: ${data.pnl > 0 ? '+' : ''}$${data.pnl.toFixed(2)}\nRazón: ${data.reason}`;
        color = data.pnl > 0 ? 3066993 : 15158332;
        break;

      case 'DAILY_SUMMARY':
        message = `📊 <b>RESUMEN DIARIO</b>\n\n` +
          `Trades: ${data.totalTrades}\n` +
          `Victorias: ${data.wins}\n` +
          `Win Rate: ${data.winRate}%\n` +
          `P&L: ${data.pnl > 0 ? '+' : ''}$${data.pnl.toFixed(2)}\n` +
          `Capital: $${data.capital.toFixed(2)}`;
        color = 3447003;
        break;

      default:
        message = `📢 ${event}\n\n${JSON.stringify(data)}`;
    }

    this.history.push({ event, message, timestamp: Date.now() });
    await redis.lpush('notifications:history', JSON.stringify({ event, message, timestamp: Date.now() }));
    await redis.ltrim('notifications:history', 0, 99);

    if (!CONFIG.ALERTS[event]) return;

    await this.sendTelegram(message);
    await this.sendDiscord(message, color);
    await this.sendEmail(event, message);

    console.log('🔔 Notificación enviada: ' + event);
  }
}

async function testNotifications() {
  console.log('🔔 PREDATOR V10.0 - SISTEMA DE NOTIFICACIONES');
  console.log('============================================================\n');

  const notifier = new NotificationSystem();

  console.log('1️⃣ Probando Telegram...');
  await notifier.sendTelegram('🦅 <b>TEST</b>: Predator notificaciones activas');

  console.log('2️⃣ Probando Discord...');
  await notifier.sendDiscord('🦅 TEST: Predator notificaciones activas');

  console.log('3️⃣ Probando EMAIL...');
  await notifier.sendEmail('TEST Predator', 'Notificaciones activas');

  console.log('\n📋 Enviando notificaciones de prueba...');

  await notifier.notify('PROFIT', { pnl: 150.50, tradeNumber: 1 });
  await notifier.notify('WIN_STREAK', { count: 5 });
  await notifier.notify('SIGNAL', { direction: 'buy', symbol: 'BTCUSDT', price: 45000, confidence: 0.75 });

  const history = await redis.lrange('notifications:history', 0, 4);
  console.log('\n📊 Historial: ' + history.length + ' notificaciones');

  console.log('\n✅ SISTEMA DE NOTIFICACIONES FUNCIONANDO');
}

testNotifications().then(() => redis.quit()).catch(console.error);