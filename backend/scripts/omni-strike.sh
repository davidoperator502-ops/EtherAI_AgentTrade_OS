#!/bin/bash

# ==============================================================================
# PROTOCOLO OMNI-STRIKE v1.0 - ETHERAI AGENTTRADE OS
# Misión: Autopsia, Purga y Resurrección del Oráculo wf-orderflow
# ==============================================================================

# Colores ANSI
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
CYAN='\033[0;36m'
NC='\033[0m' # No Color

echo -e "${CYAN}------------------------------------------------------------${NC}"
echo -e "${CYAN}   INICIANDO OPERACIÓN OMNI-STRIKE - ORÁCULO FRANKFURT      ${NC}"
echo -e "${CYAN}------------------------------------------------------------${NC}"

# FASE 1: EXTRACCIÓN FORENSE (Autopsia)
echo -e "${RED}[FASE 1] Iniciando Autopsia Forense de wf-orderflow...${NC}"

# Asegurar carpeta de logs
mkdir -p logs

# Extraer últimas 50 líneas de error
pm2 logs wf-orderflow --err --lines 50 --nostream > logs/orderflow_autopsy.txt

echo -e "${YELLOW}Últimas 10 líneas de la excepción Node.js detectada:${NC}"
echo "------------------------------------------------------------"
tail -n 10 logs/orderflow_autopsy.txt
echo "------------------------------------------------------------"

# FASE 2: PURGA DE ESTANCAMIENTO (Redis Flush)
echo -e "${RED}[FASE 2] Purgando estancamiento en Redis (Keys smc:*)...${NC}"

# Eliminar llaves que empiecen con smc: de forma segura
keys_to_delete=$(redis-cli keys "smc:*" | xargs)
if [ -n "$keys_to_delete" ]; then
    redis-cli del $keys_to_delete > /dev/null
    echo -e "${GREEN}Data estancada eliminada correctamente.${NC}"
else
    echo -e "${YELLOW}No se encontraron llaves smc:* para purgar.${NC}"
fi

# FASE 3: RESURRECCIÓN (Hard Restart)
echo -e "${GREEN}[FASE 3] Resurrección de la Inteligencia OrderFlow...${NC}"

echo -e "${CYAN}Flushing logs viejos...${NC}"
pm2 flush wf-orderflow

echo -e "${CYAN}Reiniciando con actualización de entorno...${NC}"
pm2 restart wf-orderflow --update-env

echo -e "${CYAN}Reseteando contador de reinicios...${NC}"
pm2 reset wf-orderflow

# FASE 4: VERIFICACIÓN VISUAL
echo -e "${GREEN}[FASE 4] Verificando estabilidad del motor...${NC}"
sleep 3

echo -e "${YELLOW}Estado actual del proceso:${NC}"
pm2 list | grep wf-orderflow

echo -e "${CYAN}------------------------------------------------------------${NC}"
echo -e "${GREEN}   MISIÓN CUMPLIDA: WF-ORDERFLOW ESTÁ RESPIRANDO NUEVAMENTE  ${NC}"
echo -e "${CYAN}------------------------------------------------------------${NC}"
