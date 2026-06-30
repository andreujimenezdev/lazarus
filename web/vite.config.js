import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// En desarrollo el panel corre en :5173 y habla con el agente en :8420.
// Hacemos proxy de /api y /ws para evitar problemas de CORS.
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      "/api": "http://localhost:8420",
      "/ws": {
        target: "ws://localhost:8420",
        ws: true,
      },
    },
  },
});
