// A saved job posting becomes an application in the job tracker, keeping this link as its source.
// The tracker answers with the application's address; sending the same link again reuses that application.
import * as links from "./links.js";
import * as family from "./hoard-link.js";

export const linkRef = (link) => ({ uri: `hoard://links/link/${link.id}`, revision: String(link.saved_at || link.id) });

export function offerOf(link, { title, company } = {}) {
  return {
    title: String(title || link.title || link.url).trim().slice(0, 300),
    company: String(company ?? link.site ?? "").trim().slice(0, 300),
    url: link.url,
    description: String(link.excerpt || link.notes || "").slice(0, 60000),
    source: "links",
  };
}

export async function linkToApplication({ link_id, url, title, company, project } = {}) {
  const link = link_id ? links.getLink(link_id) : url ? links.getLinkByUrl(url) : null;
  if (!link) return { ok: false, status: "unknown_link" };
  const origin = linkRef(link);
  const offer = offerOf(link, { title, company });
  const request = {
    v: 1, request_id: `links:${link.id}:${origin.revision}:${offer.title}:${offer.company}`, flow_id: `links:${link.id}`,
    origin, scope: { sphere: "personal" }, ...(project ? { project } : {}), payload: { offer },
  };
  const res = await family.call("jobhunter", "application_capture_offer", request, { timeoutMs: 15000 });
  const reply = res?.ok ? res.result : null;
  if (!reply || reply.status !== "done" || !reply.result?.uri) {
    return { ok: false, status: res?.status === null ? "hub_down" : reply?.code || "jobhunter_unavailable", retryable: !reply || reply.retryable !== false };
  }
  return { ok: true, status: "done", application: reply.result, existing: Boolean(reply.details?.existing), source: origin };
}
