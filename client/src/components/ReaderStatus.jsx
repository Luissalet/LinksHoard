import React from "react";
import { L } from "../lang.js";

export default function ReaderStatus({ failure, retry, back = "#/todo" }) {
  if (!failure) return <p className="h-vacio" role="status">{L("Cargando", "Loading")}</p>;
  const missing = failure.status === 404;
  return (
    <div className="h-vacio" role="alert">
      <b>{missing ? L("Esto ya no está", "This is gone") : L("No se ha podido cargar", "Could not load it")}</b>
      <span className="fila">
        {!missing && <button type="button" className="h-btn" onClick={retry}>{L("Reintentar", "Retry")}</button>}
        <a className="h-btn" href={back}>{L("Volver", "Back")}</a>
      </span>
    </div>
  );
}
