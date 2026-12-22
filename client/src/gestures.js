// What Links adds to the family's gestures (Space, Ctrl K, the tray): its own orders, and opening its own things in place.
import { api } from "./api.js";
import { L } from "./lang.js";

const own = (t) => t.app === "links" || String(t.uri).startsWith("hoard://links/");
const all = (kind) => (things) => things.length > 0 && things.every((t) => own(t) && t.kind === kind);
const one = (kind) => (things) => things.length === 1 && all(kind)(things);
export const go = (hash) => { window.location.hash = hash; };
const ROUTES = { link: (id) => `#/link/${encodeURIComponent(id)}`, highlight: (id) => `#/highlight/${encodeURIComponent(id)}`, collection: (id) => `#/colecciones/${encodeURIComponent(id)}` };

export function installLinksGestures(notify, refresh) {
  const done = async (work, text) => { try { await work; notify({ kind: "ok", text }); refresh(); window.dispatchEvent(new Event("links:changed")); } catch (e) { notify({ kind: "error", text: e.message }); } };
  const each = (things, fn) => Promise.all(things.map((t) => fn(t.id)));
  const page = (path, es, en, icon) => ({ id: `go-${path}`, title: { es: `Ir a ${es}`, en: `Go to ${en}` }, icon, weight: -2, run: () => go(`#/${path}`) });
  window.hoardGestures = Object.assign(window.hoardGestures || {}, {
    ctrlK: true,
    open: (t) => { if (!own(t) || !ROUTES[t.kind]) return false; go(ROUTES[t.kind](t.id)); return true; },
    actions: [
      { id: "listen", title: { es: "Escuchar", en: "Listen" }, icon: "open", keywords: "audio leer en voz alta narrar", when: one("link"), run: ([t]) => window.dispatchEvent(new CustomEvent("links:listen", { detail: t.id })) },
      { id: "archive", title: { es: "Archivar", en: "Archive" }, icon: "down", keywords: "guardar quitar bandeja", when: all("link"), run: (things) => done(each(things, (id) => api.links.archive(id)), L("Archivado", "Archived")) },
      { id: "read", title: { es: "Marcar leído", en: "Mark as read" }, icon: "ok", when: all("link"), run: (things) => done(each(things, api.links.read), L("Leído", "Read")) },
      { id: "favorite", title: { es: "Favorito", en: "Favourite" }, icon: "ok", keywords: "estrella destacar", when: all("link"), run: (things) => done(each(things, (id) => api.links.favorite(id)), L("En favoritos", "In favourites")) },
      { id: "queue", title: { es: "A la cola de lectura", en: "Add to the reading queue" }, icon: "plus", when: all("link"), run: (things) => done(each(things, (id) => api.changeReadingQueue(id, "add")), L("En la cola", "In the queue")) },
      { id: "look", title: { es: "Mirar si ha cambiado", en: "See whether it has changed" }, icon: "search", keywords: "versión actualizar diferencias", when: one("link"), run: ([t]) => go(`${ROUTES.link(t.id)}?panel=cambios`) },
      { id: "gather", title: { es: "Reunir en una colección", en: "Gather in a collection" }, icon: "plus", keywords: "juntar paquete chat", when: (things) => things.length > 1 && all("link")(things), run: async (things) => { const out = await api.createCollection({ name: L("Paquete nuevo", "New pack"), links: things.map((t) => t.id) }).catch((e) => notify({ kind: "error", text: e.message })); if (out) go(out.path); } },
      { id: "save", title: { es: "Guardar una dirección", en: "Save an address" }, icon: "plus", keywords: "pegar url enlace nuevo", weight: -1, run: () => { go("#/bandeja"); setTimeout(() => document.querySelector("[data-save]")?.focus(), 250); } },
      page("bandeja", "Bandeja", "Inbox", "app"), page("todo", "Todo", "All", "app"), page("subrayados", "Subrayados", "Highlights", "note"), page("colecciones", "Colecciones", "Collections", "app"),
      page("vigia", "Vigía", "Watching", "search"), page("escuchar", "Escuchar", "Listen", "open"), page("videos", "Vídeos", "Videos", "open"), page("descargas", "Descargas", "Downloads", "down"), page("sentidos", "Sentidos", "Senses", "open"),
    ],
  });
  const provide = () => window.hoardGestures.provide?.("links", async (text) => (text.trim().length < 2 ? [] : (await api.links.list({ q: text, state: "all", limit: 8 })).items
    .map((l) => ({ group: { es: "Guardados", en: "Saved" }, title: l.title || l.url, detail: l.site, icon: "page", always: true, run: () => go(ROUTES.link(l.id)) }))));
  if (window.hoardGestures.provide) provide(); else document.addEventListener("hoard-gestures", provide, { once: true });
}

export const openPalette = () => window.hoardGestures?.palette?.({});
export const glance = (uri, title) => window.hoardGestures?.preview?.({ uri, title });
/** Open a thing of any app where it lives. */
export function openThing(thing) {
  if (!window.hoardGestures?.openThing) throw new Error(L("No se ha podido abrir en su app.", "Could not open it in its app."));
  return window.hoardGestures.openThing(thing);
}
/** Marks a row or a sheet as a thing of the family: Space, the menu, Ctrl K and dragging work on it. */
export const asThing = (kind, id, title, type) => ({ "data-hoard-thing": `hoard://links/${kind}/${id}`, "data-hoard-title": title, "data-hoard-type": type });
