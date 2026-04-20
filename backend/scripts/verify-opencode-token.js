#!/usr/bin/env node
/**
 * EtherAI v7.1 - Verificador de Token OpenCode
 * Ejecutar: node scripts/verify-opencode-token.js
 */

import chalk from 'chalk';

console.log(chalk.cyan.bold('╔══════════════════════════════════════════════════════════════════════╗'));
console.log(chalk.cyan.bold('║       VERIFICADOR DE TOKEN OPENCOD - ETHERAI v7.1          ║'));
console.log(chalk.cyan.bold('╚══════════════════════════════════════════════════════════════════════╝'));
console.log('');

// Verificar auth.json
const authPath = '/home/davicho/.local/share/opencode/auth.json';
let authContent;

try {
  const fs = await import('fs');
  authContent = JSON.parse(fs.readFileSync(authPath, 'utf8'));
} catch (e) {
  console.log(chalk.red('❌ No se pudo leer auth.json'));
  process.exit(1);
}

console.log(chalk.gray('📄 Configuración actual:'));
console.log('');

// Verificar cada provider
const providers = ['openai', 'opencode', 'opencode-go'];
let issues = 0;

for (const provider of providers) {
  if (authContent[provider]) {
    const key = authContent[provider].key || '';
    const isValid = key.startsWith('sk-') && key.length > 20;
    
    if (provider === 'opencode' || provider === 'opencode-go') {
      // Verificar que sea el token correcto de OpenCode
      if (key.startsWith('sk-XMOK')) {
        console.log(chalk.red('❌ ') + provider + ': ' + chalk.red('Token INCORRECTO (es de OpenAI)'));
        issues++;
      } else if (key.startsWith('sk-OC-')) {
        console.log(chalk.green('✅ ') + provider + ': Token CORRECTO');
      } else {
        console.log(chalk.yellow('⚠️  ') + provider + ': Formato desconocido');
      }
    } else {
      console.log(chalk.green('✅ ') + provider + ': OK');
    }
  } else {
    console.log(chalk.yellow('⚠️  ') + provider + ': No configurado');
  }
}

console.log('');

if (issues > 0) {
  console.log(chalk.yellow('═════════════════════════════════════════════════════════════════════'));
  console.log(chalk.yellow('⚠️  CORRECCIÓN REQUERIDA'));
  console.log(chalk.yellow('═════════════════════════════════════════════════════════════════════'));
  console.log('');
  console.log('El token de OpenCode debe obtenerse desde:');
  console.log(chalk.cyan('  https://opencode.ai/dashboard'));
  console.log('');
  console.log('El token correcto comienza con:');
  console.log(chalk.green('  sk-OC-'));
  console.log('');
  console.log('Para actualizar el token:');
  console.log('  1. Ve a https://opencode.ai/dashboard');
  console.log('  2. Genera un nuevo API token');
  console.log('  3. Copia el archivo: ' + chalk.cyan(authPath));
  console.log('  4. Actualiza el campo "opencode.key"');
  console.log('');
} else {
  console.log(chalk.green('✅ Todos los tokens están correctamente configurados'));
}

console.log('');
process.exit(issues > 0 ? 1 : 0);