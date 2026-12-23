// What a sound and a video look like before opening them: the wave of any audio, a still of any video or picture, every video of the library
// with its film strip and its chapters, and one video ready to be watched and read at once. ffmpeg makes each wave and still once; they are
// kept under <data>/looks by the file's path, size and date, so a file that changes is looked at again.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { db, dataDir } from "./db.js";
import * as links from "./links.js";
import * as listen from "./listen.js";
import * as media from "./media.js";
import * as video from "./videoinsight.js";
import * as digest from "./videodigest.js";
import { resolveSource } from "./sentidos-tools.js";
import { runProcess } from "./hoard-commons/media.js";

const RATE = 2000;                 // enough for the outline of a voice or a song; an hour is 14 MB of samples for a moment
export const POINTS = 400;
const AT_ONCE = 2;
const fail = (message, status) => Object.assign(new Error(message), { status });

// ---------------------------------------------------------------------------
// made once, two at a time
// ---------------------------------------------------------------------------

const making = new Map();
const waiting = [];
let running = 0;
function turn(work) {
  return new Promise((resolve, reject) => {
    const go = () => { running += 1; work().then(resolve, reject).finally(() => { running -= 1; waiting.shift()?.(); }); };
    if (running < AT_ONCE) go(); else waiting.push(go);
  });
}

async function once(file, tail, make) {
  let stat;
  try { stat = fs.statSync(file); } catch { throw fail("El archivo ya no está en su sitio.", 404); }
  const dir = path.join(dataDir(), "looks");
  const dest = path.join(dir, `${crypto.createHash("sha1").update(`${path.resolve(file)}|${stat.size}|${Math.round(stat.mtimeMs)}`).digest("hex")}-${tail}`);
  if (fs.existsSync(dest)) return dest;
  if (!making.has(dest)) {
    fs.mkdirSync(dir, { recursive: true });
    making.set(dest, turn(async () => {
      const ffmpeg = await media.resolveTool("ffmpeg");
      if (!ffmpeg?.found) throw fail("Falta ffmpeg.", 424);
      const part = `${dest}.part`;
      try { await make(ffmpeg.command, part); fs.renameSync(part, dest); } finally { fs.rmSync(part, { force: true }); }
      return dest;
    }).finally(() => making.delete(dest)));
  }
  return making.get(dest);
}

/** The outline of raw 16-bit samples: the loudest of each stretch, 0 to 100 over the loudest of all. */
export function outline(samples, points = POINTS) {
  const n = Math.min(points, samples.length), out = new Array(n).fill(0);
  for (let i = 0; i < samples.length; i++) { const k = Math.min(n - 1, Math.floor((i * n) / samples.length)), v = Math.abs(samples[i]); if (v > out[k]) out[k] = v; }
  const top = Math.max(1, ...out);
  return out.map((v) => Math.round((v * 100) / top));
}

/** { seconds, peaks: [0..100] } of an audio or of the sound of a video. */
export async function waveOf(file) {
  const kept = await once(file, "wave.json", async (command, part) => {
    const raw = `${part}.raw`;
    try {
      const r = await runProcess(command, ["-hide_banner", "-loglevel", "error", "-nostdin", "-i", file, "-vn", "-ac", "1", "-ar", String(RATE), "-f", "s16le", "-y", raw], { timeoutMs: 10 * 60_000 });
      const bytes = r.code === 0 && fs.existsSync(raw) ? fs.readFileSync(raw) : Buffer.alloc(0);
      if (bytes.length < 2) throw fail("Ese archivo no tiene sonido.", 422);
      const samples = new Int16Array(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length - (bytes.length % 2)));
      fs.writeFileSync(part, JSON.stringify({ seconds: Math.round((samples.length / RATE) * 100) / 100, peaks: outline(samples) }));
    } finally { fs.rmSync(raw, { force: true }); }
  });
  return JSON.parse(fs.readFileSync(kept, "utf8"));
}

/** A small JPEG that stands for a video (a moment after the start, never the black first frame) or for a picture. */
export function stillOf(file, { width = 480, seconds = 0 } = {}) {
  return once(file, `${width}.jpg`, async (command, part) => {
    const picture = /\.(jpe?g|png|webp|gif|avif|bmp|heic)$/i.test(file);
    for (const seek of [picture ? [] : ["-ss", String(Math.min(8, (seconds || 10) * 0.12))], []]) {
      await runProcess(command, ["-hide_banner", "-loglevel", "error", "-nostdin", ...seek, "-i", file, "-frames:v", "1", "-vf", `scale='min(${width},iw)':-2`, "-q:v", "4", "-c:v", "mjpeg", "-f", "image2", "-y", part], { timeoutMs: 60_000 });
      if (fs.existsSync(part) && fs.statSync(part).size > 0) return;
    }
    throw fail("Ese archivo no tiene imagen.", 422);
  });
}

// ---------------------------------------------------------------------------
// the videos of the library
// ---------------------------------------------------------------------------

/** Up to `max` pictures that go through the whole video, evenly in time: [{ at, url }]. */
export function evenly(frames, seconds, max = 12) {
  if (frames.length <= max) return frames;
  const total = seconds || frames[frames.length - 1].at || 1, out = [];
  for (let i = 0; i < max; i++) {
    const want = ((i + 0.5) * total) / max;
    const near = frames.reduce((a, b) => (Math.abs(b.at - want) < Math.abs(a.at - want) ? b : a));
    if (!out.includes(near)) out.push(near);
  }
  return out;
}

const strip = (id, seconds, max) => evenly(db().prepare("SELECT idx, t_s FROM link_frames WHERE link_id = ? ORDER BY t_s").all(id).map((f) => ({ at: f.t_s, url: `/api/links/${id}/frames/${f.idx}` })), seconds, max);

const said = (model) => ({ about: model?.summary?.tldr || "", points: model?.summary?.key_points || [],
  chapters: (model?.chapters || []).map((c) => ({ at: c.start, to: c.end, title: c.title || "", about: c.summary || "" })) });

function shape(row, { max = 12 } = {}) {
  const m = video.getMedia(row.id), d = digest.listDigests({ id: row.id })[0] || null;
  const model = d && ["done", "partial"].includes(d.status) ? digest.readModel(row.id) : null;
  const seconds = m?.duration || model?.duration || d?.duration_s || 0;
  const photos = d?.photos ? (model?.visual || []).filter((v) => v.file).slice(0, max).map((v, i) => ({ at: i, url: `/api/links/${row.id}/digest/files/${v.file}` })) : null;
  return {
    link_id: row.id, uri: `hoard://links/link/${row.id}`, title: row.title || row.url, url: row.url, site: row.site || "", saved_at: row.saved_at, seconds, photos: d?.photos || 0,
    text: d ? { status: d.status, stage: d.stage, error: d.error, login: d.login } : { status: "none" },
    heard: { status: m?.transcript_status || "none", words: m?.transcript_text ? m.transcript_text.split(/\s+/).filter(Boolean).length : 0 }, working: ["queued", "running"].includes(m?.status),
    file: Boolean(m?.source_path && fs.existsSync(m.source_path)), ...said(model), strip: photos || strip(row.id, seconds, max),
  };
}

/** Every video of the library, the newest first, also those nobody has turned into text yet. */
export function listVideos({ limit = 100 } = {}) {
  return db().prepare(`SELECT l.id, l.title, l.url, l.site, l.saved_at FROM links l WHERE l.kind = 'video' OR l.id IN (SELECT link_id FROM link_digest)
    OR l.id IN (SELECT link_id FROM link_frames) ORDER BY COALESCE((SELECT created_at FROM link_digest d WHERE d.link_id = l.id), l.saved_at) DESC LIMIT ?`)
    .all(Math.max(1, Math.min(300, Number(limit) || 100))).map((row) => shape(row));
}

/** One video to watch and read at once: its file, its strip, its chapters and what is said, line by line. Null when the link is unknown. */
export function videoPage(id) {
  const link = links.getLink(id);
  if (!link) return null;
  const out = shape(link, { max: 10 });
  const lines = db().prepare("SELECT idx, start_s, end_s, text FROM link_segments WHERE link_id = ? ORDER BY idx").all(id).map((s) => ({ n: s.idx, at: s.start_s, to: s.end_s, text: s.text }));
  return { ...out, lines, play: out.file ? `/api/links/${id}/video/play` : "" };
}

// ---------------------------------------------------------------------------
// routes
// ---------------------------------------------------------------------------

const TYPES = { ".mp4": "video/mp4", ".m4v": "video/mp4", ".mov": "video/quicktime", ".webm": "video/webm", ".mkv": "video/x-matroska", ".mp3": "audio/mpeg", ".m4a": "audio/mp4", ".wav": "audio/wav", ".ogg": "audio/ogg", ".opus": "audio/ogg", ".flac": "audio/flac" };

export function installMediaViewRoutes(app) {
  const wave = (find) => async (req, res, next) => {
    try {
      const file = await find(req);
      if (!file) return res.status(404).json({ error: "Todavía no hay audio." });
      return res.set("Cache-Control", "private, max-age=600").json(await waveOf(file));
    } catch (e) { return next(e); }
  };
  app.get("/api/links/:id/listen/wave", wave((req) => listen.listenAudioFile(req.params.id)));
  app.get("/api/media/:id/wave", wave((req) => media.fileOf(req.params.id, req.query.i ?? 0).path));
  app.get("/api/links/:id/video/wave", wave((req) => { const file = video.getMedia(req.params.id)?.source_path; return file && fs.existsSync(file) ? file : null; }));
  app.get("/api/sentidos/wave", wave(async (req) => (await resolveSource({ path: req.query.path, id: req.query.id })).path));

  app.get("/api/media/:id/still", async (req, res, next) => {
    try {
      const file = await stillOf(media.fileOf(req.params.id, req.query.i ?? 0).path, { seconds: media.getDownload(req.params.id)?.duration || 0 });
      res.sendFile(file, { dotfiles: "allow", headers: { "Content-Type": "image/jpeg", "Cache-Control": "private, max-age=3600", "X-Content-Type-Options": "nosniff" } }, (error) => { if (error && !res.headersSent) next(error); });
    } catch (e) { next(e); }
  });

  app.get("/api/videos", (req, res, next) => { try { res.json({ videos: listVideos({ limit: req.query.limit }) }); } catch (e) { next(e); } });
  app.get("/api/links/:id/video/page", (req, res, next) => {
    try { const out = videoPage(req.params.id); return out ? res.json(out) : res.status(404).json({ error: "No existe." }); } catch (e) { return next(e); }
  });
  // the video itself; sendFile answers ranges, so the player can go to any moment
  app.get("/api/links/:id/video/play", (req, res) => {
    const file = video.getMedia(req.params.id)?.source_path;
    if (!file || !fs.existsSync(file)) return res.status(404).json({ error: "No está el archivo del vídeo." });
    return res.sendFile(path.resolve(file), { dotfiles: "allow", headers: { "Content-Type": TYPES[path.extname(file).toLowerCase()] || "application/octet-stream", "Cache-Control": "private, no-cache", "X-Content-Type-Options": "nosniff" } },
      (error) => { if (error && !res.headersSent) res.status(404).json({ error: "No está el archivo del vídeo." }); });
  });
}
