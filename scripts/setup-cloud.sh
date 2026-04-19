#!/bin/bash
set -e

echo "🚀 Operación Satélite v4.0 - Construyendo Búnker Zero-Trust en Oracle ARM..."

sudo apt-get update && sudo apt-get upgrade -y
sudo apt-get install -y docker.io docker-compose curl ufw tar

echo "🛡️ Descargando Cloudflare Tunnel (ARM64)..."
curl -L https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-arm64 -o /tmp/cloudflared
sudo mv /tmp/cloudflared /usr/local/bin/cloudflared
sudo chmod +x /usr/local/bin/cloudflared

echo "🔒 Sellando Firewall (Solo SSH permitido)..."
sudo ufw default deny incoming
sudo ufw default allow outgoing
sudo ufw allow 22/tcp
sudo ufw --force enable

sudo systemctl enable docker
sudo systemctl start docker

echo "✅ Búnker listo."
echo ""
echo "═══════════════════════════════════════════════════════════════"
echo "  SIGUE ESTOS PASOS:"
echo "═══════════════════════════════════════════════════════════════"
echo ""
echo "1. Construye y levanta el contenedor:"
echo "   sudo docker-compose up -d --build"
echo ""
echo "2. Autentica el túnel con Cloudflare:"
echo "   cloudflared tunnel login"
echo ""
echo "3. Crea tu túnel:"
echo "   cloudflared tunnel create skynet-oracle"
echo ""
echo "4. Configura el túnel (crea ~/.cloudflared/config.yml):"
echo "   tunnel: <TU-TUNNEL-ID>"
echo "   credentials-file: /root/.cloudflared/<TU-TUNNEL-ID>.json"
echo "   ingress:"
echo "     - service: http://localhost:3001"
echo ""
echo "5.路由你的域名:"
echo "   cloudflared tunnel route dns skynet-oracle skynet.davicho.live"
echo ""
echo "6. Inicia el túnel:"
echo "   cloudflared tunnel run skynet-oracle"
echo "═══════════════════════════════════════════════════════════════"
