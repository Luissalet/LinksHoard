import React, { useState } from "react";
import { api } from "../api.js";
import { L } from "../lang.js";
import { Section } from "./ui.jsx";

/** The things of other apps that brought this page here. */
export default function FamilyReadingOrigins({ items, notify }) {
  const [opening, setOpening] = useState(null);
  const open = async (item, index) => {
    setOpening(index);
    try {
      const result = await api.openFamily(item.uri, item.locator);
      if (!result.ok || (!result.opened && !result.url)) throw new Error();
      if (!result.opened) window.location.assign(result.url);
    } catch { notify({ kind: "error", text: L("No se ha podido abrir de dónde vino", "Could not open where it came from") }); }
    finally { setOpening(null); }
  };
  return (
    <Section title={L("De dónde vino", "Where it came from")}>
      <ul>{items.map((item, index) => (
        <li key={JSON.stringify([item.uri, item.locator, item.revision])} className="h-linea" data-hoard-thing={item.uri} data-hoard-title={item.title} tabIndex={0}>
          <span className="crece"><button type="button" className="enl izq" disabled={opening !== null} onClick={() => open(item, index)}>{item.title}</button>{item.note && <span className="t3 f1 block">{item.note}</span>}</span>
        </li>))}</ul>
    </Section>
  );
}
