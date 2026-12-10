// link_to_application: a saved posting becomes an application in the job tracker, with the link as its source.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { bootServer } from "./helpers.js";
import { startFakeHub } from "./fake-hub.js";
import * as family from "../server/hoard-link.js";
import * as links from "../server/links.js";
import { linkToApplication } from "../server/job-offer.js";

let s, hub;
const received = [];
before(async () => {
  hub = await startFakeHub();
  s = await bootServer();
  family.configure({ app: "links", dataDir: s.dataDir, hub: hub.url });
  hub.state.tools["jobhunter.application_capture_offer"] = (args) => {
    received.push(args);
    const result = { uri: "hoard://jobhunter/job/fixture", locator: "section:offer", revision: "r1" };
    return { status: "done", request_id: args.request_id, result, details: { existing: received.length > 1 } };
  };
});
after(async () => {
  family.configure({ app: "links", dataDir: s.dataDir, hub: "http://127.0.0.1:1" });
  await s.stop();
  await hub.stop();
});

test("a saved posting is sent once with its link as the source", async () => {
  const link = links.createLink({ url: "https://jobs.example.com/fixture-role" }).link;
  links.applyFetchResult(link.id, { title: "Fixture role", fetch_status: "ok" });
  const sent = await linkToApplication({ link_id: link.id, company: "Example North" });
  assert.equal(sent.ok, true);
  assert.equal(sent.application.uri, "hoard://jobhunter/job/fixture");
  const args = received[0];
  assert.equal(args.origin.uri, `hoard://links/link/${link.id}`);
  assert.deepEqual([args.payload.offer.title, args.payload.offer.company, args.payload.offer.url],
    ["Fixture role", "Example North", "https://jobs.example.com/fixture-role"]);
  assert.equal((await linkToApplication({ link_id: "missing" })).status, "unknown_link");
});
