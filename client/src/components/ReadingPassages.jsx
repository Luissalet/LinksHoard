import React from "react";

export default function ReadingPassages({ en, items, failed, busy, onRetry, onOpen, onRemove }) {
  if (failed) return (
    <p className="help flex flex-wrap items-center gap-2" role="alert">
      {en ? "Could not load passages." : "No se han podido cargar los pasajes."}
      <button type="button" className="btn btn-sm" onClick={onRetry}>{en ? "Retry" : "Reintentar"}</button>
    </p>
  );
  if (!items) return <p className="help" role="status">{en ? "Loading passages…" : "Cargando pasajes…"}</p>;
  if (!items.length) return (
    <p className="help">{en ? "Select text or add a paragraph or highlight below." : "Selecciona texto o añade un párrafo o subrayado de abajo."}</p>
  );
  return (
    <ol className="divide-y divide-[var(--line)]">
      {items.map((item, index) => (
        <li key={item.id} className="py-2">
          <blockquote className="whitespace-pre-wrap [overflow-wrap:anywhere]">{item.excerpt}</blockquote>
          <div className="mt-1 flex flex-wrap gap-2">
            <button type="button" className="btn btn-sm" onClick={() => onOpen(item)}>
              {en ? `Open source of passage ${index + 1}` : `Ir al origen del pasaje ${index + 1}`}
            </button>
            <button type="button" className="btn btn-sm" disabled={busy} onClick={() => onRemove(item.id)}>
              {en ? `Remove passage ${index + 1}` : `Quitar pasaje ${index + 1}`}
            </button>
          </div>
        </li>
      ))}
    </ol>
  );
}
