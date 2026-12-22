// What an agent proposes for the thing on screen, shown where it would go (/api/family/proposals.js marks every data-proposal-path).
import { useEffect, useState } from "react";

import { L } from "./lang.js";

const SOURCE = "/api/family/proposals.js";
/** How this app's own values read: a tag is on the page or it is not. */
const describe = (value, change) => (/^tags\//.test(change?.path || "") ? (value === true ? L("puesta", "on the page") : L("sin poner", "not there")) : null);
const NONE = [];
const same = (a, b) => a.length === b.length && a.every((x, i) => x.id === b[i].id && x.text === b[i].text);

/** Marks the places under `root` and returns the highlights that are only proposed yet: [{ id, text, note, proposed }]. */
export function useProposals(uri, root, reload, ready = true) {
  const [quotes, setQuotes] = useState(NONE);
  useEffect(() => {
    if (!uri || !ready) return undefined;
    let live = true, marks = null, stop = null;
    import(/* @vite-ignore */ SOURCE).then(() => {
      const api = window.hoardProposals;
      if (!live || !api || !root.current) return;
      api.describe = describe;
      marks = api.watch(root.current, { uri });
      const store = api.store(uri);
      const read = () => {
        const next = (store.changes || []).filter((c) => /^highlights\/[^/]+$/.test(c.path || "") && c.after?.text && (c.state || "pending") === "pending").map((c) => ({ id: decodeURIComponent(c.path.split("/")[1]), text: c.after.text, note: c.after.note || "", proposed: true }));
        setQuotes((now) => (same(now, next) ? now : next.length ? next : NONE));
      };
      read();
      stop = store.subscribe?.(read);
    }).catch(() => { /* no proposals here */ });
    const applied = () => reload();
    document.addEventListener("hoard-proposal-applied", applied);
    return () => {
      live = false;
      document.removeEventListener("hoard-proposal-applied", applied);
      if (typeof stop === "function") stop();
      if (typeof marks === "function") marks(); else (marks?.disconnect || marks?.stop)?.call(marks);
    };
  }, [uri, root, reload, ready]);
  return quotes;
}
