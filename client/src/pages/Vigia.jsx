import React, { useCallback, useEffect, useState } from "react";
import { api } from "../api.js";
import { useApp } from "../App.jsx";
import { L, locale } from "../lang.js";
import { ConfirmDialog, Dialogo, Empty, Field, Menu, Page, Section, useAction } from "../components/ui.jsx";
import { Ic } from "../components/icons.jsx";
import { asThing } from "../gestures.js";
import { useCopilotRefresh } from "../useCopilotRefresh.js";

const KIND = { feed: ["Canal", "Feed"], github: ["GitHub", "GitHub"], page: ["Página", "Page"], list: ["Lista", "List"] };
const when = (iso) => (iso ? new Date(iso).toLocaleString(locale(), { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : L("nunca", "never"));
const every = (min) => (min % 1440 === 0 ? (min === 1440 ? L("cada día", "every day") : L(`cada ${min / 1440} días`, `every ${min / 1440} days`)) : min % 60 === 0 ? (min === 60 ? L("cada hora", "every hour") : L(`cada ${min / 60} h`, `every ${min / 60} h`)) : L(`cada ${min} min`, `every ${min} min`));
const cut = (text, n = 170) => (text.length > n ? `${text.slice(0, n).trimEnd()}…` : text);

/** The first change of a page, short enough for a list: what left and what came. */
function Primero({ change }) {
  if (!change) return null;
  if (change.kind !== "edit") return change.kind === "add" ? <ins>{cut(change.text)}</ins> : <del>{cut(change.text)}</del>;
  const at = change.parts.findIndex(([kind]) => kind !== "same");
  const from = Math.max(0, at - 1);
  return <>{change.parts.slice(from, from + 7).map(([kind, text], i) => (kind === "same" ? <span key={i}>{i === 0 && text.length > 50 ? `…${text.slice(-50)}` : cut(text, 90)}</span> : kind === "del" ? <del key={i}>{cut(text, 80)}</del> : <ins key={i}>{cut(text, 80)}</ins>))}</>;
}

function Seguir({ onClose, onAdded, notify, initial }) {
  const [form, setForm] = useState({ url: "", kind: "auto", every_min: 60, tags: "", auto_save: true, github: "releases", selector: "", pages: 3, ...initial });
  const [preview, setPreview] = useState(null);
  const [run, busy] = useAction(notify);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.type === "checkbox" ? e.target.checked : e.target.value });
  const tryList = async () => {
    const out = await run(() => api.watches.listPreview({ url: form.url.trim(), selector: form.selector.trim(), pages: Number(form.pages) || 1 }));
    if (out) { setPreview(out); if (!form.selector.trim()) setForm((f) => ({ ...f, selector: out.selector })); }
  };
  const add = async (e) => {
    e.preventDefault();
    const tags = form.tags.split(",").map((t) => t.trim()).filter(Boolean);
    const out = await run(() => api.watches.add({ ...form, url: form.url.trim(), tags, every_min: Number(form.every_min) || 60, pages: Number(form.pages) || 3 }), L("Siguiéndolo", "Following it"));
    if (out) { onAdded(); onClose(); }
  };
  return (
    <Dialogo wide title={L("Seguir algo nuevo", "Follow something new")} onClose={onClose}>
      <form onSubmit={add} className="seguir">
        <Field label={L("Un canal RSS, un repositorio de GitHub o cualquier página", "An RSS feed, a GitHub repository or any page")}><input className="h-campo" autoFocus required value={form.url} onChange={set("url")} placeholder="https://" /></Field>
        <div className="campos">
          <Field label={L("Qué es", "What it is")}><select className="h-sel" value={form.kind} onChange={set("kind")}>
            <option value="auto">{L("Que lo averigüe", "Work it out")}</option><option value="feed">{L("Canal", "Feed")}</option><option value="github">GitHub</option><option value="page">{L("Página, sus cambios", "Page, its changes")}</option><option value="list">{L("Lista, cada entrada", "List, each entry")}</option></select></Field>
          <Field label={L("Cada cuántos minutos", "Every how many minutes")}><input className="h-campo" type="number" min="5" value={form.every_min} onChange={set("every_min")} /></Field>
          <Field label={L("Etiquetas", "Tags")}><input className="h-campo" value={form.tags} onChange={set("tags")} /></Field>
          {(form.kind === "github" || /github\.com\//.test(form.url)) && <Field label={L("De GitHub", "From GitHub")}><select className="h-sel" value={form.github} onChange={set("github")}><option value="releases">Releases</option><option value="tags">Tags</option><option value="commits">Commits</option></select></Field>}
          {form.kind === "list" && <>
            <Field label={L("Selector, vacío lo busca solo", "Selector, empty finds it")}><input className="h-campo" data-testid="list-selector" value={form.selector} onChange={set("selector")} placeholder="ul.results > li" /></Field>
            <Field label={L("Páginas a seguir", "Pages to follow")}><input className="h-campo" data-testid="list-pages" type="number" min="1" max="10" value={form.pages} onChange={set("pages")} /></Field>
            <button type="button" className="h-btn" data-testid="list-try" onClick={tryList} disabled={busy || !form.url.trim()}>{L("Probar", "Try")}</button>
          </>}
        </div>
        <label className="fila"><input type="checkbox" className="h-int" checked={form.auto_save} onChange={set("auto_save")} />{L("Guardar cada novedad en la biblioteca", "Save each new thing in the library")}</label>
        {form.kind === "list" && preview && <div data-testid="list-preview" className="elegir">
          <p className="t3 f1">{L(`${preview.count} entradas en ${preview.pages.length} páginas`, `${preview.count} entries in ${preview.pages.length} pages`)}, <code>{preview.selector}</code>{preview.error ? `. ${preview.error}` : ""}</p>
          <ol>{preview.items.map((it) => <li key={it.url} className="h-linea"><a className="enl crece" href={it.url} target="_blank" rel="noreferrer">{it.title || it.url}</a>{it.summary && <span className="t3 f1 corta" style={{ maxWidth: 220 }}>{it.summary}</span>}</li>)}</ol>
        </div>}
        <div className="h-pie"><button type="button" className="h-btn" onClick={onClose}>{L("Cancelar", "Cancel")}</button><button type="submit" className="h-btn h-btn-1" disabled={busy || !form.url.trim()}>{busy ? L("Mirándolo", "Looking at it") : L("Seguir", "Follow")}</button></div>
      </form>
    </Dialogo>
  );
}

/** What is new in everything that is followed, the saved pages that say something else now, and the list of what is followed. */
export default function Vigia() {
  const { notify, refresh } = useApp();
  const [data, setData] = useState(null);
  const [items, setItems] = useState(null);
  const [pages, setPages] = useState([]);
  const [showSeen, setShowSeen] = useState(false);
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState(null);
  const [run, busy] = useAction(notify);
  const load = useCallback(async () => {
    try {
      const [w, it, changed] = await Promise.all([api.watches.list(), api.watches.items({ unread: showSeen ? "0" : "1", limit: 100 }), api.changedPages()]);
      setData(w); setItems(it.items); setPages(changed.pages);
    } catch (e) { notify({ kind: "error", text: e.message }); }
  }, [showSeen, notify]);
  useEffect(() => { load(); }, [load]);
  useCopilotRefresh(load);
  const check = async (id) => { const out = await run(() => (id ? api.watches.check(id) : api.watches.checkDue())); if (!out) return; const found = (out.results || [out]).reduce((n, r) => n + (r.new_items?.length || 0), 0); notify({ kind: "ok", text: found ? (found === 1 ? L("1 novedad", "1 new thing") : L(`${found} novedades`, `${found} new things`)) : L("Nada nuevo", "Nothing new") }); load(); refresh(); };
  const toggle = async (w) => { await run(() => api.watches.update(w.id, { enabled: !w.enabled })); load(); };
  const remove = async () => { const w = removing; setRemoving(null); await run(() => api.watches.remove(w.id), L("Ya no se sigue", "No longer followed")); load(); refresh(); };
  const dismiss = async (item) => { await run(() => api.watches.dismiss(item.id, !item.dismissed)); load(); refresh(); };
  const seeAll = async () => { const seen = items.filter((i) => !i.dismissed); await run(() => Promise.all(seen.map((i) => api.watches.dismiss(i.id)))); load(); refresh(); };
  const keep = async (p) => { if (await run(() => api.links.changePage(p.link_id, { action: "keep" }), L("Te quedas con tu copia", "Your copy stays"))) { load(); refresh(); } };
  const nameOf = (id) => data?.watches.find((w) => w.id === id)?.name || "";
  // the change of a page that is saved is told above, with its words; here only what is not
  const news = (items || []).filter((it) => !(it.guid || "").startsWith("change:") || !pages.some((p) => p.url === it.url));

  return (
    <Page title={L("Vigía", "Watching")} actions={<>
      <button type="button" className="h-btn" onClick={() => check(null)} disabled={busy}>{L("Mirar ahora", "Look now")}</button>
      <button type="button" className="h-btn h-btn-1" onClick={() => setAdding(true)}>{L("Seguir algo", "Follow something")}</button></>}>
      <div className="dos-col">
        <div>
          {pages.length > 0 && <Section title={L("Han cambiado", "They have changed")}>
            <ul>{pages.map((p) => (
              <li key={p.link_id} className="h-linea cambio-l" {...asThing("link", p.link_id, p.title, "page")} tabIndex={0} onClick={(e) => { if (!e.target.closest("button,a")) window.location.hash = `#/link/${p.link_id}?panel=cambios&from=%23%2Fvigia`; }}>
                <Ic n="page" /><div className="crece">
                  <a className="medio" href={`#/link/${p.link_id}?panel=cambios&from=%23%2Fvigia`}>{p.title}</a>
                  <p className="antes t2"><Primero change={p.first} /></p>
                  <span className="t3 f1">{when(p.at)}{p.changes > 1 ? L(`, ${p.changes} cambios`, `, ${p.changes} changes`) : ""}{p.highlights_lost ? <span className="aqui">{p.highlights_lost === 1 ? L(", se pierde un subrayado", ", one highlight is lost") : L(`, se pierden ${p.highlights_lost} subrayados`, `, ${p.highlights_lost} highlights are lost`)}</span> : ""}</span>
                </div>
                <button type="button" className="h-btn h-btn-0 h-btn-s asoma" onClick={() => keep(p)}>{L("Quedarme con la mía", "Keep mine")}</button>
              </li>))}</ul>
          </Section>}
          <Section title={L("Novedades", "New")} aside={<>
            {news.some((i) => !i.dismissed) && <button type="button" className="h-btn h-btn-0 h-btn-s" disabled={busy} onClick={seeAll}>{L("Todo visto", "All seen")}</button>}
            <label className="fila f1 t2"><input type="checkbox" className="h-cas" checked={showSeen} onChange={(e) => setShowSeen(e.target.checked)} />{L("También lo visto", "Seen ones too")}</label></>}>
            {items && news.length === 0 && <Empty text={L("Nada nuevo", "Nothing new")} />}
            <ul>{news.map((it) => (
              <li key={it.id} className={`h-linea ${it.dismissed ? "leida" : ""}`} {...(it.link_id ? { ...asThing("link", it.link_id, it.title || it.url, "page"), tabIndex: 0 } : {})}>
                <Ic n="page" /><div className="crece">
                  {it.link_id ? <a className="medio" href={`#/link/${it.link_id}?from=%23%2Fvigia`}>{it.title || it.url}</a> : it.url ? <a className="medio" href={it.url} target="_blank" rel="noreferrer">{it.title || it.url}</a> : <span className="medio">{it.title}</span>}
                  {it.summary && <p className="t2 dos">{it.summary}</p>}
                  <span className="t3 f1">{[nameOf(it.watch_id), when(it.published_at || it.seen_at)].filter(Boolean).join(", ")}</span>
                </div>
                <button type="button" className="h-btn h-btn-0 h-btn-s asoma" onClick={() => dismiss(it)}>{it.dismissed ? L("Sin ver", "Unseen") : L("Visto", "Seen")}</button>
              </li>))}</ul>
          </Section>
        </div>
        <Section title={L("Lo que sigues", "What you follow")} aside={data && <span className="t3 f1 num">{data.stats.enabled < data.stats.watches ? `${data.stats.enabled}/${data.stats.watches}` : data.stats.watches}</span>}>
          {data?.watches.length === 0 && <Empty text={L("Nada todavía", "Nothing yet")} />}
          <ul>{data?.watches.map((w) => (
            <li key={w.id} className="h-linea" style={w.enabled ? undefined : { opacity: .6 }}>
              <div className="crece"><a className="corta block medio" href={w.source_url || w.url} target="_blank" rel="noreferrer" title={w.url}>{w.name || w.url}</a>
                <span className="t3 f1 block corta" title={w.kind === "list" ? `${w.list_selector || ""}, ${w.list_pages}` : undefined}>{L(...KIND[w.kind] || [w.kind, w.kind])}, {w.enabled ? every(w.every_min) : L("en pausa", "paused")}, {w.item_count === 1 ? L("1 novedad", "1 new thing") : L(`${w.item_count} novedades`, `${w.item_count} new things`)}{w.auto_save ? "" : L(", no guarda", ", does not save")}</span>
                <span className={`f1 block ${w.last_error ? "mal" : "t3"}`}>{w.last_error || `${L("Mirado", "Checked")} ${when(w.last_check_at)}`}</span></div>
              <Menu className="h-btn h-btn-0 h-btn-s h-btn-i" label={L("Opciones", "Options")} items={[
                { label: L("Mirar ahora", "Look now"), icon: "vigia", disabled: busy, onSelect: () => check(w.id) },
                { label: w.enabled ? L("Pausar", "Pause") : L("Reanudar", "Resume"), icon: w.enabled ? "pausa" : "play", onSelect: () => toggle(w) },
                { label: w.auto_save ? L("No guardar lo nuevo", "Stop saving what is new") : L("Guardar lo nuevo", "Save what is new"), icon: "marca", onSelect: async () => { await run(() => api.watches.update(w.id, { auto_save: !w.auto_save })); load(); } },
                null, { label: L("Dejar de seguir", "Stop following"), danger: true, onSelect: () => setRemoving(w) }]} />
            </li>))}</ul>
        </Section>
      </div>
      {adding && <Seguir notify={notify} onClose={() => setAdding(false)} onAdded={() => { load(); refresh(); }} />}
      <ConfirmDialog open={!!removing} title={L(`¿Dejar de seguir «${removing?.name || removing?.url}»?`, `Stop following “${removing?.name || removing?.url}”?`)} text={L("Lo que ya guardó se queda.", "What it saved stays.")} confirmLabel={L("Dejar de seguir", "Stop following")} onConfirm={remove} onCancel={() => setRemoving(null)} />
    </Page>
  );
}
