#!/bin/bash
# EtherAI AgentTrade OS - Native App Launcher
PROJECT_DIR="/home/davicho/EtherAI_AgentTrade_OS"
cd "$PROJECT_DIR" || exit

echo "EtherAI AgentTrade OS - Iniciando..."

# Verificar si el frontend está corriendo en alguno de los puertos
if ! lsof -i :8080 > /dev/null 2>&1 && ! lsof -i :5173 > /dev/null 2>&1; then
    echo "Frontend no detectado. Iniciando servicios..."
    ./start-orchestrator.sh &
    sleep 8
fi

# Detectar puerto activo
sleep 2
if lsof -i :8080 > /dev/null 2>&1; then
    URL="http://localhost:8080/admin"
elif lsof -i :5173 > /dev/null 2>&1; then
    URL="http://localhost:5173/admin"
else
    URL="http://localhost:8080/admin"
fi

echo "Abriendo: $URL"

# Abrir en modo App Nativa
if command -v google-chrome &> /dev/null; then
    google-chrome --app="$URL" --new-window 2>/dev/null &
elif command -v chromium &> /dev/null; then
    chromium --app="$URL" --new-window 2>/dev/null &
elif command -v brave-browser &> /dev/null; then
    brave-browser --app="$URL" --new-window 2>/dev/null &
else
    echo "No se encontró Chrome/Chromium. Abriendo en navegador por defecto..."
    xdg-open "$URL"
fi

echo "Listo!"
