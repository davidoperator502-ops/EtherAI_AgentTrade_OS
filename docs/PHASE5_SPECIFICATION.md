# EtherAI AgentTrade OS - Fase 5: Sistema Multi-Agente Autónomo

## 1. Visión General de la Arquitectura

```
┌─────────────────────────────────────────────────────────────────────────────────────────────┐
│                           ETHERAI AGENTTRADE OS - FASE 5                                  │
│                        Sistema Multi-Agente Autónomo v1.0                                 │
├─────────────────────────────────────────────────────────────────────────────────────────────┤
│                                                                                             │
│  ┌──────────────────────────────────────────────────────────────────────────────────┐   │
│  │                        ORQUESTADOR CENTRAL (LangGraph/BullMQ)                      │   │
│  │                    Event Bus con Redis Streams + Pub/Sub                            │   │
│  └────────────────────────────────┬───────────────────────────────────────────────────┘   │
│                                   │                                                           │
│          ┌────────────┬───────────┼───────────┬────────────┐                              │
│          ▼            ▼           ▼           ▼            ▼                              │
│  ┌─────────────┐ ┌──────────┐ ┌────────┐ ┌───────────┐ ┌────────────┐                     │
│  │  SCOUT     │ │ ANALYST │ │ RISK   │ │ EXECUTOR  │ │ OPTIMIZER  │  SENTINEL         │
│  │  AGENT    │ │ AGENT   │ │ AGENT  │ │ AGENT     │ │ (GROK)     │  (Health)         │
│  │  (Detect) │ │ (Macro) │ │ (Risk) │ │ (Exec)    │ │ (AI Opt)   │  (Monitor)       │
│  └─────┬──────┘ └────┬────┘ └────┬────┘ └────┬───────┘ └──────┬─────┘  ┌────┐      │
│        │             │            │            │                │         │    │      │
│        │    ◄────────┼────────────┼────────────┼────────────────┼─────────┘    │      │
│        │             │            │            │                │              │         │
│  ┌─────┴────────────┴────────────┴────────────┴────────────────┴──────────────┘    │
│  │                              STACK COMPARTIDO                                         │
│  │  ┌─────────────┐ ┌────��─────┐ ┌────────────┐ ┌────────────┐ ┌─────────────┐          │
│  │  │ OrderBook  │ │ Redis   │ │ Prometheus │ │ Depth     │ │ Cache     │          │
│  │  │ Level 2   │ │ Cache   │ │ Metrics   │ │ Stream    │ │ Multi-L.  │          │
│  │  └───────────┘ └─────────┘ └───────────┘ └───────────┘ └───────────┘          │
│  └──────────────────────────────────────────────────────────────────────────────────────┘    │
│                                                                                             │
└─────────────────────────────────────────────────────────────────────────────────────────────┘
```

### Flujo de Datos

1. **Scout Agent** → Detecta oportunidades → Publica `SIGNAL_DETECTED`
2. **Analyst Agent** → Valida contexto macro → Publica `ANALYSIS_COMPLETE`  
3. **Risk Agent** → Calcula risk/sizing → Publica `RISK_APPROVED`
4. **Optimizer Agent** (Grok) → Backtest rápido → Publica `OPTIMIZATION_RESULT`
5. **Executor Agent** → Ejecuta orden → Publica `ORDER_EXECUTED`
6. **Sentinel Agent** → Monitorea salud → Recovers si es necesario

### Comunicación Event-Driven

- **Redis Pub/Sub**: Canales para mensajes críticos (`SIGNAL_DETECTED`, `ORDER_EXECUTED`, `KILL_SWITCH`)
- **Redis Streams**: Buffer de eventos para audit trail y replay
- **Redis Keys**: Estado compartido (`state:agent:*`, `state:position:*`)

---

## 2. Definición Detallada de los 6 Agentes

### 2.1 SCOUT AGENT (Evolucionado)

|Rol|Detección de oportunidades con Order Flow + Depth Stream|

|Input|Output|

|--- | --- |

|- MiniTicker WebSocket (Binance)- Depth Stream Level 2- Config warRoom (Redis)- HOT_TARGETS channel|- `SIGNAL_DETECTED` event- Target list actualizada|

```javascript
// backend/src/agents/scoutAgent.js (existing - evolucionado)
const CHANNELS = {
  OUTPUT: 'SIGNAL_DETECTED',  // Scout → Orchestrator
  TELEMETRY: 'SCOUT_TELEMETRY'
};

const STATE_KEYS = {
  TARGETS: 'scout:active_targets',
  CONFIG: 'scout:config'
};
```

**Frecuencia**: Continuous (WebSocket), Publishing cada 10-30 segundos cuando hay targets.

**Evolución requerida**:
- Publicar eventos estructurados con confidence score
- Integrar con OrderFlowAnalyzer existente
- Agregar timestamp + reasoning a cada señal

---

### 2.2 ANALYST AGENT (Nuevo)

|Rol|Análisis de contexto macroeconómico, régimen de mercado y correlaciones|

|Input|Output|

|--- | --- |

|- Historia de precios (Redis)- Regimes (Redis)- Señales del Scout- Market data externo|- `ANALYSIS_COMPLETE` event- Regime actual- Correlations matrix|

```javascript
// backend/src/agents/analystAgent.js (NUEVO)
const REGIMES = {
  TRENDING_UP: 'TRENDING_UP',
  TRENDING_DOWN: 'TRENDING_DOWN',
  RANGING: 'RANGING',
  VOLATILE: 'VOLATILE',
  LOW_VOLATILITY: 'LOW_VOLATILITY'
};

const CHANNELS = {
  INPUT: 'SIGNAL_DETECTED',      // From Scout
  OUTPUT: 'ANALYSIS_COMPLETE',  // To Orchestrator
  REGIME_UPDATE: 'REGIME_UPDATED'
};

const FUNCTIONS = {
  detectRegime: 'RegimeDetector.detectRegime()',  // existing
  analyzeCorrelations: 'Correlator.analyze()',  // new
  macroContext: 'MacroAnalyzer.getContext()'  // new
};
```

**Frecuencia**: Cada señal del Scout analizada en <100ms.

**Funciones requeridas**:
- Usar `regimeDetector.js` existente
- Detectar correlaciones BTC/ETH
- Score de confianza ajustado por régimen

---

### 2.3 RISK & COMPLIANCE AGENT (Evolucionado de riskManager.js)

|Rol|Calcular position sizing, stop-loss dinámico, drawdown real-time, kill-switch|

|Input|Output|

|--- | --- |

|- Señal analizada- Portfolio actual- Configuración de riesgo- Historial de trades|- `RISK_APPROVED` o `RISK_REJECTED`- Position size calculado- Stop-loss levels- `EXECUTE_CLOSE` si SL alcanzado|

```javascript
// backend/src/agents/riskAgent.js (renamed from riskManager.js)
const CHANNELS = {
  INPUT: 'ANALYSIS_COMPLETE',   // From Analyst
  OUTPUT: 'RISK_DECISION',     // To Orchestrator
  EXECUTE_CLOSE: 'EXECUTE_CLOSE',  // Emergency exit
  CONFIG: 'WAR_ROOM_CONFIG'
};

const STATE_KEYS = {
  POSITIONS: 'risk:positions',
  DRAWDOWN: 'risk:drawdown',
  EXPOSURE: 'risk:exposure',
  LIMITS: 'risk:limits'
};

const FUNCTIONS = {
  calculatePositionSize: 'RiskCalculator.calculate()',  // existing
  checkDrawdown: 'RiskEngine.checkDrawdown()',  // existing
  trailStop: 'riskManager.updateTrailingStop()',  // existing
  killSwitch: 'EmergencyAlertSystem.trigger()'  // existing
};
```

**Frecuencia**: Cada señal analizada + cada tick de mercado (para trailing stop).

**Parámetros de Riesgo**:
- Max drawdown: configurable (default 10%)
- Risk per trade: % del capital (default 2%)
- Max posiciones simultáneas: 5
- Trailing stop: ATR-based dinámico

---

### 2.4 EXECUTOR AGENT (Nuevo | Basado en exchangeEngine.js)

|Rol|Ejecutar órdenes reales (o paper) con mínima latencia|

|Input|Output|

|--- | --- |

|- Orden aprobada por Risk- Price feed (Redis)- Execution mode (LIVE/PAPER)|- `ORDER_EXECUTED` event- Order result- Latency metrics|

```javascript
// backend/src/agents/executorAgent.js (nuevo | based on exchangeEngine.js)
const CHANNELS = {
  INPUT: 'RISK_DECISION',     // From Risk
  OUTPUT: 'ORDER_EXECUTED',   // To Orchestrator + Logging
  ORDER_REQUEST: 'ORDER_REQ'
};

const FUNCTIONS = {
  executeOrder: 'exchangeEngine.executeOrder()',  // existing
  getBalance: 'exchangeEngine.getBalance()',    // existing
  recordLatency: 'prometheus.recordOrderLatency()'  // existing
};

const EXECUTION_MODES = {
  PAPER: 'PAPER',
  LIVE: 'LIVE'
};
```

**Frecuencia**: On-demand cuando RiskAgent aprueba.

**Consideraciones de latencia**:
- WebSocket vs HTTP para fills
- Order types: MARKET, LIMIT, STOP_LOSS
- Slippage estimation
- Latency metrics publicadas en Prometheus

---

### 2.5 OPTIMIZER AGENT (Grok-Powered | Nuevo)

|Rol|Backtest en vivo, optimizar parámetros, proponer mejoras de estrategia cada 4-12h|

|Input|Output|

|--- | --- |

|-Historia de trades (Redis)- Métricas Prometheus- Señales generadas- Performance por símbolo|- `OPTIMIZATION_RESULT`- Nuevos parámetros recomendados- New strategy proposals|

```javascript
// backend/src/agents/optimizerAgent.js (NUEVO | Grok-powered)
const GROK_API = process.env.GROK_API_KEY;
const CHANNELS = {
  OUTPUT: 'OPTIMIZATION_RESULT',
  STRATEGY_UPDATE: 'STRATEGY_UPDATE',
  TELEMETRY: 'OPTIMIZER_TELEMETRY'
};

const STATE_KEYS = {
  STRATEGIES: 'optimizer:strategies',
  PERFORMANCE: 'optimizer:performance',
  BACKTESTS: 'optimizer:backtests'
};

const FUNCTIONS = {
  grokAnalyze: 'Grok SDK for strategy analysis',
  backtest: 'BacktesterEngine.runBacktest()',  // existing
  optimizeParams: 'ParameterOptimizer.optimize()',
  generateStrategy: 'StrategyGenerator.generate()'
};
```

**Frecuencia**: Cada 4-12 horas (configurable) + on-demand.

**Proceso**:
1. Recolectar últimos trades/señales
2. Llamar a Grok API con contexto
3. Grok sugiere optimizaciones
4. Validar con backtest rápido
5. Publicar recomendaciones (human approval)

---

### 2.6 SENTINEL AGENT (Evolucionado de healthSentinel.js)

|Rol|Monitorear salud del sistema, métricas Prometheus, activar self-healing|

|Input|Output|

|--- | --- |

|- Prometheus metrics- Health check results- Agent heartbeats- System state|- `HEALTH_ALERT` events- Self-healing actions- `AGENT_RESTART` commands|

```javascript
// backend/src/agents/sentinelAgent.js (renamed from healthSentinel.js)
const CHANNELS = {
  OUTPUT: 'HEALTH_ALERT',
  AGENT_COMMAND: 'AGENT_COMMAND',
  SYSTEM_STATUS: 'SYSTEM_STATUS'
};

const STATE_KEYS = {
  AGENT_HEARTBEATS: 'sentinel:agent_heartbeats',
  HEALTH_HISTORY: 'sentinel:health_history',
  RECOVERY_ACTIONS: 'sentinel:recovery'

};

const FUNCTIONS = {
  checkHealth: 'healthSentinel.performHealthCheck()',  // existing
  getPrometheusMetrics: 'prometheus.getMetrics()',
  recoverAgent: 'AgentManager.restart()',
  killSwitch: 'GlobalKillSwitch.trigger()'
};

const ALERT_LEVELS = {
  INFO: 'INFO',
  WARNING: 'WARNING',
  CRITICAL: 'CRITICAL',
  EMERGENCY: 'EMERGENCY'
};
```

**Frecuencia**: Continuous (heartbeat cada 10s) + health check cada 30s.

**Self-healing capabilities**:
- Restart de agentes caídos
- Reconexión de WebSocket
- Fallback a modo conservador
- Kill switch selectivo por agente

---

## 3. Motor de Orquestación Recomendado

### 3.1 Arquitectura de Orquestación

```
┌─────────────────────────────────────────────────────────────────┐
│              ORCHESTRATION LAYER                                │
├─────────────────────────────────────────────────────────────────┤
│                                                                  │
│  ┌─────────────────────────────────────────────────────────┐    │
│  │              LangGraph State Machine                        │    │
│  │   States: IDLE → SCOUTING → ANALYZING → RISK_CHECK →   │    │
│  │          EXECUTING → MONITORING → COMPLETE             │    │
│  │            (or REJECTED / ERROR / TIMEOUT)           │    │
│  └─────────────────────────────────────────────────────────┘    │
│                                                                  │
│  ┌─────────────────────────────────────────────────────────┐    │
│  │              Event Bus (Redis Streams + Pub/Sub)       │    │
│  │   - Streams: agent:events, agent:audit                  │    │
│  │   - Pub/Sub: SIGNAL_*, ORDER_*, RISK_*, HEALTH_*       │    │
│  └─────────────────────────────────────────────────────────┘    │
│                                                                  │
│  ┌─────────────────────────────────────────────────────────┐    │
│  │              Decision Log (Immutable)                   │    │
│  │   - Redis: state:decisions:{trade_id}                  │    │
│  │   - File: data/audit-logs.json                          │    │
│  └─────────────────────────────────────────────────────────┘    │
│                                                                  │
└─────────────────────────────────────────────────────────────────┘
```

### 3.2 Código Base de Inicialización

```javascript
// backend/src/orchestrator/agentOrchestrator.js (NUEVO)
import Redis from 'ioredis';
import { EventEmitter } from 'events';

const REDIS_HOST = process.env.REDIS_HOST || '127.0.0.1';
const REDIS_PORT = process.env.REDIS_PORT || 6379;

const CHANNELS = {
  SIGNAL_DETECTED: 'SIGNAL_DETECTED',
  ANALYSIS_COMPLETE: 'ANALYSIS_COMPLETE',
  RISK_DECISION: 'RISK_DECISION',
  ORDER_EXECUTED: 'ORDER_EXECUTED',
  HEALTH_ALERT: 'HEALTH_ALERT',
  KILL_SWITCH: 'KILL_SWITCH',
  SYSTEM_STATUS: 'SYSTEM_STATUS'
};

const STREAMS = {
  EVENTS: 'agent:events',
  AUDIT: 'agent:audit'
};

class AgentOrchestrator extends EventEmitter {
  constructor() {
    super();
    this.redis = null;
    this.subscriber = null;
    this.state = 'IDLE';
    this.currentTrade = null;
    this.agents = new Map();
    this.decisionHistory = [];
    this.isRunning = false;
    this.killSwitchEngaged = false;
    this.humanInLoop = false;
  }

  async initialize() {
    this.redis = new Redis({
      host: REDIS_HOST,
      port: REDIS_PORT,
      maxRetriesPerRequest: 3,
      retryStrategy: (times) => Math.min(times * 200, 2000),
      enableReadyCheck: true,
      lazyConnect: true
    });

    this.subscriber = this.redis.duplicate();

    await this.redis.connect();
    await this.subscriber.subscribe(
      CHANNELS.SIGNAL_DETECTED,
      CHANNELS.ANALYSIS_COMPLETE,
      CHANNELS.RISK_DECISION,
      CHANNELS.HEALTH_ALERT,
      CHANNELS.KILL_SWITCH,
      CHANNELS.SYSTEM_STATUS
    );

    this.subscriber.on('message', this.handleMessage.bind(this));

    this.setupHeartbeat();
    this.setupStateMachine();

    console.log('[ORCHESTRATOR] ✅ Sistema de orquestación inicializado');
    this.emit('INITIALIZED');
  }

  async handleMessage(channel, message) {
    if (this.killSwitchEngaged) {
      console.log('[ORCHESTRATOR] 🔴 Kill switch activo, ignorando mensaje:', channel);
      return;
    }

    try {
      const data = JSON.parse(message);
      
      switch (channel) {
        case CHANNELS.SIGNAL_DETECTED:
          await this.processSignalDetected(data);
          break;
        case CHANNELS.ANALYSIS_COMPLETE:
          await this.processAnalysisComplete(data);
          break;
        case CHANNELS.RISK_DECISION:
          await this.processRiskDecision(data);
          break;
        case CHANNELS.HEALTH_ALERT:
          await this.handleHealthAlert(data);
          break;
        case CHANNELS.KILL_SWITCH:
          await this.processKillSwitch(data);
          break;
        case CHANNELS.SYSTEM_STATUS:
          this.handleSystemStatus(data);
          break;
      }

      await this.logDecision(channel, data);
    } catch (err) {
      console.error('[ORCHESTRATOR] Error procesando mensaje:', err.message);
      this.emit('ERROR', { channel, error: err });
    }
  }

  async processSignalDetected(data) {
    if (this.state !== 'IDLE') {
      console.log('[ORCHESTRATOR] ⚠️ Sistema ocupado, señal en cola');
      return;
    }

    this.transitionTo('SCOUTING');
    this.currentTrade = {
      signal: data,
      tradeId: `trade-${Date.now()}-${Math.random().toString(36).substr(2, 6)}`,
      timestamp: Date.now(),
      reasoning: []
    };

    this.currentTrade.reasoning.push({
      step: 'SCOUT',
      agent: 'scout',
      timestamp: Date.now(),
      data
    });

    console.log('[ORCHESTRATOR] 📡 Señal recibida:', data.symbol);

    if (this.humanInLoop) {
      await this.requestHumanApproval(data);
      return;
    }

    await this.proceedToAnalysis();
  }

  async proceedToAnalysis() {
    this.transitionTo('ANALYZING');
    
    await this.redis.publish(CHANNELS.SIGNAL_DETECTED, JSON.stringify({
      ...this.currentTrade.signal,
      tradeId: this.currentTrade.tradeId
    }));

    console.log('[ORCHESTRATOR] 📊 Enviando a Analyst Agent');
  }

  async processAnalysisComplete(data) {
    if (!this.currentTrade || this.state !== 'ANALYZING') return;

    this.currentTrade.analysis = data;
    this.currentTrade.reasoning.push({
      step: 'ANALYSIS',
      agent: 'analyst',
      timestamp: Date.now(),
      data
    });

    if (!data.confirmed) {
      this.transitionTo('REJECTED');
      console.log('[ORCHESTRATOR] ❌ Análisis rechazado');
      await this.cleanup();
      return;
    }

    console.log('[ORCHESTRATOR] ✅ Análisis confirmado, enviando a Risk Agent');
    await this.proceedToRiskCheck();
  }

  async proceedToRiskCheck() {
    this.transitionTo('RISK_CHECK');

    await this.redis.publish(CHANNELS.ANALYSIS_COMPLETE, JSON.stringify({
      ...this.currentTrade,
      tradeId: this.currentTrade.tradeId
    }));

    console.log('[ORCHESTRATOR] 🛡️ Enviando a Risk Agent');
  }

  async processRiskDecision(data) {
    if (!this.currentTrade || this.state !== 'RISK_CHECK') return;

    this.currentTrade.risk = data;
    this.currentTrade.reasoning.push({
      step: 'RISK',
      agent: 'risk',
      timestamp: Date.now(),
      data
    });

    if (!data.approved) {
      this.transitionTo('REJECTED');
      console.log('[ORCHESTRATOR] ❌ Risk rechazado:', data.reason);
      await this.cleanup();
      return;
    }

    console.log('[ORCHESTRATOR] ✅ Risk aprobado, enviando a Executor');
    await this.proceedToExecution();
  }

  async proceedToExecution() {
    this.transitionTo('EXECUTING');

    await this.redis.publish(CHANNELS.RISK_DECISION, JSON.stringify({
      ...this.currentTrade,
      tradeId: this.currentTrade.tradeId
    }));

    console.log('[ORCHESTRATOR] ⚡ Enviando a Executor Agent');
  }

  async processOrderExecuted(data) {
    if (!this.currentTrade || this.state !== 'EXECUTING') return;

    this.currentTrade.execution = data;
    this.currentTrade.reasoning.push({
      step: 'EXECUTION',
      agent: 'executor',
      timestamp: Date.now(),
      data
    });

    if (data.success) {
      this.transitionTo('COMPLETE');
      console.log('[ORCHESTRATOR] ✅ Orden ejecutada:', data.orderId);
    } else {
      this.transitionTo('ERROR');
      console.log('[ORCHESTRATOR] ❌ Error en ejecución:', data.error);
    }

    await this.cleanup();
  }

  transitionTo(newState) {
    const oldState = this.state;
    this.state = newState;
    console.log(`[ORCHESTRATOR] 🔄 ${oldState} → ${newState}`);
    this.emit('STATE_CHANGE', { from: oldState, to: newState });
  }

  async handleHealthAlert(data) {
    console.log('[ORCHESTRATOR] 🚨 Alerta de salud:', data.level, data.message);
    
    if (data.level === 'CRITICAL' || data.level === 'EMERGENCY') {
      await this.engageKillSwitch(data.reason);
    }

    this.emit('HEALTH_ALERT', data);
  }

  async processKillSwitch(data) {
    if (data.agent) {
      console.log(`[ORCHESTRATOR] 🔴 Kill switch para agente: ${data.agent}`);
      this.agents.get(data.agent)?.stop();
    } else {
      await this.engageKillSwitch(data.reason);
    }
  }

  async engageKillSwitch(reason) {
    this.killSwitchEngaged = true;
    this.transitionTo('KILL_SWITCH_ENGAGED');
    console.log('[ORCHESTRATOR] 🔴 KILL SWITCH ACTIVADO:', reason);
    this.emit('KILL_SWITCH', { reason, timestamp: Date.now() });
  }

  async requestHumanApproval(signal) {
    this.transitionTo('WAITING_HUMAN');
    console.log('[ORCHESTRATOR] 👤 Esperando aprobación humana');
    
    // Publish para UI
    await this.redis.publish('HUMAN_APPROVAL_REQUEST', JSON.stringify({
      tradeId: this.currentTrade.tradeId,
      signal,
      timestamp: Date.now()
    }));

    // Timeout para auto-reject
    setTimeout(async () => {
      if (this.state === 'WAITING_HUMAN') {
        console.log('[ORCHESTRATOR] ⏰ Timeout de aprobación humana');
        await this.cleanup();
      }
    }, 60000);
  }

  async logDecision(channel, data) {
    const logEntry = {
      channel,
      data,
      timestamp: Date.now(),
      orchestratorState: this.state
    };

    this.decisionHistory.push(logEntry);

    // Save a Redis Stream para audit trail
    await this.redis.xadd(
      STREAMS.AUDIT,
      '*',
      'entry', JSON.stringify(logEntry)
    );

    // Keep only last 1000 entries in memory
    if (this.decisionHistory.length > 1000) {
      this.decisionHistory = this.decisionHistory.slice(-1000);
    }
  }

  async cleanup() {
    this.currentTrade = null;
    this.transitionTo('IDLE');
  }

  setupHeartbeat() {
    setInterval(async () => {
      if (this.redis?.status === 'ready') {
        await this.redis.publish('SYSTEM_HEARTBEAT', JSON.stringify({
          agent: 'orchestrator',
          timestamp: Date.now(),
          state: this.state,
          currentTrade: this.currentTrade?.tradeId || null
        }));
      }
    }, 10000);
  }

  setupStateMachine() {
    this.allowedTransitions = {
      IDLE: ['SCOUTING', 'KILL_SWITCH_ENGAGED'],
      SCOUTING: ['ANALYZING', 'REJECTED', 'KILL_SWITCH_ENGAGED'],
      ANALYZING: ['RISK_CHECK', 'REJECTED', 'ERROR', 'KILL_SWITCH_ENGAGED'],
      RISK_CHECK: ['EXECUTING', 'REJECTED', 'KILL_SWITCH_ENGAGED'],
      EXECUTING: ['COMPLETE', 'ERROR', 'KILL_SWITCH_ENGAGED'],
      COMPLETE: ['IDLE'],
      REJECTED: ['IDLE'],
      ERROR: ['IDLE', 'KILL_SWITCH_ENGAGED'],
      WAITING_HUMAN: ['ANALYZING', 'REJECTED', 'IDLE'],
      KILL_SWITCH_ENGAGED: []
    };
  }

  async start() {
    if (this.isRunning) return;
    await this.initialize();
    this.isRunning = true;
    console.log('[ORCHESTRATOR] 🟢 Orquestador iniciado');
  }

  async stop() {
    this.isRunning = false;
    if (this.redis) await this.redis.quit();
    if (this.subscriber) await this.subscriber.quit();
    console.log('[ORCHESTRATOR] 🔴 Orquestador detenido');
  }

  getStatus() {
    return {
      state: this.state,
      isRunning: this.isRunning,
      killSwitchEngaged: this.killSwitchEngaged,
      humanInLoop: this.humanInLoop,
      currentTrade: this.currentTrade?.tradeId,
      decisionHistoryCount: this.decisionHistory.length
    };
  }
}

const orchestrator = new AgentOrchestrator();
export default orchestrator;
```

---

## 4. Código de Implementación Clave

### 4.1 Nuevo Archivo: `backend/src/agents/analystAgent.js`

```javascript
// backend/src/agents/analystAgent.js
import Redis from 'ioredis';
import { RegimeDetector } from '../core/regimeDetector.js';

const REDIS_HOST = process.env.REDIS_HOST || '127.0.0.1';
const REDIS_PORT = process.env.REDIS_PORT || 6379;

const REGIMES = {
  TRENDING_UP: 'TRENDING_UP',
  TRENDING_DOWN: 'TRENDING_DOWN',
  RANGING: 'RANGING',
  VOLATILE: 'VOLATILE',
  LOW_VOLATILITY: 'LOW_VOLATILITY'
};

const CHANNELS = {
  INPUT: 'SIGNAL_DETECTED',
  OUTPUT: 'ANALYSIS_COMPLETE'
};

const STATE_KEYS = {
  REGIME: 'analyst:current_regime',
  HISTORY: 'analyst:regime_history'
};

const redis = new Redis({
  host: REDIS_HOST,
  port: REDIS_PORT,
  maxRetriesPerRequest: 3,
  retryStrategy: (times) => Math.min(times * 200, 2000),
  enableReadyCheck: true
});

redis.on('error', (err) => console.error('[ANALYST] Redis error:', err.message));
redis.on('connect', () => console.log('[ANALYST] Conectado a Redis'));

let redisSubscriber;
let regimeDetector;

async function analyzeSignal(data) {
  const { symbol, price, volume, hotScore, timestamp } = data;
  
  const regime = await detectCurrentRegime(symbol);
  const correlations = await analyzeCorrelations(symbol);
  const macroContext = await getMacroContext();
  
  const confidenceScore = calculateConfidence(hotScore, regime, correlations);
  
  const confirmed = confidenceScore >= 0.6 && regime !== REGIMES.VOLATILE;
  
  const result = {
    symbol,
    regime,
    correlations,
    macroContext,
    confidenceScore,
    confirmed,
    timestamp: Date.now()
  };
  
  await redis.publish(CHANNELS.OUTPUT, JSON.stringify(result));
  
  await redis.set(STATE_KEYS.REGIME, JSON.stringify({ regime, timestamp: Date.now() }));
  
  console.log(`[ANALYST] 📊分析了${symbol}: regime=${regime}, confidence=${confidenceScore.toFixed(2)}`);
  
  return result;
}

async function detectCurrentRegime(symbol) {
  try {
    const priceHistory = await redis.lrange(`prices:${symbol}`, -30, -1);
    if (priceHistory.length < 10) return REGIMES.RANGING;
    
    const prices = priceHistory.map(p => JSON.parse(p)).map(p => p.price);
    return regimeDetector.detectRegime(prices);
  } catch (err) {
    console.error('[ANALYST] Error detectando régimen:', err.message);
    return REGIMES.RANGING;
  }
}

async function analyzeCorrelations(symbol) {
  const correlations = {};
  const baseSymbols = ['BTCUSDT', 'ETHUSDT', 'SOLUSDT'];
  
  for (const base of baseSymbols) {
    if (base === symbol) continue;
    
    try {
      const basePrices = await redis.lrange(`prices:${base}`, -30, -1);
      const symbolPrices = await redis.lrange(`prices:${symbol}`, -30, -1);
      
      if (basePrices.length >= 10 && symbolPrices.length >= 10) {
        const basePriceArr = basePrices.map(p => JSON.parse(p)).map(p => p.price);
        const symbolPriceArr = symbolPrices.map(p => JSON.parse(p)).map(p => p.price);
        
        const correlation = calculateCorrelation(basePriceArr, symbolPriceArr);
        correlations[base] = correlation;
      }
    } catch (err) {
      console.error(`[ANALYST] Error en correlación ${base}:`, err.message);
    }
  }
  
  return correlations;
}

function calculateCorrelation(arr1, arr2) {
  const n = Math.min(arr1.length, arr2.length);
  if (n < 2) return 0;
  
  const slice1 = arr1.slice(-n);
  const slice2 = arr2.slice(-n);
  
  const mean1 = slice1.reduce((a, b) => a + b, 0) / n;
  const mean2 = slice2.reduce((a, b) => a + b, 0) / n;
  
  let num = 0, den1 = 0, den2 = 0;
  for (let i = 0; i < n; i++) {
    const dx = slice1[i] - mean1;
    const dy = slice2[i] - mean2;
    num += dx * dy;
    den1 += dx * dx;
    den2 += dy * dy;
  }
  
  const den = Math.sqrt(den1 * den2);
  return den > 0 ? num / den : 0;
}

async function getMacroContext() {
  return {
    marketSentiment: 'neutral',
    bitcoinDominance: 52.5,
    fearGreedIndex: 50,
    timestamp: Date.now()
  };
}

function calculateConfidence(hotScore, regime, correlations) {
  let confidence = hotScore / 100;
  
  if (regime === REGIMES.TRENDING_UP) confidence *= 1.2;
  else if (regime === REGIMES.TRENDING_DOWN) confidence *= 0.7;
  else if (regime === REGIMES.VOLATILE) confidence *= 0.5;
  
  const btcCorrelation = correlations['BTCUSDT'] || 0;
  if (btcCorrelation > 0.7) confidence *= 1.1;
  
  return Math.min(1, confidence);
}

async function connectToRedis() {
  redisSubscriber = redis.duplicate();
  await redisSubscriber.subscribe(CHANNELS.INPUT);
  
  redisSubscriber.on('message', async (channel, message) => {
    if (channel === CHANNELS.INPUT) {
      try {
        const data = JSON.parse(message);
        await analyzeSignal(data);
      } catch (err) {
        console.error('[ANALYST] Error procesando señal:', err.message);
      }
    }
  });
  
  console.log('[ANALYST] ✅ Suscrito a SIGNAL_DETECTED');
}

async function main() {
  await connectToRedis();
  
  setInterval(async () => {
    if (redis.status === 'ready') {
      await redis.publish('SYSTEM_HEARTBEAT', JSON.stringify({
        agent: 'analyst',
        timestamp: Date.now(),
        status: 'Analizando contexto macro'
      }));
    }
  }, 10000);
  
  process.on('SIGTERM', async () => {
    console.log('[ANALYST] 🛑 Cerrando...');
    await redis.quit();
    if (redisSubscriber) await redisSubscriber.quit();
    process.exit(0);
  });
  
  process.on('SIGINT', async () => {
    console.log('[ANALYST] 🛑 Cerrando...');
    await redis.quit();
    if (redisSubscriber) await redisSubscriber.quit();
    process.exit(0);
  });
}

main().catch(err => {
  console.error('[ANALYST] Error fatal:', err);
  process.exit(1);
});
```

### 4.2 Nuevo Archivo: `backend/src/agents/executorAgent.js`

```javascript
// backend/src/agents/executorAgent.js
import Redis from 'ioredis';
import exchangeEngine from '../engine/exchangeEngine.js';
import { recordOrderLatency } from '../monitoring/prometheus.js';

const REDIS_HOST = process.env.REDIS_HOST || '127.0.0.1';
const REDIS_PORT = process.env.REDIS_PORT || 6379;

const CHANNELS = {
  INPUT: 'RISK_DECISION',
  OUTPUT: 'ORDER_EXECUTED'
};

const redis = new Redis({
  host: REDIS_HOST,
  port: REDIS_PORT,
  maxRetriesPerRequest: 3,
  retryStrategy: (times) => Math.min(times * 200, 2000),
  enableReadyCheck: true
});

redis.on('error', (err) => console.error('[EXECUTOR] Redis error:', err.message));
redis.on('connect', () => console.log('[EXECUTOR] Conectado a Redis'));

const pendingOrders = new Map();

async function executeRiskApprovedTrade(data) {
  const { tradeId, signal, risk, analysis, timestamp } = data;
  
  console.log(`[EXECUTOR] ⚡ Ejecutando ${signal.symbol} (tradeId: ${tradeId})`);
  
  const startTime = Date.now();
  
  const orderParams = {
    symbol: signal.symbol,
    side: signal.direction === 'buy' ? 'buy' : 'sell',
    amount: risk.size,
    type: 'MARKET',
    price: signal.price
  };
  
  try {
    const result = await exchangeEngine.executeOrder(
      orderParams.symbol,
      orderParams.side,
      orderParams.amount,
      orderParams.price,
      orderParams.type
    );
    
    const latency = Date.now() - startTime;
    
    recordOrderLatency(orderParams.type, signal.symbol, latency);
    
    const executionResult = {
      tradeId,
      orderId: result.id,
      symbol: signal.symbol,
      side: orderParams.side,
      size: orderParams.amount,
      price: result.price,
      latencyMs: latency,
      success: true,
      timestamp: Date.now()
    };
    
    await redis.publish(CHANNELS.OUTPUT, JSON.stringify(executionResult));
    
    await redis.set(`order:${tradeId}`, JSON.stringify(executionResult), 'EX', 300);
    
    console.log(`[EXECUTOR] ✅ Orden ejecutada: ${result.id} | Latencia: ${latency}ms`);
    
    return executionResult;
  } catch (err) {
    const latency = Date.now() - startTime;
    
    const executionResult = {
      tradeId,
      symbol: signal.symbol,
      success: false,
      error: err.message,
      latencyMs: latency,
      timestamp: Date.now()
    };
    
    await redis.publish(CHANNELS.OUTPUT, JSON.stringify(executionResult));
    
    console.error(`[EXECUTOR] ❌ Error ejecutando orden:`, err.message);
    
    return executionResult;
  }
}

let redisSubscriber;

async function connectToRedis() {
  redisSubscriber = redis.duplicate();
  await redisSubscriber.subscribe(CHANNELS.INPUT);
  
  redisSubscriber.on('message', async (channel, message) => {
    if (channel === CHANNELS.INPUT) {
      try {
        const data = JSON.parse(message);
        await executeRiskApprovedTrade(data);
      } catch (err) {
        console.error('[EXECUTOR] Error procesando decisión:', err.message);
      }
    }
  });
  
  console.log('[EXECUTOR] ✅ Suscrito a RISK_DECISION');
}

async function main() {
  await connectToRedis();
  
  setInterval(async () => {
    if (redis.status === 'ready') {
      await redis.publish('SYSTEM_HEARTBEAT', JSON.stringify({
        agent: 'executor',
        timestamp: Date.now(),
        status: `Ejecutando órdenes | Pending: ${pendingOrders.size}`
      }));
    }
  }, 10000);
  
  process.on('SIGTERM', async () => {
    console.log('[EXECUTOR] 🛑 Cerrando...');
    await redis.quit();
    if (redisSubscriber) await redisSubscriber.quit();
    process.exit(0);
  });
  
  process.on('SIGINT', async () => {
    console.log('[EXECUTOR] 🛑 Cerrando...');
    await redis.quit();
    if (redisSubscriber) await redisSubscriber.quit();
    process.exit(0);
  });
}

main().catch(err => {
  console.error('[EXECUTOR] Error fatal:', err);
  process.exit(1);
});
```

### 4.3 Nuevo Archivo: `backend/src/agents/optimizerAgent.js`

```javascript
// backend/src/agents/optimizerAgent.js
import Redis from 'ioredis';

const REDIS_HOST = process.env.REDIS_HOST || '127.0.0.1';
const REDIS_PORT = process.env.REDIS_PORT || 6379;
const GROK_API_KEY = process.env.GROK_API_KEY;

const CHANNELS = {
  OUTPUT: 'OPTIMIZATION_RESULT',
  STRATEGY_UPDATE: 'STRATEGY_UPDATE'
};

const STATE_KEYS = {
  STRATEGIES: 'optimizer:strategies',
  PERFORMANCE: 'optimizer:performance',
  BACKTESTS: 'optimizer:backtests',
  LAST_OPTIMIZATION: 'optimizer:last_run'
};

const redis = new Redis({
  host: REDIS_HOST,
  port: REDIS_PORT,
  maxRetriesPerRequest: 3,
  retryStrategy: (times) => Math.min(times * 200, 2000),
  enableReadyCheck: true
});

redis.on('error', (err) => console.error('[OPTIMIZER] Redis error:', err.message));
redis.on('connect', () => console.log('[OPTIMIZER] Conectado a Redis'));

const OPTIMIZATION_INTERVAL = parseInt(process.env.OPTIMIZATION_INTERVAL) || 28800000;

async function gatherPerformanceData() {
  const trades = await redis.lrange('trades:recent', 0, 99);
  const parsedTrades = trades.map(t => JSON.parse(t));
  
  const signals = await redis.lrange('signals:recent', 0, 99);
  const parsedSignals = signals.map(s => JSON.parse(s));
  
  return {
    trades: parsedTrades,
    signals: parsedSignals,
    timestamp: Date.now()
  };
}

async function callGrokAPI(context) {
  if (!GROK_API_KEY) {
    console.log('[OPTIMIZER] ⚠️ GROK_API_KEY no configurada, usando optimización local');
    return null;
  }
  
  const prompt = `Eres un experto en trading algorítmico. Analiza los siguientes datos de rendimiento y sugere mejoras para la estrategia de trading.

Datos recientes:
- Últimos trades: ${JSON.stringify(context.trades.slice(-10))}
- Señales generadas: ${context.signals.length}

Basándote en el análisis, responde con:
1. Ajuste recomendado de parámetros (stop-loss %, take-profit %, position size)
2. Nuevas condiciones de entrada/salida
3. Símbolos a priorizar o evitar
4. Cualquier cambio en el régimen de mercado a considerar

Responde en formato JSON válido con campos: parameter_adjustments, new_conditions, symbol_recommendations, market_insights`;

  try {
    const Groq = (await import('groq-sdk')).default;
    const groq = new Groq({ apiKey: GROK_API_KEY });
    
    const chatCompletion = await groq.chat.completions.create({
      model: 'llama-3.3-70b-versatile',
      messages: [{ role: 'user', content: prompt }],
      temperature: 0.7,
      max_tokens: 1024
    });
    
    const response = chatCompletion.choices[0]?.message?.content;
    
    if (response) {
      return JSON.parse(response);
    }
  } catch (err) {
    console.error('[OPTIMIZER] Error en Grok API:', err.message);
  }
  
  return null;
}

async function runOptimization() {
  console.log('[OPTIMIZER] 🔄 Iniciando ciclo de optimización...');
  
  const performanceData = await gatherPerformanceData();
  
  if (performanceData.trades.length === 0) {
    console.log('[OPTIMIZER] ℹ️ No hay suficientes datos para optimizar');
    return;
  }
  
  const grokSuggestions = await callGrokAPI(performanceData);
  
  const optimizationResult = {
    timestamp: Date.now(),
    performance: {
      totalTrades: performanceData.trades.length,
      totalSignals: performanceData.signals.length,
      winRate: calculateWinRate(performanceData.trades),
      avgProfit: calculateAvgProfit(performanceData.trades)
    },
    suggestions: grokSuggestions
  };
  
  await redis.set(STATE_KEYS.LAST_OPTIMIZATION, JSON.stringify(optimizationResult));
  await redis.publish(CHANNELS.OUTPUT, JSON.stringify(optimizationResult));
  
  console.log('[OPTIMIZER] ✅ Optimización completada:', optimizationResult.performance);
}

function calculateWinRate(trades) {
  if (trades.length === 0) return 0;
  const wins = trades.filter(t => t.profitPercent > 0).length;
  return wins / trades.length;
}

function calculateAvgProfit(trades) {
  if (trades.length === 0) return 0;
  const total = trades.reduce((sum, t) => sum + (t.profitPercent || 0), 0);
  return total / trades.length;
}

async function main() {
  await runOptimization();
  
  setInterval(async () => {
    await runOptimization();
  }, OPTIMIZATION_INTERVAL);
  
  setInterval(async () => {
    if (redis.status === 'ready') {
      await redis.publish('SYSTEM_HEARTBEAT', JSON.stringify({
        agent: 'optimizer',
        timestamp: Date.now(),
        status: 'Optimizando estrategias'
      }));
    }
  }, 10000);
  
  process.on('SIGTERM', async () => {
    console.log('[OPTIMIZER] 🛑 Cerrando...');
    await redis.quit();
    process.exit(0);
  });
  
  process.on('SIGINT', async () => {
    console.log('[OPTIMIZER] 🛑 Cerrando...');
    await redis.quit();
    process.exit(0);
  });
}

main().catch(err => {
  console.error('[OPTIMIZER] Error fatal:', err);
  process.exit(1);
});
```

### 4.4 Nuevo Archivo: `backend/src/agents/sentinelAgent.js`

```javascript
// backend/src/agents/sentinelAgent.js (evolución de healthSentinel.js)
import Redis from 'ioredis';
import { EventEmitter } from 'events';
import { updateAgentHeartbeat } from '../monitoring/prometheus.js';

const REDIS_HOST = process.env.REDIS_HOST || '127.0.0.1';
const REDIS_PORT = process.env.REDIS_PORT || 6379;

const AGENTS = ['scout', 'analyst', 'risk', 'executor', 'optimizer', 'orchestrator'];

const CHANNELS = {
  OUTPUT: 'HEALTH_ALERT',
  AGENT_COMMAND: 'AGENT_COMMAND',
  SYSTEM_STATUS: 'SYSTEM_STATUS'
};

const STATE_KEYS = {
  AGENT_HEARTBEATS: 'sentinel:agent_heartbeats',
  HEALTH_HISTORY: 'sentinel:health_history',
  RECOVERY_ACTIONS: 'sentinel:recovery',
  KILL_SWITCH: 'sentinel:kill_switch'
};

const ALERT_LEVELS = {
  INFO: 'INFO',
  WARNING: 'WARNING',
  CRITICAL: 'CRITICAL',
  EMERGENCY: 'EMERGENCY'
};

class SentinelAgent extends EventEmitter {
  constructor() {
    super();
    this.redis = null;
    this.agentHeartbeats = new Map();
    this.healthHistory = [];
    this.recoveryActions = [];
    this.killSwitchEngaged = false;
    this.lastHealthCheck = 0;
    this.healthCheckInterval = 30000;
    this.maxHeartbeatAge = 60000;
    this.maxConsecutiveMisses = 3;
    this.consecutiveMisses = new Map();
  }

  async initialize() {
    this.redis = new Redis({
      host: REDIS_HOST,
      port: REDIS_PORT,
      maxRetriesPerRequest: 3,
      retryStrategy: (times) => Math.min(times * 200, 2000),
      enableReadyCheck: true
    });

    this.redis.on('error', (err) => console.error('[SENTINEL] Redis error:', err.message));
    this.redis.on('connect', () => console.log('[SENTINEL] Conectado a Redis'));

    await this.redis.connect();

    this.setupHeartbeatMonitor();
    this.setupHealthCheck();

    console.log('[SENTINEL] 🛡️ Agente Sentinel inicializado');
    this.emit('INITIALIZED');
  }

  async handleHeartbeat(agent, status) {
    const now = Date.now();
    
    this.agentHeartbeats.set(agent, {
      timestamp: now,
      status
    });
    
    this.consecutiveMisses.set(agent, 0);
    
    updateAgentHeartbeat(agent);
    
    await this.redis.hset(
      STATE_KEYS.AGENT_HEARTBEATS,
      agent,
      JSON.stringify({ timestamp: now, status })
    );
  }

  setupHeartbeatMonitor() {
    setInterval(async () => {
      const now = Date.now();
      
      for (const agent of AGENTS) {
        const lastHeartbeat = this.agentHeartbeats.get(agent);
        
        if (!lastHeartbeat) {
          const misses = (this.consecutiveMisses.get(agent) || 0) + 1;
          this.consecutiveMisses.set(agent, misses);
          
          if (misses >= this.maxConsecutiveMisses) {
            await this.triggerHealthAlert(
              ALERT_LEVELS.CRITICAL,
              `Agente ${agent} no ha enviado heartbeat en ${misses * 10}s`,
              { agent, consecutiveMisses: misses }
            );
            
            await this.attemptAgentRecovery(agent);
          }
        } else {
          const age = now - lastHeartbeat.timestamp;
          
          if (age > this.maxHeartbeatAge) {
            await this.triggerHealthAlert(
              ALERT_LEVELS.WARNING,
              `Heartbeat de ${agent} stale (${age / 1000}s)`,
              { agent, age }
            );
          }
        }
      }
    }, 10000);
  }

  setupHealthCheck() {
    setInterval(async () => {
      await this.performHealthCheck();
    }, this.healthCheckInterval);
  }

  async performHealthCheck() {
    const checks = [];
    
    const redisInfo = await this.redis.info();
    if (!redisInfo.includes('connected')) {
      checks.push({ level: ALERT_LEVELS.CRITICAL, message: 'Redis desconectado' });
    }
    
    if (this.killSwitchEngaged) {
      checks.push({ level: ALERT_LEVELS.INFO, message: 'Kill switch activo' });
    }
    
    const critical = checks.filter(c => c.level === ALERT_LEVELS.CRITICAL);
    const warning = checks.filter(c => c.level === ALERT_LEVELS.WARNING);
    
    if (critical.length > 0) {
      await this.triggerHealthAlert(
        ALERT_LEVELS.CRITICAL,
        `${critical.length} checks críticos fallidos`,
        { checks: critical }
      );
    } else if (warning.length > 0) {
      await this.triggerHealthAlert(
        ALERT_LEVELS.WARNING,
        `${warning.length} warnings`,
        { checks: warning }
      );
    }
    
    const healthStatus = {
      timestamp: Date.now(),
      agents: Object.fromEntries(this.agentHeartbeats),
      checks,
      killSwitch: this.killSwitchEngaged
    };
    
    await this.redis.set(
      STATE_KEYS.HEALTH_HISTORY,
      JSON.stringify(healthStatus)
    );
    
    this.lastHealthCheck = Date.now();
  }

  async triggerHealthAlert(level, message, data) {
    const alert = {
      level,
      message,
      data,
      timestamp: Date.now()
    };
    
    this.healthHistory.push(alert);
    
    await this.redis.xadd(
      STATE_KEYS.HEALTH_HISTORY,
      '*',
      'alert',
      JSON.stringify(alert)
    );
    
    this.emit('HEALTH_ALERT', alert);
    
    console.log(`[SENTINEL] 🚨 ${level}: ${message}`);
  }

  async attemptAgentRecovery(agent) {
    console.log(`[SENTINEL] 🔄 Intentando recuperar agente: ${agent}`);
    
    const recoveryAction = {
      agent,
      action: 'restart',
      timestamp: Date.now()
    };
    
    this.recoveryActions.push(recoveryAction);
    
    await this.redis.publish(CHANNELS.AGENT_COMMAND, JSON.stringify({
      command: 'RESTART',
      agent,
      timestamp: Date.now()
    }));
  }

  async engageKillSwitch(reason, agent = null) {
    this.killSwitchEngaged = true;
    
    const killSwitchData = {
      reason,
      agent,
      timestamp: Date.now()
    };
    
    await this.redis.set(STATE_KEYS.KILL_SWITCH, JSON.stringify(killSwitchData));
    
    await this.redis.publish(CHANNELS.OUTPUT, JSON.stringify({
      level: ALERT_LEVELS.EMERGENCY,
      message: `Kill switch activado: ${reason}`,
      data: killSwitchData
    }));
    
    console.log(`[SENTINEL] 🔴 Kill switch activado: ${reason}`);
  }

  async disengageKillSwitch() {
    this.killSwitchEngaged = false;
    
    await this.redis.del(STATE_KEYS.KILL_SWITCH);
    
    console.log('[SENTINEL] 🟢 Kill switch desactivado');
  }

  getStatus() {
    return {
      killSwitchEngaged: this.killSwitchEngaged,
      agentHeartbeats: Object.fromEntries(this.agentHeartbeats),
      healthHistoryLast10: this.healthHistory.slice(-10),
      lastHealthCheck: this.lastHealthCheck
    };
  }

  async start() {
    await this.initialize();
    console.log('[SENTINEL] 🟢 Sentinel iniciado');
  }

  async stop() {
    await this.redis.quit();
    console.log('[SENTINEL] 🔴 Sentinel detenido');
  }
}

const sentinel = new SentinelAgent();
export default sentinel;
```

### 4.5.Modificar: `backend/src/agents/riskAgent.js` (renombrar de riskManager.js)

```javascript
// Cambiar el nombre del archivo a riskAgent.js y actualizar:
// 1. Canales de entrada: ANALYSIS_COMPLETE
// 2. Canal de salida: RISK_DECISION
// 3. Agregar logging de decisiones:
//    - Antes publicaba ENTRY_VOTE, ahora publica RISK_DECISION
//    - Agregar campos: approved, size, stopLoss,reasoning
```

### 4.6 Nuevo: `backend/src/orchestrator/index.js`

```javascript
// backend/src/orchestrator/index.js
import orchestrator from './agentOrchestrator.js';

export async function initializeOrchestrator() {
  await orchestrator.start();
  return orchestrator;
}

export function getOrchestrator() {
  return orchestrator;
}

export default { initializeOrchestrator, getOrchestrator };
```

### 4.7 Nuevo: `backend/pm2/agents.config.js`

```javascript
// backend/pm2/agents.config.js
module.exports = {
  apps: [
    {
      name: 'orchestrator',
      script: './src/orchestrator/agentOrchestrator.js',
      instances: 1,
      exec_mode: 'fork',
      watch: false,
      env: {
        NODE_ENV: 'production',
        REDIS_HOST: '127.0.0.1',
        REDIS_PORT: 6379
      }
    },
    {
      name: 'scout',
      script: './src/agents/scoutAgent.js',
      instances: 1,
      exec_mode: 'fork',
      watch: false,
      env: {
        NODE_ENV: 'production',
        REDIS_HOST: '127.0.0.1',
        REDIS_PORT: 6379,
        USE_DEPTH_STREAM: 'true'
      }
    },
    {
      name: 'analyst',
      script: './src/agents/analystAgent.js',
      instances: 1,
      exec_mode: 'fork',
      watch: false,
      env: {
        NODE_ENV: 'production',
        REDIS_HOST: '127.0.0.1',
        REDIS_PORT: 6379
      }
    },
    {
      name: 'risk',
      script: './src/agents/riskAgent.js',
      instances: 1,
      exec_mode: 'fork',
      watch: false,
      env: {
        NODE_ENV: 'production',
        REDIS_HOST: '127.0.0.1',
        REDIS_PORT: 6379,
        ATR_PERIOD: 14,
        TRAILING_MULTIPLIER: 1.5
      }
    },
    {
      name: 'executor',
      script: './src/agents/executorAgent.js',
      instances: 1,
      exec_mode: 'fork',
      watch: false,
      env: {
        NODE_ENV: 'production',
        REDIS_HOST: '127.0.0.1',
        REDIS_PORT: 6379
      }
    },
    {
      name: 'optimizer',
      script: './src/agents/optimizerAgent.js',
      instances: 1,
      exec_mode: 'fork',
      watch: false,
      env: {
        NODE_ENV: 'production',
        REDIS_HOST: '127.0.0.1',
        REDIS_PORT: 6379,
        OPTIMIZATION_INTERVAL: 28800000
      }
    },
    {
      name: 'sentinel',
      script: './src/agents/sentinelAgent.js',
      instances: 1,
      exec_mode: 'fork',
      watch: false,
      env: {
        NODE_ENV: 'production',
        REDIS_HOST: '127.0.0.1',
        REDIS_PORT: 6379
      }
    }
  ]
};
```

### 4.8 Script de Inicialización: `scripts/start-agents.sh`

```bash
#!/bin/bash
# scripts/start-agents.sh

cd "$(dirname "$0")/../backend"

echo "🚀 Iniciando Sistema Multi-Agente..."

# Iniciar PM2 con configuración
pm2 start pm2/agents.config.js

# Monitorear
sleep 5
pm2 status

echo "✅ Sistema Multi-Agente iniciado"
echo "📊 Monitorea con: pm2 monit"
```

---

## 5. Roadmap de Implementación

### Fase 5A: Fundamentos (Días 1-5)

|Día|Tarea|Entregable|
|---|---|---|
|1|Crear `agentOrchestrator.js`|Motor de orquestación base|
|2|Implementar canales Redis + state machine|Comunicación event-driven|
|3|Crear `analystAgent.js`|Análisis de régimen|
|4|Crear `executorAgent.js`|Ejecución de órdenes|
|5|Integrar con scoutAgent existente|Test de señal a ejecución|

**Dependencies**: Redis Pub/Sub, exchangeEngine.js

**Test**: Flujo completo: signal → analysis → risk → execute

---

### Fase 5B: Agentes de Inteligencia (Días 6-12)

|Día|Tarea|Entregable|
|---|---|---|
|6|Crear `optimizerAgent.js` (Grok)|Optimización automática|
|7|Implementar `sentinelAgent.js`|Monitoreo + self-healing|
|8|Integrar Prometheus metrics|Health checks|
|9|Kill switch por agente|Seguridad|
|10|Human-in-the-loop mode|Aprobación humana|
|11|Audit trail completo|Decisiones logging|
|12|Test de stress y edge cases|Validación|

**Dependencies**: Grok API key, Prometheus

**Test**: Recovery de agentes caídos

---

### Fase 5C: Prod-ready (Días 13-20)

|Día|Tarea|Entregable|
|---|---|---|
|13|PM2 cluster config|7 agentes en producción|
|14|Docker-compose multi-container|Containerization|
|15|Logging estructurado (Pino)|Diagnósticos|
|16|Métricas de éxito|Dashboards|
|17|Documentación de API|Runbook|
|18|Test de chaos monkey|Resiliencia|
|19|Dry-run con paper trading|Validación real|
|20|Live trading (opcional)|Deploy|

**Dependencies**: Docker, Grafana

**Test**: 24h uptime, recovery automático

---

## 6. Métricas de Éxito Esperadas

### Performance

|Métrica|Objetivo|
|---|---|
|Latencia señal→ejecución|<500ms|
|Uptime del sistema|>99.5%|
|Recovery time|<30s por agente|
|Tasa de trades exitosos|>95%|

### Risk & Compliance

|Métrica|Objetivo|
|---|---|
|Max drawdown diario|<10% |
|Kill switch activations|Con logging completo|
|Falsas señales rechazadas|>70% (AnalystAgent)|
|Slippage medio|<0.1%|

### Sistema

|Métrica|Objetivo|
|---|---|
|Agent heartbeats|100% en tiempo|
|Memory usage por agente|<200MB|
|CPU usage por agente|<30%|
|Decision audit trail|100% logging|

---

## 7. Prompt de Seguimiento para Fase 6

Para continuar desde donde terminamos la Fase 5:

> Continúa con la Fase 6 de EtherAI AgentTrade OS: Sistema de Aprendizaje Continuo. Basado en el código existente en `backend/src/agents/` y `backend/src/orchestrator/`, implementar:
> 
> 1. **Memory System**: Agregar persistencia de decisiones con Redis + SQLite para machine learning feature store
> 2. **Feedback Loop**: Cerrar el ciclo de aprendizaje (trade result → strategy update)
> 3. **Multi-Strategy Selector**: Ejecutar múltiples estrategias en paralelo con capital assignado
> 4. **Anomaly Detection**: Identificar patrones anómalos con TensorFlow.js
> 5. **Adaptive Risk**: Risk engine que aprende de resultados históricos
> 
> Mantener la arquitectura de 6 agentes pero expandir sus capacidades. Usar las mismas métricas Prometheus.

---

*Documento generado: Fase 5 - Sistema Multi-Agente Autónomo v1.0*
* stack actual: Bun/Node.js + Redis + Prometheus + Depth Stream*