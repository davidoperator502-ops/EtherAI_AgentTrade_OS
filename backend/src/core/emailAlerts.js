import nodemailer from 'nodemailer';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

let transporter = null;

async function getTransporter() {
  if (!transporter) {
    const { default: dotenv } = await import('dotenv');
    const envPath = path.resolve(__dirname, '../../.env.local');
    dotenv.config({ path: envPath });
    
    transporter = nodemailer.createTransport({
      host: process.env.EMAIL_SMTP_HOST || process.env.EMAIL_HOST,
      port: parseInt(process.env.EMAIL_SMTP_PORT || process.env.EMAIL_PORT || '587'),
      secure: false,
      auth: { user: process.env.EMAIL_USER, pass: process.env.EMAIL_PASS }
    });
  }
  return transporter;
}

class EmailAlerts {
  static logToArchive(type, symbol, message, pnl = null) {
    if (global.logToArchive) {
      global.logToArchive(type, symbol, message, pnl);
    }
  }

  static async renderTemplate(type, data) {
    const colors = { BOOT: '#00e5ff', ENTRY: '#ffea00', EXIT: '#00ff41', REGIME: '#ff00ff', RISK: '#ff3333' };
    let html = `
    <div style="font-family: monospace; background:#050505; color:#fff; padding:20px; border-radius:8px; border-left:5px solid ${colors[type] || '#00e5ff'};">
        <h2 style="color: ${colors[type]}; margin-top: 0;">${data.title}</h2>
        ${data.content}
        <p style="color: #666; font-size: 10px; margin-top: 20px;">[SKYNET OMNI-COMMS] - Transmisión Encriptada</p>
    </div>`;
    return html;
  }

  static async sendBootReport(balance, regime, mlConfidence = 0) {
    const content = `
        <p><strong>Estado:</strong> Búnker Operativo y Escaneando.</p>
        <p><strong>Capital Base:</strong> $${balance}</p>
        <p><strong>Régimen de Mercado:</strong> ${regime}</p>
        <p><strong>IA Confidence (Base):</strong> ${mlConfidence}%</p>
    `;
    const html = await this.renderTemplate('BOOT', { title: '🟢 SKYNET BOOT – Sistema Online', content });
    await (await getTransporter()).sendMail({ from: process.env.EMAIL_USER, to: process.env.EMAIL_TO, subject: `🟢 SKYNET BOOT – Búnker Online`, html }).catch(console.error);
    this.logToArchive('BOOT', 'SYSTEM', `Boot Report: Balance $${balance}, Regime ${regime}, ML Confidence ${mlConfidence}%`);
  }

  static async sendTradeEntry(details) {
    const content = `
        <table style="width: 100%; text-align: left; color: #ccc;">
            <tr><th>Activo:</th><td>${details.symbol}</td></tr>
            <tr><th>Dirección:</th><td style="color: #ffea00;">${details.side}</td></tr>
            <tr><th>Precio:</th><td>$${details.entryPrice}</td></tr>
            <tr><th>Margen Asignado:</th><td>$${details.margin}</td></tr>
            <tr><th>Razón Táctica:</th><td>${details.reason}</td></tr>
        </table>
    `;
    const html = await this.renderTemplate('ENTRY', { title: `⚡ ENTRY: ${details.side} ${details.symbol}`, content });
    await (await getTransporter()).sendMail({ from: process.env.EMAIL_USER, to: process.env.EMAIL_TO, subject: `⚡ ENTRY: ${details.side} a $${details.entryPrice}`, html }).catch(console.error);
    this.logToArchive('ENTRY', details.symbol, `Entry ${details.side} @ $${details.entryPrice}. Reason: ${details.reason}`, null);
  }

  static async sendTradeExit(details) {
    const isWin = details.netPnl >= 0;
    const pnlColor = isWin ? '#00ff41' : '#ff3333';
    const content = `
        <h1 style="color: ${pnlColor}; margin: 10px 0;">${isWin ? '+' : ''}$${details.netPnl.toFixed(2)} USD</h1>
        <table style="width: 100%; text-align: left; color: #ccc;">
            <tr><th>Razón de Salida:</th><td>${details.exitReason}</td></tr>
            <tr><th>Nuevo Balance:</th><td>$${details.newBalance.toFixed(2)}</td></tr>
        </table>
    `;
    const html = await this.renderTemplate('EXIT', { title: `${isWin ? '✅ TARGET' : '❌ STOP'}: ${details.symbol}`, content });
    await (await getTransporter()).sendMail({ from: process.env.EMAIL_USER, to: process.env.EMAIL_TO, subject: `${isWin ? '✅ WIN' : '❌ LOSS'}: $${details.netPnl.toFixed(2)}`, html }).catch(console.error);
    this.logToArchive('EXIT', details.symbol, `Exit ${details.exitReason}. PnL: $${details.netPnl.toFixed(2)}`, details.netPnl);
  }

  static async sendRegimeShift(oldRegime, newRegime, reason) {
    const content = `
        <p><strong>Alerta:</strong> Cambio en la estructura del mercado detectado.</p>
        <p><strong>Transición:</strong> ${oldRegime} ➔ <span style="color: #ff00ff; font-weight: bold;">${newRegime}</span></p>
        <p><strong>Métrica Detonante:</strong> ${reason}</p>
        <p style="color: #ffea00;"><em>Acción Automática: Filtros direccionales actualizados.</em></p>
    `;
    const html = await this.renderTemplate('REGIME', { title: `🔄 REGIME SHIFT DETECTADO`, content });
    await (await getTransporter()).sendMail({ from: process.env.EMAIL_USER, to: process.env.EMAIL_TO, subject: `🔄 SHIFT: ${oldRegime} ➔ ${newRegime}`, html }).catch(console.error);
    this.logToArchive('REGIME', 'MARKET', `Regime Shift: ${oldRegime} → ${newRegime}. Reason: ${reason}`);
  }

  static async sendRiskBreach(message, currentMargin) {
    const content = `
        <p style="color: #ff3333;"><strong>ALERTA ROJA DE GESTIÓN DE RIESGO</strong></p>
        <p>${message}</p>
        <p>Margen Comprometido: $${currentMargin}</p>
        <p><em>Sistemas en Hold temporal hasta normalización.</em></p>
    `;
    const html = await this.renderTemplate('RISK', { title: `⚠️ RISK BREACH ALARM`, content });
    await (await getTransporter()).sendMail({ from: process.env.EMAIL_USER, to: process.env.EMAIL_TO, subject: `⚠️ RISK BREACH DETECTADO`, html }).catch(console.error);
    this.logToArchive('RISK', 'SYSTEM', `Risk Breach: ${message}. Margin: ${currentMargin}`);
  }

  static async sendFleetConfigAlert(config) {
    const content = `
        <table style="width: 100%; text-align: left; color: #ccc;">
            <tr><th>Capital Asignado:</th><td style="color: #32D74B;">$${config.activeCapital?.toLocaleString() || 0} USD</td></tr>
            <tr><th>Modo de Riesgo:</th><td style="color: #FFD60A;">${config.mode || 'N/A'}</td></tr>
            <tr><th>Activos en Radares:</th><td style="color: #0A84FF;">${(config.activeSymbols || []).join(', ')}</td></tr>
            <tr><th>Estado:</th><td style="color: ${config.isRunning ? '#32D74B' : '#FF453A'};">${config.isRunning ? '🚀 OPERATIVO' : '⏸️ PAUSADO'}</td></tr>
            <tr><th>Última Actualización:</th><td>${new Date(config.lastUpdated || Date.now()).toLocaleString()}</td></tr>
        </table>
        <p style="color: #666; margin-top: 15px;"><em>Comando ejecutado por el Comandante Davicho</em></p>
    `;
    const html = await this.renderTemplate('BOOT', { title: '🎛️ FLEET COMMAND - CONFIGURACIÓN ACTUALIZADA', content });
    await (await getTransporter()).sendMail({ from: process.env.EMAIL_USER, to: process.env.EMAIL_TO, subject: '🎛️ [ETHER_OS] Cambio de Mando de Flota', html }).catch(console.error);
    this.logToArchive('BOOT', 'FLEET', `Config updated: Capital $${config.activeCapital}, Mode ${config.mode}, Symbols ${config.activeSymbols?.join(', ')}`);
  }
}
export default EmailAlerts;