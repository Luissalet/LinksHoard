import React, { useEffect, useState } from "react";
import { api } from "../api.js";
import { useAction } from "./ui.jsx";
import { useCopilotRefresh } from "../useCopilotRefresh.js";

export default function SavedSearches({ filters, en, notify }) {
  const [items, setItems] = useState([]);
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [sheet, setSheet] = useState(false);
  const [name, setName] = useState("");
  const [run, busy] = useAction(notify);
  const msg = (english, spanish) => en ? english : spanish;

  const load = React.useCallback(() => {
    setFailed(false);
    setLoading(true);
    api.savedSearches().then(({ items }) => setItems(items))
      .catch(() => setFailed(true)).finally(() => setLoading(false));
  }, []);
  useEffect(load, [load]);
  useCopilotRefresh(load);

  const save = async (event) => {
    event.preventDefault();
    const item = await run(() => api.saveSearch({ ...filters, name }));
    if (!item) return;
    setItems((rows) => rows.some((row) => row.id === item.id) ? rows : [...rows, item]);
    setSheet(false);
    setName("");
  };

  const remove = async (id) => {
    const result = await run(() => api.removeSearch(id));
    if (result) setItems(result.items);
  };

  return (
    <section className="mb-4" aria-label={msg("Saved searches", "Búsquedas guardadas")}>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn btn-sm" aria-expanded={sheet} onClick={() => {
          if (!sheet) setName(filters.q || filters.tag || filters.site);
          setSheet(!sheet);
        }}>{msg("Save search", "Guardar búsqueda")}</button>
        {items.map((item) => <a key={item.id} className="btn btn-sm max-w-full [overflow-wrap:anywhere]" href={item.path}>{item.name}</a>)}
      </div>
      {sheet && <form className="mt-2 flex flex-wrap items-end gap-2" onSubmit={save}>
        <label className="block min-w-0">
          <span className="label">{msg("Search name", "Nombre de la búsqueda")}</span>
          <input className="field" autoFocus value={name} onChange={(event) => setName(event.target.value)} />
        </label>
        <button type="submit" className="btn btn-sm btn-primary" disabled={busy || !name.trim()}>{msg("Save", "Guardar")}</button>
      </form>}
      {loading && <p className="help mt-1" role="status">{msg("Loading saved searches…", "Cargando búsquedas guardadas…")}</p>}
      {failed && <p className="help mt-1 flex flex-wrap gap-2" role="alert">
        {msg("Could not load searches.", "No se han podido cargar las búsquedas.")}
        <button type="button" className="btn-link" onClick={load}>{msg("Retry", "Reintentar")}</button>
      </p>}
      {items.length > 0 && <details className="mt-2">
        <summary className="help cursor-pointer">{msg("Manage searches", "Gestionar búsquedas")}</summary>
        <ul className="mt-1">
          {items.map((item) => <li key={item.id} className="flex flex-wrap items-center gap-2 py-1">
            <span className="[overflow-wrap:anywhere]">{item.name}</span>
            <button type="button" className="btn-link" disabled={busy} onClick={() => remove(item.id)}>
              {msg(`Remove ${item.name}`, `Quitar ${item.name}`)}
            </button>
          </li>)}
        </ul>
      </details>}
    </section>
  );
}
