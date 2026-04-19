# API Endpoints - EtherAI AgentTrade OS

## Base URL
```
http://localhost:3001
```

## Endpoints Principales

### Health & Status
| Método | Endpoint | Descripción |
|--------|----------|-------------|
| GET | `/api/health` | Health check del servidor |
| GET | `/api/status` | Estado general del sistema |
| GET | `/api/metrics` | Métricas de rendimiento |

### Señales (Signals)
| Método | Endpoint | Descripción |
|--------|----------|-------------|
| GET | `/api/signals` | Lista de señales activas |
| GET | `/api/signals/:symbol` | Señal de un símbolo específico |
| GET | `/api/signals/history` | Historial de señales |

### Trades
| Método | Endpoint | Descripción |
|--------|----------|-------------|
| GET | `/api/trades` | Historial de trades |
| GET | `/api/trades/:id` | Trade específico |
| GET | `/api/trades?ticker=XXX` | Trades por ticker |

### Posiciones (Positions)
| Método | Endpoint | Descripción |
|--------|----------|-------------|
| GET | `/api/positions` | Posiciones abiertas |
| GET | `/api/positions/:symbol` | Posición de un símbolo |

### Precios (Prices)
| Método | Endpoint | Descripción |
|--------|----------|-------------|
| GET | `/api/prices` | Todos los precios actuales |
| GET | `/api/prices/:symbol` | Precio de un símbolo |

### Reportes
| Método | Endpoint | Descripción |
|--------|----------|-------------|
| GET | `/api/reports/daily` | Reporte diario |
| GET | `/api/reports/trades` | Reporte de trades |
| GET | `/api/reports/trades?ticker=XXX` | Trades por ticker |
| GET | `/api/reports/audit` | Auditoría quant (QuantAuditView) |

### WebSocket
| Endpoint | Descripción |
|----------|-------------|
| `ws://localhost:3001/socket.io/` | Socket.io para datos en tiempo real |

## Ejemplos de Uso

```bash
# Health check
curl http://localhost:3001/api/health

# Ver señales activas
curl http://localhost:3001/api/signals

# Trades de un activo
curl http://localhost:3001/api/reports/trades?ticker=BTCUSDT

# Precio actual
curl http://localhost:3001/api/prices/BTCUSDT
```

## Códigos de Estado

| Código | Significado |
|--------|-------------|
| 200 | OK |
| 400 | Bad Request |
| 404 | No encontrado |
| 500 | Error del servidor |

## Notas

- Todos los endpoints devuelven JSON
- Los timestamps están en formato Unix o ISO 8601
- Los precios pueden incluir precisión variable según el activo
- WebSocket recomendado para datos en tiempo real

---

*Documento generado: 2026-04-17*
*Versión: EtherAI AgentTrade OS v2.9*