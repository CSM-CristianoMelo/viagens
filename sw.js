// Guarda o app no aparelho para abrir sem internet.
// Ao publicar uma versão nova: aumente VERSAO aqui, APP_VERSION em js/main.js e o número em version.json.
const VERSAO = "viagens-v3";
const MAPAS = "viagens-mapas"; // pedaços do mapa já vistos (para consultar sem internet)
const ARQUIVOS = [
  "./", "./index.html", "./config.js", "./manifest.webmanifest",
  "./js/util.js", "./js/data.js", "./js/dominio.js", "./js/ui.js",
  "./js/mod-inicio.js", "./js/mod-viagens.js", "./js/mod-roteiro.js", "./js/mod-mapa.js",
  "./js/mod-gastos.js", "./js/mod-reservas.js", "./js/mod-docs.js", "./js/mod-cambio.js", "./js/mod-checklist.js", "./js/main.js",
  "./vendor/leaflet/leaflet.js", "./vendor/leaflet/leaflet.css", "./vendor/xlsx.full.min.js",
  "./icons/icon-192.png", "./icons/icon-512.png", "./icons/apple-touch-icon.png"
];
// Arquivos do app em si: busca primeiro na internet (até 3 s) para pegar sempre a versão nova; sem internet, usa a cópia.
const PRIMEIRO_REDE = /\/(|index\.html|config\.js|manifest\.webmanifest|js\/[\w-]+\.js)$/;

self.addEventListener("install", e => {
  e.waitUntil(caches.open(VERSAO)
    .then(c => c.addAll(ARQUIVOS.map(u => new Request(u, { cache: "reload" }))))
    .then(() => self.skipWaiting()));
});
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys()
    .then(ks => Promise.all(ks.filter(k => k.startsWith("viagens-v") && k !== VERSAO).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener("message", e => { if (e.data === "pular-espera") self.skipWaiting(); });

let contTiles = 0;
async function limitarMapas(){
  const c = await caches.open(MAPAS); const ks = await c.keys();
  if (ks.length > 3000) await Promise.all(ks.slice(0, ks.length - 2500).map(k => c.delete(k)));
}

self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  // Mapa (OpenStreetMap): usa a cópia guardada e atualiza em segundo plano
  if (url.hostname === "tile.openstreetmap.org") {
    e.respondWith((async () => {
      const c = await caches.open(MAPAS);
      const g = await c.match(req);
      const rede = fetch(req).then(r => { if (r && (r.ok || r.type === "opaque")) { c.put(req, r.clone()); if (++contTiles % 200 === 0) limitarMapas(); } return r; }).catch(() => null);
      if (g) { e.waitUntil(rede); return g; }
      return (await rede) || Response.error();
    })());
    return;
  }
  if (url.origin !== self.location.origin) return;
  if (url.pathname.endsWith("/version.json")) return; // sempre da internet
  e.respondWith((async () => {
    const cache = await caches.open(VERSAO);
    const chave = req.mode === "navigate" ? "./index.html" : req;
    const guardado = await cache.match(chave, { ignoreSearch: true });
    const daRede = fetch(req.mode === "navigate" ? req : new Request(req, { cache: "no-cache" })).then(r => {
      if (r && r.ok) cache.put(chave, r.clone());
      return r;
    }).catch(() => null);
    if (req.mode === "navigate" || PRIMEIRO_REDE.test(url.pathname)) {
      const limite = new Promise(res => setTimeout(() => res(null), 3000));
      const r = await Promise.race([daRede, limite]);
      if (r && r.ok) return r;
      if (guardado) { e.waitUntil(daRede); return guardado; }
      const r2 = await daRede; return r2 || Response.error();
    }
    if (guardado) { e.waitUntil(daRede); return guardado; }
    return (await daRede) || Response.error();
  })());
});
