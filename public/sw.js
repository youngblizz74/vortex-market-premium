const CACHE_NAME = 'vortex-shell-v8';
const BASE_PATH = new URL(self.registration.scope).pathname.replace(/\/$/, '') + '/';
const withBase = (path) => BASE_PATH + path.replace(/^\//, '');

const APP_SHELL = [
  '',
  'index.html',
  'admin.html',
  'manifest.webmanifest',
  'admin-manifest.webmanifest',
  'favicon.ico',
  'pwa-192x192.png',
  'pwa-512x512.png',
  'pwa-maskable-512x512.png',
  'apple-touch-icon.png',
  'admin-favicon.ico',
  'admin-pwa-192x192.png',
  'admin-pwa-512x512.png',
  'admin-pwa-maskable-512x512.png',
  'admin-apple-touch-icon.png',
  'vortex-ops-7d91c4e8b2f64a1f/index.html',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => Promise.allSettled(APP_SHELL.map((asset) => cache.add(withBase(asset)))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys.filter((key) => key !== CACHE_NAME)
          .map((key) => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin || !url.pathname.startsWith(BASE_PATH)) return;

  const relativePath = url.pathname.slice(BASE_PATH.length);
  // Never cache API, authentication, or Vite dev internals.
  if (
    relativePath.startsWith('api/') ||
    relativePath.startsWith('__/') ||
    relativePath.startsWith('@') ||
    relativePath.startsWith('node_modules/')
  ) {
    return;
  }

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok && (url.pathname === BASE_PATH || url.pathname === withBase('index.html'))) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(withBase('index.html'), copy));
          }
          return response;
        })
        .catch(async () => {
          const cached = await caches.match(request);
          if (cached) return cached;
          if (url.pathname.startsWith(withBase('vortex-ops-7d91c4e8b2f64a1f'))) {
            return (await caches.match(withBase('vortex-ops-7d91c4e8b2f64a1f/index.html'))) ||
              (await caches.match(withBase('admin.html')));
          }
          return (await caches.match(withBase('index.html'))) || (await caches.match(withBase('')));
        })
    );
    return;
  }

  const isStaticAsset = /\.(?:js|css|svg|png|jpg|jpeg|webp|gif|ico|woff2?|webmanifest)$/i.test(url.pathname);
  if (isStaticAsset && !relativePath.startsWith('src/')) {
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
  }
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = (event.notification.data && event.notification.data.url) || withBase('');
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
