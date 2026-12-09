import React, { useEffect } from "react";

// «Relacionado en la familia»: the shared <hoard-related> element, served by this app's server
// (/api/family/related.js). It sends the title and up to 1500 characters of the reader text to Links' own server,
// which passes on only the title and a few distinctive words; the scope is fixed by the server.
// The URL is built at runtime so the bundler leaves it alone (the server serves it, the build does not).
const ELEMENT_SRC = ["", "api", "family", "related.js"].join("/");
let loading = null;
export function loadRelatedElement() {
  if (!loading) loading = import(/* @vite-ignore */ ELEMENT_SRC).catch(() => { loading = null; });
  return loading;
}

export default function FamilyRelated({ linkId, title, textFrom }) {
  useEffect(() => { loadRelatedElement(); }, []);
  return (
    <div className="family-related">
      <hoard-related uri={`hoard://links/link/${encodeURIComponent(linkId)}`} title={title || ""} text-from={textFrom || undefined} lang="es" limit="6" />
    </div>
  );
}
