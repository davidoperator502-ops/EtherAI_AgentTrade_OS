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
# Verificar límites de executors
ssh ubuntu@158.180.47.254 "pm2 env 52 | grep MAX_CONCURRENT_TRADES"  # PAPER → debe ser 50
ssh ubuntu@158.180.47.254 "pm2 env 53 | grep MAX_CONCURRENT_TRADES"  # LIVE → debe ser 15

# Verificar Redis
ssh ubuntu@158.180.47.254 "redis-cli GET system:version"
ssh ubuntu@158.180.47.254 "redis-cli GET system:defcon_config"

# Verificar procesos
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