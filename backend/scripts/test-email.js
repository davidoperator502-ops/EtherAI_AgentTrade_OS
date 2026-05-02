#!/usr/bin/env node
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// 📧 EMAIL SENTINEL — Test Script
// Usage: node scripts/test-email.js
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load env from backend root
dotenv.config({ path: path.resolve(__dirname, '..', '.env.local') });
dotenv.config({ path: path.resolve(__dirname, '..', '.env.secrets'), override: true });

import emailSentinel from '../src/utils/emailSentinel.js';

console.log('╔═══════════════════════════════════════════════╗');
console.log('║  📧 EMAIL SENTINEL — TEST DE CONECTIVIDAD     ║');
console.log('╚═══════════════════════════════════════════════╝');
console.log('');
console.log(`GMAIL_USER:       ${process.env.GMAIL_USER || process.env.EMAIL_USER || '❌ NOT SET'}`);
console.log(`GMAIL_APP_PASS:   ${(process.env.GMAIL_APP_PASS || process.env.EMAIL_APP_PASSWORD) ? '✅ SET (hidden)' : '❌ NOT SET'}`);
console.log(`COMMANDER_EMAIL:  ${process.env.COMMANDER_EMAIL || '(will use GMAIL_USER)'}`);
console.log('');

(async () => {
  try {
    console.log('📤 Enviando email de prueba...');
    const result = await emailSentinel.sendTest();
    
    if (result) {
      console.log('');
      console.log('✅ ¡EMAIL ENVIADO EXITOSAMENTE!');
      console.log('📬 Revisa tu bandeja de entrada (y spam).');
    } else {
      console.log('');
      console.log('❌ No se pudo enviar el email.');
      console.log('   Verifica que GMAIL_USER y GMAIL_APP_PASS estén configurados en .env.local');
    }
  } catch (err) {
    console.error('❌ Error:', err.message);
  }
  
  // Give nodemailer pool time to flush
  setTimeout(() => process.exit(0), 3000);
})();
