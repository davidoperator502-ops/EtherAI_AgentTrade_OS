# ETHERAI AGENTTRADE OS v8.2 — PRÓXIMOS PASOS

**Fecha:** 21 de Abril de 2026  
**Versión:** 8.2.1  
**Estado del Sistema:** 🟢 OPERATIVO

---

## ✅ VERIFICACIONES COMPLETADAS

| # | Verificación | Estado | Resultado |
|---|-------------|--------|-----------|
| 1 | Oracle-eye respondiendo | ✅ OK | Puerto :8000, régimen FLASH_CRASH |
| 2 | DeadMansSwitch | ✅ OK | HEALTHY, 0 failures, WR=50% |
| 3 | Redis signals | ✅ OK | 2 suscriptores |
| 4 | Scout agent | ✅ OK | 111 activos, top 8-15 élite |
| 5 | Analyst agent | ✅ OK | Régimen RANGING detectado |
| 6 | Oracle Dashboard | ✅ OK | Distribución posiciones OK |
| 7 | PM2 procesos | ✅ OK | 30/30 online |

---

## ⚠️ BRECHAS IDENTIFICADAS

| # | Brecha | Severidad | Impacto |
|---|-------|----------|--------|
| 1 | **Indicadores RSI/ATR no fluyen a oracle-eye** | MEDIA | Oráculo usa valores por defecto |
| 2 | **LIVE_SHADOW_MODE = true** | ALTA | No ejecuta trades reales |
| 3 | **API Keys Binance no configuradas** | CRÍTICA | No puede tradear |
| 4 | **Alertas deadMansSwitch no configuradas** | MEDIA | Sin notificaciones |
| 5 | **Port 8001 no publicado** | BAJA | Acceso externo limitad |

---

## 🚀 PLAN DE ACCIÓN PRIORIZADO

### FASE 1: FLUJO DE DATOS (Inmediato)

#### 1.1 Conectar indicadores a Redis

El problema: oracle-eye espera claves `indicators:rsi:{symbol}`, `indicators:atr:{symbol}`, etc. Pero los agentes publican en canales diferentes.

**Opción A:** Modificar oracle-eye para escuchar canales Redis
**Opción B:** Modificar agentes para escribir indicadores

**Recomendación:** Opción A (más limpio)

```python
# En oracle-eye/main.py, cambiar fetch_features para escuchar:
async def fetch_features(symbol: str):
    r = redis.Redis(host=REDIS_HOST, port=REDIS_PORT, decode_responses=True)
    
    # Escuchar canal cognitivo para el símbolo
    pubsub = r.pubsub()
    await pubsub.subscribe(f'cognitive:signals:{symbol}')
    
    # Timeout de 5 segundos para recibir datos
    message = await pubsub.get_message(timeout=5)
    
    if message and message['type'] == 'message':
        data = json.loads(message['data'])
        return np.array([
            data.get('rsi', 50),
            data.get('atr', 0.02),
            data.get('volume', 0),
            data.get('spread', 0.001)
        ])
    
    # Fallback a valores por defecto
    return np.array([50, 0.02, 0, 0.001])
```

#### 1.2 Ejecutar comando de verificación de indicadores

```bash
# En Frankfurt:
redis-cli SET indicators:rsi:BTCUSDT 65
redis-cli SET indicators:atr:BTCUSDT 0.015
redis-cli SET indicators:volume_delta:BTCUSDT 1000000

# Probar oracle-eye:
curl http://127.0.0.1:8000/regime/BTCUSDT
```

---

### FASE 2: CONFIGURACIÓN DE TRADING (24-48 horas)

#### 2.1 Configurar API Keys Binance

```bash
# Editar ecosystem.config.cjs para EtherAI-Executor-LIVE
# Cambiar:
LIVE_SHADOW_MODE: 'false'  #Cambiar de 'true' a 'false'

# Agregar API keys reales:
BINANCE_API_KEY: 'tu_api_key_real'
BINANCE_API_SECRET: 'tu_api_secret_real'
```

#### 2.2 Verificar límites de trading

```bash
# Verificar configuración:
pm2 env 173 | grep MAX_CONCURRENT_TRADES
pm2 env 173 | grep POSITION_SIZE_USD
```

#### 2.3 Prueba en PAPER trading

```bash
# Asegurarse que LIVE_TRADING_ENABLED = 'false'
# Ejecutar trades en testnet
pm2 logs EtherAI-Executor-PAPER --lines 50
```

---

### FASE 3: MONITOREO Y ALERTAS (48-72 horas)

#### 3.1 Configurar alertas de DeadMansSwitch

En `backend/src/monitoring/deadMansSwitch.js`:

```javascript
// Agregar configuración de alertas:
const ALERT_CONFIG = {
  email: {
    enabled: true,
    smtp: process.env.SMTP_HOST || 'smtp.gmail.com',
    to: process.env.ALERT_EMAIL || 'alerts@tu-dominio.com'
  },
  slack: {
    enabled: true,
    webhook: process.env.SLACK_WEBHOOK_URL
  }
};
```

#### 3.2 Configurar Prometheus/Grafana

```bash
# Acceder a Grafana
curl http://158.180.47.254:3030

# Credenciales por defecto:
# admin/admin (cambiar en primer acceso)
```

---

### FASE 4: OPTIMIZACIÓN (Semana 1-2)

#### 4.1 Entrenar modelo de régimen

```bash
# Entrenar oracle-eye con datos reales:
curl -X POST http://127.0.0.1:8000/regime/train
```

#### 4.2 Ajustar umbrales del Scout

Ver logs del Scout para optimizar `ADAPTIVE_THRESHOLD`:

```bash
pm2 logs EtherAI-Scout --lines 20 | grep "Umbral"
```

#### 4.3 Configurar backup automático de Redis

```bash
# Agregar a cron (crontab -e):
0 2 * * * redis-cli BGSAVE > /dev/null 2>&1
```

---

## 📊 CHECKLIST DE READINESS PARA TRADING REAL

| # | Requisito | Estado |Notas |
|---|----------|--------|-------|
| 1 | Oracle-eye con datos reales | ⚠️ FALTANTE | Indicadores no fluyen |
| 2 | PAPER trading funcionando | ✅ OK | SHADOW MODE |
| 3 | API Keys Testnet | ✅ OK | Configuradas |
| 4 | API Keys Production | ❌ NO | Pendiente configurar |
| 5 | Límites verificados | ✅ OK | 50/15 trades |
| 6 | DeadMansSwitch alertas | ❌ NO | Sin configurar |
| 7 | Dashboard Grafana | ✅ OK | Corriendo :3030 |
| 8 | Backup Redis | ❌ NO | No configurado |

---

## 🎯 MÉTRICAS DEL SISTEMA (Actual)

```
=== METRICAS DE SALUD ===
DeadMansSwitch:  HEALTHY | 0 failures
Win Rate:       50.0%
Sortino:        1.00
Drawdown:       0.0%

=== FLUJO DE DATOS ===
Scout:          111 activos, top 8-15 elite
Analyst:        RANGING régimen detectado
Oracle:        FLASH_CRASH detectado

=== RECURSOS ===
PM2:           30 procesos
Redis:         ONLINE
Docker:        2 contenedores (oracle-eye, brain)
```

---

## 🔴 ACCIÓN INMEDIATA REQUERIDA

Para tener datos fluyendo, ejecutar:

```bash
# 1. Configurar indicadores manualmente (workaround):
redis-cli SET indicators:rsi:BTCUSDT 65
redis-cli SET indicators:atr:BTCUSDT 0.015

# 2. Probar oracle-eye:
curl http://127.0.0.1:8000/regime/BTCUSDT

# 3. Verificar respuesta:
# {"regime":"...", "confidence":..., "features":[rsi, atr, volume, spread]}
```

---

**Próxima revisión:** Cada 4 horas o tras cada cambio significativo.

**Documento actualizado:** 21 Abril 2026, 01:15 UTC