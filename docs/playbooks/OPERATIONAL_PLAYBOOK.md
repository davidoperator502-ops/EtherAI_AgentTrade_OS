# EtherAI AgentTrade OS - Playbook Operacional

## Información General

| Campo | Valor |
|-------|-------|
| Versión | v2.9 |
| Ubicación | `/home/davicho/EtherAI AgentTrade OS` |
| Modo Actual | PAPER TRADING |
| Servidor | Oracle VPS (Debian/Ubuntu) |

---

## Daily Operations

### Verificación Matutina
```bash
cd "/home/davicho/EtherAI AgentTrade OS"

# 1. Health check completo
./scripts/health-check.sh

# 2. Verificar agentes
pm2 list

# 3. Verificar Redis
redis-cli KEYS "*" | wc -l

# 4. Verificar Puertos
curl -s http://localhost:3001/api/health
```

### Monitoreo Durante el Día
```bash
# Monitor en tiempo real (Ctrl+C para salir)
./scripts/monitor.sh

# O ver logs específicos
pm2 logs EtherAI-Orchestrator -f
pm2 logs EtherAI-Scout -f
```

### Verificación Nocturna
```bash
# Guardar estado
pm2 save

# Backup Redis
./scripts/backup-redis.sh

# Revisar trades del día
redis-cli LRANGE trade_history 0 9
```

---

## Emergency Procedures

### 1. Un Agente Cae
```bash
# Ver estado
pm2 show [nombre-agente]

# Reiniciar
pm2 restart [nombre-agente]

# Ver logs
pm2 logs [nombre-agente] --lines 50
```

### 2. Varios Agentes Caen
```bash
# Reiniciar todos
pm2 restart all

# O iniciar sistema completo
./scripts/stop-full.sh
./scripts/start-full.sh
```

### 3. Problemas con Redis
```bash
# Verificar conexión
redis-cli ping

# Ver keys
redis-cli KEYS "*" | wc -l

# Problema grave - PURGAR (⚠️)
redis-cli FLUSHALL
```

### 4. Sistema Completo Caído
```bash
# 1. Verificar Redis
redis-server --daemonize yes

# 2. Iniciar sistema
./scripts/start-full.sh

# 3. Verificar
./scripts/health-check.sh
```

---

## Key Metrics

| Métrica | Objetivo | Alerta |
|---------|----------|--------|
| Win Rate | >60% | <50% |
| Max Drawdown | <10% | >15% |
| Sharpe Ratio | >1.5 | <1.0 |
| Latencia Binance | <100ms | >200ms |
| Latencia Redis | <10ms | >50ms |

---

## Puertos y Servicios

| Puerto | Servicio | Estado |
|--------|----------|--------|
| 3001 | Backend API | http://localhost:3001 |
| 8080 | Frontend Dashboard | http://localhost:8080 |
| 3005 | Foresight API | http://localhost:3005 |
| 6379 | Redis | localhost:6379 |

---

## Comandos de Emergencia

```bash
# DETENER TODO
./scripts/stop-full.sh
pm2 delete all

# REINICIAR TODO
./scripts/start-full.sh

# BACKUP DE EMERGENCIA
redis-cli SAVE
pm2 save

# VER LOGS
pm2 logs --err --nostream
```

---

## Notas Importantes

1. **MODO PAPER TRADING**: LIVE_TRADING=false en .env.local
2. **EtherAI-Predictor**: Usando LLM (contrario a Soberanía Matemática)
3. **WebSocket Scout**: 20 errores en shard #4 (reconexiones)
4. **EtherAI-Operator**: 5+ restarts (revisar logs)

---

## Contactos y Referencias

- **Comandos**: `COMANDOS_ETHERAI.txt`
- **Endpoints**: `ENDPOINTS.md`
- **Documentación**: `AGENTS.md`
- **Latencia**: `FASE3_LATENCY.md`

---

*Actualizado: 2026-04-17*
*Versión: v2.9*