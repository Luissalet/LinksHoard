import React, { useCallback, useEffect, useState } from "react";
import { api } from "../api.js";
import { L } from "../lang.js";
import { Dialogo, Field, useAction } from "./ui.jsx";
import { Ic } from "./icons.jsx";
import { useCopilotRefresh } from "../useCopilotRefresh.js";

/** The searches kept by name, one click away. `naming` opens the box that keeps the one in sight. */
export default function SavedSearches({ filters, notify, naming, onNamed }) {
  const [items, setItems] = useState([]);
  const [failed, setFailed] = useState(false);
  const [name, setName] = useState("");
  const [run, busy] = useAction(notify);
  const load = useCallback(() => { setFailed(false); api.savedSearches().then((out) => setItems(out.items)).catch(() => setFailed(true)); }, []);
  useEffect(load, [load]);
  useCopilotRefresh(load);
  useEffect(() => { if (naming) setName(filters.q || filters.tag || filters.site); }, [naming]); // eslint-disable-line react-hooks/exhaustive-deps

  const save = async (event) => {
    event.preventDefault();
    const item = await run(() => api.saveSearch({ ...filters, name }), L("Búsqueda guardada", "Search saved"));
    if (!item) return;
    setItems((rows) => (rows.some((row) => row.id === item.id) ? rows : [...rows, item]));
    onNamed();
  };
  const remove = async (id) => { const result = await run(() => api.removeSearch(id)); if (result) setItems(result.items); };

  return (
    <>
      {failed && <p className="h-aviso" role="alert"><span className="h-crece">{L("No se han podido cargar las búsquedas", "Could not load the searches")}</span><button type="button" className="h-btn h-btn-0 h-btn-s" onClick={load}>{L("Reintentar", "Retry")}</button></p>}
      {items.length > 0 && <ul className="busquedas" aria-label={L("Búsquedas guardadas", "Saved searches")}>
        {items.map((item) => <li key={item.id}><a className="corta" href={item.path}><Ic n="buscar" />{item.name}</a>
          <button type="button" className="h-btn h-btn-0 h-btn-s h-btn-i quita" disabled={busy} title={L("Quitar", "Remove")} aria-label={L(`Quitar ${item.name}`, `Remove ${item.name}`)} onClick={() => remove(item.id)}><Ic n="cerrar" /></button></li>)}
      </ul>}
      {naming && <Dialogo title={L("Guardar esta búsqueda", "Save this search")} onClose={onNamed}>
        <form className="form" onSubmit={save}>
          <Field label={L("Nombre", "Name")}><input className="h-campo" autoFocus value={name} onChange={(event) => setName(event.target.value)} /></Field>
          <div className="h-pie"><button type="button" className="h-btn" onClick={onNamed}>{L("Cancelar", "Cancel")}</button><button type="submit" className="h-btn h-btn-1" disabled={busy || !name.trim()}>{L("Guardar", "Save")}</button></div>
        </form>
      </Dialogo>}
    </>
  );
}
