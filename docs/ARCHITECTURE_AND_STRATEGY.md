# EtherAI AgentTrade OS — Architecture & Strategy

> **Documento Técnico de Referencia para Desarrolladores, DevOps e IAs de Ejecución**

---

## Table of Contents

1. [System Overview](#system-overview)
2. [UI Component Architecture](#ui-component-architecture)
3. [Data Flow Architecture](#data-flow-architecture)
4. [API Integration Plan](#api-integration-plan)
5. [Development Phases](#development-phases)
6. [Security & Compliance](#security--compliance)
7. [Performance Optimization](#performance-optimization)

---

## System Overview

### Design Philosophy

EtherAI AgentTrade OS sigue una arquitectura **micro-frontend híbrida** diseñada para:

1. **Velocidad**: Renderizado inicial < 1s en 3G
2. **Modularidad**: Equipos independientes por dominio (Quant vs. Content)
3. **Escalabilidad**: Cada módulo puede evolucionar sin afectar otros
4. **Testabilidad**: 100% cobertura en servicios críticos

### Domain Model

```
┌─────────────────────────────────────────────────────────────────┐
│                      EtherAI AgentTrade OS                       │
├─────────────────────────────────────────────────────────────────┤
│  CORE QUANT                    │  ETHERVIRAL MATRIX            │
│  ───────────                   │  ──────────────               │
│  Terminal                       │  Neural Studio                │
│  ├── HoloCharts                │  ├── Prompt Engineering       │
│  ├── Order Flow                │  ├── Audio Synthesis          │
│  └── Market Feed               │  ├── Visual Generation        │
│                                │  ├── Director's Cut           │
│  Quant Audit                    │  └── Swarm Deploy             │
│  ├── Marcus V. Analysis         │                              │
│  ├── Trade Timeline             │                              │
│  └── Institution Tracking      │                              │
├─────────────────────────────────────────────────────────────────┤
│                      SHARED INFRASTRUCTURE                       │
│  ──────────────────────────                                      │
│  Auth │ State Management │ API Gateway │ Analytics │ Logging   │
└─────────────────────────────────────────────────────────────────┘
```

---

## UI Component Architecture

### Design System: Nexus UI

El sistema usa una variante dark-first de shadcn/ui con personalidad cyberpunk-institucional:

**Tokens de Diseño** (`tailwind.config.ts`):

```typescript
colors: {
  // Primary palette
  'nx-cyan': '#22d3ee',      // Primary accent
  'nx-amber': '#f59e0b',     // Secondary
  'nx-pink': '#ec4899',      // Accent
  'nx-purple': '#a855f7',    // Tertiary
  
  // Semantic colors
  'nx-green': '#22c55e',     // Success / Profit
  'nx-red': '#ef4444',       // Error / Loss
  'nx-surface': 'hsl(0 0% 9%)',  // Card background
}
```

### Layout Architecture

```
┌──────────────────────────────────────────────────────────────┐
│                        HEADER (64px)                         │
│  Logo │ Market Ticker │ Search │ Notifications │ Profile    │
├──────────┬───────────────────────────────────────────────────┤
│          │                                                   │
│ SIDEBAR  │               MAIN CONTENT AREA                  │
│ (280px)  │                                                   │
│          │  ┌─────────────────────────────────────────────┐  │
│ • Home   │  │                                             │  │
│ • Terminal│  │            VIEW COMPONENT                  │  │
│ • Charts │  │                                             │  │
│ • Audit  │  │  (HoloCharts / QuantAudit / NeuralStudio)   │  │
│ • Studio │  │                                             │  │
│ • Vault  │  └─────────────────────────────────────────────┘  │
│          │                                                   │
├──────────┴───────────────────────────────────────────────────┤
│                      MOBILE BOTTOM NAV                         │
└──────────────────────────────────────────────────────────────┘
```

### Component Hierarchy

```
App
├── NexusLayout
│   ├── Sidebar (Desktop)
│   │   ├── Logo
│   │   ├── NavigationItems[]
│   │   │   └── NavLink (with active state)
│   │   └── TokenWidget
│   │
│   ├── Header
│   │   ├── MarketTicker
│   │   ├── VoiceCommandButton
│   │   └── UserProfile
│   │
│   ├── MobileNav (Bottom)
│   │
│   └── ContentArea
│       ├── HoloChartsView
│       │   ├── PriceChart (Recharts)
│       │   ├── VolumeChart
│       │   ├── AllocationPie
│       │   └── OrderFlowHeatmap
│       │
│       ├── QuantAuditView
│       │   ├── MarcusAnalysis
│       │   ├── TradeTimeline
│       │   └── LiquidityDiagram (SVG)
│       │
│       └── NeuralStudioView
│           ├── PromptEngineeringTab
│           ├── AudioSynthesisTab
│           ├── VisualGenTab
│           ├── DirectorsCutTab
│           └── SwarmDeployTab
│
└── Toaster / Sonner (Global notifications)
```

### State Management Strategy

| State Type | Solution | Rationale |
|------------|----------|-----------|
| **Server State** | React Query (@tanstack/react-query) | Caching, background refetch, optimistic updates |
| **Form State** | React Hook Form | Performance, validation, dirty tracking |
| **UI State** | React useState/useReducer | Local to component trees |
| **Global UI** | Context API (Theme, Auth) | Low-frequency, app-wide |
| **Future: Complex State** | Zustand/Jotai | Phase 2 consideration |

### Responsive Breakpoints

```typescript
// tailwind.config.ts
screens: {
  'sm': '640px',
  'md': '768px',    // Tablet
  'lg': '1024px',   // Desktop
  'xl': '1280px',   // Large desktop
  '2xl': '1536px',
}
```

**Adaptaciones por breakpoint**:

| View | Mobile (<768px) | Desktop (≥768px) |
|------|-----------------|------------------|
| Navigation | Bottom tab bar | Sidebar |
| Charts | Vertical stack | Grid layout |
| Audit | Timeline vertical | Timeline horizontal |
| Studio | Tab drawer | Full panel |

---

## Data Flow Architecture

### System Data Flow: Terminal → Quant Audit → Neural Studio

```
┌─────────────────────────────────────────────────────────────────────────┐
│                           EXTERNAL DATA SOURCES                         │
│  ─────────────────────────────────────────────────────────────────────  │
│  Market Data Feed  │  Social Media APIs  │  User Preferences           │
│  (WebSocket/REST)  │  (TikTok, X, etc)  │  (Zustand/Persist)          │
└────────────────────────────┬──────────────────────────────────────────┘
                             │
                             ▼
┌─────────────────────────────────────────────────────────────────────────┐
│                            API GATEWAY LAYER                            │
│  ─────────────────────────────────────────────────────────────────────  │
│  • Authentication (JWT/Session)                                         │
│  • Rate Limiting                                                         │
│  • Request Validation (Zod)                                             │
│  • Response Normalization                                                │
└────────────────────────────┬──────────────────────────────────────────┘
                             │
        ┌────────────────────┼────────────────────┐
        │                    │                    │
        ▼                    ▼                    ▼
┌───────────────┐   ┌───────────────┐   ┌───────────────┐
│  CORE QUANT   │   │   MARCUS V.   │   │  NEURAL       │
│  SERVICES     │   │   AI ENGINE   │   │  STUDIO       │
│  ──────────   │   │  ───────────  │   │  ──────────   │
│  • Market     │   │  • OpenAI     │   │  • ElevenLabs │
│    Aggregator │   │    GPT-4o     │   │    TTS        │
│  • Order Flow │   │  • Claude     │   │  • Video Gen  │
│  • Liquidity  │   │    Reasoning  │   │    (Veo/MJ)  │
│    Detector   │   │  • Prompt     │   │  • Social    │
│  • Price      │   │    Templates  │   │    Poster    │
│    Normalizer │   │  • Context    │   │              │
└───────┬───────┘   └───────┬───────┘   └───────┬───────┘
        │                   │                   │
        │   Quant Signal    │   Analysis JSON   │   Content Assets
        │   + Raw Data      │   + Narration     │   + Metadata
        │                   │                   │
        └───────────────────┼───────────────────┘
                            │
                            ▼
┌─────────────────────────────────────────────────────────────────────────┐
│                         REACT QUERY CACHE LAYER                          │
│  ─────────────────────────────────────────────────────────────────────  │
│  Queries:                                                               │
│  • ['market-data', symbol] → { price, volume, orderFlow }  (5s TTL)   │
│  • ['quant-analysis', tradeId] → { signal, rationale, metrics } (60s) │
│  • ['content-script', tradeId] → { prompt, audio, visuals } (5min)   │
│  • ['social-posts', campaignId] → { scheduled[], published[] }       │
└────────────────────────────┬──────────────────────────────────────────┘
                             │
                             ▼
┌─────────────────────────────────────────────────────────────────────────┐
│                              UI RENDERING LAYER                          │
│  ─────────────────────────────────────────────────────────────────────  │
│                                                                         │
│  ┌──────────────┐    ┌──────────────┐    ┌──────────────┐             │
│  │   Terminal    │───▶│ Quant Audit  │───▶│ Neural       │             │
│  │   (HoloCharts)│    │  (Marcus V.) │    │  Studio      │             │
│  └──────────────┘    └──────────────┘    └──────────────┘             │
│         │                   │                   │                      │
│         ▼                   ▼                   ▼                      │
│  • Live prices       • Trade timeline    • Script editor              │
│  • Volume profile    • SVG diagrams      • Audio preview               │
│  • P/L metrics       • AI narration      • Video preview                │
│  • Alerts            • Confidence score   • Queue status                │
│                                                                         │
└─────────────────────────────────────────────────────────────────────────┘
```

### Key Data Types

```typescript
// src/types/market.ts
interface MarketData {
  symbol: string;
  price: number;
  change24h: number;
  volume: number;
  orderFlow: {
    bidVolume: number;
    askVolume: number;
    imbalance: number;
  };
  timestamp: number;
}

// src/types/quant.ts
interface QuantSignal {
  id: string;
  symbol: string;
  type: 'long' | 'short' | 'neutral';
  entryPrice: number;
  stopLoss: number;
  takeProfit: number;
  confidence: number; // 0-1
  institutionalMetrics: {
    liquidityZones: LiquidityZone[];
    orderBlocks: OrderBlock[];
    fairValueGaps: FairValueGap[];
  };
  marcusNarrative: string; // AI-generated explanation
  tradeTimeline: TimelineEvent[];
}

// src/types/content.ts
interface ContentAsset {
  id: string;
  tradeId: string;
  platform: 'tiktok' | 'reels' | 'shorts' | 'x';
  stage: 'draft' | 'rendering' | 'queued' | 'published';
  script: {
    hook: string;
    body: string;
    cta: string;
  };
  audioUrl?: string;
  videoUrl?: string;
  thumbnailUrl?: string;
  metadata: {
    duration: number;
    hashtags: string[];
    scheduledAt?: Date;
    publishedAt?: Date;
  };
}
```

---

## API Integration Plan

### Backend Architecture (Phase 2+)

```
┌─────────────────────────────────────────────────────────────────────────┐
│                         ETHERAI BACKEND STACK                            │
├─────────────────────────────────────────────────────────────────────────┤
│                                                                         │
│   ┌─────────────┐    ┌─────────────┐    ┌─────────────┐                │
│   │  Next.js /  │    │   FastAPI   │    │   FastAPI   │                │
│   │   Next.js   │    │  (Python)   │    │  (Python)   │                │
│   │  Frontend   │    │  Quant Srv  │    │  Content    │                │
│   │   (App/)    │    │             │    │   Svc       │                │
│   └──────┬──────┘    └──────┬──────┘    └──────┬──────┘                │
│          │                  │                  │                        │
│          └──────────────────┼──────────────────┘                        │
│                             │                                           │
│                             ▼                                           │
│                    ┌─────────────────┐                                  │
│                    │   API GATEWAY   │                                  │
│                    │  (Kong/Traefik) │                                  │
│                    └────────┬────────┘                                  │
│                             │                                           │
│          ┌──────────────────┼──────────────────┐                        │
│          │                  │                  │                        │
│          ▼                  ▼                  ▼                        │
│   ┌─────────────┐    ┌─────────────┐    ┌─────────────┐                │
│   │ PostgreSQL  │    │    Redis    │    │    S3/GCS   │                │
│   │  Database   │    │   Cache     │    │   Storage   │                │
│   └─────────────┘    └─────────────┘    └─────────────┘                │
│                                                                         │
└─────────────────────────────────────────────────────────────────────────┘
```

### Microservice: Quant Engine

**Tech Stack**: FastAPI + Python 3.12+

**Responsibilities**:
- Aggregate market data from multiple feeds
- Calculate Smart Money Concepts metrics
- Execute ML models for signal generation
- Interface with Marcus V. LLM

**Endpoints**:

```
GET  /api/v1/market/{symbol}
     → { price, volume, orderFlow, bidAsk }

GET  /api/v1/quant/signal/{tradeId}
     → { signal, confidence, metrics, narrative }

POST /api/v1/quant/analyze
     Body: { symbol, timeframe, entryCriteria }
     → { signals[], recommendations[] }

GET  /api/v1/quant/marcus/{tradeId}
     → { narrative, explanation, confidence }

POST /api/v1/quant/backtest
     Body: { strategy, startDate, endDate }
     → { results, sharpe, maxDrawdown }
```

### Microservice: Content Engine

**Tech Stack**: FastAPI + Python 3.12+

**Responsibilities**:
- Generate viral scripts from quant signals
- Orchestrate ElevenLabs TTS pipeline
- Manage video generation jobs
- Handle social media API scheduling

**Endpoints**:

```
POST /api/v1/content/generate
     Body: { tradeId, platform, style }
     → { script, estimatedDuration }

POST /api/v1/content/tts
     Body: { script, voiceId, settings }
     → { audioUrl }

POST /api/v1/content/video
     Body: { audioUrl, visuals[], scenes[] }
     → { videoUrl, thumbnailUrl, duration }

GET  /api/v1/content/render/{assetId}
     → { status, previewUrl }

POST /api/v1/content/queue
     Body: { assetId, platform, scheduledAt }
     → { jobId, status }

GET  /api/v1/content/jobs/{jobId}
     → { status, progress, result }
```

### External API Integrations

#### 1. OpenAI / Anthropic (Phase 2)

```typescript
// src/services/api/marcus.ts
interface MarcusConfig {
  provider: 'openai' | 'anthropic';
  model: 'gpt-4o' | 'claude-3-5-sonnet';
  temperature: number; // 0.1 - 0.3 for analytical
  maxTokens: number;    // 2000-4000 for detailed analysis
  systemPrompt: string; // Domain-specific instructions
}

const marcusSystemPrompt = `
You are Marcus V., a senior quantitative analyst with 20 years of experience 
at Goldman Sachs and Citadel. You specialize in:

1. Smart Money Concepts (SMC) analysis
2. Institutional order flow detection
3. Liquidity pool identification
4. Dark pool analytics

For each trade signal, provide:
- Clear entry/exit rationale
- Institutional level analysis
- Risk assessment
- Trade management tips

Always use precise mathematical notation. Be direct, confident, and institutional.
`;
```

**Rate Limits & Costs**:
- OpenAI GPT-4o: $5/1M tokens input, $15/1M tokens output
- Anthropic Claude: $3/1M tokens input, $15/1M tokens output
- Estimated usage: ~50K tokens/trade analysis

#### 2. ElevenLabs (Phase 3)

```typescript
// src/services/api/elevenlabs.ts
interface ElevenLabsConfig {
  apiKey: string;
  voiceId: string; // Custom voice cloning or preset
  model: 'eleven_monolingual_v1' | 'eleven_multilingual_v2';
  voiceSettings: {
    stability: number;        // 0-1
    similarityBoost: number;   // 0-1
    style: number;            // 0-1
    useSpeakerBoost: boolean;
  };
}

// API Endpoint: POST https://api.elevenlabs.io/v1/text-to-speech/{voice_id}
interface TTSRequest {
  text: string;
  model_id: string;
  voice_settings: VoiceSettings;
}

// Supported voices (Financial Professional Persona)
const VOICE_PROFILES = {
  marcus: 'EXAVITQu4vr4xnSDxMaL', // Deep authoritative male
  sarah: 'AZnzlk1XvdvUeBnXmlld',  // Professional female
  custom: 'YOUR_CLONED_VOICE_ID'  // For brand consistency
};
```

**Rate Limits**: 
- Starter: 10K chars/month
- Pro: 100K chars/month ($22/month)
- Scale: 500K chars/month ($99/month)

#### 3. Video Generation (Phase 3)

```typescript
// src/services/api/video-gen.ts
interface VideoGenConfig {
  provider: 'veo' | 'midjourney' | 'runway' | 'pika';
  
  // Veo (Google)
  veo: {
    model: 'veo-2.0';
    aspectRatio: '16:9' | '9:16' | '1:1';
    duration: 8 | 16; // seconds
  };
  
  // Midjourney (via API - needs Make.com bridge)
  midjourney: {
    promptTemplate: string;
    style: 'realistic' | 'artistic' | 'financial';
  };
}

// Video scene templates for financial content
const SCENE_TEMPLATES = {
  chartIntro: {
    prompt: 'Cinematic 4K footage of trading screens with {symbol} chart, neon indicators, cyberpunk aesthetic',
    duration: 3,
    transition: 'fade'
  },
  priceAction: {
    prompt: 'Close-up of {symbol} candlestick pattern forming, {pattern} signal highlighted in {color}',
    duration: 5,
    transition: 'cut'
  },
  callToAction: {
    prompt: 'Professional trading setup with "Follow for daily signals" text overlay, {platform} format',
    duration: 3,
    transition: 'slide'
  }
};
```

#### 4. Social Media Automation (Phase 4)

```typescript
// src/services/api/social.ts
interface SocialConfig {
  platforms: {
    tiktok: {
      accessToken: string;
      accountId: string;
    };
    instagram: {
      accessToken: string;
      accountId: string;
    };
    youtube: {
      apiKey: string;
      channelId: string;
    };
    x: {
      apiKey: string;
      apiSecret: string;
      accessToken: string;
      accessSecret: string;
    };
  };
}

// Posting capabilities by platform
const PLATFORM_CAPABILITIES = {
  tiktok: {
    maxDuration: 60, // seconds (creator account)
    maxDurationPro: 180,
    aspectRatio: '9:16',
    captionMaxLength: 2200,
    hashtags: 100
  },
  instagram: {
    maxDuration: 90, // Reels
    aspectRatio: '1.91:1 to 4:5',
    captionMaxLength: 2200,
    hashtags: 30
  },
  youtube: {
    maxDuration: 60, // Shorts
    aspectRatio: '9:16',
    titleMaxLength: 100,
    hashtags: 15
  },
  x: {
    maxDuration: 140, // seconds (native video)
    captionMaxLength: 280,
    hashtags: 10
  }
};
```

### Automation Pipeline (Make.com / Zapier)

```
┌─────────────────────────────────────────────────────────────────────────┐
│                    SWARM BROADCAST WORKFLOW                              │
│                                                                         │
│  ┌─────────────┐                                                        │
│  │ Quant       │                                                        │
│  │ Signal      │                                                        │
│  │ Generated   │                                                        │
│  └──────┬──────┘                                                        │
│         │                                                               │
│         ▼                                                               │
│  ┌─────────────┐     ┌─────────────┐                                   │
│  │ Content     │────▶│ Script      │                                   │
│  │ Trigger     │     │ Generator   │                                   │
│  └─────────────┘     └──────┬──────┘                                   │
│                             │                                           │
│         ┌───────────────────┼───────────────────┐                        │
│         │                   │                   │                        │
│         ▼                   ▼                   ▼                        │
│  ┌─────────────┐     ┌─────────────┐     ┌─────────────┐               │
│  │ ElevenLabs  │     │ Midjourney  │     │ CapCut/     │               │
│  │ TTS         │     │ Visuals     │     │ Premiere    │               │
│  └──────┬──────┘     └──────┬──────┘     └──────┬──────┘               │
│         │                   │                   │                        │
│         └───────────────────┼───────────────────┘                        │
│                             │                                           │
│                             ▼                                           │
│                    ┌─────────────────┐                                  │
│                    │ Video Assembly  │                                  │
│                    │ (ffmpeg/composer)│                                  │
│                    └────────┬────────┘                                  │
│                             │                                           │
│         ┌───────────────────┼───────────────────┐                        │
│         │                   │                   │                        │
│         ▼                   ▼                   ▼                        │
│  ┌─────────────┐     ┌─────────────┐     ┌─────────────┐               │
│  │  TikTok     │     │   Reels     │     │   X/Twitter │               │
│  │  Posting    │     │   Posting   │     │   Posting   │               │
│  └─────────────┘     └─────────────┘     └─────────────┘               │
│                                                                         │
│  Total Pipeline Time: ~15-20 minutes per video batch                   │
└─────────────────────────────────────────────────────────────────────────┘
```

---

## Development Phases

### Phase 1: UI Stabilization & Vercel Deploy (Current)

**Objective**: Establish production-ready frontend foundation

**Deliverables**:
- [x] NexusLayout with responsive navigation
- [x] HoloChartsView with Recharts integration
- [x] QuantAuditView with Marcus V. simulation
- [x] NeuralStudioView framework
- [ ] MetricCard refinements
- [ ] Mobile responsive polish
- [ ] Dark mode / theme system
- [ ] Performance audit (Lighthouse > 90)
- [ ] Vercel deployment pipeline
- [ ] CI/CD with GitHub Actions

**Timeline**: 2-3 weeks

**Success Metrics**:
- Lighthouse Performance: ≥90
- Lighthouse Accessibility: ≥95
- First Contentful Paint: <1.5s
- Bundle size: <200KB gzipped

---

### Phase 2: Real LLM Integration (Marcus V.)

**Objective**: Connect production LLMs for institutional analysis

**Deliverables**:
- [ ] Backend API (FastAPI)
- [ ] Database schema (PostgreSQL)
- [ ] Marcus V. OpenAI integration
- [ ] Marcus V. Claude integration
- [ ] Prompt templates library
- [ ] Context management system
- [ ] Rate limiting & caching
- [ ] Real market data feed (Alpaca/IEX/Polygon)
- [ ] Quant signal generation
- [ ] User authentication (Clerk/NextAuth)

**Timeline**: 4-6 weeks

**Technical Decisions**:
```typescript
// Context window management
const CONTEXT_STRATEGY = {
  maxHistory: 10,        // Keep last 10 trades in context
  summaryMode: true,     // Summarize older trades
  prioritySignals: 5,    // Focus on top 5 signals
  refreshInterval: 300   // 5 min cache
};

// Model routing
const MODEL_ROUTING = {
  quickAnalysis: 'gpt-4o-mini',     // <$0.01/trade
  deepAnalysis: 'gpt-4o',           // ~$0.05/trade
  complexReasoning: 'claude-3-5',   // ~$0.10/trade
};
```

---

### Phase 3: Multimodal Pipeline

**Objective**: Complete audio-visual generation pipeline

**Deliverables**:
- [ ] ElevenLabs integration
- [ ] Custom voice cloning
- [ ] Script-to-audio pipeline
- [ ] Visual generation integration (Veo/MJ)
- [ ] Video assembly service
- [ ] Content preview system
- [ ] Quality assurance checks
- [ ] CDN for media assets
- [ ] Storage management (S3/GCS)

**Timeline**: 6-8 weeks

**Cost Estimation (Per Video)**:
```
TTS (60s audio):     ~$0.02
Visuals (10 scenes): ~$0.50
Video assembly:      ~$0.05
───────────────────────────
Total per video:     ~$0.57
At 20 videos/day:    ~$11.40/day ≈ $342/month
```

---

### Phase 4: Swarm Broadcast Automation

**Objective**: Full autonomous social media deployment

**Deliverables**:
- [ ] Make.com/Zapier workflows
- [ ] TikTok API integration
- [ ] Instagram Graph API integration
- [ ] YouTube Data API integration
- [ ] X/Twitter API v2 integration
- [ ] Scheduling system
- [ ] Analytics dashboard
- [ ] Performance tracking
- [ ] A/B testing framework
- [ ] Viral optimization loop

**Timeline**: 4-6 weeks

**Scaling Targets**:
```
Month 1: 20 videos/day → 600 videos/month
Month 3: 50 videos/day → 1,500 videos/month
Month 6: 100 videos/day → 3,000 videos/month
```

---

## Security & Compliance

### Security Measures

```typescript
// Environment variable protection
const SECURITY_CONFIG = {
  // Never expose these in client bundle
  serverOnly: [
    'DATABASE_URL',
    'OPENAI_API_KEY',
    'ELEVENLABS_API_KEY',
    'SOCIAL_MEDIA_SECRETS',
  ],
  
  // Client-safe variables
  publicEnv: [
    'NEXT_PUBLIC_APP_URL',
    'NEXT_PUBLIC_VERCEL_URL',
  ],
  
  // API rate limiting
  rateLimits: {
    api: '100 req/min',
    contentGen: '10 req/min',
    tts: '20 req/min',
  },
  
  // Content Security Policy
  csp: {
    defaultSrc: "'self'",
    scriptSrc: "'self' 'unsafe-inline'",
    styleSrc: "'self' 'unsafe-inline' https://fonts.googleapis.com",
    imgSrc: "'self' data: https: blob:",
    connectSrc: "'self' https://api.openai.com https://api.elevenlabs.io",
    fontSrc: "'self' https://fonts.gstatic.com",
  }
};
```

### Data Privacy

| Data Type | Storage | Retention | Compliance |
|-----------|---------|-----------|------------|
| User Data | PostgreSQL (encrypted) | 7 years | GDPR |
| Trade History | PostgreSQL (encrypted) | 7 years | FINRA, SEC |
| Content Assets | S3/GCS (encrypted) | 2 years | Platform TOS |
| API Logs | Datadog/CloudWatch | 90 days | SOC 2 |

### API Key Management

```bash
# .env.example (template)
# Copy this to .env.local and fill in real values
# NEVER commit .env or .env.local to git

# AI Services
OPENAI_API_KEY=sk-proj-...
ANTHROPIC_API_KEY=sk-ant-...

# Text-to-Speech
ELEVENLABS_API_KEY=...
ELEVENLABS_VOICE_ID=...

# Social Media
TIKTOK_ACCESS_TOKEN=...
INSTAGRAM_ACCESS_TOKEN=...
YOUTUBE_API_KEY=...
X_API_KEY=...
X_API_SECRET=...
X_ACCESS_TOKEN=...
X_ACCESS_SECRET=...

# Infrastructure
DATABASE_URL=postgresql://...
REDIS_URL=redis://...
S3_BUCKET=etherai-assets
AWS_ACCESS_KEY_ID=...
AWS_SECRET_ACCESS_KEY=...
```

---

## Performance Optimization

### Bundle Optimization

```typescript
// vite.config.ts optimizations
export default defineConfig({
  build: {
    target: 'es2020',
    minify: 'terser',
    rollupOptions: {
      output: {
        manualChunks: {
          'vendor-react': ['react', 'react-dom'],
          'vendor-charts': ['recharts'],
          'vendor-ui': ['@radix-ui/react-dialog', '@radix-ui/react-dropdown-menu'],
        },
      },
    },
    chunkSizeWarningLimit: 500, // KB
  },
  
  optimizeDeps: {
    include: ['react', 'react-dom', 'recharts'],
  },
});
```

### Runtime Performance

| Metric | Target | Strategy |
|--------|--------|----------|
| LCP | <2.5s | SSR, image optimization |
| FID | <100ms | Code splitting, defer non-critical |
| CLS | <0.1 | Reserved space for dynamic content |
| TTI | <3.5s | Lazy loading, service workers |

### Caching Strategy

```typescript
// React Query cache configuration
const CACHE_CONFIG = {
  defaultOptions: {
    queries: {
      staleTime: 60 * 1000,        // 1 minute
      gcTime: 5 * 60 * 1000,        // 5 minutes
      refetchOnWindowFocus: false,
      retry: 2,
    },
  },
  
  specificCaches: {
    'market-data': {
      staleTime: 5 * 1000,           // 5 seconds (real-time)
      refetchInterval: 5 * 1000,
    },
    'quant-analysis': {
      staleTime: 60 * 1000,          // 1 minute
    },
    'content-script': {
      staleTime: 5 * 60 * 1000,      // 5 minutes
    },
  },
};
```

### Image & Media Optimization

```typescript
// next.config.js / vite.config.ts
export default {
  images: {
    formats: ['image/avif', 'image/webp'],
    sizes: '(max-width: 768px) 100vw, 50vw',
    quality: 80,
    minimumCacheTTL: 60 * 60 * 24 * 30, // 30 days
  },
  
  media: {
    video: {
      formats: ['video/mp4', 'video/webm'],
      compression: true,
      adaptiveStreaming: true, // HLS/DASH
    },
    audio: {
      formats: ['audio/mp4', 'audio/mpeg'],
      quality: 'medium', // Balance quality/size for TTS
    },
  },
};
```

---

## Appendix

### Glossary

| Term | Definition |
|------|------------|
| **SMC** | Smart Money Concepts - Framework for tracking institutional trading |
| **Liquidity Sweep** | Price movement that triggers stop orders before reversing |
| **Order Block** | Area where institutional orders were filled |
| **Fair Value Gap** | Price area not traded, likely to be revisited |
| **Dark Pool** | Private exchange for institutional order flow |
| **Marcus V.** | AI agent persona for quantitative analysis |

### References

- [Smart Money Concepts](https://www.tradingview.com/support/solutions/47000592348)
- [ElevenLabs API Docs](https://docs.elevenlabs.io)
- [OpenAI API](https://platform.openai.com/docs)
- [shadcn/ui](https://ui.shadcn.com)
- [TanStack Query](https://tanstack.com/query)

---

**Document Version**: 1.0  
**Last Updated**: 2025  
**Maintainer**: Lead Technical Architect  
**Status**: Active Development
