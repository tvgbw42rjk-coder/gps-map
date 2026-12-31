// GPS 圖台整合版 v108 service worker（入口分流手機/桌機）：app shell 快取；魯地圖離線圖磚專用快取 cache-first
const CACHE = 'gps-map-v108';
const RUDY_CACHE = 'rudy-offline-v1';
const SHELL = ['./', './index.html', './mobile.html', './manifest.webmanifest', './icon-192.png', './icon-512.png', './apple-touch-icon.png', './go.html']; // desktop.html 不預快取，手機安裝保持輕量；桌機首次開啟後由 fetch 快取

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(SHELL)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE && k !== RUDY_CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // 魯地圖圖磚：已下載離線的優先用快取，沒有才走網路（不自動快取瀏覽圖磚，避免爆量）
  if (url.hostname === 'tiles.rudymap.tw') {
    event.respondWith(
      caches.open(RUDY_CACHE)
        .then((cache) => cache.match(req))
        .then((cached) => cached || fetch(req))
    );
    return;
  }

  // MapLibre/PMTiles 渲染函式庫：cache-first，首次連網載入後離線可用（魯地圖整包渲染用）
  if (url.hostname === 'unpkg.com' && /maplibre-gl|pmtiles/.test(url.pathname)) {
    event.respondWith(caches.open(CACHE).then(async (cache) => {
      const hit = await cache.match(req);
      if (hit) return hit;
      const res = await fetch(req);
      if (res && res.ok) cache.put(req, res.clone());
      return res;
    }));
    return;
  }

  // 其他外部圖磚與 API：一律走網路
  if (url.origin !== self.location.origin) return;

  event.respondWith(
    caches.match(req, { ignoreSearch: true }).then((cached) => {
      const network = fetch(req).then((res) => {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((cache) => cache.put(req, copy));
        }
        return res;
      }).catch(() => cached);
      return cached || network;
    })
  );
});
