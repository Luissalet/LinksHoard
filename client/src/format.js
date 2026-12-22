// Formatting helpers shared across pages.
import { L, locale } from "./lang.js";

const KIND_LABEL = { article: ["Artículo", "Article"], video: ["Vídeo", "Video"], audio: ["Audio", "Audio"], pdf: ["PDF", "PDF"], document: ["Documento", "Document"], image: ["Imagen", "Image"] };
export const kindLabel = (kind) => L(...(KIND_LABEL[kind] || ["Otro", "Other"]));


/** Relative-ish date: "hoy", "ayer", "hace N días" or a short date. */
export function formatDate(iso) {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const now = new Date();
  const days = Math.floor((startOfDay(now) - startOfDay(date)) / 86400000);
  if (days === 0) return L("hoy", "today");
  if (days === 1) return L("ayer", "yesterday");
  if (days > 1 && days < 7) return L(`hace ${days} días`, `${days} days ago`);
  return date.toLocaleDateString(locale(), { day: "numeric", month: "short", year: date.getFullYear() !== now.getFullYear() ? "numeric" : undefined });
}
function startOfDay(d) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

export function readingTime(wordCount) {
  if (!wordCount) return "";
  const minutes = Math.max(1, Math.round(wordCount / 200));
  return `${minutes} min`;
}

// Sites yt-dlp / gallery-dl are known to handle; the server knows 1000+ more and tries any URL.
const MEDIA_HOSTS = ["youtube.com", "youtu.be", "twitter.com", "x.com", "instagram.com", "tiktok.com", "audiomack.com", "soundcloud.com",
  "vimeo.com", "twitch.tv", "reddit.com", "redd.it", "facebook.com", "fb.watch", "bilibili.com", "dailymotion.com", "bandcamp.com", "pinterest.com", "threads.net"];
export function isMediaUrl(url) {
  try {
    const host = new URL(url).hostname.toLowerCase();
    return MEDIA_HOSTS.some((h) => host === h || host.endsWith(`.${h}`));
  } catch { return false; }
}

export function formatBytes(bytes) {
  if (!bytes) return "";
  const units = ["B", "KB", "MB", "GB"];
  let v = bytes;
  let i = 0;
  while (v >= 1024 && i < units.length - 1) { v /= 1024; i++; }
  return `${v >= 100 || i === 0 ? Math.round(v) : v.toFixed(1)} ${units[i]}`;
}

export function formatDuration(seconds) {
  if (!seconds) return "";
  const s = Math.round(seconds);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const pad = (n) => String(n).padStart(2, "0");
  return h ? `${h}:${pad(m)}:${pad(s % 60)}` : `${m}:${pad(s % 60)}`;
}

/** The day a list groups by: «Hoy», «Ayer», or the date with its weekday. */
export function dayName(iso) {
  const date = new Date(iso), days = Math.round((startOfDay(new Date()) - startOfDay(date)) / 86400000);
  if (days === 0) return L("Hoy", "Today");
  if (days === 1) return L("Ayer", "Yesterday");
  const text = date.toLocaleDateString(locale(), { weekday: "long", day: "numeric", month: "long", ...(date.getFullYear() !== new Date().getFullYear() ? { year: "numeric" } : {}) });
  return text[0].toUpperCase() + text.slice(1);
}
