import React, { useEffect, useState } from "react";
import { api } from "../api.js";
import { L } from "../lang.js";
import { useAction } from "./ui.jsx";
import { Ic } from "./icons.jsx";

/** Puts the page in a collection that exists, or in a new one. */
export default function CollectionPicker({ linkId, notify, onClose }) {
  const [items, setItems] = useState(null);
  const [failed, setFailed] = useState(false);
  const [name, setName] = useState("");
  const [run, busy] = useAction(notify);
  const load = () => { setFailed(false); api.collections().then((out) => setItems(out.items)).catch(() => setFailed(true)); };
  useEffect(load, []);
  const add = async (id) => {
    const out = await run(async () => { const collection = id ? { id } : await api.createCollection({ name }); return api.changeCollection(collection.id, linkId, "add"); });
    if (!out) return;
    notify({ kind: "ok", text: L(`En «${out.name}»`, `In “${out.name}”`), undo: () => api.changeCollection(out.id, linkId, "remove") });
    onClose();
  };
  if (failed) return <p role="alert">{L("No se han podido cargar las colecciones", "Could not load the collections")} <button type="button" className="enl" onClick={load}>{L("Reintentar", "Retry")}</button></p>;
  if (!items) return <p className="h-carga" role="status">{L("Cargando", "Loading")}</p>;
  return (
    <>
      {items.length > 0 && <ul className="elegir">{items.map((item) => <li key={item.id}><button type="button" className="h-fila" disabled={busy} onClick={() => add(item.id)}><Ic n="coleccion" /><span className="h-crece">{item.name}</span><small>{item.count}</small></button></li>)}</ul>}
      <form className="fila mt-3" onSubmit={(event) => { event.preventDefault(); if (name.trim()) add(null); }}>
        <input className="h-campo" autoFocus={!items.length} placeholder={L("Nueva colección", "New collection")} aria-label={L("Nombre de la colección", "Collection name")} value={name} onChange={(event) => setName(event.target.value)} />
        <button type="submit" className="h-btn h-btn-1" disabled={busy || !name.trim()}>{L("Crear y añadir", "Create and add")}</button>
      </form>
    </>
  );
}
