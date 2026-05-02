#!/bin/bash
# ═══════════════════════════════════════════════════════════════
# EtherAI AgentTrade OS — Puente de Sincronización BLINDADO
# Pereira (Local) → Frankfurt (158.180.47.254)
# ═══════════════════════════════════════════════════════════════
# USO:        ./scripts/ops/sync-to-frankfurt.sh          (fuego real)
# SIMULACRO:  ./scripts/ops/sync-to-frankfurt.sh --dry-run (ver sin tocar)
# ═══════════════════════════════════════════════════════════════
# ⚠️ PROTECCIONES DE PRODUCCIÓN:
#   - SIN --delete (nunca borra archivos en Frankfurt)
#   - Excluye data/, state/, backups/ (memoria viva del bot)
#   - Excluye *.rdb (dumps de Redis)
#   - Excluye logs/, .env*, node_modules/, .git/
# ═══════════════════════════════════════════════════════════════

set -euo pipefail

REMOTE_USER="ubuntu"
REMOTE_HOST="158.180.47.254"
LOCAL_PATH="/home/davicho/EtherAI_AgentTrade_OS/"
REMOTE_PATH="/home/davicho/EtherAI_AgentTrade_OS/"
PEM_KEY="/home/davicho/EtherAI_AgentTrade_OS/etherai-key.pem"

# Detectar modo: dry-run o fuego real
DRY_RUN=""
MODE_LABEL="🔥 FUEGO REAL"
if [[ "${1:-}" == "--dry-run" || "${1:-}" == "-n" ]]; then
    DRY_RUN="--dry-run"
    MODE_LABEL="🔬 SIMULACRO (Dry-Run) — No se toca nada"
fi

echo "╔══════════════════════════════════════════════════════════════╗"
echo "║  🚀 EtherAI OMNI SYNC BLINDADO — Pereira → Frankfurt       ║"
echo "║  Modo: ${MODE_LABEL}                                        "
echo "╚══════════════════════════════════════════════════════════════╝"
echo ""
echo "📡 Origen:  ${LOCAL_PATH}"
echo "🎯 Destino: ${REMOTE_USER}@${REMOTE_HOST}:${REMOTE_PATH}"
echo "🕐 Inicio:  $(date '+%Y-%m-%d %H:%M:%S %Z')"
echo ""

# Verificar que la clave PEM existe
if [ ! -f "$PEM_KEY" ]; then
    echo "❌ ERROR: No se encontró la clave PEM en: ${PEM_KEY}"
    exit 1
fi

echo "🛡️ PROTECCIONES ACTIVAS:"
echo "   ├─ SIN --delete (nunca borra en Frankfurt)"
echo "   ├─ Excluye: data/ state/ backups/ (memoria del bot)"
echo "   ├─ Excluye: *.rdb (dumps Redis)"
echo "   ├─ Excluye: logs/ .env* (específicos por entorno)"
echo "   ├─ Excluye: node_modules/ .git/ dist/ build/ .next/"
echo "   └─ Excluye: etherai-key.pem* (claves SSH)"
echo ""

if [ -n "$DRY_RUN" ]; then
    echo "🔬 MODO SIMULACRO: Mostrando qué archivos viajarían..."
    echo "   (Ningún archivo será transferido ni modificado)"
    echo ""
fi

rsync -avz --progress ${DRY_RUN} \
    --exclude 'node_modules' \
    --exclude '.git' \
    --exclude 'logs' \
    --exclude '.env*' \
    --exclude 'data' \
    --exclude 'state' \
    --exclude 'backups' \
    --exclude '*.rdb' \
    --exclude 'etherai-key.pem' \
    --exclude 'etherai-key.pem.txt' \
    --exclude '*.log' \
    --exclude 'dist' \
    --exclude 'build' \
    --exclude '.next' \
    --exclude 'dump.rdb' \
    -e "ssh -i ${PEM_KEY} -o StrictHostKeyChecking=no -o ConnectTimeout=10" \
    "${LOCAL_PATH}" \
    "${REMOTE_USER}@${REMOTE_HOST}:${REMOTE_PATH}"

SYNC_EXIT=$?

echo ""
if [ $SYNC_EXIT -eq 0 ]; then
    if [ -n "$DRY_RUN" ]; then
        echo "╔══════════════════════════════════════════════════════════════╗"
        echo "║  🔬 SIMULACRO COMPLETADO                                    ║"
        echo "║  👆 Arriba están los archivos que viajarían a Frankfurt.     ║"
        echo "║  Los datos de producción (data, state, backups) están a      ║"
        echo "║  salvo — NO serán tocados.                                   ║"
        echo "║                                                              ║"
        echo "║  ✅ Si la lista se ve bien, ejecuta sin --dry-run:           ║"
        echo "║     ./scripts/ops/sync-to-frankfurt.sh                       ║"
        echo "╚══════════════════════════════════════════════════════════════╝"
    else
        echo "╔══════════════════════════════════════════════════════════════╗"
        echo "║  ✅ SINCRONIZACIÓN COMPLETADA                                ║"
        echo "║  El código está sincronizado. Los datos de producción        ║"
        echo "║  (data, state, backups, Redis) están 100% intactos.          ║"
        echo "║  🕐 Fin: $(date '+%Y-%m-%d %H:%M:%S %Z')                            ║"
        echo "╚══════════════════════════════════════════════════════════════╝"
    fi
else
    echo "❌ ERROR: La sincronización falló con código: ${SYNC_EXIT}"
    exit $SYNC_EXIT
fi

echo ""
echo "💡 Comandos útiles post-sync:"
echo "   Reiniciar PM2:  ssh -i ${PEM_KEY} ${REMOTE_USER}@${REMOTE_HOST} 'cd ${REMOTE_PATH}backend && pm2 reload ecosystem.config.cjs --update-env'"
echo "   Ver status PM2:  ssh -i ${PEM_KEY} ${REMOTE_USER}@${REMOTE_HOST} 'pm2 status'"
