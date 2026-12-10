// knowledge.backend: the search_links shadow comparison against Mopple (local default, shadow, errors, bounds, id mapping, privacy of the log).
import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createHash } from "node:crypto";
import os from "node:os";
import path from "node:path";
import { bootServer } from "./helpers.js";
import * as links from "../server/links.js";
import { getSetting, setSetting } from "../server/db.js";
import * as shadow from "../server/mopple-shadow.js";

let s, calls, mine = [];
const ids = {};
const logFile = () => path.join(s.dataDir, "mopple-shadow.jsonl");
const rows = () => fs.readFileSync(logFile(), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
const search = async (q, limit = 30) => (await s.agent("search_links", { q, limit })).body;

before(async () => {
  s = await bootServer();
  for (const [name, n] of [["a", 1], ["b", 2], ["c", 3]]) {
    const link = links.createLink({ url: `https://example.com/shadow-${n}` }).link;
    links.applyFetchResult(link.id, { title: `SecretTitle ${name} zebraquark`, content_text: `secret body ${name} zebraquark`, fetch_status: "ok" });
    ids[name] = link.id;
  }
});
after(async () => { shadow.configureForTests(null); await s.stop(); });
beforeEach(() => {
  calls = [];
  setSetting("knowledge.backend", "local");
  fs.rmSync(logFile(), { force: true });
  shadow.configureForTests({ recall: async (...a) => { calls.push(a); return { ok: true, result: { hits: [] } }; }, timeoutMs: 200 });
});

// The importer's rule, written out here on its own: link/<id> and digest/<id> items, document/article-<id> and document/digest-<id>.
const uriOf = { link: (id) => `hoard://links/link/${id}`, digest: (id) => `hoard://links/digest/${id}`,
  article: (id) => `hoard://links/document/article-${id}`, layers: (id) => `hoard://links/document/digest-${id}` };
const hit = (uri) => ({ uri, kind: "x", title: "Hit Title Text", text: "hit body text https://secret.example/x" });

test("local (the default) calls nothing, starts nothing and writes nothing", async () => {
  const out = await search("zebraquark");
  assert.equal(out.result?.items?.length ?? out.items?.length, 3);
  await new Promise((r) => setTimeout(r, 50));
  assert.equal(calls.length, 0);
  assert.equal(shadow.currentShadow(), null);
  assert.equal(fs.existsSync(logFile()), false);
  assert.equal(shadow.summary().effective, "local");
  assert.equal(shadow.summary().comparisons, 0);
});

test("shadow answers exactly like local and records one comparison", async () => {
  const before = await search("zebraquark");
  setSetting("knowledge.backend", "shadow");
  shadow.configureForTests({ recall: async (...a) => { calls.push(a); return { ok: true, result: { hits: [hit(uriOf.link(ids.a)), hit(uriOf.article(ids.a)), hit(uriOf.digest(ids.c)), hit("hoard://links/highlight/h1"), hit("hoard://kafka/document/zzz")] } }; }, timeoutMs: 200 });
  const during = await search("zebraquark");
  assert.deepEqual(during, before);
  assert.equal(await shadow.currentShadow().drain(), true);
  assert.equal(calls.length, 1);
  assert.equal(calls[0][0], "zebraquark");
  const [row] = rows();
  assert.deepEqual(row.local_ids, (before.result?.items ?? before.items).map((l) => l.id));
  assert.deepEqual(row.mopple_ids, [ids.a, ids.c]);
  assert.equal(row.k, 30);
  assert.equal(row.filtered, false);
  assert.deepEqual(row.unmapped_mopple_uris, ["hoard://links/highlight/h1"]);
  assert.deepEqual(row.missing_in_mopple, row.local_ids.filter((id) => id !== ids.a && id !== ids.c));
  assert.deepEqual(row.missing_in_local, []);
  assert.equal(row.overlap_at_k, Number((2 / 3).toFixed(4)));
  assert.equal(row.error, "");
  const sum = shadow.summary();
  assert.deepEqual([sum.backend, sum.effective, sum.comparisons, sum.mean_overlap, sum.errors, sum.mopple_reachable, sum.dropped], ["shadow", "shadow", 1, 0.6667, 0, true, 0]);
  assert.equal(sum.mean_local_recall, 0.6667); // two of the three local hits
});

test("Mopple throwing, failing or hanging never changes or delays the answer, and is recorded", async () => {
  const local = await search("zebraquark");
  setSetting("knowledge.backend", "shadow");
  const modes = { throws: async () => { throw new Error("boom"); }, down: async () => ({ ok: false, kind: "hub_down", error: "x" }),
    sync: () => { throw new TypeError("sync"); }, hangs: () => new Promise(() => {}) };
  for (const [name, recall] of Object.entries(modes)) {
    shadow.configureForTests({ recall, timeoutMs: 1000 });
    assert.deepEqual(await search("zebraquark"), local, name);
    if (name === "hangs") assert.ok(shadow.currentShadow().running, "the answer arrives while the comparison is still pending");
    assert.equal(await shadow.currentShadow().drain(2000), true, name);
    const sum = shadow.summary();
    assert.equal(sum.errors, 1, name);
    assert.equal(sum.mopple_reachable, false, name);
    assert.ok(sum.last_error, name);
    assert.equal(sum.mean_overlap, null, name);
  }
  assert.deepEqual(rows().map((r) => r.error).filter(Boolean).length, 4);
  assert.equal(rows().find((r) => r.error === "timeout")?.mopple_ids.length, 0);
});

test("the queue is bounded to 16, drops are counted, and the worker drains the rest", async () => {
  let release;
  const gate = new Promise((r) => { release = r; });
  const sh = new shadow.Shadow(s.dataDir, { recall: async () => { await gate; return { ok: true, result: { hits: [] } }; }, timeoutMs: 5000 });
  const accepted = Array.from({ length: 20 }, (_, i) => sh.submit(`q${i}`, [], 0));
  assert.equal(accepted.filter(Boolean).length, 16);
  assert.equal(sh.summary("shadow").dropped, 4);
  release();
  assert.equal(await sh.drain(), true);
  assert.equal(rows().length, 16);
  assert.equal(sh.summary("shadow").comparisons, 16);
});

test("the log is capped", async () => {
  const sh = new shadow.Shadow(s.dataDir, { recall: async () => ({ ok: true, result: { hits: [] } }), maxLines: 10 });
  for (let i = 0; i < 230; i++) { sh.submit(`q${i}`, [], 0); if (i % 10 === 9) await sh.drain(); }
  await sh.drain();
  const all = rows();
  assert.ok(all.length >= 10 && all.length <= 10 + 200, `kept ${all.length}`);
  assert.equal(all.at(-1).query_sha, createHash("sha256").update("q229").digest("hex").slice(0, 12));
  assert.equal(all.at(-1).query_len, 4);
  assert.ok(all.every((r) => !("query" in r)));
  assert.equal(fs.existsSync(logFile() + ".tmp"), false);
});

test("Mopple URIs map back to local link ids by the importer's rule", () => {
  for (const id of ["abc123", "A_b-9", "x"]) {
    for (const uri of [uriOf.link(id), uriOf.digest(id), uriOf.article(id), uriOf.layers(id)]) assert.equal(shadow.linkIdOf(uri), id, uri);
  }
  for (const bad of ["hoard://links/highlight/h1", "hoard://links/document/other-abc", "hoard://links/document/article-", "hoard://links/link/a/b",
    "hoard://links/link/a b", "hoard://kafka/link/abc", "hoard://links/link/", "", null, 7]) assert.equal(shadow.linkIdOf(bad), null, String(bad));
  assert.deepEqual(shadow.KINDS, ["link", "digest", "document"]);
  assert.deepEqual(shadow.SCOPE, { sphere: "personal" });
});

test("the log holds ids, counts and timings only", async () => {
  setSetting("knowledge.backend", "shadow");
  shadow.configureForTests({ recall: async () => ({ ok: true, result: { hits: [hit(uriOf.link(ids.b)), hit("hoard://links/highlight/h9")] } }), timeoutMs: 200 });
  await search("zebraquark");
  await shadow.currentShadow().drain();
  const text = fs.readFileSync(logFile(), "utf8");
  assert.ok(!text.includes("zebraquark"), "query text persisted");
  assert.equal(rows()[0].query_sha, createHash("sha256").update("zebraquark").digest("hex").slice(0, 12));
  for (const leak of ["SecretTitle", "secret body", "example.com", "Hit Title", "hit body", "secret.example"]) assert.ok(!text.includes(leak), leak);
  assert.deepEqual(Object.keys(rows()[0]), ["ts", "query_sha", "query_len", "filtered", "lane", "local_ids", "mopple_ids", "overlap_at_k", "local_recall", "k",
    "missing_in_mopple", "missing_in_local", "unmapped_mopple_uris", "local_ms", "mopple_ms", "error"]);
  assert.equal(rows()[0].lane, "text");
});

test("each row names its lane and the share of the local page the central answer holds", async () => {
  setSetting("knowledge.backend", "shadow");
  const out = await search("zebraquark");
  const local = out.result?.items ?? out.items ?? [];
  assert.ok(local.length >= 2);
  await shadow.currentShadow()?.drain();
  fs.rmSync(logFile(), { force: true });
  const first = local[0]?.id;
  shadow.configureForTests({ recall: async () => ({ ok: true, result: { hits: first ? [hit(uriOf.link(first))] : [] } }), timeoutMs: 200 });
  await search("zebraquark");
  await shadow.currentShadow().drain();
  shadow.configureForTests({ recall: async () => ({ ok: false, kind: "timeout" }), timeoutMs: 200 });
  await search('"zebraquark"');
  await shadow.currentShadow().drain();
  const [found, failed] = rows();
  assert.equal(found.lane, "text");
  assert.equal(found.local_recall, Math.round((1 / local.length) * 10000) / 10000);
  assert.equal(failed.lane, "phrase");
  assert.equal(failed.local_recall, null);
  assert.equal(failed.error, "timeout");
});

test("the flag is validated, defaults to local and is reported by /api/health and /api/settings", async () => {
  assert.equal(getSetting("knowledge.backend"), "local");
  assert.equal((await s.call("GET", "/api/health")).body.knowledge.backend, "local");
  for (const bad of [{ backend: "bogus" }, { backend: 1 }, {}, { backend: "shadow", extra: 1 }]) {
    const r = await s.call("POST", "/api/settings", { knowledge: bad });
    assert.equal(r.status, 400, JSON.stringify(bad));
  }
  assert.equal(getSetting("knowledge.backend"), "local");
  let r = await s.call("POST", "/api/settings", { knowledge: { backend: "mopple" } });
  assert.equal(r.status, 200);
  assert.deepEqual([r.body.knowledge.backend, r.body.knowledge.effective], ["mopple", "mopple"]);
  assert.match(r.body.knowledge.note, /answered by Mopple/);
  r = await s.call("POST", "/api/settings", { knowledge: { backend: "shadow" } });
  assert.equal(r.body.knowledge.effective, "shadow");
  assert.equal((await s.call("GET", "/api/health")).body.knowledge.backend, "shadow");
  setSetting("knowledge.backend", "garbage");
  assert.equal(shadow.summary().effective, "local");
});