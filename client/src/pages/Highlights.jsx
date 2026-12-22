import React, { useEffect, useState } from "react";
import { api } from "../api.js";
import { useApp } from "../App.jsx";
import { L } from "../lang.js";
import { formatDate } from "../format.js";
import { asThing } from "../gestures.js";
import { Page, useAction } from "../components/ui.jsx";

/** Every highlight, under the page it comes from. */
export default function Highlights() {
  const { notify } = useApp();
  const [run, copying] = useAction(notify);
  const [location] = useState(() => new URLSearchParams(window.location.hash.split("?")[1] || ""));
  const [q, setQ] = useState(location.get("q") || "");
  const [cursor, setCursor] = useState(() => Math.max(0, Math.floor(Number(location.get("cursor"))) || 0));
  const [save] = useAction(notify);
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let current = true;
    const timer = setTimeout(() => {
      api.highlights.search({ q, cursor }).then((data) => { if (current) { setResult(data); setFailed(false); } }, () => { if (current) setFailed(true); });
    }, q ? 180 : 0);
    return () => { current = false; clearTimeout(timer); };
  }, [q, cursor, attempt]);
  const copy = () => run(async () => {
    const { items } = await api.highlights.search({ q, cursor, format: "markdown" });
    await navigator.clipboard.writeText(items.map((item) => item.markdown).join("\n\n"));
  }, L("Subrayados copiados", "Highlights copied"));
  const path = (id) => `#/highlight/${encodeURIComponent(id)}?${new URLSearchParams({ family: "1", from: `#/subrayados?${new URLSearchParams({ q, cursor })}` })}`;
  const saveNote = async (item, note) => {
    const updated = await save(() => api.highlights.update(item.id, { note }));
    if (updated) setResult((now) => now && ({ ...now, items: now.items.map((row) => (row.id === item.id ? { ...row, note: updated.note } : row)) }));
  };
  const pages = [];
  for (const item of result?.items || []) { if (pages.at(-1)?.id === item.link_id) pages.at(-1).items.push(item); else pages.push({ id: item.link_id, title: item.title, items: [item] }); }

  return (
    <Page title={L("Subrayados", "Highlights")} actions={<>
      <input className="h-campo" style={{ width: 240 }} type="search" value={q} placeholder={L("Cita, nota o título", "Quote, note or title")} aria-label={L("Buscar subrayados", "Search highlights")} onChange={(event) => { setCursor(0); setQ(event.target.value); }} />
      <button className="h-btn no-m" type="button" disabled={copying || !result?.items.length} onClick={copy}>{L("Copiar en Markdown", "Copy as Markdown")}</button></>}>
      {failed ? <div className="h-vacio" role="alert"><b>{L("No se han podido cargar", "Could not load them")}</b><button type="button" className="h-btn" onClick={() => { setFailed(false); setAttempt(attempt + 1); }}>{L("Reintentar", "Retry")}</button></div>
        : !result ? null : !result.total ? <div className="h-vacio"><b>{q ? L("Nada con esas palabras", "Nothing with those words") : L("Sin subrayados", "No highlights")}</b>{!q && <span>{L("Selecciona texto en una página guardada", "Select text in a saved page")}</span>}</div>
        : <>
          {pages.map((page) => <section key={page.items[0].id} className="sec citas">
            <header><h2><a href={`#/link/${page.id}?from=%23%2Fsubrayados`}>{page.title}</a></h2></header>
            <ul>{page.items.map((item) => (
              <li key={item.id} className="cita-l par" {...asThing("highlight", item.id, item.text.slice(0, 80), "quote")} tabIndex={0}>
                <a href={path(item.id)}><blockquote>{item.text}</blockquote></a>
                <div><textarea key={item.note} className="h-campo suave notas" rows={1} defaultValue={item.note} placeholder={L("Añadir nota", "Add a note")} aria-label={L("Nota de este subrayado", "Note for this highlight")}
                  onBlur={(e) => { if (e.target.value !== item.note) saveNote(item, e.target.value); }} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); e.currentTarget.blur(); } }} />
                  <span className="t3 f0">{formatDate(item.created_at)}</span></div>
              </li>))}</ul>
          </section>)}
          {(cursor > 0 || result.next_cursor !== null) && <nav className="fila paginas" aria-label={L("Páginas de subrayados", "Highlight pages")}>
            <span className="t3 num">{cursor + 1} {L("a", "to")} {cursor + result.items.length} {L("de", "of")} {result.total}</span>
            <button className="h-btn h-btn-s" type="button" disabled={cursor === 0} onClick={() => setCursor(Math.max(0, cursor - 30))}>{L("Anterior", "Previous")}</button>
            <button className="h-btn h-btn-s" type="button" disabled={result.next_cursor === null} onClick={() => setCursor(result.next_cursor)}>{L("Siguiente", "Next")}</button>
          </nav>}
        </>}
    </Page>
  );
}
