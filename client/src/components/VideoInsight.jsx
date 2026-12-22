import React, { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../api.js";
import { L, locale } from "../lang.js";
import { Dialogo, Menu, Section } from "./ui.jsx";

const STATUS = { none: ["Sin transcribir", "Not transcribed"], queued: ["En cola", "Queued"], running: ["Transcribiendo", "Transcribing"], done: ["", ""], partial: ["Falta una parte", "A part is missing"], failed: ["No se ha podido transcribir", "Could not transcribe it"], no_source: ["Falta el archivo del vídeo", "The video file is missing"] };
const TRANSCRIPT = { skipped: ["Ahora no hay quien transcriba; se reintentará solo", "Nothing can transcribe now; it will be tried again"], failed: ["La transcripción ha fallado", "The transcription failed"], no_audio: ["El vídeo no tiene audio", "The video has no audio"], no_speech: ["No se oye hablar a nadie", "Nobody is heard speaking"], pending: ["Falta la transcripción", "The transcript is missing"] };

/** Transcript with timestamps and the strip of key frames of a saved video link (see server/videoinsight.js). */
export default function VideoInsight({ linkId, kind, notify, segment }) {
  const [view, setView] = useState(null);
  const [filter, setFilter] = useState("");
  const [path, setPath] = useState(null);
  const [busy, setBusy] = useState(false);
  const [active, setActive] = useState(null);
  const [open, setOpen] = useState(false);
  const fileRef = useRef(null);
  const segRefs = useRef({});
  const load = useCallback(async () => { try { setView(await api.links.video(linkId)); } catch { /* the page keeps working without it */ } }, [linkId]);
  useEffect(() => { load(); }, [load]);
  // #/link/<id>?segment=<n> (a transcript passage of the memory): open the transcript on that segment, once.
  const [activeSegment, setActiveSegment] = useState(null);
  const segmentShown = useRef(false);
  useEffect(() => {
    const index = Number(segment);
    if (segmentShown.current || segment == null || segment === "" || !Number.isInteger(index)) return;
    if (!(view?.transcript?.segments || []).some((s) => s.index === index)) return;
    segmentShown.current = true;
    setFilter(""); setOpen(true); setActiveSegment(index);
  }, [segment, view]);
  useEffect(() => { if (activeSegment != null && open) segRefs.current[activeSegment]?.scrollIntoView({ block: "center", behavior: "instant" }); }, [activeSegment, open]);
  useEffect(() => {
    if (!view || !["queued", "running"].includes(view.status)) return undefined;
    const t = setInterval(load, 2000);
    return () => clearInterval(t);
  }, [view, load]);
  if (!view) return null;
  if (view.status === "none" && kind !== "video" && !view.video_candidate) return null;

  const act = async (fn) => {
    setBusy(true);
    try { setView(await fn()); } catch (e) { notify({ kind: "error", text: e.message }); } finally { setBusy(false); }
  };
  const analyze = (extra = {}) => act(() => api.links.analyzeVideo(linkId, extra));
  const onFile = (e) => { const file = e.target.files?.[0]; if (file) act(() => api.links.uploadVideo(linkId, file)); e.target.value = ""; };
  const frames = view.frames?.items || [], segments = view.transcript?.segments || [];
  const needle = filter.trim().toLowerCase();
  const shown = needle ? segments.filter((s) => s.text.toLowerCase().includes(needle)) : segments;
  const goTo = (frame) => {
    setActive(frame.index); setOpen(true);
    const near = segments.find((s) => s.end_s >= frame.t_s) || segments[segments.length - 1];
    if (near) { setActiveSegment(near.index); segRefs.current[near.index]?.scrollIntoView({ block: "nearest", behavior: "smooth" }); }
  };
  const running = ["queued", "running"].includes(view.status), bare = ["none", "no_source"].includes(view.status);
  const words = [L(...STATUS[view.status] || [view.status, view.status]), view.status !== "done" && view.detail, view.next_retry_at && L(`se reintenta a las ${new Date(view.next_retry_at).toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit" })}`, `it is tried again at ${new Date(view.next_retry_at).toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit" })}`)].filter(Boolean).join(", ");
  return (
    <Section title={L("Lo que dice y lo que se ve", "What it says and shows")} data-testid="video-insight" aside={<Menu className="h-btn h-btn-0 h-btn-s h-btn-i" label={L("Opciones", "Options")} items={[
      ...(["done", "partial", "failed"].includes(view.status) ? [{ label: L("Volver a transcribir", "Transcribe again"), icon: "historial", disabled: busy, onSelect: () => analyze({ force: true }) }] : []),
      { label: L("Adjuntar el archivo", "Attach the file"), icon: "bajar", disabled: busy || running, onSelect: () => fileRef.current?.click() },
      { label: L("Usar un archivo de este equipo", "Use a file on this computer"), icon: "document", disabled: busy || running, onSelect: () => setPath("") }]} />}>
      <input ref={fileRef} type="file" accept="video/*,audio/*" hidden onChange={onFile} />
      {words && <p className={running ? "h-carga" : "t3"}>{words}</p>}
      {bare && <button type="button" className="h-btn mt-2" disabled={busy} onClick={() => analyze({ download: true })}>{L("Descargar y transcribir", "Download and transcribe")}</button>}
      {frames.length > 0 && <div className="tira" data-testid="frame-strip">{frames.map((f) => (
        <button key={f.index} type="button" onClick={() => goTo(f)} aria-pressed={active === f.index} aria-label={L(`Fotograma en ${f.time}`, `Frame at ${f.time}`)}><img src={f.url} alt="" loading="lazy" /><span className="num">{f.time}</span></button>))}</div>}
      {view.transcript?.status && view.transcript.status !== "done" && TRANSCRIPT[view.transcript.status] && !bare && !running && <p className="t3 mt-2">{L(...TRANSCRIPT[view.transcript.status])}{view.transcript.error ? ` (${view.transcript.error})` : ""}</p>}
      {segments.length > 0 && <>
        <div className="fila mt-2">
          <button type="button" className="h-btn h-btn-s" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? L("Ocultar la transcripción", "Hide the transcript") : L(`Transcripción, ${view.transcript.word_count} palabras`, `Transcript, ${view.transcript.word_count} words`)}</button>
          {open && <input className="h-campo" style={{ width: 200, height: 24 }} type="search" placeholder={L("Buscar en ella", "Search in it")} aria-label={L("Buscar en la transcripción", "Search the transcript")} value={filter} onChange={(e) => setFilter(e.target.value)} />}
          {view.transcript.via && <span className="t3 f0">{view.transcript.via}{view.transcript.language ? `, ${view.transcript.language}` : ""}</span>}
        </div>
        {open && <ol className="transcrito" data-testid="transcript">
          {shown.map((s) => <li key={s.index} ref={(el) => { segRefs.current[s.index] = el; }} className={activeSegment === s.index ? "reader-paragraph-active" : ""} aria-current={activeSegment === s.index ? "true" : undefined} data-segment={s.index}><span className="t3 num">{s.time}</span><span>{s.text}</span></li>)}
          {shown.length === 0 && <li className="t3">{L("Nada con esas palabras", "Nothing with those words")}</li>}
        </ol>}
      </>}
      {path !== null && <Dialogo title={L("Archivo de este equipo", "File on this computer")} onClose={() => setPath(null)}><form onSubmit={(e) => { e.preventDefault(); const p = path.trim(); setPath(null); if (p) analyze({ path: p }); }}>
        <input className="h-campo" autoFocus value={path} aria-label={L("Ruta del archivo", "File path")} placeholder="D:\Videos\charla.mp4" onChange={(e) => setPath(e.target.value)} />
        <div className="h-pie"><button type="button" className="h-btn" onClick={() => setPath(null)}>{L("Cancelar", "Cancel")}</button><button type="submit" className="h-btn h-btn-1" disabled={!path.trim()}>{L("Transcribir", "Transcribe")}</button></div></form></Dialogo>}
    </Section>
  );
}
