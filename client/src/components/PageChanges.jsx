import React, { useCallback, useEffect, useState } from "react";
import { api } from "../api.js";
import { useAction } from "./ui.jsx";
import FamilyLinks from "./FamilyLinks.jsx";
import { useCopilotRefresh } from "../useCopilotRefresh.js";

const en = () => document.documentElement.lang.startsWith("en");
export const t = (es, english) => (en() ? english : es);
export const when = (iso) => (iso ? new Date(iso).toLocaleString(en() ? "en-GB" : "es-ES", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "");

/** One paragraph of the comparison: what left struck through, what came marked. */
export function Paragraph({ p }) {
  if (p.kind === "edit") return <p className="diff-p">{p.parts.map(([kind, text], i) => (kind === "same" ? text : kind === "del" ? <del key={i}>{text}</del> : <ins key={i}>{text}</ins>))}</p>;
  return <p className="diff-p">{p.kind === "add" ? <ins>{p.text}</ins> : p.kind === "del" ? <del>{p.text}</del> : p.text}</p>;
}

function Diff({ diff }) {
  const [all, setAll] = useState(false);
  const rows = diff.paragraphs.filter((p, i) => all || [i - 1, i, i + 1].some((n) => diff.paragraphs[n] && diff.paragraphs[n].kind !== "same"));
  return (
    <div className="mt-3 border-t pt-3" style={{ borderColor: "var(--line)" }} data-testid="page-diff">
      <p className="help mb-2">{t("Lo tachado ya no está; lo marcado es nuevo.", "Struck out is gone; marked is new.")}</p>
      <div className="max-h-[420px] overflow-y-auto text-[14px]">{rows.map((p, i) => <Paragraph key={i} p={p} />)}</div>
      {rows.length < diff.paragraphs.length && <button type="button" className="btn-link text-[12px]" onClick={() => setAll(true)}>{t("Ver también lo que no ha cambiado", "Show what has not changed too")}</button>}
    </div>
  );
}

/** Is the saved copy still what the page says, what would be lost, and what was made with it. */
export default function PageChanges({ link, page, reloadPage, reloadLink, notify, openDiff }) {
  const [diff, setDiff] = useState(null);
  const [shown, setShown] = useState("");        // "", "now" or the id of a past copy
  const [made, setMade] = useState(null);
  const [jobs, setJobs] = useState({});
  const [looking, setLooking] = useState(false);
  const [run, busy] = useAction(notify);
  const linkId = link.id;
  const loadMade = useCallback(() => api.links.made(linkId).then(setMade).catch(() => setMade({ hub: "down", items: [] })), [linkId]);
  useEffect(() => { loadMade(); }, [loadMade]);
  useCopilotRefresh(loadMade);
  const compare = useCallback(async (which) => {
    if (!which) { setShown(""); setDiff(null); return; }
    const out = await api.links.changes(linkId, which === "now" ? null : which).catch((e) => { notify({ kind: "error", text: e.message }); return null; });
    if (out) { setDiff(out); setShown(which); }
  }, [linkId, notify]);
  useEffect(() => { if (openDiff && page?.waiting) compare("now"); }, [openDiff, page?.waiting?.id, compare]);
  if (!page) return <div className="panel mb-5"><p className="help" role="status">{t("Mirando…", "Looking…")}</p></div>;

  const after = async () => { await compare(""); await Promise.all([reloadPage(), reloadLink()]); loadMade(); setTimeout(loadMade, 2500); };
  const look = async () => {
    setLooking(true);
    const out = await run(() => api.links.look(linkId));
    setLooking(false);
    if (!out) return;
    await reloadPage();
    if (out.version) { setDiff(out); setShown("now"); }
    else { compare(""); notify({ kind: "ok", text: t("Dice lo mismo que lo guardado.", "It says the same as the saved copy.") }); }
  };
  const change = async (body, text) => {
    const out = await run(() => api.links.changePage(linkId, body), text);
    if (!out) return;
    if (out.redone?.length) setJobs(Object.fromEntries(out.redone.map((r) => [r.uri, r.error ? { error: r.error } : { state: "running" }])));
    await after();
  };
  const redo = async (item) => {
    setJobs((j) => ({ ...j, [item.uri]: { state: "running" } }));
    try { await api.links.redo(linkId, item.uri); setTimeout(loadMade, 2500); }
    catch (e) { setJobs((j) => ({ ...j, [item.uri]: { error: e.message } })); }
  };
  const watch = async () => {
    const w = page.watch;
    const ok = await run(() => (w ? api.watches.update(w.id, { enabled: !w.enabled }) : api.watches.add({ url: link.url_original || link.url, kind: "page", name: link.title || link.url, every_min: 720, auto_save: false })),
      w?.enabled ? t("Ya no se avisa.", "No more notices.") : t("Se mirará solo y avisará si cambia.", "It will be checked and you will be told if it changes."));
    if (ok) reloadPage();
  };
  const waiting = page.waiting && !page.waiting.declined;
  const lost = shown === "now" ? diff?.highlights_lost || [] : [];
  const items = made?.items || [];

  return (
    <section id="reading-changes" className="panel mb-5" aria-labelledby="reading-changes-title">
      <h2 id="reading-changes-title" className="mb-2 text-base font-semibold">{t("La copia guardada", "The saved copy")}</h2>
      <p className="text-[13px]">{waiting ? t(`La página dice otra cosa desde el ${when(page.waiting.at)}.`, `The page says something else since ${when(page.waiting.at)}.`)
        : page.waiting ? t("Te quedaste con tu copia.", "You kept your copy.") : t("No hay cambios pendientes.", "No changes waiting.")}</p>
      <p className="help">{t("Copia del", "Copy of")} {when(page.saved_at)}{page.looked_at ? ` · ${t("mirada el", "checked on")} ${when(page.looked_at)}` : ""}</p>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        {page.waiting && shown !== "now" && <button type="button" className="btn btn-sm btn-primary" onClick={() => compare("now")}>{t("Ver qué ha cambiado", "See what changed")}</button>}
        {shown && <button type="button" className="btn btn-sm" onClick={() => compare("")}>{t("Ocultar la comparación", "Hide the comparison")}</button>}
        <button type="button" className="btn btn-sm" disabled={busy} onClick={look}>{looking ? t("Leyendo la página…", "Reading the page…") : t("Mirar ahora", "Look now")}</button>
        {page.waiting && <>
          <button type="button" className="btn btn-sm" disabled={busy} onClick={() => change({ action: "update" }, t("Copia puesta al día.", "Copy brought up to date."))}>{t("Ponerla al día", "Bring it up to date")}</button>
          {items.some((x) => x.can_redo && !x.edited) && <button type="button" className="btn btn-sm" disabled={busy} onClick={() => change({ action: "update", redo: true }, t("Copia puesta al día; rehaciendo lo que salió de ella.", "Copy up to date; redoing what came from it."))}>{t("Ponerla al día y rehacer lo que salió de ella", "Bring it up to date and redo what came from it")}</button>}
          {waiting && <button type="button" className="btn btn-sm" disabled={busy} onClick={() => change({ action: "keep" }, t("Te quedas con tu copia.", "Your copy stays."))}>{t("Quedarme con la mía", "Keep mine")}</button>}
        </>}
        <label className="flex items-center gap-2 text-[13px]"><input type="checkbox" checked={!!page.watch?.enabled} disabled={busy} onChange={watch} />{t("Avisar cuando cambie", "Tell me when it changes")}</label>
      </div>
      {page.watch?.last_error && <p className="mt-1 text-[12px]" style={{ color: "var(--danger-ink)" }}>{page.watch.last_error}</p>}
      {lost.length > 0 && <div className="mt-2 text-[13px]"><p>{lost.length === 1 ? t("Un subrayado ya no está en la página:", "One highlight is no longer in the page:") : t(`${lost.length} subrayados ya no están en la página:`, `${lost.length} highlights are no longer in the page:`)}</p>
        <ul>{lost.map((h) => <li key={h.id}><mark>{h.text.length > 140 ? `${h.text.slice(0, 140)}…` : h.text}</mark></li>)}</ul></div>}
      {shown && diff && <Diff diff={diff} />}

      <h3 className="mt-4 mb-1 text-[13px] font-semibold">{t("Hecho con esta página", "Made with this page")}</h3>
      {!made ? <p className="help">{t("Preguntando al Hub…", "Asking the Hub…")}</p> : made.hub === "down" ? <p className="help">{t("El Hub está apagado.", "The Hub is off.")}</p>
        : !items.length ? <p className="help">{t("Nada todavía.", "Nothing yet.")}</p>
        : <ul>{items.map((item) => { const job = jobs[item.uri]; return (
          <li data-hoard-thing={item.uri || undefined} data-hoard-title={item.title} key={item.uri || item.path || item.title} className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--line)] py-2 text-[13px]">
            <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
              {item.uri ? <FamilyLinks as="span" key={item.uri}><a className="btn-link" href={item.uri}>{item.title}</a></FamilyLinks> : item.title}
              <span className="help block">{[item.app_name, when(item.made_at), item.through && t(`con ${item.through}`, `with ${item.through}`), item.outdated && t("con la copia vieja", "from the old copy"), item.edited && t("retocada después", "edited afterwards")].filter(Boolean).join(" · ")}</span>
              {job?.error && <span className="block text-[12px]" style={{ color: "var(--danger-ink)" }}>{job.error}</span>}
            </span>
            {item.outdated && item.can_redo && <button type="button" className="btn btn-sm" disabled={job?.state === "running"} onClick={() => redo(item)}>{job?.state === "running" ? t("Rehaciendo…", "Redoing…") : t("Rehacer", "Redo")}</button>}
          </li>); })}</ul>}

      {page.past.length > 0 && <>
        <h3 className="mt-4 mb-1 text-[13px] font-semibold">{t("Copias anteriores", "Earlier copies")}</h3>
        <ul>{page.past.map((p) => <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--line)] py-2 text-[13px]">
          <button type="button" className="btn-link" aria-pressed={shown === p.id} onClick={() => compare(shown === p.id ? "" : p.id)}>{when(p.at)}</button>
          <button type="button" className="btn btn-sm" disabled={busy} onClick={() => change({ action: "restore", version_id: p.id }, t("Vuelve esa copia.", "That copy is back."))}>{t("Volver a ella", "Go back to it")}</button>
        </li>)}</ul>
      </>}
    </section>
  );
}
