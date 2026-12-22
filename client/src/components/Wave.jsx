import React, { useEffect, useMemo, useRef, useState } from "react";
import { L } from "../lang.js";
import { formatDuration } from "../format.js";

const kept = new Map();
/** The outline of a sound ({ seconds, peaks }), asked for once; null while it comes, false when the file has no sound. */
export function useWave(src) {
  const [wave, setWave] = useState(() => kept.get(src) || null);
  useEffect(() => {
    if (!src) { setWave(null); return undefined; }
    if (kept.has(src)) { setWave(kept.get(src)); return undefined; }
    let here = true;
    setWave(null);
    fetch(src).then((r) => (r.ok ? r.json() : false)).catch(() => false).then((w) => { if (w) kept.set(src, w); if (here) setWave(w); });
    return () => { here = false; };
  }, [src]);
  return wave;
}

const PITCH = 3;
const bars = (peaks, width, height) => {
  const n = Math.max(1, Math.floor(width / PITCH)); let d = "";
  for (let i = 0; i < n; i++) {
    const a = Math.floor((i * peaks.length) / n), b = Math.max(a + 1, Math.floor(((i + 1) * peaks.length) / n));
    let top = 0; for (let k = a; k < b; k++) top = Math.max(top, peaks[k] || 0);
    const h = Math.max(1, (top / 100) * (height - 2));
    d += `M${i * PITCH + 1} ${((height - h) / 2).toFixed(1)}v${h.toFixed(1)}`;
  }
  return d;
};

/**
 * The wave of a sound. What has been heard is lit; a press goes there and, with `onSelect`, a drag picks a stretch ([from, to] in seconds).
 * bands: [{ at, to }] stretches to point out; marks: [seconds] single moments.
 */
export default function Wave({ src, seconds = 0, at = 0, height = 28, onSeek, onSelect, picked = null, bands = [], marks = [], label }) {
  const box = useRef(null), drag = useRef(null);
  const [seen, setSeen] = useState(() => kept.has(src));      // a long list only asks for the waves that come into view
  const wave = useWave(seen ? src : "");
  const [width, setWidth] = useState(0);
  const [over, setOver] = useState(null);
  useEffect(() => {
    const o = new ResizeObserver(([e]) => setWidth(Math.round(e.contentRect.width)));
    o.observe(box.current);
    const eye = new IntersectionObserver((all) => { if (all.some((e) => e.isIntersecting)) { setSeen(true); eye.disconnect(); } }, { rootMargin: "200px" });
    eye.observe(box.current);
    return () => { o.disconnect(); eye.disconnect(); };
  }, []);
  const total = seconds || wave?.seconds || 0;
  const path = useMemo(() => (wave?.peaks && width ? bars(wave.peaks, width, height) : width ? `M0 ${height / 2}h${width}` : ""), [wave, width, height]);
  const pct = (s) => (total ? Math.max(0, Math.min(100, (s / total) * 100)) : 0);
  const when = (e) => { const b = box.current.getBoundingClientRect(); return Math.max(0, Math.min(1, (e.clientX - b.left) / b.width)) * total; };
  const live = Boolean((onSeek || onSelect) && total);
  const down = (e) => { if (!live || e.button) return; e.stopPropagation(); drag.current = { x: e.clientX, from: when(e) }; e.currentTarget.setPointerCapture(e.pointerId); };
  const move = (e) => {
    if (!live) return;
    setOver(when(e));
    if (drag.current && onSelect && Math.abs(e.clientX - drag.current.x) > 4) { const now = when(e); onSelect([Math.min(now, drag.current.from), Math.max(now, drag.current.from)]); drag.current.moved = true; }
  };
  const up = (e) => { if (drag.current && !drag.current.moved) onSeek?.(when(e)); drag.current = null; };
  const key = (e) => { const step = { ArrowLeft: -5, ArrowRight: 5 }[e.key]; if (step && onSeek) { e.preventDefault(); e.stopPropagation(); onSeek(Math.max(0, Math.min(total, at + step))); } };
  return (
    <div ref={box} className={`onda ${live ? "viva" : ""}`} style={{ height }} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={() => { drag.current = null; }} onPointerLeave={() => setOver(null)} onKeyDown={key}
      {...(live ? { role: "slider", tabIndex: 0, "aria-label": label || L("Posición", "Position"), "aria-valuemin": 0, "aria-valuemax": Math.round(total), "aria-valuenow": Math.round(at), "aria-valuetext": formatDuration(at) || "0:00" } : { "aria-hidden": true })}>
      {bands.map((b, i) => <i key={i} className="tramo" style={{ left: `${pct(b.at)}%`, width: `${pct(b.to) - pct(b.at)}%` }} />)}
      {picked && <i className="tramo elegido" style={{ left: `${pct(picked[0])}%`, width: `${pct(picked[1]) - pct(picked[0])}%` }} />}
      <svg width={width || "100%"} height={height} aria-hidden="true"><path d={path} /></svg>
      {at > 0 && total > 0 && <svg className="oido" width={width || "100%"} height={height} aria-hidden="true" style={{ clipPath: `inset(0 ${100 - pct(at)}% 0 0)` }}><path d={path} /></svg>}
      {marks.map((s) => <i key={s} className="golpe" style={{ left: `${pct(s)}%` }} />)}
      {over !== null && live && <span className="hora num" style={{ left: `${pct(over)}%` }}>{formatDuration(over) || "0:00"}</span>}
    </div>
  );
}
