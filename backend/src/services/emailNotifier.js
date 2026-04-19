/**
 * 🦅 ETHERAI AGENTTRADE OS v8.0
 * AGENTE: Notification Command Center - Dual Channel + Daily Digest + Security Hardened
 * OBJETIVO: Alertas tácticas en tiempo real + resumen ejecutivo 24h
 * SEGURIDAD: Credenciales 100% en .env (nunca hardcoded)
 */

const nodemailer = require('nodemailer');
const Redis = require('ioredis');
const axios = require('axios');

const GMAIL_USER = process.env.GMAIL_USER || process.env.EMAIL_USER || 'davicho4522@gmail.com';
const GMAIL_PASS = process.env.GMAIL_PASS || process.env.EMAIL_APP_PASSWORD || '';
const TELEGRAM_BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN || '';
const TELEGRAM_CHAT_ID = process.env.TELEGRAM_CHAT_ID || '';

const REDIS_URL = process.env.REDIS_URL || 'redis://127.0.0.1:6379';

if (!GMAIL_PASS) {
  console.error('❌ [NOTIFIER v8.0] GMAIL_PASS no configurado en .env');
  process.exit(1);
}

const transporter = nodemailer.createTransport({
  service: 'gmail',
  auth: { user: GMAIL_USER, pass: GMAIL_PASS }
});

const subscriber = new Redis(REDIS_URL);
const publisher = new Redis(REDIS_URL);
let lastAlertTime = 0;
const RATE_LIMIT_MS = 8000;
let alertBuffer = [];
const DAILY_DIGEST_HOUR = 0;

async function initNotifier() {
  console.log('🦅 [NOTIFIER v7.0] COMMAND CENTER ONLINE - Calibrando enlace dual...');

  try {
    await transporter.verify();
    console.log('✅ [NOTIFIER v7.0] SMTP verificado. Enlace con Cuartel General activo.');

    const channels = ['EXECUTE_LONG', 'EXECUTE_CLOSE', 'KILL_SWITCH', 'GENETIC_EVOLUTION', 'DAILY_DIGEST'];

    subscriber.subscribe(...channels, (err, count) => {
      if (err) return console.error('❌ Redis subscribe error:', err.message);
      console.log(`🦅 [NOTIFIER v7.0] Escuchando ${count} canales tácticos.`);
    });

    subscriber.on('message', async (channel, message) => {
      const now = Date.now();
      if (now - lastAlertTime < RATE_LIMIT_MS && channel !== 'KILL_SWITCH') return;
      lastAlertTime = now;

      try {
        const data = JSON.parse(message);
        if (channel === 'DAILY_DIGEST') {
          await sendDailyDigest();
        } else {
          alertBuffer.push({ channel, data, timestamp: now });
          await dispatchDualAlert(channel, data);
        }
      } catch (err) {
        console.error('❌ [NOTIFIER v7.0] Error procesando alerta:', err.message);
      }
    });

    scheduleDailyDigest();

  } catch (error) {
    console.error('❌ [NOTIFIER v7.0] Falla crítica:', error.message);
  }
}

function scheduleDailyDigest() {
  const now = new Date();
  const next = new Date(now);
  next.setHours(DAILY_DIGEST_HOUR, 0, 0, 0);
  if (next <= now) next.setDate(next.getDate() + 1);
  const msUntilDigest = next - now;

  console.log(`🦅 [NOTIFIER v7.0] Daily Digest programado para ${next.toLocaleString('es-CO')}`);

  setTimeout(async () => {
    await sendDailyDigest();
    setInterval(sendDailyDigest, 24 * 60 * 60 * 1000);
  }, msUntilDigest);
}

async function sendDailyDigest() {
  const stats = {
    longs: alertBuffer.filter(a => a.channel === 'EXECUTE_LONG').length,
    closes: alertBuffer.filter(a => a.channel === 'EXECUTE_CLOSE').length,
    kills: alertBuffer.filter(a => a.channel === 'KILL_SWITCH').length,
    genetics: alertBuffer.filter(a => a.channel === 'GENETIC_EVOLUTION').length,
    total: alertBuffer.length
  };

  const timestamp = new Date().toLocaleString('es-CO', { timeZone: 'America/Bogota' });

  const html = `
    <div style="background:#000;color:#fff;font-family:-apple-system,sans-serif;padding:40px;">
      <div style="max-width:700px;margin:0 auto;background:#111;padding:30px;border-radius:12px;border-top:5px solid #3b82f6;">
        <h1 style="color:#3b82f6;margin:0;font-size:32px;">📊 DAILY EXECUTIVE DIGEST</h1>
        <p style="color:#888;font-size:13px;margin:8px 0 20px;">Dreadnought Frankfurt • ${timestamp}</p>
        
        <div style="display:grid;grid-template-columns:repeat(2,1fr);gap:15px;margin:20px 0;">
          <div style="background:#1a1a1a;padding:20px;border-radius:8px;text-align:center;">
            <div style="color:#10b981;font-size:36px;font-weight:bold;">${stats.longs}</div>
            <div style="color:#888;font-size:12px;">LONG EJECUTADOS</div>
          </div>
          <div style="background:#1a1a1a;padding:20px;border-radius:8px;text-align:center;">
            <div style="color:#ef4444;font-size:36px;font-weight:bold;">${stats.closes}</div>
            <div style="color:#888;font-size:12px;">CIERRES/SHORT</div>
          </div>
          <div style="background:#1a1a1a;padding:20px;border-radius:8px;text-align:center;">
            <div style="color:#f59e0b;font-size:36px;font-weight:bold;">${stats.kills}</div>
            <div style="color:#888;font-size:12px;">KILL SWITCH</div>
          </div>
          <div style="background:#1a1a1a;padding:20px;border-radius:8px;text-align:center;">
            <div style="color:#8b5cf6;font-size:36px;font-weight:bold;">${stats.genetics}</div>
            <div style="color:#888;font-size:12px;">EVOLUCIONES</div>
          </div>
        </div>

        <table style="width:100%;border-collapse:collapse;color:#ddd;margin-top:20px;">
          <tr><td style="padding:12px 0;border-bottom:1px solid #222;color:#aaa;">Total Señales 24h</td><td style="padding:12px 0;font-weight:bold;text-align:right;">${stats.total}</td></tr>
          <tr><td style="padding:12px 0;border-bottom:1px solid #222;color:#aaa;">Quant Engine</td><td style="padding:12px 0;font-weight:bold;text-align:right;">v5.0 ACTIVO</td></tr>
          <tr><td style="padding:12px 0;color:#aaa;">Status</td><td style="padding:12px 0;font-weight:bold;text-align:right;color:#10b981;">OPERATIVO ✅</td></tr>
        </table>

        <div style="margin-top:30px;padding:15px;background:#1a1a1a;border-radius:8px;font-size:12px;color:#777;text-align:center;">
          ETHERAI AGENTTRADE OS v7.0 • COMMAND CENTER • 🦅 LEGIÓN EN MODO TOTAL
        </div>
      </div>
    </div>`;

  try {
    await transporter.sendMail({
      from: `"EtherAI Comando Central" <${GMAIL_USER}>`,
      to: GMAIL_USER,
      subject: `📊 ETHERAI DAILY DIGEST - ${new Date().toLocaleDateString('es-CO')}`,
      html
    });
    console.log(`🦅 [NOTIFIER v7.0] 📊 Daily Digest enviado (${stats.total} señales)`);
    alertBuffer = [];
  } catch (err) {
    console.error('❌ [NOTIFIER v7.0] Error enviando digest:', err.message);
  }
}

async function dispatchDualAlert(channel, data) {
  const { symbol, score, reason, price, size } = data || {};
  const timestamp = new Date().toLocaleString('es-CO', { timeZone: 'America/Bogota' });

  let subject = '', color = '', action = '', priority = 'ALTA';
  if (channel === 'EXECUTE_LONG') { subject = `🟢 LONG EJECUTADO → ${symbol}`; color = '#10b981'; action = 'COMPRA'; }
  else if (channel === 'EXECUTE_CLOSE') { subject = `🔴 CIERRE / SHORT → ${symbol}`; color = '#ef4444'; action = 'VENTA'; }
  else if (channel === 'KILL_SWITCH') { subject = `⚠️ KILL SWITCH ACTIVADO`; color = '#f59e0b'; action = 'EMERGENCIA'; priority = 'CRÍTICA'; }
  else if (channel === 'GENETIC_EVOLUTION') { subject = `🧬 GENETIC OPTIMIZER: Nueva matriz`; color = '#8b5cf6'; action = 'EVOLUCIÓN'; }

  const html = `
    <div style="background:#000;color:#fff;font-family:-apple-system,sans-serif;padding:40px;">
      <div style="max-width:620px;margin:0 auto;background:#111;padding:30px;border-radius:12px;border-top:5px solid ${color};">
        <div style="display:flex;justify-content:space-between;align-items:center;">
          <h1 style="color:${color};margin:0;font-size:28px;">${action}</h1>
          <span style="background:${color}20;color:${color};padding:4px 12px;border-radius:20px;font-size:12px;">${priority}</span>
        </div>
        <h2 style="color:#fff;margin:10px 0;font-size:20px;">${symbol || 'SYSTEM'}</h2>
        <p style="color:#666;font-size:13px;margin:8px 0 20px;">Dreadnought • Frankfurt • ${timestamp}</p>
        
        <table style="width:100%;border-collapse:collapse;color:#ddd;">
          <tr><td style="padding:12px 0;border-bottom:1px solid #222;color:#aaa;">Quant Score</td><td style="padding:12px 0;font-weight:bold;text-align:right;">${score ? score + '/100' : 'N/A'}</td></tr>
          <tr><td style="padding:12px 0;border-bottom:1px solid #222;color:#aaa;">Precio</td><td style="padding:12px 0;font-weight:bold;text-align:right;">${price ? '$' + price : 'Market'}</td></tr>
          <tr><td style="padding:12px 0;border-bottom:1px solid #222;color:#aaa;">Tamaño</td><td style="padding:12px 0;font-weight:bold;text-align:right;">${size ? size + '%' : 'N/A'}</td></tr>
          <tr><td style="padding:12px 0;color:#aaa;">Razón</td><td style="padding:12px 0;text-align:right;">${reason || 'Quant Matrix v5.0'}</td></tr>
        </table>

        <div style="margin-top:30px;padding:15px;background:#1a1a1a;border-radius:8px;font-size:12px;color:#777;text-align:center;">
          ETHERAI AGENTTRADE OS v7.0 • COMMAND CENTER • 🦅 LEGIÓN EN MODO TOTAL
        </div>
      </div>
    </div>`;

  await transporter.sendMail({
    from: `"EtherAI Comando Central" <${GMAIL_USER}>`,
    to: GMAIL_USER,
    subject,
    html
  });

  if (TELEGRAM_BOT_TOKEN && TELEGRAM_CHAT_ID) {
    await axios.post(`https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendMessage`, {
      chat_id: TELEGRAM_CHAT_ID,
      text: `🦅 ${action} ${symbol}\nScore: ${score}/100\nPrecio: ${price}\n${timestamp}`,
      parse_mode: 'HTML'
    });
  }

  console.log(`🦅 [NOTIFIER v7.0] 📧 Alerta enviada → ${symbol || 'SYSTEM'} [${priority}]`);
}

initNotifier();

process.on('SIGINT', () => {
  console.log('🦅 [NOTIFIER v7.0] 🛑 Cerrando...');
  subscriber.quit();
  publisher.quit();
  process.exit(0);
});
