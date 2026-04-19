#!/bin/bash

echo "====================================================="
echo "🔄 OPERACIÓN V198.0 - RESTART & UPDATE"
echo "====================================================="

PROJECT_DIR="$HOME/EtherAI_AgentTrade_OS"

echo ""
echo "🛑 [1/5] Deteniendo servicios actuales..."
pm2 stop all 2>/dev/null
pm2 delete all 2>/dev/null
echo "   ✅ Servicios detenidos"

echo ""
echo "📦 [2/5] Verificando dependencias..."
echo "   ⏭️  Omitiendo verificación de node_modules (ya instalados)"
echo "   ℹ️  Para actualizar: npm install en cada directorio"

echo ""
echo "🧹 [3/5] Limpiando caché..."
pm2 flush
echo "   ✅ Caché limpiada"

echo ""
echo "⚡ [4/5] Reiniciando ecosistema..."
cd "$PROJECT_DIR"
./scripts/start-full.sh

echo ""
echo "====================================================="
echo "🔄 REINICIO COMPLETADO"
echo "====================================================="
