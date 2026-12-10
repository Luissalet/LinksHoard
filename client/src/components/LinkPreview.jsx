import React, { useEffect, useState } from "react";
import { api } from "../api.js";
import { useAction } from "./ui.jsx";

export default function LinkPreview({ id, en, notify, onOpen }) {
  const [attempt, setAttempt] = useState(0);
  const [preview, setPreview] = useState(null);
  const [failed, setFailed] = useState(false);
  const [copy] = useAction(notify);
  const t = (english, spanish) => en ? english : spanish;

  useEffect(() => {
    let active = true;
    api.links.preview(id).then((result) => {
      if (active) setPreview(result);
    }).catch(() => {
      if (active) setFailed(true);
    });
    return () => { active = false; };
  }, [id, attempt]);

  const retry = () => {
    setFailed(false);
    setAttempt((value) => value + 1);
  };

  return (
    <div id={`link-preview-${id}`} className="min-w-0 basis-full rounded-lg border border-[var(--line)] bg-[var(--panel)] p-3">
      {failed ? (
        <div className="flex flex-wrap items-center gap-2" role="alert">
          <span className="help">{t("Could not load the preview.", "No se ha podido cargar la vista previa.")}</span>
          <button type="button" className="btn btn-sm" onClick={retry}>{t("Retry", "Reintentar")}</button>
        </div>
      ) : !preview ? (
        <p className="help" role="status">{t("Loading preview…", "Cargando vista previa…")}</p>
      ) : (
        <>
          {preview.paragraphs.length > 0 ? (
            <div className="space-y-2 break-words text-sm">
              {preview.paragraphs.map((text, index) => <p key={index}>{text}</p>)}
            </div>
          ) : (
            <p className="help" role="status">
              {preview.fetch_status === "pending" ? t("The text is still being downloaded.", "El texto aún se está descargando.")
                : preview.fetch_status === "failed" ? t("The text could not be downloaded.", "No se ha podido descargar el texto.")
                : t("This link has no saved text.", "Este enlace no tiene texto guardado.")}
            </p>
          )}
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" className="btn btn-sm" onClick={onOpen}>{t("Open reader", "Abrir lector")}</button>
            <button type="button" className="btn btn-sm" onClick={() => copy(
              () => navigator.clipboard.writeText(preview.uri), t("Address copied.", "Dirección copiada."),
            )}>{t("Copy address", "Copiar dirección")}</button>
          </div>
        </>
      )}
    </div>
  );
}
