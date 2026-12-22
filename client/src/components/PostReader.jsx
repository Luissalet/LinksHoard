import React, { useState } from "react";
import { api } from "../api.js";
import { L } from "../lang.js";
import { useAction } from "./ui.jsx";

/** Read one social post (X, Instagram, Threads, TikTok…) as text, with the session signed in under Ajustes. */
export default function PostReader({ notify, initialUrl = "", onSaved, onClose }) {
  const [url, setUrl] = useState(initialUrl);
  const [post, setPost] = useState(null);
  const [run, busy] = useAction(notify);
  const read = async (e) => {
    e.preventDefault();
    if (!url.trim()) return;
    setPost(null);
    const out = await run(() => api.posts.read(url.trim()));
    if (out) setPost(out);
  };
  const save = async () => {
    const out = await run(() => api.links.create({ url: post.url, tags: ["post"] }));
    if (out) { notify({ kind: "ok", text: out.existing ? L("Ya la tenías guardada", "You already had it") : L("Guardada", "Saved") }); onSaved?.(); }
  };
  return (
    <div data-testid="post-reader">
      <form onSubmit={read} className="fila">
        <input className="h-campo" type="url" required autoFocus placeholder="https://x.com/" aria-label={L("Dirección de la publicación", "Address of the post")} value={url} onChange={(e) => setUrl(e.target.value)} />
        <button type="submit" className="h-btn h-btn-1" disabled={busy}>{L("Leer", "Read")}</button>
      </form>
      {busy && !post && <p className="h-carga mt-3">{L("Abriéndola", "Opening it")}</p>}
      {post && <div className="mt-3">
        <p><b>{post.author || post.site || L("Publicación", "Post")}</b> <span className="t3">{[post.title, post.site && `${post.site}${post.signed_in ? L(" con sesión", " signed in") : ""}`].filter(Boolean).join(", ")}</span></p>
        {post.text ? <p className="texto-post">{post.text}</p> : <p className="t3">{L("No tiene texto", "It has no text")}</p>}
        {post.card && <p className="t3 f1 texto-post">{post.card}</p>}
        {post.links?.length > 0 && <ul className="mt-2">{post.links.map((l) => <li key={l.href}><a className="enl" href={l.href} target="_blank" rel="noreferrer">{l.text || l.href}</a></li>)}</ul>}
      </div>}
      <div className="h-pie"><button type="button" className="h-btn" onClick={onClose}>{L("Cerrar", "Close")}</button>{post && <button type="button" className="h-btn h-btn-1" onClick={save} disabled={busy}>{L("Guardar en la biblioteca", "Save in the library")}</button>}</div>
    </div>
  );
}
