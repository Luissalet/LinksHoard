import React, { useEffect, useRef, useState } from "react";
import { api } from "../api.js";
import { L, locale } from "../lang.js";

/** A question to the article: every sentence of the answer leads to the paragraph it comes from. */
export default function ArticleQuestions({ link, onReload, onCitation }) {
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const active = useRef(true);
  const request = useRef(0);
  useEffect(() => { active.current = true; return () => { active.current = false; request.current++; }; }, []);
  const ask = async (e) => {
    e.preventDefault();
    if (!question.trim() || busy) return;
    const epoch = ++request.current;
    setBusy(true); setError(""); setAnswer(null);
    try {
      const result = await api.links.ask(link.id, { question: question.trim() });
      if (active.current && epoch === request.current) setAnswer(result);
    } catch (err) {
      if (active.current && epoch === request.current) setError(err.message);
    } finally {
      if (active.current && epoch === request.current) setBusy(false);
    }
  };
  const changed = answer && (answer.status === "source_changed" || answer.source_version !== link.article_source.version);
  const n = (value) => value.toLocaleString(locale());
  return <section className="article-questions" aria-label={L("Preguntar al artículo", "Ask the article")}>
    <form onSubmit={ask}>
      <textarea className="h-campo" rows={3} maxLength={2000} required aria-label={L("Tu pregunta", "Your question")} value={question} onChange={(e) => setQuestion(e.target.value)} placeholder={L("¿Qué argumentos aporta?", "What arguments does it give?")}
        onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); e.currentTarget.form.requestSubmit(); } }} />
      <button className="h-btn h-btn-1 mt-2" type="submit" disabled={busy || !question.trim() || link.fetch_status !== "ok"}>{L("Preguntar", "Ask")}</button>
    </form>
    <div aria-live="polite" aria-busy={busy} className="mt-3">
      {busy && <p className="h-carga">{L("Buscando en el texto", "Looking in the text")}</p>}
      {error && <p role="alert" className="mal">{error}</p>}
      {changed ? <div><p>{L("El artículo ha cambiado: recárgalo y vuelve a preguntar", "The article changed: reload it and ask again")}</p>
        <button className="h-btn mt-2" type="button" onClick={onReload}>{L("Recargar", "Reload")}</button></div>
        : answer && <>
          <p className="medio">{answer.question}</p>
          {answer.coverage?.partial && <p className="t3 f1">{L(`Solo se ha leído una parte: ${n(answer.coverage.included_chars)} de ${n(answer.coverage.total_chars)} caracteres`, `Only a part was read: ${n(answer.coverage.included_chars)} of ${n(answer.coverage.total_chars)} characters`)}</p>}
          {answer.message && <p className="t2 mt-1">{answer.message}</p>}
          {answer.sentences.map((sentence, i) => <p key={i} className="respuesta">
            {sentence.text}{" "}{sentence.citations.map((citation, j) => <React.Fragment key={j}>
              <a className="article-citation" href={citation.reader_url} title={citation.quote} onClick={() => onCitation(citation.paragraph_id, answer.source_version)}
                aria-label={L(`Ver el párrafo ${citation.paragraph_index}: ${citation.quote}`, `See paragraph ${citation.paragraph_index}: ${citation.quote}`)}>{citation.paragraph_index}</a>{" "}
            </React.Fragment>)}
          </p>)}
        </>}
    </div>
  </section>;
}
