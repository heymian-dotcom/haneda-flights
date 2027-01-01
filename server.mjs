// Public Cloud Run web server for Haneda Flights.
// Serves only the allowlisted static frontend assets and keeps fares.js and
// schedule.js automatically synchronized with the latest verified GitHub main
// publication, falling back cleanly to the bundled local files.
import {createServer} from "node:http";
import {once} from "node:events";
import {readFile} from "node:fs/promises";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {createPress} from "./press.mjs";

const ROOT_DIR = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_DATA_BASE_URL = "https://raw.githubusercontent.com/heymian-dotcom/haneda-flights/main/";
const MAX_BOARD_BYTES = 2_000_000;

const ASSETS = new Map([
  ["index.html", "text/html; charset=utf-8"],
  ["redirect.js", "text/javascript; charset=utf-8"],
  ["style.css", "text/css; charset=utf-8"],
  ["favicon.svg", "image/svg+xml"],
  ["cover.png", "image/png"],
  ["icon.png", "image/png"],
  ["mark.svg", "image/svg+xml"],
  ["app.js", "text/javascript; charset=utf-8"],
  ["tokyo.js", "text/javascript; charset=utf-8"],
  ["calendar.js", "text/javascript; charset=utf-8"],
  ["fares.js", "text/javascript; charset=utf-8"],
  ["schedule.js", "text/javascript; charset=utf-8"],
  ["live.js", "text/javascript; charset=utf-8"],
  ["planner.js", "text/javascript; charset=utf-8"],
  ["times.js", "text/javascript; charset=utf-8"],
  ["quota.js", "text/javascript; charset=utf-8"],
  ["vault.js", "text/javascript; charset=utf-8"],
  ["personal.js", "text/javascript; charset=utf-8"],
  ["fare-source.js", "text/javascript; charset=utf-8"],
  ["personal-api.js", "text/javascript; charset=utf-8"],
]);

const CSP = [
  "default-src 'self'",
  "frame-ancestors 'none'",
  "base-uri 'none'",
  "form-action 'none'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "connect-src 'self' https://haneda-live-fares.naoiyuki.chatgpt.site https://www.searchapi.io https://www.googleapis.com",
].join("; ");

export function parseSchedule(raw) {
  const prefix = "window.flightBoard = ";
  if (typeof raw !== "string" || raw.length > MAX_BOARD_BYTES || !raw.startsWith(prefix) || !raw.endsWith(";\n")) {
    return null;
  }
  try {
    const data = JSON.parse(raw.slice(prefix.length, -2));
    if (!data || !Array.isArray(data.calendar) || !Array.isArray(data.offers)) return null;
    const finished = data.log?.finished;
    if (finished !== undefined && (!Number.isSafeInteger(finished) || finished < 0)) return null;
    return {data, finished: finished ?? 0};
  } catch {
    return null;
  }
}

export function parseFares(raw) {
  const prefix = "window.haneda = ";
  if (typeof raw !== "string" || raw.length > MAX_BOARD_BYTES || !raw.startsWith(prefix) || !raw.endsWith(";\n")) {
    return null;
  }
  try {
    const data = JSON.parse(raw.slice(prefix.length, -2));
    if (!data || !Array.isArray(data.quotes) || !Array.isArray(data.holidays)) return null;
    return data;
  } catch {
    return null;
  }
}

function resolveAssetName(rawUrl) {
  if (typeof rawUrl !== "string" || !rawUrl.startsWith("/")) return null;
  let pathname;
  try {
    pathname = new URL(rawUrl, "http://localhost").pathname;
  } catch {
    return null;
  }
  if (pathname === "/") return "index.html";
  if (pathname === "/healthz") return "__healthz__";
  if (pathname === "/press") return "__press__";
  let decoded;
  try {
    decoded = decodeURIComponent(pathname.slice(1));
  } catch {
    return null;
  }
  if (!decoded || decoded.includes("/") || decoded.includes("\\") || decoded.includes("..")) return null;
  return ASSETS.has(decoded) ? decoded : null;
}

function setSecurityHeaders(res, req) {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Content-Security-Policy", CSP);
  const proto = typeof req.headers["x-forwarded-proto"] === "string"
    ? req.headers["x-forwarded-proto"].split(",")[0].trim().toLowerCase()
    : "";
  if (proto === "https") {
    res.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  }
}

export async function startServer({
  port = Number(process.env.PORT) || 8080,
  host = "0.0.0.0",
  rootDir = ROOT_DIR,
  dataBaseUrl = process.env.HANEDA_DATA_BASE_URL ?? DEFAULT_DATA_BASE_URL,
  refreshTtlMs = 60_000,
  refreshWaitMs = 2_500,
  upstreamTimeoutMs = 4_500,
  fetchImpl = fetch,
  press: pressOptions = {},
} = {}) {
  const staticCache = new Map();
  async function loadDiskAsset(name) {
    if (staticCache.has(name)) return staticCache.get(name);
    const buf = await readFile(path.join(rootDir, name));
    staticCache.set(name, buf);
    return buf;
  }

  const [diskFares, diskSchedule] = await Promise.all([
    readFile(path.join(rootDir, "fares.js"), "utf8"),
    readFile(path.join(rootDir, "schedule.js"), "utf8"),
  ]);
  const initialSchedule = parseSchedule(diskSchedule);
  let board = {
    fares: Buffer.from(diskFares, "utf8"),
    schedule: Buffer.from(diskSchedule, "utf8"),
    finished: initialSchedule?.finished ?? 0,
    checkedAt: 0,
  };
  let inflightRefresh = null;

  async function fetchBoardText(fileName, base = dataBaseUrl) {
    const target = new URL(fileName, base.endsWith("/") ? base : base + "/");
    const res = await fetchImpl(target.href, {
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(upstreamTimeoutMs),
    });
    if (!res.ok) throw Error(`upstream ${res.status}`);
    const contentLength = Number(res.headers?.get("content-length"));
    if (Number.isFinite(contentLength) && contentLength > MAX_BOARD_BYTES) {
      throw Error("upstream too large");
    }
    const text = await res.text();
    if (text.length > MAX_BOARD_BYTES) throw Error("upstream too large");
    return text;
  }

  function triggerBoardRefresh(sha) {
    if (!dataBaseUrl) return null;
    if (inflightRefresh) return inflightRefresh;
    if (!sha && board.checkedAt && Date.now() - board.checkedAt < refreshTtlMs) return null;
    // The address of a branch can be cached for minutes after a publish.
    // The address of one commit cannot be out of date.
    const base = sha && dataBaseUrl === DEFAULT_DATA_BASE_URL ? dataBaseUrl.replace("/main/", `/${sha}/`) : dataBaseUrl;
    inflightRefresh = (async () => {
      try {
        const [scheduleRaw, faresRaw] = await Promise.all([
          fetchBoardText("schedule.js", base),
          fetchBoardText("fares.js", base),
        ]);
        const parsedSchedule = parseSchedule(scheduleRaw);
        const parsedFares = parseFares(faresRaw);
        if (parsedSchedule && parsedFares && parsedSchedule.finished >= board.finished) {
          board = {
            fares: Buffer.from(faresRaw, "utf8"),
            schedule: Buffer.from(scheduleRaw, "utf8"),
            finished: parsedSchedule.finished,
            checkedAt: Date.now(),
          };
        } else {
          board = {...board, checkedAt: Date.now()};
        }
      } catch {
        // Keep last valid board snapshot and retry after TTL.
        board = {...board, checkedAt: Date.now()};
      } finally {
        inflightRefresh = null;
      }
    })();
    return inflightRefresh;
  }

  async function getBoardAsset(name) {
    const pending = triggerBoardRefresh();
    if (pending && refreshWaitMs > 0) {
      await Promise.race([
        pending,
        new Promise(resolve => {
          const timer = setTimeout(resolve, refreshWaitMs);
          timer.unref?.();
        }),
      ]);
    }
    return name === "fares.js" ? board.fares : board.schedule;
  }

  const press = createPress({
    readLog: () => parseSchedule(board.schedule.toString("utf8"))?.data.log,
    onDone: async sha => {
      await inflightRefresh;
      await triggerBoardRefresh(sha);
    },
    ...pressOptions,
  });

  async function handlePress(req, res) {
    const send = ({code, body}) => {
      res.writeHead(code, {"Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store"});
      res.end(req.method === "HEAD" ? undefined : JSON.stringify(body));
    };
    if (req.method !== "POST") {
      const at = new URL(req.url, "http://localhost").searchParams.get("at");
      return send(at === null ? {code: 200, body: {enabled: press.enabled}} : await press.progress(Number(at)));
    }
    // Only this site's own page may press, never a link or another site.
    let origin;
    try { origin = new URL(req.headers.origin).host; } catch { origin = ""; }
    if (!origin || origin !== req.headers.host || ["cross-site", "same-site"].includes(req.headers["sec-fetch-site"]) ||
        !/^application\/json\b/.test(req.headers["content-type"] || "")) return send({code: 403, body: {error: "access"}});
    let raw = "", input;
    for await (const chunk of req) {
      raw += chunk;
      if (raw.length > 200) return send({code: 400, body: {error: "dates"}});
    }
    try { input = JSON.parse(raw); } catch { return send({code: 400, body: {error: "dates"}}); }
    // Cloud Run appends the address it saw itself, so only the last counts.
    const visitor = String(req.headers["x-forwarded-for"] || req.socket.remoteAddress).split(",").at(-1).trim();
    await triggerBoardRefresh();
    return send(await press.start(input?.date, visitor));
  }

  const server = createServer(async (req, res) => {
    setSecurityHeaders(res, req);
    if (resolveAssetName(req.url) === "__press__" && ["GET", "HEAD", "POST"].includes(req.method)) {
      try { await handlePress(req, res); } catch {
        if (!res.headersSent) res.writeHead(500, {"Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store"});
        res.end();
      }
      return;
    }
    if (req.method !== "GET" && req.method !== "HEAD") {
      res.writeHead(405, {
        "Allow": "GET, HEAD",
        "Content-Type": "text/plain; charset=utf-8",
        "Cache-Control": "no-store",
      });
      res.end("Method Not Allowed");
      return;
    }

    const asset = resolveAssetName(req.url);
    if (!asset) {
      res.writeHead(404, {
        "Content-Type": "text/plain; charset=utf-8",
        "Cache-Control": "no-store",
      });
      res.end(req.method === "HEAD" ? undefined : "Not Found");
      return;
    }

    if (asset === "__healthz__") {
      const payload = Buffer.from(JSON.stringify({ok: true, updatedAt: board.finished || null}), "utf8");
      res.writeHead(200, {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Length": payload.length,
        "Cache-Control": "no-store",
      });
      res.end(req.method === "HEAD" ? undefined : payload);
      return;
    }

    try {
      let body;
      let cacheControl;
      if (asset === "fares.js" || asset === "schedule.js") {
        body = await getBoardAsset(asset);
        cacheControl = "no-store";
      } else if (asset === "index.html") {
        // Kick off board refresh while the browser parses HTML so fares.js
        // and schedule.js are fresh when requested moments later.
        void triggerBoardRefresh();
        body = await loadDiskAsset("index.html");
        cacheControl = "no-store";
      } else {
        body = await loadDiskAsset(asset);
        cacheControl = "public, max-age=300";
      }

      res.writeHead(200, {
        "Content-Type": ASSETS.get(asset),
        "Content-Length": body.length,
        "Cache-Control": cacheControl,
      });
      res.end(req.method === "HEAD" ? undefined : body);
    } catch {
      res.writeHead(500, {
        "Content-Type": "text/plain; charset=utf-8",
        "Cache-Control": "no-store",
      });
      res.end(req.method === "HEAD" ? undefined : "Internal Server Error");
    }
  });

  server.listen(port, host);
  await once(server, "listening");
  const address = server.address();
  const actualHost = host === "0.0.0.0" ? "127.0.0.1" : host;
  const origin = `http://${actualHost}:${address.port}`;
  return {
    server,
    port: address.port,
    origin,
    close: async () => {
      const closed = once(server, "close");
      server.close();
      server.closeAllConnections();
      await closed;
    },
  };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const app = await startServer();
  console.log(`Haneda Flights listening on 0.0.0.0:${app.port}`);
  const shutdown = async () => {
    await app.close();
    process.exit(0);
  };
  process.once("SIGTERM", shutdown);
  process.once("SIGINT", shutdown);
}
