import { getLink } from "./links.js";
import { listHighlights } from "./highlights.js";
import { knowRemember } from "./hoard-commons/fam-services.js";

const scope = { sphere: "personal" };
const body = (...parts) => parts.filter((part) => part?.trim()).join("\n\n");

export async function publishReading(id) {
  const link = getLink(id);
  const title = link.title || link.url;
  const uri = `hoard://links/link/${id}`;
  const order = { link_id: id, saved_at: link.saved_at };
  const source = { uri, table: "links", url: link.url, url_original: link.url_original,
    capture: link.source, saved_at: link.saved_at, fetched_at: link.fetched_at };
  const items = [{
    uri, title, source, scope, kind: "link", valid_from: link.saved_at,
    text: body(link.description, link.content_text, link.notes, link.tags.join(", ")),
    meta: { ...order, site: link.site, excerpt: link.excerpt, byline: link.byline, lang: link.lang,
      word_count: link.word_count, kind: link.kind, tags: link.tags },
  }, ...listHighlights(id).map((highlight) => {
    const address = `hoard://links/highlight/${highlight.id}`;
    return {
      uri: address, title: `${title} · Highlight`, kind: "highlight", scope, valid_from: highlight.created_at,
      text: body(highlight.text, highlight.note), meta: order,
      source: { ...source, uri: address, link_uri: uri, table: "highlights", created_at: highlight.created_at },
    };
  })];
  const published = [];
  for (const item of items) {
    const answer = await knowRemember(item, { timeoutS: 4 });
    if (!answer.ok) return { ok: false, published, pending: item.uri, queued: Boolean(answer.queued),
      remaining: items.length - published.length - 1, error: answer.error || answer.kind };
    published.push(item.uri);
  }
  return { ok: true, published };
}
