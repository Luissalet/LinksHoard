import { every } from "../../../server/hoard-commons/fast.js";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../api.js";
import { useApp } from "../App.jsx";
import { Menu, useAction } from "../components/ui.jsx";
import { Ic } from "../components/icons.jsx";
import { L } from "../lang.js";
import SaveBox from "../components/SaveBox.jsx";
import { Hoja, Fila } from "../components/LinkRow.jsx";
import SavedSearches from "../components/SavedSearches.jsx";
import BatchActions from "../components/BatchActions.jsx";
import Hoy from "../components/Hoy.jsx";
import { dayName } from "../format.js";
import { useCopilotRefresh } from "../useCopilotRefresh.js";

const VIEWS = {
  bandeja: { title: ["Bandeja", "Inbox"], state: "unread", save: true, empty: ["Nada por leer", "Nothing to read"], hint: ["Pega una dirección arriba para guardarla", "Paste an address above to save it"] },
  todo: { title: ["Todo", "All"], state: "all", save: true, empty: ["Nada guardado", "Nothing saved"], hint: ["Pega una dirección arriba para guardarla", "Paste an address above to save it"] },
  favoritos: { title: ["Favoritos", "Favourites"], state: "all", favorite: true, empty: ["Sin favoritos", "No favourites"], hint: ["La estrella de cada página la trae aquí", "Each page's star brings it here"] },
  archivados: { title: ["Archivados", "Archived"], state: "archived", empty: ["Nada archivado", "Nothing archived"], hint: ["La tecla E archiva la página señalada", "The E key archives the selected page"] },
};
const PAGE = 50;

function useQueryParam(name) {
  const read = () => new URLSearchParams(window.location.hash.split("?")[1] || "").get(name) || "";
  const [value, setValue] = useState(read);
  useEffect(() => {
    const onChange = () => setValue(read());
    window.addEventListener("hashchange", onChange);
    return () => window.removeEventListener("hashchange", onChange);
  }, [name]);
  return value;
}

/**
 * The library: the saved pages as sheets on a shelf, or as a list by day. `view` picks what is in sight.
 * Keys: j/k move the selection, Enter opens, e archives, r toggles read, Space shows the page.
 */
export default function Biblioteca({ view }) {
  const { title, state, save = false, favorite = false, empty, hint } = VIEWS[view];
  const { notify, refresh } = useApp();
  const tag = useQueryParam("tag"), cursorParam = useQueryParam("cursor"), queryParam = useQueryParam("q"), siteParam = useQueryParam("site");
  const [items, setItems] = useState(null);
  const [failure, setFailure] = useState(false);
  const [cursor, setCursor] = useState(0);
  const [result, setResult] = useState(null);
  const requestId = useRef(0);
  const [q, setQ] = useState(queryParam);
  const [site, setSite] = useState(siteParam);
  const [sites, setSites] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [batch, setBatch] = useState(null);
  const [naming, setNaming] = useState(false);
  const [mode, setMode] = useState("");
  const [board, setBoard] = useState(() => localStorage.getItem("links.view") !== "list");
  const [run] = useAction(notify);
  useEffect(() => { setCursor(0); setQ(queryParam); }, [queryParam]);
  useEffect(() => { setCursor(0); setSite(siteParam); }, [siteParam]);
  useEffect(() => { setCursor(Math.max(0, Math.floor(Number(cursorParam)) || 0)); }, [cursorParam]);
  useEffect(() => { setBatch(null); }, [q, site, view, tag, cursor]);
  const show = (value) => { setBoard(value); localStorage.setItem("links.view", value ? "board" : "list"); };

  const load = useCallback(async () => {
    const id = ++requestId.current;
    try {
      const out = await api.links.list({ state, tag, site, q, favorite: favorite || undefined, cursor, limit: PAGE });
      if (requestId.current !== id) return;
      if (cursor > 0 && !out.items.length) { setCursor(Math.max(0, cursor - PAGE)); return; }
      setFailure(false); setResult(out); setItems(out.items);
      setSelectedId((prev) => (out.items.some((link) => link.id === prev) ? prev : null));
    } catch { if (requestId.current === id) setFailure(true); }
  }, [state, tag, site, q, favorite, cursor]);
  useEffect(() => {
    setFailure(false);
    const timer = setTimeout(load, q ? 160 : 0);
    return () => { clearTimeout(timer); requestId.current++; };
  }, [load, q]);
  useCopilotRefresh(load);
  useEffect(() => { window.addEventListener("links:changed", load); return () => window.removeEventListener("links:changed", load); }, [load]);
  useEffect(() => { api.sites().then(setSites).catch(() => {}); }, []);
  // while a page is still being read, look again: its title and text appear on their own
  useEffect(() => {
    if (!items?.some((l) => l.fetch_status === "pending")) return undefined;
    return every(2000, load, { first: false });
  }, [items, load]);

  const open = useCallback((link) => {
    const filters = new URLSearchParams();
    if (q) filters.set("q", q);
    if (site) filters.set("site", site);
    if (tag) filters.set("tag", tag);
    if (cursor) filters.set("cursor", cursor);
    const from = filters.size ? `#/${view}?${filters}` : `#/${view}`;
    window.location.hash = `#/link/${link.id}?${new URLSearchParams({ from })}`;
  }, [q, site, tag, cursor, view]);
  const change = useCallback(async (work, text, undo) => {
    if (await run(work)) { load(); refresh(); if (text) notify({ kind: "ok", text, undo: undo && (() => undo().then(() => { load(); refresh(); })) }); }
  }, [run, load, refresh, notify]);
  const toggleRead = useCallback((link) => change(() => (link.read_at ? api.links.unread(link.id) : api.links.read(link.id))), [change]);
  const toggleFavorite = useCallback((link) => change(() => api.links.favorite(link.id, !link.favorite)), [change]);
  const toggleArchive = useCallback((link) => change(() => api.links.archive(link.id, !link.archived), link.archived ? L("De vuelta en la biblioteca", "Back in the library") : L("Archivado", "Archived"), () => api.links.archive(link.id, link.archived)), [change]);

  useEffect(() => {
    function onKey(e) {
      if (!items?.length || e.ctrlKey || e.metaKey || e.altKey || document.querySelector("dialog[open]")) return;
      if (e.target.closest?.("input, textarea, select, button, a, [contenteditable]")) return;
      const at = items.findIndex((l) => l.id === selectedId), l = items[at];
      const move = (n) => { const next = items[Math.max(0, Math.min(items.length - 1, at + n))]; setSelectedId(next?.id); const el = document.querySelector(`[data-link-id="${next?.id}"]`); el?.focus({ preventScroll: true }); el?.scrollIntoView({ block: "nearest" }); };
      if (e.key === "j") { e.preventDefault(); move(1); }
      else if (e.key === "k") { e.preventDefault(); move(-1); }
      else if (e.key === "Enter" && l) open(l);
      else if (e.key === "e" && l) toggleArchive(l);
      else if (e.key === "r" && l) toggleRead(l);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [items, selectedId, open, toggleArchive, toggleRead]);

  const check = (id, on) => setBatch((previous) => { const next = new Set(previous); if (on) next.add(id); else next.delete(id); return next; });
  const rowProps = (link) => ({ link, selected: link.id === selectedId, onOpen: open, onSelect: setSelectedId, checked: batch?.has(link.id) || false, onCheck: batch ? check : null, onToggleRead: toggleRead, onToggleArchive: toggleArchive, onToggleFavorite: toggleFavorite, onQueue: (l) => change(() => api.changeReadingQueue(l.id, "add"), L("En la cola de lectura", "In the reading queue")) });
  const filtered = Boolean(q || tag || site);
  const days = [];
  for (const link of items || []) { const day = dayName(link.saved_at); if (days.at(-1)?.[0] === day) days.at(-1)[1].push(link); else days.push([day, [link]]); }

  return (
    <div className="pagina">
      <header className="h-herr bib">
        <h1 className="corta">{tag || L(...title)}</h1>
        {save && <SaveBox notify={notify} mode={mode} onMode={setMode} onSaved={() => { load(); refresh(); }} />}
        <span className="crece" />
        <input className="h-campo busca" type="search" data-dock="q" placeholder={L("Buscar en lo guardado", "Search what is saved")} value={q} onChange={(e) => { setCursor(0); setQ(e.target.value); }} aria-label={L("Buscar enlaces", "Search links")} />
        <select className="h-sel sitio" data-dock="site" value={site} onChange={(e) => { setCursor(0); setSite(e.target.value); }} aria-label={L("Filtrar por sitio", "Filter by site")}>
          <option value="">{L("Todos los sitios", "Every site")}</option>
          {sites.map((s) => <option key={s.site} value={s.site}>{s.site} ({s.count})</option>)}
        </select>
        <div className="h-seg" role="group" aria-label={L("Vista", "View")}>
          <button type="button" aria-pressed={board} onClick={() => show(true)} title={L("Tablero", "Board")} aria-label={L("Tablero", "Board")}><Ic n="tablero" /></button>
          <button type="button" aria-pressed={!board} onClick={() => show(false)} title={L("Lista por día", "List by day")} aria-label={L("Lista por día", "List by day")}><Ic n="todo" /></button>
        </div>
        <Menu items={[
          { label: L("Elegir varias", "Choose several"), icon: "compromisos", disabled: !items?.length, onSelect: () => setBatch(new Set()) },
          { label: L("Guardar esta búsqueda", "Save this search"), icon: "buscar", onSelect: () => setNaming(true) },
          ...(save ? [null,
            { label: L("Guardar una lista de direcciones", "Save a list of addresses"), icon: "todo", onSelect: () => setMode("list") },
            { label: L("Guardar un sitio completo", "Save a whole site"), icon: "coleccion", onSelect: () => setMode("site") },
            { label: L("Leer una publicación", "Read a post"), icon: "message", onSelect: () => setMode("post") }] : []),
        ]} />
      </header>
      {batch && <BatchActions state={state} selected={batch} visible={items || []} onCancel={() => setBatch(null)} onAll={() => setBatch(new Set(items.map((link) => link.id)))} onApplied={() => { setBatch(null); load(); refresh(); }} />}
      <div className="h-rueda estante">
        <SavedSearches notify={notify} naming={naming} onNamed={() => setNaming(false)} filters={{ view, q: q.trim(), site, tag }} />
        {view === "bandeja" && !filtered && cursor === 0 && <Hoy />}
        {failure ? <div className="h-vacio" role="alert"><b>{L("No se han podido cargar los enlaces", "Could not load the links")}</b><button type="button" className="h-btn" onClick={() => { setFailure(false); load(); }}>{L("Reintentar", "Retry")}</button></div>
          : items === null ? <div className="balda" role="status" aria-label={L("Cargando", "Loading")} />
          : items.length === 0 ? <div className="h-vacio"><b>{filtered ? L("Nada con ese filtro", "Nothing with that filter") : L(...empty)}</b>{filtered ? <button type="button" className="h-btn" onClick={() => { setQ(""); setSite(""); window.location.hash = `#/${view}`; }}>{L("Quitar el filtro", "Clear the filter")}</button> : <span>{L(...hint)}</span>}</div>
          : board ? <ul className="balda">{items.map((link) => <Hoja key={link.id} {...rowProps(link)} />)}</ul>
          : <div className="dias">{days.map(([day, links]) => <section key={day + links[0].id}><h2>{day}</h2><ul>{links.map((link) => <Fila key={link.id} {...rowProps(link)} />)}</ul></section>)}</div>}
        {!failure && result && (cursor > 0 || result.nextCursor !== null) && (
          <nav className="fila paginas" aria-label={L("Páginas de la biblioteca", "Library pages")}>
            <span className="t3 num">{cursor + 1} {L("a", "to")} {cursor + result.items.length} {L("de", "of")} {result.total}</span>
            <button className="h-btn h-btn-s" type="button" disabled={cursor === 0} onClick={() => setCursor(Math.max(0, cursor - PAGE))}>{L("Anterior", "Previous")}</button>
            <button className="h-btn h-btn-s" type="button" disabled={result.nextCursor === null} onClick={() => setCursor(result.nextCursor)}>{L("Siguiente", "Next")}</button>
          </nav>
        )}
      </div>
    </div>
  );
}
