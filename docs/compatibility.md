# Compatibilidad y qué hacer con cada dispositivo

Un Android viejo no es un servidor de propósito general. Brilla en tareas
ligeras, de red, con sensores o con pantalla; sufre con almacenamiento masivo y
CPU intensiva sostenida. Esta guía ayuda a elegir el rol adecuado.

## Requisitos mínimos

| Recurso | Mínimo | Recomendado |
|---|---|---|
| Android | 7.0+ | 9.0+ |
| RAM | 2 GB | 4 GB+ |
| Almacenamiento libre | 2 GB | 8 GB+ |
| App | Termux (desde **F-Droid**, no Play Store) | + Termux:API, Termux:Boot |

## Matriz de viabilidad

| Caso de uso | Viabilidad | Notas |
|---|---|---|
| Pi-hole / AdGuard | 🟢 Excelente | Ligerísimo. Mejor primer servicio. |
| Nodo de sensores / cámara IP | 🟢 Excelente | Aprovecha cámara y sensores que un SBC no tiene. |
| Dashboard / marco de fotos (Immich) | 🟢 Excelente | Usa la pantalla integrada. |
| VPN personal (WireGuard/Tailscale) | 🟢 Muy bueno | Bajo consumo; resuelve acceso remoto. |
| Syncthing / backup | 🟢 Bueno | Limitado por almacenamiento. |
| Web / API / bots / cron / n8n | 🟢 Bueno | Node/Python nativos en Termux. |
| NAS / Samba | 🟡 Regular | Almacenamiento limitado (OTG); mejor servir desde un NAS central. |
| Jellyfin/Plex *direct play* | 🟡 Regular | OK si el cliente no transcodifica. |
| Mini-clúster Docker/K8s | 🟡 Avanzado | Docker en Android es complejo (QEMU+Alpine). |
| Jellyfin/Plex *transcodificando* | 🔴 Evitar | Calor + desgaste de batería. |
| Disco escribiendo 24/7 | 🔴 Evitar | Almacenamiento + térmica. |

## Salud de la batería (importante)

Un dispositivo siempre enchufado al 100% + calor degrada la batería en meses
(riesgo de hinchazón). Recomendaciones:

1. **Limita la carga al ~80%** (con root: apps tipo ACC; sin root: usa la
   "protección de batería" del fabricante o un enchufe inteligente con horario).
2. **Controla la temperatura**: quita la funda, ventila, evita tareas pesadas.
3. **No transcodifiques vídeo** en el dispositivo.
4. Ventaja: la batería actúa como **SAI** ante cortes de luz.

Lazarus monitoriza nivel, temperatura y salud, y avisa cuando algo se sale de lo
recomendable.

## Domar a Android

- Desactiva la optimización de batería para Termux.
- En Opciones de desarrollador, desactiva "phantom process killer" / restricción
  de procesos hijo (varía por fabricante; Xiaomi/Samsung/Huawei son los más
  agresivos).
- Usa `termux-wake-lock` para evitar que el sistema duerma el agente.
- Instala **Termux:Boot** para arranque automático tras reinicios.
