import { every } from "../../../server/hoard-commons/fast.js";
import React, { useCallback, useEffect, useState } from "react";
import { api } from "../api.js";
import { useApp } from "../App.jsx";
import { L, locale } from "../lang.js";
import { useAction } from "../components/ui.jsx";
import { asThing } from "../gestures.js";
import { STAGES } from "../components/VideoDigest.jsx";
import { formatDate, formatDuration } from "../format.js";
import { LoginButton } from "../components/SiteLogin.jsx";
import Film from "../components/Film.jsx";

const active = (v) => v.working || ["queued", "running"].includes(v.text.status);

/** One video, whole: what it is about, its pictures laid along its time and its chapters. */
function Video({ item: v, busy, onText }) {
  const page = `#/link/${v.link_id}`, go = (t) => { window.location.hash = `${page}?t=${Math.round(t)}&from=%23%2Fvideos`; };
  const facts = [v.site, v.photos ? L(`${v.photos} fotos`, `${v.photos} photos`) : formatDuration(v.seconds), formatDate(v.saved_at)].filter(Boolean).join(", ");
  const read = ["done", "partial"].includes(v.text.status);
  return (
    <li className="video-f" data-testid="video-row" {...asThing("link", v.link_id, v.title, "video")} tabIndex={0} onKeyDown={(e) => { if (e.key === "Enter" && e.target === e.currentTarget) window.location.hash = `${page}?from=%23%2Fvideos`; }}>
      <header>
        <a className="corta medio" href={`${page}?from=%23%2Fvideos`}>{v.title}</a><span className="crece" /><span className="t3 f1 num">{facts}</span>
      </header>
      {v.about ? <p className="t2 dos">{v.about}</p> : active(v) || v.text.status === "failed" ? null : v.heard.words > 0
        ? <p className="t3">{L(`Transcrito, ${v.heard.words.toLocaleString(locale())} palabras, sin capítulos ni resumen`, `Transcribed, ${v.heard.words.toLocaleString(locale())} words, no chapters or summary`)}</p>
        : !read && <p className="t3">{L("Guardado, nadie lo ha pasado a texto", "Saved, not turned into text yet")}</p>}
      {v.photos ? <div className="cinta fotos" style={{ height: 74 }}>{v.strip.map((f) => <img key={f.url} src={f.url} alt="" loading="lazy" />)}</div>
        : <Film strip={v.strip} seconds={v.seconds} chapters={v.chapters} onSeek={go} label={L(`Abrir «${v.title}» en un momento`, `Open “${v.title}” at a moment`)} />}
      {active(v) && <p className="h-carga">{v.text.status === "queued" ? L("En cola", "Queued") : `${L("Pasando a texto", "Turning into text")}, ${L(...(STAGES[v.text.stage] || STAGES.media))}`}</p>}
      {v.text.status === "failed" && <p className="mal f1">{v.text.error || L("No se ha podido", "It could not be done")}</p>}
      {!active(v) && !read && <div className="fila"><button type="button" className="h-btn h-btn-s" disabled={busy} onClick={() => onText(v)}>{v.text.status === "failed" ? L("Reintentar", "Retry") : v.heard.words ? L("Sacar capítulos y resumen", "Make chapters and a summary") : L("Pasar a texto", "Turn into text")}</button>
        {v.text.login && <LoginButton login={v.text.login} onSaved={() => onText(v)} />}</div>}
    </li>
  );
}

/** Every video of the library: paste one and what it says, shows and sounds like is kept, ready to be watched, read or asked. */
export default function Videos() {
  const { notify } = useApp();
  const [run, busy] = useAction(notify);
  const [url, setUrl] = useState("");
  const [focus, setFocus] = useState("");
  const [items, setItems] = useState(null);
  const load = useCallback(async () => { try { setItems((await api.videos()).videos); } catch { setItems([]); } }, []);
  useEffect(() => { load(); }, [load]);
  const working = (items || []).some(active);
  useEffect(() => {
    if (!working) return undefined;
    return every(3000, load, { first: false });
  }, [working, load]);
  const submit = async (e) => {
    e.preventDefault();
    const out = await run(() => api.videoDigest.start({ url: url.trim(), focus: focus.trim() || undefined }), L("En marcha", "Under way"));
    if (out) { setUrl(""); setFocus(""); load(); }
  };
  const text = (v) => run(() => api.videoDigest.run(v.link_id, {}), L("En marcha", "Under way")).then(load);
  return (
    <div className="pagina">
      <header className="h-herr bib"><h1 className="corta">{L("Vídeos", "Videos")}</h1>
        <form onSubmit={submit} className="guardar abierto">
          <input className="h-campo" type="url" required placeholder={L("Pegar la dirección de un vídeo", "Paste a video's address")} aria-label={L("Enlace del vídeo", "Video link")} value={url} onChange={(e) => setUrl(e.target.value)} />
          {url.trim() && <input className="h-campo etiquetas-c" placeholder={L("Qué buscas en él", "What you look for in it")} aria-label={L("Qué buscas en el vídeo, opcional", "What you look for in the video, optional")} value={focus} onChange={(e) => setFocus(e.target.value)} />}
          <button type="submit" className={`h-btn ${url.trim() ? "h-btn-1" : ""}`} disabled={busy || !url.trim()}>{L("Pasar a texto", "Turn into text")}</button>
        </form></header>
      <div className="h-rueda">
        {items === null ? null : items.length === 0 ? <div className="h-vacio"><b>{L("Ningún vídeo todavía", "No videos yet")}</b><span>{L("Pega uno arriba: se queda en texto lo que dice, lo que enseña y lo que suena", "Paste one above: what it says, shows and sounds like is kept as text")}</span></div>
          : <ul className="videos hoja-a" data-testid="digest-list">{items.map((v) => <Video key={v.link_id} item={v} busy={busy} onText={text} />)}</ul>}
      </div>
    </div>
  );
}
