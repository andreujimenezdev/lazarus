# Contribuir a Lazarus

¡Gracias por querer revivir e-waste con nosotros! Lazarus es un proyecto
comunitario y toda ayuda es bienvenida: código, documentación, pruebas en
distintos modelos de móvil, traducciones o simplemente reportar un fallo.

## Formas de contribuir

- **Probar en tu dispositivo** — Lazarus vive de saber qué móviles funcionan.
  Abre un issue contando tu modelo, versión de Android y qué tal fue (ver
  [`docs/compatibility.md`](docs/compatibility.md)).
- **Reportar bugs** — usa la plantilla de _Bug report_.
- **Proponer mejoras** — usa la plantilla de _Feature request_.
- **Enviar Pull Requests** — corrige bugs, añade servicios a la suite, mejora el
  panel o la documentación.

## Estructura del repo

```
agent/      Node.js: corre en el móvil dentro de Termux (API HTTP/WS)
web/        Panel de control en React (Vite) + PWA
android/    APK launcher (WebView) para el día a día
install/    Instaladores (un clic desde PC, una línea en Termux)
services/   Definiciones y docs de los servicios instalables
docs/       Compatibilidad, instalación, persistencia, seguridad
```

## Entorno de desarrollo

Requisitos: **Node.js ≥ 18** y npm. (Para el APK: JDK 17 y el SDK de Android.)

```bash
# Terminal 1 — agente
cd agent && npm install && npm run dev

# Terminal 2 — panel web
cd web && npm install && npm run dev
```

- Panel en desarrollo: `http://localhost:5173` (Vite).
- El agente escucha en `http://localhost:8420`. En red local de confianza
  (loopback / LAN privada) **no pide token**; desde fuera (IP pública /
  Tailscale) sí. Puedes forzar token en LAN con `LAZARUS_TRUST_LAN=0`.

Para construir el panel que sirve el agente: `cd web && npm run build` (genera
`web/dist`, que el agente sirve de forma estática).

### Compilar el APK (opcional)

```bash
cd android && ./gradlew assembleDebug
# salida: android/app/build/outputs/apk/debug/app-debug.apk
```

## Estilo de código

- JavaScript moderno (ESM), 2 espacios de indentación, comillas dobles, punto y
  coma. El código actual está formateado al estilo Prettier por defecto;
  manténlo consistente con los archivos vecinos.
- Comentarios que expliquen el **porqué**, no el qué. En español, como el resto
  del proyecto.
- Cambios mínimos y enfocados: un PR, un objetivo.

## Flujo de Pull Request

1. Haz fork y crea una rama descriptiva (`fix/...`, `feat/...`, `docs/...`).
2. Haz cambios pequeños y verificables. Si tocas el panel, comprueba que
   `npm run build` pasa; si tocas el agente, que arranca (`npm start`).
3. Si puedes, prueba en un dispositivo real y dilo en la descripción del PR
   (modelo + versión de Android).
4. Abre el PR contra `main` rellenando la plantilla. Enlaza el issue si aplica.

## Compatibilidad de navegador

El panel se sirve dentro del WebView del sistema de Android, que en dispositivos
antiguos puede ser **Chrome 100 o anterior**. Evita CSS/JS que requieran
versiones muy recientes (p. ej. `color-mix()` necesita Chrome 111+). Cuando uses
una característica moderna, añade un _fallback_.

## Reportar vulnerabilidades

No abras un issue público para fallos de seguridad. Sigue [`SECURITY.md`](SECURITY.md).

## Licencia

Al contribuir, aceptas que tu aportación se publique bajo la licencia
[MIT](LICENSE) del proyecto.
