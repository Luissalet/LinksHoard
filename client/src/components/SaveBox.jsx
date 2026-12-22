import React, { useState } from "react";
import { api } from "../api.js";
import { useAction } from "./ui.jsx";
import SiteSaver from "./SiteSaver.jsx";
import PostReader from "./PostReader.jsx";

/** Save box at the top of every list page: paste a URL + tags, open the whole-site saver or read a social post. */
export default function SaveBox({ notify, onSaved }) {
  const [url, setUrl] = useState("");
  const [tags, setTags] = useState("");
  const [mode, setMode] = useState("");
  const [urls, setUrls] = useState("");
  const en = document.documentElement.lang.startsWith("en");
  const [run, busy] = useAction(notify);

  const submit = async (e) => {
    e.preventDefault();
    if (!url.trim()) return;
    const tagList = tags.split(",").map((t) => t.trim()).filter(Boolean);
    const out = await run(() => api.links.create({ url: url.trim(), tags: tagList }), null);
    if (out) {
      notify({ kind: "ok", text: out.existing ? "Ya lo tenías guardado." : "Enlace guardado." });
      setUrl("");
      setTags("");
      onSaved?.();
    }
  };

  const importList = async (event) => {
    event.preventDefault();
    if (!urls.trim()) return;
    const tagList = tags.split(",").map((tag) => tag.trim()).filter(Boolean);
    const result = await run(() => api.import({ format: "urls", content: urls, tags: tagList }));
    if (!result) return;
    if (!result.found) {
      notify({ kind: "error", text: en ? "Enter a valid address on each line." : "Escribe una dirección válida en cada línea." });
      return;
    }
    notify({ kind: "ok", text: en
      ? `Saved: ${result.added}. Already in the library: ${result.skipped}.`
      : `Guardados: ${result.added}. Ya estaban en la biblioteca: ${result.skipped}.` });
    setUrls("");
    setTags("");
    setMode("");
    onSaved?.();
  };

  if (mode === "list") return (
    <form className="panel mb-5 grid gap-2" onSubmit={importList}>
      <label className="block">
        <span className="label">{en ? "Paste one address per line" : "Pega una dirección por línea"}</span>
        <textarea className="field" rows={4} value={urls} onChange={(event) => setUrls(event.target.value)} />
      </label>
      <label className="block">
        <span className="label">{en ? "Tags" : "Etiquetas"}</span>
        <input className="field" value={tags} onChange={(event) => setTags(event.target.value)} />
      </label>
      <div className="flex flex-wrap gap-2">
        <button type="submit" className="btn btn-primary" disabled={busy || !urls.trim()}>{en ? "Save links" : "Guardar enlaces"}</button>
        <button type="button" className="btn" onClick={() => setMode("")}>{en ? "Back" : "Volver"}</button>
      </div>
    </form>
  );

  if (mode === "site") return <SiteSaver notify={notify} initialUrl={url} onSaved={onSaved} onClose={() => setMode("")} />;
  if (mode === "post") return <PostReader notify={notify} initialUrl={url} onSaved={onSaved} onClose={() => setMode("")} />;

  return (
    <form onSubmit={submit} className="panel mb-5 grid gap-2 sm:grid-cols-2 lg:grid-cols-[2fr_1fr_auto] sm:items-end">
      <label className="block">
        <span className="label">Pegar URL</span>
        <input className="field" type="url" required placeholder="https://ejemplo.com/articulo" value={url} onChange={(e) => setUrl(e.target.value)} />
      </label>
      <label className="block">
        <span className="label">Etiquetas</span>
        <input className="field" placeholder="lectura, ia" value={tags} onChange={(e) => setTags(e.target.value)} />
      </label>
      <button type="submit" className="btn btn-primary" disabled={busy}>Guardar</button>
      <div className="col-span-full flex flex-wrap gap-2">
        <button type="button" className="btn" onClick={() => { if (!urls && url) setUrls(url); setMode("list"); }}>
          {en ? "Save a list" : "Guardar una lista"}
        </button>
        <button type="button" className="btn" onClick={() => setMode("site")}>Guardar sitio completo</button>
        <button type="button" className="btn" onClick={() => setMode("post")}>Leer post</button>
      </div>
    </form>
  );
}
