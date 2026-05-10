const Redis = require('ioredis');
const dotenv = require('dotenv');
const path = require('path');

// Cargar variables de entorno
dotenv.config({ path: path.join(__dirname, '../.env.local') });

async function cleanTestSym() {
  const redis = new Redis({
    host: process.env.REDIS_HOST || '127.0.0.1',
    port: process.env.REDIS_PORT || 6379,
  });

  console.log('🚀 Iniciando limpieza de TESTSYM...');
  const MODE_PREFIX = (process.env.EXECUTOR_MODE || 'LIVE').toLowerCase();
  const sets = [`executor:${MODE_PREFIX}:open_trades`];
  
  for (const set of sets) {
    const members = await redis.smembers(set);
    let removedCount = 0;
    
    for (const member of members) {
      if (member.includes('TESTSYM')) {
        await redis.srem(set, member);
        removedCount++;
        console.log(`✅ Removido de ${set}: ${member}`);
      }
    }
    console.log(`📊 Total removidos de ${set}: ${removedCount}`);
  }

  // Buscar y eliminar llaves que contengan TESTSYM
  const keys = await redis.keys('executor:*:order:*TESTSYM*');
  for (const key of keys) {
    await redis.del(key);
    console.log(`🗑️ Llave eliminada: ${key}`);
  }

  console.log('✨ Limpieza de TESTSYM completada.');
  process.exit(0);
}

cleanTestSym().catch(err => {
  console.error('❌ Error:', err);
  process.exit(1);
});
