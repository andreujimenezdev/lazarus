// Arranca el agente en modo demo (métricas, batería y servicios simulados)
// de forma multiplataforma (Windows PowerShell, macOS y Linux).
process.env.LAZARUS_SOURCE = "mock";
await import("./index.js");
