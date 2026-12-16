import React, { useEffect, useState } from "react";
import { api } from "../api.js";
import { Section, useAction } from "./ui.jsx";

const DEPTHS = [
  ["auto", "What I marked, then the text", "Lo que marqué y, si no, el texto"],
  ["passages", "Only highlights and notes", "Solo subrayados y notas"],
  ["opening", "The opening of each one", "El comienzo de cada una"],
  ["full", "As much text as fits", "Todo el texto que quepa"],
];
const SIZES = [2000, 8000, 20000, 60000];

/** The readings of a collection as one text ready to start a chat, with what each reading puts in and what stays out. */
export default function ContextPack({ collection, en, notify, onSaved }) {
  const msg = (english, spanish) => en ? english : spanish;
  const [prompt, setPrompt] = useState(collection.prompt || "");
  const [detail, setDetail] = useState("auto");
  const [budget, setBudget] = useState(8000);
  const [question, setQuestion] = useState("");
  const [asked, setAsked] = useState("");
  const [pack, setPack] = useState(null);
  const [error, setError] = useState(false);
  const [run, busy] = useAction(notify);
  const number = (n) => n.toLocaleString(en ? "en-US" : "es-ES");

  useEffect(() => {
    let alive = true;
    setError(false);
    api.contextPack({ collection: collection.id, detail, question: asked, budget_tokens: budget })
      .then((out) => { if (alive) setPack(out); }).catch(() => { if (alive) setError(true); });
    return () => { alive = false; };
  }, [collection, detail, asked, budget]);

  const savePrompt = () => prompt.trim() === (collection.prompt || "") ? null
    : run(() => api.editCollection(collection.id, { prompt })).then((out) => { if (out) onSaved(out); });
  const copy = () => run(() => navigator.clipboard.writeText(pack.text), msg("Pack copied.", "Paquete copiado."));
  const ask = async () => {
    const copied = await run(() => navigator.clipboard.writeText(pack.text).then(() => true),
      msg("Pack copied: paste it in the chat, or just ask about this collection.", "Paquete copiado: pégalo en el chat o pregunta por esta colección."));
    if (copied) window.dispatchEvent(new CustomEvent("hoard:copilot-open"));
  };

  return (
    <Section className="mb-5" title={msg("Context for a chat", "Contexto para un chat")}>
      <div className="grid max-w-3xl gap-3">
        <label className="block">
          <span className="label">{msg("What the assistant should do with this", "Qué debe hacer el asistente con esto")}</span>
          <textarea className="field" rows={3} value={prompt} onChange={(event) => setPrompt(event.target.value)} onBlur={savePrompt} />
        </label>
        <div className="flex flex-wrap items-end gap-3">
          <label className="min-w-0 max-w-full">
            <span className="label">{msg("From each reading", "De cada lectura")}</span>
            <select className="field" value={detail} onChange={(event) => setDetail(event.target.value)}>
              {DEPTHS.map(([id, english, spanish]) => <option key={id} value={id}>{msg(english, spanish)}</option>)}
            </select>
          </label>
          <label>
            <span className="label">{msg("Size", "Tamaño")}</span>
            <select className="field" value={budget} onChange={(event) => setBudget(Number(event.target.value))}>
              {SIZES.map((n) => <option key={n} value={n}>{number(n)} tokens</option>)}
            </select>
          </label>
          <form className="flex min-w-0 flex-1 items-end gap-2" onSubmit={(event) => { event.preventDefault(); setAsked(question.trim()); }}>
            <label className="min-w-0 flex-1">
              <span className="label">{msg("Only what talks about…", "Solo lo que hable de…")}</span>
              <input className="field" value={question} onChange={(event) => setQuestion(event.target.value)}
                onBlur={() => setAsked(question.trim())} />
            </label>
          </form>
        </div>
        {error ? <p role="alert" className="help">{msg("Could not build the pack.", "No se ha podido montar el paquete.")}</p> : !pack
          ? <p role="status" className="help">{msg("Building the pack…", "Montando el paquete…")}</p> : <>
            <p role="status" className="help">
              {msg(`${number(pack.tokens)} tokens from ${pack.items.length} readings.`, `${number(pack.tokens)} tokens de ${pack.items.length} lecturas.`)}
            </p>
            <ul className="help grid gap-1 [overflow-wrap:anywhere]">
              {pack.items.map((item) => <li key={item.id}>
                <strong>{item.title}</strong>: {[
                  item.chosen && msg(`${item.chosen} marked`, `${item.chosen} ${item.chosen === 1 ? "marcado" : "marcados"}`),
                  item.paragraphs && `${item.paragraphs} ${item.matched ? msg("paragraphs on the subject", "párrafos del tema") : msg("paragraphs", "párrafos")}`,
                  !item.chosen && !item.paragraphs && msg("no saved text", "sin texto guardado"),
                  item.cut && msg("cut to fit", "recortada para que quepa"),
                ].filter(Boolean).join(" · ")}
              </li>)}
            </ul>
            <div className="flex flex-wrap gap-2">
              <button type="button" className="btn btn-primary" disabled={busy} onClick={copy}>{msg("Copy for a chat", "Copiar para un chat")}</button>
              <button type="button" className="btn" disabled={busy} onClick={ask}>{msg("Ask Faustus", "Preguntar a Faustus")}</button>
            </div>
            <details>
              <summary className="btn-link cursor-pointer">{msg("See the text", "Ver el texto")}</summary>
              <pre className="panel mt-2 max-h-96 overflow-auto whitespace-pre-wrap text-sm [overflow-wrap:anywhere]">{pack.text}</pre>
            </details>
          </>}
      </div>
    </Section>
  );
}
