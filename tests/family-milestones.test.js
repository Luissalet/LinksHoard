// What was read between two dates, as the Hub's yearbook asks it.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { bootServer } from "./helpers.js";
import { createLink } from "../server/links.js";
import { addHighlight } from "../server/highlights.js";
import { createCollection } from "../server/reading-collections.js";
import { db } from "../server/db.js";

let server;
before(async () => { server = await bootServer(); });
after(async () => { await server.stop(); });

test("read pages with their passage, and a collection by its rhythm", async () => {
  const ids = ["Uno", "Dos", "Tres", "Sin leer"].map((title, i) => {
    const { link } = createLink({ url: `http://127.0.0.1:9/${i}`, title });
    db().prepare("UPDATE links SET title = ?, content_text = ?, word_count = ?, read_at = ? WHERE id = ?").run(title, `Texto de ${title} para subrayar.`, i ? 100 : 9200, i < 3 ? `2026-0${i + 1}-10T10:00:00.000Z` : null, link.id);
    return link.id;
  });
  addHighlight(ids[1], { text: "Texto de Dos", note: "" });
  createCollection({ name: "Relojes", links: ids });
  const ask = async (query, headers = server.headers ?? { Authorization: `Bearer ${server.token}` }) => { const res = await fetch(`${server.base}/api/family/milestones?${query}`, { headers }); return { status: res.status, body: await res.json() }; };
  const { status, body } = await ask("from=2026-01-01&to=2026-12-31");
  assert.equal(status, 200);
  assert.deepEqual(body.milestones.map((m) => [m.what, m.type, m.title, m.note?.es ?? null, m.quote]), [["read", "page", "Uno", "40 minutos de lectura", null], ["read", "page", "Dos", null, "Texto de Dos"], ["read", "page", "Tres", null, null]]);
  assert.deepEqual([body.threads[0].title, body.threads[0].months, body.threads[0].state, body.threads[0].where.es], ["Relojes", { "2026-01": 1, "2026-02": 1, "2026-03": 1 }, "open", "1 sin leer"]);
  assert.equal((await ask("from=2026-02-01&to=2026-02-28")).body.milestones.length, 1);
});
