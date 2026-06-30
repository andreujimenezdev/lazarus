# Persistencia: que Android no mate Lazarus

El mayor reto de usar un Android como servidor es que el sistema **mata procesos
en segundo plano** para ahorrar batería. Lazarus usa una **defensa por capas**.
Esta guía explica cada amenaza, su contramedida y los pasos por fabricante.

> El panel tiene un apartado **Persistencia** (un "doctor") que comprueba en vivo
> qué piezas están activas y te guía con el resto.

## Las amenazas y sus contramedidas

### 1. Optimización de batería / Doze
Android suspende apps en segundo plano.
- **Solución**: Ajustes → Apps → **Termux** → Batería → **Sin restricciones**.
  Haz lo mismo con **Tailscale** si lo usas.

### 2. Phantom Process Killer (Android 12+) — el más importante
Android mata procesos "hijo" cuando hay muchos o consumen CPU. Como Termux lanza
cada servicio (Transmission, tailscaled, Jellyfin, AdGuard…) como hijo, los va
matando. **Hay que desactivarlo.**

**Opción A — ADB desde un PC (recomendada).** Activa "Depuración por USB" en el
móvil, conéctalo y ejecuta el script incluido:

```bash
# Windows
powershell -ExecutionPolicy Bypass -File install\setup-adb.ps1

# macOS / Linux
bash install/setup-adb.sh
```

O manualmente:

```bash
adb shell "/system/bin/device_config set_sync_disabled_for_tests persistent"
adb shell "/system/bin/device_config put activity_manager max_phantom_processes 2147483647"
adb shell settings put global settings_enable_monitor_phantom_procs false
```

**Opción B — sin PC, con Shizuku.** Instala Shizuku (actívalo por wireless
debugging) y, desde una app de terminal con permisos de Shizuku, lanza los
mismos comandos `settings`/`device_config`.

Reinicia el móvil después para que el cambio quede fijo.

### 3. Sueño profundo de la CPU
El procesador se duerme y pausa los servicios.
- **Solución**: `termux-wake-lock` (Lazarus lo lanza al arrancar; también puedes
  activarlo desde el botón del panel → Persistencia). Mantiene una notificación
  persistente que convierte a Termux en *foreground service*, más difícil de
  matar.

### 4. Low Memory Killer
Mata procesos cuando falta RAM.
- **Solución**: usa servicios ligeros; idealmente un dispositivo con ≥3 GB de
  RAM. Evita el transcodificado pesado de Jellyfin.

### 5. Que un servicio se caiga
- **Solución**: Lazarus se instala como servicio supervisado con
  **termux-services** (runit): si el agente se cae, `runsv` lo reinicia solo.

### 6. Reinicio del dispositivo
- **Solución**: **Termux:Boot** arranca el supervisor al encender. Instala la app
  Termux:Boot desde F-Droid y **ábrela una vez** para registrar el arranque.

## Ajustes por fabricante

Los OEM añaden sus propios asesinos de procesos. Referencia canónica:
**https://dontkillmyapp.com** (busca tu marca). Resumen:

| Marca | Qué hacer |
|---|---|
| **Samsung (One UI)** | Quita Termux de "Aplicaciones en suspensión" y "en suspensión profunda"; Batería → Sin restricciones; desactiva "Optimizar ajustes". |
| **Xiaomi / Redmi (MIUI/HyperOS)** | Autostart activado para Termux; Batería → Sin restricciones; bloquea la app en recientes (candado). |
| **Huawei** | App launch → gestión manual: activa Auto-launch, Secondary launch y Run in background. |
| **OnePlus / Oppo / Realme (ColorOS)** | Permitir auto-inicio; Batería → No optimizar; bloquear en recientes. |
| **Google Pixel** | Batería → Sin restricciones (suele bastar, pero el phantom killer sigue aplicando: desactívalo). |

## Lista de verificación rápida

1. Termux + plugins **desde F-Droid** (mismo origen de firma).
2. **Termux:Boot** instalado y abierto una vez.
3. Batería **Sin restricciones** para Termux (y Tailscale).
4. **Phantom Process Killer desactivado** (ADB o Shizuku).
5. **termux-services** configurado (lo hace `install.sh`).
6. **Wake lock** activo (botón en el panel o automático al arrancar).
7. Ajustes del **fabricante** (dontkillmyapp).
8. Dispositivo **enchufado**.

El apartado **Persistencia** del panel te dice cuáles de estos puede verificar y
cuáles quedan en tu mano.
