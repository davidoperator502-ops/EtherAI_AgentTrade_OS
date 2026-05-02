#!/bin/bash

echo "🛑 Stopping Radar..."

# Kill SSH tunnels
echo "🔌 Closing SSH tunnels..."
pkill -f "ssh -N -o StrictHostKeyChecking=no -L 3001:localhost:3001 -L 3099:localhost:3099 ubuntu@158.180.47.254" && echo "  └─ Tunnels closed" || echo "  └─ No tunnels found"

# Kill frontend
echo "🖥️  Stopping Frontend..."
pkill -f "next-server.*3000" && echo "  └─ Frontend stopped" || echo "  └─ Frontend not running"

# Kill any npm run dev processes
pkill -f "npm run dev" -g && echo "  └─ npm dev stopped" || true

echo ""
echo "✅ Radar stopped. All clear, Comandante."
