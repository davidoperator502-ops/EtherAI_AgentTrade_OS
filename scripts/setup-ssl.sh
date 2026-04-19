#!/bin/bash
# =============================================================================
# ETHERAI SSL DEPLOYMENT SCRIPT
# =============================================================================
# Run this on your VPS as sudo after deploying docker-compose
# Usage: sudo ./setup-ssl.sh
# =============================================================================

set -e

DOMAIN="etherai.trade"
EMAIL="admin@etherai.trade"

echo "=========================================="
echo "EtherAI SSL Setup - $(date)"
echo "=========================================="

# Check if running as root
if [ "$EUID" -ne 0 ]; then
    echo "Please run as root: sudo $0"
    exit 1
fi

# 1. Update and install Nginx + Certbot
echo "[1/5] Installing Nginx and Certbot..."
apt update && apt install nginx certbot python3-certbot-nginx -y

# 2. Create Nginx configuration
echo "[2/5] Creating Nginx configuration for $DOMAIN..."
cat > /etc/nginx/sites-available/$DOMAIN << 'EOF'
server {
    listen 80;
    server_name etherai.trade www.etherai.trade;

    location / {
        proxy_pass http://127.0.0.1:8080;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
EOF

# 3. Enable site and verify
echo "[3/5] Enabling site and verifying Nginx..."
ln -sf /etc/nginx/sites-available/$DOMAIN /etc/nginx/sites-enabled/
rm -f /etc/nginx/sites-enabled/default
nginx -t

# 4. Restart Nginx
echo "[4/5] Restarting Nginx..."
systemctl restart nginx

# 5. Obtain SSL certificate
echo "[5/5] Obtaining SSL certificate from Let's Encrypt..."
certbot --nginx -d $DOMAIN -d www.$DOMAIN --noninteractive --agree-tos -m $EMAIL --redirect

# 6. Enable auto-renewal
echo "Enabling certbot timer..."
systemctl enable certbot.timer
systemctl start certbot.timer

echo ""
echo "=========================================="
echo "SSL Setup Complete!"
echo "=========================================="
echo "Your site is now live at: https://$DOMAIN"
echo ""
echo "Commands for managing:"
echo "  sudo certbot certificates     # View certificates"
echo "  sudo certbot renew --dry-run  # Test renewal"
echo "  sudo systemctl status certbot.timer  # Check auto-renewal"
