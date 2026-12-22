import { every } from "../../../server/hoard-commons/fast.js";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../api.js";
import { L } from "../lang.js";
import { Ic } from "./icons.jsx";

export const FOLD_LEVELS = [
  { level: 1, label: ["Entero", "Whole"], hint: ["El texto entero", "The whole text"] },
  { level: 2, label: ["Frases", "Sentences"], hint: ["Las frases clave, literales", "The key sentences, word for word"] },
  { level: 3, label: ["Clave", "Key"], hint: ["La idea de cada sección y por qué importa", "Each section's idea and why it matters"] },
  { level: 4, label: ["Secciones", "Sections"], hint: ["Una línea por sección", "One line per section"] },
  { level: 5, label: ["Temas", "Topics"], hint: ["Mapa de temas", "Map of topics"] },
];
const GEN_STATUS = {
  none: ["Lo escribe el modelo una vez y queda guardado", "The model writes it once and it is kept"],
  stale: ["El texto ha cambiado desde el último resumen", "The text changed since the last summary"],
  running: ["Escribiendo", "Writing"], partial: ["Quedó a medias", "It was left halfway"], failed: ["No se ha podido escribir", "Could not write it"], interrupted: ["Se interrumpió", "It was interrupted"],
};

/** Link to the original page at a passage (text fragment), when the original is a web page. */
function originalAt(link, text) {
  if (link.kind !== "article" || !text) return link.url;
  return `${link.url.split("#")[0]}#:~:text=${encodeURIComponent(text.split(/\s+/).slice(0, 8).join(" "))}`;
}

function Notes({ notes }) {
  if (!notes?.length) return null;
  return <ul className="fold-notes">{notes.map((n) => <li key={n.highlight_id}><mark>{n.text.length > 160 ? `${n.text.slice(0, 160)}…` : n.text}</mark>{n.note && <span> {n.note}</span>}</li>)}</ul>;
}

function Item({ ctx, pid, text, children, noteText }) {
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState("");
  const save = async (e) => { e.preventDefault(); if (await ctx.onAddNote(pid, noteText || ctx.passage(pid), value.trim())) { setValue(""); setOpen(false); } };
  return <div className="fold-item par">
    <button type="button" className="fold-open" onClick={() => ctx.onOpen(pid)} title={L("Abrir este párrafo en el texto entero", "Open this paragraph in the whole text")}>{children}</button>
    <span className="fold-item-tools quita">
      <button type="button" className="h-btn h-btn-0 h-btn-s h-btn-i" onClick={() => setOpen(!open)} title={L("Añadir nota", "Add a note")} aria-label={L("Añadir nota", "Add a note")}><Ic n="message" /></button>
      <a className="h-btn h-btn-0 h-btn-s h-btn-i" href={originalAt(ctx.link, text)} target="_blank" rel="noreferrer" title={L("Abrir en el original", "Open in the original")} aria-label={L("Abrir en el original", "Open in the original")}><Ic n="link" /></a>
    </span>
    {open && <form className="fila nota-f" onSubmit={save}>
      <input className="h-campo" autoFocus maxLength={2000} value={value} onChange={(e) => setValue(e.target.value)} onKeyDown={(e) => { if (e.key === "Escape") setOpen(false); }} placeholder={L("Tu nota sobre este pasaje", "Your note about this passage")} aria-label={L("Nota", "Note")} />
      <button type="submit" className="h-btn" disabled={!value.trim()}>{L("Guardar", "Save")}</button>
    </form>}
  </div>;
}

/** Levels 2-5 of a link's fold. Every item opens its paragraph in the full text (level 1); notes stay with their passage. */
export default function FoldView({ link, level, lang, notify, onOpen, onAddNote, reloadKey }) {
  const [doc, setDoc] = useState(null);
  const [error, setError] = useState("");
  const [starting, setStarting] = useState(false);
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const load = useCallback(async () => {
    try { const out = await api.links.fold(link.id, lang); if (alive.current) { setDoc(out); setError(""); } }
    catch (e) { if (alive.current) setError(e.message); }
  }, [link.id, lang]);
  useEffect(() => { load(); }, [load, reloadKey, link.article_source.version]);
  const running = doc?.generation.status === "running";
  useEffect(() => {
    if (!running) return undefined;
    return every(3000, load, { first: false });
  }, [running, load]);
  const generate = async (force = false) => {
    setStarting(true);
    try { await api.links.foldStart(link.id, { lang, force }); await load(); }
    catch (e) { notify({ kind: "error", text: e.message }); } finally { if (alive.current) setStarting(false); }
  };

  if (error) return <p role="alert" className="mal">{error}</p>;
  if (!doc) return <p className="h-carga">{L("Resumiendo", "Folding")}</p>;
  const pIndex = new Map(doc.paragraphs.map((p) => [p.id, p]));
  const firstBody = (s) => s.paragraph_ids.find((id) => id !== s.heading_paragraph_id) || s.paragraph_ids[0];
  const passage = (pid) => (pIndex.get(pid)?.text || "").slice(0, 300);
  const sectionTitle = (s) => s.title || L(`Sección ${s.index}`, `Section ${s.index}`);
  const gen = doc.generation, generated = level >= 3;
  const hasGenerated = doc.sections.some((s) => s.key || s.line) || doc.themes.length > 0;
  const ctx = { link: doc.link, onOpen, onAddNote, passage };
  const refs = L("Referencias", "References");
  const head = (s) => <h3 className="fold-title"><button type="button" className="fold-open" onClick={() => onOpen(firstBody(s))}>{sectionTitle(s)}</button></h3>;
  const count = (n) => (n === 1 ? L("1 nota", "1 note") : L(`${n} notas`, `${n} notes`));

  return <section className="fold-view" aria-live="polite" data-fold-level={level}>
    {generated && gen.status !== "done" && <div className="fold-generate">
      <p className={running ? "h-carga" : ""}>{L(...GEN_STATUS[gen.status] || ["", ""])}{gen.error ? ` (${gen.error})` : ""}{running && gen.progress ? ` ${gen.progress.done}/${gen.progress.total}` : ""}</p>
      {!running && <button type="button" className="h-btn h-btn-1" onClick={() => generate(false)} disabled={starting}>{gen.status === "none" ? L("Escribir el resumen", "Write the summary") : gen.status === "stale" ? L("Escribirlo de nuevo", "Write it again") : L("Terminarlo", "Finish it")}</button>}
    </div>}
    {level === 2 && doc.sections.map((s) => <article key={s.id} className="fold-section" id={`fold-${s.id}`}>
      {head(s)}
      {s.references ? <p className="pie">{refs}</p> : s.sentences.map((x) => <Item ctx={ctx} key={`${x.start}`} pid={x.paragraph_id} text={x.text} noteText={x.text}><span>{x.text}</span></Item>)}
      <Notes notes={s.notes} />
    </article>)}
    {level === 3 && hasGenerated && doc.sections.map((s) => <article key={s.id} className="fold-section" id={`fold-${s.id}`}>
      {head(s)}
      {s.references ? <p className="pie">{refs}</p> : s.key ? <Item ctx={ctx} pid={s.key.paragraph_id} text={passage(s.key.paragraph_id)}>
        <span className="medio">{s.key.idea}</span>{s.key.why && <span className="fold-why"> {s.key.why}</span>}
      </Item> : <p className="pie">{L("Falta", "Missing")}</p>}
      <Notes notes={s.notes} />
    </article>)}
    {level === 4 && hasGenerated && <ol className="fold-lines">
      {doc.sections.map((s) => <li key={s.id} id={`fold-${s.id}`}>
        <Item ctx={ctx} pid={firstBody(s)} text={passage(firstBody(s))}><strong>{sectionTitle(s)}</strong>{": "}{s.references ? refs : s.line || L("falta", "missing")}</Item>
        {s.notes.length > 0 && <span className="pie">{count(s.notes.length)}</span>}
      </li>)}
    </ol>}
    {level === 5 && doc.themes.length > 0 && <div className="fold-themes">
      {doc.themes.map((t) => {
        const notes = doc.sections.filter((s) => t.section_ids.includes(s.id)).reduce((n, s) => n + s.notes.length, 0);
        return <article key={t.id} className="fold-section">
          <h3 className="fold-title">{t.title}</h3>
          <p>{t.summary}</p>
          <p className="pie">{t.section_ids.map((sid) => doc.sections.find((x) => x.id === sid)).filter(Boolean).map((s, i) => <React.Fragment key={s.id}>{i > 0 && ", "}<button type="button" className="enl" onClick={() => onOpen(firstBody(s))} title={s.line || ""}>{sectionTitle(s)}</button></React.Fragment>)}{notes > 0 && `, ${count(notes)}`}</p>
        </article>;
      })}
    </div>}
    {doc.loose_notes.length > 0 && <div className="mt-4"><p className="pie">{L("Notas de otra versión del texto", "Notes from another version of the text")}</p><Notes notes={doc.loose_notes} /></div>}
    {generated && gen.status === "done" && <p className="pie">{L("Escrito por un modelo", "Written by a model")}{gen.model ? ` (${gen.model})` : ""} <button type="button" className="enl" onClick={() => generate(true)} disabled={starting}>{L("Volver a escribirlo", "Write it again")}</button></p>}
  </section>;
}
