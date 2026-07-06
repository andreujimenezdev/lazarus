# Guía de instalación de Lazarus

Vas a convertir un móvil o tablet Android viejo en un pequeño servidor casero
(descargas, multimedia para la TV, bloqueo de anuncios y acceso remoto).

Hay **dos formas de instalar**. Elige una:

- **Opción A — Un clic desde el PC (recomendada).** Conectas el móvil por USB y
  un único script lo hace TODO solo. No tocas la terminal del móvil.
- **Opción B — Manual desde el móvil (avanzada).** Instalas Termux a mano y
  pegas un comando. Útil si no tienes el móvil a mano por cable.

> **¿32 o 64 bits?** Da igual: Lazarus funciona en ambos. El instalador detecta
> la arquitectura (`arm` de 32 bits como el Moto G5, o `arm64` de 64 bits) y
> elige los binarios correctos automáticamente.

> Consejo de batería: si tu dispositivo permite limitar la carga al 80%,
> actívalo. Alarga muchísimo la vida de la batería estando siempre enchufado.
> Lazarus también te avisará de temperatura y batería.

---

## Opción A — Instalación de un clic desde el PC ⭐

Es la forma más fácil. El script instala Termux y sus plugins, copia Lazarus, lo
instala dentro del móvil y te abre el panel. Tú solo preparas el móvil para que
acepte la conexión USB.

### A.1 — Prepara el móvil (2 minutos, una sola vez)

1. **Activa las Opciones de desarrollo:** Ajustes → Acerca del teléfono → pulsa
   **7 veces** sobre "Número de compilación".
2. Entra en Ajustes → **Opciones de desarrollo** y activa **Depuración USB**.
3. Conecta el móvil al PC con un cable USB.
4. En el móvil aparecerá **"¿Permitir depuración USB?"** → marca *Permitir
   siempre desde este equipo* y acepta.

### A.2 — Ten `adb` en el PC

El script necesita `adb` (Android Platform Tools). Si no lo tienes:

- Descarga el ZIP oficial:
  https://developer.android.com/tools/releases/platform-tools
- Descomprímelo en una carpeta. (El script lo busca en las rutas habituales; si
  no, añade esa carpeta al `PATH`.)

### A.3 — Ejecuta el instalador

Abre una terminal **en la carpeta del proyecto** y lanza:

**Windows (PowerShell):**

```powershell
powershell -ExecutionPolicy Bypass -File install\deploy-from-pc.ps1
```

**macOS / Linux:**

```bash
bash install/deploy-from-pc.sh
```

Eso es todo. Verás el progreso en la pantalla del PC:

1. Detecta el móvil y muestra su modelo/arquitectura.
2. Descarga e instala Termux + Termux:Boot + Termux:API (con permisos ya
   concedidos, sin diálogos).
3. Copia Lazarus al móvil y lanza la instalación dentro de Termux.
4. Espera a que termine (5–15 min, según descargas) mostrando el log.
5. Recupera el **token**, abre un túnel USB y te abre el **panel** en el
   navegador del PC.

Al final verás algo así:

```
[lazarus] ================ LAZARUS LISTO ================
[lazarus] En tu red WiFi:   http://192.168.1.129:8420
[lazarus] Desde este PC:    http://localhost:8420  (tunel USB activo)
[lazarus] Token de acceso:  cb61480cdc806ca1c616958336f8e2ab...
[lazarus] ==============================================
```

### A.4 — Dos ajustes finales en el móvil (una sola vez)

Para que Lazarus **sobreviva a reinicios y no lo mate Android**:

1. Abre la app **Termux:Boot** una vez (basta con abrirla).
2. Ajustes → Apps → **Termux** → Batería → **Sin restricciones**.
3. En algunos móviles, desactiva también el *phantom process killer* (busca tu
   modelo + "disable phantom process killer").

Listo. Salta a la sección **"Usar Lazarus"** más abajo.

---

## Opción B — Instalación manual desde el móvil (avanzada)

### B.1 — Instalar Termux

> ⚠️ **No instales Termux desde Google Play** (está desactualizado). Usa
> **F-Droid** o los APK de GitHub.

1. Instala **F-Droid** desde https://f-droid.org
2. En F-Droid instala **Termux** y, recomendado, **Termux:Boot**.

### B.2 — Preparar Termux

Abre Termux y ejecuta:

```bash
termux-setup-storage   # acepta el permiso que aparece
```

### B.3 — Instalar Lazarus (un comando)

```bash
curl -fsSL https://raw.githubusercontent.com/andreujimenezdev/lazarus/main/install/install.sh | bash
```

El instalador instala Node.js y Git, descarga Lazarus, compila el panel web y
configura el arranque automático. Cuando termine verás un mensaje **"Listo"**.

### B.4 — Arrancar el agente (si no se inició solo)

```bash
cd ~/lazarus/agent && termux-wake-lock && node src/index.js
```

Apunta el **token** que aparece en pantalla: es la contraseña del panel.

---

## Usar Lazarus

### Abrir el panel

- **Si usaste la Opción A**, ya se abrió en tu PC (`http://localhost:8420`). Para
  abrirlo desde el móvil o la TV usa la **IP en tu WiFi** que mostró el script
  (p. ej. `http://192.168.1.129:8420`).
- **Si usaste la Opción B**, busca la IP del móvil (Ajustes → WiFi → tu red) y
  abre `http://ESA_IP:8420` desde otro dispositivo de la misma WiFi.

Pega el **token** cuando te lo pida. ¡Ya estás dentro!

### Instalar la suite con un clic

En el panel, pulsa **"Instalar la suite"** para instalar de una vez:

- **Transmission** — descargas de torrents.
- **Tailscale** — acceso remoto seguro desde fuera de casa.
- **AdGuard Home** — bloqueo de anuncios para toda la red.

Verás el progreso en vivo.

### Flujo películas: descargar y ver en la TV (MiniDLNA)

Lazarus usa **MiniDLNA** como servidor multimedia (ligero, ideal para móviles
antiguos; se ve directamente en SmartTV por DLNA/UPnP sin instalar nada en la
TV).

1. En **Servicios**, instala **MiniDLNA** (si no está ya).
2. En **Descargas**, añade un enlace magnet. Se bajará a la carpeta de medios
   que indica el panel (algo como `.../Media`).
3. Cuando termine, en la **SmartTV** abre la app de DLNA/UPnP (o "Servidores de
   medios" / fuente "Lazarus") y reproduce el archivo. Se ve en streaming.

> ¿Por qué no Jellyfin? En móviles antiguos de 32 bits no hay runtime de .NET en
> Termux, así que Jellyfin no arranca. MiniDLNA está escrito en C, es multi-arch
> y cumple el mismo objetivo: ver tus descargas en la tele.

### Acceso desde fuera de casa

En **Acceso remoto**: pulsa **"Conectar Tailscale"**, abre la URL de login y
autentícate. Desde cualquier sitio podrás abrir el panel por la IP de Tailscale,
sin abrir puertos en el router.

> Nota: en Android muy antiguos (8.1, kernel < 5.8) el binario oficial de
> Tailscale puede fallar (`SIGSYS faccessat2`). Es una limitación del sistema,
> no de Lazarus. Ver `services/tailscale/README.md`.

---

## Problemas frecuentes

| Síntoma | Solución |
|---|---|
| El script de PC no ve el móvil | Revisa el cable (que sea de datos), que la Depuración USB esté activa y que aceptaste el diálogo en el móvil. Prueba `adb devices`. |
| "INSTALL_FAILED_UPDATE_INCOMPATIBLE" | Ya hay un Termux con otra firma. Desinstálalo (`adb uninstall com.termux`) y reintenta. |
| No puedo abrir el panel desde otro equipo | Comprueba que ambos están en la **misma WiFi** y que el agente sigue corriendo. |
| El servidor se apaga solo | Desactiva la optimización de batería para Termux y revisa el phantom process killer. |
| "Token inválido" | Copia el token completo, sin espacios. |
| AdGuard no bloquea en otros equipos | En Android sin root el puerto 53 puede estar limitado; apunta el DNS de tu router a la IP del móvil. |
| La TV no encuentra MiniDLNA | Asegúrate de que la TV está en la misma WiFi y de que hay archivos en la carpeta de medios. Reinicia MiniDLNA desde Servicios. |

---

¿Algo no encaja? Abre un issue con el modelo de tu dispositivo y la versión de
Android. ¡Las pruebas con distintos móviles ayudan muchísimo!
