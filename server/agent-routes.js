// /api/agent/* - the bridge used by server/mcp.js and by the family hub. The two routes (tool list and call, Bearer token, result cap,
// one error envelope, the agent.call audit event) are makeAgentRoutes of hoard-commons/express.js; the token file is the shared
// readOrCreateToken, so it stays the same across restarts and a bridge that is already running keeps working.
//
// Answers are capped at CAP_BYTES of JSON. A list answer ({ items: [...] }) that would not fit is cut first, item by item, by the shared
// fitItems of makeAgentRoutes (every tool carries a `fitItems` setting, fitSpec), and says so plainly: `truncated: true`, `returned`,
// `total`, and for the tools that page the argument and value that fetch the rest (`next_offset` / `next_cursor` plus a `hint`), so an
// assistant never mistakes the first part for everything.
import path from "node:path";
import { z } from "zod";
import { TOOLS, AGENT_INSTRUCTIONS } from "./agent-tools.js";
import { makeAgentRoutes } from "./hoard-commons/express.js";
import { readOrCreateToken } from "./hoard-commons/server.js";
import * as family from "./hoard-link.js";

export const CAP_BYTES = 20000; // the shared default of makeAgentRoutes
// the caller says how long a context pack may be (budget_tokens), so the cap would only break what it asked for
export const OWN_BUDGET = ["context_pack"];
// tool -> the argument that skips results, and the answer field that gives its next value
export const PAGING = {
  search_links: { arg: "offset", next: "next_offset" },
  list_links: { arg: "cursor", next: "next_cursor" },
  search_highlights: { arg: "cursor", next: "next_cursor" },
  find_in_reading: { arg: "cursor", next: "next_cursor" },
};

/** A tool's `fitItems` setting for makeAgentRoutes: its `items` list, with the paging argument of the tools that page. */
export const fitSpec = (name) => ({ keys: "items", paging: PAGING[name] ?? null });

/** The bearer token of this data folder: <DATA_DIR>/mcp-token, created once and then kept. */
export const loadToken = (dataDir) => readOrCreateToken(path.join(dataDir, "mcp-token"));

export function installAgentRoutes(app, { token, proposals = null }) {
  const tools = TOOLS.map((tool) => ({ ...tool, fitItems: fitSpec(tool.name) }));
  makeAgentRoutes({ app: "links", tools, z, token, capLimit: CAP_BYTES, uncappedTools: OWN_BUDGET, instructions: AGENT_INSTRUCTIONS, recordCall: family.recordCall, proposals }).install(app);
}
