// Where each highlight is in the text. A highlight keeps only its words, as the browser selected them, so any run of spaces in it
// matches any run of spaces in the text; one that is no longer there has no mark.
const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export function findMarks(text, highlights) {
  const marks = [];
  for (const h of highlights) {
    const words = h.text.trim().split(/\s+/);
    if (!words[0]) continue;
    let at = -1, length = 0;
    const plain = text.indexOf(h.text);
    if (plain >= 0) { at = plain; length = h.text.length; }
    else { const found = new RegExp(words.map(escape).join("\\s+"), "u").exec(text); if (found) { at = found.index; length = found[0].length; } }
    if (at >= 0) marks.push({ id: h.id, start: at, end: at + length, note: h.note, color: h.color || "", proposed: !!h.proposed });
  }
  return marks.sort((a, b) => a.start - b.start || b.end - a.end);
}

/** A paragraph cut by its marks: [{ text, mark? }]. Where two overlap, the one that started first keeps the words. */
export function slices(paragraph, marks) {
  const out = [];
  let at = paragraph.start;
  for (const mark of marks) {
    const from = Math.max(at, mark.start), to = Math.min(paragraph.end, mark.end);
    if (to <= from) continue;
    if (from > at) out.push({ text: paragraph.text.slice(at - paragraph.start, from - paragraph.start) });
    out.push({ text: paragraph.text.slice(from - paragraph.start, to - paragraph.start), mark });
    at = to;
  }
  if (at < paragraph.end || !out.length) out.push({ text: paragraph.text.slice(at - paragraph.start) });
  return out;
}
