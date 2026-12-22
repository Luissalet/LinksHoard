import React, { useEffect, useRef, useState } from "react";
import { api } from "../api.js";
import { L } from "../lang.js";
import { Section, useAction } from "./ui.jsx";
import { Ic } from "./icons.jsx";

/** What the person tied to this page by hand, from any app, and the search that ties more. */
export default function LinkedReadingReferences({ linkId, notify }) {
  const [items, setItems] = useState(null);
  const [error, setError] = useState(false);
  const [q, setQ] = useState("");
  const [result, setResult] = useState(null);
  const [searching, setSearching] = useState(false);
  const [run, busy] = useAction(notify);
  const request = useRef(0);
  const load = () => { setError(false); api.links.references(linkId).then((out) => setItems(out.items)).catch(() => setError(true)); };
  useEffect(load, [linkId]);

  const search = async (event) => {
    event.preventDefault();
    const id = ++request.current;
    setSearching(true); setResult(null);
    try { const answer = await api.findFamilyReferences(q); if (id === request.current) setResult(answer); }
    catch { if (id === request.current) setResult({ available: false, items: [] }); }
    finally { if (id === request.current) setSearching(false); }
  };
  const update = async (operation) => { const out = await run(operation); if (out) setItems(out.items); };
  const open = (item) => run(async () => {
    const answer = await api.openFamily(item.uri, item.locator || undefined);
    if (!answer.ok || (!answer.opened && !answer.url)) throw new Error(L("No se ha podido abrir", "Could not open it"));
    if (!answer.opened) window.location.assign(answer.url);
  });
  const thing = (item) => ({ "data-hoard-thing": item.uri, "data-hoard-title": item.title, tabIndex: 0 });

  return (
    <Section title={L("Unido a mano", "Tied by hand")}>
      {error ? <p role="alert">{L("No se ha podido cargar", "Could not load it")} <button type="button" className="enl" onClick={load}>{L("Reintentar", "Retry")}</button></p>
        : items === null ? <p className="h-carga" role="status">{L("Cargando", "Loading")}</p> : items.length > 0 && <ul className="mb-2">
          {items.map((item) => <li key={item.id} className="h-linea" {...thing(item)}><Ic n="link" />
            <button type="button" className="enl crece izq" disabled={busy} onClick={() => open(item)}>{item.title}</button>
            <button type="button" className="h-btn h-btn-0 h-btn-s h-btn-i quita" disabled={busy} title={L("Desvincular", "Unlink")} aria-label={L(`Desvincular ${item.title}`, `Unlink ${item.title}`)} onClick={() => update(() => api.links.unlinkReference(linkId, item.id))}><Ic n="cerrar" /></button>
          </li>)}
        </ul>}
      <form className="fila" onSubmit={search}>
        <input type="search" className="h-campo" placeholder={L("Buscar en la memoria o pegar una dirección", "Search the memory or paste an address")} aria-label={L("Buscar en la memoria de la familia", "Search the family memory")} value={q}
          onChange={(event) => { request.current++; setQ(event.target.value); setResult(null); setSearching(false); }} />
        <button type="submit" className="h-btn" disabled={searching || !q.trim()}>{L("Buscar", "Search")}</button>
      </form>
      {searching && <p className="h-carga mt-2" role="status">{L("Buscando en la memoria", "Searching the memory")}</p>}
      {result && (!result.available ? <p className="mt-2" role="alert">{L("La memoria no contesta. Con una dirección exacta también vale.", "The memory does not answer. An exact address works too.")}</p>
        : !result.items.length ? <p className="t3 mt-2" role="status">{L("Nada con esas palabras", "Nothing with those words")}</p> : (
          <ul className="mt-2">
            {result.items.map((item) => {
              const linked = items?.some((saved) => saved.uri === item.uri && saved.locator === (item.locator || ""));
              return <li key={JSON.stringify([item.uri, item.locator])} className="h-linea" {...thing(item)}>
                <span className="crece"><button type="button" className="enl izq" disabled={busy} onClick={() => open(item)}>{item.title}</button>{item.snippet && <span className="t3 f1 dos">{item.snippet}</span>}</span>
                <button type="button" className="h-btn h-btn-s" disabled={busy || linked || items === null} onClick={() => update(() => api.links.linkReference(linkId, item))}>{linked ? L("Unida", "Tied") : L("Unir", "Tie")}</button>
              </li>;
            })}
          </ul>
        ))}
    </Section>
  );
}
