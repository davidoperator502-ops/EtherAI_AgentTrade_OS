# 📡 OMNI-BROADCAST V172.0 - GUÍA DE CONFIGURACIÓN

## 🚀 INICIAR BROADCAST

```bash
# Ejecutar desde la raíz del proyecto
./start-broadcast.sh
```

Este comando:
1. ✅ Verifica que el backend esté corriendo (puerto 3001)
2. ✅ Verifica que el frontend esté corriendo (puerto 8080)
3. ✅ Abre Chrome en modo KIOSCO (pantalla completa)
4. ✅ Navega automáticamente a http://localhost:8080/stream-hud

---

## 📺 CONFIGURAR MULTI-STREAM EN OBS

### Paso 1: Abrir OBS Studio
```bash
obs
```

### Paso 2: Verificar Plugin Multi-RTMP
- Ir a **Herramientas** → debería aparecer **"Multi-RTMP Output"**
- Si no aparece, el plugin no se cargó correctamente

### Paso 3: Configurar Destinos

#### Twitch
- **Server:** `rtmp://live.twitch.tv/app`
- **Stream Key:** Obtener en https://dashboard.twitch.tv/stream-key

#### Kick
- **Server:** `rtmp://live.kick.com/app`
- **Stream Key:** Obtener en https://kick.com/dashboard/settings/stream

#### TikTok
- Usar **TikTok Live Center**: https://tiktok.livecenter.io
- Genera una RTMP url y stream key desde ahí

### Paso 4: Iniciar Transmisión
- En OBS: **Controls** → **Start Streaming**

---

## 🔗 OBTENER STREAM KEYS

| Plataforma | URL |
|------------|-----|
| Twitch | https://dashboard.twitch.tv/settings/stream |
| Kick | https://kick.com/dashboard/settings/stream |
| TikTok | https://tiktok.livecenter.io (crear cuenta) |

---

## 📦 ARCHIVOS DEL SISTEMA

| Archivo | Descripción |
|---------|-------------|
| `start-broadcast.sh` | Script completo (backend + frontend + kiosk) |
| `start-radar.sh` | Script simple (solo frontend + kiosk) |
| `frontend/public/qr-checkout.png` | QR code para OBS |
| `frontend/dist/qr-checkout.png` | QR en build de producción |

---

## 🧪 COMANDOS DE PRUEBA

```bash
# Verificar backend
curl http://localhost:3001/health

# Verificar frontend
curl http://localhost:8080

# Verificar stream-hud
curl http://localhost:8080/stream-hud

# Regenerar QR
cd frontend && npm run qr
```

---

## ⚠️ NOTAS

1. **Chrome/Kiosco:** Se abre en una sesión existente si ya hay una corriendo
2. **OBS Plugin:** Requiere OBS reiniciado si acabas de instalar el plugin
3. **TikTok:** No acepta RTMP directo - necesitas TikTok Live Center como puente
4. **Calidad:** Usar 1080p60 para Twitch/Kick, 720p30 para TikTok
