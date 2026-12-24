import React, { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../api.js";
import { useApp } from "../App.jsx";
import { useAction, ConfirmDialog } from "../components/ui.jsx";
import VideoInsight from "../components/VideoInsight.jsx";
import VideoDigest from "../components/VideoDigest.jsx";
import ArticleQuestions from "../components/ArticleQuestions.jsx";
import FamilyRelated from "../components/FamilyRelated.jsx";
import CollectionPicker from "../components/CollectionPicker.jsx";
import FindInReading from "../components/FindInReading.jsx";
import PageChanges from "../components/PageChanges.jsx";
import LinkedReadingReferences from "../components/LinkedReadingReferences.jsx";
import FamilyReadingOrigins from "../components/FamilyReadingOrigins.jsx";
import ReadingDeliveries from "../components/ReadingDeliveries.jsx";
import ReadingPassages from "../components/ReadingPassages.jsx";
import ReaderStatus from "../components/ReaderStatus.jsx";
import FamilyLinks, { hasFamilyUri } from "../components/FamilyLinks.jsx";
import ListenPanel from "../components/ListenPanel.jsx";
import FoldView, { FOLD_LEVELS } from "../components/FoldView.jsx";
import { findMarks, slices } from "../marks.js";
import { formatDate, isMediaUrl, kindLabel, readingTime } from "../format.js";
import { useCopilotRefresh } from "../useCopilotRefresh.js";
import { COPILOT_CONTEXT } from "../hoard-copilot.js";

const FONT_SIZES = [15, 17, 19, 22];
const LANGUAGES = [["es", "Español"], ["en", "Inglés"], ["fr", "Francés"], ["de", "Alemán"], ["it", "Italiano"], ["pt", "Portugués"], ["ca", "Catalán"],
  ["gl", "Gallego"], ["eu", "Euskera"], ["nl", "Neerlandés"], ["ja", "Japonés"], ["zh", "Chino"]];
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

function HighlightPopover({ rect, onSave, onClose, onPassage, onReadingPoint, en }) {
  if (!rect) return null;
  return (
    <div
      className="fixed z-20 flex w-max max-w-[calc(100vw-16px)] flex-wrap gap-1 rounded-md border bg-white p-1 shadow-lg"
      onMouseDown={(event) => event.preventDefault()} onMouseUp={(event) => event.stopPropagation()}
      style={{ left: Math.max(8, Math.min(rect.left, window.innerWidth - 350)), top: Math.max(8, rect.top - 44), borderColor: "var(--line)" }}
    >
      <button type="button" className="btn btn-sm btn-primary" onClick={onSave}>{en ? "Highlight" : "Subrayar"}</button>
      {onPassage && <button type="button" className="btn btn-sm" onClick={onPassage}>{en ? "Add passage" : "Añadir pasaje"}</button>}
      {onReadingPoint && <button type="button" className="btn btn-sm" onClick={onReadingPoint}>{en ? "Mark place" : "Marcar punto"}</button>}
      <button type="button" className="btn btn-sm" onClick={onClose} aria-label={en ? "Close" : "Cerrar"}>✕</button>
    </div>
  );
}

export default function Reader({ linkId, paragraphId, sourceVersion, foldLevel, highlightId, segment, fromFamily, returnTo, translationLang, openPanel, startAt }) {
  const { notify, refresh: refreshApp } = useApp();
  const [link, setLink] = useState(null);
  const [failure, setFailure] = useState(null);
  const [arrival, setArrival] = useState("");
  const [relatedCount, setRelatedCount] = useState(0);
  const [documentResult, setDocumentResult] = useState(null);
  const [passagesOpen, setPassagesOpen] = useState(false);
  const [markingPoint, setMarkingPoint] = useState(false);
  const [referencesOpen, setReferencesOpen] = useState(false);
  const [findOpen, setFindOpen] = useState(false);
  const [collectionsOpen, setCollectionsOpen] = useState(false);
  const [passages, setPassages] = useState(null);
  const [passagesFailed, setPassagesFailed] = useState(false);
  const [passageBusy, setPassageBusy] = useState(false);

  // The saved copy against what the page says now.
  const [changesOpen, setChangesOpen] = useState(openPanel === "cambios");
  const [changesDiff, setChangesDiff] = useState(openPanel === "cambios");
  const [page, setPage] = useState(null);
  const loadPage = useCallback(() => api.links.page(linkId).then(setPage).catch(() => {}), [linkId]);
  useEffect(() => { loadPage(); }, [loadPage]);
  useCopilotRefresh(loadPage);
  useEffect(() => { if (openPanel === "cambios") { setChangesOpen(true); setChangesDiff(true); } }, [openPanel]);

  const getPassages = useCallback(async () => {
    setPassagesFailed(false);
    try { setPassages((await api.links.passages(linkId)).items); }
    catch { setPassagesFailed(true); }
  }, [linkId]);
  useEffect(() => { getPassages(); }, [getPassages]);
  const heading = useRef(null);
  const [highlights, setHighlights] = useState([]);
  const marks = React.useMemo(() => (link?.content_text ? findMarks(link.content_text, highlights) : []), [link?.content_text, highlights]);
  const [fontIdx, setFontIdx] = useState(1);
  const [tagInput, setTagInput] = useState("");
  const [notes, setNotes] = useState("");
  const noteState = useRef({ value: "", baseline: "", loaded: false });
  noteState.current.value = notes;
  const [selection, setSelection] = useState(null);
  const [pendingDelete, setPendingDelete] = useState(null);
  const [run, busy] = useAction(notify);
  const textRef = useRef(null);
  const [activeParagraph, setActiveParagraph] = useState(null);
  const [level, setLevel] = useState(() => Math.min(5, Math.max(1, Number(foldLevel) || 1)));
  const [foldLang, setFoldLang] = useState("es");
  const [targetLang, setTargetLang] = useState("es");
  const [pendingFocus, setPendingFocus] = useState(null);
  const translation = useTranslation(link, notify);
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
      notify({ kind: "error", text: "Esta cita pertenece a otra versión del artículo. Vuelve a preguntar sobre el texto actual." });
      return;
    }
    setActiveParagraph(id);
    const element = document.getElementById(id);
    element?.focus({ preventScroll: true });
    element?.scrollIntoView({ block: "center", behavior: "instant" });
  }, [link?.article_source, notify]);
  useEffect(() => {
    if (!fromFamily) focusParagraph(paragraphId, sourceVersion);
  }, [fromFamily, paragraphId, sourceVersion, focusParagraph]);

  // Plegar: an item of a folded level opens its paragraph in the full text
  const openParagraph = useCallback((id) => { setLevel(1); setPendingFocus(id); }, []);
  useEffect(() => {
    if (level !== 1 || !pendingFocus || !link?.article_source) return;
    focusParagraph(pendingFocus, link.article_source.version);
    setPendingFocus(null);
  }, [level, pendingFocus, link?.article_source, focusParagraph]);
  // keys: 1-5 a level, + or = more detail, - less detail (not while typing)
  useEffect(() => {
    const onKey = (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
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
  const addNote = async (paragraphId, text, note) => {
    const created = await run(() => api.highlights.create(linkId, { text, note }), "Nota guardada.");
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

  useEffect(() => {
    if (link && !link.read_at && !fromFamily) api.links.read(linkId).then(refreshApp).catch(() => {});
  }, [link?.id, link?.read_at, fromFamily, linkId, refreshApp]);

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
  useEffect(() => { load(); }, [load]);
  useCopilotRefresh(load);
  useEffect(() => {
    const context = event => Object.assign(event.detail, {
      link_id: linkId, notes: noteState.current.value,
      notes_dirty: noteState.current.value !== noteState.current.baseline,
      selection: selection?.text || "",
    });
    window.addEventListener(COPILOT_CONTEXT, context);
    return () => window.removeEventListener(COPILOT_CONTEXT, context);
  }, [linkId, selection]);

  useEffect(() => {
    if (!link || link.fetch_status !== "pending") return undefined;
    const t = setInterval(load, 2000);
    return () => clearInterval(t);
  }, [link, load]);

  const onMouseUp = () => {
    const sel = window.getSelection();
    const text = sel?.toString().trim();
    if (!text || !textRef.current?.contains(sel.anchorNode)) { setSelection(null); return; }
    // a translation is not the saved text: it cannot be a highlight of it
    if (sel.anchorNode?.parentElement?.closest("[data-translation]") || sel.focusNode?.parentElement?.closest("[data-translation]")) { setSelection(null); return; }
    const rect = sel.getRangeAt(0).getBoundingClientRect();
    const paragraphOf = (node) => (node?.nodeType === 1 ? node : node?.parentElement)?.closest(".reader-paragraph")?.id;
    const start = paragraphOf(sel.anchorNode);
    const end = paragraphOf(sel.focusNode);
    setSelection({ text, rect, paragraphId: start && start === end ? start : null });
  };

  const changePassages = async (operation, open = false) => {
    if (passageBusy) return;
    setPassageBusy(true);
    try {
      const result = await operation();
      setPassages(result.items);
      setPassagesFailed(false);
      if (open) setPassagesOpen(true);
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
      if (!target) {
        notify({ kind: "error", text: en ? "This highlight is no longer available." : "Este subrayado ya no está disponible." });
        return;
      }
      params.set("highlight", id);
      target.focus({ preventScroll: true });
      target.scrollIntoView({ block: "center" });
    }
    const next = `#/link/${linkId}?${params}`;
    if (window.location.hash !== next) window.location.hash = next;
  };

  // A highlight in the text is the way to its note, below.
  const showHighlight = (id) => {
    if (window.getSelection()?.toString()) return;
    setActiveHighlight(id);
    document.getElementById(`highlight-${id}`)?.scrollIntoView({ block: "center", behavior: "smooth" });
  };

  const saveHighlight = async () => {
    if (!selection) return;
    const created = await run(() => api.highlights.create(linkId, { text: selection.text }), "Subrayado guardado.");
    if (created) setHighlights((h) => [...h, created]);
    setSelection(null);
    window.getSelection()?.removeAllRanges();
  };

  const removeHighlight = async (id) => {
    setPendingDelete(null);
    await run(() => api.highlights.remove(id), "Subrayado borrado.");
    setHighlights((h) => h.filter((x) => x.id !== id));
  };

  // Highlights to Hypatia flashcards, through the hub. The server answers 200 with a status: say what it means.
  const CARD_MESSAGES = {
    hub_down: "No se alcanza el hub de Hoard Link: arráncalo y vuelve a intentarlo.",
    hypatia_unavailable: "El hub no encuentra Hypatia (o es una versión sin tarjetas): ábrela y vuelve a intentarlo.",
    hub_refused: "El hub no aceptó el token de esta aplicación.",
    hypatia_error: "Hypatia respondió con un error.",
  };
  const sendToHypatia = async (highlight) => {
    const out = await run(() => (highlight ? api.highlights.toCards(highlight.id) : api.highlights.linkToCards(linkId)), null);
    if (!out) return;
    if (out.ok) {
      notify({ kind: "ok", text: out.sent ? `${out.sent} ${out.sent === 1 ? "tarjeta enviada" : "tarjetas enviadas"} a Hypatia (mazo ${out.deck}).` : "Todo estaba ya enviado a Hypatia." });
      const list = await api.highlights.list(linkId).catch(() => null);
      if (list) setHighlights(list);
    } else {
      notify({ kind: "error", text: `${CARD_MESSAGES[out.status] || "No se pudo enviar a Hypatia."}${out.error ? ` (${out.error})` : ""}` });
    }
  };

  const saveNoteFor = async (id, note) => {
    const updated = await run(() => api.highlights.update(id, { note }));
    if (updated) setHighlights((h) => h.map((x) => (x.id === id ? updated : x)));
  };

  const addTag = async (e) => {
    e.preventDefault();
    const tag = tagInput.trim();
    if (!tag) return;
    const updated = await run(() => api.links.update(linkId, { tags_add: [tag] }));
    if (updated) { setLink((l) => ({ ...l, tags: updated.tags })); setTagInput(""); refreshApp(); }
  };
  const removeTag = async (tag) => {
    const updated = await run(() => api.links.update(linkId, { tags_remove: [tag] }));
    if (updated) { setLink((l) => ({ ...l, tags: updated.tags })); refreshApp(); }
  };

  const saveNotes = async () => {
    const saved = notes;
    if (saved === noteState.current.baseline) return;
    const updated = await run(() => api.links.update(linkId, { notes: saved }), "Notas guardadas.");
    if (updated) {
      noteState.current.baseline = updated.notes || "";
      setLink(current => ({ ...current, ...updated }));
      if (noteState.current.value === saved) setNotes(updated.notes || "");
    }
  };

  const toggleFavorite = async () => {
    const updated = await run(() => api.links.favorite(linkId, !link.favorite));
    if (updated) { setLink((l) => ({ ...l, favorite: updated.favorite })); refreshApp(); }
  };
  const toggleArchive = async () => {
    const updated = await run(() => api.links.archive(linkId, !link.archived));
    if (updated) { setLink((l) => ({ ...l, archived: updated.archived })); refreshApp(); window.location.hash = "#/bandeja"; }
  };
  const download = async () => {
    const out = await run(() => api.media.start({ url: link.url_original || link.url, format: "auto", save_link: true }), null);
    if (out) {
      notify({ kind: "ok", text: out.existing ? "Esa descarga ya está en curso." : "Descarga en cola: sigue el progreso en Descargas." });
      window.location.hash = "#/descargas";
    }
  };
  const en = document.documentElement.lang.startsWith("en");
  const sendDocument = async () => {
    const out = await run(() => api.links.fileDocument(linkId));
    if (!out) return;
    if (!out.ok) {
      notify({ kind: "error", text: en ? "Could not file this reading as a document." : "No se ha podido guardar la lectura como documento." });
      return;
    }
    setDocumentResult(out);
  };

  const publish = async () => {
    const result = await run(() => api.links.publish(linkId));
    if (!result) return;
    const count = result.published.length;
    const text = result.ok
      ? (en ? `Published to central memory: ${count}.` : `Publicados en la memoria central: ${count}.`)
      : result.queued
        ? (en ? `Published: ${count}. One item is queued for retry.` : `Publicados: ${count}. Hay un elemento pendiente de reintento.`)
        : (en ? `Published: ${count}. Central memory could not save everything.` : `Publicados: ${count}. La memoria central no ha podido guardarlo todo.`);
    notify({ kind: result.ok ? "ok" : "error", text });
  };

  const refetch = async () => {
    await run(() => api.links.refetch(linkId), "Volviendo a descargar…");
    load();
  };

  if (missingPlace || failure || !link) {
    return <ReaderStatus failure={missingPlace ? { status: 404 } : failure}
      retry={() => { setFailure(null); load(); }} />;
  }

  const point = link.reading_point;
  const toggleReadingQueue = async () => {
    const result = await run(() => api.changeReadingQueue(linkId, link.queued_reading ? "remove" : "add"));
    if (result) setLink((reading) => ({ ...reading, queued_reading: result.items.some((item) => item.id === linkId) }));
  };
  const savePoint = async (paragraph) => {
    const result = await run(() => api.links.setReadingPoint(linkId, paragraph), en ? "Reading place saved." : "Punto de lectura guardado.");
    if (!result) return;
    setLink((reading) => ({ ...reading, reading_point: result.point }));
    setMarkingPoint(false);
  };
  const clearPoint = async () => {
    const result = await run(() => api.links.clearReadingPoint(linkId));
    if (result) setLink((reading) => ({ ...reading, reading_point: null }));
  };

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
      const translated = match.lang && document.getElementById(`translation-${match.paragraph_id}`);
      const target = translated || document.getElementById(match.paragraph_id);
      target?.focus({ preventScroll: true });
      target?.scrollIntoView({ block: "center" });
    } else window.location.hash = next;
  };

  const copyAddress = async () => {
    const locator = paragraphId && (translatedArrival ? `translation:${translation.lang}:${paragraphId}` : paragraphId);
    const uri = highlightId ? `hoard://links/highlight/${highlightId}`
      : locator ? `hoard://links/document/article-${linkId}#${locator}` : `hoard://links/link/${linkId}`;
    await run(() => navigator.clipboard.writeText(uri), en ? "Address copied." : "Dirección copiada.");
  };

  return (
    <div className="mx-auto max-w-[900px] px-4 py-6 sm:px-8 sm:py-9" onMouseUp={onMouseUp}>
      <a href={returnTo?.startsWith("#/") ? returnTo : "#/bandeja"} className="btn-link text-[13px]">{en ? "← Back" : "← Volver"}</a>
      <header className="mt-3 mb-5" data-hoard-thing={`hoard://links/link/${linkId}`} data-hoard-type="page" data-hoard-title={title} data-hoard-drag="off">
        <h1 ref={heading} tabIndex={-1} className="text-[24px] font-semibold leading-tight sm:text-[28px] [overflow-wrap:anywhere]">{title}</h1>
        {arrival && <p className="sr-only" role="status">{en ? "Opened from the family: " : "Abierto desde la familia: "}{arrival}</p>}
        <p className="help mt-1 text-[13px]">
          <a href={link.url_original || link.url} target="_blank" rel="noreferrer" className="btn-link">{link.site}</a>
          {link.byline && <> · {link.byline}</>} · {formatDate(link.saved_at)}
          {link.word_count > 0 && <> · {readingTime(link.word_count)}</>} · <span className="chip">{kindLabel(link.kind)}</span>
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button type="button" className="btn btn-sm" onClick={toggleFavorite} disabled={busy}>{link.favorite ? "★ Favorito" : "☆ Marcar favorito"}</button>
          <button type="button" className="btn btn-sm" onClick={toggleArchive} disabled={busy}>{link.archived ? "Desarchivar" : "Archivar"}</button>
          {(link.kind === "video" || link.kind === "audio" || isMediaUrl(link.url)) && <button type="button" className="btn btn-sm" onClick={download} disabled={busy}>⬇ Descargar</button>}
          {link.fetch_status === "failed" && <button type="button" className="btn btn-sm" onClick={refetch} disabled={busy}>Reintentar descarga</button>}
          <button type="button" className="btn btn-sm" onClick={copyAddress}>
            {en ? "Copy address" : "Copiar dirección"}
          </button>
          <button type="button" className="btn btn-sm" onClick={publish} disabled={busy}>
            {en ? "Publish to central memory" : "Publicar en la memoria central"}
          </button>
          {link.content_text && <button type="button" className="btn btn-sm" onClick={sendDocument} disabled={busy}>
            {en ? "File as document" : "Guardar como documento"}
          </button>}
          {link.fetch_status !== "pending" && <button type="button" className="btn btn-sm" onClick={() => {
            const panel = document.getElementById("reader-related");
            panel?.focus({ preventScroll: true });
            panel?.scrollIntoView({ block: "start" });
          }}>
            {en ? "Related" : "Relacionado"}{relatedCount > 0 && ` (${relatedCount})`}
          </button>}
          {(link.content_text || highlights.length > 0) && <button type="button" className="btn btn-sm"
            aria-expanded={passagesOpen} aria-controls="reading-passages" onClick={() => setPassagesOpen(!passagesOpen)}>
            {en ? "Passages" : "Pasajes"}{passages?.length ? ` (${passages.length})` : ""}
          </button>}
          <button type="button" className="btn btn-sm" aria-pressed={link.queued_reading} disabled={busy} onClick={toggleReadingQueue}>
            {link.queued_reading ? (en ? "Remove from reading queue" : "Quitar de la cola") : (en ? "Add to reading queue" : "Añadir a la cola")}
          </button>
          {point?.source && <button type="button" className="btn btn-sm" onClick={() => openPassage(point)}>
            {en ? "Continue reading" : "Continuar leyendo"}
          </button>}
          {link.content_text && <button type="button" className="btn btn-sm" aria-expanded={markingPoint} onClick={() => {
            if (!markingPoint) setLevel(1);
            setMarkingPoint(!markingPoint);
          }}>{en ? "Reading place" : "Punto de lectura"}</button>}
          <button type="button" className="btn btn-sm" aria-expanded={referencesOpen} onClick={() => setReferencesOpen(!referencesOpen)}>
            {en ? "Linked items" : "Fichas vinculadas"}
          </button>
          {link.content_text && <button type="button" className="btn btn-sm" aria-expanded={findOpen} onClick={() => setFindOpen(!findOpen)}>
            {en ? "Find in text" : "Buscar en el texto"}
          </button>}
          {link.content_text && <button type="button" className="btn btn-sm" aria-expanded={changesOpen} aria-controls="reading-changes" onClick={() => { setChangesDiff(false); setChangesOpen(!changesOpen); }}>
            {en ? "Saved copy" : "Copia guardada"}
          </button>}
          <button type="button" className="btn btn-sm" aria-expanded={collectionsOpen} onClick={() => setCollectionsOpen(!collectionsOpen)}>
            {en ? "Add to collection" : "Añadir a colección"}
          </button>
          <div className="ml-auto flex items-center gap-1">
            <span className="help text-[11px]">Tamaño de letra</span>
            {FONT_SIZES.map((size, i) => (
              <button key={size} type="button" className={`btn btn-sm btn-icon ${fontIdx === i ? "btn-active" : ""}`} onClick={() => setFontIdx(i)} aria-label={`Letra ${size}px`}>A{i > 0 ? "+".repeat(i) : ""}</button>
            ))}
          </div>
        </div>
        {documentResult && <FamilyLinks className="help mt-2" role="status" key={documentResult.uri}>
          {documentResult.created
            ? (en ? "Document saved. " : "Documento guardado. ")
            : (en ? "This document was already filed. " : "Este documento ya estaba guardado. ")}
          {documentResult.uri}
        </FamilyLinks>}
      </header>

      {(markingPoint || point?.status === "changed") && <div className="panel mb-5 flex flex-wrap items-center gap-2">
        {markingPoint && <p className="help">{en ? "Choose where to continue in the text." : "Elige en el texto dónde quieres continuar."}</p>}
        {point?.status === "changed" && <p className="help">{en ? "The article changed and the previous paragraph could not be found." : "El artículo ha cambiado y el párrafo marcado ya no se encuentra."}</p>}
        {point && <button type="button" className="btn btn-sm" disabled={busy} onClick={clearPoint}>
          {en ? "Clear reading place" : "Quitar punto de lectura"}
        </button>}
      </div>}

      {page?.waiting && !page.waiting.declined && !changesOpen && <div className="panel mb-5 flex flex-wrap items-center justify-between gap-2" role="status" style={{ background: "var(--warn-bg)", color: "var(--warn-ink)" }}>
        <span>{en ? "The page says something else than your saved copy." : "La página dice otra cosa que tu copia guardada."}</span>
        <button type="button" className="btn btn-sm" onClick={() => { setChangesDiff(true); setChangesOpen(true); }}>{en ? "See what changed" : "Ver qué ha cambiado"}</button>
      </div>}
      {changesOpen && <PageChanges link={link} page={page} reloadPage={loadPage} reloadLink={load} notify={notify} openDiff={changesDiff} />}

      {passagesOpen && <section id="reading-passages" className="panel mb-5" aria-labelledby="reading-passages-title">
        <h2 id="reading-passages-title" className="mb-2 text-base font-semibold">{en ? "Selected passages" : "Pasajes seleccionados"}</h2>
        <ReadingPassages en={en} items={passages} failed={passagesFailed} busy={passageBusy} onRetry={getPassages}
          onOpen={openPassage} onRemove={(id) => changePassages(() => api.links.removePassage(linkId, id))} />
        <ReadingDeliveries linkId={linkId} passages={passages || []} en={en} />
      </section>}

      {collectionsOpen && <CollectionPicker linkId={linkId} en={en} notify={notify} />}
      {findOpen && <FindInReading linkId={linkId} en={en} notify={notify} onOpen={jumpToMatch} />}
      {referencesOpen && <LinkedReadingReferences linkId={linkId} en={en} notify={notify} />}
      {link.family_origins?.length > 0 && <FamilyReadingOrigins items={link.family_origins} en={en} notify={notify} />}

      {link.fetch_status !== "pending" && <ListenPanel key={`listen:${linkId}:${link.fetched_at || ""}`} linkId={linkId} notify={notify} />}

      {link.fetch_status === "pending" && <p className="help mb-4">Descargando y extrayendo el texto…</p>}
      {link.fetch_status === "failed" && (
        <p className="chip chip-danger mb-4 inline-block">No se pudo descargar: {link.fetch_error || "error desconocido"}</p>
      )}

      {link.content_text ? (
        <>
          <ArticleQuestions key={`${linkId}:${link.article_source.version}`} link={link} onReload={load} onCitation={focusParagraph} />
          <div className="fold-bar" role="group" aria-label="Plegar">
            <span className="text-[13px] font-semibold">Plegar</span>
            <input type="range" min={1} max={5} step={1} value={level} onChange={(e) => setLevel(Number(e.target.value))}
              className="fold-range" aria-label="Nivel de detalle" aria-valuetext={FOLD_LEVELS[level - 1].label} />
            <span className="flex flex-wrap gap-1">
              {FOLD_LEVELS.map((l) => <button key={l.level} type="button" title={`${l.hint} (tecla ${l.level})`} aria-pressed={level === l.level}
                className={`btn btn-sm ${level === l.level ? "btn-active" : ""}`} onClick={() => setLevel(l.level)}>{l.level} {l.label}</button>)}
            </span>
            {level >= 3 && <select className="field field-sm w-auto" value={foldLang} onChange={(e) => setFoldLang(e.target.value)} aria-label="Idioma del plegado">
              {LANGUAGES.map(([code, name]) => <option key={code} value={code}>{name}</option>)}
            </select>}
            <span className="help text-[11px]">Teclas 1-5, + y −</span>
          </div>
          {level === 1 && <div className="fold-bar" role="group" aria-label="Traducción">
            <span className="text-[13px] font-semibold">Traducción</span>
            <select className="field field-sm w-auto" value={targetLang} onChange={(e) => setTargetLang(e.target.value)} aria-label="Idioma de la traducción">
              {LANGUAGES.map(([code, name]) => <option key={code} value={code}>{name}</option>)}
            </select>
            {translation.lang ? <button type="button" className="btn btn-sm" onClick={translation.stop}>Quitar traducción</button>
              : <button type="button" className="btn btn-sm" onClick={() => translation.start(targetLang)}>Traducir párrafo a párrafo</button>}
            {translation.lang && translation.lang !== targetLang && <button type="button" className="btn btn-sm" onClick={() => translation.start(targetLang)}>Cambiar idioma</button>}
            {translation.progress && <span className="help text-[12px]" aria-live="polite">
              {translation.items.size}/{translation.progress.total} párrafos{translation.progress.running ? " · traduciendo…" : ""}{translation.progress.error ? " · incompleta" : ""}
            </span>}
          </div>}
          {level === 1 ? <FamilyLinks key={`links:${linkId}:${link.article_source.version || ""}:${link.fetched_at || ""}:${marks.map((m) => m.id).join()}`} className="reader-links"><div ref={textRef} className="reader-text" style={{ fontSize: FONT_SIZES[fontIdx] }}>
            {link.article_source.paragraphs.map((p, i, paragraphs) => <React.Fragment key={p.id}>
              {link.content_text.slice(i ? paragraphs[i - 1].end : 0, p.start)}
              <span id={p.id} tabIndex={-1} className={activeParagraph === p.id ? "reader-paragraph reader-paragraph-active" : "reader-paragraph"}>{slices(p, marks).map((s, n) => (s.mark
                ? <mark key={n} className={activeHighlight === s.mark.id ? "reader-mark-active" : undefined} title={s.mark.note || undefined} onClick={() => showHighlight(s.mark.id)}>{s.text}</mark>
                : <React.Fragment key={n}>{s.text}</React.Fragment>))}</span>
              {passagesOpen && <button type="button" className="btn btn-sm ml-2 select-none" disabled={passageBusy}
                onClick={() => collectPassage({ paragraph_id: p.id })}>
                {en ? "Add paragraph" : "Añadir párrafo"}
              </button>}
              {markingPoint && <button type="button" className="btn btn-sm ml-2 select-none" disabled={busy}
                onClick={() => savePoint(p.id)}>{en ? "Mark here" : "Marcar aquí"}</button>}
              {translation.lang && translation.items.has(p.id) && <span id={`translation-${p.id}`} tabIndex={-1} className="reader-translation" lang={translation.lang} data-translation="1">{translation.items.get(p.id)}</span>}
            </React.Fragment>)}
            {link.content_text.slice(link.article_source.paragraphs.at(-1)?.end || 0)}
          </div></FamilyLinks> : <FoldView link={link} level={level} lang={foldLang} notify={notify} onOpen={openParagraph} onAddNote={addNote} reloadKey={foldReload} />}
        </>
      ) : link.fetch_status === "ok" ? (
        <p className="help">No se pudo extraer texto legible de esta página. Ábrela en el sitio original.</p>
      ) : null}

      <VideoInsight linkId={linkId} kind={link.kind} notify={notify} segment={segment} startAt={startAt} />
      <VideoDigest linkId={linkId} kind={link.kind} notify={notify} />

      <HighlightPopover rect={selection?.rect} onSave={saveHighlight} onClose={() => setSelection(null)} en={en}
        onReadingPoint={selection?.paragraphId ? () => {
          savePoint(selection.paragraphId);
          setSelection(null);
          window.getSelection()?.removeAllRanges();
        } : null}
        onPassage={selection?.paragraphId ? () => {
          collectPassage({ paragraph_id: selection.paragraphId, excerpt: selection.text });
          setSelection(null);
          window.getSelection()?.removeAllRanges();
        } : null} />

      <section className="mt-10 border-t pt-6" style={{ borderColor: "var(--line)" }}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-[16px] font-semibold">Subrayados</h2>
          {highlights.some((h) => !h.card_sent_at) && (
            <button type="button" className="btn btn-sm" onClick={() => sendToHypatia(null)} disabled={busy}>Enviar todos a Hypatia</button>
          )}
        </div>
        {highlights.length === 0 ? (
          <p className="help mt-2">Selecciona texto arriba y pulsa «Subrayar» para guardarlo.</p>
        ) : (
          <FamilyLinks as="ul" key={`hl:${highlights.map((h) => `${h.id}\u0001${h.text}`).join("\u0002")}`} className="mt-3 space-y-3">
            {highlights.map((h) => (
              <li data-hoard-thing={`hoard://links/highlight/${h.id}`} data-hoard-type="quote" data-hoard-title={(h.text || "").slice(0, 80)} key={h.id} id={`highlight-${h.id}`} tabIndex={-1} className={activeHighlight === h.id ? "panel-white reader-highlight-active" : "panel-white"}
                aria-current={activeHighlight === h.id ? "true" : undefined}>
                <p className="text-[14px]"><mark>{h.text}</mark></p>
                <input
                  className="field field-sm mt-2"
                  placeholder="Añadir nota…"
                  defaultValue={h.note}
                  onBlur={(e) => { if (e.target.value !== h.note) saveNoteFor(h.id, e.target.value); }}
                />
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                  <span className="help text-[11px]">{formatDate(h.created_at)}{h.card_sent_at && <> · <span className="chip" title={`Enviada a Hypatia (mazo ${h.card_deck || "Lecturas"})`}>En Hypatia ✓</span></>}</span>
                  <span className="flex flex-wrap items-center gap-3">
                    <button type="button" className="btn-link text-[12px]" onClick={() => sendToHypatia(h)} disabled={busy}>{h.card_sent_at ? "Enviar de nuevo" : "Enviar a Hypatia"}</button>
                    {passagesOpen && <button type="button" className="btn-link text-[12px]" disabled={passageBusy}
                      onClick={() => collectPassage({ highlight_id: h.id })}>{en ? "Add passage" : "Añadir pasaje"}</button>}
                    <button type="button" className="btn-link text-[12px]" onClick={() => setPendingDelete(h)}>Borrar</button>
                  </span>
                </div>
              </li>
            ))}
          </FamilyLinks>
        )}
      </section>

      <section className="mt-8 border-t pt-6" style={{ borderColor: "var(--line)" }}>
        <h2 className="text-[16px] font-semibold">Etiquetas</h2>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          {link.tags.map((t) => (
            <span key={t} className="chip chip-accent">{t} <button type="button" className="ml-1" aria-label={`Quitar etiqueta ${t}`} onClick={() => removeTag(t)}>✕</button></span>
          ))}
          <form onSubmit={addTag} className="inline-flex gap-1">
            <input className="field field-sm w-[140px]" placeholder="nueva etiqueta" value={tagInput} onChange={(e) => setTagInput(e.target.value)} />
            <button type="submit" className="btn btn-sm">Añadir</button>
          </form>
        </div>
      </section>

      <section className="mt-8 border-t pt-6 pb-10" style={{ borderColor: "var(--line)" }}>
        <h2 className="text-[16px] font-semibold">Notas</h2>
        <textarea className="field mt-2" rows={4} value={notes} onChange={(e) => setNotes(e.target.value)} onBlur={saveNotes} placeholder="Tus notas sobre este artículo…" />
        {hasFamilyUri(notes) && (
          <FamilyLinks key={`notes:${notes}`} className="panel-white mt-2 text-[14px]" data-testid="notes-links" aria-label="Notas con enlaces">
            <p style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{notes}</p>
          </FamilyLinks>
        )}
      </section>

      {link.fetch_status !== "pending" && <FamilyRelated key={linkId} linkId={linkId} title={title} onCount={setRelatedCount} notify={notify} />}

      <ConfirmDialog
        open={!!pendingDelete}
        title="Borrar subrayado"
        text="Se borrará este subrayado y su nota."
        onConfirm={() => removeHighlight(pendingDelete.id)}
        onCancel={() => setPendingDelete(null)}
      />
    </div>
  );
}
