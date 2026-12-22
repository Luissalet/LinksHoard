import { every } from "../../../server/hoard-commons/fast.js";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api } from "../api.js";
import { useApp } from "../App.jsx";
import { L } from "../lang.js";
import { ConfirmDialog, Dialogo, Menu, useAction } from "../components/ui.jsx";
import { Ic } from "../components/icons.jsx";
import VideoReading from "../components/VideoReading.jsx";
import ArticleQuestions from "../components/ArticleQuestions.jsx";
import FamilyRelated from "../components/FamilyRelated.jsx";
import CollectionPicker from "../components/CollectionPicker.jsx";
import FindInReading from "../components/FindInReading.jsx";
import LinkedReadingReferences from "../components/LinkedReadingReferences.jsx";
import FamilyReadingOrigins from "../components/FamilyReadingOrigins.jsx";
import ReadingDeliveries from "../components/ReadingDeliveries.jsx";
import ReadingPassages from "../components/ReadingPassages.jsx";
import ReaderStatus from "../components/ReaderStatus.jsx";
import FamilyLinks, { hasFamilyUri } from "../components/FamilyLinks.jsx";
import ListenPanel from "../components/ListenPanel.jsx";
import FoldView, { FOLD_LEVELS } from "../components/FoldView.jsx";
import Cambios, { Comparado, day, usePageChanges } from "../components/Cambios.jsx";
import Margen from "../components/Margen.jsx";
import { typeOf } from "../components/LinkRow.jsx";
import { findMarks, slices } from "../marks.js";
import { asThing } from "../gestures.js";
import { formatDate, isMediaUrl, kindLabel, readingTime } from "../format.js";
import { useCopilotRefresh } from "../useCopilotRefresh.js";
import { useProposals } from "../useProposals.js";
import { COPILOT_CONTEXT } from "../hoard-copilot.js";

const FONT_SIZES = [15, 17, 19, 22];
export const LANGUAGES = [["es", "Español", "Spanish"], ["en", "Inglés", "English"], ["fr", "Francés", "French"], ["de", "Alemán", "German"], ["it", "Italiano", "Italian"], ["pt", "Portugués", "Portuguese"], ["ca", "Catalán", "Catalan"],
  ["gl", "Gallego", "Galician"], ["eu", "Euskera", "Basque"], ["nl", "Neerlandés", "Dutch"], ["ja", "Japonés", "Japanese"], ["zh", "Chino", "Chinese"]];
const TRANSLATE_STEP = 20;

/** Bilingual reading: stored translations first, then the missing paragraphs in steps, shown as they arrive. */
function useTranslation(link, notify) {
  const [lang, setLang] = useState("");
  const [items, setItems] = useState(() => new Map());
  const [progress, setProgress] = useState(null);
  const epoch = useRef(0);
  const total = link?.article_source?.paragraphs.length || 0;
  const start = useCallback(async (target, storedOnly = false) => {
    const run = ++epoch.current;
    sessionStorage.setItem(`links.translation.${link.id}`, target);
    setLang(target); setItems(new Map()); setProgress({ done: 0, total, running: true });
    const merge = (out) => setItems((m) => { const next = new Map(m); for (const p of out.pairs) if (p.translation) next.set(p.paragraph_id, p.translation); return next; });
    try {
      let stored = 0;
      for (let offset = 0; offset < total && run === epoch.current; offset += 200) {
        const batch = await api.links.translate(link.id, { lang: target, offset, limit: 200, translate: false });
        if (run !== epoch.current) return;
        merge(batch);
        stored += batch.pairs.filter((part) => part.translation).length;
      }
      if (storedOnly || !total) {
        if (run === epoch.current) setProgress({ done: stored, total, running: false });
        return;
      }
      let done = 0;
      for (let offset = 0; offset < total && run === epoch.current; offset += TRANSLATE_STEP) {
        const out = await api.links.translate(link.id, { lang: target, offset, limit: TRANSLATE_STEP });
        if (run !== epoch.current) return;
        merge(out);
        done = offset + out.pairs.length;
        setProgress({ done, total, running: offset + TRANSLATE_STEP < total });
        if (out.error) { notify({ kind: "error", text: out.message }); setProgress({ done, total, running: false, error: out.error }); return; }
      }
    } catch (e) {
      if (run === epoch.current) { notify({ kind: "error", text: e.message }); setProgress((p) => ({ ...p, running: false, error: e.message })); }
    }
  }, [link?.id, total, notify]);
  const stop = useCallback(() => {
    sessionStorage.removeItem(`links.translation.${link.id}`);
    epoch.current++; setLang(""); setProgress(null); setItems(new Map());
  }, [link?.id]);
  return { lang, items, progress, start, stop };
}

/** What can be done with the words that are selected, beside them. */
function Seleccion({ rect, onSave, onNote, onClose, onPassage, onReadingPoint }) {
  if (!rect) return null;
  return (
    <div className="h-suelto seleccion" role="toolbar" aria-label={L("Con lo seleccionado", "With the selection")} onMouseDown={(event) => event.preventDefault()} onMouseUp={(event) => event.stopPropagation()}
      style={{ left: Math.max(8, Math.min(rect.left, window.innerWidth - 390)), top: Math.max(8, rect.top - 46) }}>
      <button type="button" className="h-btn h-btn-1" onClick={onSave}>{L("Subrayar", "Highlight")}</button>
      <button type="button" className="h-btn h-btn-0" onClick={onNote}>{L("Con nota", "With a note")}</button>
      {onPassage && <button type="button" className="h-btn h-btn-0" onClick={onPassage}>{L("Pasaje", "Passage")}</button>}
      {onReadingPoint && <button type="button" className="h-btn h-btn-0" onClick={onReadingPoint}>{L("Voy por aquí", "I am here")}</button>}
      <button type="button" className="h-btn h-btn-0 h-btn-i" onClick={onClose} aria-label={L("Cerrar", "Close")}><Ic n="cerrar" /></button>
    </div>
  );
}

const PANELS = { buscar: ["Buscar en el texto", "Find in the text"], preguntar: ["Preguntar al artículo", "Ask the article"], pasajes: ["Pasajes", "Passages"], relacionado: ["Relacionado", "Related"], cambios: ["Copia guardada", "Saved copy"] };

export default function Reader({ linkId, paragraphId, sourceVersion, foldLevel, highlightId, segment, startAt, fromFamily, returnTo, translationLang, openPanel }) {
  const { notify, refresh: refreshApp } = useApp();
  const [link, setLink] = useState(null);
  const [failure, setFailure] = useState(null);
  const [arrival, setArrival] = useState("");
  const [relatedCount, setRelatedCount] = useState(0);
  const [documentResult, setDocumentResult] = useState(null);
  const [panel, setPanel] = useState(PANELS[openPanel] ? openPanel : "");
  const [markingPoint, setMarkingPoint] = useState(false);
  const [collectionsOpen, setCollectionsOpen] = useState(false);
  const [passages, setPassages] = useState(null);
  const [passagesFailed, setPassagesFailed] = useState(false);
  const [passageBusy, setPassageBusy] = useState(false);
  const [highlights, setHighlights] = useState([]);
  const [fontIdx, setFontIdx] = useState(() => Math.min(3, Number(localStorage.getItem("links.letter") ?? 1) || 0));
  const [night, setNight] = useState(() => localStorage.getItem("links.sheet") === "night");
  const [notes, setNotes] = useState("");
  const noteState = useRef({ value: "", baseline: "", loaded: false });
  noteState.current.value = notes;
  const [selection, setSelection] = useState(null);
  const [pendingDelete, setPendingDelete] = useState(null);
  const [run, busy] = useAction(notify);
  const heading = useRef(null), textRef = useRef(null), root = useRef(null), bodyRef = useRef(null);
  const [activeParagraph, setActiveParagraph] = useState(null);
  const [level, setLevel] = useState(() => Math.min(5, Math.max(1, Number(foldLevel) || 1)));
  const [foldLang, setFoldLang] = useState("es");
  const [targetLang, setTargetLang] = useState("es");
  const [pendingFocus, setPendingFocus] = useState(null);
  const [noteFor, setNoteFor] = useState(null);
  const translation = useTranslation(link, notify);
  const changes = usePageChanges(linkId, notify);
  const toggle = (name) => setPanel((p) => (p === name ? "" : name));
  useEffect(() => { if (PANELS[openPanel]) setPanel(openPanel); }, [openPanel]);

  const getPassages = useCallback(async () => {
    setPassagesFailed(false);
    try { setPassages((await api.links.passages(linkId)).items); }
    catch { setPassagesFailed(true); }
  }, [linkId]);
  useEffect(() => { getPassages(); }, [getPassages]);
  useEffect(() => {
    if (!link?.article_source?.paragraphs.length) return;
    const preferred = translationLang || sessionStorage.getItem(`links.translation.${link.id}`);
    if (preferred) {
      setTargetLang(preferred);
      if (translation.lang !== preferred) translation.start(preferred, true);
    }
  }, [translationLang, translation.start, link?.id]);

  const focusParagraph = useCallback((id, version) => {
    setActiveParagraph(null);
    if (!id || !link?.article_source) return;
    // A paragraph id carries the start of the text's version (p-<16 hex>-<n>): without `version` (a passage of the memory) the id alone must exist.
    if ((version && version !== link.article_source.version) || !link.article_source.paragraphs.some((p) => p.id === id)) {
      notify({ kind: "error", text: L("Esa cita es de otra versión del artículo", "That quote belongs to another version of the article") });
      return;
    }
    setActiveParagraph(id);
    const element = document.getElementById(id);
    element?.focus({ preventScroll: true });
    element?.scrollIntoView({ block: "center", behavior: "instant" });
  }, [link?.article_source, notify]);
  useEffect(() => { if (!fromFamily) focusParagraph(paragraphId, sourceVersion); }, [fromFamily, paragraphId, sourceVersion, focusParagraph]);

  // folding: an item of a folded level opens its paragraph in the full text
  const openParagraph = useCallback((id) => { setLevel(1); setPendingFocus(id); }, []);
  useEffect(() => {
    if (level !== 1 || !pendingFocus || !link?.article_source) return;
    focusParagraph(pendingFocus, link.article_source.version);
    setPendingFocus(null);
  }, [level, pendingFocus, link?.article_source, focusParagraph]);
  // keys: 1-5 a level, + or = more detail, - less detail (not while typing)
  useEffect(() => {
    const onKey = (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey || document.querySelector("dialog[open]")) return;
      const t = e.target;
      if (t && (t.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName))) return;
      if (/^[1-5]$/.test(e.key)) setLevel(Number(e.key));
      else if (e.key === "+" || e.key === "=") setLevel((l) => Math.max(1, l - 1));
      else if (e.key === "-") setLevel((l) => Math.min(5, l + 1));
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  // #/link/<id>?highlight=<highlight id>: the highlight is marked and brought into view once, when the list arrives.
  const [activeHighlight, setActiveHighlight] = useState(null);
  const highlightShown = useRef(null);
  useEffect(() => {
    if (!highlightId) { highlightShown.current = null; setActiveHighlight(null); return; }
    if (fromFamily || highlightShown.current === highlightId || !highlights.some((h) => h.id === highlightId)) return;
    highlightShown.current = highlightId;
    setActiveHighlight(highlightId);
    const element = document.getElementById(`highlight-${highlightId}`);
    element?.focus({ preventScroll: true });
    element?.scrollIntoView({ block: "center", behavior: "instant" });
  }, [fromFamily, highlightId, highlights]);
  const [foldReload, setFoldReload] = useState(0);
  const addNote = async (paragraph, text, note) => {
    const created = await run(() => api.highlights.create(linkId, { text, note }), L("Nota guardada", "Note saved"));
    if (created) { setHighlights((h) => [...h, created]); setFoldReload((n) => n + 1); }
    return Boolean(created);
  };

  const load = useCallback(async () => {
    const data = await api.links.get(linkId).catch((error) => { setFailure(error); return null; });
    if (!data) return;
    setFailure(null);
    setLink(data);
    setHighlights(data.highlights || []);
    if (!noteState.current.loaded || noteState.current.value === noteState.current.baseline) {
      setNotes(data.notes || "");
      noteState.current.value = data.notes || "";
    }
    noteState.current.baseline = data.notes || "";
    noteState.current.loaded = true;
  }, [linkId]);
  useEffect(() => { load(); }, [load]);
  useCopilotRefresh(load);
  const proposed = useProposals(`hoard://links/link/${linkId}`, root, load, Boolean(link));
  useEffect(() => { if (link && !link.read_at && !fromFamily) api.links.read(linkId).then(refreshApp).catch(() => {}); }, [link?.id, link?.read_at, fromFamily, linkId, refreshApp]);

  const title = link?.title || link?.url;
  const missingPlace = Boolean(link && fromFamily && (paragraphId
    ? !link.article_source.paragraphs.some((paragraph) => paragraph.id === paragraphId)
    : highlightId && !highlights.some((highlight) => highlight.id === highlightId)));
  const translatedArrival = Boolean(translationLang && translation.lang === translationLang && translation.items.has(paragraphId));
  useEffect(() => {
    if (!fromFamily || !title || missingPlace || segment !== null || (paragraphId && level !== 1)) return;
    const target = paragraphId ? document.getElementById(translatedArrival ? `translation-${paragraphId}` : paragraphId)
      : highlightId ? document.getElementById(`highlight-${highlightId}`) : heading.current;
    if (!target) return;
    target.setAttribute("data-hoard-arrived", "");
    target.focus({ preventScroll: true });
    target.scrollIntoView({ block: "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
    setArrival(title);
    const timeout = setTimeout(() => target.removeAttribute("data-hoard-arrived"), 4000);
    return () => { clearTimeout(timeout); target.removeAttribute("data-hoard-arrived"); };
  }, [fromFamily, title, highlightId, paragraphId, segment, level, missingPlace, translatedArrival]);
  useEffect(() => {
    const context = (event) => Object.assign(event.detail, { link_id: linkId, notes: noteState.current.value, notes_dirty: noteState.current.value !== noteState.current.baseline, selection: selection?.text || "" });
    window.addEventListener(COPILOT_CONTEXT, context);
    return () => window.removeEventListener(COPILOT_CONTEXT, context);
  }, [linkId, selection]);
  useEffect(() => {
    if (!link || link.fetch_status !== "pending") return undefined;
    return every(2000, load, { first: false });
  }, [link, load]);

  const onMouseUp = () => {
    const sel = window.getSelection();
    const text = sel?.toString().trim();
    if (!text || !textRef.current?.contains(sel.anchorNode)) { setSelection(null); return; }
    // a translation is not the saved text: it cannot be a highlight of it
    if (sel.anchorNode?.parentElement?.closest("[data-translation]") || sel.focusNode?.parentElement?.closest("[data-translation]")) { setSelection(null); return; }
    const rect = sel.getRangeAt(0).getBoundingClientRect();
    const paragraphOf = (node) => (node?.nodeType === 1 ? node : node?.parentElement)?.closest(".reader-paragraph")?.id;
    const start = paragraphOf(sel.anchorNode), end = paragraphOf(sel.focusNode);
    setSelection({ text, rect, paragraphId: start && start === end ? start : null });
  };
  const dropSelection = () => { setSelection(null); window.getSelection()?.removeAllRanges(); };

  const changePassages = async (operation, open = false) => {
    if (passageBusy) return;
    setPassageBusy(true);
    try {
      const result = await operation();
      setPassages(result.items);
      setPassagesFailed(false);
      if (open) setPanel("pasajes");
    } catch (error) { notify({ kind: "error", text: error.message }); }
    finally { setPassageBusy(false); }
  };
  const collectPassage = (input) => changePassages(() => api.links.addPassage(linkId, input), true);
  const openPassage = (item) => {
    const { locator, revision, uri } = item.source;
    const params = new URLSearchParams(window.location.hash.split("?")[1] || "");
    for (const key of ["paragraph", "highlight", "version", "fold", "segment", "translation"]) params.delete(key);
    if (locator) {
      if (revision !== link.article_source.version) { focusParagraph(locator, revision); return; }
      params.set("paragraph", locator);
      params.set("version", revision);
      openParagraph(locator);
    } else {
      const id = uri.split("/").at(-1);
      const target = document.getElementById(`highlight-${id}`);
      if (!target) { notify({ kind: "error", text: L("Ese subrayado ya no está", "That highlight is gone") }); return; }
      params.set("highlight", id);
      target.focus({ preventScroll: true });
      target.scrollIntoView({ block: "center" });
    }
    const next = `#/link/${linkId}?${params}`;
    if (window.location.hash !== next) window.location.hash = next;
  };

  const saveHighlight = async (withNote) => {
    if (!selection) return;
    const created = await run(() => api.highlights.create(linkId, { text: selection.text }));
    if (created) { setHighlights((h) => [...h, created]); if (withNote) setNoteFor(created.id); else notify({ kind: "ok", text: L("Subrayado", "Highlighted"), undo: () => removeHighlight(created.id) }); }
    dropSelection();
  };
  const removeHighlight = async (id) => {
    setPendingDelete(null);
    if (await run(() => api.highlights.remove(id), L("Subrayado borrado", "Highlight deleted"))) setHighlights((h) => h.filter((x) => x.id !== id));
  };
  // Highlights to Hypatia flashcards, through the hub. The server answers 200 with a status: say what it means.
  const CARD_MESSAGES = {
    hub_down: L("El Hub está apagado", "The Hub is off"), hypatia_unavailable: L("El Hub no encuentra Hypatia", "The Hub cannot find Hypatia"),
    hub_refused: L("El Hub no ha aceptado a esta app", "The Hub refused this app"), hypatia_error: L("Hypatia ha respondido con un error", "Hypatia answered with an error"),
  };
  const sendToHypatia = async (highlight) => {
    const out = await run(() => (highlight ? api.highlights.toCards(highlight.id) : api.highlights.linkToCards(linkId)));
    if (!out) return;
    if (out.ok) {
      notify({ kind: "ok", text: out.sent ? L(`${out.sent} ${out.sent === 1 ? "tarjeta" : "tarjetas"} en Hypatia, mazo ${out.deck}`, `${out.sent} ${out.sent === 1 ? "card" : "cards"} in Hypatia, deck ${out.deck}`) : L("Ya estaba todo en Hypatia", "Everything was in Hypatia already") });
      const list = await api.highlights.list(linkId).catch(() => null);
      if (list) setHighlights(list);
    } else notify({ kind: "error", text: `${CARD_MESSAGES[out.status] || L("No se ha podido enviar a Hypatia", "Could not send to Hypatia")}${out.error ? ` (${out.error})` : ""}` });
  };
  const saveNoteFor = async (id, note) => {
    setNoteFor(null);
    const updated = await run(() => api.highlights.update(id, { note }));
    if (updated) setHighlights((h) => h.map((x) => (x.id === id ? updated : x)));
  };
  const changeTags = async (patch) => { const updated = await run(() => api.links.update(linkId, patch)); if (updated) { setLink((l) => ({ ...l, tags: updated.tags })); refreshApp(); } return updated; };
  const saveTitle = async (value) => { if (value.trim() && value.trim() !== link.title) { const updated = await run(() => api.links.update(linkId, { title: value.trim() })); if (updated) { setLink((l) => ({ ...l, title: updated.title })); refreshApp(); } } };
  const saveNotes = async () => {
    const saved = notes;
    if (saved === noteState.current.baseline) return;
    const updated = await run(() => api.links.update(linkId, { notes: saved }), L("Notas guardadas", "Notes saved"));
    if (updated) {
      noteState.current.baseline = updated.notes || "";
      setLink((current) => ({ ...current, ...updated }));
      if (noteState.current.value === saved) setNotes(updated.notes || "");
    }
  };
  const back = returnTo?.startsWith("#/") ? returnTo : "#/bandeja";
  const toggleFavorite = async () => { const updated = await run(() => api.links.favorite(linkId, !link.favorite)); if (updated) { setLink((l) => ({ ...l, favorite: updated.favorite })); refreshApp(); } };
  const toggleArchive = async () => {
    const was = link.archived;
    const updated = await run(() => api.links.archive(linkId, !was));
    if (!updated) return;
    setLink((l) => ({ ...l, archived: updated.archived })); refreshApp();
    notify({ kind: "ok", text: was ? L("De vuelta en la biblioteca", "Back in the library") : L("Archivado", "Archived"), undo: () => api.links.archive(linkId, was).then(refreshApp) });
    window.location.hash = back;
  };
  const download = async () => {
    const out = await run(() => api.media.start({ url: link.url_original || link.url, format: "auto", save_link: true }));
    if (out) { notify({ kind: "ok", text: out.existing ? L("Ya se está descargando", "Already downloading") : L("Descarga en cola", "Download queued") }); window.location.hash = "#/descargas"; }
  };
  const sendDocument = async () => {
    const out = await run(() => api.links.fileDocument(linkId));
    if (!out) return;
    if (!out.ok) { notify({ kind: "error", text: L("No se ha podido guardar la lectura como documento", "Could not file this reading as a document") }); return; }
    setDocumentResult(out);
  };
  const publish = async () => {
    const result = await run(() => api.links.publish(linkId));
    if (!result) return;
    const n = result.published.length;
    notify({ kind: result.ok ? "ok" : "error", text: result.ok ? L(`${n} en la memoria central`, `${n} in the central memory`) : result.queued ? L(`${n} publicados, uno espera`, `${n} published, one is waiting`) : L(`${n} publicados; la memoria no ha podido con todo`, `${n} published; the memory could not keep everything`) });
  };
  const refetch = async () => { await run(() => api.links.refetch(linkId)); load(); };
  const watchPage = async (watch) => {
    if (watch) await run(() => api.watches.update(watch.id, { enabled: !watch.enabled }));
    else await run(() => api.watches.add({ url: link.url_original || link.url, kind: "page", name: title, every_min: 720, auto_save: false }), L("Se mirará dos veces al día", "It will be checked twice a day"));
  };

  const marks = useMemo(() => (link?.content_text ? findMarks(link.content_text, [...highlights, ...proposed]) : []), [link?.content_text, highlights, proposed]);
  if (missingPlace || failure || !link) return <ReaderStatus failure={missingPlace ? { status: 404 } : failure} back={back} retry={() => { setFailure(null); load(); }} />;

  const point = link.reading_point;
  const toggleReadingQueue = async () => {
    const result = await run(() => api.changeReadingQueue(linkId, link.queued_reading ? "remove" : "add"), link.queued_reading ? L("Fuera de la cola", "Out of the queue") : L("En la cola de lectura", "In the reading queue"));
    if (result) setLink((reading) => ({ ...reading, queued_reading: result.items.some((item) => item.id === linkId) }));
  };
  const savePoint = async (paragraph) => {
    const result = await run(() => api.links.setReadingPoint(linkId, paragraph), L("Se abrirá por aquí", "It will open here"));
    if (!result) return;
    setLink((reading) => ({ ...reading, reading_point: result.point }));
    setMarkingPoint(false);
  };
  const clearPoint = async () => { if (await run(() => api.links.clearReadingPoint(linkId))) setLink((reading) => ({ ...reading, reading_point: null })); };
  const jumpToMatch = (match) => {
    setLevel(1);
    const params = new URLSearchParams(window.location.hash.split("?")[1] || "");
    for (const key of ["highlight", "segment", "fold", "translation"]) params.delete(key);
    params.set("paragraph", match.paragraph_id);
    params.set("version", match.revision);
    params.set("family", "1");
    if (match.lang) params.set("translation", match.lang);
    const next = `#/link/${linkId}?${params}`;
    if (window.location.hash === next) {
      const target = (match.lang && document.getElementById(`translation-${match.paragraph_id}`)) || document.getElementById(match.paragraph_id);
      target?.focus({ preventScroll: true });
      target?.scrollIntoView({ block: "center" });
    } else window.location.hash = next;
  };
  const copyAddress = async () => {
    const locator = paragraphId && (translatedArrival ? `translation:${translation.lang}:${paragraphId}` : paragraphId);
    const uri = highlightId ? `hoard://links/highlight/${highlightId}`
      : locator ? `hoard://links/document/article-${linkId}#${locator}` : `hoard://links/link/${linkId}`;
    await run(() => navigator.clipboard.writeText(uri), L("Dirección copiada", "Address copied"));
  };
  const letter = (i) => { setFontIdx(i); localStorage.setItem("links.letter", String(i)); };
  const sheet = () => { setNight(!night); localStorage.setItem("links.sheet", night ? "paper" : "night"); };
  const changed = changes.page?.waiting && !changes.page.waiting.declined;
  const media = link.kind === "video" || link.kind === "audio" || isMediaUrl(link.url);
  const comparing = changes.version && changes.diff;

  const narrow = window.innerWidth <= 760;
  const compare = async (which) => { setLevel(1); if (which && narrow) setPanel(""); await changes.compare(which); };
  const menu = [
    ...(narrow ? [{ label: link.favorite ? L("Quitar de favoritos", "Remove from favourites") : L("Favorito", "Favourite"), icon: "estrella", onSelect: toggleFavorite },
      { label: link.archived ? L("Desarchivar", "Unarchive") : L("Archivar", "Archive"), icon: "archivo", onSelect: toggleArchive }] : []),
    { label: link.queued_reading ? L("Quitar de la cola", "Remove from the queue") : L("A la cola de lectura", "Add to the reading queue"), icon: "todo", onSelect: toggleReadingQueue },
    { label: L("Añadir a una colección", "Add to a collection"), icon: "coleccion", onSelect: () => setCollectionsOpen(true) },
    ...(link.content_text ? [{ label: L("Marcar por dónde voy", "Mark where I am"), icon: "marca", onSelect: () => { setLevel(1); setMarkingPoint(true); } }] : []),
    ...(point ? [{ label: L("Quitar el punto de lectura", "Clear the reading place"), icon: "cerrar", onSelect: clearPoint }] : []),
    null,
    { label: L("Copia guardada y cambios", "Saved copy and changes"), icon: "historial", onSelect: () => setPanel("cambios") },
    ...(link.content_text ? [{ label: L("Guardar como documento", "File as a document"), icon: "document", onSelect: sendDocument }] : []),
    { label: L("Publicar en la memoria central", "Publish to the central memory"), icon: "enviar", onSelect: publish },
    ...(media ? [{ label: L("Descargar", "Download"), icon: "bajar", onSelect: download }] : []),
    null,
    { label: L("Abrir el original", "Open the original"), icon: "link", onSelect: () => window.open(link.url_original || link.url, "_blank", "noreferrer") },
    { label: L("Copiar dirección", "Copy address"), icon: "copiar", onSelect: copyAddress },
  ];
  const icon = (name, n, count) => <button type="button" className="h-btn h-btn-0 h-btn-i con-n" aria-pressed={panel === name} onClick={() => toggle(name)} title={L(...PANELS[name])} aria-label={L(...PANELS[name])}><Ic n={n} />{count > 0 && <small>{count}</small>}</button>;

  return (
    <div className="pagina lector" ref={root} {...asThing("link", linkId, title, typeOf(link.kind))}>
      <header className="h-herr">
        <a href={back} className="h-btn h-btn-0 h-btn-i" title={L("Volver", "Back")} aria-label={L("Volver", "Back")}><Ic n="atras" /></a>
        <a href={link.url_original || link.url} target="_blank" rel="noreferrer" className="t2 corta sitio-l">{link.site}</a>
        <span className="t3 f1 no-m corta">{[link.byline, readingTime(link.word_count)].filter(Boolean).join(", ")}</span>
        <span className="crece" />
        {link.fetch_status !== "pending" && <ListenPanel key={`listen:${linkId}:${link.fetched_at || ""}`} linkId={linkId} notify={notify} />}
        <button type="button" className={`h-btn h-btn-0 h-btn-i no-m fav ${link.favorite ? "aqui" : ""}`} aria-pressed={link.favorite} disabled={busy} onClick={toggleFavorite} title={L("Favorito", "Favourite")} aria-label={L("Favorito", "Favourite")}><Ic n="estrella" lleno={link.favorite} /></button>
        <button type="button" className="h-btn h-btn-0 h-btn-i no-m" disabled={busy} onClick={toggleArchive} title={link.archived ? L("Desarchivar", "Unarchive") : L("Archivar", "Archive")} aria-label={link.archived ? L("Desarchivar", "Unarchive") : L("Archivar", "Archive")}><Ic n={link.archived ? "volver" : "archivo"} /></button>
        <i className="raya no-m" />
        <span className="fila junta paneles">
          {link.content_text && icon("buscar", "buscar")}
          {link.content_text && icon("preguntar", "pregunta")}
          {(link.content_text || highlights.length > 0) && icon("pasajes", "quote", passages?.length)}
          {link.fetch_status !== "pending" && icon("relacionado", "relacion", relatedCount + (link.family_origins?.length || 0))}
        </span>
        <Menu className="h-btn h-btn-0 h-btn-i" label={L("Letra", "Letter")} items={[
          ...FONT_SIZES.map((size, i) => ({ label: `${[L("Pequeña", "Small"), L("Normal", "Normal"), L("Grande", "Large"), L("Muy grande", "Very large")][i]}`, key: i === fontIdx ? "✓" : String(size), onSelect: () => letter(i) })),
          null, { label: night ? L("Hoja de papel", "Paper sheet") : L("Hoja de noche", "Night sheet"), icon: "tema", onSelect: sheet }]}><Ic n="letra" /></Menu>
        <Menu items={menu} />
      </header>
      {changed && !changes.version && panel !== "cambios" && <div className="h-aviso" role="status"><span className="h-crece">{L(`La página dice otra cosa desde el ${day(changes.page.waiting.at)}`, `The page says something else since ${day(changes.page.waiting.at)}`)}</span>
        <button type="button" className="h-btn h-btn-s" onClick={() => { setPanel("cambios"); compare("now"); }}>{L("Ver qué ha cambiado", "See what changed")}</button></div>}
      {comparing && narrow && !panel && <div className="h-aviso"><span className="h-crece">{L("Lo tachado ya no está, lo verde es nuevo", "Struck out is gone, green is new")}</span><button type="button" className="h-btn h-btn-s" onClick={() => setPanel("cambios")}>{L("Decidir", "Decide")}</button><button type="button" className="h-btn h-btn-0 h-btn-s" onClick={() => compare(null)}>{L("Volver", "Back")}</button></div>}
      {point?.source && !markingPoint && !paragraphId && !highlightId && <div className="h-aviso suave"><span className="h-crece">{L("Lo dejaste a medias", "You left it halfway")}</span><button type="button" className="h-btn h-btn-s" onClick={() => openPassage(point)}>{L("Seguir por donde iba", "Go on from there")}</button></div>}
      {(markingPoint || point?.status === "changed") && <div className="h-aviso"><span className="h-crece">{markingPoint ? L("Pulsa el párrafo por el que vas", "Press the paragraph you are at") : L("El artículo ha cambiado y tu párrafo ya no está", "The article changed and your paragraph is gone")}</span>
        {markingPoint ? <button type="button" className="h-btn h-btn-0 h-btn-s" onClick={() => setMarkingPoint(false)}>{L("Cancelar", "Cancel")}</button> : <button type="button" className="h-btn h-btn-0 h-btn-s" onClick={clearPoint}>{L("Quitarlo", "Clear it")}</button>}</div>}
      <div className="lector-dos">
        <div className="h-rueda" onMouseUp={onMouseUp}>
          <hoard-proposal uri={`hoard://links/link/${linkId}`} brief="" />
          <div className="pliego" ref={bodyRef}>
            <article className={`papel ${night ? "noche" : "h-hoja"}`} data-theme={night ? undefined : "light"}>
              <header>
                <h1 ref={heading} tabIndex={-1} data-proposal-path="title" contentEditable="plaintext-only" suppressContentEditableWarning spellCheck={false} role="textbox" aria-label={L("Título", "Title")} key={link.title}
                  onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); e.currentTarget.blur(); } if (e.key === "Escape") { e.currentTarget.textContent = title; e.currentTarget.blur(); } }} onBlur={(e) => saveTitle(e.currentTarget.textContent)}>{title}</h1>
                {arrival && <p className="sr-only" role="status">{L("Abierto desde la familia: ", "Opened from the family: ")}{arrival}</p>}
                <p className="pie">{[link.byline, link.site, link.kind !== "article" && kindLabel(link.kind), `${L("guardado", "saved")} ${formatDate(link.saved_at)}`].filter(Boolean).join(", ")}</p>
                {documentResult && <FamilyLinks className="pie" role="status" key={documentResult.uri}>{documentResult.created ? L("Documento guardado: ", "Document saved: ") : L("Ya estaba guardado: ", "Already filed: ")}{documentResult.uri}</FamilyLinks>}
              </header>
              <VideoReading key={`video:${linkId}`} linkId={linkId} kind={link.kind} notify={notify} segment={segment} startAt={startAt} />
              {link.fetch_status === "pending" && <p className="h-carga">{L("Leyendo la página", "Reading the page")}</p>}
              {link.fetch_status === "failed" && <div className="roto"><p>{link.fetch_error || L("No se ha podido leer la página", "Could not read the page")}</p><button type="button" className="h-btn" onClick={refetch} disabled={busy}>{L("Probar otra vez", "Try again")}</button></div>}
              {link.fetch_status === "ok" && !link.content_text && <p className="pie">{L("Esta página no tiene texto que se pueda leer aquí.", "This page has no text that can be read here.")} <a className="enl" href={link.url_original || link.url} target="_blank" rel="noreferrer">{L("Abrir el original", "Open the original")}</a></p>}
              {link.content_text && !comparing && <div className="modo">
                <div className="h-seg" role="group" aria-label={L("Cuánto texto", "How much text")}>
                  {FOLD_LEVELS.map((l) => <button key={l.level} type="button" title={`${L(...l.hint)} (${l.level})`} aria-pressed={level === l.level} onClick={() => setLevel(l.level)}>{L(...l.label)}</button>)}
                </div>
                {level >= 3 && <select className="h-sel idioma" value={foldLang} onChange={(e) => setFoldLang(e.target.value)} aria-label={L("Idioma del resumen", "Language of the summary")}>{LANGUAGES.map(([code, es, en]) => <option key={code} value={code}>{L(es, en)}</option>)}</select>}
                {level === 1 && <span className="fila traducir">
                  {translation.progress && <span className="t3 f1 num" aria-live="polite">{translation.items.size}/{translation.progress.total}{translation.progress.error ? L(", incompleta", ", incomplete") : ""}</span>}
                  <select className="h-sel idioma" value={translation.lang || ""} aria-label={L("Traducir al", "Translate into")} onChange={(e) => { if (!e.target.value) translation.stop(); else { setTargetLang(e.target.value); translation.start(e.target.value); } }}>
                    <option value="">{translation.lang ? L("Quitar la traducción", "Remove the translation") : L("Traducir", "Translate")}</option>
                    {LANGUAGES.map(([code, es, en]) => <option key={code} value={code}>{L(es, en)}</option>)}
                  </select></span>}
              </div>}
              {comparing ? <Comparado diff={changes.diff} /> : link.content_text && (level === 1
                ? <FamilyLinks key={`links:${linkId}:${link.article_source.version}:${link.fetched_at || ""}:${marks.map((m) => m.id).join()}`} className="reader-links"><div ref={textRef} className={`reader-text texto ${markingPoint ? "marcando" : ""}`} style={{ fontSize: FONT_SIZES[fontIdx], lineHeight: `${Math.round(FONT_SIZES[fontIdx] * 1.66)}px` }}>
                  {link.article_source.paragraphs.map((p) => <React.Fragment key={p.id}>
                    <p id={p.id} tabIndex={-1} className={`reader-paragraph ${activeParagraph === p.id ? "reader-paragraph-active" : ""} ${point?.source?.locator === p.id ? "punto" : ""}`} onClick={markingPoint ? () => savePoint(p.id) : undefined}>
                      {slices(p, marks).map((s, i) => (s.mark ? <mark key={i} data-h={s.mark.id} data-color={s.mark.color || undefined} data-look={s.mark.color ? "data" : undefined} data-proposal-path={s.mark.proposed ? `highlights/${encodeURIComponent(s.mark.id)}` : undefined} className={`${activeHighlight === s.mark.id ? "ahora" : ""} ${s.mark.proposed ? "propuesto" : ""}`} onClick={() => { setActiveHighlight(s.mark.id); document.getElementById(`highlight-${s.mark.id}`)?.scrollIntoView({ block: "nearest" }); }}>{s.text}</mark> : s.text))}
                      {panel === "pasajes" && <button type="button" className="h-btn h-btn-s h-btn-i mas-p" disabled={passageBusy} title={L("Añadir el párrafo a los pasajes", "Add the paragraph to the passages")} aria-label={L("Añadir el párrafo a los pasajes", "Add the paragraph to the passages")} onClick={() => collectPassage({ paragraph_id: p.id })}><Ic n="mas" /></button>}
                    </p>
                    {translation.lang && translation.items.has(p.id) && <p id={`translation-${p.id}`} tabIndex={-1} className="reader-translation" lang={translation.lang} data-translation="1">{translation.items.get(p.id)}</p>}
                  </React.Fragment>)}
                </div></FamilyLinks>
                : <FoldView link={link} level={level} lang={foldLang} notify={notify} onOpen={openParagraph} onAddNote={addNote} reloadKey={foldReload} />)}
            </article>
            <Margen body={bodyRef} aligned={level === 1 && !comparing} layoutKey={`${fontIdx}:${panel}:${marks.length}:${translation.items.size}:${level}`} link={link} highlights={highlights} active={activeHighlight} onActive={setActiveHighlight} noteFor={noteFor} busy={busy}
              notes={notes} onNotes={setNotes} onSaveNotes={saveNotes} onTags={changeTags} onNote={saveNoteFor} onDelete={setPendingDelete} onCards={sendToHypatia} onPassage={panel === "pasajes" ? (h) => collectPassage({ highlight_id: h.id }) : null}
              extra={hasFamilyUri(notes) && <FamilyLinks key={`notes:${notes}`} className="t2 f1 con-uris" data-testid="notes-links" aria-label={L("Notas con enlaces", "Notes with links")}><p>{notes}</p></FamilyLinks>} />
          </div>
        </div>
        <aside className="lector-panel h-panel" hidden={!panel} aria-label={panel ? L(...PANELS[panel]) : undefined}>
          <header className="h-herr"><h2 className="corta">{panel && L(...PANELS[panel])}</h2><span className="crece" /><button type="button" className="h-btn h-btn-0 h-btn-i" onClick={() => { if (panel === "cambios") changes.compare(null); setPanel(""); }} aria-label={L("Cerrar", "Close")}><Ic n="cerrar" /></button></header>
          <div className="h-rueda">
            {panel === "buscar" && <FindInReading linkId={linkId} notify={notify} onOpen={jumpToMatch} />}
            {link.content_text && <div hidden={panel !== "preguntar"}><ArticleQuestions key={`${linkId}:${link.article_source.version}`} link={link} onReload={load} onCitation={(id, version) => { setLevel(1); focusParagraph(id, version); }} /></div>}
            {panel === "pasajes" && <><ReadingPassages items={passages} failed={passagesFailed} busy={passageBusy} onRetry={getPassages} onOpen={openPassage} onRemove={(id) => changePassages(() => api.links.removePassage(linkId, id))} />
              <ReadingDeliveries linkId={linkId} passages={passages || []} /></>}
            {panel === "relacionado" && <>{link.family_origins?.length > 0 && <FamilyReadingOrigins items={link.family_origins} notify={notify} />}<LinkedReadingReferences linkId={linkId} notify={notify} /></>}
            {link.fetch_status !== "pending" && <div hidden={panel !== "relacionado"}><FamilyRelated key={linkId} linkId={linkId} title={title} onCount={setRelatedCount} /></div>}
            {panel === "cambios" && <Cambios linkId={linkId} changes={{ ...changes, compare }} onWatch={watchPage} onText={async () => { await load(); refreshApp(); }} notify={notify} />}
          </div>
        </aside>
      </div>
      <Seleccion rect={selection?.rect} onSave={() => saveHighlight(false)} onNote={() => saveHighlight(true)} onClose={() => setSelection(null)}
        onReadingPoint={selection?.paragraphId ? () => { savePoint(selection.paragraphId); dropSelection(); } : null}
        onPassage={selection?.paragraphId ? () => { collectPassage({ paragraph_id: selection.paragraphId, excerpt: selection.text }); dropSelection(); } : null} />
      {collectionsOpen && <Dialogo title={L("Añadir a una colección", "Add to a collection")} onClose={() => setCollectionsOpen(false)}><CollectionPicker linkId={linkId} notify={notify} onClose={() => setCollectionsOpen(false)} /></Dialogo>}
      <ConfirmDialog open={!!pendingDelete} title={L("¿Borrar el subrayado?", "Delete the highlight?")} text={L("Se borra con su nota.", "Its note goes with it.")} confirmLabel={L("Borrar", "Delete")} onConfirm={() => removeHighlight(pendingDelete.id)} onCancel={() => setPendingDelete(null)} />
    </div>
  );
}
