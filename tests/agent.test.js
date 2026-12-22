import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { bootServer, waitFetched, serveText, FIXTURE_ARTICLE } from "./helpers.js";
import { TOOLS } from "../server/agent-tools.js";

const EXPECTED = ["links_link_health", "save_link", "import_links", "list_links", "search_links", "update_links_batch", "reading_from_reference", "family_delivery_get", "reading_collections", "context_pack", "file_reading_collection", "preview_link", "find_in_reading", "find_family_references", "reading_references", "reading_queue", "reading_point", "saved_link_searches", "search_highlights", "reading_passages", "reading_delivery_targets", "reading_deliveries", "file_reading", "publish_reading", "read_link", "read_link_paragraphs", "ask_link", "fold_link", "fold_read", "translate_link", "tag_link", "edit_link", "mark_link", "add_highlight", "capture_page", "page_highlights", "page_highlight_save", "page_highlight_remove", "import_video_transcript", "link_digest", "refetch_link", "delete_link", "watch_add", "watch_list_preview", "watch_list", "watch_items", "watch_check", "page_changes", "page_update", "watch_dismiss", "watch_remove", "highlights_to_cards", "link_to_application", "resurface", "reading_plan", "list_tags", "media_download", "media_status", "media_cancel", "media_retry", "media_probe", "media_info", "media_subtitles", "media_audio_for_asr", "media_tools", "site_sessions", "site_login", "site_logout", "read_post", "media_delete", "link_video", "link_video_analyze", "link_video_search", "video_digest", "video_digest_read", "video_ask", "video_find", "video_frame", "video_digests", "audio_describe", "audio_match", "audio_find", "audio_timeline", "audio_measure", "map_site", "crawl_site", "crawl_status", "crawl_delete", "audio_realness", "audio_sheet", "audio_status", "listen_link", "listen_status", "listen_position", "listen_queue", "listen_delete",
  "proposal_open", "proposal_add", "proposal_ready", "proposal_list", "proposal_get", "proposal_decide", "proposal_undo", "proposal_document"];

let s, fixture;
before(async () => {
  s = await bootServer();
  fixture = await serveText(FIXTURE_ARTICLE);
});
after(async () => {
  await s.stop();
  await fixture.close();
});

test("tool list is public and complete, with Spanish synonyms", async () => {
  const r = await s.call("GET", "/api/agent/tools");
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.tools.map((t) => t.name), EXPECTED);
  assert.ok(r.body.instructions.length > 100);
  // the proposal tools are the family's, described once for every app
  for (const t of r.body.tools.filter((tool) => !tool.name.startsWith("proposal_"))) {
    assert.match(t.description, /\nSinónimos: /, `${t.name} has a Sinónimos line`);
    assert.ok(t.description.split("\n", 1)[0].length <= 110, `${t.name} has a short catalog headline`);
    assert.equal(t.inputSchema.type, "object");
    assert.ok(t.annotations && typeof t.annotations.readOnlyHint === "boolean");
  }
  assert.equal(r.body.tools.find((t) => t.name === "delete_link").annotations.destructiveHint, true);
  assert.match(r.body.instructions, /Favorite is a dedicated boolean state/);
  assert.match(r.body.tools.find((t) => t.name === "mark_link").description, /not a tag/);
  assert.equal(TOOLS.length, EXPECTED.filter((name) => !name.startsWith("proposal_")).length);
});

test("agent/call requires the bearer token from the data dir", async () => {
  assert.equal((await s.call("POST", "/api/agent/call", { name: "list_links", arguments: {} })).status, 401);
  assert.equal((await s.call("POST", "/api/agent/call", { name: "list_links", arguments: {} }, { Authorization: "Bearer nope" })).status, 401);
  const token = fs.readFileSync(path.join(s.dataDir, "mcp-token"), "utf8").trim();
  assert.equal(token, s.token);
  assert.ok(token.length >= 32 && !/\s/.test(token));
  const ok = await s.call("POST", "/api/agent/call", { name: "list_links", arguments: {} }, { Authorization: `Bearer ${token}` });
  assert.equal(ok.status, 200);
  assert.equal((await s.agent("nope", {})).status, 404);
});

test("the token is created once and kept across restarts, so a running bridge never goes stale", async () => {
  const { loadToken } = await import("../server/agent-routes.js");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "links-token-"));
  try {
    const first = loadToken(dir);
    assert.equal(loadToken(dir), first, "a second start adopts the token on disk");
    if (process.platform !== "win32") assert.equal(fs.statSync(path.join(dir, "mcp-token")).mode & 0o777, 0o600);
    fs.writeFileSync(path.join(dir, "mcp-token"), "short");
    const replaced = loadToken(dir);
    assert.notEqual(replaced, "short", "a corrupt or too short file gets a new token");
    assert.equal(loadToken(dir), replaced);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

let linkId;
test("save_link waits for the fetch and reports the real title", async () => {
  const r = await s.agent("save_link", { url: fixture.url, tags: ["ia"] });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.existing, false);
  assert.equal(r.body.fetch_status, "ok");
  assert.equal(r.body.title, "The Real Article Title");
  assert.equal(r.body.uri, `hoard://links/link/${r.body.id}`);
  linkId = r.body.id;
});

test("save_link is idempotent", async () => {
  const again = await s.agent("save_link", { url: `${fixture.url}?utm_source=x` });
  assert.equal(again.body.existing, true);
  assert.equal(again.body.id, linkId);
});

test("list_links and search_links", async () => {
  const listed = await s.agent("list_links", { state: "all" });
  assert.equal(listed.body.total, 1);
  const found = await s.agent("search_links", { q: "readability" });
  assert.equal(found.body.total, 1);
  const missed = await s.agent("search_links", { q: "zzz_no_match_zzz" });
  assert.equal(missed.body.total, 0);
});

test("read_link paginates by characters and never trusts the title", async () => {
  const first = await s.agent("read_link", { id: linkId, max_chars: 200 });
  assert.equal(first.status, 200);
  assert.equal(first.body.text.length, 200);
  assert.equal(first.body.has_more, true);
  const rest = await s.agent("read_link", { id: linkId, offset: 200, max_chars: 20000 });
  assert.equal(rest.body.has_more, false);
  assert.equal(first.body.total_chars, rest.body.total_chars);
  assert.equal(first.body.text.length + rest.body.text.length, rest.body.total_chars);
  const byUrl = await s.agent("read_link", { url: fixture.url, max_chars: 200 });
  assert.equal(byUrl.body.id, linkId);
  const missing = await s.agent("read_link", { id: "nope" });
  assert.equal(missing.status, 400);
});

test("tag_link adds and removes", async () => {
  const added = await s.agent("tag_link", { id: linkId, add: ["favorita", "leer-luego"] });
  assert.deepEqual(added.body.tags.sort(), ["favorita", "ia", "leer-luego"].sort());
  assert.equal(added.body.favorite, false);
  assert.match(added.body.state_hint, /mark_link/);
  const removed = await s.agent("tag_link", { id: linkId, remove: ["favorita"] });
  assert.ok(!removed.body.tags.includes("favorita"));
});

test("mark_link toggles read/archived/favorite", async () => {
  const read = await s.agent("mark_link", { id: linkId, state: "read" });
  assert.ok(read.body.read_at);
  const unread = await s.agent("mark_link", { id: linkId, state: "unread" });
  assert.equal(unread.body.read_at, null);
  const archived = await s.agent("mark_link", { id: linkId, state: "archived" });
  assert.equal(archived.body.archived, true);
  await s.agent("mark_link", { id: linkId, state: "archived", on: false });
  const fav = await s.agent("mark_link", { id: linkId, state: "favorite" });
  assert.equal(fav.body.favorite, true);
});

test("add_highlight stores a quote with a note", async () => {
  const h = await s.agent("add_highlight", { id: linkId, text: "fixture body text", note: "great line" });
  assert.equal(h.status, 200);
  assert.equal(h.body.note, "great line");
  const retry = await s.agent("add_highlight", { id: linkId, text: "fixture body text", note: "great line" });
  assert.equal(retry.body.id, h.body.id);
  assert.equal(retry.body.existing, true);
  const read = await s.agent("read_link", { id: linkId, max_chars: 200 });
  assert.equal(read.body.highlights.length, 1);
});

test("agent cannot save a fabricated quote as an article highlight", async () => {
  const invented = await s.agent("add_highlight", {
    id: linkId, text: "The moon is made of blue cheese", note: "invented quote",
  });
  assert.equal(invented.status, 400);
  assert.match(invented.body.error, /not found|no aparece/i);
  const read = await s.agent("read_link", { id: linkId });
  assert.equal(read.body.highlights.length, 1);
});

test("link_digest groups by site", async () => {
  const since = new Date(Date.now() - 3600_000).toISOString();
  const digest = await s.agent("link_digest", { since });
  assert.equal(digest.status, 200);
  assert.equal(digest.body.total, 1);
  assert.equal(digest.body.sites[0].links[0].id, linkId);
});

test("list_tags returns counts", async () => {
  const tags = await s.agent("list_tags", {});
  assert.ok(tags.body.tags.some((t) => t.tag === "ia"));
});

test("refetch_link re-downloads", async () => {
  const r = await s.agent("refetch_link", { id: linkId });
  assert.equal(r.status, 200);
  assert.equal(r.body.fetch_status, "ok");
});

test("delete_link is irreversible and reports 400/404 style resolution errors otherwise", async () => {
  const badRef = await s.agent("read_link", {});
  assert.equal(badRef.status, 400);
  const del = await s.agent("delete_link", { id: linkId });
  assert.equal(del.status, 200);
  assert.equal(del.body.deleted.id, linkId);
  const again = await s.agent("delete_link", { id: linkId });
  assert.equal(again.status, 400);
});

test("a context pack is as long as the caller asked for, not cut at the size of an ordinary answer", async () => {
  const text = Array.from({ length: 900 }, (_, i) => `Párrafo ${i} con bastante texto para ocupar sitio en el paquete.`).join("\n");
  const { createLink, applyFetchResult } = await import("../server/links.js");
  const { link } = createLink({ url: "https://example.test/pack", tags: [], note: "", source: "agent" });
  applyFetchResult(link.id, { title: "Largo", content_text: text, fetch_status: "ok", fetch_error: "", excerpt: "", word_count: 9000, kind: "article" });
  const { default: express } = await import("express");
  const { installAgentRoutes } = await import("../server/agent-routes.js");
  const app = express(); app.use(express.json()); installAgentRoutes(app, { token: "t" });
  const server = await new Promise((resolve) => { const l = app.listen(0, "127.0.0.1", () => resolve(l)); });
  try {
    const res = await fetch(`http://127.0.0.1:${server.address().port}/api/agent/call`, { method: "POST",
      headers: { "content-type": "application/json", authorization: "Bearer t" },
      body: JSON.stringify({ name: "context_pack", arguments: { ids: [link.id], detail: "full", budget_tokens: 12000 } }) });
    const pack = await res.json();
    assert.equal(res.status, 200);
    assert.ok(pack.text.length > 30000, String(pack.text?.length));
  } finally { server.closeAllConnections(); await new Promise((resolve) => server.close(resolve)); }
});
