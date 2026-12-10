import * as family from "./hoard-link.js";

export async function fileReading(link) {
  const extracted = link.content_text.trim();
  if (!extracted) return { ok: false, reason: "no_text" };
  const origin = `hoard://links/link/${link.id}`;
  return fileTextDocument({ title: link.title || link.url, text: `${extracted}\n\n${link.url}\n${origin}`, origin });
}

export async function fileTextDocument({ title, text, origin }) {
  const answer = await family.call("kafka", "doc_add_text", { title, text });
  const result = answer.result;
  const document = result?.documents?.[0];
  const id = document?.id || result?.duplicate_of;
  if (!answer.ok || !id) return { ok: false, reason: "document_unavailable", error: answer.error || result?.error };
  return { ok: true, created: Boolean(result.created), uri: `hoard://kafka/document/${encodeURIComponent(id)}`, origin };
}
