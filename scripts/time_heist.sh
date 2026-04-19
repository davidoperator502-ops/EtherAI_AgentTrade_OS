#!/bin/bash
# Archivo: scripts/time_heist.sh
# Hacer ejecutable con: chmod +x scripts/time_heist.sh

echo "======================================================"
echo "🚀 INICIANDO OPERACIÓN: THE TIME HEIST (ALTCOINS)"
echo "======================================================"

echo -e "\n[1/2] 💥 DISPARANDO SIMULACIÓN: ETHEREUM (90 DÍAS)"
node scripts/warroom.js --symbol ETHUSDT --days 90 --balance 100 --train

echo -e "\n[2/2] 💥 DISPARANDO SIMULACIÓN: SOLANA (90 DÍAS)"
node scripts/warroom.js --symbol SOLUSDT --days 90 --balance 100 --train

echo "======================================================"
echo "✅ OPERACIÓN TIME HEIST COMPLETADA. CEREBRO ML ACTUALIZADO."
echo "======================================================"