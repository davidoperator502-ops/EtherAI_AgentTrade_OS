# ETHERAI SYSTEM ARCHITECTURE — Full Engineering Blueprint

**Version:** v10.18 Production Ready  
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
    - [3.8 Macro Infrastructure (v10.18)](#38-macro-infrastructure-v1018)
4. [Redis Architecture](#4-redis-architecture)
    - [4.1 Pub/Sub Channels](#41-pubsub-channels)
    - [4.2 Key Namespace](#42-key-namespace)
    - [4.3 Mode Separation](#43-mode-separation)
5. [Infrastructure & DevOps](#5-infrastructure--devops)
    - [5.1 PM2 Ecosystem](#51-pm2-ecosystem)
    - [5.2 LEY Compliance Automation](#52-ley-compliance-automation)
    - [5.3 Networking & Proxy](#53-networking--proxy)
    - [5.4 v10.18 BULLETPROOF Patch](#54-v1018-bulletproof-patch)
6. [Version Status](#6-version-status)

---

## 1. Executive Summary

EtherAI AgentTrade OS v10.13 is a high-frequency trading system powered by AI, designed to operate on Bybit using Smart Money Concepts (SMC) and Machine Learning. The system runs 34 PM2 processes on a Debian Linux server, executing a deterministic pipeline: **Scout detects signals → Analyst filters → Risk Manager approves → Executor places orders via Bybit V5 API**.

The architecture prioritizes **mode separation** (PAPER/LIVE), **data bleed prevention** (Math.max sector counts, MODE_PREFIX isolation), and **compliance automation** (3 lint/test scripts + pre-commit hook). Every critical code path is tagged with `[LEY X]` comments referencing the Immutable Laws documented in `ETHERAI_CODEX.md`.

**Current State:** Stable. Dual-mode margin shielding, automated LEY compliance, active ghost trade detection, and Silver Bullet v10.9 atomic SL/TP are all operational.

**Core Doctrine:**
| Parameter | PAPER | LIVE |
|---|---|---|
| Position Size | Kelly dinámico | Kelly dinámico |
| Max Concurrent Trades | 8 | 8 |
| Max Leverage | 10x/6x/3x dinámico | 10x/6x/3x dinámico |
| Stop Loss | 1.5% (ATR dinámico) | 1.5% (ATR dinámico) |
| Take Profit | 3.5% (ATR dinámico) | 3.5% (ATR dinámico) |
| Confidence Threshold | 73% | 73% |
| Kelly Fraction | 0.5 | 0.5 |
| Sector Max Concurrent | 2 | 2 |
| Titanium Leash | 8 trades | 8 trades |
| Profit Lock | +2.5% levered → BE+0.8% | +2.5% levered → BE+0.8% |
| Time-Decay Paranoico | 12min / 0.4×ATR | 12min / 0.4×ATR |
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

#### Phalanx System

The top 15 targets by hot score form the **phalanx**. For each target:
- Direction: `hotScore > 60 → buy`, else `sell`
- TP: `price * (1 ± 0.03 * riskFactor)` where `riskFactor = hotScore / 100`
- SL: `price * (1 ∓ 0.015 * riskFactor)`
- ATR fetched from `atr:{symbol}` and `atr:ranked` sorted set

#### Key Metrics Written to Redis

| Key | Type | TTL | Purpose |
|---|---|---|---|
| `current_price:{symbol}` | STRING | Persistent | Last known price |
| `signal_entry/target/sl/dir:{symbol}` | STRING | Persistent | Signal components |
| `hotscore:{symbol}` | STRING | Persistent | Computed hot score |
| `atr:{symbol}` | STRING | 600s/3600s | ATR(14) value |
| `atr:ranked` | SORTED SET | 3600s | Ranked ATR scores |
| `heartbeat:oracle-daemon` | STRING | 60s | Scout heartbeat |

#### Fallback Resilience

1. Primary: Binance WebSocket (real-time)
2. Secondary: 4-shard depth WebSocket streams
3. Tertiary: REST API polling with batching (20 symbols per batch, 2s inter-batch delay)
4. Activation: After `WS_FAILURE_THRESHOLD` (10) consecutive WS failures

---

### 3.2 Oracle Eye & ML

**Oracle Daemon:** `backend/scripts/oracle-daemon.cjs` (~250 lines)  
**Regime Detector:** `backend/src/core/regimeDetector.js` (~96 lines)  
**Cognitive Adapter:** `backend/src/utils/cognitiveAdapter.js` (~167 lines)  
**PM2 Process:** `EtherAI-OracleDaemon` — polls every 5 min

#### Dual Regime System

The system has **two independent regime detection engines**:

1. **Oracle Eye (Python ML):** Runs as a FastAPI service on port 8001. Produces continuous regime labels via a neural network. The daemon polls `/regime/{symbol}` every 5 minutes and writes to Redis `oracle:features:{symbol}` (TTL 900s).

2. **RegimeDetector (JS):** Lightweight synchronous EMA200+ATR+ADX classification. Called inline by the Analyst and Risk Manager. Requires 200+ daily candles. Returns: `{ allowed, regime, sizeMultiplier, directionFilter }`.

   | Regime | `allowed` | `sizeMultiplier` | `directionFilter` |
   |---|---|---|---|
   | LATERAL | true (override) | 0.5 | none |
   | BULL + TRENDING | true | volatilityFactor | LONG_ONLY |
   | BEAR + TRENDING | true | volatilityFactor | SHORT_ONLY |
   | INSUFFICIENT_DATA | false | — | — |

#### Cognitive Adapter Bridge

Reads `cognitive:regime:{symbol}` (set externally based on Oracle Eye output) and adjusts thresholds:

| Key | Default | Adjusts What |
|---|---|---|
| `cognitive:hot_threshold` | 45 | Scout hot score cutoff |
| `cognitive:rsi_trigger` | 30 | RSI trigger level |
| `cognitive:atr_multiplier_sl` | 1.5 | ATR SL multiplier |
| `cognitive:atr_multiplier_tp` | 3.0 | ATR TP multiplier |
| `cognitive:max_positions` | 10 | Max concurrent positions |

All values cached for 5 seconds to avoid Redis over-querying.

---

### 3.3 Analyst Agent

**File:** `backend/src/agents/analystAgent.js` (~796 lines)  
**PM2 Process:** `EtherAI-Analyst` — restart every 4h, 512MB cap  
**Redis Channels Subscribed:** `SIGNAL_DETECTED`  
**Redis Channels Published:** `ANALYSIS_COMPLETE`

#### 7-Gate Barrier System

| Gate | Name | Check | Rejection |
|---|---|---|---|
| 0 | USDT filter | Non-USDT pairs | Discard |
| 0b | Integrity | Empty/undefined symbol | Discard |
| 0c | Bybit Blacklist | PEPE, SHIB, 1000PEPE, etc. (8 symbols) | Discard |
| 0d | Sector cooldown | Rejected in sector in last 5 min | Cooldown 300s TTL |
| 0e | ATR cooldown | Rejected by ATR in last 5 min | Cooldown 300s TTL |
| 1 | Volatility Barrier | Must be in top 50% ATR ranked | +5 min cooldown |
| 2a | Sector Max | `Math.max(liveCount, paperCount) >= 3` per sector | +5 min cooldown |
| 2b | Anti-Correlation | `>= 2` peers with Pearson > 0.75 open | Counter increment |
| 2c | Anti-Duplicate | Symbol already open in ANY mode | Discard |

#### Sector Map (57 symbols in 9 sectors, seeded by `omni-v7-redis-init.js`)

| Sector | Symbols (partial) |
|---|---|
| `L1_Mayor` | BTC, ETH, SOL, AVAX, ADA, DOT, ATOM, NEAR, APT, SUI |
| `Exchange_Token` | BNB |
| `L2_Rollups` | ARB, OP, POL, STRK, IMX |
| `Memecoins` | DOGE, SHIB, PEPE, WIF, BONK |
| `IA_DePIN_Compute` | RENDER, INJ, FET, AKT, TAO, WLD, AR |
| `DeFi` | LINK, UNI, AAVE, CRV, SNX, DYDX, JUP, PENDLE |
| `Remesa_Payment` | XRP, XLM |
| `Gaming_Metaverso` | GALA, SAND, AXS, MANA, ENJ |
| `Storage` | FIL, STORJ |

#### Data Bleed Prevention ([LEY 1])

The Analyst reads both mode sets via `Promise.all()` and uses `Math.max()` for sector counts instead of summing:

```javascript
const [liveTrades, paperTrades] = await Promise.all([
  this.redis.smembers('executor:live:open_trades'),
  this.redis.smembers('executor:paper:open_trades')
]);
// Per-sector count using Math.max(live, paper) — NOT sum
sectorCount.set(sec, Math.max(count, paperC));
```

This prevents PAPER mode (8 trades) from blocking LIVE mode (8 trades) in the same sector.

---

### 3.4 Risk Manager

**Files:** `backend/src/agents/riskManager.js` (~2,550 lines), `backend/src/engine/riskManager.js` (~2,696 lines), `backend/src/services/riskManager.js` (~2,400 lines)  
**PM2 Process:** `EtherAI-RiskManager` — restart every 4h, 256MB cap  
**Redis Channel Subscribed:** `ANALYSIS_COMPLETE`  
**Redis Channel Published:** `RISK_DECISION`

#### 9-Stage Approval Pipeline

```
Signal → Titanium Leash (8) → Ghost Filter → Blacklist → ATR Gate
  → Volatility Pause → Neural Consensus → Volatility Shield
  → SWARM Checks → Margin Shield → APPROVED (RISK_DECISION)
```

#### Neural Consensus Engine Weights

| Agent | Weight | Source |
|---|---|---|
| Oracle Eye | 0.20 | `oracle:features:{symbol}` |
| WFA | 0.25 | `wfa:latest:{symbol}` |
| OrderFlow | 0.15 | `toxicity:score:{symbol}` |
| Sentiment | 0.10 | `macro:sentiment` |
| Whale | 0.10 | `whale:alert:{symbol}` |
| Analyst (hotScore) | 0.20 | signal.hotScore |

Veto gates: Confidence ≥ 73%, Regime must be in allowed set, at least 1 SMC signal, no regime conflict (e.g., LONG in CRASH).

#### SWARM Control Config

| Check | Function | Block Condition |
|---|---|---|
| Max Positions | `checkSwarmMaxPositions()` | ≥ `MAX_CONCURRENT_TRADES` (8/8) |
| Cooldown | `checkSwarmCooldown()` | < 30 min since last close on symbol |
| Correlation | `checkSwarmCorrelation()` | SHORT_BIAS enforced, max 2 same-direction |
| Vault | `checkSwarmVault()` | PnL ≥ +4% or ≤ -5% daily |

#### Titanium Doctrine V3.0

| Mechanism | Detail |
|---|---|
| Adaptive Risk Curve | `risk% = BASE_RISK - (drawdown * 100 * RISK_REDUCTION)`, floor 2% |
| Capital Lock | One-way ratchet: locks every $20 above initial capital |
| Prop Firm Shield | Daily drawdown > 5% → disable live; Max > 10% → permanent disable |
| StairLock (Berserker) | Core capital up in $10 steps, never decreases |

#### APEX V5.0 Exit System

| Layer | Mechanism | Trigger |
|---|---|---|
| ATR Trailing Shield | `alpha_t = max(0.5, alpha_base - intervals*0.05)` | Time-decay 15 min |
| SMC Front-Run TP | `tp = smcLevel ± (ATR * 0.05)` | Exit before liquidity wall |
| Oracle Veto | Opposing regime + PnL > friction fees | Regime reversal |
| Cronos Decay | Force breakeven 20-30 min, force close 45-60 min | Time limit |
| DEFCON 1 | Portfolio drop ≥ 9% | Close worst PnL first |

---

### 3.5 Executor Agent

**Files:** `backend/src/agents/executorAgent.js` (~1,357 lines), `backend/src/engine/executorAgent.js` (~1,398 lines)  
**PM2 Processes:** `EtherAI-Executor-PAPER` (500MB cap), `EtherAI-Executor-LIVE` (200MB cap)  
**Redis Channel Subscribed:** `RISK_DECISION`  
**Redis Channels Published:** `POSITION_OPEN`, `POSITION_CLOSED`, `TRADE_COMPLETE`

#### Twin Executor Architecture

Both executors run the same `executorAgent.js` script, differentiated solely by environment variables:

| Env Var | PAPER | LIVE |
|---|---|---|
| `EXECUTOR_MODE` | PAPER | LIVE |
| `REDIS_PREFIX` | executor:paper | executor:live |
| `LIVE_TRADING` | false | true |
| `LIVE_TRADING_ENABLED` | false | true |
| `LIVE_SHADOW_MODE` | — | false |
| `node_args` | — | `--env-file=.env.local` |

#### Trade Execution Flow

```
RISK_DECISION received
  → Parse symbol (regex fast-path)
  → claimSymbol() LUA atomic lock (24h TTL)
  → TITANIUM MUTEX: Redis INCR in_flight_counter (10s TTL)
  → Concurrency check: openCount + inFlight >= MAX → BLOCK
  → SL validation (2% fallback if missing)
  → syncTitaniumState() (refresh balance from Redis/Bybit)
  → calculateTitaniumPositionSize()
  → checkSwarmMarginExposure() (cumulative < 80%)
  → calculateSlippagePrice() (ATR * 0.02 for PAPER, none for LIVE)
  → Berserker mode check (institutional flow)
  → executeWithRetry() → multiExchangeEngine.executeOrder()
     → PAPER: Mock order
     → LIVE: createMarketOrder() + Trading Stop (3 retries, rollback on fail)
  → NULL-SHIELD validation
  → Redis write: order key + open_trades SET + symbol lock
  → Publish: POSITION_OPEN
```

#### OMNI-EXIT V3.0 Processing (every 30s)

```
Phase A: Parse all trades from SET, collect symbol/order/trailing SL keys
Phase B: Single MGET batch fetch (4 market keys per symbol + N order keys + N trailing SL keys)
Phase C: Iterate trades with ZERO additional Redis calls:
  → ATR Trailing Shield (regime-aware alpha with time-decay)
  → SMC Front-Run TP (exit before liquidity wall)
  → Oracle Veto (opposing regime + PnL > fees)
  → Original TP/SL
  → Timeout (24h stale trade threshold)
  → Batch-persist trailing SL updates via Redis pipeline
```

#### Reconciliation & Ghost Trade Handling

| Mode | Interval | Method |
|---|---|---|
| LIVE | 60s | `fetchOpenPositions()` from Bybit, cross-reference Redis |
| PAPER/INTERNAL | 5 min | Batch `MGET` of order keys, null = ghost |

Ghost fix (v10.3): Scan all SET members, parse JSON, match by `tradeId` exact, remove matching string. Delete `order:{tradeId}`, `trailing_sl:{tradeId}`, `symbol_lock:{symbol}`.

---

### 3.6 Multi-Exchange Engine

**File:** `backend/src/engine/multiExchangeEngine.js` (~921 lines)  
**Purpose:** Physical connection to exchanges (Bybit V5 API)

#### Blacklist Shield ([LEY 4] Layer 3)

```javascript
const BLACKLIST = [
  'ZECUSDT', 'PIXELUSDT', 'NEOUSDT', 'IOTAUSDT',
  'PEPEUSDT', '1000PEPEUSDT', 'SHIBUSDT', '1000SHIBUSDT',
  // ... plus /USDT variants
];
```

3-layer blacklist: Analyst → Risk Manager → Execution Engine. All variants (with and without `/`) are blocked.

#### Silver Bullet v10.9 — Native Trading Stop

The system uses Bybit V5's `privatePostV5PositionTradingStop` for SL/TP placement, eliminating:
- Conditional order limit (10 per position)
- Error 110093 (direction mismatch)
- Separate SL/TP submission risk

**Flow:** Market entry → verify position exists → `TradingStop({ symbol, stopLoss, tpslMode: 'Full', slOrderType: 'Market', positionIdx: 0 })` with 3 retries → Emergency Rollback (close position) on 3rd failure.

#### Execution Modes

| Mode | Behavior |
|---|---|
| PAPER | Mock order, simulated fees (0.1% Binance round-trip) |
| LIVE_SIMULATED | Simulated order with fee calculation (0.055% Bybit) |
| PROP_FIRM | Route to MT5 |
| LIVE | Bybit V5 API |

---

### 3.7 Supporting Agents

| Agent | File | Purpose |
|---|---|---|
| Correlation Engine | `correlationEngine.js` | O(n²/2) Pearson matrix, peer lists (TTL 120s) |
| Whale Tracker | `whaleTracker.js` | On-chain whale alerts |
| Sentiment News | `sentimentNews.js` | News sentiment scoring |
| Social Pulse | `socialPulse.js` | Social media momentum |
| Liquidity Sniper | `liquiditySniper.js` | Liquidity pool detection |
| Flash Crash Guardian | `flashCrashGuardian.js` | DEFCON 1 trigger |
| Dead Man's Switch | `deadMansSwitch.js` | Heartbeat monitor (30s check, 120s threshold) |
| Oracle Daemon | `oracle-daemon.cjs` | Python ML bridge (polls :8001 every 5 min) |

---

### 3.8 Macro Infrastructure (v10.18)

**Purpose:** Provides macro-level market context (BTC EMA200, ATR baselines, regime) required by Scout, Analyst, and Risk Manager for directional filtering and position sizing.

#### EtherAI-Macro-EMA200

| Attribute | Value |
|---|---|
| **PM2 Process** | `EtherAI-Macro-EMA200` |
| **Script** | `scripts/omni-v10.16-macro-ema200.js` |
| **Redis Key** | `macro:btc_ema200` (STRING, TTL 3600s) |
| **Frequency** | ~1 hour (cron via PM2) |
| **Data Source** | Binance Futures WebSocket + 250 1h candles |

**Logic:**
```javascript
// Calculates EMA(200) on BTCUSDT 1h candles
const ema200 = calculateEMA(candles, 200);
await redis.set('macro:btc_ema200', ema200, 'EX', 3600);
```

**Consumers:**
- `scoutAgent.js:publishHotTargets()` — reads `macro:btc_ema200` for Macro Trend Filter
- `analystAgent.js:macroTrendGate()` — reads `macro:btc_ema200` for LONG block validation
- `telemetry-api.js` — includes in `omegaAlpha` payload for Panopticon

#### EtherAI-ATR-Avg14

| Attribute | Value |
|---|---|
| **PM2 Process** | `EtherAI-ATR-Avg14` |
| **Script** | `scripts/omni-v10.15-atr-avg14-backfill.js` |
| **Redis Key** | `atr:avg14:{symbol}` (STRING, persistent) |
| **Frequency** | Every 30 min (cron via PM2) |
| **Data Source** | Bybit V5 API (ATR(14) on 1h timeframe) |

**Purpose:** Baseline ATR for Fractional Kelly position sizing and Leverage Regime Engine.

#### EtherAI-ATR-Backfill

| Attribute | Value |
|---|---|
| **PM2 Process** | `EtherAI-ATR-Backfill` |
| **Script** | `scripts/omni-v10.15-atr-avg14-history.js` |
| **Purpose** | Backfill 7 days of daily ATR for 20 symbols |
| **Frequency** | Every 30 min (cron via PM2) |

#### Verified State (2026-05-03)

```
✅ macro:btc_ema200 = 77665.37        (BTC ~$77.6k)
✅ atr:avg14:BTCUSDT = 205.00068786
✅ atr:avg14:ETHUSDT = 9.05566426
❌ macro:regime:btc = null              (no generator process)
❌ macro:btc_dominance = null           (no generator process)
❌ price:BTCUSDT = null                 (no generator process)
```

#### Known Issue: PM2 cwd Path

`ecosystem.config.cjs` has `cwd: '/home/ubuntu/home/opc/etherai/backend'` (duplicated path). The old path exists and is active. The new repo (`/home/ubuntu/EtherAI_AgentTrade_OS/backend`) is incomplete. **DO NOT change `cwd` until full repo migration** to avoid downtime.

---

## 4. Redis Architecture

### 4.1 Pub/Sub Channels

| Channel | Publisher | Subscribers | Payload |
|---|---|---|---|
| `SIGNAL_DETECTED` | Scout | Analyst | Per-target signal JSON |
| `ANALYSIS_COMPLETE` | Analyst | Risk Manager | Confirmed signal + barriers |
| `RISK_DECISION` | Risk Manager | Executor | Approved signal with SL/TP |
| `EXECUTE_CLOSE` | Risk Manager | Executor, server | Close position command |
| `HOT_TARGETS` | Scout | server → Frontend | Top-15 phalanx batch |
| `HOT_TARGETS_TRADFI` | Scout | server → Frontend | TradFi targets (dashboard only) |
| `POSITION_OPEN` | Executor | server → Frontend | New position opened |
| `POSITION_CLOSED` | Executor | server → Frontend | Position closed |
| `TRADE_COMPLETE` | Executor | Neural Bridge | Trade lifecycle event |
| `WAR_ROOM_CONFIG` | Dashboard | Scout | Override rsiTrigger, minVolume |
| `HUNT_STATUS_CHANGED` | Dashboard | Scout | Arm/disarm scanning |
| `KILL_SWITCH` | Emergency | Executor | Emergency stop |
| `SYSTEM_HEARTBEAT` | All agents | server, Panopticon | Agent health metrics |
| `SCOUT_TELEMETRY` | Scout | server → Frontend | Scan status |
| `OPERATOR_TELEMETRY` | Operator | server → Frontend | Operator status |
| `MARKET_PULSE` | Risk Manager | server → Frontend | Regime updates |
| `CORRELATION_ALERT` | Correlation Engine | server | TradFi divergence alerts |
| `panopticon:stream` | telemetry-api | server → Socket.IO | Full dashboard payload (1s) |
| `panopticon:alerts` | telemetry-api | panopticon-alerts | CRITICAL anomalies only |

### 4.2 Key Namespace

#### Mode-Isolated Keys (prefixed by MODE_PREFIX)

| Key | Type | Purpose |
|---|---|---|
| `{MODE_PREFIX}:open_trades` | SET | Active trade stubs (JSON strings) |
| `{MODE_PREFIX}:order:{tradeId}` | STRING | Full order details (entry, SL, TP, size, mode) |
| `{MODE_PREFIX}:trailing_sl:{tradeId}` | STRING | Persisted trailing SL price (TTL 24h) |
| `{MODE_PREFIX}:symbol_lock:{symbol}` | STRING | Atomic dedup lock (TTL 24h, LUA script) |
| `{MODE_PREFIX}:in_flight_counter` | STRING | Atomic INCR ticket (TTL 10s) |
| `{MODE_PREFIX}:resolved_trades` | SET | Closed trade records |
| `{MODE_PREFIX}:resolved_trades_list` | LIST | Closed trade records (list variant) |
| `{MODE_PREFIX}:max_concurrent` | STRING | Capacity limit |

Where `MODE_PREFIX` = `executor:live` or `executor:paper` (canonical pattern from `get-mode-prefix.js`).

#### Shared Keys (not mode-isolated)

| Key | Type | Purpose |
|---|---|---|
| `sector:{SYMBOL}` | STRING | Asset-to-sector lookup (seeded by redis-init) |
| `atr:ranked` | SORTED SET | ATR ranking of assets (score = ATR value) |
| `current_price:{SYMBOL}` | STRING | Current price by symbol |
| `signal_entry/target/sl/dir:{SYMBOL}` | STRING | Signal components |
| `hotscore:{SYMBOL}` | STRING | Scout hot score |
| `oracle:features:{SYMBOL}` | STRING (JSON, TTL 900s) | ML regime data |
| `cognitive:*` | STRING (TTL 5s) | Adaptive thresholds |
| `correlations:peers:{SYMBOL}` | STRING (JSON, TTL 120s) | High-correlation peer list |
| `capital:allocation` | STRING (JSON) | Capital state with .live and .paper sub-objects |
| `metrics:*` | COUNTER | Barrier/veto metrics |
| `berserker:active` / `berserker:stairlock:core` | STRING | Berserker state |
| `mode:current` | STRING | Runtime mode indicator |
| `Kill_Switch:*` | STRING | Emergency kill switch state |
| `system:version` | STRING | Current system version |
| `system:defcon_config` | STRING (JSON) | Risk parameters (sectorMaxConcurrent: 2) |
| `vault:daily_date` / `vault:daily_pnl` | STRING | SWARM vault PnL tracking |
| `cooldown:{SYMBOL}` | STRING (TTL 1800s) | Per-asset cooldown |
| `analyst:sector_cooldown:{SYMBOL}` | STRING (TTL 300s) | Sector rejection cooldown |
| `analyst:atr_cooldown:{SYMBOL}` | STRING (TTL 300s) | ATR rejection cooldown |

### 4.3 Mode Separation

The system enforces strict PAPER/LIVE isolation via the canonical pattern:

```javascript
// [LEY 1] Must import from centralized module
const { EXECUTOR_MODE, MODE_PREFIX } = require('./get-mode-prefix');
// MODE_PREFIX is always one of:
//   'executor:live'   (when EXECUTOR_MODE=LIVE or LIVE_SIMULATED)
//   'executor:paper'   (when EXECUTOR_MODE=PAPER or any other value)
```

**Enforcement mechanisms:**
1. All HUD scripts import `get-mode-prefix.js` — no local computation
2. `test-data-bleed.cjs` regression test scans for hardcoded `executor:paper`
3. `ley-compliance-lint.cjs` verifies LEY tags and MODE_PREFIX usage
4. Pre-commit hook runs both tests on every commit
5. Sector counts use `Math.max(liveCount, paperCount)` — never sum

---

## 5. Infrastructure & DevOps

### 5.1 PM2 Ecosystem

34 processes managed by PM2, organized into 7 groups:

| Group | Count | Key Processes | Memory Cap |
|---|---|---|---|
| Infrastructure | 1 | Backend API (3001) | 2G |
| La Falange | 13 | Scout, Analyst, Executor-PAPER, Executor-LIVE, Risk, Hedging, etc. | 256-512M |
| La Expansión | 12 | Correlation, FlashCrash, WhaleTracker, LiquiditySniper, etc. | 256-512M |
| Foresight WF | 4 | OrderFlow, Snapshot, Judge, Evolution | Varies |
| Monitoring | 3 | DeadMansSwitch, HealthShield, OracleDaemon | Varies |
| Panopticon | 2 | Telemetry API (3099), Alerts | Varies |
| Services | 3 | Dashboard (Next.js :3000), Foresight (:4000), ATR-Backfill | Varies |

**Key operational notes:**
- Twin Executors (PAPER/LIVE) run the same script with different env vars
- `pm2 delete all` before `pm2 start` to reset cached values
- `omni-v7-redis-init.js` must run before PM2 start to seed sectors
- Sector count check: `redis-cli KEYS 'sector:*' | wc -l` must be ≥ 57

#### Log Management (pm2-logrotate)

```bash
# Install and configure
bash backend/scripts/setup-pm2-logrotate.sh --remote  # Frankfurt
bash backend/scripts/setup-pm2-logrotate.sh --local   # Local

# Emergency flush
pm2 flush
```

Configuration: 50MB max per file, 7 rotations retained, compressed.

---

### 5.2 LEY Compliance Automation

Three automated compliance scripts verify the Immutable Laws:

| Script | Purpose | Checks | Exit Code |
|---|---|---|---|
| `test-data-bleed.cjs` | LEY 1, 4, 5, 6, 7 regression | 26 checks | 0=pass, 1=fail |
| `ley-compliance-lint.cjs` | All 7 Leyes | 7 categories | 0=pass, 1=fail |
| `detect-ghost-trades.cjs` | LEY 7 Redis reconciliation | Ghost/orphan detection | 0=clean, 1=ghosts |

```bash
# Run all checks before deploy
node backend/scripts/test-data-bleed.cjs
node backend/scripts/ley-compliance-lint.cjs --verbose
node backend/scripts/detect-ghost-trades.cjs          # PAPER mode
node backend/scripts/detect-ghost-trades.cjs --live   # LIVE mode
node backend/scripts/detect-ghost-trades.cjs --purge  # Remove ghosts
```

#### Pre-Commit Hook (`.git/hooks/pre-commit`)

Automatically runs LEY compliance check and data bleed regression test when critical files are modified. If `analystAgent.js`, `riskManager.js`, `executorAgent.js`, or `multiExchangeEngine.js` are staged, the full LEY lint runs. The data bleed regression always runs.

#### Sync & Deploy Script (`backend/scripts/sync-up.sh`)

```bash
./scripts/sync-up.sh              # Full sync: agents + scripts + Redis seed
./scripts/sync-up.sh --no-restart # Sync without PM2 restart
./scripts/sync-up.sh --agents-only # Only sync agent files
```

Includes: Agent files, engine files, `get-mode-prefix.js`, `omni-v7-redis-init.js`, `ecosystem.config.cjs`, `.env.local`, and `ETHERAI_CODEX.md`.

---

### 5.3 Networking & Proxy

| Component | Port | Protocol | Auth |
|---|---|---|---|
| Nginx Reverse Proxy | 8080 | HTTP | Basic auth on `/`, none on `/api/` and `/socket.io/` |
| Next.js Frontend | 3000 | HTTP | Via Nginx |
| Backend API + Socket.IO | 3001 | HTTP + WS | Via Nginx |
| Panopticon Telemetry API | 3099 | HTTP | Rate-limited (120 req/min proxy) |
| Oracle Eye (Python) | 8001 | HTTP | Internal only |
| Redis | 6379 | Redis | Internal only |
| Frankfurt Server | — | SSH | `ubuntu@158.180.47.254` |

**Socket.IO Events:**

| Event | Direction | Frequency | Purpose |
|---|---|---|---|
| `panopticon_update` | Server → Client | 1s | Full dashboard payload |
| `hft_radar_update` | Server → Client | On event | Hot targets |
| `omni_state_update` | Server → Client | On event | Position open/close |
| `quant_log` | Server → Client | On event | Agent telemetry |

---

### 5.4 v10.18 BULLETPROOF Patch

**Date:** 2026-05-03  
**Status:** Deployed — Type Safety & Null Guard  

#### Problem Solved

Eliminated the `[object Object]` error that caused internal communication collapse between agents. The root cause was JavaScript objects (not JSON strings) being passed to `JSON.parse()`, resulting in the string `"[object Object]"` instead of valid JSON.

#### Solution: "Customs Control" Type Guard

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

**Behavior:**
- **String** → `JSON.parse()` with try/catch
- **Object** → Pass through directly
- **Garbage/null/undefined** → Return `fallback` (default: `{}`)

#### Files Modified

| File | Function Patched |
|---|---|
| `backend/src/agents/analystAgent.js` | `getMacroContext()`, `calculateConfidenceScore()` |
| `backend/src/agents/executorAgent.js` | `processOMNIExit()`, `evaluateTrailingStop()` |
| `backend/src/engine/riskManager.js` | `checkSwarmCorrelation()` |

#### Mitigation (LEY 6)

- **Data Bleed:** `parseSafe()` is read-only, does NOT write to Redis — zero risk of PAPER/LIVE contamination
- **Ghost Trades:** Does NOT modify `open_trades` SET or create/delete order keys
- **Redis Separation:** Uses `Promise.all()` for dual-mode reads when applicable

---

## 6. Version Status

| Component | Version | Status |
|---|---|---|
| EtherAI AgentTrade OS | **v10.15** | Production Ready — Doctrina Omega-Alpha |
| Dynamic Leverage Engine | v1.0 | Deployed — 10x/6x/3x by ATR ratio |
| Fractional Kelly | v1.0 | Deployed — balance × 0.08/ATR_factor × 0.5 |
| Correlation Tsunami | v1.0 | Deployed — mean corr > 0.65 blocks all signals |
| Profit Lock | v1.0 | Deployed — +2.5% levered → BE+0.8% |
| Time-Decay Paranoico | v1.0 | Deployed — 12min / 0.4×ATR |
| Data Bleed Fix | v10.13 | Deployed — Math.max sector counts |
| Ghost Trade Fix | v10.3 | Deployed — SREM with exact string match |
| Silver Bullet SL/TP | v10.9 | Deployed — Native Bybit V5 Trading Stop |
| TITANIUM MUTEX | v10.11 | Deployed — Redis INCR atomic counter |
| Titanium Leash | v10.15 | Deployed — Hard 8-trade cap |
| OMNI-EXIT V4.0 | v10.15 | Deployed — ATR Shield + Paranoic + Profit Lock + Oracle Veto |
| LEY Compliance Automation | v1.0 | Deployed — 3 scripts + pre-commit hook |
| Codex | v10.15-codex | Deployed — 5 fases + 3 apéndices + FASE 1.5/1.6 |
| avgATR14 Baseline | v1.0 | Deployed — omni-v10.15-atr-avg14-backfill.js |
| ATR Historical | v1.0 | Deployed — omni-v10.15-atr-avg14-history.js |
| PM2 Logrotate | v1.0 | Script ready — `setup-pm2-logrotate.sh` |

**Compliance Status:** ALL 7 LEY COMPLIANT — 0 violations, 0 warnings (verified by `ley-compliance-lint.cjs`)  
**Data Bleed Status:** 26/26 checks passed (verified by `test-data-bleed.cjs`)  
**Ghost Trade Status:** Detector available (`detect-ghost-trades.cjs`)  

---

*EtherAI AgentTrade OS v10.13 — Production Ready — 2026-05-02*
## CHANGELOG DE CERTIFICACIÓN DE ARQUITECTURA v11.1.0
- **Integración `EtherAI-Macro-EMA200`:** Añadido al ecosistema PM2 como proceso autónomo para el cálculo de la EMA(200) de BTC (1h).
- **Integración `EtherAI-Macro-Dominance`:** Nuevo micro-servicio añadido para extraer y persistir el porcentaje de dominancia de BTC cada 4 horas.
- **Transmisión de `EtherAI-Macro-Regime`:** Flujo bidireccional certificado entre daemons y base de datos Redis (`BULLISH` / `BEARISH`).
- **Desactivación Controlada de `STRICT_SHORT_ONLY`:** Retirado del entorno operativo (`false`) para rehabilitar el motor algorítmico omnidireccional.
- **Parche JSON Bulletproof en RiskManager:** Se ha implementado un escudo de filtrado en el `processSignalDetected` para neutralizar por completo las señales defectuosas (`[object Object]`).

## 5.5 HITO DE MIGRACIÓN Y ESTANDARIZACIÓN (v11.1.0)
*Fecha: 2026-05-03 | Status: DEPLOYED IN PRODUCTION (FRANKFURT)*

**Erradicación de Deuda Técnica (CWD):**
Se ejecutó una operación "Hot-Swap" para migrar la totalidad del clúster de producción desde la ruta heredada (`/home/ubuntu/home/opc/etherai/backend`) hacia la ruta oficial homologada (`/home/ubuntu/EtherAI_AgentTrade_OS/backend`).
- **Método:** Migración vía `rsync` preservando compilados nativos en `node_modules` para evitar caídas de dependencias C++.
- **PM2 Ecosystem:** Todas las 34 instancias en `ecosystem.config.cjs` apuntan ahora al nuevo CWD. Tiempo de downtime durante el reinicio: ~45 segundos.

**Políticas de Seguridad y Retención (DevOps):**
1. **Log Rotation:** Se configuró `pm2-logrotate` con una retención estricta de 7 días (`pm2 set pm2-logrotate:retain 7`) para prevenir saturación de disco SSD.
2. **Cold Backups Automatizados:** Se instaló un daemon en `crontab` (`backup-repo.sh`) programado a las 00:00 UTC. Ejecuta un `BGSAVE` en Redis y comprime el estado neuronal del sistema para recuperación ante desastres (Disaster Recovery).
