// Builds the Express app. server/index.js boots it; tests call createApp()
// with a temporary data directory and listen on a free port.
import express from "express";
import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { init as initDb } from "./db.js";
import { installRoutes } from "./routes.js";
import { installAgentRoutes, loadToken } from "./agent-routes.js";
import * as family from "./hoard-link.js";
import { startScheduler } from "./watches.js";
import { installMediaRoutes } from "./media-routes.js";
import { initMedia } from "./media.js";
import { initVideoInsight } from "./videoinsight.js";
import { installVideoRoutes } from "./video-routes.js";
import { installMediaViewRoutes } from "./media-view.js";
import { initVideoDigest } from "./videodigest.js";
import { initCrawls } from "./sitecrawl.js";
import { installDigestRoutes } from "./digest-routes.js";
import { initListen } from "./listen.js";
import { installListenRoutes } from "./listen-routes.js";
import { installSentidosRoutes } from "./sentidos-routes.js";
import { installFoldRoutes } from "./fold-routes.js";
import { initFolds } from "./fold.js";
import { createGuard, installSpa, installErrorHandlers } from "./hoard-commons/express.js";
import { installRelated, RELATED_PATH } from "./hoard-commons/fam-related.js";
import { getLink } from "./links.js";
import { installOpen } from "./hoard-commons/fam-open.js";
import { installProposals } from "./hoard-commons/fam-proposals.js";
import { createReadingProposals } from "./reading-proposals.js";
import { installFamilyMaterials } from "./family-materials.js";
import { installFamilyMilestones } from "./family-milestones.js";
import { installPageVersions } from "./page-versions.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const { version } = require("../package.json");

export const ROOT = path.join(__dirname, "..");
/** The memory scope of every link (the importer's rule): the related panel never asks in another one. */
export const RELATED_SCOPE = Object.freeze({ sphere: "personal" });

export function resolveDataDir(env = process.env) {
  return env.LINKS_DATA_DIR || path.join(ROOT, "data");
}

export function createApp({ dataDir, dataDirConfigured = false, serveStatic = true, allowedHosts = process.env.LINKS_ALLOWED_HOSTS } = {}) {
  initDb(dataDir);
  const token = loadToken(dataDir);
  // Hoard Link 0.4: this app on the family bus (agent.call events, calls to
  // siblings through the hub, the hoard_link block in /api/health).
  family.configure({ app: "links", dataDir });
  // Watches are checked every minute for the ones whose interval has passed (LINKS_WATCHES=0 turns it off).
  if (process.env.LINKS_WATCHES !== "0") startScheduler();
  // Media downloads: fix rows left by a previous run and re-queue the ones that never started.
  initMedia();
  // Video insight: jobs left unfinished by the last run go back to the queue.
  initVideoInsight();
  // Video digest: digests left unfinished by the last run go back to the queue.
  initVideoDigest();
  // Site crawls left running by the last run are continued (LINKS_CRAWL_RESUME=0 only marks them interrupted).
  initCrawls();
  // Escuchar: narrations left unfinished by the last run are followed again.
  initListen();
  // Plegar: generated levels left half-written by the last run are resumed the next time they are asked for.
  initFolds();

  const app = express();
  app.disable("x-powered-by");
  app.use(createGuard({ allowedHosts }));
  // the browser extension sends whole pages and documents (a PDF as base64); body-parser skips a body already parsed
  app.use(["/api/capture", "/api/agent/call"], express.json({ limit: "64mb" })); // a page as the browser shows it
  app.use(express.json({ limit: "10mb" }));
  installRoutes(app, { version, dataDirConfigured });
  installMediaRoutes(app);
  installVideoRoutes(app);
  installMediaViewRoutes(app);
  installDigestRoutes(app);
  installListenRoutes(app);
  installSentidosRoutes(app);
  installFoldRoutes(app);
  // Changes an agent proposes instead of making: kept apart until each one is kept or discarded.
  const proposals = createReadingProposals(dataDir);
  installProposals(app, proposals);
  installAgentRoutes(app, { token, proposals });
  // Related across the family (the reader's panel): every saved link lives in the personal sphere, so the scope is
  // fixed here whatever the page sends, and Links itself is left out of the answer.
  app.get(RELATED_PATH, (req, res, next) => {
    const uri = req.query.uri;
    if (typeof uri === "string" && uri.startsWith("hoard://links/link/")) {
      const row = getLink(uri.slice("hoard://links/link/".length));
      if (row) Object.assign(req.query, { title: row.title || row.site, text: "" });
    }
    next();
  });
  installRelated(app, { scope: RELATED_SCOPE, excludeApp: "links", timeoutS: 5 });
  // Family links: hoard://app/type/id in the reader, the highlights and the notes open the exact place in its app.
  installOpen(app);
  // The saved pages, highlights and collections, looked at and taken out by the rest of the family.
  installFamilyMaterials(app);
  installFamilyMilestones(app);
  installPageVersions(app);
  const DIST = path.join(ROOT, "dist");
  if (serveStatic && fs.existsSync(DIST)) installSpa(app, DIST, { express });
  else app.all(/^\/api(\/.*)?$/, (req, res) => res.status(404).json({ error: "Ruta no encontrada.", code: "not_found" }));
  installErrorHandlers(app);
  return { app, token, version, proposals };
}
