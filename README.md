<img src="app-icon.png" width="96" alt="">

# Links Hoard

A local-first read-later library: save a URL, get the extracted article text, tag and highlight it, search everything, and let an assistant use it through MCP. [Español](README.es.md)

## What it is

Links Hoard stores links in a single SQLite file on your own computer. Saving a link fetches the page in the background and extracts the readable article (title, byline, excerpt, full text), so you read a clean copy and search it later. Beyond bookmarks, it follows feeds and pages, downloads media, digests videos, narrates articles and can answer questions about what you saved.

It runs as its own Hoard with its own server, port, data folder and MCP bridge. The plugin manifest identifies it as Writer's Hoard's external reading and links library.

## What it does

### Save and read
- Paste a URL, use the bookmarklet, share to the installed PWA on a browser that supports share targets, or call `save_link`. The app stores the link immediately and queues the fetch. `save_link` waits up to 10 seconds for the extraction. Saving is idempotent on a normalised URL (tracking parameters, fragments, default ports and trailing slashes are ignored).
- PDF, DOCX and EPUB links are read as text (paragraphs rebuilt from the PDF layout, running heads dropped). For an arXiv abstract or HTML page, the app uses the paper's PDF when readable and falls back to the saved page's text otherwise.
- A Chromium browser extension (`extension/`) captures rendered pages, including pages you are signed in to, or open PDF, DOCX or EPUB files. It sends the content to Links and opens the saved link at fold level 2. With Hoard Hub, its browser extension does the same and also highlights on the page itself: those highlights live here, with their colour and their place, and are found again on the page.
- The reader lays the article on a sheet and puts the tags, the notes and each highlight in the margin, beside the words it marks. Choose the letter size and a paper or a night sheet. Selected text can be highlighted, highlighted with a note, kept as a passage or marked as the place you are at; the inbox shows what was left halfway under **Keep reading**. The **reading queue** keeps the order you give it and opens each page at its saved place. Search inside the article and its stored translations, and open or copy the address of each match.
- The library shows each page as a sheet as long as its text, or in a list by day. It filters by site, tag and favourite, and coming back from the reader keeps the search, the filters and the page. A search can be saved by name and stays in sight in every list. **Choose several** tags, marks, archives or gathers many at once.
- Full-text search (SQLite FTS5, with an automatic `LIKE` fallback) over title, description, text, notes, tags and video transcripts.
- Paste a list in the inbox or import a browser bookmarks export (Netscape HTML) in Settings. Existing URLs keep their saved records.
- The space bar shows a page, a highlight or a collection without opening it or changing its read state. **Ctrl K** searches every app and offers what can be done with what is in front. Things drag between apps, into a collection and into the shared tray.
- **Collections** group readings by topic. Add links from a reading, put them in order and share the collection address. File a dossier with the collection's excerpts and open it directly from the collection. **Context for a chat** puts the readings of a collection together as one text: your instructions first, then what you highlighted, cited or noted in each one and as much of its text as fits in the size you choose, or only what talks about a subject. Copy it into any chat or ask Faustus about the collection. From any list, select several links and choose **Gather for a chat**.
- **Proposals**: an assistant can tidy a reading, a collection or the whole library without touching it. Its changes to titles, notes, tags, state, highlights and the order of a collection wait in their place, and you keep or discard each one. What you keep can be undone.
- A page or a collection that an assistant saved goes away whole from **Changes** in the Hub. If you bring a page back it keeps its tags, notes and highlights, and its text is fetched again.
- Weekly digest of what was saved since a date, grouped by site.
- "To read today" suggestions from the saved-but-unread, and reading plans that fit complete unread texts into a minute budget. See [docs/READING_PLAN.md](docs/READING_PLAN.md).
- **Highlights** finds quotes and notes across saved readings. Edit the note, open the exact quote or copy the results page as Markdown. Returning from a quote restores the notebook search and page. Highlights can still be sent as flashcards.

### Ask a saved article
- The reader answers questions about an article through the Hub model, with exact quotes and clickable paragraph anchors; invalid quotes and changed text are reported. Questions and answers are transient. See [docs/ARTICLE_QUESTIONS.md](docs/ARTICLE_QUESTIONS.md).

### Family links

A `hoard://app/type/id` in the reader's text, in a highlight or in the notes becomes a compact link «app · title» that opens the exact place in the app that owns it. The reader can copy the address of the open item or quote. It can also publish the reading and its highlights to central memory or file its extracted text as a document and open the result.

**Linked items** searches central memory or accepts an exact family address. Keep selected results with the reading and open each one at its locator.

A URL sent by another app keeps its original references in the reader, with a shortcut back to each source. Repeat deliveries reuse the same saved link.

**Passages** collects selected text, paragraphs and highlights in selection order with exact source revisions. Send them to a study notebook or use them as evidence for a hypothesis. The reader retains receipts and opens the returned results.

`link_to_application` turns a saved job offer into an application in the job-search app, with the link as its source. Repeating it reuses the same application, and the source opens the saved link.

### To and from any app

The manifest declares what Links takes (a web address: to save the page, or to download its video or only its sound) and what it gives (a page as Markdown, as its address or read aloud; a highlight with its source; a reading collection). The hub works out the route between Links and any other app from it, and shows a page, its video frames or its narration without opening Links. Routes: `GET /api/family/things`, `/api/family/things/preview` and `/api/family/material`.

### Related across the family
- The reader ends with results from other apps, grouped by source. The shortcut next to the title jumps to the section and shows the count when results arrive. The server queries central memory with the saved title in the personal sphere and excludes Links. The section keeps looking while the memory is slow and offers a retry when it fails.
- Family addresses open the reader, paragraph, transcript segment or highlight. Opening through the family keeps the reading state. The reader identifies the destination when it has a heading, paragraph or quote to focus.

### Fold and translate
- **Plegar** reads saved extractions at five levels with a slider or the keys 1–5, + and −. The levels are full text, literal key sentences, the key idea of each section and why it matters, one line per section, and a map of themes. The Hub model generates levels 3–5 on request and the app keeps them by text version and language. The extracts link to the saved passage and the original page. The theme map opens the sections it covers. The notes stay attached to their passages. The fold is available as JSON through the API. See [docs/FOLD.md](docs/FOLD.md).
- Bilingual reading: the reader shows each paragraph with its translation underneath, in the chosen language, translated by the Hub model and stored. The reader keeps the language for the session and opens a saved translation when the address names it.

### Watches
- Follow an RSS/Atom feed, a GitHub repository (releases, tags or commits) or a plain page (text diff on every change), each on its own interval.
- List watches follow the entries of a page without a feed (job offers, products, listings) using an automatically found or user-given CSS selector.
- What is new can be opened, marked as seen or saved as links, by itself if you want.
- **The saved copy** never changes by itself. When a page says something other than what was saved, Links tells you in Watching and in the reader and shows, word by word, what left and what came, the highlights that would be lost and what other apps made with it: documents, decks, audios. Bring it up to date, bring it up to date and redo what came from it, or keep yours. What somebody edited afterwards is not redone by itself, earlier copies are kept and you can go back to any of them. See [docs/SAVED_COPY.md](docs/SAVED_COPY.md).

### Save a whole site
- Map a site or section from its sitemaps and links, with include/exclude patterns, then save the pages as links in a background job that honours `robots.txt`, skips saved pages, and can be resumed or cancelled. Removing a job from the history keeps its saved links.

### Downloads
- Video, audio and photo posts from YouTube, X, Instagram, TikTok, SoundCloud, Vimeo, Twitch, Reddit, Facebook, Bilibili and any other site yt-dlp supports, using yt-dlp, gallery-dl and ffmpeg as separate programs.
- Formats `video`, `audio` (MP3 with ffmpeg), `image` or `auto` (video, with a fallback to photos). Choose quality, sections or optional playlists. The queue runs one download at a time with progress, cancel and retry.
- A "Sign in with <site>" button for private posts, using the app's own browser profile; the user signs in, never the assistant.
- Read a social post as text from the app or with `read_post`. The app tries its own browser profile first. If that fails, it tries gallery-dl with the saved session only for X, Instagram, Threads and TikTok. If the post is still unavailable, it tries Camoufox when installed, using a persistent profile per site under the sessions folder and loading any saved session cookies.
- Automatic yt-dlp updates are enabled by default. The app attempts an update when a download uses an old build or fails in a way that suggests an outdated version. This can be disabled in Settings.
- Finished downloads can be saved as links tagged `descarga`.
- Each download opens in the list itself: video and audio with a player, pictures on screen.

### Video
- **Videos page**: every video of the library in one list, also those not yet turned into text, each with frames taken along its time and, once digested, what it is about and its chapters. A frame or a chapter opens the video at that moment.
- **Watch and read**: a saved video opens with the player, what it says and its chapters once digested, the frames and a searchable transcript. The sentence that sounds is lit, and times and frames jump to their moment.
- **Insight** produces a searchable transcript with timestamps (Funes through Hoard Link, or local faster-whisper) and scene-change key frames (up to 24 by default). Analyse a download, attach a video file to a saved link or give the path to a local video.
- **Digest** stores a video dossier in layers for reading, questions and search. It can download and transcribe the video, read on-screen text with OCR, and write chapters and a summary with the Hub model. The available layers depend on the configured services. An optional export folder receives a copy. See [docs/VIDEO_DIGEST.md](docs/VIDEO_DIGEST.md).
- In a finished or partial digest, open **GitHub** to inspect repository references from the original post and saved OCR. Open a photo or frame next to the exact quote. Repeated addresses share one entry. Clipped references remain unlinked. Reading this layer never contacts GitHub.
- **Photo posts**: a carousel of photos (Instagram, X, Threads…) is digested picture by picture, with the same layers: the caption, OCR and a description of each photo, a summary, and the photo the link opened (`?img_index=7`) marked. Questions, search and `video_frame` (by photo number) work on it.

### Listen
- Narrate a saved article (or a video's digest) through Prospero's Hoard, sentence by sentence as a background job, with the audio stored locally.
- Player bar with play/pause, skip, speed and resume position; an ordered "listen later" queue; voice chosen by the link's language or on the Listen page. See [docs/ESCUCHAR.md](docs/ESCUCHAR.md).

### Sentidos
- Under the player of a saved video, and on the Sentidos page, the wave of the sound shows where there is voice: press to go there, drag to pick a stretch (arrows, Shift+arrows, Space and Escape work when the wave has the focus).
- An optional local listening engine (CLAP and AudioSet models on CPU) that describes, finds and matches sounds, measures audio, estimates whether it sounds recorded or synthetic, and draws timelines and contact sheets. When prepared, it can add a soundtrack layer to video digests. Set it up from the Sentidos page or with the `setup` action of `audio_status`. See [docs/SENTIDOS.md](docs/SENTIDOS.md).

### Faustus copilot and App Dock
- With the built web interface and a reachable Faustus service, the shared panel follows the current view and receives context such as the open link, selection and unsaved form values. Lists and the reader refresh after a turn while keeping unsaved notes.
- Beside a Faustus chat, the app registers view tools (`links_open`, `links_filter`, `links_view`) so the assistant can open links, apply filters and switch sections. See [docs/COPILOT.md](docs/COPILOT.md).

## How to run it

Requires Node.js 22.13 or later with built-in `node:sqlite`. To run locally, use Node.js directly without Docker. The web interface is in Spanish and English, following the browser, with a light and a dark theme. Install the Node dependencies and build the web interface before starting the server.

```sh
git clone https://github.com/Luissalet/LinksHoard.git
cd LinksHoard
npm install
npm run build
npm start   # http://127.0.0.1:5181
```

The server binds to `127.0.0.1`. With `npm start`, if the preferred port is busy the server checks up to 100 subsequent ports, stopping at 65535. Set `PORT_STRICT=1` to use only the preferred port. `npm run open` starts the server and opens the browser on Windows. `npm run dev` runs the API with `node --watch` and Vite (default UI port `5173`). If you set `LINKS_PORT` when using either helper, choose a free port.

| Variable | Purpose |
| --- | --- |
| `LINKS_PORT` / `PORT` | Preferred API port. `LINKS_PORT` takes precedence (default `5181`). |
| `VITE_PORT` | Preferred web interface port with `npm run dev` (default `5173`). |
| `LINKS_DATA_DIR` | Data folder (default `<repo>/data`): `links-hoard.db` and `mcp-token`. |
| `LINKS_ALLOWED_HOSTS` | Extra host names accepted behind a tunnel, comma-separated, exact or `*.suffix`. |
| `LINKS_ALLOW_PRIVATE_URLS=1` | Allow fetching from this machine or your own network; off by default. |
| `LINKS_URL`, `LINKS_TOKEN_FILE` / `LINKS_TOKEN` | MCP bridge: local HTTP URL and authentication. Set `LINKS_URL` to the actual address if the app moves to a fallback port. |
| `LINKS_MEDIA_DIR` | Downloads folder when none is set in Settings (default `<home>/Downloads/Links Hoard`). |
| `LINKS_YTDLP`, `LINKS_GALLERYDL`, `LINKS_FFMPEG` | Paths of the external programs; the family-wide `HOARD_*` variants also work and win. |
| `LINKS_FAUSTUS_URL` / `HOARD_FAUSTUS_URL` | Faustus endpoint for the copilot. `LINKS_FAUSTUS_URL` takes precedence. `HOARD_COPILOT=0` disables the panel. |
| `LINKS_WATCHES=0` | Disable the watch scheduler. |
| `LINKS_RESURFACE=0` | Disable the daily “To read today” notification in the family digest. |
| `LINKS_CRAWL_RESUME=0` | Leave unfinished site crawls interrupted at startup. |
| `LINKS_VIDEO`, `LINKS_VIDEO_AUTO`, `LINKS_VIDEO_AUTO_DOWNLOAD` | Control the background video analysis and automatic downloads. |
| `LINKS_VIDEO_MAX_FRAMES`, `LINKS_VIDEO_MAX_UPLOAD_MB` | Key frames per analysis (default 24) and attachment size limit (default 500 MiB). |
| `LINKS_DIGEST_EXPORT_DIR`, `LINKS_TESSERACT` | Override the export folder for digests and choose a local OCR executable. |
| `LINKS_WHISPER_MODEL`, `LINKS_PYTHON`, `LINKS_WHISPER_ALLOW_DOWNLOAD=1` | Select the local faster-whisper model (default `base`) and Python. Enable downloads for a model that is absent from the local cache. |
| `LINKS_SENTIDOS_VENV`, `LINKS_SENTIDOS_HOME` | Python environment and home of the Sentidos engine. Setup and idle timeout options are in [docs/SENTIDOS.md](docs/SENTIDOS.md). |
| `LINKS_MEDIA_AUTO_UPDATE=0`, `LINKS_MEDIA_STALE_DAYS`, `LINKS_MEDIA_TRANSCODE=0` | Disable automatic media tool updates, override the age for updating yt-dlp (default 45 days), or skip the browser-compatible video transcode. |
| `LINKS_COOKIES_FILE`, `LINKS_SESSIONS_DIR` | Cookies file and sign-in session folder for private posts. |
| `LINKS_LOGIN_BROWSER`, `LINKS_COOKIES_BROWSERS` | Browser executable for sign-in and comma-separated browsers to try for download cookies. |
| `LINKS_CAMOUFOX_PYTHON` | Python that has Camoufox (`python -m pip install camoufox`, then `python -m camoufox fetch`); `media_tools` says whether it was found. |

By default the server accepts `Host` names `localhost`, `127.0.0.1` and `[::1]`. Add the tunnel's host names to `LINKS_ALLOWED_HOSTS` to reach it through a tunnel.

The shared fetcher checks the destination at every redirect and blocks private and metadata addresses by default. Link extraction limits the response to 40 MB. Documents must fit within that limit to be extracted. HTML goes through Readability with a manual fallback.

## Connection with Faustus and Hoard Hub

- App id `links`, default port 5181; `faustus-plugin.json` is the plugin manifest. Start it from the Hoard Hub or with `npm start`.
- The stdio MCP bridge (`server/mcp.js`, also `npm run mcp`) proxies tool calls to the running app without opening the database. `GET /api/health` identifies the service as `links-hoard`. `GET /api/agent/tools` lists tools, input schemas and Spanish synonyms. `POST /api/agent/call` takes `{ "name": "…", "arguments": {} }` and requires the app's Bearer token.
- MCP tools for saving and reading (`save_link`, `list_links`, `search_links`, `read_link`, `read_link_paragraphs`, `ask_link`, `fold_link`, `fold_read`, `translate_link`, `edit_link`, `tag_link`, `mark_link`, `add_highlight`, `page_highlights`, `page_highlight_save`, `page_highlight_remove`, `capture_page`, `refetch_link`, `delete_link`, `list_tags`, `link_digest`, `resurface`, `reading_plan`, `highlights_to_cards`, `import_video_transcript`).
- MCP tools for watches (`watch_add`, `watch_list_preview`, `watch_list`, `watch_items`, `watch_check`, `watch_dismiss`, `watch_remove`).
- MCP tools for the saved copy: `page_changes` says what changed and what depends on it, `page_update` brings it up to date, keeps the one that was read or goes back to an earlier one.
- MCP tools for site mapping and crawling (`map_site`, `crawl_site`, `crawl_status`, `crawl_delete`).
- MCP tools for downloads and sessions (`media_download`, `media_status`, `media_cancel`, `media_retry`, `media_probe`, `media_info`, `media_subtitles`, `media_audio_for_asr`, `media_tools`, `media_delete`, `site_sessions`, `site_login`, `site_logout`, `read_post`).
- MCP tools for video (`link_video`, `link_video_analyze`, `link_video_search`, `video_digest`, `video_digest_read`, `video_digests`, `video_ask`, `video_find`, `video_frame`).
- MCP tools for listening (`listen_link`, `listen_status`, `listen_position`, `listen_queue`, `listen_delete`).
- MCP tools for sound (`audio_describe`, `audio_match`, `audio_find`, `audio_timeline`, `audio_measure`, `audio_realness`, `audio_sheet`, `audio_status`).
- The assistant is told to summarise or quote a link only from the text `read_link` returns, and to say plainly when a fetch is pending or failed.
- For direct HTTP integration, use `GET` or `POST /api/links` to list or save links, `GET /api/links/:id` to read one, and `POST /api/capture` to submit rendered HTML or document bytes. The feature references above list the API routes for questions, folds, translations, video digests, listening and Sentidos.
- The manifest declares the skill slugs `read-later-digest` and `web-to-clean-markdown`.
- Knowledge backend flag: the setting `knowledge.backend` is `local` (default), `shadow` or `mopple`, and `knowledge.match` is `strict` (default) or `semantic`; set them with `POST /api/settings` and `{ "knowledge": { "backend": "shadow" } }` or `{ "knowledge": { "match": "semantic" } }` (validated together; an unknown value answers 400 and stores nothing). `local` changes nothing. In `shadow`, `search_links` still answers from the local database, and the same query (first pages only) is also sent in the background (one worker, queue of 16, 5 s timeout) to Mopple's Hoard, restricted to what Links imported (`hoard://links/` items of kind `link`, `digest` and `document`, personal sphere). Each comparison is appended as only ids, counts, timings and a short hash of the query (no query text, titles, URLs or text) to `mopple-shadow.jsonl` in the data directory, capped at 2000 lines. `GET /api/health` and `GET /api/settings` report a `knowledge` block (`backend`, `effective`, `match`, `comparisons`, `mean_overlap`, `mean_local_recall` (share of the local page Mopple also found), `errors`, `last_error`, `mopple_reachable`, `dropped`, and the counters of `mopple` below).

- Shadow log row (`mopple-shadow.jsonl`, one JSON object per line, in this key order): `ts` (seconds), `query_sha` (first 12 hex characters of the SHA-256 of the trimmed, lower-cased query) and `query_len` (never the query), `filtered`, `lane` (`text`: words; `phrase`: holds a double quote; `url`: a link; `symbols`: no letter or digit; only `text` can be answered by Mopple in `mopple` mode), `local_ids`, `mopple_ids`, `overlap_at_k`, `local_recall` (share of the local first page the central answer also lists; `null` when that page is empty or the call failed), `k`, `missing_in_mopple`, `missing_in_local`, `unmapped_mopple_uris`, `local_ms`, `mopple_ms`, `error`. Every call to the central memory goes through the shared client (`knowRecall`).
- In `mopple` with `strict` match, `search_links` behaves like the local search: Mopple is asked with `match: "all"` and `order: "recent"`, 500 hits per call with `offset` until its whole list is read (at most 1000 hits; a wider query keeps the local answer, reason `wide`), leaving out itself the fragments the local search never reads (`locator_prefix_not`: digest layers `layer:`, sound labels `a<n>`, on-screen text `v<n>`, folds `fold:`, translations `translation:`); every hit is mapped to its link (a digest or document counts as its link), links that no longer exist locally drop out, the rest is checked against the local index with the local rules (the exact phrase in the link's own fields or in one transcript segment, which drops matches only in digest layers, on-screen text, sound labels, folds or translations, and words that are not the phrase), ordered by the local saved date (newest first) and cut by `offset` and `limit`. The result is then compared with the local answer (already computed): if the totals or the page differ (typically a link Mopple has not imported yet) the local answer is served, reason `count_mismatch` or `page_mismatch`. So in `strict` the answer is always identical to the local one. With `semantic` match, Mopple's classic recall answers as before (words OR'ed, meaning and graph links, Mopple's order, a window of `offset + limit` hits, at most 100; `total` counts the links found in that window and may include links the local search does not find). In both, if Mopple fails, takes longer than 2.5 s or finds nothing where the local search finds something, the local answer is served and counted (`fallbacks`, `last_fallback_reason`, `fallback_reasons` by reason); a URL, a query without letters or digits, or a query with a double quote stays local (`local_only`). The block then also reports `served_by_mopple`, `last_mopple_ms`, `last_mopple_calls`, `timeout_s`, and `mean_local_recall` becomes the share of the local page held by Mopple's answers; no comparison is logged in this mode. The REST list (`GET /api/links?q=`) and every write stay local.
- `search_links` takes `offset` (default 0) and answers `{ total, items, fts_enabled, offset, next_offset }`; `next_offset` is null on the last page. Through `/api/agent/call` (MCP bridge and hub) answers are capped at 20 KB: a list answer that would not fit is cut item by item by the shared `fitItems` (every tool declares it) and says so with `truncated: true`, `returned`, `total`, the next `offset` (`search_links`) or `cursor` (`list_links`) and a `hint` naming the call that fetches the rest.

## Project layout

| Path | Contents |
| --- | --- |
| `server/` | Node server: API, extraction, watches, crawls, downloads, video, listening, MCP bridge |
| `client/` | Web interface (Vite) |
| `sentidos/` | Python listening engine |
| `extension/` | Browser extension that sends the current tab to the app |
| `docs/` | Feature references |
| `scripts/` | Helper scripts |
| `tests/` | Test suite |
| `data/` | Local database and token (gitignored) |
| `faustus-plugin.json` | Faustus plugin manifest |

## Development

```sh
npm test
npm run build
```

Tests use temporary data directories, a local HTTP server for fixtures, a fake Hub and fake yt-dlp, gallery-dl and ffmpeg scripts. See [DESIGN.md](DESIGN.md) for design notes.

The default database (`data/links-hoard.db`, SQLite with WAL) holds links, highlights, watches, the download list and settings. Downloaded media lives in the downloads folder. Licence details are in [LICENSE](LICENSE).
