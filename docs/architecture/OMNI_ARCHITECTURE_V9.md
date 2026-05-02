# OMNI_ARCHITECTURE_V9.md — Documento Maestro de Arquitectura

**Versión:** 10.0 (Neural Ledger)  
**Fecha:** 23 de Abril 2026  
**Estado:** OPERATIVO  
**Clasificación:** INTOCABLE — Cualquier cambio requiere aprobación del Comandante

---

## 1. PIPELINE DE TRADING (INTOCABLE)

```
Scout → SIGNAL_DETECTED → Analyst → ANALYSIS_COMPLETE → RiskManager → RISK_DECISION → Executor
```

### Canales Redis Pub/Sub — Pipeline Principal

| Canal | Publisher | Subscriber | Función |
|-------|----------|------------|---------|
| `SIGNAL_DETECTED` | Scout | Analyst, OrderFlowTox | Señal de entrada detectada |
| `ANALYSIS_COMPLETE` | Analyst | RiskManager | Análisis técnico completado |
| `RISK_DECISION` | RiskManager | Executor | Decisión de riesgo aprobada |
| `POSITION_OPEN` | Executor | RiskManager, PriceFeed | Posición abierta |
| `POSITION_CLOSED` | Executor | PriceFeed | Posición cerrada |
| `TRADE_COMPLETE` | Executor | SelfLearningEngine | Trade cerrado (para aprendizaje) |
| `PRICE_UPDATE` | PriceFeed | RiskManager | Actualización de precio |
| `CLOSE_POSITION` | RiskManager | Executor | Orden de cierre |
| `DEFCON_TRIGGER` | FlashCrashGuardian | RiskManager | Crash detectado |
| `KILL_SWITCH` | FlashCrashGuardian | Executor, server.js | Parada de emergencia |

---

## 2. ESCUDOS V9.0 (NUNCA MODIFICAR)

> ⚠️ **STEEL RULE**: Estos parámetros son INMUTABLES. Cualquier LLM o humano que intente modificarlos está violando el protocolo de seguridad del sistema.

| Escudo | Valor | Ubicación | Líneas |
|--------|-------|-----------|--------|
| MAX_CONCURRENT_TRADES | 5 | executorAgent.js + ecosystem.config.cjs | env var |
| POSITION_SIZE_USD | $20 | executorAgent.js + ecosystem.config.cjs | env var |
| Stop-Loss CCXT | Rígido (Anti-Stop-Hunt 3-tick) | riskManager.js | L1180-1270 |
| Volatility Shield HIGH | 4% ATR → Risk 50% | riskManager.js | L1277 |
| Volatility Shield EXTREME | 7% ATR → Pausa total | riskManager.js | L1279 |
| StairLock | $10 steps, capital lock | executorAgent.js | L280-298 |
| Titanium HWM | High-Water Mark + progressive lock | riskManager.js | L100-180 |
| Emergency Pause | Global volatility pause | riskManager.js | L1320-1324 |

---

## 3. AGENTES CONSENSUS — Neural Filter v10.0

### Regla Fundamental
**Los agentes phantom solo pueden REDUCIR confianza (VETO), NUNCA forzar trades ni aumentar confianza más allá del score del Analyst.**

### Agentes y sus Fuentes de Datos

| Agente | Redis Key Escribe | Consumidor | Función |
|--------|-------------------|------------|---------|
| OrderFlowTox | `toxicity:score:{symbol}` | RiskManager Neural Filter | Detecta toxicidad en order flow |
| SentimentNews | `macro:sentiment`, `macro:fear_greed_index` | RiskManager Neural Filter | Fear & Greed Index |
| WhaleTracker | `whale:alert:{symbol}` | RiskManager Neural Filter | Presión de ballenas |
| Oracle Eye (Python) | `oracle:features:{symbol}` | RiskManager Neural Filter | Detección de régimen ML |
| WF-Judge | `wfa:latest:{symbol}` | RiskManager Neural Filter | Score Walk-Forward Analysis |
| ArbitrageScanner | `ARBITRAGE_OPPORTUNITY` (ch) | server.js HAWKEYE | Oportunidades de arbitraje |
| HedgingAgent | `HEDGE_RECOMMENDATION` (ch) | server.js HAWKEYE | Recomendaciones de hedge |

### Fail-Safe Pattern

```javascript
// TODOS los reads de agentes phantom siguen este patrón:
const data = await redis.get(`key:${symbol}`).catch(() => null);
const parsed = data ? JSON.parse(data) : {};
const score = parseFloat(parsed.score || 0.5); // 0.5 = neutral si no hay datos
```

---

## 4. NEURAL LEDGER (AUTO-WEIGHTING)

### Redis Key: `system:neural:weights` (Hash)

| Campo | Rango | Default | Descripción |
|-------|-------|---------|-------------|
| oracle | [0.05, 0.40] | 0.20 | Oracle Eye ML regime |
| wfa | [0.05, 0.40] | 0.25 | Walk-Forward Analysis |
| orderflow | [0.05, 0.40] | 0.15 | OrderFlowTox toxicity |
| sentiment | [0.05, 0.40] | 0.10 | Fear & Greed sentiment |
| whale | [0.05, 0.40] | 0.10 | Whale pressure |
| analyst | [0.05, 0.40] | 0.20 | Analyst base confidence |

### Invariantes
- `Σ weights = 1.0` (normalización post-update)
- `MIN_WEIGHT = 0.05` (ningún agente puede ser ignorado)
- `MAX_WEIGHT = 0.40` (ningún agente puede dominar)
- `LEARNING_RATE = 0.02` (2% ajuste por trade)

### Flujo de Aprendizaje
1. RiskManager procesa señal → almacena votos en `neural:votes:{tradeId}` (24h TTL)
2. Executor cierra trade → publica `TRADE_COMPLETE`
3. SelfLearningEngine recibe → lee votos → compara contra resultado → ajusta pesos
4. Pesos normalizados → disponibles para próxima señal

---

## 5. SELF-HEALING

### WF-HealthShield Expanded

| Condición | Acción | Cooldown |
|-----------|--------|----------|
| Heartbeat ausente > 2 min | pm2 restart {agent} | 10 min |
| Oracle Eye Docker down | docker restart oracle-eye | 15 min |
| Redis key stale > 15 min | Set weight = 0.05 | 30 min |
| Sentiment API falla 3x | Fallback a RSI-based | 5 min |
| Redis completo down | EMERGENCY PAUSE | Manual |

---

## 6. REDIS KEY REGISTRY

### Keys de Lectura/Escritura — Registro Completo

| Key Pattern | Writer | Reader | TTL | Tipo |
|-------------|--------|--------|-----|------|
| `oracle:features:{symbol}` | oracle-daemon.cjs | riskManager.js | 15 min | JSON |
| `wfa:latest:{symbol}` | wf-judge.cjs | riskManager.js | 2h | JSON |
| `toxicity:score:{symbol}` | orderFlowTox.js | riskManager.js | N/A | JSON |
| `macro:sentiment` | sentimentNews.js | riskManager.js | N/A | string |
| `macro:fear_greed_index` | sentimentNews.js | analystAgent.js | N/A | number |
| `whale:alert:{symbol}` | whaleTracker.js | riskManager.js | N/A | JSON |
| `system:neural:weights` | selfLearningEngine.js | riskManager.js | Permanent | Hash |
| `system:neural:meta` | selfLearningEngine.js | Dashboard | Permanent | JSON |
| `neural:votes:{tradeId}` | riskManager.js | selfLearningEngine.js | 24h | JSON |
| `atr:{symbol}` | operatorAgent.js | analystAgent.js, riskManager.js | 10 min | number |
| `atr:ranked` | operatorAgent.js | analystAgent.js | N/A | Sorted Set |
| `sector:{symbol}` | omni-v7-redis-init.js | analystAgent.js | Permanent | string |
| `regime:{symbol}` | Oracle Eye Python | server.js | N/A | string |
| `foresight:predictions:pending` | wf-snapshot.cjs | wf-judge.cjs | N/A | Hash |
| `foresight:predictions:resolved` | wf-judge.cjs | Dashboard | N/A | Hash |
| `foresight:stats` | wf-judge.cjs | Dashboard | N/A | JSON |
| `executor:{mode}:open_trades` | executorAgent.js | riskManager.js | N/A | Set |
| `heartbeat:{agent}` | Each agent | deadMansSwitch.js | 60s | timestamp |
| `oracle:daemon:status` | oracle-daemon.cjs | Dashboard | 10 min | JSON |
| `metrics:neural_veto_count` | riskManager.js | Dashboard | N/A | counter |
| `metrics:barrier_atr_rejected` | analystAgent.js | Dashboard | N/A | counter |
| `metrics:barrier_sector_rejected` | analystAgent.js | Dashboard | N/A | counter |
| `learning:qtable` | selfLearningEngine.js | selfLearningEngine.js | Permanent | JSON |

---

## 7. PM2 ECOSYSTEM — Procesos Autorizados

| Proceso | Script | Memoria | Restart |
|---------|--------|---------|---------|
| EtherAI-Backend | server.js | 2G | — |
| EtherAI-Scout | scoutAgent.js | 400M | 4h |
| EtherAI-Analyst | analystAgent.js | 200M | 4h |
| EtherAI-Executor-PAPER | executorAgent.js | 500M | 4h |
| EtherAI-Executor-LIVE | executorAgent.js | 200M | 4h |
| EtherAI-RiskManager | riskManager.js | 200M | 4h |
| EtherAI-Operator | operatorAgent.js | 200M | 4h |
| EtherAI-PriceFeed | priceFeedAgent.js | 150M | — |
| EtherAI-SelfLearning | selfLearningEngine.js | 200M | — |
| EtherAI-OrderFlowTox | orderFlowTox.js | 150M | — |
| EtherAI-SentimentNews | sentimentNews.js | 150M | — |
| EtherAI-WhaleTracker | whaleTracker.js | 150M | — |
| EtherAI-OracleDaemon | oracle-daemon.cjs | 150M | — |
| WF-Snapshot | wf-snapshot.cjs | 200M | hourly cron |
| WF-Judge | wf-judge.cjs | 200M | — |
| WF-HealthShield | wf-health-shield.cjs | 150M | — |
| DeadMansSwitch | deadMansSwitch.js | 100M | — |

---

> *"La arquitectura no es sugerencia. Es ley.*"
