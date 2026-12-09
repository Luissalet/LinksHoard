import { test } from "node:test";
import assert from "node:assert/strict";
import { bootServer } from "./helpers.js";
import { createLink } from "../server/links.js";

test("the library updates several readings through the same REST and MCP operation", async (t) => {
  const server = await bootServer();
  t.after(server.stop);
  const first = createLink({ url: "https://example.test/first" }).link;
  const second = createLink({ url: "https://example.test/second", tags: ["existing"] }).link;
  const ids = [first.id, second.id, first.id, "missing"];
  const update = await server.call("POST", "/api/links/batch", { ids, archived: true, read: true, tags_add: ["reading"] });
  assert.deepEqual(update.body, { updated: [first.id, second.id], missing: ["missing"] });
  const marked = await server.call("GET", `/api/links/${second.id}`);
  assert.ok(marked.body.archived && marked.body.read_at);
  assert.deepEqual(marked.body.tags, ["existing", "reading"]);

  const restore = await server.agent("update_links_batch", { ids: [second.id], archived: false });
  assert.deepEqual(restore.body.result.updated, [second.id]);
  assert.equal((await server.call("GET", `/api/links/${second.id}`)).body.read_at, marked.body.read_at);
});
