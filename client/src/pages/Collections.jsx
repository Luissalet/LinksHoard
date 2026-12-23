import React, { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../api.js";
import { Empty, Page, useAction } from "../components/ui.jsx";
import { useApp } from "../App.jsx";
import ContextPack from "../components/ContextPack.jsx";
import { useCopilotRefresh } from "../useCopilotRefresh.js";

export default function Collections({ collectionId }) {
  const { notify } = useApp();
  const en = document.documentElement.lang.startsWith("en");
  const msg = (english, spanish) => en ? english : spanish;
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [editing, setEditing] = useState(false);
  const [run, busy] = useAction(notify);
  const panel = useRef(null);

  const load = useCallback(async () => {
    setError(null);
    try { setData(await (collectionId ? api.collection(collectionId) : api.collections())); }
    catch (error) { setError(error); }
  }, [collectionId]);
  useEffect(() => { load(); }, [load]);
  useCopilotRefresh(load);
  useEffect(() => {
    if (collectionId && data?.id) panel.current?.focus({ preventScroll: true });
  }, [collectionId, data?.id]);

  const submit = async (event) => {
    event.preventDefault();
    const out = await run(() => collectionId
      ? api.editCollection(collectionId, { name, description }) : api.createCollection({ name, description }));
    if (!out) return;
    if (collectionId) { setData(out); setEditing(false); }
    else window.location.hash = out.path;
  };

  const rename = () => { setName(data.name); setDescription(data.description); setEditing(true); };
  const collectionsTitle = msg("Collections", "Colecciones");
  const form = (
    <form className="panel mb-4 grid max-w-xl gap-2" onSubmit={submit}>
      <label className="block">
        <span className="label">{msg("Collection name", "Nombre de la colección")}</span>
        <input className="field" value={name} onChange={(event) => setName(event.target.value)} />
      </label>
      <label className="block">
        <span className="label">{msg("Description", "Descripción")}</span>
        <input className="field" value={description} onChange={(event) => setDescription(event.target.value)} />
      </label>
      <div className="flex flex-wrap gap-2">
        <button type="submit" className="btn btn-primary" disabled={busy || !name.trim()}>
          {collectionId ? msg("Save changes", "Guardar cambios") : msg("Create collection", "Crear colección")}
        </button>
        {collectionId && <button type="button" className="btn" onClick={() => setEditing(false)}>{msg("Cancel edit", "Cancelar edición")}</button>}
      </div>
    </form>
  );

  if (error || !data) return (
    <Page title={collectionsTitle}>
      {error ? <div role="alert" className="help flex flex-wrap gap-2">
        {error.status === 404 ? msg("This collection is unavailable.", "Esta colección ya no está disponible.")
          : msg("Could not load collections.", "No se han podido cargar las colecciones.")}
        {error.status === 404 ? <a className="btn-link" href="#/colecciones">{collectionsTitle}</a>
          : <button type="button" className="btn-link" onClick={load}>{msg("Retry", "Reintentar")}</button>}
      </div> : <p role="status" className="help">{msg("Loading collections…", "Cargando colecciones…")}</p>}
    </Page>
  );

  if (!collectionId) return (
    <Page title={collectionsTitle}>
      {form}
      {data.items.length ? <ul className="divide-y divide-[var(--line)]">
        {data.items.map((item) => <li data-hoard-thing={`hoard://links/collection/${item.id}`} data-hoard-type="text" data-hoard-title={item.name} key={item.id} className="py-2 [overflow-wrap:anywhere]">
          <a className="btn-link font-semibold" href={item.path}>{item.name}</a>
          <span className="help ml-2">{msg(`${item.count} readings`, `${item.count} lecturas`)}</span>
          {item.description && <p className="help mt-1">{item.description}</p>}
        </li>)}
      </ul> : <Empty text={msg("Create a collection to group readings by topic.", "Crea una colección para agrupar lecturas por tema.")} />}
    </Page>
  );

  const send = async () => {
    const out = await run(async () => {
      const result = await api.fileCollection(collectionId);
      if (!result.ok) throw new Error(msg("Could not file this collection.", "No se ha podido guardar el dossier."));
      return result;
    });
    if (out) {
      setData((current) => ({ ...current, document_uri: out.uri }));
      notify({ kind: "ok", text: out.created ? msg("Dossier saved.", "Dossier guardado.") : msg("Dossier already saved.", "El dossier ya estaba guardado.") });
    }
  };

  const openDocument = () => run(async () => {
    const result = await api.openFamily(data.document_uri);
    if (!result.ok || (!result.opened && !result.url)) throw new Error(msg("Could not open the dossier.", "No se ha podido abrir el dossier."));
    if (!result.opened) window.location.assign(result.url);
  });

  const change = async (id, action) => {
    const out = await run(() => api.changeCollection(collectionId, id, action));
    if (out) setData(out);
  };

  return (
    <div ref={panel} tabIndex={-1} aria-label={data.name}>
      <Page title={<span className="[overflow-wrap:anywhere]">{data.name}</span>} description={data.description && <span className="[overflow-wrap:anywhere]">{data.description}</span>} actions={<>
        <a className="btn" href="#/colecciones">{collectionsTitle}</a>
        <button className="btn" type="button" disabled={busy} onClick={send}>{msg("File dossier", "Guardar dossier")}</button>
        {data.document_uri && <button className="btn" type="button" disabled={busy} onClick={openDocument}>
          {msg("Open dossier", "Abrir dossier")}
        </button>}
        <button className="btn" type="button" onClick={rename}>{msg("Edit collection", "Editar colección")}</button>
        <button className="btn" type="button" onClick={() => run(() => navigator.clipboard.writeText(data.uri), msg("Address copied.", "Dirección copiada."))}>
          {msg("Copy collection address", "Copiar dirección de la colección")}
        </button>
      </>}>
        {editing && form}
        {data.items.length > 0 && <ContextPack key={data.id} collection={data} en={en} notify={notify} onSaved={setData} />}
        {data.items.length === 0 ? <Empty text={msg("Use Add to collection from any saved reading.", "Usa «Añadir a colección» desde una lectura guardada.")} /> : (
          <ol className="divide-y divide-[var(--line)]">
            {data.items.map((item, index) => {
              const title = item.title || item.url;
              return <li data-hoard-thing={`hoard://links/link/${item.id}`} data-hoard-type="page" data-hoard-title={title} key={item.id} className="py-3 [overflow-wrap:anywhere]">
                <a className="btn-link font-semibold" href={`#/link/${item.id}?${new URLSearchParams({ from: data.path })}`}>{title}</a>
                {item.excerpt && <p className="help mt-1 line-clamp-2">{item.excerpt}</p>}
                <div className="mt-1 flex flex-wrap gap-1">
                  <button className="btn btn-sm" type="button" aria-label={msg(`Move up: ${title}`, `Subir: ${title}`)}
                    disabled={busy || index === 0} onClick={() => change(item.id, "up")}>{msg("Up", "Subir")}</button>
                  <button className="btn btn-sm" type="button" aria-label={msg(`Move down: ${title}`, `Bajar: ${title}`)}
                    disabled={busy || index === data.items.length - 1} onClick={() => change(item.id, "down")}>{msg("Down", "Bajar")}</button>
                  <button className="btn btn-sm" type="button" aria-label={msg(`Remove: ${title}`, `Quitar: ${title}`)}
                    disabled={busy} onClick={() => change(item.id, "remove")}>{msg("Remove", "Quitar")}</button>
                </div>
              </li>;
            })}
          </ol>
        )}
        <button type="button" className="btn-link mt-4" disabled={busy} onClick={async () => {
          const out = await run(() => api.removeCollection(collectionId));
          if (out?.deleted) window.location.hash = "#/colecciones";
        }}>{msg("Remove collection", "Quitar colección")}</button>
      </Page>
    </div>
  );
}
