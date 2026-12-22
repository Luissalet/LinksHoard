import React, { useEffect, useState } from "react";
import { api } from "../api.js";
import { L } from "../lang.js";
import { Section } from "./ui.jsx";

const APPS = { hypatia: ["Cuaderno de Hypatia", "Hypatia notebook"], darwin: ["Hipótesis de Darwin", "Darwin hypothesis"] };

/** Sends the gathered passages to a study notebook or a hypothesis, and says what became of each delivery. */
export default function ReadingDeliveries({ linkId, passages }) {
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

  useEffect(() => {
    let live = true;
    api.links.deliveries(linkId).then((out) => { if (live) { setReceipts(out.items); setHistoryFailed(false); } }).catch(() => { if (live) setHistoryFailed(true); });
    return () => { live = false; };
  }, [linkId, historyAttempt]);
  useEffect(() => {
    if (!app) return undefined;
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

  const run = async (operation, saves = true) => {
    setBusy(true); setError(""); setResult("");
    try {
      const answer = await operation();
      if (saves) {
        if (answer.request_id) setReceipts((items) => [answer, ...items.filter((item) => item.request_id !== answer.request_id)]);
        setResult(answer.status === "done" ? L("Enviados", "Sent") : answer.status === "pending" ? L("El envío espera", "The delivery is waiting") : "");
        if (answer.status === "failed") setError(L("El destino no los ha podido recibir", "The destination could not receive them"));
      }
    } catch { setError(saves ? L("No se han podido enviar", "Could not send them") : L("No se ha podido abrir", "Could not open it")); }
    finally { setBusy(false); }
  };
  const open = (reference) => run(async () => {
    const answer = await api.openFamily(reference.uri, reference.locator);
    if (!answer.ok) throw new Error();
    if (!answer.opened && answer.url) window.location.assign(answer.url);
  }, false);

  if (!passages.length && !receipts.length && !historyFailed) return null;
  return (
    <Section title={L("Enviar", "Send")}>
      {passages.length > 0 && (
        <form className="form" onSubmit={(event) => {
          event.preventDefault();
          if (selected) run(() => api.links.sendPassages(linkId, { app, project: project.reference, scope: { sphere: project.sphere, project: project.id }, notebook: notebook?.reference, claim: app === "darwin" ? claim : undefined }));
        }}>
          <select className="h-sel" aria-label={L("Enviar pasajes a", "Send passages to")} value={app} onChange={(event) => { setTargets(null); setApp(event.target.value); }}>
            <option value="">{L("Elige dónde", "Choose where")}</option>
            {Object.entries(APPS).map(([id, label]) => <option key={id} value={id}>{L(...label)}</option>)}
          </select>
          {app && !targets && <p className="h-carga" role="status">{L("Mirando qué hay", "Looking what is there")}</p>}
          {unavailable && <p role="alert">{L("No se han podido cargar los proyectos", "Could not load the projects")} <button type="button" className="enl" onClick={() => { setTargets(null); setAttempt((n) => n + 1); }}>{L("Reintentar", "Retry")}</button></p>}
          {targets?.projects && <select className="h-sel" aria-label={L("Proyecto", "Project")} value={projectId} onChange={(event) => setProjectId(event.target.value)}>
            <option value="">{targets.projects.length ? L("Proyecto", "Project") : L("No hay proyectos", "There are no projects")}</option>
            {targets.projects.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>}
          {app === "hypatia" && targets?.notebooks && <select className="h-sel" aria-label={L("Cuaderno", "Notebook")} value={notebookId} onChange={(event) => setNotebookId(event.target.value)}>
            <option value="">{targets.notebooks.length ? L("Cuaderno", "Notebook") : L("No hay cuadernos", "There are no notebooks")}</option>
            {targets.notebooks.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>}
          {app === "darwin" && <textarea className="h-campo" rows={2} placeholder={L("Qué sostienen", "What they support")} aria-label={L("Hipótesis", "Hypothesis")} value={claim} onChange={(event) => setClaim(event.target.value)} />}
          {app && <button className="h-btn h-btn-1" type="submit" disabled={!selected || busy}>{busy ? L("Enviando", "Sending") : L("Enviar pasajes", "Send passages")}</button>}
        </form>
      )}
      {result && <p className="bien mt-2" role="status">{result}</p>}
      {error && <p className="mal mt-2" role="alert">{error}</p>}
      {historyFailed && <p className="mt-2" role="alert">{L("No se han podido cargar los envíos", "Could not load the deliveries")} <button type="button" className="enl" onClick={() => setHistoryAttempt((n) => n + 1)}>{L("Reintentar", "Retry")}</button></p>}
      {receipts.length > 0 && <ul className="mt-2">
        {receipts.map((item) => <li key={item.request_id} className="h-linea">
          <span className="crece">{L(...APPS[item.app] || [item.app, item.app])}<span className="t3 f1 block">{item.passage_count === 1 ? L("1 pasaje", "1 passage") : L(`${item.passage_count} pasajes`, `${item.passage_count} passages`)}{item.status !== "done" ? `, ${item.status === "pending" ? L("esperando", "waiting") : L("ha fallado", "failed")}` : ""}</span></span>
          {item.status === "done" && item.result && <button className="h-btn h-btn-s" type="button" disabled={busy} onClick={() => open(item.result)}>{L("Abrir", "Open")}</button>}
          {(item.status === "pending" || item.retryable) && <button className="h-btn h-btn-s" type="button" disabled={busy} onClick={() => run(() => api.links.retryDelivery(linkId, item.request_id))}>{L("Comprobar", "Check")}</button>}
        </li>)}
      </ul>}
    </Section>
  );
}
