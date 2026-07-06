import { test } from "node:test";
import assert from "node:assert/strict";
import {
  classifyMedia,
  magnetName,
  torrentName,
  seriesShowName,
} from "../src/downloads/transmission.js";

test("classifyMedia: detecta series por patrón SxxExx", () => {
  assert.equal(classifyMedia("Show.Name.S01E02.1080p.WEB"), "Series");
  assert.equal(classifyMedia("show s1 e2 algo"), "Series");
});

test("classifyMedia: detecta series por patrón 1x03", () => {
  assert.equal(classifyMedia("Serie Guay 1x03 HDTV"), "Series");
  assert.equal(classifyMedia("Otra 12x08"), "Series");
});

test("classifyMedia: detecta series por palabras clave (es/en)", () => {
  assert.equal(classifyMedia("La Casa de Papel Temporada 2"), "Series");
  assert.equal(classifyMedia("Breaking Bad Season 1 Complete"), "Series");
  assert.equal(classifyMedia("Serie Capítulo 5"), "Series");
  assert.equal(classifyMedia("Algo episodio final"), "Series");
});

test("classifyMedia: detecta series por patrón Cap.xxx (releases ES)", () => {
  assert.equal(classifyMedia("33 Dias [HDTV 720p][Cap.101]"), "Series");
  assert.equal(classifyMedia("Margo necesita dinero [HDTV][Cap.102]"), "Series");
  assert.equal(classifyMedia("Una Serie Cap 103 Espanol"), "Series");
  assert.equal(classifyMedia("OtraSerie Cap103"), "Series");
});

test("seriesShowName: extrae el nombre de la serie (corchetes Cap.xxx)", () => {
  assert.equal(
    seriesShowName("33 Dias [HDTV 720p][Cap.101]"),
    "33 Dias",
  );
  assert.equal(
    seriesShowName("Margo necesita dinero [HDTV][Cap.102]"),
    "Margo necesita dinero",
  );
  assert.equal(
    seriesShowName("Margo tiene problemas de dinero [HDTV][Cap.106]"),
    "Margo tiene problemas de dinero",
  );
});

test("seriesShowName: extrae el nombre con patrones sin corchetes", () => {
  assert.equal(seriesShowName("Show.Name.S01E02.1080p.WEB"), "Show Name");
  assert.equal(seriesShowName("Una Serie 1x03 Espanol"), "Una Serie");
  assert.equal(seriesShowName("La Casa Temporada 2 Completa"), "La Casa");
  assert.equal(seriesShowName("Breaking Bad Season 1"), "Breaking Bad");
});

test("seriesShowName: sanitiza caracteres no válidos para carpetas", () => {
  assert.equal(seriesShowName("Serie: Nombre [Cap.101]"), "Serie Nombre");
});

test("seriesShowName: devuelve null sin nombre", () => {
  assert.equal(seriesShowName(null), null);
  assert.equal(seriesShowName(""), null);
});

test("classifyMedia: las películas no se clasifican como series", () => {
  assert.equal(classifyMedia("El Ultimo Vikingo 2024 1080p BluRay"), "Películas");
  assert.equal(classifyMedia("Inception.2010.BluRay.x264"), "Películas");
});

test("classifyMedia: la resolución NxM no es un falso positivo de serie", () => {
  // 1280x720 / 1920x1080 NO deben confundirse con el patrón de episodio 1x03.
  assert.equal(classifyMedia("Pelicula 2021 1280x720 x264"), "Películas");
  assert.equal(classifyMedia("Movie 1920x1080 HDR"), "Películas");
});

test("classifyMedia: sin nombre devuelve Películas (valor por defecto)", () => {
  assert.equal(classifyMedia(null), "Películas");
  assert.equal(classifyMedia(""), "Películas");
});

test("magnetName: extrae y decodifica el parámetro dn", () => {
  assert.equal(
    magnetName("magnet:?xt=urn:btih:ABC123&dn=Cool+Movie+2020"),
    "Cool Movie 2020",
  );
  assert.equal(
    magnetName("magnet:?dn=La%20Casa%20de%20Papel&xt=urn:btih:XYZ"),
    "La Casa de Papel",
  );
});

test("magnetName: devuelve null si no hay dn o no es un magnet", () => {
  assert.equal(magnetName("magnet:?xt=urn:btih:ABC123"), null);
  assert.equal(magnetName("esto-no-es-un-magnet"), null);
});

test("torrentName: extrae info.name de un metainfo bencode mínimo", () => {
  const buf = Buffer.from("d8:announce3:foo4:name11:Hello.Worlde");
  assert.equal(torrentName(buf), "Hello.World");
});

test("torrentName: respeta longitudes y caracteres UTF-8", () => {
  // "Café" ocupa 5 bytes en UTF-8 (la é son 2 bytes).
  const value = Buffer.from("Café", "utf8");
  const buf = Buffer.concat([
    Buffer.from(`4:name${value.length}:`),
    value,
    Buffer.from("e"),
  ]);
  assert.equal(torrentName(buf), "Café");
});

test("torrentName: devuelve null si no encuentra la clave name", () => {
  assert.equal(torrentName(Buffer.from("d8:announce3:fooe")), null);
});
