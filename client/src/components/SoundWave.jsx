import React, { useEffect, useMemo, useRef, useState } from "react";
import { formatDuration } from "../format.js";

const PITCH = 3;
const clock = (s) => formatDuration(s) || "0:00";
const round = (s) => Math.round(s * 10) / 10;

const bars = (peaks, width, height) => {
  const n = Math.max(1, Math.floor(width / PITCH));
  let d = "";
  for (let i = 0; i < n; i++) {
    const a = Math.floor((i * peaks.length) / n), b = Math.max(a + 1, Math.floor(((i + 1) * peaks.length) / n));
    let top = 0;
    for (let k = a; k < b; k++) top = Math.max(top, peaks[k] || 0);
    const h = Math.max(1, (top / 100) * (height - 6));
    d += `M${i * PITCH + 1} ${((height - h) / 2).toFixed(1)}v${h.toFixed(1)}`;
  }
  return d;
};

/**
 * The wave of a sound, from GET src → { seconds, peaks }. A press goes there, a drag picks a stretch.
 * Keys, only while it has the focus: arrows move (5 s, 1 s with Alt), Shift+arrows pick a stretch, Home and End, Escape drops
 * the stretch, Space plays or pauses. bands: [{ at, to }] stretches to point out; marks: [seconds] single moments.
 */
export default function SoundWave({ src, at = 0, picked = null, bands = [], marks = [], onSeek, onPick, onToggle, height = 64 }) {
  const box = useRef(null);
  const drag = useRef(null);
  const anchor = useRef(null);
  const [wave, setWave] = useState(null);      // null while it comes, false when there is no sound to draw
  const [why, setWhy] = useState("");
  const [width, setWidth] = useState(0);
  const [over, setOver] = useState(null);

  useEffect(() => {
    let here = true;
    setWave(null);
    setWhy("");
    if (!src) return undefined;
    fetch(src)
      .then(async (r) => ({ ok: r.ok, body: await r.json() }))
      .then(({ ok, body }) => { if (!here) return; setWave(ok ? body : false); if (!ok) setWhy(body?.error || ""); })
      .catch(() => { if (here) setWave(false); });
    return () => { here = false; };
  }, [src]);

  useEffect(() => {
    if (!box.current) return undefined;
    const o = new ResizeObserver(([e]) => setWidth(Math.round(e.contentRect.width)));
    o.observe(box.current);
    return () => o.disconnect();
  }, [wave === false]);

  const total = wave?.seconds || 0;
  const path = useMemo(() => (wave?.peaks && width ? bars(wave.peaks, width, height) : ""), [wave, width, height]);
  if (!src) return null;
  if (wave === false) return why ? <p className="help mt-2 text-[12px]">{why}</p> : null;

  const pct = (s) => (total ? Math.max(0, Math.min(100, (s / total) * 100)) : 0);
  const clamp = (s) => Math.max(0, Math.min(total, s));
  const when = (e) => { const r = box.current.getBoundingClientRect(); return clamp(((e.clientX - r.left) / r.width) * total); };
  const pick = (a, b) => onPick?.(Math.abs(b - a) >= 0.1 ? [round(Math.min(a, b)), round(Math.max(a, b))] : null);

  const down = (e) => {
    if (!total || e.button) return;
    drag.current = { x: e.clientX, from: when(e), moved: false };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const move = (e) => {
    if (!total) return;
    setOver(when(e));
    const d = drag.current;
    if (d && onPick && (d.moved || Math.abs(e.clientX - d.x) > 6)) { d.moved = true; pick(d.from, when(e)); }
  };
  const up = (e) => {
    const d = drag.current;
    drag.current = null;
    if (e.pointerType === "touch") setOver(null);
    if (d && !d.moved) { anchor.current = null; onSeek?.(d.from); }
  };
  const key = (e) => {
    if (e.ctrlKey || e.metaKey) return;
    const step = e.altKey ? 1 : 5;
    const to = { ArrowLeft: at - step, ArrowRight: at + step, ArrowDown: at - step, ArrowUp: at + step, Home: 0, End: total }[e.key];
    if (to !== undefined) {
      e.preventDefault();
      const next = clamp(to);
      if (e.shiftKey && onPick) {
        if (anchor.current === null) anchor.current = at;
        pick(anchor.current, next);
      } else anchor.current = null;
      onSeek?.(next);
    } else if (e.key === "Escape" && picked) { e.preventDefault(); anchor.current = null; onPick?.(null); }
    else if (e.key === " " && onToggle) { e.preventDefault(); onToggle(); }
  };

  const stretch = (a, b) => ({ left: `${pct(a)}%`, width: `${pct(b) - pct(a)}%` });
  return (
    <div ref={box} className="sound-wave" style={{ height }} data-testid="sound-wave" role="slider" tabIndex={0}
      aria-label="Onda del sonido: pulsa para saltar, arrastra para elegir un tramo"
      aria-valuemin={0} aria-valuemax={Math.round(total)} aria-valuenow={Math.round(at)}
      aria-valuetext={picked ? `${clock(at)}, tramo de ${clock(picked[0])} a ${clock(picked[1])}` : clock(at)}
      onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={() => { drag.current = null; setOver(null); }}
      onPointerLeave={() => setOver(null)} onKeyDown={key}>
      {bands.map((b, i) => <i key={i} className="sound-wave-band" style={stretch(b.at, b.to)} />)}
      {picked && <i className="sound-wave-picked" style={stretch(picked[0], picked[1])} />}
      {wave === null ? <span className="help sound-wave-wait">Dibujando la onda…</span> : <>
        <svg width="100%" height={height} aria-hidden="true"><path d={path} /></svg>
        {at > 0 && <svg className="sound-wave-heard" width="100%" height={height} aria-hidden="true" style={{ clipPath: `inset(0 ${100 - pct(at)}% 0 0)` }}><path d={path} /></svg>}
      </>}
      {marks.map((s) => <i key={s} className="sound-wave-mark" style={{ left: `${pct(s)}%` }} />)}
      {total > 0 && <i className="sound-wave-head" style={{ left: `${pct(at)}%` }} />}
      {over !== null && total > 0 && <span className="sound-wave-time" style={{ left: `clamp(20px, ${pct(over)}%, calc(100% - 20px))` }}>{clock(over)}</span>}
    </div>
  );
}
