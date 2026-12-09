// knowledge.backend = mopple: search_links answered by Mopple's Hoard (the family's central memory) and hydrated from the local database.
//
// Mopple is asked for the Links items it imported (kinds link, digest and document, origin app `links`); every hit maps to the link it
// belongs to (mopple-shadow.js resolve), ids that no longer exist locally drop out, and the rest is read from the local database. The
// answer has exactly the local shape ({ total, items, fts_enabled, offset, next_offset }, the same item fields).
//
// `knowledge.match` says how Mopple is asked:
// - `strict` (default) behaves like the local search. Mopple is asked with match "all" (every content word in the item or in one fragment;
//   meaning and graph links only reorder, they never add a hit) and order "recent", PAGE_MAX hits per call (offset) until the whole list is
//   read (at most HITS_MAX hits, else the local answer is served). Fragments the local search never reads (digest layers, sound labels,
//   on-screen text, folds, translations: DERIVED_LOCATORS) are left out by Mopple itself (`locator_prefix_not`), so a link found only
//   through them is not listed and fewer hits are read; the link items and the article and transcript fragments stay. The candidate links are then checked against the local index with the local
//   rules (the exact phrase in the link's own fields or in one transcript segment), which drops what Mopple indexes and the local search
//   does not (digest layers, on-screen text, sound labels, folds, translations) and the words that are not the phrase. They are ordered
//   by the local saved date, newest first, and the caller's offset and limit cut the page. Because the local answer is already computed,
//   the served answer is compared with it: when the totals or the page differ (Mopple has not imported a link yet, for instance) the
//   local answer is served and counted as a fallback (`count_mismatch`, `page_mismatch`). So in `strict` the answer is always the local one.
// - `semantic` is the earlier behaviour: Mopple's classic recall (OR of the words, meaning, graph links), Mopple's order, as many hits as
//   offset + limit (at most 100); `total` counts the links found in that window and may hold links the local search does not find.
//
// The local answer (already computed) is served instead, and counted as a fallback, when Mopple fails, takes longer than TIMEOUT_MS or
// finds nothing where the local search finds something. Queries Mopple cannot answer the same way stay local and are counted as
// `local_only`: a URL (the local search looks for it as a literal phrase), text without a letter or digit (Mopple has no terms to look
// for) and text with a double quote (a phrase search, which Mopple does not have). Nothing here writes and nothing is logged: the counters
// below hold numbers only.
import { z } from "zod";
import * as links from "./links.js";
import { getSetting, setSetting } from "./db.js";
import { getBackend, setBackend, BACKENDS, hitsOf, laneOf, recallFor, resolve, summary as shadowSummary } from "./mopple-shadow.js";

export { setBackend };

export const TIMEOUT_MS = 2500; // longer than this (all pages together) and the local answer is served
export const WINDOW_MAX = 100; // Mopple's own maximum per classic recall (semantic)
export const PAGE_MAX = 500; // Mopple's maximum per paged recall (strict): one call for most searches
// Locator prefixes of the fragments Mopple's importer derives from a link (layer:, sound a<n>, on-screen text v<n>, fold:, translation:);
// article paragraphs (p-...) and the transcript (s<n>, transcript) are the source's own text and stay.
export const DERIVED_LOCATORS = Object.freeze(["layer:", "a", "v", "fold:", "translation:"]);
export const HITS_MAX = 1000; // strict: more hits than this and the local answer is served (`wide`)
export const MATCH_SETTING = "knowledge.match";
export const MATCH_MODES = ["strict", "semantic"];
/** Whether Mopple can answer this query the way the local search would (see the file header): the `text` lane of mopple-shadow.js. */
export const eligible = (q) => laneOf(q) === "text";

/** The configured match mode; anything unknown reads as `strict`. */
export function getMatchMode() {
  const value = getSetting(MATCH_SETTING, "strict");
  return MATCH_MODES.includes(value) ? value : "strict";
}

const knowledgeSchema = z.object({ backend: z.enum(BACKENDS).optional(), match: z.enum(MATCH_MODES).optional() }).strict()
  .refine((value) => value.backend !== undefined || value.match !== undefined, { message: "backend or match is required" });

/** POST /api/settings { knowledge: { backend?, match? } }: validated as a whole before anything is stored (a zod error answers 400). */
export function setKnowledge(input) {
  const { backend, match } = knowledgeSchema.parse(input ?? {});
  if (backend !== undefined) setBackend({ backend });
  if (match !== undefined) setSetting(MATCH_SETTING, match);
}

const round1 = (n) => Math.round(n * 10) / 10;
const LATE = Symbol("late");
const wide = Symbol("wide");

export class MoppleRead {
  constructor({ recall = null, timeoutMs = TIMEOUT_MS, hydrate = links.linksByIds, confirm = links.matchingIds, hitsMax = HITS_MAX } = {}) {
    this.recall = recall; // null: the shadow's client (and a test's fake), read at each call
    this.timeoutMs = timeoutMs;
    this.hydrate = hydrate;
    this.confirm = confirm;
    this.hitsMax = hitsMax;
    this.stats = { served_by_mopple: 0, fallbacks: 0, last_fallback_reason: "", fallback_reasons: {}, local_only: 0, last_mopple_ms: null,
      last_mopple_calls: 0, recallSum: 0, recallN: 0 };
  }

  /** Mopple's answer in the local shape, or `local` (already computed) when Mopple cannot answer. Never throws.
   * `shape` turns a local row into an answer item, exactly as the local search does; `offset` is the caller's (the local page starts there). */
  async search({ q, limit, offset = 0, local, shape, match = "strict" }) {
    if (!eligible(q)) { this.stats.local_only++; return local; }
    try {
      const text = String(q).trim();
      return match === "semantic" ? await this.serveSemantic(text, limit, offset, local, shape) : await this.serveStrict(text, limit, offset, local, shape);
    } catch (e) {
      return this.fallback(local, `error: ${e?.name || "Error"}`);
    }
  }

  /** Run `work` (which calls Mopple) under the time limit: its value, LATE, or a thrown error. */
  async timed(work) {
    const started = performance.now();
    let timer;
    const late = new Promise((resolve) => { timer = setTimeout(() => resolve(LATE), this.timeoutMs); });
    try {
      const call = Promise.resolve().then(work);
      const out = await Promise.race([call, late]);
      if (out === LATE) call.catch(() => {});
      else this.stats.last_mopple_ms = round1(performance.now() - started);
      return out;
    } finally { clearTimeout(timer); }
  }

  /** One recall; a failed envelope becomes a thrown { reason }. */
  async recallOnce(q, limit, extra) {
    const envelope = await (this.recall || recallFor())(q, limit, this.timeoutMs, extra);
    if (!envelope || typeof envelope !== "object" || Array.isArray(envelope)) throw { reason: "error: bad_envelope" };
    if (!envelope.ok) throw { reason: `error: ${String(envelope.kind || envelope.error || "error").slice(0, 120)}` };
    return envelope;
  }

  /** strict: every page of match "all", order "recent", derived fragments left out; the hits, or `wide` past hitsMax. */
  async allHits(q) {
    const hits = [];
    let calls = 0;
    for (;;) {
      const envelope = await this.recallOnce(q, PAGE_MAX, { match: "all", order: "recent", offset: hits.length,
        locator_prefix_not: [...DERIVED_LOCATORS] });
      calls++;
      const page = hitsOf(envelope);
      hits.push(...page);
      const data = envelope.result && typeof envelope.result === "object" && !Array.isArray(envelope.result) ? envelope.result : {};
      if (Number.isInteger(data.total) && data.total > this.hitsMax) { this.stats.last_mopple_calls = calls; return wide; }
      if (hits.length > this.hitsMax) { this.stats.last_mopple_calls = calls; return wide; }
      if (!page.length || data.has_more !== true) { this.stats.last_mopple_calls = calls; return hits; }
    }
  }

  async serveStrict(q, limit, offset, local, shape) {
    let hits;
    try {
      hits = await this.timed(() => this.allHits(q));
    } catch (e) {
      return this.fallback(local, e?.reason || `error: ${e?.name || "Error"}`);
    }
    if (hits === LATE) return this.fallback(local, "timeout");
    if (hits === wide) return this.fallback(local, "wide");
    const { ids } = resolve(hits.map((hit) => hit.uri));
    const found = ids.length ? this.confirm(q, ids) : new Set(); // the local rules: exact phrase in the link's fields or one segment
    const rows = ids.length ? this.hydrate(ids.filter((id) => found.has(id))) : [];
    rows.sort((a, b) => (a.saved_at < b.saved_at ? 1 : a.saved_at > b.saved_at ? -1 : 0)); // the local order: saved date, newest first
    if (!rows.length && local.total) return this.fallback(local, "empty");
    const items = rows.slice(offset, offset + limit).map(shape);
    const answer = { ...local, total: rows.length, items, next_offset: offset + items.length < rows.length ? offset + items.length : null };
    this.measure(local, new Set(rows.map((row) => row.id)));
    if (answer.total !== local.total) return this.fallback(local, "count_mismatch");
    const localPage = (local.items || []).map((item) => item.id);
    if (items.length !== localPage.length || items.some((item, i) => item.id !== localPage[i])) return this.fallback(local, "page_mismatch");
    this.stats.served_by_mopple++;
    return answer;
  }

  async serveSemantic(q, limit, offset, local, shape) {
    const window = Math.min(WINDOW_MAX, Math.max(1, Math.trunc(offset + limit) || 1));
    let envelope;
    try {
      envelope = await this.timed(() => this.recallOnce(q, window));
    } catch (e) {
      return this.fallback(local, e?.reason || `error: ${e?.name || "Error"}`);
    }
    if (envelope === LATE) return this.fallback(local, "timeout");
    this.stats.last_mopple_calls = 1;
    const { ids } = resolve(hitsOf(envelope).map((hit) => hit.uri));
    const byId = new Map(ids.length ? this.hydrate(ids).map((row) => [row.id, row]) : []);
    const rows = ids.filter((id) => byId.has(id)).map((id) => byId.get(id));
    if (!rows.length && local.total) return this.fallback(local, "empty");
    this.stats.served_by_mopple++;
    this.measure(local, new Set(byId.keys()));
    const items = rows.slice(offset, offset + limit).map(shape);
    return { ...local, total: rows.length, items, next_offset: offset + items.length < rows.length ? offset + items.length : null };
  }

  /** Share of the local page that Mopple's answer also holds. */
  measure(local, held) {
    const pageIds = (local.items || []).map((item) => item.id);
    if (!pageIds.length) return;
    this.stats.recallSum += pageIds.filter((id) => held.has(id)).length / pageIds.length;
    this.stats.recallN++;
  }

  fallback(local, reason) {
    const why = reason.slice(0, 160);
    this.stats.fallbacks++;
    this.stats.last_fallback_reason = why;
    const key = why.startsWith("error: ") ? "error" : why;
    this.stats.fallback_reasons[key] = (this.stats.fallback_reasons[key] || 0) + 1;
    return local;
  }

  summary() {
    const { recallSum, recallN, fallback_reasons: reasons, ...rest } = this.stats;
    return { ...rest, fallback_reasons: { ...reasons }, timeout_s: this.timeoutMs / 1000,
      mopple_local_recall: recallN ? Math.round((recallSum / recallN) * 10000) / 10000 : null };
  }
}

let reader = null;
let override = null;
const readerNow = () => (reader ||= new MoppleRead(override || {}));

/** Called by search_links with the local answer already computed: in `mopple` Mopple answers (or the local answer is the fallback); in `local`
 * and `shadow` this returns `local` untouched without doing anything else. Never throws. */
export async function answerSearch({ q, limit, offset = 0, local, shape }) {
  try {
    if (getBackend() !== "mopple") return local;
    return await readerNow().search({ q, limit, offset, local, shape, match: getMatchMode() });
  } catch { return local; }
}

/** The whole `knowledge` block of the status: the shadow's comparison numbers plus what the reader served. In `mopple` mode
 * `mean_local_recall` is the share of the local page that Mopple's answers held (no shadow comparison runs then). */
export function summary() {
  const base = shadowSummary();
  const read = reader ? reader.summary() : new MoppleRead(override || {}).summary();
  const { mopple_local_recall: servedRecall, ...counters } = read;
  return { ...base, match: getMatchMode(), ...counters, mean_local_recall: base.backend === "mopple" ? servedRecall : base.mean_local_recall };
}

/** Tests: options of the next reader (recall, timeoutMs, hydrate, confirm, hitsMax), or null; forgets the current one and its counters. */
export function configureForTests(options = null) {
  override = options;
  reader = null;
}
export const currentReader = () => reader;
