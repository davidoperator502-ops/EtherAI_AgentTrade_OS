#!/bin/bash
# ===================================================================
# FLEET COMMAND - Backup Script
# EtherAI AgentTrade OS - V89.1
# ===================================================================

set -e

BACKUP_DIR="./backups/fleet-$(date +%Y%m%d-%H%M%S)"

echo "💾 FLEET COMMAND - BACKUP"
echo "========================="

mkdir -p "$BACKUP_DIR"

# Backup de archivos de datos
if [ -d "backend/data" ]; then
    echo "Copiando archivos de datos..."
    cp -r backend/data/fleet*.json "$BACKUP_DIR/" 2>/dev/null || true
    echo "✅ Archivos copiados a $BACKUP_DIR"
else
    echo "⚠️ No se encontró directorio de datos"
fi

# Mostrar contenido
echo ""
echo "📁 Contenido del backup:"
ls -la "$BACKUP_DIR"

# Crear archivo de metadata
cat > "$BACKUP_DIR/metadata.json" << EOF
{
    "version": "V89.1",
    "timestamp": "$(date -Iseconds)",
    "hostname": "$(hostname)",
    "backupDir": "$BACKUP_DIR"
}
EOF

echo ""
echo "✅ Backup completado: $BACKUP_DIR"
