import nodemailer from 'nodemailer';
import dotenv from 'dotenv';
import { fileURLToPath } from 'url';
import path from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load env from backend root, not from CWD (PM2 cwd may differ)
dotenv.config({ path: path.resolve(__dirname, '..', '.env.local') });
dotenv.config({ path: path.resolve(__dirname, '..', '.env') });

// SILENT MODE: Si está en true, NO se envían correos (solo trades via AlertAgent)
const SILENT_MODE = process.env.SILENT_MODE === 'true' || false;

let transporter = null;

function getTransporter() {
    if (!transporter) {
        if (!process.env.EMAIL_USER || !process.env.EMAIL_APP_PASSWORD) {
            console.warn('[EMAIL FORTRESS] ⚠️ EMAIL_USER or EMAIL_APP_PASSWORD not set — emails disabled');
            return null;
        }
        transporter = nodemailer.createTransport({
            service: process.env.EMAIL_SERVICE || 'gmail',
            auth: {
                user: process.env.EMAIL_USER,
                pass: process.env.EMAIL_APP_PASSWORD
            }
        });
    }
    return transporter;
}

export const sendPhalanxAlert = async (subject, text, html = null) => {
    return; // [NEUTRALIZED] Anti-Spam Torniquet
    // SILENCIADOR TÁCTICO: Ignorar si SILENT_MODE está activo
    if (SILENT_MODE) {
        console.log(`[SILENCIADOR] 📧 Silenciado (SILENT_MODE): ${subject}`);
        return;
    }
    
    try {
        const t = getTransporter();
        if (!t) {
            console.log(`[EMAIL FORTRESS] 📧 Email simulado (sin credenciales): ${subject}`);
            return;
        }

        const mailOptions = {
            from: `"Phalanx V243.0" <${process.env.EMAIL_USER}>`,
            to: process.env.COMMANDER_EMAIL,
            subject: `🔴 [PHALANX] ${subject}`,
            text,
            ...(html && { html })
        };

        await t.sendMail(mailOptions);
        console.log(`[EMAIL FORTRESS] 📧 Alerta enviada: ${subject}`);
    } catch (error) {
        const code = error.responseCode;
        const isAuthError = code === 535 || error.message.includes('Invalid login');
        const isTransient = code === 421 || code === 429 || code === 503;
        
        console.error(`[EMAIL FORTRESS] ❌ Error: ${error.message}`);
        
        if (!isAuthError && isTransient) {
            console.log('[EMAIL FORTRESS] 🔄 Reintentando en 5s (error transitorio)...');
            await new Promise(r => setTimeout(r, 5000));
            return sendPhalanxAlert(subject, text, html);
        }
        
        if (isAuthError) {
            console.log('[EMAIL FORTRESS] 🛡️ Error de auth — NO se reintenta (credenciales bloqueadas)');
        }
    }
};

export const testEmail = async () => {
    await sendPhalanxAlert(
        "TEST - FORTRESS ACTIVADA",
        "✅ El enjambre te está hablando por correo. ¡La bestia está despierta!",
        `<h2>✅ Phalanx V243.0 ONLINE</h2><p>Correo de prueba enviado con éxito.</p>`
    );
};