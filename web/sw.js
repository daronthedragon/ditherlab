/* ditherlab service worker — cache the app shell so it works offline once served. */
const CACHE = "ditherlab-v11";
const SHELL = ["./", "./index.html", "./style.css", "./app.js", "./worker.js", "./manifest.webmanifest",
  "./icon-192.png", "./icon-512.png", "../src/core.js", "../src/font5x7.js", "../src/font8x16.js", "../src/artcodec.js", "../src/gif.js", "../src/symbols.js", "../src/scene.js", "../src/tune.js", "../src/figlet.js", "../src/figfonts.js", "../src/diagram.js", "../src/lint.js", "../src/fx.js", "../src/textviz.js", "../skill/themes.json"];
self.addEventListener("install", (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener("activate", (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET") return;
  e.respondWith(fetch(e.request).then((r) => { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); return r; }).catch(() => caches.match(e.request)));
});
