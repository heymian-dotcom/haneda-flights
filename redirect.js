"use strict";
(() => {
  const CANONICAL_ORIGIN = "https://haneda.cloud.run";
  const LEGACY_HOSTS = new Set(["heymian-dotcom.github.io"]);
  function buildRedirectUrl(loc) {
    if (!loc || !LEGACY_HOSTS.has(String(loc.hostname || "").toLowerCase())) return "";
    const search = typeof loc.search === "string" ? loc.search : "";
    const hash = typeof loc.hash === "string" ? loc.hash : "";
    return CANONICAL_ORIGIN + "/" + search + hash;
  }
  globalThis.hanedaRedirect = Object.freeze({CANONICAL_ORIGIN, buildRedirectUrl});
  const target = buildRedirectUrl(globalThis.location);
  if (!target) return;
  try {
    globalThis.location.replace(target);
  } catch {
    globalThis.location.href = target;
  }
})();
