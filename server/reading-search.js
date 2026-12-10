import { z } from "zod";
import { db } from "./db.js";
import { articleSource } from "./article-source.js";

export const readingSearchInput = z.object({
  q: z.string().trim(),
  cursor: z.coerce.number().int().min(0).default(0),
  limit: z.coerce.number().int().min(1).default(12),
});

const normalized = (text) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/\s+/gu, " ");

export function findInReading(link, input) {
  const { q, cursor, limit } = readingSearchInput.parse(input);
  if (!q) return { items: [], total: 0, next_cursor: null };
  const query = normalized(q);
  const article = articleSource(link);
  const translations = new Map();
  for (const item of db().prepare("SELECT paragraph_id, lang, text FROM link_translations WHERE link_id = ? ORDER BY lang").all(link.id)) {
    const group = translations.get(item.paragraph_id) || [];
    group.push(item);
    translations.set(item.paragraph_id, group);
  }

  const matches = [];
  for (const paragraph of article.paragraphs) {
    for (const { lang, text } of [{ text: paragraph.text }, ...(translations.get(paragraph.id) || [])]) {
      if (!normalized(text).includes(query)) continue;
      const locator = lang ? `translation:${lang}:${paragraph.id}` : paragraph.id;
      matches.push({ paragraph_id: paragraph.id, number: paragraph.index, lang,
        revision: article.version, excerpt: text, locator, uri: `hoard://links/document/article-${link.id}#${locator}` });
    }
  }
  return { items: matches.slice(cursor, cursor + limit), total: matches.length,
    next_cursor: cursor + limit < matches.length ? cursor + limit : null };
}
