import React, { useCallback, useEffect, useState } from "react";
import { api } from "../api.js";
import { L } from "../lang.js";

export const STAGES = { media: ["vídeo y transcripción", "video and transcript"], metadata: ["datos de la publicación", "data of the post"], visual: ["recorrido de la imagen", "going through the image"], frames: ["fotogramas", "frames"],
  ocr: ["texto en pantalla", "text on screen"], vision: ["descripción de planos", "describing the shots"], sound: ["qué suena", "what it sounds like"], chapters: ["capítulos", "chapters"], summary: ["resumen", "summary"], sheets: ["mosaico", "contact sheet"], write: ["escritura", "writing"] };
const TABS = [["brief", "Ficha", "Card"], ["visual", "En pantalla", "On screen"], ["repositories", "GitHub", "GitHub"], ["sound", "Qué suena", "Sound"], ["transcript", "Transcripción", "Transcript"]];
const fmt = (n) => (n >= 10000 ? `${Math.round(n / 1000)}k` : n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n ?? 0));

function Repositories({ groups, linkId }) {
  return (
    <div className="capa repos" data-testid="digest-repositories">
      {groups.map(({ name, status, url, citations }) => (
        <div key={status + name}>
          {url ? <a href={url} target="_blank" rel="noreferrer" className="enl medio">{name}</a> : <span className="medio">{name}… <span className="t3">{L("cortado", "cut")}</span></span>}
          <ul>{citations.map((c, i) => <li key={i} className="t2">{c.ref === "p0" ? c.label : <a className="enl" href={c.file ? api.videoDigest.fileUrl(linkId, c.file) : api.videoDigest.frameUrl(linkId, c.photo ?? c.t_s)} target="_blank" rel="noreferrer">{c.label}</a>} <q>{c.quote}</q></li>)}</ul>
        </div>))}
    </div>
  );
}

/** The layers of text an assistant reads instead of the video (server/videodigest.js): what each takes, to read, copy or make again. */
export default function VideoDigest({ linkId, notify, onRun }) {
  const [view, setView] = useState(null);
  const [focus, setFocus] = useState("");
  const [tab, setTab] = useState("brief");
  const [text, setText] = useState("");
  const [repositories, setRepositories] = useState([]);
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => { try { const v = await api.videoDigest.get(linkId); setView(v); setFocus(v.focus || ""); } catch { /* optional panel */ } }, [linkId]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    let active = true;
    setText(""); setRepositories([]);
    api.videoDigest.get(linkId, tab).then((v) => { if (active) { setText(v.text || ""); setRepositories(v.repositories || []); } }).catch(() => { if (active) setText(L("No se ha podido leer", "Could not read it")); });
    return () => { active = false; };
  }, [tab, linkId]);
  if (!view) return null;
  const again = async (e) => {
    e.preventDefault(); setBusy(true);
    try { await api.videoDigest.run(linkId, { focus: focus.trim() || undefined, force: true }); onRun?.(); } catch (err) { notify({ kind: "error", text: err.message }); } finally { setBusy(false); }
  };
  const copy = async () => { try { await navigator.clipboard.writeText(text); notify({ kind: "ok", text: L("Copiado", "Copied") }); } catch { notify({ kind: "error", text: L("No se ha podido copiar", "Could not copy") }); } };
  const s = view.stats || {}, t = s.tokens || {}, notes = s.notes || [];
  const sizes = [[L("La ficha", "The card"), t.brief], [L("Todo el texto", "All the text"), t.full], [L("Mirarlo fotograma a fotograma", "Watching it frame by frame"), t.naive_5s], [L("Mirar las fotos", "Looking at the photos"), t.photos_image]].filter(([, n]) => n);
  return (
    <div className="mt-2" data-testid="video-digest">
      <table className="h-tabla tokens" data-testid="digest-tokens"><tbody>{sizes.map(([name, n]) => <tr key={name}><td>{name}</td><td className="h-num">{fmt(n)} tokens</td></tr>)}</tbody></table>
      {notes.length > 0 && <ul className="t3 f1 mt-2">{notes.map((n) => <li key={n}>{n}</li>)}</ul>}
      <div className="fila-w mt-3"><div className="h-seg" role="tablist">{TABS.map(([level, es, en]) => <button key={level} type="button" role="tab" aria-selected={tab === level} onClick={() => setTab(level)}>{L(es, en)}</button>)}</div><span className="crece" /><button type="button" className="h-btn h-btn-s" disabled={!text} onClick={copy} title={view.dir}>{L("Copiar", "Copy")}</button></div>
      {tab === "repositories" && repositories.length ? <Repositories groups={repositories} linkId={linkId} /> : <pre className="capa" data-testid="digest-text">{text || " "}</pre>}
      {view.files?.overview && <a href={api.videoDigest.fileUrl(linkId, "overview.jpg")} target="_blank" rel="noreferrer" className="mosaico"><img src={api.videoDigest.fileUrl(linkId, "overview.jpg")} alt={s.media === "photos" ? L("Mosaico de fotos con su número", "Contact sheet of photos with their number") : L("Mosaico de fotogramas con su tiempo", "Contact sheet of frames with their time")} loading="lazy" /></a>}
      <form className="fila mt-3" onSubmit={again}>
        <input className="h-campo" placeholder={L("Qué buscas en él, si algo", "What you look for in it, if anything")} aria-label={L("Qué buscas en el vídeo", "What you look for in the video")} value={focus} onChange={(e) => setFocus(e.target.value)} />
        <button type="submit" className="h-btn" disabled={busy}>{L("Hacerlo de nuevo", "Do it again")}</button>
      </form>
    </div>
  );
}
