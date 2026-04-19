#!/bin/bash
# SCRIPT DEPLOY FASE 4 - EtherAI Sentinel + Grafana

echo "============================================"
echo "🚀 DEPLOY FASE 4: SENTINEL + GRAFANA"
echo "============================================"

REMOTE_IP="158.180.47.254"
SSH_KEY="$HOME/.ssh/id_oracle_vps"
LOCAL_BACKEND="$HOME/EtherAI_AgentTrade_OS/backend"
# ⚠️ Ruta real en Frankfurt (guiones bajos, verificada por SSH)
REMOTE_BACKEND="/home/davicho/EtherAI_AgentTrade_OS/backend"

echo ""
echo "📦 [1/4] Copiando Sentinel Core..."
scp -i "$SSH_KEY" -o ConnectTimeout=10 "$LOCAL_BACKEND/src/services/sentinelCore.js" ubuntu@$REMOTE_IP:$REMOTE_BACKEND/src/services/

echo ""
echo "📦 [2/4] Creando directorio Grafana..."
ssh -i "$SSH_KEY" ubuntu@$REMOTE_IP "mkdir -p $REMOTE_BACKEND/grafana/grafana-provisioning/datasources $REMOTE_BACKEND/grafana/grafana-provisioning/dashboards"

echo ""
echo "📦 [3/4] Copiando configuración Grafana..."
scp -i "$SSH_KEY" -o ConnectTimeout=10 "$LOCAL_BACKEND/grafana/prometheus.yml" ubuntu@$REMOTE_IP:$REMOTE_BACKEND/grafana/
scp -i "$SSH_KEY" -o ConnectTimeout=10 "$LOCAL_BACKEND/grafana/etherai-sentinel-dashboard.json" ubuntu@$REMOTE_IP:$REMOTE_BACKEND/grafana/
scp -i "$SSH_KEY" -o ConnectTimeout=10 "$LOCAL_BACKEND/grafana/grafana-provisioning/datasources/prometheus.yml" ubuntu@$REMOTE_IP:$REMOTE_BACKEND/grafana/grafana-provisioning/datasources/
scp -i "$SSH_KEY" -o ConnectTimeout=10 "$LOCAL_BACKEND/grafana/grafana-provisioning/dashboards/default.yml" ubuntu@$REMOTE_IP:$REMOTE_BACKEND/grafana/grafana-provisioning/dashboards/
scp -i "$SSH_KEY" -o ConnectTimeout=10 "$LOCAL_BACKEND/grafana/docker-compose.monitoring.yml" ubuntu@$REMOTE_IP:$REMOTE_BACKEND/grafana/

echo ""
echo "📦 [4/4] Integrando Sentinel en server.js..."
ssh -i "$SSH_KEY" ubuntu@$REMOTE_IP << 'PATCH_EOF'
cd /home/davicho/EtherAI_AgentTrade_OS/backend

# Agregar import si no existe
if ! grep -q "sentinelCore" server.js; then
    sed -i "/import { startTacticalMailer }/a import { startSentinel, getPrometheusMetrics, collectSystemMetrics } from './src/services/sentinelCore.js';" server.js
    echo "✅ Import de Sentinel agregado"
else
    echo "ℹ️ Import de Sentinel ya existe"
fi

# Agregar endpoint de métricas Prometheus
if ! grep -q "/api/metrics/prometheus" server.js; then
    sed -i "/app.get('\/health'/i\\
app.get('/api/metrics/prometheus', (req, res) => {\\
    res.set('Content-Type', 'text/plain');\\
    res.send(getPrometheusMetrics());\\
});\\
\\
app.get('/api/sentinel/status', (req, res) => {\\
    res.json(collectSystemMetrics());\\
});\\
" server.js
    echo "✅ Endpoints de métricas agregados"
else
    echo "ℹ️ Endpoints ya existen"
fi

# Iniciar Sentinel
if ! grep -q "startSentinel()" server.js; then
    sed -i '/console.log.*\[TACTICAL MAILER\]/a startSentinel();' server.js
    echo "✅ Sentinel iniciado"
else
    echo "ℹ️ Sentinel ya iniciado"
fi

echo "✅ Parche aplicado"
PATCH_EOF

echo ""
echo "🔄 Reiniciando backend..."
ssh -i "$SSH_KEY" ubuntu@$REMOTE_IP "pm2 restart EtherAI-Backend"

echo ""
echo "⏳ Esperando startup..."
sleep 10

echo ""
echo "🔍 Verificando Sentinel..."
ssh -i "$SSH_KEY" ubuntu@$REMOTE_IP 'curl -s http://localhost:3001/api/sentinel/status | head -c 200'

echo ""
echo "📊 Verificando métricas Prometheus..."
ssh -i "$SSH_KEY" ubuntu@$REMOTE_IP 'curl -s http://localhost:3001/api/metrics/prometheus | head -5'

echo ""
echo "============================================"
echo "✅ FASE 4 DEPLOY COMPLETADA"
echo "============================================"
echo ""
echo "📍 Accesos:"
echo "   - API Metrics: http://$REMOTE_IP:3001/api/metrics/prometheus"
echo "   - Sentinel Status: http://$REMOTE_IP:3001/api/sentinel/status"
echo "   - Grafana: http://$REMOTE_IP:3030 (user: admin / pass: EtherAI2026!)"
echo "   - Prometheus: http://$REMOTE_IP:9090"
echo ""
echo "🎯 Para iniciar Grafana+Prometheus:"
echo "   cd $REMOTE_BACKEND/grafana && docker-compose -f docker-compose.monitoring.yml up -d"
