import React, { useCallback, useEffect, useState } from "react";
import { api } from "../api.js";
import { useApp } from "../App.jsx";
import { Page, Section, Field, Empty, useAction } from "../components/ui.jsx";
import { DIGEST_STATUS } from "../components/VideoDigest.jsx";
import { formatDuration } from "../format.js";
import { LoginButton } from "../components/SiteLogin.jsx";

const CHIP = { done: "chip chip-ok", partial: "chip chip-warn", failed: "chip chip-danger", queued: "chip", running: "chip chip-accent" };

const underWay = (v) => v.working || ["queued", "running"].includes(v.text.status);

/** One video of the library: what it is about, pictures along its time and its chapters; each opens at its moment. */
function Video({ item: v, busy, onText }) {
  const page = `#/link/${v.link_id}?from=%23%2Fvideos`;
  const moment = (s) => `#/link/${v.link_id}?t=${Math.round(s)}&from=%23%2Fvideos`;
  const status = v.text.status, read = ["done", "partial"].includes(status);
  return (
    <li data-hoard-thing={`hoard://links/link/${v.link_id}`} data-hoard-type="video" data-hoard-title={v.title} className="border-b border-[var(--line)] py-3" data-testid="video-row">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <a className="min-w-0 flex-1 truncate font-semibold text-[14px] hover:underline" href={page}>{v.title}</a>
        <span className="flex flex-wrap items-center gap-2 text-[12px]">
          {v.site && <span className="help">{v.site}</span>}
          {v.seconds ? <span className="help">{formatDuration(v.seconds)}</span> : null}
          {v.photos ? <span className="help">{v.photos} fotos</span> : null}
          {v.tokens ? <span className="chip">≈ {v.tokens} tokens</span> : null}
          {status !== "none" ? <span className={CHIP[status] || "chip"}>{status === "running" && v.text.stage ? `Procesando · ${v.text.stage}` : (DIGEST_STATUS[status] || status).replace(/\.$/, "")}</span>
            : v.heard.words > 0 ? <span className="chip">Transcrito · {v.heard.words} palabras</span> : <span className="chip">Sin pasar a texto</span>}
        </span>
      </div>
      {v.about && <p className="help mt-1 line-clamp-2">{v.about}</p>}
      {v.strip.length > 0 && <div className="mt-2 flex gap-1 overflow-x-auto pb-1">
        {v.strip.map((f) => <a key={f.url} className="shrink-0" href={v.photos ? page : moment(f.at)} aria-label={v.photos ? `Abrir ${v.title}` : `Abrir en ${formatDuration(f.at) || "0:00"}`}>
          <img src={f.url} alt="" loading="lazy" style={{ height: 56, width: "auto", borderRadius: 6, display: "block" }} /></a>)}
      </div>}
      {v.chapters.length > 0 && <div className="mt-2 flex flex-wrap gap-1">{v.chapters.map((c) => <a key={c.at} className="chip" href={moment(c.at)}>{formatDuration(c.at) || "0:00"} {c.title}</a>)}</div>}
      {status === "failed" && v.text.error && <p className="mt-1 text-[12px]" style={{ color: "var(--danger-ink)" }}>{v.text.error}</p>}
      {!underWay(v) && !read && <div className="mt-2 flex flex-wrap items-center gap-2">
        <button type="button" className="btn btn-sm" disabled={busy} onClick={() => onText(v)}>{status === "failed" ? "Reintentar" : "Pasar a texto"}</button>
        {status === "failed" && v.text.login && <LoginButton login={v.text.login} onSaved={() => onText(v)} />}
      </div>}
    </li>
  );
}

/** Every video of the library, and the box that turns one more into text. */
export default function Videos() {
  const { notify } = useApp();
  const [run, busy] = useAction(notify);
  const [url, setUrl] = useState("");
  const [focus, setFocus] = useState("");
  const [items, setItems] = useState(null);

  // Every video of the library, also those nobody has turned into text; what a digest costs comes from the digest list.
  const load = useCallback(async () => {
    try {
      const [all, digests] = await Promise.all([api.videos(), api.videoDigest.list().catch(() => ({ digests: [] }))]);
      const tokens = new Map(digests.digests.map((d) => [d.link_id, d.tokens]));
      setItems(all.videos.map((v) => ({ ...v, tokens: tokens.get(v.link_id) })));
    } catch { setItems([]); }
  }, []);
  useEffect(() => { load(); }, [load]);
  const active = (items || []).some(underWay);
  useEffect(() => {
    if (!active) return undefined;
    const t = setInterval(load, 3000);
    return () => clearInterval(t);
  }, [active, load]);

  const submit = async (e) => {
    e.preventDefault();
    const out = await run(() => api.videoDigest.start({ url: url.trim(), focus: focus.trim() || undefined }), "Digest en marcha: descarga, transcripción y lectura de pantalla en este equipo.");
    if (out) { setUrl(""); setFocus(""); load(); }
  };

  const text = (v) => run(() => api.videoDigest.run(v.link_id, {}), "En marcha.").then(load);
  return (
    <Page title="Vídeos" description="Digiere un vídeo (un tweet con vídeo, YouTube, un reel…) en texto por capas: ficha y resumen, índice por capítulos, texto en pantalla y transcripción literal. Todo se procesa en este equipo; un asistente lo lee por MCP (video_digest) gastando una fracción de lo que costaría ver los fotogramas.">
      <Section title="Digerir un vídeo">
        <form onSubmit={submit} className="grid gap-3 sm:grid-cols-[2fr_1.4fr_auto] sm:items-end">
          <Field label="Enlace"><input className="field" placeholder="https://x.com/…/status/… o https://youtu.be/…" value={url} onChange={(e) => setUrl(e.target.value)} required /></Field>
          <Field label="Foco (opcional)"><input className="field" placeholder="Qué buscas en el vídeo" value={focus} onChange={(e) => setFocus(e.target.value)} /></Field>
          <button type="submit" className="btn btn-primary" disabled={busy || !url.trim()}>Digerir</button>
        </form>
      </Section>
      <Section title="Vídeos de la biblioteca" className="mt-6">
        {items === null ? <p className="help">Cargando…</p> : items.length === 0 ? <Empty text="Ningún vídeo todavía." /> : (
          <ul data-testid="digest-list">
            {items.map((v) => <Video key={v.link_id} item={v} busy={busy} onText={text} />)}
          </ul>
        )}
      </Section>
    </Page>
  );
}
