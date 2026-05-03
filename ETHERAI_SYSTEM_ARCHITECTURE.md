# ETHERAI SYSTEM ARCHITECTURE — Full Engineering Blueprint

**Version:** v11.1.0 Production Ready  
**Date:** 2026-05-03  
**Classification:** Internal — Quant Systems Engineering  

---

## Table of Contents

1. [Executive Summary](#1-executive-summary)
2. [Data Flow: Signal Lifecycle](#2-data-flow-signal-lifecycle)
3. [Module Breakdown](#3-module-breakdown)
    - [3.1 Scout Agent](#31-scout-agent)
    - [3.2 Oracle Eye & ML](#32-oracle-eye--ml)
    - [3.3 Analyst Agent](#33-analyst-agent)
    - [3.4 Risk Manager](#34-risk-manager)
    - [3.5 Executor Agent](#35-executor-agent)
    - [3.6 Multi-Exchange Engine](#36-multi-exchange-engine)
    - [3.7 Supporting Agents](#37-supporting-agents)
    - [3.8 Macro Infrastructure (v11.1.0)](#38-macro-infrastructure-v1110)
4. [Redis Architecture](#4-redis-architecture)
    - [4.1 Pub/Sub Channels](#41-pubsub-channels)
    - [4.2 Key Namespace](#42-key-namespace)
    - [4.3 Mode Separation](#43-mode-separation)
5. [Infrastructure & DevOps](#5-infrastructure--devops)
    - [5.1 PM2 Ecosystem](#51-pm2-ecosystem)
    - [5.2 LEY Compliance Automation](#52-ley-compliance-automation)
    - [5.3 Networking & Proxy](#53-networking--proxy)
    - [5.4 v10.18 BULLETPROOF Patch](#54-v1018-bulletproof-patch)
    - [5.5 Hito de Migración y Estandarización (v11.1.0)](#55-hito-de-migración-y-estandarización-v1110)
6. [Version Status](#6-version-status)

---

## 1. Executive Summary

EtherAI AgentTrade OS v11.1.0 is a high-frequency trading system powered by AI, designed to operate on Bybit using Smart Money Concepts (SMC) and Machine Learning. The system runs 34 PM2 processes on a Debian Linux server, executing a deterministic pipeline: **Scout detects signals → Analyst filters → Risk Manager approves → Executor places orders via Bybit V5 API**.

The architecture prioritizes **mode separation** (PAPER/LIVE), **data bleed prevention** (Math.max sector counts, MODE_PREFIX isolation), and **compliance automation** (3 lint/test scripts + pre-commit hook). Every critical code path is tagged with `[LEY X]` comments referencing the Immutable Laws documented in `ETHERAI_CODEX.md`.

**Current State:** Stable and Omnidirectional. Dual-mode margin shielding, automated LEY compliance, active ghost trade detection, Silver Bullet v10.9 atomic SL/TP, and v11.1.0 Macro Infrastructure are all operational.

**Core Doctrine:**
| Parameter | PAPER | LIVE |
|---|---|---|
| Position Size | Kelly dinámico | Kelly dinámico |
| Max Concurrent Trades | 8 | 8 |
| Max Leverage | 10x/6x/3x dinámico | 10x/6x/3x dinámico |
| Stop Loss | 1.5% (ATR dinámico) | 1.5% (ATR dinámico) |
| Take Profit | 3.5% (ATR dinámico) | 3.5% (ATR dinámico) |
| **Confidence Threshold** | **68%** | **68%** |
| Kelly Fraction | 0.5 | 0.5 |
| Sector Max Concurrent | 2 | 2 |
| Titanium Leash | 8 trades | 8 trades |
| Profit Lock | +2.5% levered → BE+0.8% | +2.5% levered → BE+0.8% |
| Time-Decay Paranoico | 25min / 0.8×ATR | 25min / 0.8×ATR |
| Correlation Tsunami | mean corr > 0.65 | mean corr > 0.65 |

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
│  • Gate 2a: Sector Max — Math.max(live, paper) >= 3         │
│  • Gate 2b: Anti-Correlation — max 2 peers with Pearson>0.75│
│  • Gate 2c: Anti-Duplicate — no same symbol in either mode   │
│  • Regime detection, correlation analysis, confidence score  │
│  • Publishes ANALYSIS_COMPLETE for approved signals           │
└─────────────┬────────────────────────────────────────────────┘
               │ Redis PUBLISH ANALYSIS_COMPLETE
               ▼
┌──────────────────────────────────────────────────────────────┐
│  RISK MANAGER (riskManager.js / engine/riskManager.js)       │
│  • Stage 1: Titanium Leash (hard 8-trade cap) [engine]      │
│  • Stage 2: Ghost Signal Filter                             │
│  • Stage 3: Bybit Blacklist (Layer 2)                        │
│  • Stage 4: ATR Gate (>0.1% of price)                        │
│  • Stage 5: Emergency Volatility Pause (5 min)              │
│  • Stage 6: Neural Consensus Engine (6 agents, weighted)     │
│  • Stage 7: Volatility Shield (4%→0.5x, 7%→pause)           │
│  • Stage 8: SWARM (positions, cooldown, direction, vault)     │
│  • Stage 9: Dual-Mode Margin Shield (80% threshold)          │
│  • Publishes RISK_DECISION for approved signals               │
└─────────────┬────────────────────────────────────────────────┘
               │ Redis PUBLISH RISK_DECISION
               ▼
┌──────────────────────────────────────────────────────────────┐
│  EXECUTOR (executorAgent.js / engine/executorAgent.js)       │
│  • claimSymbol() LUA atomic dedup                             │
│  • TITANIUM MUTEX: Redis INCR in_flight_counter (10s TTL)   │
│  • Position sizing: Titanium doctrine (adaptive risk curve)  │
│  • Slippage simulation (PAPER/LIVE_SIMULATED)               │
│  • Berserker mode: 3 limit orders in Order Block zones      │
│  • Normal: Market entry → Trading Stop SL+TP atomic          │
│  • NULL-SHIELD validation on result                          │
│  • OMNI-EXIT V3.0: ATR Trailing Shield → SMC Front-Run →   │
│    Oracle Veto → Cronos Decay → DEFCON 1 (flash crash)      │
│  • Position State Machine: INITIAL→BREAKEVEN→TRAILING→CLOSED│
│  • Reconciliation: 60s (LIVE) / 5min (internal)             │
└─────────────┬────────────────────────────────────────────────┘
               │ multiExchangeEngine.executeOrder()
               ▼
┌──────────────────────────────────────────────────────────────┐
│  MULTI-EXCHANGE ENGINE (multiExchangeEngine.js)              │
│  • Blacklist Shield (Layer 3) — PEPE, SHIB, 1000-prefix     │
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
| 2a | Sector Max | `Math.max(liveCount, paperCount) >= 3` per sector | +5 min cooldown |
| 2b | Anti-Correlation | `>= 2` peers with Pearson > 0.75 open | Counter increment |
| 2c | Anti-Duplicate | Symbol already open in ANY mode | Discard |

### 3.4 Risk Manager

**Files:** `backend/src/agents/riskManager.js` (~2,550 lines), etc.  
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

### 3.5 Executor Agent

**Files:** `backend/src/agents/executorAgent.js` (~1,357 lines)  
**PM2 Processes:** `EtherAI-Executor-PAPER` (500MB cap), `EtherAI-Executor-LIVE` (200MB cap)  

#### Trade Execution Flow

`RISK_DECISION` received → `claimSymbol()` LUA atomic lock → TITANIUM MUTEX → Concurrency check → SL validation → calculate position size (Titanium doctrine) → Slippage simulation → executeWithRetry() → NULL-SHIELD validation → Publish `POSITION_OPEN`.

### 3.6 Multi-Exchange Engine

**File:** `backend/src/engine/multiExchangeEngine.js` (~921 lines)  
**Silver Bullet v10.9:** Native Bybit V5 `privatePostV5PositionTradingStop` for atomic SL/TP placement, completely eliminating direction mismatch errors.

### 3.7 Supporting Agents

Includes Correlation Engine, Whale Tracker, Sentiment News, Social Pulse, Liquidity Sniper, Flash Crash Guardian, Dead Man's Switch.

### 3.8 Macro Infrastructure (v11.1.0)

**Purpose:** Provides macro-level market context (BTC EMA200, Dominance, ATR baselines, regime) required by Scout, Analyst, and Risk Manager for directional filtering.

| PM2 Process | Script | Redis Key |
|---|---|---|
| `EtherAI-Macro-EMA200` | `omni-v10.16-macro-ema200.js` | `macro:btc_ema200`, `macro:regime:btc`, `price:BTCUSDT` |
| `EtherAI-Macro-Dominance` | `omni-v10.16-macro-dominance.js` | `macro:btc_dominance` |
| `EtherAI-ATR-Avg14` | `omni-v10.15-atr-avg14-backfill.js` | `atr:avg14:{symbol}` |
| `EtherAI-ATR-Backfill` | `omni-v10.15-atr-avg14-history.js` | Historical ATR Backfill |

**System is now Omnidirectional:** The system actively compares `price:BTCUSDT` against `macro:btc_ema200` to determine `BULLISH` or `BEARISH` regimes natively, allowing the system to take Longs and Shorts without manual overrides.

---

## 4. Redis Architecture

### 4.1 Key Namespace (Mode-Isolated)

| Key | Type | Purpose |
|---|---|---|
| `{MODE_PREFIX}:open_trades` | SET | Active trade stubs (JSON strings) |
| `{MODE_PREFIX}:order:{tradeId}` | STRING | Full order details |
| `{MODE_PREFIX}:trailing_sl:{tradeId}` | STRING | Persisted trailing SL price |
| `{MODE_PREFIX}:symbol_lock:{symbol}` | STRING | Atomic dedup lock (TTL 24h, LUA script) |

### 4.2 Mode Separation

All HUD scripts import `get-mode-prefix.js` — no local computation. Sector counts use `Math.max(liveCount, paperCount)` — never sum.

---

## 5. Infrastructure & DevOps

### 5.1 PM2 Ecosystem

34 processes managed by PM2. The ecosystem was successfully migrated to the standardized root directory `/home/ubuntu/EtherAI_AgentTrade_OS/backend`.

**Log Management:** `pm2-logrotate` configured for 7 days retention (`pm2 set pm2-logrotate:retain 7`).

### 5.2 LEY Compliance Automation

- `test-data-bleed.cjs`
- `ley-compliance-lint.cjs`
- `detect-ghost-trades.cjs`

### 5.3 Networking & Proxy

Nginx Reverse Proxy on port 8080. Next.js Frontend on 3000. Backend API + Socket.IO on 3001.

### 5.4 v10.18 BULLETPROOF Patch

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

### 5.5 HITO DE MIGRACIÓN Y ESTANDARIZACIÓN (v11.1.0)

**Fecha:** 2026-05-03 | **Status:** DEPLOYED IN PRODUCTION (FRANKFURT)

**Erradicación de Deuda Técnica (CWD):**
Se ejecutó una operación "Hot-Swap" para migrar la totalidad del clúster de producción desde la ruta heredada hacia la ruta oficial homologada (`/home/ubuntu/EtherAI_AgentTrade_OS/backend`).

- **Método:** Migración vía rsync preservando compilados nativos en `node_modules` para evitar caídas de dependencias C++.
- **PM2 Ecosystem:** Todas las 34 instancias apuntan ahora al nuevo CWD. Tiempo de downtime: ~45 segundos.

**Políticas de Seguridad y Retención (DevOps):**
1. **Log Rotation:** Retención estricta de 7 días.
2. **Cold Backups Automatizados:** Daemon `backup-repo.sh` programado en crontab a las 00:00 UTC para volcado BGSAVE de Redis.

---

## 6. Version Status

| Component | Version | Status |
|---|---|---|
| EtherAI AgentTrade OS | **v11.1.0** | Production Ready — DOCTRINA OMNIDIRECCIONAL ACTIVA |
| Macro Infrastructure | v11.1.0 | Deployed — EMA200, Dominance, Regime Auto-Detect |
| Dynamic Leverage Engine | v1.0 | Deployed — 10x/6x/3x by ATR ratio |
| Fractional Kelly | v1.0 | Deployed — balance × 0.08/ATR_factor × 0.5 |
| Correlation Tsunami | v1.0 | Deployed — mean corr > 0.65 blocks all signals |
| Profit Lock | v1.0 | Deployed — +2.5% levered → BE+0.8% |
| Time-Decay Paranoico | v1.0 | Deployed — 25min / 0.8×ATR |
| Data Bleed Fix | v10.13 | Deployed — Math.max sector counts |
| Silver Bullet SL/TP | v10.9 | Deployed — Native Bybit V5 Trading Stop |
| TITANIUM MUTEX | v10.11 | Deployed — Redis INCR atomic counter |
| LEY Compliance Automation | v1.0 | Deployed — 3 scripts + pre-commit hook |

**Compliance Status:** ALL 7 LEY COMPLIANT — 0 violations, 0 warnings  
**Data Bleed Status:** 26/26 checks passed

---

*EtherAI AgentTrade OS v11.1.0 — Production Ready — 2026-05-03*
