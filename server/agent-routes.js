// /api/agent/* - the bridge used by server/mcp.js and by the family hub. The two routes (tool list and call, Bearer token, result cap,
// one error envelope, the agent.call audit event) are makeAgentRoutes of hoard-commons/express.js; the token file is the shared
// readOrCreateToken, so it stays the same across restarts and a bridge that is already running keeps working.
//
// Answers are capped at CAP_BYTES of JSON. A list answer ({ items: [...] }) that would not fit is cut here first, item by item, and says
// so plainly: `truncated: true`, `returned`, `total`, and for the tools that page the argument and value that fetch the rest
// (`next_offset` / `next_cursor` plus a `hint`), so an assistant never mistakes the first part for everything.
import path from "node:path";
import { z } from "zod";
import { TOOLS, AGENT_INSTRUCTIONS } from "./agent-tools.js";
import { makeAgentRoutes } from "./hoard-commons/express.js";
import { readOrCreateToken } from "./hoard-commons/server.js";
import * as family from "./hoard-link.js";

export const CAP_BYTES = 20000; // the shared default of makeAgentRoutes
const PAGE_BUDGET = CAP_BYTES - 1500; // room for the notice and the shared cap's own margin
// tool -> the argument that skips results, and the answer field that gives its next value
export const PAGING = { search_links: { arg: "offset", next: "next_offset" }, list_links: { arg: "cursor", next: "next_cursor" } };

const sizeOf = (value) => Buffer.byteLength(JSON.stringify(value) ?? "null", "utf8");

/** Cut a list answer that would not fit in `budget` bytes to the items that do, and say so (see the file header). Other answers pass. */
export function fitItems(name, args, result, budget = PAGE_BUDGET) {
  if (!result || typeof result !== "object" || Array.isArray(result) || !Array.isArray(result.items)) return result;
  if (sizeOf(result) <= budget) return result;
  const paging = PAGING[name];
  const start = paging ? Math.max(0, Math.trunc(Number(args?.[paging.arg])) || 0) : 0;
  const total = Number.isInteger(result.total) ? result.total : start + result.items.length;
  let used = sizeOf({ ...result, items: [] }) + 600; // the notice below
  const kept = [];
  for (const item of result.items) {
    const n = sizeOf(item) + 1;
    if (kept.length && used + n > budget) break;
    kept.push(item);
    used += n;
  }
  const out = { ...result, items: kept, truncated: true, returned: kept.length, total };
  const next = start + kept.length;
  if (paging) {
    out[paging.next] = next < total ? next : null;
    out.hint = `Answer cut to fit ${CAP_BYTES / 1000} KB: ${kept.length} of ${total} results returned (from ${start}). `
      + `Call ${name} again with the same arguments and ${paging.arg}: ${next} for the next ones, or a smaller limit.`;
  } else {
    out.hint = `Answer cut to fit ${CAP_BYTES / 1000} KB: ${kept.length} of ${result.items.length} items returned. Use a smaller limit or narrower filters to see the rest.`;
  }
  return out;
}

/** The bearer token of this data folder: <DATA_DIR>/mcp-token, created once and then kept. */
export const loadToken = (dataDir) => readOrCreateToken(path.join(dataDir, "mcp-token"));

export function installAgentRoutes(app, { token }) {
  const index = new Map(TOOLS.map((t) => [t.name, t]));
  const callTool = async (name, args) => { // the shared default run, plus fitItems
    const tool = index.get(name);
    if (!tool) throw Object.assign(new Error(`Unknown tool: ${name}`), { status: 404, code: "unknown_tool", expose: true });
    const parsed = tool.schema && typeof tool.schema.parse === "function" ? tool.schema.parse(args ?? {}) : (args ?? {});
    return fitItems(name, parsed, await tool.run(parsed));
  };
  makeAgentRoutes({ app: "links", tools: TOOLS, z, token, callTool, capLimit: CAP_BYTES, instructions: AGENT_INSTRUCTIONS, recordCall: family.recordCall }).install(app);
}
