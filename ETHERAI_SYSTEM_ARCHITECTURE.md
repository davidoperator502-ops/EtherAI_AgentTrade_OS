# ETHERAI SYSTEM ARCHITECTURE — Full Engineering Blueprint

**Version:** v13.4 Production Ready  
**Date:** 2026-05-04  
**Classification:** Internal — Quant Systems Engineering  

---

## Table of Contents

1. [Executive Summary](#1-executive-summary)
2. [Data Flow: Signal Lifecycle](#2-data-flow-signal-lifecycle)
3. [Module Breakdown](#3-module-breakdown)
    - [3.1 Scout Agent](#31-scout-agent)
    - [3.2 Oracle Eye & ML](#32-oracle-eye--ml)
    - [3.3 Analyst Agent](#33-analyst-agent)
    - [3.4 Risk Manager (3-Mirror Architecture)](#34-risk-manager-3-mirror-architecture)
    - [3.5 Groq Oracle — Sentido Araña JIT (v13.0)](#35-groq-oracle--sentido-araña-jit-v130)
    - [3.6 Executor Agent](#36-executor-agent)
    - [3.7 Multi-Exchange Engine](#37-multi-exchange-engine)
    - [3.8 Supporting Agents](#38-supporting-agents)
    - [3.9 Macro Infrastructure](#39-macro-infrastructure)
    - [3.10 Watchdog — Immortal Doctrine Shield (v13.4)](#310-watchdog--immortal-doctrine-shield-v134)
4. [Human Feedback Loop (v13.3)](#4-human-feedback-loop-v133)
5. [Redis Architecture](#5-redis-architecture)
    - [5.1 Pub/Sub Channels](#51-pubsub-channels)
    - [5.2 Key Namespace](#52-key-namespace)
    - [5.3 Mode Separation](#53-mode-separation)
6. [Infrastructure & DevOps](#6-infrastructure--devops)
    - [6.1 PM2 Ecosystem](#61-pm2-ecosystem)
    - [6.2 LEY Compliance Automation](#62-ley-compliance-automation)
    - [6.3 Networking & Proxy](#63-networking--proxy)
    - [6.4 v10.18 BULLETPROOF Patch](#64-v1018-bulletproof-patch)
    - [6.5 Hito de Migración y Estandarización (v11.1.0)](#65-hito-de-migración-y-estandarización-v1110)
7. [Version Status](#7-version-status)

---

## 1. Executive Summary

EtherAI AgentTrade OS v13.4 is a high-frequency trading system powered by AI, designed to operate on Bybit using Smart Money Concepts (SMC) and Machine Learning. The system runs **38+ PM2 processes** on a Debian Linux server (Frankfurt, 158.180.47.254), executing a deterministic pipeline: **Scout detects signals → Analyst filters → Risk Manager approves (with Oracle veto) → Executor places orders via Bybit V5 API**.

The architecture prioritizes **mode separation** (PAPER/LIVE), **data bleed prevention** (Math.max sector counts, MODE_PREFIX isolation), **compliance automation** (3 lint/test scripts), and **immortal doctrine enforcement** (Watchdog v13.4). Every critical code path is tagged with `[LEY X]` comments referencing the Immutable Laws documented in `ETHERAI_CODEX.md`.

**Current State:** Stable and Omnidirectional. Dual-mode margin shielding, automated LEY compliance, active ghost trade detection, Silver Bullet v10.9 atomic SL/TP, v11.1.0 Macro Infrastructure, **v13.0 Protocolo OMEGA** (Dynamic Leverage x3-x10 + Groq Oracle), **v13.3 Human Feedback Loop** (Q-Table learning from manual closes), and **v13.4 Immortal Watchdog** are all operational.

**Core Doctrine (v13.4):**
| Parameter | PAPER | LIVE |
|---|---|---|
| Position Size | Kelly dinámico (Fractional Kelly × 0.5) | Kelly dinámico (Fractional Kelly × 0.5) |
| Max Concurrent Trades | 4 | 4 |
| Dynamic Leverage | x3-x10 floor (by position size/capital ratio) | x3-x10 floor (by position size/capital ratio) |
| Stop Loss | 1.5% (ATR dinámico) | 1.5% (ATR dinámico) |
| Take Profit | 3.5% (ATR dinámico) | 3.5% (ATR dinámico) |
| **Confidence Threshold** | **68%** | **68%** |
| Kelly Fraction | 0.5 | 0.5 |
| Sector Max Concurrent | 2 | 2 |
| Titanium Leash | 4 trades | 4 trades |
| Profit Lock | +1.5% levered → BE+0.8% | +1.5% levered → BE+0.8% |
| Time-Decay Paranoico | Dynamic 18/15/30 min / 0.8×ATR | Dynamic 18/15/30 min / 0.8×ATR |
| Correlation Tsunami | mean corr >0.65 | mean corr >0.65 |
| Groq Oracle | confidence ≥ 68% → GATE PASS → Oracle VETO/PASS | confidence ≥ 68% → GATE PASS → Oracle VETO/PASS |
| Human Feedback | Q-Table +2.0/+1.5/-1.5 | Q-Table +2.0/+1.5/-1.5 |

---

## 2. Data Flow: Signal Lifecycle

```
Binance WebSocket (!miniTicker@arr + depth shards x4)
  │
  ▼
┌──────────────────────────────────────────────────────────────┐
│  SCOUT (scoutAgent.js)                                       │
│  • calculateHotScore() → momentum + volume composite 0-100 │
│  • Adaptive threshold via cognitiveAdapter (regime-adjusted)│
│  • War Room override (rsiTrigger, minVolume)                │
│  • Hunt Status arm/disarm                                    │
│  • Top-15 phalanx by hot score                               │
│  • TP/SL: riskFactor = hotScore/100, ±3%/1.5% of price      │
│  • TradFi signals: DASHBOARD ONLY (blocked from pipeline)   │
└─────────────┬────────────────────────────────────────────────┘
               │ Redis PUBLISH SIGNAL_DETECTED (per-target)
               │ Redis PUBLISH HOT_TARGETS (batch top-15)
               ▼
┌──────────────────────────────────────────────────────────────┐
│  ANALYST (analystAgent.js)                                    │
│  • Gate 0: USDT filter, integrity, Bybit blacklist           │
│  • Gate 0d/0e: Sector/ATR cooldown (5 min TTL)              │
│  • Gate 1: Volatility Barrier — top 50% ATR ranked           │
│  • Gate 2a: Sector Max — Math.max(live, paper) >= 2         │
│  • Gate 2b: Anti-Correlation — max 2 peers with Pearson>0.75│
│  • Gate 2c: Anti-Duplicate — no same symbol in either mode   │
│  • Macro Trend Gate: BTC regime check (BULLISH/BEARISH/NEUTRAL)│
│  • Choppiness Barrier: directionalRatio < 0.3 && ATR > 0.25%│
│  • Correlation Tsunami: mean corr > 0.65 → block ALL         │
│  • Regime detection, correlation analysis, confidence score  │
│  • Publishes ANALYSIS_COMPLETE for approved signals           │
└─────────────┬────────────────────────────────────────────────┘
               │ Redis PUBLISH ANALYSIS_COMPLETE
               ▼
┌──────────────────────────────────────────────────────────────┐
│  RISK MANAGER (3 mirrors: engine/agents/services)          │
│  • Stage 1: Titanium Leash (hard 4-trade cap) [engine]      │
│  • Stage 2: Ghost Signal Filter                             │
│  • Stage 3: Bybit Blacklist (Layer 2)                        │
│  • Stage 4: ATR Gate (>0.1% of price)                        │
│  • Stage 5: Emergency Volatility Pause (5 min)              │
│  • Stage 6: Neural Consensus Engine (6 agents, weighted)     │
│  • Stage 7: Volatility Shield (4%→0.5x, 7%→pause)           │
│  • Stage 8: SWARM (positions, cooldown, direction, vault)     │
│  • Stage 9: Dual-Mode Margin Shield (80% threshold)          │
│  • **GATE PASS: confidence ≥ 68%**                            │
│  • **[OMEGA] Groq Oracle VETO/PASS (after GATE PASS)**      │
│  • **[OMEGA] Dynamic Leverage x3-x10 calculation**          │
│  • Publishes RISK_DECISION for approved signals               │
└─────────────┬────────────────────────────────────────────────┘
               │ Redis PUBLISH RISK_DECISION
               ▼
┌──────────────────────────────────────────────────────────────┐
│  EXECUTOR (executorAgent.js / engine/executorAgent.js)       │
│  • claimSymbol() LUA atomic dedup                             │
│  • TITANIUM MUTEX: Redis INCR in_flight_counter (10s TTL)   │
│  • Position sizing: Titanium doctrine (adaptive risk curve)  │
│  • Dynamic Leverage injection to Bybit setLeverage()         │
│  • Slippage simulation (PAPER/LIVE_SIMULATED)               │
│  • Berserker mode: 3 limit orders in Order Block zones      │
│  • Normal: Market entry → Trading Stop SL+TP atomic          │
│  • NULL-SHIELD validation on result                          │
│  • OMNI-EXIT V3.0: ATR Trailing Shield → Oracle Veto →   │
│    Time-Decay Paranoico (dynamic 18/15/30 min) →             │
│    Profit Lock (+1.5% → BE+0.8%) → DEFCON 1 (flash crash) │
│  • Position State Machine: INITIAL→BREAKEVEN→TRAILING→CLOSED│
│  • Reconciliation: 60s (LIVE) / 5min (internal)             │
│  • **[LEY 8] Human Feedback: procesarHumanOverride()**     │
└─────────────┬────────────────────────────────────────────────┘
               │ multiExchangeEngine.executeOrder()
               ▼
┌──────────────────────────────────────────────────────────────┐
│  MULTI-EXCHANGE ENGINE (multiExchangeEngine.js)              │
│  • Blacklist Shield (Layer 3) — PEPE, SHIB, 1000PEPE, etc. │
│  • PAPER: Mock order return                                   │
│  • LIVE_SIMULATED: Simulated order with fee calculation       │
│  • LIVE: Bybit V5 API                                         │
│    - createMarketOrder() entry                                │
│    - privatePostV5PositionTradingStop() SL+TP atomic         │
│    - 3 retries with position verification before each attempt │
│    - Emergency Rollback: close position if SL+TP fails 3x   │
│  • Trailing SL sync via updateTradingStop()                  │
│  • Reduce-only close via closePosition()                     │
└──────────────────────────────────────────────────────────────┘
```

---

## 3. Module Breakdown

### 3.1 Scout Agent

**File:** `backend/src/agents/scoutAgent.js` (~1,306 lines)  
**PM2 Process:** `EtherAI-Scout` — restart every 4h, 400MB cap  
**Redis Channels Published:** `SIGNAL_DETECTED`, `HOT_TARGETS`, `HOT_TARGETS_TRADFI`, `SCOUT_TELEMETRY`, `SYSTEM_HEARTBEAT`  
**Redis Channels Subscribed:** `WAR_ROOM_CONFIG`, `HUNT_STATUS_CHANGED`

#### Signal Generation

The Scout monitors 20+ crypto assets via Binance WebSocket (`!miniTicker@arr`) and 4 depth shard connections. It computes a **hot score** (0–100) using two methods:

1. **calculateHotScore():** Momentum-volume composite: `(momentumDelta * 2) + (volumeDelta * 0.5) + 50`, using 60s (short) and 300s (long) windows
2. **calculateOrderFlowScore():** L2 order book imbalance from depth streams (if enabled)

#### Adaptive Thresholds

The hot score threshold is not static. It's adjusted by the **cognitive adapter** based on regime:

| Regime | Multiplier | Effect |
|---|---|---|
| `HIGH_VOL_TREND` | x0.8 | Lower threshold → more signals |
| `LOW_VOL_RANGE` | x1.1 | Higher threshold → fewer signals |
| `CHOPPY` | x1.2 | Much higher → avoid noise |
| `FLASH_CRASH` | x1.5 | Near-halt trading |

Default threshold: 45. Updated every 30s. Cached for 5s in `cognitiveAdapter.js`.

### 3.2 Oracle Eye & ML

**Oracle Daemon:** `backend/scripts/oracle-daemon.cjs` (~250 lines)  
**Regime Detector:** `backend/src/core/regimeDetector.js` (~96 lines)  
**Cognitive Adapter:** `backend/src/utils/cognitiveAdapter.js` (~167 lines)  
**PM2 Process:** `EtherAI-OracleDaemon` — polls every 5 min

#### Dual Regime System

The system has **two independent regime detection engines**:

1. **Oracle Eye (Python ML):** Runs as a FastAPI service on port 8001. Produces continuous regime labels via a neural network.
2. **RegimeDetector (JS):** Lightweight synchronous EMA200+ATR+ADX classification. Called inline by the Analyst and Risk Manager.

### 3.3 Analyst Agent

**File:** `backend/src/agents/analystAgent.js` (~796 lines)  
**PM2 Process:** `EtherAI-Analyst` — restart every 4h, 512MB cap  

#### 7-Gate Barrier System

| Gate | Name | Check | Rejection |
|---|---|---|---|
| 0 | USDT filter | Non-USDT pairs | Discard |
| 0b | Integrity | Empty/undefined symbol | Discard |
| 0c | Bybit Blacklist | PEPE, SHIB, 1000PEPE, etc. (8 symbols) | Discard |
| 0d/0e | Sector/ATR cooldown | Rejected in sector/ATR in last 5 min | Cooldown 300s TTL |
| 1 | Volatility Barrier | Must be in top 50% ATR ranked | +5 min cooldown |
| 2a | Sector Max | `Math.max(liveCount, paperCount) >= 2` per sector | +5 min cooldown |
| 2b | Anti-Correlation | `>= 2` peers with Pearson > 0.75 open | Counter increment |
| 2c | Anti-Duplicate | Symbol already open in ANY mode | Discard |
| Macro | Trend Gate | BTC regime BEARISH → force sell; BULLISH → threshold 55 | MACRO_BEARISH_* |
| Choppiness | Barrier | `directionalRatio < 0.3 && ATR > 0.25%` | CHOPPY_MARKET_DETECTED |
| Tsunami | Kill-Switch | Mean Pearson > 0.65 across ALL open trades | CORRELATION_TSUNAMI |

### 3.4 Risk Manager (3-Mirror Architecture)

**Files:** 
- `backend/src/engine/riskManager.js` (~2,550 lines) — Used by Executor processes
- `backend/src/agents/riskManager.js` (~2,550 lines) — Standalone PM2 process (`EtherAI-RiskManager`)
- `backend/src/services/riskManager.js` (~2,550 lines) — Service layer mirror

**PM2 Process:** `EtherAI-RiskManager` — restart every 4h, 256MB cap  

#### Neural Consensus Engine Weights

| Agent | Weight | Source |
|---|---|---|
| Oracle Eye | 0.20 | `oracle:features:{symbol}` |
| WFA | 0.25 | `wfa:latest:{symbol}` |
| OrderFlow | 0.15 | `toxicity:score:{symbol}` |
| Sentiment | 0.10 | `macro:sentiment` |
| Whale | 0.10 | `whale:alert:{symbol}` |
| Analyst (hotScore) | 0.20 | signal.hotScore |

**Veto gates:** **Confidence ≥ 68%**, Regime must be in allowed set, at least 1 SMC signal, no regime conflict.

#### [OMEGA v13.0] Dynamic Leverage (x3-x10 Floor)

Replaces static `MAX_LEVERAGE` with dynamic calculation:
```javascript
const dynamicLeverage = Math.max(3, Math.min(MAX_LEVERAGE, Math.floor(positionSizeUSD / effectiveCapital * 2) + 3));
```
- **Floor:** x3 (never less than 3x leverage)
- **Ceiling:** MAX_LEVERAGE env (x10)
- **Protection:** If `positionSizeUSD / dynamicLeverage > effectiveCapital`, rescale with buffer 0.98
- **Log:** `[OMEGA-LEV] ⚡ Leverage x${dynamicLeverage} | Position scaled to $X | Margin: $Y`
- **Tag:** `[LEY 5][LEY 6] v13.0 OMEGA`

#### [OMEGA v13.0] Oracle VETO Injection

After GATE PASS (confidence ≥ 68%), the Risk Manager calls Groq Oracle:
```javascript
const oracleResult = await groqAsk(symbol, direction, price, regime);
if (oracleResult.decision === 'VETO') {
  // Block signal, penalize Q-Table with -2.5
  await r.hset('selflearning:q_table', `oracle_veto:${symbol}`, '-2.5');
}
```

### 3.5 Groq Oracle — Sentido Araña JIT (v13.0)

**File:** `backend/src/oracle/groqOracle.js` (~75 lines)  
**Model:** Groq `llama3-70b-8192`, temperature: 0.0, max_tokens: 60

#### How It Works

1. Check `oracle:groq:enabled` in Redis (default: true if null)
2. Check `process.env.GROQ_API_KEY` (lazy init via `getGroq()`)
3. Build prompt with symbol, direction, price, BTC regime
4. Query Groq LLM
5. Parse response: starts with "VETO" → VETO, otherwise → PASS
6. **FAIL-SAFE:** Any error → always return `{ decision: 'PASS', reason: 'groq fallback' }`

#### Oracle Output

| Return Value | Meaning | Action |
|---|---|---|
| `{ decision: 'PASS', reason: '...' }` | LLM approves trade | Continue to execution |
| `{ decision: 'VETO', reason: '...' }` | LLM blocks trade | Signal blocked, Q-Table penalized -2.5 |
| `{ decision: 'PASS', reason: 'groq fallback' }` | Error/fallback | Continue (never block on error) |

#### Redis Metrics

- `metrics:oracle_veto_count` — increment on VETO
- `selflearning:q_table` → `oracle_veto:${symbol}` = -2.5 on VETO
- `oracle:groq:enabled` — toggle via `redis-cli SET oracle:groq:enabled false`

### 3.6 Executor Agent

**Files:** 
- `backend/src/agents/executorAgent.js` (~1,357 lines) — Standalone PM2 process
- `backend/src/engine/executorAgent.js` (~1,700 lines) — Used by PAPER/LIVE executor processes

**PM2 Processes:** `EtherAI-Executor-PAPER` (500MB cap), `EtherAI-Executor-LIVE` (200MB cap)  

#### Trade Execution Flow

`RISK_DECISION` received → `claimSymbol()` LUA atomic lock → TITANIUM MUTEX → Concurrency check → SL validation → **Dynamic Leverage** → Slippage simulation → executeWithRetry() → NULL-SHIELD validation → Publish `POSITION_OPEN`.

#### Omni-Exit V3.0 (Exit Strategies)

1. **ATR Trailing Shield:** SL trails at 1.5× ATR distance
2. **Oracle Veto Close:** If regime opposes direction → close (if PnL > friction)
3. **Time-Decay Paranoico:** Dynamic 18/15/30 min (by ATR ratio) → tighten SL to 0.8×ATR
4. **Profit Lock:** PnL ≥ +1.5% levered → move SL to BE+0.8%
5. **DEFCON 1:** Flash crash protection (ATR spike > 7%)

#### [LEY 8] Human Feedback Loop

Two injection points in `agents/executorAgent.js`, one in `engine/executorAgent.js`:
- PAPER: Internal reconciliation finds order key doesn't exist → `procesarHumanOverride()`
- LIVE: Reconciliation finds position in Redis but not on Bybit → `procesarHumanOverride()`

### 3.7 Multi-Exchange Engine

**File:** `backend/src/engine/multiExchangeEngine.js` (~921 lines)  
**Silver Bullet v10.9:** Native Bybit V5 `privatePostV5PositionTradingStop` for atomic SL/TP placement, completely eliminating direction mismatch errors.

#### Dynamic Leverage in Bybit

The engine calls `setLeverage()` with the dynamic leverage calculated by Risk Manager:
```javascript
await bybit.privatePostV5PositionSetLeverage({ symbol, buyLeverage: dynamicLeverage, sellLeverage: dynamicLeverage });
```

### 3.8 Supporting Agents

Includes Correlation Engine, Whale Tracker, Sentiment News, Social Pulse, Liquidity Sniper, Flash Crash Guardian, Dead Man's Switch.

### 3.9 Macro Infrastructure

**Purpose:** Provides macro-level market context (BTC EMA200, Dominance, ATR baselines, regime) required by Scout, Analyst, and Risk Manager for directional filtering.

| PM2 Process | Script | Redis Key |
|---|---|---|
| `EtherAI-Macro-EMA200` | `omni-v10.16-macro-ema200.js` | `macro:btc_ema200`, `macro:regime:btc`, `price:BTCUSDT` |
| `EtherAI-Macro-Dominance` | `omni-v10.16-macro-dominance.js` | `macro:btc_dominance` |
| `EtherAI-ATR-Avg14` | `omni-v10.15-atr-avg14-backfill.js` | `atr:avg14:{symbol}` |
| `EtherAI-ATR-Backfill` | `omni-v10.15-atr-avg14-history.js` | Historical ATR Backfill |

**System is now Omnidirectional:** The system actively compares `price:BTCUSDT` against `macro:btc_ema200` to determine `BULLISH` or `BEARISH` regimes natively, allowing the system to take Longs and Shorts without manual overrides.

### 3.10 Watchdog — Immortal Doctrine Shield (v13.4)

**File:** `backend/src/watchdog/doctrine-enforcer.cjs` (~100 lines)  
**PM2 Process:** `EtherAI-Watchdog` — runs every 30 seconds, never restarts

#### What It Enforces

| Check | Condition | Action |
|---|---|---|
| Max Concurrent LIVE | `max_concurrent_trades:live > 4` | Auto-revert to 4 |
| Max Concurrent PAPER | `max_concurrent_trades:paper > 4` | Auto-revert to 4 |
| Min Leverage Floor | `force_leverage_minimum < 3` | Auto-correct to 3 |
| Oracle Toggle | `oracle:groq:enabled == null` | Initialize to `true` |

#### Heartbeat

- Key: `watchdog:heartbeat` (TTL 60s)
- Updated every 30s
- Monitored by Panopticon for deadman alerts

#### Log Example

```
[WATCHDOG] 🛡️ DOCTRINA VIOLADA: max_concurrent_trades:live=7 > 4 → Auto-revertido
[WATCHDOG] ✅ DOCTRINA OK: trades=3/4, lev_floor=x3, oracle=enabled
```

---

## 4. Human Feedback Loop (v13.3)

### Concept

When the Commander manually closes a position (detected by the Reconciliation Engine as a "ghost trade"), the system retroactively feeds the SelfLearning engine's Q-Table with rewards/penalties.

### Function: `procesarHumanOverride(symbol, direction, realizedPnl, durationMinutes)`

**Redis:** `selflearning:q_table` → `hincrbyfloat` with reward/penalty  
**Toggle:** `redis-cli SET human_feedback:enabled true/false`

### Q-Learning Reward Table

| Scenario | Reward | Rationale |
|---|---|---|
| Commander closes in profit quickly (<15 min) | **+2.0** | Velocity of Money = strong signal |
| Commander closes in profit normally | **+1.5** | Good trade, correct timing |
| Commander aborts (loss) | **-1.5** | Signal probably bad |

### Injection Points (LEY 8)

| File | Line | Context | Type |
|---|---|---|---|
| `agents/executorAgent.js` | ~546 | Internal PAPER reconciliation — order key doesn't exist | PAPER ghost |
| `agents/executorAgent.js` | ~1054 | LIVE reconciliation — position in Redis but not on Bybit | LIVE manual close |
| `engine/executorAgent.js` | ~560 | Reconciliation — order key doesn't exist | Engine ghost |

### Architecture

- Module-level function with standalone Redis connection (`_hfbRedis`)
- Try/catch wraps entire block — NEVER blocks reconciliation due to feedback error
- Tag: `[LEY 8] HUMAN FEEDBACK IS IRREVERSIBLE`

### LEY 8 — HUMAN FEEDBACK IS IRREVERSIBLE (New 2026-05-04)

All manually closed positions detected by the Reconciliation Engine MUST feed back to the SelfLearning engine Q-Table. The injection of `procesarHumanOverride()` in ghost trade purge points CANNOT be removed, commented, or overwritten by future code. Any modification must follow the Self-Update Protocol (FASE 5) and explicitly reference [LEY 8].

---

## 5. Redis Architecture

### 5.1 Pub/Sub Channels

| Channel | Publisher | Purpose |
|---|---|---|
| `SIGNAL_DETECTED` | Scout | Per-symbol hot signals |
| `HOT_TARGETS` | Scout | Batch top-15 signals |
| `ANALYSIS_COMPLETE` | Analyst | Analyst-approved signals |
| `RISK_DECISION` | Risk Manager | Risk-approved signals |
| `POSITION_OPEN` | Executor | Trade execution confirmed |
| `panopticon:stream` | Telemetry API | Full dashboard data (1s) |
| `panopticon:alerts` | Telemetry API | CRITICAL anomalies only |
| `selflearning:q_table` | Risk Manager, Executor | Q-Learning state→reward map |

### 5.2 Key Namespace (Mode-Isolated)

| Key | Type | Purpose |
|---|---|---|
| `{MODE_PREFIX}:open_trades` | SET | Active trade stubs (JSON strings) |
| `{MODE_PREFIX}:order:{tradeId}` | STRING | Full order details |
| `{MODE_PREFIX}:trailing_sl:{tradeId}` | STRING | Persisted trailing SL price |
| `{MODE_PREFIX}:symbol_lock:{symbol}` | STRING | Atomic dedup lock (TTL 24h, LUA script) |
| `selflearning:q_table` | HASH | Q-Learning state→reward (H-INCRBYFLOAT) |
| `oracle:groq:enabled` | STRING | Toggle Groq Oracle (true/false) |
| `human_feedback:enabled` | STRING | Toggle Human Feedback (true/false) |
| `watchdog:heartbeat` | STRING | Watchdog alive signal (TTL 60s) |
| `max_concurrent_trades:live` | STRING | Live max concurrent (default 4) |
| `max_concurrent_trades:paper` | STRING | Paper max concurrent (default 4) |
| `force_leverage_minimum` | STRING | Min leverage floor (default 3) |
| `macro:btc_ema200` | STRING | BTC EMA200 (1h, TTL 3600s) |
| `macro:btc_dominance` | STRING | BTC dominance % (TTL 14400s) |
| `atr:avg14:{symbol}` | STRING | ATR(14) baseline for Kelly |
| `metrics:oracle_veto_count` | STRING | Oracle veto counter |
| `metrics:watchdog_violations` | STRING | Watchdog violation counter |

### 5.3 Mode Separation

All HUD scripts import `get-mode-prefix.js` — no local computation. Sector counts use `Math.max(liveCount, paperCount)` — never sum. All critical paths tagged with `[LEY 1]` comment.

---

## 6. Infrastructure & DevOps

### 6.1 PM2 Ecosystem

**38+ processes** managed by PM2. The ecosystem was successfully migrated to the standardized root directory `/home/ubuntu/EtherAI_AgentTrade_OS/backend`.

**Log Management:** `pm2-logrotate` configured for 7 days retention (`pm2 set pm2-logrotate:retain 7`).

#### Key Processes

| Process | Script | Purpose |
|---|---|---|
| `EtherAI-Scout` | `src/agents/scoutAgent.js` | Signal detection |
| `EtherAI-Analyst` | `src/agents/analystAgent.js` | Signal filtering |
| `EtherAI-RiskManager` | `src/agents/riskManager.js` | Risk approval + Oracle |
| `EtherAI-Executor-PAPER` | `src/engine/executorAgent.js` | Paper trades |
| `EtherAI-Executor-LIVE` | `src/engine/executorAgent.js` | Live trades |
| `EtherAI-Watchdog` | `src/watchdog/doctrine-enforcer.cjs` | Doctrine enforcement |
| `EtherAI-Panopticon` | `telemetry-api.js` | Dashboard API (3099) |
| `EtherAI-Panopticon-Alerts` | `scripts/panopticon-alerts.js` | Telegram alerts |
| `EtherAI-Macro-EMA200` | `scripts/omni-v10.16-macro-ema200.js` | BTC EMA200 |
| `EtherAI-Macro-Dominance` | `scripts/omni-v10.16-macro-dominance.js` | BTC Dominance |

### 6.2 LEY Compliance Automation

- `test-data-bleed.cjs` — 26 regression checks (LEY 1, 4, 5, 6, 7)
- `ley-compliance-lint.cjs` — 7 Immutable Laws verification
- `detect-ghost-trades.cjs` — Redis vs Bybit reconciliation (LEY 7)

Run before every deploy:
```bash
node backend/scripts/ley-compliance-lint.cjs
node backend/scripts/test-data-bleed.cjs
node backend/scripts/detect-ghost-trades.cjs           # PAPER
node backend/scripts/detect-ghost-trades.cjs --live    # LIVE
```

### 6.3 Networking & Proxy

Nginx Reverse Proxy on port 8080. Next.js Frontend on 3000. Backend API + Socket.IO on 3001.

- `/` → Next.js (port 3000) — basic auth required
- `/api/` → Backend (port 3001) — no auth
- `/socket.io/` → Backend (port 3001) — no auth, WebSocket upgrade

### 6.4 v10.18 BULLETPROOF Patch

**Date:** 2026-05-03 | **Status:** Deployed — Type Safety & Null Guard  
Eliminated the `[object Object]` error causing internal communication collapse.

```javascript
function parseSafe(data, fallback = {}) {
  if (typeof data === 'string') {
    try { return JSON.parse(data); }
    catch (e) { return fallback; }
  }
  if (typeof data === 'object' && data !== null) return data;
  return fallback;
}
```

### 6.5 HITO DE MIGRACIÓN Y ESTANDARIZACIÓN (v11.1.0)

**Fecha:** 2026-05-03 | **Status:** DEPLOYED IN PRODUCTION (FRANKFURT)

**Erradicación de Deuda Técnica (CWD):**
Se ejecutó una operación "Hot-Swap" para migrar la totalidad del clúster de producción desde la ruta heredada hacia la ruta oficial homologada (`/home/ubuntu/EtherAI_AgentTrade_OS/backend`).

- **Método:** Migración vía rsync preservando compilados nativos en `node_modules` para evitar caídas de dependencias C++.
- **PM2 Ecosystem:** Todas las 38 instancias apuntan ahora al nuevo CWD. Tiempo de downtime: ~45 segundos.

**Políticas de Seguridad y Retención (DevOps):**
1. **Log Rotation:** Retención estricta de 7 días.
2. **Cold Backups Automatizados:** Daemon `backup-repo.sh` programado en crontab a las 00:00 UTC para volcado BGSAVE de Redis.

---

## 7. Version Status

| Component | Version | Status |
|---|---|---|
| EtherAI AgentTrade OS | **v13.4** | Production Ready — OMEGA + HUMAN FEEDBACK + WATCHDOG |
| Macro Infrastructure | v11.1.0 | Deployed — EMA200, Dominance, Regime Auto-Detect |
| Dynamic Leverage Engine | v13.0 | Deployed — x3-x10 floor by position/capital ratio |
| Groq Oracle (Sentido Araña) | v13.0 | Deployed — llama3-70b JIT after 68% gate |
| Human Feedback Loop | v13.3 | Deployed — Q-Table +2.0/+1.5/-1.5 rewards |
| Immortal Watchdog | v13.4 | Deployed — 30s interval, enforces 4 trades/x3 lev |
| Fractional Kelly | v1.0 | Deployed — balance × 0.08/ATR_factor × 0.5 |
| Correlation Tsunami | v1.0 | Deployed — mean corr > 0.65 blocks all signals |
| Profit Lock | v1.0 | Deployed — +1.5% levered → BE+0.8% |
| Time-Decay Paranoico | v1.0 | Deployed — dynamic 18/15/30 min / 0.8×ATR |
| Data Bleed Fix | v10.13 | Deployed — Math.max sector counts |
| Silver Bullet SL/TP | v10.9 | Deployed — Native Bybit V5 Trading Stop |
| TITANIUM MUTEX | v10.11 | Deployed — Redis INCR atomic counter |
| LEY Compliance Automation | v1.0 | Deployed — 3 scripts + pre-commit hook |

**Compliance Status:** ALL 7 LEY COMPLIANT — 0 violations, 0 warnings  
**Data Bleed Status:** 26/26 checks passed  
**LEY 8 Status:** HUMAN FEEDBACK IS IRREVERSIBLE — 3 injection points active

---

*EtherAI AgentTrade OS v13.4 — Production Ready — 2026-05-04*
