# EtherAI AgentTrade OS - Development Guide

## IMPORTANT: Read the Codex First

**Before making ANY changes to this codebase, you MUST read `ETHERAI_CODEX.md`** at the repository root. It contains the architectural laws (LEY 1-7), post-mortems, and operational protocols that govern this system. Violating these laws causes data bleed, ghost trades, and exchange errors.

### Ley Labels in Code

All critical code sections are tagged with `[LEY X]` comments. These mark compliance points with the Immutable Laws:
- **[LEY 1]** — Mode separation (PAPER/LIVE). Never mix or sum. Use `MODE_PREFIX` and `Math.max()`.
- **[LEY 2]** — Never send `N/A` prices to Bybit (except `triggerPrice` in conditional orders).
- **[LEY 3]** — Never `.publish()` on a subscriber Redis connection. Use dedicated `redisPubOut`.
- **[LEY 4]** — SL/TP must be sent atomically with entry via Bybit V5 `TradingStop` API.
- **[LEY 5]** — Every code change must reference which Immutable Law it complies with.
- **[LEY 6]** — Every new feature must include mitigation against Data Bleed and Ghost Trades.
- **[LEY 7]** — The Codex is sacred. Any architectural change must follow the Self-Update Protocol (FASE 5).

### Mode Prefix Utility

All scripts MUST import mode prefix from the centralized module:
```javascript
const { EXECUTOR_MODE, MODE_PREFIX } = require('./get-mode-prefix');
```
Never hardcode `'executor:paper'` or compute `MODE_PREFIX` locally.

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
# Verify PAPER limit is 50
ssh ubuntu@158.180.47.254 "pm2 env 52 | grep MAX_CONCURRENT_TRADES"

# Verify LIVE limit is 15
ssh ubuntu@158.180.47.254 "pm2 env 53 | grep MAX_CONCURRENT_TRADES"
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
node backend/scripts/detect-ghost-trades.cjs           # PAPER mode (default)
node backend/scripts/detect-ghost-trades.cjs --live    # LIVE mode
node backend/scripts/detect-ghost-trades.cjs --purge   # Remove detected ghosts
```

**Run these before every deploy or after any code change touching:**
- `analystAgent.js`, `riskManager.js`, `executorAgent.js`
- `multiExchangeEngine.js`, any script using `MODE_PREFIX`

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
├── telemetry-api.js              # Panopticon API (3099) + Redis stream publisher
├── server.js                     # Main server (3001) + Socket.IO bridge + rate limiting
├── scripts/panopticon-alerts.js  # Telegram alerts + deadman subscriber
├── ecosystem.config.cjs           # PM2 config (35 processes)
├── api/
│   └── reports.js                # Trades & daily reports
└── src/middleware/
    ├── auth.js                   # JWT auth middleware
    └── rateLimit.js              # Rate limiting middleware

/etc/nginx/sites-enabled/
└── etherai-dashboard             # Reverse proxy (8080 → 3000/3001)
```