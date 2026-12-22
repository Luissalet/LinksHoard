// Highlights made on the web page itself with the browser extension: the same rows as any other highlight, plus their
// colour and their place on the page (`anchor`: the exact words, a little of what surrounds them, where they begin and
// the heading above), so the extension finds them again when the page has changed a little.
import { z } from "zod";
import { db } from "./db.js";
import * as links from "./links.js";
import { getHighlight, listHighlights, updateHighlight, restoreHighlight } from "./highlights.js";

const COLOURS = ["amber", "green", "blue", "pink"];

export const pageHighlightInput = z.object({
  id: z.string().regex(/^[0-9A-Za-z-]{8,64}$/).describe("The highlight's own id; the same id changes it"),
  url: z.string().trim().min(1).max(4000),
  title: z.string().trim().max(500).default(""),
  text: z.string().trim().min(1).max(5000),
  note: z.string().trim().max(2000).default(""),
  color: z.enum(COLOURS).default("amber"),
  anchor: z.string().max(12000).default("").describe("JSON: {exact, prefix, suffix, start, heading}"),
  author: z.string().trim().max(300).default(""),
  created_at: z.string().max(40).default(""),
});

/** Where the highlight is on its page, or null when it was made in the reader. */
export function placeOf(h) {
  try { const place = JSON.parse(h?.anchor || "null"); return place && typeof place === "object" ? place : null; } catch { return null; }
}

/** The page's address at the words of the highlight; any browser opens it there. */
export function exactAddress(url, h) {
  const words = String(placeOf(h)?.exact || h?.text || "").split(/\s+/).filter(Boolean);
  const code = (list) => encodeURIComponent(list.join(" ")).replace(/-/g, "%2D");
  return words.length ? `${String(url).split("#")[0]}#:~:text=${words.length > 14 ? `${code(words.slice(0, 6))},${code(words.slice(-6))}` : code(words)}` : url;
}

const shown = (h, link) => ({ id: h.id, uri: `hoard://links/highlight/${h.id}`, text: h.text, note: h.note, color: h.color || "amber", anchor: h.anchor || "", created_at: h.created_at, page_url: exactAddress(link.url, h) });

export function pageHighlights(url) {
  const link = links.getLinkByUrl(url);
  if (!link) return { saved: false, items: [] };
  return { saved: true, id: link.id, uri: `hoard://links/link/${link.id}`, url: link.url, title: link.title, items: listHighlights(link.id).map((h) => shown(h, link)) };
}

/** Save or change one; the page is saved with it. `new_link` says that its text has still to be fetched. */
export function savePageHighlight(input) {
  const data = pageHighlightInput.parse(input);
  const before = getHighlight(data.id);
  if (before) updateHighlight(data.id, { text: data.text, note: data.note });
  let made = null;
  if (!before) {
    made = links.createLink({ url: data.url, source: "extension" });
    if (!made.existing && data.title) db().prepare("UPDATE links SET title = ?, byline = CASE WHEN byline = '' THEN ? ELSE byline END WHERE id = ?").run(data.title, data.author, made.link.id);
    restoreHighlight(made.link.id, { id: data.id, text: data.text, note: data.note });
    if (/^\d{4}-\d\d-\d\dT/.test(data.created_at)) db().prepare("UPDATE highlights SET created_at = ? WHERE id = ?").run(data.created_at, data.id);
  }
  db().prepare("UPDATE highlights SET color = ?, anchor = CASE WHEN ? = '' THEN anchor ELSE ? END WHERE id = ?").run(data.color, data.anchor, data.anchor, data.id);
  const now = getHighlight(data.id), link = links.getLink(now.link_id);
  return { ...shown(now, link), link_id: link.id, url: link.url, existing: Boolean(before), new_link: Boolean(made && !made.existing) };
}
