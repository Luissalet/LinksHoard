// «Relacionado en la familia» in the reader: the routes, the scope fixed by the server (personal, whatever the page
// asks), Links left out of its own answer, a short question, and the reader mounting <hoard-related>. The memory is
// the fake hub's mopple_recall with invented hits; nothing reaches a real hub.
import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { applyFetchResult, createLink } from "../server/links.js";
import { setTimeout as delay } from "node:timers/promises";
import { bootServer } from "./helpers.js";
import { startFakeHub } from "./fake-hub.js";
import * as family from "../server/hoard-link.js";
import { forget, MAX_QUERY_CHARS } from "../server/hoard-commons/fam-related.js";
import { RELATED_SCOPE } from "../server/app.js";

const P = { sphere: "personal", project: null, world: null };
const hit = (uri, title, scope = P) => ({ uri, title, kind: uri.split("/")[3], by_app: uri.split("/")[2], snippet: "Invented passage", scope, score: 0.5 });
const HITS = [
  hit("hoard://kafka/document/d1", "Invented bill"),
  hit("hoard://links/link/other", "Another link of this app"),
  hit("hoard://talos/minutes/m1", "Work minutes", { sphere: "work", project: null, world: null }),
  hit("hoard://hypatia/document/s1", "Subject source", { sphere: "personal", project: "hypatia:sub1", world: null }),
  hit("hoard://darwin/source/7", "Invented tool"),
];

let s, hub;
before(async () => {
  hub = await startFakeHub();
  s = await bootServer();
  family.configure({ app: "links", dataDir: s.dataDir, hub: hub.url });
});
after(async () => {
  family.configure({ app: "links", dataDir: s.dataDir, hub: "http://127.0.0.1:1" });
  forget();
  await s.stop();
  await hub.stop();
});
beforeEach(() => {
  forget();
  hub.state.calls.length = 0;
  hub.state.tools["mopple.mopple_recall"] = () => ({ ok: true, hits: HITS, granularity: "passage" });
});

const ask = (params) => s.call("GET", `/api/family/related?${new URLSearchParams(params)}`);

test("the element's script is served", async () => {
  const res = await fetch(`${s.base}/api/family/related.js`);
  assert.equal(res.status, 200);
  assert.match(res.headers.get("content-type"), /javascript/);
  assert.match(await res.text(), /customElements\.define/);
});

test("the scope is personal whatever the page asks, and only other apps of that scope come back", async () => {
  const r = await ask({ uri: "hoard://links/link/abc", title: "Lectura inventada sobre tarifas", scope: "work" });
  assert.equal(r.status, 200);
  assert.equal(r.body.ok, true);
  const [call] = hub.state.calls.filter((c) => c.tool === "mopple_recall");
  assert.deepEqual(call.arguments.scope, { sphere: "personal" });
  assert.deepEqual(RELATED_SCOPE, { sphere: "personal" });
  assert.deepEqual(r.body.items.map((i) => i.uri), ["hoard://kafka/document/d1", "hoard://darwin/source/7"]);
  assert.deepEqual(r.body.apps.map((a) => a.app), ["kafka", "darwin"]);
});

test("the reader text is cut to a few words: the memory never gets the article", async () => {
  const text = ("Quokkalandia inventada describe tarifas nocturnas. ").repeat(80) + " FINALWORDNEVERSENT";
  await ask({ uri: "hoard://links/link/abc", title: "Lectura inventada", text });
  const [call] = hub.state.calls.filter((c) => c.tool === "mopple_recall");
  assert.ok(call.arguments.query.startsWith("Lectura inventada"));
  assert.ok(call.arguments.query.length <= MAX_QUERY_CHARS);
  assert.ok(!call.arguments.query.includes("FINALWORDNEVERSENT"));
});

test("a memory that is not there is a quiet answer, not an error", async () => {
  hub.state.tools["mopple.mopple_recall"] = () => ({ __error: { status: 500, error: "invented failure" } });
  const r = await ask({ uri: "hoard://links/link/zzz", title: "Otra lectura" });
  assert.equal(r.status, 200);
  assert.equal(r.body.ok, false);
  assert.deepEqual(r.body.items, []);
});

test("a slow related response uses the stored title and still reaches the final reader section", async () => {
  const { link } = createLink({ url: "https://example.test/astronomy" });
  applyFetchResult(link.id, { title: "Lunar observation atlas", content_text: "Unrelated invented body." });
  hub.state.tools["mopple.mopple_recall"] = async () => { await delay(2500); return { ok: true, hits: HITS }; };
  const response = await ask({ uri: `hoard://links/link/${link.id}`, title: "Ignored title", text: "Ignored text" });
  assert.equal(response.body.ok, true);
  assert.match(hub.state.calls[0].arguments.query, /^Lunar observation atlas/i);
  assert.doesNotMatch(hub.state.calls[0].arguments.query, /Ignored/);
  const reader = fs.readFileSync(new URL("../client/src/pages/Reader.jsx", import.meta.url), "utf8");
  const questions = reader.indexOf("<ArticleQuestions");
  const panel = reader.indexOf("<FamilyRelated", questions);
  assert.ok(questions > 0 && panel > questions);
  assert.ok(panel > reader.indexOf('data-testid="notes-links"'));
  const component = fs.readFileSync(new URL("../client/src/components/FamilyRelated.jsx", import.meta.url), "utf8");
  assert.match(component, /<hoard-related ref=\{panel\} uri=\{`hoard:\/\/links\/link\/\$\{encodeURIComponent\(linkId\)\}`\}/);
  assert.match(component, /"related\.js"/);
  assert.doesNotMatch(component, /scope=/);           // the scope is the server's
});
