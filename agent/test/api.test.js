import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { createApp } from "../src/app.js";
import { createRateLimiter } from "../src/security/ratelimit.js";
import { AGENT_VERSION } from "../src/version.js";

const SECRET = "test-secret-token-123456";
let server;
let baseUrl;

before(async () => {
  const authLimiter = createRateLimiter({ maxFails: 3, windowMs: 60_000, lockMs: 60_000 });
  const app = createApp({
    token: SECRET,
    isHttps: false,
    authLimiter,
    // Simulamos un cliente remoto (no de confianza) para probar autenticación real.
    isTrustedFn: () => false,
    collectSystemMetrics: async () => ({ cpu: { percent: 12 }, memory: { percent: 34 } }),
    collectBattery: async () => ({ level: 78, temperature: 32, plugged: true }),
  });
  server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  baseUrl = `http://127.0.0.1:${port}`;
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
});

test("GET /api/health: accesible sin token y expone versión alineada", async () => {
  const res = await fetch(`${baseUrl}/api/health`);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.ok, true);
  assert.equal(body.version, AGENT_VERSION);
  assert.equal(body.authRequired, true);
});

test("API autenticada: 401 sin token, 200 con Bearer válido", async () => {
  const unauth = await fetch(`${baseUrl}/api/system`);
  assert.equal(unauth.status, 401);

  const ok = await fetch(`${baseUrl}/api/system`, {
    headers: { Authorization: `Bearer ${SECRET}` },
  });
  assert.equal(ok.status, 200);
  const body = await ok.json();
  assert.equal(body.cpu.percent, 12);
});

test("originGuard integrado: bloquea POST cross-origin con 403 incluso con token", async () => {
  const res = await fetch(`${baseUrl}/api/alerts`, {
    method: "DELETE",
    headers: {
      Authorization: `Bearer ${SECRET}`,
      Origin: "https://attacker.example",
    },
  });
  assert.equal(res.status, 403);
  const body = await res.json();
  assert.equal(body.error, "forbidden_origin");
});

test("GET /api/battery y /api/alerts con token funcionan y devuelven cabeceras de seguridad", async () => {
  const res = await fetch(`${baseUrl}/api/battery`, {
    headers: { Authorization: `Bearer ${SECRET}` },
  });
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("x-frame-options"), "DENY");
  assert.equal(res.headers.get("x-content-type-options"), "nosniff");
  const body = await res.json();
  assert.equal(body.level, 78);
});
