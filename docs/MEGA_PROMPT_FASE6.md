# 🦅 MEGA-PROMPT FASE 6: SELF-LEARNING + CAPITAL ALLOCATION AGENT

## ROL
Arquitecto de Sistemas de Trading Auto-Evolutivo con experiencia en RL, reinforcement learning, y asignación dinámica de capital aplicada a finanzas cuantitativas.

---

## MISIÓN
Diseñar e implementar la **Fase 6** de EtherAI AgentTrade OS: un **Capital Allocation Agent + Self-Learning Engine** que:

1. **Aprenda de cada trade** ejecutando backtest en tiempo real
2. **Reasigne capital dinámicamente** entre estrategias usando Kelly Criterion + VaR + Sharpe
3. **Evolucione el sistema sin intervención humana** mediante retroalimentación continua
4. **Detecte y corrija bias** en las decisiones de trading

---

## DIRECTIVAS OBLIGATORIAS

### 1. CapitalAllocationAgent (CA)

**Responsabilidades:**
- Calcular % de capital por estrategia en tiempo real
- Aplicar Kelly Criterion modificado
- Calcular VaR (Value at Risk) para el portfolio
- Gestionar drawdown dinámico

**Fórmula Kelly Modified:**
```
f* = (bp - q) / b
bp = probabilidad de gain
q = probabilidad de loss = 1 - bp
f* = fracción óptima de capital

Kelly Modified = f* * (riskTolerance / maxDrawdownAcceptable)
```

**Parámetros de Risk:**
```javascript
const RISK_PARAMS = {
  maxPortfolioRisk: 0.05,      // 5% máx del portfolio
  maxPositionSize: 0.10,       // 10% máx por posición
  maxDrawdownStop: 0.10,        // 10% drawdown = stop
  minKellyFraction: 0.01,       // 1% mínimo por seguridad
  varConfidence: 0.95,        // 95% VaR
  correlationThreshold: 0.7    // No más de 70% correlación
};
```

---

### 2. SelfLearningEngine (SLE)

**Arquitectura:**

```
┌─────────────────────────────────────────────────────────────┐
│                  SELF-LEARNING ENGINE                     │
├─────────────────────────────────────────────────────────────┤
│                                                             │
│  ┌──────────┐    ┌──────────┐    ┌──────────┐              │
│  │ Feedback │───▶│ Feature  │───▶│  Model   │              │
│  │ Collector│    │ Store   │    │ Update   │              │
│  └──────────┘    └──────────┘    └──────────┘              │
│       ▲              │                │                     │
│       │              ▼                ▼                     │
│  ┌──────────┐    ┌─────────────────────────────────┐      │
│  │ Trade    │◀───│  RL / Grok / TensorFlow.js      │      │
│  │ Outcomes│    │  (Q-Learning o Policy Gradient) │      │
│  └──────────┘    └─────────────────────────────────┘      │
│                                                             │
└─────────────────────────────────────────────────────────────┘
```

**Proceso:**
1. Cada trade se registra con features completos
2. Rewards se calculan: `reward = profit - (drawdownPenalty * maxDrawdown)`
3. Q-table se actualiza usando Q-learning
4. Params se ajustan cada N trades

---

### 3. Integración con Stack Actual

**Redis Keys requeridas:**
```
capital:allocation      // JSON con pesos por estrategia
capital:history        // Array de decisiones passadas
learning:qtable      // Q-table del RL
learning:features     // Feature store
learning:rewards      // Rewards history
```

**Pub/Sub:**
```
CAPITAL_REALLOCATED     // Cuando se reasigna capital
STRATEGY_UPDATED      // Cuando el modelo mejora
LEARNING_COMPLETE   // Cuando el ciclo de RL termina
```

---

## FORMATO DE ENTREGA

### 1. VISIÓN GENERAL (diagrama textual + explicación)

### 2. DEFINICIÓN DETALLADA (2 agentes)

| Agente | Rol | Input | Output | Frecuencia |
|--------|-----|-------|--------|------------|
| CapitalAllocation | Asignar capital | Métricas portfolio | % por estrategia | <1s |
| SelfLearningEngine | Mejorar estrategias | Trade outcomes | Param adjustments | cada N trades |

### 3. CÓDIGO IMPLEMENTACIÓN

**Archivos a crear:**
- `backend/src/agents/capitalAllocationAgent.js`
- `backend/src/agents/selfLearningEngine.js`

### 4. ROADMAP FASE 6

| Subfase | Días | Entregable |
|---------|------|-----------|
| 6A | 1-5 | Capital Allocation con Kelly |
| 6B | 6-12 | Self-Learning con RL básico |
| 6C | 13-20 | Integración full + testing |

### 5. MÉTRICAS DE ÉXITO

| Métrica | Objetivo |
|--------|----------|
| Kelly adherence | > 90% |
| Drawdown controlado | < 10% |
| Sharpe ratio mejorado | > 5% por mes |
| Capital efficiency | > 80% |

---

## STACK ACTUAL (USAR COMO BASE REAL)

```
- Bun/Node.js
- Redis (ioredis)
- Prometheus metrics
- Grok API (opcional)
- Depth Stream + OrderBook Level 2
- Exchange Engine (ccxt)
```

---

## EJEMPLO DE SALIDA ESPERADA

```javascript
// CapitalAllocationAgent output:
{
  strategies: {
    momentum: 0.35,
    meanReversion: 0.25,
    breakout: 0.20,
    trendFollowing: 0.15,
    hedging: 0.05
  },
  totalCapital: 10000,
  riskLevel: 0.03,
  kellyOptimal: 0.15,
  adjustedKelly: 0.08,
  var_95: 250,
  timestamp: Date.now()
}

// SelfLearningEngine output:
{
  learnings: {
    momentum: { improved: true, newParams: {...} },
    meanReversion: { improved: false }
  },
  modelUpdated: true,
  confidence: 0.82,
  timestamp: Date.now()
}
```

---

## NOTAS TÉCNICAS

1. **Q-Learning básico** puede implementarse sin modelo externo
2. **Grok puede ser el "policy network"** para decisiones complejas
3. **Features para RL:** [hotScore, regime, volume, spread, correlation, drawdown]
4. **Actions:** [increase_position, decrease_position, switch_strategy, hold]
5. **Rewards:** profit - (drawdownPenalty * maxDrawdown) - (volatilityPenalty * vol)

---

**Este es tu blueprint para la Fase 6. Genera código concreto, funcional y listo para ejecutar.**

🦅¡A LA CONQUISTA DEL 10/10!🏴‍☠️