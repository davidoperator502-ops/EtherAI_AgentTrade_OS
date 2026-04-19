# 🦅 ETHERAI SKYNET - MANUAL DE OPERACIONES TÁCTICAS
**Ubicación del Búnker:** Servidor Local (Debian 13)
**Red Segura:** Tailscale VPN (Zero-Trust)
**Arquitectura:** Backend (Docker/Node.js) + Frontend (React/Vite) + Desktop (Electron)

---

## 🚀 1. COMANDOS RÁPIDOS (ATAJOS DE SISTEMA)
Estos comandos funcionan desde cualquier lugar de la terminal de Debian (requieren haber configurado el `~/.bashrc`). Son la forma más rápida de controlar el motor en segundo plano.

| Comando | Acción Exacta |
| :--- | :--- |
| `sstart` | Enciende el Backend (Docker) silenciosamente en segundo plano. |
| `sstop` | Apaga completamente el Backend y libera los puertos. |
| `slogs` | Muestra la "Matrix" en vivo. Los logs del motor cuantico cayendo en tiempo real. (Usa `Ctrl+C` para salir). |
| `sstatus` | Muestra si los contenedores de Docker están vivos o caídos. |
| `sbackup` | Comprime y guarda un backup local de la carpeta `/data` (Historial y Saldos). |
| `sremote` | Muestra tu IP de Tailscale para que sepas cómo conectar tu celular. |

---

## 🖥️ 2. COMANDOS DEL COMMAND CENTER (FRONTEND & DESKTOP)
Estos comandos se ejecutan ÚNICAMENTE ubicándose en la carpeta del proyecto: `cd ~/EtherAI AgentTrade OS`

* **npm run app:dev**
  * **Uso:** El comando de uso diario para el Comandante sentado en el PC.
  * **Acción:** Levanta el servidor web (puerto 8080) Y abre inmediatamente la ventana inmersiva oscura de la Aplicación Nativa (Electron).

* **npm run dev**
  * **Uso:** Desarrollo ligero / Acceso Remoto.
  * **Acción:** Levanta solo el servidor web en el puerto 8080. Útil si solo vas a monitorear desde el celular vía Tailscale y no quieres abrir la ventana en el PC.

* **npm run app:build:linux**
  * **Uso:** Producción / Forjado Final.
  * **Acción:** Empaqueta todo el código y genera un archivo instalable `.deb` y un `.AppImage` en la carpeta `dist_electron/`.

---

## 🐳 3. COMANDOS PROFUNDOS DE DOCKER (BACKEND MANUAL)
Si los atajos fallan o necesitas mantenimiento profundo, usa los comandos nativos de Docker ubicándote en la carpeta del proyecto.

* `sudo docker compose up -d --build` -> Reconstruye la imagen desde cero y enciende el sistema. Úsalo si modificaste el `server.js` o instalaste nuevas dependencias (ej. Telegram).
* `sudo docker compose down -v` -> ⚠️ APAGADO DESTRUCTIVO. Apaga el sistema y borra las redes temporales (No borra tu historial JSON, pero limpia el caché de Docker).
* `sudo docker compose restart` -> Reinicia el motor sin reconstruirlo.

---

## 📡 4. RED Y TELEMETRÍA
* **Celular (App Tailscale):** Asegúrate de que Tailscale esté en verde (Activo).
* **IP del Servidor:** Ejecuta `tailscale ip -4` en Debian para saber tu IP mágica (ej. `100.x.x.x`).
* **Acceso Remoto:** En el navegador del celular entra a `http://100.x.x.x:8080`.
* **Puertos del Sistema:**
  * `8080`: Frontend (Vite / Interfaz Visual).
  * `3001`: Backend HTTP (API REST).
  * `3002`: Backend WebSocket (Streaming de precios y logs).

---

## 🚑 5. SOLUCIÓN DE PROBLEMAS CRÍTICOS (TROUBLESHOOTING)

**Error 1: "EADDRINUSE: address already in use :::3001" o ":::8080"**
* **Significado:** Un proceso fantasma se quedó usando el puerto. Skynet no puede arrancar.
* **Solución Letal:**
  1. Para matar el puerto 3001: `sudo lsof -ti:3001 | xargs -r sudo kill -9`
  2. Para matar el puerto 8080: `sudo lsof -ti:8080 | xargs -r sudo kill -9`

**Error 2: No llegan correos del Informe Táctico**
* **Solución:** Verifica tu archivo `.env.local`. El `EMAIL_USER` y `EMAIL_PASS` (App Password de Google) deben estar correctos. Verifica la consola con `slogs`.

**Error 3: El Frontend muestra Letras Rojas "404 Failed to Fetch"**
* **Solución:** Significa que el Frontend (React) encendió, pero el Backend (Docker) está apagado. Ejecuta `sstart` para levantar el motor trasero.
