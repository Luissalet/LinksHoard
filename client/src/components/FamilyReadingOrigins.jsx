import React, { useState } from "react";
import { api } from "../api.js";

export default function FamilyReadingOrigins({ items, en, notify }) {
  const [opening, setOpening] = useState(null);

  const open = async (item, index) => {
    setOpening(index);
    try {
      const result = await api.openFamily(item.uri, item.locator);
      if (!result.ok || (!result.opened && !result.url)) throw new Error();
      if (!result.opened) window.location.assign(result.url);
    } catch {
      notify({ kind: "error", text: en ? "Could not open the original item." : "No se ha podido abrir la ficha de origen." });
    } finally { setOpening(null); }
  };

  return (
    <section className="panel mb-5" aria-labelledby="family-reading-origins">
      <h2 id="family-reading-origins" className="text-base font-semibold">{en ? "Received from the family" : "Recibido de la familia"}</h2>
      <ul className="mt-1 divide-y divide-[var(--line)]">
        {items.map((item, index) => (
          <li key={JSON.stringify([item.uri, item.locator, item.revision])} className="py-2 [overflow-wrap:anywhere]">
            <button type="button" className="btn-link text-left" disabled={opening !== null} onClick={() => open(item, index)}>
              {opening === index ? (en ? "Opening…" : "Abriendo…") : item.title}
            </button>
            {item.note && <p className="help mt-1 whitespace-pre-wrap">{item.note}</p>}
          </li>
        ))}
      </ul>
    </section>
  );
}
