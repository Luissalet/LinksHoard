import { test } from "node:test";
import assert from "node:assert/strict";
import { bootServer } from "./helpers.js";
import { applyFetchResult, createLink } from "../server/links.js";

test("the reader keeps exact passages in selection order through REST and MCP", async (t) => {
  const server = await bootServer();
  t.after(server.stop);
  const { link } = createLink({ url: "https://example.test/observatory" });
  applyFetchResult(link.id, { title: "Fictional field notes", content_text: "First invented observation.\n\nSecond invented observation." });
  const reader = (await server.call("GET", `/api/links/${link.id}`)).body;
  const [first, second] = reader.article_source.paragraphs;
  await server.call("POST", `/api/links/${link.id}/passages`, { paragraph_id: second.id, excerpt: "Second invented" });
  await server.agent("reading_passages", { id: link.id, add: { paragraph_id: first.id } });
  await server.agent("reading_passages", { id: link.id, add: { paragraph_id: second.id, excerpt: "Second invented" } });
  const { items } = (await server.call("GET", `/api/links/${link.id}/passages`)).body;
  assert.deepEqual(items.map((item) => item.excerpt), ["Second invented", first.text]);
  assert.deepEqual(items[0].source, { uri: `hoard://links/document/article-${link.id}`, locator: second.id,
    revision: reader.article_source.version });
  const remaining = await server.call("DELETE", `/api/links/${link.id}/passages/${items[0].id}`);
  assert.deepEqual(remaining.body.items, [items[1]]);
});
