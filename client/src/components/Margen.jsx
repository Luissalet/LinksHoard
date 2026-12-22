import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { L } from "../lang.js";
import { formatDate } from "../format.js";
import { asThing } from "../gestures.js";
import FamilyLinks, { hasFamilyUri } from "./FamilyLinks.jsx";
import { Ic } from "./icons.jsx";
import { Menu } from "./ui.jsx";

const GAP = 10;

/** The margin of the page: its tags and notes on top, and each highlight's card beside the words it marks. */
export default function Margen({ body, aligned, layoutKey, link, highlights, active, onActive, noteFor, busy, notes, onNotes, onSaveNotes, onTags, onNote, onDelete, onCards, onPassage, extra }) {
  const list = useRef(null);
  const [tag, setTag] = useState("");
  useLayoutEffect(() => {
    const box = list.current, page = box?.closest(".pliego");   // the parent's ref is not set yet the first time
    if (!box || !page) return undefined;
    const place = () => {
      const cards = [...box.querySelectorAll("[data-card]")];
      const beside = aligned && getComputedStyle(page).display === "grid" && getComputedStyle(page).gridTemplateColumns.split(" ").length > 1;
      box.dataset.junto = beside ? "1" : "";
      if (!beside) { for (const card of cards) card.style.top = ""; box.style.minHeight = ""; return; }
      const start = box.getBoundingClientRect().top;
      const wanted = cards.map((card) => { const mark = page.querySelector(`mark[data-h="${CSS.escape(card.dataset.card)}"]`); return { card, at: mark ? mark.getBoundingClientRect().top - start - 6 : Infinity }; }).sort((a, b) => a.at - b.at);
      let floor = 0;
      for (const { card, at } of wanted) { const top = Math.max(floor, at === Infinity ? floor : at); card.style.top = `${top}px`; floor = top + card.offsetHeight + GAP; }
      box.style.minHeight = `${floor}px`;
    };
    place();
    const watch = new ResizeObserver(place);
    watch.observe(page); for (const card of box.querySelectorAll("[data-card]")) watch.observe(card);
    return () => watch.disconnect();
  }, [body, aligned, layoutKey, highlights]);
  useEffect(() => { if (noteFor) document.querySelector(`#highlight-${CSS.escape(noteFor)} textarea`)?.focus(); }, [noteFor, highlights]);
  const pending = highlights.some((h) => !h.card_sent_at);

  return (
    <aside className="margen" aria-label={L("Notas y subrayados", "Notes and highlights")}>
      <div className="margen-a">
        <div className="fila-w tags" data-proposal-path="tags">
          {link.tags.map((t) => <span key={t} className="tag par" data-proposal-path={`tags/${encodeURIComponent(t)}`}><a href={`#/todo?tag=${encodeURIComponent(t)}`}>{t}</a><button type="button" className="quita" aria-label={L(`Quitar etiqueta ${t}`, `Remove tag ${t}`)} disabled={busy} onClick={() => onTags({ tags_remove: [t] })}><Ic n="cerrar" /></button></span>)}
          <form onSubmit={async (e) => { e.preventDefault(); if (tag.trim() && await onTags({ tags_add: [tag.trim()] })) setTag(""); }}><input className="h-campo suave" placeholder={L("Añadir etiqueta", "Add tag")} aria-label={L("Añadir etiqueta", "Add tag")} value={tag} onChange={(e) => setTag(e.target.value)} /></form>
        </div>
        <textarea className="h-campo suave notas" data-proposal-path="notes" rows={2} value={notes} onChange={(e) => onNotes(e.target.value)} onBlur={onSaveNotes} placeholder={L("Notas sobre esta página", "Notes about this page")} aria-label={L("Notas", "Notes")} />
        {extra}
      </div>
      {highlights.length > 0 && <h2 className="margen-t">{L("Subrayados", "Highlights")}<span className="crece" />{pending && <button type="button" className="enl f1" onClick={() => onCards(null)} disabled={busy}>{L("Todos a Hypatia", "All to Hypatia")}</button>}</h2>}
      <ul ref={list} className="margen-n">
        {highlights.map((h) => (
          <li key={h.id} id={`highlight-${h.id}`} data-card={h.id} data-color={h.color || undefined} tabIndex={-1} className={`nota par ${active === h.id ? "ahora" : ""}`} aria-current={active === h.id ? "true" : undefined} data-proposal-path={`highlights/${h.id}`} {...asThing("highlight", h.id, h.text.slice(0, 80), "quote")}
            onClick={(e) => { onActive(h.id); if (e.target.closest("button,textarea")) return; body.current?.querySelector(`mark[data-h="${CSS.escape(h.id)}"]`)?.scrollIntoView({ block: "center", behavior: "smooth" }); }}>
            {hasFamilyUri(h.text) ? <FamilyLinks as="blockquote" key={`hl:${h.text}`}>{h.text}</FamilyLinks> : <blockquote>{h.text}</blockquote>}
            <textarea key={`${h.id}:${h.note}`} className="h-campo suave notas" rows={1} placeholder={L("Añadir nota", "Add a note")} aria-label={L("Nota del subrayado", "Highlight note")} defaultValue={h.note}
              onBlur={(e) => { if (e.target.value !== h.note) onNote(h.id, e.target.value); }} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); e.currentTarget.blur(); } }} />
            <div className="fila nota-p"><span className="t3 f0 crece">{formatDate(h.created_at)}{h.card_sent_at ? L(", en Hypatia", ", in Hypatia") : ""}</span>
              {onPassage && <button type="button" className="h-btn h-btn-0 h-btn-s" disabled={busy} onClick={() => onPassage(h)}>{L("A pasajes", "To passages")}</button>}
              <Menu className="h-btn h-btn-0 h-btn-s h-btn-i quita" label={L("Opciones", "Options")} items={[
                { label: h.card_sent_at ? L("Enviar otra vez a Hypatia", "Send to Hypatia again") : L("Enviar a Hypatia", "Send to Hypatia"), icon: "enviar", onSelect: () => onCards(h) },
                { label: L("Copiar la cita", "Copy the quote"), icon: "copiar", onSelect: () => navigator.clipboard.writeText(h.text) },
                { label: L("Copiar dirección", "Copy address"), icon: "link", onSelect: () => navigator.clipboard.writeText(`hoard://links/highlight/${h.id}`) },
                null, { label: L("Borrar", "Delete"), danger: true, onSelect: () => onDelete(h) }]} /></div>
          </li>
        ))}
      </ul>
    </aside>
  );
}
