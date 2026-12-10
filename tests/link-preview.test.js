import { test } from "node:test";
import assert from "node:assert/strict";
import { bootServer } from "./helpers.js";
import { applyFetchResult, createLink, getLink } from "../server/links.js";

test("the library previews saved paragraphs without changing read state", async (t) => {
  const server = await bootServer();
  t.after(() => server.stop());
  const { link } = createLink({ url: "https://example.test/fictional-reading" });
  const path = `/api/links/${link.id}/preview`;
  assert.equal((await server.call("GET", path)).body.fetch_status, "pending");
  const paragraphs = ["First invented paragraph.", "Second invented paragraph.", "Third invented paragraph."];
  applyFetchResult(link.id, { title: "Fictional reading", fetch_status: "ok", content_text: [...paragraphs, "Beyond the preview."].join("\n\n") });
  const preview = (await server.call("GET", path)).body;
  assert.equal(preview.fetch_status, "ok");
  assert.deepEqual(preview.paragraphs, paragraphs);
  assert.equal(preview.uri, `hoard://links/link/${link.id}`);
  assert.deepEqual((await server.agent("preview_link", { url: link.url })).body, preview);
  assert.equal(getLink(link.id).read_at, null);
});
