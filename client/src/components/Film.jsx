import React, { useRef, useState } from "react";
import { L } from "../lang.js";
import { formatDuration } from "../format.js";

/**
 * A video seen whole: its pictures one after another, each as wide as the time it lasts, and its chapters under them.
 * strip: [{ at, url }]; chapters: [{ at, to, title }]. A press goes to that moment.
 */
export default function Film({ strip, seconds, chapters = [], at = null, onSeek, label, height = 74 }) {
  const box = useRef(null);
  const [over, setOver] = useState(null);
  if (!strip.length || !seconds) return null;
  const edges = strip.map((f, i) => (i ? (strip[i - 1].at + f.at) / 2 : 0)).concat(seconds);
  const pct = (s) => Math.max(0, Math.min(100, (s / seconds) * 100));
  const when = (e) => { const b = box.current.getBoundingClientRect(); return Math.max(0, Math.min(0.999, (e.clientX - b.left) / b.width)) * seconds; };
  const chapter = (s) => chapters.find((c) => s >= c.at && s < c.to)?.title || "";
  const key = (e) => { const step = { ArrowLeft: -5, ArrowRight: 5 }[e.key]; if (step) { e.preventDefault(); onSeek(Math.max(0, Math.min(seconds, (at || 0) + step))); } else if (e.key === "Enter") { e.preventDefault(); onSeek(at || 0); } };
  const names = chapters.length > 1 && chapters.length <= 9;
  return (
    <div className="pelicula">
      <div ref={box} className="cinta" style={{ height }} role="slider" tabIndex={0} aria-label={label || L("Ir a un momento del vídeo", "Go to a moment of the video")} aria-valuemin={0} aria-valuemax={Math.round(seconds)} aria-valuenow={Math.round(at || 0)} aria-valuetext={[formatDuration(at || 0) || "0:00", chapter(at || 0)].filter(Boolean).join(", ")}
        onPointerMove={(e) => setOver(when(e))} onPointerLeave={() => setOver(null)} onClick={(e) => { e.stopPropagation(); onSeek(when(e)); }} onKeyDown={key}>
        {strip.map((f, i) => <img key={f.url} src={f.url} alt="" loading="lazy" draggable={false} style={{ flex: `${Math.max(0.5, edges[i + 1] - edges[i])} 1 0` }} />)}
        {chapters.slice(1).map((c) => <i key={c.at} className="corte" style={{ left: `${pct(c.at)}%` }} />)}
        {at !== null && at > 0 && <i className="aguja" style={{ left: `${pct(at)}%` }} />}
        {over !== null && <><i className="aguja fina" style={{ left: `${pct(over)}%` }} /><span className="hora num" style={{ left: `${Math.min(94, Math.max(6, pct(over)))}%` }}>{formatDuration(over) || "0:00"}{chapter(over) && ` ${chapter(over)}`}</span></>}
      </div>
      {names && <ol className="capis" aria-hidden="true">{chapters.map((c) => <li key={c.at} className={at !== null && at >= c.at && at < c.to && at > 0 ? "ahora" : ""} style={{ flex: `${Math.max(1, c.to - c.at)} 1 0` }} title={c.title}><span className="corta block" onClick={(e) => { e.stopPropagation(); onSeek(c.at); }}>{c.title}</span></li>)}</ol>}
    </div>
  );
}
