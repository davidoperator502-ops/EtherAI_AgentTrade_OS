# EtherAI AgentTrade OS - Development Guide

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

- ⚠️ Never use ~/scripts/*.sh (obsolete, archived in ~/scripts/archive_v1/)
- Use only Node.js scripts in /backend/scripts/
- PM2 cached values: use `pm2 delete all` before `pm2 start` to reset

---

## Recent Changes (v2.4.0)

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
- `frontend/src/components/nexus/QuantAuditView.tsx` (1264 lines)
- `frontend/tailwind.config.ts` (animations)
- `backend/api/reports.js` (trades endpoint)

---

## Testing Checklist

- [ ] Open `/audit` route
- [ ] Test ticker selector (BTC → ETH → SOL)
- [ ] Click trade row → verify TP/SL lines appear on chart
- [ ] Click same row again → verify lines disappear
- [ ] Change ticker → verify selection resets
- [ ] Expand row → verify mini chart renders

---

## Known Issues

- Large bundle size warning (4MB). Consider code-splitting.
- Some `any` types in older components (AdminPanelView, BacktesterView)

---

## Architecture

```
/frontend
├── src/components/nexus/  # UI components
│   ├── QuantAuditView.tsx   # Audit with Chronos style
│   ├── NexusChronosMatrix.tsx # Forecast/Chronos view
│   └── ...
├── tailwind.config.ts       # Custom animations
└── ...

/backend
├── api/
│   └── reports.js           # Trades & daily reports
└── ...
```