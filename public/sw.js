// Caches the app shell so the page opens instantly and installs as an app.
// Google sign-in and API calls are never cached or touched.
const CACHE = "player-stats-v4";
const SHELL = [
  "./", "index.html", "js/matches.js", "js/clubs.js", "js/oppview.js", "style.css", "manifest.webmanifest",
  "js/app.js", "js/parse.js", "js/google.js", "js/config.js",
  "icons/icon-192.png", "icons/icon-512.png",
];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", e => {
  e.waitUntil(
    caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())
  );
});
self.addEventListener("fetch", e => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== self.location.origin) return;
  // Network first so a new version is picked up; fall back to the cache when offline.
  e.respondWith(
    fetch(e.request)
      .then(res => {
        const copy = res.clone();
        caches.open(CACHE).then(c => c.put(e.request, copy));
        return res;
      })
      .catch(() => caches.match(e.request))
  );
});
