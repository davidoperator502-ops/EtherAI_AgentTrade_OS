// Morning Report Agent - ETHERAI v2.7
// Envía reporte matutino a las 6:00 AM hora Frankfurt

const { execSync } = require('child_process');
const nodemailer = require('nodemailer');

const EMAIL_USER = process.env.EMAIL_USER || 'davicho4522@gmail.com';
const EMAIL_PASS = process.env.EMAIL_APP_PASSWORD || '';
const COMMANDER_EMAIL = process.env.COMMANDER_EMAIL || 'davicho4522@gmail.com';

let transporter = null;

async function initMailer() {
    if (!EMAIL_USER || !EMAIL_PASS) {
        console.log('[MORNING REPORT] ⚠️ Email no configurado');
        return false;
    }
    
    transporter = nodemailer.createTransport({
        service: 'gmail',
        auth: { user: EMAIL_USER, pass: EMAIL_PASS }
    });
    
    console.log('[MORNING REPORT] ✅ Mailer inicializado');
    return true;
}

async function sendMorningReport() {
    const now = new Date();
    const dateStr = now.toLocaleString('es-CO', { timeZone: 'America/Bogota' });
    
    let report = `[ETHERAI v2.7 — REPORTE MATUTINO]
==========================================
Fecha: ${dateStr}

ESTADO DEL ENJAMBRE:
`;
    
    try {
        const pm2List = execSync('pm2 jlist').toString();
        const agents = JSON.parse(pm2List);
        const online = agents.filter(a => a.pm2_env?.status === 'online').length;
        const stopped = agents.filter(a => a.pm2_env?.status === 'stopped').length;
        
        report += `   - Online: ${online}/27 agentes
   - Detenidos: ${stopped}

TRADING ACTIVO:
`;
        
        const envFile = execSync('cat /home/ubuntu/home/opc/etherai/backend/.env').toString();
        const liveMatch = envFile.match(/ENABLE_REAL_TRADING=(.*)/);
        const symbolsMatch = envFile.match(/TARGET_SYMBOLS=(.*)/);
        
        report += `   - Modo: ${liveMatch ? liveMatch[1] : 'unknown'}
   - Simbolos: ${symbolsMatch ? symbolsMatch[1] : 'unknown'}

ULTIMOS TRADES:
`;
        
        try {
            const trades = execSync('redis-cli LRANGE trades:history 0 4').toString();
            report += trades.slice(0, 500);
        } catch (e) {
            report += '   Sin trades en Redis';
        }
        
        report += `

SENTINEL: ACTIVO
Proximo reporte: Manana 6:00 AM
`;
        
        if (transporter) {
            await transporter.sendMail({
                from: `EtherAI Morning <${EMAIL_USER}>`,
                to: COMMANDER_EMAIL,
                subject: `ETHERAI v2.7 — REPORTE MATUTINO ${dateStr}`,
                text: report
            });
            console.log('[MORNING REPORT] 📧 Reporte enviado');
        }
        
    } catch (e) {
        console.error('[MORNING REPORT] Error:', e.message);
    }
}

async function main() {
    console.log('Morning Report Agent iniciado');
    
    const mailReady = await initMailer();
    
    // Enviar primer reporte en 5 segundos (para pruebas)
    setTimeout(sendMorningReport, 5000);
    
    // Luego cada 24 horas
    setInterval(sendMorningReport, 24 * 60 * 60 * 1000);
}

main().catch(console.error);