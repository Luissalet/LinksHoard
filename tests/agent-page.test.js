// /api/agent/call: a list answer too large for the size cap is cut item by item and says so (truncated, returned, total, how to get the rest).
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { bootServer } from "./helpers.js";
import * as links from "../server/links.js";
import { db } from "../server/db.js";
import { CAP_BYTES, fitSpec } from "../server/agent-routes.js";
import { fitItems as sharedFitItems } from "../server/hoard-commons/express.js";

// What makeAgentRoutes does with a tool's fitItems setting (fitSpec), called directly.
const fitItems = (name, args, result) => sharedFitItems(result, { ...fitSpec(name), keys: ["items"], limit: CAP_BYTES, args, tool: name });

let s;
const N = 72;
const size = (value) => Buffer.byteLength(JSON.stringify(value), "utf8");

before(async () => {
  s = await bootServer();
  for (let i = 0; i < N; i++) {
    const { link } = links.createLink({ url: `https://example.com/big-${i}` });
    db().prepare("UPDATE links SET saved_at = ? WHERE id = ?").run(new Date(Date.UTC(2026, 0, 1, 0, i)).toISOString(), link.id); // distinct dates: a stable order across pages
    links.updateLink(link.id, { notes: `pagingword note ${i} ` + "x".repeat(600) });
  }
});
after(async () => { await s.stop(); });

test("search_links: a cut answer says how many it returns and how to get the rest", async () => {
  const seen = [];
  let offset = 0;
  let pages = 0;
  while (offset !== null) {
    const r = await s.agent("search_links", { q: "pagingword", limit: 100, offset });
    assert.equal(r.status, 200);
    const body = r.body;
    assert.ok(size(body) <= CAP_BYTES, "fits the cap");
    assert.equal(body.total, N);
    assert.equal(body.offset, offset);
    if (body.truncated) {
      assert.equal(body.truncated, true);
      assert.equal(body.returned, body.items.length);
      assert.ok(body.returned < N - offset);
      assert.equal(body.next_offset, offset + body.returned);
      assert.match(body.hint, new RegExp(`offset: ${offset + body.returned}`));
    } else {
      assert.equal(body.returned, undefined);
    }
    seen.push(...body.items.map((item) => item.id));
    offset = body.next_offset;
    pages++;
    assert.ok(pages < 20);
  }
  assert.ok(pages > 1, "the first answer was cut");
  assert.equal(seen.length, N);
  assert.equal(new Set(seen).size, N); // no overlap, no gap
});

test("search_links: a small answer is untouched and pages with offset", async () => {
  const r = await s.agent("search_links", { q: "pagingword", limit: 5, offset: 70 });
  assert.equal(r.status, 200);
  assert.deepEqual([r.body.items.length, r.body.total, r.body.offset, r.body.next_offset, r.body.truncated], [2, N, 70, null, undefined]);
  const first = await s.agent("search_links", { q: "pagingword", limit: 5 });
  assert.deepEqual([first.body.offset, first.body.next_offset], [0, 5]);
});

test("list_links: a cut answer gives the next cursor", async () => {
  const r = await s.agent("list_links", { state: "all", limit: 100 });
  assert.equal(r.status, 200);
  assert.equal(r.body.truncated, true);
  assert.equal(r.body.total, N);
  assert.equal(r.body.next_cursor, r.body.returned);
  assert.match(r.body.hint, /cursor: \d+/);
});

test("fitItems: other tools are cut with a plain notice; answers that fit pass untouched", () => {
  const items = Array.from({ length: 50 }, (_, i) => ({ i, text: "y".repeat(1000) }));
  const cut = fitItems("some_tool", {}, { items });
  assert.equal(cut.truncated, true);
  assert.equal(cut.returned, cut.items.length);
  assert.equal(cut.total, 50);
  assert.ok(size(cut) < CAP_BYTES);
  assert.match(cut.hint, /smaller limit/);
  const small = { items: [{ a: 1 }], total: 1 };
  assert.equal(fitItems("search_links", {}, small), small);
  assert.equal(fitItems("search_links", {}, null), null);
});

test("every tool carries the shared fitItems setting; only the paging tools name their paging argument", () => {
  assert.deepEqual(fitSpec("search_links"), { keys: "items", paging: { arg: "offset", next: "next_offset" } });
  assert.deepEqual(fitSpec("list_links"), { keys: "items", paging: { arg: "cursor", next: "next_cursor" } });
  assert.deepEqual(fitSpec("get_link"), { keys: "items", paging: null });
});
