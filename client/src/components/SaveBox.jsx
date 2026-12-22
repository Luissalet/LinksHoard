import React, { useState } from "react";
import { api } from "../api.js";
import { L } from "../lang.js";
import { Dialogo, Field, useAction } from "./ui.jsx";
import SiteSaver from "./SiteSaver.jsx";
import PostReader from "./PostReader.jsx";

const split = (text) => text.split(",").map((t) => t.trim()).filter(Boolean);

/** Paste an address and it is saved; its tags appear while there is one. The other ways in (a list, a whole site, a post) open over the page. */
export default function SaveBox({ notify, mode, onMode, onSaved }) {
  const [url, setUrl] = useState("");
  const [tags, setTags] = useState("");
  const [urls, setUrls] = useState("");
  const [run, busy] = useAction(notify);

  const submit = async (e) => {
    e.preventDefault();
    const address = url.trim();
    if (!address) return;
    const out = await run(() => api.links.create({ url: /^[a-z]+:/i.test(address) ? address : `https://${address}`, tags: split(tags) }));
    if (out) {
      notify({ kind: "ok", text: out.existing ? L("Ya la tenías guardada", "You already had it") : L("Guardada", "Saved") });
      setUrl(""); setTags(""); onSaved?.();
    }
  };
  const importList = async (event) => {
    event.preventDefault();
    if (!urls.trim()) return;
    const result = await run(() => api.import({ format: "urls", content: urls, tags: split(tags) }));
    if (!result) return;
    if (!result.found) { notify({ kind: "error", text: L("Escribe una dirección válida en cada línea", "Write a valid address on each line") }); return; }
    notify({ kind: "ok", text: L(`${result.added} guardadas, ${result.skipped} ya estaban`, `${result.added} saved, ${result.skipped} already there`) });
    setUrls(""); setTags(""); onMode(""); onSaved?.();
  };
  const close = () => onMode("");

  return (
    <>
      <form onSubmit={submit} className={`guardar ${url.trim() ? "abierto" : ""}`}>
        <input className="h-campo" data-save="" type="text" inputMode="url" placeholder={L("Pegar una dirección", "Paste an address")} aria-label={L("Dirección que guardar", "Address to save")} value={url} onChange={(e) => setUrl(e.target.value)} />
        {url.trim() && <input className="h-campo etiquetas-c" placeholder={L("Etiquetas", "Tags")} aria-label={L("Etiquetas, separadas por comas", "Tags, separated by commas")} value={tags} onChange={(e) => setTags(e.target.value)} />}
        <button type="submit" className={`h-btn ${url.trim() ? "h-btn-1" : ""}`} disabled={busy || !url.trim()}>{L("Guardar", "Save")}</button>
      </form>
      {mode === "list" && <Dialogo title={L("Guardar una lista", "Save a list")} onClose={close}>
        <form onSubmit={importList} className="form">
          <Field label={L("Una dirección por línea", "One address per line")}><textarea className="h-campo" rows={7} value={urls} autoFocus onChange={(event) => setUrls(event.target.value)} /></Field>
          <Field label={L("Etiquetas", "Tags")}><input className="h-campo" value={tags} onChange={(event) => setTags(event.target.value)} /></Field>
          <div className="h-pie"><button type="button" className="h-btn" onClick={close}>{L("Cancelar", "Cancel")}</button><button type="submit" className="h-btn h-btn-1" disabled={busy || !urls.trim()}>{L("Guardar enlaces", "Save links")}</button></div>
        </form>
      </Dialogo>}
      {mode === "site" && <Dialogo wide title={L("Guardar un sitio completo", "Save a whole site")} onClose={close}><SiteSaver notify={notify} initialUrl={url} onSaved={onSaved} onClose={close} /></Dialogo>}
      {mode === "post" && <Dialogo wide title={L("Leer una publicación", "Read a post")} onClose={close}><PostReader notify={notify} initialUrl={url} onSaved={onSaved} onClose={close} /></Dialogo>}
    </>
  );
}
