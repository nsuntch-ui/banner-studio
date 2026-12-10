const cachePrefix = "banner-studio-shell-";
const cacheName = cachePrefix + "cba874d39f66";
const assetPaths = ["./","./font.js?v=81ff6526cd90","./device.js?v=a0de1983d8e0","./editor.js?v=482ba7018b26","./styles.css?v=59a3651fb1c8","./manifest.webmanifest","./icon-192.png","./icon-512.png"];
const scope = self.registration.scope;
const appUrl = new URL("./", scope).href;
const indexUrl = new URL("index.html", scope).href;
const appAssets = new Set(assetPaths.map(path => new URL(path, scope).href));

self.addEventListener("install", event => {
  const initialInstall = !self.registration?.active;
  event.waitUntil((async () => {
    const cache = await caches.open(cacheName);
    await cache.addAll(assetPaths.map(path => new Request(new URL(path, scope), { cache: "reload" })));
    if (initialInstall) await self.skipWaiting();
  })());
});

self.addEventListener("message", event => {
  if (event.data?.type === "SKIP_WAITING") event.waitUntil(self.skipWaiting());
});

self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => key.startsWith(cachePrefix) && key !== cacheName)
      .map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", event => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  const page = url.origin + url.pathname;
  const isShell = request.mode === "navigate" && (page === appUrl || page === indexUrl);
  if (!isShell && !appAssets.has(url.href)) return;
  event.respondWith((async () => {
    const cache = await caches.open(cacheName);
    const cached = await cache.match(isShell ? appUrl : request);
    return cached ?? fetch(request);
  })());
});
