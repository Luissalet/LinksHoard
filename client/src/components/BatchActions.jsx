import React, { useState } from "react";
import { api } from "../api.js";
import { useApp } from "../App.jsx";
import { L, locale } from "../lang.js";
import { useAction } from "./ui.jsx";

/** What can be done with the pages that are ticked. */
export default function BatchActions({ state, selected, visible, onCancel, onAll, onApplied }) {
  const { notify } = useApp();
  const [tags, setTags] = useState("");
  const [run, busy] = useAction(notify);
  const none = busy || !selected.size;
  const apply = async (data) => {
    const result = await run(() => api.links.batch({ ids: [...selected], ...data }));
    if (!result) return;
    const missing = result.missing.length ? L(`, ${result.missing.length} ya no están`, `, ${result.missing.length} are gone`) : "";
    notify({ kind: "ok", text: L(`${result.updated.length} cambiadas`, `${result.updated.length} changed`) + missing });
    setTags(""); onApplied();
  };
  const gather = async () => {
    const day = new Date().toLocaleDateString(locale(), { day: "numeric", month: "long" });
    const out = await run(() => api.createCollection({ name: L(`Paquete del ${day}`, `Pack of ${day}`), links: [...selected] }));
    if (out) window.location.hash = out.path;
  };
  return (
    <section className="h-aviso lote" aria-label={L("Organizar enlaces", "Organize links")}>
      <span role="status" className="medio num">{selected.size === 1 ? L("1 elegida", "1 chosen") : L(`${selected.size} elegidas`, `${selected.size} chosen`)}</span>
      <button className="h-btn h-btn-s" type="button" onClick={onAll} disabled={busy || selected.size === visible.length}>{L("Elegir todas", "Choose all")}</button>
      <button className="h-btn h-btn-s" type="button" onClick={() => apply({ archived: state !== "archived" })} disabled={none}>{state === "archived" ? L("Desarchivar", "Unarchive") : L("Archivar", "Archive")}</button>
      <button className="h-btn h-btn-s" type="button" onClick={() => apply({ read: true })} disabled={none}>{L("Marcar leídas", "Mark as read")}</button>
      <button className="h-btn h-btn-s" type="button" onClick={gather} disabled={none}>{L("Reunir para un chat", "Gather for a chat")}</button>
      <form className="fila" onSubmit={(event) => { event.preventDefault(); const values = tags.split(",").map((tag) => tag.trim()).filter(Boolean); if (values.length) apply({ tags_add: values }); }}>
        <input className="h-campo" style={{ height: 24, width: 150 }} placeholder={L("Etiquetas que añadir", "Tags to add")} aria-label={L("Etiquetas que añadir", "Tags to add")} value={tags} onChange={(event) => setTags(event.target.value)} />
        <button className="h-btn h-btn-s" type="submit" disabled={none || !tags.trim()}>{L("Etiquetar", "Tag")}</button>
      </form>
      <span className="h-crece" />
      <button className="h-btn h-btn-0 h-btn-s" type="button" onClick={() => { setTags(""); onCancel(); }} disabled={busy}>{L("Salir", "Exit")}</button>
    </section>
  );
}
