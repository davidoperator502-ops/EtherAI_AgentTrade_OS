#!/bin/bash
# EtherAI AgentTrade OS - Admin Panel Launcher
PROJECT_DIR="/home/davicho/EtherAI_AgentTrade_OS"
cd "$PROJECT_DIR" || exit

echo "EtherAI Admin Panel - Iniciando..."

# Verificar puertos
if ! lsof -i :8080 > /dev/null 2>&1 && ! lsof -i :5173 > /dev/null 2>&1; then
    echo "Iniciando servicios..."
    ./start-orchestrator.sh &
    sleep 8
fi

sleep 2
if lsof -i :8080 > /dev/null 2>&1; then
    URL="http://localhost:8080/#/admin-panel"
elif lsof -i :5173 > /dev/null 2>&1; then
    URL="http://localhost:5173/#/admin-panel"
else
    URL="http://localhost:8080/#/admin-panel"
fi

echo "Abriendo: $URL"

if command -v google-chrome &> /dev/null; then
    google-chrome --app="$URL" --new-window 2>/dev/null &
elif command -v chromium &> /dev/null; then
    chromium --app="$URL" --new-window 2>/dev/null &
elif command -v brave-browser &> /dev/null; then
    brave-browser --app="$URL" --new-window 2>/dev/null &
else
    xdg-open "$URL"
fi
