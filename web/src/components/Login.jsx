import { useState } from "react";
import { validateToken } from "../api/useLazarus.js";
import { Logo } from "./icons.jsx";

export function Login({ onAuth }) {
  const [token, setToken] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const ok = await validateToken(token.trim());
    setBusy(false);
    if (ok) {
      onAuth(token.trim());
    } else {
      setError("Token incorrecto. Revisa la consola del agente.");
    }
  }

  return (
    <div className="login">
      <div className="login__card card">
        <Logo markSize={56} center />
        <p className="login__hint">
          Pega el <strong>token de acceso</strong> que aparece en la consola del
          agente al arrancar.
        </p>
        <form onSubmit={handleSubmit}>
          <input
            className="input"
            type="password"
            placeholder="Token de acceso"
            value={token}
            onChange={(e) => setToken(e.target.value)}
            autoFocus
          />
          {error && <p className="login__error">{error}</p>}
          <button className="btn btn--block" disabled={busy || !token.trim()}>
            {busy ? "Comprobando…" : "Entrar"}
          </button>
        </form>
      </div>
    </div>
  );
}
