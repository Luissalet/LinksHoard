// On Windows a console program launched by a process without a console opens a terminal on the desktop. Every launch of Links' own
// code therefore hides its window, except the two the person asks for: the sign-in browser and «show in folder».
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { TOOLS } from "../server/agent-tools.js";

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const VENDORED = /(^|[\\/])(hoard-commons|node_modules)([\\/]|$)/;
const LAUNCH = /(?<![.\w])(spawn|spawnSync|spawnFn|exec|execSync|execFile|execFileSync|fork)\(/g;

function sources(dir, ext) {
  return fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true }).flatMap((e) => {
    const rel = path.join(dir, e.name);
    if (VENDORED.test(rel)) return [];
    return e.isDirectory() ? sources(rel, ext) : ext.test(e.name) ? [rel] : [];
  });
}

/** The text of a call from its opening parenthesis to the matching one. */
function callAt(text, open) {
  let depth = 0;
  for (let i = open; i < text.length; i++) {
    if (text[i] === "(") depth++;
    else if (text[i] === ")" && --depth === 0) return text.slice(open, i + 1);
  }
  return text.slice(open);
}

test("every launch from Node hides its window, and what is meant to be seen is listed here", () => {
  const seen = [];
  for (const file of [...sources("server", /\.m?js$/), ...sources("scripts", /\.m?js$/)]) {
    const text = fs.readFileSync(path.join(ROOT, file), "utf8");
    if (!/["'](?:node:)?child_process["']/.test(text)) continue;
    // only named imports: a launch under another name would get past the check below
    assert.doesNotMatch(text, /import\(["'](?:node:)?child_process|require\(["'](?:node:)?child_process|import \* as \w+ from ["'](?:node:)?child_process/, file);
    for (const m of text.matchAll(LAUNCH)) {
      const call = callAt(text, m.index + m[0].length - 1);
      if (/windowsHide:\s*true/.test(call) && !/detached:\s*true/.test(call)) continue;
      seen.push(file.replaceAll("\\", "/") + (/windowsHide:\s*!visible/.test(call) ? " (sign-in window)" : /windowsHide:\s*false/.test(call) ? " (file manager)" : " ?" + call.slice(0, 80)));
    }
  }
  assert.deepEqual(seen.sort(), ["server/media.js (file manager)", "server/site-login.js (sign-in window)"]);
});

test("the Python side launches programs only through its hidden runner", () => {
  for (const file of [...sources("sentidos", /\.py$/), ...sources("server", /\.py$/)]) {
    if (file.endsWith("_proc.py")) continue;
    const text = fs.readFileSync(path.join(ROOT, file), "utf8");
    assert.doesNotMatch(text, /^\s*(?:import|from)\s+subprocess\b|__import__\(["']subprocess|os\.(?:system|popen|startfile)\(|create_subprocess_/m, file);
  }
  assert.match(fs.readFileSync(path.join(ROOT, "sentidos", "_proc.py"), "utf8"), /CREATE_NO_WINDOW/);
});

test("a tool that can put a window on the desktop declares it", () => {
  const opens = TOOLS.filter((t) => /\b(startLogin|revealDownload)\b/.test(String(t.run))).map((t) => t.name);
  const declared = TOOLS.filter((t) => t.annotations.opensWindow).map((t) => t.name);
  assert.deepEqual(declared, opens);
  assert.deepEqual(declared, ["site_login"]);
  assert.match(TOOLS.find((t) => t.name === "site_login").description, /OPENS A WINDOW/);
});
