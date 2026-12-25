/* ChurchDesk iPad Chord View Service Worker (Option C Offline Mode) */
const SHELL_CACHE = 'churchdesk-ipad-shell-v2';
const SHELL_URLS = [
  '/',
  '/ipad.css',
  '/ipad.js',
  '/fonts.css',
  '/manifest.webmanifest',
  '/icon.svg',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE).then((cache) =>
      cache.addAll(SHELL_URLS).catch(() => undefined),
    ),
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key !== SHELL_CACHE)
          .map((key) => caches.delete(key)),
      ),
    ),
  );
  self.clients.claim();
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'CACHE_REFRESH') {
    event.waitUntil(
      caches.open(SHELL_CACHE).then(async (cache) => {
        const urls = SHELL_URLS.concat(['/api/songs', '/api/playlists']);
        await Promise.all(
          urls.map((url) =>
            fetch(url, { credentials: 'same-origin', cache: 'no-store' })
              .then((res) => (res.ok ? cache.put(url, res) : undefined))
              .catch(() => undefined),
          ),
        );
        // Also prefetch bundled Noto .woff2 fonts referenced in /fonts.css so Indic scripts work offline immediately.
        const fontsCssRes = await cache.match('/fonts.css');
        if (fontsCssRes) {
          const cssText = await fontsCssRes.text();
          const fontUrls = Array.from(
            new Set(
              Array.from(cssText.matchAll(/url\("(\/fonts\/[A-Za-z0-9._-]+\.woff2)"\)/g)).map((m) => m[1]),
            ),
          );
          await Promise.all(
            fontUrls.map((fontUrl) =>
              fetch(fontUrl, { credentials: 'same-origin' })
                .then((res) => (res.ok ? cache.put(fontUrl, res) : undefined))
                .catch(() => undefined),
            ),
          );
        }
      }),
    );
  }
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Never cache SSE stream or auth endpoints
  if (url.pathname === '/api/stream' || url.pathname.startsWith('/api/auth/')) {
    return;
  }

  // Fonts: cache-first for fast offline Tamil/Malayalam/Hindi rendering
  if (url.pathname.startsWith('/fonts/')) {
    event.respondWith(
      caches.open(SHELL_CACHE).then((cache) =>
        cache.match(req).then((cached) => {
          if (cached) return cached;
          return fetch(req).then((res) => {
            if (res.ok) cache.put(req, res.clone());
            return res;
          });
        }),
      ),
    );
    return;
  }

  // App shell & song/playlist JSON: network-first with offline cache fallback
  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res.ok && (SHELL_URLS.includes(url.pathname) || url.pathname === '/api/songs' || url.pathname === '/api/playlists')) {
          const clone = res.clone();
          caches.open(SHELL_CACHE).then((cache) => cache.put(req, clone)).catch(() => undefined);
        }
        return res;
      })
      .catch(() =>
        caches.match(req).then((cached) => cached || (url.pathname === '/' ? caches.match('/') : Response.error())),
      ),
  );
});
