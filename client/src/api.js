// Thin fetch wrapper. Every error surfaces as an Error with the server message.
async function request(method, url, body) {
  const response = await fetch(url, {
    method,
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  let data = null;
  try { data = await response.json(); } catch { data = null; }
  if (!response.ok) throw Object.assign(new Error(data?.error || `Error ${response.status}`), { status: response.status });
  return data;
}

const qs = (params) => {
  const clean = Object.entries(params || {}).filter(([, v]) => v !== undefined && v !== null && v !== "");
  return clean.length ? `?${new URLSearchParams(clean)}` : "";
};

export const api = {
  state: () => request("GET", "/api/state"),
  collections: () => request("GET", "/api/collections"),
  collection: (id) => request("GET", `/api/collections/${id}`),
  createCollection: (data) => request("POST", "/api/collections", data),
  contextPack: (data) => request("POST", "/api/context-pack", data),
  fileCollection: (id) => request("POST", `/api/collections/${id}/document`),
  editCollection: (id, data) => request("PATCH", `/api/collections/${id}`, data),
  removeCollection: (id) => request("DELETE", `/api/collections/${id}`),
  changeCollection: (id, link, action) => request("POST", `/api/collections/${id}/entries`, { id: link, action }),
  findFamilyReferences: (q) => request("GET", `/api/family/references${qs({ q })}`),
  readingQueue: () => request("GET", "/api/reading-queue"),
  changeReadingQueue: (id, action) => request("POST", "/api/reading-queue", { id, action }),
  readingPoints: () => request("GET", "/api/reading-points"),
  savedSearches: () => request("GET", "/api/saved-searches"),
  saveSearch: (data) => request("POST", "/api/saved-searches", data),
  removeSearch: (id) => request("DELETE", `/api/saved-searches/${id}`),
  deliveryTargets: (app) => request("GET", `/api/passage-delivery-targets${qs({ app })}`),
  // A phone, or a computer that is not the Hub's, has no window to bring: the page goes there itself (hoardGestures.arrive).
  openFamily: (uri, locator) => request("POST", "/api/family/open", { uri, locator, start: true, mode: globalThis.hoardGestures?.openMode?.() }).then((answer) => {
    if (!answer?.ok || answer.opened || !answer.url || !globalThis.hoardGestures?.arrive) return answer;
    globalThis.hoardGestures.arrive(answer);
    return { ...answer, opened: true };
  }),
  links: {
    list: (filter) => request("GET", `/api/links${qs(filter)}`),
    get: (id) => request("GET", `/api/links/${id}`),
    preview: (id) => request("GET", `/api/links/${id}/preview`),
    find: (id, filter) => request("GET", `/api/links/${id}/find${qs(filter)}`),
    references: (id) => request("GET", `/api/links/${id}/references`),
    linkReference: (id, item) => request("PUT", `/api/links/${id}/references`, item),
    unlinkReference: (id, ref) => request("DELETE", `/api/links/${id}/references/${ref}`),
    setReadingPoint: (id, paragraph) => request("PUT", `/api/links/${id}/reading-point`, { paragraph_id: paragraph }),
    clearReadingPoint: (id) => request("DELETE", `/api/links/${id}/reading-point`),
    passages: (id) => request("GET", `/api/links/${id}/passages`),
    addPassage: (id, data) => request("POST", `/api/links/${id}/passages`, data),
    removePassage: (id, passage) => request("DELETE", `/api/links/${id}/passages/${passage}`),
    deliveries: (id) => request("GET", `/api/links/${id}/passage-deliveries`),
    sendPassages: (id, data) => request("POST", `/api/links/${id}/passage-deliveries`, data),
    retryDelivery: (id, delivery) => request("POST", `/api/links/${id}/passage-deliveries/${delivery}/retry`),
    fileDocument: (id) => request("POST", `/api/links/${id}/document`),
    publish: (id) => request("POST", `/api/links/${id}/publish`),
    ask: (id, data) => request("POST", `/api/links/${id}/ask`, data),
    fold: (id, lang = "es") => request("GET", `/api/links/${id}/fold?lang=${encodeURIComponent(lang)}`),
    foldStart: (id, data) => request("POST", `/api/links/${id}/fold`, data),
    translate: (id, data) => request("POST", `/api/links/${id}/translate`, data),
    translations: (id) => request("GET", `/api/links/${id}/translations`),
    create: (data) => request("POST", "/api/links", data),
    batch: (data) => request("POST", "/api/links/batch", data),
    update: (id, data) => request("PATCH", `/api/links/${id}`, data),
    remove: (id) => request("DELETE", `/api/links/${id}`),
    read: (id) => request("POST", `/api/links/${id}/read`),
    unread: (id) => request("POST", `/api/links/${id}/unread`),
    archive: (id, archived = true) => request("POST", `/api/links/${id}/archive`, { archived }),
    favorite: (id, favorite = true) => request("POST", `/api/links/${id}/favorite`, { favorite }),
    page: (id) => request("GET", `/api/links/${id}/page`),
    changes: (id, version) => request("GET", `/api/links/${id}/changes${qs({ version })}`),
    look: (id) => request("POST", `/api/links/${id}/look`),
    changePage: (id, data) => request("POST", `/api/links/${id}/page`, data),
    made: (id) => request("GET", `/api/links/${id}/made`),
    redo: (id, uri) => request("POST", `/api/links/${id}/redo`, { uri }),
    refetch: (id) => request("POST", `/api/links/${id}/refetch`),
    video: (id) => request("GET", `/api/links/${id}/video`),
    videoPage: (id) => request("GET", `/api/links/${id}/video/page`),
    analyzeVideo: (id, data = {}) => request("POST", `/api/links/${id}/video/analyze`, data),
    uploadVideo: async (id, file) => {
      const response = await fetch(`/api/links/${id}/video/file?name=${encodeURIComponent(file.name)}`, { method: "PUT", headers: { "Content-Type": "application/octet-stream" }, body: file });
      let data = null;
      try { data = await response.json(); } catch { data = null; }
      if (!response.ok) throw new Error(data?.error || `Error ${response.status}`);
      return data;
    },
  },
  site: {
    map: (data) => request("POST", "/api/site/map", data),
    crawl: (data) => request("POST", "/api/crawls", data),
    crawls: () => request("GET", "/api/crawls"),
    crawlGet: (id) => request("GET", `/api/crawls/${id}`),
    crawlCancel: (id) => request("POST", `/api/crawls/${id}/cancel`),
    crawlResume: (id) => request("POST", `/api/crawls/${id}/resume`),
    crawlDelete: (id) => request("DELETE", `/api/crawls/${id}`),
  },
  posts: {
    read: (url) => request("POST", "/api/posts/read", { url }),
  },
  highlights: {
    search: (filter) => request("GET", `/api/highlights${qs(filter)}`),
    list: (linkId) => request("GET", `/api/links/${linkId}/highlights`),
    create: (linkId, data) => request("POST", `/api/links/${linkId}/highlights`, data),
    update: (id, data) => request("PATCH", `/api/highlights/${id}`, data),
    get: (id) => request("GET", `/api/highlights/${encodeURIComponent(id)}`),
    remove: (id) => request("DELETE", `/api/highlights/${id}`),
    toCards: (id, deck) => request("POST", `/api/highlights/${id}/to-cards`, deck ? { deck } : {}),
    linkToCards: (linkId, deck) => request("POST", `/api/links/${linkId}/cards`, deck ? { deck } : {}),
  },
  listen: {
    page: () => request("GET", "/api/listen"),
    settings: (data) => request("POST", "/api/listen/settings", data),
    get: (id) => request("GET", `/api/links/${id}/listen`),
    start: (id, data = {}) => request("POST", `/api/links/${id}/listen`, data),
    remove: (id) => request("DELETE", `/api/links/${id}/listen`),
    position: (id, data) => request("POST", `/api/links/${id}/listen/position`, data),
    queue: () => request("GET", "/api/listen/queue"),
    queueAdd: (id, position) => request("POST", "/api/listen/queue", { id, position }),
    queueRemove: (id) => request("DELETE", `/api/listen/queue/${id}`),
    queueClear: () => request("DELETE", "/api/listen/queue"),
  },
  videos: () => request("GET", "/api/videos"),
  videoSearch: (q) => request("GET", `/api/video/search${qs({ q })}`),
  videoDigest: {
    start: (data) => request("POST", "/api/video-digests", data),
    list: () => request("GET", "/api/video-digests"),
    get: (id, level, range = {}) => request("GET", `/api/links/${id}/digest${qs({ level, ...range })}`),
    run: (id, data = {}) => request("POST", `/api/links/${id}/digest`, data),
    ask: (id, question) => request("POST", `/api/links/${id}/digest/ask`, { question }),
    search: (q, id) => request("GET", `/api/video-digests/search${qs({ q, id })}`),
    settings: () => request("GET", "/api/video-digests/settings"),
    saveSettings: (data) => request("PUT", "/api/video-digests/settings", data),
    fileUrl: (id, name) => `/api/links/${id}/digest/files/${name}`,
    frameUrl: (id, t, width = 960) => `/api/links/${id}/digest/frame${qs({ t, width })}`,
  },
  sentidos: {
    status: () => request("GET", "/api/sentidos/status"),
    setup: () => request("POST", "/api/sentidos/setup"),
    start: () => request("POST", "/api/sentidos/start"),
    stop: () => request("POST", "/api/sentidos/stop"),
    saveSettings: (data) => request("PUT", "/api/sentidos/settings", data),
    sources: () => request("GET", "/api/sentidos/sources"),
    run: (data) => request("POST", "/api/sentidos/run", data),
    sheetUrl: (name) => `/api/sentidos/sheet/${encodeURIComponent(name)}`,
  },
  resurface: (count) => request("GET", `/api/resurface${qs({ count })}`),
  settings: {
    get: () => request("GET", "/api/settings"),
    save: (data) => request("POST", "/api/settings", data),
  },
  watches: {
    list: () => request("GET", "/api/watches"),
    add: (data) => request("POST", "/api/watches", data),
    update: (id, data) => request("PATCH", `/api/watches/${id}`, data),
    remove: (id) => request("DELETE", `/api/watches/${id}`),
    check: (id) => request("POST", `/api/watches/${id}/check`),
    checkDue: () => request("POST", "/api/watches/check"),
    listPreview: (data) => request("POST", "/api/watches/list-preview", data),
    items: (filter) => request("GET", `/api/watch-items${qs(filter)}`),
    dismiss: (id, dismissed = true) => request("POST", `/api/watch-items/${id}/${dismissed ? "dismiss" : "undismiss"}`),
  },
  media: {
    list: (filter) => request("GET", `/api/media${qs(filter)}`),
    get: (id) => request("GET", `/api/media/${id}`),
    start: (data) => request("POST", "/api/media", data),
    cancel: (id) => request("POST", `/api/media/${id}/cancel`),
    retry: (id) => request("POST", `/api/media/${id}/retry`),
    remove: (id, files = false) => request("DELETE", `/api/media/${id}${files ? "?files=1" : ""}`),
    reveal: (id, i = 0) => request("POST", `/api/media/${id}/reveal`, { i }),
    tools: (refresh = false) => request("GET", `/api/media/tools${refresh ? "?refresh=1" : ""}`),
    updateTools: () => request("POST", "/api/media/tools/update", {}),
    settings: () => request("GET", "/api/media/settings"),
    saveSettings: (data) => request("PUT", "/api/media/settings", data),
    fileUrl: (id, i = 0) => `/api/media/${id}/file?i=${i}`,
    waveUrl: (id, i = 0) => `/api/media/${id}/wave?i=${i}`,
    stillUrl: (id, i = 0) => `/api/media/${id}/still?i=${i}`,
  },
  sessions: {
    list: () => request("GET", "/api/sessions"),
    login: (site) => request("POST", `/api/sessions/${encodeURIComponent(site)}/login`, {}),
    finish: () => request("POST", "/api/sessions/finish", {}),
    cancel: () => request("POST", "/api/sessions/cancel", {}),
    logout: (site) => request("DELETE", `/api/sessions/${encodeURIComponent(site)}`),
    setBrowser: (browser) => request("PUT", "/api/sessions/settings", { browser }),
  },
  changedPages: () => request("GET", "/api/pages/changed"),
  tags: () => request("GET", "/api/tags"),
  sites: () => request("GET", "/api/sites"),
  import: (data) => request("POST", "/api/import", data),
  digest: (since) => request("GET", `/api/digest${qs({ since })}`),
};
