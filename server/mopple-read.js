// knowledge.backend = mopple: search_links answered by Mopple's Hoard (the family's central memory) and hydrated from the local database.
//
// Mopple ranks, the local rows answer. Mopple is asked for the Links items it imported (kinds link, digest and document, origin app `links`);
// every hit maps to the link it belongs to (mopple-shadow.js resolve), ids that no longer exist locally drop out, and the rest is read from
// the local database with the same filters as the local search (search_links searches every state, so none). The answer has exactly the
// local shape ({ total, items, fts_enabled }, the same item fields) in Mopple's order; `total` counts the links found in Mopple's window
// (as many hits as the caller's limit, at most 100; a link's digest and documents collapse into the link).
//
// The local answer (already computed) is served instead, and counted as a fallback, when Mopple fails, takes longer than TIMEOUT_MS or
// finds nothing where the local search finds something. Queries Mopple cannot answer the same way stay local and are counted as
// `local_only`: a URL (the local search looks for it as a literal phrase) and text without a letter or digit (Mopple has no terms to look
// for). Nothing here writes and nothing is logged: the counters below hold numbers only.
import * as links from "./links.js";
import { getBackend, hitsOf, recallFor, resolve, summary as shadowSummary } from "./mopple-shadow.js";

export { setBackend } from "./mopple-shadow.js";

export const TIMEOUT_MS = 2500; // longer than this and the local answer is served
export const WINDOW_MAX = 100; // Mopple's own maximum per recall
const URL_LIKE = /^(?:[a-z][a-z0-9+.-]*:\/\/|www\.)\S*$/i;
const WORD = /[\p{L}\p{N}]/u;

/** Whether Mopple can answer this query the way the local search would (see the file header). */
export function eligible(q) {
  const text = String(q ?? "").trim();
  return !!text && WORD.test(text) && !URL_LIKE.test(text);
}

const round1 = (n) => Math.round(n * 10) / 10;
const LATE = Symbol("late");

export class MoppleRead {
  constructor({ recall = null, timeoutMs = TIMEOUT_MS, hydrate = links.linksByIds } = {}) {
    this.recall = recall; // null: the shadow's client (and a test's fake), read at each call
    this.timeoutMs = timeoutMs;
    this.hydrate = hydrate;
    this.stats = { served_by_mopple: 0, fallbacks: 0, last_fallback_reason: "", local_only: 0, last_mopple_ms: null, recallSum: 0, recallN: 0 };
  }

  /** Mopple's answer in the local shape, or `local` (already computed) when Mopple cannot answer. Never throws.
   * `shape` turns a local row into an answer item, exactly as the local search does. */
  async search({ q, limit, local, shape }) {
    if (!eligible(q)) { this.stats.local_only++; return local; }
    try {
      return await this.serve(String(q).trim(), limit, local, shape);
    } catch (e) {
      return this.fallback(local, `error: ${e?.name || "Error"}`);
    }
  }

  async serve(q, limit, local, shape) {
    const window = Math.min(WINDOW_MAX, Math.max(1, Math.trunc(limit) || 1));
    const started = performance.now();
    let timer;
    const late = new Promise((resolve) => { timer = setTimeout(() => resolve(LATE), this.timeoutMs); });
    let envelope;
    try {
      const call = Promise.resolve().then(() => (this.recall || recallFor())(q, window, this.timeoutMs));
      envelope = await Promise.race([call, late]);
      if (envelope === LATE) { call.catch(() => {}); return this.fallback(local, "timeout"); }
    } catch (e) {
      return this.fallback(local, `error: ${e?.name || "Error"}`);
    } finally { clearTimeout(timer); }
    this.stats.last_mopple_ms = round1(performance.now() - started);
    if (!envelope || typeof envelope !== "object" || Array.isArray(envelope)) return this.fallback(local, "error: bad_envelope");
    if (!envelope.ok) return this.fallback(local, `error: ${String(envelope.kind || envelope.error || "error").slice(0, 120)}`);
    const { ids } = resolve(hitsOf(envelope).map((hit) => hit.uri));
    const byId = new Map(ids.length ? this.hydrate(ids).map((row) => [row.id, row]) : []);
    const rows = ids.filter((id) => byId.has(id)).map((id) => byId.get(id));
    if (!rows.length && local.total) return this.fallback(local, "empty");
    this.stats.served_by_mopple++;
    const pageIds = (local.items || []).map((item) => item.id);
    if (pageIds.length) { // share of the local page that Mopple's answer also holds
      this.stats.recallSum += pageIds.filter((id) => byId.has(id)).length / pageIds.length;
      this.stats.recallN++;
    }
    return { total: rows.length, items: rows.slice(0, limit).map(shape), fts_enabled: local.fts_enabled };
  }

  fallback(local, reason) {
    this.stats.fallbacks++;
    this.stats.last_fallback_reason = reason.slice(0, 160);
    return local;
  }

  summary() {
    const { recallSum, recallN, ...rest } = this.stats;
    return { ...rest, timeout_s: this.timeoutMs / 1000, mopple_local_recall: recallN ? Math.round((recallSum / recallN) * 10000) / 10000 : null };
  }
}

let reader = null;
let override = null;
const readerNow = () => (reader ||= new MoppleRead(override || {}));

/** Called by search_links with the local answer already computed: in `mopple` Mopple answers (or the local answer is the fallback); in `local`
 * and `shadow` this returns `local` untouched without doing anything else. Never throws. */
export async function answerSearch({ q, limit, local, shape }) {
  try {
    if (getBackend() !== "mopple") return local;
    return await readerNow().search({ q, limit, local, shape });
  } catch { return local; }
}

/** The whole `knowledge` block of the status: the shadow's comparison numbers plus what the reader served. In `mopple` mode
 * `mean_local_recall` is the share of the local page that Mopple's served answers held (no shadow comparison runs then). */
export function summary() {
  const base = shadowSummary();
  const read = reader ? reader.summary() : new MoppleRead(override || {}).summary();
  const { mopple_local_recall: servedRecall, ...counters } = read;
  return { ...base, ...counters, mean_local_recall: base.backend === "mopple" ? servedRecall : base.mean_local_recall };
}

/** Tests: options of the next reader (recall, timeoutMs, hydrate), or null; forgets the current one and its counters. */
export function configureForTests(options = null) {
  override = options;
  reader = null;
}
export const currentReader = () => reader;