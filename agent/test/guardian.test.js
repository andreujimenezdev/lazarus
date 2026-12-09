import { test } from "node:test";
import assert from "node:assert/strict";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createGuardian } from "../src/guardian/guardian.js";

function makeSettings(overrides = {}) {
  return {
    guardian: {
      enabled: true,
      pauseOnHighTemp: true,
      tempLimit: 42,
      resumeTempLimit: 38,
      pauseOnLowBattery: true,
      batteryFloor: 30,
      ...overrides,
    },
  };
}

test("guardian: pausa solo descargas activas y aplica histéresis de temperatura", async () => {
  const calls = [];
  const g = createGuardian({
    getSettingsFn: () => makeSettings(),
    controlDownloadFn: async (id, action) => calls.push([id, action]),
    raiseAlertFn: () => {},
    stateFile: null,
  });

  const dl = {
    available: true,
    items: [
      { id: 1, status: "downloading" },
      { id: 2, status: "stopped" }, // pausado por el usuario: no debe tocarse
      { id: 3, status: "seeding" },
    ],
  };

  // Temperatura alta -> pausa 1 y 3, ignora 2
  let st = await g.runGuardian({ temperature: 43, level: 80, plugged: true }, dl);
  assert.equal(st.holding, true);
  assert.equal(st.pausedCount, 2);
  assert.deepEqual(calls, [
    [1, "stop"],
    [3, "stop"],
  ]);

  // Zona de histéresis (40°C entre 38 y 42) -> sigue en pausa
  calls.length = 0;
  st = await g.runGuardian({ temperature: 40, level: 80, plugged: true }, dl);
  assert.equal(st.holding, true);
  assert.deepEqual(calls, []);

  // Baja a <= 38°C -> reanuda solo 1 y 3
  st = await g.runGuardian({ temperature: 37, level: 80, plugged: true }, dl);
  assert.equal(st.holding, false);
  assert.equal(st.pausedCount, 0);
  assert.deepEqual(calls, [
    [1, "start"],
    [3, "start"],
  ]);
});

test("guardian: conserva pausedIds si Transmission está caído al intentar reanudar y reintenta", async () => {
  const calls = [];
  const g = createGuardian({
    getSettingsFn: () => makeSettings(),
    controlDownloadFn: async (id, action) => calls.push([id, action]),
    raiseAlertFn: () => {},
    stateFile: null,
  });

  const dlUp = { available: true, items: [{ id: 10, status: "downloading" }] };
  const dlDown = { available: false, items: [] };

  // Pausa por batería baja sin enchufar
  await g.runGuardian({ temperature: 30, level: 25, plugged: false }, dlUp);
  assert.equal(g.getGuardianStatus().pausedCount, 1);

  // Vuelve a estar enchufado pero Transmission está temporalmente caído
  calls.length = 0;
  let st = await g.runGuardian({ temperature: 30, level: 25, plugged: true }, dlDown);
  assert.equal(st.holding, true);
  assert.equal(st.pausedCount, 1);
  assert.deepEqual(calls, []);

  // En el siguiente tick Transmission vuelve -> reanuda correctamente
  st = await g.runGuardian({ temperature: 30, level: 25, plugged: true }, dlUp);
  assert.equal(st.holding, false);
  assert.equal(st.pausedCount, 0);
  assert.deepEqual(calls, [[10, "start"]]);
});

test("guardian: reintenta solo los torrents cuyo start falló", async () => {
  let failId2 = true;
  const calls = [];
  const g = createGuardian({
    getSettingsFn: () => makeSettings(),
    controlDownloadFn: async (id, action) => {
      calls.push([id, action]);
      if (action === "start" && id === 2 && failId2) {
        throw new Error("rpc timeout");
      }
    },
    raiseAlertFn: () => {},
    stateFile: null,
  });

  const dl = {
    available: true,
    items: [
      { id: 1, status: "downloading" },
      { id: 2, status: "downloading" },
    ],
  };

  await g.runGuardian({ temperature: 45, level: 80, plugged: true }, dl);
  calls.length = 0;

  // Primer intento de reanudación: id 1 ok, id 2 falla -> id 2 queda pendiente
  let st = await g.runGuardian({ temperature: 35, level: 80, plugged: true }, dl);
  assert.equal(st.holding, true);
  assert.equal(st.pausedCount, 1);

  // Segundo intento: ahora id 2 funciona y se libera todo
  failId2 = false;
  calls.length = 0;
  st = await g.runGuardian({ temperature: 35, level: 80, plugged: true }, dl);
  assert.equal(st.holding, false);
  assert.equal(st.pausedCount, 0);
  assert.deepEqual(calls, [[2, "start"]]);
});

test("guardian: persiste pausedIds en disco y los reanuda tras reinicio o desactivación", async () => {
  const tmpDir = await fsp.mkdtemp(path.join(os.tmpdir(), "lazarus-guardian-"));
  const stateFile = path.join(tmpDir, "state.json");
  try {
    let settings = makeSettings({ enabled: true });
    const dl = { available: true, items: [{ id: 7, status: "downloading" }] };

    const g1 = createGuardian({
      getSettingsFn: () => settings,
      controlDownloadFn: async () => {},
      raiseAlertFn: () => {},
      stateFile,
    });
    await g1.runGuardian({ temperature: 45, level: 80, plugged: true }, dl);
    assert.equal(g1.getGuardianStatus().pausedCount, 1);

    // Simula reinicio del agente y desactivación del guardián
    const resumed = [];
    settings = makeSettings({ enabled: false });
    const g2 = createGuardian({
      getSettingsFn: () => settings,
      controlDownloadFn: async (id, action) => resumed.push([id, action]),
      raiseAlertFn: () => {},
      stateFile,
    });
    assert.equal(g2.getGuardianStatus().holding, true);
    assert.equal(g2.getGuardianStatus().pausedCount, 1);

    const st = await g2.runGuardian({ temperature: 45, level: 80, plugged: true }, dl);
    assert.equal(st.holding, false);
    assert.equal(st.pausedCount, 0);
    assert.deepEqual(resumed, [[7, "start"]]);
  } finally {
    await fsp.rm(tmpDir, { recursive: true, force: true });
  }
});
