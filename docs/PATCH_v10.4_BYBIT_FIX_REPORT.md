# 📋 REPORTE COMPLETO — PARCHE v10.4: CCXT BYBIT MAPPING & BALANCE FORENSICS
### EtherAI AgentTrade OS — Frankfurt Server (158.180.47.254)
### Fecha: 29 de Abril 2026, 10:44 AM (America/Bogota)
### Autor: EtherAI Lead AI Architect

---

## 🎯 OBJETIVO DE LA SESIÓN

El Comandante Davicho reportó que el Executor-LIVE en Frankfurt estaba recibiendo señales correctas del pipeline Scout → Analyst → RiskManager, pero TODAS las órdenes enviadas a Bybit eran rechazadas con errores `170131` / `110007` ("Insufficient balance" / "ab not enough for new order").

Un análisis externo (ChatGPT) identificó dos posibles culpables:
1. **Confusión de Mercado (Spot vs Derivados):** Símbolo sin sufijo `:USDT` → Bybit interpreta como Spot
2. **Stop Loss Invertido:** El SL para un Long se enviaba como `buy` en vez de `sell`

---

## 🔬 ANÁLISIS FORENSE REALIZADO

### Archivos Leídos y Analizados:
| Archivo | Líneas | Propósito |
|---------|--------|-----------|
| `backend/src/engine/executorAgent.js` | 1,225 líneas | Agente ejecutor — recibe RISK_DECISION y ejecuta trades |
| `backend/src/engine/multiExchangeEngine.js` | 635 líneas | Motor de ejecución — interfaz CCXT con Bybit (MUSCLE) y OKX (BRAIN) |

### Hallazgo 1: Símbolo ya estaba correcto ✅
El método `_normalizeSymbol()` (línea 240 del multiExchangeEngine.js original) **YA convertía correctamente** los símbolos:
- `AAVEUSDT` → `AAVE/USDT:USDT` ✅
- `SOLUSDT` → `SOL/USDT:USDT` ✅
- `BTC/USDT` → `BTC/USDT:USDT` ✅

Además, `CONFIG.muscle.options = { defaultType: 'linear' }` ya estaba configurado en la inicialización de Bybit CCXT. **El mapeo de símbolo NO era el problema.**

### Hallazgo 2: BUG REAL — Normalización de Dirección (Side) 🐛 CRÍTICO
**Línea 340 del multiExchangeEngine.js original:**
```javascript
const orderSide = side.toLowerCase();
```

**El problema:** El pipeline Analyst → RiskManager puede enviar `direction: 'LONG'` o `direction: 'SHORT'` (no solo `'buy'`/`'sell'`). Al hacer `.toLowerCase()`:
- `'LONG'` → `'long'` ← **INVÁLIDO para CCXT** (espera `'buy'` o `'sell'`)
- `'SHORT'` → `'short'` ← **INVÁLIDO para CCXT**

CCXT envía `'long'` a la API de Bybit, que no lo reconoce como side válido → error.

### Hallazgo 3: BUG REAL — Inversión de SL para direcciones LONG/SHORT 🐛 CRÍTICO
**Línea 384 del multiExchangeEngine.js original:**
```javascript
const slSide = orderSide === 'buy' ? 'sell' : 'buy';
```

**Cuando `orderSide = 'long'` (por el bug #2):**
- `'long' === 'buy'` → `false` → `slSide = 'buy'`
- **¡INCORRECTO!** Para un Long, el SL debe ser `'sell'` (cerrar la posición)
- Resultado: Bybit interpreta el SL como una NUEVA orden de compra → requiere margen adicional → `110007`

**Mismo bug en `placeProtectiveOrders()` línea 498:**
```javascript
const slSide = entrySide === 'buy' ? 'sell' : 'buy';
```
Si `entrySide = 'LONG'` → `slSide = 'buy'` → INCORRECTO.

### Hallazgo 4: RAÍZ REAL DEL ERROR 110007 — Balance en COP, no USDT 🚨 CRÍTICO

Ejecuté un diagnóstico directo contra la API de Bybit desde Frankfurt:

```
=== BALANCE BYBIT UTA ===
Total Equity:      $438.3315972
Available Balance:  $0.00          ← ¡CERO!
Account Type:       UNIFIED
Único Activo:       COP = 1,587,600 (Pesos Colombianos / Fiat)
USDT:               $0.00

=== OPEN POSITIONS: 0 ===
=== OPEN ORDERS: 0 ===
```

**La verdad:** El balance total de $438 existe como equivalente en COP (Pesos Colombianos), pero Bybit Linear Perpetuals **solo acepta USDT/USDC/BTC/ETH como colateral de margen**. COP no es colateral válido para derivados. Por eso `totalAvailableBalance = 0` y TODAS las órdenes son rechazadas con "ab not enough for new order".

---

## 🛠️ CAMBIOS APLICADOS

### Archivo Modificado: `backend/src/engine/multiExchangeEngine.js`

#### Cambio 1: Nuevo método `_normalizeSide()` (después de `_normalizeSymbol()`)
```javascript
/**
 * Normalizes trade side to CCXT-compatible 'buy'/'sell'.
 * Converts 'LONG'→'buy', 'SHORT'→'sell' (case-insensitive).
 */
_normalizeSide(side) {
    const s = String(side || '').toLowerCase();
    if (s === 'long' || s === 'buy') return 'buy';
    if (s === 'short' || s === 'sell') return 'sell';
    console.warn(`⚠️ [MULTI-EX] Unknown side "${side}", defaulting to "buy"`);
    return 'buy';
}
```

#### Cambio 2: `executeOrder()` — Normalización de side en LIVE execution
```javascript
// ANTES (línea 340):
const orderSide = side.toLowerCase();

// DESPUÉS (v10.4):
const orderSide = this._normalizeSide(side);
console.log(`[${this.executorMode} EXECUTION] 🔄 Side normalized: "${side}" → "${orderSide}" | Symbol: ${normalizedSymbol}`);
```
**Impacto:** Ahora `'LONG'` → `'buy'`, `'SHORT'` → `'sell'` antes de enviar a CCXT. El SL automáticamente se invierte correctamente porque `orderSide` ya es `'buy'`/`'sell'`.

#### Cambio 3: `placeProtectiveOrders()` — Normalización de entrySide
```javascript
// ANTES:
const slSide = entrySide === 'buy' ? 'sell' : 'buy';

// DESPUÉS (v10.4):
const normalizedEntrySide = this._normalizeSide(entrySide);
const slSide = normalizedEntrySide === 'buy' ? 'sell' : 'buy';
console.log(`[${this.executorMode} EXECUTION] 🔄 Protective orders: entrySide "${entrySide}" → "${normalizedEntrySide}" | SL/TP side: "${slSide}"`);
```
**Impacto:** Corrige el SL/TP para órdenes Berserker Limit que llaman a `placeProtectiveOrders()`.

#### Cambio 4: Telemetría de errores mejorada (v10.4)
```javascript
// ANTES:
console.error(`[BYBIT ERROR - v10.3 TELEMETRY] Symbol: ${symbol} | Side: ${side} | ...`);

// DESPUÉS:
const dbgNormSym = this._normalizeSymbol(symbol);
const dbgNormSide = this._normalizeSide(side);
console.error(`[BYBIT ERROR - v10.4 TELEMETRY] Symbol: ${symbol} → ${dbgNormSym} | Side: ${side} → ${dbgNormSide} | ...`);
```
**Impacto:** Ahora los logs muestran el valor ORIGINAL y el NORMALIZADO, facilitando diagnósticos futuros.

---

## 📦 DESPLIEGUE REALIZADO

| Paso | Comando | Resultado |
|------|---------|-----------|
| 1. Verificación sintaxis | `node --check multiExchangeEngine.js` | ✅ Exit code 0 |
| 2. SCP a Frankfurt | `scp multiExchangeEngine.js ubuntu@158.180.47.254:...` | ✅ Transferido |
| 3. Restart PM2 | `pm2 restart EtherAI-Executor-LIVE` | ✅ PID 1692669 online |
| 4. Verificación logs | `pm2 logs EtherAI-Executor-LIVE` | ✅ v10.4 telemetría activa |

### Confirmación en Logs Post-Deploy:
```
[LIVE EXECUTION] 🔄 Side normalized: "buy" → "buy" | Symbol: SOL/USDT:USDT
[LIVE EXECUTION] 🚀 Orden en BYBIT: buy 0.2 SOL/USDT:USDT
[LIVE EXECUTION] 🎯 Paso 1: Entrada MARKET buy 0.2 SOL/USDT:USDT
[BYBIT ERROR - v10.4 TELEMETRY] Symbol: SOLUSDT → SOL/USDT:USDT | Side: buy → buy
```
✅ La normalización v10.4 está activa. El error 110007 persiste pero por la razón del balance ($0 USDT).

---

## 🛡️ VERIFICACIÓN DE ZONAS INMUTABLES

| Parámetro Protegido | Estado |
|---------------------|--------|
| MAX_CONCURRENT_TRADES (5) | ✅ No modificado |
| POSITION_SIZE_USD ($20) | ✅ No modificado |
| Stop-Loss CCXT logic (3-tick) | ✅ No modificado (solo se corrigió el `side`, no la lógica) |
| Volatility Shield (HIGH: 4%, EXTREME: 7%) | ✅ No modificado |
| StairLock ($10 steps) | ✅ No modificado |
| Titanium HWM | ✅ No modificado |
| Emergency Pause logic | ✅ No modificado |
| Pipeline order (Scout→Analyst→Risk→Executor) | ✅ No modificado |

---

## 📊 ESTADO ACTUAL DEL SISTEMA

```
╔═══════════════════════════════════════════════════════════════╗
║ MÓDULO              │ ESTADO    │ VERSIÓN   │ NOTA           ║
╠═══════════════════════════════════════════════════════════════╣
║ Scout               │ ✅ 10/10  │ v10.0     │ 111 activos    ║
║ Analyst             │ ✅ 10/10  │ v10.0     │ Filtro neural  ║
║ RiskManager         │ ✅ 10/10  │ v10.0     │ Qty $20 exacto ║
║ Executor-LIVE       │ ⚠️ CÓDIGO OK│ v10.4    │ Parche aplicado║
║ Bybit MUSCLE        │ 🔴 BLOQ  │ ---       │ $0 USDT disp.  ║
║ Executor-PAPER      │ ✅ OK     │ v10.3     │ 37min uptime   ║
║ multiExchangeEngine │ ✅ FIXED  │ v10.4     │ _normalizeSide ║
╚═══════════════════════════════════════════════════════════════╝
```

---

## 🚀 PRÓXIMOS PASOS (Ordenados por Prioridad)

### 🔴 PRIORIDAD 1: CONVERTIR COP A USDT EN BYBIT (MANUAL — Requerido)
**Problema:** El 100% del balance ($438.33) está en COP (Pesos Colombianos). Bybit Linear Perpetuals requiere USDT como colateral.

**Acción:**
1. Abrir Bybit Web/App → Ir a "Assets" → "Unified Trading Account"
2. Buscar el activo COP → Seleccionar "Convert" o "Swap"
3. Convertir COP → USDT (puede requerir pasar por Spot: COP → USDT:Spot → Auto-deposita en UTA)
4. Verificar que `totalAvailableBalance > 0` después de la conversión

**Verificación post-conversión (en Frankfurt):**
```bash
ssh ubuntu@158.180.47.254 "cd /home/davicho/EtherAI_AgentTrade_OS/backend && pm2 restart EtherAI-Executor-LIVE"
# Esperar 30 segundos, luego:
ssh ubuntu@158.180.47.254 "pm2 logs EtherAI-Executor-LIVE --lines 20 --nostream"
# Buscar: "[TITANIUM] ✅ Balance real Bybit: $XXX" + "✅ Entrada llena"
```

### 🟡 PRIORIDAD 2: Verificar que el Side Normalization funciona con LONG/SHORT
Una vez haya USDT disponible, monitorear los logs para confirmar que las señales con `direction: 'LONG'` se normalizan correctamente:
```
[LIVE EXECUTION] 🔄 Side normalized: "LONG" → "buy" | Symbol: SOL/USDT:USDT
```
Y que el SL se invierte correctamente:
```
[LIVE EXECUTION] 🛡️ Paso 2: Stop-Loss sell @ X.XXXX
```

### 🟡 PRIORIDAD 3: Agregar SHIB/1000SHIB al Blacklist
Los logs muestran: `bybit does not have market symbol SHIB/USDT:USDT`. En Bybit, SHIB se lista como `1000SHIB/USDT:USDT`. Opciones:
- Agregar `SHIBUSDT` y `SHIB/USDT` al `BLACKLIST` array en `executeOrder()`
- O crear un mapeo especial: `SHIB → 1000SHIB` en `_normalizeSymbol()`

### 🟢 PRIORIDAD 4: Desplegar v10.4 también al Executor-PAPER
El Executor-PAPER usa el mismo `multiExchangeEngine.js`, así que ya tiene el fix. Pero si el archivo se carga por separado, verificar:
```bash
ssh ubuntu@158.180.47.254 "pm2 restart EtherAI-Executor-PAPER"
```

### 🟢 PRIORIDAD 5: Agregar error 110007 al catch de insufficient funds
Actualmente el catch solo busca `170131` y `'insufficient balance'`. El error real es `110007` con mensaje `"ab not enough"`. Agregar al `executeWithRetry` en executorAgent.js:
```javascript
const isInsufficientFunds = errorMsg.toLowerCase().includes('insufficient balance') 
  || errorMsg.toLowerCase().includes('170131')
  || errorMsg.toLowerCase().includes('110007')
  || errorMsg.toLowerCase().includes('not enough');
```

### 🟢 PRIORIDAD 6: Monitorear primera ejecución LIVE exitosa
Una vez USDT esté disponible, la primera orden debería verse así:
```
[LIVE EXECUTION] 🔄 Side normalized: "buy" → "buy" | Symbol: SOL/USDT:USDT
[LIVE EXECUTION] 🚀 Orden en BYBIT: buy 0.2 SOL/USDT:USDT
[LIVE EXECUTION] 🎯 Paso 1: Entrada MARKET buy 0.2 SOL/USDT:USDT
[LIVE EXECUTION] ✅ Entrada llena: XXXXXXXX
[LIVE EXECUTION] 🛡️ Paso 2: Stop-Loss sell @ XX.XXXX
[LIVE EXECUTION] ✅ Stop-Loss creado: XXXXXXXX
[LIVE EXECUTION] 🎯 Paso 3: Take-Profit sell @ XX.XXXX
[LIVE EXECUTION] ✅ Take-Profit creado: XXXXXXXX
```

---

## 📁 ARCHIVOS MODIFICADOS EN ESTA SESIÓN

| Archivo | Cambios | Líneas |
|---------|---------|--------|
| `backend/src/engine/multiExchangeEngine.js` | +`_normalizeSide()`, fix `executeOrder()`, fix `placeProtectiveOrders()`, telemetría v10.4 | ~30 líneas añadidas |

**Archivos NO modificados (confirmado):**
- `executorAgent.js` — No tocado
- `riskManager.js` — No tocado
- `ecosystem.config.cjs` — No tocado
- Ningún parámetro inmutable alterado

---

*Reporte generado por EtherAI Lead AI Architect — Sesión v10.4 Bybit Fix*
