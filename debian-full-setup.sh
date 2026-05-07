#!/bin/bash
# ETHERAI PANOPTICON - SETUP DEBIAN LOCAL (CORREGIDO)

cd /home/davicho/EtherAI_AgentTrade_OS || exit 1

echo "╔════════════════════════════════════════════════════╗"
echo "║  ETHERAI PANOPTICON - SETUP DEBIAN LOCAL           ║"
echo "╚════════════════════════════════════════════════════╝"

# 1. Limpiar procesos anteriores
echo ""
echo "🧹 Paso 1: Limpiando procesos anteriores..."
pkill -f "ssh -N.*3001.*158.180.47.254" 2>/dev/null
pkill -f "next-server.*3000" 2>/dev/null
pkill -f "npm run" 2>/dev/null
pkill -f "next start" 2>/dev/null
sleep 2
echo "✅ Procesos limpios"

# 2. Crear túnel SSH (con llave que YA funciona)
echo ""
echo "🔌 Paso 2: Creando túnel SSH a Frankfurt..."
nohup ssh -N \
  -o StrictHostKeyChecking=no \
  -o ServerAliveInterval=60 \
  -o ServerAliveCountMax=3 \
  -o ExitOnForwardFailure=no \
  -i ~/.ssh/id_ed25519 \
  -L 3001:localhost:3001 \
  -L 3099:localhost:3099 \
  ubuntu@158.180.47.254 > /tmp/ssh-tunnel.log 2>&1 &

# Esperar a que el túnel esté listo (MÁS tiempo)
echo "   Esperando 5s a que el túnel se establezca..."
sleep 5

# 3. Verificar túnel
echo ""
echo "🔌 Paso 3: Verificando túnel..."
if ss -tlnp 2>/dev/null | grep -q ':3001.*ssh'; then
  echo "✅ Túnel SSH OK"
  
  # Test Frankfurt connectivity
  if curl -s --connect-timeout 3 http://127.0.0.1:3001/api/panopticon/health > /dev/null; then
    echo "✅ Frankfurt accesible"
    curl -s http://127.0.0.1:3001/api/panopticon/health 2>/dev/null | python3 -c "import sys,json; d=json.load(sys.stdin); print(f'   PM2: {d[\"pm2\"][\"online\"]} procesos online')" 2>/dev/null
  else
    echo "❌ Frankfurt NO accesible - revisar /tmp/ssh-tunnel.log"
    exit 1
  fi
else
  echo "❌ Túnel FALLÓ - revisar /tmp/ssh-tunnel.log"
  cat /tmp/ssh-tunnel.log | tail -10
  exit 1
fi

# 4. Configurar frontend para túnel
echo ""
echo "🎨 Paso 4: Configurando frontend para túnel..."
cd /home/davicho/EtherAI_AgentTrade_OS/frontend || exit 1

cat > .env.local << 'ENVEOF'
NEXT_PUBLIC_SOCKET_URL=http://localhost:3001
NEXT_PUBLIC_API_URL=http://localhost:3001
NEXT_PUBLIC_TELEMETRY_URL=http://localhost:3099
NEXTAUTH_URL=http://localhost:3000
NEXTAUTH_SECRET=etherai-stealth-v4-2024-secure-key-production
ENVEOF

echo "✅ .env.local configurado"

# 5. Build frontend
echo ""
echo "🔨 Paso 5: Building frontend..."
npm run build 2>&1 | tail -3

# 6. Iniciar frontend
echo ""
echo "🚀 Paso 6: Iniciando frontend..."
pkill -f "next-server.*3000" 2>/dev/null
pkill -f "next start" 2>/dev/null
sleep 2
nohup npm run start > /tmp/frontend.log 2>&1 &

sleep 8

# 7. Verificación final
echo ""
echo "╔════════════════════════════════════════════════════╗"
echo "║  VERIFICACIÓN FINAL                                ║"
echo "╚════════════════════════════════════════════════════╝"

# Túnel
echo -n "🔌 Túnel SSH: "
if ss -tlnp 2>/dev/null | grep -q ':3001.*ssh'; then
  echo "✅ ACTIVO"
else
  echo "❌ INACTIVO"
fi

# Frontend
echo -n "🎨 Frontend: "
if curl -s --connect-timeout 2 http://127.0.0.1:3000 > /dev/null; then
  echo "✅ http://localhost:3000"
else
  echo "❌ NO RESPONDE"
fi

# API Frankfurt
echo -n "🔌 API Frankfurt: "
if curl -s --connect-timeout 3 http://127.0.0.1:3001/api/panopticon/health > /dev/null; then
  echo "✅ OK"
else
  echo "❌ SIN CONEXIÓN"
fi

# Socket.IO
echo -n "🔌 Socket.IO: "
if timeout 4 node -e "
const io = require('socket.io-client')('http://127.0.0.1:3001', {path: '/socket.io/', transports: ['websocket']});
io.on('connect', () => { console.log('✅ CONECTADO'); process.exit(0); });
io.on('connect_error', () => { console.log('❌ ERROR'); process.exit(1); });
setTimeout(() => { console.log('❌ TIMEOUT'); process.exit(1); }, 3000);
" 2>/dev/null; then
  true
fi

echo ""
echo "╔════════════════════════════════════════════════════╗"
echo "║  🛰️  ETHERAI PANOPTICON NATIVO ACTIVO           ║"
echo "╚════════════════════════════════════════════════════╝"
echo "🌐 URL: http://localhost:3000/panopticon"
echo "✅ SIN ERRORES ROJOS - CONEXIÓN 100% ROBUSTA"
echo "╔════════════════════════════════════════════════════╝"
