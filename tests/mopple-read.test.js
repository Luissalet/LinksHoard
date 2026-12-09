// search_links with knowledge.backend = mopple. `strict` (default): Mopple asked with match "all" and order "recent", page after page,
// candidates checked with the local rules and ordered by the local saved date; the answer is the local one or the local answer is served.
// `semantic`: the earlier behaviour (Mopple's classic recall and order). Mopple is never contacted: every recall is a fake.
import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { bootServer } from "./helpers.js";
import * as links from "../server/links.js";
import { db, setSetting } from "../server/db.js";
import * as shadow from "../server/mopple-shadow.js";
import * as read from "../server/mopple-read.js";

let s;
const ids = {};
const search = async (q = "quokkaword", limit = 30, offset) => (await s.agent("search_links", { q, limit, ...(offset === undefined ? {} : { offset }) })).body;
const knowledge = async () => (await s.call("GET", "/api/health")).body.knowledge;
const logFile = () => path.join(s.dataDir, "mopple-shadow.jsonl");
const uri = { link: (id) => `hoard://links/link/${id}`, digest: (id) => `hoard://links/digest/${id}`,
  article: (id) => `hoard://links/document/article-${id}`, layers: (id) => `hoard://links/document/digest-${id}` };

/** A fake recall. With `extra` (a paged ask) it pages `uris` by its own pageSize and reports total / has_more like Mopple. */
class FakeMopple {
  constructor({ uris = [], envelope, raises, hang = false, pageSize = 100, total } = {}) {
    Object.assign(this, { uris, envelope, raises, hang, pageSize, total });
    this.calls = [];
  }
  get recall() {
    return async (query, limit, timeoutMs, extra) => {
      this.calls.push({ query, limit, timeoutMs, extra });
      if (this.hang) await new Promise(() => {});
      if (this.raises) throw this.raises;
      if (this.envelope !== undefined) return this.envelope;
      const hit = (u) => ({ uri: u, kind: u.split("/")[3], title: "Hit Title", snippet: "hit text" });
      if (!extra) return { ok: true, result: { ok: true, hits: this.uris.slice(0, limit).map(hit) } };
      const offset = extra.offset || 0;
      const page = this.uris.slice(offset, offset + Math.min(limit, this.pageSize));
      const total = this.total ?? this.uris.length;
      return { ok: true, result: { ok: true, hits: page.map(hit), match: extra.match, order: extra.order, offset, total, has_more: offset + page.length < total } };
    };
  }
}

async function localAnswer(q, limit, offset) {
  setSetting("knowledge.backend", "local");
  return search(q, limit, offset);
}

function use(fake, backend = "mopple", { timeoutMs, match, hitsMax } = {}) {
  shadow.configureForTests({ recall: fake.recall, timeoutMs: 200 });
  const options = {};
  if (timeoutMs) options.timeoutMs = timeoutMs;
  if (hitsMax) options.hitsMax = hitsMax;
  read.configureForTests(Object.keys(options).length ? options : null);
  setSetting("knowledge.backend", backend);
  setSetting(read.MATCH_SETTING, match || "strict");
}

before(async () => {
  s = await bootServer();
  const savedAt = { one: "2026-01-01T10:00:00.000Z", two: "2026-01-03T10:00:00.000Z", three: "2026-01-02T10:00:00.000Z" };
  for (const [name, n] of [["one", 1], ["two", 2], ["three", 3]]) {
    const link = links.createLink({ url: `https://example.com/read-${n}` }).link;
    links.applyFetchResult(link.id, { title: `Title ${name} quokkaword`, content_text: `body ${name} quokkaword`, fetch_status: "ok" });
    db().prepare("UPDATE links SET saved_at = ? WHERE id = ?").run(savedAt[name], link.id);
    ids[name] = link.id;
  }
  const other = links.createLink({ url: "https://example.com/read-other" }).link; // no quokkaword: only Mopple can find it
  links.applyFetchResult(other.id, { title: "Title other", content_text: "body other quokka word", fetch_status: "ok" });
  ids.other = other.id;
});
after(async () => { shadow.configureForTests(null); read.configureForTests(null); await s.stop(); });
beforeEach(() => {
  shadow.configureForTests(null);
  read.configureForTests(null);
  setSetting("knowledge.backend", "local");
  setSetting(read.MATCH_SETTING, "strict");
  fs.rmSync(logFile(), { force: true });
});

test("strict: one paged call of 500 leaves out exactly the derived fragment families", () => {
  assert.equal(read.PAGE_MAX, 500);
  const derived = (locator) => read.DERIVED_LOCATORS.some((prefix) => locator.startsWith(prefix));
  for (const own of ["p-0123456789abcdef-3", "s12", "transcript"]) assert.equal(derived(own), false, own);
  for (const made of ["layer:card", "a4", "v17", "fold:es:2", "translation:en:p-0123456789abcdef-3"]) assert.equal(derived(made), true, made);
  assert.ok(Object.isFrozen(read.DERIVED_LOCATORS));
});

test("eligible is the text lane of the shadow", () => {
  for (const [q, lane] of [["quokka word", "text"], ['"quokka word"', "phrase"], ["https://example.com/x", "url"], ["www.example.com", "url"], ["!!", "symbols"], ["  ", "symbols"]]) {
    assert.equal(shadow.laneOf(q), lane, q);
    assert.equal(read.eligible(q), lane === "text", q);
  }
});

test("strict: asks for every word, newest first, and answers exactly as the local search", async () => {
  const local = await localAnswer("quokkaword", 30);
  assert.equal(local.total, 3);
  assert.deepEqual(local.items.map((item) => item.id), [ids.two, ids.three, ids.one]); // saved date, newest first
  // Mopple's own order, a digest standing for its link, and a link the local rules do not match (words, not the phrase)
  const fake = new FakeMopple({ uris: [uri.link(ids.other), uri.layers(ids.one), uri.link(ids.three), uri.digest(ids.two), uri.link(ids.one)] });
  use(fake);
  const answer = await search("quokkaword", 30);
  assert.deepEqual(answer, local);
  assert.equal(fake.calls.length, 1);
  assert.deepEqual([fake.calls[0].query, fake.calls[0].limit, fake.calls[0].timeoutMs], ["quokkaword", read.PAGE_MAX, read.TIMEOUT_MS]);
  assert.deepEqual(fake.calls[0].extra, { match: "all", order: "recent", offset: 0, locator_prefix_not: ["layer:", "a", "v", "fold:", "translation:"] });
  const k = await knowledge();
  assert.deepEqual([k.backend, k.effective, k.match, k.served_by_mopple, k.fallbacks, k.last_fallback_reason, k.local_only, k.timeout_s, k.last_mopple_calls],
    ["mopple", "mopple", "strict", 1, 0, "", 0, 2.5, 1]);
  assert.ok(k.last_mopple_ms >= 0);
  assert.equal(k.mean_local_recall, 1);
  assert.deepEqual(k.fallback_reasons, {});
  assert.equal(fs.existsSync(logFile()), false); // no shadow comparison in this mode
});

test("strict: reads every page with offset before answering", async () => {
  const fake = new FakeMopple({ uris: [uri.link(ids.one), uri.digest("gone_one"), uri.link(ids.two), uri.article(ids.two), uri.link(ids.three)], pageSize: 2 });
  use(fake);
  const local = (setSetting("knowledge.backend", "local"), await search("quokkaword", 30));
  setSetting("knowledge.backend", "mopple");
  assert.deepEqual(await search("quokkaword", 30), local);
  assert.deepEqual(fake.calls.map((c) => c.extra.offset), [0, 2, 4]);
  assert.equal((await knowledge()).last_mopple_calls, 3);
});

test("strict: offset and limit cut the same page as the local search", async () => {
  const local = await localAnswer("quokkaword", 1, 1);
  assert.deepEqual([local.total, local.items.map((item) => item.id), local.offset, local.next_offset], [3, [ids.three], 1, 2]);
  use(new FakeMopple({ uris: [ids.one, ids.two, ids.three].map(uri.link) }));
  assert.deepEqual(await search("quokkaword", 1, 1), local);
  assert.equal((await knowledge()).served_by_mopple, 1);
});

test("strict: a link Mopple has not imported yet serves the local answer", async () => {
  const local = await localAnswer("quokkaword", 30);
  use(new FakeMopple({ uris: [uri.link(ids.two), uri.link(ids.three)] }));
  assert.deepEqual(await search("quokkaword", 30), local);
  const k = await knowledge();
  assert.deepEqual([k.served_by_mopple, k.fallbacks, k.last_fallback_reason, k.fallback_reasons], [0, 1, "count_mismatch", { count_mismatch: 1 }]);
  assert.equal(k.mean_local_recall, Math.round((2 / 3) * 10000) / 10000);
});

test("strict: a list longer than the cap serves the local answer", async () => {
  const local = await localAnswer("quokkaword", 30);
  const fake = new FakeMopple({ uris: [ids.one, ids.two, ids.three].map(uri.link), total: 5000 });
  use(fake, "mopple", { hitsMax: 1000 });
  assert.deepEqual(await search("quokkaword", 30), local);
  assert.equal(fake.calls.length, 1); // the first page's total is enough to stop
  assert.equal((await knowledge()).last_fallback_reason, "wide");
});

test("semantic: Mopple's classic recall, Mopple's order, and what the local search does not find", async () => {
  const local = await localAnswer("quokkaword", 30);
  const byId = Object.fromEntries(local.items.map((item) => [item.id, item]));
  const order = [ids.other, ids.one, ids.two];
  const fake = new FakeMopple({ uris: order.map(uri.link) });
  use(fake, "mopple", { match: "semantic" });
  const answer = await search("quokkaword", 30);
  assert.deepEqual(Object.keys(answer).sort(), Object.keys(local).sort());
  assert.deepEqual(answer.items.map((item) => item.id), order);
  assert.equal(answer.total, 3);
  for (const item of answer.items) if (byId[item.id]) assert.deepEqual(item, byId[item.id]); // hydrated: the very same fields
  assert.deepEqual([fake.calls[0].limit, fake.calls[0].extra], [30, undefined]);
  const k = await knowledge();
  assert.deepEqual([k.match, k.served_by_mopple], ["semantic", 1]);
  assert.equal(k.mean_local_recall, Math.round((2 / 3) * 10000) / 10000);
});

test("semantic: the window covers offset + limit; total counts the links in it", async () => {
  const order = [ids.two, ids.other, ids.one];
  const fake = new FakeMopple({ uris: order.map(uri.link) });
  use(fake, "mopple", { match: "semantic" });
  const answer = await search("quokkaword", 1, 1);
  assert.equal(fake.calls[0].limit, 2);
  assert.deepEqual([answer.items.map((item) => item.id), answer.total, answer.next_offset], [[ids.other], 2, null]);
});

test("digests and documents count as their link; unknown, gone and foreign ids drop (semantic)", async () => {
  use(new FakeMopple({ uris: ["hoard://links/link/nosuchlink", uri.layers(ids.other), uri.article(ids.two), uri.digest(ids.other),
    "hoard://links/highlight/h1", "hoard://kafka/document/x", uri.link(ids.two), uri.digest("gone_one")] }), "mopple", { match: "semantic" });
  const answer = await search();
  assert.deepEqual(answer.items.map((item) => item.id), [ids.other, ids.two]);
  assert.equal(answer.total, 2);
});

for (const match of ["strict", "semantic"]) {
  for (const [name, make, reason] of [
    ["Mopple down", () => new FakeMopple({ envelope: { ok: false, kind: "hub_down", error: "no hub" } }), "error: hub_down"],
    ["a rejected call", () => new FakeMopple({ raises: new RangeError("boom") }), "error: RangeError"],
    ["a reply that is not an object", () => new FakeMopple({ envelope: ["not", "an", "object"] }), "error: bad_envelope"],
    ["no hits", () => new FakeMopple(), "empty"],
    ["only ids unknown here", () => new FakeMopple({ uris: [uri.link("nosuchlink"), uri.digest("gone_one"), "hoard://links/highlight/h2"] }), "empty"],
  ]) {
    test(`${match}: fallback to the local answer: ${name}`, async () => {
      const local = await localAnswer("quokkaword", 30);
      use(make(), "mopple", { match });
      assert.deepEqual(await search("quokkaword", 30), local);
      const k = await knowledge();
      assert.deepEqual([k.fallbacks, k.last_fallback_reason, k.served_by_mopple], [1, reason, 0]);
      assert.deepEqual(k.fallback_reasons, { [reason.startsWith("error: ") ? "error" : reason]: 1 });
    });
  }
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

test("strict: words that are not the phrase do not count", async () => {
  const local = await localAnswer("quokka word", 30);
  assert.deepEqual(local.items.map((item) => item.id), [ids.other]);
  use(new FakeMopple({ uris: [uri.link(ids.one), uri.link(ids.other)] })); // "quokkaword" holds neither word as a token: Mopple would not list it, the check drops it
  assert.deepEqual(await search("quokka word", 30), local);
  assert.equal((await knowledge()).served_by_mopple, 1);
});

for (const q of ["https://example.com/read-1", "www.example.com", "?!", '"quokkaword"', 'say "quokka word" here']) {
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
  assert.equal(fake.calls[0].extra, undefined); // the shadow compares with the classic recall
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

test("knowledge.match is validated, defaults to strict and is reported", async () => {
  setSetting(read.MATCH_SETTING, "nonsense");
  assert.equal((await knowledge()).match, "strict");
  for (const bad of [{ match: "fuzzy" }, { match: "semantic", backend: "remote" }, { match: "semantic", extra: 1 }]) {
    const r = await s.call("POST", "/api/settings", { knowledge: bad });
    assert.equal(r.status, 400, JSON.stringify(bad));
  }
  assert.equal((await knowledge()).match, "strict"); // nothing stored by a rejected request
  let r = await s.call("POST", "/api/settings", { knowledge: { match: "semantic" } });
  assert.deepEqual([r.status, r.body.knowledge.match, r.body.knowledge.backend], [200, "semantic", "local"]);
  r = await s.call("POST", "/api/settings", { knowledge: { backend: "shadow", match: "strict" } });
  assert.deepEqual([r.body.knowledge.match, r.body.knowledge.backend], ["strict", "shadow"]);
});

test("eligible: text with a letter or digit that is not a URL nor a quoted phrase", () => {
  for (const q of ["quokkaword", "  two words ", "a\u00f1o 2024", "C++"]) assert.equal(read.eligible(q), true, q);
  for (const q of ["", "   ", "?!", "https://example.com/x", "HTTP://EXAMPLE.COM", "www.example.com/a", "ftp://host/file", '"exact phrase"'])
    assert.equal(read.eligible(q), false, q);
});
