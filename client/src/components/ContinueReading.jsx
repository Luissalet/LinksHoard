import React, { useCallback, useEffect, useState } from "react";
import { api } from "../api.js";
import { Section } from "./ui.jsx";
import { useCopilotRefresh } from "../useCopilotRefresh.js";

export default function ContinueReading() {
  const [items, setItems] = useState(null);
  const [failed, setFailed] = useState(false);
  const en = document.documentElement.lang.startsWith("en");
  const load = useCallback(() => {
    setFailed(false);
    api.readingPoints().then((out) => setItems(out.items)).catch(() => setFailed(true));
  }, []);
  useEffect(load, [load]);
  useCopilotRefresh(load);
  if (!failed && !items?.length) return null;

  return (
    <Section className="mb-5" title={en ? "Continue reading" : "Continuar leyendo"}>
      {failed && <p className="help flex flex-wrap gap-2" role="alert">
        {en ? "Could not load reading places." : "No se han podido cargar los puntos de lectura."}
        <button type="button" className="btn-link" onClick={load}>{en ? "Retry" : "Reintentar"}</button>
      </p>}
      <ul className="divide-y divide-[var(--line)]">
        {items?.map((item) => <li data-hoard-thing={`hoard://links/link/${item.id}`} data-hoard-type="page" data-hoard-title={item.title} key={item.id} className="py-2 [overflow-wrap:anywhere]">
          <a className="btn-link font-semibold" href={item.path}>{item.title}</a>
          <p className="help">
            {item.source
              ? (en ? `Paragraph ${item.number}` : `Párrafo ${item.number}`)
              : (en ? "The article changed · opens from the start" : "El artículo cambió · abrir desde el principio")}
          </p>
        </li>)}
      </ul>
    </Section>
  );
}
