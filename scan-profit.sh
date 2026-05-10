#!/bin/bash

REMOTE_USER="ubuntu"
REMOTE_IP="158.180.47.254"
REMOTE_DIR="/home/ubuntu/EtherAI_AgentTrade_OS"
SCRIPT="audit-profit-capture.cjs"

case "${1:-run}" in
  run)
    echo -e "\033[1;36m🔍 Escaneando profit capture en Frankfurt...\033[0m"
    ssh $REMOTE_USER@$REMOTE_IP "node $REMOTE_DIR/backend/scripts/$SCRIPT"
    ;;
  watch)
    echo -e "\033[1;36m📡 Monitoreo continuo (Ctrl+C para salir)\033[0m"
    while true; do
      clear
      date
      ssh $REMOTE_USER@$REMOTE_IP "node $REMOTE_DIR/backend/scripts/$SCRIPT"
      sleep 60
    done
    ;;
  deploy)
    echo -e "\033[1;36m📦 Desplegando scanner a Frankfurt...\033[0m"
    scp backend/scripts/$SCRIPT $REMOTE_USER@$REMOTE_IP:$REMOTE_DIR/backend/scripts/$SCRIPT
    echo -e "\033[1;32m✅ Scanner desplegado\033[0m"
    ;;
  *)
    echo "Uso: ./scan-profit.sh [run|watch|deploy]"
    echo "  run     — Ejecutar escaneo una vez (default)"
    echo "  watch   — Monitoreo continuo cada 60s"
    echo "  deploy  — Subir scanner a Frankfurt"
    ;;
esac
