> ⚠️ **ATENCIÓN COMANDANTE:** Por favor refiérase al archivo [SKYNET_MANUAL.md](./SKYNET_MANUAL.md) para los protocolos de operación táctica.

# EtherAI AgentTrade OS

> **Dominamos los mercados. Dominamos el contenido. Dominamos todo.**

[![License: Proprietary](https://img.shields.io/badge/License-Proprietary-red.svg)]()
[![Stage: Alpha](https://img.shields.io/badge/Stage-Alpha-22d3ee.svg)]()
[![Stack: React + TypeScript](https://img.shields.io/badge/Stack-React%20%2B%20TypeScript-22d3ee.svg)]()

---

## Vision

**EtherAI AgentTrade OS** es la primera plataforma de trading cuantitativo del mundo que no solo analiza el mercado institucional con transparencia total— sino que convierte cada insight en contenido viral que domina las redes sociales financieras.

No somos otra app de trading. Somos **la máquina de guerra** que combina:

- **Inteligencia Institucional**: El agente "Marcus V." descompone trades institucionales con matemáticas reales (SMC, Liquidity Sweeps, Dark Pools)
- **Dominancia Viral**: El "Neural Studio" genera y despliega 20 videos diarios automáticamente en TikTok, Reels, Shorts y X
- **Edge Cuántico**: Velocidad, precisión quirúrgica y escalabilidad militar

**El Unfair Advantage**: La mayoría de los traders exitosos no monetizan su conocimiento porque no tienen tiempo para crear contenido. EtherAI elimina esa barrera completamente. Cada señal que Marcus V. identifica se convierte en contenido viral que amplifica tu alcance 100x.

---

## The Two Pillars

### CORE QUANT — Terminal & Quant Audit

El motor de análisis que convierte caos institucional en claridad operativa.

- **Smart Money Concepts (SMC)**: Identificación de Institutional Order Blocks, Fair Value Gaps, Mitigation Blocks
- **Liquidity Sweeps**: Detección de Stop Hunts, Bank Runs, y Manipulation Zones
- **Dark Pool Analytics**: Mapeo de flujo de órdenes institucionales
- **Marcus V. AI Agent**: Explicaciones narrativas de cada movimiento institucional con transparencia matemática total
- **Quant Audit**: Timeline de ejecución con auditoría completa del trade

### ETHERVIRAL MATRIX — Neural Studio

El centro de comando de distribución masiva de contenido.

- **Prompt Engineering Studio**: Templates optimizados por el mercado financiero
- **Audio Synthesis**: Integración ElevenLabs para voiceovers institucionales
- **Visual Generation**: Motores Veo/Midjourney para visualizaciones de mercado
- **Director's Cut**: Timeline de producción con escenas cronometradas
- **Swarm Deploy**: Despliegue simultáneo en TikTok, Reels, Shorts, X

---

## Tech Stack

### Frontend
| Technology | Purpose | Version |
|------------|---------|---------|
| **React** | UI Framework | 18.3 |
| **TypeScript** | Type Safety | 5.x |
| **Vite** | Build Tool | 5.x |
| **Tailwind CSS** | Styling | 3.4+ |
| **shadcn/ui** | Component Library | Latest |
| **Radix UI** | Headless Components | Latest |
| **Recharts** | Data Visualization | Latest |

### State & Data
| Technology | Purpose |
|------------|---------|
| **React Query** | Server State Management |
| **React Hook Form** | Form Handling |
| **Zod** | Schema Validation |

### AI & Multimodal
| Technology | Purpose |
|------------|---------|
| **OpenAI GPT-4o** | LLM Backend (Phase 2) |
| **Claude API** | Advanced Reasoning (Phase 2) |
| **ElevenLabs** | Text-to-Speech |
| **Veo/Midjourney** | Video/Image Generation |

### Infrastructure
| Technology | Purpose |
|------------|---------|
| **Bun** | Package Manager & Runtime |
| **Vercel** | Deployment & Edge Functions |
| **Make.com/Zapier** | Automation Pipelines |

---

## Project Structure

```
etherai-agenttrade-os/
├── public/
│   ├── favicon.ico
│   └── assets/
│
├── src/
│   ├── components/
│   │   ├── nexus/              # Domain-specific components
│   │   │   ├── NexusLayout.tsx         # Main app shell
│   │   │   ├── HoloChartsView.tsx      # Trading charts
│   │   │   ├── QuantAuditView.tsx      # Trade audit
│   │   │   ├── NeuralStudioView.tsx    # Content generation
│   │   │   ├── MetricCard.tsx          # P/L displays
│   │   │   └── TimelineNode.tsx        # Audit timeline
│   │   │
│   │   ├── ui/                 # shadcn/ui primitives
│   │   │   ├── button.tsx
│   │   │   ├── card.tsx
│   │   │   ├── dialog.tsx
│   │   │   └── ... (50+ components)
│   │   │
│   │   └── layout/             # Layout utilities
│   │       ├── Sidebar.tsx
│   │       ├── Header.tsx
│   │       └── MobileNav.tsx
│   │
│   ├── pages/
│   │   ├── Terminal.tsx         # Main trading terminal
│   │   ├── QuantAudit.tsx       # Trade audit page
│   │   ├── NeuralStudio.tsx     # Content generation
│   │   └── Settings.tsx         # Configuration
│   │
│   ├── services/                # API integrations (Phase 2+)
│   │   ├── api/
│   │   │   ├── marcus.ts        # Marcus V. AI agent
│   │   │   ├── elevenlabs.ts    # TTS synthesis
│   │   │   ├── video-gen.ts     # Video generation
│   │   │   └── social.ts        # Social media API
│   │   │
│   │   └── websocket/
│   │       └── market-data.ts   # Real-time market feed
│   │
│   ├── hooks/                   # Custom React hooks
│   │   ├── use-market-data.ts
│   │   ├── use-marcus.ts
│   │   └── use-content-gen.ts
│   │
│   ├── stores/                  # State management (Phase 2)
│   │   ├── quant-store.ts       # Trading state
│   │   ├── content-store.ts     # Content generation state
│   │   └── settings-store.ts    # User preferences
│   │
│   ├── lib/
│   │   ├── utils.ts             # Utilities (cn, format, etc)
│   │   ├── constants.ts         # App constants
│   │   └── validations.ts       # Zod schemas
│   │
│   ├── types/                   # TypeScript definitions
│   │   ├── market.ts            # Market data types
│   │   ├── quant.ts             # Quant analysis types
│   │   └── content.ts           # Content generation types
│   │
│   ├── App.tsx                  # Root component
│   ├── main.tsx                 # Entry point
│   └── index.css                # Global styles + CSS vars
│
├── docs/                        # Architecture documentation
│   ├── ARCHITECTURE_AND_STRATEGY.md
│   └── API_SPEC.md              # (Future)
│
├── tests/                       # Test suite
│   ├── unit/
│   └── e2e/
│
├── package.json
├── vite.config.ts
├── tailwind.config.ts
├── tsconfig.json
└── components.json              # shadcn/ui configuration
```

### Proposed Structure for Scale

```
src/
├── apps/
│   ├── dashboard/               # Main trading dashboard
│   ├── studio/                  # Neural Studio (separate build)
│   └── mobile/                  # React Native wrapper (Phase 4)
│
├── packages/
│   ├── ui-kit/                  # Shared design system
│   ├── quant-core/               # Quant analysis engine
│   ├── content-engine/           # Content generation logic
│   └── shared/                  # Utils, types, constants
│
├── services/
│   ├── backend/                 # Express/FastAPI microservice
│   └── workers/                 # Background job processors
│
└── infra/
    ├── terraform/               # Infrastructure as Code
    └── docker/                  # Container configs
```

---

## Quick Start

### Prerequisites

- **Bun** 1.x+ (recommended) or **Node.js** 18+
- **Git**
- API Keys para servicios externos (configurar en `.env`)

### Installation

```bash
# Clone repository
git clone https://github.com/your-org/etherai-agenttrade-os.git
cd etherai-agenttrade-os

# Install dependencies (Bun)
bun install

# Copy environment template
cp .env.example .env
```

### Configuration

Edit `.env` con tus API keys:

```env
# AI Services (Phase 2)
OPENAI_API_KEY=sk-...
ANTHROPIC_API_KEY=sk-ant-...

# ElevenLabs TTS (Phase 3)
ELEVENLABS_API_KEY=...
ELEVENLABS_VOICE_ID=...

# Social Media (Phase 4)
TIKTOK_API_KEY=...
X_API_KEY=...

# Database
DATABASE_URL=postgresql://...
```

### Development

```bash
# Start development server (port 8080)
bun run dev

# Run linter
bun run lint

# Run type check
bun run typecheck

# Run tests
bun run test
```

### Build

```bash
# Production build
bun run build

# Preview production build
bun run preview
```

---

## Deployment

### Vercel (Recommended)

```bash
# Install Vercel CLI
bun add -g vercel

# Deploy
vercel

# Deploy to production
vercel --prod
```

**Configuración Vercel** (`.vercel.json`):

```json
{
  "buildCommand": "bun run build",
  "outputDirectory": "dist",
  "installCommand": "bun install",
  "framework": "vite"
}
```

### Environment Variables en Vercel

Configurar en Project Settings > Environment Variables:

| Variable | Descripción | Phase |
|----------|-------------|-------|
| `OPENAI_API_KEY` | API key de OpenAI | Phase 2 |
| `ANTHROPIC_API_KEY` | API key de Anthropic | Phase 2 |
| `ELEVENLABS_API_KEY` | API key de ElevenLabs | Phase 3 |
| `DATABASE_URL` | Connection string PostgreSQL | Phase 2 |

### Docker (Optional)

```bash
# Build image
docker build -t etherai-agenttrade-os .

# Run container
docker run -p 8080:8080 --env-file .env etherai-agenttrade-os
```

---

## Features Roadmap

| Phase | Milestone | Status |
|-------|-----------|--------|
| **Phase 1** | UI Stabilization & Vercel Deploy | ✅ Current |
| **Phase 2** | Real LLM Integration (Marcus V.) | 🔄 Q2 2025 |
| **Phase 3** | Multimodal Pipeline (ElevenLabs + VideoGen) | 🔄 Q3 2025 |
| **Phase 4** | Swarm Broadcast Automation | 🔄 Q4 2025 |

---

## Browser Support

| Browser | Version | Support |
|---------|---------|---------|
| Chrome | 90+ | ✅ Full |
| Firefox | 90+ | ✅ Full |
| Safari | 15+ | ✅ Full |
| Edge | 90+ | ✅ Full |

---

## License

Proprietary & Confidential. All rights reserved.

© 2025 EtherAI Trading Systems. Unauthorized copying, distribution, or use is strictly prohibited.

---

## Contact

- **Lead Architect**: [Your Name]
- **Email**: [contact@etherai.trade]
- **Documentation**: [docs.etherai.trade]

---

**Built for those who don't follow the market. We set the pace.**
