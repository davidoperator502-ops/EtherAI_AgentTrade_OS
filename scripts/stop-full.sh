#!/bin/bash

echo "====================================================="
echo "🛑 ETERNAL VIGILANCE - SHUTDOWN SECQUENCE"
echo "====================================================="

echo ""
echo "🔄 [1/3] Deteniendo enjambre..."
pm2 delete all 2>/dev/null || true

echo ""
echo "💾 [2/3] Guardando estado..."
pm2 save 2>/dev/null || true

echo ""
echo "====================================================="
echo "🛡️ SISTEMA DETENIDO"
echo "====================================================="
echo ""
echo "   Para reiniciar: ./scripts/start-full.sh"