import { test } from "node:test";
import assert from "node:assert/strict";
import { checkToken } from "../src/auth.js";
import { isTrustedRequest, isLoopback, isPrivateLan } from "../src/security/trust.js";
import { createRateLimiter } from "../src/security/ratelimit.js";
import { isSameOrigin, originGuard } from "../src/security/origin.js";

test("checkToken: valida coincidencia exacta y rechaza distintos/vacíos", () => {
  assert.equal(checkToken("abc123", "abc123"), true);
  assert.equal(checkToken("abc124", "abc123"), false);
  assert.equal(checkToken("abc", "abc123"), false);
  assert.equal(checkToken("", "abc123"), false);
  assert.equal(checkToken(null, "abc123"), false);
});

test("trust: loopback siempre confiado; LAN solo si trustLan=true; Tailscale/pública nunca", () => {
  const reqFrom = (remoteAddress) => ({ socket: { remoteAddress } });

  assert.equal(isLoopback("127.0.0.1"), true);
  assert.equal(isLoopback("::ffff:127.0.0.1"), true);
  assert.equal(isLoopback("::1"), true);
  assert.equal(isPrivateLan("192.168.1.25"), true);
  assert.equal(isPrivateLan("100.64.0.1"), false); // Tailscale CGNAT

  // Con trustLan: false (valor por defecto seguro)
  assert.equal(isTrustedRequest(reqFrom("127.0.0.1"), { trustLan: false }), true);
  assert.equal(isTrustedRequest(reqFrom("192.168.1.25"), { trustLan: false }), false);
  assert.equal(isTrustedRequest(reqFrom("100.64.0.1"), { trustLan: false }), false);
  assert.equal(isTrustedRequest(reqFrom("8.8.8.8"), { trustLan: false }), false);

  // Con trustLan: true explícito
  assert.equal(isTrustedRequest(reqFrom("192.168.1.25"), { trustLan: true }), true);
  assert.equal(isTrustedRequest(reqFrom("100.64.0.1"), { trustLan: true }), false);
  assert.equal(isTrustedRequest(reqFrom("8.8.8.8"), { trustLan: true }), false);
});

test("createRateLimiter: bloquea al superar maxFails y se limpia tras success", () => {
  const limiter = createRateLimiter({ maxFails: 3, windowMs: 60_000, lockMs: 60_000 });
  assert.equal(limiter.status("1.2.3.4").locked, false);

  assert.equal(limiter.fail("1.2.3.4").locked, false);
  assert.equal(limiter.fail("1.2.3.4").locked, false);
  const third = limiter.fail("1.2.3.4");
  assert.equal(third.locked, true);
  assert.equal(third.justLocked, true);

  const fourth = limiter.fail("1.2.3.4");
  assert.equal(fourth.locked, true);
  assert.equal(fourth.justLocked, false);

  limiter.success("1.2.3.4");
  assert.equal(limiter.status("1.2.3.4").locked, false);
});

test("originGuard: permite mismo origen y GET; bloquea POST cross-origin con 403", () => {
  assert.equal(isSameOrigin("http://192.168.1.50:8420", "192.168.1.50:8420"), true);
  assert.equal(isSameOrigin("https://evil.example", "192.168.1.50:8420"), false);
  assert.equal(isSameOrigin("not-a-url", "192.168.1.50:8420"), false);

  const mw = originGuard();

  // POST cross-origin -> 403
  let status = null;
  let body = null;
  let nextCalled = false;
  mw(
    {
      method: "POST",
      headers: { origin: "https://evil.example", host: "127.0.0.1:8420" },
    },
    {
      status(code) {
        status = code;
        return {
          json(b) {
            body = b;
          },
        };
      },
    },
    () => {
      nextCalled = true;
    },
  );
  assert.equal(nextCalled, false);
  assert.equal(status, 403);
  assert.equal(body?.error, "forbidden_origin");

  // POST mismo origen -> next()
  nextCalled = false;
  mw(
    {
      method: "POST",
      headers: { origin: "http://127.0.0.1:8420", host: "127.0.0.1:8420" },
    },
    {},
    () => {
      nextCalled = true;
    },
  );
  assert.equal(nextCalled, true);

  // GET cross-origin -> next()
  nextCalled = false;
  mw(
    {
      method: "GET",
      headers: { origin: "https://evil.example", host: "127.0.0.1:8420" },
    },
    {},
    () => {
      nextCalled = true;
    },
  );
  assert.equal(nextCalled, true);
});
