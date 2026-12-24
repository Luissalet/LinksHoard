import React, { useState } from "react";
import { formatDate, kindLabel, readingTime, siteColor, siteInitial } from "../format.js";

export function SiteChip({ site }) {
  return <span className="site-chip" style={{ background: siteColor(site) }} title={site}>{siteInitial(site)}</span>;
}

export function FetchBadge({ status }) {
  if (status === "pending") return <span className="chip chip-warn">Descargando…</span>;
  if (status === "failed") return <span className="chip chip-danger">Fallo al descargar</span>;
  return null;
}

/** The same link as a card of the board: a frame of the video or the first lines of the text. */
export function LinkCard({ link, selected, onOpen, onToggleArchive, onToggleFavorite, onSelect, checked, onCheck }) {
  const [broken, setBroken] = useState(false);
  const text = (link.excerpt || link.description || "").slice(0, 320);
  return (
    <li data-hoard-thing={`hoard://links/link/${link.id}`} data-hoard-type="page" data-hoard-title={link.title || link.url} data-link-id={link.id} data-selected={selected ? "true" : undefined}
      className={`link-card ${selected ? "link-card-on" : ""}`} onMouseEnter={() => onSelect?.(link.id)}>
      <button type="button" className="link-card-face" onClick={() => onOpen(link)} aria-label={link.title || link.url} style={{ opacity: link.read_at ? 0.65 : 1 }}>
        {link.kind === "video" && !broken ? <img src={`/api/links/${link.id}/frames/0`} alt="" loading="lazy" onError={() => setBroken(true)} />
          : text ? <span className="link-card-text">{text}</span> : <SiteChip site={link.site} />}
      </button>
      <div className="flex items-start gap-2">
        {onCheck && <input className="mt-1 shrink-0" type="checkbox" checked={checked} onChange={(event) => onCheck(link.id, event.target.checked)} aria-label={link.title || link.url} />}
        <div className="min-w-0 flex-1 cursor-pointer" onClick={() => onOpen(link)}>
          <span className="line-clamp-2 font-semibold text-[13.5px] [overflow-wrap:anywhere]" style={{ opacity: link.read_at ? 0.65 : 1 }}>{link.title || link.url}</span>
          <div className="help mt-0.5 truncate text-[12px]">{[link.site, formatDate(link.saved_at), readingTime(link.word_count)].filter(Boolean).join(" · ")}</div>
        </div>
      </div>
      <div className="mt-auto flex items-center gap-1.5">
        <span className="chip">{kindLabel(link.kind)}</span>
        <FetchBadge status={link.fetch_status} />
        <span className="flex-1" />
        <button type="button" className="btn btn-sm btn-icon" title={link.favorite ? "Quitar favorito" : "Marcar favorito"} onClick={() => onToggleFavorite(link)}>{link.favorite ? "★" : "☆"}</button>
        <button type="button" className="btn btn-sm btn-icon" title={link.archived ? "Desarchivar" : "Archivar"} onClick={() => onToggleArchive(link)}>{link.archived ? "↩" : "🗄"}</button>
      </div>
    </li>
  );
}

export default function LinkRow({ link, selected, onOpen, onToggleRead, onToggleArchive, onToggleFavorite, onSelect, checked, onCheck, previewLabel, onTogglePreview, children }) {
  return (
    <li data-hoard-thing={`hoard://links/link/${link.id}`} data-hoard-type="page" data-hoard-title={link.title || link.url} className={`link-row ${selected ? "bg-[var(--soft)]" : ""} ${children ? "flex-wrap" : ""}`} data-link-id={link.id} data-link-title={link.title || link.url} data-selected={selected ? "true" : undefined}>
      {onCheck && <input className="mt-2 shrink-0" type="checkbox" checked={checked} onChange={(event) => onCheck(link.id, event.target.checked)} aria-label={link.title || link.url} />}
      <button type="button" className="mt-1 shrink-0" aria-label={link.read_at ? "Marcar sin leer" : "Marcar leído"} onClick={() => onToggleRead(link)}>
        <SiteChip site={link.site} />
      </button>
      <div className="min-w-0 flex-1" onMouseEnter={() => onSelect?.(link.id)}>
        <div className="cursor-pointer" onClick={() => onOpen(link)}>
          <div className="flex items-center gap-2">
            <span className="truncate font-semibold text-[14px]" style={{ opacity: link.read_at ? 0.65 : 1 }}>{link.title || link.url}</span>
            {link.favorite && <span aria-label="Favorito" title="Favorito">★</span>}
          </div>
          <div className="help mt-0.5 truncate text-[12px]">{link.site} · {formatDate(link.saved_at)}</div>
          {link.excerpt && <p className="help mt-1 line-clamp-2 text-[12.5px]" style={{ color: "var(--muted)" }}>{link.excerpt}</p>}
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
            <span className="chip">{kindLabel(link.kind)}</span>
            <FetchBadge status={link.fetch_status} />
            {link.tags.map((t) => <span key={t} className="chip chip-accent">{t}</span>)}
          </div>
        </div>
        <button type="button" className="btn btn-sm mt-1.5" aria-expanded={Boolean(children)}
          aria-controls={children ? `link-preview-${link.id}` : undefined} onClick={onTogglePreview}>{previewLabel}</button>
      </div>
      <div className="flex shrink-0 flex-col items-end gap-1.5">
        <button type="button" className="btn btn-sm btn-icon" title={link.favorite ? "Quitar favorito" : "Marcar favorito"} onClick={() => onToggleFavorite(link)}>{link.favorite ? "★" : "☆"}</button>
        <button type="button" className="btn btn-sm btn-icon" title={link.archived ? "Desarchivar" : "Archivar"} onClick={() => onToggleArchive(link)}>{link.archived ? "↩" : "🗄"}</button>
      </div>
      {children}
    </li>
  );
}
