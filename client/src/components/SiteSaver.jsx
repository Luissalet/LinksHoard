import React, { useEffect, useMemo, useRef, useState } from "react";
import { api } from "../api.js";
import { L } from "../lang.js";
import { Field, Menu, Section, useAction } from "./ui.jsx";

const STATUS = { queued: ["En cola", "Queued"], running: ["Guardando", "Saving"], done: ["Terminado", "Finished"], cancelled: ["Cancelado", "Cancelled"], interrupted: ["Interrumpido", "Interrupted"], failed: ["Ha fallado", "Failed"] };
const ITEM = { saved: ["guardada", "saved"], existing: ["ya estaba", "already there"], failed: ["error", "error"], robots: ["no lo permite", "not allowed"] };
const splitList = (s) => s.split(/[\n,]/).map((x) => x.trim()).filter(Boolean);
const BUSY = ["queued", "running"], AGAIN = ["cancelled", "interrupted", "failed"];

/** Map a site or a section of it, pick the pages, and save them in the background while the progress shows. */
export default function SiteSaver({ notify, initialUrl = "", onSaved, onClose }) {
  const [url, setUrl] = useState(initialUrl);
  const [include, setInclude] = useState("");
  const [exclude, setExclude] = useState("");
  const [wholeSite, setWholeSite] = useState(false);
  const [limit, setLimit] = useState(50);
  const [tags, setTags] = useState("");
  const [map, setMap] = useState(null);
  const [picked, setPicked] = useState(new Set());
  const [filter, setFilter] = useState("");
  const [job, setJob] = useState(null);
  const [run, busy] = useAction(notify);
  const timer = useRef(null);
  const visible = useMemo(() => {
    const q = filter.trim().toLowerCase();
    return (map?.urls || []).filter((u) => !q || u.url.toLowerCase().includes(q) || (u.title || "").toLowerCase().includes(q));
  }, [map, filter]);
  const doMap = async (e) => {
    e?.preventDefault();
    if (!url.trim()) return;
    setJob(null);
    const out = await run(() => api.site.map({ url: url.trim(), include: splitList(include), exclude: splitList(exclude), ...(wholeSite ? { path_prefix: "/" } : {}), limit: 1000 }));
    if (out) { setMap(out); setPicked(new Set(out.urls.filter((u) => !u.saved).map((u) => u.url))); }
  };
  const toggle = (u) => setPicked((prev) => { const next = new Set(prev); if (next.has(u)) next.delete(u); else next.add(u); return next; });
  const setAll = (list, on) => setPicked((prev) => { const next = new Set(prev); for (const u of list) (on ? next.add(u.url) : next.delete(u.url)); return next; });
  const start = async () => {
    const urls = [...picked];
    if (!urls.length) return;
    const out = await run(() => api.site.crawl({ urls, limit: Math.min(Math.max(Number(limit) || 50, 1), 500), tags: splitList(tags), delay_ms: 500 }));
    if (out) setJob(out);
  };
  useEffect(() => {
    if (!job || !BUSY.includes(job.status)) return undefined;
    timer.current = setTimeout(async () => {
      try {
        const next = await api.site.crawlGet(job.id);
        setJob(next);
        if (!BUSY.includes(next.status)) { onSaved?.(); notify({ kind: "ok", text: next.saved === 1 ? L("1 página nueva guardada", "1 new page saved") : L(`${next.saved} páginas nuevas guardadas`, `${next.saved} new pages saved`) }); }
      } catch { /* the next tick tries again */ }
    }, 700);
    return () => clearTimeout(timer.current);
  }, [job, notify, onSaved]);
  const [history, setHistory] = useState([]);
  const loadHistory = async () => { try { setHistory((await api.site.crawls()).crawls || []); } catch { /* keep the last list */ } };
  const jobStatus = job?.status;
  useEffect(() => { loadHistory(); }, [jobStatus]);
  const resume = (id) => run(async () => setJob(await api.site.crawlResume(id)));
  // removes the job record only: the pages it saved stay in the library
  const removeJob = (h) => run(async () => { await api.site.crawlDelete(h.id); if (job?.id === h.id) setJob(null); await loadHistory(); }, L("Fuera de la lista; sus páginas siguen guardadas", "Off the list; its pages stay saved"));
  const active = job && BUSY.includes(job.status);
  const done = job ? Math.min(1, job.done / Math.max(1, Math.min(picked.size || job.found, job.found || 1))) : 0;
  return (
    <div className="sitio-g">
      <form onSubmit={doMap} className="form">
        <div className="fila"><input className="h-campo" type="url" required autoFocus placeholder="https://" aria-label={L("Web o sección", "Site or section")} value={url} onChange={(e) => setUrl(e.target.value)} /><button type="submit" className={`h-btn ${map ? "" : "h-btn-1"}`} disabled={busy}>{L("Buscar páginas", "Find pages")}</button></div>
        <div className="campos">
          <Field label={L("Solo las que coincidan con", "Only those matching")}><input className="h-campo" placeholder="/howto/*" value={include} onChange={(e) => setInclude(e.target.value)} /></Field>
          <Field label={L("Menos", "Except")}><input className="h-campo" placeholder="**/old/**, *.pdf" value={exclude} onChange={(e) => setExclude(e.target.value)} /></Field>
        </div>
        <label className="fila"><input type="checkbox" className="h-int" checked={wholeSite} onChange={(e) => setWholeSite(e.target.checked)} />{L("Todo el dominio, no solo esa carpeta", "The whole domain, not only that folder")}</label>
      </form>
      {busy && !map && <p className="h-carga mt-3">{L("Recorriendo el sitio", "Going through the site")}</p>}
      {map && <Section title={L(`${map.total} páginas en ${map.host}`, `${map.total} pages in ${map.host}`)} aside={<span className="t3 f1 num">{L(`${picked.size} marcadas`, `${picked.size} ticked`)}</span>}>
        {(map.blocked_by_robots > 0 || map.robots.crawl_delay) && <p className="t3 f1">{[map.blocked_by_robots && L(`${map.blocked_by_robots} no permite guardarlas el sitio`, `${map.blocked_by_robots} the site does not allow`), map.robots.crawl_delay && L(`pide ${map.robots.crawl_delay} s entre páginas`, `it asks for ${map.robots.crawl_delay} s between pages`)].filter(Boolean).join(", ")}</p>}
        <div className="fila-w mb-2"><input className="h-campo" style={{ width: 200 }} type="search" placeholder={L("Filtrar", "Filter")} aria-label={L("Filtrar la lista", "Filter the list")} value={filter} onChange={(e) => setFilter(e.target.value)} />
          <button type="button" className="h-btn h-btn-s" onClick={() => setAll(visible, true)}>{L("Marcar", "Tick")}</button><button type="button" className="h-btn h-btn-s" onClick={() => setAll(visible, false)}>{L("Desmarcar", "Untick")}</button></div>
        <ul className="elegir mapa" data-testid="map-list">
          {visible.map((u) => <li key={u.url}><label className="h-linea"><input type="checkbox" className="h-cas" checked={picked.has(u.url)} onChange={() => toggle(u.url)} aria-label={u.url} /><span className="crece"><span className="block corta">{u.title || u.url.replace(/^https?:\/\//, "")}</span><span className="t3 f1 block corta">{u.url}</span></span>{u.saved && <span className="t3 f1">{L("ya guardada", "already saved")}</span>}</label></li>)}
          {!visible.length && <li className="t3">{L("Ninguna coincide", "None matches")}</li>}
        </ul>
        <div className="fila-w mt-3">
          <input className="h-campo" style={{ width: 190 }} placeholder={L("Etiquetas", "Tags")} aria-label={L("Etiquetas extra", "Extra tags")} value={tags} onChange={(e) => setTags(e.target.value)} />
          <label className="fila t2">{L("Como mucho", "At most")}<input className="h-campo num" style={{ width: 70 }} type="number" min="1" max="500" value={limit} onChange={(e) => setLimit(e.target.value)} /></label><span className="crece" />
          <button type="button" className="h-btn h-btn-1" disabled={busy || active || !picked.size} onClick={start}>{L(`Guardar ${picked.size}`, `Save ${picked.size}`)}</button></div>
      </Section>}
      {job && <Section title={L(...STATUS[job.status] || [job.status, job.status])} aside={<>
        {active && <button type="button" className="h-btn h-btn-s" onClick={() => run(async () => setJob(await api.site.crawlCancel(job.id)))}>{L("Cancelar", "Cancel")}</button>}
        {AGAIN.includes(job.status) && <button type="button" className="h-btn h-btn-s" onClick={() => resume(job.id)}>{L("Reanudar", "Resume")}</button>}</>}>
        <div data-testid="crawl-progress">
          <div className={`h-prog ${active ? "" : "h-neutro"}`} style={{ "--v": done }} />
          <p className="t2 f1 num mt-1">{L(`${job.done} de ${job.found}: ${job.saved} guardadas, ${job.skipped} omitidas, ${job.failed} con error`, `${job.done} of ${job.found}: ${job.saved} saved, ${job.skipped} skipped, ${job.failed} with errors`)}</p>
          {job.current && <p className="t3 f1 corta">{job.current}</p>}
          {job.results && !active && <ul className="elegir mapa f1 mt-2">{job.results.slice(-60).map((r, i) => <li key={i} className="fila"><span className="corta crece">{r.title || r.url}{r.error ? `: ${r.error}` : ""}</span><span className={r.status === "failed" ? "mal" : "t3"}>{L(...ITEM[r.status] || [r.status, r.status])}</span></li>)}</ul>}
          {job.status === "done" && <p className="mt-2"><a className="enl" href={`#/todo?tag=${encodeURIComponent(job.tag)}`} onClick={onClose}>{L("Verlas en la biblioteca", "See them in the library")}</a></p>}
        </div>
      </Section>}
      {history.length > 0 && <Section title={L("Anteriores", "Earlier ones")}><ul data-testid="crawl-history" className="elegir mapa">
        {history.map((h) => <li key={h.id} className="h-linea"><button type="button" className="crece izq enl-f" onClick={() => run(async () => setJob(await api.site.crawlGet(h.id)))}><span className="block corta">{h.start_url}</span><span className="t3 f1 block">{L(...STATUS[h.status] || [h.status, h.status])}, {L(`${h.saved} guardadas`, `${h.saved} saved`)}, {(h.created_at || "").slice(0, 10)}</span></button>
          <Menu className="h-btn h-btn-0 h-btn-s h-btn-i" label={L("Opciones", "Options")} items={[...(AGAIN.includes(h.status) ? [{ label: L("Reanudar", "Resume"), onSelect: () => resume(h.id) }] : []), { label: L("Quitar de la lista", "Take off the list"), disabled: busy || BUSY.includes(h.status), onSelect: () => removeJob(h) }]} /></li>)}
      </ul></Section>}
    </div>
  );
}
