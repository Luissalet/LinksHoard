import { every } from "../../../server/hoard-commons/fast.js";
import React, { useCallback, useEffect, useState } from "react";
import { api } from "../api.js";
import { L } from "../lang.js";
import { useAction, ConfirmDialog, Menu } from "./ui.jsx";
import { Ic } from "./icons.jsx";
import { useListen, clock } from "../listen.jsx";

/** «Escuchar» in the reader's bar: makes, plays or resumes the audio of this page; the rest is in its menu. */
export default function ListenPanel({ linkId, notify }) {
  const player = useListen();
  const [view, setView] = useState(null);
  const [confirm, setConfirm] = useState(false);
  const [run, busy] = useAction(notify);

  const load = useCallback(async () => { try { setView(await api.listen.get(linkId)); } catch { setView(null); } }, [linkId]);
  useEffect(() => { load(); }, [load]);
  const active = view && ["queued", "running"].includes(view.status);
  useEffect(() => {
    if (!active) return undefined;
    return every(2000, load, { first: false });
  }, [active, load]);
  // what the player does elsewhere (finishes, leaves the queue) shows here too
  useEffect(() => { window.addEventListener("links:listen-changed", load); return () => window.removeEventListener("links:listen-changed", load); }, [load]);

  if (!view) return null;
  const here = player.current?.link_id === linkId;
  const ready = view.status === "done", failed = view.status === "failed";
  const position = here ? player.time : view.position_s || 0;
  const listen = async () => { await player.play(linkId); load(); };
  const fromStart = async () => { await player.play(linkId, { restart: true }); load(); };
  const later = async () => {
    const out = await run(() => (view.queued ? api.listen.queueRemove(linkId) : api.listen.queueAdd(linkId)), view.queued ? L("Fuera de la cola de escucha", "Out of the listening queue") : L("En la cola de escucha", "In the listening queue"));
    if (out) { player.refreshQueue(); load(); }
  };
  const regenerate = async () => { if (await run(() => api.listen.start(linkId, { regenerate: true }), L("Generando el audio de nuevo", "Making the audio again"))) load(); };
  const remove = async () => {
    setConfirm(false);
    if (here) await player.close();
    if (await run(() => api.listen.remove(linkId), L("Audio borrado", "Audio deleted"))) { player.refreshQueue(); load(); }
  };
  const playing = here && player.playing;
  const label = playing ? L("Pausar", "Pause") : active ? `${Math.round((view.progress || 0) * 100)} %` : failed ? L("Reintentar el audio", "Retry the audio") : ready && position > 1 ? L(`Seguir en ${clock(position)}`, `Resume at ${clock(position)}`) : L("Escuchar", "Listen");
  const hint = failed ? view.error : active ? L("Preparando el audio", "Preparing the audio") : ready ? [view.duration, `${L("voz", "voice")} ${view.voice}`, view.source === "video_digest" && L("lee el resumen del vídeo", "reads the video's summary"), view.stale && L("el texto ha cambiado desde entonces", "the text has changed since")].filter(Boolean).join(", ") : "";

  return (
    <span className="fila junta escucha" data-testid="listen-panel" data-status={view.status}>
      <button type="button" className={`h-btn ${failed ? "mal" : ""}`} title={hint || undefined} aria-label={label} disabled={busy || active} data-testid="listen-play" onClick={ready && here ? player.toggle : listen}><Ic n={playing ? "pausa" : "escuchar"} /><span className="corta">{label}</span></button>
      <Menu className="h-btn h-btn-i flecha" label={L("Más de escuchar", "More about listening")} items={[
        ...(ready && position > 1 ? [{ label: L("Desde el principio", "From the start"), icon: "volver", onSelect: fromStart }] : []),
        { label: view.queued ? L("Quitar de Escuchar después", "Remove from Listen later") : L("Escuchar después", "Listen later"), icon: "todo", onSelect: later },
        ...(ready ? [{ label: view.stale ? L("Volver a generar: el texto ha cambiado", "Make it again: the text changed") : L("Volver a generar", "Make it again"), icon: "historial", onSelect: regenerate }] : []),
        ...(ready || failed ? [null, { label: L("Borrar audio", "Delete audio"), danger: true, onSelect: () => setConfirm(true) }] : [])]}><Ic n="abajo" /></Menu>
      <ConfirmDialog open={confirm} title={L("¿Borrar el audio?", "Delete the audio?")} text={L("Se borra también por dónde ibas. La página se queda.", "Where you were goes too. The page stays.")} confirmLabel={L("Borrar", "Delete")} onConfirm={remove} onCancel={() => setConfirm(false)} />
    </span>
  );
}
