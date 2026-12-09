import { test } from "node:test";
import assert from "node:assert/strict";
import { bootServer, serveText } from "./helpers.js";

test("the library import tool uses the same deduplication as the quick-save list", async (t) => {
  const page = await serveText("<html><title>Invented article</title><article>A simulated reading.</article></html>");
  const server = await bootServer();
  t.after(async () => { await server.stop(); await page.close(); });
  const result = await server.agent("import_links", { format: "urls", content: `${page.url}one\n${page.url}two\n${page.url}one`, tags: ["reading"] });
  assert.equal(result.body.result.added, 2);
  assert.equal(result.body.result.skipped, 1);
  assert.equal(result.body.result.links[0].uri, result.body.result.links[2].uri);
  const added = await server.call("GET", "/api/links?tag=reading");
  assert.equal(added.body.total, 2);
});
