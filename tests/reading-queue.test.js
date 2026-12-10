import { test } from "node:test";
import assert from "node:assert/strict";
import { bootServer } from "./helpers.js";
import { createLink, applyFetchResult } from "../server/links.js";

test("the reading queue keeps the chosen order and opens the stored paragraph", async (t) => {
  const server = await bootServer();
  t.after(server.stop);
  const first = createLink({ url: "https://example.test/first" }).link;
  const second = createLink({ url: "https://example.test/second" }).link;
  applyFetchResult(second.id, { content_text: "First observation.\n\nSecond observation." });
  const reader = (await server.call("GET", `/api/links/${second.id}`)).body;
  const paragraph = reader.article_source.paragraphs[1].id;
  await server.agent("reading_point", { id: second.id, paragraph_id: paragraph });
  await server.agent("reading_queue", { action: "add", id: first.id });
  await server.call("POST", "/api/reading-queue", { action: "add", id: second.id });
  await server.agent("reading_queue", { action: "add", id: first.id });
  const ordered = (await server.agent("reading_queue", { action: "up", id: second.id })).body.items;
  assert.deepEqual(ordered.map((item) => item.id), [second.id, first.id]);
  assert.match(ordered[0].path, new RegExp(`paragraph=${paragraph}`));
  assert.deepEqual((await server.call("POST", "/api/reading-queue", { action: "remove", id: first.id })).body.items, [ordered[0]]);
});
