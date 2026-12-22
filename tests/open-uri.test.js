// x-family.open: the Hub's own resolver turns each URI this app publishes to the central memory into a page it serves.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { bootServer, waitFetched, serveText, FIXTURE_ARTICLE } from "./helpers.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const HUB = process.env.HOARD_HUB_DIR || path.resolve(ROOT, "..", "Hoard Hub");
const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, "faustus-plugin.json"), "utf8"));

// [uri, locator, path expected under the app's address]
const CASES = [
  ["hoard://links/link/abc_1", null, "/#/link/abc_1?family=1"],
  ["hoard://links/document/article-abc_1", "p-0123456789abcdef-4", "/#/link/abc_1?paragraph=p-0123456789abcdef-4&family=1"],
  ["hoard://links/document/article-abc_1", "translation:en:p-0123456789abcdef-2", "/#/link/abc_1?paragraph=p-0123456789abcdef-2&translation=en&family=1"],
  ["hoard://links/document/article-abc_1", "fold:es", "/#/link/abc_1?family=1"],
  ["hoard://links/document/article-abc_1", null, "/#/link/abc_1?family=1"],
  ["hoard://links/document/digest-abc_1", "s7", "/#/link/abc_1?segment=7&family=1"],
  ["hoard://links/document/digest-abc_1", "layer:card", "/#/link/abc_1?family=1"],
  ["hoard://links/document/digest-abc_1", "v3", "/#/link/abc_1?family=1"],
  ["hoard://links/digest/abc_1", null, "/#/link/abc_1?family=1"],
  ["hoard://links/collection/c_2", null, "/#/colecciones/c_2?family=1"],
  ["hoard://links/highlight/h_9", null, "/#/highlight/h_9?family=1"],
];

const RESOLVER = `
import json, sys
sys.path.insert(0, sys.argv[1])
from hoard_link.hub.open_uri import declared_patterns, resolve
data = json.loads(sys.stdin.read())
family = data["manifest"].get("x-family") or {}
patterns, errors = declared_patterns(family)
apps = [{"id": data["manifest"]["id"], "name": data["manifest"]["name"], "url": "http://app.test", "state": "running",
         "launchable": True, "family": family}]
print(json.dumps({"patterns": len(patterns), "errors": errors, "results": [resolve(c[0], c[1], apps) for c in data["cases"]]}))
`;

function hubResolve(t, cases) {
  const python = [".venv/Scripts/python.exe", ".venv/bin/python", "venv/Scripts/python.exe", "venv/bin/python"]
    .map((rel) => path.join(HUB, rel)).find((p) => fs.existsSync(p));
  if (!python || !fs.existsSync(path.join(HUB, "hoard_link", "hub", "open_uri.py"))) {
    t.skip("the Hub repository (with its venv) is not next to this one; set HOARD_HUB_DIR");
    return null;
  }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "links-open-uri-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.writeFileSync(path.join(dir, "resolve_with_hub.py"), RESOLVER);
  const out = spawnSync(python, [path.join(dir, "resolve_with_hub.py"), HUB], { input: JSON.stringify({ manifest, cases }), encoding: "utf8", cwd: dir, timeout: 120000 });
  assert.equal(out.status, 0, out.stderr);
  return JSON.parse(out.stdout);
}

test("every declared pattern is valid for the Hub", (t) => {
  const answer = hubResolve(t, []);
  if (!answer) return;
  assert.deepEqual(answer.errors, []);
  assert.equal(answer.patterns, manifest["x-family"].open.length);
  assert.equal(answer.patterns, 9);
});

test("each URI the memory holds opens the exact reader place", (t) => {
  const answer = hubResolve(t, CASES.map(([uri, locator]) => [uri, locator]));
  if (!answer) return;
  answer.results.forEach((res, i) => {
    const [uri, locator, expected] = CASES[i];
    assert.ok(res.ok && res.exact, `${uri} ${locator}`);
    assert.equal(res.url, `http://app.test${expected}`, `${uri} ${locator}`);
  });
});

test("the interface knows the routes and parameters the patterns use", () => {
  const app = fs.readFileSync(path.join(ROOT, "client", "src", "App.jsx"), "utf8");
  assert.match(app, /route\.match\(\/\^link\\\/\(\[\^\?\]\+\)/);
  assert.match(app, /route\.match\(\/\^highlight\\\//);
  for (const param of ['"paragraph"', '"highlight"', '"segment"']) assert.ok(app.includes(`readerQuery.get(${param})`), param);
  const reader = fs.readFileSync(path.join(ROOT, "client", "src", "pages", "Reader.jsx"), "utf8");
  assert.ok(reader.includes("(version && version !== link.article_source.version)"));
  const margin = fs.readFileSync(path.join(ROOT, "client", "src", "components", "Margen.jsx"), "utf8");
  assert.ok(margin.includes("id={`highlight-${h.id}`}"));
  const video = fs.readFileSync(path.join(ROOT, "client", "src", "components", "VideoInsight.jsx"), "utf8");
  assert.ok(video.includes("data-segment={s.index}"));
});

let s, fixture;
before(async () => { s = await bootServer(); fixture = await serveText(FIXTURE_ARTICLE); });
after(async () => { await s.stop(); await fixture.close(); });

test("paragraph ids are the memory's article locators and a highlight finds its link", async () => {
  const created = await s.call("POST", "/api/links", { url: fixture.url });
  const link = await waitFetched(s, created.body.id);
  const { version, paragraphs } = link.article_source;
  assert.ok(paragraphs.length > 0);
  paragraphs.forEach((p, i) => assert.equal(p.id, `p-${version.slice(0, 16)}-${i + 1}`));
  const hl = await s.call("POST", `/api/links/${link.id}/highlights`, { text: "fixture body text" });
  assert.equal(hl.status, 201);
  const got = await s.call("GET", `/api/highlights/${hl.body.id}`);
  assert.equal(got.status, 200);
  assert.equal(got.body.link_id, link.id);
  assert.equal((await s.call("GET", "/api/highlights/nope")).status, 404);
});