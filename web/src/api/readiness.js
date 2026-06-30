/**
 * Resume el estado de "puesta a punto" del dispositivo a partir del bloque
 * `persistence` del snapshot. Es la única fuente de verdad del semáforo, de
 * modo que el aviso de la barra superior y la vista de onboarding coinciden.
 *
 * Solo cuenta los requisitos verificables desde dentro de Termux. La
 * optimización de batería del fabricante no se puede comprobar, así que queda
 * fuera del recuento y se trata como un paso manual guiado.
 */
export function computeReadiness(persistence) {
  if (!persistence || !persistence.isTermux) {
    return { applicable: false, level: "ok", ready: 0, total: 0, items: [] };
  }

  const phantom = persistence.phantomMonitor?.state;
  const phantomState =
    phantom === "disabled" || phantom === "na"
      ? "ok"
      : phantom === "enabled"
        ? "bad"
        : "warn";

  // `critical` marca los requisitos que, si fallan, dejan a Lazarus inutilizable
  // en segundo plano (el sistema lo mata). Eso fuerza el semáforo a rojo.
  const items = [
    {
      id: "service",
      critical: true,
      state: persistence.serviceConfigured ? "ok" : "bad",
    },
    {
      id: "boot",
      critical: false,
      state: persistence.bootConfigured ? "ok" : "warn",
    },
    { id: "phantom", critical: true, state: phantomState },
    {
      id: "wakelock",
      critical: false,
      state: persistence.termuxApi ? "ok" : "warn",
    },
  ];

  const ready = items.filter((i) => i.state === "ok").length;
  const total = items.length;
  const hasBlocking = items.some((i) => i.critical && i.state === "bad");
  const hasWarn = items.some((i) => i.state !== "ok");
  const level = hasBlocking ? "bad" : hasWarn ? "warn" : "ok";

  return { applicable: true, level, ready, total, items };
}

/**
 * Resume el estado de los servicios de la suite para el onboarding: cuántos hay,
 * cuántos instalados y cuántos activos. Excluye el "demo" (no es un servicio
 * real) y deja los items para pintar la lista compacta.
 */
export function summarizeServices(services) {
  const relevant = (services || []).filter((s) => s && s.id !== "demo");
  const installed = relevant.filter((s) => s.installed);
  const running = relevant.filter((s) => s.running);
  const level = relevant.length === 0
    ? "warn"
    : installed.length === 0
      ? "bad"
      : running.length === installed.length
        ? "ok"
        : "warn";
  return {
    total: relevant.length,
    installed: installed.length,
    running: running.length,
    level,
    items: relevant,
  };
}

/** Estado visual (chip) de un servicio para el resumen de la suite. */
export function serviceStatusChip(service) {
  if (service.running) return { tone: "ok", text: "Corriendo" };
  if (service.installed) return { tone: "warn", text: "Instalado" };
  if (service.status === "installing") return { tone: "muted", text: "Instalando…" };
  if (service.status === "error") return { tone: "danger", text: "Error" };
  return { tone: "muted", text: "Disponible" };
}

/**
 * Construye la lista priorizada de "qué hacer ahora" a partir del estado de
 * persistencia y de los servicios. Devuelve solo datos (sin handlers): el panel
 * mapea `action` a la función correspondiente. Lo crítico va primero y la lista
 * se recorta a los pasos más importantes para no abrumar.
 */
export function recommendedSteps(persistence, services) {
  if (!persistence || !persistence.isTermux) return [];
  const steps = [];

  if (!persistence.serviceConfigured) {
    steps.push({
      id: "service",
      tone: "bad",
      title: "Activa el auto-reinicio del agente",
      detail:
        "Reinstala con install.sh para que Lazarus se reinicie solo si se cae.",
    });
  }

  const phantom = persistence.phantomMonitor?.state;
  if (phantom === "enabled") {
    steps.push({
      id: "phantom",
      tone: "bad",
      title: "Desactiva el Phantom Process Killer",
      detail:
        "Android matará los servicios. Desactívalo con install/setup-adb.ps1 (PC) o Shizuku.",
    });
  } else if (phantom && phantom !== "disabled" && phantom !== "na") {
    steps.push({
      id: "phantom",
      tone: "warn",
      title: "Comprueba el Phantom Process Killer",
      detail:
        "No verificable desde aquí. Por seguridad, desactívalo con install/setup-adb.ps1 (PC) o Shizuku.",
    });
  }

  if (!persistence.bootConfigured) {
    steps.push({
      id: "boot",
      tone: "warn",
      title: "Instala Termux:Boot",
      detail:
        "Para que Lazarus arranque al encender el dispositivo. Instálala desde F-Droid y ábrela una vez.",
    });
  }

  if (!persistence.termuxApi) {
    steps.push({
      id: "termuxapi",
      tone: "warn",
      title: "Instala el paquete termux-api",
      detail: "Necesario para fijar el wake lock de CPU y evitar el sueño profundo.",
    });
  }

  const installed = (services || []).filter((s) => s && s.id !== "demo" && s.installed);
  if (installed.length === 0) {
    steps.push({
      id: "firstservice",
      tone: "warn",
      title: "Instala tu primer servicio",
      detail: "Empieza por Transmission para descargar torrents desde el panel.",
      action: "install:transmission",
    });
  }

  // Lo crítico (rojo) primero; recortamos a 3 para mantener el foco.
  const order = { bad: 0, warn: 1, ok: 2 };
  return steps.sort((a, b) => order[a.tone] - order[b.tone]).slice(0, 3);
}

/** Texto corto para la cabecera del semáforo según el nivel global. */
export function readinessHeadline(level) {
  if (level === "ok")
    return {
      title: "Lazarus está a punto",
      sub: "Todos los requisitos verificables están en verde. Tu dispositivo aguantará encendido y sirviendo en segundo plano.",
    };
  if (level === "warn")
    return {
      title: "Casi listo",
      sub: "Funciona, pero quedan ajustes recomendados para que Android no cierre Lazarus cuando la pantalla se apague.",
    };
  return {
    title: "Necesita atención",
    sub: "Hay un requisito crítico sin resolver: Android puede matar Lazarus en segundo plano. Sigue los pasos de abajo.",
  };
}
