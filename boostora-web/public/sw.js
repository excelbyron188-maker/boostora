/*
 * Boostora service worker (Stage 38). Deliberately tiny.
 *
 * It does ONE thing: when a page navigation fails because the device is offline, show the static offline page.
 * It never stores pages, API responses, scripts, images, tokens or any user data. The only thing in its cache is /offline.html
 * (plus the files that page itself needs), which contains no account information. Every other request, including all API calls
 * (which go to a different origin), is not handled here and goes straight to the network as if this file did not exist.
 */
const CACHE = "boostora-offline-v1";
const OFFLINE_URLS = ["/offline.html", "/offline.js", "/icons/icon-192.png"];


self.addEventListener("install", event => {
  event.waitUntil(caches.open(CACHE).then(c => c.addAll(OFFLINE_URLS)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", event => {
  const req = event.request;
  // Only top-level page loads. Everything else (API, data, scripts, images, form posts) is left alone.
  if (req.mode !== "navigate") return;
  event.respondWith(
    fetch(req).catch(() => caches.open(CACHE).then(c => c.match("/offline.html")).then(r => r || Response.error())),
  );
});
