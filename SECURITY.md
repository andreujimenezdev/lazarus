# Política de seguridad

Lazarus expone un servidor (el agente) en tu red, así que nos tomamos la
seguridad en serio. Gracias por ayudar a mantenerlo seguro.

## Versiones soportadas

El proyecto está en desarrollo activo (`0.x`). Los parches de seguridad se
aplican sobre la rama `main` y la última release publicada.

## Reportar una vulnerabilidad

**No abras un issue público** ni un PR que revele el fallo.

Usa el reporte privado de vulnerabilidades de GitHub:
**Security → Report a vulnerability** (Private Vulnerability Reporting) en el
repositorio. Si no está disponible, contacta a los mantenedores de forma privada
antes de divulgar.

Incluye, si puedes:

- Descripción del problema y su impacto.
- Pasos para reproducirlo (versión de Lazarus, Android, configuración).
- Una posible mitigación, si la tienes.

Intentaremos responder en un plazo razonable y coordinar la divulgación una vez
haya un arreglo disponible.

## Modelo de seguridad (resumen)

- La API REST y el WebSocket exigen un **token** de acceso, salvo para la red
  local de confianza (loopback y LAN privada), que entra sin token por
  comodidad. El acceso remoto (IP pública o Tailscale) **siempre** requiere
  token. Puedes exigir token también en la LAN con `LAZARUS_TRUST_LAN=0`.
- Comparación de token en tiempo constante y bloqueo temporal anti-fuerza bruta.
- Cabeceras de seguridad (CSP estricta, anti-clickjacking) y acceso a archivos
  confinado a la raíz del NAS.
- El transporte puede cifrarse por HTTPS (certificado propio o autofirmado).
  Para acceso remoto, Tailscale ya cifra el tránsito.

Más detalle en [`docs/seguridad.md`](docs/seguridad.md).
