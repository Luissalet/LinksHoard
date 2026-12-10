import { test } from "node:test";
import assert from "node:assert/strict";
import { bootServer } from "./helpers.js";

test("saved library searches preserve section and filters and are shared by REST and MCP", async (t) => {
  const server = await bootServer();
  t.after(server.stop);
  const view = { name: "Fictional readings", view: "favoritos", q: "lunar atlas", site: "example.test", tag: "field notes" };
  const saved = (await server.call("POST", "/api/saved-searches", view)).body;
  assert.equal(saved.path, "#/favoritos?q=lunar+atlas&site=example.test&tag=field+notes");
  assert.deepEqual((await server.agent("saved_link_searches", { save: view })).body, saved);
  assert.deepEqual((await server.agent("saved_link_searches", {})).body.items, [saved]);
  assert.deepEqual((await server.agent("saved_link_searches", { remove: saved.id })).body.items, []);
  assert.deepEqual((await server.call("GET", "/api/saved-searches")).body.items, []);
});
