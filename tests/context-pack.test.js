import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { init, close } from "../server/db.js";
import * as links from "../server/links.js";
import { addHighlight } from "../server/highlights.js";
import { createCollection, editCollection } from "../server/reading-collections.js";
import { contextPack } from "../server/context-pack.js";

let dir;
const article = (n, about) => Array.from({ length: n }, (_, i) => `Párrafo ${i + 1} sobre ${i === 7 ? about : "cosas del huerto"}, con sus detalles y alguna cifra como ${i * 3}.`).join("\n");
const save = (url, title, text) => {
  const { link } = links.createLink({ url, tags: [], note: "", source: "agent" });
  return links.applyFetchResult(link.id, { title, content_text: text, fetch_status: "ok", fetch_error: "", excerpt: text.slice(0, 80), word_count: 100, kind: "article" });
};
before(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), "links-pack-")); init(dir); });
after(() => { close(); fs.rmSync(dir, { recursive: true, force: true }); });

test("a pack opens with the instructions, carries what was marked and shares the room between readings", () => {
  const long = save("https://example.test/largo", "Riego largo", article(400, "el riego por goteo"));
  const short = save("https://example.test/corto", "Riego corto", article(9, "la lluvia"));
  addHighlight(short.id, { text: "Párrafo 3 sobre cosas del huerto", note: "Esto es lo importante" });
  const c = createCollection({ name: "Huerto", prompt: "Compara las dos y di qué haría falta.", links: [long.id, short.id, "nope"] });
  assert.deepEqual(c.items.map((i) => i.id), [long.id, short.id]);

  const pack = contextPack({ collection: c.id, budget_tokens: 2000 });
  assert.ok(pack.tokens <= 2100, String(pack.tokens));
  assert.ok(pack.text.indexOf("Compara las dos") < pack.text.indexOf("## 1. Riego largo"));
  assert.match(pack.text, /> Párrafo 3 sobre cosas del huerto\n\nEsto es lo importante/);
  assert.match(pack.text, new RegExp(`hoard://links/link/${short.id}`));
  const [a, b] = pack.items;
  assert.ok(a.cut && a.tokens > 1000 && a.tokens < a.total_tokens, "the long one fills what is left and says it was cut");
  assert.equal(b.chosen, 1);
  assert.ok(!b.cut, "the short one is not pushed out");
});

test("a question brings the paragraphs that talk about it, in reading order", () => {
  const one = save("https://example.test/tema", "Tema", article(60, "los pulgones negros"));
  const pack = contextPack({ ids: [one.id, "gone"], question: "¿Qué hago con los pulgones?", budget_tokens: 600 });
  assert.equal(pack.items[0].matched, true);
  assert.equal(pack.items[0].paragraphs, 1);
  assert.match(pack.text, /Párrafo 8 sobre los pulgones negros/);
  assert.deepEqual(pack.missing, ["gone"]);
});

test("editing the instructions leaves the rest, and an unknown collection is null", () => {
  const c = createCollection({ name: "A", description: "d" });
  assert.equal(editCollection(c.id, { prompt: "Resume" }).description, "d");
  assert.equal(editCollection(c.id, { name: "B" }).prompt, "Resume");
  assert.equal(contextPack({ collection: "no" }), null);
});
