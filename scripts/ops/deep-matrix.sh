#!/bin/bash
SESSION_NAME="DEEP_KRAKEN"
VPS="ubuntu@158.180.47.254"
SSH_KEY="~/.ssh/id_oracle_vps"
# ⚠️ Ruta real en Frankfurt (guiones bajos, no espacios)
REMOTE_DIR="/home/davicho/EtherAI_AgentTrade_OS"

tmux kill-session -t $SESSION_NAME 2>/dev/null
tmux new-session -d -s $SESSION_NAME

# División de paneles para análisis profundo
tmux split-window -h -t $SESSION_NAME -p 50
tmux select-pane -t 0
tmux split-window -v -t $SESSION_NAME -p 50

# PANEL 0 (Historial Profundo): Ejecuta el nuevo script
tmux send-keys -t 0 "ssh -i $SSH_KEY $VPS -t 'watch -n 10 -c -t \"$REMOTE_DIR/scripts/advanced-audit.sh\"'" C-m

# PANEL 1 (Logs de Ejecución): Para ver la "sangre" en vivo
tmux send-keys -t 1 "ssh -i $SSH_KEY $VPS -t 'pm2 logs EtherAI-Executor --lines 20'" C-m

# PANEL 2 (Omni-Radar): Escaneo de 282+ activos y PnL en vivo
tmux send-keys -t 2 "ssh -i $SSH_KEY $VPS -t 'watch -n 3 -c -t \"$REMOTE_DIR/scripts/omni-radar.sh\"'" C-m

tmux attach -t $SESSION_NAME