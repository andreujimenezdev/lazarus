import { test } from "node:test";
import assert from "node:assert/strict";
import {
  collectMockSystemMetrics,
  collectMockBattery,
  listMockServices,
  listMockDownloads,
  getMockTailscaleStatus,
  getMockPersistence,
  seedMockHistory,
} from "../src/mock/demo.js";
import { getHistory } from "../src/system/history.js";

test("mock: devuelve métricas, batería, servicios, descargas y persistencia con forma válida", async () => {
  const sys = await collectMockSystemMetrics();
  assert.equal(typeof sys.cpu.percent, "number");
  assert.equal(typeof sys.memory.percent, "number");
  assert.equal(typeof sys.cpuTemp, "number");

  const batt = await collectMockBattery();
  assert.equal(typeof batt.level, "number");
  assert.equal(typeof batt.temperature, "number");
  assert.equal(batt.source, "mock");

  const services = await listMockServices();
  assert.ok(services.length >= 5);
  assert.ok(services.some((s) => s.id === "transmission" && s.running));

  const dl = await listMockDownloads();
  assert.equal(dl.available, true);
  assert.ok(dl.items.length >= 1);

  const ts = await getMockTailscaleStatus();
  assert.equal(ts.connected, true);

  const pers = await getMockPersistence();
  assert.equal(pers.isTermux, true);

  seedMockHistory();
  assert.ok(getHistory().cpu.length >= 24);
});
