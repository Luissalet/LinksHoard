// Read-only evidence from stored OCR and the source post. Generated descriptions are never evidence.
import { clock, isPhotos, parseTime } from "./digest-core.js";

// Only the literal GitHub host, never a lookalike or a URL inside another URL's path.
// Permit spacing around a slash (including a wrapped line), never infer missing characters.
const ADDRESS = /(?<![\p{L}\p{N}_.@\/\\-])(?:https?:\/\/)?(?:www\.)?github\.com\s*\/\s*([a-z0-9-]{1,39})\s*\/\s*([a-z0-9_.-]{1,108})([ \t]*(?:…|\.{2,}))?(?=$|[\s/?#),;:!'"‘’“”>\]}*])/giu;
const RESERVED = new Set("about account apps collections contact customers enterprise events explore features issues login marketplace new notifications orgs organizations pricing pulls search security settings signup sponsors topics trending users".split(" "));

export function digestRepositories(model, { from = null, to = null } = {}) {
  const groups = new Map();
  function scan(text, source) {
    for (const match of String(text || "").matchAll(ADDRESS)) {
      const [, owner, raw, tail] = match;
      if (RESERVED.has(owner.toLowerCase()) || /(^-|-$|--)/.test(owner)) continue;
      const clipped = Boolean(tail) || /\.{2,}$/.test(raw);
      const project = raw.replace(/\.+$/, "").replace(/\.git$/i, "");
      if (!project || project.length > 100 || project === "." || project === "..") continue;
      const name = owner + "/" + project;
      const status = clipped ? "truncated" : "complete";
      const key = status + ":" + name.toLowerCase();
      if (!groups.has(key)) {
        groups.set(key, { name, status, url: clipped ? null : "https://github.com/" + name, citations: [] });
      }
      groups.get(key).citations.push({ ...source, quote: match[0] });
    }
  }

  const lo = from == null ? null : parseTime(from);
  const hi = to == null ? null : parseTime(to);
  if (lo == null && hi == null) scan(model.post_text, { ref: "p0", label: "Texto de la publicación" });
  for (const frame of model.visual || []) {
    if (!frame.ocr) continue;
    const ref = "v" + frame.idx;
    const file = /^frames\/v\d{3}\.jpg$/.test(frame.file) ? frame.file : undefined;
    if (isPhotos(model)) {
      if (frame.idx < (lo ?? 1) || frame.idx > (hi ?? Infinity)) continue;
      scan(frame.ocr, { ref, file, photo: frame.idx, label: "Foto " + frame.idx });
    } else {
      if (frame.end <= (lo ?? 0) || frame.start >= (hi ?? Infinity)) continue;
      const time = frame.t ?? frame.start;
      scan(frame.ocr, { ref, file, t_s: time, label: clock(time) });
    }
  }
  return [...groups.values()].sort((a, b) => a.status.localeCompare(b.status));
}

export function repositoryLayer(model, range, maxChars = 0) {
  if (!model) return { repositories: [], text: "No está disponible el modelo del digest.", unavailable: true };
  const groups = digestRepositories(model, range);
  const repositories = [];
  let text = groups.length ? "Referencias de GitHub sin verificar" : "Sin referencias de GitHub en el texto y el OCR disponibles.";
  for (const group of groups) {
    const title = group.url || (group.name + "… (recortada)");
    const item = { ...group, citations: [] };
    for (const citation of group.citations) {
      const line = (item.citations.length ? "" : "\n\n" + title) + "\n" + citation.label + " · " + citation.quote;
      if (maxChars && text.length + line.length > maxChars) {
        return { repositories, text: text + "\n[… pide un tramo con from/to]", truncated: true };
      }
      if (!item.citations.length) repositories.push(item);
      item.citations.push(citation);
      text += line;
    }
  }
  return { repositories, text };
}
