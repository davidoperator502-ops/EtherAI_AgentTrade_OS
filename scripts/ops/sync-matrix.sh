#!/bin/bash
# ==============================================================================
# PROTOCOLO DE ENTRELAZAMIENTO CUÁNTICO (Local -> Frankfurt)
# ==============================================================================

C_CYAN='\033[0;36m'; C_GREN='\033[0;32m'; C_WHT='\033[1;37m'; NC='\033[0m'
VPS="ubuntu@158.180.47.254"
SSH_KEY="~/.ssh/id_oracle_vps"
LOCAL_DIR="/home/davicho/EtherAI_AgentTrade_OS/backend/"
# ⚠️ Ruta remota real en Frankfurt (guiones bajos). Usuario: ubuntu conecta a /home/davicho/
REMOTE_DIR="/home/davicho/EtherAI_AgentTrade_OS/backend/"

clear
echo -e "${C_CYAN}╔════════════════════════════════════════════════════════════════════╗${NC}"
echo -e "${C_CYAN}║${NC}         ${C_WHT}INICIANDO SINCRONIZACIÓN DE CÓDIGO (PEREIRA -> FRANKFURT)${NC}  ${C_CYAN}║${NC}"
echo -e "${C_CYAN}╚════════════════════════════════════════════════════════════════════╝${NC}\n"

# 1. Sincronización Espejo con Rsync
echo -e "🚀 ${C_WHT}Fase 1: Transmitiendo código modificado...${NC}"
# Excluimos node_modules, logs y variables de entorno para no sobreescribir las llaves de producción
# --protect-args protege contra espacios en rutas remotas
rsync -avz --protect-args --exclude 'node_modules' --exclude '.env*' --exclude 'logs' -e "ssh -i $SSH_KEY" "$LOCAL_DIR" "$VPS:$REMOTE_DIR"

if [ $? -eq 0 ]; then
    echo -e "✅ ${C_GREN}Código sincronizado perfectamente.${NC}\n"
else
    echo -e "❌ Error en la transmisión. Abortando."
    exit 1
fi

# 2. Instalación de dependencias críticas
echo -e "📦 ${C_WHT}Fase 2: Instalando dependencias en Frankfurt...${NC}"
ssh -i "$SSH_KEY" "$VPS" "cd \"$REMOTE_DIR\" && npm install zod @tensorflow/tfjs@4.20.0 --save --ignore-scripts 2>&1 | tail -3"

# 3. Reinicio del Enjambre en Alemania (Zero-Downtime)
echo -e "⚡ ${C_WHT}Fase 3: Reiniciando la Matriz en Frankfurt (zero-downtime)...${NC}"
ssh -i "$SSH_KEY" "$VPS" "cd \"$REMOTE_DIR\" && pm2 reload ecosystem.config.cjs --update-env && sleep 5 && pm2 save"

echo -e "\n${C_GREN}======================================================================${NC}"
echo -e "${C_GREN}✔️  ENTRELAZAMIENTO COMPLETADO. FRANKFURT ESTÁ 100% ACTUALIZADO.${NC}"
echo -e "${C_GREN}======================================================================${NC}"