import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import { createApp } from "../server/app.js";
import { close } from "../server/db.js";
import { applyFetchResult, createLink, getLink, updateLink } from "../server/links.js";
import { listHighlights } from "../server/highlights.js";
import { savePageHighlight } from "../server/page-highlights.js";
import { collections, getCollection } from "../server/reading-collections.js";

process.env.LINKS_WATCHES = "0";
let server, base, token, dir, proposals;
const send = async (method, route, body, headers = {}) => {
  const r = await fetch(base + route, { method, headers: { "content-type": "application/json", authorization: `Bearer ${token}`, ...headers }, body: body && JSON.stringify(body) });
  return { status: r.status, body: await r.json() };
};
const call = async (name, args, headers) => {
  const { status, body } = await send("POST", "/api/agent/call", { name, arguments: args }, headers);
  assert.equal(status, 200, JSON.stringify(body));
  return body.result ?? body;
};
const saved = (url, title, text = "") => {
  const { link } = createLink({ url, tags: ["casa"] });
  return applyFetchResult(link.id, { title, content_text: text, fetch_status: "ok" });
};
const proposal = async (id) => (await send("GET", `/api/family/proposals/${id}`)).body.proposal ?? (await send("GET", `/api/family/proposals/${id}`)).body;

before(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "links-proposals-"));
  const made = createApp({ dataDir: dir, serveStatic: false });
  ({ token, proposals } = made);
  await new Promise((done) => { server = made.app.listen(0, "127.0.0.1", done); });
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => { server.close(); proposals.close(); close(); fs.rmSync(dir, { recursive: true, force: true }); });

test("a page an agent saves is written down whole and goes away whole; one that was saved already stays", async () => {
  const last = () => JSON.parse(fs.readFileSync(path.join(dir, "agent_journal.jsonl"), "utf8").trim().split("\n").at(-1));
  const put = async (body) => (await send("POST", "/api/agent/changes/put", body)).body;
  const pages = http.createServer((_req, res) => { res.setHeader("content-type", "text/html"); res.end("<title>Muros de tierra</title><p>La cal deja pasar el vapor.</p>"); });
  await new Promise((done) => pages.listen(0, "127.0.0.1", done));
  const url = `http://127.0.0.1:${pages.address().port}/muros`;
  try {
    const made = await call("save_link", { url, tags: ["obra"], note: "Para la reforma" });
    const [step] = last().changes;
    assert.deepEqual([made.existing, last().changes.length, step.uri, step.op, step.path, step.whole], [false, 1, `hoard://links/link/${made.id}`, "insert", "", true]);
    await call("mark_link", { id: made.id, state: "favorite" });
    await call("save_link", { url, tags: ["otra"] });
    assert.equal(last().changes, undefined, "it was saved already");
    assert.equal((await put({ uri: step.uri, op: "delete" })).ok, true);
    assert.equal(getLink(made.id), null);
    assert.equal((await put({ uri: step.uri, op: "insert", value: { ...step.after, favorite: true, queued: true } })).ok, true);
    const back = getLink(made.id);
    assert.deepEqual([back.url, back.tags, back.notes, back.favorite], [made.url, ["obra"], "Para la reforma", true]);
    const list = await call("reading_collections", { create: { name: "Reforma" }, links: [made.id] });
    assert.deepEqual(last().changes.map((c) => [c.uri, c.op, c.path]), [[`hoard://links/collection/${list.id}`, "insert", ""]]);
    assert.equal((await put({ uri: `hoard://links/collection/${list.id}`, op: "delete" })).ok, true);
  } finally { pages.close(); }
});

test("the changes of an agent on a reading wait apart: some are kept, some discarded and one undone", async () => {
  const link = saved("https://ejemplo.es/muro", "El muro", "La cal deja pasar el vapor. El cemento no.");
  updateLink(link.id, { notes: "Preguntar al aparejador." });
  const session = { "x-agent-session": "s1" };
  const opened = await call("proposal_open", { uri: `hoard://links/link/${link.id}`, request: "Ordena esta lectura" }, session);
  const id = opened.proposal?.id ?? opened.id;
  await call("tag_link", { id: link.id, add: ["cal", "muros"], remove: ["casa"] }, session);
  await call("edit_link", { id: link.id, title: "Por qué respira un muro de tierra", notes: "Preguntar al aparejador. Medir el centro del muro." }, session);
  const quote = await call("add_highlight", { id: link.id, text: "La cal deja pasar el vapor.", note: "Clave" }, session);
  assert.equal(quote.proposal.applied, false);
  await call("mark_link", { id: link.id, state: "favorite" }, session);
  assert.deepEqual(getLink(link.id).tags, ["casa"], "nothing has changed yet");
  assert.equal(listHighlights(link.id).length, 0);
  await call("proposal_ready", { proposal: id, summary: "Etiquetas, título y una cita" }, session);
  const { changes } = await proposal(id);
  const by = (where) => changes.find((c) => c.path === where);
  assert.ok(by("tags/cal") && by("tags/muros") && by("tags/casa") && by("title") && by("favorite"), changes.map((c) => c.path).join(" "));
  const notes = changes.find((c) => c.path === "notes"), highlight = changes.find((c) => c.path.startsWith("highlights/"));
  const kept = await send("POST", `/api/family/proposals/${id}/decide`, { keep: [by("tags/cal").n, by("title").n, notes.n, highlight.n], discard: [by("tags/casa").n, by("favorite").n] });
  assert.equal(kept.body.ok, true, JSON.stringify(kept.body));
  const now = getLink(link.id);
  assert.deepEqual([now.tags, now.title, now.notes, now.favorite], [["casa", "cal"], "Por qué respira un muro de tierra", "Preguntar al aparejador. Medir el centro del muro.", false]);
  assert.equal(listHighlights(link.id)[0].note, "Clave");
  await send("POST", `/api/family/proposals/${id}/undo`, { changes: [highlight.n] });
  assert.equal(listHighlights(link.id).length, 0);
  assert.equal(getLink(link.id).title, "Por qué respira un muro de tierra");
});

test("a new collection and its order are proposed, and only what is kept appears", async () => {
  const [a, b, c] = ["uno", "dos", "tres"].map((n) => saved(`https://ejemplo.es/${n}`, n).id);
  const made = await call("reading_collections", { create: { name: "Obra", links: [a, b, c] } }, { "x-hoard-mode": "propose" });
  assert.equal(collections().items.length, 0);
  const pid = made.proposal.id;
  await send("POST", `/api/family/proposals/${pid}/decide`, { keep: "all" });
  const [collection] = collections().items;
  assert.equal(collection.name, "Obra");
  assert.deepEqual(getCollection(collection.id).items.map((i) => i.id), [a, b, c]);
  const session = { "x-agent-session": "s2" };
  await call("proposal_open", { uri: collection.uri, request: "Empieza por la tercera" }, session);
  const moved = await call("reading_collections", { id: collection.id, entry: { id: c, action: "move", after: null } }, session);
  assert.deepEqual(getCollection(collection.id).items.map((i) => i.id), [a, b, c]);
  const out = await send("POST", `/api/family/proposals/${moved.proposal.id}/decide`, { keep: "all" });
  assert.deepEqual(getCollection(collection.id).items.map((i) => i.id), [c, a, b], JSON.stringify(out.body));
});

test("taking away a highlight made on the web page and undoing it brings back its colour, its place and its date", async () => {
  const link = saved("https://ejemplo.es/faro", "El faro", "Con marea alta el haz se acerca.");
  const anchor = JSON.stringify({ exact: "el haz se acerca", prefix: "Con marea alta ", suffix: "." });
  savePageHighlight({ id: "h-faro-0001", url: "https://ejemplo.es/faro", text: "el haz se acerca", note: "Medirlo", color: "blue", anchor, created_at: "2026-11-02T10:00:00.000Z" });
  const [before] = listHighlights(link.id);
  assert.deepEqual([before.color, before.anchor, before.created_at], ["blue", anchor, "2026-11-02T10:00:00.000Z"]);
  const opened = (await send("POST", "/api/family/proposals", { uri: `hoard://links/link/${link.id}`, request: "Quita lo que sobra", changes: [{ op: "delete", path: "highlights/h-faro-0001" }] })).body;
  const id = opened.proposal?.id ?? opened.id;
  assert.equal((await send("POST", `/api/family/proposals/${id}/decide`, { keep: "all" })).body.kept.length, 1);
  assert.equal(listHighlights(link.id).length, 0);
  assert.equal((await send("POST", `/api/family/proposals/${id}/undo`, {})).body.ok, true);
  assert.deepEqual(listHighlights(link.id).map((h) => ({ ...h })), [{ ...before }]);
});
