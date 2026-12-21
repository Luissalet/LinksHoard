import { z } from "zod";
import { db, transaction, uid } from "./db.js";

export const collectionInput = z.object({
  name: z.string().trim().min(1), description: z.string().trim().optional(),
  prompt: z.string().trim().max(8000).optional().describe("What an assistant should do with these readings; it opens the context pack"),
  links: z.array(z.string()).max(200).optional().describe("On create: ids of the readings it starts with, in order"),
});
export const collectionEntryInput = z.object({ id: z.string(), action: z.enum(["add", "remove", "up", "down", "move"]),
  after: z.string().nullable().optional().describe("With move: the reading it goes behind; null puts it first") });

function present(row) {
  return { ...row, uri: `hoard://links/collection/${row.id}`, path: `#/colecciones/${encodeURIComponent(row.id)}` };
}

export function collections() {
  const rows = db().prepare(`SELECT c.*, count(e.link_id) AS count FROM reading_collections c
    LEFT JOIN reading_collection_entries e ON e.collection_id = c.id GROUP BY c.id ORDER BY c.rowid DESC`).all();
  return { items: rows.map(present) };
}

function get(id) {
  return db().prepare("SELECT * FROM reading_collections WHERE id = ?").get(id);
}

export function getCollection(id) {
  const row = get(id);
  if (!row) return null;
  const items = db().prepare(`SELECT l.id, l.title, l.url, l.site, l.excerpt FROM reading_collection_entries e
    JOIN links l ON l.id = e.link_id WHERE e.collection_id = ? ORDER BY e.position`).all(id);
  return { ...present(row), items };
}

export function createCollection(input) {
  const { name, description = "", prompt = "", links = [] } = collectionInput.parse(input);
  const id = uid();
  db().prepare("INSERT INTO reading_collections (id, name, description, prompt) VALUES (?, ?, ?, ?)").run(id, name, description, prompt);
  for (const link of links) changeCollection(id, { id: link, action: "add" });
  return getCollection(id);
}

/** A collection under an id already given: a proposed one that is kept, or one brought back. */
export function restoreCollection(id, { name, description = "", prompt = "", entries = [] }) {
  const data = collectionInput.parse({ name, description, prompt });
  transaction(() => {
    db().prepare("INSERT OR IGNORE INTO reading_collections (id, name, description, prompt) VALUES (?, ?, ?, ?)").run(id, data.name, data.description, data.prompt);
    for (const entry of entries) changeCollection(id, { id: entry.id, action: "add" });
  });
  return getCollection(id);
}

/** Move an entry right behind another (null: to the front), in one step. */
export function placeEntry(collectionId, linkId, after = null) {
  transaction(() => {
    const ids = db().prepare("SELECT link_id FROM reading_collection_entries WHERE collection_id = ? ORDER BY position").all(collectionId).map((row) => row.link_id);
    if (!ids.includes(linkId)) return;
    const rest = ids.filter((id) => id !== linkId);
    const at = after === null || after === undefined ? 0 : rest.includes(String(after)) ? rest.indexOf(String(after)) + 1 : rest.length;
    rest.splice(at, 0, linkId);
    const update = db().prepare("UPDATE reading_collection_entries SET position = ? WHERE collection_id = ? AND link_id = ?");
    rest.forEach((id, index) => update.run(index + 1, collectionId, id));
  });
  return getCollection(collectionId);
}

export function editCollection(id, input) {
  const row = get(id);
  if (!row) return null;
  const { name = row.name, description = row.description, prompt = row.prompt } = collectionInput.partial().parse(input);
  db().prepare("UPDATE reading_collections SET name = ?, description = ?, prompt = ? WHERE id = ?").run(name, description, prompt, id);
  return getCollection(id);
}

export function deleteCollection(id) {
  const deleted = db().prepare("DELETE FROM reading_collections WHERE id = ?").run(id).changes > 0;
  return { deleted };
}

export function changeCollection(collectionId, input) {
  const { id, action, after = null } = collectionEntryInput.parse(input);
  const conn = db();
  if (!get(collectionId) || !conn.prepare("SELECT 1 FROM links WHERE id = ?").get(id)) return null;
  if (action === "move") return placeEntry(collectionId, id, after);
  transaction(() => {
    if (action === "add") {
      conn.prepare(`INSERT OR IGNORE INTO reading_collection_entries (collection_id, link_id, position)
        SELECT ?, ?, coalesce(max(position), 0) + 1 FROM reading_collection_entries WHERE collection_id = ?`)
        .run(collectionId, id, collectionId);
    } else if (action === "remove") {
      conn.prepare("DELETE FROM reading_collection_entries WHERE collection_id = ? AND link_id = ?").run(collectionId, id);
    } else {
      const rows = conn.prepare(`SELECT link_id, position FROM reading_collection_entries
        WHERE collection_id = ? ORDER BY position`).all(collectionId);
      const index = rows.findIndex((row) => row.link_id === id);
      const other = rows[index + (action === "up" ? -1 : 1)];
      if (index >= 0 && other) {
        const update = conn.prepare("UPDATE reading_collection_entries SET position = ? WHERE collection_id = ? AND link_id = ?");
        update.run(other.position, collectionId, id);
        update.run(rows[index].position, collectionId, other.link_id);
      }
    }
  });
  return getCollection(collectionId);
}
