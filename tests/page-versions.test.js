// A saved page that says something else now: what changed, what is lost, what hangs from it, and the way back.
import assert from "node:assert/strict";
import http from "node:http";
import { after, before, test } from "node:test";
import { bootServer } from "./helpers.js";
import { compareTexts } from "../server/page-versions.js";
import { waitForFetch } from "../server/fetcher.js";
import { configure } from "../server/hoard-link.js";

const FIRST = ["La pista cuesta 12 euros la hora en horario de tarde y hay que pagarla al reservar.", "Las reservas se abren con siete días de antelación para los abonados del club.", "Los menores de dieciséis años entran con una persona adulta responsable de ellos."];
const SECOND = [FIRST[0].replace("12", "14"), FIRST[1], "Desde enero hace falta calzado de suela clara en todas las pistas cubiertas del club."];
let web, url, says, hub, hubBase, app, link;
const asked = [];

before(async () => {
  says = FIRST;
  web = http.createServer((req, res) => { res.setHeader("Content-Type", "text/html; charset=utf-8"); res.end(`<!doctype html><html lang="es"><head><title>Tarifas</title></head><body><main><article><h1>Tarifas</h1>${says.map((p) => `<p>${p}</p>`).join("")}</article></main></body></html>`); });
  await new Promise((done) => web.listen(0, "127.0.0.1", done));
  url = `http://127.0.0.1:${web.address().port}/tarifas`;
  hub = http.createServer((req, res) => {
    let body = ""; req.on("data", (c) => { body += c; }); req.on("end", () => {
      asked.push([req.method, req.url, body]);
      res.setHeader("Content-Type", "application/json");
      const row = (id, extra) => ({ id, result: { uri: `hoard://cicero/deck/${id}`, type: "deck", app: "cicero", app_name: "Cicero", title: `Presentación ${id}`, gone: false }, source: { uri: `hoard://links/link/${link.id}` }, outdated: true, edited: false, can_redo: true, made_at: "2026-12-01T00:00:00Z", ...extra });
      if (req.url.startsWith("/api/materials/lineage")) return res.end(JSON.stringify({ ok: true, made: decodeURIComponent(req.url).includes("/link/") ? [{ ...row(1), made: [row(3)] }, row(2, { edited: true })] : [] }));
      if (req.url === "/api/materials/redo") return res.end(JSON.stringify({ ok: true, id: "mat-1", state: "running" }));
      return res.end("{}");
    });
  });
  await new Promise((done) => hub.listen(0, "127.0.0.1", done));
  hubBase = `http://127.0.0.1:${hub.address().port}`;
  app = await bootServer();
  const saved = (await app.call("POST", "/api/links", { url })).body;
  link = saved.link || saved;
  await waitForFetch(link.id);
});
after(async () => { await app.stop(); web.close(); hub.close(); });

test("two texts are compared paragraph by paragraph and word by word", () => {
  const out = compareTexts(FIRST.join("\n"), SECOND.join("\n"));
  assert.deepEqual(out.map((p) => p.kind), ["edit", "same", "del", "add"]);
  assert.deepEqual(out[0].parts.filter(([k]) => k !== "same"), [["del", "12"], ["add", "14"]]);
  assert.deepEqual(compareTexts("a\nb", "a\nb").map((p) => p.kind), ["same", "same"]);
});

test("a very long page rewritten whole is compared without stopping the app", () => {
  const page = (word) => Array.from({ length: 2000 }, (_, i) => Array.from({ length: 30 }, (_, k) => `${word}${i * 30 + k}`).join(" ")).join("\n");
  const before = page("a"), at = performance.now();
  const out = compareTexts(before, page("b"));
  assert.ok(performance.now() - at < 3000);
  assert.deepEqual([out.filter((p) => p.kind === "del").length, out.filter((p) => p.kind === "add").length], [2000, 2000]);
  const edited = compareTexts(before, before.replaceAll(/^a(\d+)/gm, "z$1"));
  assert.deepEqual([...new Set(edited.map((p) => p.kind))], ["edit"]);
});

test("the saved copy waits, says what it would lose, is brought up to date and can go back", async () => {
  await app.call("POST", `/api/links/${link.id}/highlights`, { text: "Los menores de dieciséis años" });
  await app.call("POST", `/api/links/${link.id}/highlights`, { text: "siete días de antelación" });
  assert.deepEqual((await app.call("POST", `/api/links/${link.id}/look`)).body.paragraphs, [], "nothing changed yet");
  says = SECOND;
  const seen = (await app.call("POST", `/api/links/${link.id}/look`)).body;
  assert.equal(seen.version.role, "waiting");
  assert.deepEqual(seen.highlights_lost.map((h) => h.text), ["Los menores de dieciséis años"]);
  assert.match((await app.call("GET", `/api/links/${link.id}`)).body.content_text, /12 euros/, "the copy that was read stays");
  assert.equal((await app.call("GET", "/api/state")).body.changed, 1);
  assert.equal((await app.call("GET", "/api/pages/changed")).body.pages[0].changes, 3);

  await app.call("POST", `/api/links/${link.id}/page`, { action: "keep" });
  assert.equal((await app.call("GET", "/api/state")).body.changed, 0);
  await app.call("POST", `/api/links/${link.id}/look`);
  assert.equal((await app.call("GET", "/api/state")).body.changed, 0, "the same change is not shown twice");

  const done = (await app.call("POST", `/api/links/${link.id}/page`, { action: "update" })).body;
  assert.equal(done.highlights_lost.length, 1);
  const now = (await app.call("GET", `/api/links/${link.id}`)).body;
  assert.match(now.content_text, /14 euros/);
  assert.equal(now.highlights.length, 2, "highlights are never deleted");
  const past = (await app.call("GET", `/api/links/${link.id}/page`)).body.past;
  assert.equal(past.length, 1);
  assert.equal((await app.call("GET", `/api/links/${link.id}/changes?version=${past[0].id}`)).body.paragraphs[0].kind, "edit");
  await app.call("POST", `/api/links/${link.id}/page`, { action: "restore", version_id: past[0].id });
  assert.match((await app.call("GET", `/api/links/${link.id}`)).body.content_text, /12 euros/);
});

test("a watched page leaves its change waiting on the saved link", async () => {
  says = FIRST;
  const watch = (await app.call("POST", "/api/watches", { url, kind: "page" })).body;
  const id = watch.watch?.id || watch.id;
  says = [...SECOND, "La cafetería cierra los lunes por la tarde durante todo el invierno, salvo festivos."];
  await app.call("POST", `/api/watches/${id}/check`);
  const page = (await app.call("GET", `/api/links/${link.id}/page`)).body;
  assert.equal(page.watch.id, id);
  assert.equal(page.waiting.declined, false);
});

test("what was made with the page is listed and made again, except what somebody edited", async () => {
  configure({ app: "links", dataDir: app.dataDir, hub: hubBase });
  try {
    const made = (await app.call("GET", `/api/links/${link.id}/made`)).body;
    assert.deepEqual(made.items.map((x) => x.title), ["Presentación 1", "Presentación 3", "Presentación 2"]);
    const out = (await app.call("POST", `/api/links/${link.id}/page`, { action: "update", redo: true })).body;
    assert.deepEqual(out.redone.map((x) => x.job), ["mat-1", "mat-1"]);
    assert.deepEqual(out.left.map((x) => x.title), ["Presentación 2"]);
    assert.equal(asked.filter(([, u]) => u === "/api/materials/redo").length, 2);
  } finally { configure({ app: "links", dataDir: app.dataDir, hub: process.env.HOARD_HUB_URL }); }
});
