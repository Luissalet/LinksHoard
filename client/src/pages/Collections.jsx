import React, { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../api.js";
import { ConfirmDialog, Dialogo, Field, Menu, useAction } from "../components/ui.jsx";
import { Ic } from "../components/icons.jsx";
import { L } from "../lang.js";
import { useApp } from "../App.jsx";
import { asThing } from "../gestures.js";
import ContextPack from "../components/ContextPack.jsx";
import { useCopilotRefresh } from "../useCopilotRefresh.js";
import { useProposals } from "../useProposals.js";

function Nueva({ onClose, notify }) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [run, busy] = useAction(notify);
  const submit = async (e) => { e.preventDefault(); const out = await run(() => api.createCollection({ name, description })); if (out) { onClose(); window.location.hash = out.path; } };
  return <Dialogo title={L("Nueva colección", "New collection")} onClose={onClose}><form className="form" onSubmit={submit}>
    <Field label={L("Nombre", "Name")}><input className="h-campo" autoFocus value={name} onChange={(e) => setName(e.target.value)} /></Field>
    <Field label={L("De qué trata", "What it is about")}><input className="h-campo" value={description} onChange={(e) => setDescription(e.target.value)} /></Field>
    <div className="h-pie"><button type="button" className="h-btn" onClick={onClose}>{L("Cancelar", "Cancel")}</button><button type="submit" className="h-btn h-btn-1" disabled={busy || !name.trim()}>{L("Crear", "Create")}</button></div>
  </form></Dialogo>;
}

/** One collection: its readings in order, and beside them the text they make together for a chat. */
function Coleccion({ id, notify, onChange, onBack }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [run, busy] = useAction(notify);
  const [deleting, setDeleting] = useState(false);
  const [over, setOver] = useState(false);
  const panel = useRef(null);
  const load = useCallback(async () => { setError(null); try { setData(await api.collection(id)); } catch (e) { setError(e); } }, [id]);
  useEffect(() => { load(); }, [load]);
  useCopilotRefresh(load);
  useProposals(`hoard://links/collection/${id}`, panel, load, Boolean(data));
  if (error) return <div className="h-vacio" role="alert"><b>{error.status === 404 ? L("Esta colección ya no está", "This collection is gone") : L("No se ha podido cargar", "Could not load it")}</b>{error.status === 404 ? <a className="h-btn" href="#/colecciones">{L("Colecciones", "Collections")}</a> : <button type="button" className="h-btn" onClick={load}>{L("Reintentar", "Retry")}</button>}</div>;
  if (!data) return <div className="ficha" ref={panel} />;
  const edit = async (patch) => { const out = await run(() => api.editCollection(id, patch)); if (out) { setData(out); onChange(); } };
  const change = async (link, action, undo) => { const out = await run(() => api.changeCollection(id, link, action)); if (out) { setData(out); onChange(); if (undo) notify({ kind: "ok", text: L("Fuera de la colección", "Out of the collection"), undo: () => api.changeCollection(id, link, "add").then((o) => { setData(o); onChange(); }) }); } };
  const drop = async (e) => {
    setOver(false);
    const links = (window.hoardGestures?.dragData?.(e) || []).filter((t) => String(t.uri).startsWith("hoard://links/link/"));
    if (!links.length) return;
    e.preventDefault();
    for (const t of links) await change(decodeURIComponent(t.uri.split("/").at(-1)), "add");
  };
  const send = async () => {
    const out = await run(async () => { const result = await api.fileCollection(id); if (!result.ok) throw new Error(L("No se ha podido guardar el dosier", "Could not file the dossier")); return result; });
    if (out) { setData((now) => ({ ...now, document_uri: out.uri })); notify({ kind: "ok", text: out.created ? L("Dosier guardado", "Dossier saved") : L("El dosier ya estaba guardado", "The dossier was already saved") }); }
  };
  const openDocument = () => run(async () => {
    const result = await api.openFamily(data.document_uri);
    if (!result.ok || (!result.opened && !result.url)) throw new Error(L("No se ha podido abrir el dosier", "Could not open the dossier"));
    if (!result.opened) window.location.assign(result.url);
  });
  return (
    <div className="ficha" ref={panel} {...asThing("collection", id, data.name, "text")} data-hoard-own-drop="" onDragOver={(e) => { if (e.dataTransfer.types.includes("application/x-hoard-thing")) { e.preventDefault(); setOver(true); } }} onDragLeave={() => setOver(false)} onDrop={drop}>
      <header className="h-herr">
        <button type="button" className="h-btn h-btn-0 h-btn-i solo-m" onClick={onBack} aria-label={L("Volver", "Back")}><Ic n="atras" /></button>
        <span className="t3">{data.items.length === 1 ? L("1 lectura", "1 reading") : L(`${data.items.length} lecturas`, `${data.items.length} readings`)}</span><span className="crece" />
        {data.document_uri && <button className="h-btn" type="button" disabled={busy} onClick={openDocument}>{L("Abrir el dosier", "Open the dossier")}</button>}
        <button className="h-btn" type="button" disabled={busy || !data.items.length} onClick={send}>{L("Guardar dosier", "File dossier")}</button>
        <Menu items={[{ label: L("Copiar dirección", "Copy address"), icon: "copiar", onSelect: () => run(() => navigator.clipboard.writeText(data.uri), L("Dirección copiada", "Address copied")) }, null, { label: L("Borrar la colección", "Delete the collection"), danger: true, onSelect: () => setDeleting(true) }]} />
      </header>
      <div className={`h-rueda ${over ? "recibe" : ""}`}>
        <hoard-proposal uri={`hoard://links/collection/${id}`} />
        <div className="col-cab">
          <input className="nombre" key={`n:${data.name}`} defaultValue={data.name} data-proposal-path="name" aria-label={L("Nombre", "Name")} onBlur={(e) => { const v = e.target.value.trim(); if (v && v !== data.name) edit({ name: v }); }} onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }} />
          <textarea className="resumen" rows={1} key={`d:${data.description}`} defaultValue={data.description} data-proposal-path="description" placeholder={L("De qué trata", "What it is about")} aria-label={L("Descripción", "Description")} onBlur={(e) => { if (e.target.value !== data.description) edit({ description: e.target.value }); }} />
        </div>
        <div className="col-dos">
          <div className="hilo">
            {data.items.length === 0 ? <div className="vac">{L("Arrastra aquí una página guardada, o añádela desde su menú", "Drag a saved page here, or add it from its menu")}</div> : <ol>
              {data.items.map((item, i) => { const title = item.title || item.url; return (
                <li key={item.id} className="h-linea lectura" data-proposal-path={`entries/${item.id}`} {...asThing("link", item.id, title, "page")} tabIndex={0}>
                  <span className="t3 num orden">{i + 1}</span>
                  <a className="crece" href={`#/link/${item.id}?${new URLSearchParams({ from: data.path })}`}><span className="medio block">{title}</span>{item.excerpt && <span className="t3 dos">{item.excerpt}</span>}</a>
                  <span className="quita fila junta">
                    <button className="h-btn h-btn-0 h-btn-s h-btn-i" type="button" title={L("Subir", "Move up")} aria-label={L(`Subir: ${title}`, `Move up: ${title}`)} disabled={busy || i === 0} onClick={() => change(item.id, "up")}><Ic n="arriba" /></button>
                    <button className="h-btn h-btn-0 h-btn-s h-btn-i" type="button" title={L("Bajar", "Move down")} aria-label={L(`Bajar: ${title}`, `Move down: ${title}`)} disabled={busy || i === data.items.length - 1} onClick={() => change(item.id, "down")}><Ic n="abajo" /></button>
                    <button className="h-btn h-btn-0 h-btn-s h-btn-i" type="button" title={L("Quitar", "Remove")} aria-label={L(`Quitar: ${title}`, `Remove: ${title}`)} disabled={busy} onClick={() => change(item.id, "remove", true)}><Ic n="cerrar" /></button>
                  </span>
                </li>); })}
            </ol>}
          </div>
          {data.items.length > 0 && <aside className="sabes"><ContextPack key={data.id} collection={data} notify={notify} onSaved={(out) => { setData(out); onChange(); }} /></aside>}
        </div>
      </div>
      <ConfirmDialog open={deleting} title={L(`¿Borrar «${data.name}»?`, `Delete “${data.name}”?`)} text={L("Las lecturas se quedan en la biblioteca.", "The readings stay in the library.")} confirmLabel={L("Borrar", "Delete")} onCancel={() => setDeleting(false)}
        onConfirm={async () => { setDeleting(false); const out = await run(() => api.removeCollection(id)); if (out?.deleted) { onChange(); window.location.hash = "#/colecciones"; } }} />
    </div>
  );
}

export default function Collections({ collectionId }) {
  const { notify } = useApp();
  const [items, setItems] = useState(null);
  const [failed, setFailed] = useState(false);
  const [creating, setCreating] = useState(false);
  const load = useCallback(() => { setFailed(false); return api.collections().then((out) => setItems(out.items)).catch(() => setFailed(true)); }, []);
  useEffect(() => { load(); }, [load]);
  useCopilotRefresh(load);
  const wide = typeof matchMedia === "function" && matchMedia("(min-width:761px)").matches;
  const shown = collectionId ? decodeURIComponent(collectionId) : wide ? items?.[0]?.id : null;
  if (items && !items.length && !collectionId) return <div className="pagina"><header className="h-herr"><h1>{L("Colecciones", "Collections")}</h1></header>
    <div className="h-vacio"><b>{L("Sin colecciones", "No collections")}</b><span>{L("Juntan lecturas de un tema, en orden, para leerlas o llevarlas a un chat", "They gather readings on a subject, in order, to read them or take them to a chat")}</span><button type="button" className="h-btn h-btn-1" onClick={() => setCreating(true)}>{L("Nueva colección", "New collection")}</button></div>
    {creating && <Nueva notify={notify} onClose={() => setCreating(false)} />}</div>;
  return (
    <div className="agenda" data-abierta={collectionId ? "" : undefined}>
      <section className="lista" aria-label={L("Colecciones", "Collections")}>
        <header className="h-herr"><h1 className="crece">{L("Colecciones", "Collections")}</h1><button type="button" className="h-btn h-btn-i" onClick={() => setCreating(true)} title={L("Nueva colección", "New collection")} aria-label={L("Nueva colección", "New collection")}><Ic n="mas" /></button></header>
        <div className="h-rueda filas">
          {failed && <p role="alert">{L("No se han podido cargar", "Could not load them")} <button type="button" className="enl" onClick={load}>{L("Reintentar", "Retry")}</button></p>}
          {items?.map((item) => <a key={item.id} href={item.path} className="h-fila col-f" aria-current={item.id === shown ? "true" : undefined} {...asThing("collection", item.id, item.name, "text")}><span className="h-crece"><span className="medio">{item.name}</span>{item.description && <span className="t3"> {item.description}</span>}</span><small>{item.count}</small></a>)}
        </div>
      </section>
      {shown ? <Coleccion key={shown} id={shown} notify={notify} onChange={load} onBack={() => { window.location.hash = "#/colecciones"; }} /> : <div className="ficha" />}
      {creating && <Nueva notify={notify} onClose={() => setCreating(false)} />}
    </div>
  );
}
