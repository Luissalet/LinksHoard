import { test } from "node:test";
import assert from "node:assert/strict";
import { bootServer } from "./helpers.js";
import { createLink } from "../server/links.js";

test("collections retain ordered readings without changing the saved links", async (t) => {
  const server = await bootServer();
  t.after(server.stop);
  const first = createLink({ url: "https://example.test/first" }).link;
  const second = createLink({ url: "https://example.test/second" }).link;
  const group = (await server.agent("reading_collections", { create: { name: "Fictional field notes" } })).body;
  assert.equal(group.uri, `hoard://links/collection/${group.id}`);
  const path = `/api/collections/${group.id}`;
  await server.call("POST", `${path}/entries`, { id: first.id, action: "add" });
  await server.agent("reading_collections", { id: group.id, entry: { id: second.id, action: "add" } });
  await server.call("POST", `${path}/entries`, { id: second.id, action: "add" });
  const result = await server.call("POST", `${path}/entries`, { id: second.id, action: "up" });
  assert.deepEqual(result.body.items.map((item) => item.id), [second.id, first.id]);
  assert.equal((await server.call("GET", "/api/collections")).body.items[0].count, 2);
  assert.deepEqual((await server.call("DELETE", path)).body, { deleted: true });
  assert.equal((await server.call("GET", "/api/links?state=all")).body.total, 2);
});
