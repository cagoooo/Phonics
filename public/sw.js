// 國小高年級國語字音字形訓練平台 Service Worker
// 嚴格遵守：不 precache index.html、導覽繞過 HTTP 快取、只對同源 hashed 資產做 cache-first
const CACHE_VERSION = '__BUILD_VERSION__';
const STATIC_CACHE = `phonics-static-${CACHE_VERSION}`;
const RUNTIME_CACHE = `phonics-runtime-${CACHE_VERSION}`;

const PRECACHE_ASSETS = [
  './manifest.webmanifest',
  './favicon-32.png',
  './icon-192.png',
  './icon-512.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(STATIC_CACHE).then((cache) => cache.addAll(PRECACHE_ASSETS)).catch(() => undefined)
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k.startsWith('phonics-') && k !== STATIC_CACHE && k !== RUNTIME_CACHE)
            .map((k) => caches.delete(k))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  if (!event.data) return;
  if (event.data.type === 'GET_VERSION') {
    if (event.ports && event.ports[0]) {
      event.ports[0].postMessage({ version: CACHE_VERSION });
    }
  } else if (event.data.type === 'SKIP_WAITING') {
    event.waitUntil(self.skipWaiting());
  }
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);

  // 排除開發伺服器與外部網域（GAS、Gemini API、教育部辭典等）
  if (url.origin !== self.location.origin) return;
  if (
    url.pathname.includes('/@vite/') ||
    url.pathname.includes('/@react-refresh') ||
    url.pathname.includes('/node_modules/') ||
    url.pathname.endsWith('/version.json') ||
    url.pathname.endsWith('/sw.js')
  ) {
    return;
  }

  // 導覽請求（HTML）：一律向伺服器驗證新鮮度（繞過 GitHub Pages max-age=600）
  if (req.mode === 'navigate') {
    event.respondWith(
      (async () => {
        try {
          const freshReq = new Request(req.url, {
            method: 'GET',
            cache: 'no-cache',
            credentials: 'same-origin',
            redirect: 'manual',
          });
          const resp = await fetch(freshReq);
          if (resp && resp.status === 200) {
            const copy = resp.clone();
            caches.open(RUNTIME_CACHE).then((c) => c.put(req, copy)).catch(() => undefined);
          }
          return resp;
        } catch {
          const cached = await caches.match(req);
          if (cached) return cached;
          return new Response('目前離線中，請連線後重新整理頁面', {
            status: 503,
            headers: { 'Content-Type': 'text/plain; charset=utf-8' },
          });
        }
      })()
    );
    return;
  }

  // Vite 內容雜湊靜態資產（/assets/*.js, *.css）：安全使用 cache-first
  if (url.pathname.includes('/assets/') || /\.(png|ico|svg|woff2?)$/i.test(url.pathname)) {
    event.respondWith(
      caches.match(req).then((cached) => {
        if (cached) return cached;
        return fetch(req).then((resp) => {
          if (resp && resp.status === 200) {
            const copy = resp.clone();
            caches.open(STATIC_CACHE).then((c) => c.put(req, copy)).catch(() => undefined);
          }
          return resp;
        });
      })
    );
  }
});
