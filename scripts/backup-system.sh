#!/bin/bash
# scripts/backup-system.sh - Backup del sistema EtherAI

DATE=$(date +%Y%m%d_%H%M%S)
BACKUP_DIR="/home/davicho/EtherAI_AgentTrade_OS/backups"
mkdir -p "$BACKUP_DIR"

echo "╔════════════════════════════════════════════════════════════════════════════════════════════╗"
echo "║ 💾 ETHERAI AGENTTRADE OS - BACKUP COMPLETO                                                 ║"
echo "║ 📅 $(date '+%Y-%m-%d %H:%M:%S')                                                                    ║"
echo "╚════════════════════════════════════════════════════════════════════════════════════════════╝"

# 1. Backup PM2
echo ""
echo "1️⃣  Guardando estado PM2..."
pm2 save > /dev/null 2>&1
echo "   ✅ Estado PM2 guardado"

# 2. Backup Redis
echo ""
echo "2️⃣  Exportando datos de Redis..."
redis-cli --scan --pattern "current_price:*" > "$BACKUP_DIR/prices_$DATE.txt" 2>/dev/null
redis-cli --scan --pattern "prediction:*" > "$BACKUP_DIR/predictions_$DATE.txt" 2>/dev/null
redis-cli --scan --pattern "hot:*" > "$BACKUP_DIR/hot_$DATE.txt" 2>/dev/null
echo "   ✅ Datos exportados"

# 3. Backup configuración
echo ""
echo "3️⃣  Guardando configuración..."
cp /home/davicho/EtherAI\ AgentTrade\ OS/backend/.env.local "$BACKUP_DIR/.env_$DATE.local" 2>/dev/null
echo "   ✅ Configuración guardada"

# 4. Backup estado de agentes
echo ""
echo "4️⃣  Guardando estado de agentes..."
pm2 jlist > "$BACKUP_DIR/pm2_state_$DATE.json" 2>/dev/null
echo "   ✅ Estado de agentes guardado"

# 5. Backup logs recientes
echo ""
echo "5️⃣  Comprimiendo logs..."
tar -czf "$BACKUP_DIR/logs_$DATE.tar.gz" /home/davicho/.pm2/logs/*.log 2>/dev/null
echo "   ✅ Logs comprimidos"

# 6. Métricas del sistema
echo ""
echo "6️⃣  Guardando métricas..."
echo "=== SYSTEM METRICS $DATE ===" > "$BACKUP_DIR/metrics_$DATE.txt"
echo "" >> "$BACKUP_DIR/metrics_$DATE.txt"
echo "PM2:" >> "$BACKUP_DIR/metrics_$DATE.txt"
pm2 list >> "$BACKUP_DIR/metrics_$DATE.txt" 2>&1
echo "" >> "$BACKUP_DIR/metrics_$DATE.txt"
echo "Redis Keys:" >> "$BACKUP_DIR/metrics_$DATE.txt"
redis-cli DBSIZE >> "$BACKUP_DIR/metrics_$DATE.txt"
echo "" >> "$BACKUP_DIR/metrics_$DATE.txt"
echo "System:" >> "$BACKUP_DIR/metrics_$DATE.txt"
free -h >> "$BACKUP_DIR/metrics_$DATE.txt"
echo "   ✅ Métricas guardadas"

# Resumen
echo ""
echo "╔════════════════════════════════════════════════════════════════════════════════════════════╗"
echo "║ 📦 BACKUP COMPLETADO                                                                        ║"
echo "╚════════════════════════════════════════════════════════════════════════════════════════════╝"
echo ""
echo "📁 Archivos guardados en: $BACKUP_DIR"
echo ""
ls -la "$BACKUP_DIR" | tail -10
echo ""
echo "✅ Para restaurar: pm2 resurrect" 
echo "✅ Para ver backups: ls $BACKUP_DIR"