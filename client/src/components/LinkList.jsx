import React, { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../api.js";
import { useApp } from "../App.jsx";
import { Page, Empty, useAction } from "./ui.jsx";
import SaveBox from "./SaveBox.jsx";
import LinkRow, { LinkCard } from "./LinkRow.jsx";
import { dayName } from "../format.js";
import LinkPreview from "./LinkPreview.jsx";
import SavedSearches from "./SavedSearches.jsx";
import BatchActions from "./BatchActions.jsx";
import { useCopilotRefresh } from "../useCopilotRefresh.js";

function useQueryParam(name) {
  const [value, setValue] = useState(() => new URLSearchParams(window.location.hash.split("?")[1] || "").get(name) || "");
  useEffect(() => {
    const onChange = () => setValue(new URLSearchParams(window.location.hash.split("?")[1] || "").get(name) || "");
    window.addEventListener("hashchange", onChange);
    return () => window.removeEventListener("hashchange", onChange);
  }, [name]);
  return value;
}

/**
 * Shared list view for Bandeja/Todo/Archivados/Favoritos. `state` picks the
 * server-side filter; `showSave` shows the paste box (only on Bandeja/Todo).
 * Keyboard: j/k move selection, Enter opens, e archives, r toggles read.
 */
export default function LinkList({ title, description, state, showSave = false, favoriteOnly = false, before = null }) {
  const { notify, refresh } = useApp();
  const tagParam = useQueryParam("tag");
  const [items, setItems] = useState(null);
  const [failure, setFailure] = useState(false);
  const [cursor, setCursor] = useState(0);
  const cursorParam = useQueryParam("cursor");
  const [result, setResult] = useState(null);
  const requestId = useRef(0);
  const en = document.documentElement.lang.startsWith("en");
  const queryParam = useQueryParam("q");
  const siteParam = useQueryParam("site");
  const [q, setQ] = useState(queryParam);
  const [site, setSite] = useState(siteParam);
  useEffect(() => { setCursor(0); setQ(queryParam); }, [queryParam]);
  useEffect(() => { setCursor(0); setSite(siteParam); }, [siteParam]);
  useEffect(() => { setCursor(Math.max(0, Math.floor(Number(cursorParam)) || 0)); }, [cursorParam]);
  const [sites, setSites] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [batch, setBatch] = useState(null);
  const [previewId, setPreviewId] = useState(null);
  useEffect(() => { setBatch(null); setPreviewId(null); }, [q, site, state, tagParam, cursor, favoriteOnly]);

  const checkLink = (id, checked) => setBatch((previous) => {
    const next = new Set(previous);
    if (checked) next.add(id);
    else next.delete(id);
    return next;
  });
  const [run] = useAction(notify);
  const listRef = useRef(null);
  const [look, setLook] = useState(() => localStorage.getItem("links.view") || "list");   // list, days or board
  const changeLook = (value) => { setLook(value); setPreviewId(null); localStorage.setItem("links.view", value); };

  const load = useCallback(async () => {
    const id = ++requestId.current;
    try {
      const out = await api.links.list({ state, tag: tagParam, site, q, favorite: favoriteOnly || undefined, cursor, limit: 50 });
      if (requestId.current !== id) return;
      if (cursor > 0 && !out.items.length) { setCursor(Math.max(0, cursor - 50)); return; }
      setFailure(false);
      setResult(out);
      setItems(out.items);
      setSelectedId((prev) => (out.items.some((link) => link.id === prev) ? prev : out.items[0]?.id ?? null));
    } catch {
      if (requestId.current === id) setFailure(true);
    }
  }, [state, tagParam, site, q, favoriteOnly, cursor]);

  useEffect(() => {
    setItems(null);
    setResult(null);
    setFailure(false);
    const timer = setTimeout(load, q ? 160 : 0);
    return () => { clearTimeout(timer); requestId.current++; };
  }, [load, q]);
  useCopilotRefresh(load);
  useEffect(() => { api.sites().then(setSites).catch(() => {}); }, []);
  // Poll while any link is still fetching, so title/excerpt appear without a manual refresh.
  useEffect(() => {
    if (!items?.some((l) => l.fetch_status === "pending")) return undefined;
    const t = setInterval(load, 2000);
    return () => clearInterval(t);
  }, [items, load]);

  const open = useCallback((link) => {
    const path = window.location.hash.split("?")[0] || "#/bandeja";
    const filters = new URLSearchParams();
    if (q) filters.set("q", q);
    if (site) filters.set("site", site);
    if (tagParam) filters.set("tag", tagParam);
    if (cursor) filters.set("cursor", cursor);
    const from = filters.size ? `${path}?${filters}` : path;
    window.location.hash = `#/link/${link.id}?${new URLSearchParams({ from })}`;
  }, [q, site, tagParam, cursor]);
  const toggleRead = useCallback(async (link) => {
    await run(() => (link.read_at ? api.links.unread(link.id) : api.links.read(link.id)));
    load(); refresh();
  }, [run, load, refresh]);
  const toggleArchive = useCallback(async (link) => {
    await run(() => api.links.archive(link.id, !link.archived));
    load(); refresh();
  }, [run, load, refresh]);
  const toggleFavorite = useCallback(async (link) => {
    await run(() => api.links.favorite(link.id, !link.favorite));
    load(); refresh();
  }, [run, load, refresh]);

  useEffect(() => {
    function onKey(e) {
      if (!items?.length) return;
      if (e.target.closest?.("input, textarea, select, button, a, [contenteditable]")) return;
      const idx = items.findIndex((l) => l.id === selectedId);
      if (e.key === "j") { e.preventDefault(); setSelectedId(items[Math.min(items.length - 1, idx + 1)]?.id); }
      else if (e.key === "k") { e.preventDefault(); setSelectedId(items[Math.max(0, idx - 1)]?.id); }
      else if (e.key === "Enter") { const l = items[idx]; if (l) open(l); }
      else if (e.key === "e") { const l = items[idx]; if (l) toggleArchive(l); }
      else if (e.key === "r") { const l = items[idx]; if (l) toggleRead(l); }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [items, selectedId, open, toggleArchive, toggleRead]);

  const row = (link) => (
    <LinkRow
      key={link.id}
      link={link}
      selected={link.id === selectedId}
      onOpen={open}
      onSelect={setSelectedId}
      checked={batch?.has(link.id) || false} onCheck={batch ? checkLink : null}
      onToggleRead={toggleRead}
      onToggleArchive={toggleArchive}
      onToggleFavorite={toggleFavorite}
      previewLabel={en ? "Preview" : "Vista previa"}
      onTogglePreview={() => setPreviewId((id) => id === link.id ? null : link.id)}
    >
      {previewId === link.id && <LinkPreview key={link.fetch_status} id={link.id} en={en}
        notify={notify} onOpen={() => open(link)} />}
    </LinkRow>
  );
  const days = [];
  if (look === "days") for (const link of items || []) {
    const day = dayName(link.saved_at, en);
    if (days.at(-1)?.[0] === day) days.at(-1)[1].push(link); else days.push([day, [link]]);
  }

  return (
    <Page
      title={title}
      description={description}
      actions={
        <select className="field field-sm w-[180px]" value={site} onChange={(e) => { setCursor(0); setSite(e.target.value); }} aria-label="Filtrar por sitio">
          <option value="">Todos los sitios</option>
          {sites.map((s) => <option key={s.site} value={s.site}>{s.site} ({s.count})</option>)}
        </select>
      }
    >
      {showSave && <SaveBox notify={notify} onSaved={() => { load(); refresh(); }} />}
      {before}
      <div className="mb-4">
        <input className="field" type="search" placeholder="Buscar en título, texto, notas y etiquetas…" value={q} onChange={(e) => { setCursor(0); setQ(e.target.value); }} aria-label="Buscar enlaces" />
      </div>
      <SavedSearches en={en} notify={notify}
        filters={{ view: favoriteOnly ? "favoritos" : ({ unread: "bandeja", archived: "archivados" }[state] || "todo"),
          q: q.trim(), site, tag: tagParam }} />
      {tagParam && (
        <div className="mb-3 flex items-center gap-2 text-[13px]">
          <span className="chip chip-accent">#{tagParam}</span>
          <a href="#/todo" className="btn-link">Quitar filtro</a>
        </div>
      )}
      {!!items?.length && <div className="flex flex-wrap items-start justify-between gap-2">
        <div className={batch ? "w-full" : ""}><BatchActions
          state={state} selected={batch} visible={items}
          onStart={() => setBatch(new Set())} onCancel={() => setBatch(null)}
          onAll={() => setBatch(new Set(items.map((link) => link.id)))}
          onApplied={() => { setBatch(null); load(); refresh(); }} /></div>
        <div className="flex gap-1" role="group" aria-label={en ? "View" : "Vista"}>
          {[["list", en ? "List" : "Lista"], ["days", en ? "By day" : "Por días"], ["board", en ? "Board" : "Tablero"]].map(([id, label]) => (
            <button key={id} type="button" className={`btn btn-sm ${look === id ? "btn-active" : ""}`} aria-pressed={look === id} onClick={() => changeLook(id)}>{label}</button>
          ))}
        </div>
      </div>}
      {failure ? (
        <div className="help my-3 flex flex-wrap items-center gap-2" role="alert">
          {en ? "Could not load links." : "No se han podido cargar los enlaces."}
          <button type="button" className="btn" onClick={() => { setFailure(false); load(); }}>{en ? "Retry" : "Reintentar"}</button>
        </div>
      ) : items === null ? (
        <p className="help" role="status">{en ? "Loading…" : "Cargando…"}</p>
      ) : items.length === 0 ? (
        <Empty text={q || tagParam || site ? "No hay enlaces que coincidan con el filtro." : "Todavía no has guardado nada aquí. Pega una URL arriba para empezar."} />
      ) : (
        look === "board" ? <ul ref={listRef} className="link-board">{items.map((link) => (
          <LinkCard key={link.id} link={link} selected={link.id === selectedId} onOpen={open} onSelect={setSelectedId}
            checked={batch?.has(link.id) || false} onCheck={batch ? checkLink : null}
            onToggleArchive={toggleArchive} onToggleFavorite={toggleFavorite} />
        ))}</ul>
        : look === "days" ? days.map(([day, links]) => <section key={day + links[0].id} className="mb-5">
          <h2 className="mb-1 text-[14px] font-semibold">{day}</h2>
          <ul className="divide-y" style={{ borderColor: "var(--line)" }}>{links.map(row)}</ul>
        </section>)
        : <ul ref={listRef} className="divide-y" style={{ borderColor: "var(--line)" }}>{items.map(row)}</ul>
      )}
      {!failure && result && (cursor > 0 || result.nextCursor !== null) && (
        <nav className="mt-4 flex flex-wrap items-center gap-2" aria-label={en ? "Library pages" : "Páginas de la biblioteca"}>
          <span className="help">{cursor + 1}–{cursor + result.items.length} / {result.total}</span>
          {cursor > 0 && <button className="btn" type="button" onClick={() => setCursor(Math.max(0, cursor - 50))}>
            {en ? "Previous" : "Anterior"}
          </button>}
          {result.nextCursor !== null && <button className="btn" type="button" onClick={() => setCursor(result.nextCursor)}>
            {en ? "Next" : "Siguiente"}
          </button>}
        </nav>
      )}
      <p className="help mt-4 text-[11px]">Atajos: j/k para moverte, Intro para abrir, e archiva, r marca leído/sin leer.</p>
    </Page>
  );
}
