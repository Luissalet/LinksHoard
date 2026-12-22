// «Enlaces de la familia»: the routes that resolve, describe and open a hoard:// URI (mounted ahead of the SPA), the
// browser script, and the reader enhancing its text, highlights and notes. The hub is a fake; nothing reaches a real one.
import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { bootServer } from "./helpers.js";
import { startFakeHub } from "./fake-hub.js";
import * as family from "../server/hoard-link.js";
import { forget, OPEN_PATH, DESCRIBE_SUFFIX, SCRIPT_PATH } from "../server/hoard-commons/fam-open.js";

let s, hub;
before(async () => {
  hub = await startFakeHub();
  s = await bootServer();
  family.configure({ app: "links", dataDir: s.dataDir, hub: hub.url });
});
after(async () => {
  family.configure({ app: "links", dataDir: s.dataDir, hub: "http://127.0.0.1:1" });
  forget();
  await s.stop();
  await hub.stop();
});
beforeEach(() => forget());

test("the links script is served as JavaScript", async () => {
  const res = await fetch(`${s.base}${SCRIPT_PATH}`);
  assert.equal(res.status, 200);
  assert.match(res.headers.get("content-type"), /javascript/);
  const body = await res.text();
  assert.match(body, /hoard-links/);
  assert.match(body, /export function enhance|enhance/);
});

test("the open and describe routes answer JSON ahead of the SPA, and refuse a malformed URI", async () => {
  for (const route of [OPEN_PATH, OPEN_PATH + DESCRIBE_SUFFIX]) {
    const bad = await fetch(`${s.base}${route}?uri=${encodeURIComponent("not a uri")}`);
    assert.equal(bad.status, 400, route);
    assert.equal(bad.headers.get("cache-control"), "no-store");
    assert.deepEqual(await bad.json(), { ok: false, reason: "bad_uri" });
  }
  const res = await fetch(`${s.base}${OPEN_PATH}/describe?uri=${encodeURIComponent("hoard://kafka/document/41")}`);
  assert.equal(res.status, 200);
  assert.match(res.headers.get("content-type"), /json/);
  const body = await res.json();
  assert.equal(body.app, "kafka");
  assert.equal(body.kind, "document");
  assert.equal(body.id, "41");
});

test("opening goes through the hub and passes its status on", async () => {
  const res = await fetch(`${s.base}${OPEN_PATH}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "[]" });
  assert.equal(res.status, 400);
  assert.equal((await res.json()).reason, "bad_request");
});

test("the reader enhances its text, its highlights and its notes", () => {
  const reader = fs.readFileSync(new URL("../client/src/pages/Reader.jsx", import.meta.url), "utf8");
  const box = fs.readFileSync(new URL("../client/src/components/FamilyLinks.jsx", import.meta.url), "utf8");
  assert.match(box, /"uri-links\.js"/);
  assert.match(box, /enhance\(ref\.current/);
  assert.match(reader, /<FamilyLinks key=\{`links:/);
  const margin = fs.readFileSync(new URL("../client/src/components/Margen.jsx", import.meta.url), "utf8");
  assert.match(margin, /<FamilyLinks as="blockquote" key=\{`hl:/);
  assert.match(reader, /data-testid="notes-links"/);
});
