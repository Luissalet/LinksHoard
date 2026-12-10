import { test } from "node:test";
import assert from "node:assert/strict";
import { bootServer } from "./helpers.js";
import { startFakeHub } from "./fake-hub.js";
import { createLink } from "../server/links.js";
import * as family from "../server/hoard-link.js";

test("the reader can find, link and reopen an exact family reference", async (t) => {
  const hub = await startFakeHub();
  const server = await bootServer();
  t.after(async () => { await server.stop(); await hub.stop(); });
  family.configure({ app: "links", dataDir: server.dataDir, hub: hub.url });
  const uri = "hoard://kafka/document/sample";
  hub.state.tools["mopple.mopple_recall"] = () => ({
    hits: [{ uri, locator: "page:7", title: "Fictional observation", snippet: "The station log." }],
  });
  const found = (await server.agent("find_family_references", { q: "observation" })).body;
  assert.equal(found.available, true);
  assert.equal(found.items[0].locator, "page:7");
  const { link } = createLink({ url: "https://example.test/reading" });
  const path = `/api/links/${link.id}/references`;
  const pinned = (await server.call("PUT", path, found.items[0])).body.items;
  assert.deepEqual((await server.agent("reading_references", { id: link.id, add: { uri: `${uri}#page:7`, title: pinned[0].title } })).body.items, pinned);
  assert.equal(pinned[0].uri, uri);
  assert.equal(pinned[0].locator, "page:7");
  assert.deepEqual((await server.call("GET", path)).body.items, pinned);
  assert.deepEqual((await server.call("DELETE", `${path}/${pinned[0].id}`)).body.items, []);
});
