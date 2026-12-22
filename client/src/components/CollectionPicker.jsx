import React, { useEffect, useState } from "react";
import { api } from "../api.js";
import { Section, useAction } from "./ui.jsx";

export default function CollectionPicker({ linkId, en, notify }) {
  const [items, setItems] = useState(null);
  const [failed, setFailed] = useState(false);
  const [id, setId] = useState("");
  const [name, setName] = useState("");
  const [added, setAdded] = useState(null);
  const [run, busy] = useAction(notify);
  const msg = (english, spanish) => en ? english : spanish;
  const load = () => {
    setFailed(false);
    api.collections().then((out) => setItems(out.items)).catch(() => setFailed(true));
  };
  useEffect(load, []);
  return (
    <Section className="mb-5" title={msg("Add to collection", "Añadir a colección")}>
      {failed ? <p className="help flex flex-wrap gap-2" role="alert">
        {msg("Could not load collections.", "No se han podido cargar las colecciones.")}
        <button type="button" className="btn-link" onClick={load}>{msg("Retry", "Reintentar")}</button>
      </p> : items === null ? <p className="help" role="status">{msg("Loading collections…", "Cargando colecciones…")}</p> : (
        <form className="flex flex-wrap items-end gap-2" onSubmit={async (event) => {
          event.preventDefault();
          const out = await run(async () => {
            const collection = id ? items.find((item) => item.id === id) : await api.createCollection({ name });
            if (!id) setItems((previous) => [collection, ...previous]);
            setId(collection.id);
            return api.changeCollection(collection.id, linkId, "add");
          });
          if (out) { setAdded(out); setName(""); }
        }}>
          {items.length > 0 && <label className="block min-w-0">
            <span className="label">{msg("Collection", "Colección")}</span>
            <select className="field max-w-full" value={id} onChange={(event) => { setId(event.target.value); setAdded(null); }}>
              <option value="">{msg("New collection", "Nueva colección")}</option>
              {items.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select>
          </label>}
          {!id && <label className="block min-w-0">
            <span className="label">{msg("Collection name", "Nombre de la colección")}</span>
            <input className="field" value={name} onChange={(event) => setName(event.target.value)} />
          </label>}
          <button type="submit" className="btn btn-primary" disabled={busy || (!id && !name.trim())}>{msg("Add reading", "Añadir lectura")}</button>
        </form>
      )}
      {added && <p className="help mt-2" role="status">
        {msg("Reading added. ", "Lectura añadida. ")}<a className="btn-link" href={added.path}>{msg("Open collection", "Abrir colección")}</a>
      </p>}
    </Section>
  );
}
