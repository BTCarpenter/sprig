const shell = "sprig-shell-27";
const assets = ["./","./index.html","./catalog.js","./packaged.js","./data.js","./timings.js","./manifest.webmanifest","./sprig.svg","./apple-touch-icon.png","./sprig-192.png","./sprig-512.png"];
const urls = new Set(assets.map(path => new URL(path,self.registration.scope).href));
self.addEventListener("install", event => event.waitUntil(
  caches.open(shell).then(cache => cache.addAll([...urls].map(url => new Request(url,{cache:"reload"}))))
    .then(() => self.skipWaiting())
));
self.addEventListener("activate", event => event.waitUntil((async () => {
  for (const key of await caches.keys()) {
    if (key.startsWith("sprig-shell-") && key !== shell) await caches.delete(key);
  }
  await self.clients.claim();
})()));
self.addEventListener("fetch", event => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (["localhost","127.0.0.1"].includes(url.hostname) &&
      (url.searchParams.has("live") || request.referrer && new URL(request.referrer).searchParams.has("live"))) return;
  if (request.mode === "navigate") url.search = "";
  if (!urls.has(url.href)) return;
  // Production updates arrive as a complete shell on the next worker install.
  event.respondWith(caches.match(url.href,{cacheName:shell}).then(hit => hit || fetch(request)));
});
