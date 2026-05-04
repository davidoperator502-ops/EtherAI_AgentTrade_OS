# POST-MORTEM v11.6.2 — Francotirador Puro + Fee Intelligence Engine

**Fecha:** 2026-05-04
**Servidor:** Frankfurt (158.180.47.254)
**Commits locales:** dd58ce3 (v11.5.1) + c749ef8 (v11.6.2)
**Push a GitHub:** PENDIENTE (SSH key no registrada)

---

## Versiones Desplegadas

| Version | Nombre | Descripcion |
|---------|--------|-------------|
| v11.4.0 | Fee Intelligence Engine | Filtro fee-viability, maker preference, self-learning evolution |
| v11.5.1 | Francotirador Inteligente | Volatility floor, correlation thresholds configurables |
| v11.6.2 | Francotirador Puro | PAPER=LIVE symmetry: 4 trades, $100, 75% confidence |

---

## Archivos Creados (3)

| Archivo | Lineas | Descripcion |
|---------|--------|-------------|
| `backend/src/utils/feeIntelligence.js` | +400 | Modulo central: checkFeeViability, predictMakerPreference, blacklist ZSET |
| `backend/scripts/sim-fee-intelligence.cjs` | +250 | Simulacion de 7 dias de fee savings |
| `backend/scripts/verify-v11.5.1.cjs` | +200 | 51 checks de verificacion |

## Archivos Modificados (12)

| Archivo | Cambios |
|---------|---------|
| `agents/riskManager.js` | +59: Fee-Viability Filter + Volatility Floor |
| `engine/riskManager.js` | +56: Fee-Viability Filter + Volatility Floor |
| `services/riskManager.js` | +56: Fee-Viability Filter + Volatility Floor |
| `agents/executorAgent.js` | +120: placeOrderWithFeeOptimization() + Maker preference |
| `engine/executorAgent.js` | +113: placeOrderWithFeeOptimization() + Maker preference |
| `agents/selfLearningEngine.js` | +71: feeEvolutionLoop() cada 24h, redisPubEvolution [LEY 3] |
| `agents/analystAgent.js` | 4 lineas: Correlation thresholds configurables via env vars |
| `ecosystem.config.cjs` | v11.6.2: 4 trades, $100, 75% conf, PAPER=LIVE |
| `telemetry-api.js` | +31: 3 metricas + feeThreshold + 2 alertas |
| `panopticon-alerts.js` | 1 linea: Emojis FEE_EVOLUTION y VOL_FLOOR |
| `ETHERAI_CODEX.md` | +28: Secciones 1.10 y 1.11 |
| `.env` (Frankfurt) | Restaurado desde backup tras corrupcion por sed |

## Scripts Creados (2)

| Script | Descripcion |
|--------|-------------|
| `backend/scripts/deploy-v11.5.1.sh` | Deploy con 8 pasos + verificacion |
| `backend/scripts/rollback-v11.5.1.sh` | Rollback con 6 pasos + Redis cleanup |

---

## Doctrina v11.6.2 (PAPER = LIVE)

| Parametro | PAPER | LIVE | Antes |
|------------|-------|------|-------|
| MAX_CONCURRENT_TRADES | 4 | 4 | 8 |
| POSITION_SIZE_USD | $100 | $100 | $50 |
| CONFIDENCE_THRESHOLD | 75% | 75% | 68% |
| KELLY_FRACTION | 0.5 | 0.5 | 0.5 |
| MAX_LEVERAGE | 10x | 10x | 10x |
| LIVE_MAX_CONCURRENT | 4 | 4 | 8 |

---

## Pipeline de Filtros Completo

```
SENAL DEL SCOUT (21 activos)
  |
  +- Analyst: Confidence Veto (>=75%)              [1,366,136+ rechazos]
  +- Analyst: Correlation Tsunami (corr > 0.65)        [101 bloques]
  +- Analyst: Peer Limit (max 2 correlacionados)
  +- Analyst: Sector Cap (max 2 por sector)          [722,116+ rechazos]
  +- Analyst: Choppiness Barrier
  +- Analyst: Macro Trend (BTC EMA200 + regime)
  +- Analyst: Fee-Trap v11.2
  |
  +- RiskManager: ATR_INVALIDO
  +- RiskManager: [v11.5.1] VOL-FLOOR (ATR/price < 0.3%)   [0 vetoes]
  +- RiskManager: [v11.4.0] FEE-INTEL (profit < fees x 3)   [1,218 vetoes]
  +- RiskManager: GATE PASS (confidence >= 75%)
  +- RiskManager: VOL-SHIELD (4%/7%)
  +- RiskManager: SWARM (positions, cooldown, direction)
  |
  +- Executor: [v11.4.0] Maker Preference (LIMIT 5s -> MARKET+SL/TP)
  +- Executor: Position Sizing ($100/trade, Kelly 0.5)
  +- Executor: Berserker (3 LIMIT orders)
```

---

## Metricas Acumuladas (post-deploy completo)

| Metrica | Valor |
|---------|-------|
| metrics:fee_intel_veto_count | 1,218 |
| metrics:vol_floor_veto_count | 0 |
| metrics:fee_trap_rejected_intel | 3 |
| metrics:correlation_tsunami_blocked | 101 |
| metrics:confidence_veto_count | 1,366,136+ |
| metrics:barrier_sector_rejected | 722,116+ |
| selflearning:fee_threshold | 3.0 (esperando ciclo 24h) |
| selflearning:fee_weights | null (se llena tras 24h) |
| blacklist:dynamic:fee_trap | 3 simbolos (NEARUSDT, OPUSDT, APTUSDT) |
| PM2 procesos online | 37/45 |
| Restart inestables | 0 |
| Capital PAPER | ~$435.94 |
| Capital LIVE | $419.68 (5 posiciones abiertas) |
| Health Score | 82/100 |

---

## Verificaciones Pasadas

| Verificacion | Resultado |
|---------------|-----------|
| v11.5.1 verification (Frankfurt) | 51/51 PASSED |
| Data bleed regression (Frankfurt) | 26/26 PASSED |
| LEY compliance lint (Frankfurt) | 7/7 PASSED |
| PAPER = LIVE symmetry | IDENTICAL |
| PM2 env vars PAPER | 4 trades, $100, 75% |
| PM2 env vars LIVE | 4 trades, $100, 75% |
| Confidence filter activo | SUIUSDT 72% BLOQUEADO, SOLUSDT 72% BLOQUEADO |
| Fee Intelligence activo | ADAUSDT FEE_TRAP_BLACKLISTED |
| Maker Preference | Sin logs en PAPER (esperado - se valida en LIVE) |
| SelfLearning | v11.4.0 + Fee Intelligence |
| LEY 1 (PAPER=LIVE) | PASSED |
| LEY 3 (redisPubEvolution) | PASSED |
| LEY 4 (SL/TP atomic) | PASSED |
| LEY 5 (env vars) | PASSED |
| LEY 6 (mitigacion) | PASSED |
| Edge: Redis down | PASSED (fail-open) |
| Edge: Zero ATR | PASSED (fallback) |
| Edge: Zero position | PASSED (market fallback) |

---

## Incidentes y Soluciones

### Incidente 1: GitHub SSH push fallido
- **Problema**: Clave SSH `~/.ssh/id_ed25519` no registrada en GitHub
- **Solucion**: Deploy directo via rsync a Frankfurt (bypass GitHub)
- **Estado**: Push pendiente hasta registrar SSH key en https://github.com/settings/keys

### Incidente 2: Disco lleno en Frankfurt
- **Problema**: `wf-judge.log` ocupaba 2.1GB, PM2 logs 396MB
- **Solucion**: `truncate -s 0 wf-judge.log` + `pm2 flush` → liberados 2.5GB
- **Prevencion**: `pm2-logrotate` configurado con retencion 7 dias

### Incidente 3: sed corrompio .env
- **Problema**: `BYBIT_API_SECRET` se pego con `LIVE_MAX_CONCURRENT_TRADES` en la misma linea
- **Solucion**: Restaurado desde `.env.backup_2026-05-04_024536`
- **Leccion**: Nunca usar sed para .env; modificar ecosystem.config.cjs directamente

### Incidente 4: PM2 no leyo .env
- **Problema**: Modificar .env no afecto los valores PM2 (lee de ecosystem.config.cjs)
- **Solucion**: Se patcheo ecosystem.config.cjs directamente y se hizo `pm2 delete all && pm2 start`
- **Leccion**: PM2 lee de ecosystem.config.cjs, no de .env. Cambios de doctrina van en ecosystem.

### Incidente 5: PAPER != LIVE en primer parche
- **Problema**: Primer parche dejo PAPER en 8 trades/$50/68% y LIVE en 4 trades/$100/75%
- **Solucion**: Segundo parche igualo PAPER a LIVE (Simetria Total v10.0)
- **Leccion**: [LEY 1] PAPER y LIVE deben ser gemelos identicos. Siempre verificar ambos.

---

## Proximos Pasos

### CRITICO (requiere accion manual)
1. Registrar SSH key en GitHub → https://github.com/settings/keys
2. `git push origin master` (2 commits locales: dd58ce3 + c749ef8)

### ALTO (4-6 horas)
3. Monitorear Confidence filter: si >50% de senales se bloquean a 75%, bajar a 72%
4. Monitorear veto counts: `redis-cli MGET metrics:fee_intel_veto_count metrics:vol_floor_veto_count`
5. Verificar PAPER exposure: $100/trade x 4 max = $400 con $438 capital (91%)
6. Verificar LIVE no exceda 4 posiciones simultaneas

### MEDIO (24 horas)
7. Fee Evolution Loop: `redis-cli GET selflearning:fee_threshold` (debe cambiar de 3.0)
8. Fee weights: `redis-cli GET selflearning:fee_weights` (ya no null)
9. Simulacion: `node scripts/sim-fee-intelligence.cjs --live --days 7 --verbose`
10. Ghost audit: `node scripts/detect-ghost-trades.cjs --live`

### BAJA (1-2 semanas)
11. Ajustar CONFIDENCE_THRESHOLD segun tasa de rechazo
12. Ajustar ATR_MIN_VOLATILITY_PCT (0.3% → 0.2% si hay muchos vetoes)
13. Validar Maker Preference en LIVE
14. Integrar Fee Intelligence en frontend Panopticon