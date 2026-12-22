import { every } from "../../../server/hoard-commons/fast.js";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../api.js";
import { useApp } from "../App.jsx";
import { L } from "../lang.js";
import { Field, Page, Section, useAction } from "../components/ui.jsx";
import { Ic } from "../components/icons.jsx";
import { formatDuration } from "../format.js";
import Wave from "../components/Wave.jsx";

const TOOLS = [
  { tool: "describe", label: ["Qué suena", "What it sounds like"], help: ["Con qué se parece más", "What it resembles most"] },
  { tool: "timeline", label: ["Por tramos", "By stretches"], help: ["Música, efectos y ambiente, con volumen y pulso", "Music, effects and ambience, with volume and pulse"], detail: true },
  { tool: "sheet", label: ["Hoja de sonido", "Sound sheet"], help: ["Espectrograma, onda, volumen y eventos en una imagen", "Spectrogram, wave, volume and events in one image"], detail: true },
  { tool: "measure", label: ["Medir", "Measure"], help: ["Volumen, picos, ruido y brillo, sin modelos", "Volume, peaks, noise and brightness, without models"] },
  { tool: "realness", label: ["¿Grabado o sintético?", "Recorded or synthetic?"], help: ["Solo orienta", "Only a hint"] },
  { tool: "match", label: ["¿Suena a eso?", "Does it sound like that?"], help: ["Compara con lo que escribes", "Compares with what you write"], query: true },
  { tool: "find", label: ["¿En qué momento?", "At what moment?"], help: ["Los tramos donde suena lo que escribes", "The stretches where what you write sounds"], query: true },
];
const STEP = { venv: ["creando el entorno", "creating the environment"], packages: ["instalando paquetes", "installing packages"], models: ["descargando modelos", "downloading models"] };
const clock = (s) => formatDuration(s) || "0:00";
/** Seconds of «1:23», «83» or «1:02:03»; null when it is not a time. */
export const secondsOf = (text) => { const v = String(text || "").trim().replace(",", "."); if (!v) return null; const p = v.split(":").map(Number); return p.some((x) => !Number.isFinite(x)) ? null : p.reduce((a, x) => a * 60 + x, 0); };

/** What a tool heard, laid along the sound: stretches with how loud they are, or the moments found. */
function Heard({ data, tool, total, now, onSeek }) {
  if (tool === "timeline" && data?.sections?.length) {
    const quiet = Math.min(...data.sections.map((s) => s.lufs ?? 0)) - 6, loud = Math.max(...data.sections.map((s) => s.lufs ?? 0));
    const sharp = (data.events || []).filter((e) => e.exposed !== false);
    return <>
      <p className="t2">{[data.loudness?.integrated_lufs !== undefined && L(`${String(data.loudness.integrated_lufs).replace(".", ",").replace("-", "−")} LUFS en total`, `${data.loudness.integrated_lufs} LUFS overall`), data.music?.tempo && L(`${Math.round(data.music.tempo)} pulsos por minuto`, `${Math.round(data.music.tempo)} beats per minute`)].filter(Boolean).join(", ")}</p>
      <ol className="tramos">{data.sections.map((s) => <li key={s.start} aria-current={now >= s.start && now < s.end && now > 0 ? "true" : undefined}><button type="button" className="num" onClick={() => onSeek(s.start)}>{clock(s.start)}</button><span>{s.label}</span><i style={{ "--v": s.lufs === undefined ? 0 : (s.lufs - quiet) / Math.max(1, loud - quiet) }} title={s.lufs === undefined ? "" : `${s.lufs} LUFS`} /></li>)}</ol>
      {sharp.length > 0 && <ul className="golpes">{sharp.map((e) => <li key={e.t}><button type="button" className="num" onClick={() => onSeek(Math.max(0, e.t - 0.5))}>{clock(e.t)}</button> {e.label}</li>)}</ul>}
    </>;
  }
  if (tool === "find" && data?.segments) return data.segments.length ? <ol className="tramos">{data.segments.map((s) => <li key={s.start}><button type="button" className="num" onClick={() => onSeek(s.start)}>{clock(s.start)}</button><span>{L("hasta", "to")} <span className="num">{clock(s.end)}</span></span><i style={{ "--v": Math.max(0.05, Math.min(1, (s.z || 0) / 6)) }} title={s.verdict} /></li>)}</ol> : <p className="t2">{L("No suena en ningún momento", "It does not sound at any moment")}</p>;
  return null;
}

/** The listening engine: point it at a sound and read what it hears. */
export default function Sentidos() {
  const { notify } = useApp();
  const [run, busy] = useAction(notify);
  const [st, setSt] = useState(null);
  const [sources, setSources] = useState([]);
  const [mode, setMode] = useState("library");
  const [pick, setPick] = useState("");
  const [filePath, setFilePath] = useState("");
  const [url, setUrl] = useState("");
  const [query, setQuery] = useState("");
  const [span, setSpan] = useState(null);        // the stretch picked on the wave, [from, to] in seconds
  const [now, setNow] = useState(0);
  const [playing, setPlaying] = useState(false);
  const audio = useRef(null);
  const [detail, setDetail] = useState("normal");
  const [working, setWorking] = useState("");
  const [result, setResult] = useState(null);
  const [lib, setLib] = useState({ q: "", deep: false, out: null });
  const logRef = useRef(null);
  const load = useCallback(async () => { try { setSt(await api.sentidos.status()); } catch (e) { notify({ kind: "error", text: e.message }); } }, [notify]);
  useEffect(() => { load(); api.sentidos.sources().then((r) => { setSources(r.sources || []); if (r.sources?.[0]) setPick(r.sources[0].path); }).catch(() => {}); }, [load]);
  const settingUp = Boolean(st?.setup?.running);
  useEffect(() => {
    if (!settingUp) return undefined;
    return every(2000, load, { first: false });
  }, [settingUp, load]);
  useEffect(() => { if (logRef.current) logRef.current.scrollTop = logRef.current.scrollHeight; }, [st?.setup?.log?.length]);

  const chosen = mode === "library" ? sources.find((s) => s.path === pick) : null, file = mode === "library" ? pick : mode === "path" ? (/\.\w{2,5}$/.test(filePath.trim()) ? filePath.trim() : "") : "";
  useEffect(() => { setNow(0); setSpan(null); setResult(null); setPlaying(false); }, [file, mode]);
  const seek = (s, play = false) => { setNow(s); const a = audio.current; if (!a) return; a.currentTime = s; if (play) a.play().catch(() => {}); };
  const bound = (i, text) => { const s = secondsOf(text); if (s === null) { if (!text.trim() && span) setSpan(null); return; } const next = span ? [...span] : [0, chosen?.duration || 1e6]; next[i] = s; if (next[1] > next[0]) setSpan(next); };
  const source = () => (mode === "library" ? { path: pick } : mode === "path" ? { path: filePath.trim() } : { url: url.trim() });
  const haveSource = Boolean(mode === "library" ? pick : mode === "path" ? filePath.trim() : url.trim());
  const analyse = async (t) => {
    setWorking(t.tool); setResult(null);
    try {
      const out = await api.sentidos.run({ tool: t.tool, ...source(), query: t.query ? query.trim() : undefined, start: span?.[0], end: span?.[1], detail: t.detail ? detail : undefined, with_data: ["timeline", "find"].includes(t.tool) });
      setResult({ ...out, label: L(...t.label) });
    } catch (e) { setResult({ ok: false, label: L(...t.label), error: e.message }); } finally { setWorking(""); load(); }
  };
  const searchLibrary = async (e) => {
    e.preventDefault();
    setWorking("lib");
    try { setLib((l) => ({ ...l, out: null })); const out = await api.sentidos.run({ tool: "find", query: lib.q.trim(), deep: lib.deep }); setLib((l) => ({ ...l, out })); }
    catch (err) { notify({ kind: "error", text: err.message }); } finally { setWorking(""); }
  };
  const saveSettings = (patch) => { const settings = { ...st.settings, ...patch }; setSt({ ...st, settings }); run(() => api.sentidos.saveSettings({ idle_min: Number(settings.idle_min), warm: !!settings.warm })).then(load); };
  const needsSetup = st && (!st.installed || !st.ready);
  const running = st?.worker?.running;
  const button = (t) => <button key={t.tool} type="button" className="h-btn" title={L(...t.help)} disabled={!haveSource || (t.query && !query.trim()) || Boolean(working) || !st?.installed} onClick={() => analyse(t)}>{working === t.tool ? <span className="h-carga">{L("Escuchando", "Listening")}</span> : L(...t.label)}</button>;

  return (
    <Page title={L("Sentidos", "Senses")} actions={st && <>
      <span className="t3 f1 no-m">{running ? [L("motor en marcha", "engine running"), st.loaded?.clap && L("modelos en memoria", "models in memory")].filter(Boolean).join(", ") : st.installed ? L("motor parado", "engine stopped") : L("sin preparar", "not ready")}</span>
      {needsSetup && <button type="button" className="h-btn h-btn-1" disabled={busy || settingUp} onClick={() => run(() => api.sentidos.setup()).then(load)}>{settingUp ? L("Preparándolo", "Setting it up") : L("Preparar", "Set up")}</button>}
      {st.installed && !running && <button type="button" className="h-btn" disabled={busy} onClick={() => run(() => api.sentidos.start()).then(load)}>{L("Arrancar", "Start")}</button>}
      {running && <button type="button" className="h-btn" disabled={busy} onClick={() => run(() => api.sentidos.stop()).then(load)}>{L("Parar", "Stop")}</button>}</>}>
      {st && needsSetup && <Section title={settingUp ? L("Preparándose", "Getting ready") : L("Hay que prepararlo una vez", "It needs setting up once")}>
        <p className="t2">{settingUp ? L(...STEP[st.setup.step] || [st.setup.step, st.setup.step]) : L("Descarga dos modelos que oyen, unos 1,1 GB. Todo se queda en este equipo.", "It downloads two models that listen, about 1.1 GB. Everything stays on this computer.")}</p>
        {st.setup?.ok === false && st.setup.error && <p className="mal mt-1">{st.setup.error}</p>}
        {st.setup?.log?.length > 0 && <pre ref={logRef} className="registro" data-testid="sentidos-log">{st.setup.log.join("\n")}</pre>}
      </Section>}

      <Section title={L("Un sonido", "A sound")}>
        <div className="form">
          <div className="fila-w">
            <div className="h-seg" role="group" aria-label={L("De dónde", "From where")}>{[["library", L("Descargado", "Downloaded")], ["path", L("Archivo", "File")], ["url", L("Enlace", "Link")]].map(([m, label]) => <button key={m} type="button" aria-pressed={mode === m} onClick={() => setMode(m)}>{label}</button>)}</div>
            <div className="crece origen">
              {mode === "library" && (sources.length === 0 ? <span className="t3">{L("Nada descargado todavía", "Nothing downloaded yet")}</span> : <select className="h-sel" value={pick} onChange={(e) => setPick(e.target.value)} aria-label={L("Audio o vídeo descargado", "Downloaded audio or video")} data-testid="sentidos-source">{sources.map((s) => <option key={s.path} value={s.path}>{s.title}{s.duration ? `, ${formatDuration(s.duration)}` : ""}</option>)}</select>)}
              {mode === "path" && <input className="h-campo" aria-label={L("Ruta del archivo", "File path")} value={filePath} onChange={(e) => setFilePath(e.target.value)} placeholder="C:\Audio\sonido.wav" />}
              {mode === "url" && <input className="h-campo" aria-label={L("Enlace", "Link")} value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://" />}
            </div>
          </div>
          {file && <div className="sonido">
            {chosen?.url && <button type="button" className="h-btn h-btn-i" aria-label={playing ? L("Pausar", "Pause") : L("Escuchar", "Listen")} title={playing ? L("Pausar", "Pause") : L("Escuchar", "Listen")} onClick={() => (playing ? audio.current.pause() : seek(span && (now < span[0] || now >= span[1]) ? span[0] : now, true))}><Ic n={playing ? "pausa" : "play"} /></button>}
            <Wave key={file} src={`/api/sentidos/wave?path=${encodeURIComponent(file)}`} at={now} height={92} onSeek={(s) => { setSpan(null); seek(s); }} onSelect={(s) => setSpan(s.map((x) => Math.round(x * 10) / 10))} picked={span} label={L("Sonido: arrastra para elegir un tramo", "Sound: drag to pick a stretch")}
              bands={result?.data?.segments?.map((s) => ({ at: s.start, to: s.end })) || []} marks={(result?.data?.events || []).filter((e) => e.exposed !== false).map((e) => e.t)} />
            {chosen?.url && <audio ref={audio} src={chosen.url} preload="metadata" onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onTimeUpdate={(e) => { const s = e.currentTarget.currentTime; setNow(s); if (span && s >= span[1]) e.currentTarget.pause(); }} />}
          </div>}
          <div className="fila-w t2">
            <label className="fila">{L("Solo de", "Only from")}<input className="h-campo hora-c num" inputMode="numeric" placeholder="0:00" key={`a${span?.[0]}`} defaultValue={span ? clock(span[0]) : ""} onBlur={(e) => bound(0, e.target.value)} /></label>
            <label className="fila">{L("a", "to")}<input className="h-campo hora-c num" inputMode="numeric" placeholder={L("final", "end")} key={`b${span?.[1]}`} defaultValue={span ? clock(span[1]) : ""} onBlur={(e) => bound(1, e.target.value)} /></label>
            {span && <button type="button" className="h-btn h-btn-0 h-btn-s" onClick={() => setSpan(null)}>{L("Entero", "All of it")}</button>}
            <span className="crece" />
            <label className="fila">{L("Detalle", "Detail")}<select className="h-sel" value={detail} onChange={(e) => setDetail(e.target.value)}><option value="low">{L("Poco", "Low")}</option><option value="normal">{L("Normal", "Normal")}</option><option value="high">{L("Mucho", "High")}</option></select></label>
          </div>
          <div className="fila-w" data-testid="sentidos-tools">{TOOLS.filter((t) => !t.query).map(button)}</div>
          <div className="fila-w"><input className="h-campo" style={{ width: 260 }} aria-label={L("Lo que buscas", "What you look for")} value={query} onChange={(e) => setQuery(e.target.value)} placeholder={L("a door slamming (mejor en inglés)", "a door slamming")} />{TOOLS.filter((t) => t.query).map(button)}</div>
        </div>
        {result && <div className="resultado" data-testid="sentidos-result">
          <div className="fila"><b>{result.label}</b><span className="t3 corta crece">{result.source?.label}</span>{result.ok && result.text && <button type="button" className="h-btn h-btn-s" onClick={() => navigator.clipboard?.writeText(result.text).then(() => notify({ kind: "ok", text: L("Copiado", "Copied") }))}>{L("Copiar", "Copy")}</button>}</div>
          {result.ok ? <>
            {result.image_name && <a href={api.sentidos.sheetUrl(result.image_name)} target="_blank" rel="noreferrer"><img src={api.sentidos.sheetUrl(result.image_name)} alt={L("Hoja de sonido: espectrograma, onda, volumen y eventos", "Sound sheet: spectrogram, wave, volume and events")} /></a>}
            <Heard data={result.data} tool={result.tool} now={now} onSeek={(s) => seek(s, true)} />
            {result.data ? <details className="t3 f1 mt-2"><summary>{L("Como lo recibe un asistente", "As an assistant gets it")}</summary><pre>{result.text}</pre></details> : <pre>{result.text}</pre>}
          </> : <p className="mal">{result.error}</p>}
        </div>}
      </Section>

      <Section title={L("En los vídeos pasados a texto", "In the videos turned into text")}>
        <form onSubmit={searchLibrary} className="fila-w">
          <input className="h-campo" style={{ width: 260 }} aria-label={L("Qué suena", "What it sounds like")} value={lib.q} onChange={(e) => setLib({ ...lib, q: e.target.value })} placeholder="orchestral, piano, cafe" required />
          <button type="submit" className="h-btn" disabled={working === "lib" || !lib.q.trim()}>{L("Buscar", "Search")}</button>
          <label className="fila"><input type="checkbox" className="h-cas" checked={lib.deep} onChange={(e) => setLib({ ...lib, deep: e.target.checked })} />{L("Escuchar también lo descargado, es lento", "Listen to the downloads too, it is slow")}</label>
          {working === "lib" && <span className="h-carga">{L("Buscando", "Searching")}</span>}
        </form>
        {lib.out && <div className="mt-3" data-testid="sentidos-search">
          {lib.out.indexed?.length ? <ul>{lib.out.indexed.map((h) => (
            <li key={`${h.link_id}-${h.ref}`} className="h-linea"><Ic n="audio" /><div className="crece"><a className="enl" href={`#/link/${h.link_id}?from=%23%2Fsentidos`}>{h.title || h.link_id}</a><span className="t3 f1 num"> {formatDuration(h.start_s)} {L("a", "to")} {formatDuration(h.end_s)}</span><span className="block t2">{h.label}{h.also ? `, ${h.also}` : ""}</span></div></li>))}</ul>
            : <p className="t3">{L("Ninguno suena así", "None sounds like that")}</p>}
          {lib.out.library && <pre className="registro">{lib.out.library.ok ? lib.out.library.text : lib.out.library.error}</pre>}
        </div>}
      </Section>

      {st && <Section title={L("Motor", "Engine")}>
        <div className="ajuste"><span>{L("Pararlo tras estos minutos sin uso", "Stop it after these minutes unused")}<small className="t3 block">{L("0 no lo para. Con los modelos cargados ocupa unos 2 GB.", "0 never stops it. With the models loaded it takes about 2 GB.")}</small></span><input className="h-campo num" type="number" min="0" max="1440" defaultValue={st.settings.idle_min} key={st.settings.idle_min} aria-label={L("Minutos sin uso", "Minutes unused")} onBlur={(e) => { if (Number(e.target.value) !== Number(st.settings.idle_min)) saveSettings({ idle_min: e.target.value }); }} /></div>
        <label className="ajuste"><span>{L("Cargar los modelos al arrancar", "Load the models when starting")}</span><input type="checkbox" className="h-int" checked={!!st.settings.warm} onChange={(e) => saveSettings({ warm: e.target.checked })} /></label>
        <p className="t3 f1 mt-1" data-testid="sentidos-state">{[L("Entorno", "Environment") + (st.installed ? L(" instalado", " installed") : L(" sin instalar", " not installed")), st.models ? (st.models.ready ? L("modelos descargados", "models downloaded") : L("faltan los modelos", "models missing")) : "", running && st.worker.calls ? L(`${st.worker.calls} consultas`, `${st.worker.calls} queries`) : "", st.threads ? L(`${st.threads} hilos, ${st.precision}`, `${st.threads} threads, ${st.precision}`) : ""].filter(Boolean).join(", ")}</p>
      </Section>}
    </Page>
  );
}
