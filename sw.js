/* Lets BindReady open without internet and be installed as an app.
   Online, it always fetches the newest files first; offline, it uses the saved copy.
   After changing any file, bump VERSION so old copies are cleared. */
const VERSION = "bindready-v6";
const FILES = ["./", "index.html", "style.css", "logic.js", "app.js", "favicon.svg", "manifest.webmanifest",
  "icons/icon-192.png", "icons/icon-512.png",
  "fonts/libre-franklin-latin-400-normal.woff2", "fonts/libre-franklin-latin-500-normal.woff2",
  "fonts/libre-franklin-latin-600-normal.woff2", "fonts/libre-franklin-latin-700-normal.woff2", "fonts/libre-franklin-latin-800-normal.woff2",
  "fonts/ibm-plex-mono-latin-400-normal.woff2", "fonts/ibm-plex-mono-latin-500-normal.woff2"];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET" || new URL(req.url).origin !== location.origin) return;
  e.respondWith(
    fetch(req).then(res => {
      if (res.ok){ const copy = res.clone(); caches.open(VERSION).then(c => c.put(req, copy)); }
      return res;
    }).catch(() => caches.match(req).then(r => r || caches.match("index.html")))
  );
});
