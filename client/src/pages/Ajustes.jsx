import React, { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../api.js";
import { useApp } from "../App.jsx";
import { L, locale } from "../lang.js";
import { Page, Section, useAction } from "../components/ui.jsx";
import { changedFields, refreshDraft } from "../hoard-copilot.js";
import { useCopilotRefresh } from "../useCopilotRefresh.js";
import DigestSettings from "../components/DigestSettings.jsx";
import { SessionsPanel } from "../components/SiteLogin.jsx";

const bookmarklet = (origin) => `javascript:(function(){location.href=${JSON.stringify(origin)}+'/share?url='+encodeURIComponent(location.href)+'&title='+encodeURIComponent(document.title);})();`;

/** A setting on one line: what it is and, under it, only what is not obvious. */
export const Ajuste = ({ label, note, children, wide = false }) => <label className={`ajuste ${wide ? "ancho" : ""}`}><span>{label}{note && <small className="t3 block">{note}</small>}</span>{children}</label>;

export default function Ajustes() {
  const { notify, refresh, dataDir, version, ftsEnabled } = useApp();
  const [format, setFormat] = useState("netscape");
  const [content, setContent] = useState("");
  const [tags, setTags] = useState("");
  const [result, setResult] = useState(null);
  const [run, busy] = useAction(notify);
  const origin = window.location.origin;
  const [media, setMedia] = useState(null);
  const [mediaDir, setMediaDir] = useState("");
  const [cookiesFile, setCookiesFile] = useState("");
  const [autoUpdate, setAutoUpdate] = useState(true);
  const [reading, setReading] = useState({ digest: true, count: 3 });
  const currentSettings = useRef({});
  currentSettings.current = { media: { dir: mediaDir.trim(), cookies_file: cookiesFile.trim(), auto_update: autoUpdate }, reading: { digest: reading.digest, count: Number(reading.count) } };
  const settingsBaseline = useRef({ media: null, reading: null });
  const loadSettings = useCallback(async () => {
    const [s, r] = await Promise.all([api.media.settings(), api.settings.get()]);
    const latest = { dir: s.dir_is_default ? "" : s.dir, cookies_file: s.cookies_file || "", auto_update: s.auto_update !== false };
    const next = refreshDraft(settingsBaseline.current.media, currentSettings.current.media, latest);
    setMedia(s); setMediaDir(next.dir); setCookiesFile(next.cookies_file); setAutoUpdate(next.auto_update);
    setReading(refreshDraft(settingsBaseline.current.reading, currentSettings.current.reading, r.resurface));
    settingsBaseline.current = { media: latest, reading: r.resurface };
  }, []);
  useEffect(() => { loadSettings().catch(() => {}); }, [loadSettings]);
  useCopilotRefresh(loadSettings);
  // every setting is saved when it is left; only what changed is sent
  const saveMedia = async (patch = {}) => {
    const saved = { ...currentSettings.current.media, ...patch };
    const fields = changedFields(settingsBaseline.current.media || {}, saved);
    if (!Object.keys(fields).length) return;
    const out = await run(() => api.media.saveSettings(fields), L("Guardado", "Saved"));
    if (!out) return;
    const latest = { dir: out.dir_is_default ? "" : out.dir, cookies_file: out.cookies_file || "", auto_update: out.auto_update !== false };
    const next = refreshDraft(saved, { ...currentSettings.current.media, ...patch }, latest);
    setMedia(out); setMediaDir(next.dir); setCookiesFile(next.cookies_file); setAutoUpdate(next.auto_update);
    settingsBaseline.current.media = latest;
  };
  const saveReading = async (patch = {}) => {
    const saved = { ...currentSettings.current.reading, ...patch };
    const fields = changedFields(settingsBaseline.current.reading || {}, saved);
    if (!Object.keys(fields).length) return;
    const out = await run(() => api.settings.save({ resurface: fields }), L("Guardado", "Saved"));
    if (!out) return;
    setReading(refreshDraft(saved, { ...currentSettings.current.reading, ...patch }, out.resurface));
    settingsBaseline.current.reading = out.resurface;
  };
  const runImport = async (e) => {
    e.preventDefault();
    if (!content.trim()) return;
    const out = await run(() => api.import({ format, content, tags: tags.split(",").map((t) => t.trim()).filter(Boolean) }));
    if (out) { setResult(out); setContent(""); refresh(); }
  };
  const fromFile = async (e) => { const file = e.target.files?.[0]; if (file) { const text = await file.text(); setContent(text); setFormat(/<!DOCTYPE NETSCAPE|<DL>/i.test(text) ? "netscape" : "urls"); } e.target.value = ""; };
  const last = media?.last_auto_update;

  return (
    <Page title={L("Ajustes", "Settings")}>
      <div className="ajustes">
        <Section title={L("Guardar desde el navegador", "Save from the browser")}>
          <div className="ajuste"><span>{L("Arrastra este botón a la barra de marcadores", "Drag this button to the bookmarks bar")}<small className="t3 block">{L("Al pulsarlo en cualquier página, la guarda", "Pressed on any page, it saves it")}</small></span>
            <span className="fila"><a href={bookmarklet(origin)} className="h-btn" onClick={(e) => e.preventDefault()} draggable="true">{L("Guardar en Links", "Save to Links")}</a><button type="button" className="h-btn h-btn-0" onClick={() => run(() => navigator.clipboard.writeText(bookmarklet(origin)), L("Código copiado", "Code copied"))}>{L("Copiar el código", "Copy the code")}</button></span></div>
          <div className="ajuste"><span>{L("En el móvil", "On the phone")}<small className="t3 block">{L("Abre esta dirección, «Añadir a pantalla de inicio», y Links sale al compartir", "Open this address, “Add to home screen”, and Links shows when sharing")}</small></span><code>{origin}</code></div>
        </Section>

        <Section title={L("Para leer hoy", "To read today")}>
          <Ajuste label={L("Cuántas páginas olvidadas vuelven cada día", "How many forgotten pages come back each day")}><input className="h-campo num" type="number" min="1" max="10" value={reading.count} onChange={(e) => setReading((r) => ({ ...r, count: e.target.value }))} onBlur={() => saveReading()} /></Ajuste>
          <Ajuste label={L("Decirlo en el resumen del día", "Say it in the daily digest")}><input type="checkbox" className="h-int" checked={reading.digest} onChange={(e) => { setReading((r) => ({ ...r, digest: e.target.checked })); saveReading({ digest: e.target.checked }); }} /></Ajuste>
        </Section>

        <Section title={L("Descargas", "Downloads")}>
          <Ajuste wide label={L("Carpeta", "Folder")}><input className="h-campo" value={mediaDir} onChange={(e) => setMediaDir(e.target.value)} onBlur={() => saveMedia()} placeholder={media?.default_dir || ""} /></Ajuste>
          <Ajuste wide label={L("Archivo de cookies propio", "Your own cookies file")} note={L("Con uno puesto no se usan las sesiones de abajo", "With one set, the sessions below are not used")}><input className="h-campo" value={cookiesFile} onChange={(e) => setCookiesFile(e.target.value)} onBlur={() => saveMedia()} placeholder="cookies.txt" /></Ajuste>
          <Ajuste label={L("Mantener yt-dlp al día", "Keep yt-dlp up to date")} note={last ? `${new Date(last.at).toLocaleDateString(locale(), { day: "numeric", month: "long" })}: ${last.ok ? `${last.before} → ${last.after}` : last.error || L("falló", "failed")}` : undefined}><input type="checkbox" className="h-int" checked={autoUpdate} onChange={(e) => { setAutoUpdate(e.target.checked); saveMedia({ auto_update: e.target.checked }); }} /></Ajuste>
        </Section>

        <Section title={L("Sesiones", "Sessions")}><SessionsPanel notify={notify} /></Section>
        <DigestSettings run={run} />

        <Section title={L("Importar", "Import")}>
          <form onSubmit={runImport} className="form">
            <div className="fila-w"><div className="h-seg" role="group" aria-label={L("Qué pegas", "What you paste")}><button type="button" aria-pressed={format === "netscape"} onClick={() => setFormat("netscape")}>{L("Marcadores del navegador", "Browser bookmarks")}</button><button type="button" aria-pressed={format === "urls"} onClick={() => setFormat("urls")}>{L("Una dirección por línea", "One address per line")}</button></div>
              <label className="h-btn">{L("Elegir archivo", "Choose a file")}<input type="file" className="sr-only" accept=".html,.htm,.txt" onChange={fromFile} /></label></div>
            <textarea className="h-campo" rows={5} aria-label={L("Contenido", "Content")} value={content} onChange={(e) => setContent(e.target.value)} placeholder={format === "netscape" ? "<!DOCTYPE NETSCAPE-Bookmark-file-1>" : "https://"} />
            <div className="fila"><input className="h-campo" style={{ maxWidth: 260 }} aria-label={L("Etiquetas para todas", "Tags for all")} placeholder={L("Etiquetas para todas", "Tags for all")} value={tags} onChange={(e) => setTags(e.target.value)} /><button type="submit" className="h-btn" disabled={busy || !content.trim()}>{L("Importar", "Import")}</button>
              {result && <span className="t2 num" role="status">{L(`${result.added} añadidas, ${result.skipped} ya estaban`, `${result.added} added, ${result.skipped} already there`)}</span>}</div>
          </form>
        </Section>

        <Section title={L("Datos", "Data")}>
          <div className="h-dato"><span>{L("Carpeta", "Folder")}</span><code>{dataDir}</code></div>
          <div className="h-dato"><span>{L("Versión", "Version")}</span><span>{version}</span></div>
          <div className="h-dato"><span>{L("Búsqueda", "Search")}</span><span>{ftsEnabled ? L("en todo el texto", "in the whole text") : L("simple, este SQLite no trae FTS5", "simple, this SQLite lacks FTS5")}</span></div>
        </Section>
      </div>
    </Page>
  );
}
