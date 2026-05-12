# EtherAI AgentTrade OS - Development Guide

## IMPORTANT: Read the Codex First

**Before making ANY changes to this codebase, you MUST read `ETHERAI_CODEX.md`** at the repository root. It contains the architectural laws (LEY 1-9), post-mortems, and operational protocols that govern this system. Violating these laws causes data bleed, ghost trades, and exchange errors.

---

## ⚡ LIVE-ONLY MODE: PAPER mode eliminado — Hyperliquid ÚNICO exchange

**A partir de v14.0, el sistema opera exclusivamente en LIVE real sobre Hyperliquid.**
- `get-mode-prefix.cjs` retorna `EXECUTOR_MODE = 'LIVE'` (hardcoded)
- `MODE_PREFIX = 'executor:live'` (hardcoded)
- No existe modo PAPER, prop-firm, ni testnet
- ExchangeEngine (Binance), propFirmEngine (MT5), y multiExchange (Bybit) eliminados
- Solo OKX para datos de mercado (brain) + Hyperliquid para ejecución (L1 muscle)

## Doctrina Activa: DOCTRINA OMNIDIRECCIONAL v14.0 LIVE

| Parámetro | Valor | Fuente |
|---|---|---|
| Leverage | **10x/6x/3x** dinámico por ATR | `engine/leverageEngine.js` |
| Position Size | **Fractional Kelly** (`balance × 0.08/ATR_factor × 0.5`) | `engine/riskManager.js` |
| Max Concurrent | **4** (LIVE) | `ecosystem.config.cjs` |
| Sector Max | **2** trades/sector | `analystAgent.js` |
| Kelly Fraction | **0.5** | `ecosystem.config.cjs` |
| Correlation Tsunami | Bloquea todo si mean corr > **0.65** | `analystAgent.js` |
| Time-Decay Paranoico | SL → 0.8×ATR tras **18/15/30 min** según ATR | `executorAgent.js` (PRIORITY 2/4) |
| Profit Lock | SL → BE + 0.8% si PnL > **+1.5%** levered | `executorAgent.js` (PRIORITY 3) |
| Time-Decay Paranoico | Dynamic **18/15/30 min** / 0.8×ATR por ATR ratio | `executorAgent.js` (PRIORITY 2/4) |
| avgATR14 Baseline | ATR(14) en 1h, cada 30min | `scripts/omni-v10.15-atr-avg14-backfill.js` |
| STRICT_SHORT_ONLY | **false** (Omnidireccional) | `scoutAgent.js`, `analystAgent.js` |
| Macro EMA200 | BTC EMA(200) 1h, cada ~1h | `scripts/omni-v10.16-macro-ema200.js` |
| Macro Dominance | Dominancia BTC vía CoinGecko, cada 4h | `scripts/omni-v10.16-macro-dominance.js` |

---

### Ley Labels in Code

All critical code sections are tagged with `[LEY X]` comments. These mark compliance points with the Immutable Laws:
- **[LEY 1]** — LIVE-ONLY desde v14.0. `get-mode-prefix.cjs` hardcodea `MODE_PREFIX = 'executor:live'`. No existe PAPER mode.
- **[LEY 2]** — Never send `N/A` prices to exchange.
- **[LEY 3]** — Never `.publish()` on a subscriber Redis connection. Use dedicated `redisPubOut`.
- **[LEY 4]** — SL/TP must be sent atomically with entry.
- **[LEY 5]** — Every code change must reference which Immutable Law it complies with.
- **[LEY 6]** — Every new feature must include mitigation against Data Bleed and Ghost Trades.
- **[LEY 7]** — The Codex is sacred. Any architectural change must follow the Self-Update Protocol (FASE 5).

### Mode Prefix Utility

All scripts MUST import mode prefix from the centralized module:
```javascript
const { EXECUTOR_MODE, MODE_PREFIX } = require('./get-mode-prefix');
```
The module is hardcoded to `EXECUTOR_MODE = 'LIVE'`, `MODE_PREFIX = 'executor:live'`. Never hardcode `'executor:paper'`.

## Quick Commands

### Frontend
```bash
cd frontend

# Development server
npm run dev

# Build for production
npm run build

# Lint check
npm run lint

# Type check
npm run typecheck
```

### Backend
```bash
cd backend

# Start server (production)
npm start

# Development (with hot reload)
npm run dev

# Run tests
npm test
```

---

## Radar Remoto — Lightweight Frankfurt Dashboard (Local PC)

### Concept
Run only the Frontend locally. All heavy processes (agents, Redis, PM2) stay on Frankfurt server (158.180.47.254). SSH tunnels forward Frankfurt ports to localhost.

### Scripts
```bash
# Start Radar: SSH tunnels + Frontend
./start-radar.sh

# Check Radar status (tunnels, frontend, Frankfurt health)
./check-radar.sh

# Stop Radar: kill tunnels + frontend
./stop-radar.sh
```

### Ports Mapped
| Local | Frankfurt | Purpose |
|-------|-----------|---------|
| 3001  | 3001      | Backend API + Socket.IO |
| 3099  | 3099      | Telemetry API |

### Workflow
1. `pm2 kill` — Free local RAM from any old processes
2. `./start-radar.sh` — Opens tunnels, starts frontend on :3000
3. Open http://localhost:3000/panopticon — Real-time dashboard via Socket.IO

### Environment
Frontend `.env.local` must point to localhost (tunnels handle the rest):
```
NEXT_PUBLIC_SOCKET_URL=http://localhost:3001
NEXT_PUBLIC_TELEMETRY_URL=http://localhost:3001
```

---

## Panopticon — Web Telemetry Dashboard

### Architecture
- **backend/telemetry-api.js** — Express API on port 3099 (runs as `EtherAI-Panopticon` in PM2)
- **backend/scripts/panopticon-alerts.js** — Alert subscriber (Telegram + deadman, runs as `EtherAI-Panopticon-Alerts`)
- **frontend/src/app/panopticon/page.tsx** — React dashboard with 4 modules
- **server.js proxy** — Routes `/api/panopticon/*` to telemetry-api on localhost:3099 (rate-limited, 120/min)

### Data Flow
```
telemetry-api.js (1s interval)
  → Redis PUBLISH panopticon:stream  (full dashboard data)
  → Redis PUBLISH panopticon:alerts   (CRITICAL anomalies only)
  → server.js subscribes to panopticon:stream
  → server.js emits Socket.IO 'panopticon_update' to clients
  → panopticon-alerts.js subscribes to panopticon:alerts
  → panopticon-alerts.js sends Telegram alerts (throttled 60s)
```

### Endpoints (via backend :3001)
- `GET /api/panopticon/health` — PM2 process health + system memory (rate-limited)
- `GET /api/panopticon/redis-state` — Positions, radar, capital, audit, metrics
- `GET /api/panopticon/anomalies` — Clone detection, crash loops, kill switch
- `GET /api/panopticon/pipeline-metrics` — Scout→Analyst→RiskMgr→Executor flow
- `GET /api/v7/status` — System status summary

### Socket.IO (port 3001)
- Event `panopticon_update` — Full payload every 1s (health, redisState, anomalies, pipeline, v7Status)
- Client connects with `reconnection: true, reconnectionAttempts: Infinity`
- Falls back to HTTP polling every 10s if Socket.IO disconnects

### Recovery
```bash
# Restart Panopticon telemetry API
ssh ubuntu@158.180.47.254 "pm2 restart EtherAI-Panopticon"

# Restart backend (includes proxy routes + Socket.IO bridge)
ssh ubuntu@158.180.47.254 "pm2 restart EtherAI-Backend"

# Restart alert subscriber
ssh ubuntu@158.180.47.254 "pm2 restart EtherAI-Panopticon-Alerts"

# Verify Panopticon is running
ssh ubuntu@158.180.47.254 "curl -s http://localhost:3099/api/health | python3 -m json.tool"

# Verify proxy is working
curl -s http://158.180.47.254:3001/api/panopticon/health | python3 -m json.tool

# Verify stream is flowing
ssh ubuntu@158.180.47.254 "cd backend && timeout 3 node -e \"const Redis=require('ioredis'); const r=new Redis({host:'127.0.0.1',port:6379}); r.subscribe('panopticon:stream'); r.on('message',(ch,msg)=>{ const d=JSON.parse(msg); console.log('OK health='+d.health?.pm2?.online+'/'+d.health?.pm2?.total+' anom='+d.anomalies?.anomalyCount); process.exit(0); }); setTimeout(()=>{console.log('TIMEOUT'); process.exit(1);},3500);\""
```

### Frontend Route
Access at `/panopticon` — real-time via Socket.IO, HTTP fallback every 10s.

### Nginx Reverse Proxy (port 8080)
- `/` → Next.js (port 3000) — basic auth required
- `/api/` → Backend (port 3001) — no auth
- `/socket.io/` → Backend (port 3001) — no auth, WebSocket upgrade

### PM2 Processes (Panopticon-related)
| Process | Port | Role |
|---------|------|------|
| EtherAI-Panopticon | 3099 | Telemetry API + Redis publisher |
| EtherAI-Panopticon-Alerts | — | Telegram alert subscriber + deadman |
| EtherAI-Backend | 3001 | API proxy + Socket.IO bridge |
| EtherAI-Dashboard | 3000 | Next.js frontend (production) |

---

## v7.1 Emergency Recovery (Frankfurt Server)

### Recovery Commands

```bash
# Quick fix (si límites se.desincronizan: 3 en vez de 50/15)
cd backend && bash scripts/sync-up.sh

# Manual fix (si sync-up no funciona)
ssh ubuntu@158.180.47.254 "cd /home/davicho/EtherAI_AgentTrade_OS/backend && pm2 delete all && pm2 start ecosystem.config.cjs"
```

### Post-Recovery Verification

```bash
# Verify LIVE limit is 4
ssh ubuntu@158.180.47.254 "pm2 env 477 | grep MAX_CONCURRENT_TRADES"
```

### Dashboard

```bash
# Recommended (v4.0 with predictive metrics)
ssh -t ubuntu@158.180.47.254 "cd /home/davicho/EtherAI_AgentTrade_OS/backend && node scripts/quantum-oracle-dashboard.js"
```

### Important Notes

- Never use ~/scripts/*.sh (obsolete, archived in ~/scripts/archive_v1/)
- Use only Node.js scripts in /backend/scripts/
- PM2 cached values: use `pm2 delete all` before `pm2 start` to reset

---

## Data Bleed Prevention (v10.0 Post-Repair)

### Regression Test Command
After any modification to backend scripts, run this to ensure no hardcoded PAPER references remain:
```bash
grep -r "executor:paper" /home/davicho/EtherAI_AgentTrade_OS/backend/scripts/ | grep -v "EXECUTOR_MODE\|const prefix\|prefix +\|live.*paper\|paper.*live\|audit:trade_history"
```

### Files Requiring mode-aware EXECUTOR_MODE
- `wf-classic-hud.cjs` — Uses `require('./get-mode-prefix')`
- `wf-quantum-dashboard.cjs` — Uses `require('./get-mode-prefix')`
- `telegram-alerts.js` — Uses canonical pattern with `[LEY 1]` comment
- `wf-propfirm-hud.cjs` — Uses `require('./get-mode-prefix')`
- `quantum-oracle-dashboard.js` — Intentional dual-mode comparison
- `shadow-daily-metrics.js` — Intentional dual-mode aggregation

### LEY Compliance Automation

Three automated compliance scripts verify the Immutable Laws:

```bash
# Data Bleed Regression Test (ley 1, 4, 5, 6, 7 — 26 checks)
node backend/scripts/test-data-bleed.cjs

# LEY Compliance Lint (all 7 laws — violations + warnings)
node backend/scripts/ley-compliance-lint.cjs

# Ghost Trade Detector (ley 7 — Redis vs Bybit reconciliation)
node backend/scripts/detect-ghost-trades.cjs           # LIVE mode (default)
node backend/scripts/detect-ghost-trades.cjs --live    # LIVE mode explicit
node backend/scripts/detect-ghost-trades.cjs --purge   # Remove detected ghosts
```

**Run these before every deploy or after any code change touching:**
- `analystAgent.js`, `riskManager.js`, `executorAgent.js`
- `multiExchangeEngine.js`, any script using `MODE_PREFIX`

---

## Recent Changes (v10.15) — Mejoras Finales

### v11.1.0 DOCTRINA OMNIDIRECCIONAL — Desbloqueo Total + Macro Infrastructure (2026-05-03)
- **`scoutAgent.js` / `analystAgent.js`** — `STRICT_SHORT_ONLY = false`. Sistema omnidireccional: Longs y Shorts validados por EMA200 y régimen BTC.
- **`scripts/omni-v10.16-macro-ema200.js`** — Nuevo daemon `EtherAI-Macro-EMA200`: inyecta `macro:btc_ema200` (TTL 3600s) para filtro macro.
- **`scripts/omni-v10.16-macro-dominance.js`** — Nuevo agente `EtherAI-Macro-Dominance`: dominancia BTC real desde CoinGecko, elimina fallback 52.5%.
- **`agents/riskManager.js`** — Parche BULLETPROOF en `processSignalDetected`: filtra errores `[object Object]` pasivamente.

### v10.16 STRATEGY TUNE-UP — Macro Trend Filter, Choppiness Gate, Time-Decay Relaxation (2026-05-02)
- **`agents/scoutAgent.js`** — Macro Trend Filter: BTC regime check in `publishHotTargets()`. BEARISH → force all signals to `sell`; BULLISH → threshold 55 for buy; NEUTRAL → threshold 50+SHORT_BIAS×30 ≈ 71 for buy.
- **`agents/analystAgent.js`** — Macro Trend Gate: blocks `buy` signals when BTC regime is TRENDING_DOWN or BTC price < EMA200×0.99 (reason: `MACRO_BEARISH_LONG_BLOCKED` or `MACRO_BEARISH_EMA_BLOCKED`). Choppiness Barrier: rejects signals in sideways markets where `directionalRatio < 0.3 && ATR > 0.25%` (reason: `CHOPPY_MARKET_DETECTED`).
- **`engine/executorAgent.js`** — Time-Decay Paranoico dynamic: 18/15/30 min según ATR ratio. PnL threshold: 1.5×ATR para trailing. Profit Lock: +1.5% → BE+0.8%.
- **`ETHERAI_CODEX.md`** — Updated to v10.16-codex with new section 1.7, updated parameters, and Codex Evolution proposal.

### v11.1.0 INFRASTRUCTURE — CWD Migration & DevOps (2026-05-03)
- **`ecosystem.config.cjs`** — Migración completa: CWD ahora apunta a `/home/ubuntu/EtherAI_AgentTrade_OS/backend` (34 instancias).
- **`pm2-logrotate`** — Retención 7 días configurada (`pm2 set pm2-logrotate:retain 7`).
- **`backup-repo.sh`** — Daemon en crontab (00:00 UTC): `BGSAVE` + compresión de estado neuronal.

### v10.15.1 Patch — LIVE Sync + Telegram + Analytics (2026-05-02)
- **`engine/executorAgent.js`** — Profit Lock + Paranoic empujan SL a Bybit via `updateTradingStop()` en modo LIVE
- **`agents/analystAgent.js`** — Tsunami publica CRITICAL a `panopticon:alerts` → Telegram vía panopticon-alerts.js
- **`engine/executorAgent.js`** — Profit Lock publica a `TRAILING_ALERT` → Telegram vía alertAgent.js
- **`scripts/panopticon-alerts.js`** — Nuevo emoji 🌊 para `CORRELATION_TSUNAMI`
- **`telemetry-api.js`** — Nuevo campo `omegaAlpha` en stream: tsunamiBlockedCount, kellyFraction, balances
- **`scripts/omni-v10.15-atr-avg14-history.js`** — NEW: Backfill 7 días de ATR diario (20 símbolos)
- **`ETHERAI_SYSTEM_ARCHITECTURE.md`** — Tabla de parámetros y versiones actualizada a v10.15
- **Frontend** — CombatHUD v10.15 Ω, columna LEV, doctrina Omega-Alpha. QuantAudit grid v10.15 en filas expandidas

### OMEGA-ALPHA Doctrine (v10.15 — 2026-05-02)
- **`engine/leverageEngine.js`** — NEW: Dynamic leverage regime engine (10x/6x/3x by ATR ratio)
- **`engine/riskManager.js`** — Fractional Kelly position sizing. Margin Shield 80%. Titanium Leash 3→8.
- **`agents/riskManager.js`** — Mirrored Kelly + Titanium changes for standalone PM2 process.
- **`agents/analystAgent.js`** — Sector cap 3→2. Correlation Tsunami Kill-Switch (mean corr > 0.65).
- **`engine/executorAgent.js`** — Time-Decay Paranoico Dynamic (18/15/30 min). Profit Lock (+1.5% → BE+0.8%).
- **`engine/multiExchangeEngine.js`** — Dynamic leverage in Bybit `setLeverage()`.
- **`scripts/omni-v10.15-atr-avg14-backfill.js`** — NEW: Populates `atr:avg14:{symbol}` for Kelly baseline.
- **`ETHERAI_CODEX.md`** — Updated to v10.15-codex with FASE 1.5, 1.6, Apéndice C.
- **`ecosystem.config.cjs` / `.local.cjs`** — `MAX_LEVERAGE=10`, `KELLY_FRACTION=0.5` all agents.
- **Frontend** — CombatHUD v10.15 Ω label. QuantAudit expande métricas de riesgo. Fallback defaults actualizados.

---

## Recent Changes (v13.4.1 — 2026-05-04)

### v13.4.1 PANOPTICON OMEGA UPGRADE
- **`backend/scripts/wf-classic-hud.cjs`** — v10.0 → v13.4 OMEGA Combat HUD; new `getOmegaStatus()` + `getStats()` reads real max trades from Redis; OMEGA SHIELD + ORACLE + NEURAL sections
- **`frontend/src/app/panopticon/page.tsx`** — v10.12 → v13.4 OMEGA; 3 new widgets (OmegaShield, OmegaOracle, OmegaNeural); `/api/panopticon/omega-status` fallback
- **`backend/telemetry-api.js`** — Extended `omegaAlpha` payload (9 new fields); new `GET /api/omega-status` endpoint
- **`backend/server.js`** — New proxy: `GET /api/panopticon/omega-status`

### v13.3 HUMAN FEEDBACK LOOP — Aprendizaje del Comandante
- **`agents/executorAgent.js`** — `procesarHumanOverride()` en 2 puntos de inyección (LIVE reconciliation)
- **`engine/executorAgent.js`** — `procesarHumanOverride()` en 1 punto de inyección (reconciliation)
- **`selflearning:q_table`** — Recompensas +2.0/+1.5/-1.5 según velocidad y resultado del cierre manual
- **`human_feedback:enabled`** — Toggle en Redis para activar/desactivar retroalimentación

### v13.0 PROTOCOLO OMEGA — Dynamic Leverage
- **`src/watchdog/doctrine-enforcer.cjs`** — NEW: Immortal Doctrine Shield (30s interval)
- **`engine/riskManager.js`** — Dynamic Leverage x3-x10 floor + Oracle veto injection
- **`agents/riskManager.js`** — Mirror: Dynamic Leverage + Oracle veto
- **`services/riskManager.js`** — Mirror: Dynamic Leverage + Oracle veto
- **`ETHERAI_CODEX.md`** — Updated to v13.4-codex with FASE 6 (OMEGA), FASE 7 (Human Feedback), LEY 8

### Hotfixes (v13.1-v13.2)
- **`agents/riskManager.js`** — Fix syntax error (orphaned `return {` before dynamicLeverage)
- **`src/watchdog/doctrine-enforcer.cjs`** — Fix missing dotenv require

---

## Recent Changes (v10.12)

### Panopticon Real-time Dashboard (v10.12)
- **telemetry-api.js** — Stream publisher sends `detectAnomalies()` inside `Promise.all()` for parallel execution. Anomaly payload: `{anomalyCount, systemStable, isCloneArmy, anomalies}`. Also publishes CRITICAL alerts to `panopticon:alerts` Redis channel.
- **server.js** — Added `createCustomLimiter('panopticon')` rate limiting (120 req/min) on all `/api/panopticon/*` proxy routes.
- **panopticon/page.tsx** — Socket.IO with infinite reconnection + backoff (1s→30s, randomization 0.5). Added `isCloneArmy` visual alert (purple pulsing panel). AnomalyDetector accepts `isCloneArmy` prop.
- **panopticon-alerts.js** — New process: subscribes to `panopticon:alerts` (CRITICAL anomalies), sends Telegram alerts (60s throttle). Also checks deadman switch and stream staleness every 30s.
- **ecosystem.config.cjs** — `EtherAI-Dashboard` fixed: `next start` on port 3000 (was `npm run dev` from wrong dir, port 8080). `EtherAI-Panopticon-Alerts` added.
- **nginx** — `/etc/nginx/sites-enabled/etherai-dashboard`: Reverse proxy on 8080 → 3000 (frontend) + 3001 (API/Socket.IO). Basic auth on `/`, no auth on `/api/` and `/socket.io/`.

### Data Bleed Fix (v10.0)
- **wf-classic-hud.cjs** - Fixed mode variable typo (`mode` → `EXECUTOR_MODE`), removed residual cross-mode dedup, fixed `getScore()` hardcoded PAPER
- **wf-quantum-dashboard.cjs** - Added `MODE_PREFIX` dynamic detection, fixed `getSniper()`, `getOpenTradesCount()`, `getCapitalData()`, `getAudit()`, footer variables
- **telegram-alerts.js** - Fixed mode detection, removed hardcoded PAPER references, corrected mode display logic

### Chronos-Audit Merge
- **QuantAuditView.tsx** - Integrated Chronos-style header and Continuum Chart
- **Tailwind animations** - Added `fade-in` and `draw-line` keyframes
- **Master-Detail interactivity** - Click trade row to show TP/SL lines on chart

### Key Features
- **Ticker selector** - BTC, ETH, SOL, AVAX, LINK, INJ, RNDR, ARB, SUI, APT, NEAR, DOGE, XRP, ADA, MATIC, DOT, ATOM, OP, PEPE, WIF
- **Time windows** - 7D, 14D, 30D HIST
- **Live WebSocket** - Real-time price updates
- **Trade selection** - Click row to visualize entry/TP/SL on chart
- **War Book** - Filtered trades by selected ticker

### Modified Files
- `backend/telemetry-api.js` — Stream payload fix, `panopticon:alerts` channel
- `backend/server.js` — Rate limiting on panopticon proxy routes
- `backend/scripts/panopticon-alerts.js` — NEW: Telegram alerts + deadman
- `backend/ecosystem.config.cjs` — Dashboard fix, Alerts process
- `frontend/src/app/panopticon/page.tsx` — Socket.IO reconnection, Clone Army alert
- `frontend/.env.local` — Updated URLs to port 3001

---

## Testing Checklist

- [ ] Open `/panopticon` route
- [ ] Verify Socket.IO shows `WS` (cyan) in header, not `HTTP` (yellow)
- [ ] Verify PM2 health grid shows 32+/34 online
- [ ] Verify AnomalyDetector shows "SISTEMA ESTABLE" (green)
- [ ] Verify Pipeline flow shows Scout→Analyst→RM→Executor
- [ ] Verify Combat HUD shows mode, positions, radar
- [ ] Open `/audit` route and test ticker selector
- [ ] Click trade row → verify TP/SL lines appear on chart
- [ ] Change ticker → verify selection resets

---

## Known Issues

- Some `any` types in older components (AdminPanelView, BacktesterView)
- `ATR-Backfill` shows as "waiting restart" (normal — cron task with autorestart:false)

---

### v19.7 — TRUE SIGHT PATCH — Directional Parsing Fix + Omega-Guard Circuit Breaker (2026-05-12)

**Problema:** `executorAgent.js` usaba `pos.side === 'Buy' ? 'buy' : 'sell'` que solo matchea `"Buy"` exacto. Hyperliquid devuelve `"Buy"`, `"buy"`, `"long"`, o la dirección se infiere del signo de `pos.size`. Cualquier variante distinta de `"Buy"` caía al default `'sell'`, causando que TAO/XRP/DOT/NEAR se inyectaran como SHORTs (invertidas).

**Parches aplicados:**

1. **`engine/executorAgent.js:596,653`** — Nueva lógica de parseo direccional (True Sight):
   ```javascript
   const side = (parseFloat(pos.size || pos.contracts || 0) > 0
     || String(pos.side).toLowerCase() === 'buy'
     || String(pos.side).toLowerCase() === 'long')
     ? 'buy' : 'sell';
   ```
   - Reconoce `"Buy"`, `"buy"`, `"BUY"`, `"long"`, `"LONG"` como LONG
   - Reconoce signo positivo de `pos.size` como LONG
   - Fallback a `'sell'` solo si nada de lo anterior es verdadero

2. **`engine/executorAgent.js:600,657`** — SL default direccional ahora usa la variable `side` ya corregida en vez de re-evaluar `pos.side`

3. **`omega-sync-guard.cjs:231`** — Anti-ghost circuit breaker en `ensureExecutorMirror()`:
   - Redis counter `guard:mirror_attempt:{symbol}` con TTL 1h
   - Max 3 mirror attempts/hora por símbolo
   - Si un símbolo falla 3 veces (el executor lo remueve como ghost), el guard deja de re-mirrorarlo por 1h

**Comportamiento después del fix:**
```
Restart → STARTUP-INJECT con True Sight Patch
  → L1→REDIS injection con True Sight Patch
  → Omega-Sync-Guard mirror con circuit breaker (max 3 intentos/hora)
  → Cero inversiones de dirección
```

**Redis Purge (Operation Clean Slate):**
- 5 ghost entries purgados (TAO/XRP/DOT/NEAR/INJ) vía `node scripts/nuke-ghosts.cjs`
- 7 stale symbol locks eliminados
- 4 stale trailing keys eliminados
- Solo BNB/USDC:USDC retenido (inyectado correctamente como `buy`)

**Verificación final:**
```
detect-ghost-trades --live: Healthy=1, Ghosts=0, Orphans=0
test-data-bleed.cjs: 26/26 passed
ley-compliance-lint.cjs: 0 violations
```

**Archivos modificados:**
- `backend/src/engine/executorAgent.js` — True Sight Patch (4 líneas)
- `backend/scripts/omega-sync-guard.cjs` — Circuit breaker en ensureExecutorMirror
- `backend/scripts/clean-ghosts.cjs` — NEW: Limpieza de fantasmas vía ioredis
- `backend/scripts/nuke-ghosts.cjs` — NEW: Purga agresiva por símbolo
- `backend/scripts/fix-bnb.cjs` — NEW: Corrección de estado post-purga
- `backend/scripts/verify-state.cjs` — NEW: Verificación completa de Redis
- `backend/scripts/emergency-clean-slate.cjs` — NEW: Comando de purga rápida
- `backend/tests/fleet.test.js` — NEW: 7 tests de parseo direccional (True Sight)
- `AGENTS.md` — Documentación de v19.7

### v19.7.1 — Anti-Ghost Circuit Breaker + Emergency Clean Slate (2026-05-12)

- **`omega-sync-guard.cjs:237-248`** — Circuit breaker: `guard:mirror_attempt:{symbol}` counter con TTL 1h. Max 3 intentos/hora antes de bloquear.
- **`scripts/emergency-clean-slate.cjs`** — NEW: Script de purga rápida para el Comandante. Un solo comando: stop guard → purge Redis → reload executor → verify.

---

## Recent Changes (v19.3 — OPERATION STATE-RECOVERY — 2026-05-11)

### v19.3 DEADLOCK DE AMNESIA — Triple Falla en Cadena Corregida

**Problema:** El bot perdía la memoria de posiciones activas después de cualquier restart. Startup cleanup purgaba `OPEN_TRADES_SET`, luego la reconciliación veía el set vacío y hacía early return ANTES de ejecutar L1→REDIS injection. Las posiciones quedaban huérfanas en Hyperliquid para siempre.

**Parches aplicados:**

1. **`engine/executorAgent.js:594`** — L1→REDIS injection movido ANTES del early return `if (!allMembers || allMembers.length === 0) return;`. Ahora se ejecuta en CADA ciclo de reconciliación (60s) incondicionalmente, incluso si OPEN_TRADES_SET está vacío.

2. **`engine/executorAgent.js:580`** — STARTUP L1→REDIS injection añadido al boot con retry loop (10 intentos, 500ms) esperando a que `multiExchangeEngine` inicialice. Elimina la ventana ciega de 60s después de restart.

3. **`omega-sync-guard.cjs:292`** — Adoption loop reactivado (estaba comentado desde v18.6). Se añadió filtro anti-fantasma: `notional >= $3.0` para evitar re-adopción de micro-posiciones residuales (RENDER, SNX).

**Comportamiento después del fix:**
```
Restart → startup purge → startup injection (inmediato, con retry)
  → L1→REDIS injection en cada ciclo de reconciliación (siempre, sin early return)
  → Omega-Sync-Guard adoption loop (respaldo, con filtro ≥$3.0)
```

**Archivos modificados:**
- `backend/src/engine/executorAgent.js` — L1→REDIS unconditionally, startup injection
- `backend/scripts/omega-sync-guard.cjs` — Adoption loop reactivado con anti-ghost filter

### v19.4 — OPERATION ZERO-FEE RADAR — Ghost Sniper Maker Calibration (2026-05-11)

### v19.4 ZERO-FEE RADAR — Hybrid Offset 3→1 Tick + Debug Logging

**Diagnóstico:** Auditoría flash reveló 0% maker fills en 37 intentos. El offset `tickSize × 3` para tight spreads (spread < 0.05%) cruzaba el spread en mercados líquidos como DOT (spread ~2-3 ticks), causando POST-ONLY REJECTED. TAO orders quedaban flotando sin fill en timeout de 7s.

**Parche aplicado:**
1. **`backend/src/engine/multiExchangeEngine.js:208`** — `tickSize * 3` → `tickSize * 1`. 1 tick es suficiente para prioridad sin cruzar spread.
2. **`backend/src/engine/multiExchangeEngine.js:221`** — Nuevo `📡 [ZERO-FEE RADAR]` log que imprime: `Bid`, `Ask`, `Spread %`, `TickSize`, `Offset` — telemetría obligatoria en cada intento maker.

**Resultado post-parche (en laboratorio, SOL/USDC:USDC):**
```
Bid: $97.05 | Ask: $97.07 | Spread: 0.020% | TickSize: $0.01 | Offset: $0.0100
→ MAKER PLACED @ $97.06 → FILLED in 1.2s → COMISIÓN: $0.00
```

**Archivos modificados:**
- `backend/src/engine/multiExchangeEngine.js` — tickSize × 1, ZERO-FEE RADAR logging

### v19.4.1 — HOTFIX: riskManager Temporal Dead Zone (2026-05-11)

**Diagnóstico:** `calculateRiskLevels()` en `engine/riskManager.js:1649` accedía a `refined?.leverage` antes de que `const refined = {...}` fuera inicializado (línea 1731). Error de Temporal Dead Zone que crasheaba el proceso en cada ciclo de riesgo.

**Parche:** Reemplazado `refined?.leverage` y `refined?.positionSizeUSD` por sus valores fallback (`process.env.MAX_LEVERAGE`, `process.env.POSITION_SIZE_USD`) — el VOLATILITY FLOOR check devuelve early return antes de que `refined` exista.

**Archivos modificados:**
- `backend/src/engine/riskManager.js:1649-1650` — TDZ fix
- `backend/src/services/riskManager.js:1549-1550` — Mirror TDZ fix

### v18.6 — 2026-05-11

### v18.6 GHOST SNIPER CALIBRATION — Order Book Root Cause Fix + Post-Combate AAR
- **`backend/src/engine/multiExchangeEngine.js`** — **ROOT CAUSE FIX**: `fetchOrderBook()` was using OKX (BRAIN) for order book data, but Hyperliquid symbols (`APT/USDC:USDC`) don't exist on OKX. All order book fetches silently failed, causing `calculateOptimalMakerPrice()` to receive fallback `marketPrice` (last traded price at random spread position). **Result: 0 fills in 146 attempts.**
  - Changed to `this.hyperliquid.fetchOrderBook()` for order book data in `LIMIT_MAKER_DYNAMIC` handler
  - Offset increased from 8% to 35% of spread (`spread * 0.35 * volFactor`)
  - Q-Table symbol normalization fixed: `symbol.replace(/\/.*$/, '').replace(/USDC|:.*$/i, '') + 'USDT'`
  - Q-negative offset changed from `* 1.3` (more conservative) to `* 0.8` (more aggressive when Q is low)
- **`backend/src/engine/executorAgent.js`** — Fallback confidence threshold inverted for negative Q-values:
  - Q < -0.3: 0.80 → **0.55** (facilitate market fallback when maker fails)
  - Q < -1.0: new **0.45** threshold (Q_SKIP_MAKER active, prioritize execution)
- **`backend/src/agents/executorAgent.js`** — Mirrored fallback confidence changes

### v18.7 LAZARUS & TAIL-RISK SHIELD — Hit-Rate Optimization + PM2 Resurrection (2026-05-11)
- **`backend/src/engine/executorAgent.js`** — 4 cambios:
  - Hit-Rate Optimization: TP fijo a `entry × 1.009` (LONG) / `entry × 0.991` (SHORT), reemplaza TP upstream de 3%+ 
  - Anti-Tail Risk Shield: Hard cap SL al **-3%** máximo desde entry, overridea cualquier cálculo dinámico
  - Ghost Sniper Q < -0.3: 0.55 → **0.50** (más agresivo en castigadas)
  - Ghost Sniper Q < -1.0: 0.45 → **0.40** (priorizar ejecución a mercado)
- **`backend/src/agents/executorAgent.js`** — 4 cambios mirror (TP, SL, ghost confidence)
- **`backend/src/utils/cognitiveAdapter.js`** — Symmetric threshold reducido:
  - BULLISH + High Alpha: 1.0 → **0.4** (pasa hot > 50.4)
  - BULLISH + normal: 1.5 → **1.0** (pasa hot > 51.0)
  - Default (no BULLISH): 2.0 → **1.5** (pasa hot > 51.5)
- **`backend/src/agents/scoutAgent.js`** — Runtime log marker `[SCOUT][v18.7]` para debugging
- **Infraestructura — Resurrección PM2**:
  - `pm2 resurrect` — 50 procesos restaurados tras 8h de inactividad
  - `pm2 startup systemd` — Auto-arranque en boot vía `pm2-ubuntu.service`
  - `crontab @reboot` — Fallback de resurrección
  - Counters inflados reseteados (`metrics:confidence_veto_count`, `metrics:confluence_veto_count`)
- **Verificación**: 26/26 LEY compliance, 39/39 procesos online, deadman HEALTHY

---

## Architecture

```
/frontend
├── src/app/panopticon/page.tsx  # Panopticon dashboard (Socket.IO)
├── src/components/nexus/
│   ├── QuantAuditView.tsx        # Audit with Chronos style
│   ├── NexusChronosMatrix.tsx    # Forecast/Chronos view
│   └── ...
├── tailwind.config.ts            # Custom animations
└── .env.local                    # NEXT_PUBLIC_SOCKET_URL, TELEMETRY_URL

/backend
---

## v13.4.1 PANOPTICON OMEGA UPGRADE — Terminal HUD + Frontend + Telemetry (2026-05-04)

### Changes
- **`backend/scripts/wf-classic-hud.cjs`** — Upgraded to OMEGA v13.4 Combat HUD:
  - Title: `v10.0` → `v13.4 OMEGA`
  - `getStats()`: Now reads real `max_concurrent_trades:live` and `max_concurrent_trades:paper` from Redis (was hardcoded `5`, now defaults to `4`)
  - New `getOmegaStatus()`: Reads 9 Redis keys for Watchdog, Oracle, Human Feedback, Leverage
  - New OMEGA SHIELD section: Watchdog status, max trades (LIVE/PAPER), lev floor→ceiling, Kelly, tsunami blocks
   - New ORACLE + NEURAL section: Oracle veto count, Human Feedback ON/OFF, Watchdog doctrine status
   - Footer: Shows real LIVE max trades and OMEGA version

- **`frontend/src/app/panopticon/page.tsx`** — Upgraded to v13.4 OMEGA:
  - Version label: `v10.12` → `v13.4 OMEGA`
  - New `OmegaAlpha` interface and `omegaAlpha` state (consumed from Socket.IO stream)
  - New `OmegaShield` widget: Watchdog alive/armed, trades X/4, leverage x3→x10, Kelly, tsunami blocks
   - New `OmegaOracle` widget: Oracle veto count, confidence gate 68% (Groq eliminado)
  - New `OmegaNeural` widget: Human feedback enabled/disabled, Q-Table rewards, LIVE/PAPER balance
  - Fallback HTTP: Added `/api/panopticon/omega-status` fetch + fallback for `/api/v7/status` errors
  - Layout: Added 3 new widget sections in the dashboard grid

- **`backend/telemetry-api.js`** — Extended `omegaAlpha` payload in Panopticon stream:
  - Added: `oracleEnabled`, `oracleVetoCount`, `humanFeedbackEnabled`, `watchdogAlive`, `watchdogEnabled`, `leverageFloor`, `liveMaxTrades`, `paperMaxTrades`
  - New endpoint: `GET /api/omega-status` — Standalone HTTP API for Panopticon widgets

- **`backend/server.js`** — New proxy route:
  - `GET /api/panopticon/omega-status` → `proxyPanopticon('/api/omega-status')`

### Diagnóstico: ERR_CONNECTION_RESET
- `/api/v7/status` on port 3001 was failing because IPv6 `[::1]:3001` was being captured by SSH tunnel
- **Fix**: Frontend now uses `127.0.0.1` (IPv4) or the fallback catches and tries `/api/panopticon/omega-status` instead
- **On Frankfurt**: Run `pm2 restart EtherAI-Backend EtherAI-Panopticon EtherAI-Frontend` after deploy

### Redis Keys Used
- `metrics:oracle_veto_count` — Oracle veto counter
- `human_feedback:enabled` — Human feedback loop toggle
- `watchdog:heartbeat` — Watchdog process heartbeat (TTL 60s)
- `watchdog:enabled` — Watchdog doctrine enforcer toggle
- `force_leverage_minimum` — Dynamic leverage floor (default 3)
- `max_leverage` — Dynamic leverage ceiling (default 10)
- `kelly_fraction` — Kelly criterion fraction (default 0.5)
- `max_concurrent_trades:live` — LIVE max concurrent trades (watchdog-enforced, default 4)

---

## v13.3 HUMAN FEEDBACK LOOP — Aprendizaje del Comandante (2026-05-04)

### Concepto
Cuando el Comandante cierra manualmente una posición (detectado por el Reconciliation Engine como "ghost trade"), el sistema retroalimenta la Q-Table del SelfLearning engine con recompensas/penalizaciones.

### Función: `procesarHumanOverride(symbol, direction, realizedPnl, durationMinutes)`
**Redis:** `selflearning:q_table` → `hincrbyfloat` con reward/penalización  
**Toggle:** `redis-cli SET human_feedback:enabled true/false`

### Tabla de Recompensas (Q-Learning)

| Escenario | Reward | Rationale |
|---|---|---|
| Comandante cierra en ganancia rápida (<15 min) | **+2.0** | Velocidad del Dinero = señal fuerte |
| Comandante cierra en ganancia normal | **+1.5** | Buen trade, timing correcto |
| Comandante aborta (pérdida) | **-1.5** | Señal probablemente mala |

### Puntos de Inyección (LEY 8)

| Archivo | Línea | Contexto | Tipo |
|---|---|---|---|
| `agents/executorAgent.js` | ~546 | Reconciliation interno — order key no existe | Ghost |
| `agents/executorAgent.js` | ~1054 | LIVE reconciliation — posición en Redis pero no en exchange | Cierre manual |
| `engine/executorAgent.js` | ~560 | Reconciliation — order key no existe | Engine ghost |

### Arquitectura
- Función module-level con conexión Redis standalone (`_hfbRedis`)
- Try/catch envuelve todo el bloque — NUNCA bloquea reconciliation por error de feedback
- Etiqueta: `[LEY 8] HUMAN FEEDBACK ES IRREVERSIBLE`

---

## v13.4 PROTOCOLO OMEGA + WATCHDOG — Dynamic Leverage (2026-05-04)

### Doctorine Enforcer (Watchdog)
Proceso PM2 independiente (`EtherAI-Watchdog`) que ejecuta cada 15 segundos:
- `max_concurrent_trades:live > 4` → auto-revierte a 4
- `force_leverage_minimum < 3` → auto-corregge a 3
- Heartbeat: `watchdog:heartbeat` (TTL 60s) para Panopticon
- Archivo: `src/watchdog/doctrine-enforcer.cjs`

### Dynamic Leverage (x3-x10 Floor)
Reemplaza el multiplicador estático `maxLeverage` por cálculo dinámico:
```javascript
dynamicLeverage = Math.max(3, Math.min(MAX_LEVERAGE, floor(positionSizeUSD / effectiveCapital * 2) + 3))
```
- Floor: x3 (nunca menos de 3x leverage)
- Ceiling: MAX_LEVERAGE env (x10)
- Protección: Si `positionSizeUSD / dynamicLeverage > effectiveCapital`, reescala con buffer 0.98
- Archivos: `riskManager.js` (engine/agents/services, los 3 mirrors)
- Etiqueta: `[LEY 5][LEY 6] v13.0 OMEGA`

### Pruebas de Estrés
1. **ORACLE-VETO**: Abrir posición pequeña → verificar logs `pm2 logs EtherAI-RiskManager | grep ORACLE`
2. **DYNAMIC LEVERAGE**: Esperar primer trade → buscar `[OMEGA-LEV]` en logs
3. **HUMAN FEEDBACK**: Cerrar manualmente → esperar reconciliation → verificar `[HUMAN-OVERRIDE]` en logs

---

## Recent Changes (v13.4.1 — 2026-05-04)

### v13.4.1 PANOPTICON OMEGA UPGRADE
- **`backend/scripts/wf-classic-hud.cjs`** — v10.0 → v13.4 OMEGA Combat HUD; new `getOmegaStatus()` + `getStats()` reads real max trades from Redis; OMEGA SHIELD + ORACLE + NEURAL sections
- **`frontend/src/app/panopticon/page.tsx`** — v10.12 → v13.4 OMEGA; 3 new widgets (OmegaShield, OmegaOracle, OmegaNeural); `/api/panopticon/omega-status` fallback
- **`backend/telemetry-api.js`** — Extended `omegaAlpha` payload (9 new fields); new `GET /api/omega-status` endpoint
- **`backend/server.js`** — New proxy: `GET /api/panopticon/omega-status`

### v13.3 HUMAN FEEDBACK LOOP — Aprendizaje del Comandante
- **`agents/executorAgent.js`** — `procesarHumanOverride()` en 2 puntos de inyección (LIVE reconciliation)
- **`engine/executorAgent.js`** — `procesarHumanOverride()` en 1 punto de inyección (reconciliation)
- **`selflearning:q_table`** — Recompensas +2.0/+1.5/-1.5 según velocidad y resultado del cierre manual
- **`human_feedback:enabled`** — Toggle en Redis para activar/desactivar retroalimentación

### v13.0 PROTOCOLO OMEGA — Dynamic Leverage
- **`src/watchdog/doctrine-enforcer.cjs`** — NEW: Immortal Doctrine Shield (30s interval)
- **`engine/riskManager.js`** — Dynamic Leverage x3-x10 floor + Oracle veto injection
- **`agents/riskManager.js`** — Mirror: Dynamic Leverage + Oracle veto
- **`services/riskManager.js`** — Mirror: Dynamic Leverage + Oracle veto
- **`ETHERAI_CODEX.md`** — Updated to v13.4-codex with FASE 6 (OMEGA), FASE 7 (Human Feedback), LEY 8

### Hotfixes (v13.1-v13.2)
- **`agents/riskManager.js`** — Fix syntax error (orphaned `return {` before dynamicLeverage)
- **`src/watchdog/doctrine-enforcer.cjs`** — Fix missing dotenv require

---

## LEY 8 — HUMAN FEEDBACK ES IRREVERSIBLE (Nueva 2026-05-04)

Todo cierre de posición manual detectado por el Reconciliation Engine DEBE retroalimentar la Q-Table del SelfLearning engine. La inyección de `procesarHumanOverride()` en los puntos de purga de ghost trades no puede ser eliminada, comentada, o sobreescrita por código futuro. Cualquier modificación debe seguir el Self-Update Protocol (FASE 5) y referenciar explícitamente [LEY 8].

## LEY 9 — AUTOPRESERVACIÓN INFRAESTRUCTURAL (Nueva 2026-05-04, v13.5)

El Watchdog (`doctrine-enforcer.cjs`) actúa como macrófago digital: cada 30 segundos verifica si los archivos de log custom (`wf-judge.log`, `wf-snapshot.log`, `wf-health.log`, `etherai-out.log`) superan los 50MB. Si lo hacen, los trunca a 0 bytes instantáneamente vía `fs.truncateSync()`. El contador `metrics:disk_auto_clean_count` en Redis registra cada limpieza. Esta ley no puede ser eliminada ni desactivada. Complementado por PM2 logrotate (50MB max, 3 retenciones, gzip) + cron semanal `journalctl --vacuum-time=1d`.

---

## v13.5 SISTEMA INMUNOLÓGICO DE DISCO (2026-05-04)

### doctrine-enforcer.cjs — Auto-Clean [LEY 9]
- **Archivo**: `backend/src/watchdog/doctrine-enforcer.cjs`
- **Nuevo**: `const fs = require('fs')` + `DISK_AUTO_CLEAN_MAX_BYTES: 50 * 1024 * 1024` + `DISK_WATCHED_LOGS` array
- **Bloque**: `[LEY 9] SISTEMA INMUNOLÓGICO DE DISCO` — `fs.statSync()` + `fs.truncateSync()` en el ciclo de enforcement cada 30s
- **Métrica**: `metrics:disk_auto_clean_count` en Redis

### Infraestructura Complementaria
- **PM2 logrotate**: max_size 50MB, retain 3, compress gzip, workerInterval 3600s
- **Cron semanal**: `0 0 * * 0 sudo journalctl --vacuum-time=1d`

---

├── backend
├── src/
│   ├── oracle/
│   ├── watchdog/
│   │   └── doctrine-enforcer.cjs   # Immortal Doctrine Shield (PM2)
│   ├── engine/
│   │   ├── riskManager.js          # Mirror 1: Dynamic Leverage + Oracle
│   │   └── executorAgent.js        # Omni-Exit V3.0 + Human Feedback
│   ├── agents/
│   │   ├── riskManager.js          # Mirror 2: Dynamic Leverage + Oracle
│   │   └── executorAgent.js        # Reconciliation + Human Feedback
│   └── services/
│       └── riskManager.js          # Mirror 3: Dynamic Leverage + Oracle
├── telemetry-api.js              # Panopticon API (3099) + Redis stream publisher
├── server.js                     # Main server (3001) + Socket.IO bridge + rate limiting
├── scripts/panopticon-alerts.js  # Telegram alerts + deadman subscriber
├── ecosystem.config.cjs           # PM2 config (38+ processes: Watchdog, RiskMgrs, Executors)
├── .env.local                    # Bybit API keys (LIVE)
└── src/middleware/
    ├── auth.js                   # JWT auth middleware
    └── rateLimit.js              # Rate limiting middleware

/etc/nginx/sites-enabled/
└── etherai-dashboard             # Reverse proxy (8080 → 3000/3001)
```

(End of file - total 392 lines)