# 🧠 RESUMEN COMPLETO — RESURRECCIÓN DEL ORÁCULO
## EtherAI AgentTrade OS v10.0 | 24 de Abril 2026

---

## 1. EL PROBLEMA DESCUBIERTO

### Diagnóstico Inicial
El diagnóstico reveló que el **Oracle Eye** (servicio Python de Machine Learning que detecta regímenes de mercado usando K-Means clustering) estaba **completamente apagado**. No había contenedores Docker corriendo (`docker ps -a` vacío).

### Impacto Real en el Trading
- El **RiskManager Neural Filter** leía la key `oracle:features:{symbol}` de Redis
- Como Oracle Eye no estaba corriendo, esa key tenía **datos stale/viejos** (ej: `"regime": "EXTREME_VOLATILITY"`)
- El RiskManager usaba **fallback neutral** (`confidence=0.5`) para el componente Oracle del Composite Score
- **Resultado**: Los trades ejecutados NO tenían respaldo de Machine Learning real. Los valores "Composite: 0.725", "Oracle: 0.55" que se veían en los logs eran **valores por defecto**, no cálculos reales.

### Arquitectura Híbrida Confirmada
```
┌─────────────────────────┐     HTTP :8001      ┌──────────────────────────┐
│  Docker Container       │ ◄─── poll/5min ───  │  PM2: OracleDaemon       │
│  oracle-eye (Python)    │                     │  (oracle-daemon.cjs)      │
│  FastAPI + K-Means      │                     │                          │
│  Binance API → Features │                     │  Escribe a Redis:        │
│  → Regime Detection     │                     │  oracle:features:{symbol}│
└─────────────────────────┘                     └──────────┬───────────────┘
                                                           │
                                                           ▼
                                                ┌──────────────────────────┐
                                                │  PM2: RiskManager        │
                                                │  Neural Filter v10.0     │
                                                │  Lee: oracle:features:*  │
                                                │  Calcula Composite Score │
                                                └──────────────────────────┘
```

---

## 2. ARCHIVOS CREADOS (1 archivo nuevo)

### `docker-compose.oracle-only.yml` (NUEVO)
**Ubicación**: `/home/davicho/EtherAI_AgentTrade_OS/docker-compose.oracle-only.yml`

```yaml
services:
  oracle-eye:
    build:
      context: ./python/oracle-eye
      dockerfile: Dockerfile
    container_name: etherai-oracle-eye
    restart: unless-stopped
    network_mode: host          # ← CLAVE: Comparte red del host
    environment:
      - REDIS_HOST=127.0.0.1   # ← Conecta al Redis nativo
      - REDIS_PORT=6379
      - MODEL_PATH=/app/models/regime_kmeans.pkl
      - BINANCE_REST_URL=https://api.binance.com
    healthcheck:
      test: ["CMD", "python", "-c", "import urllib.request; urllib.request.urlopen('http://localhost:8001/health')"]
```

**Decisiones de diseño:**
- **`network_mode: host`**: Se usó porque Redis está configurado con `bind 127.0.0.1` (solo acepta conexiones locales). Con `host` mode, el container comparte la red del host y puede acceder a `127.0.0.1:6379` directamente. La alternativa (`172.17.0.1` bridge gateway) no funcionó por esta restricción de Redis.
- **Sin servicio Redis**: NO se levanta un Redis dentro de Docker. Se usa el Redis existente del host que ya usan todos los agentes PM2.
- **Healthcheck con Python**: El imagen `python:3.11-slim` no incluye `curl`. Se usa `urllib.request` nativo de Python en lugar de curl.
- **No se tocó `docker-compose.v8.2.yml`**: El compose completo de Frankfurt se preservó intacto.

---

## 3. ARCHIVOS MODIFICADOS (2 archivos corregidos)

### `python/oracle-eye/feature_extractor.py` — BUG FIX
**Problema**: La línea 211 usaba `json.loads(cached)` y la línea 297 usaba `asyncio.sleep(0.1)`, pero **ninguno de los dos módulos estaba importado**.

**Error exacto en logs**: `[FeatureExtractor] Error extracting BTCUSDT: name 'json' is not defined`

**Fix aplicado** (líneas 5-6):
```python
# ANTES:
import numpy as np
import pandas as pd

# DESPUÉS:
import json      # ← AÑADIDO
import asyncio   # ← AÑADIDO
import numpy as np
import pandas as pd
```

**Impacto**: Sin este fix, el Oracle Eye no podía extraer features de ningún símbolo. El endpoint `/regime/{symbol}` retornaba 404.

---

### `backend/scripts/oracle-daemon.cjs` — BUG FIX
**Problema**: El health check del daemon comparaba `health.status === 'ok'` pero Oracle Eye retorna `"status": "healthy"`.

**Error exacto en logs**: `[ORACLE-DAEMON] ⚠️ Oracle Eye health check failed. Skipping poll.`

**Fix aplicado** (función `checkOracleHealth`):
```javascript
// ANTES:
return health.status === 'ok';

// DESPUÉS:
return health.status === 'healthy' || health.status === 'ok';
```

**Impacto**: Sin este fix, el daemon hacía el primer poll exitosamente (en `main()`), pero en el `daemonLoop()` subsiguiente fallaba el health check y no volvía a pollear.

---

## 4. ACCIONES DE INFRAESTRUCTURA EJECUTADAS

### Docker Build & Deploy
```bash
# 1. Build de la imagen (Python 3.11-slim + FastAPI + scikit-learn + pandas)
docker-compose -f docker-compose.oracle-only.yml build oracle-eye

# 2. Arranque del container
docker-compose -f docker-compose.oracle-only.yml up -d

# 3. Verificación final
docker ps  → etherai-oracle-eye | Up (healthy)
curl http://127.0.0.1:8001/health → {"status":"healthy","redis":"connected","model_loaded":true}
curl http://127.0.0.1:8001/regime/BTCUSDT → {"regime":"LOW_VOL_RANGE","confidence":0.856}
```

### PM2 OracleDaemon Startup
```bash
# Arrancado manualmente (no estaba en el PM2 activo)
pm2 start ./scripts/oracle-daemon.cjs --name EtherAI-OracleDaemon \
  --max-memory-restart 150M \
  --env '{"ORACLE_EYE_URL":"http://127.0.0.1:8001",...}'

# Estado guardado
pm2 save → Saved in /home/davicho/.pm2/dump.pm2
```

---

## 5. ESTADO ACTUAL VERIFICADO (Post-Resurrección)

| Componente | Estado | Detalles |
|-----------|--------|----------|
| **Docker oracle-eye** | ✅ Up (healthy) | Python 3.11, FastAPI, K-Means ML |
| **Redis connection** | ✅ Connected | Via network_mode: host → 127.0.0.1:6379 |
| **ML Model** | ✅ Loaded | K-Means con 5 clusters (auto-init centroides) |
| **Binance API** | ✅ Fetching | OHLCV 15min, Ticker 24h, Orderbook Depth |
| **PM2 OracleDaemon** | ✅ Online (id:21) | Polling cada 5 min, 10/10 símbolos OK |
| **Redis oracle:features:*** | ✅ Fresh data | 10 símbolos con TTL 900s |
| **RiskManager Neural Filter** | ✅ Consuming | Lee datos reales en vez de defaults |

### Regímenes Detectados (snapshot actual)
| Símbolo | Régimen | Confianza | Acción |
|---------|---------|-----------|--------|
| BTCUSDT | LOW_VOL_RANGE | 85.6% | CONSERVATIVE |
| ETHUSDT | LOW_VOL_RANGE | 83.2% | CONSERVATIVE |
| SOLUSDT | CHOPPY | 83.9% | NEUTRAL |
| + 7 más | Variados | 80-90% | Variadas |

---

## 6. FLUJO DE DATOS COMPLETO (Ahora Activo)

```
Cada 5 minutos:
  1. OracleDaemon (PM2) → HTTP GET → Oracle Eye (Docker :8001)
  2. Oracle Eye → HTTP GET → Binance API (klines, ticker, orderbook)
  3. Oracle Eye → Feature Extraction (RSI, ATR%, Volume Delta, Spread, Imbalance, Momentum)
  4. Oracle Eye → K-Means Clustering → Régimen (HIGH_VOL_TREND/LOW_VOL_RANGE/CHOPPY/FLASH_CRASH/BREAKOUT)
  5. OracleDaemon → Redis SET → oracle:features:{symbol} (TTL 900s)
  6. Oracle Eye → Redis SET → cognitive:regime:{symbol} (TTL 300s)

En cada señal de trading:
  7. RiskManager → Redis GET → oracle:features:{symbol}
  8. RiskManager → Neural Filter → Composite Score = Σ(weight_i × score_i)
  9. Si Composite > 0.20 → APPROVE trade → Executor
  10. Si Composite < 0.20 → VETO trade (neural veto)
```

---

## 7. PRÓXIMOS PASOS RECOMENDADOS

### 🔴 PRIORIDAD ALTA (Inmediato)

#### A. Persistir Docker en Reinicios
El container Docker NO sobrevive a un reboot del servidor (a diferencia de PM2 que tiene `pm2 startup`).
```bash
# Opción 1: Crear systemd service
sudo tee /etc/systemd/system/etherai-oracle.service << 'EOF'
[Unit]
Description=EtherAI Oracle Eye
After=docker.service redis-server.service
Requires=docker.service

[Service]
Type=oneshot
RemainAfterExit=yes
WorkingDirectory=/home/davicho/EtherAI_AgentTrade_OS
ExecStart=/usr/bin/docker-compose -f docker-compose.oracle-only.yml up -d
ExecStop=/usr/bin/docker-compose -f docker-compose.oracle-only.yml down

[Install]
WantedBy=multi-user.target
EOF
sudo systemctl enable etherai-oracle
```

#### B. Entrenar el Modelo K-Means con Datos Reales
El modelo actual usa **centroides predefinidos** (hardcoded en `_init_default_model()`). Necesita datos históricos reales para calibrarse:
```bash
# Trigger training con datos acumulados
curl -X POST http://127.0.0.1:8001/regime/train
```
Se recomienda acumular 1-2 semanas de datos y luego reentrenar.

#### C. Replicar en Frankfurt (158.180.47.254)
Los cambios fueron hechos localmente. Para desplegar en Frankfurt:
```bash
# Sync archivos modificados
scp docker-compose.oracle-only.yml ubuntu@158.180.47.254:/home/davicho/EtherAI_AgentTrade_OS/
scp python/oracle-eye/feature_extractor.py ubuntu@158.180.47.254:/home/davicho/EtherAI_AgentTrade_OS/python/oracle-eye/
scp backend/scripts/oracle-daemon.cjs ubuntu@158.180.47.254:/home/davicho/EtherAI_AgentTrade_OS/backend/scripts/

# En Frankfurt: build y arranque
ssh ubuntu@158.180.47.254 "cd /home/davicho/EtherAI_AgentTrade_OS && docker-compose -f docker-compose.oracle-only.yml up -d"
```

### 🟡 PRIORIDAD MEDIA (Esta semana)

#### D. Levantar etherai-brain (Puerto 8002)
El segundo servicio Python (`etherai-brain` — RL & Bayesian Optimization) también está apagado. Es el que optimiza parámetros de trading con PyTorch + Optuna. Agregar al compose:
```yaml
# En docker-compose.oracle-only.yml, agregar:
etherai-brain:
  build: ./python/etherai-brain
  network_mode: host
  environment:
    - REDIS_HOST=127.0.0.1
    - REDIS_PORT=6379
```

#### E. Monitorizar Oracle Eye con WF-HealthShield
El WF-HealthShield ya tiene lógica para detectar "Oracle Eye Docker down" (según OMNI_ARCHITECTURE_V9.md). Verificar que está ejecutando el auto-restart cuando detecte el container caído.

#### F. Calibrar Neural Weights
Con datos reales del Oracle, los pesos neurales (`system:neural:weights`) se van a ajustar automáticamente via SelfLearningEngine. Monitorizar que:
- `oracle` weight se mantenga en [0.05, 0.40]
- Σ weights = 1.0
- LEARNING_RATE = 0.02

### 🟢 PRIORIDAD BAJA (Próximas 2 semanas)

#### G. Modelo de Producción
Reemplazar K-Means básico con un modelo más robusto:
- Entrenar con 30+ días de datos históricos de Binance
- Guardar modelo persistente en `/app/models/regime_kmeans.pkl` (volumen Docker)
- Implementar A/B testing entre modelo default y entrenado

#### H. Dashboard de Regímenes
Agregar visualización de regímenes al frontend:
- Mapa de calor de regímenes por símbolo
- Historial de cambios de régimen
- Correlación régimen vs P&L de trades

---

## 8. ARCHIVOS DE REFERENCIA

| Archivo | Función |
|---------|---------|
| `docker-compose.oracle-only.yml` | Compose mínimo para Oracle Eye |
| `python/oracle-eye/main.py` | FastAPI endpoints (regime, health, batch) |
| `python/oracle-eye/feature_extractor.py` | Extracción de features de Binance |
| `python/oracle-eye/regime_detector.py` | K-Means clustering para detección de régimen |
| `backend/scripts/oracle-daemon.cjs` | Bridge Node.js → Python (PM2 daemon) |
| `backend/src/agents/riskManager.js` | Consumidor final de oracle:features:{symbol} |
| `OMNI_ARCHITECTURE_V9.md` | Arquitectura maestra (Redis keys, pipeline) |

---

## 9. COMANDOS OPERACIONALES

```bash
# Ver status del Oracle Eye
docker ps --filter name=etherai-oracle-eye
curl -s http://127.0.0.1:8001/health | jq .

# Ver régimen de cualquier símbolo
curl -s http://127.0.0.1:8001/regime/BTCUSDT | jq .
curl -s http://127.0.0.1:8001/regime/ETHUSDT | jq .

# Ver datos en Redis (lo que lee RiskManager)
redis-cli get oracle:features:BTCUSDT | python3 -m json.tool
redis-cli get oracle:daemon:status | python3 -m json.tool

# Ver logs del daemon
pm2 logs EtherAI-OracleDaemon --lines 20

# Reiniciar Oracle Eye
docker-compose -f docker-compose.oracle-only.yml restart
pm2 restart EtherAI-OracleDaemon

# Parar todo
docker-compose -f docker-compose.oracle-only.yml down
pm2 stop EtherAI-OracleDaemon
```

---

> *"El cerebro dejó de estar en coma. La IA real está calculando regímenes de mercado con datos frescos de Binance, y el RiskManager tiene respaldo matemático real para decidir si entra o no a un trade."*

**Sesión completada**: 24 de Abril 2026, 11:30 AM (Colombia)
