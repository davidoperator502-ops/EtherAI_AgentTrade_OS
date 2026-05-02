// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// 📧 EMAIL SENTINEL v1.0 — EtherAI AgentTrade OS
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// PURPOSE: Critical event notification via Gmail SMTP.
// TRIGGERS:
//   1. Real trade executed (order_id confirmed)
//   2. Uncaught exception absorbed (process survives)
//   3. Kill-switch engaged from HUD
//   4. Manual test (scripts/test-email.js)
//
// ENV VARS (in .env.local):
//   GMAIL_USER=your@gmail.com
//   GMAIL_APP_PASS=16-char-app-password
//   COMMANDER_EMAIL=destination@email.com  (defaults to GMAIL_USER)
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

import nodemailer from 'nodemailer';

const TAG = '[EMAIL-SENTINEL]';

// ━━ Anti-Spam: max 1 email per category per 60s ━━
const cooldowns = new Map();
const COOLDOWN_MS = 60_000;

function isCoolingDown(category) {
  const last = cooldowns.get(category) || 0;
  if (Date.now() - last < COOLDOWN_MS) return true;
  cooldowns.set(category, Date.now());
  return false;
}

// ━━ Lazy-init transporter (created once, reused) ━━
let _transporter = null;

function getTransporter() {
  if (_transporter) return _transporter;

  const user = process.env.GMAIL_USER || process.env.EMAIL_USER;
  const pass = process.env.GMAIL_APP_PASS || process.env.EMAIL_APP_PASSWORD;

  if (!user || !pass) {
    console.warn(`${TAG} ⚠️ GMAIL_USER / GMAIL_APP_PASS not set — emails DISABLED`);
    return null;
  }

  _transporter = nodemailer.createTransport({
    service: 'gmail',
    auth: { user, pass },
    pool: true,            // Keep connection alive
    maxConnections: 1,
    maxMessages: 30,       // per connection
    socketTimeout: 15_000,
    greetingTimeout: 10_000,
  });

  console.log(`${TAG} ✅ SMTP transporter initialised for ${user}`);
  return _transporter;
}

// ━━ Core send function ━━
async function send({ subject, text, html, category = 'general' }) {
  try {
    if (isCoolingDown(category)) {
      console.log(`${TAG} 🧊 Cooldown activo para [${category}]. Email suprimido.`);
      return false;
    }

    const t = getTransporter();
    if (!t) return false;

    const from = process.env.GMAIL_USER || process.env.EMAIL_USER;
    const to = process.env.COMMANDER_EMAIL || from;

    await t.sendMail({
      from: `"EtherAI Sentinel 🦅" <${from}>`,
      to,
      subject,
      text,
      ...(html && { html }),
    });

    console.log(`${TAG} 📧 Email enviado → [${category}] ${subject}`);
    return true;
  } catch (err) {
    console.error(`${TAG} ❌ Error enviando email [${category}]: ${err.message}`);
    return false;
  }
}

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// PRE-BUILT ALERT TEMPLATES
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

/**
 * 🎯 Trade Executed — sent after a real order is confirmed
 */
async function notifyTradeExecuted({ symbol, direction, price, size, positionSizeUSD, tradeId, executorMode }) {
  const side = (direction || '').toUpperCase();
  const emoji = side.includes('BUY') || side.includes('LONG') ? '🟢' : '🔴';
  const mode = executorMode || 'UNKNOWN';
  const ts = new Date().toLocaleString('es-CO', { timeZone: 'America/Bogota' });

  return send({
    category: `trade:${symbol}`,
    subject: `${emoji} TRADE ${side} — ${symbol} @ $${Number(price).toFixed(2)} [${mode}]`,
    text: [
      `${emoji} TRADE EJECUTADO`,
      `Símbolo:  ${symbol}`,
      `Lado:     ${side}`,
      `Precio:   $${Number(price).toFixed(4)}`,
      `Tamaño:   ${Number(size).toFixed(6)}`,
      `Posición: $${Number(positionSizeUSD).toFixed(2)}`,
      `Trade ID: ${tradeId}`,
      `Modo:     ${mode}`,
      `Hora:     ${ts}`,
    ].join('\n'),
    html: `
      <div style="font-family:monospace;background:#0a0a0a;color:#e0e0e0;padding:20px;border-radius:8px;border-left:4px solid ${side.includes('BUY') || side.includes('LONG') ? '#00E676' : '#FF3D00'};">
        <h2 style="margin:0;color:${side.includes('BUY') || side.includes('LONG') ? '#00E676' : '#FF3D00'};">${emoji} TRADE EJECUTADO</h2>
        <p style="color:#666;font-size:12px;margin:4px 0 16px;">${ts} — ${mode}</p>
        <table style="width:100%;border-collapse:collapse;">
          <tr><td style="padding:8px;border-bottom:1px solid #222;color:#888;">Símbolo</td><td style="padding:8px;border-bottom:1px solid #222;font-weight:bold;">${symbol}</td></tr>
          <tr><td style="padding:8px;border-bottom:1px solid #222;color:#888;">Lado</td><td style="padding:8px;border-bottom:1px solid #222;font-weight:bold;color:${side.includes('BUY') || side.includes('LONG') ? '#00E676' : '#FF3D00'};">${side}</td></tr>
          <tr><td style="padding:8px;border-bottom:1px solid #222;color:#888;">Precio</td><td style="padding:8px;border-bottom:1px solid #222;">$${Number(price).toFixed(4)}</td></tr>
          <tr><td style="padding:8px;border-bottom:1px solid #222;color:#888;">Tamaño</td><td style="padding:8px;border-bottom:1px solid #222;">${Number(size).toFixed(6)}</td></tr>
          <tr><td style="padding:8px;border-bottom:1px solid #222;color:#888;">Posición</td><td style="padding:8px;border-bottom:1px solid #222;">$${Number(positionSizeUSD).toFixed(2)}</td></tr>
          <tr><td style="padding:8px;color:#888;">Trade ID</td><td style="padding:8px;font-size:11px;color:#555;">${tradeId}</td></tr>
        </table>
        <p style="color:#333;font-size:10px;margin-top:16px;">EtherAI Email Sentinel v1.0</p>
      </div>`,
  });
}

/**
 * 🚨 Uncaught Exception — sent when process absorbs a fatal error
 */
async function notifyException(error) {
  const errMsg = error?.message || String(error);
  const stack = error?.stack || 'No stack trace';
  const ts = new Date().toLocaleString('es-CO', { timeZone: 'America/Bogota' });

  return send({
    category: 'exception',
    subject: `🚨 ETHERAI ALERTA: Excepción Atrapada — ${errMsg.slice(0, 80)}`,
    text: [
      '🚨 EXCEPCIÓN ATRAPADA (proceso sigue vivo)',
      `Error:  ${errMsg}`,
      `Hora:   ${ts}`,
      `Stack:  ${stack.slice(0, 500)}`,
    ].join('\n'),
    html: `
      <div style="font-family:monospace;background:#1a0505;color:#e0e0e0;padding:20px;border-radius:8px;border-left:4px solid #FF3D00;">
        <h2 style="margin:0;color:#FF3D00;">🚨 EXCEPCIÓN ATRAPADA</h2>
        <p style="color:#888;font-size:12px;margin:4px 0;">El proceso sigue vivo — ${ts}</p>
        <div style="background:#0a0a0a;padding:12px;border-radius:4px;margin:12px 0;">
          <p style="margin:0;color:#ff6666;font-weight:bold;">${errMsg}</p>
        </div>
        <pre style="background:#0a0a0a;padding:12px;border-radius:4px;font-size:11px;color:#666;overflow-x:auto;max-height:200px;">${stack.slice(0, 800)}</pre>
        <p style="color:#333;font-size:10px;margin-top:16px;">EtherAI Email Sentinel v1.0</p>
      </div>`,
  });
}

/**
 * 🔴 Kill Switch — sent when the panic button is pressed from HUD
 */
async function notifyKillSwitch({ closedCount, source, reason }) {
  const ts = new Date().toLocaleString('es-CO', { timeZone: 'America/Bogota' });

  return send({
    category: 'killswitch',
    subject: `🔴🔴🔴 KILL SWITCH ACTIVADO — ${closedCount} posiciones cerradas`,
    text: [
      '🔴 KILL SWITCH ACTIVADO',
      `Fuente:   ${source || 'LIVE_AUDIT_HUD'}`,
      `Razón:    ${reason || 'USER_PANIC'}`,
      `Cierres:  ${closedCount} operaciones enviadas a cerrar`,
      `Hora:     ${ts}`,
    ].join('\n'),
    html: `
      <div style="font-family:monospace;background:#1a0505;color:#e0e0e0;padding:20px;border-radius:8px;border:2px solid #FF3D00;">
        <h2 style="margin:0;color:#FF3D00;">🔴🔴🔴 KILL SWITCH ACTIVADO</h2>
        <p style="color:#888;font-size:12px;margin:4px 0 16px;">${ts}</p>
        <table style="width:100%;border-collapse:collapse;">
          <tr><td style="padding:10px;border-bottom:1px solid #333;color:#888;">Fuente</td><td style="padding:10px;border-bottom:1px solid #333;color:#ff6666;font-weight:bold;">${source || 'LIVE_AUDIT_HUD'}</td></tr>
          <tr><td style="padding:10px;border-bottom:1px solid #333;color:#888;">Razón</td><td style="padding:10px;border-bottom:1px solid #333;color:#ff6666;">${reason || 'USER_PANIC'}</td></tr>
          <tr><td style="padding:10px;color:#888;">Cierres enviados</td><td style="padding:10px;color:#FF3D00;font-size:24px;font-weight:bold;">${closedCount}</td></tr>
        </table>
        <p style="color:#333;font-size:10px;margin-top:16px;">EtherAI Email Sentinel v1.0</p>
      </div>`,
  });
}

/**
 * ✅ Test — verification email
 */
async function sendTest() {
  const ts = new Date().toLocaleString('es-CO', { timeZone: 'America/Bogota' });

  return send({
    category: 'test',
    subject: '✅ EtherAI Email Sentinel — ONLINE',
    text: `Email Sentinel está operativo.\nHora: ${ts}`,
    html: `
      <div style="font-family:monospace;background:#051a0f;color:#e0e0e0;padding:20px;border-radius:8px;border-left:4px solid #00E676;">
        <h2 style="margin:0;color:#00E676;">✅ EMAIL SENTINEL ONLINE</h2>
        <p style="color:#888;font-size:12px;margin:4px 0 16px;">${ts}</p>
        <p style="font-size:14px;">El vigía de correo está operativo. Recibirás alertas cuando:</p>
        <ul style="color:#aaa;">
          <li>🎯 Se ejecute un trade real</li>
          <li>🚨 Se atrape una excepción crítica</li>
          <li>🔴 Se active el Kill Switch desde el HUD</li>
        </ul>
        <p style="color:#00E676;font-weight:bold;margin-top:16px;">¡La bestia te vigila, Comandante! 🦅🐺</p>
        <p style="color:#333;font-size:10px;margin-top:16px;">EtherAI Email Sentinel v1.0</p>
      </div>`,
  });
}

const emailSentinel = {
  send,
  notifyTradeExecuted,
  notifyException,
  notifyKillSwitch,
  sendTest,
};

export default emailSentinel;
