import { z } from "zod";
import { getSetting, setSetting, transaction, uid } from "./db.js";

const key = "library.saved_searches";
export const savedSearchInput = z.object({
  name: z.string().trim().min(1),
  view: z.enum(["bandeja", "todo", "favoritos", "archivados"]),
  q: z.string().trim().default(""),
  site: z.string().trim().default(""),
  tag: z.string().trim().default(""),
});

function withPath({ id, name, view, q, site, tag }) {
  const params = new URLSearchParams(Object.entries({ q, site, tag }).filter(([, value]) => value));
  return { id, name, view, q, site, tag, path: `#/${view}${params.size ? `?${params}` : ""}` };
}

export function savedSearches() {
  return { items: getSetting(key, []).map(withPath) };
}

export function saveSearch(input) {
  const search = savedSearchInput.parse(input);
  return transaction(() => {
    const rows = getSetting(key, []);
    const previous = rows.find((row) => row.name === search.name && row.view === search.view
      && row.q === search.q && row.site === search.site && row.tag === search.tag);
    const item = previous || { id: uid(), ...search };
    if (!previous) setSetting(key, [...rows, item]);
    return withPath(item);
  });
}

export function removeSearch(id) {
  return transaction(() => {
    const items = getSetting(key, []).filter((row) => row.id !== id);
    setSetting(key, items);
    return { items: items.map(withPath) };
  });
}
