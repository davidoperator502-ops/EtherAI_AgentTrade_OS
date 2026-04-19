#!/bin/bash
echo "╔══════════════════════════════════════════════════╗"
echo "║     🛡️ ETHERAI MEMORY SENTINEL MONITOR        ║"
echo "╚══════════════════════════════════════════════════╝"
echo ""

echo "📊 Monitoreando Memory Forge V95.1..."
echo ""

tail -f /tmp/etherai-server.log 2>/dev/null | while read line; do
    if echo "$line" | grep -q "\[MEMORY FORGE\]"; then
        echo "🛡️ $line"
    fi
    if echo "$line" | grep -q "LEAK HUNTER"; then
        echo "🚨 $line"
    fi
    if echo "$line" | grep -q "CRITICAL"; then
        echo "💀 $line"
    fi
done