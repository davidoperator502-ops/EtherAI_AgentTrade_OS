#!/bin/bash

/**
 * ═══════════════════════════════════════════════════════════════════════════
 * ETHERAI DEPLOYMENT COMMANDER v1.0
 * ═══════════════════════════════════════════════════════════════════════════
 * PROPÓSITO: Sincronizar código local con el Nodo Frankfurt y reiniciar.
 * ROL: Chief DevOps Architect.
 * ═══════════════════════════════════════════════════════════════════════════
 */

# Configuración de Destino
REMOTE_USER="ubuntu"
REMOTE_IP="158.180.47.254"
REMOTE_DIR="/home/ubuntu/EtherAI_AgentTrade_OS"

# Procesos incluidos en restart:
#   EtherAI-Executor-LIVE   → engine/executorAgent.js (ghostSniperEntry + Fee Savings)
#   EtherAI-SmartLiveFire   → agents/executorAgent.js (mirror)
#   EtherAI-RiskManager     → riskManager.js
#   EtherAI-Backend         → server.js + reaperEngine.js (proxy + Reaper closes)
#   EtherAI-Panopticon      → telemetry-api.js (ghost-sniper endpoint)
#   EtherAI-Dashboard       → frontend (GhostSniperWidget + Reaper Audit)
#
# Redis keys deployed:
#   metrics:ghost_maker_attempts / fills / rejections / fallbacks / aborts / skips
#   metrics:ghost_saved_fees_usd
#   metrics:reaper_tp_maker_closes / sl_market_closes / timeout_market_closes / error_closes
#   ghost_sniper:last_entry

echo -e "\n\033[1;36m🚀 [DEPLOY] Iniciando despliegue hacia Frankfurt ($REMOTE_IP)...\033[0m"

# 1. Sincronización Quirúrgica (rsync)
# Excluimos: node_modules (pesado), .git, logs, datos de estado local y .env local (para no sobreescribir llaves reales)
echo -e "📦 [SYNC] Empujando código fuente..."
rsync -avz --progress \
    --exclude 'node_modules' \
    --exclude '.git' \
    --exclude 'backend/logs' \
    --exclude 'backend/data' \
    --exclude 'backend/.env.local' \
    --exclude 'backend/.env' \
    --exclude 'frontend-vite/node_modules' \
    --exclude 'dist' \
    --exclude 'build' \
    ./ $REMOTE_USER@$REMOTE_IP:$REMOTE_DIR/

if [ $? -eq 0 ]; then
    echo -e "✅ [SYNC] Código sincronizado exitosamente."
else
    echo -e "❌ [SYNC] Error en la sincronización. Abortando."
    exit 1
fi

# 2. Reinicio Táctico Remoto
echo -e "🔄 [RESTART] Reiniciando enjambre de procesos en Frankfurt..."
ssh $REMOTE_USER@$REMOTE_IP << EOF
    cd $REMOTE_DIR/backend
    # Asegurar que las dependencias estén al día (opcional, habilitar si se agregan nuevos paquetes)
    # npm install --silent
    
    # [v18.1] GHOST SNIPER DEPLOY — Reiniciar procesos afectados
    
    # Núcleo de ejecución
    pm2 restart ecosystem.config.cjs --only \
      EtherAI-SmartLiveFire,\
      EtherAI-RiskManager,\
      EtherAI-Executor-LIVE,\
      EtherAI-Backend,\
      EtherAI-Panopticon,\
      EtherAI-Dashboard \
      --update-env
    
    echo -e "✅ [RESTART] Procesos reiniciados. Verificando estado..."
    pm2 status | grep -E 'SmartLive|RiskManager|Executor|Backend|Panopticon|Dashboard'
EOF

echo -e "\n\033[1;32m🏁 [FIN] Despliegue completado. El Oráculo en Frankfurt está actualizado y operando.\033[0m\n"
