import { test } from "node:test";
import assert from "node:assert/strict";
import { bootServer } from "./helpers.js";
import { startFakeHub } from "./fake-hub.js";
import { applyFetchResult, createLink } from "../server/links.js";
import * as family from "../server/hoard-link.js";

test("the reading can be filed directly as a document and opened by its returned address", async (t) => {
  const hub = await startFakeHub();
  const server = await bootServer();
  t.after(async () => { await server.stop(); await hub.stop(); });
  family.configure({ app: "links", dataDir: server.dataDir, hub: hub.url });
  const { link } = createLink({ url: "https://example.test/astronomy" });
  applyFetchResult(link.id, { title: "Lunar atlas", content_text: "A survey of craters." });
  const origin = `hoard://links/link/${link.id}`;
  hub.state.tools["kafka.doc_add_text"] = ({ title, text }) => {
    assert.equal(title, "Lunar atlas");
    assert.equal(text, `A survey of craters.\n\n${link.url}\n${origin}`);
    return { created: true, documents: [{ id: "invented-doc" }] };
  };
  const expected = { ok: true, created: true, uri: "hoard://kafka/document/invented-doc", origin };
  assert.deepEqual((await server.call("POST", `/api/links/${link.id}/document`)).body, expected);
  assert.deepEqual((await server.agent("file_reading", { id: link.id })).body, expected);
});
