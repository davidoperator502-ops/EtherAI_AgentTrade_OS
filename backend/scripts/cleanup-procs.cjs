/**
 * ETHERAI FORESIGHT - PROCESS CLEANUP
 * ====================================
 * Limpia procesos con altos restarts y verifica estados.
 */

const { execSync } = require('child_process');

console.log('╔══════════════════════════════════════════════════════════════════════╗');
console.log('║           🧹 ETHERAI PROCESS CLEANUP                            ║');
console.log('╚══════════════════════════════════════════════════════════════════════╝\n');

// Get PM2 processes
const jlist = JSON.parse(execSync('pm2 jlist', { encoding: 'utf8' }));

console.log('Procesos con altos restarts:\n');

let cleaned = 0;

for (const proc of jlist) {
    const restarts = proc.pm2_env?.restart_time || 0;
    const status = proc.pm2_env?.status || 'unknown';
    const name = proc.name;
    
    if (restarts > 100 && status === 'online') {
        console.log(`⚠️  ${name}: ${restarts} restarts - OK (online)`);
    } else if (status === 'errored' || status === 'stopped') {
        console.log(`🗑️  ${name}: ${status} - ELIMINAR?`);
        
        // Ask to delete
        try {
            execSync(`pm2 delete ${name}`, { stdio: 'ignore' });
            console.log(`   ✅ Eliminado`);
            cleaned++;
        } catch (e) {
            console.log(`   ❌ Error: ${e.message}`);
        }
    }
}

console.log(`\n✅ Limpieza completada: ${cleaned} procesos eliminados\n`);

// Show current status
console.log('Estado actual del enjambre:\n');
execSync('pm2 status | grep -E "EtherAI|wf-"', { stdio: 'inherit' });