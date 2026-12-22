import React from "react";
import LinkList from "../components/LinkList.jsx";
import ReadingQueue from "../components/ReadingQueue.jsx";
import ContinueReading from "../components/ContinueReading.jsx";
import ReadToday from "../components/ReadToday.jsx";

export default function Bandeja() {
  return <LinkList title="Bandeja" description="Lo que has guardado y aún no has leído." state="unread" showSave before={<><ReadingQueue /><ContinueReading /><ReadToday /></>} />;
}
