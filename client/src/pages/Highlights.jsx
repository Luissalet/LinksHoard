import React, { useEffect, useState } from "react";
import { api } from "../api.js";
import { useApp } from "../App.jsx";
import { Empty, Page, useAction } from "../components/ui.jsx";

export default function Highlights() {
  const en = document.documentElement.lang.startsWith("en");
  const { notify } = useApp();
  const [run, copying] = useAction(notify);
  const [q, setQ] = useState("");
  const [cursor, setCursor] = useState(0);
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
  const page = (offset) => { loading(); setCursor(offset); };
  const copy = () => run(async () => {
    const { items } = await api.highlights.search({ q, cursor, format: "markdown" });
    await navigator.clipboard.writeText(items.map((item) => item.markdown).join("\n\n"));
  }, en ? "Highlights copied." : "Subrayados copiados.");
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
          onChange={(event) => { loading(); setCursor(0); setQ(event.target.value); }} />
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
              <li key={item.id} className="max-w-[70ch] py-3 [overflow-wrap:anywhere]">
                <a className="btn-link font-semibold" href={`#/highlight/${encodeURIComponent(item.id)}?family=1`}>{item.title}</a>
                <blockquote className="mt-1 whitespace-pre-wrap">{item.text}</blockquote>
                {item.note && <p className="help mt-1 whitespace-pre-wrap">{item.note}</p>}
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
