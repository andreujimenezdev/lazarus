# AdGuard Home en Lazarus

AdGuard Home bloquea anuncios y rastreadores para **toda tu red** a nivel DNS,
igual que Pi-hole, pero con un panel web más moderno y **DNS cifrado**
(DoH/DoT/DoQ) integrado. Es una de las mejores piezas para un Android reciclado:
una vez puesto, todos los dispositivos de casa navegan más limpios.

## Por qué va dentro de proot (y no nativo)

AdGuard Home, ejecutado **nativo en Termux sin root**, se cae en muchos
dispositivos con `SIGSYS: bad system call`: escanea periódicamente la tabla ARP
del sistema (syscall `faccessat2`) y el sandbox de Android (seccomp) la bloquea
en kernels recientes.

La solución fiable es ejecutarlo dentro de una **Debian con `proot-distro`**:
proot traduce esas llamadas al sistema y AdGuard Home funciona de forma estable
en cualquier aparato, sin necesidad de root.

## Instalación manual (referencia)

El botón "Instalar" del panel automatiza estos pasos:

```bash
# 1. proot-distro + Debian
pkg install -y proot-distro
proot-distro install debian

# 2. Dentro de Debian: descargar el binario arm64
proot-distro login debian
apt update && apt install -y wget ca-certificates
wget -O /tmp/agh.tar.gz https://static.adtidy.org/adguardhome/release/AdGuardHome_linux_arm64.tar.gz
tar -xzf /tmp/agh.tar.gz -C /opt
```

> En dispositivos antiguos de 32 bits, usa `AdGuardHome_linux_arm.tar.gz`.

## Arrancarlo y configurarlo

```bash
proot-distro login debian -- /opt/AdGuardHome/AdGuardHome
```

1. Abre `http://<IP-del-dispositivo>:3000` para el asistente inicial.
2. Define usuario/contraseña del panel y el puerto de administración.
3. Apunta el **DNS de tu router** (o de cada dispositivo) a la IP del Android:
   a partir de ahí, todo el tráfico DNS pasa por el filtro.

## Notas y limitaciones en Android

- **Puerto 53 (DNS)**: en algunos dispositivos puede requerir ajustes; si tu
  router permite fijar el DNS, apúntalo a la IP del Android.
- **Persistencia**: arranca la distro + AdGuard Home al inicio con Termux:Boot
  (fase posterior de Lazarus).
- **Acceso remoto**: combínalo con Tailscale para usar tu DNS filtrado fuera de
  casa.

## AdGuard Home vs Pi-hole

| | AdGuard Home | Pi-hole |
|---|---|---|
| Panel web | Más moderno | Clásico |
| DNS cifrado (DoH/DoT) | Integrado | Requiere extras |
| Config por cliente | Sí | Limitado |
| En Lazarus | proot (Debian) | proot (Debian) |

## Roadmap de la integración

- [ ] Arranque automático con Termux:Boot.
- [ ] Botón de iniciar/detener desde el panel.
- [ ] Detección de arquitectura (arm/arm64) automática en la instalación.
- [ ] Métricas de consultas bloqueadas embebidas en el panel.
