import React, { useEffect, useRef, useState } from "react";
import { api } from "../api.js";
import { L } from "../lang.js";
import { useAction } from "./ui.jsx";
import { Ic } from "./icons.jsx";

/** The paragraphs that say it, in the text and in its translations; each one opens in place. */
export default function FindInReading({ linkId, notify, onOpen }) {
  const [q, setQ] = useState("");
  const [cursor, setCursor] = useState(0);
  const [result, setResult] = useState(null);
  const [failed, setFailed] = useState(false);
  const [copy] = useAction(notify);
  const sequence = useRef(0), input = useRef(null);
  useEffect(() => { input.current?.focus(); }, []);

  const find = async (text, offset) => {
    const id = ++sequence.current;
    setFailed(false);
    if (!text.trim()) { setResult(null); return; }
    try {
      const found = await api.links.find(linkId, { q: text, cursor: offset });
      if (id !== sequence.current) return;
      setCursor(offset); setResult(found);
    } catch { if (id === sequence.current) setFailed(true); }
  };
  useEffect(() => { const t = setTimeout(() => find(q, 0), 180); return () => clearTimeout(t); }, [q]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <section aria-label={L("Buscar en el texto", "Find in the text")}>
      <form onSubmit={(event) => { event.preventDefault(); if (result?.items.length) onOpen(result.items[0]); else find(q, 0); }}>
        <input ref={input} type="search" className="h-campo" placeholder={L("Palabra o frase", "Word or phrase")} aria-label={L("Frase en la lectura", "Phrase in the reading")} value={q} onChange={(event) => setQ(event.target.value)} />
      </form>
      {failed && <p className="mal mt-2" role="alert">{L("No se ha podido buscar", "Could not search")}</p>}
      {result && !failed && (
        <>
          <p className="t3 f1 mt-2" role="status">{result.total ? result.total === 1 ? L("1 párrafo", "1 paragraph") : L(`${result.total} párrafos`, `${result.total} paragraphs`) : L("No está en el texto", "It is not in the text")}</p>
          <ul>
            {result.items.map((item) => <li key={item.locator} className="h-linea hallado" onClick={(e) => { if (!e.target.closest("button")) onOpen(item); }}>
              <button type="button" className="enl num" aria-label={L(`Párrafo ${item.number}`, `Paragraph ${item.number}`)} onClick={() => onOpen(item)}>{item.number}</button>
              <span className="crece dos">{item.lang && <span className="h-ins">{item.lang.toUpperCase()}</span>} {item.excerpt}</span>
              <button type="button" className="h-btn h-btn-0 h-btn-s h-btn-i quita" title={L("Copiar dirección", "Copy address")} aria-label={L("Copiar dirección", "Copy address")} onClick={() => copy(() => navigator.clipboard.writeText(item.uri), L("Dirección copiada", "Address copied"))}><Ic n="copiar" /></button>
            </li>)}
          </ul>
          {(cursor > 0 || result.next_cursor !== null) && <div className="fila mt-2">
            <button className="h-btn h-btn-s" type="button" disabled={cursor === 0} onClick={() => find(q, Math.max(0, cursor - 12))}>{L("Anterior", "Previous")}</button>
            <button className="h-btn h-btn-s" type="button" disabled={result.next_cursor === null} onClick={() => find(q, result.next_cursor)}>{L("Siguiente", "Next")}</button>
          </div>}
        </>
      )}
    </section>
  );
}
