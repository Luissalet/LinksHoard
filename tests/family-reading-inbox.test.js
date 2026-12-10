import { test } from "node:test";
import assert from "node:assert/strict";
import { bootServer, serveText } from "./helpers.js";

test("the library receives a family reference once and keeps its exact source on the reader", async (t) => {
  const fixture = await serveText("<html><title>Invented source</title><article>Fictional reading.</article></html>");
  const server = await bootServer();
  t.after(async () => { await server.stop(); await fixture.close(); });
  const origin = { uri: "hoard://kafka/document/demo", locator: "page:3", revision: "r2" };
  const envelope = { v: 1, request_id: "fictional-source", flow_id: "fictional-research", origin,
    scope: { sphere: "personal" }, project: { uri: "hoard://atlas/project/demo", revision: "p1" },
    payload: { url: fixture.url, origin_title: "Fictional reference", note: "The observation is on page three." } };
  const result = (await server.agent("reading_from_reference", envelope)).body;
  assert.equal(result.status, "done");
  const linkId = result.result.uri.split("/").at(-1);
  assert.deepEqual((await server.call("POST", "/api/family/readings", envelope)).body, result);
  assert.deepEqual((await server.agent("family_delivery_get", { request_id: envelope.request_id })).body, result);
  const reader = (await server.call("GET", `/api/links/${linkId}`)).body;
  assert.deepEqual(reader.family_origins, [{ ...origin, title: envelope.payload.origin_title, note: envelope.payload.note }]);
  assert.equal((await server.call("GET", "/api/links?state=all")).body.total, 1);
});
