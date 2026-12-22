import React, { useCallback, useEffect, useState } from "react";
import { api } from "../api.js";
import { L, locale } from "../lang.js";
import { openThing } from "../gestures.js";
import { useAction } from "./ui.jsx";
import { Ic } from "./icons.jsx";

export const day = (iso) => (iso ? new Date(iso).toLocaleDateString(locale(), { day: "numeric", month: "long", ...(new Date(iso).getFullYear() === new Date().getFullYear() ? {} : { year: "numeric" }) }) : "");
const hour = (iso) => (iso ? `${day(iso)}, ${new Date(iso).toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit" })}` : "");

/** What a saved page says now: read once, and again when the panel asks. */
export function usePageChanges(linkId, notify) {
  const [page, setPage] = useState(null);
  const [version, setVersion] = useState(null);   // the text being compared: null, "now" or a past version
  const [diff, setDiff] = useState(null);
  const load = useCallback(() => api.links.page(linkId).then(setPage).catch(() => {}), [linkId]);
  useEffect(() => { load(); }, [load]);
  const compare = useCallback(async (which) => {
    setVersion(which);
    if (!which) { setDiff(null); return; }
    try { setDiff(await api.links.changes(linkId, which === "now" ? null : which)); } catch (e) { notify({ kind: "error", text: e.message }); setVersion(null); }
  }, [linkId, notify]);
  return { page, load, version, diff, compare, setDiff };
}

/** The two texts in one: what left, struck through; what came, marked. */
export function Comparado({ diff }) {
  const [all, setAll] = useState(false);
  const rows = [];
  diff.paragraphs.forEach((p, i) => {
    const near = [i - 1, i, i + 1].some((n) => diff.paragraphs[n] && diff.paragraphs[n].kind !== "same");
    if (all || near) rows.push(<p key={i} className={`dif ${p.kind}`}>{p.kind === "edit" ? p.parts.map(([kind, text], j) => (kind === "same" ? text : kind === "del" ? <del key={j}>{text}</del> : <ins key={j}>{text}</ins>)) : p.kind === "add" ? <ins>{p.text}</ins> : p.kind === "del" ? <del>{p.text}</del> : p.text}</p>);
    else if (rows.at(-1)?.type !== "button") rows.push(<button key={i} type="button" className="salto" onClick={() => setAll(true)}>{L("Ver lo que no ha cambiado", "Show what has not changed")}</button>);
  });
  return <div className="texto comparado">{rows}</div>;
}

/** The panel: is it still what was saved, what would be lost, and what was made with it. */
export default function Cambios({ linkId, changes, watch, onWatch, onText, notify }) {
  const { page, load, version, diff, compare, setDiff } = changes;
  const [made, setMade] = useState(null);
  const [jobs, setJobs] = useState({});
  const [run, busy] = useAction(notify);
  const [looking, setLooking] = useState(false);
  const loadMade = useCallback(() => api.links.made(linkId).then(setMade).catch(() => setMade({ hub: "down", items: [] })), [linkId]);
  useEffect(() => { loadMade(); }, [loadMade]);
  if (!page) return <p className="h-carga" role="status">{L("Mirando", "Looking")}</p>;

  const look = async () => {
    setLooking(true);
    const out = await run(() => api.links.look(linkId));
    setLooking(false);
    if (!out) return;
    await load();
    if (out.version) { setDiff(out); compare("now"); } else { compare(null); notify({ kind: "ok", text: L("Dice lo mismo que lo guardado", "It says the same as the saved copy") }); }
  };
  const act = async (body, text, undo) => {
    const out = await run(() => api.links.changePage(linkId, body));
    if (!out) return;
    compare(null); await load(); await onText(); loadMade();
    for (const ms of [1800, 5000]) setTimeout(loadMade, ms);   // the Hub notices the new text a moment later
    notify({ kind: "ok", text, undo });
    return out;
  };
  const update = async (redo) => {
    const out = await act({ action: "update", redo }, L("Puesta al día", "Up to date"));
    if (!out) return;
    if (out.redone?.length) setJobs(Object.fromEntries(out.redone.map((r) => [r.uri, r.error ? { error: r.error } : { state: "running" }])));
    notify({ kind: "ok", text: L("Puesta al día", "Up to date"), undo: () => act({ action: "restore", version_id: out.past_version }, L("Vuelve la copia anterior", "The earlier copy is back")) });
  };
  const redo = async (item) => {
    setJobs((j) => ({ ...j, [item.uri]: { state: "running" } }));
    try { await api.links.redo(linkId, item.uri); setTimeout(loadMade, 2500); }
    catch (e) { setJobs((j) => ({ ...j, [item.uri]: { error: e.message } })); }
  };
  const waiting = page.waiting && !page.waiting.declined;
  const lost = version === "now" ? diff?.highlights_lost || [] : [];
  const items = made?.items || [];
  const old = items.filter((x) => x.outdated);

  return (
    <div className="cambios">
      <section className="sec">
        <p className="medio">{waiting ? L(`Dice otra cosa desde el ${day(page.waiting.at)}`, `It says something else since ${day(page.waiting.at)}`) : page.waiting ? L("Te quedaste con tu copia", "You kept your copy") : L("Dice lo mismo que tu copia", "It says the same as your copy")}</p>
        <p className="t3 f1">{L("Copia del", "Copy of")} {day(page.saved_at)}{page.looked_at ? `, ${L("mirada el", "checked on")} ${hour(page.looked_at)}` : ""}</p>
        <div className="fila-w mt-2">
          {page.waiting && version !== "now" && <button type="button" className="h-btn h-btn-1" onClick={() => compare("now")}>{L("Ver qué ha cambiado", "See what changed")}</button>}
          {version && <button type="button" className="h-btn" onClick={() => compare(null)}>{L("Volver al texto", "Back to the text")}</button>}
          <button type="button" className="h-btn" disabled={busy} onClick={look}>{looking ? L("Leyendo la página", "Reading the page") : L("Mirar ahora", "Look now")}</button>
        </div>
        <label className="fila mt-3"><input type="checkbox" className="h-int" checked={!!page.watch?.enabled} disabled={busy || watch} onChange={async () => { await onWatch(page.watch); load(); }} />{L("Avisar cuando cambie", "Tell me when it changes")}</label>
        {page.watch?.last_error && <p className="mal f1 mt-1">{page.watch.last_error}</p>}
      </section>

      {page.waiting && <section className="sec">
        <header><h2>{L("Tu copia", "Your copy")}</h2></header>
        {lost.length > 0 && <div className="mb-2"><p>{lost.length === 1 ? L("Un subrayado ya no está en la página", "One highlight is no longer in the page") : L(`${lost.length} subrayados ya no están en la página`, `${lost.length} highlights are no longer in the page`)}</p>
          <ul>{lost.map((h) => <li key={h.id} className="cita f1 mt-1">{h.text.length > 140 ? `${h.text.slice(0, 140)}…` : h.text}</li>)}</ul></div>}
        <div className="fila-w">
          <button type="button" className={`h-btn ${version === "now" ? "h-btn-1" : ""}`} disabled={busy} onClick={() => update(false)}>{L("Ponerla al día", "Bring it up to date")}</button>
          {items.some((x) => x.can_redo && !x.edited) && <button type="button" className="h-btn" disabled={busy} onClick={() => update(true)}>{L("Y rehacer lo que salió de ella", "And redo what came from it")}</button>}
          {waiting && <button type="button" className="h-btn h-btn-0" disabled={busy} onClick={() => act({ action: "keep" }, L("Te quedas con tu copia", "Your copy stays"))}>{L("Quedarme con la mía", "Keep mine")}</button>}
        </div>
      </section>}

      <section className="sec">
        <header><h2>{L("Hecho con esta página", "Made with this page")}</h2><span className="crece" />{old.length > 0 && <span className="aqui f1">{old.length === 1 ? L("1 con la copia vieja", "1 from the old copy") : L(`${old.length} con la copia vieja`, `${old.length} from the old copy`)}</span>}</header>
        {!made ? <p className="h-carga">{L("Preguntando al Hub", "Asking the Hub")}</p> : made.hub === "down" ? <p className="t3">{L("El Hub está apagado", "The Hub is off")}</p>
          : !items.length ? <p className="t3">{L("Nada todavía: arrástrala a otra app o pulsa Ctrl K", "Nothing yet: drag it to another app or press Ctrl K")}</p>
          : <ul>{items.map((item) => { const job = jobs[item.uri]; return (
            <li key={item.uri || item.path || item.title} className="h-linea" {...(item.uri ? { "data-hoard-thing": item.uri, "data-hoard-title": item.title, "data-hoard-type": item.type, tabIndex: 0 } : {})}>
              <Ic n={item.type.split("/")[0]} />
              <span className="crece"><button type="button" className="enl corta block" disabled={!item.uri} onClick={() => openThing({ uri: item.uri, title: item.title })}>{item.title}</button>
                <span className="t3 f1 block">{item.app_name}, {day(item.made_at)}{item.through ? `, ${L("con", "with")} ${item.through}` : ""}{item.outdated ? <span className="aqui">, {L("con la copia vieja", "from the old copy")}</span> : ""}{item.edited ? `, ${L("retocada después", "edited afterwards")}` : ""}</span>
                {job?.error && <span className="mal f1 block">{job.error}</span>}</span>
              {item.outdated && item.can_redo && <button type="button" className="h-btn h-btn-s" disabled={job?.state === "running"} onClick={() => redo(item)}>{job?.state === "running" ? L("Rehaciendo", "Redoing") : L("Rehacer", "Redo")}</button>}
            </li>); })}</ul>}
      </section>

      {page.past.length > 0 && <section className="sec">
        <header><h2>{L("Copias anteriores", "Earlier copies")}</h2></header>
        <ul>{page.past.map((p) => <li key={p.id} className="h-linea"><Ic n="historial" /><button type="button" className="crece izq enl" aria-pressed={version === p.id} onClick={() => compare(version === p.id ? null : p.id)}>{hour(p.at)}</button>
          <button type="button" className="h-btn h-btn-s asoma" disabled={busy} onClick={() => act({ action: "restore", version_id: p.id }, L("Vuelve esa copia", "That copy is back"))}>{L("Volver a ella", "Go back to it")}</button></li>)}</ul>
      </section>}
    </div>
  );
}
