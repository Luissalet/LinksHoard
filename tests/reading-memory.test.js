import { test } from "node:test";
import assert from "node:assert/strict";
import { bootServer } from "./helpers.js";
import { startFakeHub } from "./fake-hub.js";
import { applyFetchResult, createLink } from "../server/links.js";
import * as family from "../server/hoard-link.js";

test("publishing keeps the same address for the reading and its highlight", async (t) => {
  const hub = await startFakeHub();
  const server = await bootServer();
  t.after(async () => { await server.stop(); await hub.stop(); });
  family.configure({ app: "links", dataDir: server.dataDir, hub: hub.url });
  const items = new Map();
  hub.state.tools["mopple.mopple_remember"] = ({ item }) => {
    items.set(item.uri, item);
    return { ok: true, item };
  };
  const { link } = createLink({ url: "https://example.test/astronomy", tags: ["reading"] });
  applyFetchResult(link.id, { title: "Lunar atlas", content_text: "A survey of craters." });
  const quote = await server.call("POST", `/api/links/${link.id}/highlights`, { text: "A survey" });

  const published = await server.call("POST", `/api/links/${link.id}/publish`);
  const uri = `hoard://links/link/${link.id}`;
  const citation = `hoard://links/highlight/${quote.body.id}`;
  assert.deepEqual(published.body, { ok: true, published: [uri, citation] });
  assert.equal(items.get(citation).source.link_uri, uri);
  assert.deepEqual(items.get(uri).meta.tags, ["reading"]);
  assert.deepEqual((await server.agent("publish_reading", { id: link.id })).body.result, published.body);
  assert.equal(items.size, 2);
});
