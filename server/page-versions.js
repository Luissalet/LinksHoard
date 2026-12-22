// What a saved page says now against what was saved. The library keeps the copy the person read (their highlights are on it) until they
// bring it up to date; meanwhile the other text waits here, with what changed and what hangs from the page: the highlights that are no
// longer in it and the things other apps made with it, which the hub knows how to make again.
import { createHash } from "node:crypto";
import { z } from "zod";
import { db, uid, now, transaction } from "./db.js";
import { applyFetchResult, getLink, getLinkByUrl } from "./links.js";
import { listHighlights } from "./highlights.js";
import { excerptOf, wordCount } from "./extract.js";
import { readPage } from "./fetcher.js";
import { hubRequest } from "./hub-api.js";
import * as family from "./hoard-link.js";

const KEEP = 12;
const hash = (text) => createHash("sha256").update(text).digest("hex");
const fail = (message, status = 400) => { throw Object.assign(new Error(message), { status }); };
const linkOr404 = (id) => getLink(id) || fail("El enlace no existe.", 404);
const uriOf = (id) => `hoard://links/link/${id}`;

// ------------------------------------------------------------------- compare --
const words = (text) => text.match(/\s+|[\p{L}\p{N}]+|[^\s\p{L}\p{N}]/gu) || [];
const lines = (text) => (text || "").split(/\r?\n/).map((l) => l.trim()).filter(Boolean);

/** Longest common subsequence of two short lists, as runs: [["same"|"del"|"add", items]]. Longer ones are compared by their middle only. */
function runs(a, b, max = 4_000_000) {
  let head = 0, tail = 0;
  while (head < a.length && head < b.length && a[head] === b[head]) head++;
  while (tail < a.length - head && tail < b.length - head && a[a.length - 1 - tail] === b[b.length - 1 - tail]) tail++;
  const x = a.slice(head, a.length - tail), y = b.slice(head, b.length - tail);
  const out = [];
  const push = (kind, item) => { const last = out[out.length - 1]; if (last?.[0] === kind) last[1].push(item); else out.push([kind, [item]]); };
  for (const item of a.slice(0, head)) push("same", item);
  if (x.length * y.length > max) { for (const item of x) push("del", item); for (const item of y) push("add", item); }
  else {
    const w = y.length + 1, t = new Uint32Array((x.length + 1) * w);
    for (let i = x.length - 1; i >= 0; i--) for (let j = y.length - 1; j >= 0; j--) t[i * w + j] = x[i] === y[j] ? t[(i + 1) * w + j + 1] + 1 : Math.max(t[(i + 1) * w + j], t[i * w + j + 1]);
    let i = 0, j = 0;
    while (i < x.length || j < y.length) {
      if (i < x.length && j < y.length && x[i] === y[j]) { push("same", x[i]); i++; j++; }
      else if (i < x.length && (j >= y.length || t[(i + 1) * w + j] >= t[i * w + j + 1])) push("del", x[i++]);
      else push("add", y[j++]);
    }
  }
  for (const item of a.slice(a.length - tail)) push("same", item);
  return out;
}

const LOOK_AHEAD = 40;       // an edited paragraph is looked for near its place: a long page rewritten whole does not stop the app
const bag = (text) => new Set(words(text).filter((w) => w.trim()));
const likeness = (x, y) => { let n = 0; for (const w of x) if (y.has(w)) n++; return n / Math.max(1, Math.max(x.size, y.size)); };

/** Paragraph by paragraph: { kind: same|add|del|edit, text, parts? }. An edited paragraph says which words left and which came. */
export function compareTexts(before, after) {
  const out = [];
  const all = runs(lines(before), lines(after));
  for (let i = 0; i < all.length; i++) {
    const [kind, items] = all[i];
    const next = all[i + 1];
    if (kind === "del" && next?.[0] === "add") {
      const added = next[1].map((text) => ({ text, bag: null }));
      let from = 0;
      for (const text of items) {
        const mine = bag(text);
        const at = added.slice(from, from + LOOK_AHEAD).findIndex((other) => likeness(mine, other.bag ??= bag(other.text)) > 0.45);
        if (at < 0) { out.push({ kind: "del", text }); continue; }
        for (const skipped of added.slice(from, from + at)) out.push({ kind: "add", text: skipped.text });
        const other = added[from + at].text;
        from += at + 1;
        out.push({ kind: "edit", text: other, parts: runs(words(text), words(other)).map(([k, w]) => [k, w.join("")]) });
      }
      for (const { text } of added.slice(from)) out.push({ kind: "add", text });
      i++;
    } else for (const text of items) out.push({ kind, text });
  }
  return out;
}

const flat = (text) => (text || "").replace(/\s+/g, " ").trim();
/** Which highlights of the page cannot be found in a text. */
const lostHighlights = (linkId, text) => { const body = flat(text); return listHighlights(linkId).filter((h) => !body.includes(flat(h.text))).map(({ id, text, note }) => ({ id, text, note })); };

// ------------------------------------------------------------------ versions --
const pendingOf = (linkId) => db().prepare("SELECT * FROM link_versions WHERE link_id = ? AND role IN ('waiting', 'declined') ORDER BY at DESC").get(linkId) || null;
const pastOf = (linkId) => db().prepare("SELECT id, at, title, length(text) AS chars FROM link_versions WHERE link_id = ? AND role = 'past' ORDER BY at DESC").all(linkId);

/** Read the page again and keep what it says when it is not what was saved. */
export async function lookAgain(linkId) {
  const link = linkOr404(linkId);
  if (!link.content_text) fail("No hay texto guardado con el que comparar.");
  const page = await readPage(link.url_original || link.url).catch((error) => fail(error.message || "No se ha podido leer la página.", 502));
  if (!page.contentText?.trim()) fail("La página no ha dado ningún texto.", 502);
  return keepIfDifferent(link, page);
}

export function keepIfDifferent(link, page) {
  const text = page.contentText, now_ = now();
  const last = pendingOf(link.id);
  if (flat(text) === flat(link.content_text)) {
    if (last) db().prepare("DELETE FROM link_versions WHERE id = ?").run(last.id);
    db().prepare("UPDATE links SET looked_at = ? WHERE id = ?").run(now_, link.id);
    return { changed: false, link_id: link.id };
  }
  db().prepare("UPDATE links SET looked_at = ? WHERE id = ?").run(now_, link.id);
  if (last && last.hash === hash(text)) return { changed: last.role === "waiting", link_id: link.id, version_id: last.id };
  const id = uid();
  transaction(() => {
    db().prepare("DELETE FROM link_versions WHERE link_id = ? AND role IN ('waiting', 'declined')").run(link.id);
    db().prepare("INSERT INTO link_versions (id, link_id, at, title, text, hash, role) VALUES (?, ?, ?, ?, ?, ?, 'waiting')").run(id, link.id, now_, page.title || link.title, text, hash(text));
  });
  family.emit("links.page.changed", { link_id: link.id, uri: uriOf(link.id), title: link.title, url: link.url });
  return { changed: true, link_id: link.id, version_id: id };
}

function replaceText(link, text) {
  const past = uid();
  transaction(() => {
    db().prepare("INSERT INTO link_versions (id, link_id, at, title, text, hash, role) VALUES (?, ?, ?, ?, ?, ?, 'past')").run(past, link.id, link.fetched_at || link.saved_at, link.title, link.content_text, hash(link.content_text));
    applyFetchResult(link.id, { content_text: text, excerpt: excerptOf(text), word_count: wordCount(text), fetch_status: "ok", fetch_error: "" });
    db().prepare("DELETE FROM link_versions WHERE link_id = ? AND role = 'past' AND id NOT IN (SELECT id FROM link_versions WHERE link_id = ? AND role = 'past' ORDER BY at DESC LIMIT ?)").run(link.id, link.id, KEEP);
  });
  family.emit("links.page.updated", { link_id: link.id, uri: uriOf(link.id), title: link.title, url: link.url });
  return past;
}

/** The library's copy becomes what the page says now; the copy it had stays as a past version. */
export function bringUpToDate(linkId) {
  const link = linkOr404(linkId), next = pendingOf(linkId);
  if (!next) fail("La página dice lo mismo que lo guardado.", 409);
  const lost = lostHighlights(linkId, next.text);
  const past = replaceText(link, next.text);
  db().prepare("DELETE FROM link_versions WHERE id = ?").run(next.id);
  return { updated: true, link_id: linkId, past_version: past, highlights_lost: lost };
}

/** Keep the copy that was read: this change is not shown again (a later one is). */
export function keepMine(linkId) {
  linkOr404(linkId);
  const n = db().prepare("UPDATE link_versions SET role = 'declined' WHERE link_id = ? AND role = 'waiting'").run(linkId).changes;
  return { kept: true, link_id: linkId, changed: n > 0 };
}

/** Back to a past copy; the one that was there becomes past in turn. */
export function goBackTo(linkId, versionId) {
  const link = linkOr404(linkId);
  const past = db().prepare("SELECT * FROM link_versions WHERE id = ? AND link_id = ? AND role = 'past'").get(versionId, linkId) || fail("Esa versión no existe.", 404);
  transaction(() => { replaceText(link, past.text); db().prepare("DELETE FROM link_versions WHERE id = ?").run(versionId); });
  return { restored: true, link_id: linkId };
}

// ------------------------------------------------------------ what hangs from it --
const rowOf = (r) => ({ uri: r.result?.uri || null, path: r.result?.path || null, title: r.result?.title || "", type: r.result?.type || "", app: r.result?.app || "", app_name: r.result?.app_name || r.result?.app || "",
  source: r.source?.uri || null, outdated: !!r.outdated, edited: !!r.edited, gone: !!r.result?.gone, can_redo: !!r.can_redo && !!r.result?.uri, made_at: r.made_at || null, does: r.does || null });

/** Everything made with this page, with its highlights or with a collection it is in, as the hub remembers it. */
export async function madeWith(linkId) {
  const collections = db().prepare("SELECT c.id, c.name FROM reading_collection_entries e JOIN reading_collections c ON c.id = e.collection_id WHERE e.link_id = ?").all(linkId);
  const from = [[uriOf(linkId), ""], ...collections.map((c) => [`hoard://links/collection/${c.id}`, c.name])];
  const answers = await Promise.all(from.map(([uri]) => hubRequest(`/api/materials/lineage?uri=${encodeURIComponent(uri)}`, { timeoutMs: 4000 })));
  if (answers.every((a) => a.status === null)) return { hub: "down", items: [] };
  const items = [], seen = new Set();
  answers.forEach(({ data }, i) => {
    const walk = (rows, depth) => { for (const r of rows || []) {
      const item = rowOf(r), key = item.uri || item.path || `${item.title}${item.made_at}`;
      if (seen.has(key)) continue;
      seen.add(key); items.push({ ...item, through: from[i][1], depth });
      if (depth < 4) walk(r.made, depth + 1);
    } };
    walk(data?.made, 0);
  });
  return { hub: "ok", items: items.filter((x) => !x.gone) };
}

export async function redo(linkId, uri) {
  const { items } = await madeWith(linkId);
  if (!items.some((x) => x.uri === uri)) fail("Eso no sale de esta página.", 404);
  const { status, data } = await hubRequest("/api/materials/redo", { method: "POST", body: { uri }, timeoutMs: 20000 });
  if (status === null) fail("El Hub no contesta y es quien sabe rehacerlo.", 503);
  if (status !== 200 || data?.ok === false) fail(data?.error || "No se ha podido rehacer.", 502);
  return { job: data.id || data.job?.id || null, state: data.state || data.job?.state || "running", result: data.result || null, title: data.title || "" };
}

// ------------------------------------------------------------------- views --
const watchOf = (link) => db().prepare("SELECT id, every_min, enabled, last_check_at, last_error FROM watches WHERE kind = 'page' AND (url IN (?, ?) OR source_url IN (?, ?))").get(link.url, link.url_original, link.url, link.url_original) || null;

export function pageState(linkId) {
  const link = linkOr404(linkId), next = pendingOf(linkId), watch = watchOf(link);
  return { link_id: linkId, title: link.title || link.url, saved_at: link.fetched_at || link.saved_at, looked_at: link.looked_at || null,
    watch: watch && { id: watch.id, every_min: watch.every_min, enabled: !!watch.enabled, last_check_at: watch.last_check_at, last_error: watch.last_error },
    waiting: next && { id: next.id, at: next.at, declined: next.role === "declined" }, past: pastOf(linkId) };
}

export function changesOf(linkId, versionId = null) {
  const link = linkOr404(linkId);
  const other = versionId ? db().prepare("SELECT * FROM link_versions WHERE id = ? AND link_id = ?").get(versionId, linkId) : pendingOf(linkId);
  if (!other) return { ...pageState(linkId), paragraphs: [], added: 0, removed: 0, highlights_lost: [] };
  // a past version is read forwards too: from what it said to what is saved
  const paragraphs = other.role === "past" ? compareTexts(other.text, link.content_text) : compareTexts(link.content_text, other.text);
  return { ...pageState(linkId), version: { id: other.id, at: other.at, role: other.role }, paragraphs, added: paragraphs.filter((p) => p.kind === "add" || p.kind === "edit").length,
    removed: paragraphs.filter((p) => p.kind === "del").length, highlights_lost: other.role === "past" ? [] : lostHighlights(linkId, other.text) };
}

/** Saved pages that say something else now, newest first. */
export function changedPages({ limit = 50 } = {}) {
  return db().prepare(`SELECT v.link_id, v.at, v.text, l.title, l.url, l.site, l.content_text FROM link_versions v JOIN links l ON l.id = v.link_id WHERE v.role = 'waiting' ORDER BY v.at DESC LIMIT ?`).all(limit)
    .map((r) => {
      const changed = compareTexts(r.content_text, r.text).filter((p) => p.kind !== "same");
      return { link_id: r.link_id, uri: uriOf(r.link_id), title: r.title || r.url, url: r.url, site: r.site, at: r.at, changes: changed.length, first: changed[0] || null, highlights_lost: lostHighlights(r.link_id, r.text).length };
    });
}
export const changedCount = () => db().prepare("SELECT count(*) AS n FROM link_versions WHERE role = 'waiting'").get().n;

/** A watched page changed: compare the saved copy with the extractor that made it. */
export async function watchedPageChanged(url) {
  const link = getLinkByUrl(url);
  if (!link?.content_text) return null;
  return lookAgain(link.id).catch(() => null);
}

export const pageChangesInput = z.object({
  id: z.string().optional().describe("Saved link; without it, every saved page that says something else now"),
  look: z.boolean().default(false).describe("Read the page again right now before answering"),
});
export async function pageChanges({ id, look }) {
  if (!id) return { pages: changedPages() };
  if (look) await lookAgain(id);
  const { paragraphs, ...rest } = changesOf(id);
  return { ...rest, changes: paragraphs.filter((p) => p.kind !== "same").slice(0, 80), made_with_it: await madeWith(id) };
}

export const pageUpdateInput = z.object({
  id: z.string().min(1).describe("Saved link"),
  action: z.enum(["update", "keep", "restore"]).describe("update: the saved copy becomes what the page says now; keep: stay with the copy that was read; restore: back to a past version"),
  version_id: z.string().optional().describe("restore: which past version (page_changes lists them)"),
  redo: z.boolean().default(false).describe("With update: also make again, through the hub, what other apps made with the old copy and nobody has edited since"),
});
export async function pageUpdate({ id, action, version_id: versionId, redo: again }) {
  if (action === "keep") return keepMine(id);
  if (action === "restore") return goBackTo(id, versionId || pastOf(id)[0]?.id || fail("No hay versiones anteriores."));
  const out = bringUpToDate(id);
  if (!again) return out;
  const { items } = await madeWith(id);
  const redone = [];
  for (const item of items.filter((x) => x.can_redo && !x.edited)) redone.push({ uri: item.uri, title: item.title, ...(await redo(id, item.uri).catch((error) => ({ error: error.message }))) });
  return { ...out, redone, left: items.filter((x) => x.edited).map((x) => ({ uri: x.uri, title: x.title, why: "edited" })) };
}

export function installPageVersions(app) {
  const send = (work) => async (req, res, next) => { try { res.json(await work(req)); } catch (error) { next(error); } };
  app.get("/api/pages/changed", send(() => ({ pages: changedPages() })));
  app.get("/api/links/:id/page", send((req) => pageState(req.params.id)));
  app.get("/api/links/:id/changes", send((req) => changesOf(req.params.id, req.query.version || null)));
  app.get("/api/links/:id/made", send((req) => madeWith(linkOr404(req.params.id).id)));
  app.post("/api/links/:id/look", send(async (req) => { await lookAgain(req.params.id); return changesOf(req.params.id); }));
  app.post("/api/links/:id/page", send((req) => pageUpdate(pageUpdateInput.parse({ ...req.body, id: req.params.id }))));
  app.post("/api/links/:id/redo", send((req) => redo(req.params.id, z.object({ uri: z.string().min(1) }).parse(req.body).uri)));
}
