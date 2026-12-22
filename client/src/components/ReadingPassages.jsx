import React from "react";
import { L } from "../lang.js";
import { Ic } from "./icons.jsx";

/** The passages gathered to send elsewhere, in order. */
export default function ReadingPassages({ items, failed, busy, onRetry, onOpen, onRemove }) {
  if (failed) return <p role="alert">{L("No se han podido cargar los pasajes", "Could not load the passages")} <button type="button" className="enl" onClick={onRetry}>{L("Reintentar", "Retry")}</button></p>;
  if (!items) return <p className="h-carga" role="status">{L("Cargando", "Loading")}</p>;
  if (!items.length) return <p className="t3">{L("Selecciona texto y pulsa «Pasaje», o usa el + de cada párrafo", "Select text and press “Passage”, or use each paragraph's +")}</p>;
  return (
    <ol className="pasajes">
      {items.map((item, i) => (
        <li key={item.id} className="h-linea">
          <span className="t3 num orden">{i + 1}</span>
          <button type="button" className="crece pasaje" title={L("Ir a su sitio en el texto", "Go to its place in the text")} aria-label={L(`Ir al origen del pasaje ${i + 1}`, `Open source of passage ${i + 1}`)} onClick={() => onOpen(item)}>{item.excerpt}</button>
          <button type="button" className="h-btn h-btn-0 h-btn-s h-btn-i quita" disabled={busy} title={L("Quitar", "Remove")} aria-label={L(`Quitar pasaje ${i + 1}`, `Remove passage ${i + 1}`)} onClick={() => onRemove(item.id)}><Ic n="cerrar" /></button>
        </li>
      ))}
    </ol>
  );
}
