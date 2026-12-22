import React, { useEffect, useState } from "react";
import { api } from "../api.js";
import { L } from "../lang.js";
import { Section } from "./ui.jsx";
import { Ajuste } from "../pages/Ajustes.jsx";

/** How a video is turned into text (server/videodigest.js). Each setting is saved when it is left. */
export default function DigestSettings({ run }) {
  const [s, setS] = useState(null);
  useEffect(() => { api.videoDigest.settings().then(setS).catch(() => {}); }, []);
  if (!s) return null;
  const save = async (patch) => {
    const next = { ...s, ...patch };
    setS(next);
    const out = await run(() => api.videoDigest.saveSettings({
      export_dir: next.export_dir.trim(), download_height: Number(next.download_height), ocr: !!next.ocr, ocr_lang: next.ocr_lang,
      vision: !!next.vision, vision_max: Number(next.vision_max), sound: !!next.sound, llm: !!next.llm, summary_lang: next.summary_lang,
    }), L("Guardado", "Saved"));
    if (out) setS(out);
  };
  const check = (k, es, en, note) => <Ajuste label={L(es, en)} note={note}><input type="checkbox" className="h-int" checked={!!s[k]} onChange={(e) => save({ [k]: e.target.checked })} /></Ajuste>;
  return (
    <Section title={L("Vídeos a texto", "Videos into text")}>
      {check("ocr", "Leer el texto en pantalla", "Read the text on screen")}
      {check("llm", "Capítulos y resumen", "Chapters and summary", L("Con el modelo del Hub", "With the Hub's model"))}
      {check("sound", "Decir qué suena", "Say what it sounds like", L("Necesita Sentidos preparado", "Needs Senses set up"))}
      {check("vision", "Describir los planos", "Describe the shots", L("Si el Hub sirve un modelo que vea", "If the Hub serves a model that sees"))}
      <Ajuste label={L("Planos descritos como mucho", "Shots described at most")}><input className="h-campo num" type="number" min="0" max="400" defaultValue={s.vision_max} key={s.vision_max} onBlur={(e) => { if (Number(e.target.value) !== Number(s.vision_max)) save({ vision_max: e.target.value }); }} /></Ajuste>
      <Ajuste label={L("Calidad al descargar", "Download quality")} note={L("Más resolución, texto en pantalla más legible", "More resolution, clearer text on screen")}><select className="h-sel" value={s.download_height} onChange={(e) => save({ download_height: e.target.value })}>{[480, 720, 1080].map((h) => <option key={h} value={h}>{h}p</option>)}</select></Ajuste>
      <Ajuste label={L("Idioma del resumen", "Language of the summary")}><select className="h-sel" value={s.summary_lang} onChange={(e) => save({ summary_lang: e.target.value })}><option value="es">Español</option><option value="en">English</option></select></Ajuste>
      <Ajuste wide label={L("Dejar una copia en", "Leave a copy in")}><input className="h-campo" defaultValue={s.export_dir} key={s.export_dir} placeholder={L("Solo en la carpeta de datos", "Only in the data folder")} onBlur={(e) => { if (e.target.value.trim() !== s.export_dir) save({ export_dir: e.target.value }); }} /></Ajuste>
    </Section>
  );
}
