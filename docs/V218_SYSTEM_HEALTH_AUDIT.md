# V218.0 SYSTEM HEALTH AUDIT - OMNI-DIAGNOSTIC & LIVE FIRE PROTOCOL

**Versión:** V218.0  
**Fecha:** 31 Marzo 2026  
**Clasificación:** OPERACIONAL  
**Estado:** DESPLEGADO

---

## 📋 RESUMEN EJECUTIVO

El protocolo V218.0 establece una auditoría profunda y una prueba de fuego (Live Fire Test) para verificar que todo el sistema operativo de trading está funcionando correctamente, desde Binance hasta el Frontend.

### Componentes Desplegados:
1. **Omni-Diagnostic Script** (`backend/scripts/omni-diagnostic.js`)
2. **Live Fire Test Endpoint** (`POST /api/admin/live-fire-test`)

---

## 🔧 FASE 1: SCRIPT DE DIAGNÓSTICO MAESTRO

### Ubicación
```
backend/scripts/omni-diagnostic.js
```

### Ejecución

```bash
cd backend
node scripts/omni-diagnostic.js
```

### Que Verifica

| # | Componente | Descripción |
|---|------------|-------------|
| 1 | **Variables de Entorno** | ADMIN_SECRET_KEY, JWT_SECRET, SUPABASE_URL, etc. |
| 2 | **PM2 Microservicios** | Procesos corriendo en PM2 |
| 3 | **Binance WebSocket** | Conexión a API REST de Binance |
| 4 | **AutoPilot** | Estado de estrategia activa |
| 5 | **Base de Datos** | Conexión a Supabase y tabla trades |
| 6 | **Socket.IO** | Estado del servidor de sockets |

### Salida Esperada

```
╔═══════════════════════════════════════════════════════════════════╗
║         OMNI-DIAGNOSTIC V218.0 - SISTEMA DE AUDITORÍA PROFUNDA           ║
║                  Live Fire Protocol - Proof of Life                    ║
╚═══════════════════════════════════════════════════════════════════╝

[1/6] VERIFICANDO VARIABLES DE ENTORNO...
  ✓ ADMIN_SECRET_KEY: DEFINED
  ✓ JWT_SECRET: DEFINED
  ✓ SUPABASE_URL: DEFINED
  ✓ SUPABASE_ANON_KEY: DEFINED

  ✅ ESTADO: VARIABLES CONFIGURADAS

[2/6] VERIFICANDO ESTADO PM2...
  ✓ Procesos PM2 encontrados: X
  ✓ Corriendo: X

...

╔═══════════════════════════════════════════════════════════════════╗
║                        RESUMEN DE AUDITORÍA                            ║
╚═══════════════════════════════════════════════════════════════════╝

  🟢 Variables de Entorno      PASS
  🟢 PM2 Microservicios       PASS
  🟢 Binance WebSocket        PASS
  🟢 AutoPilot               PASS
  🟢 Base de Datos           PASS
  🟢 Socket.IO               PASS

RESULTADOS: 6 PASADOS | 0 ADVERTENCIAS | 0 FALLOS

╔═══════════════════════════════════════════════════════════════════╗
║           🚀 SISTEMA ARMADO - OPERACIONES LISTAS 🚀                   ║
╚═══════════════════════════════════════════════════════════════════╝
```

---

## 🔥 FASE 2: ENDPOINT DE LIVE FIRE TEST

### Ubicación
```
POST /api/admin/live-fire-test
```

### Autenticación
Requiere `adminKey` en el body igual a `ADMIN_SECRET_KEY` del archivo `.env.local`.

### Ejemplo de Uso

```bash
curl -X POST http://localhost:3001/api/admin/live-fire-test \
  -H "Content-Type: application/json" \
  -d '{"adminKey":"TU_ADMIN_SECRET_KEY"}'
```

### Que Hace Este Endpoint

1. **Ignora RSI** temporalmente
2. **Fuerza creación** de un trade simulado
   - Símbolo: BTCUSDT
   - Tipo: LONG
   - PnL: +0.01%
3. **Guarda** el trade en la base de datos (Supabase o local)
4. **Emite evento** `trade_executed` via Socket.IO
5. **Notifica** al Frontend con beep y actualización en tiempo real

### Respuesta Exitosa

```json
{
  "success": true,
  "message": "Live Fire Test completado exitosamente",
  "testTrade": {
    "id": "LIVE-FIRE-1709234567890",
    "symbol": "BTCUSDT",
    "side": "LONG",
    "entryPrice": 70000.00,
    "exitPrice": 70007.00,
    "pnl": 0.007,
    "pnlPercent": 0.01,
    "isTestTrade": true
  },
  "timestamp": 1709234567890
}
```

---

## ✅ VERIFICACIÓN EN FRONTEND

### Que Ocurrirá en el Navegador

1. **Sonará un BEEP** - Notificación de trade ejecutado
2. **Daily Briefing** mostrará 1 operación nueva
3. **Swarm Analytics** se actualizará sin recargar
4. **Stream HUD** mostrará el trade en tiempo real

---

## 🚀 COMANDOS RÁPIDOS

### Diagnóstico Completo
```bash
node backend/scripts/omni-diagnostic.js
```

### Live Fire Test
```bash
curl -X POST http://localhost:3001/api/admin/live-fire-test \
  -H "Content-Type: application/json" \
  -d '{"adminKey":"'$ADMIN_SECRET_KEY'"}'
```

---

## 🎯 CRITERIOS DE ÉXITO

| criteria | Resultado |
|----------|-----------|
| Omni-Diagnostic muestra todos los checkeos en VERDE | ✅ Sistema saludable |
| Live Fire Test responde con `success: true` | ✅ Pipeline funcional |
| Frontend recibe evento `trade_executed` | ✅ Socket.IO operativo |
| Trade aparece en Daily Briefing | ✅ Integración completa |

---

## 🔧 TROUBLESHOOTING

### Si Omni-Diagnostic Falla

1. **Variables de Entorno**: Verificar `.env.local` existe en `/backend`
2. **PM2**: Ejecutar `pm2 list` para ver procesos
3. **Supabase**: Verificar tabla `trades` existe en Supabase Dashboard

### Si Live Fire Test Falla

1. **401 Unauthorized**: Verificar `adminKey` coincide con `ADMIN_SECRET_KEY`
2. **500 Error**: Revisar logs del servidor con `pm2 logs server`

---

## 📊 LOGS DE AUDITORÍA

Los resultados se pueden encontrar en:
- Console del servidor: `pm2 logs server`
- Frontend: Pestaña "Quantum Log" en el HUD

---

**Comandante Davicho:** Una vez completado el diagnóstico y la prueba de fuego, el sistema estará validado y listo para operar en producción.
