import React, { useState } from "react";
import { L } from "../lang.js";
import { readingTime } from "../format.js";
import { asThing, glance } from "../gestures.js";
import { Ic } from "./icons.jsx";
import { Menu } from "./ui.jsx";

const TYPE = { video: "video", audio: "audio", pdf: "document", document: "document", image: "image" };
export const typeOf = (kind) => TYPE[kind] || "page";
const KIND = { video: ["Vídeo", "Video"], audio: ["Audio", "Audio"], pdf: ["PDF", "PDF"], document: ["Documento", "Document"], image: ["Imagen", "Image"] };

const options = ({ link, onToggleRead, onToggleArchive, onToggleFavorite, onQueue, onOpen }) => [
  { label: L("Abrir", "Open"), icon: "page", onSelect: () => onOpen(link) },
  { label: L("Vistazo", "Glance"), icon: "vigia", key: L("Espacio", "Space"), onSelect: () => glance(`hoard://links/link/${link.id}`, link.title) },
  { label: L("Abrir el original", "Open the original"), icon: "link", onSelect: () => window.open(link.url_original || link.url, "_blank", "noreferrer") },
  { label: L("Copiar dirección", "Copy address"), icon: "copiar", onSelect: () => navigator.clipboard.writeText(`hoard://links/link/${link.id}`) },
  null,
  { label: link.read_at ? L("Marcar sin leer", "Mark as unread") : L("Marcar leído", "Mark as read"), icon: "compromisos", key: "R", onSelect: () => onToggleRead(link) },
  { label: link.favorite ? L("Quitar de favoritos", "Remove from favourites") : L("Favorito", "Favourite"), icon: "estrella", onSelect: () => onToggleFavorite(link) },
  { label: L("A la cola de lectura", "Add to the reading queue"), icon: "todo", onSelect: () => onQueue(link) },
  { label: link.archived ? L("Desarchivar", "Unarchive") : L("Archivar", "Archive"), icon: "archivo", key: "E", onSelect: () => onToggleArchive(link) },
];

/** What makes a sheet or a row a thing: its address for the family, its selection and its keys. */
function shell({ link, selected, onOpen, onSelect, onCheck, checked }) {
  const title = link.title || link.url;
  return { ...asThing("link", link.id, title, typeOf(link.kind)), "data-link-id": link.id, "data-link-title": title, "data-selected": selected ? "true" : undefined, "aria-current": selected ? "true" : undefined, tabIndex: 0,
    onFocus: () => onSelect?.(link.id), onClick: (e) => { if (e.target.closest("button,input,a,[role=menu],.menu-v")) return; onSelect?.(link.id); if (onCheck) onCheck(link.id, !checked); else onOpen(link); },
    onKeyDown: (e) => { if (e.key === "Enter" && e.target === e.currentTarget) { e.stopPropagation(); onOpen(link); } } };
}

const state = (link) => (link.fetch_status === "pending" ? <span className="h-carga">{L("Leyendo la página", "Reading the page")}</span> : link.fetch_status === "failed" ? <span className="mal">{L("No se ha podido leer", "Could not be read")}</span> : null);
const facts = (link) => [link.site, KIND[link.kind] && L(...KIND[link.kind]), readingTime(link.word_count)].filter(Boolean).join(", ");

/** What the page looks like on the shelf: its first lines on a sheet as long as its text, or a frame of the video. */
function Cara({ link }) {
  const [broken, setBroken] = useState(false);
  if (link.kind === "video" || link.kind === "audio") return (
    <div className="hoja plano">
      <Ic n={link.kind} />
      {link.kind === "video" && !broken && <img src={`/api/links/${link.id}/frames/0`} alt="" loading="lazy" onError={() => setBroken(true)} />}
    </div>
  );
  const text = (link.content_text || link.excerpt || link.description || "").slice(0, 460);
  const size = link.word_count > 900 ? "larga" : link.word_count > 160 ? "media" : "breve";
  return <div className={`hoja ${size} ${text ? "" : "vacia"}`}>{text ? <p>{text}</p> : <span>{link.site}</span>}</div>;
}

function Gestos(props) {
  const { link, onToggleFavorite, onToggleArchive } = props;
  const archive = link.archived ? L("Desarchivar", "Unarchive") : L("Archivar", "Archive");
  return (
    <span className="gestos">
      <button type="button" className={`h-btn h-btn-0 h-btn-s h-btn-i ${link.favorite ? "fijo aqui" : ""}`} aria-pressed={link.favorite} onClick={() => onToggleFavorite(link)} title={L("Favorito", "Favourite")} aria-label={L("Favorito", "Favourite")}><Ic n="estrella" lleno={link.favorite} /></button>
      <button type="button" className="h-btn h-btn-0 h-btn-s h-btn-i" onClick={() => onToggleArchive(link)} title={archive} aria-label={archive}><Ic n={link.archived ? "volver" : "archivo"} /></button>
      <Menu className="h-btn h-btn-0 h-btn-s h-btn-i" label={L("Opciones", "Options")} items={options(props)} />
    </span>
  );
}

export function Hoja(props) {
  const { link, onCheck, checked } = props;
  return (
    <li className={`link-row pieza ${link.read_at ? "leida" : ""}`} {...shell(props)}>
      <div className="pieza-v">
        <Cara link={link} />
        {onCheck && <input className="h-cas" type="checkbox" checked={checked} onChange={(e) => onCheck(link.id, e.target.checked)} aria-label={link.title || link.url} />}
      </div>
      <div className="pieza-n">
        <span className="titulo">{link.title || link.url}</span>
        <span className="datos corta" title={facts(link)}>{state(link) || facts(link)}</span>
        <Gestos {...props} />
      </div>
    </li>
  );
}

export function Fila(props) {
  const { link, onCheck, checked } = props;
  return (
    <li className={`link-row renglon ${link.read_at ? "leida" : ""}`} {...shell(props)}>
      {onCheck && <input className="h-cas" type="checkbox" checked={checked} onChange={(e) => onCheck(link.id, e.target.checked)} aria-label={link.title || link.url} />}
      <Ic n={typeOf(link.kind)} />
      <div className="crece">
        <div className="fila"><span className="titulo corta">{link.title || link.url}</span><span className="t3 f1 sitio-n">{link.site}</span></div>
        {link.excerpt && <p className="t3 corta">{link.excerpt}</p>}
      </div>
      <span className="t3 f1 corta etiquetas" title={link.tags.join(", ")}>{link.tags.join(", ")}</span>
      <span className="t3 f1 num minutos">{state(link) || readingTime(link.word_count)}</span>
      <Gestos {...props} />
    </li>
  );
}

/** A saved page in a short list: its name, and why it is there. */
export function Breve({ href, title, detail, children, ...rest }) {
  return <li className="h-linea" {...rest}><Ic n="page" /><a className="crece" href={href} title={title}><span className="corta block medio">{title}</span>{detail && <span className="corta block t3 f1">{detail}</span>}</a>{children}</li>;
}
