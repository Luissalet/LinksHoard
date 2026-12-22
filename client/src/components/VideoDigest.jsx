import React, { useCallback, useEffect, useState } from "react";
import { api } from "../api.js";
import { L } from "../lang.js";
import { Section } from "./ui.jsx";
import { LoginButton } from "./SiteLogin.jsx";

export const DIGEST_STATUS = { none: ["Sin pasar a texto", "Not turned into text"], queued: ["En cola", "Queued"], running: ["Trabajando", "Working"], done: ["Listo", "Ready"], partial: ["Listo, con huecos", "Ready, with gaps"], failed: ["Ha fallado", "Failed"] };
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

/** The video as text in layers (server/videodigest.js): what it says, shows and sounds like, ready to be read, copied or asked. */
export default function VideoDigest({ linkId, kind, notify }) {
  const [view, setView] = useState(null);
  const [focus, setFocus] = useState("");
  const [tab, setTab] = useState("brief");
  const [text, setText] = useState("");
  const [repositories, setRepositories] = useState([]);
  const [busy, setBusy] = useState(false);
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState(null);
  const [asking, setAsking] = useState(false);
  const load = useCallback(async () => {
    try { const v = await api.videoDigest.get(linkId); setView(v); if (v.focus && !focus) setFocus(v.focus); } catch { /* optional panel */ }
  }, [linkId]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [load]);
  const running = view && ["queued", "running"].includes(view.status);
  useEffect(() => {
    if (!running) return undefined;
    const t = setInterval(load, 2500);
    return () => clearInterval(t);
  }, [running, load]);
  const ready = view && ["done", "partial"].includes(view.status);
  useEffect(() => {
    let active = true;
    setText(""); setRepositories([]);
    if (!ready) return undefined;
    api.videoDigest.get(linkId, tab).then((v) => { if (active) { setText(v.text || ""); setRepositories(v.repositories || []); } }).catch(() => { if (active) setText(L("No se ha podido leer", "Could not read it")); });
    return () => { active = false; };
  }, [ready, tab, linkId, view?.finished_at]);
  if (!view) return null;
  if (view.status === "none" && kind !== "video" && !view.video_candidate) return null;

  const start = async (extra = {}) => {
    setBusy(true);
    try { setView(await api.videoDigest.run(linkId, { focus: focus.trim() || undefined, ...extra })); } catch (e) { notify({ kind: "error", text: e.message }); } finally { setBusy(false); }
  };
  const copy = async () => { try { await navigator.clipboard.writeText(text); notify({ kind: "ok", text: L("Copiado", "Copied") }); } catch { notify({ kind: "error", text: L("No se ha podido copiar", "Could not copy") }); } };
  const ask = async (e) => {
    e.preventDefault();
    if (!question.trim()) return;
    setAsking(true); setAnswer(null);
    try { setAnswer(await api.videoDigest.ask(linkId, question.trim())); } catch (err) { notify({ kind: "error", text: err.message }); } finally { setAsking(false); }
  };
  const s = view.stats || {}, t = s.tokens || {}, notes = s.notes || [], fresh = ["none", "failed"].includes(view.status);
  const facts = ready ? [s.media === "photos" ? L(`${s.photos} fotos`, `${s.photos} photos`) : s.chapters ? L(`${s.chapters} capítulos, ${s.distinct_frames} planos`, `${s.chapters} chapters, ${s.distinct_frames} shots`) : "", s.ocr_frames ? L(`${s.ocr_frames} con texto`, `${s.ocr_frames} with text`) : "", s.focus_photo ? L(`la ${s.focus_photo} es la del enlace`, `number ${s.focus_photo} is the link's`) : ""].filter(Boolean).join(", ") : "";
  return (
    <Section title={L("En texto, para un asistente", "As text, for an assistant")} data-testid="video-digest">
      <form className="fila" onSubmit={(e) => { e.preventDefault(); start(fresh ? {} : { force: true }); }}>
        <input className="h-campo" placeholder={L("Qué buscas en él, si algo", "What you look for in it, if anything")} aria-label={L("Qué buscas en el vídeo", "What you look for in the video")} value={focus} onChange={(e) => setFocus(e.target.value)} disabled={running} />
        <button type="submit" className="h-btn" disabled={busy || running}>{fresh ? L("Pasar a texto", "Turn into text") : L("Hacerlo de nuevo", "Do it again")}</button>
      </form>
      {(running || view.status === "failed" || view.status === "partial") && <p className={`mt-2 ${running ? "h-carga" : view.status === "failed" ? "mal" : "t3"}`} data-testid="digest-status">{[L(...DIGEST_STATUS[view.status]), running && view.stage && L(...STAGES[view.stage] || [view.stage, view.stage]), running && view.detail, view.status === "failed" && view.error].filter(Boolean).join(", ")}</p>}
      {view.status === "failed" && view.login && <LoginButton login={view.login} onSaved={() => start()} className="mt-2" />}
      {ready && <>
        <p className="t3 f1 mt-2" data-testid="digest-tokens">{[facts, L(`la ficha ocupa ${fmt(t.brief)} tokens y todo, ${fmt(t.full)}`, `the card takes ${fmt(t.brief)} tokens and everything, ${fmt(t.full)}`), t.naive_5s ? L(`verlo fotograma a fotograma, ${fmt(t.naive_5s)}`, `watching it frame by frame, ${fmt(t.naive_5s)}`) : "", t.photos_image ? L(`mirar las fotos, ${fmt(t.photos_image)}`, `looking at the photos, ${fmt(t.photos_image)}`) : ""].filter(Boolean).join(". ")}</p>
        {notes.length > 0 && <ul className="t3 f1">{notes.map((n) => <li key={n}>{n}</li>)}</ul>}
        {view.files?.overview && <a href={api.videoDigest.fileUrl(linkId, "overview.jpg")} target="_blank" rel="noreferrer" className="mosaico"><img src={api.videoDigest.fileUrl(linkId, "overview.jpg")} alt={s.media === "photos" ? L("Mosaico de fotos con su número", "Contact sheet of photos with their number") : L("Mosaico de fotogramas con su tiempo", "Contact sheet of frames with their time")} loading="lazy" /></a>}
        <div className="fila mt-3"><div className="h-seg" role="tablist">{TABS.map(([level, es, en]) => <button key={level} type="button" role="tab" aria-selected={tab === level} onClick={() => setTab(level)}>{L(es, en)}</button>)}</div><span className="crece" /><button type="button" className="h-btn h-btn-s" disabled={!text} onClick={copy} title={view.dir}>{L("Copiar", "Copy")}</button></div>
        {tab === "repositories" && repositories.length ? <Repositories groups={repositories} linkId={linkId} /> : <pre className="capa" data-testid="digest-text">{text || " "}</pre>}
        <form onSubmit={ask} className="fila mt-3">
          <input className="h-campo" placeholder={L("Preguntarle al vídeo", "Ask the video")} aria-label={L("Pregunta al vídeo", "Question to the video")} value={question} onChange={(e) => setQuestion(e.target.value)} />
          <button type="submit" className="h-btn" disabled={asking || !question.trim()}>{L("Preguntar", "Ask")}</button>
        </form>
        {asking && <p className="h-carga mt-2">{L("Buscando en el vídeo", "Looking in the video")}</p>}
        {answer && <div data-testid="digest-answer">
          {answer.sentences?.length ? answer.sentences.map((x, i) => <p key={i} className="respuesta">{x.text}{" "}{x.citations.map((c) => <a key={`${c.ref}-${c.quote}`} className="article-citation num" href={api.videoDigest.frameUrl(linkId, c.start_s)} target="_blank" rel="noreferrer" title={`«${c.quote}», ${c.kind === "screen" ? L("en pantalla", "on screen") : L("de voz", "spoken")}`}>{c.time}</a>)}</p>)
            : <p className="t2 mt-2">{answer.message || L("El vídeo no responde a eso", "The video does not answer that")}</p>}
          {answer.rejected_sentences ? <p className="t3 f1 mt-1">{L(`${answer.rejected_sentences} frases fuera: citaban algo que no está en el vídeo`, `${answer.rejected_sentences} sentences left out: they quoted something not in the video`)}</p> : null}
        </div>}
      </>}
    </Section>
  );
}
