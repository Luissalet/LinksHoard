import React, { useEffect, useRef, useState } from "react";
import { api } from "../api.js";
import { Section, useAction } from "./ui.jsx";

export default function FindInReading({ linkId, en, notify, onOpen }) {
  const [q, setQ] = useState("");
  const [cursor, setCursor] = useState(0);
  const [result, setResult] = useState(null);
  const [failed, setFailed] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const [copy] = useAction(notify);
  const sequence = useRef(0);
  const input = useRef(null);
  useEffect(() => { input.current?.focus(); }, []);
  const msg = (english, spanish) => en ? english : spanish;

  const find = async (offset) => {
    const id = ++sequence.current;
    setWaiting(true);
    setFailed(false);
    try {
      const found = await api.links.find(linkId, { q, cursor: offset });
      if (id !== sequence.current) return;
      setCursor(offset);
      setResult(found);
    } catch { if (id === sequence.current) setFailed(true); }
    finally { if (id === sequence.current) setWaiting(false); }
  };

  return (
    <Section className="mb-5" title={msg("Find in text", "Buscar en el texto")}>
      <form className="flex flex-wrap items-end gap-2" onSubmit={(event) => {
        event.preventDefault();
        if (q.trim()) find(0);
      }}>
        <label className="block min-w-0 flex-1">
          <span className="label">{msg("Phrase in the reading", "Frase en la lectura")}</span>
          <input ref={input} type="search" className="field" value={q} onChange={(event) => {
            sequence.current++;
            setQ(event.target.value);
            setResult(null);
            setFailed(false);
            setWaiting(false);
          }} />
        </label>
        <button type="submit" className="btn btn-sm" disabled={!q.trim() || waiting}>{msg("Find", "Buscar")}</button>
      </form>
      {waiting && <p className="help mt-2" role="status">{msg("Looking in text…", "Buscando en el texto…")}</p>}
      {failed && <p className="help mt-2" role="alert">{msg("Could not search this reading. Try again.", "No se ha podido buscar en esta lectura. Reintenta.")}</p>}
      {result && !waiting && !failed && (
        <>
          <p className="help mt-2" role="status">{result.total
            ? msg(`${result.total} matching passages`, `${result.total} pasajes encontrados`)
            : msg("No passages match.", "No hay pasajes que coincidan.")}</p>
          <ul className="mt-1 divide-y divide-[var(--line)]">
            {result.items.map((item) => <li key={item.locator} className="py-2 [overflow-wrap:anywhere]">
              <button type="button" className="btn-link font-semibold" onClick={() => onOpen(item)}>
                {msg(`Paragraph ${item.number}`, `Párrafo ${item.number}`)}
                {item.lang && ` · ${item.lang.toUpperCase()}`}
              </button>
              <p className="help line-clamp-2">{item.excerpt}</p>
              <button type="button" className="btn-link" onClick={() => copy(
                () => navigator.clipboard.writeText(item.uri), msg("Address copied.", "Dirección copiada."),
              )}>{msg("Copy address", "Copiar dirección")}</button>
            </li>)}
          </ul>
          {(cursor > 0 || result.next_cursor !== null) && <div className="mt-2 flex flex-wrap gap-2">
            {cursor > 0 && <button className="btn btn-sm" type="button" onClick={() => find(Math.max(0, cursor - 12))}>{msg("Previous", "Anterior")}</button>}
            {result.next_cursor !== null && <button className="btn btn-sm" type="button" onClick={() => find(result.next_cursor)}>{msg("Next", "Siguiente")}</button>}
          </div>}
        </>
      )}
    </Section>
  );
}
