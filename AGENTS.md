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