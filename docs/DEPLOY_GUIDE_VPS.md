# 🚀 GUÍA DE DESPLIEGUE ETHERAI AGENTTRADE OS - VPS FRANKFURT

## Prerequisites

| Recurso | Mínimo | Recomendado |
|--------|--------|-------------|
| vCPU | 4 | 8 |
| RAM | 8 GB | 16 GB |
| SSD | 50 GB | 100 GB |
| Ubicación | Frankfurt | Frankfurt |
| OS | Debian 12 | Debian 12 |

Proveedores recomendados: Contabo (Alemania), DigitalOcean (Frankfurt), Hetzner (Frankfurt).

---

## Paso 1: Provisionar VPS

```bash
# Conexión SSH
ssh root@TU_IP_VPS

# Actualizar sistema
apt update && apt upgrade -y

# Instalar dependencias
apt install -y curl git nginx certbot python3-certbot-nginx docker.io docker-compose
```

---

## Paso 2: Clonar Repositorio

```bash
cd /opt
git clone https://github.com/TU_USUARIO/EtherAI-AgentTrade-OS.git
cd EtherAI-AgentTrade-OS
```

---

## Paso 3: Configurar Variables de Entorno

```bash
# Copiar ejemplo
cp backend/.env.local backend/.env.production

# Editar con tus valores
nano backend/.env.production

# Contenido mínimo:
REDIS_HOST=redis
REDIS_PORT=6379
USE_DEPTH_STREAM=true
LIVE_TRADING_ENABLED=false
GROK_API_KEY=tu_api_key_xai
ATR_PERIOD=14
TRAILING_MULTIPLIER=1.5
MAX_DRAWDOWN=10
```

---

## Paso 4: Construir y Ejecutar con Docker

```bash
# Construir imágenes
docker compose -f docker-compose.prod.yml build

# Iniciar servicios
docker compose -f docker-compose.prod.yml up -d

# Verificar estado
docker compose -f docker-compose.prod.yml ps

# Ver logs
docker compose -f docker-compose.prod.yml logs -f etherai-agents
```

---

## Paso 5: Verificar Servicios

```bash
# Redis
docker exec etherai-redis redis-cli ping
# Expected: PONG

# Prometheus
curl http://localhost:9090/-/healthy
# Expected: OK

# Grafana
curl http://localhost:3000/api/health
# Expected: {"message":"OK"}

# Agentes
docker exec etherai-agents pm2 list
```

---

## Paso 6: Configurar Nginx + SSL (Producción)

```bash
# Generar certificado
certbot --nginx -d tu-dominio.com -d www.tu-dominio.com

# Configurar nginx
nano /etc/nginx/sites-available/etherai

server {
    listen 80;
    server_name tu-dominio.com;

    location / {
        proxy_pass http://localhost:3002;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_cache_bypass $http_upgrade;
    }

    location /api {
        proxy_pass http://localhost:3001;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
    }
}

ln -s /etc/nginx/sites-available/etherai /etc/nginx/sites-enabled/
nginx -t
systemctl reload nginx
```

---

## Paso 7: Monitoreo

```bash
# Prometheus: http://tu-dominio.com:9090
# Grafana: http://tu-dominio.com:3000 (admin/admin)
# Logs: docker compose logs -f
# Health: docker exec etherai-agents pm2 monit
```

---

## Troubleshooting

```bash
# Reiniciar agentes
docker restart etherai-agents

# Ver memoria Redis
docker exec etherai-redis redis-cli INFO memory

# Limpiar Redis
docker exec etherai-redis redis-cli FLUSHALL

# Ver logs de un agente específico
docker compose logs -f etherai-agents --tail=100

# Rebuild completo
docker compose -f docker-compose.prod.yml down
docker compose -f docker-compose.prod.yml build --no-cache
docker compose -f docker-compose.prod.yml up -d
```

---

## Latencia Esperada

| Ruta | Latencia |
|------|---------|
| VPS → Binance WS | ~4-6ms |
| VPS → Binance HTTP | ~8-12ms |
| End-to-end (signal→execute) | <200ms |

---

## Mantenimiento

```bash
# Backup diario (agregar a crontab)
0 2 * * * cd /opt/EtherAI-AgentTrade-OS && ./scripts/backup.sh

# Actualización
git pull origin main
docker compose -f docker-compose.prod.yml build
docker compose -f docker-compose.prod.yml up -d
```

---

**✅ Deploy completado.醚AI corriendo en producción**