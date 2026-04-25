#!/bin/bash
# ═══════════════════════════════════════════════════════════════════
# 🛡️  ETHERAI OMNI-SHIELD — Redis Hardening Script
# 
# Activa la persistencia AOF (Append Only File) en Redis para
# garantizar que los datos sobrevivan reinicios del VPS.
#
# USO: bash scripts/redis-harden.sh
# (Ejecutar una única vez en el servidor Frankfurt)
# ═══════════════════════════════════════════════════════════════════

set -e

echo "═══════════════════════════════════════════════════════════════"
echo "🛡️  REDIS HARDENING — Base de Datos a Prueba de Balas"
echo "═══════════════════════════════════════════════════════════════"
echo ""

# Verificar que redis-cli está disponible
if ! command -v redis-cli &> /dev/null; then
    echo "❌ redis-cli no encontrado. Instálalo con: sudo apt install redis-tools"
    exit 1
fi

# Verificar conectividad
echo "📡 Verificando conexión a Redis..."
if ! redis-cli PING > /dev/null 2>&1; then
    echo "❌ No se pudo conectar a Redis en 127.0.0.1:6379"
    exit 1
fi
echo "✅ Redis conectado"
echo ""

# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
# 1. Activar AOF (Append Only File)
# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
echo "1️⃣  Activando AOF persistence..."
redis-cli CONFIG SET appendonly yes
echo "   ✅ appendonly = yes"

# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
# 2. Configurar fsync cada segundo (balance entre seguridad y rendimiento)
# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
echo "2️⃣  Configurando fsync policy..."
redis-cli CONFIG SET appendfsync everysec
echo "   ✅ appendfsync = everysec"

# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
# 3. Configurar auto-rewrite del AOF (cuando crece >100% del tamaño original)
# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
echo "3️⃣  Configurando auto-rewrite AOF..."
redis-cli CONFIG SET auto-aof-rewrite-percentage 100
redis-cli CONFIG SET auto-aof-rewrite-min-size 64mb
echo "   ✅ auto-aof-rewrite-percentage = 100"
echo "   ✅ auto-aof-rewrite-min-size = 64mb"

# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
# 4. Mantener también RDB snapshots como backup secundario
# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
echo "4️⃣  Asegurando RDB snapshots..."
redis-cli CONFIG SET save "900 1 300 10 60 10000"
echo "   ✅ RDB: 900s/1key, 300s/10keys, 60s/10000keys"

# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
# 5. Configurar maxmemory policy (evicción de keys si la RAM se llena)
# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
echo "5️⃣  Configurando maxmemory policy..."
redis-cli CONFIG SET maxmemory-policy allkeys-lru
echo "   ✅ maxmemory-policy = allkeys-lru"

# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
# 6. Persistir la configuración al archivo redis.conf
# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
echo "6️⃣  Persistiendo configuración a redis.conf..."
REWRITE_RESULT=$(redis-cli CONFIG REWRITE 2>&1)
if echo "$REWRITE_RESULT" | grep -q "OK"; then
    echo "   ✅ Configuración persistida en redis.conf"
else
    echo "   ⚠️  CONFIG REWRITE no soportado (la config vive solo en runtime)"
    echo "      Para hacerlo permanente, edita manualmente /etc/redis/redis.conf"
fi

echo ""
echo "═══════════════════════════════════════════════════════════════"
echo "📊 VERIFICACIÓN FINAL"
echo "═══════════════════════════════════════════════════════════════"
echo ""

# Verificar todo
AOF=$(redis-cli CONFIG GET appendonly | tail -1)
FSYNC=$(redis-cli CONFIG GET appendfsync | tail -1)
REWRITE_PCT=$(redis-cli CONFIG GET auto-aof-rewrite-percentage | tail -1)
REWRITE_SIZE=$(redis-cli CONFIG GET auto-aof-rewrite-min-size | tail -1)
MEM_POLICY=$(redis-cli CONFIG GET maxmemory-policy | tail -1)

echo "  appendonly:              $AOF"
echo "  appendfsync:             $FSYNC"
echo "  auto-aof-rewrite-pct:    $REWRITE_PCT%"
echo "  auto-aof-rewrite-size:   $REWRITE_SIZE"
echo "  maxmemory-policy:        $MEM_POLICY"

# Info de persistencia
echo ""
echo "📊 Redis Persistence Info:"
redis-cli INFO persistence | grep -E "aof_enabled|aof_current_size|rdb_last_save_time|rdb_changes_since_last_save" | sed 's/^/  /'

echo ""
echo "═══════════════════════════════════════════════════════════════"
if [ "$AOF" = "yes" ]; then
    echo "✅ REDIS BLINDADO — Los datos sobrevivirán reinicios del VPS"
else
    echo "❌ FALLO — AOF no se activó correctamente"
fi
echo "═══════════════════════════════════════════════════════════════"
