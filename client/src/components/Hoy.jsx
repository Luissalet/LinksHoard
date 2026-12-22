import React, { useCallback, useEffect, useState } from "react";
import { api } from "../api.js";
import { useApp } from "../App.jsx";
import { L } from "../lang.js";
import { useAction } from "./ui.jsx";
import { Ic } from "./icons.jsx";
import { Breve } from "./LinkRow.jsx";
import { asThing } from "../gestures.js";
import { useCopilotRefresh } from "../useCopilotRefresh.js";

/** Where the reading was left, what is queued and what the day brings back. Each part shows only when it has something. */
export default function Hoy() {
  const { notify } = useApp();
  const [points, setPoints] = useState([]);
  const [queue, setQueue] = useState([]);
  const [today, setToday] = useState([]);
  const [failed, setFailed] = useState(false);
  const [run, busy] = useAction(notify);
  const load = useCallback(async () => {
    setFailed(false);
    const [p, q, t] = await Promise.allSettled([api.readingPoints(), api.readingQueue(), api.resurface()]);
    if (p.status === "fulfilled") setPoints(p.value.items);
    if (q.status === "fulfilled") setQueue(q.value.items);
    if (t.status === "fulfilled") setToday(t.value.items);
    setFailed(p.status === "rejected" || q.status === "rejected");
  }, []);
  useEffect(() => { load(); window.addEventListener("links:changed", load); return () => window.removeEventListener("links:changed", load); }, [load]);
  useCopilotRefresh(load);
  const change = async (id, action) => { const out = await run(() => api.changeReadingQueue(id, action)); if (out) setQueue(out.items); };
  if (failed) return <p className="h-aviso" role="alert"><span className="h-crece">{L("No se ha podido cargar por dónde ibas", "Could not load where you were")}</span><button type="button" className="h-btn h-btn-0 h-btn-s" onClick={load}>{L("Reintentar", "Retry")}</button></p>;
  if (!points.length && !queue.length && !today.length) return null;
  return (
    <div className="hoy">
      {points.length > 0 && <section><h2>{L("Seguir leyendo", "Keep reading")}</h2><ul>
        {points.map((item) => <Breve key={item.id} {...asThing("link", item.id, item.title, "page")} tabIndex={0} href={item.path} title={item.title} detail={item.source ? L(`Párrafo ${item.number}`, `Paragraph ${item.number}`) : L("El artículo ha cambiado, se abre por el principio", "The article changed, it opens from the start")} />)}
      </ul></section>}
      {queue.length > 0 && <section><h2>{L("Cola de lectura", "Reading queue")}</h2><ol>
        {queue.map((item, i) => <li key={item.id} className="h-linea" {...asThing("link", item.id, item.title, "page")} tabIndex={0}>
          <span className="t3 num orden">{i + 1}</span><a className="crece corta medio" href={item.path} title={item.title}>{item.title}</a>
          <span className="quita fila junta">
            <button type="button" className="h-btn h-btn-0 h-btn-s h-btn-i" title={L("Subir", "Move up")} aria-label={L(`Subir: ${item.title}`, `Move up: ${item.title}`)} disabled={busy || i === 0} onClick={() => change(item.id, "up")}><Ic n="arriba" /></button>
            <button type="button" className="h-btn h-btn-0 h-btn-s h-btn-i" title={L("Bajar", "Move down")} aria-label={L(`Bajar: ${item.title}`, `Move down: ${item.title}`)} disabled={busy || i === queue.length - 1} onClick={() => change(item.id, "down")}><Ic n="abajo" /></button>
            <button type="button" className="h-btn h-btn-0 h-btn-s h-btn-i" title={L("Quitar", "Remove")} aria-label={L(`Quitar: ${item.title}`, `Remove: ${item.title}`)} disabled={busy} onClick={() => change(item.id, "remove")}><Ic n="cerrar" /></button>
          </span></li>)}
      </ol></section>}
      {today.length > 0 && <section><h2>{L("Para leer hoy", "To read today")}</h2><ul aria-label={L("Para leer hoy", "To read today")}>
        {today.map((l) => <Breve key={l.id} {...asThing("link", l.id, l.title || l.url, "page")} tabIndex={0} href={`#/link/${l.id}?from=%23%2Fbandeja`} title={l.title || l.url} detail={`${l.site}, ${l.reason}`} />)}
      </ul></section>}
    </div>
  );
}
