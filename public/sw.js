const BUILD_ID = '__VORTEX_BUILD_ID__';
const CACHE_NAME = `vortex-shell-${BUILD_ID}`;
const BASE_PATH = '/vortex-market-premium/';
const APP_SHELL = [
  BASE_PATH,
  `${BASE_PATH}manifest.webmanifest`,
  `${BASE_PATH}admin-manifest.webmanifest`,
  `${BASE_PATH}favicon.ico`,
  `${BASE_PATH}pwa-192x192.png`,
  `${BASE_PATH}pwa-512x512.png`,
  `${BASE_PATH}pwa-maskable-512x512.png`,
  `${BASE_PATH}apple-touch-icon.png`,
  `${BASE_PATH}admin-favicon.ico`,
  `${BASE_PATH}admin-pwa-192x192.png`,
  `${BASE_PATH}admin-pwa-512x512.png`,
  `${BASE_PATH}admin-pwa-maskable-512x512.png`,
  `${BASE_PATH}admin-apple-touch-icon.png`,
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) =>
        Promise.allSettled(
          APP_SHELL.map((asset) => cache.add(new Request(asset, { cache: 'reload' })))
        )
      )
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
      .then(() =>
        self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
          clients.forEach((client) => {
            try {
              client.postMessage({ type: 'VORTEX_SW_ACTIVATED', buildId: BUILD_ID });
            } catch {
              // Ignore disconnected window clients
            }
          });
        })
      )
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

function isContentHashedAsset(pathname) {
  return pathname.includes('/assets/') && /-[a-zA-Z0-9_-]{8,}\.(?:js|css|woff2?)$/i.test(pathname);
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Never intercept or cache the service worker itself, API routes, auth helpers, or Vite source modules.
  if (
    url.pathname === '/sw.js' ||
    url.pathname === `${BASE_PATH}sw.js` ||
    url.pathname.startsWith('/api/') ||
    url.pathname.startsWith('/__/') ||
    url.pathname.startsWith('/@') ||
    url.pathname.startsWith('/node_modules/') ||
    url.pathname.startsWith('/src/') && !url.pathname.startsWith('/src/assets/')
  ) {
    return;
  }

  // Always network-first for HTML page navigations so installed PWAs pick up every deploy immediately.
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(new Request(request, { cache: 'no-cache' }))
        .then((response) => {
          // Only cache the Market shell for Market entry paths; never overwrite /index.html with Admin HTML.
          if (response.ok && (url.pathname === '/' || url.pathname === '/index.html' || url.pathname === BASE_PATH || url.pathname === `${BASE_PATH}index.html`)) {
            const copyForRoot = response.clone();
            const copyForIndex = response.clone();
            caches.open(CACHE_NAME).then((cache) => {
              cache.put('/', copyForRoot);
              cache.put('/index.html', copyForIndex);
              cache.put(BASE_PATH, copyForRoot.clone());
              cache.put(`${BASE_PATH}index.html`, copyForIndex.clone());
            });
          } else if (response.ok && url.pathname.startsWith('/vortex-ops-7d91c4e8b2f64a1f')) {
            const copyForAdmin = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copyForAdmin));
          }
          return response;
        })
        .catch(async () => {
          const exact = await caches.match(request);
          if (exact) return exact;
          if (url.pathname.startsWith('/vortex-ops-7d91c4e8b2f64a1f')) {
            return caches.match('/vortex-ops-7d91c4e8b2f64a1f/');
          }
          return (await caches.match('/')) || (await caches.match('/index.html'));
        })
    );
    return;
  }

  // Content-hashed Vite production assets (/assets/index-XYZ12345.js) are safe to serve Cache-First.
  if (isContentHashedAsset(url.pathname)) {
    event.respondWith(
      caches.match(request).then(async (cached) => {
        if (cached) return cached;
        const response = await fetch(request);
        if (response.ok) {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
        }
        return response;
      })
    );
    return;
  }

  // Un-hashed static assets (icons, manifests, /src/assets/* images): Network-First with offline fallback.
  const isStaticAsset = /\.(?:js|css|svg|png|jpg|jpeg|webp|gif|ico|woff2?|webmanifest)$/i.test(
    url.pathname
  );
  if (isStaticAsset) {
    event.respondWith(
      fetch(new Request(request, { cache: 'no-cache' }))
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(async () => {
          const cached = await caches.match(request);
          if (cached) return cached;
          return new Response('', { status: 504, statusText: 'Offline' });
        })
    );
  }
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = (event.notification.data && event.notification.data.url) || '/';
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ('focus' in client) {
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
      return undefined;
    })
  );
});