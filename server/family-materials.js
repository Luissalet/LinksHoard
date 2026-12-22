// What Links shows and gives to the rest of the family: saved pages, highlights and reading collections. The manifest
// (x-family.materials) says what it takes and gives; these are the three functions behind the shared routes
// (hoard-commons/materials.js).
import crypto from "node:crypto";
import { db } from "./db.js";
import * as links from "./links.js";
import { getHighlight } from "./highlights.js";
import { exactAddress, placeOf } from "./page-highlights.js";
import { getCollection } from "./reading-collections.js";
import { listenAudioFile, listenLines, listenView } from "./listen.js";
import { videoView } from "./videoinsight.js";
import { audio, content, data, facts, gallery, image, installMaterials, link as linkBlock, text, thing, url } from "./hoard-commons/materials.js";

const sha = (value) => crypto.createHash("sha256").update(value).digest("hex").slice(0, 16);
const KIND = { video: "Vídeo", audio: "Audio", pdf: "PDF", document: "Documento", image: "Imagen" };
const kept = new Map();

/** The revision of what a page says: its text is only read again when its length, title or fetch time changed. */
function linkRevision(row) {
  const seen = `${row.n}|${row.fetched_at}|${row.title}`;
  const last = kept.get(row.id);
  if (last?.seen === seen) return last.revision;
  const revision = sha(`${row.title}\n${db().prepare("SELECT content_text FROM links WHERE id = ?").get(row.id)?.content_text ?? ""}`);
  kept.set(row.id, { seen, revision });
  if (kept.size > 5000) kept.delete(kept.keys().next().value);
  return revision;
}

function linkThings(q) {
  const where = [], params = [];
  let found = null;
  if (q.id) { where.push("id = ?"); params.push(q.id); }
  if (q.text) {
    found = new Set(links.listLinks({ q: q.text, state: "all", limit: Math.min(200, q.limit) }).items.map((l) => l.id));
    if (!found.size) return [];
    where.push(`id IN (${[...found].map(() => "?").join(",")})`);
    params.push(...found);
  }
  if (q.since) { where.push("max(saved_at, coalesce(fetched_at, '')) >= ?"); params.push(q.since.toISOString()); }
  const rows = db().prepare(`SELECT id, url, title, site, kind, excerpt, saved_at, fetched_at, fetch_status, word_count, length(content_text) AS n,
      max(saved_at, coalesce(fetched_at, '')) AS updated FROM links ${where.length ? `WHERE ${where.join(" AND ")}` : ""} ORDER BY updated DESC LIMIT ?`)
    .all(...params, q.limit);
  return rows.map((r) => thing("link", r.id, r.title || r.url, {
    updated: r.updated, created: r.saved_at, revision: linkRevision(r), ...(found ? { matched: true } : {}),
    web: r.url, summary: [r.site, KIND[r.kind], r.word_count ? `${r.word_count.toLocaleString("es")} palabras` : r.fetch_status === "failed" ? "sin texto" : ""].filter(Boolean).join(" · "),
  }));
}

function highlightThings(q) {
  const where = [], params = [];
  if (q.id) { where.push("h.id = ?"); params.push(q.id); }
  if (q.since) { where.push("h.created_at >= ?"); params.push(q.since.toISOString()); }
  if (q.text) { where.push("(instr(lower(h.text), lower(?)) > 0 OR instr(lower(h.note), lower(?)) > 0)"); params.push(q.text, q.text); }
  return db().prepare(`SELECT h.id, h.text, h.note, h.created_at, l.url, coalesce(nullif(l.title, ''), l.url) AS title FROM highlights h JOIN links l ON l.id = h.link_id
      ${where.length ? `WHERE ${where.join(" AND ")}` : ""} ORDER BY h.created_at DESC LIMIT ?`).all(...params, q.limit)
    .map((r) => thing("highlight", r.id, r.text.replace(/\s+/g, " ").slice(0, 90), { updated: r.created_at, revision: sha(`${r.text}\n${r.note}`), web: r.url, summary: r.title, ...(q.text ? { matched: true } : {}) }));
}

function collectionThings(q) {
  return db().prepare(`SELECT c.id, c.name, c.description, count(l.id) AS n, max(l.saved_at) AS newest, group_concat(l.id || ':' || length(l.content_text)) AS inside
      FROM reading_collections c LEFT JOIN reading_collection_entries e ON e.collection_id = c.id LEFT JOIN links l ON l.id = e.link_id
      WHERE ? IN ('', c.id) GROUP BY c.id ORDER BY c.rowid DESC LIMIT ?`).all(q.id || "", q.limit)
    .map((r) => thing("collection", r.id, r.name, { updated: r.newest, revision: sha(`${r.name}\n${r.description}\n${r.inside}`), summary: `${r.n} ${r.n === 1 ? "lectura" : "lecturas"}` }))
    .filter((t) => !q.since || !t.updated || new Date(t.updated) >= q.since);
}

const things = (q) => [...(q.wants("link") ? linkThings(q) : []), ...(q.wants("highlight") ? highlightThings(q) : []), ...(q.wants("collection") ? collectionThings(q) : [])];

/** The saved text as Markdown: the extractor keeps one block per line. */
function pageMarkdown(link, depth = 1) {
  const body = (link.content_text || link.excerpt || link.description || "").split(/\r?\n+/).map((p) => p.trim()).filter(Boolean).join("\n\n");
  const by = [link.byline, link.site].filter(Boolean).join(" · ");
  return [`${"#".repeat(depth)} ${link.title || link.url}`, body, [by, link.url].filter(Boolean).join(" · ")].filter(Boolean).join("\n\n");
}
function collectionMarkdown(collection) {
  return [`# ${collection.name}`, collection.description, ...collection.items.map((item) => pageMarkdown(links.getLink(item.id), 2))].filter(Boolean).join("\n\n");
}
function quoteMarkdown(h, link) {
  const by = [link.byline, link.title || link.site].filter(Boolean).join(", ").replace(/[[\]]/g, "");
  return [h.text.split(/\r?\n/).map((l) => `> ${l}`).join("\n"), h.note, `[${by || link.url}](${exactAddress(link.url, h)})`].filter(Boolean).join("\n\n");
}

async function preview(ref) {
  if (ref.kind === "highlight") {
    const h = getHighlight(ref.id), link = h && links.getLink(h.link_id);
    return link ? [text(quoteMarkdown(h, link), { format: "markdown" }), linkBlock(link.url, link.title, { site: link.site })] : null;
  }
  if (ref.kind === "collection") {
    const c = getCollection(ref.id);
    return c && [text([c.description, ...c.items.map((i, n) => `${n + 1}. **${i.title || i.url}** ${i.excerpt || ""}`)].filter(Boolean).join("\n\n"), { format: "markdown" })];
  }
  const link = ref.kind === "link" ? links.getLink(ref.id) : null;
  if (!link) return null;
  const blocks = [];
  const frames = videoView(link.id, { transcript: false, segments: false }).frames.items;
  if (frames.length) blocks.push(gallery(frames.map((f) => image(f.path, f.time, { width: f.width, height: f.height })), { total: frames.length }));
  const file = listenAudioFile(link.id);
  const written = (link.content_text || link.excerpt || link.description || "").trim();
  if (written) blocks.push(text(pageMarkdown(link), { format: "markdown" }));
  if (file) {
    const heard = listenView(link.id);
    const lines = listenLines(link.id).map((l) => ({ at: l.start_s, to: l.end_s, text: l.text })).filter((l) => Number.isFinite(l.at) && l.text);
    blocks.push({ ...(await audio(file, { seconds: heard.duration_s || undefined })), ...(lines.length ? { lines } : {}) });
  }
  blocks.push(linkBlock(link.url, link.title, { site: link.site }));
  if (!written) blocks.push(facts([[["Estado", "Status"], link.fetch_error || link.fetch_status]]));
  return blocks;
}

function material(ref, type) {
  if (ref.kind === "highlight") {
    const h = getHighlight(ref.id), link = h && links.getLink(h.link_id);
    if (!link) return null;
    const place = placeOf(h);
    return type === "quote/json" ? data({ uri: `hoard://links/link/${link.id}`, title: link.title || link.url, text: h.text, note: h.note || undefined, url: exactAddress(link.url, h), author: link.byline || undefined, locator: place?.heading || undefined }) : content(quoteMarkdown(h, link));
  }
  if (ref.kind === "collection") {
    const c = getCollection(ref.id);
    return c && content(collectionMarkdown(c));
  }
  const link = ref.kind === "link" ? links.getLink(ref.id) : null;
  if (!link) return null;
  if (type === "link/url") return url(link.url);
  if (!link.content_text?.trim()) throw new Error("La página no tiene texto extraído.");
  return content(pageMarkdown(link));
}

export const installFamilyMaterials = (app) => installMaterials(app, { app: "links", things, preview, material });
