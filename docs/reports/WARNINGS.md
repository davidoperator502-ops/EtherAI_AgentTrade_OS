# BITÁCORA DE HEMORRAGIAS Y WARNINGS
---

## Estado Actual: ACTIVO (v2.9)

### Warnings Activos

1. **[ACTIVO]** WebSocket Scout
   - **Problema:** Reconexiones cada ~60s (intento #709)
   - **Impacto:** Bajo - Fallback REST activo (40 señales via REST)
   - **Logs:** `scout_ws_error.log`

2. **[ACTIVO]** EtherAI-Operator
   - **Problema:** Múltiples reinicios detectados (7+ restarts)
   - **Impacto:** Medio - Procesando análisis de mercado
   - **Logs:** `operator_crash.log`

3. **[ACTIVO]** EtherAI-Predictor
   - **Problema:** Usando LLM (Grok)
   - **Acción:** ELIMINADO (pm2 delete EtherAI-Predictor)
   - **Fecha:** 2026-04-17

### Warnings Resueltos

1. **[RESUELTO]** Fallback Local UI
   - Puerto 3001 expuesto a 0.0.0.0
   - Polling activado como fallback
   - Estado: Funcionando

2. **[RESUELTO]** Soberanía Matemática
   - EtherAI-Predictor LLM purgado
   - Enjambre ahora determinístico

### Métricas del Sistema

| Componente | Estado | Notas |
|------------|--------|-------|
| Redis | ✅ | 13,355 keys, 1.16GB |
| Agentes | ✅ | 16 activos (sin Predictor) |
| Puertos | ✅ | 3001, 8080, 3005, 6379 |
| Modo | 📄 | Paper Trading |

---

*Actualizado: 2026-04-17*