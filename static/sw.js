// Service worker: deixa o app instalável e abre a interface mesmo se o servidor
// demorar. Rede primeiro; a API nunca é guardada.
const CACHE = 'frota-v2';
const ASSETS = [
  '/', '/style.css', '/icon.svg', '/manifest.webmanifest', '/img/logo.webp', '/img/icone-192.png', '/img/icone-512.png',
  '/fonts/geist-latin.woff2', '/fonts/geist-latin-ext.woff2', '/fonts/venus-rising.ttf',
  '/js/api.js', '/js/app.js', '/js/cadastros.js', '/js/calculos.js', '/js/conferir.js', '/js/estado.js', '/js/excel.js',
  '/js/filtros.js', '/js/formato.js', '/js/formularios.js', '/js/paginacao.js', '/js/graficos.js', '/js/lancamentos.js', '/js/painel.js',
  '/js/relatorios.js', '/js/ui.js', '/js/veiculos.js',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS)));
  self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))));
  self.clients.claim();
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/')) return;
  e.respondWith(fetch(e.request).then((res) => {
    if (res.ok) {
      const copy = res.clone();
      e.waitUntil(caches.open(CACHE).then((c) => c.put(e.request, copy)));
    }
    return res;
  }).catch(async () => (await caches.match(e.request)) ?? Response.error()));
});
