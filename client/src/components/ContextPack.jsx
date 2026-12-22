import React, { useEffect, useState } from "react";
import { api } from "../api.js";
import { L, locale } from "../lang.js";
import { Dialogo, Field, Section, useAction } from "./ui.jsx";

const DEPTHS = [
  ["auto", "Lo que marqué y, si no, el texto", "What I marked, or else the text"],
  ["passages", "Solo subrayados y notas", "Only highlights and notes"],
  ["opening", "El comienzo de cada una", "The opening of each one"],
  ["full", "Todo el texto que quepa", "As much text as fits"],
];
const SIZES = [2000, 8000, 20000, 60000];

/** The readings of a collection as one text ready to start a chat, with what each reading puts in and what stays out. */
export default function ContextPack({ collection, notify, onSaved }) {
  const [prompt, setPrompt] = useState(collection.prompt || "");
  const [detail, setDetail] = useState("auto");
  const [budget, setBudget] = useState(8000);
  const [question, setQuestion] = useState("");
  const [asked, setAsked] = useState("");
  const [pack, setPack] = useState(null);
  const [error, setError] = useState(false);
  const [reading, setReading] = useState(false);
  const [run, busy] = useAction(notify);
  const number = (n) => n.toLocaleString(locale());
  useEffect(() => {
    let alive = true;
    setError(false);
    api.contextPack({ collection: collection.id, detail, question: asked, budget_tokens: budget }).then((out) => { if (alive) setPack(out); }).catch(() => { if (alive) setError(true); });
    return () => { alive = false; };
  }, [collection, detail, asked, budget]);
  const savePrompt = () => (prompt.trim() === (collection.prompt || "") ? null : run(() => api.editCollection(collection.id, { prompt })).then((out) => { if (out) onSaved(out); }));
  const copy = () => run(() => navigator.clipboard.writeText(pack.text), L("Copiado", "Copied"));
  const ask = async () => {
    const copied = await run(() => navigator.clipboard.writeText(pack.text).then(() => true), L("Copiado: pégalo en el chat o pregunta por esta colección", "Copied: paste it in the chat or ask about this collection"));
    if (copied) window.dispatchEvent(new CustomEvent("hoard:copilot-open"));
  };
  const puts = (item) => [
    item.chosen && L(`${item.chosen} ${item.chosen === 1 ? "marcado" : "marcados"}`, `${item.chosen} marked`),
    item.paragraphs && `${item.paragraphs} ${item.matched ? L("párrafos del tema", "paragraphs on the subject") : L("párrafos", "paragraphs")}`,
    !item.chosen && !item.paragraphs && L("sin texto guardado", "no saved text"), item.cut && L("recortada", "cut"),
  ].filter(Boolean).join(", ");
  return (
    <Section title={L("Para un chat", "For a chat")}>
      <div className="form">
        <Field label={L("Qué debe hacer el asistente", "What the assistant should do")}><textarea className="h-campo" rows={3} data-proposal-path="prompt" value={prompt} onChange={(event) => setPrompt(event.target.value)} onBlur={savePrompt} /></Field>
        <Field label={L("De cada lectura", "From each reading")}><select className="h-sel" value={detail} onChange={(event) => setDetail(event.target.value)}>{DEPTHS.map(([id, es, en]) => <option key={id} value={id}>{L(es, en)}</option>)}</select></Field>
        <div className="campos">
          <Field label={L("Solo lo que hable de", "Only what talks about")}><input className="h-campo" value={question} onChange={(event) => setQuestion(event.target.value)} onBlur={() => setAsked(question.trim())} onKeyDown={(e) => { if (e.key === "Enter") setAsked(question.trim()); }} /></Field>
          <Field label={L("Tamaño", "Size")}><select className="h-sel" value={budget} onChange={(event) => setBudget(Number(event.target.value))}>{SIZES.map((n) => <option key={n} value={n}>{number(n)} tokens</option>)}</select></Field>
        </div>
        {error ? <p role="alert" className="mal">{L("No se ha podido montar", "Could not build it")}</p> : !pack ? <p role="status" className="h-carga">{L("Montándolo", "Building it")}</p> : <>
          <table className="h-tabla paquete"><tbody>{pack.items.map((item) => <tr key={item.id}><td title={item.title}>{item.title}</td><td className="t3 f1">{puts(item)}</td></tr>)}</tbody></table>
          <div className="fila-w">
            <button type="button" className="h-btn h-btn-1" disabled={busy} onClick={copy}>{L("Copiar", "Copy")}</button>
            <button type="button" className="h-btn" disabled={busy} onClick={ask}>{L("Preguntar a Faustus", "Ask Faustus")}</button>
            <button type="button" className="h-btn h-btn-0" onClick={() => setReading(true)}>{L("Ver el texto", "See the text")}</button>
            <span className="t3 f1 num" role="status">{number(pack.tokens)} tokens</span>
          </div>
        </>}
      </div>
      {reading && <Dialogo wide title={L("Lo que se lleva el chat", "What the chat gets")} onClose={() => setReading(false)}><pre className="texto-crudo">{pack.text}</pre><div className="h-pie"><button type="button" className="h-btn" onClick={() => setReading(false)}>{L("Cerrar", "Close")}</button></div></Dialogo>}
    </Section>
  );
}
