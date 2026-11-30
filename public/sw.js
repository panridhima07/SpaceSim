// Offline support for the website build. Pages (navigations and .html) go network-first so a
// new release is picked up on the next load, falling back to the cache when offline. Other
// same-origin GETs (hashed assets, images) are served from cache and refreshed in the background.
// Bumping CACHE makes browsers install this worker as an update; on activate every cache with a
// different name (the old version's) is deleted, so users start fresh with the precache below.
const CACHE = 'sfb-v4';

const PRECACHE = [
  './',
  './manifest.webmanifest',
  './landing.html',
  './privacy.html',
  './terms.html',
  './support.html',
];

const OFFLINE_HTML =
  '<!doctype html><html lang="en"><head><meta charset="utf-8">' +
  '<meta name="viewport" content="width=device-width, initial-scale=1"><title>Offline - ASTRA</title>' +
  '<style>body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;' +
  'background:#05070d;color:#e6ecf5;font:16px/1.5 system-ui,sans-serif;text-align:center;padding:24px}</style>' +
  '</head><body><p>You are offline. ASTRA needs a connection for this page.</p></body></html>';

function offlineResponse() {
  return new Response(OFFLINE_HTML, {
    status: 503,
    statusText: 'Offline',
    headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(PRECACHE)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()),
  );
});

// Only successful, same-origin ("basic") responses are worth keeping; never opaque or error ones.
function cacheable(res) {
  return res && res.ok && res.type === 'basic';
}

function isPage(req, url) {
  return req.mode === 'navigate' || url.pathname.endsWith('.html');
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;
  // These must always come from the network (live API and the Android update manifest/bundles).
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/app-update/')) return;

  if (isPage(req, url)) {
    event.respondWith(
      caches.open(CACHE).then(async (cache) => {
        try {
          const res = await fetch(req);
          if (cacheable(res)) cache.put(req, res.clone());
          return res;
        } catch (err) {
          // Same page first (query string ignored), then the app shell only for the app's own path.
          const cached = await cache.match(req, { ignoreSearch: true });
          if (cached) return cached;
          if (url.pathname === '/' || url.pathname === '/index.html') {
            const shell = await cache.match('./');
            if (shell) return shell;
          }
          if (req.mode === 'navigate') return offlineResponse();
          throw err;
        }
      }),
    );
    return;
  }

  event.respondWith(
    caches.open(CACHE).then(async (cache) => {
      const cached = await cache.match(req);
      const fresh = fetch(req).then((res) => {
        if (cacheable(res)) cache.put(req, res.clone());
        return res;
      });
      if (cached) {
        fresh.catch(() => {}); // background refresh; offline failures are fine
        return cached;
      }
      return fresh;
    }),
  );
});
