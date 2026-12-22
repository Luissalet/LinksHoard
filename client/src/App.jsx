import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { api } from "./api.js";
import { installAppDock } from "./app-dock.js";
import { Menu, Toast } from "./components/ui.jsx";
import { Ic } from "./components/icons.jsx";
import { L } from "./lang.js";
import { toggleTheme } from "./theme.js";
import { installLinksGestures, openPalette } from "./gestures.js";
import Biblioteca from "./pages/Biblioteca.jsx";
import Reader from "./pages/Reader.jsx";
import ReaderStatus from "./components/ReaderStatus.jsx";
import Collections from "./pages/Collections.jsx";
import Highlights from "./pages/Highlights.jsx";
import Ajustes from "./pages/Ajustes.jsx";
import Vigia from "./pages/Vigia.jsx";
import Descargas from "./pages/Descargas.jsx";
import Videos from "./pages/Videos.jsx";
import Sentidos from "./pages/Sentidos.jsx";
import Escuchar from "./pages/Escuchar.jsx";
import { ListenProvider, ListenBar } from "./listen.jsx";
import { linksContext, viewFields, COPILOT_CONTEXT, COPILOT_REFRESH } from "./hoard-copilot.js";

const library = (path) => function Library() { return <Biblioteca view={path} />; };
const GROUPS = [
  [
    { path: "bandeja", label: ["Bandeja", "Inbox"], icon: "bandeja", component: library("bandeja") },
    { path: "todo", label: ["Todo", "All"], icon: "todo", component: library("todo") },
    { path: "favoritos", label: ["Favoritos", "Favourites"], icon: "estrella", component: library("favoritos") },
    { path: "archivados", label: ["Archivados", "Archived"], icon: "archivo", component: library("archivados") },
  ],
  [
    { path: "subrayados", label: ["Subrayados", "Highlights"], icon: "subrayado", component: Highlights },
    { path: "colecciones", label: ["Colecciones", "Collections"], icon: "coleccion", component: Collections },
    { path: "vigia", label: ["Vigía", "Watching"], icon: "vigia", component: Vigia },
  ],
  [
    { path: "escuchar", label: ["Escuchar", "Listen"], icon: "escuchar", component: Escuchar },
    { path: "videos", label: ["Vídeos", "Videos"], icon: "video", component: Videos },
    { path: "descargas", label: ["Descargas", "Downloads"], icon: "bajar", component: Descargas },
    { path: "sentidos", label: ["Sentidos", "Senses"], icon: "audio", component: Sentidos },
  ],
];
const PAGES = [...GROUPS.flat(), { path: "ajustes", label: ["Ajustes", "Settings"], icon: "ajustes", component: Ajustes }];
const MOBILE = ["bandeja", "subrayados", "vigia"];

const AppContext = createContext(null);
export const useApp = () => useContext(AppContext);

function useHashRoute() {
  const read = () => window.location.hash.replace(/^#\/?/, "") || "bandeja";
  const [route, setRoute] = useState(read);
  useEffect(() => {
    const onChange = () => setRoute(read());
    window.addEventListener("hashchange", onChange);
    return () => window.removeEventListener("hashchange", onChange);
  }, []);
  return route;
}

/** #/highlight/<id> (what a hoard://links/highlight/<id> URI opens): finds the highlight's link and opens its reader on it. */
function HighlightJump({ highlightId, fromFamily, returnTo }) {
  const [failure, setFailure] = useState(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let live = true;
    api.highlights.get(highlightId)
      .then((h) => {
        if (!live) return;
        const params = new URLSearchParams({ highlight: h.id });
        if (fromFamily) params.set("family", "1");
        if (returnTo) params.set("from", returnTo);
        window.location.replace(`#/link/${encodeURIComponent(h.link_id)}?${params}`);
      })
      .catch((error) => { if (live) setFailure(error); });
    return () => { live = false; };
  }, [highlightId, fromFamily, returnTo, attempt]);
  return <ReaderStatus failure={failure} retry={() => { setFailure(null); setAttempt(attempt + 1); }} />;
}

export default function App() {
  const route = useHashRoute();
  const [state, setState] = useState(null);
  const [error, setError] = useState(null);
  const [toast, setToast] = useState(null);

  const refresh = useCallback(async () => {
    try {
      setState(await api.state());
      setError(null);
    } catch (e) {
      setError(e.message);
    }
  }, []);
  useEffect(() => { refresh(); }, [refresh]);
  useEffect(() => installAppDock({ api, refresh, pages: PAGES.map((p) => p.path) }), [refresh]);
  useEffect(() => {
    const adapter = {
      context: async () => {
        const editor = {};
        window.dispatchEvent(new CustomEvent(COPILOT_CONTEXT, { detail: editor }));
        const route = window.location.hash.replace(/^#\/?/, "") || "bandeja";
        return linksContext({ route, getLink: api.links.get, forms: viewFields(document), editor,
          selection: editor.selection || window.getSelection()?.toString().trim() || "" });
      },
      onTurnEnd: () => { refresh(); window.dispatchEvent(new Event(COPILOT_REFRESH)); },
    };
    window.hoardCopilot = adapter;
    return () => { if (window.hoardCopilot === adapter) delete window.hoardCopilot; };
  }, [refresh]);

  const notify = useCallback((message) => setToast(typeof message === "string" ? { kind: "error", text: message } : message), []);
  useEffect(() => { installLinksGestures(notify, refresh); }, [notify, refresh]);
  const value = useMemo(() => ({ ...(state || {}), ready: !!state, refresh, notify }), [state, refresh, notify]);

  const readerMatch = route.match(/^link\/([^?]+)(?:\?(.*))?$/);
  const highlightMatch = route.match(/^highlight\/([^?/]+)(?:\?(.*))?$/);
  const readerQuery = new URLSearchParams(readerMatch?.[2] || highlightMatch?.[2] || "");
  const collectionMatch = route.match(/^colecciones\/([^?]+)(?:\?.*)?$/);
  const page = PAGES.find((p) => p.path === (collectionMatch ? "colecciones" : route.split("?")[0])) || PAGES[0];
  const Component = readerMatch ? Reader : highlightMatch ? HighlightJump : page.component;
  // a page being read belongs to the section it was opened from
  const from = readerQuery.get("from")?.match(/^#\/([a-z]+)/)?.[1];
  const activePath = readerMatch || highlightMatch ? from || "" : page.path;
  const tag = !readerMatch && new URLSearchParams(route.split("?")[1] || "").get("tag");
  const count = { bandeja: state?.stats?.unread, vigia: (state?.watches?.unread || 0) + (state?.changed || 0) };

  return (
    <AppContext.Provider value={value}>
      <ListenProvider notify={notify}>
      <div className="h-app" data-sin="inspector">
        <header className="h-barra h-arriba">
          <a className="marca" href="#/bandeja"><i className="h-canal" />Links</a>
          <button type="button" className="h-btn hacer" onClick={openPalette} aria-label={L("Buscar o hacer", "Search or do")}>
            <Ic n="buscar" /><span className="crece">{L("Buscar o hacer", "Search or do")}</span><kbd className="h-tecl">Ctrl K</kbd>
          </button>
          <button type="button" className="h-btn h-btn-0 h-btn-i" onClick={toggleTheme} title={L("Claro u oscuro", "Light or dark")} aria-label={L("Claro u oscuro", "Light or dark")}><Ic n="tema" /></button>
          <a href="#/ajustes" className="h-btn h-btn-0 h-btn-i" aria-current={activePath === "ajustes" ? "page" : undefined} title={L("Ajustes", "Settings")} aria-label={L("Ajustes", "Settings")}><Ic n="ajustes" /></a>
        </header>
        <aside className="h-lateral h-panel">
          <nav aria-label={L("Secciones", "Sections")}>
            {GROUPS.map((pages, i) => <div key={i} className="grupo">
              {pages.map((p) => (
                <a key={p.path} href={`#/${p.path}`} className="h-fila" aria-current={p.path === activePath && !tag ? "true" : undefined}>
                  <Ic n={p.icon} /><span className="h-crece">{L(...p.label)}</span>
                  {count[p.path] > 0 && <small className={p.path === "vigia" ? "aqui" : ""}>{count[p.path]}</small>}
                </a>
              ))}
            </div>)}
          </nav>
          {state?.tags?.length > 0 && (
            <div className="grupo" role="group" aria-label={L("Filtrar por etiqueta", "Filter by tag")}>
              <h3>{L("Etiquetas", "Tags")}</h3>
              {state.tags.map((t) => (
                <a key={t.tag} href={tag === t.tag ? "#/todo" : `#/todo?tag=${encodeURIComponent(t.tag)}`} className="h-fila" aria-current={tag === t.tag ? "true" : undefined}><span className="h-crece">{t.tag}</span><small>{t.count}</small></a>
              ))}
            </div>
          )}
        </aside>
        <main className="h-centro">
          {error && (
            <div className="h-aviso" role="alert"><span className="h-crece">{L("No se ha podido cargar el estado", "Could not load the state")}: {error}</span><button type="button" className="h-btn h-btn-0 h-btn-s" onClick={refresh}>{L("Reintentar", "Retry")}</button></div>
          )}
          {state ? <Component key={readerMatch?.[1] || route.split("?")[0]} linkId={readerMatch?.[1]} paragraphId={readerQuery.get("paragraph")} sourceVersion={readerQuery.get("version")} foldLevel={readerQuery.get("fold")} fromFamily={readerQuery.get("family") === "1"} returnTo={readerQuery.get("from")} translationLang={readerQuery.get("translation")} openPanel={readerQuery.get("panel")}
            highlightId={highlightMatch ? highlightMatch[1] : readerQuery.get("highlight")} segment={readerQuery.get("segment")} startAt={readerQuery.get("t")} collectionId={collectionMatch?.[1]} /> : !error && <p className="h-vacio">{L("Cargando", "Loading")}</p>}
          <ListenBar />
        </main>
        <footer className="h-estado h-barra h-abajo">
          {state && <span>{state.stats.total} {L("guardados", "saved")}</span>}
          {state?.stats?.unread > 0 && <a href="#/bandeja">{state.stats.unread} {L("sin leer", "unread")}</a>}
          {state?.changed > 0 && <a href="#/vigia" className="aqui">{state.changed === 1 ? L("1 página ha cambiado", "1 page has changed") : L(`${state.changed} páginas han cambiado`, `${state.changed} pages have changed`)}</a>}
        </footer>
        <nav className="nav-m h-barra h-abajo" aria-label={L("Secciones", "Sections")}>
          {MOBILE.map((path) => PAGES.find((p) => p.path === path)).map((p) => <a key={p.path} href={`#/${p.path}`} aria-current={p.path === activePath ? "page" : undefined}><Ic n={p.icon} />{L(...p.label)}</a>)}
          <Menu className="" label={L("Más", "More")} items={PAGES.filter((p) => !MOBILE.includes(p.path) && p.path !== "ajustes").map((p) => ({ label: L(...p.label), icon: p.icon, onSelect: () => { window.location.hash = `#/${p.path}`; } }))}><Ic n="puntos" />{L("Más", "More")}</Menu>
        </nav>
      </div>
      </ListenProvider>
      <Toast message={toast} onClose={() => setToast(null)} />
    </AppContext.Provider>
  );
}
