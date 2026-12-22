// Single SQLite connection (node:sqlite, WAL, busy_timeout) with ordered migrations: the opening, the migration runner and the
// transactions are the shared openDatabase of hoard-commons/server.js; the schema (MIGRATIONS) is Links'.
// Only the HTTP server process opens the database; the MCP bridge proxies.
import path from "node:path";
import crypto from "node:crypto";
import { openDatabase } from "./hoard-commons/server.js";
import { normalizeUrl, siteOf } from "./url.js";

export const DB_FILE = "links-hoard.db";

const MIGRATIONS = [
  `
  CREATE TABLE links (
    id TEXT PRIMARY KEY,
    url TEXT NOT NULL UNIQUE,
    url_original TEXT NOT NULL,
    title TEXT NOT NULL DEFAULT '',
    site TEXT NOT NULL DEFAULT '',
    description TEXT NOT NULL DEFAULT '',
    content_text TEXT NOT NULL DEFAULT '',
    excerpt TEXT NOT NULL DEFAULT '',
    byline TEXT NOT NULL DEFAULT '',
    lang TEXT NOT NULL DEFAULT '',
    word_count INTEGER NOT NULL DEFAULT 0,
    kind TEXT NOT NULL DEFAULT 'other',
    saved_at TEXT NOT NULL,
    read_at TEXT NULL,
    archived INTEGER NOT NULL DEFAULT 0,
    favorite INTEGER NOT NULL DEFAULT 0,
    tags TEXT NOT NULL DEFAULT '[]',
    notes TEXT NOT NULL DEFAULT '',
    source TEXT NOT NULL DEFAULT 'manual',
    fetch_status TEXT NOT NULL DEFAULT 'pending',
    fetch_error TEXT NOT NULL DEFAULT '',
    fetched_at TEXT NULL
  );
  CREATE INDEX links_saved_at ON links(saved_at);
  CREATE INDEX links_site ON links(site);
  CREATE INDEX links_archived ON links(archived);
  CREATE INDEX links_favorite ON links(favorite);
  CREATE TABLE highlights (
    id TEXT PRIMARY KEY,
    link_id TEXT NOT NULL REFERENCES links(id) ON DELETE CASCADE,
    text TEXT NOT NULL,
    note TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
  );
  CREATE INDEX highlights_link ON highlights(link_id);
  CREATE TABLE settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );
  `,
  // 2: watches — feeds, GitHub repositories and pages checked on a schedule (see watches.js)
  `
  CREATE TABLE watches (
    id TEXT PRIMARY KEY,
    kind TEXT NOT NULL,
    url TEXT NOT NULL,
    source_url TEXT NOT NULL,
    name TEXT NOT NULL DEFAULT '',
    every_min INTEGER NOT NULL DEFAULT 60,
    tags TEXT NOT NULL DEFAULT '[]',
    auto_save INTEGER NOT NULL DEFAULT 1,
    enabled INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL,
    last_check_at TEXT NULL,
    last_ok_at TEXT NULL,
    last_error TEXT NOT NULL DEFAULT '',
    last_hash TEXT NOT NULL DEFAULT '',
    last_text TEXT NOT NULL DEFAULT '',
    item_count INTEGER NOT NULL DEFAULT 0
  );
  CREATE TABLE watch_items (
    id TEXT PRIMARY KEY,
    watch_id TEXT NOT NULL REFERENCES watches(id) ON DELETE CASCADE,
    guid TEXT NOT NULL,
    url TEXT NOT NULL DEFAULT '',
    title TEXT NOT NULL DEFAULT '',
    summary TEXT NOT NULL DEFAULT '',
    published_at TEXT NULL,
    seen_at TEXT NOT NULL,
    link_id TEXT NULL,
    dismissed INTEGER NOT NULL DEFAULT 0,
    UNIQUE(watch_id, guid)
  );
  CREATE INDEX watch_items_seen ON watch_items(seen_at);
  CREATE INDEX watch_items_watch ON watch_items(watch_id, seen_at);
  `,
  // 3: media downloads — video, audio and photos pulled to disk with yt-dlp / gallery-dl (see media.js)
  `
  CREATE TABLE media_downloads (
    id TEXT PRIMARY KEY,
    url TEXT NOT NULL,
    platform TEXT NOT NULL DEFAULT '',
    format TEXT NOT NULL DEFAULT 'auto',
    quality TEXT NOT NULL DEFAULT 'best',
    kind TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'queued',
    progress REAL NOT NULL DEFAULT 0,
    speed TEXT NOT NULL DEFAULT '',
    eta TEXT NOT NULL DEFAULT '',
    detail TEXT NOT NULL DEFAULT '',
    title TEXT NOT NULL DEFAULT '',
    uploader TEXT NOT NULL DEFAULT '',
    upload_date TEXT NOT NULL DEFAULT '',
    description TEXT NOT NULL DEFAULT '',
    duration REAL NULL,
    dir TEXT NOT NULL DEFAULT '',
    files TEXT NOT NULL DEFAULT '[]',
    total_bytes INTEGER NOT NULL DEFAULT 0,
    save_link INTEGER NOT NULL DEFAULT 1,
    playlist INTEGER NOT NULL DEFAULT 0,
    max_items INTEGER NOT NULL DEFAULT 50,
    link_id TEXT NULL,
    error TEXT NOT NULL DEFAULT '',
    cookies_request TEXT NOT NULL DEFAULT '',
    cookies_browser TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    started_at TEXT NULL,
    finished_at TEXT NULL
  );
  CREATE INDEX media_downloads_created ON media_downloads(created_at);
  CREATE INDEX media_downloads_status ON media_downloads(status);
  `,
  // 4: which highlights already became Hypatia cards, and when a link was last put in front of the user ("Para leer hoy")
  `
  ALTER TABLE highlights ADD COLUMN card_sent_at TEXT NULL;
  ALTER TABLE highlights ADD COLUMN card_deck TEXT NOT NULL DEFAULT '';
  ALTER TABLE links ADD COLUMN resurfaced_at TEXT NULL;
  `,
  // 5: what the family's media service asks for besides the URL: sections to cut (JSON [[start_s, end_s]]), a duration limit, a height cap
  // and the "audio for speech to text" flag (the file is a mono 16 kHz WAV), so a retry or a restart repeats the same request
  `
  ALTER TABLE media_downloads ADD COLUMN sections TEXT NOT NULL DEFAULT '';
  ALTER TABLE media_downloads ADD COLUMN max_duration_s INTEGER NULL;
  ALTER TABLE media_downloads ADD COLUMN max_height INTEGER NULL;
  ALTER TABLE media_downloads ADD COLUMN asr INTEGER NOT NULL DEFAULT 0;
  `,
  // 6: validators of a page watch, so an unchanged page answers 304 instead of being downloaded again
  `
  ALTER TABLE watches ADD COLUMN last_etag TEXT NOT NULL DEFAULT '';
  ALTER TABLE watches ADD COLUMN last_modified TEXT NOT NULL DEFAULT '';
  `,
  // 7: the shared URL rules and the shared page comparison. Saved links are re-keyed with the shared normalizeUrl (from the URL as it was
  // saved; a key already taken by another link is left alone), and a watch that was compared with the old text extractor starts over
  // silently: its first check afterwards is a new baseline, not a "change".
  (raw) => {
    raw.exec("ALTER TABLE watches ADD COLUMN check_engine INTEGER NOT NULL DEFAULT 0");
    const rows = raw.prepare("SELECT id, url, url_original FROM links").all();
    const taken = new Set(rows.map((r) => r.url));
    const update = raw.prepare("UPDATE links SET url = ?, site = ? WHERE id = ?");
    for (const r of rows) {
      const next = normalizeUrl(r.url_original) || normalizeUrl(r.url);
      if (!next || next === r.url || taken.has(next)) continue;
      taken.delete(r.url);
      taken.add(next);
      update.run(next, siteOf(next), r.id);
    }
  },
  // 8: video insight (see videoinsight.js): what was obtained from a saved video link - its key frames (timestamped images stored under
  // <data>/video/<link id>), its transcript (full text plus timed segments, searchable) and the state of the background job
  `
  CREATE TABLE link_media (
    link_id TEXT PRIMARY KEY REFERENCES links(id) ON DELETE CASCADE,
    status TEXT NOT NULL DEFAULT 'queued',
    detail TEXT NOT NULL DEFAULT '',
    source_kind TEXT NOT NULL DEFAULT '',
    source_path TEXT NOT NULL DEFAULT '',
    source_fp TEXT NOT NULL DEFAULT '',
    download_id TEXT NULL,
    duration REAL NULL,
    has_audio INTEGER NULL,
    frames_status TEXT NOT NULL DEFAULT 'pending',
    frames_error TEXT NOT NULL DEFAULT '',
    transcript_status TEXT NOT NULL DEFAULT 'pending',
    transcript_error TEXT NOT NULL DEFAULT '',
    transcript_via TEXT NOT NULL DEFAULT '',
    transcript_model TEXT NOT NULL DEFAULT '',
    transcript_lang TEXT NOT NULL DEFAULT '',
    transcript_text TEXT NOT NULL DEFAULT '',
    attempts INTEGER NOT NULL DEFAULT 0,
    next_retry_at TEXT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    finished_at TEXT NULL
  );
  CREATE INDEX link_media_status ON link_media(status);
  CREATE TABLE link_frames (
    link_id TEXT NOT NULL REFERENCES links(id) ON DELETE CASCADE,
    idx INTEGER NOT NULL,
    t_s REAL NOT NULL,
    reason TEXT NOT NULL DEFAULT 'timed',
    file TEXT NOT NULL,
    width INTEGER NOT NULL DEFAULT 0,
    height INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (link_id, idx)
  );
  CREATE TABLE link_segments (
    link_id TEXT NOT NULL REFERENCES links(id) ON DELETE CASCADE,
    idx INTEGER NOT NULL,
    start_s REAL NOT NULL,
    end_s REAL NOT NULL,
    text TEXT NOT NULL,
    PRIMARY KEY (link_id, idx)
  );
  `,
  // 9: video digest (see videodigest.js): the layered text dossier of a video for an assistant - the job state, and one row per visual
  // segment of the whole video (its time span, the frame that stands for it, the literal screen text by OCR and the model's description)
  `
  CREATE TABLE link_digest (
    link_id TEXT PRIMARY KEY REFERENCES links(id) ON DELETE CASCADE,
    status TEXT NOT NULL DEFAULT 'queued',
    stage TEXT NOT NULL DEFAULT '',
    detail TEXT NOT NULL DEFAULT '',
    focus TEXT NOT NULL DEFAULT '',
    source_fp TEXT NOT NULL DEFAULT '',
    stats TEXT NOT NULL DEFAULT '{}',
    error TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    finished_at TEXT NULL
  );
  CREATE INDEX link_digest_status ON link_digest(status);
  CREATE TABLE link_visual (
    link_id TEXT NOT NULL REFERENCES links(id) ON DELETE CASCADE,
    idx INTEGER NOT NULL,
    start_s REAL NOT NULL,
    end_s REAL NOT NULL,
    t_s REAL NOT NULL,
    file TEXT NOT NULL DEFAULT '',
    same_as INTEGER NULL,
    kind TEXT NOT NULL DEFAULT '',
    caption TEXT NOT NULL DEFAULT '',
    important INTEGER NOT NULL DEFAULT 0,
    ocr TEXT NOT NULL DEFAULT '',
    PRIMARY KEY (link_id, idx)
  );
  `,
  // 10: Sentidos (see sentidos.js): what a video sounds like, one row per stretch of the soundtrack (music, effects, ambience), searchable
  `
  CREATE TABLE link_sounds (
    link_id TEXT NOT NULL REFERENCES links(id) ON DELETE CASCADE,
    idx INTEGER NOT NULL,
    start_s REAL NOT NULL,
    end_s REAL NOT NULL,
    label TEXT NOT NULL DEFAULT '',
    detail TEXT NOT NULL DEFAULT '',
    PRIMARY KEY (link_id, idx)
  );
  `,
  // site crawls: "save a whole site or section" jobs (see sitecrawl.js)
  `
  CREATE TABLE crawl_jobs (
    id TEXT PRIMARY KEY,
    start_url TEXT NOT NULL,
    host TEXT NOT NULL DEFAULT '',
    options TEXT NOT NULL DEFAULT '{}',
    status TEXT NOT NULL DEFAULT 'queued',
    found INTEGER NOT NULL DEFAULT 0,
    done INTEGER NOT NULL DEFAULT 0,
    saved INTEGER NOT NULL DEFAULT 0,
    skipped INTEGER NOT NULL DEFAULT 0,
    failed INTEGER NOT NULL DEFAULT 0,
    current TEXT NOT NULL DEFAULT '',
    error TEXT NOT NULL DEFAULT '',
    results TEXT NOT NULL DEFAULT '[]',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    finished_at TEXT NULL
  );
  `,
  // list watches (see list-watch.js): the CSS selector of the repeated entries and how many pages to follow
  `
  ALTER TABLE watches ADD COLUMN list_selector TEXT NOT NULL DEFAULT '';
  ALTER TABLE watches ADD COLUMN list_pages INTEGER NOT NULL DEFAULT 3;
  `,
  // Escuchar (see listen.js): the narrated audio of a link, where the listener stopped, and its place in «Escuchar después»
  `
  CREATE TABLE link_listen (
    link_id TEXT PRIMARY KEY REFERENCES links(id) ON DELETE CASCADE,
    status TEXT NOT NULL DEFAULT 'none',
    source TEXT NOT NULL DEFAULT 'article',
    voice TEXT NOT NULL DEFAULT '',
    text_hash TEXT NOT NULL DEFAULT '',
    chars INTEGER NOT NULL DEFAULT 0,
    job_id TEXT NOT NULL DEFAULT '',
    progress REAL NOT NULL DEFAULT 0,
    detail TEXT NOT NULL DEFAULT '',
    error TEXT NOT NULL DEFAULT '',
    duration_s REAL NOT NULL DEFAULT 0,
    bytes INTEGER NOT NULL DEFAULT 0,
    chapters TEXT NOT NULL DEFAULT '[]',
    position_s REAL NOT NULL DEFAULT 0,
    finished INTEGER NOT NULL DEFAULT 0,
    played_at TEXT NULL,
    queue_pos INTEGER NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE INDEX link_listen_queue ON link_listen(queue_pos);
  `,
  // Plegar (see fold.js): the generated levels of a link's fold (key idea per section, one line per section, theme map), per
  // language and source version; and the paragraph-by-paragraph translations of the bilingual reader (see translate.js)
  `
  CREATE TABLE link_folds (
    link_id TEXT NOT NULL REFERENCES links(id) ON DELETE CASCADE,
    lang TEXT NOT NULL,
    version TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'none',
    data TEXT NOT NULL DEFAULT '{}',
    model TEXT NOT NULL DEFAULT '',
    error TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    PRIMARY KEY (link_id, lang)
  );
  CREATE TABLE link_translations (
    link_id TEXT NOT NULL REFERENCES links(id) ON DELETE CASCADE,
    lang TEXT NOT NULL,
    paragraph_id TEXT NOT NULL,
    text TEXT NOT NULL,
    model TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    PRIMARY KEY (link_id, lang, paragraph_id)
  );
  `,
  `
  CREATE TABLE reading_passages (
    id TEXT PRIMARY KEY,
    link_id TEXT NOT NULL REFERENCES links(id) ON DELETE CASCADE,
    uri TEXT NOT NULL,
    locator TEXT NOT NULL,
    revision TEXT NOT NULL,
    excerpt TEXT NOT NULL,
    UNIQUE(link_id, uri, locator, revision, excerpt)
  );
  `,
  `
  CREATE TABLE reading_passage_deliveries (
    request_id TEXT PRIMARY KEY,
    link_id TEXT NOT NULL REFERENCES links(id) ON DELETE CASCADE,
    app TEXT NOT NULL,
    envelope TEXT NOT NULL,
    response TEXT NOT NULL
  );
  CREATE INDEX reading_passage_deliveries_link ON reading_passage_deliveries(link_id);
  `,
  `
  CREATE TABLE family_reading_inbox (
    request_id TEXT PRIMARY KEY,
    link_id TEXT NOT NULL REFERENCES links(id) ON DELETE CASCADE,
    envelope TEXT NOT NULL,
    response TEXT NOT NULL
  );
  CREATE INDEX family_reading_inbox_link ON family_reading_inbox(link_id);
  `,
  `
  CREATE TABLE reading_points (
    link_id TEXT PRIMARY KEY REFERENCES links(id) ON DELETE CASCADE,
    paragraph_id TEXT NOT NULL,
    paragraph_text TEXT NOT NULL,
    marked_at TEXT NOT NULL
  );
  `,
  `
  CREATE TABLE reading_queue (
    link_id TEXT PRIMARY KEY REFERENCES links(id) ON DELETE CASCADE,
    position INTEGER NOT NULL
  );
  `,
  `
  CREATE TABLE reading_references (
    id TEXT PRIMARY KEY,
    link_id TEXT NOT NULL REFERENCES links(id) ON DELETE CASCADE,
    uri TEXT NOT NULL,
    locator TEXT NOT NULL,
    title TEXT NOT NULL,
    UNIQUE(link_id, uri, locator)
  );
  `,
  `
  CREATE TABLE reading_collections (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT ''
  );
  CREATE TABLE reading_collection_entries (
    collection_id TEXT NOT NULL REFERENCES reading_collections(id) ON DELETE CASCADE,
    link_id TEXT NOT NULL REFERENCES links(id) ON DELETE CASCADE,
    position INTEGER NOT NULL,
    PRIMARY KEY (collection_id, link_id)
  );
  `,
  `
  ALTER TABLE reading_collections ADD COLUMN document_uri TEXT NOT NULL DEFAULT '';
  ALTER TABLE reading_collections ADD COLUMN document_revision TEXT NOT NULL DEFAULT '';
  `,
  `
  ALTER TABLE reading_collections ADD COLUMN prompt TEXT NOT NULL DEFAULT '';
  `,
  // what a page says now while the saved copy stays (waiting, declined), and the copies it had before (past): page-versions.js
  `
  CREATE TABLE link_versions (
    id TEXT PRIMARY KEY,
    link_id TEXT NOT NULL REFERENCES links(id) ON DELETE CASCADE,
    at TEXT NOT NULL,
    title TEXT NOT NULL DEFAULT '',
    text TEXT NOT NULL,
    hash TEXT NOT NULL,
    role TEXT NOT NULL
  );
  CREATE INDEX idx_link_versions ON link_versions(link_id, role);
  ALTER TABLE links ADD COLUMN looked_at TEXT NULL;
  `,
  // highlights made on the page itself (page-highlights.js): their colour and where they are on it
  `
  ALTER TABLE highlights ADD COLUMN color TEXT NOT NULL DEFAULT '';
  ALTER TABLE highlights ADD COLUMN anchor TEXT NOT NULL DEFAULT '';
  `,
];

// FTS5 is attempted at init(); if the runtime's SQLite build lacks it we fall
// back to LIKE search and flag it in module state (surfaced at /api/state).
let ftsAvailable = false;

function tryCreateFts(conn) {
  try {
    conn.exec(
      "CREATE VIRTUAL TABLE IF NOT EXISTS links_fts USING fts5(title, description, content_text, notes, tags, link_id UNINDEXED)",
    );
    conn.exec("CREATE VIRTUAL TABLE IF NOT EXISTS link_segments_fts USING fts5(text, link_id UNINDEXED, idx UNINDEXED)");
    conn.exec("CREATE VIRTUAL TABLE IF NOT EXISTS link_visual_fts USING fts5(text, link_id UNINDEXED, idx UNINDEXED)");
    conn.exec("CREATE VIRTUAL TABLE IF NOT EXISTS link_sounds_fts USING fts5(text, link_id UNINDEXED, idx UNINDEXED)");
    ftsAvailable = true;
  } catch {
    ftsAvailable = false;
  }
}

export function ftsEnabled() {
  return ftsAvailable;
}

let handle = null;
let connection = null;
let dataDirectory = null;

export function init(dataDir) {
  if (connection) return connection;
  handle = openDatabase(path.join(dataDir, DB_FILE), { migrations: MIGRATIONS });
  dataDirectory = dataDir;
  connection = handle.raw;
  tryCreateFts(connection);
  return connection;
}

export function db() {
  if (!connection) throw new Error("Database not initialised. Call init(dataDir) first.");
  return connection;
}

/** True once init(dataDir) has run and close() has not. Background jobs (the
 * fetch queue) check this before writing, since a job can still be in flight
 * when the app is shutting down. */
export function isOpen() {
  return connection !== null;
}

export function dataDir() {
  return dataDirectory;
}

export function close() {
  if (handle) handle.close(); // checkpoints the WAL
  handle = null;
  connection = null;
  dataDirectory = null;
  ftsAvailable = false;
}

export const uid = () => crypto.randomUUID();
export const now = () => new Date().toISOString();

/** Run fn (synchronous) inside a transaction; nested calls become savepoints. */
export function transaction(fn) {
  db();
  return handle.tx(fn);
}

export function getSetting(key, fallback = null) {
  const row = db().prepare("SELECT value FROM settings WHERE key = ?").get(key);
  return row ? JSON.parse(row.value) : fallback;
}

export function setSetting(key, value) {
  db().prepare("INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value")
    .run(key, JSON.stringify(value));
  return value;
}
