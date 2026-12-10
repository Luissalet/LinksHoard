import React, { useEffect, useState } from "react";
import { api } from "../api.js";

export default function ReadingDeliveries({ linkId, passages, en }) {
  const [app, setApp] = useState("");
  const [targets, setTargets] = useState(null);
  const [projectId, setProjectId] = useState("");
  const [notebookId, setNotebookId] = useState("");
  const [claim, setClaim] = useState("");
  const [receipts, setReceipts] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [historyAttempt, setHistoryAttempt] = useState(0);
  const [historyFailed, setHistoryFailed] = useState(false);
  const msg = (english, spanish) => en ? english : spanish;

  useEffect(() => {
    let live = true;
    api.links.deliveries(linkId).then((out) => {
      if (live) { setReceipts(out.items); setHistoryFailed(false); }
    }).catch(() => { if (live) setHistoryFailed(true); });
    return () => { live = false; };
  }, [linkId, historyAttempt]);

  useEffect(() => {
    if (!app) return;
    let live = true;
    api.deliveryTargets(app).then((out) => {
      if (!live) return;
      setTargets(out);
      setProjectId((id) => out.projects?.find((item) => item.id === id)?.id || (out.projects?.length === 1 ? out.projects[0].id : ""));
      setNotebookId((id) => out.notebooks?.find((item) => item.id === id)?.id || (out.notebooks?.length === 1 ? out.notebooks[0].id : ""));
    }).catch(() => { if (live) setTargets({ projects: null, notebooks: null }); });
    return () => { live = false; };
  }, [app, attempt]);

  const project = targets?.projects?.find((item) => item.id === projectId);
  const notebook = targets?.notebooks?.find((item) => item.id === notebookId);
  const selected = project && (app === "hypatia" ? notebook : claim.trim());
  const unavailable = targets && (!targets.projects || (app === "hypatia" && !targets.notebooks));
  const refreshTargets = () => { setTargets(null); setAttempt((previous) => previous + 1); };

  const run = async (operation, saves = true) => {
    setBusy(true);
    setError("");
    setResult("");
    try {
      const answer = await operation();
      if (saves) {
        if (answer.request_id) setReceipts((items) => [answer, ...items.filter((item) => item.request_id !== answer.request_id)]);
        setResult(answer.status === "done" ? msg("Passages sent.", "Pasajes enviados.")
          : answer.status === "pending" ? msg("Delivery pending.", "Envío pendiente.") : "");
        if (answer.status === "failed") setError(msg("The destination could not receive the passages.", "El destino no ha podido recibir los pasajes."));
      }
    } catch {
      setError(saves ? msg("Could not send passages.", "No se han podido enviar los pasajes.")
        : msg("Could not open the result.", "No se ha podido abrir el resultado."));
    } finally { setBusy(false); }
  };

  const open = (reference) => run(async () => {
    const answer = await api.openFamily(reference.uri, reference.locator);
    if (!answer.ok) throw new Error();
    if (!answer.opened && answer.url) window.location.assign(answer.url);
  }, false);

  return (
    <div className="mt-4 border-t border-[var(--line)] pt-3">
      {passages.length > 0 && (
        <form className="grid gap-3" onSubmit={(event) => {
          event.preventDefault();
          if (!selected) return;
          run(() => api.links.sendPassages(linkId, {
            app, project: project.reference, scope: { sphere: project.sphere, project: project.id },
            notebook: notebook?.reference, claim: app === "darwin" ? claim : undefined,
          }));
        }}>
          <label className="block">
            <span className="label">{msg("Send passages to", "Enviar pasajes a")}</span>
            <select className="field max-w-md" value={app} onChange={(event) => { setTargets(null); setApp(event.target.value); }}>
              <option value="">{msg("Choose a destination", "Elige un destino")}</option>
              <option value="hypatia">{msg("Study notebook · Hypatia", "Cuaderno de estudio · Hypatia")}</option>
              <option value="darwin">{msg("Hypothesis · Darwin", "Hipótesis · Darwin")}</option>
            </select>
          </label>
          {app && !targets && <p className="help" role="status">{msg("Loading destinations…", "Cargando destinos…")}</p>}
          {unavailable && <p className="help flex flex-wrap items-center gap-2" role="alert">
            {msg("Could not load projects or notebooks.", "No se han podido cargar todos los proyectos o cuadernos.")}
            <button type="button" className="btn btn-sm" onClick={refreshTargets}>{msg("Retry", "Reintentar")}</button>
          </p>}
          {targets?.projects && <label className="block">
            <span className="label">{msg("Project", "Proyecto")}</span>
            <select className="field max-w-md" value={projectId} onChange={(event) => setProjectId(event.target.value)}>
              <option value="">{targets.projects.length ? msg("Choose a project", "Elige un proyecto") : msg("No projects available", "No hay proyectos disponibles")}</option>
              {targets.projects.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select>
          </label>}
          {app === "hypatia" && targets?.notebooks && <label className="block">
            <span className="label">{msg("Notebook", "Cuaderno")}</span>
            <select className="field max-w-md" value={notebookId} onChange={(event) => setNotebookId(event.target.value)}>
              <option value="">{targets.notebooks.length ? msg("Choose a notebook", "Elige un cuaderno") : msg("No notebooks available", "No hay cuadernos disponibles")}</option>
              {targets.notebooks.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select>
          </label>}
          {app === "darwin" && <label className="block">
            <span className="label">{msg("Hypothesis", "Hipótesis")}</span>
            <textarea className="field max-w-xl" rows={2} value={claim} onChange={(event) => setClaim(event.target.value)} />
          </label>}
          {app && <div>
            <button className="btn btn-primary" type="submit" disabled={!selected || busy}>
              {busy ? msg("Sending…", "Enviando…") : msg("Send passages", "Enviar pasajes")}
            </button>
          </div>}
        </form>
      )}
      {result && <p className="help mt-2" role="status">{result}</p>}
      {error && <p className="help mt-2" role="alert">{error}</p>}
      {historyFailed && <p className="help mt-2 flex flex-wrap items-center gap-2" role="alert">
        {msg("Could not load deliveries.", "No se han podido cargar los envíos.")}
        <button type="button" className="btn btn-sm" onClick={() => setHistoryAttempt((value) => value + 1)}>{msg("Retry", "Reintentar")}</button>
      </p>}
      {receipts.length > 0 && <ul className="mt-2 divide-y divide-[var(--line)]">
        {receipts.map((item) => <li key={item.request_id} className="flex flex-wrap items-center gap-2 py-2">
          <span className="help">{item.app === "hypatia" ? "Hypatia" : "Darwin"} · {item.passage_count} {msg("passages", "pasajes")}</span>
          {item.status === "done" && item.result && <button className="btn btn-sm" type="button" disabled={busy} onClick={() => open(item.result)}>
            {item.app === "hypatia" ? msg("Open notebook", "Abrir cuaderno") : msg("Open hypothesis", "Abrir hipótesis")}
          </button>}
          {item.status !== "done" && <span className="help">{item.status === "pending" ? msg("Pending", "Pendiente") : msg("Failed", "Ha fallado")}</span>}
          {(item.status === "pending" || item.retryable) && <button className="btn btn-sm" type="button" disabled={busy}
            onClick={() => run(() => api.links.retryDelivery(linkId, item.request_id))}>
            {msg("Check delivery", "Comprobar envío")}
          </button>}
        </li>)}
      </ul>}
    </div>
  );
}
