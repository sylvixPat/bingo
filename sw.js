// Guarda en el celular la página del jugador para que abra aunque falle la red el día del bazar.
// Estrategia: primero la red (máx. 4 s) para tener siempre la versión nueva; si no responde, la copia guardada.
// Solo toca archivos de esta página: las consultas al servidor de Google pasan directo.
const CACHE = "bingo-v1";
const BASE = ["./", "index.html", "css/bingo.css", "config.js", "js/core.js", "js/jugador.js", "img/logo.svg", "img/simbolo.svg", "cartones.json"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(BASE)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET" || new URL(req.url).origin !== location.origin) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const red = fetch(req).then((r) => { if (r.ok) cache.put(req, r.clone()); return r; });
    red.catch(() => {});
    const limite = new Promise((res) => setTimeout(res, 4000));
    try {
      const r = await Promise.race([red, limite]);
      if (r) return r;
    } catch {}
    const guardado = await cache.match(req, { ignoreSearch: true });
    if (guardado) return guardado;
    return red;
  })());
});
