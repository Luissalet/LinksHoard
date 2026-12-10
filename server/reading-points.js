import { db, now } from "./db.js";
import { getLink } from "./links.js";
import { articleSource } from "./article-source.js";

function present(link, stored, article) {
  const title = link.title || link.url;
  const top = `#/link/${encodeURIComponent(link.id)}`;
  let paragraph = article.paragraphs.find((part) => part.id === stored.paragraph_id);
  if (!paragraph) {
    const matches = article.paragraphs.filter((part) => part.text === stored.paragraph_text);
    if (matches.length === 1) paragraph = matches[0];
  }
  if (!paragraph) return { id: link.id, title, status: "changed", path: `${top}?family=1` };
  const source = { uri: `hoard://links/document/article-${link.id}`, locator: paragraph.id, revision: article.version };
  return { id: link.id, title, status: "ready", source, number: paragraph.index, path: `${paragraph.reader_url}&family=1` };
}

export function readingPoint(link, article) {
  const stored = db().prepare("SELECT * FROM reading_points WHERE link_id = ?").get(link.id);
  return stored ? present(link, stored, article || articleSource(link)) : null;
}

export function setReadingPoint(link, paragraphId) {
  const article = articleSource(link);
  const paragraph = article.paragraphs.find((part) => part.id === paragraphId);
  if (!paragraph) return null;
  const stored = { paragraph_id: paragraph.id, paragraph_text: paragraph.text };
  db().prepare(`INSERT INTO reading_points (link_id, paragraph_id, paragraph_text, marked_at) VALUES (?, ?, ?, ?)
    ON CONFLICT(link_id) DO UPDATE SET paragraph_id = excluded.paragraph_id,
    paragraph_text = excluded.paragraph_text, marked_at = excluded.marked_at`)
    .run(link.id, stored.paragraph_id, stored.paragraph_text, now());
  return present(link, stored, article);
}

export function clearReadingPoint(linkId) {
  db().prepare("DELETE FROM reading_points WHERE link_id = ?").run(linkId);
  return { point: null };
}

export function latestReadingPoints() {
  const rows = db().prepare(`SELECT p.* FROM reading_points p JOIN links l ON l.id = p.link_id
    WHERE l.archived = 0 ORDER BY p.marked_at DESC, p.rowid DESC LIMIT 8`).all();
  return { items: rows.map((row) => {
    const link = getLink(row.link_id);
    return present(link, row, articleSource(link));
  }) };
}
