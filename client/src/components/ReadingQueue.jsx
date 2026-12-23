import React, { useCallback, useEffect, useState } from "react";
import { api } from "../api.js";
import { useApp } from "../App.jsx";
import { Section, useAction } from "./ui.jsx";
import { useCopilotRefresh } from "../useCopilotRefresh.js";

export default function ReadingQueue() {
  const { notify } = useApp();
  const en = document.documentElement.lang.startsWith("en");
  const [items, setItems] = useState([]);
  const [failed, setFailed] = useState(false);
  const [run, busy] = useAction(notify);

  const load = useCallback(() => {
    setFailed(false);
    api.readingQueue().then((out) => setItems(out.items)).catch(() => setFailed(true));
  }, []);
  useEffect(load, [load]);
  useCopilotRefresh(load);

  const change = async (id, action) => {
    const out = await run(() => api.changeReadingQueue(id, action));
    if (out) setItems(out.items);
  };

  if (!items.length && !failed) return null;
  return (
    <Section className="mb-5" title={en ? "Reading queue" : "Cola de lectura"}>
      {failed && <p className="help flex flex-wrap gap-2" role="alert">
        {en ? "Could not load the queue." : "No se ha podido cargar la cola."}
        <button type="button" className="btn-link" onClick={load}>{en ? "Retry" : "Reintentar"}</button>
      </p>}
      <ol className="divide-y divide-[var(--line)]">
        {items.map((item, index) => <li data-hoard-thing={`hoard://links/link/${item.id}`} data-hoard-type="page" data-hoard-title={item.title} key={item.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
          <a className="btn-link min-w-0 text-left font-semibold [overflow-wrap:anywhere]" href={item.path}>{item.title}</a>
          <div className="flex flex-wrap gap-1">
            <button type="button" className="btn btn-sm" aria-label={en ? `Move up: ${item.title}` : `Subir: ${item.title}`}
              disabled={busy || index === 0} onClick={() => change(item.id, "up")}>{en ? "Up" : "Subir"}</button>
            <button type="button" className="btn btn-sm" aria-label={en ? `Move down: ${item.title}` : `Bajar: ${item.title}`}
              disabled={busy || index === items.length - 1} onClick={() => change(item.id, "down")}>{en ? "Down" : "Bajar"}</button>
            <button type="button" className="btn btn-sm" aria-label={en ? `Remove: ${item.title}` : `Quitar: ${item.title}`}
              disabled={busy} onClick={() => change(item.id, "remove")}>{en ? "Remove" : "Quitar"}</button>
          </div>
        </li>)}
      </ol>
    </Section>
  );
}
