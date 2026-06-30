# Lazarus Launcher (APK)

App Android fina (un WebView) que envuelve el panel de Lazarus y lo convierte en
una app instalable con su icono. Pensada para tu **móvil del día a día** como
mando a distancia del servidor.

> ¿Solo quieres "una app" sin compilar nada? El panel ya es una **PWA**: ábrelo
> en Chrome y usa **"Añadir a pantalla de inicio"**. Este APK es la versión
> nativa empaquetada.

## Qué hace

- Carga el panel web del agente en pantalla completa.
- En el primer arranque pide la **dirección del panel** (la IP de tu LAN o el
  nombre de Tailscale; incluye `?token=…` para entrar directo) y la recuerda.
- Botón atrás navega el historial del WebView.
- **Mantén pulsado** en la pantalla para cambiar la dirección.

## Requisitos para compilar

- **Android Studio** (recomendado) o el **SDK de Android** + JDK 17.
- Este scaffold **no incluye el Gradle wrapper** (es un binario). Genéralo una
  vez con Android Studio (lo hace solo al abrir el proyecto) o con Gradle:

```bash
cd android
gradle wrapper        # genera ./gradlew y gradle/wrapper/*
```

## Compilar el APK

Con Android Studio: abre la carpeta `android/`, deja que sincronice y pulsa
**Build → Build APK(s)**.

Por línea de comandos (tras generar el wrapper):

```bash
cd android
./gradlew assembleDebug
# APK resultante:
# app/build/outputs/apk/debug/app-debug.apk
```

Instálalo en el móvil:

```bash
adb install app/build/outputs/apk/debug/app-debug.apk
```

(Para distribuir, genera un build `release` firmado con tu propia clave.)

## Configurar la conexión

Al abrir la app por primera vez, pega la URL del panel. Ejemplos:

- LAN:        `http://192.168.1.50:8420/?token=TU_TOKEN`
- Tailscale:  `http://tu-dispositivo.tu-tailnet.ts.net:8420/?token=TU_TOKEN`

El token aparece en el log del agente al arrancar. La app lo abre con
`?token=…`, que el panel guarda y limpia de la barra de direcciones.

## Notas

- El manifest permite tráfico **HTTP en claro** porque el panel en la LAN se
  sirve por HTTP. Para acceso remoto, **Tailscale ya cifra** el tránsito; o sirve
  el panel por HTTPS (ver `docs/seguridad.md`).
- Si usas HTTPS **autofirmado**, el WebView rechazará el certificado. Usa HTTP en
  LAN, Tailscale, o un certificado de confianza.

## Roadmap

- [ ] Pantalla de ajustes nativa (cambiar URL/token sin long-press).
- [ ] Soporte de descarga de archivos desde el WebView (guardar en el móvil).
- [ ] Accesos directos (App Shortcuts) a Descargas/Jellyfin/NAS.
