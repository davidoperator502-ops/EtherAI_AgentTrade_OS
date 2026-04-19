import nodemailer from 'nodemailer';
import cron from 'node-cron';
import { getIgnitionTemplate } from './src/core/emailTemplates.js';
import { exec } from 'child_process';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const soundPath = path.resolve(__dirname, 'sounds');

let transporter = null;
let mlPredictor = null;
let sentimentEngine = null;

let lastEntryEmailTime = 0;
let lastExitEmailTime = 0;
const EMAIL_COOLDOWN_MS = 10000;

export function initMailer(predictor, sentiment) {
    mlPredictor = predictor;
    sentimentEngine = sentiment;
    
    if (process.env.EMAIL_PASS) {
        transporter = nodemailer.createTransport({
            service: 'gmail',
            auth: {
                user: 'davicho4522@gmail.com',
                pass: process.env.EMAIL_PASS
            }
        });
        console.log('[HEIMDALL] ✅ Transportador de correo configurado');
    } else {
        console.warn('[HEIMDALL] ⚠️ EMAIL_PASS no configurado - correos deshabilitados');
    }
}

export async function sendEmail(subject, html) {
    if (!transporter) {
        console.log(`[HEIMDALL] Email simulado: ${subject}`);
        return;
    }
    
    try {
        await transporter.sendMail({
            from: '"Skynet Quant" <davicho4522@gmail.com>',
            to: 'davicho4522@gmail.com',
            subject,
            html
        });
        console.log(`[HEIMDALL] 📧 Enviado: ${subject}`);
    } catch (e) {
        console.error(`[HEIMDALL] ❌ Error email:`, e.message);
    }
}

export async function generateAndSendBriefing(marketData, stateData) {
    let sentiment = { score: 0, label: 'NEUTRAL' };
    let mlProb = 50;
    
    if (sentimentEngine) {
        sentiment = await sentimentEngine.getCurrentSentiment();
    }
    
    if (mlPredictor && marketData) {
        mlProb = mlPredictor.predict({
            rsi: marketData.rsi,
            emaDistance: marketData.emaDist,
            adx: marketData.adx,
            atr: marketData.atr,
            sentimentScore: sentiment.score
        });
    }

    const html = getIgnitionTemplate(marketData, stateData, sentiment, mlProb, 75);
    
    await sendEmail(`🚀 [SKYNET v6.0] Desperté — Briefing v99.1 (${mlProb}% confianza)`, html);
}

export function initCron(getMarketDataFn, getStateFn) {
    cron.schedule('0 8 * * *', () => {
        console.log('[HEIMDALL] 📊 Generando briefing matutino...');
        generateAndSendBriefing(getMarketDataFn(), getStateFn());
    }, {
        timezone: 'America/Bogota'
    });
    console.log('[HEIMDALL] ✅ Cron activado a las 8:00 AM Bogotá');
}

export function notifyTrade(trade) {
    const typeEmoji = trade.side === 'buy' ? '🟢 COMPRA' : '🔴 VENTA';
    const subject = `${typeEmoji} - ${trade.symbol}`;
    
    const html = `
        <div style="font-family: Arial; background:#111; color:#0f0; padding:20px; border-radius:10px;">
            <h2>${typeEmoji} SHADOW</h2>
            <table style="width:100%; color:#fff; background:#222; padding:10px;">
                <tr><td>Símbolo:</td><td><b>${trade.symbol}</b></td></tr>
                <tr><td>Tipo:</td><td>${trade.side.toUpperCase()}</td></tr>
                <tr><td>Tamaño:</td><td>${trade.size}</td></tr>
                <tr><td>Precio:</td><td>$${(trade.price || 0).toFixed(2)}</td></tr>
                <tr><td>PnL Realizado:</td><td style="color:${(trade.profit || 0) >= 0 ? '#0f0' : '#f00'}">$${(trade.profit || 0).toFixed(2)}</td></tr>
            </table>
            <p style="color:#888; margin-top:10px;">Skynet v6.0 - Modo Shadow</p>
        </div>
    `;
    
    sendEmail(subject, html);
}

export async function sendStartupForecast(marketData, stateData, previousState = null) {
    try {
        const sentiment = sentimentEngine ? await sentimentEngine.getCurrentSentiment() : { score: 0, label: 'NEUTRAL' };
        const mlProb = mlPredictor ? mlPredictor.predict({
            rsi: marketData.rsi || 50,
            emaDistance: marketData.emaDist || 0,
            adx: marketData.adx || 25,
            atr: marketData.atr || 0.008,
            sentimentScore: sentiment.score || 0
        }) : 50;

        const confidenceScore = Math.min(98, Math.max(35, Math.round(mlProb * 0.6 + (sentiment.score * 20) + (marketData.adx > 30 ? 15 : 0))));

        const portfolios = stateData?.portfolios || [];
        
        const html = getIgnitionTemplate(marketData, stateData, sentiment, mlProb, confidenceScore);
        
        await sendEmail(`🚀 [SKYNET v6.0] Desperté — Briefing v99.1 (${confidenceScore}% confianza)`, html);
        
        exec(`mpg123 -q "${path.join(soundPath, 'strike.mp3')}" 2>/dev/null`, () => {});
    } catch (err) {
        console.error("[SKYNET Ignition] Error:", err.message);
        await sendEmail("⚠️ [SKYNET] Error en Ignition", `<p>Revisa logs. Error: ${err.message}</p>`);
    }
}

export async function sendWeeklyTacticalForecast(forecastData, omniData) {
    let daysHtml = '';
    forecastData.weeklyOutlook.forEach(day => {
        const color = day.probability > 65 ? '#00ff41' : (day.probability < 40 ? '#ff3333' : '#ffea00');
        const bg = day.day === 'Hoy' ? 'background-color: rgba(0, 255, 65, 0.05);' : '';
        
        daysHtml += `
        <div style="border-left: 4px solid ${color}; padding: 15px; margin-bottom: 15px; background-color: #111; ${bg}">
            <h4 style="margin: 0 0 10px 0; color: #fff; font-size: 18px; display: flex; justify-content: space-between;">
                <span>🗓️ ${day.day}</span>
                <span style="color: ${color};">${day.probability}% Probabilidad Operativa</span>
            </h4>
            <table style="width: 100%; font-size: 13px; color: #ccc;">
                <tr><td style="padding: 4px 0; width: 120px;"><b>Postura Estratégica:</b></td><td style="color:#fff;">${day.posture}</td></tr>
                <tr><td style="padding: 4px 0;"><b>Volatilidad Est.:</b></td><td style="color:#fff;">${day.volatility}</td></tr>
                <tr><td style="padding: 4px 0;"><b>Activos Foco:</b></td><td style="color:#00e5ff;">${day.targetAssets}</td></tr>
                <tr><td style="padding: 8px 0 0 0; border-top: 1px dashed #333;" colspan="2"><b>Orden al Motor:</b> <i>"${day.advice}"</i></td></tr>
            </table>
        </div>`;
    });

    const html = `
    <div style="background-color:#050505; color:#ffffff; padding:30px; font-family: 'Courier New', Courier, monospace; border-top: 5px solid #00e5ff; border-radius: 8px;">
        <h2 style="color:#00e5ff; letter-spacing: 2px; margin-top: 0; text-align: center;">🔭 SKYNET: INTELIGENCIA OPERATIVA AVANZADA</h2>
        
        <div style="background-color:#111; padding: 20px; border-left: 3px solid #ffea00; margin: 25px 0;">
            <h3 style="color:#ffea00; margin-top:0; font-size: 16px;">🌐 CONDICIONES DEL ENTORNO MACRO</h3>
            <p style="margin: 5px 0; color: #ccc;">> Multiplicador de Riesgo: <b style="color:#fff">${omniData.globalMultiplier.toFixed(2)}x</b></p>
            <p style="margin: 5px 0; color: #ccc;">> Nasdaq 100 Impact: <b style="color:#fff">${omniData.nasdaq.toFixed(2)}%</b></p>
            <p style="margin: 5px 0; color: #ccc;">> WTI Oil Impact: <b style="color:#fff">$${omniData.oil.toFixed(2)}</b></p>
            <p style="margin: 5px 0; color: #ccc;">> On-Chain Volume Score: <b style="color:#fff">${omniData.onchainScore}/100</b></p>
        </div>

        <h3 style="color:#00e5ff; margin-top:35px; font-size: 16px; border-bottom: 1px solid #333; padding-bottom: 10px;">📅 MATRIZ DE EJECUCIÓN TÁCTICA (7 DÍAS)</h3>
        ${daysHtml}

        <div style="background-color:#111; padding: 20px; border-left: 3px solid #00ff41; margin-top: 25px;">
            <h3 style="color:#00ff41; margin-top:0; font-size: 16px;">🎯 PROYECCIÓN CUANTITATIVA A 30 DÍAS</h3>
            <p style="color:#ccc; font-size: 14px; line-height: 1.5;">Con el capital base actual y ejecutando la matriz táctica superior, el modelo de Monte Carlo (10,000 iteraciones) proyecta un Valor Esperado (P50) de <b style="color:#00ff41; font-size: 18px;">$${forecastData.monthly.p50.toFixed(2)}</b> para el cierre del ciclo.</p>
        </div>
    </div>
    `;

    try {
        await sendEmail(
            `🔭 Alerta Táctica Skynet | Riesgo: ${omniData.globalMultiplier.toFixed(2)}x`,
            html
        );
        console.log("📧 [MAILER] Dossier profundo enviado con éxito.");
    } catch (e) {
        console.error("⛔ [MAILER] Error enviando dossier profundo:", e);
    }
}

export async function sendTradeOpenAlert(trade, currentBalance) {
    const isLong = trade.side === 'buy';
    const color = isLong ? '#00ff41' : '#ff3333';
    const type = isLong ? 'LONG' : 'SHORT';
    const leverage = trade.leverage || 1;
    const sl = trade.slPrice || null;
    const tp = trade.tpPrice || null;
    const reason = trade.reason || 'Estrategia Skynet 2.0';
    const margin = trade.margin || (trade.entryPrice * trade.size);
    const tierName = trade.tierName || 'Standard';
    const mlConfidence = trade.mlConfidence || 'N/A';
    const usdMargin = trade.usdMargin || margin;
    
    const html = `
    <div style="background-color:#050505; color:#fff; padding:30px; font-family: 'Courier New', monospace; border-top: 5px solid ${color};">
        <h2 style="color:${color}; margin-top: 0;">🎯 PRECISION STRIKE - ORDEN EJECUTADA</h2>
        <p style="color:#aaa;">Operación registrada en el Shadow Engine.</p>
        
        <div style="margin-top:15px; padding:15px; border: 2px solid #ffea00; background:#1a1a1a; border-radius:8px;">
            <p style="margin:0; font-size:14px; color:#ffea00; font-weight:bold;">🎯 TRAMO TÁCTICO: [${tierName}]</p>
            <p style="margin:5px 0 0 0; font-size:24px; font-weight:bold; color:#fff;">$${usdMargin.toLocaleString()} USD</p>
        </div>

        <table style="width:100%; border-collapse:collapse; background:#111; margin-top:20px;">
            <tr><td style="padding:10px; border-bottom:1px solid #333; color:#888;">ACTIVO</td><td style="padding:10px; border-bottom:1px solid #333; font-weight:bold; font-size:18px;">${trade.symbol}</td></tr>
            <tr><td style="padding:10px; border-bottom:1px solid #333; color:#888;">DIRECCIÓN</td><td style="padding:10px; border-bottom:1px solid #333; color:${color}; font-weight:bold;">${type}</td></tr>
            <tr><td style="padding:10px; border-bottom:1px solid #333; color:#888;">CONFIANZA ML</td><td style="padding:10px; border-bottom:1px solid #333; color:#00e5ff; font-weight:bold;">${mlConfidence}%</td></tr>
            <tr><td style="padding:10px; border-bottom:1px solid #333; color:#888;">PRECIO ENTRADA</td><td style="padding:10px; border-bottom:1px solid #333; font-weight:bold;">$${trade.entryPrice.toFixed(2)}</td></tr>
            <tr><td style="padding:10px; border-bottom:1px solid #333; color:#888;">APALANCAMIENTO</td><td style="padding:10px; border-bottom:1px solid #333;">${leverage}x</td></tr>
            <tr><td style="padding:10px; border-bottom:1px solid #333; color:#888;">MARGEN (USD)</td><td style="padding:10px; border-bottom:1px solid #333;">$${margin.toFixed(2)}</td></tr>
            <tr><td style="padding:10px; border-bottom:1px solid #333; color:#888;">STOP LOSS</td><td style="padding:10px; border-bottom:1px solid #333; color:#ff3333;">${sl ? '$'+sl.toFixed(2) : 'OFF'}</td></tr>
            <tr><td style="padding:10px; border-bottom:1px solid #333; color:#888;">TAKE PROFIT</td><td style="padding:10px; border-bottom:1px solid #333; color:#00ff41;">${tp ? '$'+tp.toFixed(2) : 'OFF'}</td></tr>
        </table>

        <div style="margin-top:20px; padding:15px; border-left: 3px solid #ffea00; background:#1a1a1a;">
            <p style="margin:0; font-size:12px; color:#aaa;">MOTIVO DEL MOTOR (ORÁCULO):</p>
            <p style="margin:5px 0 0 0; font-style:italic;">"${reason}"</p>
        </div>
        
        <div style="margin-top:20px; padding:15px; border-left: 3px solid #00e5ff; background:#1a1a1a;">
            <p style="margin:0; font-size:12px; color:#aaa;">BALANCE ACTUAL:</p>
            <p style="margin:5px 0 0 0; font-size:18px; font-weight:bold; color:#00e5ff;">$${currentBalance.toFixed(2)}</p>
        </div>
        <p style="margin-top:20px; font-size:12px; color:#555;">ID: ${trade.id}</p>
    </div>`;

    try {
        const now = Date.now();
        if (now - lastEntryEmailTime < EMAIL_COOLDOWN_MS) {
            console.log(`[HEIMDALL] ⏳ Cooldown Entry - omitting email (${Math.ceil((EMAIL_COOLDOWN_MS - (now - lastEntryEmailTime))/1000)}s remaining)`);
            return;
        }
        lastEntryEmailTime = now;
        
        await sendEmail(
            `🎯 PRECISION STRIKE: ${type} ${trade.symbol} | ${tierName} | $${usdMargin.toLocaleString()} | ML ${mlConfidence}%`,
            html
        );
    } catch (e) { console.error("[MAILER] Error enviando alerta de Entry", e); }
}

export async function sendTradeCloseAlert(trade, currentBalance) {
    const isProfit = trade.realizedPnL >= 0;
    const color = isProfit ? '#00ff41' : '#ff3333';
    const type = trade.side === 'buy' ? 'LONG' : 'SHORT';
    const exitReason = trade.exitReason || 'MANUAL_CLOSE';
    const roe = trade.roe || ((trade.realizedPnL / (trade.entryPrice * trade.size)) * 100);
    const notional = trade.entryPrice * trade.size;
    const totalFees = trade.fee + (notional * 0.001);
    const tierName = trade.tierName || 'Standard';
    const usdMargin = trade.usdMargin || trade.margin || notional;
    const mlConfidence = trade.mlConfidence || 'N/A';
    
    const html = `
    <div style="background-color:#050505; color:#fff; padding:30px; font-family: 'Courier New', monospace; border-top: 5px solid ${color};">
        <h2 style="color:${color}; margin-top: 0;">🎯 PRECISION STRIKE - POSICIÓN LIQUIDADA</h2>
        <p style="color:#aaa;">Motivo de salida: <b>${exitReason}</b></p>
        
        <div style="margin-top:15px; padding:15px; border: 2px solid #ffea00; background:#1a1a1a; border-radius:8px;">
            <p style="margin:0; font-size:14px; color:#ffea00; font-weight:bold;">🎯 TRAMO TÁCTICO: [${tierName}]</p>
            <p style="margin:5px 0 0 0; font-size:14px; color:#888;">CONFIANZA ML: ${mlConfidence}%</p>
        </div>
        
        <div style="text-align:center; padding:20px; background:#111; margin: 20px 0; border: 1px solid #333; border-radius:8px;">
            <p style="margin:0; color:#888; font-size:14px;">PROFIT / LOSS NETO</p>
            <h1 style="margin:10px 0; font-size:40px; color:${color};">${isProfit ? '+' : ''}$${trade.realizedPnL.toFixed(2)}</h1>
            <p style="margin:0; color:#aaa;">Retorno (ROE): ${roe.toFixed(2)}%</p>
        </div>

        <table style="width:100%; border-collapse:collapse; background:#111; font-size:14px;">
            <tr><td style="padding:10px; border-bottom:1px solid #333; color:#888;">ACTIVO</td><td style="padding:10px; border-bottom:1px solid #333; font-weight:bold;">${type} ${trade.symbol}</td></tr>
            <tr><td style="padding:10px; border-bottom:1px solid #333; color:#888;">TRAMO TÁCTICO</td><td style="padding:10px; border-bottom:1px solid #333; color:#ffea00; font-weight:bold;">[${tierName}]</td></tr>
            <tr><td style="padding:10px; border-bottom:1px solid #333; color:#888;">MARGEN RECUPERADO</td><td style="padding:10px; border-bottom:1px solid #333;">$${usdMargin.toLocaleString()} USD</td></tr>
            <tr><td style="padding:10px; border-bottom:1px solid #333; color:#888;">PRECIO ENTRADA</td><td style="padding:10px; border-bottom:1px solid #333;">$${trade.entryPrice.toFixed(2)}</td></tr>
            <tr><td style="padding:10px; border-bottom:1px solid #333; color:#888;">PRECIO SALIDA</td><td style="padding:10px; border-bottom:1px solid #333; font-weight:bold;">$${trade.execPrice.toFixed(2)}</td></tr>
            <tr><td style="padding:10px; border-bottom:1px solid #333; color:#888;">MARGEN INICIAL</td><td style="padding:10px; border-bottom:1px solid #333;">$${notional.toFixed(2)}</td></tr>
            <tr><td style="padding:10px; border-bottom:1px solid #333; color:#888;">COMISIÓN (FEE)</td><td style="padding:10px; border-bottom:1px solid #333; color:#ffea00;">$${trade.fee.toFixed(2)}</td></tr>
            <tr><td style="padding:10px; border-bottom:1px solid #333; color:#888;">COMISIÓN EST. (OKX)</td><td style="padding:10px; border-bottom:1px solid #333; color:#ffea00;">$${(notional * 0.001).toFixed(2)}</td></tr>
            <tr><td style="padding:10px; border-bottom:1px solid #333; color:#888;">TOTAL COMISIONES</td><td style="padding:10px; border-bottom:1px solid #333; color:#ff3333;">$${totalFees.toFixed(2)}</td></tr>
        </table>
        
        <div style="margin-top:20px; padding:15px; border-left: 3px solid #00e5ff; background:#1a1a1a;">
            <p style="margin:0; font-size:12px; color:#aaa;">BALANCE ACTUALIZADO:</p>
            <p style="margin:5px 0 0 0; font-size:18px; font-weight:bold; color:#00e5ff;">$${currentBalance.toFixed(2)}</p>
        </div>
        <p style="margin-top:20px; font-size:12px; color:#555;">ID: ${trade.id}</p>
    </div>`;

    try {
        const now = Date.now();
        if (now - lastExitEmailTime < EMAIL_COOLDOWN_MS) {
            console.log(`[HEIMDALL] ⏳ Cooldown Exit - omitting email (${Math.ceil((EMAIL_COOLDOWN_MS - (now - lastExitEmailTime))/1000)}s remaining)`);
            return;
        }
        lastExitEmailTime = now;
        
        await sendEmail(
            `${isProfit ? '✅ PRECISION WIN' : '❌ PRECISION LOSS'}: ${trade.symbol} | ${tierName} | PnL: $${trade.realizedPnL.toFixed(2)}`,
            html
        );
    } catch (e) { console.error("[MAILER] Error enviando alerta de Exit", e); }
}

export async function sendFleetDailyReport(metrics, fleetConfig, trades) {
    try {
        const modeStats = metrics?.modeStats || {};
        
        let statsHtml = '';
        Object.entries(modeStats).forEach(([mode, data]) => {
            const color = mode === 'Aggressive' ? '#ff453a' : mode === 'Conservative' ? '#0a84ff' : '#ffd60a';
            const pnl = Number(data.pnl || 0);
            statsHtml += `
            <div style="background-color: #111; padding: 15px; margin-bottom: 10px; border-left: 4px solid ${color};">
                <h4 style="margin: 0 0 10px 0; color: ${color};">${mode}</h4>
                <p style="margin: 5px 0; color: #ccc;">Trades: <b style="color: #fff">${data.trades || 0}</b></p>
                <p style="margin: 5px 0; color: ${pnl >= 0 ? '#32d74b' : '#ff453a'};">PnL: <b>${pnl >= 0 ? '+' : ''}$${pnl.toFixed(4)}</b></p>
            </div>`;
        });

        const recentTrades = (trades || []).slice(-5).map(t => `
            <tr>
                <td style="padding: 8px; border-bottom: 1px solid #333;">${t.symbol || 'N/A'}</td>
                <td style="padding: 8px; border-bottom: 1px solid #333;">${t.side || 'N/A'}</td>
                <td style="padding: 8px; border-bottom: 1px solid #333; color: ${(t.realizedPnl || 0) >= 0 ? '#32d74b' : '#ff453a'};">${(t.realizedPnl || 0) >= 0 ? '+' : ''}$${(t.realizedPnl || 0).toFixed(4)}</td>
            </tr>
        `).join('');

        const html = `
        <div style="background-color: #050505; color: #ffffff; padding: 30px; font-family: 'Courier New', monospace; border-top: 5px solid #ffd60a; border-radius: 8px;">
            <h2 style="color: #ffd60a; letter-spacing: 2px; margin-top: 0; text-align: center;">🎛️ FLEET COMMAND - REPORTE DIARIO</h2>
            
            <div style="background-color: #111; padding: 20px; border-left: 3px solid #0a84ff; margin: 25px 0;">
                <h3 style="color: #0a84ff; margin-top: 0; font-size: 16px;">📊 CONFIGURACIÓN ACTUAL</h3>
                <p style="margin: 5px 0; color: #ccc;">Modo: <b style="color: #fff">${fleetConfig?.mode || 'N/A'}</b></p>
                <p style="margin: 5px 0; color: #ccc;">Capital: <b style="color: #fff">$${fleetConfig?.activeCapital?.toLocaleString() || 0}</b></p>
                <p style="margin: 5px 0; color: #ccc;">Activos: <b style="color: #fff">${(fleetConfig?.activeSymbols || []).join(', ') || 'N/A'}</b></p>
                <p style="margin: 5px 0; color: #ccc;">Status: <b style="color: ${fleetConfig?.isRunning ? '#32d74b' : '#ff453a'}">${fleetConfig?.isRunning ? 'ACTIVO' : 'DETENIDO'}</b></p>
            </div>

            <h3 style="color: #ffd60a; margin-top: 35px; font-size: 16px; border-bottom: 1px solid #333; padding-bottom: 10px;">📈 RENDIMIENTO POR MODO</h3>
            ${statsHtml}

            <h3 style="color: #ffd60a; margin-top: 35px; font-size: 16px; border-bottom: 1px solid #333; padding-bottom: 10px;">📋 ÚLTIMOS TRADES</h3>
            <table style="width: 100%; border-collapse: collapse; font-size: 13px;">
                <thead>
                    <tr style="background-color: #111;">
                        <th style="padding: 10px; text-align: left; border-bottom: 2px solid #333;">Símbolo</th>
                        <th style="padding: 10px; text-align: left; border-bottom: 2px solid #333;">Tipo</th>
                        <th style="padding: 10px; text-align: right; border-bottom: 2px solid #333;">PnL</th>
                    </tr>
                </thead>
                <tbody style="color: #ccc;">
                    ${recentTrades || '<tr><td colspan="3" style="padding: 20px; text-align: center;">Sin trades recientes</td></tr>'}
                </tbody>
            </table>

            <div style="margin-top: 30px; padding: 15px; background-color: #111; text-align: center;">
                <p style="color: #666; font-size: 11px; margin: 0;">Generado por FLEET COMMAND V89.1 | EtherAI AgentTrade OS</p>
            </div>
        </div>`;

        await sendEmail('🎛️ [FLEET COMMAND] Reporte Diario - ' + new Date().toLocaleDateString('es-CO'), html);
        console.log('[FLEET] 📧 Reporte diario enviado');
    } catch (e) {
        console.error('[FLEET] Error enviando reporte diario:', e.message);
    }
}
