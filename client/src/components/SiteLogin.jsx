import React, { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../api.js";
import { L, locale } from "../lang.js";
import { Menu } from "./ui.jsx";

// "Iniciar sesión con…": Links opens a browser window on the computer it runs on, the person signs in there, and the session is
// saved for downloads (server/site-login.js). These components show the button, follow the window and offer "Ya he terminado".

const RUNNING = ["opening", "waiting", "signing", "capturing"];

/** Follows GET /api/sessions while a login window is open (every 1.5 s), otherwise loads it once. */
export function useSessions() {
  const [data, setData] = useState(null);
  const timer = useRef(null), alive = useRef(true);
  const load = useCallback(async () => {
    try { const out = await api.sessions.list(); if (alive.current) setData(out); return out; } catch { return null; }
  }, []);
  useEffect(() => { alive.current = true; load(); return () => { alive.current = false; clearTimeout(timer.current); }; }, [load]);
  const running = !!(data?.active && RUNNING.includes(data.active.state));
  useEffect(() => {
    clearTimeout(timer.current);
    if (running) timer.current = setTimeout(load, 1500);
    return () => clearTimeout(timer.current);
  }, [running, data, load]);
  return { data, setData, load, running };
}

function WindowStatus({ active, onFinish, onCancel, busy }) {
  if (!active) return null;
  const running = RUNNING.includes(active.state);
  return (
    <div role="status" aria-live="polite">
      <p className={active.state === "saved" ? "bien" : ["failed", "expired"].includes(active.state) ? "mal" : "t2"}>{active.detail || active.state}</p>
      {running && active.open && <div className="fila mt-1">
        <button type="button" className="h-btn h-btn-s" onClick={onFinish} disabled={busy}>{L("Ya he terminado", "I am done")}</button>
        <button type="button" className="h-btn h-btn-0 h-btn-s" onClick={onCancel} disabled={busy}>{L("Cerrar la ventana", "Close the window")}</button>
      </div>}
    </div>
  );
}

/**
 * The button for one site ({ site, label } from a failed download or digest). onSaved runs once the site's session is saved (the
 * download page retries the download with it).
 */
export function LoginButton({ login, onSaved, className = "" }) {
  const { data, setData, running } = useSessions();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [asked, setAsked] = useState(false);
  const fired = useRef(false);
  const active = data?.active && data.active.site === login.site ? data.active : null;
  const signed = data?.sites?.find((s) => s.id === login.site)?.logged_in;
  useEffect(() => { if (asked && active?.state === "saved" && !fired.current) { fired.current = true; onSaved?.(); } }, [asked, active?.state, onSaved]);
  const act = async (fn) => { setBusy(true); setError(""); try { setData(await fn()); } catch (e) { setError(e.message); } finally { setBusy(false); } };
  const start = () => { fired.current = false; setAsked(true); return act(() => api.sessions.login(login.site)); };
  return (
    <div className={className}>
      {!(active && running) && <button type="button" className="h-btn h-btn-s" onClick={start} disabled={busy} title={L("Se abre una ventana en el ordenador donde corre Links", "A window opens on the computer Links runs on")}>
        {signed ? L(`Volver a entrar en ${login.label}`, `Sign in to ${login.label} again`) : L(`Entrar en ${login.label}`, `Sign in to ${login.label}`)}</button>}
      <WindowStatus active={active} busy={busy} onFinish={() => act(api.sessions.finish)} onCancel={() => act(api.sessions.cancel)} />
      {error && <p className="mal f1">{error}</p>}
    </div>
  );
}

const when = (iso) => (iso ? new Date(iso).toLocaleDateString(locale(), { day: "numeric", month: "long" }) : "");

/** Ajustes, Sesiones: every site with its state and its buttons. */
export function SessionsPanel({ notify }) {
  const { data, setData, running } = useSessions();
  const [busy, setBusy] = useState(false);
  const act = async (fn, ok) => {
    setBusy(true);
    try { setData(await fn()); if (ok) notify?.({ kind: "ok", text: ok }); } catch (e) { notify?.({ kind: "error", text: e.message }); } finally { setBusy(false); }
  };
  if (!data) return <p className="h-carga">{L("Cargando", "Loading")}</p>;
  const active = data.active;
  return (
    <div>
      <p className="t3 f1 mb-2">{L(`Para lo que un sitio solo enseña con cuenta. Entras en una ventana aparte de ${data.browser ? data.browser.name : "tu navegador"} y la sesión se queda aquí.`, `For what a site only shows with an account. You sign in on a separate ${data.browser ? data.browser.name : "browser"} window and the session stays here.`)}</p>
      {!data.browser && <p className="mal mb-2">{L("No hay ningún navegador compatible en este equipo", "There is no supported browser on this computer")}</p>}
      {active && <div className="caja mb-2"><b>{active.label}</b><WindowStatus active={active} busy={busy} onFinish={() => act(api.sessions.finish)} onCancel={() => act(api.sessions.cancel)} /></div>}
      <ul className="sitios">{data.sites.map((s) => (
        <li key={s.id} className="h-linea">
          <span className="crece"><span className="medio">{s.label}</span>{s.logged_in && <span className="t3 f1"> {s.since ? L(`desde el ${when(s.since)}`, `since ${when(s.since)}`) : L("dentro", "signed in")}</span>}</span>
          {s.logged_in ? <Menu className="h-btn h-btn-0 h-btn-s h-btn-i" label={L("Opciones", "Options")} items={[
            { label: L("Entrar de nuevo", "Sign in again"), disabled: busy || running || !data.browser, onSelect: () => act(() => api.sessions.login(s.id)) },
            { label: L("Cerrar la sesión", "Sign out"), danger: true, disabled: busy || running, onSelect: () => act(() => api.sessions.logout(s.id), L(`Fuera de ${s.label}`, `Signed out of ${s.label}`)) }]} />
            : <button type="button" className="h-btn h-btn-s" disabled={busy || running || !data.browser} onClick={() => act(() => api.sessions.login(s.id))}>{L("Entrar", "Sign in")}</button>}
        </li>))}</ul>
      {data.browsers?.length > 0 && <label className="ajuste"><span>{L("Navegador para entrar", "Browser to sign in with")}<small className="t3 block">{L("Cada uno guarda sus sesiones", "Each keeps its own sessions")}</small></span>
        <select className="h-sel" value={data.choice || "auto"} disabled={busy || running} onChange={(e) => act(() => api.sessions.setBrowser(e.target.value), L("Guardado", "Saved"))}>
          <option value="auto">{L("El de siempre", "The default one")}{data.default_browser ? ` (${data.default_browser.name}${data.default_browser.usable ? "" : L(", no sirve", ", unusable")})` : ""}</option>
          {data.browsers.map((b) => <option key={b.name} value={b.name}>{b.name}</option>)}
        </select></label>}
    </div>
  );
}
