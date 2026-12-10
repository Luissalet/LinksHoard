import { z } from "zod";
import { db, transaction } from "./db.js";
import { createLink, updateLink } from "./links.js";
import { enqueueFetch } from "./fetcher.js";

const ref = z.object({ uri: z.string(), revision: z.string(), locator: z.string().optional() });
export const familyReadingInput = z.object({
  v: z.literal(1),
  request_id: z.string(),
  flow_id: z.string(),
  origin: ref,
  scope: z.object({ sphere: z.string(), project: z.string().optional(), world: z.string().optional() }),
  project: ref,
  payload: z.object({
    url: z.string(),
    title: z.string().optional(),
    origin_title: z.string().optional(),
    note: z.string().optional(),
  }),
});

const find = (requestId) => db().prepare("SELECT envelope, response FROM family_reading_inbox WHERE request_id = ?").get(requestId);

export function familyReadingReceipt(requestId) {
  const prior = find(requestId);
  return prior ? JSON.parse(prior.response) : { status: "missing", request_id: requestId };
}

export function receiveFamilyReading(input) {
  const envelope = familyReadingInput.parse(input);
  const serialized = JSON.stringify(envelope);
  const { request_id, payload } = envelope;
  const { response, queued } = transaction(() => {
    const prior = find(request_id);
    if (prior) return { response: prior.envelope === serialized ? JSON.parse(prior.response)
      : { status: "failed", request_id, code: "request_mismatch", retryable: false } };
    const { link, existing } = createLink({ url: payload.url, source: "family" });
    if (!existing && payload.title) updateLink(link.id, { title: payload.title.slice(0, 500) });
    const response = {
      status: "done", request_id,
      result: { uri: `hoard://links/link/${link.id}`, revision: link.saved_at }, outputs: [],
      details: { existing },
    };
    db().prepare("INSERT INTO family_reading_inbox (request_id, link_id, envelope, response) VALUES (?, ?, ?, ?)")
      .run(request_id, link.id, serialized, JSON.stringify(response));
    return { response, queued: existing ? null : link };
  });
  if (queued) enqueueFetch(queued.id, queued.url);
  return response;
}

export function familyReadingOrigins(linkId) {
  const rows = db().prepare("SELECT envelope FROM family_reading_inbox WHERE link_id = ? ORDER BY rowid DESC").all(linkId);
  const seen = new Set();
  return rows.flatMap(({ envelope }) => {
    const { origin, payload } = JSON.parse(envelope);
    const key = JSON.stringify(origin);
    if (seen.has(key)) return [];
    seen.add(key);
    return [{ ...origin, title: payload.origin_title || origin.uri, note: payload.note || "" }];
  });
}
