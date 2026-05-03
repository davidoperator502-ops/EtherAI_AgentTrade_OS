#!/bin/bash
# ETHERAI BACKUP DAEMON v1.0
# Se ejecuta vía cron a medianoche.
# Realiza backup de estado neural (Redis) y persistencia (Data).

BACKUP_DIR="/home/ubuntu/backups"
DATA_DIR="/home/ubuntu/EtherAI_AgentTrade_OS/backend/data"
REDIS_DUMP="/var/lib/redis/dump.rdb"
DATE=$(date +"%Y-%m-%d_%H-%M-%S")
BACKUP_FILE="etherai_backup_${DATE}.tar.gz"

echo "[BACKUP] Iniciando secuencia de respaldo EtherAI..."

# 1. Crear directorio si no existe
mkdir -p ${BACKUP_DIR}

# 2. Forzar volcado seguro a disco de Redis
echo "[BACKUP] Forzando BGSAVE en Redis..."
redis-cli BGSAVE
sleep 5 # Esperar a que el volcado termine

# 3. Empaquetar todo
echo "[BACKUP] Empaquetando data y redis..."
if [ -f "$REDIS_DUMP" ]; then
    sudo cp $REDIS_DUMP /tmp/dump.rdb.backup
    sudo chown ubuntu:ubuntu /tmp/dump.rdb.backup
    tar -czf ${BACKUP_DIR}/${BACKUP_FILE} -C ${DATA_DIR} . -C /tmp dump.rdb.backup
    rm /tmp/dump.rdb.backup
else
    tar -czf ${BACKUP_DIR}/${BACKUP_FILE} -C ${DATA_DIR} .
fi

# 4. Limpieza de backups antiguos (+15 días)
echo "[BACKUP] Limpiando backups de más de 15 días..."
find ${BACKUP_DIR} -name "etherai_backup_*.tar.gz" -mtime +15 -exec rm {} \;

echo "[BACKUP] ¡Respaldo completado! -> ${BACKUP_DIR}/${BACKUP_FILE}"
