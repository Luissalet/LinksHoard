import { createHash } from "node:crypto";
import { db } from "./db.js";
import { getCollection } from "./reading-collections.js";
import { fileTextDocument } from "./reading-document.js";

function dossier(collection) {
  const entries = collection.items.map((item, index) => [
    `## ${index + 1}. ${item.title || item.url}`, item.excerpt,
    `hoard://links/link/${item.id}`, item.url,
  ].filter(Boolean).join("\n\n"));
  const text = [`# ${collection.name}`, collection.description, collection.uri, ...entries].filter(Boolean).join("\n\n");
  return { text, revision: createHash("sha256").update(text).digest("hex") };
}

export async function fileCollection(id) {
  const collection = getCollection(id);
  if (!collection) return null;
  const { text, revision } = dossier(collection);
  if (collection.document_uri && collection.document_revision === revision) {
    return { ok: true, created: false, uri: collection.document_uri, origin: collection.uri };
  }
  const answer = await fileTextDocument({ title: collection.name, text, origin: collection.uri });
  if (answer.ok) {
    const current = getCollection(id);
    if (current && dossier(current).revision === revision) {
      db().prepare("UPDATE reading_collections SET document_uri = ?, document_revision = ? WHERE id = ?")
        .run(answer.uri, revision, id);
    }
  }
  return answer;
}
