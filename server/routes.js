// REST routes for the UI. Bodies are zod-validated in the domain modules;
// errors bubble to the shared error handler in app.js as { error }.
import * as links from "./links.js";
import * as highlights from "./highlights.js";
import { mapSite } from "./sitemap.js";
import { mapInput, startCrawl, getCrawl, listCrawls, cancelCrawl, resumeCrawl, deleteCrawl } from "./sitecrawl.js";
import { fileCollection } from "./collection-document.js";
import { collections, getCollection, createCollection, editCollection, deleteCollection, changeCollection } from "./reading-collections.js";
import { contextPack } from "./context-pack.js";
import { findInReading } from "./reading-search.js";
import { readingReferences, linkReadingReference, unlinkReadingReference, findFamilyReferences } from "./reading-references.js";
import { readingQueue, changeReadingQueue, queuedReading } from "./reading-queue.js";
import { readingPoint, latestReadingPoints, setReadingPoint, clearReadingPoint } from "./reading-points.js";
import { receiveFamilyReading, familyReadingReceipt, familyReadingOrigins } from "./family-readings.js";
import { savedSearches, saveSearch, removeSearch } from "./saved-searches.js";
import { runImport } from "./imports.js";
import { enqueueFetch } from "./fetcher.js";
import { renderSharePage } from "./share.js";
import { manifest, serviceWorker } from "./manifest.js";
import { dataDir } from "./db.js";
import * as watches from "./watches.js";
import { changedCount } from "./page-versions.js";
import * as family from "./hoard-link.js";
import { highlightsToCards } from "./cards.js";
import { videoSummary } from "./videoinsight.js";
import { articleSource } from "./article-source.js";
import { linkPreview } from "./link-preview.js";
import { askLink } from "./article-questions.js";
import { publishReading } from "./reading-memory.js";
import { deliveryInput, deliveryTargets, readingDeliveries, sendDelivery, retryDelivery } from "./reading-deliveries.js";
import { readingPassages, addReadingPassage, removeReadingPassage } from "./reading-passages.js";
import { fileReading } from "./reading-document.js";
import { resurface, resurfaceSettings, setResurfaceSettings } from "./resurface.js";
import { digestBusy } from "./videodigest.js";
import * as knowledge from "./mopple-read.js"; // the knowledge flag and its status block

const notFound = (res) => res.status(404).json({ error: "No existe." });

/** The background work in progress, for /api/health: a supervisor reads it before restarting the app. */
const busy = () => {
  const digest = digestBusy();
  return { digest, working: Boolean(digest.running) || digest.queued > 0 };
};

export function installRoutes(app, { version, dataDirConfigured }) {
  app.get("/api/health", (req, res) => {
    // busy: the work in progress, so a supervisor (the Hub) does not restart the app in the middle of it
    res.json({ service: "links-hoard", version, dataDirConfigured, busy: busy(), hoard_link: family.healthBlock(), knowledge: knowledge.summary() });
  });

  app.get("/api/state", (req, res) => {
    res.json({
      stats: links.stats(),
      tags: links.listTags(),
      sites: links.listSites(),
      ftsEnabled: links.listLinks({ limit: 1 }).ftsEnabled,
      watches: watches.stats(),
      changed: changedCount(),
      dataDir: dataDir(),
      version,
    });
  });

  // Watches (feeds, GitHub repositories, pages checked on a schedule)
  app.get("/api/watches", (req, res) => res.json({ watches: watches.listWatches(), stats: watches.stats() }));
  app.post("/api/watches", async (req, res, next) => {
    try {
      const out = await watches.addWatch(req.body || {});
      res.status(out.existing ? 200 : 201).json(out);
    } catch (e) { next(e); }
  });
  app.patch("/api/watches/:id", (req, res) => res.json(watches.updateWatch(req.params.id, req.body || {})));
  app.delete("/api/watches/:id", (req, res) => res.json({ ok: true, removed: watches.removeWatch(req.params.id) }));
  app.post("/api/watches/:id/check", async (req, res, next) => {
    try { res.json(await watches.checkWatch(req.params.id)); } catch (e) { next(e); }
  });
  app.post("/api/watches/list-preview", async (req, res, next) => {
    try { res.json(await watches.previewList(req.body || {})); } catch (e) { next(e); }
  });
  app.post("/api/watches/check", async (req, res, next) => {
    try { res.json({ results: await watches.checkDue() }); } catch (e) { next(e); }
  });
  app.get("/api/watch-items", (req, res) => res.json({ items: watches.listItems({
    watch_id: req.query.watch_id || null, since: req.query.since || null, unread: req.query.unread === "1" || req.query.unread === "true",
    limit: Number(req.query.limit || 50) }) }));
  app.post("/api/watch-items/:id/dismiss", (req, res) => res.json(watches.dismissItem(req.params.id, true)));
  app.post("/api/watch-items/:id/undismiss", (req, res) => res.json(watches.dismissItem(req.params.id, false)));

  app.get("/api/saved-searches", (req, res) => res.json(savedSearches()));
  app.post("/api/saved-searches", (req, res) => res.json(saveSearch(req.body || {})));
  app.delete("/api/saved-searches/:id", (req, res) => res.json(removeSearch(req.params.id)));

  app.post("/api/family/readings", (req, res) => res.json(receiveFamilyReading(req.body || {})));
  app.get("/api/family/readings/:requestId", (req, res) => res.json(familyReadingReceipt(req.params.requestId)));

  app.get("/api/collections", (req, res) => res.json(collections()));
  app.post("/api/collections", (req, res) => res.status(201).json(createCollection(req.body || {})));
  app.get("/api/collections/:id", (req, res) => {
    const result = getCollection(req.params.id);
    return result ? res.json(result) : notFound(res);
  });
  app.patch("/api/collections/:id", (req, res) => {
    const result = editCollection(req.params.id, req.body || {});
    return result ? res.json(result) : notFound(res);
  });
  app.delete("/api/collections/:id", (req, res) => res.json(deleteCollection(req.params.id)));
  app.post("/api/collections/:id/document", async (req, res, next) => {
    try {
      const result = await fileCollection(req.params.id);
      return result ? res.json(result) : notFound(res);
    } catch (error) { next(error); }
  });

  app.post("/api/context-pack", (req, res) => {
    const result = contextPack(req.body || {});
    return result ? res.json(result) : notFound(res);
  });

  app.post("/api/collections/:id/entries", (req, res) => {
    const result = changeCollection(req.params.id, req.body || {});
    return result ? res.json(result) : notFound(res);
  });

  app.get("/api/links/:id/find", (req, res) => {
    const link = links.getLink(req.params.id);
    return link ? res.json(findInReading(link, req.query)) : notFound(res);
  });

  app.get("/api/family/references", async (req, res, next) => {
    try { res.json(await findFamilyReferences(req.query.q)); } catch (error) { next(error); }
  });
  app.get("/api/links/:id/references", (req, res) => {
    if (!links.getLink(req.params.id)) return notFound(res);
    return res.json(readingReferences(req.params.id));
  });
  app.put("/api/links/:id/references", (req, res) => {
    if (!links.getLink(req.params.id)) return notFound(res);
    return res.json(linkReadingReference(req.params.id, req.body || {}));
  });
  app.delete("/api/links/:id/references/:ref", (req, res) => res.json(unlinkReadingReference(req.params.id, req.params.ref)));

  app.get("/api/reading-queue", (req, res) => res.json(readingQueue()));
  app.post("/api/reading-queue", (req, res) => {
    const result = changeReadingQueue(req.body || {});
    return result ? res.json(result) : notFound(res);
  });

  app.get("/api/reading-points", (req, res) => res.json(latestReadingPoints()));
  app.put("/api/links/:id/reading-point", (req, res) => {
    const link = links.getLink(req.params.id);
    const point = link && setReadingPoint(link, req.body?.paragraph_id);
    return point ? res.json({ point }) : notFound(res);
  });
  app.delete("/api/links/:id/reading-point", (req, res) => {
    if (!links.getLink(req.params.id)) return notFound(res);
    return res.json(clearReadingPoint(req.params.id));
  });

  // Links
  app.get("/api/links", (req, res) => res.json(links.listLinks(req.query)));

  app.get("/api/links/:id/preview", (req, res) => {
    const link = links.getLink(req.params.id);
    return link ? res.json(linkPreview(link)) : notFound(res);
  });

  app.get("/api/links/:id", (req, res) => {
    const link = links.getLink(req.params.id);
    if (!link) return notFound(res);
    const article = articleSource(link);
    res.json({ ...link, family_origins: familyReadingOrigins(link.id), queued_reading: queuedReading(link.id), reading_point: readingPoint(link, article), article_source: article, highlights: highlights.listHighlights(link.id), video: videoSummary(link.id) });
  });

  app.post("/api/links/:id/document", async (req, res, next) => {
    try {
      const link = links.getLink(req.params.id);
      if (!link) return notFound(res);
      res.json(await fileReading(link));
    } catch (error) { next(error); }
  });

  app.post("/api/links/:id/publish", async (req, res, next) => {
    try {
      if (!links.getLink(req.params.id)) return notFound(res);
      res.json(await publishReading(req.params.id));
    } catch (error) { next(error); }
  });

  app.get("/api/links/:id/passages", (req, res) => {
    if (!links.getLink(req.params.id)) return notFound(res);
    return res.json(readingPassages(req.params.id));
  });
  app.post("/api/links/:id/passages", (req, res) => {
    const link = links.getLink(req.params.id);
    const result = link && addReadingPassage(link, req.body || {});
    return result ? res.json(result) : notFound(res);
  });
  app.delete("/api/links/:id/passages/:passageId", (req, res) => {
    if (!links.getLink(req.params.id)) return notFound(res);
    return res.json(removeReadingPassage(req.params.id, req.params.passageId));
  });

  app.get("/api/passage-delivery-targets", async (req, res, next) => {
    try { res.json(await deliveryTargets(req.query.app)); } catch (error) { next(error); }
  });
  app.get("/api/links/:id/passage-deliveries", (req, res) => {
    if (!links.getLink(req.params.id)) return notFound(res);
    return res.json(readingDeliveries(req.params.id));
  });
  app.post("/api/links/:id/passage-deliveries", async (req, res, next) => {
    try {
      const link = links.getLink(req.params.id);
      if (!link) return notFound(res);
      return res.json(await sendDelivery(link, deliveryInput.parse(req.body || {})));
    } catch (error) { next(error); }
  });
  app.post("/api/links/:id/passage-deliveries/:delivery/retry", async (req, res, next) => {
    try {
      const result = await retryDelivery(req.params.id, req.params.delivery);
      return result ? res.json(result) : notFound(res);
    } catch (error) { next(error); }
  });

  app.post("/api/links/:id/ask", async (req, res, next) => {
    try { res.json(await askLink(req.params.id, req.body || {})); } catch (e) { next(e); }
  });

  app.post("/api/links/batch", (req, res) => res.json(links.updateLinkBatch(req.body || {})));

  app.post("/api/links", (req, res) => {
    const { link, existing } = links.createLink(req.body || {});
    if (!existing) enqueueFetch(link.id, link.url);
    res.status(existing ? 200 : 201).json({ ...link, existing, uri: `hoard://links/link/${link.id}` });
  });

  app.patch("/api/links/:id", (req, res) => {
    const out = links.updateLink(req.params.id, req.body || {});
    return out ? res.json(out) : notFound(res);
  });

  app.delete("/api/links/:id", (req, res) => res.json({ ok: links.deleteLink(req.params.id) }));

  app.post("/api/links/:id/read", (req, res) => {
    const out = links.markRead(req.params.id, true);
    return out ? res.json(out) : notFound(res);
  });
  app.post("/api/links/:id/unread", (req, res) => {
    const out = links.markRead(req.params.id, false);
    return out ? res.json(out) : notFound(res);
  });
  app.post("/api/links/:id/archive", (req, res) => {
    const archived = req.body?.archived !== false;
    const out = links.setArchived(req.params.id, archived);
    return out ? res.json(out) : notFound(res);
  });
  app.post("/api/links/:id/favorite", (req, res) => {
    const favorite = req.body?.favorite !== false;
    const out = links.setFavorite(req.params.id, favorite);
    return out ? res.json(out) : notFound(res);
  });
  app.post("/api/links/:id/refetch", async (req, res) => {
    const link = links.getLink(req.params.id);
    if (!link) return notFound(res);
    const pending = links.markFetchPending(link.id);
    enqueueFetch(link.id, link.url);
    res.json(pending);
  });

  // Save a whole site or section: map (discover URLs) and crawl (background job)
  app.post("/api/site/map", async (req, res, next) => {
    try { res.json(await mapSite(mapInput.parse(req.body || {}))); } catch (e) { next(e); }
  });
  app.get("/api/crawls", (req, res) => res.json({ crawls: listCrawls() }));
  app.post("/api/crawls", (req, res, next) => {
    try { res.status(201).json(startCrawl(req.body || {})); } catch (e) { next(e); }
  });
  app.get("/api/crawls/:id", (req, res) => {
    const job = getCrawl(req.params.id, { results: true });
    return job ? res.json(job) : notFound(res);
  });
  app.post("/api/crawls/:id/cancel", (req, res) => {
    const job = cancelCrawl(req.params.id);
    return job ? res.json(job) : notFound(res);
  });
  app.post("/api/crawls/:id/resume", (req, res) => {
    const job = resumeCrawl(req.params.id);
    return job ? res.json(job) : notFound(res);
  });
  // removes the job record only; the links it saved stay in the library (409 while it runs)
  app.delete("/api/crawls/:id", (req, res, next) => {
    try {
      const out = deleteCrawl(req.params.id);
      return out ? res.json(out) : notFound(res);
    } catch (e) { next(e); }
  });

  // Highlights
  app.get("/api/highlights", (req, res) => res.json(highlights.searchHighlights(req.query)));
  app.get("/api/links/:id/highlights", (req, res) => {
    if (!links.getLink(req.params.id)) return notFound(res);
    res.json(highlights.listHighlights(req.params.id));
  });
  app.post("/api/links/:id/highlights", (req, res) => {
    res.status(201).json(highlights.addHighlight(req.params.id, req.body || {}));
  });
  // One highlight by id (its link included): how a hoard://links/highlight/<id> URI finds the reader it belongs to.
  app.get("/api/highlights/:id", (req, res) => {
    const out = highlights.getHighlight(req.params.id);
    return out ? res.json(out) : notFound(res);
  });
  app.patch("/api/highlights/:id", (req, res) => {
    const out = highlights.updateHighlight(req.params.id, req.body || {});
    return out ? res.json(out) : notFound(res);
  });
  app.delete("/api/highlights/:id", (req, res) => res.json({ ok: highlights.deleteHighlight(req.params.id) }));

  // Highlights to Hypatia flashcards (through the hub). Always 200: `status` says what happened (ok, nothing_new, hub_down, …).
  app.post("/api/highlights/:id/to-cards", async (req, res, next) => {
    try { res.json(await highlightsToCards({ highlight_id: req.params.id, deck: req.body?.deck || undefined })); } catch (e) { next(e); }
  });
  app.post("/api/links/:id/cards", async (req, res, next) => {
    try {
      if (!links.getLink(req.params.id)) return notFound(res);
      res.json(await highlightsToCards({ link_id: req.params.id, deck: req.body?.deck || undefined, resend: req.body?.resend === true }));
    } catch (e) { next(e); }
  });
  app.post("/api/cards/from-highlights", async (req, res, next) => {
    try {
      const b = req.body || {};
      res.json(await highlightsToCards({ link_id: b.link_id, since: b.since, deck: b.deck || undefined, resend: b.resend === true }));
    } catch (e) { next(e); }
  });

  // "Para leer hoy"
  app.get("/api/resurface", (req, res, next) => {
    try { res.json(resurface(req.query.count ? Number(req.query.count) : resurfaceSettings().count)); } catch (e) { next(e); }
  });
  app.get("/api/settings", (req, res) => res.json({ resurface: resurfaceSettings(), knowledge: knowledge.summary() }));
  app.post("/api/settings", (req, res, next) => {
    try {
      // knowledge: { backend?: "local" | "shadow" | "mopple", match?: "strict" | "semantic" }, validated before anything is stored
      if (req.body?.knowledge !== undefined) knowledge.setKnowledge(req.body.knowledge);
      res.json({ resurface: req.body?.resurface ? setResurfaceSettings(req.body.resurface) : resurfaceSettings(), knowledge: knowledge.summary() });
    } catch (e) { next(e); }
  });

  // Facets
  app.get("/api/tags", (req, res) => res.json(links.listTags()));
  app.get("/api/sites", (req, res) => res.json(links.listSites()));

  // Import
  app.post("/api/import", (req, res) => res.status(201).json(runImport(req.body || {})));

  // Digest
  app.get("/api/digest", (req, res) => {
    res.json(links.digestSince(req.query.since || "7d"));
  });

  // PWA share target + bookmarklet endpoint, and manifest/service worker.
  app.get("/share", async (req, res) => {
    const url = req.query.url || req.query.text || "";
    const title = req.query.title || "";
    res.set("Content-Type", "text/html; charset=utf-8");
    if (!url) return res.send(renderSharePage({ ok: false, message: "Falta la URL." }));
    try {
      const { link, existing } = links.createLink({ url, tags: [], note: "", source: "share" });
      if (title && !existing) links.updateLink(link.id, { title });
      if (!existing) enqueueFetch(link.id, link.url);
      res.send(renderSharePage({ ok: true, existing, link }));
    } catch (error) {
      res.send(renderSharePage({ ok: false, message: error.message }));
    }
  });
  app.get("/manifest.webmanifest", (req, res) => {
    res.set("Content-Type", "application/manifest+json");
    res.send(JSON.stringify(manifest()));
  });
  app.get("/sw.js", (req, res) => {
    res.set("Content-Type", "application/javascript");
    res.send(serviceWorker());
  });
}
