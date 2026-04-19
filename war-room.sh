#!/bin/bash
SESSION_NAME="KRAKEN_MATRIX"
VPS="ubuntu@158.180.47.254"
SSH_KEY="~/.ssh/id_oracle_vps"

# LAS COORDENADAS CORREGIDAS (guiones bajos en ambos extremos):
REMOTE_DIR="/home/davicho/EtherAI_AgentTrade_OS" # Frankfurt
LOCAL_DIR="/home/davicho/EtherAI_AgentTrade_OS/frontend" # Pereira

# Destruir sesión anterior
tmux kill-session -t $SESSION_NAME 2>/dev/null

# Crear nueva sesión dividida en 4
tmux new-session -d -s $SESSION_NAME
tmux split-window -h -t $SESSION_NAME      
tmux select-pane -t 0                      
tmux split-window -v -t $SESSION_NAME      
tmux select-pane -t 2                      
tmux split-window -v -t $SESSION_NAME      

# ------------------------------------------------------------------------------
# PANEL 0 (Radar): SALTO SSH A FRANKFURT
# ------------------------------------------------------------------------------
tmux send-keys -t 0 "ssh -i $SSH_KEY $VPS -t 'cd \"$REMOTE_DIR\" && clear && ./scripts/monitor-swarm.sh --mode=kraken'" C-m

# ------------------------------------------------------------------------------
# PANEL 1 (Logs): SALTO SSH A FRANKFURT
# ------------------------------------------------------------------------------
tmux send-keys -t 1 "ssh -i $SSH_KEY $VPS -t 'cd \"$REMOTE_DIR/backend\" && clear && pm2 logs EtherAI-Executor -f'" C-m

# ------------------------------------------------------------------------------
# PANEL 2 (Auditoría): SALTO SSH A FRANKFURT
# ------------------------------------------------------------------------------
tmux send-keys -t 2 "ssh -i $SSH_KEY $VPS -t 'cd \"$REMOTE_DIR\" && clear && watch -n 5 -c -t ./scripts/forensic-audit.sh'" C-m

# ------------------------------------------------------------------------------
# PANEL 3 (Vite UI): LOCAL EN PEREIRA
# ------------------------------------------------------------------------------
tmux send-keys -t 3 "cd '$LOCAL_DIR' && clear && npm run dev" C-m

tmux attach -t $SESSION_NAME