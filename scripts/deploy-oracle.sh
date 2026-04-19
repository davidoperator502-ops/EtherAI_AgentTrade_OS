#!/bin/bash
# EtherAI AgentTrade OS - Deploy Script for Oracle Cloud
# Ejemplo: bash deploy-oracle.sh

set -e

echo "╔════════════════════════════════════════════════════════════╗"
echo "║  🦅 ETHERAI ORACLE CLOUD DEPLOY                    ║"
echo "╚════════════════════════════════════════════════════════════╝"

# Colors
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m'

log_info() { echo -e "${GREEN}[INFO]${NC} $1"; }
log_warn() { echo -e "${YELLOW}[WARN]${NC} $1"; }
log_error() { echo -e "${RED}[ERROR]${NC} $1"; }

# Check if running as opc user
if [ "$(whoami)" != "opc" ]; then
    log_error "Este script debe ejecutarse como usuario 'opc', no como root"
    exit 1
fi

# ============================================
# PHASE 1: System Update
# ============================================
log_info "Actualizando sistema..."

sudo dnf update -y
sudo dnf install -y curl wget git unzip gcc gcc-c++ make net-tools bind-utils firewalld

log_info "Sistema actualizado"

# ============================================
# PHASE 2: Redis
# ============================================
log_info "Instalando Redis..."

sudo dnf install -y redis
sudo systemctl enable --now redis

if redis-cli ping >/dev/null 2>&1; then
    log_info "Redis instalado correctamente"
else
    log_error "Error al iniciar Redis"
    exit 1
fi

# ============================================
# PHASE 3: Bun + PM2
# ============================================
log_info "Instalando Bun..."

if ! command -v bun &> /dev/null; then
    curl -fsSL https://bun.sh/install | bash
    echo 'export BUN_INSTALL="$HOME/.bun"' >> ~/.bashrc
    echo 'export PATH="$BUN_INSTALL/bin:$PATH"' >> ~/.bashrc
    source ~/.bashrc
fi

log_info "Bun version: $(bun --version)"

log_info "Instalando PM2..."
sudo npm install -g pm2
log_info "PM2 version: $(pm2 --version)"

# ============================================
# PHASE 4: Transfer Code (manual)
# ============================================
log_warn "Para transferir el codigo, en tu maquina local ejecuta:"
echo ""
echo "  rsync -avz --progress \\"
echo "    --exclude='node_modules' \\"
echo "    --exclude='.git' \\"
echo "    --exclude='*.log' \\"
echo "    --exclude='dist' \\"
echo "    ~/EtherAI\\ AgentTrade\\ OS/ \\"
echo "    -e 'ssh -i ~/EtherAI\\ AgentTrade\\ OS/etherai-key.pem' \\"
echo "    opc@130.61.119.92:/home/opc/etherai/"
echo ""
read -p "Presiona ENTER cuando hayas transfert el codigo..."

# ============================================
# PHASE 5: Fix Known Issues
# ============================================
log_info "Aplicando fixes..."

cd /home/opc/etherai

# Fix permissions
chmod 600 backend/.env.local 2>/dev/null || log_warn ".env.local no encontrado"
chmod 600 backend/.env.secrets 2>/dev/null || log_warn ".env.secrets no encontrado"

# Fix riskAgent -> riskManager
if [ -f "backend/pm2/agents.config.js" ]; then
    sed -i 's|./src/agents/riskAgent.js|./src/agents/riskManager.js|g' backend/pm2/agents.config.js
    log_info "Fix pm2 config applied"
fi

# Fix institutionalCapitalAgent
if [ -f "scripts/init-full-system.sh" ]; then
    sed -i 's|^pm2 start src/agents/institutionalCapitalAgent.js|# pm2 start src/agents/institutionalCapitalAgent.js|g' scripts/init-full-system.sh
    log_info "Fix institutionalCapitalAgent applied"
fi

# ============================================
# PHASE 6: Install Dependencies
# ============================================
log_info "Instalando dependencias con Bun..."

if [ -d "backend" ]; then
    cd backend
    bun install --productiON 2>/dev/null || npm install --production
    cd ..
fi

# ============================================
# PHASE 7: Firewall
# ============================================
log_info "Configurando firewall..."

sudo firewall-cmd --permanent --add-port=22/tcp
sudo firewall-cmd --permanent --add-port=6379/tcp
sudo firewall-cmd --permanent --add-port=3001/tcp
sudo firewall-cmd --permanent --add-port=8080/tcp
sudo firewall-cmd --reload

sudo firewall-cmd --list-all

# ============================================
# PHASE 8: Start System
# ============================================
log_info "Iniciando sistema..."

cd /home/opc/etherai
bash scripts/init-full-system.sh

log_info "Estado de PM2:"
pm2 list

# ============================================
# PHASE 9: Auto-start
# ============================================
log_info "Configurando auto-inicio al boot..."

pm2 save

sudo env PATH=$PATH:/usr/local/bin:/usr/bin:/bin:/usr/local/sbin:/usr/sbin \
  PM2_HOME=$HOME/.pm2 \
  pm2 startup systemd -u opc --hp $HOME

log_warn "Copia y ejecuta el comando de arriba que comienza con 'sudo env...'"

# ============================================
# VERIFICATION
# ============================================
log_info "Verificando..."

ACTIVE_COUNT=$(redis-cli keys "current_price:*" | wc -l)
log_info "Activos en Redis: $ACTIVE_COUNT"

if [ "$ACTIVE_COUNT" -ge 50 ]; then
    log_info "Sistema desplegado correctamente!"
else
    log_warn "Los activos aparecera en unos minutos (el Scout necesita tiempo)"
fi

echo ""
echo "╔════════════════════════════════════════════════════════════╗"
echo "║  🎉 DESPLIEGUE COMPLETO                                ║"
echo "╚════════════════════════════════════════════════════════════╝"
echo ""
echo "Para ver dashboards:"
echo "  cd /home/opc/etherai"
echo "  ./scripts/dashboard-live.sh"
echo "  ./scripts/trade-terminal.sh"
echo ""
echo "Para logs:"
echo "  pm2 logs"
echo "  pm2 monit"