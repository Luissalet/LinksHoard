import { test } from "node:test";
import assert from "node:assert/strict";
import { bootServer } from "./helpers.js";
import { applyFetchResult, createLink } from "../server/links.js";

test("a reading point can be resumed exactly and recovered after a new extraction", async (t) => {
  const server = await bootServer();
  t.after(server.stop);
  const { link } = createLink({ url: "https://example.test/fictional-reading" });
  applyFetchResult(link.id, { title: "Fictional field notes", content_text: "First observation.\n\nSecond observation." });
  const reader = async () => (await server.call("GET", `/api/links/${link.id}`)).body;
  const original = (await reader()).article_source.paragraphs[1];
  const saved = await server.agent("reading_point", { id: link.id, paragraph_id: original.id });
  assert.equal(saved.body.point.source.locator, original.id);
  assert.match(saved.body.point.path, /family=1$/);
  const before = (await server.call("GET", "/api/reading-points")).body.items[0];
  assert.deepEqual(before, saved.body.point);

  applyFetchResult(link.id, { content_text: "New introduction.\n\nFirst observation.\n\nSecond observation." });
  const revised = await reader();
  assert.equal(revised.reading_point.source.locator, revised.article_source.paragraphs[2].id);
  assert.equal(revised.reading_point.number, 3);

  applyFetchResult(link.id, { content_text: "Second observation.\n\nSecond observation." });
  assert.equal((await reader()).reading_point.status, "changed");
  await server.call("DELETE", `/api/links/${link.id}/reading-point`);
  assert.equal((await reader()).reading_point, null);
});
