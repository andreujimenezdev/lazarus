import React from "react";
import { createRoot } from "react-dom/client";
import App from "./App.jsx";
import "./styles.css";

createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);

// PWA: registramos el service worker solo en contexto seguro (HTTPS o
// localhost). En LAN por HTTP plano el navegador no lo permite y se omite sin
// romper nada; el atajo "Añadir a inicio" sigue funcionando igualmente.
if ("serviceWorker" in navigator && window.isSecureContext) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch(() => {});
  });
}
