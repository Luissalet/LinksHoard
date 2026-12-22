import React, { useState } from "react";
import { api } from "../api.js";
import { useApp } from "../App.jsx";
import { useAction } from "./ui.jsx";

export default function BatchActions({ state, selected, visible, onStart, onCancel, onAll, onApplied }) {
  const { notify } = useApp();
  const en = document.documentElement.lang.startsWith("en");
  const [tags, setTags] = useState("");
  const [run, busy] = useAction(notify);
  const apply = async (data) => {
    const result = await run(() => api.links.batch({ ids: [...selected], ...data }));
    if (!result) return;
    const updated = en ? `Links updated: ${result.updated.length}.` : `Enlaces actualizados: ${result.updated.length}.`;
    const missing = result.missing.length ? (en ? ` Missing: ${result.missing.length}.` : ` Ya no están: ${result.missing.length}.`) : "";
    notify({ kind: "ok", text: updated + missing });
    setTags("");
    onApplied();
  };
  if (!selected) return (
    <button className="btn btn-sm mb-3" type="button" onClick={onStart}>
      {en ? "Select links" : "Seleccionar enlaces"}
    </button>
  );
  const gather = async () => {
    const name = `${en ? "Pack of" : "Paquete del"} ${new Date().toLocaleDateString(en ? "en-GB" : "es-ES", { day: "numeric", month: "long" })}`;
    const out = await run(() => api.createCollection({ name, links: [...selected] }));
    if (out) window.location.hash = out.path;
  };
  return (
    <section className="panel mb-3 flex flex-wrap items-end gap-2" aria-label={en ? "Organize links" : "Organizar enlaces"}>
      <span className="help self-center" role="status">{selected.size} {en ? "selected" : "seleccionados"}</span>
      <button className="btn" type="button" onClick={onAll} disabled={busy || selected.size === visible.length}>
        {en ? "Select visible" : "Seleccionar visibles"}
      </button>
      <button className="btn" type="button" onClick={() => apply({ archived: state !== "archived" })} disabled={busy || !selected.size}>
        {state === "archived" ? (en ? "Restore" : "Desarchivar") : (en ? "Archive" : "Archivar")}
      </button>
      <button className="btn" type="button" onClick={() => apply({ read: true })} disabled={busy || !selected.size}>
        {en ? "Mark as read" : "Marcar como leídos"}
      </button>
      <button className="btn" type="button" onClick={gather} disabled={busy || !selected.size}>
        {en ? "Gather for a chat" : "Reunir para un chat"}
      </button>
      <form className="flex min-w-0 flex-wrap items-end gap-2" onSubmit={(event) => {
        event.preventDefault();
        const values = tags.split(",").map((tag) => tag.trim()).filter(Boolean);
        if (values.length) apply({ tags_add: values });
      }}>
        <label className="min-w-0 max-w-full">
          <span className="label">{en ? "Tags to add" : "Etiquetas que añadir"}</span>
          <input className="field" value={tags} onChange={(event) => setTags(event.target.value)} />
        </label>
        <button className="btn" type="submit" disabled={busy || !selected.size || !tags.trim()}>
          {en ? "Add tags" : "Añadir etiquetas"}
        </button>
      </form>
      <button className="btn-link self-center" type="button" onClick={() => { setTags(""); onCancel(); }} disabled={busy}>
        {en ? "Exit selection" : "Salir de la selección"}
      </button>
    </section>
  );
}
