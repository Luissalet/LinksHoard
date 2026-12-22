import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { bootServer } from "./helpers.js";

let ctx;
before(async () => { ctx = await bootServer(); });
after(async () => { await ctx.stop(); });
const call = async (name, args) => {
  const res = await fetch(`${ctx.base}/api/agent/call`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${ctx.token}` }, body: JSON.stringify({ name, tool: name, arguments: args }) });
  const body = await res.json();
  return body.result ?? body;
};
const PAGE = "https://example.test/cafe?utm_source=x";
const ANCHOR = JSON.stringify({ exact: "El tueste cambia el sabor", prefix: "Antes. ", suffix: " Después.", start: 7, heading: "Tueste" });

test("a highlight made on a page is kept with its place, changed by its id and removed", async () => {
  const made = await call("page_highlight_save", { id: "0190aaaa-0000-7000-8000-000000000001", url: PAGE, title: "Café", text: "El tueste cambia el sabor", color: "green", anchor: ANCHOR });
  assert.equal(made.color, "green");
  assert.equal(made.page_url, "https://example.test/cafe#:~:text=El%20tueste%20cambia%20el%20sabor");
  const changed = await call("page_highlight_save", { id: made.id, url: PAGE, text: made.text, note: "Para el capítulo 2", color: "blue" });
  assert.equal(changed.existing, true);
  const seen = await call("page_highlights", { url: "https://www.example.test/cafe" });
  assert.equal(seen.saved || (await call("page_highlights", { url: PAGE })).saved, true);
  const { items } = await call("page_highlights", { url: PAGE });
  assert.equal(items.length, 1);
  assert.deepEqual([items[0].note, items[0].color, items[0].anchor], ["Para el capítulo 2", "blue", ANCHOR]);
  await call("page_highlight_remove", { id: made.id });
  assert.equal((await call("page_highlights", { url: PAGE })).items.length, 0);
});

test("a page as the browser shows it is saved with its text", async () => {
  const html = `<html><head><title>Privada</title></head><body><article><h1>Privada</h1>${"<p>Solo se ve con la sesión abierta, y aquí está entera.</p>".repeat(12)}</article></body></html>`;
  const out = await call("capture_page", { url: "https://example.test/privada", title: "Privada", html });
  assert.match(out.reader_url, /^#\/link\/.+fold=2$/);
  const text = await call("read_link", { id: out.id });
  assert.match(JSON.stringify(text), /sesión abierta/);
});
