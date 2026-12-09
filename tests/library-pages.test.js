import { test } from "node:test";
import assert from "node:assert/strict";
import { bootServer } from "./helpers.js";
import { createLink, setFavorite } from "../server/links.js";

test("favorites are filtered before picking a page of links", async (t) => {
  const server = await bootServer();
  t.after(server.stop);
  const first = createLink({ url: "https://example.test/first" }).link;
  const second = createLink({ url: "https://example.test/second" }).link;
  createLink({ url: "https://example.test/latest" });
  setFavorite(first.id, true);
  setFavorite(second.id, true);
  const page = await server.call("GET", "/api/links?state=all&favorite=true&limit=1");
  assert.equal(page.body.items[0].id, second.id);
  assert.equal(page.body.total, 2);
  assert.equal(page.body.nextCursor, 1);
  const next = await server.agent("list_links", { state: "all", favorite: true, limit: 1, cursor: page.body.nextCursor });
  assert.equal(next.body.items[0].id, first.id);
  assert.equal(next.body.next_cursor, null);
});
