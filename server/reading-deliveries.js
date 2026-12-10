import { createHash } from "node:crypto";
import { z } from "zod";
import { db } from "./db.js";
import { articleSource } from "./article-source.js";
import { readingPassages } from "./reading-passages.js";
import * as family from "./hoard-link.js";

const operations = { hypatia: "study_import_passages", darwin: "discovery_from_evidence" };
const ref = z.object({ uri: z.string(), revision: z.string(), locator: z.string().optional() });
export const deliveryInput = z.object({
  app: z.enum(["hypatia", "darwin"]),
  project: ref,
  scope: z.object({ sphere: z.string(), project: z.string().optional(), world: z.string().optional() }),
  notebook: ref.optional(),
  claim: z.string().trim().optional(),
});

const fingerprint = (value) => createHash("sha256").update(JSON.stringify(value)).digest("hex");

function target(app, kind, item) {
  const name = item.name || item.id;
  const revision = String(item.revision || item.updatedAt || item.updated ||
    fingerprint({ id: item.id, name, created: item.created, sphere: item.sphere, goal: item.goal, state: item.state }));
  return { id: item.id, name, reference: { uri: `hoard://${app}/${kind}/${encodeURIComponent(item.id)}`, revision } };
}

export async function deliveryTargets(app) {
  const [atlas, study] = await Promise.all([
    family.call("atlas", "atlas_projects", { state: "active" }, { timeoutMs: 5000 }),
    app === "hypatia" ? family.call("hypatia", "subjects_list", {}, { timeoutMs: 5000 }) : null,
  ]);
  return {
    projects: atlas.ok && Array.isArray(atlas.result?.projects)
      ? atlas.result.projects.map((project) => ({ ...target("atlas", "project", project), sphere: project.sphere || "personal" })) : null,
    notebooks: study?.ok && Array.isArray(study.result?.subjects)
      ? study.result.subjects.map((subject) => target("hypatia", "subject", subject)) : null,
  };
}

function deliveryRow(linkId, requestId) {
  return db().prepare("SELECT * FROM reading_passage_deliveries WHERE link_id = ? AND request_id = ?").get(linkId, requestId);
}

function receipt(row) {
  const { payload } = JSON.parse(row.envelope);
  return { app: row.app, ...JSON.parse(row.response), passage_count: (payload.passages || payload.evidence).length };
}

export function readingDeliveries(linkId) {
  return { items: db().prepare(
    "SELECT app, envelope, response FROM reading_passage_deliveries WHERE link_id = ? ORDER BY rowid DESC",
  ).all(linkId).map(receipt) };
}

async function deliver(row, checkReceipt) {
  const previous = receipt(row);
  if (previous.status === "done") return previous;
  const envelope = JSON.parse(row.envelope);
  let reply;
  if (checkReceipt) {
    const recovered = await family.call(row.app, "family_delivery_get", { request_id: row.request_id }, { timeoutMs: 5000 });
    if (recovered.ok && ["done", "pending"].includes(recovered.result?.status)) reply = recovered.result;
  }
  if (!reply) {
    const answer = await family.call(row.app, operations[row.app], envelope, { timeoutMs: 20000 });
    if (answer.ok && answer.result?.request_id === row.request_id) reply = answer.result;
    else reply = { status: "failed", request_id: row.request_id, code: "destination_unavailable", retryable: true };
  }
  db().prepare(
    "UPDATE reading_passage_deliveries SET response = ? WHERE request_id = ? AND json_extract(response, '$.status') <> 'done'",
  ).run(JSON.stringify(reply), row.request_id);
  return receipt(deliveryRow(row.link_id, row.request_id));
}

export async function sendDelivery(link, input) {
  const passages = readingPassages(link.id).items.map(({ source, excerpt }) => ({ source, excerpt }));
  if (!passages.length) return { status: "failed", code: "passages_missing", retryable: false };
  if (input.app === "hypatia" && !input.notebook) return { status: "failed", code: "notebook_missing", retryable: false };
  if (input.app === "darwin" && !input.claim) return { status: "failed", code: "claim_missing", retryable: false };
  const payload = input.app === "hypatia" ? { passages, notebook: input.notebook } : { claim: input.claim, evidence: passages };
  const body = {
    v: 1, flow_id: `links:${link.id}`,
    origin: { uri: `hoard://links/link/${link.id}`, revision: articleSource(link).version },
    scope: input.scope, project: input.project, payload,
  };
  const requestId = fingerprint({ app: input.app, body });
  const envelope = { ...body, request_id: requestId };
  const initial = { status: "pending", request_id: requestId };
  const insert = db().prepare(
    "INSERT OR IGNORE INTO reading_passage_deliveries (request_id, link_id, app, envelope, response) VALUES (?, ?, ?, ?, ?)",
  ).run(requestId, link.id, input.app, JSON.stringify(envelope), JSON.stringify(initial));
  return deliver(deliveryRow(link.id, requestId), insert.changes === 0);
}

export async function retryDelivery(linkId, requestId) {
  const row = deliveryRow(linkId, requestId);
  return row ? deliver(row, true) : null;
}
