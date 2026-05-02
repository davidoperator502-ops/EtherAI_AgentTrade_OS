#!/bin/bash

echo "🔍 RADAR STATUS CHECK"
echo "======================"

# Check SSH tunnels
echo -n "📡 SSH Tunnels (3001/3099): "
if ss -tlnp 2>/dev/null | grep -q ':3001\|:3099'; then
  echo "✅ ACTIVE"
  ss -tlnp 2>/dev/null | grep -E ':3001|:3099' | awk '{print "   └─ "$0}'
else
  echo "❌ DOWN - Tunnels not found"
fi

# Check Frontend
echo -n "🖥️  Frontend (:3000): "
if ss -tlnp 2>/dev/null | grep -q ':3000'; then
  echo "✅ ACTIVE"
else
  echo "❌ DOWN"
fi

# Check Frankfurt health via tunnel
echo -n "🏥 Frankfurt Health: "
HEALTH=$(curl -s --connect-timeout 2 http://localhost:3001/api/panopticon/health 2>/dev/null)
if echo "$HEALTH" | grep -q '"online"'; then
  ONLINE=$(echo "$HEALTH" | python3 -c "import sys,json; d=json.load(sys.stdin); print(d['pm2']['online'])" 2>/dev/null)
  TOTAL=$(echo "$HEALTH" | python3 -c "import sys,json; d=json.load(sys.stdin); print(d['pm2']['total'])" 2>/dev/null)
  echo "✅ $ONLINE/$TOTAL PM2 processes online"
else
  echo "❌ No response (tunnel may be down)"
fi

# Check anomalies
echo -n "🚨 Anomalies: "
ANOM=$(curl -s --connect-timeout 2 http://localhost:3001/api/panopticon/anomalies 2>/dev/null)
if echo "$ANOM" | grep -q '"systemStable":true'; then
  echo "✅ SISTEMA ESTABLE"
else
  echo "⚠️  Check anomalies endpoint"
fi

echo ""
echo "Access your dashboard at: http://localhost:3000"
echo "Panopticon route: http://localhost:3000/panopticon"
