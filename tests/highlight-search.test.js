import { test } from "node:test";
import assert from "node:assert/strict";
import { bootServer } from "./helpers.js";
import { applyFetchResult, createLink } from "../server/links.js";

test("the highlight notebook searches quotes, notes and source titles and keeps exact addresses", async (t) => {
  const server = await bootServer();
  t.after(server.stop);
  const { link } = createLink({ url: "https://example.test/astronomy" });
  applyFetchResult(link.id, { title: "Lunar atlas", content_text: "A survey of craters." });
  const first = await server.call("POST", `/api/links/${link.id}/highlights`, { text: "A survey", note: "Keep for illustration" });
  await server.call("POST", `/api/links/${link.id}/highlights`, { text: "The impact crater" });

  const page = await server.call("GET", "/api/highlights?q=lunar&limit=1");
  assert.equal(page.body.total, 2);
  assert.equal(page.body.items[0].text, "The impact crater");
  assert.equal(page.body.next_cursor, 1);

  const note = await server.agent("search_highlights", { q: "illustration" });
  assert.equal(note.body.items[0].uri, `hoard://links/highlight/${first.body.id}`);
  const quote = await server.call("GET", "/api/highlights?q=impact");
  assert.equal(quote.body.total, 1);
  const exported = await server.agent("search_highlights", { q: "illustration", format: "markdown" });
  assert.equal(exported.body.items[0].markdown,
    `### Lunar atlas\n\n> A survey\n\nKeep for illustration\n\n<hoard://links/highlight/${first.body.id}>`);
});
