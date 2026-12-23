// The wave of a sound, the still of a video, the videos of the library and one video to watch and read (server/media-view.js).
import { test, before, after, afterEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { bootServer, serveText, waitFetched, tempDir, FIXTURE_ARTICLE } from "./helpers.js";
import { until } from "./fake-hub.js";
import { outline, evenly, waveOf, stillOf } from "../server/media-view.js";
import * as video from "../server/videoinsight.js";

const SKIP = spawnSync("ffmpeg", ["-version"], { windowsHide: true }).status === 0 ? false : "ffmpeg is not installed";
let work, clip, tone;

before(() => {
  work = tempDir(); clip = path.join(work, "clip.mp4"); tone = path.join(work, "tone.wav");
  if (SKIP) return;
  const make = (...args) => assert.equal(spawnSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", ...args], { windowsHide: true }).status, 0);
  make("-f", "lavfi", "-i", "color=c=red:s=320x180:r=10:d=6", "-f", "lavfi", "-i", "color=c=blue:s=320x180:r=10:d=6", "-f", "lavfi", "-i", "sine=frequency=440:duration=12", "-filter_complex", "[0:v][1:v]concat=n=2:v=1[v]", "-map", "[v]", "-map", "2:a", "-pix_fmt", "yuv420p", clip);
  make("-f", "lavfi", "-i", "aevalsrc='if(lt(t,2),0.02,0.8)*sin(2*PI*200*t)':d=4:s=8000", tone);
});
after(() => fs.rmSync(work, { recursive: true, force: true }));
afterEach(() => video.setSttProvider(null));

test("the outline keeps the loudest of each stretch and a strip goes evenly through the video", () => {
  assert.deepEqual(outline(Int16Array.from([0, 100, -200, 10, 5, -5]), 3), [50, 100, 3]);
  assert.deepEqual(outline(Int16Array.from([7]), 3), [100]);
  const frames = [0, 1, 2, 3, 50, 99].map((at) => ({ at, url: String(at) }));
  assert.equal(evenly(frames, 100, 12), frames);
  assert.deepEqual(evenly(frames, 100, 3).map((f) => f.at), [3, 50, 99]);
});

test("a wave and a still are made once and made again when the file changes", { skip: SKIP }, async () => {
  const s = await bootServer();
  try {
    const wave = await waveOf(tone);
    assert.equal(wave.seconds, 4);
    assert.equal(wave.peaks.length, 400);
    assert.ok(Math.max(...wave.peaks.slice(0, 190)) < 10 && Math.min(...wave.peaks.slice(210)) > 60, "quiet first, loud after");
    const still = await stillOf(clip, { seconds: 12 });
    assert.deepEqual([...fs.readFileSync(still).subarray(0, 2)], [0xff, 0xd8]);
    assert.equal(await stillOf(clip, { seconds: 12 }), still);
    const later = new Date(Date.now() + 5000);
    fs.utimesSync(clip, later, later);
    assert.notEqual(await stillOf(clip, { seconds: 12 }), still);
    await assert.rejects(stillOf(tone), /no tiene imagen/);
    await assert.rejects(waveOf(path.join(work, "nada.mp3")), { status: 404 });
  } finally { await s.stop(); }
});

test("a video of the library is listed with its strip and opens with its file and its words", { skip: SKIP, timeout: 90_000 }, async () => {
  const s = await bootServer(), page = await serveText(FIXTURE_ARTICLE);
  try {
    video.setSttProvider(async () => ({ ok: true, language: "es", via: "x", text: "Uno. Dos.", segments: [{ start_s: 0.5, end_s: 3, text: "Uno." }, { start_s: 7, end_s: 9, text: "Dos." }] }));
    const { id } = (await s.call("POST", "/api/links", { url: page.url })).body;
    await waitFetched(s, id);
    assert.deepEqual((await s.call("GET", "/api/videos")).body.videos, []);
    assert.equal((await s.call("GET", `/api/links/${id}/video/play`)).status, 404);
    await s.call("POST", `/api/links/${id}/video/analyze`, { path: clip });
    await until(async () => ["done", "partial"].includes((await s.call("GET", `/api/links/${id}/video`)).body.status), 60_000);
    const [one] = (await s.call("GET", "/api/videos")).body.videos;
    assert.equal(one.link_id, id);
    assert.ok(one.seconds > 11 && one.strip.length > 0 && one.file);
    assert.deepEqual([one.text.status, one.heard, one.chapters], ["none", { status: "done", words: 2 }, []]);
    const opened = (await s.call("GET", `/api/links/${id}/video/page`)).body;
    assert.deepEqual(opened.lines.map((l) => [l.at, l.text]), [[0.5, "Uno."], [7, "Dos."]]);
    const part = await fetch(`${s.base}${opened.play}`, { headers: { Range: "bytes=0-99" } });
    assert.deepEqual([part.status, part.headers.get("content-type"), (await part.arrayBuffer()).byteLength], [206, "video/mp4", 100]);
    assert.equal((await s.call("GET", `/api/sentidos/wave?path=${encodeURIComponent(clip)}`)).body.peaks.length, 400);
    assert.equal((await s.call("GET", `/api/links/${id}/video/wave`)).body.peaks.length, 400);
    assert.equal((await s.call("GET", "/api/links/nada/video/wave")).status, 404);
    assert.equal((await s.call("GET", "/api/links/nada/video/page")).status, 404);
  } finally { await page.close(); await s.stop(); }
});
