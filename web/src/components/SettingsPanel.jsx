import { useCallback, useEffect, useState } from "react";
import { IconCheck } from "./icons.jsx";

export function SettingsPanel({ token }) {
  const [settings, setSettings] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);

  const authFetch = useCallback(
    (url, opts = {}) =>
      fetch(url, {
        ...opts,
        headers: { Authorization: `Bearer ${token}`, ...(opts.headers || {}) },
      }),
    [token],
  );

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const res = await authFetch("/api/settings");
        if (!res.ok) throw new Error(`Error ${res.status}`);
        const json = await res.json();
        if (alive) setSettings(json);
      } catch (err) {
        if (alive) setError(err.message || "No se pudo cargar");
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [authFetch]);

  function setField(path, value) {
    setSaved(false);
    setSettings((prev) => {
      const next = structuredClone(prev);
      let obj = next;
      for (let i = 0; i < path.length - 1; i++) obj = obj[path[i]];
      obj[path[path.length - 1]] = value;
      return next;
    });
  }

  async function handleSave(e) {
    e.preventDefault();
    setSaving(true);
    setError("");
    setSaved(false);
    try {
      const res = await authFetch("/api/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(settings),
      });
      if (!res.ok) throw new Error(`Error ${res.status}`);
      const json = await res.json();
      setSettings(json);
      setSaved(true);
    } catch (err) {
      setError(err.message || "No se pudo guardar");
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <div className="card settings">Cargando ajustes…</div>;
  if (!settings)
    return (
      <div className="card settings">
        <p className="dl__error">{error || "Ajustes no disponibles"}</p>
      </div>
    );

  const g = settings.guardian;

  return (
    <form className="card settings" onSubmit={handleSave}>
      <fieldset className="settings__group">
        <legend>Almacenamiento (NAS)</legend>
        <label className="field">
          <span>Carpeta raíz</span>
          <input
            className="input"
            value={settings.filesRoot || ""}
            placeholder="(auto: almacenamiento del dispositivo)"
            onChange={(e) => setField(["filesRoot"], e.target.value)}
          />
        </label>
        <label className="field">
          <span>Carpeta de medios</span>
          <input
            className="input"
            value={settings.mediaDir || ""}
            placeholder="Media"
            onChange={(e) => setField(["mediaDir"], e.target.value)}
          />
          <small className="field__hint">
            Subcarpeta del NAS donde Transmission descarga y donde debe apuntar la
            biblioteca de Jellyfin.
          </small>
        </label>
        <label className="switch">
          <input
            type="checkbox"
            checked={settings.organizeMedia !== false}
            onChange={(e) => setField(["organizeMedia"], e.target.checked)}
          />
          <span>Organizar descargas en Películas y Series</span>
        </label>
        <small className="field__hint">
          Clasifica cada descarga en <code>{settings.mediaDir || "Media"}/Películas</code>{" "}
          o <code>/Series</code> según el nombre del torrent (patrones SxxExx, 1x03,
          temporada, season…). Desactívalo para descargar todo en la carpeta de medios.
        </small>
        <label className="switch">
          <input
            type="checkbox"
            checked={settings.groupSeries !== false}
            disabled={settings.organizeMedia === false}
            onChange={(e) => setField(["groupSeries"], e.target.checked)}
          />
          <span>Agrupar episodios de una misma serie en una carpeta</span>
        </label>
        <small className="field__hint">
          Los capítulos de una serie van a{" "}
          <code>{settings.mediaDir || "Media"}/Series/&lt;nombre de la serie&gt;</code>{" "}
          en vez de quedar sueltos, para que Jellyfin los organice como una sola serie
          con varios episodios. Si el nombre detectado no encaja con tus releases,
          desactívalo y cada capítulo irá a <code>/Series</code> directamente.
        </small>
      </fieldset>

      <fieldset className="settings__group">
        <legend>Descargas (Transmission)</legend>
        <label className="field">
          <span>URL del RPC</span>
          <input
            className="input"
            value={settings.transmission.url || ""}
            onChange={(e) => setField(["transmission", "url"], e.target.value)}
          />
        </label>
        <div className="field-row">
          <label className="field">
            <span>Usuario</span>
            <input
              className="input"
              value={settings.transmission.user || ""}
              placeholder="(opcional)"
              onChange={(e) =>
                setField(["transmission", "user"], e.target.value)
              }
            />
          </label>
          <label className="field">
            <span>Contraseña</span>
            <input
              className="input"
              type="password"
              value={settings.transmission.pass || ""}
              placeholder="(opcional)"
              onChange={(e) =>
                setField(["transmission", "pass"], e.target.value)
              }
            />
          </label>
        </div>
      </fieldset>

      <fieldset className="settings__group">
        <legend>Multimedia (Jellyfin)</legend>
        <label className="field">
          <span>URL del servidor</span>
          <input
            className="input"
            value={settings.jellyfin?.url || ""}
            placeholder="http://127.0.0.1:8096"
            onChange={(e) => setField(["jellyfin", "url"], e.target.value)}
          />
        </label>
        <label className="field">
          <span>API key</span>
          <input
            className="input"
            type="password"
            value={settings.jellyfin?.apiKey || ""}
            placeholder="(Jellyfin → Panel → Avanzado → Claves API)"
            onChange={(e) => setField(["jellyfin", "apiKey"], e.target.value)}
          />
          <small className="field__hint">
            Necesaria para lanzar escaneos de biblioteca desde Lazarus tras una
            descarga.
          </small>
        </label>
      </fieldset>

      <fieldset className="settings__group">
        <legend>Batería</legend>
        <div className="field-row">
          <label className="field">
            <span>Aviso de temperatura (°C)</span>
            <input
              className="input"
              type="number"
              min="20"
              max="80"
              value={settings.batteryTempWarning}
              onChange={(e) =>
                setField(["batteryTempWarning"], Number(e.target.value))
              }
            />
          </label>
          <label className="field">
            <span>Tope de carga recomendado (%)</span>
            <input
              className="input"
              type="number"
              min="50"
              max="100"
              value={settings.batteryChargeCeiling}
              onChange={(e) =>
                setField(["batteryChargeCeiling"], Number(e.target.value))
              }
            />
          </label>
        </div>
      </fieldset>

      <fieldset className="settings__group">
        <legend>Battery Guardian (automatizaciones)</legend>
        <label className="switch">
          <input
            type="checkbox"
            checked={g.enabled}
            onChange={(e) => setField(["guardian", "enabled"], e.target.checked)}
          />
          <span>Activar el guardián</span>
        </label>

        <label className="switch">
          <input
            type="checkbox"
            checked={g.pauseOnHighTemp}
            disabled={!g.enabled}
            onChange={(e) =>
              setField(["guardian", "pauseOnHighTemp"], e.target.checked)
            }
          />
          <span>Pausar descargas si sube la temperatura</span>
        </label>
        <div className="field-row">
          <label className="field">
            <span>Pausar a (°C)</span>
            <input
              className="input"
              type="number"
              min="25"
              max="70"
              disabled={!g.enabled || !g.pauseOnHighTemp}
              value={g.tempLimit}
              onChange={(e) =>
                setField(["guardian", "tempLimit"], Number(e.target.value))
              }
            />
          </label>
          <label className="field">
            <span>Reanudar a (°C)</span>
            <input
              className="input"
              type="number"
              min="20"
              max="65"
              disabled={!g.enabled || !g.pauseOnHighTemp}
              value={g.resumeTempLimit}
              onChange={(e) =>
                setField(["guardian", "resumeTempLimit"], Number(e.target.value))
              }
            />
          </label>
        </div>

        <label className="switch">
          <input
            type="checkbox"
            checked={g.pauseOnLowBattery}
            disabled={!g.enabled}
            onChange={(e) =>
              setField(["guardian", "pauseOnLowBattery"], e.target.checked)
            }
          />
          <span>Pausar descargas si la batería baja (sin enchufar)</span>
        </label>
        <label className="field">
          <span>Suelo de batería (%)</span>
          <input
            className="input"
            type="number"
            min="5"
            max="90"
            disabled={!g.enabled || !g.pauseOnLowBattery}
            value={g.batteryFloor}
            onChange={(e) =>
              setField(["guardian", "batteryFloor"], Number(e.target.value))
            }
          />
        </label>
      </fieldset>

      {error && <p className="dl__error">{error}</p>}

      <div className="settings__foot">
        <button className="btn" disabled={saving}>
          {saving ? "Guardando…" : "Guardar ajustes"}
        </button>
        {saved && (
          <span className="settings__saved inline-ico">
            <IconCheck size={15} /> Guardado
          </span>
        )}
      </div>
    </form>
  );
}
