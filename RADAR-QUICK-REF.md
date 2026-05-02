# RADAR REMOTO - Quick Reference

## Scripts (en raíz del proyecto)
| Script | Propósito |
|--------|-----------|
| `./start-radar.sh` | Inicia túneles SSH + Frontend |
| `./check-radar.sh` | Verifica estado de túneles y Frankfurt |
| `./stop-radar.sh` | Detiene túneles y Frontend |
| `./keepalive-radar.sh` | Auto-reconexión (ejecutar en terminal separada) |

## Puertos
| Local | Destino | Uso |
|-------|---------|-----|
| 3000 | localhost | Frontend (Next.js) |
| 3001 | Frankfurt:3001 | Backend API + Socket.IO |
| 3099 | Frankfurt:3099 | Telemetry API |

## URLs
- Dashboard: http://localhost:3000
- Panopticon (tiempo real): http://localhost:3000/panopticon
- Audit: http://localhost:3000/audit

## Comandos útiles
```bash
# Verificar estado completo
./check-radar.sh

# Ver logs del frontend
tail -f /tmp/frontend-radar.log

# Ver logs de túneles SSH
tail -f /tmp/ssh-tunnels.log

# Matar procesos locales (liberar RAM)
pm2 kill

# Probar conexión a Frankfurt manualmente
curl -s http://localhost:3001/api/panopticon/health | python3 -m json.tool
```

## Resolución de problemas
- **Frontend no carga**: `pm2 kill` → `./start-radar.sh`
- **Túneles no conectan**: Verificar SSH key: `ssh ubuntu@158.180.47.254`
- **Socket.IO no conecta**: Verificar que el proceso `EtherAI-Backend` esté online en Frankfurt
- **Puerto ocupado**: `ss -tlnp | grep PUERTO` → `kill -9 PID`
