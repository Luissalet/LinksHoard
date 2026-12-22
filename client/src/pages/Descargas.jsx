import { every } from "../../../server/hoard-commons/fast.js";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api } from "../api.js";
import { useApp } from "../App.jsx";
import { L } from "../lang.js";
import { ConfirmDialog, Menu, Page, Section, useAction } from "../components/ui.jsx";
import { Ic } from "../components/icons.jsx";
import { asThing } from "../gestures.js";
import { formatBytes, formatDate, formatDuration } from "../format.js";
import { useCopilotRefresh } from "../useCopilotRefresh.js";
import { LoginButton } from "../components/SiteLogin.jsx";
import Wave from "../components/Wave.jsx";

const ACTIVE = ["queued", "downloading", "processing"];
/** What to call something that has no title yet: the file its address names, or the site. */
function nameOf(item) {
  if (item.title) return item.title;
  try { const u = new URL(item.url), last = decodeURIComponent(u.pathname.split("/").filter(Boolean).pop() || ""); return last || u.hostname; } catch { return item.url; }
}
const siteOf = (item) => { if (item.platform && !/yt-dlp/.test(item.platform)) return item.platform; try { return new URL(item.url).hostname.replace(/^www\./, ""); } catch { return ""; } };

/** What was brought, seen: the frame of a video, the picture, or the wave of a sound. A press plays it. */
function Look({ item, open, onOpen }) {
  const [broken, setBroken] = useState(false);
  const file = item.files[0], kind = file?.kind || item.kind || "";
  const inside = kind === "audio" ? <Wave src={api.media.waveUrl(item.id)} height={46} /> : !broken && ["video", "image"].includes(kind) ? <img src={api.media.stillUrl(item.id)} alt="" loading="lazy" onError={() => setBroken(true)} /> : <Ic n={kind || "bajar"} />;
  if (item.status !== "done" || !file) return <span className={`mini ${item.status === "done" ? "" : "vacia"}`}><Ic n={{ audio: "audio", image: "image" }[item.format] || "bajar"} /></span>;
  const label = open ? L("Ocultar", "Hide") : kind === "image" ? L("Ver", "View") : L("Reproducir", "Play");
  return <button type="button" className={`mini ${kind}`} aria-expanded={open} title={label} aria-label={`${label}: ${nameOf(item)}`} onClick={onOpen}>{inside}{kind !== "image" && <span className="toca"><Ic n={open ? "arriba" : "play"} /></span>}{item.duration && kind !== "image" ? <span className="dura num">{formatDuration(item.duration)}</span> : null}</button>;
}

const HOW = { env: ["variable de entorno", "environment variable"], path: ["PATH", "PATH"], sibling: ["carpeta de Writer", "Writer's folder"], "python-module": ["módulo de Python", "Python module"], imageio: ["imageio-ffmpeg", "imageio-ffmpeg"] };

function Player({ item, index }) {
  const file = item.files[index];
  if (!file) return null;
  const src = api.media.fileUrl(item.id, index);
  if (file.kind === "video") return <video className="visor" controls preload="metadata" src={src} />;
  if (file.kind === "audio") return <audio className="visor" controls preload="metadata" src={src} />;
  if (file.kind === "image") return <img className="visor" src={src} alt={file.name} loading="lazy" />;
  return <a className="enl" href={`${src}&download=1`}>{L("Descargar", "Download")} {file.name}</a>;
}

function Item({ item, onChange, run, busy }) {
  const [open, setOpen] = useState(false);
  const [index, setIndex] = useState(0);
  const [removing, setRemoving] = useState(null);
  const active = ACTIVE.includes(item.status), done = item.status === "done", failed = item.status === "failed", stopped = item.status === "cancelled";
  const retry = async () => { await run(() => api.media.retry(item.id), L("Otra vez en cola", "Queued again")); onChange(); };
  const remove = async () => { const files = removing === "files"; setRemoving(null); await run(() => api.media.remove(item.id, files), files ? L("Archivos borrados", "Files deleted") : L("Fuera de la lista", "Off the list")); onChange(); };
  const facts = [item.uploader, siteOf(item), item.total_bytes ? formatBytes(item.total_bytes) : "", item.files.length > 1 ? L(`${item.files.length} archivos`, `${item.files.length} files`) : "", formatDate(item.finished_at || item.created_at)].filter(Boolean).join(", ");
  const [why, detail] = String(item.error || "").split(/\s*Detalle:\s*/);
  const progress = item.status === "queued" ? L("En cola", "Queued") : [item.detail || L("Descargando", "Downloading"), item.progress ? `${Math.round(item.progress)} %` : "", item.speed, item.eta && L(`quedan ${item.eta}`, `${item.eta} left`)].filter(Boolean).join(", ");
  return (
    <li className="h-linea descarga" {...(item.link_id ? { ...asThing("link", item.link_id, item.title || item.url, item.kind || "video"), tabIndex: 0 } : {})}>
      <Look item={item} open={open} onOpen={() => setOpen(!open)} />
      <div className="crece">
        <span className="medio corta block" title={item.url}>{nameOf(item)}</span>
        {active ? <><div className={`h-prog ${item.progress ? "" : "h-neutro"}`} style={{ "--v": Math.max(0.02, (item.progress || 0) / 100) }} role="progressbar" aria-valuenow={Math.round(item.progress || 0)} aria-valuemin="0" aria-valuemax="100" /><span className="t2 f1 num">{progress}</span></>
          : <span className="t3 f1 block">{facts}, <a className="enl" href={item.url} target="_blank" rel="noreferrer">{L("original", "original")}</a></span>}
        {failed && <p className="mal f1" title={detail}>{why}</p>}
        {failed && item.login && <LoginButton login={item.login} onSaved={retry} />}
        {stopped && <span className="t2 f1">{L("Cancelada", "Cancelled")}</span>}
        {done && item.detail && <span className="t3 f1 block">{item.detail}</span>}
        {done && item.cookies_browser && <span className="t3 f1 block">{L("Con las cookies de", "With the cookies of")} {item.cookies_browser}</span>}
        {item.files.length > 1 && <ul className="fila-w f1 archivos">{item.files.map((f, i) => <li key={f.path}><button type="button" className="enl" aria-pressed={open && i === index} onClick={() => { setIndex(i); setOpen(true); }} title={f.path}>{f.name}</button>{f.size ? <span className="t3"> {formatBytes(f.size)}</span> : null}</li>)}</ul>}
        {open && <Player item={item} index={index} />}
      </div>
      {active && <button type="button" className="h-btn h-btn-s" onClick={async () => { await run(() => api.media.cancel(item.id)); onChange(); }} disabled={busy}>{L("Cancelar", "Cancel")}</button>}
      {(failed || stopped) && <button type="button" className="h-btn h-btn-s" onClick={retry} disabled={busy}>{L("Reintentar", "Retry")}</button>}
      <Menu className="h-btn h-btn-0 h-btn-s h-btn-i" label={L("Opciones", "Options")} items={[
        ...(item.link_id ? [{ label: L("Ver en la biblioteca", "See in the library"), icon: "page", onSelect: () => { window.location.hash = `#/link/${item.link_id}?from=%23%2Fdescargas`; } }] : []),
        ...(item.files.length ? [{ label: L("Mostrar en su carpeta", "Show in its folder"), icon: "coleccion", onSelect: () => run(() => api.media.reveal(item.id, index)) }] : []),
        { label: L("Copiar la dirección", "Copy the address"), icon: "copiar", onSelect: () => navigator.clipboard.writeText(item.url) },
        ...(active ? [] : [null, { label: L("Quitar de la lista", "Take off the list"), onSelect: () => setRemoving("row") }, ...(item.files.length ? [{ label: L("Borrar los archivos", "Delete the files"), danger: true, onSelect: () => setRemoving("files") }] : [])])]} />
      <ConfirmDialog open={!!removing} title={removing === "files" ? L("¿Borrar los archivos?", "Delete the files?") : L("¿Quitar de la lista?", "Take it off the list?")} text={removing === "files" ? L("Se borran del disco, sin papelera.", "They are deleted from the disk, with no bin.") : L("Los archivos se quedan en el disco.", "The files stay on the disk.")} confirmLabel={removing === "files" ? L("Borrar", "Delete") : L("Quitar", "Take off")} onConfirm={remove} onCancel={() => setRemoving(null)} />
    </li>
  );
}

function Tools({ run, busy }) {
  const { notify } = useApp();
  const [tools, setTools] = useState(null);
  const load = useCallback(async () => { try { setTools(await api.media.tools(true)); } catch (e) { notify({ kind: "error", text: e.message }); } }, [notify]);
  useEffect(() => { load(); }, [load]);
  const update = async () => {
    const out = await run(() => api.media.updateTools());
    if (!out) return;
    notify({ kind: out.results.every((r) => r.ok) ? "ok" : "error", text: out.results.map((r) => (r.ok ? r.updated ? `${r.tool} ${r.after || ""}` : L(`${r.tool} ya estaba al día`, `${r.tool} was up to date`) : `${r.tool}: ${r.error}`)).join(". ") });
    load();
  };
  const rows = tools ? [["yt-dlp", tools.ytdlp, L("vídeo y audio", "video and audio")], ["gallery-dl", tools.gallerydl, L("fotos y carruseles", "photos and carousels")], ["ffmpeg", tools.ffmpeg, L("unir y convertir", "join and convert")]] : [];
  const missing = rows.filter(([, t]) => !t.found);
  return (
    <Section title={L("Programas", "Programs")} aside={<button type="button" className="h-btn h-btn-s" onClick={update} disabled={busy || !tools}>{L("Actualizar", "Update")}</button>}>
      {!tools ? <p className="h-carga">{L("Comprobando", "Checking")}</p> : <ul className="programas">{rows.map(([name, t, what]) => <li key={name} title={[what, t.path, t.how && L(...(HOW[t.how] || [t.how, t.how]))].filter(Boolean).join(", ")}><span className="medio">{name}</span> {t.found ? <span className="t3 num">{String(t.version || L("versión desconocida", "unknown version")).replace(/^N-\d+-g[0-9a-f]+-(\d{4})(\d\d)(\d\d)$/, "$1.$2.$3")}</span> : <span className="mal">{L("no está", "missing")}</span>}</li>)}</ul>}
      {missing.length > 0 && <p className="t3 f1 mt-2">{L("Se instalan con", "Install them with")} <code>{tools.install_command}</code>{!tools.ffmpeg.found && <> {L("y", "and")} <code>winget install Gyan.FFmpeg</code></>}</p>}
    </Section>
  );
}

export default function Descargas() {
  const { notify, refresh } = useApp();
  const [data, setData] = useState(null);
  const [form, setForm] = useState({ url: "", format: "auto", quality: "best", save_link: true, playlist: false });
  const [settings, setSettings] = useState(null);
  const [run, busy] = useAction(notify);
  const alive = useRef(true);
  const load = useCallback(async () => {
    try { const out = await api.media.list({ limit: 100 }); if (alive.current) setData(out); } catch (e) { if (alive.current) notify({ kind: "error", text: e.message }); }
  }, [notify]);
  useEffect(() => { alive.current = true; load(); api.media.settings().then(setSettings).catch(() => {}); return () => { alive.current = false; }; }, [load]);
  useCopilotRefresh(load);
  const hasActive = useMemo(() => !!data?.items.some((i) => ACTIVE.includes(i.status)), [data]);
  useEffect(() => {
    if (!hasActive) return undefined;
    return every(1000, load, { first: false });
  }, [hasActive, load]);
  // a finished download may have saved a link: keep the sidebar counters honest
  const wasActive = useRef(false);
  useEffect(() => { if (wasActive.current && !hasActive) refresh(); wasActive.current = hasActive; }, [hasActive, refresh]);
  const start = async (e) => {
    e.preventDefault();
    const url = form.url.trim();
    if (!url) return;
    const out = await run(() => api.media.start({ url, format: form.format, quality: form.quality, save_link: form.save_link, playlist: form.playlist }));
    if (out) { if (out.existing) notify({ kind: "ok", text: L("Ya se está descargando", "Already downloading") }); setForm({ ...form, url: "" }); load(); }
  };
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.type === "checkbox" ? e.target.checked : e.target.value });
  const items = data?.items || [];
  return (
    <Page title={L("Descargas", "Downloads")}>
      <form onSubmit={start} className="sec bajar">
        <input className="h-campo" type="url" required placeholder={L("Pegar la dirección de un vídeo, un audio o unas fotos", "Paste the address of a video, an audio or some photos")} aria-label={L("Enlace", "Link")} value={form.url} onChange={set("url")} />
        <select className="h-sel" value={form.format} onChange={set("format")} aria-label={L("Formato", "Format")}><option value="auto">{L("Lo que haya", "Whatever it is")}</option><option value="video">{L("Vídeo, MP4", "Video, MP4")}</option><option value="audio">{L("Solo audio, MP3", "Audio only, MP3")}</option><option value="image">{L("Fotos", "Photos")}</option></select>
        <select className="h-sel" value={form.quality} onChange={set("quality")} disabled={!["auto", "video"].includes(form.format)} aria-label={L("Calidad", "Quality")}><option value="best">{L("La mejor", "The best")}</option><option value="1080">1080p</option><option value="720">720p</option><option value="480">480p</option></select>
        <button type="submit" className="h-btn h-btn-1" disabled={busy}>{L("Descargar", "Download")}</button>
        <div className="fila-w opciones">
          <label className="fila"><input type="checkbox" className="h-cas" checked={form.save_link} onChange={set("save_link")} />{L("También a la biblioteca", "To the library too")}</label>
          <label className="fila"><input type="checkbox" className="h-cas" checked={form.playlist} onChange={set("playlist")} />{L("La lista entera, hasta 50", "The whole playlist, up to 50")}</label>
          {settings && <a className="t3 f1 corta carpeta" href="#/ajustes" title={settings.dir}>{settings.dir}</a>}
        </div>
      </form>
      <Section>
        {data && items.length === 0 && <p className="vac">{L("Nada descargado todavía", "Nothing downloaded yet")}</p>}
        <ul className="descargas">{items.map((item) => <Item key={item.id} item={item} onChange={load} run={run} busy={busy} />)}</ul>
      </Section>
      <Tools run={run} busy={busy} />
    </Page>
  );
}
