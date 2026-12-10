import { createHash } from "node:crypto";
import { z } from "zod";
import { db, uid } from "./db.js";
import { getHighlight } from "./highlights.js";
import { articleSource } from "./article-source.js";

export const passageInput = z.object({
  paragraph_id: z.string().optional(),
  highlight_id: z.string().optional(),
  excerpt: z.string().optional(),
});

export function readingPassages(linkId) {
  const rows = db().prepare(
    "SELECT id, uri, locator, revision, excerpt FROM reading_passages WHERE link_id = ? ORDER BY rowid",
  ).all(linkId);
  return { items: rows.map(({ id, uri, locator, revision, excerpt }) => ({
    id, source: { uri, ...(locator ? { locator } : {}), revision }, excerpt,
  })) };
}

export function addReadingPassage(link, input) {
  const { paragraph_id, highlight_id, excerpt } = passageInput.parse(input);
  let uri, locator, revision, text;
  if (highlight_id) {
    const highlight = getHighlight(highlight_id);
    if (!highlight || highlight.link_id !== link.id) return null;
    uri = `hoard://links/highlight/${highlight.id}`;
    locator = "";
    text = highlight.text;
    revision = createHash("sha256").update(highlight.text).digest("hex");
  } else {
    const article = articleSource(link);
    const paragraph = article.paragraphs.find((part) => part.id === paragraph_id);
    if (!paragraph) return null;
    uri = `hoard://links/document/article-${link.id}`;
    locator = paragraph.id;
    text = paragraph.text;
    revision = article.version;
  }
  const exact = excerpt?.trim() || text;
  if (!text.includes(exact)) throw Object.assign(new Error("El pasaje ya no coincide con el texto guardado."), { status: 409 });
  db().prepare(
    "INSERT OR IGNORE INTO reading_passages (id, link_id, uri, locator, revision, excerpt) VALUES (?, ?, ?, ?, ?, ?)",
  ).run(uid(), link.id, uri, locator, revision, exact);
  return readingPassages(link.id);
}

export function removeReadingPassage(linkId, id) {
  db().prepare("DELETE FROM reading_passages WHERE link_id = ? AND id = ?").run(linkId, id);
  return readingPassages(linkId);
}
