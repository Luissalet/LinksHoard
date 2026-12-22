import { every } from "../../../server/hoard-commons/fast.js";
import React, { useCallback, useEffect, useState } from "react";
import { api } from "../api.js";
import { useApp } from "../App.jsx";
import { L } from "../lang.js";
import { ConfirmDialog, Empty, Menu, Page, Section, useAction } from "../components/ui.jsx";
import { Ic } from "../components/icons.jsx";
import { asThing } from "../gestures.js";
import { clock, useListen } from "../listen.jsx";
import { formatBytes } from "../format.js";
import Wave from "../components/Wave.jsx";

const VOICES = ["es_ES-davefx-medium", "es_ES-sharvard-medium", "en_US-lessac-medium", "en_US-amy-medium", "en_GB-alba-medium"];

/** One narrated page: its key, its name, how much of it has been heard, and what else can be done with it. */
function Audio({ item, order, player, busy, onRetry, children }) {
  const active = ["queued", "running"].includes(item.status), ready = item.status === "done", failed = item.status === "failed";
  const here = player.current?.link_id === item.link_id, playing = here && player.playing;
  const seconds = here ? player.time : item.position_s || 0, total = here && player.duration ? player.duration : item.duration_s || 0;
  const heard = item.finished ? 1 : total ? Math.min(1, seconds / total) : 0;
  return (
    <li className="h-linea audio-l" data-testid="listen-row" data-id={item.link_id} {...asThing("link", item.link_id, item.title || item.url, "audio")} tabIndex={0}>
      {order && <span className="t3 num orden">{order}</span>}
      <button type="button" className={`h-btn h-btn-i ${playing ? "h-btn-1" : ""}`} disabled={busy || active} aria-label={playing ? L("Pausar", "Pause") : failed ? L("Reintentar", "Retry") : L(`Escuchar ${item.title}`, `Listen to ${item.title}`)} onClick={() => (failed ? onRetry(item) : here && ready ? player.toggle() : player.play(item.link_id))}><Ic n={playing ? "pausa" : failed ? "historial" : "play"} /></button>
      <div className="nombre-a">
        <a className="corta block medio" href={`#/link/${item.link_id}?from=%23%2Fescuchar`} title={item.title}>{item.title || item.url}</a>
        {failed ? <span className="mal f1 block">{item.error || L("No se ha podido generar", "Could not make it")}</span>
          : <span className="t3 f1 block corta">{[item.site, active ? `${L("Generando", "Making it")} ${Math.round((item.progress || 0) * 100)} %` : item.finished ? L("escuchado", "heard") : seconds > 1 ? L(`${clock(seconds)} de ${item.duration}`, `${clock(seconds)} of ${item.duration}`) : item.duration].filter(Boolean).join(", ")}</span>}
      </div>
      {ready ? <Wave src={`/api/links/${item.link_id}/listen/wave`} seconds={total} at={heard * total} height={36} label={L(`Posición en ${item.title}`, `Position in ${item.title}`)} onSeek={(s) => { if (here) player.seek(s); else player.play(item.link_id).then(() => setTimeout(() => player.seek(s), 400)); }} />
        : active ? <span className="h-prog" style={{ "--v": item.progress || 0 }} /> : <span className="crece" />}
      {children}
    </li>
  );
}

/** «Escuchar después» in order, everything that has been narrated, and the voice that reads. */
export default function Escuchar() {
  const { notify } = useApp();
  const player = useListen();
  const [run, busy] = useAction(notify);
  const [data, setData] = useState(null);
  const [voice, setVoice] = useState("");
  const [removing, setRemoving] = useState(null);
  const load = useCallback(async () => {
    try { const out = await api.listen.page(); setData(out); setVoice(out.settings.voice || ""); } catch { setData({ queue: [], library: [], settings: {} }); }
  }, []);
  useEffect(() => { load(); }, [load]);
  const active = data && [...data.queue, ...data.library].some((i) => ["queued", "running"].includes(i.status));
  useEffect(() => {
    if (!active) return undefined;
    return every(2500, load, { first: false });
  }, [active, load]);
  useEffect(() => { window.addEventListener("links:listen-changed", load); return () => window.removeEventListener("links:listen-changed", load); }, [load]);

  const after = async (fn, text) => { if (await run(fn, text)) { await load(); player.refreshQueue(); } };
  const move = (item, delta) => after(() => api.listen.queueAdd(item.link_id, item.queue_pos + delta));
  const saveVoice = async (value) => { if (value === (data.settings.voice || "")) return; setVoice(value); if (await run(() => api.listen.settings({ voice: value }), L("Los audios nuevos usarán esa voz", "New audios will use that voice"))) load(); };
  const retry = (item) => after(() => api.listen.start(item.link_id, {}), L("Generando el audio de nuevo", "Making the audio again"));
  if (!data) return <p className="h-vacio">{L("Cargando", "Loading")}</p>;
  const total = data.library.reduce((n, i) => n + (i.bytes || 0), 0);
  return (
    <Page title={L("Escuchar", "Listen")} actions={data.queue.length > 0 && <button type="button" className="h-btn h-btn-1" onClick={() => player.play(data.queue[0].link_id)} data-testid="queue-play">{L("Escuchar la cola", "Play the queue")}</button>}>
      <Section title={L("Cola", "Queue")} aside={data.queue.length > 0 && <button type="button" className="h-btn h-btn-0 h-btn-s" onClick={() => after(() => api.listen.queueClear(), L("Cola vaciada", "Queue emptied"))} disabled={busy}>{L("Vaciar", "Empty it")}</button>}>
        {data.queue.length === 0 ? <Empty text={L("Vacía. «Escuchar después», junto al botón de escuchar de cada página, las pone aquí.", "Empty. “Listen later”, beside each page's listen button, puts them here.")} /> : (
          <ol data-testid="listen-queue">{data.queue.map((item, i) => (
            <Audio key={item.link_id} item={item} order={i + 1} player={player} busy={busy} onRetry={retry}>
              <span className="quita fila junta">
                <button type="button" className="h-btn h-btn-0 h-btn-s h-btn-i" onClick={() => move(item, -1)} disabled={busy || i === 0} title={L("Subir", "Move up")} aria-label={L("Subir en la cola", "Move up")}><Ic n="arriba" /></button>
                <button type="button" className="h-btn h-btn-0 h-btn-s h-btn-i" onClick={() => move(item, 1)} disabled={busy || i === data.queue.length - 1} title={L("Bajar", "Move down")} aria-label={L("Bajar en la cola", "Move down")}><Ic n="abajo" /></button>
                <button type="button" className="h-btn h-btn-0 h-btn-s h-btn-i" onClick={() => after(() => api.listen.queueRemove(item.link_id))} disabled={busy} title={L("Quitar", "Remove")} aria-label={L("Quitar de la cola", "Remove from the queue")}><Ic n="cerrar" /></button>
              </span>
            </Audio>))}</ol>
        )}
      </Section>
      <Section title={L("Audios", "Audios")} aside={data.library.length > 0 && <span className="t3 f1 num">{data.library.length}, {formatBytes(total)}</span>}>
        {data.library.length === 0 ? <Empty text={L("Ninguna página narrada todavía", "No page narrated yet")} /> : (
          <ul data-testid="listen-library">{data.library.map((item) => (
            <Audio key={item.link_id} item={item} player={player} busy={busy} onRetry={retry}>
              <Menu className="h-btn h-btn-0 h-btn-s h-btn-i quita" label={L("Opciones", "Options")} items={[
                ...(item.queued ? [] : [{ label: L("Escuchar después", "Listen later"), icon: "todo", onSelect: () => after(() => api.listen.queueAdd(item.link_id), L("En la cola", "In the queue")) }]),
                { label: L("Borrar audio", "Delete audio"), danger: true, onSelect: () => setRemoving(item) }]} />
            </Audio>))}</ul>
        )}
      </Section>
      <Section title={L("Voz", "Voice")}>
        <div className="campo-c"><input className="h-campo" list="listen-voices" value={voice} placeholder={L("La que toque según el idioma", "Whichever suits the language")} aria-label={L("Voz de lectura", "Reading voice")} onChange={(e) => setVoice(e.target.value)} onBlur={(e) => saveVoice(e.target.value.trim())} data-testid="listen-voice" />
          <datalist id="listen-voices">{VOICES.map((v) => <option key={v} value={v} />)}</datalist></div>
      </Section>
      <ConfirmDialog open={!!removing} title={L("¿Borrar el audio?", "Delete the audio?")} text={removing?.title} confirmLabel={L("Borrar", "Delete")} onCancel={() => setRemoving(null)} onConfirm={() => { const id = removing.link_id; setRemoving(null); after(() => api.listen.remove(id), L("Audio borrado", "Audio deleted")); }} />
    </Page>
  );
}
