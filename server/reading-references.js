import { z } from "zod";
import { db, uid } from "./db.js";
import { describe, parse } from "./hoard-commons/fam-open.js";
import { knowRecall } from "./hoard-commons/fam-services.js";

export const referenceInput = z.object({
  uri: z.string(),
  locator: z.string().optional(),
  title: z.string().trim().optional(),
});

export async function findFamilyReferences(input) {
  const q = String(input ?? "").trim();
  if (!q) return { available: true, items: [] };
  const direct = parse(q);
  if (direct) {
    const card = await describe(q);
    return { available: true, items: [{ uri: direct.uri, locator: direct.locator,
      title: card.title || direct.uri, app: direct.app }] };
  }
  const answer = await knowRecall(q, { scope: { sphere: "personal" }, match: "all",
    granularity: "passage", perDocument: 1, limit: 10, timeoutS: 4 });
  if (!answer.ok) return { available: false, items: [] };
  const items = (answer.result?.hits || []).flatMap((hit) => {
    const ref = parse(hit.uri);
    if (!ref) return [];
    return [{ uri: ref.uri, locator: hit.locator || ref.locator, title: hit.title || ref.uri,
      app: ref.app, snippet: hit.snippet || "" }];
  });
  return { available: true, items };
}

export function readingReferences(linkId) {
  return { items: db().prepare("SELECT id, uri, locator, title FROM reading_references WHERE link_id = ? ORDER BY rowid").all(linkId) };
}

export function linkReadingReference(linkId, input) {
  const { uri, locator, title } = referenceInput.parse(input);
  const ref = parse(uri);
  if (!ref) throw Object.assign(new Error("Indica una dirección de familia."), { status: 400 });
  db().prepare(`INSERT INTO reading_references (id, link_id, uri, locator, title) VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(link_id, uri, locator) DO UPDATE SET title = excluded.title`)
    .run(uid(), linkId, ref.uri, locator || ref.locator || "", title || ref.uri);
  return readingReferences(linkId);
}

export function unlinkReadingReference(linkId, id) {
  db().prepare("DELETE FROM reading_references WHERE link_id = ? AND id = ?").run(linkId, id);
  return readingReferences(linkId);
}
