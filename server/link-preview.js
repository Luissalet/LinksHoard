export function linkPreview(link) {
  const paragraphs = [];
  let remaining = 1200;
  for (const match of (link.content_text || "").matchAll(/[^\r\n]+/gu)) {
    const paragraph = match[0].trim();
    if (!paragraph) continue;
    const excerpt = paragraph.length > remaining ? `${paragraph.slice(0, remaining).trimEnd()}…` : paragraph;
    paragraphs.push(excerpt);
    remaining -= excerpt.length;
    if (paragraphs.length === 3 || remaining <= 0) break;
  }
  return {
    id: link.id,
    uri: `hoard://links/link/${link.id}`,
    title: link.title || link.url,
    fetch_status: link.fetch_status,
    paragraphs,
  };
}
