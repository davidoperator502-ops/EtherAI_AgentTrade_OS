#!/bin/bash

# Get the project root directory
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
PROJECT_ROOT="$(dirname "$SCRIPT_DIR")"
cd "$PROJECT_ROOT" || exit

# Levantar backend si está apagado
if ! pgrep -f "node server.js" > /dev/null; then
    echo "Iniciando backend..."
    cd backend && node server.js > /dev/null 2>&1 &
    cd ..
    sleep 3
fi

# URL CORRECTA DEL ADMIN PANEL (sin hash)
URL="http://localhost:8080/admin-panel"

# Lanzar en modo App
if command -v google-chrome &> /dev/null; then
    google-chrome --app="$URL"
elif command -v chromium &> /dev/null; then
    chromium --app="$URL"
elif command -v brave-browser &> /dev/null; then
    brave-browser --app="$URL"
else
    xdg-open "$URL"
fi
