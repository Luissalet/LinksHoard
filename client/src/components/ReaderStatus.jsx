import React from "react";

export default function ReaderStatus({ failure, retry }) {
  const en = document.documentElement.lang.startsWith("en");
  if (!failure) return <p className="help p-8" role="status">{en ? "Loading…" : "Cargando…"}</p>;
  const missing = failure.status === 404;
  return (
    <section className="mx-auto max-w-[900px] p-8" role="alert">
      <h1 className="mb-3 text-xl font-semibold">{missing
        ? (en ? "This item is no longer available" : "Este elemento ya no está")
        : (en ? "Could not load this item" : "No se ha podido cargar este elemento")}</h1>
      <div className="flex flex-wrap gap-2">
        {!missing && <button type="button" className="btn" onClick={retry}>{en ? "Retry" : "Reintentar"}</button>}
        <a className="btn" href="#/todo">{en ? "All links" : "Todos los enlaces"}</a>
      </div>
    </section>
  );
}
