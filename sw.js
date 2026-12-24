const shell = "sprig-shell-13";
self.addEventListener("install", event => event.waitUntil(
  caches.open(shell).then(cache => cache.addAll(["./","./index.html","./catalog.js","./packaged.js","./manifest.webmanifest","./sprig.svg","./apple-touch-icon.png","./sprig-192.png","./sprig-512.png"]))
    .then(() => self.skipWaiting())
));
self.addEventListener("activate", event => event.waitUntil((async () => {
  for (const key of await caches.keys()) {
    if (key.startsWith("sprig-shell-") && key !== shell) await caches.delete(key);
  }
  await self.clients.claim();
})()));
self.addEventListener("fetch", event => {
  if (event.request.method !== "GET" || !event.request.url.startsWith(self.registration.scope)) return;
  if (event.request.mode === "navigate" || new URL(event.request.url).pathname.endsWith("/catalog.js")) {
    event.respondWith(fetch(event.request, {cache:"no-cache"}).catch(() =>
      caches.match(event.request.mode === "navigate" ? "./" : "./catalog.js")));
    return;
  }
  event.respondWith(caches.match(event.request).then(hit => hit || fetch(event.request)));
});
