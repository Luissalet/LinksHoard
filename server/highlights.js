// Highlights: short quotes clipped from a link's extracted text, with an
// optional note. Always scoped to an existing link.
import { z } from "zod";
import { db, uid, now } from "./db.js";
import { getLink } from "./links.js";
import * as family from "./hoard-link.js";

export const highlightInput = z.object({
  text: z.string().trim().min(1).max(5000),
  note: z.string().trim().max(2000).default(""),
});

const row = (r) => r || null;

export function listHighlights(linkId) {
  return db().prepare("SELECT * FROM highlights WHERE link_id = ? ORDER BY created_at").all(linkId);
}

export const highlightSearchInput = z.object({
  q: z.string().trim().default(""),
  format: z.enum(["items", "markdown"]).default("items"),
  limit: z.coerce.number().int().min(1).max(200).default(30),
  cursor: z.coerce.number().int().min(0).default(0),
});

export function searchHighlights(input = {}) {
  const { q, limit, cursor, format } = highlightSearchInput.parse(input);
  const from = `FROM highlights h JOIN links l ON l.id = h.link_id`;
  const filter = q ? `WHERE instr(lower(h.text), lower(?)) > 0
    OR instr(lower(h.note), lower(?)) > 0 OR instr(lower(l.title), lower(?)) > 0` : "";
  const args = q ? [q, q, q] : [];
  const { total } = db().prepare(`SELECT count(*) AS total ${from} ${filter}`).get(...args);
  const items = db().prepare(`
    SELECT h.id, h.link_id, h.text, h.note, h.created_at, l.url,
      coalesce(nullif(l.title, ''), l.url) AS title
    ${from} ${filter} ORDER BY h.created_at DESC, h.rowid DESC LIMIT ? OFFSET ?
  `).all(...args, limit, cursor).map((highlight) => ({
    ...highlight,
    uri: `hoard://links/highlight/${highlight.id}`,
  }));
  return {
    items: format === "markdown" ? items.map(toMarkdown) : items,
    total,
    next_cursor: cursor + limit < total ? cursor + limit : null,
  };
}

function toMarkdown(item) {
  const title = item.title.replace(/\s+/g, " ").trim();
  const quotation = item.text.split(/\r?\n/).map((line) => `> ${line}`).join("\n");
  const markdown = [`### ${title}`, quotation, item.note, `<${item.uri}>`].filter(Boolean).join("\n\n");
  return { id: item.id, uri: item.uri, markdown };
}

export function getHighlight(id) {
  return row(db().prepare("SELECT * FROM highlights WHERE id = ?").get(id));
}

export function addHighlight(linkId, input) {
  if (!getLink(linkId)) throw Object.assign(new Error("El enlace no existe."), { status: 404 });
  const data = highlightInput.parse(input);
  const id = uid();
  db().prepare("INSERT INTO highlights (id, link_id, text, note, created_at) VALUES (?, ?, ?, ?, ?)")
    .run(id, linkId, data.text, data.note, now());
  // On the family bus: Hypatia and the hub's rules can react to a new highlight (never throws, never waits).
  family.emit("links.highlight.added", { highlight_id: id, link_id: linkId });
  return getHighlight(id);
}

export function updateHighlight(id, patch) {
  const current = getHighlight(id);
  if (!current) return null;
  const data = highlightInput.partial().parse(patch);
  const next = { ...current, ...data };
  db().prepare("UPDATE highlights SET text = ?, note = ? WHERE id = ?").run(next.text, next.note, id);
  return getHighlight(id);
}

/** Put a highlight back under the id it had (undo), or a proposed one under its own. `layout`: its colour, its place on the web page and its date. */
export function restoreHighlight(linkId, { id, text, note = "", layout = {} }) {
  if (!getLink(linkId)) throw Object.assign(new Error("El enlace no existe."), { status: 404 });
  const data = highlightInput.parse({ text, note });
  db().prepare("INSERT OR IGNORE INTO highlights (id, link_id, text, note, color, anchor, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
    .run(id, linkId, data.text, data.note, String(layout?.color || ""), String(layout?.anchor || ""), String(layout?.created_at || now()));
  family.emit("links.highlight.added", { highlight_id: id, link_id: linkId });
  return getHighlight(id);
}

export function deleteHighlight(id) {
  return db().prepare("DELETE FROM highlights WHERE id = ?").run(id).changes > 0;
}
