// Shadow comparison of search_links against Mopple's Hoard (the family's central memory).
//
// `knowledge.backend` is `local` (default: nothing here runs: one setting read per search, no timer, no network, no file), `shadow` (the local
// answer is returned unchanged and the same question is asked to Mopple in a background worker, only to compare) or `mopple` (Mopple answers:
// see mopple-read.js; no comparison runs). The comparison log holds ids, counts and timings only, never titles, URLs or text.
// Every row names its `lane` (laneOf: `text`, `phrase`, `url`, `symbols`) and its `local_recall` (the share of the local first page the
// central answer also lists; null when the local page is empty or the call failed).
import fs from "node:fs";
import { createHash } from "node:crypto";
import path from "node:path";
import { z } from "zod";
import { getSetting, setSetting, dataDir } from "./db.js";
import { knowRecall } from "./hoard-commons/fam-services.js";

export const SETTING = "knowledge.backend";
export const BACKENDS = ["local", "shadow", "mopple"];
export const LOG_NAME = "mopple-shadow.jsonl";
export const QUEUE_SIZE = 16;
export const TIMEOUT_MS = 5000;
export const MAX_LINES = 2000;
export const FETCH_MAX = 50; // most hits asked of Mopple per comparison
const TRIM_SLACK = 200; // the log is rewritten to MAX_LINES once it grows this far past it
// How Mopple's importer names Links knowledge: hoard://links/link/<id>, hoard://links/digest/<id>, hoard://links/document/article-<id>
// and hoard://links/document/digest-<id>, all in the personal sphere. Highlights (hoard://links/highlight/<highlight id>) carry no link id
// and the local search does not look at them, so they are not asked for.
export const APP_PREFIX = "hoard://links/";
export const SCOPE = { sphere: "personal" };
export const KINDS = ["link", "digest", "document"];
const ITEM_URI = /^hoard:\/\/links\/(?:link|digest)\/([A-Za-z0-9_-]+)$/;
const DOCUMENT_URI = /^hoard:\/\/links\/document\/(?:article|digest)-([A-Za-z0-9_-]+)$/;
export const LANES = ["text", "phrase", "url", "symbols"];
const URL_LIKE = /^(?:[a-z][a-z0-9+.-]*:\/\/|www\.)\S*$/i;
const WORD = /[\p{L}\p{N}]/u;

/** The kind of search_links query: `symbols` (no letter or digit), `url` (a link, looked for as a literal phrase), `phrase` (holds a
 * double quote) or `text` (words; the only lane Mopple can answer the local way, see mopple-read.js). */
export function laneOf(q) {
  const text = String(q ?? "").trim();
  if (!text || !WORD.test(text)) return "symbols";
  if (URL_LIKE.test(text)) return "url";
  return text.includes('"') ? "phrase" : "text";
}

/** The local link id a Mopple URI stands for, or null when it is not one of the shapes above. */
export function linkIdOf(uri) {
  if (typeof uri !== "string") return null;
  return (ITEM_URI.exec(uri) || DOCUMENT_URI.exec(uri))?.[1] ?? null;
}

/** Link ids for Mopple hit URIs, in first-seen order without repeats, and the Links URIs that map to no link (capped at 50).
 * Another app's items are ignored. A link, its digest and both documents all count as the link they belong to. */
export function resolve(uris) {
  const ids = [];
  const unmapped = [];
  for (const uri of uris) {
    if (typeof uri !== "string" || !uri.startsWith(APP_PREFIX)) continue; // another app's knowledge
    const id = linkIdOf(uri);
    if (id === null) { if (unmapped.length < 50 && !unmapped.includes(uri)) unmapped.push(uri.slice(0, 200)); }
    else if (!ids.includes(id)) ids.push(id);
  }
  return { ids, unmapped };
}

/** What actually answers: `local`, `shadow` (local answers, Mopple compared) or `mopple`. Anything unknown reads as `local`. */
export const effective = (backend) => (BACKENDS.includes(backend) ? backend : "local");

/** First 12 hex chars of the SHA-256 of the stripped, lower-cased query (UTF-8) and its length in characters. The text itself is never stored. */
export function queryFingerprint(query) {
  const text = String(query);
  return { sha: createHash("sha256").update(text.trim().toLowerCase(), "utf8").digest("hex").slice(0, 12), len: text.length };
}

const backendSchema = z.object({ backend: z.enum(BACKENDS) }).strict();

/** The configured value; anything unknown reads as `local`. */
export function getBackend() {
  const value = getSetting(SETTING, "local");
  return BACKENDS.includes(value) ? value : "local";
}

/** Validate and store the flag; a value outside `local`, `shadow`, `mopple` throws a zod error (the API answers 400). */
export function setBackend(input) {
  const { backend } = backendSchema.parse(input);
  setSetting(SETTING, backend);
  return backend;
}

/** One call to Mopple's recall through the shared client (knowRecall), restricted to what Links imported. `extra` adds paged-recall
 * arguments: `match`, `order` and `offset` as the client's named options, anything else (`locator_prefix_not`, ...) through its
 * `options`. { ok, result } or { ok: false, kind, error }. */
async function defaultRecall(query, limit, timeoutMs, extra = undefined) {
  const { match, order, offset, ...options } = extra || {};
  return knowRecall(query, { scope: SCOPE, kinds: KINDS, limit, sourceApp: "links", match, order, offset,
    options: Object.keys(options).length ? options : undefined, timeoutS: timeoutMs / 1000 });
}

export function hitsOf(envelope) {
  const data = envelope?.result;
  const hits = Array.isArray(data) ? data : data?.hits;
  return Array.isArray(hits) ? hits.filter((h) => h && typeof h === "object") : [];
}

const withTimeout = (promise, ms) => new Promise((resolve, reject) => {
  const timer = setTimeout(() => reject(new Error("timeout")), ms);
  promise.then((v) => { clearTimeout(timer); resolve(v); }, (e) => { clearTimeout(timer); reject(e); });
});

export class Shadow {
  constructor(dir, { recall = defaultRecall, queueSize = QUEUE_SIZE, timeoutMs = TIMEOUT_MS, maxLines = MAX_LINES, clock = Date.now } = {}) {
    this.dir = dir;
    this.file = path.join(dir, LOG_NAME);
    this.recall = recall;
    this.queueSize = queueSize;
    this.timeoutMs = timeoutMs;
    this.maxLines = maxLines;
    this.clock = clock;
    this.pending = [];
    this.running = false;
    this.lines = null;
    this.stats = { comparisons: 0, overlapSum: 0, overlapN: 0, recallSum: 0, recallN: 0, errors: 0, dropped: 0, lastError: "", reachable: null };
  }

  /** Queue one comparison. Never blocks, never throws; false when the queue is full (counted as dropped). */
  submit(query, localIds, localMs, { filtered = false, limit = 10, lane = null } = {}) {
    try {
      if (this.pending.length >= this.queueSize) { this.stats.dropped++; return false; }
      this.pending.push({ query: String(query), local: localIds.map(String), localMs: Math.round(localMs * 10) / 10, filtered: !!filtered,
        k: Math.max(1, Math.trunc(limit) || 1), ts: this.clock(), lane: LANES.includes(lane) ? lane : laneOf(query) });
      if (!this.running) { this.running = true; setImmediate(() => this.pump()); }
      return true;
    } catch { return false; }
  }

  async pump() {
    try {
      while (this.pending.length) {
        const job = this.pending.shift();
        try { await this.compare(job); } catch (e) { this.fail(`${e?.name || "Error"}: ${e?.message || e}`); }
      }
    } finally { this.running = false; }
  }

  /** Wait until the queued comparisons are done (tests). */
  async drain(timeoutMs = 5000) {
    const end = Date.now() + timeoutMs;
    while ((this.running || this.pending.length) && Date.now() < end) await new Promise((r) => setTimeout(r, 5));
    return !this.running && !this.pending.length;
  }

  async compare(job) {
    const started = performance.now();
    let error = "";
    let envelope;
    try {
      envelope = await withTimeout(Promise.resolve().then(() => this.recall(job.query, Math.min(FETCH_MAX, job.k * 3), this.timeoutMs)), this.timeoutMs);
    } catch (e) {
      envelope = { ok: false, error: e?.message === "timeout" ? "timeout" : `${e?.name || "Error"}: ${e?.message || e}` };
    }
    const moppleMs = Math.round((performance.now() - started) * 10) / 10;
    let mopple = [];
    let unmapped = [];
    if (!envelope || typeof envelope !== "object") error = "bad_envelope";
    else if (!envelope.ok) error = String(envelope.kind || envelope.error || "error").slice(0, 120);
    else {
      const found = resolve(hitsOf(envelope).map((hit) => hit.uri));
      mopple = found.ids.slice(0, job.k);
      unmapped = found.unmapped;
    }
    let overlap = null;
    let localRecall = null;
    if (!error) {
      const both = job.local.filter((id) => mopple.includes(id)).length;
      const union = Math.max(job.local.length, mopple.length);
      overlap = union === 0 ? 1 : Math.round((both / union) * 10000) / 10000;
      if (job.local.length) localRecall = Math.round((both / job.local.length) * 10000) / 10000;
    }
    const fp = queryFingerprint(job.query);
    this.append({
      ts: Math.round(job.ts) / 1000, query_sha: fp.sha, query_len: fp.len, filtered: job.filtered, lane: job.lane, local_ids: job.local, mopple_ids: mopple,
      overlap_at_k: overlap, local_recall: localRecall, k: job.k,
      missing_in_mopple: error ? [] : job.local.filter((id) => !mopple.includes(id)), missing_in_local: mopple.filter((id) => !job.local.includes(id)),
      unmapped_mopple_uris: unmapped, local_ms: job.localMs, mopple_ms: moppleMs, error,
    });
    this.stats.comparisons++;
    this.stats.reachable = !error;
    if (error) { this.stats.errors++; this.stats.lastError = error; }
    else {
      this.stats.overlapSum += overlap;
      this.stats.overlapN++;
      // share of the local page Mopple also found (the overlap is capped by the longer list, this one is not)
      if (job.local.length) { this.stats.recallSum += job.local.filter((id) => mopple.includes(id)).length / job.local.length; this.stats.recallN++; }
    }
  }

  fail(message) {
    this.stats.errors++;
    this.stats.lastError = message.slice(0, 200);
  }

  append(row) {
    try {
      fs.mkdirSync(this.dir, { recursive: true });
      fs.appendFileSync(this.file, JSON.stringify(row) + "\n", "utf8");
      this.lines = (this.lines ?? fs.readFileSync(this.file, "utf8").split("\n").length - 1) + 1;
      if (this.lines > this.maxLines + TRIM_SLACK) this.trim();
    } catch (e) { this.fail(`log: ${e?.message || e}`); }
  }

  trim() {
    const keep = fs.readFileSync(this.file, "utf8").split("\n").filter(Boolean).slice(-this.maxLines);
    const tmp = this.file + ".tmp";
    fs.writeFileSync(tmp, keep.map((l) => l + "\n").join(""), "utf8");
    fs.renameSync(tmp, this.file);
    this.lines = keep.length;
  }

  summary(backend) {
    const s = this.stats;
    return { backend, effective: effective(backend), comparisons: s.comparisons, mean_overlap: s.overlapN ? Math.round((s.overlapSum / s.overlapN) * 10000) / 10000 : null,
      mean_local_recall: s.recallN ? Math.round((s.recallSum / s.recallN) * 10000) / 10000 : null,
      errors: s.errors, last_error: s.lastError, mopple_reachable: s.reachable, dropped: s.dropped };
  }
}

// One shadow per data directory, made when the first comparison is submitted (never in `local`).
let current = null;
let override = null;

function shadowFor(dir) {
  if (!current || current.dir !== dir) current = new Shadow(dir, override || {});
  return current;
}

/** Called by search_links once the local answer exists. A no-op in `local`; in `shadow` it only queues. Never throws. */
export function observeSearch({ query, ids, limit, localMs, filtered = false }) {
  try {
    if (effective(getBackend()) !== "shadow") return false;
    return shadowFor(dataDir()).submit(query, ids, localMs, { filtered, limit, lane: laneOf(query) });
  } catch { return false; }
}

/** The shadow's part of the `knowledge` block: the flag, what answers, and what the comparisons found so far (mopple-read.js adds the rest). */
export function summary() {
  const backend = getBackend();
  const base = current && current.dir === dataDir() ? current.summary(backend)
    : { backend, effective: effective(backend), comparisons: 0, mean_overlap: null, mean_local_recall: null, errors: 0, last_error: "", mopple_reachable: null, dropped: 0 };
  return backend === "mopple" ? { ...base, note: "searches are answered by Mopple and hydrated locally; local answers on error, timeout or empty, and in strict match whenever Mopple's answer differs from the local one" } : base;
}

/** The Mopple call in use: the tests' replacement when one is configured, else the real one (shared by the shadow and mopple-read.js). */
export const recallFor = () => override?.recall || defaultRecall;

/** Tests: replace the Mopple call (and the limits) of the next shadow, or forget the current one. */
export function configureForTests(options = null) {
  override = options;
  current = null;
}
export const currentShadow = () => current;