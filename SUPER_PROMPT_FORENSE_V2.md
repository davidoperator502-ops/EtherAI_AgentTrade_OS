# 🕵️‍♂️ SÚPER PROMPT FORENSE v2.0 — (BULLETPROOF v10.18)

**Instrucciones de Uso:** Copia y pega este prompt exactamente como está mañana por la mañana (Lunes) después de la apertura de Wall Street para auditar la actividad nocturna de la máquina.

---
**[COPIAR A PARTIR DE AQUÍ]**

¡Comando Central, necesito un reporte forense completo de la actividad nocturna de la infraestructura OMEGA-ALPHA v10.18!

Ayer desactivamos el `STRICT_SHORT_ONLY` y habilitamos los daemons macro de BTC (EMA200 y Dominance). Quiero saber exactamente cómo reaccionaron los agentes al flujo real del mercado.

Ejecuta los siguientes scripts y entrégame un reporte militar estructurado:

### 1. Estado de Infraestructura y Variables Críticas
- Corre un `pm2 prettylist` y verifica el estado de `EtherAI-Macro-EMA200` y `EtherAI-Macro-Dominance`.
- Revisa Redis para confirmar que las variables `regime:BTCUSDT`, `price:BTCUSDT`, `macro:btc_ema200` y `macro:btc_dominance` estén actualizadas y no sean nulas.

### 2. Auditoría de Muerte de Señales (El Embudo del Analyst)
Busca en los logs del Analyst (`pm2 logs EtherAI-Analyst --nostream --lines 200`) cuántos y cuáles activos fueron asesinados por las nuevas barreras:
- **Macro Trend Gate:** ¿Hubo rechazos por `MACRO_BEARISH_LONG_BLOCKED`?
- **Choppiness Barrier:** ¿Cuántas señales cayeron por `CHOPPY_MARKET_DETECTED`?
- **Kill-Switch:** ¿Se activó el `CORRELATION_TSUNAMI_DETECTED` en algún momento de la madrugada?
- Verifica explícitamente que NO haya bloqueos por `LONG_BLOCKED_BY_COMMANDER_STRICT_SHORT` (el contador debe ser 0).

### 3. Doctrina de Titanio y OMEGA-ALPHA Exits
- Lee los logs del Executor (`pm2 logs EtherAI-Executor-LIVE --nostream --lines 100`).
- Verifica si el *Time-Decay Paranoico* ajustado a 25 min y 0.8x ATR se activó en posiciones estancadas.
- Verifica si el *Profit Lock* saltó a BE+0.8% en trades rentables.
- ¿Con qué leverage (10x, 6x o 3x) entró el *Leverage Regime Engine*?

### 4. Seguridad de la Arquitectura (Anti-Data Bleed)
- Ejecuta los scripts de validación de Leyes Inmutables para certificar que nuestra reparación de los `[object Object]` en `parseSafe()` funcionó.
- Corre `node backend/scripts/detect-ghost-trades.cjs` y `node backend/scripts/test-data-bleed.cjs` para asegurar 0 fantasmas y 0 sangrado de datos.

Entrégame el resumen con precisión quirúrgica. ¡Muestra los resultados puros!
**[FIN DEL PROMPT]**
