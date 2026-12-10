import { z } from "zod";
import { db, transaction } from "./db.js";
import { getLink } from "./links.js";
import { readingPoint } from "./reading-points.js";

export const readingQueueInput = z.object({
  action: z.enum(["list", "add", "remove", "up", "down"]).default("list"),
  id: z.string().optional(),
});

export function queuedReading(id) {
  return Boolean(db().prepare("SELECT 1 FROM reading_queue WHERE link_id = ?").get(id));
}

export function readingQueue() {
  const rows = db().prepare(`SELECT l.id, l.title, l.url, p.link_id AS marked
    FROM reading_queue q JOIN links l ON l.id = q.link_id
    LEFT JOIN reading_points p ON p.link_id = l.id ORDER BY q.position`).all();
  return { items: rows.map(({ id, title, url, marked }) => ({
    id, title: title || url,
    path: (marked && readingPoint(getLink(id))?.path) || `#/link/${encodeURIComponent(id)}`,
  })) };
}

export function changeReadingQueue(input) {
  const { action, id } = readingQueueInput.parse(input);
  if (action === "list") return readingQueue();
  if (!id || !getLink(id)) return null;
  transaction(() => {
    const conn = db();
    if (action === "add") {
      conn.prepare(`INSERT OR IGNORE INTO reading_queue (link_id, position)
        SELECT ?, coalesce(max(position), 0) + 1 FROM reading_queue`).run(id);
    } else if (action === "remove") {
      conn.prepare("DELETE FROM reading_queue WHERE link_id = ?").run(id);
    } else {
      const rows = conn.prepare("SELECT link_id, position FROM reading_queue ORDER BY position").all();
      const index = rows.findIndex((row) => row.link_id === id);
      const other = rows[index + (action === "up" ? -1 : 1)];
      if (index >= 0 && other) {
        const update = conn.prepare("UPDATE reading_queue SET position = ? WHERE link_id = ?");
        update.run(other.position, id);
        update.run(rows[index].position, other.link_id);
      }
    }
  });
  return readingQueue();
}
