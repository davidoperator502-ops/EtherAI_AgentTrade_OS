# ETHERAI v7.1 - Recovery Guide

## Emergency Commands

### Quick Recovery (Cuando el sistema se desincroniza)

```bash
# 1. Subir scriptslocal → servidor
scp backend/scripts/omni-v7-redis-init.js ubuntu@158.180.47.254:/home/davicho/EtherAI_AgentTrade_OS/backend/scripts/
scp backend/scripts/omni-v7-atr-backfill.js ubuntu@158.180.47.254:/home/davicho/EtherAI_AgentTrade_OS/backend/scripts/
scp backend/ecosystem.config.cjs ubuntu@158.180.47.254:/home/davicho/EtherAI_AgentTrade_OS/backend/

# 2. Reset completo PM2 (IMPORTANTE: delete all antes de start)
ssh ubuntu@158.180.47.254 "cd /home/davicho/EtherAI_AgentTrade_OS/backend && pm2 delete all && pm2 start ecosystem.config.cjs"

# 3. Inicializar Redis
ssh ubuntu@158.180.47.254 "cd /home/davicho/EtherAI_AgentTrade_OS/backend && node scripts/omni-v7-redis-init.js"
```

### Verificación Post-Recovery

```bash
# v10.15 OMEGA-ALPHA: PAPER y LIVE simétricos a 8
ssh ubuntu@158.180.47.254 "pm2 env 52 | grep MAX_CONCURRENT_TRADES"  # Debe ser 8
ssh ubuntu@158.180.47.254 "pm2 env 52 | grep MAX_LEVERAGE"           # Debe ser 10
ssh ubuntu@158.180.47.254 "pm2 env 52 | grep KELLY_FRACTION"         # Debe ser 0.5

# Verificar Redis — v10.15 keys
ssh ubuntu@158.180.47.254 "redis-cli GET system:version"
ssh ubuntu@158.180.47.254 "redis-cli GET system:defcon_config"
ssh ubuntu@158.180.47.254 "redis-cli GET atr:avg14:BTCUSDT"          # Baseline debe existir
ssh ubuntu@158.180.47.254 "redis-cli GET atr:avg14:history:BTCUSDT | python3 -c 'import json,sys; d=json.loads(sys.stdin.read()); print(d[-1])'"  # Último día histórico

# Verificar procesos — debe incluir EtherAI-ATR-Avg14
ssh ubuntu@158.180.47.254 "pm2 list | grep -E 'Executor|RiskManager|Analyst|ATR-Avg14|Panopticon'"
ssh ubuntu@158.180.47.254 "pm2 list"
```

### Dashboard

```bash
# Quantum Oracle (v4.0) - Recomendado
ssh -t ubuntu@158.180.47.254 "cd /home/davicho/EtherAI_AgentTrade_OS/backend && node scripts/quantum-oracle-dashboard.js"

# Quant Audit (v1.0) - Legacy
ssh -t ubuntu@158.180.47.254 "cd /home/davicho/EtherAI_AgentTrade_OS/backend && node scripts/quant-audit-dashboard.js"
```

## Limites Corporativos

| Mode | Max Trades | Rol |
|------|-----------|-----|
| PAPER | 50 | Aspiradora Masiva |
| LIVE | 15 | Francotirador Élite |

## Errores Comunes

| Error | Causa | Solución |
|-------|------|---------|
| MAX_CONCURRENT_TRADES = 3 | PM2 cache | `pm2 delete all && pm2 start ecosystem.config.cjs` |
| Module not found | Script no subido | scp script.js |
| Proceso "errored" | Falta script | Subir script faltante y restart |