import React, { useCallback, useEffect, useState } from "react";
import { api } from "../api.js";
import { useApp } from "../App.jsx";
import { L, locale } from "../lang.js";
import { Page, useAction } from "../components/ui.jsx";
import { Ic } from "../components/icons.jsx";
import { asThing } from "../gestures.js";
import { DIGEST_STATUS, STAGES } from "../components/VideoDigest.jsx";
import { formatDuration } from "../format.js";
import { LoginButton } from "../components/SiteLogin.jsx";

function Plano({ item }) {
  const [broken, setBroken] = useState(false);
  return <div className="hoja plano"><Ic n="video" />{!broken && <img src={`/api/links/${item.link_id}/frames/0`} alt="" loading="lazy" onError={() => setBroken(true)} />}{item.duration_s ? <span className="dura num">{formatDuration(item.duration_s)}</span> : null}</div>;
}

/** Videos turned into text: paste a link and what it says, shows and sounds like is kept, ready to be read or asked. */
export default function Videos() {
  const { notify } = useApp();
  const [run, busy] = useAction(notify);
  const [url, setUrl] = useState("");
  const [focus, setFocus] = useState("");
  const [items, setItems] = useState(null);
  const load = useCallback(async () => { try { setItems((await api.videoDigest.list()).digests); } catch { setItems([]); } }, []);
  useEffect(() => { load(); }, [load]);
  const active = (items || []).some((d) => ["queued", "running"].includes(d.status));
  useEffect(() => {
    if (!active) return undefined;
    const t = setInterval(load, 3000);
    return () => clearInterval(t);
  }, [active, load]);
  const submit = async (e) => {
    e.preventDefault();
    const out = await run(() => api.videoDigest.start({ url: url.trim(), focus: focus.trim() || undefined }), L("En marcha", "Under way"));
    if (out) { setUrl(""); setFocus(""); load(); }
  };
  const state = (d) => (d.status === "running" ? <span className="h-carga">{L(...STAGES[d.stage] || ["trabajando", "working"])}</span> : d.status === "queued" ? L("en cola", "queued") : d.status === "failed" ? <span className="mal">{d.error || L("ha fallado", "failed")}</span>
    : [d.photos ? L(`${d.photos} fotos`, `${d.photos} photos`) : "", d.tokens ? `${d.tokens.toLocaleString?.(locale()) ?? d.tokens} tokens` : "", d.status === "partial" ? L("con huecos", "with gaps") : ""].filter(Boolean).join(", ") || L(...DIGEST_STATUS[d.status] || ["", ""]));
  return (
    <div className="pagina">
      <header className="h-herr bib"><h1 className="corta">{L("Vídeos", "Videos")}</h1>
        <form onSubmit={submit} className="guardar abierto">
          <input className="h-campo" type="url" required placeholder={L("Pegar la dirección de un vídeo", "Paste a video's address")} aria-label={L("Enlace del vídeo", "Video link")} value={url} onChange={(e) => setUrl(e.target.value)} />
          {url.trim() && <input className="h-campo etiquetas-c" placeholder={L("Qué buscas en él", "What you look for in it")} aria-label={L("Qué buscas en el vídeo, opcional", "What you look for in the video, optional")} value={focus} onChange={(e) => setFocus(e.target.value)} />}
          <button type="submit" className={`h-btn ${url.trim() ? "h-btn-1" : ""}`} disabled={busy || !url.trim()}>{L("Pasar a texto", "Turn into text")}</button>
        </form></header>
      <div className="h-rueda estante">
        {items === null ? null : items.length === 0 ? <div className="h-vacio"><b>{L("Ningún vídeo todavía", "No videos yet")}</b><span>{L("Pega uno arriba: se queda en texto lo que dice, lo que enseña y lo que suena", "Paste one above: what it says, shows and sounds like is kept as text")}</span></div> : (
          <ul className="balda planos" data-testid="digest-list">{items.map((d) => (
            <li key={d.link_id} className="pieza" {...asThing("link", d.link_id, d.title || d.url, "video")} tabIndex={0} onClick={(e) => { if (!e.target.closest("button,a")) window.location.hash = `#/link/${d.link_id}?from=%23%2Fvideos`; }}>
              <div className="pieza-v"><Plano item={d} /></div>
              <div className="pieza-n"><a className="titulo" href={`#/link/${d.link_id}?from=%23%2Fvideos`}>{d.title || d.url}</a><span className="datos">{state(d)}</span>
                {d.status === "failed" && d.login && <LoginButton login={d.login} onSaved={() => run(() => api.videoDigest.run(d.link_id, {}), L("En marcha otra vez", "Under way again")).then(load)} />}</div>
            </li>))}</ul>
        )}
      </div>
    </div>
  );
}
