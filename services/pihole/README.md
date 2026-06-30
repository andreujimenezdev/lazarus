# Pi-hole en Lazarus

Pi-hole bloquea anuncios y rastreadores para **toda tu red** a nivel DNS. Es el
servicio estrella para un Android reciclado: consume muy poca RAM/CPU y apenas
toca el almacenamiento.

## Por qué necesita una distro (proot-distro)

Pi-hole espera un entorno Linux "completo" (gestor de servicios tipo systemd,
acceso a puertos como el 53/DNS y el 80/web). Termux por sí solo no lo ofrece
cómodamente, así que Lazarus lo instala dentro de una distro Debian con
`proot-distro`.

## Instalación manual (referencia)

El botón "Instalar" del panel automatiza estos pasos. Para hacerlo a mano:

```bash
# 1. Instala proot-distro y una Debian
pkg install -y proot-distro
proot-distro install debian

# 2. Entra en la distro
proot-distro login debian

# 3. Dentro de Debian, prepara dependencias y lanza el instalador oficial
apt update && apt install -y curl
curl -sSL https://install.pi-hole.net | bash
```

## Notas y limitaciones en Android

- **Puerto 53**: en algunos dispositivos el puerto DNS puede requerir ajustes;
  si tu router permite definir el DNS, apunta al IP del móvil.
- **Persistencia**: arranca la distro y `pihole-FTL` al inicio (Lazarus lo
  integrará con Termux:Boot en una fase posterior).
- **Acceso remoto**: combínalo con Tailscale para usar tu Pi-hole fuera de casa.

## Roadmap de la integración

- [ ] Instalación 100% desatendida desde el panel (sin pasos manuales).
- [ ] Arranque automático de la distro + FTL.
- [ ] Métricas de Pi-hole (consultas bloqueadas) embebidas en el panel.
