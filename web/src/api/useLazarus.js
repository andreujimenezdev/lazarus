import { useEffect, useRef, useState, useCallback } from "react";

function appendHistoryPoint(prevHistory, point) {
  if (!prevHistory || !point) return prevHistory;
  const max = prevHistory.maxPoints || 120;
  const push = (arr, v) => {
    const next = [...(arr || []), v ?? null];
    return next.length > max ? next.slice(next.length - max) : next;
  };
  return {
    ...prevHistory,
    cpu: push(prevHistory.cpu, point.cpu),
    memory: push(prevHistory.memory, point.memory),
    temp: push(prevHistory.temp, point.temp),
    battery: push(prevHistory.battery, point.battery),
    timestamps: push(prevHistory.timestamps, point.timestamp),
  };
}

/**
 * Conecta con el agente por WebSocket (autenticado por token) y mantiene el
 * último snapshot en estado, además de los jobs de instalación en vivo.
 * Reintenta la conexión automáticamente si se cae.
 */
export function useLazarus(token) {
  const [snapshot, setSnapshot] = useState(null);
  const [jobs, setJobs] = useState({});
  const [toasts, setToasts] = useState([]);
  const [suite, setSuite] = useState(null);
  const [connected, setConnected] = useState(false);
  const socketRef = useRef(null);
  const retryRef = useRef(null);

  useEffect(() => {
    // En modo abierto (red local de confianza) token es "" y el agente no lo
    // exige; solo abortamos si aún no sabemos el modo (token null/undefined).
    if (token == null) return undefined;
    let closedByUs = false;

    function connect() {
      const proto = window.location.protocol === "https:" ? "wss" : "ws";
      const url = `${proto}://${window.location.host}/ws?token=${encodeURIComponent(token)}`;
      const socket = new WebSocket(url);
      socketRef.current = socket;

      socket.onopen = () => setConnected(true);
      socket.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data);
          if (data.type === "snapshot") {
            setSnapshot((prev) => {
              const history = data.history
                ? data.history
                : data.historyPoint
                  ? appendHistoryPoint(prev?.history, data.historyPoint)
                  : prev?.history;
              return { ...data, history };
            });
            if (data.suite) setSuite(data.suite);
          } else if (data.type === "job" && data.job) {
            setJobs((prev) => ({ ...prev, [data.job.id]: data.job }));
          } else if (data.type === "suite" && data.suite) {
            setSuite(data.suite);
          } else if (data.type === "alert" && data.alert) {
            setToasts((prev) => [data.alert, ...prev].slice(0, 5));
            setTimeout(() => {
              setToasts((prev) => prev.filter((t) => t.id !== data.alert.id));
            }, 6000);
          }
        } catch {
          /* ignore */
        }
      };
      socket.onclose = () => {
        setConnected(false);
        if (!closedByUs) retryRef.current = setTimeout(connect, 2000);
      };
      socket.onerror = () => socket.close();
    }

    connect();
    return () => {
      closedByUs = true;
      clearTimeout(retryRef.current);
      socketRef.current?.close();
    };
  }, [token]);

  const installService = useCallback(
    async (id) => {
      const res = await fetch(`/api/services/${id}/install`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error("install failed");
      const job = await res.json();
      if (job?.id) setJobs((prev) => ({ ...prev, [job.id]: job }));
      return job;
    },
    [token],
  );

  const addDownload = useCallback(
    async (magnet) => {
      const res = await fetch("/api/downloads", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ magnet }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "add failed");
      return data;
    },
    [token],
  );

  const addTorrentFile = useCallback(
    async (file) => {
      const res = await fetch("/api/downloads/file", {
        method: "POST",
        headers: {
          "Content-Type": "application/x-bittorrent",
          Authorization: `Bearer ${token}`,
        },
        body: file,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "add failed");
      return data;
    },
    [token],
  );

  const controlDownload = useCallback(
    async (id, action) => {
      const res = await fetch(`/api/downloads/${id}/${action}`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error("control failed");
      return res.json();
    },
    [token],
  );

  const installSuite = useCallback(async () => {
    const res = await fetch("/api/suite/install", {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) throw new Error("suite install failed");
    const data = await res.json();
    setSuite(data);
    return data;
  }, [token]);

  const controlService = useCallback(
    async (id, action) => {
      const res = await fetch(`/api/services/${id}/${action}`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error("control failed");
      return res.json();
    },
    [token],
  );

  const connectTailscale = useCallback(async () => {
    const res = await fetch("/api/tailscale/connect", {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "tailscale connect failed");
    return data;
  }, [token]);

  const scanJellyfin = useCallback(async () => {
    const res = await fetch("/api/media/jellyfin/scan", {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "jellyfin scan failed");
    return data;
  }, [token]);

  const organizeLibrary = useCallback(
    async ({ apply = false } = {}) => {
      const res = await fetch("/api/media/organize", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ apply }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "organize failed");
      return data;
    },
    [token],
  );

  const acquireWakeLock = useCallback(async () => {
    const res = await fetch("/api/persistence/wakelock", {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "wakelock failed");
    return data;
  }, [token]);

  const dismissToast = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const clearAlerts = useCallback(
    async (level) => {
      const qs = level ? `?level=${encodeURIComponent(level)}` : "";
      await fetch(`/api/alerts${qs}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
    },
    [token],
  );

  return {
    snapshot,
    jobs,
    toasts,
    suite,
    connected,
    installService,
    controlService,
    installSuite,
    connectTailscale,
    scanJellyfin,
    organizeLibrary,
    acquireWakeLock,
    addDownload,
    addTorrentFile,
    controlDownload,
    dismissToast,
    clearAlerts,
  };
}

/** Valida un token contra el agente. Devuelve true si es correcto. */
export async function validateToken(token) {
  try {
    const res = await fetch("/api/system", {
      headers: { Authorization: `Bearer ${token}` },
    });
    return res.ok;
  } catch {
    return false;
  }
}
