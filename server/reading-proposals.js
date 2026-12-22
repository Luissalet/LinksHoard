// What an agent may change of the library, as documents whose places can be kept or discarded one by one
// (hoard-commons/fam-proposals.js): a reading (title, notes, tags, state, highlights) and a collection (name, text, entries).
import { transaction } from "./db.js";
import { deleteLink, getLink, getLinkByUrl, markRead, restoreLink, setArchived, setFavorite, updateLink } from "./links.js";
import { enqueueFetch } from "./fetcher.js";
import { deleteHighlight, listHighlights, restoreHighlight, updateHighlight } from "./highlights.js";
import { changeReadingQueue, queuedReading } from "./reading-queue.js";
import { changeCollection, deleteCollection, editCollection, getCollection, placeEntry, restoreCollection } from "./reading-collections.js";
import { TOOLS } from "./agent-tools.js";
import { createProposals, MISSING } from "./hoard-commons/fam-proposals.js";

/** The whole library, for an errand that goes over many readings: it holds the proposal, the changes are on each reading. */
export const LIBRARY = "hoard://links/library/all";
export const linkUri = (id) => `hoard://links/link/${encodeURIComponent(id)}`;
export const collectionUri = (id) => `hoard://links/collection/${encodeURIComponent(id)}`;
const short = (text, max = 60) => { const s = String(text || "").replace(/\s+/g, " ").trim(); return s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s; };
const notHere = (what) => { throw Object.assign(new Error(what), { status: 404, code: "not_found" }); };

// ---------------------------------------------------------------- a reading --
export function loadLink(id) {
  const link = getLink(id);
  if (!link) return null;
  return {
    url: link.url, title: link.title, notes: link.notes, tags: Object.fromEntries(link.tags.map((tag) => [tag, true])),
    read: !!link.read_at, archived: link.archived, favorite: link.favorite, queued: queuedReading(id),
    highlights: listHighlights(id).map((h) => ({ id: h.id, text: h.text, note: h.note, layout: { color: h.color, anchor: h.anchor, created_at: h.created_at } })),
  };
}

export function applyLink(ref, value) {
  const [field, key, part] = ref.parts;
  const gone = value === MISSING;
  if (!ref.parts.length) return void (gone ? deleteLink(ref.id) : bringBack(ref.id, value));
  if (!getLink(ref.id)) notHere("El enlace ya no existe.");
  if (field === "title" || field === "notes") return void updateLink(ref.id, { [field]: value ?? "" });
  if (field === "tags" && key) return void updateLink(ref.id, gone || value === false ? { tags_remove: [key] } : { tags_add: [key] });
  if (field === "read") return void markRead(ref.id, !!value);
  if (field === "archived") return void setArchived(ref.id, !!value);
  if (field === "favorite") return void setFavorite(ref.id, !!value);
  if (field === "queued") return void changeReadingQueue({ action: value ? "add" : "remove", id: ref.id });
  if (field === "highlights" && key && !part) return void (gone ? deleteHighlight(key) : restoreHighlight(ref.id, { ...value, id: key }));
  if (field === "highlights" && part) return void (updateHighlight(key, { [part]: value ?? "" }) || notHere("El subrayado ya no existe."));
  throw Object.assign(new Error(`No se puede cambiar «${ref.path}».`), { status: 400, code: "invalid_arguments" });
}

function bringBack(id, doc) {
  const link = restoreLink(id, { ...doc, tags: Object.keys(doc.tags ?? {}).filter((tag) => doc.tags[tag]) });
  for (const [field, set] of [["read", markRead], ["archived", setArchived], ["favorite", setFavorite]]) if (doc[field]) set(id, true);
  if (doc.queued) changeReadingQueue({ action: "add", id });
  for (const h of doc.highlights ?? []) restoreHighlight(id, h);
  enqueueFetch(id, link.url);
}

const LINK_LABELS = { title: "Título", notes: "Notas", read: "Leído", archived: "Archivado", favorite: "Favorito", queued: "Cola de lectura" };
function linkLabel(doc, where) {
  const [field, key, part] = where.split("/").map(decodeURIComponent);
  if (!where) return "Enlace";
  if (field === "tags") return `Etiqueta ${key}`;
  if (field === "highlights") return part === "note" ? `Nota de «${short(doc?.highlights?.find((h) => h.id === key)?.text, 40)}»` : "Subrayado";
  return LINK_LABELS[field] || "";
}

// ------------------------------------------------------------- a collection --
export function loadCollection(id) {
  const c = getCollection(id);
  return c && { name: c.name, description: c.description, prompt: c.prompt, entries: c.items.map((item) => ({ id: item.id, title: item.title || item.url })) };
}

export function applyCollection(ref, value) {
  const [field, key, part] = ref.parts;
  if (!ref.parts.length) {
    if (value === MISSING) deleteCollection(ref.id);
    else restoreCollection(ref.id, value);
    return;
  }
  if (["name", "description", "prompt"].includes(field)) return void (editCollection(ref.id, { [field]: value ?? "" }) || notHere("La colección ya no existe."));
  if (field === "entries" && key && !part) {
    if (value === MISSING) return void changeCollection(ref.id, { id: key, action: "remove" });
    if (!changeCollection(ref.id, { id: key, action: "add" })) notHere("La lectura o la colección ya no existen.");
    return void placeEntry(ref.id, key, ref.after);
  }
  if (field === "entries" && part === "@after") return void placeEntry(ref.id, key, value);
  throw Object.assign(new Error(`No se puede cambiar «${ref.path}».`), { status: 400, code: "invalid_arguments" });
}

const COLLECTION_LABELS = { name: "Nombre", description: "Descripción", prompt: "Encargo para el asistente" };
function collectionLabel(doc, where) {
  const [field, key, part] = where.split("/").map(decodeURIComponent);
  if (!where) return "Colección";
  if (field !== "entries") return COLLECTION_LABELS[field] || "";
  const title = short(doc?.entries?.find((e) => e.id === key)?.title || getLink(key)?.title || "");
  return part ? `Orden de «${title}»` : title;
}

// ------------------------------------------------------- the tools rehearsed --
/** Synchronous tools that only write this app's database: their effect is worked out, shown and undone. */
export const REHEARSED = ["tag_link", "edit_link", "mark_link", "add_highlight", "update_links_batch", "reading_queue", "reading_collections", "list_links", "preview_link"];

/** Which tools save something new: undoing one takes that thing away. What was already saved stays. */
const CREATES = { save_link: (result) => (result.existing ? "" : "link"), reading_collections: (_result, args) => (args.create && !args.id ? "collection" : null) };

/** What each of those tools touches, so its difference can be read. */
export function thingsOf(name, args = {}, result = null) {
  if (name === "update_links_batch") return (args.ids || []).map(linkUri);
  if (name === "reading_collections") {
    if (args.create && !result) return [LIBRARY]; // a proposal that starts with a collection that is not there yet
    const id = args.id || result?.id;
    return id ? [collectionUri(id)] : [];
  }
  const link = args.id ? getLink(args.id) : args.url ? getLinkByUrl(args.url) : name === "save_link" && result?.id ? getLink(result.id) : null;
  if (name === "list_links") return [];
  return link ? [linkUri(link.id)] : [];
}

export function createReadingProposals(dataDir) {
  const proposals = createProposals({ app: "links", dataDir, sandbox: (fn) => transaction(fn) });
  proposals.kind("link", { load: loadLink, apply: applyLink, label: linkLabel, whole: true, title: (id) => getLink(id)?.title || getLink(id)?.url || "", url: (id) => `/#/link/${encodeURIComponent(id)}` });
  proposals.kind("collection", { load: loadCollection, apply: applyCollection, label: collectionLabel, whole: true,
    title: (id) => getCollection(id)?.name || "", url: (id) => `/#/colecciones/${encodeURIComponent(id)}` });
  proposals.kind("library", { load: (id) => (id === "all" ? { name: "Biblioteca" } : null), url: () => "/#/todo",
    apply: () => { throw Object.assign(new Error("La biblioteca se cambia lectura a lectura."), { status: 400, code: "invalid_arguments" }); } });
  proposals.tools(TOOLS, { rehearse: REHEARSED, things: thingsOf, creates: CREATES });
  return proposals;
}
