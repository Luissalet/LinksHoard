import React, { useEffect, useState } from "react";
import { api } from "../api.js";
import { useApp } from "../App.jsx";
import { Empty, Page, useAction } from "../components/ui.jsx";

export default function Highlights() {
  const en = document.documentElement.lang.startsWith("en");
  const { notify } = useApp();
  const [run, copying] = useAction(notify);
  const [location] = useState(() => new URLSearchParams(window.location.hash.split("?")[1] || ""));
  const [q, setQ] = useState(location.get("q") || "");
  const [cursor, setCursor] = useState(() => Math.max(0, Math.floor(Number(location.get("cursor"))) || 0));
  const [editing, setEditing] = useState(null);
  const [note, setNote] = useState("");
  const [save, saving] = useAction(notify);
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let current = true;
    const timer = setTimeout(() => {
      api.highlights.search({ q, cursor }).then(
        (data) => { if (current) setResult(data); },
        () => { if (current) setFailed(true); },
      );
    }, q ? 180 : 0);
    return () => { current = false; clearTimeout(timer); };
  }, [q, cursor, attempt]);

  const loading = () => { setResult(null); setFailed(false); };
  const page = (offset) => { setEditing(null); loading(); setCursor(offset); };
  const copy = () => run(async () => {
    const { items } = await api.highlights.search({ q, cursor, format: "markdown" });
    await navigator.clipboard.writeText(items.map((item) => item.markdown).join("\n\n"));
  }, en ? "Highlights copied." : "Subrayados copiados.");
  const sourcePath = (id) => {
    const filters = new URLSearchParams({ q, cursor });
    const params = new URLSearchParams({ family: "1", from: `#/subrayados?${filters}` });
    return `#/highlight/${encodeURIComponent(id)}?${params}`;
  };
  const saveNote = async (event, item) => {
    event.preventDefault();
    const updated = await save(() => api.highlights.update(item.id, { note }), en ? "Note saved." : "Nota guardada.");
    if (!updated) return;
    setResult((current) => current && ({ ...current, items: current.items.map((row) => row.id === item.id ? { ...row, note: updated.note } : row) }));
    setEditing(null);
  };
  const label = en ? "Search highlights" : "Buscar subrayados";
  return (
    <Page title={en ? "Highlights" : "Subrayados"} actions={result?.items.length ? (
      <button className="btn" type="button" disabled={copying} onClick={copy}>
        {en ? "Copy page as Markdown" : "Copiar página en Markdown"}
      </button>
    ) : null}>
      <label className="mb-4 block max-w-xl">
        <span className="label">{label}</span>
        <input className="field" type="search" value={q}
          placeholder={en ? "Quote, note or article title" : "Cita, nota o título del artículo"}
          onChange={(event) => { setEditing(null); loading(); setCursor(0); setQ(event.target.value); }} />
      </label>
      {failed ? (
        <div role="alert" className="help flex flex-wrap items-center gap-2">
          {en ? "Could not load highlights." : "No se han podido cargar los subrayados."}
          <button type="button" className="btn" onClick={() => { loading(); setAttempt(attempt + 1); }}>
            {en ? "Retry" : "Reintentar"}
          </button>
        </div>
      ) : !result ? <p className="help" role="status">{en ? "Loading…" : "Cargando…"}</p> : !result.total ? (
        <Empty text={q
          ? (en ? "No highlights match this search." : "No hay subrayados que coincidan con la búsqueda.")
          : (en ? "Select text in a saved article to add your first highlight." : "Selecciona texto en un artículo guardado para añadir tu primer subrayado.")} />
      ) : (
        <>
          <p className="help mb-2" role="status">{cursor + 1}–{cursor + result.items.length} / {result.total}</p>
          <ul className="divide-y divide-[var(--line)]">
            {result.items.map((item) => (
              <li data-hoard-thing={`hoard://links/highlight/${item.id}`} data-hoard-type="quote" data-hoard-title={(item.text || "").slice(0, 80)} key={item.id} className="max-w-[70ch] py-3 [overflow-wrap:anywhere]">
                <a className="btn-link font-semibold" href={sourcePath(item.id)}>{item.title}</a>
                <blockquote className="mt-1 whitespace-pre-wrap">{item.text}</blockquote>
                {editing === item.id ? (
                  <form className="mt-2 flex flex-wrap items-end gap-2" onSubmit={(event) => saveNote(event, item)}>
                    <label className="block min-w-0 flex-1">
                      <span className="label">{en ? "Note for this highlight" : "Nota de este subrayado"}</span>
                      <input className="field" value={note} onChange={(event) => setNote(event.target.value)} />
                    </label>
                    <button className="btn btn-sm" type="submit" disabled={saving}>{en ? "Save note" : "Guardar nota"}</button>
                  </form>
                ) : (
                  <>
                    {item.note && <p className="help mt-1 whitespace-pre-wrap">{item.note}</p>}
                    <button type="button" className="btn-link mt-1" onClick={() => { setEditing(item.id); setNote(item.note); }}>
                      {en ? "Edit note" : "Editar nota"}
                    </button>
                  </>
                )}
              </li>
            ))}
          </ul>
          {(cursor > 0 || result.next_cursor !== null) && (
            <nav className="mt-3 flex flex-wrap gap-2" aria-label={en ? "Highlight pages" : "Páginas de subrayados"}>
              {cursor > 0 && <button className="btn" type="button" onClick={() => page(Math.max(0, cursor - 30))}>
                {en ? "Previous" : "Anterior"}
              </button>}
              {result.next_cursor !== null && <button className="btn" type="button" onClick={() => page(result.next_cursor)}>
                {en ? "Next" : "Siguiente"}
              </button>}
            </nav>
          )}
        </>
      )}
    </Page>
  );
}
