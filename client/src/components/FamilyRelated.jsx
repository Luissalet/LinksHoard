import React, { useEffect, useRef, useState } from "react";
import { api } from "../api.js";

// «Relacionado en la familia»: the shared <hoard-related> element, served by this app's server
// (/api/family/related.js). Links' server builds the query from the saved item.
// The URL is built at runtime so the bundler leaves it alone (the server serves it, the build does not).
const ELEMENT_SRC = ["", "api", "family", "related.js"].join("/");
let loading = null;
export function loadRelatedElement() {
  if (!loading) loading = import(/* @vite-ignore */ ELEMENT_SRC).catch(() => { loading = null; });
  return loading;
}

export default function FamilyRelated({ linkId, title, onCount, notify }) {
  const panel = useRef(null);
  const [slow, setSlow] = useState(false);
  const en = document.documentElement.lang.startsWith("en");

  useEffect(() => {
    const element = panel.current;
    let timer;
    function update(event) {
      clearTimeout(timer);
      setSlow(false);
      if (event.detail.state === "loading") timer = setTimeout(() => setSlow(true), 1500);
      onCount(element.shadowRoot?.querySelectorAll("a[data-uri]").length || 0);
    }
    async function open(event) {
      event.preventDefault();
      const { item } = event.detail;
      try {
        const answer = await api.openFamily(item.uri, item.locator);
        if (!answer.ok) throw new Error();
        if (!answer.opened && answer.url) window.location.assign(answer.url);
      } catch {
        notify({ kind: "error", text: en ? "Could not open the related item." : "No se ha podido abrir el elemento relacionado." });
      }
    }
    element.addEventListener("hoard-related-state", update);
    element.addEventListener("hoard-related-open", open);
    loadRelatedElement();
    return () => {
      clearTimeout(timer);
      element.removeEventListener("hoard-related-state", update);
      element.removeEventListener("hoard-related-open", open);
    };
  }, [en, notify, onCount]);

  return (
    <section id="reader-related" tabIndex={-1} className="family-related mb-[72px]">
      {slow && <p className="help mb-2" role="status">{en ? "Still looking…" : "Sigue buscando…"}</p>}
      <hoard-related ref={panel} uri={`hoard://links/link/${encodeURIComponent(linkId)}`} item-title={title} lang={en ? "en" : "es"} limit="6" />
    </section>
  );
}
