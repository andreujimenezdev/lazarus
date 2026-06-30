# PhotoPrism en Lazarus (EXPERIMENTAL)

PhotoPrism es una **galería de fotos auto-alojada con IA** (álbumes automáticos,
búsqueda por contenido, reconocimiento de caras, mapa, etc.): la alternativa más
parecida a Google Photos que puedes tener en casa.

> ⚠️ **Lee esto antes de instalarlo.** PhotoPrism es **pesado**. En Lazarus se
> ofrece como servicio **opcional y experimental**, recomendado **solo en
> dispositivos de 64 bits (arm64) con 3-4 GB de RAM**. En móviles de 32 bits el
> paquete oficial es experimental y puede **no arrancar**. Si lo que quieres es
> respaldar tus fotos sin complicaciones, usa **Syncthing** (`services/syncthing`).

## Por qué es "limitada" y no como MiniDLNA/Syncthing

- Aunque PhotoPrism es un binario en Go, en ejecución es una aplicación completa:
  indexa, genera miniaturas y (si lo activas) corre **TensorFlow** para
  clasificar imágenes y caras. Eso quiere **CPU y RAM** que un móvil viejo de
  gama baja no tiene.
- Los **binarios oficiales** requieren **glibc ≥ 2.35**. Por eso Lazarus lo corre
  dentro de **Debian Bookworm vía proot-distro** (Termux no cumple esa glibc).
- **Sin Docker**: en Android sin root no hay Docker. Usamos los paquetes oficiales
  bare-metal (`.deb` para arm64, `.tar.gz` para arm), que la propia PhotoPrism
  marca como "solo para usuarios avanzados".

## Qué hace Lazarus al instalarlo

1. **Comprueba la arquitectura**. En `arm64` continúa con el `.deb` oficial; en 32
   bits avisa (paquete experimental) y lo intenta con el `.tar.gz`; otras arch se
   abortan.
2. Instala **proot-distro** y una **Debian**.
3. Dentro de Debian descarga e instala PhotoPrism en `/opt/photoprism`
   (`curl .../deb/arm64.deb` + `apt install`, o el `arm.tar.gz` en 32 bits).

## Arranque y configuración

Lazarus arranca PhotoPrism así (puerto **2342**, base de datos **SQLite** por
defecto, sin dependencias extra):

- Monta las fotos del Android (`/storage/emulated/0`) dentro de la proot como
  `/photos` y las usa como **biblioteca de originales** (solo lectura indexada).
- GUI en `http://<ip-del-movil>:2342`.
- Usuario **admin**, contraseña inicial **`lazarus`** → **cámbiala** en cuanto
  entres (Settings → Account).

Variables relevantes (puedes ajustarlas editando el `start` del servicio en
`agent/src/services/catalog.js`):

```
PHOTOPRISM_HTTP_HOST=0.0.0.0
PHOTOPRISM_HTTP_PORT=2342
PHOTOPRISM_DATABASE_DRIVER=sqlite
PHOTOPRISM_STORAGE_PATH=/opt/photoprism/storage   # índices, miniaturas, sidecars
PHOTOPRISM_ORIGINALS_PATH=/photos                 # tus fotos (montadas por --bind)
PHOTOPRISM_ADMIN_PASSWORD=lazarus
```

Tras el primer arranque, entra en la GUI y pulsa **Library → Index** para que
escanee tus fotos. La primera indexación puede tardar **bastante** en un móvil.

## Rendimiento: recomendaciones

- **Desactiva el ML pesado** si va lento: en Settings, baja/oculta
  reconocimiento facial y clasificación. Indexar sin TensorFlow es mucho más
  ligero.
- Usa una **microSD** para `PHOTOPRISM_STORAGE_PATH` si generas muchas miniaturas.
- No esperes fluidez de un NAS x86: en hardware reciclado, PhotoPrism es para
  **consultar tu archivo**, no para uso intensivo en tiempo real.

## Estado en el panel

Se detecta el binario en
`.../installed-rootfs/debian/opt/photoprism/bin/photoprism` y la ejecución con
`pgrep -f '[p]hotoprism'`. Desde **Servicios** puedes arrancarlo/pararlo.

## Honestidad sobre las pruebas

Syncthing y el resto del flujo se validaron en un dispositivo real de 32 bits
(Moto G5 Plus). **PhotoPrism no se ha podido validar en un arm64 físico** dentro
de este proyecto: la receta sigue la documentación oficial de PhotoPrism para
instalación bare-metal, pero en tu dispositivo concreto puede requerir ajustes.
Si lo pruebas, abre un issue contando arquitectura, RAM y resultado: ayuda mucho.

## Alternativa recomendada

Para el caso de uso habitual ("que mis fotos se guarden solas en mi servidor"),
**Syncthing** es más ligero, fiable y funciona en cualquier arquitectura. Deja
PhotoPrism para cuando tengas un Android de 64 bits con RAM de sobra y quieras la
experiencia tipo Google Photos.
