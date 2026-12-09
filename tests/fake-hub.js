// A stand-in for the Hoard Link hub: the events this app posts and the tool calls it proxies to other apps.
import http from "node:http";

export async function startFakeHub() {
  const state = {
    events: [],     // posted to /api/events: { type, source, data }
    calls: [],      // proxy calls: { app, tool, arguments }
    tools: {},      // "app.tool" -> (arguments) => result, or { __error: { status, error } }
    apps: {},       // app id -> what GET /api/apps/<id> answers ({ state, url, tools? }); POST /api/apps/<id>/start marks it running
    started: [],    // app ids the caller asked the hub to start
    emitStatus: 200,
  };
  const server = http.createServer((req, res) => {
    let raw = "";
    req.on("data", (c) => { raw += c; });
    req.on("end", () => {
      const url = new URL(req.url, "http://hub");
      let body = {};
      try { body = raw ? JSON.parse(raw) : {}; } catch { body = {}; }
      const send = (status, payload) => { res.writeHead(status, { "Content-Type": "application/json" }); res.end(JSON.stringify(payload)); };
      if (req.method === "POST" && url.pathname === "/api/events") {
        if (state.emitStatus !== 200) return send(state.emitStatus, { error: "nope" });
        state.events.push(body);
        return send(200, { ok: true });
      }
      const one = url.pathname.match(/^\/api\/apps\/([^/]+)(\/start)?$/);
      if (one && (req.method === "GET" || one[2])) {
        const app = state.apps[one[1]];
        if (!app) return send(404, { ok: false, error: "unknown app" });
        if (one[2]) { state.started.push(one[1]); app.state = "running"; return send(200, { ok: true, ready: true }); }
        return send(200, { id: one[1], ...app });
      }
      // The tool catalogue of an app that runs (or is served by the app that absorbed it): its `tools` plus the proxied ones.
      // The shared package counts an absorbed identity ("foreign") as a live service only when this lists the service's tools.
      const catalogue = url.pathname.match(/^\/api\/apps\/([^/]+)\/tools$/);
      if (req.method === "GET" && catalogue) {
        const id = catalogue[1];
        const app = state.apps[id];
        if (!app) return send(404, { ok: false, error: "unknown app" });
        if (!["running", "foreign"].includes(app.state)) return send(409, { ok: false, code: "not_running", error: `${id} is not running` });
        const names = new Set([...(app.tools || []), ...Object.keys(state.tools).filter((k) => k.startsWith(`${id}.`)).map((k) => k.slice(id.length + 1))]);
        return send(200, { app: id, tools: [...names].map((name) => ({ name })) });
      }
      const proxy = url.pathname.match(/^\/api\/apps\/([^/]+)\/call$/);
      if (req.method === "POST" && proxy) {
        const fn = state.tools[`${proxy[1]}.${body.tool}`];
        if (!fn) return send(404, { ok: false, app: proxy[1], tool: body.tool, status: 404, error: "unknown tool" });
        state.calls.push({ app: proxy[1], tool: body.tool, arguments: body.arguments });
        const result = fn(body.arguments);
        if (result && result.__error) return send(200, { ok: false, app: proxy[1], tool: body.tool, status: result.__error.status, error: result.__error.error });
        return send(200, { ok: true, app: proxy[1], tool: body.tool, status: 200, result });
      }
      return send(404, { error: "not found" });
    });
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const url = `http://127.0.0.1:${server.address().port}`;
  return {
    url, state,
    stop: () => new Promise((resolve) => server.close(resolve)),
    ofType: (type) => state.events.filter((e) => e.type === type),
  };
}

export const until = async (fn, ms = 4000) => {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() > end) throw new Error("timed out");
    await new Promise((r) => setTimeout(r, 15));
  }
};
