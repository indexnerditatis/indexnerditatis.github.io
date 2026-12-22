// Audiolibro «Contemplación, crecimiento de la Iglesia»: funciona como app y sin conexión.
const SHELL = "contemplacion-shell-v2";
const AUDIO = "contemplacion-audio-v1";
const FILES = ["./", "index.html", "manifest.webmanifest", "icons/icon-192.png", "icons/icon-512.png", "icons/apple-touch-icon.png", "icons/favicon-32.png"];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(SHELL).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(
    ks.filter(k => k.startsWith("contemplacion-shell") && k !== SHELL).map(k => caches.delete(k))
  )).then(() => self.clients.claim()));
});

// Audio descargado: se sirve desde la caché, también por tramos (Safari los pide así).
async function audioFromCache(req) {
  const cache = await caches.open(AUDIO);
  const hit = await cache.match(req.url, { ignoreSearch: true });
  if (!hit) return fetch(req);
  const range = req.headers.get("range");
  if (!range) return hit;
  const blob = await hit.blob();
  const m = /bytes=(\d*)-(\d*)/.exec(range) || [];
  let start = m[1] ? +m[1] : 0, end = m[2] ? +m[2] : blob.size - 1;
  if (!m[1] && m[2]) { start = blob.size - +m[2]; end = blob.size - 1; }
  end = Math.min(end, blob.size - 1);
  return new Response(blob.slice(start, end + 1), {
    status: 206,
    headers: {
      "Content-Type": "audio/mpeg",
      "Content-Range": `bytes ${start}-${end}/${blob.size}`,
      "Content-Length": String(end - start + 1),
      "Accept-Ranges": "bytes"
    }
  });
}

self.addEventListener("fetch", e => {
  if (e.request.method !== "GET") return;
  const url = new URL(e.request.url);
  if (url.pathname.includes("/contemplacion/audio/")) { e.respondWith(audioFromCache(e.request)); return; }
  if (url.origin === location.origin) {
    // Página: primero la red (para recibir mejoras), si no hay conexión, la copia guardada.
    e.respondWith(fetch(e.request).then(r => {
      const copy = r.clone(); caches.open(SHELL).then(c => c.put(e.request, copy)); return r;
    }).catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || caches.match("index.html"))));
    return;
  }
  if (/fonts\.(googleapis|gstatic)\.com$/.test(url.hostname)) {
    e.respondWith(caches.open(SHELL).then(c => c.match(e.request).then(r => r || fetch(e.request).then(n => { c.put(e.request, n.clone()); return n; }))));
  }
});
