import Redis from 'ioredis';
import https from 'https';
import url from 'url';
import nodemailer from 'nodemailer';
import { readFileSync, existsSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const envPath = resolve(__dirname, '../../.env');
if (existsSync(envPath)) {
  const envContent = readFileSync(envPath, 'utf8');
  envContent.split('\n').forEach(line => {
    const idx = line.indexOf('=');
    if (idx > 0 && !line.startsWith('#')) {
      const key = line.substring(0, idx).trim();
      const value = line.substring(idx + 1).trim();
      if (!process.env[key]) process.env[key] = value;
    }
  });
}

const redis = new Redis({ host: '127.0.0.1', port: 6379 });

redis.on('error', (err) => {
  if (err.message.includes('EPIPE') || err.code === 'EPIPE') {
    console.log('⚠️ [SAFE] Redis EPIPE error atrapado (alertAgent):', err.message);
  } else {
    console.error('[ALERTS] Redis error:', err.message);
  }
});
redis.on('end', () => {
  console.log('⚠️ [SAFE] Redis conexión cerrada (alertAgent). ioredis reintentará automáticamente');
});

const TELEGRAM_BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN || '';
const TELEGRAM_CHAT_ID = process.env.TELEGRAM_CHAT_ID || '';
const DISCORD_WEBHOOK_URL = process.env.DISCORD_WEBHOOK_URL || '';

// ━━━ CONFIGURACIÓN GMAIL (HALCÓN DE CORREO) ━━━
const EMAIL_USER = process.env.ALERT_EMAIL_USER || '';
const EMAIL_PASS = process.env.ALERT_EMAIL_PASS || '';
const EMAIL_TO = process.env.ALERT_EMAIL_TO || EMAIL_USER;

let emailTransporter = null;
if (EMAIL_USER && EMAIL_PASS) {
  emailTransporter = nodemailer.createTransport({
    service: 'gmail',
    auth: { user: EMAIL_USER, pass: EMAIL_PASS }
  });
  console.log('[HALCÓN] 📧 Servicio de correo configurado');
}

const log = (msg, d = '') => console.log(`[${new Date().toISOString()}] [ALERTS] ${msg}`, d || '');

const alertHistory = [];

async function sendTelegramMessage(message) {
  if (!TELEGRAM_BOT_TOKEN || !TELEGRAM_CHAT_ID) return false;
  
  const apiUrl = `https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendMessage`;
  const payload = JSON.stringify({
    chat_id: TELEGRAM_CHAT_ID,
    text: message,
    parse_mode: 'HTML'
  });
  
  return new Promise((resolve) => {
    const opts = new url.URL(apiUrl);
    opts.method = 'POST';
    opts.headers = { 'Content-Type': 'application/json' };
    
    const req = https.request(opts, (res) => {
      resolve(res.statusCode === 200);
    });
    
    req.on('error', () => resolve(false));
    req.write(payload);
    req.end();
  });
}

async function sendDiscordMessage(message, embed = null) {
  if (!DISCORD_WEBHOOK_URL) return false;
  
  const payload = JSON.stringify({
    content: message,
    ...(embed && { embeds: [embed] })
  });
  
  return new Promise((resolve) => {
    const opts = new url.URL(DISCORD_WEBHOOK_URL);
    opts.method = 'POST';
    opts.headers = { 'Content-Type': 'application/json' };
    
    const req = https.request(opts, (res) => {
      resolve(res.statusCode === 204 || res.statusCode === 200);
    });
    
    req.on('error', () => resolve(false));
    req.write(payload);
    req.end();
  });
}

// ━━━ MOTOR DE BENGALAS (HALCÓN DE CORREO) ━━━
async function sendEmailAlert(subject, htmlBody) {
  if (!emailTransporter) return false;
  
  try {
    const mailOptions = {
      from: `"EtherAI Comando" <${EMAIL_USER}>`,
      to: EMAIL_TO,
      subject: subject,
      html: htmlBody
    };
    
    const info = await emailTransporter.sendMail(mailOptions);
    console.log(`[HALCÓN] 📧 Alerta enviada: ${info.messageId}`);
    return true;
  } catch (error) {
    console.error(`[HALCÓN ERROR] ❌ Fallo al enviar email:`, error.message);
    return false;
  }
}

function formatPrice(num) {
  return num.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function getEmoji(state) {
  switch (state) {
    case 'TRAILING_STOP': return '🐺';
    case 'BREAKEVEN': return '🛡️';
    case 'MAX_RISK': return '💀';
    case 'MANUAL': return '✋';
    default: return '📊';
  }
}

async function sendTradeAlert(data) {
  const { symbol, direction, entryPrice, exitPrice, pnl, reason, state, exchange } = data;
  const exchDisplay = exchange ? (exchange.toUpperCase() === 'HYPERLIQUID' ? '🟣 HL' : '🔵 BYBIT') : '';
  const emoji = getEmoji(reason || state);
  const pnlStr = pnl >= 0 ? `+${pnl.toFixed(2)}` : pnl.toFixed(2);
  
  const message = `${emoji} <b>${reason || 'TRADE CLOSED'}</b>\n` +
    `Símbolo: ${symbol}\n` +
    `Dirección: ${direction?.toUpperCase() || 'N/A'}\n` +
    `Entry: $${formatPrice(entryPrice)}\n` +
    `Exit: $${formatPrice(exitPrice)}\n` +
    `PnL: <b>${pnlStr}</b>\n` +
    `Exchange: ${exchDisplay || 'N/A'}\n` +
    `Hora: ${new Date().toLocaleString()}`;
  
  const embed = {
    title: `${emoji} Trade Cerrado: ${symbol}`,
    color: pnl >= 0 ? 65280 : 16711680,
    fields: [
      { name: 'Dirección', value: direction?.toUpperCase() || 'N/A', inline: true },
      { name: 'Entry', value: formatPrice(entryPrice), inline: true },
      { name: 'Exit', value: formatPrice(exitPrice), inline: true },
      { name: 'PnL', value: pnlStr, inline: true },
      { name: 'Razón', value: reason || 'N/A', inline: true },
      { name: 'Exchange', value: exchDisplay || 'N/A', inline: true },
      { name: 'Hora', value: new Date().toLocaleString(), inline: true }
    ],
    timestamp: new Date().toISOString()
  };

  // ━━━ HALCÓN DE CORREO: ENVIAR EMAIL ━━━
  const isProfit = pnl >= 0;
  const pnlColor = isProfit ? '#00ff00' : '#ff3333';
  const emailSubject = isProfit ? `💰 [ETHERAI] SALIDA GANADORA: ${symbol} +$${pnlStr}` : `🛑 [ETHERAI] SALIDA: ${symbol} $${pnlStr}`;
  const emailBody = `
    <div style="background: #111; color: #eee; font-family: monospace; padding: 20px;">
      <h2 style="color: ${pnlColor};">${isProfit ? '💰 OPERACIÓN GANADORA' : '🛑 OPERACIÓN CERRADA'}</h2>
      <table style="border-collapse: collapse; width: 100%; max-width: 400px;">
        <tr><td style="padding: 8px; border: 1px solid #333;"><strong>Activo</strong></td><td style="padding: 8px; border: 1px solid #333;">${symbol}</td></tr>
        <tr><td style="padding: 8px; border: 1px solid #333;"><strong>Dirección</strong></td><td style="padding: 8px; border: 1px solid #333;">${direction?.toUpperCase() || 'N/A'}</td></tr>
        <tr><td style="padding: 8px; border: 1px solid #333;"><strong>Entry</strong></td><td style="padding: 8px; border: 1px solid #333;">$${formatPrice(entryPrice)}</td></tr>
        <tr><td style="padding: 8px; border: 1px solid #333;"><strong>Exit</strong></td><td style="padding: 8px; border: 1px solid #333;">$${formatPrice(exitPrice)}</td></tr>
        <tr><td style="padding: 8px; border: 1px solid #333;"><strong>PnL</strong></td><td style="padding: 8px; border: 1px solid #333; color: ${pnlColor}; font-weight: bold;">$${pnlStr}</td></tr>
        <tr><td style="padding: 8px; border: 1px solid #333;"><strong>Razón</strong></td><td style="padding: 8px; border: 1px solid #333;">${reason || 'N/A'}</td></tr>
        <tr><td style="padding: 8px; border: 1px solid #333;"><strong>Exchange</strong></td><td style="padding: 8px; border: 1px solid #333;">${exchDisplay || 'N/A'}</td></tr>
      </table>
      <p style="color: #666; margin-top: 20px;">EtherAI AgentTrade OS V9.0 - Frankfurt Server</p>
    </div>
  `;
  
  alertHistory.push({ ...data, timestamp: Date.now() });
  if (alertHistory.length > 100) alertHistory.shift();
  
  await redis.set('alerts:history', JSON.stringify(alertHistory.slice(-50)));
  
  const tgSent = await sendTelegramMessage(message);
  const dcSent = await sendDiscordMessage(null, embed);
  const emailSent = await sendEmailAlert(emailSubject, emailBody);
  
  log(`${emoji} Alert enviado: ${symbol} | PnL: ${pnlStr} | TG: ${tgSent} | DC: ${dcSent} | EMAIL: ${emailSent}`);
}

async function sendStateTransition(data) {
  const { symbol, fromState, toState, pnl, stopLoss } = data;
  const emoji = toState === 'TRAILING' ? '🐺' : toState === 'BREAKEVEN' ? '🛡️' : '📍';
  
  const message = `${emoji} <b>Estado: ${toState}</b>\n` +
    `Símbolo: ${symbol}\n` +
    `Transición: ${fromState} → ${toState}\n` +
    `PnL: ${(pnl * 100).toFixed(2)}%\n` +
    `Nuevo SL: $${formatPrice(stopLoss)}`;
  
  await sendTelegramMessage(message);
  log(`${emoji} Transición: ${symbol} ${fromState} → ${toState}`);
}

async function sendMetricsAlert(metrics) {
  const { totalTrades, winningTrades, totalPnL } = metrics;
  const winRate = totalTrades > 0 ? (winningTrades / totalTrades * 100).toFixed(1) : '0';
  
  const message = `📈 <b>Métricas Estrangulador</b>\n` +
    `Trades: ${totalTrades}\n` +
    `Ganados: ${winningTrades}\n` +
    `Win Rate: <b>${winRate}%</b>\n` +
    `PnL Total: <b>$${formatPrice(totalPnL)}</b>`;
  
  await sendTelegramMessage(message);
}

async function connectToRedis() {
  const sub = new Redis({ host: '127.0.0.1', port: 6379 });
  
  await sub.subscribe('CLOSE_POSITION', 'STATE_TRANSITION', 'METRICS_UPDATE', 'TRAILING_ALERT');
  log('Suscrito a CLOSE_POSITION, STATE_TRANSITION, METRICS_UPDATE');
  
  sub.on('message', async (ch, msg) => {
    try {
      const data = JSON.parse(msg);
      
      if (ch === 'CLOSE_POSITION') {
        await sendTradeAlert(data);
      } else if (ch === 'STATE_TRANSITION') {
        await sendStateTransition(data);
      } else if (ch === 'METRICS_UPDATE') {
        await sendMetricsAlert(data);
      } else if (ch === 'TRAILING_ALERT') {
        const { message } = data;
        await sendTelegramMessage(message);
      }
    } catch (e) {
      log(`Error procesando ${ch}: ${e.message}`);
    }
  });
}

async function periodicReport() {
  const metricsStr = await redis.get('metrics:trailing');
  if (metricsStr) {
    const metrics = JSON.parse(metricsStr);
    if (metrics.totalTrades > 0 && Date.now() - metrics.lastUpdate > 3600000) {
      await sendMetricsAlert(metrics);
    }
  }
}

async function main() {
  log(`Iniciado - Telegram: ${!!TELEGRAM_BOT_TOKEN}, Discord: ${!!DISCORD_WEBHOOK_URL}`);
  
  if (!TELEGRAM_BOT_TOKEN && !DISCORD_WEBHOOK_URL) {
    log('⚠️ Sin config de alertas. Set TELEGRAM_BOT_TOKEN y/o DISCORD_WEBHOOK_URL');
  }
  
  await connectToRedis();
  
  setInterval(periodicReport, 3600000);
  
  process.on('SIGTERM', async () => {
    await redis.quit();
    process.exit(0);
  });
  
  process.on('SIGINT', async () => {
    await redis.quit();
    process.exit(0);
  });
}

main().catch(err => {
  console.error('[ALERTS] Error fatal:', err);
  process.exit(1);
});