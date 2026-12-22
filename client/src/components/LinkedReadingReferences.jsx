import React, { useEffect, useRef, useState } from "react";
import { api } from "../api.js";
import { Section, useAction } from "./ui.jsx";

export default function LinkedReadingReferences({ linkId, en, notify }) {
  const [items, setItems] = useState(null);
  const [error, setError] = useState(false);
  const [q, setQ] = useState("");
  const [result, setResult] = useState(null);
  const [searching, setSearching] = useState(false);
  const [run, busy] = useAction(notify);
  const request = useRef(0);
  const msg = (english, spanish) => en ? english : spanish;

  const load = () => {
    setError(false);
    api.links.references(linkId).then((out) => setItems(out.items)).catch(() => setError(true));
  };
  useEffect(load, [linkId]);

  const search = async (event) => {
    event.preventDefault();
    const id = ++request.current;
    setSearching(true);
    setResult(null);
    try {
      const answer = await api.findFamilyReferences(q);
      if (id === request.current) setResult(answer);
    } catch {
      if (id === request.current) setResult({ available: false, items: [] });
    } finally { if (id === request.current) setSearching(false); }
  };

  const update = async (operation) => {
    const out = await run(operation);
    if (out) setItems(out.items);
  };

  const open = async (item) => {
    await run(async () => {
      const answer = await api.openFamily(item.uri, item.locator || undefined);
      if (!answer.ok || (!answer.opened && !answer.url)) throw new Error(msg("Could not open this item.", "No se ha podido abrir esta ficha."));
      if (!answer.opened) window.location.assign(answer.url);
    });
  };

  return (
    <Section className="mb-5" title={msg("Linked items", "Fichas vinculadas")}>
      {error ? <p className="help flex flex-wrap gap-2" role="alert">
        {msg("Could not load linked items.", "No se han podido cargar las fichas vinculadas.")}
        <button type="button" className="btn-link" onClick={load}>{msg("Retry", "Reintentar")}</button>
      </p> : items === null ? <p className="help" role="status">{msg("Loading linked items…", "Cargando fichas vinculadas…")}</p> : (
        <ul className="divide-y divide-[var(--line)]">
          {items.map((item) => <li key={item.id} className="flex flex-wrap items-center gap-2 py-2 [overflow-wrap:anywhere]">
            <button type="button" className="btn-link text-left" disabled={busy} onClick={() => open(item)}>{item.title}</button>
            <button type="button" className="btn btn-sm" disabled={busy} onClick={() => update(() => api.links.unlinkReference(linkId, item.id))}>
              {msg("Unlink", "Desvincular")}
            </button>
          </li>)}
        </ul>
      )}
      <form className="mt-2 flex flex-wrap items-end gap-2" onSubmit={search}>
        <label className="block min-w-0 flex-1">
          <span className="label">{msg("Search family memory", "Buscar en la memoria de la familia")}</span>
          <input type="search" className="field" placeholder={msg("Text or family address", "Texto o dirección de familia")} value={q}
            onChange={(event) => { request.current++; setQ(event.target.value); setResult(null); setSearching(false); }} />
        </label>
        <button type="submit" className="btn btn-sm" disabled={searching || !q.trim()}>{msg("Search", "Buscar")}</button>
      </form>
      {searching && <p className="help mt-2" role="status">{msg("Searching family memory…", "Buscando en la memoria de la familia…")}</p>}
      {result && (!result.available ? <p className="help mt-2" role="alert">{msg("Family memory is unavailable. Try again or paste an exact address.", "La memoria de la familia no responde. Reintenta o pega una dirección exacta.")}</p>
        : !result.items.length ? <p className="help mt-2" role="status">{msg("No matching items.", "No hay fichas que coincidan.")}</p> : (
          <ul className="mt-2 divide-y divide-[var(--line)]">
            {result.items.map((item) => {
              const linked = items?.some((saved) => saved.uri === item.uri && saved.locator === (item.locator || ""));
              return <li key={JSON.stringify([item.uri, item.locator])} className="py-2 [overflow-wrap:anywhere]">
                <button type="button" className="btn-link text-left font-semibold" disabled={busy} onClick={() => open(item)}>{item.title}</button>
                {item.snippet && <p className="help line-clamp-2">{item.snippet}</p>}
                <button type="button" className="btn btn-sm mt-1" disabled={busy || linked || items === null}
                  onClick={() => update(() => api.links.linkReference(linkId, item))}>
                  {linked ? msg("Linked", "Vinculada") : msg("Link item", "Vincular ficha")}
                </button>
              </li>;
            })}
          </ul>
        ))}
    </Section>
  );
}
