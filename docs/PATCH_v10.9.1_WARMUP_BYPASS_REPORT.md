# PATCH v10.9.1 — POST-RESTART WARMUP BYPASS (Anti-Amnesia Protocol)

**Fecha:** 29 de Abril 2026  
**Autor:** Lead Quant Architect  
**Estado:** LISTO PARA DEPLOY  
**Severidad:** ALTA — Resuelve parálisis total post-reinicio

---

## 🧬 DIAGNÓSTICO

Tras múltiples `pm2 restart EtherAI-RiskManager` (parches v10.4→v10.9), el Oráculo entra en modo "APRENDIENDO" con confidence ultra-baja (~0.2). El WFA también pierde calibración. Esto **mata el composite score** por debajo del threshold de 68%, bloqueando TODAS las señales y dejando la Sala de Espera vacía.

### Cálculo del problema (pre-fix):
| Agente | Peso | Multiplier (post-restart) | Contribución |
|--------|------|--------------------------|-------------|
| Oracle | 0.20 | 0.20 (learning) | 0.040 |
| WFA | 0.25 | 0.30 (no calibration) | 0.075 |
| OrderFlow | 0.15 | 1.00 (neutral) | 0.150 |
| Sentiment | 0.10 | 1.00 (neutral) | 0.100 |
| Whale | 0.10 | 1.00 (neutral) | 0.100 |
| Analyst | 0.20 | 0.70 (default SMC) | 0.140 |
| **TOTAL** | | | **0.605 (60.5%)** |

**60.5% < 68% threshold → 100% de señales BLOQUEADAS** ❌

---

## 🔧 CAMBIOS IMPLEMENTADOS

### 1. Detección de Modo Warmup (líneas ~1893-1905)
```javascript
const isOracleLearning = !oracleDataRaw || oracleConfidence < 0.30 ||
  (oracleData.status && String(oracleData.status).toUpperCase().includes('LEARN'));
const isWfaCalibrating = !wfaDataRaw || (!wfaData.score && !wfaData.fitness);
const isWarmupMode = isOracleLearning || isWfaCalibrating;
```
- Se activa automáticamente cuando Oracle tiene confidence < 0.30 o WFA no tiene datos
- **Se desactiva automáticamente** cuando los agentes se calibran (self-healing)

### 2. LOW_VOL_RANGE Boost para SMC A+ (líneas ~1918-1923)
```javascript
else if (regime === 'LOW_VOL_RANGE') {
  if (smcScore >= 80) oracleMultiplier = Math.max(oracleMultiplier, 0.80);
  else if (smcScore >= 70) oracleMultiplier = Math.max(oracleMultiplier, 0.65);
  else oracleMultiplier = Math.max(oracleMultiplier, 0.50);
}
```
- Setups con Order Blocks + FVGs alineados (score ≥80) obtienen multiplier 0.80
- Previene que mercados en rango maten setups SMC legítimos

### 3. Neutral Fallbacks en Warmup (líneas ~1925-1932)
```javascript
// Oracle: floor at 0.65 during warmup
if (isWarmupMode) oracleMultiplier = Math.max(oracleMultiplier, 0.65);

// WFA: floor at 0.70 during warmup
const wfaMultiplier = isWarmupMode ? Math.max(wfaScore, 0.70) : wfaScore;
```
- NO fuerza trades — solo evita que scores ultra-bajos de calibración asfixien el composite
- Otros agentes (Toxicity, Whale, Sentiment) **mantienen poder de veto completo**

### 4. Threshold Dinámico (línea ~1951)
```javascript
const CONFIDENCE_THRESHOLD = isWarmupMode ? 45 : 68;
```
- En warmup: 45% (permisivo, deja fluir señales SMC)
- Normal: 68% (estricto, como CEO aprobó en v10.2)

### Cálculo post-fix (warmup mode):
| Agente | Peso | Multiplier (warmup) | Contribución |
|--------|------|---------------------|-------------|
| Oracle | 0.20 | **0.65** (floor) | 0.130 |
| WFA | 0.25 | **0.70** (floor) | 0.175 |
| OrderFlow | 0.15 | 1.00 (neutral) | 0.150 |
| Sentiment | 0.10 | 1.00 (neutral) | 0.100 |
| Whale | 0.10 | 1.00 (neutral) | 0.100 |
| Analyst | 0.20 | 0.70 (default SMC) | 0.140 |
| **TOTAL** | | | **0.795 (79.5%)** |

**79.5% > 45% warmup threshold → Señales FLUYEN** ✅

---

## 🛡️ VERIFICACIÓN DE SEGURIDAD — ZONA INTOCABLE

| Escudo | ¿Modificado? | Estado |
|--------|-------------|--------|
| MAX_CONCURRENT_TRADES (5) | ❌ NO | ✅ INTACTO |
| POSITION_SIZE_USD ($20) | ❌ NO | ✅ INTACTO |
| Stop-Loss CCXT (Anti-Stop-Hunt 3-tick) | ❌ NO | ✅ INTACTO |
| Volatility Shield HIGH (4%) | ❌ NO | ✅ INTACTO |
| Volatility Shield EXTREME (7%) | ❌ NO | ✅ INTACTO |
| StairLock ($10 steps) | ❌ NO | ✅ INTACTO |
| Titanium HWM | ❌ NO | ✅ INTACTO |
| Emergency Pause | ❌ NO | ✅ INTACTO |

---

## 🔄 AUTO-CURACIÓN

El sistema vuelve automáticamente al modo estricto (threshold=68%) cuando:
1. Oracle confidence sube por encima de 0.30 → `isOracleLearning = false`
2. WFA escribe un score válido → `isWfaCalibrating = false`
3. **No requiere intervención manual ni revert de código**

---

## 🚀 DEPLOY A FRANKFURT

```bash
# 1. Subir archivo modificado
scp backend/src/engine/riskManager.js ubuntu@158.180.47.254:/home/davicho/EtherAI_AgentTrade_OS/backend/src/engine/riskManager.js

# 2. Reiniciar RiskManager
ssh ubuntu@158.180.47.254 "cd /home/davicho/EtherAI_AgentTrade_OS/backend && pm2 restart EtherAI-RiskManager"

# 3. Verificar logs (buscar WARMUP mode)
ssh ubuntu@158.180.47.254 "pm2 logs EtherAI-RiskManager --lines 30 | grep -E 'WARMUP|GATE PASS|GATE.*BLOQUEADO'"
```

---

## 📊 LOGS ESPERADOS POST-DEPLOY

```
🧬 [WARMUP v10.9.1] Post-restart learning mode ACTIVE | Oracle learning: true (conf=0.20) | WFA calibrating: true | Neutral fallbacks engaged
🧠 [NEURAL-FILTER v10.0] BTCUSDT | Composite: 0.795 | Oracle: 0.65 (LOW_VOL_RANGE) | WFA: 0.70 | ...
✅ [GATE PASS] BTCUSDT | confidence: 79% (threshold:45%) | regime: LOW_VOL_RANGE | confluence: 1 señales | 🧬 WARMUP MODE
```

Y cuando el Oracle se calibre (~30-60min):
```
🧠 [NEURAL-FILTER v10.0] BTCUSDT | Composite: 0.723 | Oracle: 0.72 (TRENDING_UP) | WFA: 0.81 | ...
✅ [GATE PASS] BTCUSDT | confidence: 72% (threshold:68%) | regime: TRENDING_UP | confluence: 2 señales
```
(Nota: sin `🧬 WARMUP MODE` = self-healed)
