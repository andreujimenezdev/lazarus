import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { PassThrough, Readable } from "node:stream";
import { fileURLToPath } from "node:url";

import { updateSettings } from "../src/settings/store.js";
import {
  resolveSafe,
  resolveSafeReal,
  list,
  statFile,
  makeDir,
  remove,
  rename,
  move,
  saveUploadStream,
} from "../src/files/files.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const settingsPath = path.resolve(__dirname, "../.lazarus-settings.json");

let tmpBase;
let rootDir;
let outsideDir;
let prevSettingsRaw = null;

before(async () => {
  if (fs.existsSync(settingsPath)) {
    prevSettingsRaw = await fsp.readFile(settingsPath, "utf8");
  }
  tmpBase = await fsp.mkdtemp(path.join(os.tmpdir(), "lazarus-files-test-"));
  rootDir = path.join(tmpBase, "nas");
  outsideDir = path.join(tmpBase, "outside");
  await fsp.mkdir(rootDir, { recursive: true });
  await fsp.mkdir(outsideDir, { recursive: true });
  await fsp.writeFile(path.join(outsideDir, "secret.txt"), "top-secret");
  updateSettings({ filesRoot: rootDir });
});

after(async () => {
  if (prevSettingsRaw !== null) {
    await fsp.writeFile(settingsPath, prevSettingsRaw, "utf8");
  } else {
    await fsp.rm(settingsPath, { force: true });
  }
  await fsp.rm(tmpBase, { recursive: true, force: true });
});

test("resolveSafe: rechaza path traversal con ..", () => {
  assert.throws(() => resolveSafe("../outside/secret.txt"), { code: "FORBIDDEN" });
  assert.throws(() => resolveSafe("sub/../../outside"), { code: "FORBIDDEN" });
});

test("makeDir / rename / saveUploadStream: rechazan nombres inválidos", async () => {
  await assert.rejects(() => makeDir("", ".."), { code: "BAD_REQUEST" });
  await assert.rejects(() => makeDir("", "."), { code: "BAD_REQUEST" });
  await assert.rejects(() => makeDir("", "a/b"), { code: "BAD_REQUEST" });
  await assert.rejects(
    () => saveUploadStream("", "../evil.txt", Readable.from(["x"])),
    { code: "BAD_REQUEST" },
  );
});

test("saveUploadStream: escribe archivo en streaming y no deja ficheros .part", async () => {
  const payload = Buffer.from("hola mundo desde streaming");
  const res = await saveUploadStream("", "hello.txt", Readable.from([payload]));
  assert.equal(res.ok, true);
  assert.equal(res.bytes, payload.length);

  const saved = await fsp.readFile(path.join(rootDir, "hello.txt"), "utf8");
  assert.equal(saved, "hola mundo desde streaming");

  const entries = await fsp.readdir(rootDir);
  assert.equal(
    entries.some((e) => e.endsWith(".part")),
    false,
  );
});

test("saveUploadStream: rechaza archivos que superan maxBytes con PAYLOAD_TOO_LARGE y limpia .part", async () => {
  const stream = Readable.from([Buffer.alloc(60, 0x61), Buffer.alloc(60, 0x62)]);
  await assert.rejects(
    () => saveUploadStream("", "too-big.bin", stream, { maxBytes: 100 }),
    { code: "PAYLOAD_TOO_LARGE" },
  );

  const entries = await fsp.readdir(rootDir);
  assert.equal(entries.includes("too-big.bin"), false);
  assert.equal(
    entries.some((e) => e.endsWith(".part")),
    false,
  );
});

test("saveUploadStream: si el cliente aborta, rechaza y elimina el .part", async () => {
  const pt = new PassThrough();
  const promise = saveUploadStream("", "aborted.bin", pt);
  pt.write(Buffer.from("parcial"));
  pt.emit("aborted");

  await assert.rejects(() => promise, { code: "ABORTED" });

  const entries = await fsp.readdir(rootDir);
  assert.equal(entries.includes("aborted.bin"), false);
  assert.equal(
    entries.some((e) => e.endsWith(".part")),
    false,
  );
});

test("operaciones básicas: makeDir, rename, move, list, remove", async () => {
  await makeDir("", "docs");
  await saveUploadStream("docs", "nota.txt", Readable.from(["abc"]));
  await rename("docs/nota.txt", "nota2.txt");
  await makeDir("", "archivo");
  await move("docs/nota2.txt", "archivo");

  const listed = await list("archivo");
  assert.deepEqual(
    listed.items.map((i) => i.name),
    ["nota2.txt"],
  );

  await remove("docs");
  await remove("archivo");
  await assert.rejects(() => remove(""), { code: "FORBIDDEN" });
});

test("symlinks: bloquea lectura/escape fuera del root del NAS", async (t) => {
  const linkPath = path.join(rootDir, "escape-link");
  try {
    // En Windows, 'junction' funciona sin privilegios de administrador.
    await fsp.symlink(
      outsideDir,
      linkPath,
      process.platform === "win32" ? "junction" : "dir",
    );
  } catch (err) {
    if (err.code === "EPERM" || err.code === "EACCES") {
      t.skip("Sin permisos para crear symlinks en este entorno");
      return;
    }
    throw err;
  }

  // list() omite symlinks
  const listed = await list("");
  assert.equal(
    listed.items.some((i) => i.name === "escape-link"),
    false,
  );

  // Acceso directo al symlink o a un archivo a través de él debe fallar con FORBIDDEN
  await assert.rejects(() => resolveSafeReal("escape-link"), {
    code: "FORBIDDEN",
  });
  await assert.rejects(() => statFile("escape-link/secret.txt"), {
    code: "FORBIDDEN",
  });
  await assert.rejects(() => makeDir("escape-link", "nuevo"), {
    code: "FORBIDDEN",
  });

  await fsp.unlink(linkPath);
});
