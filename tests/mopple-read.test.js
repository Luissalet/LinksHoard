// search_links with knowledge.backend = mopple: Mopple ranks, the local rows answer in the local shape, the local answer is the fallback.
// Mopple is never contacted: every recall is a fake.
import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { bootServer } from "./helpers.js";
import * as links from "../server/links.js";
import { setSetting } from "../server/db.js";
import * as shadow from "../server/mopple-shadow.js";
import * as read from "../server/mopple-read.js";

let s;
const ids = {};
const search = async (q = "quokkaword", limit = 30) => (await s.agent("search_links", { q, limit })).body;
const knowledge = async () => (await s.call("GET", "/api/health")).body.knowledge;
const logFile = () => path.join(s.dataDir, "mopple-shadow.jsonl");
const uri = { link: (id) => `hoard://links/link/${id}`, digest: (id) => `hoard://links/digest/${id}`,
  article: (id) => `hoard://links/document/article-${id}`, layers: (id) => `hoard://links/document/digest-${id}` };

class FakeMopple {
  constructor({ uris = [], envelope, raises, hang = false } = {}) { Object.assign(this, { uris, envelope, raises, hang }); this.calls = []; }
  get recall() {
    return async (query, limit, timeoutMs) => {
      this.calls.push({ query, limit, timeoutMs });
      if (this.hang) await new Promise(() => {});
      if (this.raises) throw this.raises;
      if (this.envelope !== undefined) return this.envelope;
      return { ok: true, result: { ok: true, hits: this.uris.map((u) => ({ uri: u, kind: u.split("/")[3], title: "Hit Title", snippet: "hit text" })) } };
    };
  }
}

async function localAnswer(q, limit) {
  setSetting("knowledge.backend", "local");
  return search(q, limit);
}

function use(fake, backend = "mopple", { timeoutMs } = {}) {
  shadow.configureForTests({ recall: fake.recall, timeoutMs: 200 });
  read.configureForTests(timeoutMs ? { timeoutMs } : null);
  setSetting("knowledge.backend", backend);
}

before(async () => {
  s = await bootServer();
  for (const [name, n] of [["one", 1], ["two", 2], ["three", 3]]) {
    const link = links.createLink({ url: `https://example.com/read-${n}` }).link;
    links.applyFetchResult(link.id, { title: `Title ${name} quokkaword`, content_text: `body ${name} quokkaword`, fetch_status: "ok" });
    ids[name] = link.id;
  }
  const other = links.createLink({ url: "https://example.com/read-other" }).link; // no quokkaword: only Mopple can find it
  links.applyFetchResult(other.id, { title: "Title other", content_text: "body other", fetch_status: "ok" });
  ids.other = other.id;
});
after(async () => { shadow.configureForTests(null); read.configureForTests(null); await s.stop(); });
beforeEach(() => {
  shadow.configureForTests(null);
  read.configureForTests(null);
  setSetting("knowledge.backend", "local");
  fs.rmSync(logFile(), { force: true });
});

test("the answer has the local shape and rows, in Mopple's order", async () => {
  const local = await localAnswer("quokkaword", 30);
  assert.equal(local.total, 3);
  const byId = Object.fromEntries(local.items.map((item) => [item.id, item]));
  const reversed = local.items.map((item) => item.id).reverse();
  const fake = new FakeMopple({ uris: reversed.map(uri.link) });
  use(fake);
  const answer = await search("quokkaword", 30);
  assert.deepEqual(Object.keys(answer).sort(), Object.keys(local).sort());
  assert.equal(answer.total, 3);
  assert.equal(answer.fts_enabled, local.fts_enabled);
  assert.deepEqual(answer.items.map((item) => item.id), reversed); // Mopple's order, not the local one
  for (const item of answer.items) assert.deepEqual(item, byId[item.id]); // hydrated: the very same fields
  assert.equal(fake.calls.length, 1);
  assert.deepEqual([fake.calls[0].query, fake.calls[0].limit, fake.calls[0].timeoutMs], ["quokkaword", 30, read.TIMEOUT_MS]);
  const k = await knowledge();
  assert.deepEqual([k.backend, k.effective, k.served_by_mopple, k.fallbacks, k.last_fallback_reason, k.local_only, k.timeout_s],
    ["mopple", "mopple", 1, 0, "", 0, 2.5]);
  assert.ok(k.last_mopple_ms >= 0);
  assert.equal(k.mean_local_recall, 1);
  assert.equal(fs.existsSync(logFile()), false); // no shadow comparison in this mode
});

test("digests and documents count as their link; unknown, gone and foreign ids drop", async () => {
  use(new FakeMopple({ uris: ["hoard://links/link/nosuchlink", uri.layers(ids.other), uri.article(ids.two), uri.digest(ids.other),
    "hoard://links/highlight/h1", "hoard://kafka/document/x", uri.link(ids.two), uri.digest("gone_one")] }));
  const answer = await search();
  assert.deepEqual(answer.items.map((item) => item.id), [ids.other, ids.two]);
  assert.equal(answer.total, 2);
  assert.equal((await knowledge()).served_by_mopple, 1);
});

test("the caller's limit asks Mopple for that many hits and cuts the answer; total counts the window", async () => {
  const order = [ids.two, ids.other, ids.one];
  const fake = new FakeMopple({ uris: order.map(uri.link) });
  use(fake);
  const answer = await search("quokkaword", 2);
  assert.equal(fake.calls[0].limit, 2);
  assert.deepEqual(answer.items.map((item) => item.id), order.slice(0, 2));
  assert.equal(answer.total, 3);
});

for (const [name, fake, reason] of [
  ["Mopple down", new FakeMopple({ envelope: { ok: false, kind: "hub_down", error: "no hub" } }), "error: hub_down"],
  ["a rejected call", new FakeMopple({ raises: new RangeError("boom") }), "error: RangeError"],
  ["a reply that is not an object", new FakeMopple({ envelope: ["not", "an", "object"] }), "error: bad_envelope"],
  ["no hits", new FakeMopple(), "empty"],
  ["only ids unknown here", new FakeMopple({ uris: [uri.link("nosuchlink"), uri.digest("gone_one"), "hoard://links/highlight/h2"] }), "empty"],
]) {
  test(`fallback to the local answer: ${name}`, async () => {
    const local = await localAnswer("quokkaword", 30);
    use(fake);
    assert.deepEqual(await search("quokkaword", 30), local);
    const k = await knowledge();
    assert.deepEqual([k.fallbacks, k.last_fallback_reason, k.served_by_mopple], [1, reason, 0]);
  });
}

test("a recall that throws before returning a promise falls back too", async () => {
  const local = await localAnswer("quokkaword", 30);
  shadow.configureForTests({ recall: () => { throw new TypeError("sync"); } });
  setSetting("knowledge.backend", "mopple");
  assert.deepEqual(await search("quokkaword", 30), local);
  assert.equal((await knowledge()).last_fallback_reason, "error: TypeError");
});

test("a slow Mopple falls back within the threshold", async () => {
  const local = await localAnswer("quokkaword", 30);
  use(new FakeMopple({ hang: true }), "mopple", { timeoutMs: 150 });
  const t0 = performance.now();
  assert.deepEqual(await search("quokkaword", 30), local);
  assert.ok(performance.now() - t0 < 1000, "the local answer is not held back past the threshold");
  const k = await knowledge();
  assert.deepEqual([k.fallbacks, k.last_fallback_reason, k.timeout_s, k.last_mopple_ms], [1, "timeout", 0.15, null]);
});

test("nothing found anywhere is served, not a fallback", async () => {
  const local = await localAnswer("nomatchanywhere", 30);
  assert.equal(local.total, 0);
  use(new FakeMopple());
  assert.deepEqual(await search("nomatchanywhere", 30), local);
  const k = await knowledge();
  assert.deepEqual([k.served_by_mopple, k.fallbacks], [1, 0]);
});

test("Mopple may find what the local search does not", async () => {
  const local = await localAnswer("quokkaword", 30);
  use(new FakeMopple({ uris: [uri.link(ids.other), uri.link(ids.one)] }));
  const answer = await search("quokkaword", 30);
  assert.deepEqual(answer.items.map((item) => item.id), [ids.other, ids.one]);
  assert.equal((await knowledge()).mean_local_recall, Math.round((1 / local.items.length) * 10000) / 10000);
});

for (const q of ["https://example.com/read-1", "www.example.com", "?!"]) {
  test(`stays local: ${q}`, async () => {
    const local = await localAnswer(q, 30);
    const fake = new FakeMopple({ uris: [uri.link(ids.one)] });
    use(fake);
    assert.deepEqual(await search(q, 30), local);
    assert.equal(fake.calls.length, 0);
    const k = await knowledge();
    assert.deepEqual([k.local_only, k.fallbacks, k.served_by_mopple], [1, 0, 0]);
  });
}

test("local and shadow never use the reader", async () => {
  const fake = new FakeMopple({ uris: [uri.link(ids.other)] });
  use(fake, "local");
  const local = await search();
  use(fake, "shadow");
  assert.deepEqual(await search(), local);
  assert.equal(await shadow.currentShadow().drain(), true);
  assert.equal(fake.calls.length, 1); // the one shadow comparison
  assert.equal(read.currentReader(), null);
  const k = await knowledge();
  assert.deepEqual([k.served_by_mopple, k.fallbacks, k.local_only, k.mean_local_recall], [0, 0, 0, 0]);
});

test("writes stay local in mopple mode", async () => {
  const fake = new FakeMopple({ uris: [] });
  use(fake);
  const r = await s.agent("tag_link", { id: ids.three, add: ["kept-local"] });
  assert.equal(r.status, 200);
  assert.ok(links.getLink(ids.three).tags.includes("kept-local"));
  assert.equal(fake.calls.length, 0);
  assert.equal((await knowledge()).served_by_mopple, 0);
});

test("eligible: text with a letter or digit that is not a URL", () => {
  for (const q of ["quokkaword", "  two words ", "año 2024", "C++"]) assert.equal(read.eligible(q), true, q);
  for (const q of ["", "   ", "?!", "https://example.com/x", "HTTP://EXAMPLE.COM", "www.example.com/a", "ftp://host/file"]) assert.equal(read.eligible(q), false, q);
});