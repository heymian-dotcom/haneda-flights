import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import {startServer, parseFares, parseSchedule} from "../server.mjs";

function rawGet(port, reqPath, headers = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({host: "127.0.0.1", port, path: reqPath, method: "GET", headers}, res => {
      const chunks = [];
      res.on("data", chunk => chunks.push(chunk));
      res.on("end", () => resolve({
        status: res.statusCode,
        headers: res.headers,
        text: Buffer.concat(chunks).toString("utf8"),
      }));
    });
    req.on("error", reject);
    req.end();
  });
}

test("Cloud Run server serves allowlisted assets with canonical haneda.cloud.run metadata and blocks private files", async t => {
  const app = await startServer({port: 0, host: "127.0.0.1", dataBaseUrl: ""});
  t.after(() => app.close());

  const home = await rawGet(app.port, "/", {
    Host: "haneda.cloud.run",
    "X-Forwarded-Proto": "https",
  });
  assert.equal(home.status, 200);
  assert.equal(home.headers["content-type"], "text/html; charset=utf-8");
  assert.equal(home.headers["cache-control"], "no-store");
  assert.equal(home.headers["x-content-type-options"], "nosniff");
  assert.equal(home.headers["referrer-policy"], "no-referrer");
  assert.equal(home.headers["x-frame-options"], "DENY");
  assert.ok(home.headers["content-security-policy"].includes("frame-ancestors 'none'"));
  assert.ok(home.headers["strict-transport-security"].includes("max-age="));
  assert.ok(home.text.includes('rel="canonical" href="https://haneda.cloud.run/"'));
  assert.ok(home.text.includes('property="og:image" content="https://haneda.cloud.run/cover.png"'));
  assert.ok(home.text.includes('<script src="./redirect.js?v=25"></script>'));
  assert.ok(!home.text.includes("heymian-dotcom.github.io/haneda-flights/cover.png"));

  const redirectAsset = await fetch(app.origin + "/redirect.js?v=25");
  assert.equal(redirectAsset.status, 200);
  assert.equal(redirectAsset.headers.get("content-type"), "text/javascript; charset=utf-8");
  assert.ok((await redirectAsset.text()).includes("https://haneda.cloud.run"));

  const headCss = await fetch(app.origin + "/style.css?v=28", {method: "HEAD"});
  assert.equal(headCss.status, 200);
  assert.equal(headCss.headers.get("content-type"), "text/css; charset=utf-8");
  assert.equal(await headCss.text(), "");

  const health = await fetch(app.origin + "/healthz");
  assert.equal(health.status, 200);
  const healthJson = await health.json();
  assert.equal(healthJson.ok, true);
  assert.ok(Number.isSafeInteger(healthJson.updatedAt));

  for (const blocked of [
    "/server.mjs",
    "/package.json",
    "/Procfile",
    "/.firebaserc",
    "/.gcloudignore",
    "/collector/agent.mjs",
    "/../package.json",
    "/%2e%2e/package.json",
  ]) {
    const res = await fetch(app.origin + blocked);
    assert.equal(res.status, 404, `expected 404 for ${blocked}`);
  }

  const postRes = await fetch(app.origin + "/", {method: "POST"});
  assert.equal(postRes.status, 405);
  assert.equal(postRes.headers.get("allow"), "GET, HEAD");
});

test("Legacy GitHub Pages redirect preserves query parameters and hash without affecting Cloud Run or local hosts", async () => {
  await import("../redirect.js");
  const {buildRedirectUrl, CANONICAL_ORIGIN} = globalThis.hanedaRedirect;
  assert.equal(CANONICAL_ORIGIN, "https://haneda.cloud.run");
  assert.equal(
    buildRedirectUrl({hostname: "heymian-dotcom.github.io", search: "?flight=2027-03-03-UO628_2027-03-09-UO625&sort=work", hash: "#top"}),
    "https://haneda.cloud.run/?flight=2027-03-03-UO628_2027-03-09-UO625&sort=work#top",
  );
  assert.equal(
    buildRedirectUrl({hostname: "heymian-dotcom.github.io", search: "?custom=1", hash: ""}),
    "https://haneda.cloud.run/?custom=1",
  );
  for (const host of ["haneda.cloud.run", "haneda-flights-r6iib6tvza-as.a.run.app", "127.0.0.1", "localhost", ""]) {
    assert.equal(buildRedirectUrl({hostname: host, search: "?custom=1", hash: ""}), "");
  }
});

test("Cloud Run server atomically syncs newer fares.js and schedule.js from upstream and rejects older or invalid payloads", async t => {
  const futureFinished = Date.now() + 60_000;
  let calls = 0;
  let mode = "fresh";
  const upstreamSchedule = finished =>
    "window.flightBoard = " + JSON.stringify({calendar: [], offers: [], log: {finished}}) + ";\n";
  const upstreamFares = price =>
    "window.haneda = " + JSON.stringify({quotes: [{price}], holidays: []}) + ";\n";

  const app = await startServer({
    port: 0,
    host: "127.0.0.1",
    dataBaseUrl: "https://example.invalid/main/",
    refreshTtlMs: 30,
    fetchImpl: async url => {
      calls++;
      if (mode === "fail") throw Error("network down");
      if (mode === "invalid") return new Response("alert(1)", {status: 200});
      const finished = mode === "older" ? 1 : futureFinished;
      const price = mode === "older" ? 111 : 2345;
      return new Response(url.endsWith("schedule.js") ? upstreamSchedule(finished) : upstreamFares(price), {status: 200});
    },
  });
  t.after(() => app.close());

  const faresRes = await fetch(app.origin + "/fares.js");
  assert.equal(faresRes.status, 200);
  assert.equal(faresRes.headers.get("cache-control"), "no-store");
  const faresBody = await faresRes.text();
  assert.equal(parseFares(faresBody).quotes[0].price, 2345);

  const scheduleRes = await fetch(app.origin + "/schedule.js");
  assert.equal(parseSchedule(await scheduleRes.text()).finished, futureFinished);
  assert.equal(calls, 2);

  // Within TTL, no extra upstream fetch happens.
  await fetch(app.origin + "/fares.js");
  assert.equal(calls, 2);

  // Wait past TTL and serve an older publication: server must keep newer snapshot.
  await new Promise(r => setTimeout(r, 45));
  mode = "older";
  const keptAfterOlder = await (await fetch(app.origin + "/fares.js")).text();
  assert.equal(parseFares(keptAfterOlder).quotes[0].price, 2345);

  // Wait past TTL and serve malformed/failing responses: server must keep last valid snapshot.
  await new Promise(r => setTimeout(r, 45));
  mode = "invalid";
  const keptAfterInvalid = await (await fetch(app.origin + "/fares.js")).text();
  assert.equal(parseFares(keptAfterInvalid).quotes[0].price, 2345);

  await new Promise(r => setTimeout(r, 45));
  mode = "fail";
  const keptAfterFail = await (await fetch(app.origin + "/fares.js")).text();
  assert.equal(parseFares(keptAfterFail).quotes[0].price, 2345);
});
