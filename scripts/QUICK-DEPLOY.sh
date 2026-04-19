#!/bin/bash
# EtherAI Quick Deploy - Oracle Cloud Frankfurt
# Versión CORREGIDA: 15/04/2026
# IP VPS: 92.5.20.145
# Copia TODO este archivo y pégalo en tu terminal del VPS

# ============================================================
# COPIA DESDE ABAJO DE ESTA LÍNEA HASTA EL FINAL
# ============================================================

echo "╔═══════════════════════════════════════════════════════╗"
echo "║  🦅 ETHERAI QUICK DEPLOY - ORACLE FRANKFURT   ║"
echo "║  V10.0 CORREGIDO - REST Fallback              ║"
echo "╚═══════════════════════════════════════════════════════╝"

# 1. Actualizar sistema
echo "[1/9] Actualizando sistema Oracle Linux 9..."
sudo dnf update -y
sudo dnf install -y curl wget git unzip gcc gcc-c++ make net-tools bind-utils firewalld

# 2. Redis
echo "[2/9] Instalando Redis..."
sudo dnf module enable redis:7 -y
sudo dnf install -y redis
sudo systemctl enable --now redis
redis-cli ping

# 3. Bun
echo "[3/9] Instalando Bun..."
curl -fsSL https://bun.sh/install | bash
echo 'export BUN_INSTALL="$HOME/.bun"' >> ~/.bashrc
echo 'export PATH="$BUN_INSTALL/bin:$PATH"' >> ~/.bashrc
source ~/.bashrc
bun --version

# 4. PM2
echo "[4/9] Instalando PM2..."
sudo npm install -g pm2
pm2 install pm2-logrotate
pm2 --version

# 5. Transferir código (ejecuta esto en tu PC local, NO aquí):
# rsync -avz --exclude='node_modules' --exclude='.git' --exclude='*.log' ~/EtherAI\ AgentTrade\ OS/ -e "ssh -i ~/EtherAI\ AgentTrade\ OS/etherai-key.pem" opc@92.5.20.145:/home/opc/etherai/

echo "[5/9] Esperando transferencia de código..."
echo ">>> En tu PC LOCAL ejecuta este comando primero:"
echo "rsync -avz --progress \\"
echo "  --exclude='node_modules' \\"
echo "  --exclude='.git' \\"
echo "  --exclude='*.log' \\"
echo "  --exclude='logs' \\"
echo "  ~/EtherAI\\ AgentTrade\\ OS/ \\"
echo "  -e 'ssh -i ~/EtherAI\\ AgentTrade\\ OS/etherai-key.pem' \\"
echo "  opc@92.5.20.145:/home/opc/etherai/"
echo ""
read -p "Presiona ENTER cuando hayas ejecutado el comando rsync..."

# 6. Fix bugs y permisos
echo "[6/9] Verificando código..."
cd /home/opc/etherai
chmod 600 backend/.env.local backend/.env.secrets 2>/dev/null
chmod +x scripts/*.sh

# 7. Instalar deps + Firewall
echo "[7/9] Instalando dependencias y configurando firewall..."
cd backend && bun install --production 2>/dev/null || npm install --production
cd ..
sudo firewall-cmd --permanent --add-port=22/tcp
sudo firewall-cmd --permanent --add-port=6379/tcp
sudo firewall-cmd --permanent --add-port=3001/tcp
sudo firewall-cmd --permanent --add-port=3002/tcp
sudo firewall-cmd --permanent --add-port=8080/tcp
sudo firewall-cmd --reload

# 8. Iniciar sistema
echo "[8/9] Iniciando sistema GLOBAL SWARM V10.0..."
cd /home/opc/etherai
bash scripts/init-full-system.sh
pm2 list

# 9. Auto-start
echo "[9/9] Configurando auto-inicio..."
pm2 save

echo ""
echo "╔═══════════════════════════════════════════════════════╗"
echo "║  🎉 DESPLIEGUE A ORACLE FRANKFURT COMPLETADO!  ║"
echo "╚═══════════════════════════════════════════════════════╝"
echo ""
echo "Verifica con:"
echo "  redis-cli keys 'current_price:*' | wc -l"
echo "  redis-cli keys 'hotscore:*' | wc -l"
echo "  pm2 list"
echo ""
echo "Dashboards:"
echo "  ./scripts/dashboard-live.sh"
echo "  ./scripts/trade-terminal.sh"
