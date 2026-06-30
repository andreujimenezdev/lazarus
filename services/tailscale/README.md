# Tailscale en Lazarus

Tailscale crea una **red privada segura** (una "tailnet", basada en WireGuard)
entre tus dispositivos. Te permite acceder al panel de Lazarus y a sus servicios
**desde cualquier sitio, sin abrir puertos** en el router y sin IP pública.

Forma parte de la **suite Lazarus**.

## Sin proot: nativo en Termux

Tailscale corre nativo (sin proot). Como Termux no tiene root, se ejecuta en modo
**userspace networking** (sin interfaz TUN del kernel), usando socket y estado en
`$HOME/.tailscale` (en Termux no existe `/var`).

## Instalación multi-arquitectura

Lazarus instala Tailscale de forma robusta:

1. **Intenta el paquete de Termux** (`pkg install tailscale`): es la vía ideal en
   dispositivos de 64 bits y arquitecturas soportadas, porque viene parcheado.
2. **Si no está en los repos** (típico en 32 bits, donde Termux no lo empaqueta),
   descarga el **binario estático oficial** de Tailscale eligiendo la arquitectura
   correcta (`arm`, `arm64`, `amd64`, `386`).
3. Ejecuta `tailscale version` como **smoke test** para confirmar que el binario
   arranca en este aparato.

## Instalación manual (referencia)

El botón "Instalar la suite" del panel automatiza todo lo anterior. A mano:

```bash
# 1. Instala Tailscale (paquete o binario oficial segun arquitectura)
pkg install -y tailscale   # o descarga el binario de pkgs.tailscale.com

# 2. Arranca el daemon en modo userspace (sin root), con socket en $HOME
mkdir -p $HOME/.tailscale
tailscaled --tun=userspace-networking --socks5-server=localhost:1055 \
  --state=$HOME/.tailscale/tailscaled.state \
  --socket=$HOME/.tailscale/tailscaled.sock

# 3. En otra sesión, inicia sesión (devuelve una URL de login)
tailscale --socket=$HOME/.tailscale/tailscaled.sock up
```

Para detenerlo:

```bash
pkill -f tailscaled
```

## Conexión guiada desde el panel

No necesitas la terminal para iniciar sesión. En la sección **Acceso remoto** del
panel:

1. Pulsa **"Conectar Tailscale"**.
2. Lazarus arranca `tailscaled`, ejecuta `tailscale up` y **captura la URL de
   login** que devuelve.
3. Abre esa URL, autentícate con tu cuenta (Google, GitHub, Microsoft…) y
   autoriza el dispositivo.
4. El panel mostrará el estado **Activo** con la IP y el nombre DNS del aparato.

Desde otro dispositivo de tu tailnet, abre `http://<nombre-o-IP-tailscale>:8420`
para llegar al panel de Lazarus.

## Notas y limitaciones en Android

- **Userspace networking**: al no haber root, el tráfico pasa por el proxy
  SOCKS5 local (`localhost:1055`). Es suficiente para servir el panel y los
  servicios de Lazarus.
- **Persistencia**: Lazarus reanuda `tailscaled` al arrancar el agente, y el
  agente lo arranca **Termux:Boot** tras un reinicio. Tras el primer login no
  hace falta volver a autenticarse.
- **Sin abrir puertos**: no expones nada a Internet; solo los dispositivos de tu
  tailnet ven el panel.
- **Android muy antiguo (kernel viejo)**: en dispositivos con Android 8/9 (kernel
  < 5.8), el binario oficial de Tailscale puede morir nada más arrancar con
  `SIGSYS: bad system call` (el filtro **seccomp** de Android bloquea el syscall
  `faccessat2` que usa el runtime de Go moderno). Es una limitación del SO, no de
  Lazarus: el smoke test lo detecta y marca la instalación como fallida en vez de
  dejar un binario inservible. En estos equipos, usa Tailscale en otro dispositivo
  de la red, o accede al panel por la IP local de la LAN.

## Roadmap de la integración

- [x] Estado en el panel (instalado / conectado / IP y DNS).
- [x] Conexión guiada con URL de login desde el panel.
- [x] Reanudación automática (persistencia).
- [ ] `tailscale serve` para exponer el panel por HTTPS dentro de la tailnet.
- [ ] Botón de desconexión / logout desde el panel.
