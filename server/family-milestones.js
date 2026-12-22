// What was read between two dates, for the Hub's yearbook (hoard-commons/milestones.js): the pages marked as read, with the
// passage the person underlined, and the rhythm of each reading collection.
import { db } from "./db.js";
import { byMonth, installMilestones, milestone, thread } from "./hoard-commons/milestones.js";

export function readingMilestones(q) {
  const pages = db().prepare(`SELECT l.id, l.title, l.read_at, l.favorite, l.word_count, l.notes,
      (SELECT h.text FROM highlights h WHERE h.link_id = l.id ORDER BY (h.note <> '') DESC, h.created_at LIMIT 1) AS passage
      FROM links l WHERE l.read_at IS NOT NULL AND l.title <> '' AND l.read_at >= ? AND l.read_at < ? ORDER BY l.read_at`).all(q.startIso, q.endIso);
  const out = pages.map((p) => {
    const minutes = Math.round(p.word_count / 230), passage = p.passage?.replace(/\s+/g, " ").trim();
    return milestone("read", "link", p.id, p.title, { at: p.read_at, rank: passage || p.favorite ? 3 : 2, quote: passage && passage.length <= 280 ? passage : null,
      note: minutes >= 25 ? [`${minutes} minutos de lectura`, `${minutes} minutes of reading`] : null });
  });
  for (const c of db().prepare("SELECT id, name FROM reading_collections").all()) {
    const dates = db().prepare(`SELECT l.read_at FROM reading_collection_entries e JOIN links l ON l.id = e.link_id WHERE e.collection_id = ? AND l.read_at IS NOT NULL ORDER BY l.read_at`).all(c.id).map((r) => r.read_at);
    const left = db().prepare("SELECT count(*) AS n FROM reading_collection_entries e JOIN links l ON l.id = e.link_id WHERE e.collection_id = ? AND l.read_at IS NULL").get(c.id).n;
    if (dates.length >= 3) out.push(thread("collection", c.id, c.name, { unit: "links", months: byMonth(dates), started: dates[0], last: dates.at(-1), ended: left ? null : dates.at(-1), state: left ? "open" : "finished", total: dates.length,
      where: left ? [`${left} sin leer`, `${left} unread`] : null }));
  }
  return out;
}

export const installFamilyMilestones = (app) => installMilestones(app, { app: "links", milestones: readingMilestones });
