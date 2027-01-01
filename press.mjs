// A visitor's press for fresh Google Flights fares. This server never holds
// the search key. It starts the repository's own refresh job with one
// checked date pair, and the job alone decides what the allowance permits.
import "./times.js";
import "./quota.js";

const REPO = "heymian-dotcom/haneda-flights";
const WORKFLOW = `https://api.github.com/repos/${REPO}/actions/workflows/prices.yml`;
const DAY = 86400000;
// The shared allowance is the limit for everyone. This only stops one
// connection from looping.
const PER_VISITOR = 12;
const active = new Set(["queued", "in_progress", "waiting", "requested", "pending"]);
const reply = (code, body) => ({code, body});

export function createPress({
  token = process.env.HANEDA_GITHUB_TOKEN,
  fetchImpl = fetch,
  clock = Date.now,
  readLog = () => null,
  onDone = async () => {},
} = {}) {
  const key = typeof token === "string" ? token.trim() : "";
  const enabled = /^[A-Za-z0-9_]{20,255}$/.test(key);
  const presses = [];
  let runs = {at: 0, list: []};
  let starting = false;
  const published = new Set();

  async function github(url, init = {}) {
    const res = await fetchImpl(url, {
      ...init,
      headers: {
        "Accept": "application/vnd.github+json",
        "Authorization": `Bearer ${key}`,
        "Content-Type": "application/json",
        "User-Agent": "haneda-flights",
        "X-GitHub-Api-Version": "2022-11-28",
      },
      redirect: "error",
      signal: AbortSignal.timeout(9000),
    });
    if (!res.ok) throw Error(`github ${res.status}`);
    return res;
  }

  async function latestRuns(maxAge = 5000) {
    if (clock() - runs.at < maxAge) return runs.list;
    const data = await (await github(`${WORKFLOW}/runs?per_page=10`)).json();
    runs = {
      at: clock(),
      list: (Array.isArray(data?.workflow_runs) ? data.workflow_runs : []).map(r => ({
        id: r.id,
        event: r.event,
        created: Date.parse(r.created_at),
        running: active.has(r.status),
        ok: r.conclusion === "success",
      })).filter(r => Number.isSafeInteger(r.id) && Number.isFinite(r.created)),
    };
    return runs.list;
  }

  async function start(date, visitor) {
    if (!enabled) return reply(503, {error: "closed"});
    const today = new Date(clock() + 28800000).toISOString().slice(0, 10);
    if (typeof date !== "string" || date.length !== 21 || !globalThis.hanedaTimes.eligible(date, today)) {
      return reply(400, {error: "dates"});
    }
    const log = readLog(), now = clock();
    const quota = log?.quota;
    if (globalThis.hanedaQuota.valid(quota, now) && !globalThis.hanedaQuota.renewed(quota, now) &&
        globalThis.hanedaQuota.split(quota, now).manual < 2) return reply(409, {error: "quota"});
    const last = log?.history?.find(r => r.date === date);
    if (last?.count > 0 && now - last.at < (last.count === 4 ? 6 : 1) * 3600000) return reply(409, {error: "recent"});
    while (presses.length && now - presses[0].at >= DAY) presses.shift();
    if (presses.filter(p => p.visitor === visitor).length >= PER_VISITOR) {
      return reply(429, {error: "limit"});
    }
    if (starting) return reply(409, {error: "busy"});
    starting = true;
    try {
      if ((await latestRuns(0)).some(r => r.running)) return reply(409, {error: "busy"});
      await github(`${WORKFLOW}/dispatches`, {
        method: "POST",
        body: JSON.stringify({ref: "main", inputs: {dates: date, source: "site"}}),
      });
      presses.push({at: now, visitor});
      runs.at = 0;
      return reply(202, {at: now});
    } catch {
      return reply(502, {error: "offline"});
    } finally {
      starting = false;
    }
  }

  // Found by start time, so any server instance can answer.
  async function progress(at) {
    if (!enabled) return reply(503, {error: "closed"});
    if (!Number.isSafeInteger(at) || at > clock() + 60000 || clock() - at > 3600000) return reply(400, {error: "expired"});
    try {
      const mine = (await latestRuns()).filter(r => r.event === "workflow_dispatch" && r.created >= at - 15000)
        .sort((a, b) => a.created - b.created)[0];
      if (!mine) return reply(200, {status: clock() - at > 90000 ? "failed" : "running"});
      if (mine.running) return reply(200, {status: "running"});
      if (mine.ok && !published.has(mine.id)) {
        const head = await (await github(`https://api.github.com/repos/${REPO}/commits/main`)).json();
        if (/^[a-f0-9]{40}$/.test(head?.sha)) await onDone(head.sha);
        published.add(mine.id);
      }
      return reply(200, {status: mine.ok ? "done" : "failed"});
    } catch {
      return reply(502, {error: "offline"});
    }
  }

  return {enabled, start, progress};
}
