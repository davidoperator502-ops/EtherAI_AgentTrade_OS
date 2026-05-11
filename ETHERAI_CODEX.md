# ETHERAI CODEX — Architectural Codex & Living Post-Mortem v2.0

**Version:** v18.6-codex  
**Date:** 2026-05-11  
**Status:** OPERATIONAL — v18.6 GHOST SNIPER FIX: Order Book Root Cause + Calibration  

---

## Tabla de Contenido

1. [FASE 1: Arquitectura Modular — Estado del Arte v10.18](#fase-1-arquitectura-modular--estado-del-arte-v1018)
    - [1.1 El Scout & Oracle](#11-el-scout--oracle)
    - [1.2 El Analyst (Filtro Anti-Correlación)](#12-el-analyst-filtro-anti-correlación)
    - [1.3 El Risk Manager (SWARM & Margin Shield)](#13-el-risk-manager-swarm--margin-shield)
    - [1.4 El Executor (The Muscle)](#14-el-executor-the-muscle)
    - [1.5 Leverage Regime Engine — v10.15 OMEGA-ALPHA](#15-leverage-regime-engine--v1015-omega-alpha)
    - [1.6 OMEGA-ALPHA Exit Protocol v10.15](#16-omega-alpha-exit-protocol-v1015)
    - [1.7 v10.16 STRATEGY TUNE-UP](#17-v1016-strategy-tune-up--macro-trend-filter-choppiness-gate-time-decay-relaxation)
    - [1.8 v10.18 BULLETPROOF — Null-Safety & Type Control](#18-v1018-bulletproof--null-safety--type-control)
    - [1.9 DOCTRINA OMNIDIRECCIONAL ACTIVA (v11.1.0)](#19-doctrina-omnidireccional-activa-v1110)
    - [1.10 v11.4.0 FEE INTELLIGENCE ENGINE](#110-v1140-fee-intelligence-engine)
    - [1.11 v11.5.1 FRANCOTIRADOR INTELIGENTE — Minimum Volatility Floor](#111-v1151-francotirador-inteligente--minimum-volatility-floor)
2. [FASE 2: Post-Mortem Institucional](#fase-2-post-mortem-institucional)
   - [2.1 Data Bleed Sectorial](#21-data-bleed-sectorial)
   - [2.2 Amnesia de Sectores en Redis](#22-amnesia-de-sectores-en-redis)
   - [2.3 Ghost Trades](#23-ghost-trades)
   - [2.4 Bomba de Logs PM2](#24-bomba-de-logs-pm2)
3. [FASE 3: Las Leyes Inmutables v3.0](#fase-3-las-leyes-inmutables-v30)
   - [LEY 8: Human Feedback Loop](#ley-8-human-feedback-loop--aprendizaje-del-comandante-añadida-v133)
   - [LEY 9: Autopreservación Infraestructural](#ley-9-autopreservación-infraestructural-añadida-v135)
   - [LEY 10: Zero-Fee Doctrine — Ghost Sniper Elite](#ley-10-zero-fee-doctrine--ghost-sniper-elite-nueva-v180)
4. [FASE 4: Protocolo de Autodiagnóstico y Resurrección](#fase-4-protocolo-de-autodiagnóstico-y-resurrección)
5. [FASE 5: Evolución y Auto-Gobernanza](#fase-5-evolución-y-auto-gobernanza)

---

## FASE 1: Arquitectura Modular — Estado del Arte v10.13

### 1.1 El Scout & Oracle

#### Propósito

El Scout es el agente de entrada del pipeline. Monitorea mercados crypto y TradFi vía WebSocket y REST, computa un *hot score* por activo, filtra los mejores candidatos mediante umbrales adaptativos, y publica señales al pipeline downstream (Analyst → Risk Manager → Executor) vía Redis pub/sub.

#### Depencencias Críticas

| Componente | Archivo | Protocolo |
|---|---|---|
| Binance WebSocket | `!miniTicker@arr` + depth shards x4 | WSS |
| Oracle Eye (Python) | `oracle-daemon.cjs` → `:8001/regime/{sym}` | HTTP |
| Regime Detector | `regimeDetector.js` | Inline sync |
| Cognitive Adapter | `cognitiveAdapter.js` | Redis `cognitive:*` |
| War Room Override | `WAR_ROOM_CONFIG` Redis channel | Pub/Sub |

#### Flujo de Datos

```
Binance WS (miniTicker + depth shards)
  → Scout.filtra tickers relevantes (volume > 100k, SYMBOLS_CRYPTO)
  → calculateHotScore() o calculateOrderFlowScore()
  → Filtro por DYNAMIC_HOT_THRESHOLD (regime-adaptive)
  → Deduplicación contra open positions (updateOpenSymbols)
  → publishHotTargets()
      → Redis Keys: current_price:{sym}, signal_entry/target/sl/dir:{sym}, hotscore:{sym}, atr:{sym}
      → Redis Channels: SIGNAL_DETECTED (per-target), HOT_TARGETS (batch top-15)
  → Analyst recibe SIGNAL_DETECTED
```

#### Umbrales Adaptativos

| Régimen | Multiplicador | Efecto |
|---|---|---|
| `HIGH_VOL_TREND` | x0.8 | Más señales (oportunidad) |
| `LOW_VOL_RANGE` | x1.1 | Menos señales (mercado aburrido) |
| `CHOPPY` | x1.2 | Umbrales más altos (evitar ruido) |
| `FLASH_CRASH` | x1.5 | Casi detiene trading |

Umbral default: 45. Updated cada 30s vía `getDynamicThreshold()` del cognitive adapter.

#### Lógica de Confirmación

- **Dirección:** `hotScore > 60 → buy`, sino `sell`
- **TP/SL:** `riskFactor = hotScore / 100`, `targetPrice = price * (1 +/- 0.03 * riskFactor)`, `stopLoss = price * (1 -/+ 0.015 * riskFactor)`
- **TradFi bloqueado:** Signals de Forex/Indices NO publican a `SIGNAL_DETECTED` — solo a Redis keys para dashboard

#### Reglas de Oro

1. Nunca operar sin `DYNAMIC_HOT_THRESHOLD` actualizado (cache 5s en cognitive adapter)
2. Si `GLOBAL_HUNT_STATUS = false`, el Scout pausa TODO escaneo inmediatamente
3. Triple resiliencia: WS primario → depth shards → REST fallback (10 fallos consecutivos)

---

### 1.2 El Analyst (Filtro Anti-Correlación)

#### Propósito

Filtro de barreras múltiples que elimina señales irrelevantes, correlacionadas o riesgosas antes de que lleguen al Risk Manager. Implementa el anti-bleed más crítico del sistema.

#### Mapeo de Sectores en Redis

Los sectores se siembran via `omni-v7-redis-init.js` como keys `sector:{SYMBOL}`:

| Sector | Simbolos (parcial) |
|---|---|
| `L1_Mayor` | BTC, ETH, SOL, AVAX, ADA, DOT, ATOM, NEAR, APT, SUI, ALGO, FTM, SEI, TIA |
| `Exchange_Token` | BNB |
| `L2_Rollups` | ARB, OP, POL, STRK, IMX |
| `Memecoins` | DOGE, SHIB, PEPE, WIF, BONK |
| `IA_DePIN_Compute` | RENDER, INJ, FET, AKT, TAO, WLD, AR |
| `DeFi` | LINK, UNI, AAVE, CRV, SNX, DYDX, JUP, PENDLE |
| `Remesa_Payment` | XRP, XLM |
| `Gaming_Metaverso` | GALA, SAND, AXS, MANA, ENJ |
| `Storage` | FIL, STORJ |

#### Separación PAPER/LIVE y Prevención de Data Bleed

**v10.13 FIX CRÍTICO — `Math.max()` en sector counts:**

Antes de v10.13, ambos sets `executor:live:open_trades` y `executor:paper:open_trades` eran mergeados en `allOpenTrades` y los conteos sectoriales se sumaban. Si PAPER tenía 3 trades en DeFi, un signal LIVE en DeFi era rechazado (3/3 = límite alcanzado) aunque LIVE tuviera 0 trades DeFi. Resultado: 718K+ rechazos masivos y signal LIVE totalmente bloqueado.

**Fix (analystAgent.js:170-234):**
```javascript
const [liveTrades, paperTrades] = await Promise.all([
  redis.smembers('executor:live:open_trades'),
  redis.smembers('executor:paper:open_trades')
]);
// Per-sector count using Math.max(live, paper) — NOT sum
const count = Math.max(liveSectorCount[sector] || 0, paperSectorCount[sector] || 0);
```

**Patrón canónico `MODE_PREFIX`:**
```javascript
const EXECUTOR_MODE = (process.env.EXECUTOR_MODE || 'PAPER').trim().toUpperCase();
const MODE_PREFIX = EXECUTOR_MODE === 'LIVE' ? 'executor:live' : 'executor:paper';
```

#### Barreras de Filtrado (orden de ejecución)

| Gate | Nombre | Rechaza si... | Cooldown |
|---|---|---|---|
| 0 | USDT filter | Par no-USDT | N/A |
| 0b | Integrity | Symbol vacío/undefined | N/A |
| 0c | Bybit Blacklist | PEPE, SHIB, 1000PEPE, etc. (8 symbols) | N/A |
| 0d | Sector cooldown | Rechazado en sector en últimos 5 min | 300s TTL |
| 0e | ATR cooldown | Rechazado por ATR en últimos 5 min | 300s TTL |
| 1 | Volatility Barrier | No está en top 50% ATR ranked | +5 min cooldown |
| 2a | Sector Max | `Math.max(liveCount, paperCount) >= 2` por sector | +5 min cooldown |
| 2b | Anti-Correlation | `>= 2` peers con Pearson > 0.75 open | Counter increment |
| 2c | Anti-Duplicate | Symbol ya open en CUALQUIER modo | N/A |
| 2d | **Tsunami v10.15** | `mean(BTC_correlation) > 0.65` across ≥ 3 open trades | Bloquea TODAS las señales |

**`SECTOR_MAX_CONCURRENT = 2`** (hardcodeado — NO deriva de `MAX_CONCURRENT_TRADES`). v10.15: reducido 3→2 para forzar diversificación con 8 trades.

#### Reglas de Oro

1. Siempre leer ambos sets (`executor:live:open_trades` Y `executor:paper:open_trades`) via `Promise.all()`
2. Sector counts SIEMPRE con `Math.max(live, paper)` — NUNCA sumar
3. Anti-duplicate es cross-mode: nunca abrir en ambos modos el mismo symbol
4. Blacklist es hard: PEPE, SHIB y variantes se rechazan en Gate 0c, sin excepciones
5. **v10.15:** Si el Correlation Tsunami Kill-Switch se activa (mean > 0.65), TODAS las señales se bloquean — el mercado está en régimen monolítico

---

### 1.3 El Risk Manager (SWARM & Margin Shield)

#### Propósito

Guardián final antes de la ejecución. Aplica 9 stages de filtrado, consenso neural, y protección de capital (Titanium Doctrine V3.0).

#### Dual-Mode Margin Check

```javascript
const modes = ['LIVE', 'PAPER'];
let anyModeAllowed = false;
for (const mode of modes) {
  process.env.EXECUTOR_MODE = mode; // temp switch
  const modeMarginCheck = await checkSwarmMarginExposure(redis, estimatedMargin);
  if (modeMarginCheck.allowed) anyModeAllowed = true;
}
process.env.EXECUTOR_MODE = originalMode; // restore
if (!anyModeAllowed) { /* BLOCK signal */ }
```

Un signal se bloquea solo si AMBOS modos (LIVE y PAPER) exceden el 80% del balance disponible.

#### Blacklist por Capa

| Capa | Archivo | Símbolos bloqueados |
|---|---|---|
| Analyst (Gate 0c) | `analystAgent.js` | PEPE, SHIB, 1000PEPE, 1000SHIB, ZEC, PIXEL, NEO, IOTA (+ variantes) |
| Risk Manager | `riskManager.js` | TODOS los anteriores + CRV, AXS |
| Execution Engine | `multiExchangeEngine.js` | Lista final con normalización upperCase |

#### Pipeline de Aprobación (9 Stages)

| Stage | Verificación | Bloquea si... |
|---|---|---|
| 1 | **Titanium Leash** (engine) | `openTradesCount >= 3` — hard cap |
| 2 | **Ghost Signal Filter** | Symbol undefined/vacío |
| 3 | **Bybit Blacklist** | Coin en lista de exclusión |
| 4 | **ATR Gate** | `ATR < 0.1% del precio` (zombie trade) |
| 5 | **Emergency Volatility Pause** | Timer activo de 5 min (FLASH_CRASH) |
| 6 | **Neural Consensus Engine** | `compositeScore * 100 < CONFIDENCE_THRESHOLD` (75%) |
| 7 | **Volatility Shield** | ATR > 7% → pause 5 min; ATR > 4% → risk 0.5x |
| 8 | **SWARM Checks** | Max position, cooldown, correlation, vault |
| 9 | **Margin Shield** | Margen acumulado > 80% del balance en ambos modos |

**Neural Consensus Weights:**

| Agente | Peso | Redis Key |
|---|---|---|
| Oracle Eye | 0.20 | `oracle:features:{symbol}` |
| WFA | 0.25 | `wfa:latest:{symbol}` |
| OrderFlow | 0.15 | `toxicity:score:{symbol}` |
| Sentiment | 0.10 | `macro:sentiment` |
| Whale | 0.10 | `whale:alert:{symbol}` |
| Analyst (hotScore) | 0.20 | signal.hotScore |

#### Doctrina de Titanio V3.0 — Sistema de Capital

| Mecanismo | Detalle |
|---|---|
| Curva adaptativa | `risk% = BASE_RISK - (drawdown * 100 * RISK_REDUCTION)` con floor 2% |
| Capital Lock | Ratchet unidireccional: bloquea cada $20 encima del capital inicial |
| Prop Firm Shield | Daily drawdown > 5% → disable live; Max drawdown > 10% → permanently disable |
| StairLock (Berserker) | Core capital sube en steps de $10, nunca baja |

#### Exit System: Trinity Omega + APEX V5.0

```
Position State Machine: INITIAL (0) → BREAKEVEN (1) → TRAILING (2) → CLOSED (3)
Activation: Breakeven at PnL >= 0.3%, Trailing at PnL >= 1.5%
```

| Exit Layer | Mecanismo | Trigger |
|---|---|---|
| **ATR Trailing Shield** | `alpha_t = max(0.5, alpha_base - intervals * 0.05)` | Trail con time-decay de 15 min |
| **SMC Front-Run TP** | `tp = smcLevel - (ATR * 0.05)` | Sale ANTES del liquidity wall |
| **Oracle Veto** | Régimen opuesto + PnL > friction fees | Cierra si el mercado da vuelta |
| **Cronos-Decay** | Force breakeven 20-30 min, force close 45-60 min | Tiempo máximo por trade |
| **DEFCON 1** | Portfolio drop >= 9% | Cierra posiciones worst-first |

#### Reglas de Oro

1. El Titanium Leash (hard 8-trade cap) es INQUEBRANTABLE — se ejecuta ANTES que cualquier evaluación
2. Blacklist en 3 capas: Analyst → Risk Manager → Execution Engine
3. Margin Shield calcula para AMBOS modos — bloquea solo si ambos exceden 80%
4. Los SWARM checks son ordenados y secuenciales: un fallo en stage N aborta sin ejecutar N+1

---

### 1.4 El Executor (The Muscle)

#### Propósito

Motor de ejecución de órdenes. Recibe señales aprobadas del Risk Manager, gestiona el ciclo de vida completo de posiciones (entrada, trailing, cierre), y mantiene sincronía bidireccional con Bybit via reconciliation.

#### reconcileActivePositions() (cada 60s, LIVE only)

```pseudo
1. Read all members from {REDIS_PREFIX}:open_trades SET
2. Filter by executorMode
3. fetchOpenPositions() → Bybit privateGetV5PositionList
4. FOR EACH trade in Redis:
   IF symbol NOT in Bybit positions → GHOST → purge from SET, delete order key, release symbol lock
   Publish POSITION_CLOSED with reason: BYBIT_RECONCILIATION
5. FOR EACH Bybit position NOT in Redis → log warning (orphan)
```

En el engine version, reconciliation es interna (cada 5 min): batch `MGET` de order keys. Keys null/missing → ghost → purge.

#### Native SL/TP — "Silver Bullet" v10.9

El sistema usa la API nativa `privatePostV5PositionTradingStop` de Bybit V5 en vez de órdenes condicionales CCXT:

| Problema viejo | Solución v10.9 |
|---|---|
| `createOrder()` con `triggerPrice` | `privatePostV5PositionTradingStop` |
| Contaba hacia el límite de 10 órdenes condicionales | **No cuenta** como orden condicional |
| Error 110093 (direction mismatch) | **Eliminado** — Bybit calcula dirección automáticamente |
| SL y TP separados | SL+TP atómico en una sola llamada |

**Flujo de ejecución:**
1. Market entry: `createMarketOrder(symbol, side, qty)`
2. Verificar posición existe: `privateGetV5PositionList`
3. Aplicar Trading Stop: SL + TP en una sola llamada (3 reintentos con backoff exponencial)
4. Si fallan los 3 intentos → **Emergency Rollback**: cerrar posición via market reduce-only

#### OMNI-EXIT Trailing Stop — ATR Shield con Time-Decay

| Config | HIGH_VOL | NEUTRAL | LOW_VOL_RANGE |
|---|---|---|---|
| `ALPHA_BASE` | 2.0 | 1.5 | 1.2 |
| `ALPHA_MIN` | 0.5 | 0.5 | 0.5 |
| `ALPHA_DECAY_RATE` | 0.05/interval | 0.05/interval | 0.05/interval |
| `DECAY_INTERVAL` | 15 min | 15 min | 15 min |

```
alpha_t = max(ALPHA_MIN, alpha_base - intervals * 0.05)
newSL = max(currentSL, peakPrice - (ATR * alpha_t))    [LONG]
newSL = min(currentSL, peakPrice + (ATR * alpha_t))    [SHORT]
```

PropFirm Guard: SL siempre respeta daily drawdown limit del account.

#### Ghost Trade Handling — Fix v10.3

**Problema:** `SREM` con JSON parcial `{tradeId, symbol}` nunca matcheaba el JSON completo `{tradeId, symbol, openedAt, executorMode}` almacenado en el SET.

**Fix:**
1. Scan todos los miembros del SET
2. Parse cada JSON
3. Match por `tradeId` exacto
4. Remover el string JSON completo
5. Delete `order:{tradeId}`, `trailing_sl:{tradeId}`, `symbol_lock:{symbol}`

#### Concurrency Gate — TITANIUM MUTEX

```javascript
// Redis EVAL script: claimSymbol(symbol)
// Atomic dedup lock con TTL 24h
// + Redis INCR in_flight_counter con TTL 10s (v10.4+)
```

#### Redis Keys del Executor

| Key | Tipo | Propósito |
|---|---|---|
| `{REDIS_PREFIX}:open_trades` | SET | Trades abiertos (JSON stubs) |
| `{REDIS_PREFIX}:order:{tradeId}` | STRING | Detalles completos de orden |
| `{REDIS_PREFIX}:trailing_sl:{tradeId}` | STRING | Precio del trailing SL (TTL 24h) |
| `{REDIS_PREFIX}:symbol_lock:{symbol}` | STRING | Lock de dedup atómico (TTL 24h, LUA) |
| `{REDIS_PREFIX}:in_flight_counter` | STRING | Ticket atómico de concurrencia (TTL 10s) |

`REDIS_PREFIX` = `executor:live` | `executor:live_simulated` | `executor:paper`

#### Reglas de Oro

1. NUNCA usar `SREM` con JSON parcial — siempre scan + match por `tradeId` exacto
2. SL y TP VAN JUNTOS en la misma llamada atómica `TradingStop` — nunca por separado
3. El Emergency Rollback cierra la posición si el Trading Stop falla 3 veces
4. `in_flight_counter` con TTL 10s previene race conditions entre twin executors
5. Reconciliación cada 60s (LIVE) o 5 min (internal) — sin esto, los ghosts se acumulan

---

### 1.5 Leverage Regime Engine — v10.15 OMEGA-ALPHA

#### Propósito

Reemplaza el apalancamiento fijo (antes 3x, ahora 10x máximo) con un sistema dinámico que ajusta el leverage por régimen de volatilidad. En volatilidad baja/media opera a 10x; en volatilidad elevada reduce a 6x; en volatilidad extrema a 3x.

#### Archivo

`backend/src/engine/leverageEngine.js`

#### Lógica

```javascript
// calculateDynamicLeverage(currentATR, avgATR14)
const ratio = currentATR / avgATR14;
if (ratio > 2.5) return 3;   // Extreme volatility → 3x
if (ratio > 1.8) return 6;   // Elevated volatility → 6x
return 10;                    // Low/medium volatility → 10x
```

#### Integración

- `multiExchangeEngine.js` — `setLeverage()` llama a `calculateDynamicLeverage()` con ATR de Redis
- `executorAgent.js` — pasa `atrValue` y `avgATR14` por la cadena `executeWithRetry → executeOrder`

#### Reglas de Oro

1. El `MAX_LEVERAGE=10` del ecosistema es el **techo**, no el valor fijo
2. Sin datos de ATR (Redis caído), default a 10x (conservador — no bloquea trading)
3. El Leverage Regime Engine es **pura matemática** — no lee ni escribe Redis, cero riesgo de Data Bleed o Ghost Trades

---

### 1.6 OMEGA-ALPHA Exit Protocol v10.15

#### Time-Decay Paranoico (25 minutos) — v10.16 RELAXED

Si un trade lleva más de 25 minutos abierto y su PnL no ha superado `1.5 × ATR`, el sistema **aprieta el Stop Loss a `0.8 × ATR` desde el precio de entrada** para liberar margen. Esto previene que el capital quede atrapado en trades laterales sin convicción.

- **Archivo:** `engine/executorAgent.js` — `DIRECTIVE 2.2`
- **Gatillo:** `age > 25 min AND PnL ≤ 1.5 × ATR`
- **Acción:** SL → `entry ± (0.8 × ATR)`
- **v10.16 CAMBIO:** Relajado desde `12 min / 0.4×ATR / 1.2×ATR threshold`. A 10x leverage, 0.4×ATR asfixiaba los trades por spread y micro-vibraciones normales.

#### Profit Lock (+2.5% levered)

Si el PnL no realizado cruza `+2.5%` (ajustado por leverage), el sistema mueve el Stop Loss a **Breakeven + 0.8%** de ganancia garantizada. Esto asegura que trades rentables nunca se conviertan en pérdidas.

- **Archivo:** `engine/executorAgent.js` — `DIRECTIVE 2.3`
- **Gatillo:** `unrealizedPnL% ≥ 2.5% (levered)`
- **Acción:** SL → `entry × (1 ± 0.008)`

#### Correlation Tsunami Kill-Switch

Si la correlación Pearson media de los trades abiertos contra BTC supera **0.65**, el Analyst bloquea **todas** las nuevas señales con razón `CORRELATION_TSUNAMI_DETECTED`. El mercado está en régimen de riesgo monolítico donde la diversificación es imposible.

- **Archivo:** `agents/analystAgent.js`
- **Gatillo:** `mean(BTC_correlation) > 0.65 across ≥ 3 open trades`
- **Acción:** Bloquea todas las señales entrantes

#### Fractional Kelly Position Sizing

El tamaño de posición ahora se calcula con la fórmula de Kelly fraccionada ajustada por volatilidad:

```
position_size_usd = available_balance × (0.08 × 1/atr_factor) × KELLY_FRACTION
```

Donde `KELLY_FRACTION = 0.5` (half-Kelly), `atr_factor = currentATR / avgATR14` (capped 0.5-3.0).

- **Archivos:** `engine/riskManager.js`, `agents/riskManager.js`
- **Protección:** Dual-Mode Margin Shield (cap 80% del balance)
- **Floor:** $10 USD mínimo por exchange

### 1.7 v10.16 STRATEGY TUNE-UP — Macro Trend Filter, Choppiness Gate, Time-Decay Relaxation

#### Macro Trend Filter (Short Bias Enforcement)

El Scout y el Analyst ahora consultan el régimen de BTC antes de decidir direcciones. SHORT_BIAS=0.70 ya no es solo una cuota sino un filtro direccional:

- **Scout** (`scoutAgent.js:publishHotTargets`): Lee `regime:BTCUSDT` y `macro:btc_ema200` de Redis.
  - BTC BEARISH (`TRENDING_DOWN` o precio < EMA200×0.99): TODAS las señales son `sell`.
  - BTC BULLISH: Umbral de buy reducido a `hotScore > 55`.
  - BTC NEUTRAL: Umbral de buy elevado a `50 + SHORT_BIAS × 30` ≈ 71 con 0.70.

- **Analyst** (`analystAgent.js:macroTrendGate`): Nueva barrera antes de anti-correlación.
  - Si señal es `buy` y BTC está en régimen bajista o debajo de EMA200 → rechazar con `MACRO_BEARISH_LONG_BLOCKED`.
  - Solo permite longs cuando BTC confirma tendencia alcista.

#### Choppiness Detection Barrier

Nueva barrera en el Analyst (`analystAgent.js:choppinessBarrier`) que detecta mercados laterales con alta volatilidad (el peor escenario para MOMENTUM trades):

- **Métrica:** `directionalRatio = |netMove| / avgBarRange`. Si `< 0.3` y ATR > 0.25% del precio → mercado lateral choppy.
- **Acción:** Rechazar señal con `CHOPPY_MARKET_DETECTED`. Cooldown de 3 minutos por símbolo.
- **Lógica:** Un activo con ATR alto puede pasar la barrera de volatilidad, pero si el precio oscila lateralmente sin dirección neta, es una trampa de liquidez.

#### Time-Decay Relaxation (EXECUTOR)

Relajación del Time-Decay Paranoico (DIRECTIVE 2.2):
- **Tiempo:** 12 min → **25 min** (más oxígeno para trades con momentum)
- **SL compression:** 0.4×ATR → **0.8×ATR** (espacio para respiración normal del mercado)
- **PnL threshold:** 1.2×ATR → **1.5×ATR** (no castigar trades que se están desarrollando)

#### Mitigación (LEY 6)

---

### 1.8 v10.18 BULLETPROOF — Null-Safety & Type Control

#### Propósito

Soluciona el error crítico `[object Object]` que causaba colapsos de comunicación interna. Implementa un "control de aduanas" estricto para procesamiento de datos JSON/string entre agentes.

#### Archivos Modificados

| Archivo | Cambio |
|---|---|
| `backend/src/agents/analystAgent.js` | Type guard en `getMacroContext()`, `calculateConfidenceScore()` |
| `backend/src/agents/executorAgent.js` | Type guard en `processOMNIExit()`, `evaluateTrailingStop()` |
| `backend/src/engine/riskManager.js` | Type guard en `checkSwarmCorrelation()` |

#### Lógica del Control de Aduanas

```javascript
// [LEY 5] v10.18 BULLETPROOF — Null-safety type guard
function parseSafe(data, fallback = {}) {
  if (typeof data === 'string') {
    try { return JSON.parse(data); }
    catch (e) { return fallback; }
  }
  if (typeof data === 'object' && data !== null) return data;
  return fallback;
}
```

#### Comportamiento
- **String:** Parsea con `JSON.parse()` (con try/catch)
- **Object:** Pasa directo sin modificar
- **Basura/null/undefined:** Retorna `fallback` (objeto vacío `{}` por defecto)

#### Problema Resuelto

El error `[object Object]` ocurría cuando:
1. Una clave Redis contenía un objeto JavaScript (no string JSON)
2. Otra parte del código intentaba hacer `JSON.parse()` de ese objeto
3. Resultado: `[object Object]` string → error de parseo → crash del agente

#### Mitigación (LEY 6)
- **Data Bleed:** `parseSafe()` es read-only, no escribe a Redis, cero riesgo de contaminación PAPER/LIVE
- **Ghost Trades:** No modifica SET `open_trades` ni crea/elimina keys de órdenes
- **Redis Separation:** Uso de `Promise.all()` para lectura de ambos modos cuando aplica

#### Verificación Post-Despliegue (2026-05-03)

**Estado de Procesos Críticos (Frankfurt 158.180.47.254):**
| Proceso | Estado | Función |
|---|---|---|
| EtherAI-Macro-EMA200 | ✅ Online | Calcula EMA200 BTC cada ~1h, inyecta `macro:btc_ema200` (TTL 3600s) |
| EtherAI-ATR-Avg14 | ✅ Online | Calcula ATR(14) baseline para Kelly, inyecta `atr:avg14:{symbol}` |
| EtherAI-ATR-Backfill | ✅ Online | Backfill histórico ATR diario (20 símbolos) |

**Datos Verificados en Redis:**
```
macro:btc_ema200 = 77665.37        ✅ (BTC ~$77.6k)
atr:avg14:BTCUSDT = 205.00068786   ✅
atr:avg14:ETHUSDT = 9.05566426    ✅
```

**Datos Faltantes Identificados:**
```
macro:regime:btc = null            ❌ (no hay proceso que genere régimen BTC)
macro:btc_dominance = null         ❌ (faltante)
price:BTCUSDT = null               ❌ (faltante)
```

**Causa Raíz de 0 Operaciones:**
1. Mercado de fin de semana plano → Scout emite score neutral (50.0)
2. Falta `macro:regime:btc` → Analyst no activa umbrales de caza
3. Código funcional, solo falta volatilidad de mercado

**Issue de Configuración PM2 Detectado:**
- `ecosystem.config.cjs` tiene `cwd: '/home/ubuntu/home/opc/etherai/backend'` (path duplicado)
- Path antiguo existe y está activo, nuevo repo (`/home/ubuntu/EtherAI_AgentTrade_OS/backend`) incompleto
- **NO cambiar `cwd` hasta migrar repo completo** para evitar caídas

#### Próximos Pasos Recomendados
1. **Corto plazo:** Monitorear apertura de mercado americano (lunes) para validar flujo con volatilidad
2. **Ejecutar Súper Prompt Forense v2.0** mañana por la mañana para auditar flujo nocturno
3. **Mediano plazo:** Modificar `EtherAI-Macro-EMA200` para generar `macro:regime:btc` (BULLISH si BTC > EMA200, BEARISH si < EMA200)
4. **Mediano plazo:** Activar procesos que generen `macro:btc_dominance` y `price:BTCUSDT`

---

### 1.10 v11.4.0 FEE INTELLIGENCE ENGINE

Rechaza trades donde `projectedProfit < feeRoundTrip x adaptiveMultiplier` (default 3.0x). Intenta Maker Preference (LIMIT 5s timeout con fallback atomic MARKET+SL/TP). Self-Learning evolution cada 24h recalcula `selflearning:fee_threshold` y `selflearning:fee_weights`.

Archivos: `src/utils/feeIntelligence.js` (NUEVO), 3x riskManager.js, 2x executorAgent.js, selfLearningEngine.js. Mitigacion LEY 6: READ-ONLY en posiciones, blacklist ZSET con TTL, Maker fallback atomic.

Redis keys nuevas: `selflearning:fee_threshold`, `selflearning:fee_weights`, `blacklist:dynamic:fee_trap` (ZSET), `metrics:fee_intel_veto_count`.

### 1.11 v11.5.1 FRANCOTIRADOR INTELIGENTE

Minimum Volatility Floor: rechaza trades donde `ATR/price < 0.3%` (configurable via `ATR_MIN_VOLATILITY_PCT`). Complementa Fee Intelligence: filtro de fees + filtro de volatilidad baja = shop de francotirador.

Correlation thresholds ahora configurables: `CORRELATION_PEER_LIMIT`, `CORRELATION_TSUNAMI_THRESHOLD`, `SECTOR_MAX_CONCURRENT`, `MAX_CORRELATION_PAIRS` en ecosystem.config.cjs.

Pipeline completo: ATR_INVALIDO → VOL-FLOOR → FEE-INTEL → GATE PASS → VOL-SHIELD → SWARM → Executor (Maker o Market).

Telemetria: `metrics:fee_intel_veto_count`, `metrics:vol_floor_veto_count` en Panopticon. Alertas WARNING `FEE_EVOLUTION` (💸) y `VOL_FLOOR` (📉).

Verificacion: `node backend/scripts/verify-v11.5.1.cjs` (51 checks).

---

## FASE 2: Post-Mortem Institucional

- **Data Bleed:** `macroTrendGate` y `choppinessBarrier` solo leen de Redis (`regime:BTCUSDT`, `current_price:BTCUSDT`, `macro:btc_ema200`, `atr:{symbol}`). No escriben keys mode-dependent. Métricas usan `redis.incr()` para contadores globales.
- **Ghost Trades:** Ninguna de las nuevas barreras modifica el SET `open_trades` ni crea/elimina keys de órdenes.
- **Redis Separation:** Las métricas (`metrics:macro_trend_long_blocked`, `metrics:choppiness_rejected`) son claves globales sin modo — no hay riesgo de Data Bleed entre PAPER/LIVE.

---

## FASE 2: Post-Mortem Institucional

### 2.1 Data Bleed Sectorial

**Fecha:** Pre-v10.0  
**Severidad:** CRÍTICA — 718,000+ señales rechazadas, trading LIVE paralizado  

**Causa Raíz:**  
En `analystAgent.js`, los sets `executor:live:open_trades` y `executor:paper:open_trades` eran mergados en un solo `allOpenTrades`. Los conteos sectoriales SUMABAN ambos modos. Con PAPER operando 50 trades concurrentes vs LIVE con 15, PAPER saturaba todos los sectores (3/3 en cada uno), impidiendo que LIVE abriera trades en ningún sector.

**Impacto:**
- 718,000+ señales LIVE rechazadas por "sector limit reached"
- ZERO trades LIVE durante semanas
- PAPER operaba normalmente, enmascarando el problema en dashboards

**Solución Definitiva (v10.13):**
```javascript
// ANTES (defectuoso):
const allOpenTrades = [...liveTrades, ...paperTrades]; // SUMA ambos modos
for (const trade of allOpenTrades) { sectorCounts[sector]++; }

// DESPUÉS (correcto):
const [liveTrades, paperTrades] = await Promise.all([
  redis.smembers('executor:live:open_trades'),
  redis.smembers('executor:paper:open_trades')
]);
// Math.max por sector — toma el MÁS expuesto, no la suma
const count = Math.max(liveSectorCount[sector] || 0, paperSectorCount[sector] || 0);
```

**Lección:** Separación estricta de namespaces por modo. El `MODE_PREFIX` es ley, no convención.

---

### 2.2 Amnesia de Sectores en Redis

**Fecha:** Pre-v7.0  
**Severidad:** ALTA — Sistema sin sector mapping durante arranque  

**Causa Raíz:**  
Los keys `sector:{SYMBOL}` no estaban siempreviamente seedeados en Redis. Al reiniciar PM2 o flush Redis, los agentes arrancaban sin sector data. La barrera anti-correlación en el Analyst no tenía con qué comparar, resultando en trades sobre-concentrados en un sector.

**Impacto:**
- Trades abriendo 5+ posiciones en L1_Mayor simultáneamente
- Sin protección contra correlación inter-sector
- Rechazos masivos cuando sectores eventualmente aparecían (conflictos de TTL)

**Solución Definitiva:**  
`omni-v7-redis-init.js` — Script obligatorio que corre ANTES de PM2 start:

```bash
node scripts/omni-v7-redis-init.js  # Seed 57 sectors + ATR ranked + defcon config
```

**Verificación incluida en `sync-up.sh`:**
```bash
SECTOR_COUNT=$(redis-cli KEYS 'sector:*' | wc -l)
if [ "$SECTOR_COUNT" -lt 10 ]; then
  echo "⚠️  Sectores vacíos. Seedeando..."
  node scripts/omni-v7-redis-init.js
fi
```

**Lección:** Redis es stateful. Todo dato estructural DEBE ser seeding con script explícito, no manualmente.

---

### 2.3 Ghost Trades

**Fecha:** Pre-v10.3  
**Severidad:** ALTA — Posiciones fantasma bloqueando símbolos indefinidamente  

**Causa Raíz:**  
Al cerrar un trade, el código usaba `redis.srem('{REDIS_PREFIX}:open_trades', JSON.stringify({tradeId, symbol}))`. Pero el SET contenía objetos JSON completos con `{tradeId, symbol, openedAt, executorMode}`. El JSON parcial nunca matcheaba, así que la entrada permanecía en el SET para siempre — un "ghost trade".

**Impacto:**
- Símbolos permanentemente bloqueados por symbol locks huérfanos
- Contadores de posiciones inflados artificialmente
- `MAX_CONCURRENT_TRADES` alcanzado por trades que ya no existían

**Solución Definitiva (v10.3):**
```javascript
// ANTES (defectuoso):
await redis.srem(prefix + ':open_trades', JSON.stringify({ tradeId, symbol }));
// ↑ NUNCA MATCH — JSON incompleto

// DESPUÉS (correcto):
const members = await redis.smembers(prefix + ':open_trades');
for (const member of members) {
  const parsed = JSON.parse(member);
  if (parsed.tradeId === tradeId) {
    await redis.srem(prefix + ':open_trades', member); // string EXACTO
    break;
  }
}
// + Delete order key, trailing SL, symbol lock
```

**Lección:** Redis SET con JSON requiere match EXACTO del string almacenado. Nunca asumir que un subset de campos funciona con `SREM`.

---

### 2.4 Bomba de Logs PM2

**Fecha:** Continuo  
**Severidad:** ALTA — Disco al 95%, servicios caídos  

**Causa Raíz:**  
PM2 escribe logs sin rotates por default. Con 34 procesos, logs crecen hasta saturar disco (especialmente en Debian con particiones pequeñas).

**Impacto:**
- Disco al 95% → Redis unable to write → cascada de fallos
- Contenedores Docker sin espacio → crash silencioso
- Log4js buffer overflow → OOM kills

**Solución Operativa:**
```bash
# Flush inmediato
pm2 flush

# Verificar espacio
df -h

# Instalar pm2-logrotate (preventivo)
pm2 install pm2-logrotate
pm2 set pm2-logrotate:max_size 50M
pm2 set pm2-logrotate:retain 7
pm2 set pm2-logrotate:compress true
```

**Lección:** `pm2 flush` debe ser parte de TODO protocolo de recuperación. Instalar `pm2-logrotate` es obligatorio.

**Script automatizado:**
```bash
# Instalar pm2-logrotate (local o Frankfurt)
bash backend/scripts/setup-pm2-logrotate.sh --local
bash backend/scripts/setup-pm2-logrotate.sh --remote
```

---

## FASE 3: Las Leyes Inmutables v3.0

### LEY 1: LIVE-ONLY — PAPER Mode Eliminado Permanentemente

**v14.0:** El sistema opera EXCLUSIVAMENTE en LIVE real. No existe PAPER mode, testnet, ni simulación. `get-mode-prefix.cjs` es la fuente única de verdad y hardcodea `MODE_PREFIX = 'executor:live'`.

```javascript
// CANÓNICO v14.0:
const { EXECUTOR_MODE, MODE_PREFIX } = require('./get-mode-prefix');
// get-mode-prefix.cjs SIEMPRE retorna: EXECUTOR_MODE = 'LIVE', MODE_PREFIX = 'executor:live'
const openTrades = await redis.smembers(MODE_PREFIX + ':open_trades');
```

**Prohibido:**
- Ejecutar cualquier proceso con `EXECUTOR_MODE=PAPER`
- Hardcodear `executor:paper` en cualquier archivo
- Importar `EXECUTOR_MODE` de `process.env` directamente — usar siempre `get-mode-prefix.cjs`

### LEY 2: Nunca N/A a Bybit

NUNCA enviar un precio `N/A`, `undefined`, `null`, o `0` a Bybit, EXCEPTO en órdenes condicionales `STOP_LOSS` donde se usa `triggerPrice`. Todo precio de entrada, SL, y TP DEBE ser un número válido con la precisión correcta por instrumento (2 decimales BTC, 6 para altcoins, 10 para memecoins).

```javascript
// Validación obligatoria antes de submit:
if (!entryPrice || isNaN(entryPrice) || entryPrice <= 0) return null;
if (!stopLoss || isNaN(stopLoss) || stopLoss <= 0) return null;
```

### LEY 3: Redis Pub/Sub — Canal Dedicado para Publish

NUNCA publicar (`.publish()`) en una conexión Redis que esté en modo subscriber. Usar siempre la conexión dedicada `redisPubOut` o una conexión separada.

```javascript
// CANÓNICO:
const { pub: redisPubOut, sub: redisSub } = createPubSub();
redisSub.subscribe('SIGNAL_DETECTED');
redisPubOut.publish('RISK_DECISION', JSON.stringify(refined)); // ← conexión separada
```

**Prohibido:** Usar la misma conexión para subscribe y publish — causa `ONLY_SUBS_MODE` errors.

### LEY 4: SL/TP Atómico con Entry

Todo trade DEBE enviar su SL y TP de forma nativa al exchange en el mismo flujo atómico de la orden de mercado. El uso de la API Bybit V5 `privatePostV5PositionTradingStop` (Silver Bullet v10.9) es obligatorio.

```javascript
// CANÓNICO (después de market entry confirm):
for (let attempt = 1; attempt <= 3; attempt++) {
  try {
    await bybitClient.privatePostV5PositionTradingStop({ ... });
    break; // éxito
  } catch (e) {
    if (attempt === 3) {
      // Emergency Rollback: cerrar posición inmediatamente
      await closePosition(symbol, side, qty);
    }
  }
}
```

**Prohibido:** Crear órdenes condicionales separadas para SL/TP (límite de 10, errors por direction mismatch).

### LEY 5: Comentario de Ley Inmutable

Todo cambio en el código fuente debe incluir un comentario explícito indicando qué Ley Inmutable se está respetando o mejorando.

```javascript
// [LEY 1] Separación de modos — Math.max previene data bleed sectorial
const count = Math.max(liveSectorCount[sector] || 0, paperSectorCount[sector] || 0);

// [LEY 4] SL/TP atómico — Silver Bullet v10.9, nunca condicionales separados
await bybitClient.privatePostV5PositionTradingStop(tradingStopPayload);
```

### LEY 6: Mitigación Obligatoria para Nuevas Funciones

Cualquier nueva funcionalidad debe incluir su propia mitigación o test conceptual contra:

- **Data Bleed:** ¿Lee/escribe esta función de keys mode-aware (`executor:live:*` vs `executor:paper:*`)? Si lee de ambos, ¿usa `Math.max()` en vez de suma?
- **Ghost Trades:** ¿La función modifica sets con JSON en Redis? Si elimina miembros, ¿usa el string exacto o un JSON parcial?
- **Redis Separation:** ¿La función necesista publicar en un canal? ¿Usa una conexión dedicada o la misma del subscriber?

**Template de mitigación:**
```javascript
// [LEY 6] Mitigación Data Bleed:
// - Lectura de ambos modos via Promise.all()
// - Math.max() para conteos sectoriales
// - Nunca sumar arrays de PAPER + LIVE
// [LEY 6] Mitigación Ghost Trades:
// - SREM solo con string exacto del SET
// - Reconciliación cada 60s (LIVE) / 5 min (internal)
```

### LEY 7: El Codex es Sagrado

Cualquier mejora propuesta a la arquitectura debe seguir el Protocolo de Auto-Actualización (FASE 5). El Codex es el punto de entrada obligatorio para cualquier IA o desarrollador que toque este repositorio.

### LEY 8: Human Feedback Loop — Aprendizaje del Comandante [AÑADIDA v13.3]

Todo cierre manual de posición detectado por el Reconciliation Engine DEBE retroalimentar la Q-Table del SelfLearning engine con recompensas/penalizaciones según el resultado:

| Escenario | Reward | Rationale |
|---|---|---|
| Ganancia rápida (<15 min) | +2.0 | Velocidad del Dinero = señal fuerte |
| Ganancia normal | +1.5 | Buen trade, timing correcto |
| Pérdida (aborto) | -1.5 | Señal probablemente mala |

**Puntos de inyección:** `agents/executorAgent.js` y `engine/executorAgent.js` en reconciliation. `procesarHumanOverride()` es la función canónica — usa conexión Redis dedicada `_hfbRedis`. **Esta ley no puede ser eliminada, comentada, o sobreescrita por código futuro.**

### LEY 9: Autopreservación Infraestructural [AÑADIDA v13.5]

El Watchdog (`doctrine-enforcer.cjs`) monitorea archivos de log custom cada 30 segundos. Si cualquier archivo monitoreado supera los 50MB, se trunca a 0 bytes instantáneamente (`fs.truncateSync`). Esta operación es atómica y síncrona — no bloquea el event loop significativamente. El contador `metrics:disk_auto_clean_count` en Redis registra cada limpieza. **Esta ley no puede ser eliminada ni desactivada.**

### LEY 10: Zero-Fee Doctrine — Ghost Sniper Elite [NUEVA v18.0]

Toda orden de entrada y salida DEBE priorizar el modo Maker (proveedor de liquidez) sobre Taker (consumidor) en condiciones normales de mercado, maximizando la captura de rebates y eliminando la fricción de comisiones.

#### Cognitive Chase Protocol

```
Señal llega → Intentos 1-2: LIMIT_MAKER_DYNAMIC (postOnly:true)
  ├── ✅ Fill → SL/TP atómico attachado por engine (ZERO-FEE entry)
  ├── ↻ Post-Only Rejected → Recalcular precio inmediato (200ms), reintentar
  └── ⏳ Timeout dinámico → Evaluar Smart Fallback (3-8s según ATR)

         ↓
Smart Fallback: confidence ≥ 85% → MARKET con slippage 0.08%
                confidence < 85% → ABORT (libro seco / señal débil)
```

#### Take Profit Zero-Fee

El Take Profit se inyecta como orden LIMIT con `{ postOnly: true, reduceOnly: true }`. Si el trade es ganador, **entrada y salida cuestan 0.010% Maker en vez de 0.035% Taker**. El Stop Loss de emergencia permanece como orden condicional a mercado (no hay tiempo para ser Maker en pánico).

#### Arquitectura

| Componente | Archivo | Rol |
|---|---|---|
| `calculateOptimalMakerPrice()` | `multiExchangeEngine.js` | Calcula offset dinámico según volatilidad + orderbook imbalance |
| `getDynamicTimeout()` | `multiExchangeEngine.js` | Timeout adaptativo 3-8s por ATR ratio |
| `LIMIT_MAKER_DYNAMIC` | `multiExchangeEngine.js` | Post-Only con precio calculado del orderbook |
| `LIMIT_MAKER` | `multiExchangeEngine.js` | Post-Only con precio especificado (berserker mode) |
| `ghostSniperEntry()` | `executorAgent.js` | Cognitive Chase loop + Smart Fallback |
| Post-Only Rejection | `multiExchangeEngine.js` | Atrapado vía regex, NO cuenta como error — recalcula y reintenta |

#### Prohibido
- Enviar órdenes MARKET para Take Profit (debe ser LIMIT_MAKER_DYNAMIC)
- Contar Post-Only rejections como fallos generales en métricas
- Usar precio fijo/estático para órdenes Maker — siempre dinámico por orderbook + ATR

El Watchdog (`doctrine-enforcer.cjs`) monitorea archivos de log custom cada 30 segundos. Si cualquier archivo monitoreado supera los 50MB, se trunca a 0 bytes instantáneamente (`fs.truncateSync`). Esta operación es atómica y síncrona — no bloquea el event loop significativamente. El contador `metrics:disk_auto_clean_count` en Redis registra cada limpieza. **Esta ley no puede ser eliminada ni desactivada.**

Archivos monitoreados: `wf-judge.log`, `wf-snapshot.log`, `wf-health.log`, `etherai-out.log`.

Infraestructura complementaria: PM2 logrotate (50MB max, 3 retenciones, gzip) + cron semanal `journalctl --vacuum-time=1d`.

---

## FASE 4: Protocolo de Autodiagnóstico y Resurrección

### Checklist de Emergencia (orden estricto)

#### 1. Espacio en Disco

```bash
df -h                          # Verificar uso de disco
pm2 flush                      # Limpiar logs PM2
pm2 install pm2-logrotate      # Prevenir recurrencia
pm2 set pm2-logrotate:max_size 50M
pm2 set pm2-logrotate:retain 7
```

**Threshold:** `> 90%` uso → CRÍTICO, flush inmediato

#### 2. Sectores Redis

```bash
redis-cli KEYS 'sector:*' | wc -l    # Debe ser >= 57
redis-cli GET sector:BTCUSDT         # Debe retornar "L1_Mayor"
redis-cli ZCARD atr:ranked            # Debe tener entries de Scout

# Sisectores < 10 o vacíos:
node scripts/omni-v7-redis-init.js    # Re-seeding obligatorio
```

**Threshold:** `< 10` sector keys → Re-seeding inmediato

#### 3. Sincronía Bybit-Redis

```bash
# Verificar ghosts
redis-cli SCARD executor:live:open_trades     # Count en Redis
redis-cli SCARD executor:paper:open_trades    # Count en Redis

# Buscar en logs de reconciliación
pm2 logs EtherAI-Executor-LIVE --lines 200 | grep -i "GHOST PURGED\|RECONCILED"
pm2 logs EtherAI-Executor-PAPER --lines 200 | grep -i "GHOST PURGED\|RECONCILED"
```

**Threshold:** `SCARD > 0` pero Bybit muestra 0 posiciones → Ejecutar reconciliation manual o reiniciar Executor

#### 4. Salud de PM2

```bash
pm2 list                                    # Verificar estado de procesos
pm2 describe EtherAI-Executor-LIVE          # Detalle de proceso LIVE
pm2 describe EtherAI-Executor-PAPER         # Detalle de proceso PAPER

# Verificar límites correctos
pm2 env <PID> | grep MAX_CONCURRENT_TRADES   # PAPER=8, LIVE=8

# Recuperación completa (si límites desincronizados)
cd backend && bash scripts/sync-up.sh
# O manual:
pm2 delete all && pm2 start ecosystem.config.cjs
```

**Threshold:** `< 30` procesos online o restarts `> 15` → Reinicio completo

#### 5. Verificación Data Bleed

```bash
# Regression test automatizado (LEY 1, 4, 5, 6, 7 — 26 checks)
node backend/scripts/test-data-bleed.cjs

# LEY Compliance Lint (todas las 7 leyes — violaciones + warnings)
node backend/scripts/ley-compliance-lint.cjs --verbose

# Ghost Trade Detector (PAPER/LIVE reconciliation)
node backend/scripts/detect-ghost-trades.cjs           # PAPER mode (default)
node backend/scripts/detect-ghost-trades.cjs --live    # LIVE mode
node backend/scripts/detect-ghost-trades.cjs --purge   # Remove detected ghosts
```

#### 6. Panopticon Streaming

```bash
# Verificar telemetry API
curl -s http://localhost:3099/api/health | python3 -m json.tool

# Verificar proxy
curl -s http://localhost:3001/api/panopticon/health | python3 -m json.tool

# Verificar stream vivo
timeout 3 node -e "const Redis=require('ioredis'); const r=new Redis(); r.subscribe('panopticon:stream'); r.on('message',(ch,msg)=>{console.log('OK'); process.exit(0)}); setTimeout(()=>{console.log('TIMEOUT'); process.exit(1)},3500)"
```

---

## FASE 5: Evolución y Auto-Gobernanza

### Versionamiento del Codex

| Convención | Ejemplo | Significado |
|---|---|---|
| `v{MAJOR}.{MINOR}-codex` | `v10.13-codex` | Codex versionado alineado con la versión del sistema |
| `v{MAJOR}.{MINOR}-codex.{PATCH}` | `v10.13-codex.1` | Patch incremental del Codex sin cambio de sistema |

**Regla:** Un cambio de `MAJOR` o `MINOR` del sistema SIEMPRE requiere una actualización del Codex. Un patch del Codex puede ocurrir independientemente si se documenta una corrección o clarificación.

### Estructura para Proponer Mejoras

Toda propuesta de cambio al Codex DEBE seguir este formato y agregarse en la sección **Proposed Codex Evolution** al final de este documento:

```markdown
### Proposal: [Título Descriptivo]
- **Author:** [Nombre/Discord handle]
- **Date:** [YYYY-MM-DD]
- **Affects:** [LEY X / FASE Y / Nuevo módulo]
- **Status:** [PROPOSED | ACCEPTED | REJECTED]

**Context:** [Descripción del problema o mejora]

**Proposed Change:** [Qué se modifica y cómo]

**Mitigation (LEY 6):** [Cómo esta mejora previene Data Bleed y Ghost Trades]

**Rollback Plan:** [Qué hacer si la mejora falla en producción]
```

### Aprobación

Toda nueva versión o alteración del Codex DEBE ser revisada y aprobada explícitamente por el Arquitecto Jefe (Davicho) antes de fusionarse. Sin firma digital o aprobación explícita, el cambio NO se aplica.

### Proposed Codex Evolution

#### Proposal: v10.16 STRATEGY TUNE-UP
- **Author:** Davicho (CEO, Chief Quant Architect)
- **Date:** 2026-05-02
- **Affects:** LEY 5, LEY 6; FASE 1 (nuevos módulos 1.7 en Scout/Analyst, DIRECTIVE 2.2 en Executor)
- **Status:** ACCEPTED — Desplegado en producción

**Context:** El sistema v10.15 estaba operando con alta tasa de pérdidas rápidas (Death by a thousand cuts). Tres problemas raíz identificados: (1) SHORT_BIAS era una cuota (max 2 longs) pero no un filtro direccional — el Scout generaba señales buy/sell 50/50 independientemente de la macro de BTC; (2) El Time-Decay Paranoico a 12min/0.4×ATR asfixiaba trades por vibraciones normales del mercado a 10x leverage; (3) No existía filtro de choppy markets — el Analyst dejaba pasar señales en rangos laterales con alta volatilidad (trampas de liquidez).

**Proposed Change:**
1. **Macro Trend Filter** — Scout y Analyst consultan régimen de BTC (`regime:BTCUSDT`) y EMA200 antes de generar/aceptar señales long. SHORT_BIAS ahora es filtro direccional, no solo cuota.
2. **Choppiness Detection** — Nueva barrera en Analyst: `directionalRatio < 0.3 && ATR > 0.25%` → rechazar con `CHOPPY_MARKET_DETECTED`. 3 min cooldown por símbolo.
3. **Time-Decay Relaxation** — DIRECTIVE 2.2: 12min/0.4×ATR/1.2×ATR → 25min/0.8×ATR/1.5×ATR.

**Mitigation (LEY 6):**
- Macro Trend Gate y Choppiness Barrier solo leen de Redis (keys globales, no mode-dependent). Métricas usan `redis.incr()` para contadores globales.
- Time-Decay SL compression solo modifica `currentSL` en RAM del OMNI-EXIT interval — no crea/destruye Redis keys.
- Ninguna modificación al SET `open_trades` ni a keys de órdenes — cero riesgo de Ghost Trades.

**Rollback Plan:**
```bash
# Si el sistema muestra exceso de señales rechazadas o falsos negativos:
git revert <v10.16-commit>
pm2 delete all && pm2 start ecosystem.config.cjs
# Las barreras Macro Trend y Choppiness se eliminan, Time-Decay vuelve a 12min/0.4×ATR
```
- **Author:** Davicho (CEO, Chief Quant Architect)
- **Date:** 2026-05-02
- **Affects:** LEY 1, LEY 4, LEY 6; FASE 1 (nuevos módulos 1.5, 1.6)
- **Status:** ACCEPTED — Desplegado en producción

**Context:** El sistema operaba con apalancamiento fijo (3x) y tamaño de posición fijo ($50 USD). Esto limitaba la capacidad de adaptación a regímenes de volatilidad cambiantes. En mercados tranquilos, el capital estaba subutilizado. En mercados volátiles, el riesgo estaba sobre-expuesto.

**Proposed Change:**
1. **Leverage Regime Engine** — Apalancamiento dinámico: 10x (baja vol), 6x (media), 3x (extrema)
2. **Fractional Kelly** — Tamaño de posición ajustado por volatilidad: `balance × 0.08/ATR_factor × 0.5`
3. **Sector Cap 3→2** — Diversificación forzada con 8 trades concurrentes
4. **Correlation Tsunami Kill-Switch** — Bloquea señales cuando correlación media > 0.65
5. **Time-Decay Paranoico** — SL aprieta a 0.4×ATR tras 12 min sin PnL significativo
6. **Profit Lock** — SL → BE + 0.8% cuando PnL cruza +2.5% levered

**Mitigation (LEY 6):**
- LeverageEngine.js es matemática pura — cero riesgo de Data Bleed
- Fractional Kelly usa `currentBalance` del Titanium (mode-separated) — sin cross-mode leakage
- Tsunami Kill-Switch opera en `antiCorrelationBarrier()` con `Math.max()` — hereda la protección de LEY 1
- Profit Lock y Time-Decay solo modifican `currentSL` en RAM — no crean ni destruyen Redis keys

**Rollback Plan:**
```bash
# Si el sistema muestra señales de sobre-apalancamiento:
git revert <v10.15-commit>
pm2 delete all && pm2 start ecosystem.config.cjs
# El MAX_LEVERAGE volvería a 3x y KELLY_FRACTION se desactivaría
# (el código tiene fallback a POSITION_SIZE_USD fijo si KELLY_FRACTION no está definido)
```

#### Proposal: v18.6 GHOST SNIPER CALIBRATION — Order Book Root Cause + AAR
- **Author:** Davicho (CEO, Chief Quant Architect)
- **Date:** 2026-05-11
- **Affects:** LEY 10; FASE 1 (multiExchangeEngine.js, engine/executorAgent.js, agents/executorAgent.js)
- **Status:** ACCEPTED — Desplegado en producción (Post-Combate AAR)

**Context:** Post-Combate AAR reveló que el Ghost Sniper tenía 0% fill rate (146 intentos, 0 fills). Causa raíz: `fetchOrderBook()` en el handler `LIMIT_MAKER_DYNAMIC` usaba OKX (BRAIN) para datos de order book, pero los símbolos normalizados de Hyperliquid (`APT/USDC:USDC`) no existen en OKX. Toda llamada fallaba silenciosamente, y `calculateOptimalMakerPrice()` recibía `marketPrice` (precio aleatorio del ticker en el spread). Problemas adicionales: offset 8% del spread demasiado conservador, Q-Table con keys inconsistentes (`ghost:APT` vs `ghost:APTUSDT`), y lógica de fallback confidence invertida (subía el umbral cuando el sniper fallaba).

**Proposed Change:**
1. **fetchOrderBook → hyperliquid.fetchOrderBook** — Usar el order book de Hyperliquid (donde se ejecuta la orden) en vez de OKX
2. **Offset 8% → 35%** del spread para que las órdenes maker compitan realmente
3. **Q-Table symbol normalization** — `ghost:APTUSDT` consistente en todos los reads/writes
4. **Offset Q negativo: 1.3x → 0.8x** — Q negativa hace más agresivo, no más conservador
5. **Fallback confidence invertido**: Q < -0.3 → 0.55 (antes 0.80), Q < -1.0 → 0.45 (nuevo)
6. **Reset de Q-Table corrupta** — Valores < -1.0 acumulados bajo el bug fueron eliminados

**Mitigation (LEY 6):**
- `hyperliquid.fetchOrderBook()` solo lee datos, no escribe a Redis — cero riesgo de Data Bleed
- La normalización de Q-Table keys es puramente de lectura — no crea nuevas keys
- Los cambios de umbral son en RAM del proceso executor — no afectan otros agentes

**Rollback Plan:**
```bash
git revert HEAD
pm2 delete all && pm2 start ecosystem.config.cjs
redis-cli del metrics:ghost_maker_attempts metrics:ghost_maker_fills
```

---

## Apéndice A: Tabla de Procesos PM2 (36 procesos — v10.15)

| Grupo | Proceso | Script | Puerto | Cron Restart | Memory Cap |
|---|---|---|---|---|---|
| **Infraestructura** | EtherAI-Backend | `server.js` | 3001 | — | 2G |
| **La Falange** | EtherAI-Scout | `scoutAgent.js` | — | 4h | 400M |
| | EtherAI-Analyst | `analystAgent.js` | — | 4h | 512M |
| | EtherAI-Executor-PAPER | `executorAgent.js` | — | 4h | 500M |
| | EtherAI-Executor-LIVE | `executorAgent.js` | — | 4h | 200M |
| | EtherAI-Hedging | `hedgingAgent.js` | — | 4h | 512M |
| | EtherAI-Institutional | `institutionalCapitalAgent.js` | — | 4h | 512M |
| | EtherAI-Operator | `operatorAgent.js` | — | 4h | 512M |
| | EtherAI-Optimizer | `optimizerAgent.js` | — | 4h | 512M |
| | EtherAI-Predictive | `predictiveIAAgent.js` | — | 3h | 300M |
| | EtherAI-RiskManager | `riskManager.js` | — | 4h | 256M |
| | EtherAI-SelfLearning | `selfLearningEngine.js` | — | No | 512M |
| | EtherAI-Sentinel | `sentinelAgent.js` | — | 4h | 512M |
| | EtherAI-Capital | `capitalAllocationAgent.js` | — | 4h | 512M |
| **La Expansión** | EtherAI-LiquiditySniper | `liquiditySniper.js` | — | — | — |
| | EtherAI-WhaleTracker | `whaleTracker.js` | — | — | — |
| | EtherAI-SentimentNews | `sentimentNews.js` | — | — | 256M |
| | EtherAI-SocialPulse | `socialPulse.js` | — | — | 256M |
| | EtherAI-ArbitrageScanner | `arbitrageScanner.js` | — | — | — |
| | EtherAI-OptionsFlow | `optionsFlow.js` | — | — | — |
| | EtherAI-CorrelationEngine | `correlationEngine.js` | — | — | — |
| | EtherAI-VolatilityHunter | `volatilityHunter.js` | — | — | — |
| | EtherAI-FlashCrashGuardian | `flashCrashGuardian.js` | — | — | — |
| | EtherAI-PortfolioRebalancer | `portfolioRebalancer.js` | — | — | — |
| | EtherAI-OrderFlowTox | `orderFlowTox.js` | — | — | — |
| | EtherAI-QuantumBacktester | `quantumBacktester.js` | — | No | — |
| **Foresight WF** | WF-OrderFlow | `wf-orderflow.cjs` | — | — | — |
| | WF-Snapshot | `wf-snapshot.cjs` | — | Hourly | — |
| | WF-Judge | `wf-judge.cjs` | — | — | — |
| | WF-Evolution | `wf-evolution.cjs` | — | 4h | — |
| **Monitoring** | EtherAI-DeadMansSwitch | `deadMansSwitch.js` | — | — | — |
| | WF-HealthShield | `wf-health-shield.cjs` | — | — | — |
| | EtherAI-OracleDaemon | `oracle-daemon.cjs` | — | — | — |
| **Panopticon** | EtherAI-Panopticon | `telemetry-api.js` | 3099 | — | — |
| | EtherAI-Panopticon-Alerts | `panopticon-alerts.js` | — | — | — |
| **Data Pipeline v10.15** | EtherAI-ATR-Avg14 | `omni-v10.15-atr-avg14-backfill.js` | — | 30min | 300M |
| | EtherAI-ATR-Backfill | `omni-v7-atr-backfill.js` | — | 30min | 300M |

## Apéndice B: Mapa de Canales Redis Pub/Sub

| Canal | Publicado por | Recibido por | Datos |
|---|---|---|---|
| `SIGNAL_DETECTED` | Scout | Analyst | Per-target signal JSON |
| `ANALYSIS_COMPLETE` | Analyst | Risk Manager | Confirmed signal + barriers |
| `RISK_DECISION` | Risk Manager | Executor | Approved signal with SL/TP |
| `EXECUTE_CLOSE` | Risk Manager | Executor, server.js | Close position command |
| `HOT_TARGETS` | Scout | server.js → Frontend | Top-15 phalanx batch |
| `POSITION_OPEN` | Executor | server.js → Frontend | New position opened |
| `POSITION_CLOSED` | Executor | server.js → Frontend | Position closed |
| `TRADE_COMPLETE` | Executor | Neural Bridge | Trade lifecycle event |
| `WAR_ROOM_CONFIG` | Dashboard | Scout | Override rsiTrigger, minVolume |
| `HUNT_STATUS_CHANGED` | Dashboard | Scout | Arm/disarm scanning |
| `KILL_SWITCH` | Emergency | Executor | Emergency stop |
| `SYSTEM_HEARTBEAT` | All agents | server.js, Panopticon | Agent health |
| `panopticon:stream` | telemetry-api | server.js → Socket.IO | Full dashboard payload (1s) incl. omegaAlpha |
| `panopticon:alerts` | telemetry-api, **Analyst (v10.15)** | panopticon-alerts → Telegram | CRITICAL anomalies + Tsunami |
| `TRAILING_ALERT` | **Executor (v10.15)** | alertAgent → Telegram | Profit Lock + Trailing events |
| `CLOSE_POSITION` | Executor, RiskManager | Executor, alertAgent | Close command + Telegram alert |
| `STATE_TRANSITION` | Executor | alertAgent → Telegram | Breakeven/Trailing state changes |



## Apéndice C: Doctrina de Trading (Single Source of Truth) — v14.0 LIVE-ONLY

| Parámetro | Valor v14.0 LIVE | Fuente |
|---|---|---|
| Position Size | Kelly dinámico | engine/riskManager.js |
| Max Concurrent Trades | 4 | ecosystem.config.cjs |
| Max Leverage | 10x (dinámico 10x/6x/3x) | leverageEngine.js |
| Kelly Fraction | 0.5 | ecosystem.config.cjs |
| Stop Loss | 1.5% (dinámico ATR) | ecosystem.config.cjs |
| Take Profit | 3.5% (dinámico ATR) | ecosystem.config.cjs |
| Confidence Threshold | 68% | ecosystem.config.cjs |
| Short Bias | 70% + Macro Trend Filter | scoutAgent.js, analystAgent.js |
| Vault Capital | $438.00 | ecosystem.config.cjs |
| Risk Per Trade | 2% (Kelly-ajustado) | ecosystem.config.cjs |
| Sector Max Concurrent | 2 | analystAgent.js |
| Correlation Peer Limit | 2 | analystAgent.js |
| Correlation Tsunami | 0.65 mean | analystAgent.js |
| Titanium Leash | 4 trades | riskManager.js + Watchdog |
| Dynamic Leverage | x3-x10 (floor) | riskManager.js (OMEGA) |
| Margin Safety Ratio | 80% | riskManager.js |
| Daily Drawdown Limit | 5% | Prop Firm Shield |
| Max Drawdown Limit | 10% | Prop Firm Shield |
| Asset Cooldown | 30 min | riskManager.js |
| Same Direction Limit | 2 | riskManager.js |
| Profit Lock | +1.5% levered → BE+0.8% | executorAgent.js (PRIORITY 3) |
| Time-Decay Paranoico | Dynamic 18/15/30 min / 0.8×ATR | executorAgent.js (PRIORITY 2/4) |
| ~~Groq Oracle (Sentido Araña)~~ | ~~Eliminado v14.0~~ | ~~Groq purgado permanentemente~~ |
| Watchdog Enforcer | 4 trades / x3 leverage | doctrine-enforcer.cjs |
| Human Feedback Loop | +2.0/-1.5 Q-Table | executorAgent.js (LEY 8) |
| Neuro-Chokehold | Asymptotic (0.05-0.8x ATR) | smart-live-fire-daemon.cjs |

---

*Firmado por el Guardián del Sistema Quant*  
*v16.0-codex — 2026-05-08 — NEURO-CHOKEHOLD OPERATIONAL*

## 1.12 PROTOCOLO OMEGA v13.0 — Dynamic Leverage (2026-05-04)

...

## 1.15 v16.0.0 OPERATION NEURO-CHOKEHOLD — Adaptive Asymptotic Trailing Stop (2026-05-08)

**Contexto de la Operación:**  
Evolución final del motor de Trailing Stop para el daemon de fuego real. Implementa un estrangulamiento agresivo basado en la memoria de picos de ganancia (High-Water Mark) y castigo por falta de momentum (Peak Decay).

**1. High-Water Mark (HWM) Memory:**  
El sistema almacena el máximo PnL Levered alcanzado (`maxPnLReached`) y el timestamp del pico (`lastPeakTime`). Esto asegura que el Stop Loss sea irreversible y agresivo incluso ante retrocesos temporales.

**2. Asymptotic Tiers (Basados en Pico):**
| PnL Levered (Pico) | Buffer ATR | Rationale |
|---|---|---|
| > 8.0% | **0.05x ATR** | Modo Parabólico (Cierre de seguridad extremo) |
| > 5.0% | **0.15x ATR** | Estrangulamiento agresivo |
| > 3.5% | **0.4x ATR** | Protección de ganancias media |
| > 2.0% | **0.8x ATR** | Trailing estándar inicial |
| > 1.5% | **0.3x ATR** | Profit Lock inicial (Quick catch) |

**3. Peak Decay Ratchet:**  
Si han pasado más de **8 minutos** (`PEAK_DECAY_MIN`) sin alcanzar un nuevo máximo de PnL, el sistema asume que el momentum ha muerto. 
- **Acción:** Aprieta el buffer actual un 20% adicional (`currentBuffer * 0.8`).
- **Persistencia:** Se aplica el efecto trinquete (Ratchet) solo si el nuevo SL mejora al anterior.

**4. Persistencia Redis:**
- `livefire:pending_trades`: Almacena el objeto trade actualizado con `maxPnLReached` y `lastPeakTime`.
- `signal_sl:{symbol}`: Actualización inmediata para sincronía con el Risk Engine.
- Canal `panopticon:alerts`: Publica alertas `WARNING` con el tag `🔒 ADAPTIVE SL`.

**Archivos:** `backend/scripts/smart-live-fire-daemon.cjs`  
**Etiqueta:** `[LEY 5][LEY 6] v16.0.0 NEURO-CHOKEHOLD`

**Contexto de la Operación:**  
Se desplegaron escudos defensivos en el sistema de trading algorítmico:

**1. Dynamic Leverage (Apalancamiento Dinámico x3-x10):**  
Reemplaza el multiplicador estático `maxLeverage` por un cálculo dinámico basado en la relación tamaño de posición / capital efectivo:
```
dynamicLeverage = Math.max(3, Math.min(MAX_LEVERAGE, floor(positionSizeUSD / effectiveCapital * 2) + 3))
```
- Floor: x3 (nunca menos de 3x leverage, incluso en posiciones pequeñas)
- Ceiling: MAX_LEVERAGE env (x10)
- Protección secundaria: Si `positionSizeUSD / dynamicLeverage > effectiveCapital`, se reescala con buffer 0.98
- Archivos: `riskManager.js` (engine/agents/services, los 3 mirrors)
- Etiqueta: `[LEY 5][LEY 6] v13.0 OMEGA`

**~~2. Sentido Araña JIT (Groq Oracle) — ELIMINADO v14.0:~~**  
~~El módulo `src/oracle/groqOracle.js` nunca fue implementado. Groq purgado permanentemente del sistema.~~

**3. Immortal Doctrine Watchdog:**  
Proceso PM2 independiente (`EtherAI-Watchdog`) que ejecuta cada 15 segundos:
- `max_concurrent_trades:live > 4` → auto-revierte a 4
- `force_leverage_minimum < 3` → auto-corregge a 3
- Heartbeat: `watchdog:heartbeat` (TTL 60s) para Panopticon
- Archivo: `src/watchdog/doctrine-enforcer.cjs`

## 1.13 HUMAN FEEDBACK LOOP v13.3 — Aprendizaje del Comandante (2026-05-04)

**Contexto de la Operación:**  
Cuando el Comandante cierra manualmente una posición (detectado por el Reconciliation Engine como "ghost trade" o "cierre en Bybit no reflejado en Redis"), el sistema retroalimenta la Q-Table del SelfLearning engine:

**Función:** `procesarHumanOverride(symbol, direction, realizedPnl, durationMinutes)`
**Redis:** `selflearning:q_table` → `hincrbyfloat` con reward/penalización
**Toggle:** `redis-cli SET human_feedback:enabled true/false`

**Tabla de Recompensas (Q-Learning):**

| Escenario | Reward | Rationale |
|---|---|---|
| Comandante cierra en ganancia rápida (<15 min) | **+2.0** | Velocidad del Dinero = señal fuerte y correcta |
| Comandante cierra en ganancia normal | **+1.5** | Buen trade, timing correcto |
| Comandante aborta (pérdida) | **-1.5** | Señal probablemente mala, aprender a evitarla |

**Puntos de Inyección:**

| Archivo | Línea | Contexto | Tipo |
|---|---|---|---|
| `agents/executorAgent.js` | ~1048 | `reconcileActivePositions()` — posición existe en Redis pero no en Bybit | LIVE cierre manual |
| `agents/executorAgent.js` | ~544 | Internal PAPER reconciliation — order key no existe | PAPER ghost |
| `engine/executorAgent.js` | ~558 | Reconciliation — order key no existe | Engine ghost |

**Arquitectura:** Función module-level con conexión Redis standalone (`_hfbRedis`), no vinculada a instancia de clase. Try/catch envuelve todo el bloque — NUNCA bloquea reconciliation por error de feedback. Etiqueta: `[LEY 8]`.

---

## 1.14 v13.4.1 NULL-SAFETY PATCH — Blindaje Omni-Exit (2026-05-04)

**Contexto de la Operación:**  
Telemetría forense reveló un crash intermitente en el Omni-Exit loop: `TypeError: Cannot read properties of null (reading 'toFixed')`.

### Causa Raíz (Doble)

| Punto de Falla | Archivo | Línea | Descripción |
|---|---|---|---|
| `executeTrade()` almacena `stopLoss` crudo | `engine/executorAgent.js` | 1591 | Guarda el parámetro `stopLoss` (string con `.toFixed()` del RiskManager) en vez de `useStopLoss` (número validado con fallback ±2% del entry) |
| `executeTrade()` almacena `stopLoss` crudo | `agents/executorAgent.js` | 1411 | Idéntico bug en el mirror de agentes |
| Omni-Exit sin guardia NaN | `engine/executorAgent.js` | 735, 787, 798, 853, 905, 991 | `currentSL = parseFloat(order.stopLoss)` → NaN si `order.stopLoss` es undefined. `Math.max(NaN, n)` → NaN. `.toFixed()` → crash |
| Omni-Exit sin guardia NaN | `agents/executorAgent.js` | 666, 718, 729, 801 | Idéntico en mirror de agentes |

### Cadena de Corrupción

```
RiskManager → stopLoss.toFixed(pricePrecision) → string "85000.00"
Executor → executionResult.stopLoss = string (crudo, sin validar)
Redis → JSON.stringify({..., stopLoss: "85000.00"})
Ghost → Cierre manual en Bybit → Redis order se desincroniza
Recon → Omni-Exit lee order.stopLoss → parseFloat(undefined) → NaN
Crash → NaN.toFixed(6) → TypeError en log y maniobra de cierre
```

### Corrección Aplicada

1. **`executeTrade()` en ambos mirrors**: `executionResult.stopLoss` ahora usa `useStopLoss` (número validado, no string)
2. **Omni-Exit loop en ambos mirrors**: Guardia `isNaN(currentSL) || currentSL <= 0` tras inicializar `currentSL`. Si es NaN, deriva SL del `entryPrice` con 5% de margen

### Nota de Mantenimiento

- Todo log que use `currentSL.toFixed(N)` DEBE estar protegido por verificación previa `isNaN(currentSL)`
- Alternativa defensiva: `(currentSL?.toFixed?.(6) ?? 'N/A')` en template literals de log
- NUNCA asumir que `order.stopLoss` existe en Redis tras un ghost trade
- El try/catch por trade en Omni-Exit absorbe el crash, pero no previene el estado inconsistente

### Verificación Post-Parche

```bash
# Confirmar que useStopLoss reemplaza a stopLoss crudo
grep -n "stopLoss:" backend/src/engine/executorAgent.js | head -3
grep -n "stopLoss:" backend/src/agents/executorAgent.js | head -3

# Verificar guardia isNaN en Omni-Exit
grep -n "isNaN(currentSL)" backend/src/engine/executorAgent.js
grep -n "isNaN(currentSL)" backend/src/agents/executorAgent.js
```

---

## FASE 6: LEYES INMUTABLES v3.0 — Actualización (2026-05-04)

Se añaden las LEYES 8 y 9 al sistema de Leyes Inmutables:

**LEY 8 — HUMAN FEEDBACK ES IRREVERSIBLE:**  
Todo cierre de posición manual detectado por el Reconciliation Engine DEBE retroalimentar la Q-Table del SelfLearning engine. La inyección de `procesarHumanOverride()` en los puntos de purga de ghost trades no puede ser eliminada, comentada, o sobreescribida por código futuro. Cualquier modificación debe seguir el Self-Update Protocol (FASE 5) y referenciar explícitamente [LEY 8] como razón de la modificación.

**LEY 9 — AUTOPRESERVACIÓN INFRAESTRUCTURAL:**  
La Quimera tiene prohibido almacenar logs infinitos. El Watchdog (`doctrine-enforcer.cjs`) actúa como macrófago digital: cada ciclo de enforcement (30s) verifica si los archivos de log custom (`wf-judge.log`, `wf-snapshot.log`, `wf-health.log`, `etherai-out.log`) superan los 50MB. Si lo hacen, los trunca a 0 bytes instantáneamente vía `fs.truncateSync()`. Esta operación es síncrona, atómica, y no bloquea el event loop significativamente. El contador `metrics:disk_auto_clean_count` registra cada limpieza. Esta ley no puede ser eliminada, commented-out, o sobrescrita. Cualquier modificación debe seguir el Self-Update Protocol (FASE 5) y referenciar explícitamente [LEY 9].

**Verificación:**
```bash
# LEY Compliance Lint (muestra LEY 8 y LEY 9 violations)
node backend/scripts/ley-compliance-lint.cjs

# Data Bleed Regression (26 checks, incluye LEY 1, 4, 5, 6, 7)
node backend/scripts/test-data-bleed.cjs
```

## AUDIT REPORT v13.4 — Estado de Salud (2026-05-04)

### Estado de los Escudos

| Escudo | Estado | Detalle |
|---|---|---|
| **EtherAI-Watchdog** | ✅ ONLINE | `IMMORTAL DOCTRINE SHIELD ACTIVADO`, max_trades: 4, lev_floor: x3 |
| **EtherAI-RiskManager** | ✅ ONLINE | Procesando señales, sin errores de syntax |
| **EtherAI-Executor-LIVE** | ✅ ONLINE | Reconciliation Engine activo, Omni-Exit V3.0 activo |
| ~~EtherAI-Executor-PAPER~~ | ~~ELIMINADO v14.0~~ | ~~PAPER mode eliminado permanentemente~~ |
| **PM2 Total** | 38 online / 4 stopped | (cron tasks autorestart:false — normal) |

### Constantes Vitales (Redis)

| Clave | Valor Esperado | Valor Actual | Estado |
|---|---|---|---|
| ~~`oracle:groq:enabled`~~ | ~~`true`~~ | ~~Eliminado v14.0~~ | ~~Groq purgado~~ |
| `human_feedback:enabled` | `true` | `true` | ✅ |
| `force_leverage_minimum` | `3` | `3` | ✅ |
| `max_concurrent_trades:live` | `4` | *(vacío = default 4)* | ✅ |
| ~~`max_concurrent_trades:paper`~~ | ~~`4`~~ | ~~Eliminado v14.0~~ | ~~PAPER mode gone~~ |
| `watchdog:heartbeat` | timestamp reciente | `1777914293464` | ✅ |
| `metrics:watchdog_violations` | `0` | *(vacío = 0)* | ✅ |
| `metrics:oracle_veto_count` | ≥ 0 | *(vacío = 0)* | ✅ (aún sin vetos) |

### Estado Neural

| Módulo | Estado | Observación |
|---|---|---|
| ~~Groq Oracle (Sentido Araña)~~ | ~~ELIMINADO v14.0~~ | ~~Groq purgado permanentemente del sistema.~~ |
| **Dynamic Leverage** | ACTIVO | Se calcula en cada `calculateTitaniumPositionSize()`. Primer trade que pase el Gate activará el log `[OMEGA-LEV]`. |
| **Human Feedback Loop** | ARMADO | Se activa solo cuando el Reconciliation Engine detecta un cierre manual (ghost trade). Aún sin cierres manuales registrados. |

### Pruebas de Estrés Pendientes (3 pruebas manuales)

1. **Prueba ORACLE-VETO**: Abrir una posición pequeña en un símbolo con baja confianza. Cuando el RiskManager loguee `✅ [GATE PASS]`, el Oracle evaluará la señal. Verificar en logs `pm2 logs EtherAI-RiskManager | grep ORACLE`.

2. **Prueba DYNAMIC LEVERAGE**: Esperar una señal que pase el Gate completo. Verificar en logs que aparezca `[OMEGA-LEV]` con el cálculo de leverage dinámico (x3-x10).

3. **Prueba HUMAN FEEDBACK**: Cerrar manualmente una posición en Bybit (BTCUSDT, tamaño mínimo). Esperar ~60 segundos (ciclo de reconciliation). Verificar en logs:
   ```
   🛡️ [HUMAN-OVERRIDE] Comandante abortó BTCUSDT (-$X.XX). Q-Table -1.5
   ```
   Luego verificar Q-Table:
   ```bash
   redis-cli HGETALL selflearning:q_table | grep state:btcusdt
   ```
## 1.9 DOCTRINA OMNIDIRECCIONAL ACTIVA (v11.1.0)
*Fecha: 2026-05-03 | Status: OPERATIONAL AND UNRESTRICTED*

**Contexto de la Operación:**
El sistema ha evolucionado de un modelo restringido (Short-Only) a un entorno de toma de decisiones algorítmica omnidireccional, apoyado por inteligencia macroeconómica en tiempo real y un escudo de integridad de datos.

**Actualizaciones Aplicadas:**
1. **Desbloqueo Direccional:** La variable `STRICT_SHORT_ONLY` ha sido declarada `false`. El sistema ahora es libre de ejecutar tanto Longs como Shorts, dependiendo estrictamente de la validación del Analyst contra la EMA200.
2. **Infraestructura Macro Activa:** 
   - El daemon `EtherAI-Macro-EMA200` está inyectando la tendencia base (Régimen BULLISH/BEARISH).
   - Se ha desplegado el agente `EtherAI-Macro-Dominance` (script `omni-v10.16-macro-dominance.js`), inyectando la dominancia real de BTC desde CoinGecko, eliminando el fallback estático del 52.5%.
3. **Escudo Anti-Crash (RiskManager):** Se aplicó el parche Bulletproof en `processSignalDetected` para filtrar pasivamente errores de sintaxis causados por la cadena truncada `[object Object]`. El sistema procesa señales con 0 errores de parseo.
