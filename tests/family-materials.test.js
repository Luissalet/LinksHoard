// The saved pages, highlights and collections as things of the family, and what the manifest declares.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { bootServer, waitFetched, serveText, FIXTURE_ARTICLE } from "./helpers.js";
import { createLink, getLink, updateLink } from "../server/links.js";
import { enqueueFetch } from "../server/fetcher.js";
import { addHighlight } from "../server/highlights.js";
import { createCollection } from "../server/reading-collections.js";
import { db } from "../server/db.js";
import { probe, readDeclaration } from "../server/hoard-commons/materials.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, "faustus-plugin.json"), "utf8"));
let server, page, link;
const get = async (where) => { const res = await fetch(server.base + where); return { status: res.status, body: await res.json() }; };

before(async () => {
  server = await bootServer();
  page = await serveText(FIXTURE_ARTICLE, "text/html");
  link = createLink({ url: page.url }).link;
  enqueueFetch(link.id, link.url);
  await waitFetched(server, link.id);
  link = getLink(link.id);
});
after(async () => { await page.close(); await server.stop(); });

test("the declaration is valid and the running app answers it", async () => {
  const declaration = readDeclaration(manifest);
  assert.deepEqual(declaration.errors, []);
  const h = addHighlight(link.id, { text: link.content_text.split("\n")[0].slice(0, 60), note: "ojo" });
  createCollection({ name: "Café", links: [link.id] });
  assert.ok(h.id);
  assert.deepEqual(await probe(server.base, server.token, declaration, () => {}), []);
});

test("a page is listed by what it says, and changes revision only with its text", async () => {
  const [first] = (await get("/api/family/things?kind=link")).body.things;
  assert.equal(first.uri, `hoard://links/link/${link.id}`);
  assert.equal(first.type, "page");
  const word = link.content_text.split(/\s+/).find((w) => /^\p{L}{7,}$/u.test(w) && !link.title.includes(w));
  assert.equal((await get(`/api/family/things?kind=link&q=${encodeURIComponent(word)}`)).body.things.length, 1);
  updateLink(link.id, { notes: "nota" });
  assert.equal((await get("/api/family/things?kind=link")).body.things[0].revision, first.revision);
  db().prepare("UPDATE links SET content_text = content_text || ' más' WHERE id = ?").run(link.id);
  assert.notEqual((await get("/api/family/things?kind=link")).body.things[0].revision, first.revision);
});

test("a page goes out as Markdown or as its address, and a quote with its source", async () => {
  const uri = encodeURIComponent(`hoard://links/link/${link.id}`);
  const text = (await get(`/api/family/material?uri=${uri}&type=text/markdown`)).body;
  assert.ok(text.text.startsWith(`# ${link.title}`) && text.text.includes(link.url));
  assert.equal((await get(`/api/family/material?uri=${uri}&type=link`)).body.url, link.url);
  const quote = (await get("/api/family/things?kind=highlight")).body.things[0];
  const got = (await get(`/api/family/material?uri=${encodeURIComponent(quote.uri)}`)).body;
  assert.equal(got.type, "quote/json");
  assert.equal(got.json.uri, `hoard://links/link/${link.id}`);
  assert.equal((await get("/api/family/material?uri=hoard%3A%2F%2Flinks%2Flink%2Fnada")).status, 404);
});
