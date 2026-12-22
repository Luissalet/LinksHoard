import { every } from "../../../server/hoard-commons/fast.js";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api } from "../api.js";
import { L, locale } from "../lang.js";
import { formatDuration } from "../format.js";
import { Dialogo, Menu } from "./ui.jsx";
import { LoginButton } from "./SiteLogin.jsx";
import Film from "./Film.jsx";
import VideoDigest, { STAGES } from "./VideoDigest.jsx";

const STATUS = { queued: ["En cola", "Queued"], running: ["Transcribiendo", "Transcribing"], partial: ["Falta una parte", "A part is missing"], failed: ["No se ha podido transcribir", "Could not transcribe it"], no_source: ["Falta el archivo del vídeo", "The video file is missing"] };
const TRANSCRIPT = { skipped: ["Ahora no hay quien transcriba; se reintentará solo", "Nothing can transcribe now; it will be tried again"], failed: ["La transcripción ha fallado", "The transcription failed"], no_audio: ["El vídeo no tiene audio", "The video has no audio"], no_speech: ["No se oye hablar a nadie", "Nobody is heard speaking"], pending: ["Falta la transcripción", "The transcript is missing"] };
const PAUSE_S = 1.6, LONG = 5;

/** What is said, as text to read: one block per chapter (or one for all), in paragraphs cut at the pauses. */
function blocksOf(chapters, lines) {
  const parts = (list) => list.reduce((out, l, i) => {
    const last = out[out.length - 1], before = list[i - 1];
    if (!last || last.length >= LONG || (before && l.at - before.to > PAUSE_S && last.length > 1)) out.push([l]); else last.push(l);
    return out;
  }, []);
  if (!chapters.length) return lines.length ? [{ at: 0, title: "", about: "", parts: parts(lines) }] : [];
  return chapters.map((c, i) => ({ ...c, parts: parts(lines.filter((l) => (l.at >= c.at || i === 0) && (l.at < c.to || i === chapters.length - 1))) }));
}

/** Ask the video: the answer brings the moments it comes from. */
function Ask({ linkId, onSeek, notify }) {
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState(null);
  const [asking, setAsking] = useState(false);
  const ask = async (e) => {
    e.preventDefault();
    if (!question.trim()) return;
    setAsking(true); setAnswer(null);
    try { setAnswer(await api.videoDigest.ask(linkId, question.trim())); } catch (err) { notify({ kind: "error", text: err.message }); } finally { setAsking(false); }
  };
  return (
    <div className="sec">
      <form onSubmit={ask} className="fila">
        <input className="h-campo" placeholder={L("Preguntarle al vídeo", "Ask the video")} aria-label={L("Pregunta al vídeo", "Question to the video")} value={question} onChange={(e) => setQuestion(e.target.value)} />
        <button type="submit" className="h-btn" disabled={asking || !question.trim()}>{L("Preguntar", "Ask")}</button>
      </form>
      {asking && <p className="h-carga mt-2">{L("Buscando en el vídeo", "Looking in the video")}</p>}
      {answer && <div data-testid="digest-answer">
        {answer.sentences?.length ? answer.sentences.map((x, i) => <p key={i} className="respuesta">{x.text}{" "}{x.citations.map((c) => <button type="button" key={`${c.ref}-${c.quote}`} className="article-citation num" onClick={() => onSeek(c.start_s)} title={`«${c.quote}», ${c.kind === "screen" ? L("en pantalla", "on screen") : L("de voz", "spoken")}`}>{c.time}</button>)}</p>)
          : <p className="t2 mt-2">{answer.message || L("El vídeo no responde a eso", "The video does not answer that")}</p>}
        {answer.rejected_sentences ? <p className="t3 f1 mt-1">{L(`${answer.rejected_sentences} frases fuera: citaban algo que no está en el vídeo`, `${answer.rejected_sentences} sentences left out: they quoted something not in the video`)}</p> : null}
      </div>}
    </div>
  );
}

/** A saved video, watched and read at once: the picture, its strip, its chapters and every sentence, which plays from where it is pressed. */
export default function VideoReading({ linkId, kind, notify, segment, startAt }) {
  const [page, setPage] = useState(null);
  const [view, setView] = useState(null);
  const [now, setNow] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [busy, setBusy] = useState(false);
  const [find, setFind] = useState("");
  const [path, setPath] = useState(null);
  const player = useRef(null), fileRef = useRef(null), text = useRef(null), begun = useRef(false), touched = useRef(0);
  const load = useCallback(async () => {
    try { const [p, v] = await Promise.all([api.links.videoPage(linkId), api.links.video(linkId)]); setPage(p); setView(v); } catch { /* the page keeps working without it */ }
  }, [linkId]);
  useEffect(() => { load(); }, [load]);
  const digesting = ["queued", "running"].includes(page?.text.status), hearing = ["queued", "running"].includes(view?.status), working = digesting || hearing;
  useEffect(() => {
    if (!working) return undefined;
    return every(2500, load, { first: false });
  }, [working, load]);

  const seek = useCallback((s, play = true) => {
    setNow(s);
    const v = player.current;
    if (!v) return;
    v.currentTime = s;
    if (play) v.play?.().catch(() => {});
  }, []);
  // #/link/<id>?t=<seconds> shows that moment; ?segment=<n> (a passage of the memory) goes to those words. Once, and without starting to sound
  useEffect(() => {
    if (begun.current || !page) return;
    const n = segment === null || segment === undefined || segment === "" ? null : page.lines.find((l) => l.n === Number(segment));
    const t = n ? n.at : startAt ? Number(startAt) : null;
    if (t === null || !Number.isFinite(t)) return;
    begun.current = true;
    seek(t, false);
    if (n) requestAnimationFrame(() => text.current?.querySelector('[aria-current="true"]')?.scrollIntoView({ block: "center" }));
  }, [page, segment, startAt, seek]);

  const line = useMemo(() => { const all = page?.lines || []; let at = -1; for (const l of all) { if (l.at > now + 0.05) break; at = l.n; } return now > 0 ? at : -1; }, [page, now]);
  // the text follows what sounds, unless the person has just moved it
  useEffect(() => {
    if (!playing || line < 0 || Date.now() - touched.current < 6000) return;
    const el = text.current?.querySelector(`[data-segment="${line}"]`), box = el?.closest(".h-rueda");
    if (!el || !box) return;
    const a = el.getBoundingClientRect(), b = box.getBoundingClientRect(), top = b.top + (player.current?.getBoundingClientRect().height || 0) + 24;
    if (a.top < top || a.bottom > b.bottom - 40) box.scrollBy({ top: a.top - top - 40, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
  }, [line, playing]);
  const blocks = useMemo(() => (page ? blocksOf(page.photos ? [] : page.chapters, page.lines) : []), [page]);

  if (!page || !view) return null;
  if (view.status === "none" && page.text.status === "none" && kind !== "video" && !view.video_candidate) return null;
  const act = async (fn) => { setBusy(true); try { await fn(); await load(); } catch (e) { notify({ kind: "error", text: e.message }); } finally { setBusy(false); } };
  const hear = (extra = {}) => act(() => api.links.analyzeVideo(linkId, extra));
  const digest = () => act(() => api.videoDigest.run(linkId, {}));
  const onFile = (e) => { const file = e.target.files?.[0]; if (file) act(() => api.links.uploadVideo(linkId, file)); e.target.value = ""; };
  const read = ["done", "partial"].includes(page.text.status), bare = ["none", "no_source"].includes(view.status) && !read;
  const needle = find.trim().toLowerCase(), hits = needle ? page.lines.filter((l) => l.text.toLowerCase().includes(needle)) : null;
  const again = view.next_retry_at && L(`se reintenta a las ${new Date(view.next_retry_at).toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit" })}`, `it is tried again at ${new Date(view.next_retry_at).toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit" })}`);
  const state = digesting ? [L("Pasando a texto", "Turning into text"), page.text.stage && L(...(STAGES[page.text.stage] || STAGES.media))] : [STATUS[view.status] && !(bare && !page.file) && L(...STATUS[view.status]), view.status !== "done" && view.detail, again];
  const words = state.filter(Boolean).join(", "), unheard = !bare && !working && !page.photos && TRANSCRIPT[view.transcript?.status];
  const said = (l) => <span key={l.n} role="button" tabIndex={0} data-segment={l.n} aria-current={line === l.n ? "true" : undefined} onClick={() => { if (!window.getSelection()?.toString()) seek(l.at); }} onKeyDown={(e) => { if (e.key === "Enter") seek(l.at); }}>{l.text} </span>;
  return (
    <section className="video-l" data-testid="video-insight" onWheel={() => { touched.current = Date.now(); }} onTouchMove={() => { touched.current = Date.now(); }}>
      <input ref={fileRef} type="file" accept="video/*,audio/*" hidden onChange={onFile} />
      {page.play && <video ref={player} className={`cine ${playing ? "pega" : ""}`} controls playsInline preload="metadata" src={page.play} poster={page.strip[0]?.url} data-look="content"
        onTimeUpdate={(e) => setNow(e.currentTarget.currentTime)} onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onLoadedMetadata={(e) => { if (now > 0) e.currentTarget.currentTime = now; }} />}
      <Film strip={page.photos ? [] : page.strip} seconds={page.seconds} chapters={page.chapters} at={now} onSeek={seek} height={56} />
      {page.about && <p className="entradilla">{page.about}</p>}
      {page.points.length > 0 && <ul className="claves">{page.points.map((p) => <li key={p}>{p}</li>)}</ul>}
      <div className="fila video-b">
        {words && <span className={working ? "h-carga" : "t3"}>{words}</span>}
        {page.text.status === "failed" && <span className="mal f1">{page.text.error}</span>}
        {unheard && <span className="t3">{L(...unheard)}{view.transcript.error ? ` (${view.transcript.error})` : ""}</span>}
        {!working && !read && <button type="button" className="h-btn" disabled={busy} onClick={digest}>{page.text.status === "failed" ? L("Reintentar", "Retry") : page.lines.length ? L("Sacar capítulos y resumen", "Make chapters and a summary") : L("Pasar a texto", "Turn into text")}</button>}
        {page.text.login && <LoginButton login={page.text.login} onSaved={digest} />}
        {page.lines.length > 6 && <input className="h-campo busca-v" type="search" placeholder={L("Buscar en lo que dice", "Search what it says")} aria-label={L("Buscar en la transcripción", "Search the transcript")} value={find} onChange={(e) => setFind(e.target.value)} />}
        <span className="crece" />
        <Menu className="h-btn h-btn-0 h-btn-s h-btn-i" label={L("Opciones del vídeo", "Video options")} items={[
          ...(["done", "partial", "failed"].includes(view.status) ? [{ label: L("Volver a transcribir", "Transcribe again"), icon: "historial", disabled: busy || working, onSelect: () => hear({ force: true }) }] : []),
          ...(bare ? [{ label: L("Descargar y solo transcribir", "Download and only transcribe"), icon: "bajar", disabled: busy || working, onSelect: () => hear({ download: true }) }] : []),
          { label: L("Adjuntar el archivo", "Attach the file"), icon: "document", disabled: busy || working, onSelect: () => fileRef.current?.click() },
          { label: L("Usar un archivo de este equipo", "Use a file on this computer"), icon: "coleccion", disabled: busy || working, onSelect: () => setPath("") }]} />
      </div>
      {hits ? <ol className="transcrito" data-testid="transcript-hits">{hits.map((l) => <li key={l.n}><button type="button" className="t3 num enl-f" onClick={() => seek(l.at)}>{formatDuration(l.at) || "0:00"}</button><span>{said(l)}</span></li>)}{!hits.length && <li className="t3">{L("Nada con esas palabras", "Nothing with those words")}</li>}</ol>
        : <div className="dicho" ref={text} data-testid="transcript">{blocks.map((b) => (
          <section key={b.at}>
            {b.title && <h2><button type="button" className="num" onClick={() => seek(b.at)} aria-label={L(`Ir a ${b.title}`, `Go to ${b.title}`)}>{formatDuration(b.at) || "0:00"}</button>{b.title}</h2>}
            {b.parts.map((p) => <p key={p[0].n}>{p.map(said)}</p>)}
            {!b.parts.length && b.about && <p className="t3">{b.about}</p>}
          </section>))}</div>}
      {read && <Ask linkId={linkId} onSeek={seek} notify={notify} />}
      {read && <details className="sec para-ia"><summary>{L("Lo que recibe un asistente", "What an assistant is given")}</summary><VideoDigest linkId={linkId} notify={notify} onRun={load} /></details>}
      {path !== null && <Dialogo title={L("Archivo de este equipo", "File on this computer")} onClose={() => setPath(null)}><form onSubmit={(e) => { e.preventDefault(); const p = path.trim(); setPath(null); if (p) hear({ path: p }); }}>
        <input className="h-campo" autoFocus value={path} aria-label={L("Ruta del archivo", "File path")} placeholder="D:\Videos\charla.mp4" onChange={(e) => setPath(e.target.value)} />
        <div className="h-pie"><button type="button" className="h-btn" onClick={() => setPath(null)}>{L("Cancelar", "Cancel")}</button><button type="submit" className="h-btn h-btn-1" disabled={!path.trim()}>{L("Transcribir", "Transcribe")}</button></div></form></Dialogo>}
    </section>
  );
}
