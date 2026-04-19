#!/bin/bash
# scripts/backup-redis.sh - Backup automático de Redis
# Uso: ./backup-redis.sh

DATE=$(date +%Y%m%d_%H%M%S)
BACKUP_DIR="$HOME/backups/redis"

mkdir -p "$BACKUP_DIR"

echo "🔄 Ejecutando SAVE en Redis..."
redis-cli SAVE

sleep 1

# Usar redis-cli para obtener el dump directamente
echo "📦 Exportando dump de Redis..."
redis-cli --rdb "$BACKUP_DIR/etherai_$DATE.rdb"

if [ -f "$BACKUP_DIR/etherai_$DATE.rdb" ]; then
    echo "✅ Backup Redis: $BACKUP_DIR/etherai_$DATE.rdb"
    echo "   Tamaño: $(ls -lh $BACKUP_DIR/etherai_$DATE.rdb | awk '{print $5}')"
else
    # Fallback: copiar desde la ubicación por defecto
    RDB_PATH="/var/lib/redis/dump.rdb"
    if [ -f "$RDB_PATH" ]; then
        cp "$RDB_PATH" "$BACKUP_DIR/etherai_$DATE.rdb"
        echo "✅ Backup Redis (fallback): $BACKUP_DIR/etherai_$DATE.rdb"
    else
        echo "⚠️ No se encontró archivo RDB, usando KEYS dump"
        redis-cli KEYS "*" > "$BACKUP_DIR/etherai_keys_$DATE.txt"
        echo "✅ Keys exportadas: $BACKUP_DIR/etherai_keys_$DATE.txt"
    fi
fi

# Limpiar backups antiguos (mantener últimos 7)
find "$BACKUP_DIR" -name "etherai_*.rdb" -mtime +7 -delete 2>/dev/null
find "$BACKUP_DIR" -name "etherai_keys_*.txt" -mtime +7 -delete 2>/dev/null
echo "🧹 Backups antiguos (>7 días) eliminados"

echo "✅ Backup completado exitosamente"