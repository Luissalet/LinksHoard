import test from "node:test";
import fs from "node:fs";
import path from "node:path";
import { bootServer } from "./helpers.js";
import { db } from "../server/db.js";
import { createLink } from "../server/links.js";
import { digestDir } from "../server/videodigest.js";
import assert from "node:assert/strict";
import { digestRepositories, repositoryLayer } from "../server/digest-repositories.js";

const album = {
  media: "photos",
  post_text: "Prueba (https://github.com/Lab/Scene.git).",
  visual: [
    { idx: 1, ocr: "Texto: github.com/lab/scene/tree/main y https://github.com/studio/tools…" },
    { idx: 2, ocr: "github.com / studio /\nTools... y github.com/Lab/scene.", caption: "github.com/hallucinated/model" },
    { idx: 3, ocr: "github.com/studio/tools" },
  ],
};

test("a single repository keeps its post and photo evidence, never completes a clipped name", () => {
  const groups = digestRepositories(album);
  assert.equal(groups.length, 3);
  assert.equal(groups[0].url, "https://github.com/Lab/Scene");
  assert.deepEqual(groups[0].citations.map(c => c.ref), ["p0", "v1", "v2"]);
  assert.equal(groups[1].url, "https://github.com/studio/tools");
  assert.equal(groups[2].status, "truncated");
  assert.equal(groups[2].url, null);
  assert.equal(groups[2].citations[1].quote, "github.com / studio /\nTools...");
  const cut = digestRepositories(album, { from: 2, to: 2 });
  assert.equal(cut.length, 2);
  assert.ok(cut.every(row => row.citations.length === 1 && row.citations[0].photo === 2));
});

test("only literal host and complete owner/repo paths, preserving punctuation inside names", () => {
  const post_text = "evilgithub.com/a/b github.com.evil/a/b other.github.com/a/b me@github.com/a/b "
    + "not.example/github.com/a/b github.com/topics/image github.com/not--valid/path "
    + "github.com/user/repo@bad.example https://github.com/owner/ "
    + "(www.github.com/owner/2.5-demo_v1?tab=readme).";
  const groups = digestRepositories({ post_text });
  assert.deepEqual(groups.map(g => g.name), ["owner/2.5-demo_v1"]);
});

test("time slices use the actual representative frame, preserve cuts and skip generated descriptions", () => {
  const video = { visual: [
    { idx: 1, start: 0, end: 10, t: 4, ocr: "github.com/lab/first" },
    { idx: 2, start: 10, end: 20, t: 14.5, ocr: "github.com/lab/second …", caption: "github.com/one/two" },
  ] };
  const layer = repositoryLayer(video, { from: "0:10", to: 20 });
  assert.equal(layer.repositories.length, 1);
  assert.equal(layer.repositories[0].url, null);
  assert.equal(layer.repositories[0].citations[0].t_s, 14.5);
  assert.ok(repositoryLayer(album, {}, 100).truncated);
  assert.ok(repositoryLayer(null).unavailable);
  assert.deepEqual(repositoryLayer({}).repositories, []);
});

test("saved partial digest exposes identical citations over REST and the read-only agent", async () => {
  const server = await bootServer();
  try {
    const { link } = createLink({ url: "https://example.invalid/album" });
    const ts = new Date().toISOString();
    db().prepare("INSERT INTO link_digest (link_id, status, created_at, updated_at) VALUES (?, 'partial', ?, ?)")
      .run(link.id, ts, ts);
    const dir = digestDir(link.id);
    fs.mkdirSync(dir, { recursive: true });
    const saved = JSON.stringify(album);
    fs.writeFileSync(path.join(dir, "digest.json"), saved);
    const result = await server.agent("video_digest_read", { id: link.id, level: "repositories" });
    assert.equal(result.status, 200);
    const read = await server.call("GET", "/api/links/" + link.id + "/digest?level=repositories");
    assert.deepEqual(read.body.repositories, result.body.repositories);
    assert.equal(read.body.repositories.length, 3);
    assert.equal(fs.readFileSync(path.join(dir, "digest.json"), "utf8"), saved);
  } finally { await server.stop(); }
});
