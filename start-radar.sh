#!/bin/bash

cd "$(dirname "$0")/frontend"

if ! curl -s http://localhost:8080 > /dev/null 2>&1; then
  echo "Starting frontend server..."
  npm run dev > /dev/null 2>&1 &
  sleep 5
fi

BROWSER=""
if command -v chromium &> /dev/null; then
  BROWSER="chromium"
elif command -v chromium-browser &> /dev/null; then
  BROWSER="chromium-browser"
elif command -v google-chrome &> /dev/null; then
  BROWSER="google-chrome"
elif command -v brave-browser &> /dev/null; then
  BROWSER="brave-browser"
else
  echo "No supported browser found. Install Chromium or Chrome."
  exit 1
fi

echo "Launching radar in kiosk mode..."
$BROWSER --kiosk --incognito --start-fullscreen "http://localhost:8080/stream-hud"
