import { test } from "node:test";
import assert from "node:assert/strict";
import { bootServer } from "./helpers.js";
import { startFakeHub } from "./fake-hub.js";
import { applyFetchResult, createLink } from "../server/links.js";
import * as family from "../server/hoard-link.js";

test("both receivers keep exact ordered quotes and repeated deliveries recover their receipts", async (t) => {
  const hub = await startFakeHub();
  const server = await bootServer();
  t.after(async () => { await server.stop(); await hub.stop(); });
  family.configure({ app: "links", dataDir: server.dataDir, hub: hub.url });
  const project = { uri: "hoard://atlas/project/example", revision: "p2" };
  const notebook = { uri: "hoard://hypatia/subject/example", revision: "s3" };
  const hypothesis = { uri: "hoard://darwin/idea/example", revision: "d4" };
  hub.state.tools["atlas.atlas_projects"] = () => ({ projects: [{ id: "example", name: "Invented project", sphere: "personal", revision: "p2" }] });
  hub.state.tools["hypatia.subjects_list"] = () => ({ subjects: [{ id: "example", name: "Invented notebook", revision: "s3" }] });
  const replies = new Map();
  let first = true;
  hub.state.tools["hypatia.study_import_passages"] = (input) => {
    replies.set(input.request_id, { status: "done", request_id: input.request_id, result: notebook, outputs: [] });
    if (!first) return replies.get(input.request_id);
    first = false;
    return { __error: { status: 502, error: "simulated lost response" } };
  };
  hub.state.tools["hypatia.family_delivery_get"] = ({ request_id }) => replies.get(request_id);
  hub.state.tools["darwin.discovery_from_evidence"] = ({ request_id }) =>
    ({ status: "done", request_id, result: hypothesis, outputs: [] });

  const { link } = createLink({ url: "https://example.test/observatory" });
  applyFetchResult(link.id, { title: "Fictional field notes", content_text: "First invented observation.\n\nSecond invented observation." });
  const source = (await server.call("GET", `/api/links/${link.id}`)).body.article_source;
  await server.agent("reading_passages", { id: link.id, add: { paragraph_id: source.paragraphs[1].id, excerpt: "Second invented" } });
  await server.agent("reading_passages", { id: link.id, add: { paragraph_id: source.paragraphs[0].id, excerpt: "First invented" } });
  const targets = await server.call("GET", "/api/passage-delivery-targets?app=hypatia");
  assert.deepEqual(targets.body.projects[0].reference, project);
  assert.deepEqual(targets.body.notebooks[0].reference, notebook);

  const base = `/api/links/${link.id}/passage-deliveries`;
  const context = { project, scope: { sphere: "personal", project: "example" } };
  const send = { app: "hypatia", notebook, ...context };
  const lost = (await server.call("POST", base, send)).body;
  assert.equal(lost.status, "failed");
  const recovered = (await server.call("POST", `${base}/${lost.request_id}/retry`)).body;
  assert.deepEqual(recovered.result, notebook);
  assert.deepEqual((await server.agent("reading_deliveries", { id: link.id, send })).body, recovered);
  const study = hub.state.calls.filter((call) => call.tool === "study_import_passages");
  assert.equal(study.length, 1);
  assert.deepEqual(study[0].arguments.origin, { uri: `hoard://links/link/${link.id}`, revision: source.version });
  assert.equal(study[0].arguments.v, 1);
  assert.deepEqual(study[0].arguments.payload.passages.map((passage) => passage.excerpt), ["Second invented", "First invented"]);
  assert.equal(study[0].arguments.payload.passages[0].source.locator, source.paragraphs[1].id);

  const discovery = (await server.agent("reading_deliveries", {
    id: link.id, send: { app: "darwin", claim: "A fictional pattern", ...context },
  })).body;
  assert.deepEqual(discovery.result, hypothesis);
  const request = hub.state.calls.find((call) => call.tool === "discovery_from_evidence").arguments;
  assert.deepEqual(request.payload, { claim: "A fictional pattern", evidence: study[0].arguments.payload.passages });
  assert.equal((await server.call("GET", base)).body.items.length, 2);
});
