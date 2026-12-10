import { test } from "node:test";
import assert from "node:assert/strict";
import { bootServer } from "./helpers.js";
import { createLink, applyFetchResult } from "../server/links.js";
import { db } from "../server/db.js";

test("searching a reading returns exact paragraph and cached translation addresses", async (t) => {
  const server = await bootServer();
  t.after(server.stop);
  const { link } = createLink({ url: "https://example.test/fictional-reading" });
  applyFetchResult(link.id, { content_text: "La observación fue directa.\n\nThe second note is in English." });
  const reader = (await server.call("GET", `/api/links/${link.id}`)).body;
  const [first, second] = reader.article_source.paragraphs;
  db().prepare("INSERT INTO link_translations (link_id, lang, paragraph_id, text, created_at) VALUES (?, ?, ?, ?, ?)")
    .run(link.id, "es", second.id, "Es otra observación.", "2026-01-01T00:00:00Z");
  const path = `/api/links/${link.id}/find?q=observacion&limit=1`;
  const found = (await server.call("GET", path)).body;
  assert.equal(found.total, 2);
  assert.equal(found.items[0].locator, first.id);
  const translation = (await server.agent("find_in_reading", { id: link.id, q: "OBSERVACIÓN", cursor: 1, limit: 1 })).body.items[0];
  assert.equal(translation.uri, `hoard://links/document/article-${link.id}#translation:es:${second.id}`);
  assert.equal(translation.excerpt, "Es otra observación.");
  assert.equal(translation.revision, reader.article_source.version);
});
