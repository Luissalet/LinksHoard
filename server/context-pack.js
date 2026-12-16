// A context pack: several saved readings as one text an assistant can start from. It holds what the person asked for (the
// instructions of the collection), and for each reading its title, its address and the part worth carrying: the highlights,
// cited passages and notes already chosen, the paragraphs that answer a question, or the opening. Everything is literal text of
// the library; what does not fit in the budget is said, with the address where the rest is read.
import { z } from "zod";
import { getLink } from "./links.js";
import { getCollection } from "./reading-collections.js";
import { listHighlights } from "./highlights.js";
import { readingPassages } from "./reading-passages.js";
import { articleSource } from "./article-source.js";
import { digestView } from "./videodigest.js";
import { textTokens } from "./digest-core.js";

export const contextPackInput = z.object({
  collection: z.string().optional().describe("Collection id; its instructions open the pack"),
  ids: z.array(z.string()).max(60).optional().describe("Or the ids of the links to put together, in order"),
  detail: z.enum(["auto", "passages", "opening", "full"]).default("auto")
    .describe("auto: what was highlighted or cited, then the text; passages: only what was chosen; opening: first paragraphs; full: as much text as fits"),
  question: z.string().trim().max(500).default("").describe("Carry the paragraphs that talk about this first"),
  budget_tokens: z.coerce.number().int().min(300).max(120000).default(8000),
});

const OPENING_TOKENS = 350;
const CHARS = 3.5; // the ratio of textTokens
const plain = (text) => String(text).normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const quote = (text) => text.split(/\r?\n/).map((line) => `> ${line}`).join("\n");

/** The words of a question that can point at a paragraph. */
function wordsOf(question) {
  return [...new Set(plain(question).match(/[\p{L}\p{N}]{4,}/gu) || [])];
}

/** The text of a reading, in paragraphs: the saved article, or for a video or a post of photos without one, the card of its digest. */
function bodyOf(link) {
  const paragraphs = articleSource(link).paragraphs.map((p) => p.text);
  if (paragraphs.length) return { kind: "article", paragraphs };
  const digest = digestView(link.id, { level: "brief" });
  if (digest?.text) return { kind: "digest", paragraphs: digest.text.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean) };
  return { kind: "none", paragraphs: link.excerpt || link.description ? [link.excerpt || link.description] : [] };
}

/** What the person already chose of a reading: highlights and cited passages (once each), and the note of the link. */
function chosenOf(link) {
  const seen = new Set();
  const out = [];
  for (const { text, note } of listHighlights(link.id)) {
    if (seen.has(text)) continue;
    seen.add(text);
    out.push(note ? `${quote(text)}\n\n${note}` : quote(text));
  }
  for (const { excerpt } of readingPassages(link.id).items) {
    if (seen.has(excerpt)) continue;
    seen.add(excerpt);
    out.push(quote(excerpt));
  }
  if (link.notes) out.push(link.notes);
  return out;
}

/** The pieces of a reading in the order they are given up last: the chosen ones first, then the paragraphs by how much they match. */
function piecesOf(link, { detail, words }) {
  const chosen = detail === "opening" || detail === "full" ? [] : chosenOf(link).map((text, i) => ({ text, chosen: true, order: i }));
  const { kind, paragraphs } = bodyOf(link);
  let body = [];
  if (detail !== "passages" || !chosen.length) {
    const scored = paragraphs.map((text, i) => {
      const folded = words.length ? plain(text) : "";
      return { text, order: i, score: words.reduce((n, w) => n + (folded.includes(w) ? 1 : 0), 0) };
    });
    const matching = scored.filter((p) => p.score > 0).sort((a, b) => b.score - a.score || a.order - b.order);
    if (matching.length) body = matching;
    else if (detail === "full" || (detail === "auto" && !chosen.length)) body = scored;
    else body = opening(scored);
  }
  return { kind, chosen, body, matched: body.some((p) => p.score > 0), total: paragraphs.reduce((n, t) => n + textTokens(t), 0) };
}

function opening(paragraphs) {
  const out = [];
  let used = 0;
  for (const p of paragraphs) {
    if (used >= OPENING_TOKENS) break;
    out.push(p);
    used += textTokens(p.text);
  }
  return out;
}

/** Each reading gets what it needs or an equal share of what is left, so a long one never pushes the others out. */
function shares(needs, budget) {
  const out = new Array(needs.length).fill(0);
  let left = budget;
  let waiting = needs.map((need, i) => ({ need, i })).sort((a, b) => a.need - b.need);
  while (waiting.length) {
    const share = Math.floor(left / waiting.length);
    const { need, i } = waiting.shift();
    out[i] = Math.min(need, share);
    left -= out[i];
  }
  return out;
}

function take(pieces, limit) {
  const kept = [];
  let used = 0;
  let cut = false;
  for (const piece of pieces) {
    const cost = textTokens(piece.text);
    if (used + cost <= limit) { kept.push(piece); used += cost; continue; }
    cut = true;
    const room = Math.floor((limit - used) * CHARS);
    if (!kept.length && room > 80) { // one paragraph longer than its share: its beginning is better than nothing
      const at = piece.text.lastIndexOf(" ", room);
      kept.push({ ...piece, text: `${piece.text.slice(0, at > 0 ? at : room)} […]` });
      used = limit;
    }
    if (used >= limit * 0.95) break;
  }
  return { kept, cut, used };
}

export function contextPack(input = {}) {
  const { collection: collectionId, ids, detail, question, budget_tokens: budget } = contextPackInput.parse(input);
  const collection = collectionId ? getCollection(collectionId) : null;
  if (collectionId && !collection) return null;
  const wanted = collection ? collection.items.map((i) => i.id) : [...new Set(ids || [])];
  const missing = [];
  const links = wanted.map((id) => getLink(id) || (missing.push(id), null)).filter(Boolean);
  const words = wordsOf(question);
  const readings = links.map((link) => ({ link, ...piecesOf(link, { detail, words }) }));
  const head = [collection ? `# ${collection.name}` : "", collection?.description, collection?.prompt,
    question ? `**${question}**` : ""].filter(Boolean).join("\n\n");
  const titles = readings.map(({ link }, i) => [`## ${i + 1}. ${(link.title || link.url).replace(/\s+/g, " ").trim()}`,
    [link.url, link.byline, `hoard://links/link/${link.id}`].filter(Boolean).join(" · ")].join("\n\n"));
  const fixed = textTokens(head) + titles.reduce((n, t) => n + textTokens(t) + 25, 0);
  const given = shares(readings.map((r) => [...r.chosen, ...r.body].reduce((n, p) => n + textTokens(p.text), 0)), Math.max(0, budget - fixed));
  const items = [];
  const sections = readings.map((r, i) => {
    const { kept, cut } = take([...r.chosen, ...r.body], given[i]);
    const chosen = kept.filter((p) => p.chosen);
    const body = kept.filter((p) => !p.chosen).sort((a, b) => a.order - b.order);
    const bodyTokens = body.reduce((n, p) => n + textTokens(p.text), 0);
    const rest = bodyTokens < r.total && (cut || r.body.length > 0 || !chosen.length) ? r.total - bodyTokens : 0;
    items.push({
      id: r.link.id, title: r.link.title || r.link.url, uri: `hoard://links/link/${r.link.id}`, url: r.link.url,
      source: r.kind, chosen: chosen.length, paragraphs: body.length, matched: r.matched, cut,
      tokens: textTokens(kept.map((p) => p.text).join("\n\n")), total_tokens: r.total,
    });
    return [titles[i], ...chosen.map((p) => p.text), ...body.map((p) => p.text),
      !kept.length ? "_Sin texto guardado: abre la dirección para leerlo._" : "",
      rest > 60 && kept.length ? `_[…] Quedan unos ${rest} tokens de esta lectura en hoard://links/link/${r.link.id}_` : ""].filter(Boolean).join("\n\n");
  });
  const text = [head, ...sections].filter(Boolean).join("\n\n");
  return {
    ...(collection ? { collection: { id: collection.id, name: collection.name, uri: collection.uri } } : {}),
    text, tokens: textTokens(text), budget_tokens: budget, items, ...(missing.length ? { missing } : {}),
  };
}
