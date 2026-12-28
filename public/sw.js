const BUILD_ID = '__VORTEX_BUILD_ID__';
const CACHE_NAME = `vortex-shell-${BUILD_ID}`;

function getBasePath() {
  try {
    const scopePath = new URL(self.registration.scope).pathname || '/';
    return scopePath.endsWith('/') ? scopePath : `${scopePath}/`;
  } catch {
    return '/';
  }
}

function getAppShell(basePath) {
  return [
    basePath,
    `${basePath}index.html`,
    `${basePath}manifest.webmanifest`,
    `${basePath}favicon.ico`,
    `${basePath}pwa-192x192.png`,
    `${basePath}pwa-512x512.png`,
    `${basePath}apple-touch-icon.png`,
  ];
}

self.addEventListener('install', (event) => {
  const basePath = getBasePath();
  const shell = getAppShell(basePath);
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) =>
        Promise.allSettled(
          shell.map(async (asset) => {
            const resp = await fetch(asset, { cache: 'reload' });
            if (!resp.ok) return;
            const ct = (resp.headers.get('content-type') || '').toLowerCase();
            // Do not pollute non-HTML icon/manifest entries with SPA index.html fallbacks.
            if (!asset.endsWith('/') && !asset.endsWith('.html') && ct.includes('text/html')) {
              return;
            }
            await cache.put(asset, resp);
          })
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

  const basePath = getBasePath();

  // Never intercept service worker, API routes, package downloads, auth helpers, or dev source modules.
  if (
    url.pathname === '/sw.js' ||
    url.pathname === `${basePath}sw.js` ||
    url.pathname.startsWith('/api/') ||
    url.pathname.startsWith(`${basePath}api/`) ||
    url.pathname.startsWith('/storage/') ||
    url.pathname.startsWith('/__/') ||
    url.pathname.startsWith('/@') ||
    url.pathname.startsWith('/node_modules/') ||
    /\.(?:apk|apks|xapk|aab|zip|bin)$/i.test(url.pathname) ||
    (url.pathname.startsWith('/src/') && !url.pathname.startsWith('/src/assets/'))
  ) {
    return;
  }

  // Network-first for HTML page navigations using the original request so redirects & credentials never break.
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          const ct = (response.headers.get('content-type') || '').toLowerCase();
          if (response.ok && response.type === 'basic' && ct.includes('text/html')) {
            const adminPrefix = `${basePath}vortex-ops-7d91c4e8b2f64a1f`;
            if (url.pathname.startsWith(adminPrefix) || url.pathname.startsWith('/vortex-ops-7d91c4e8b2f64a1f')) {
              const copyForAdmin = response.clone();
              caches.open(CACHE_NAME).then((cache) => cache.put(request, copyForAdmin)).catch(() => {});
            } else if (
              url.pathname === basePath ||
              url.pathname === `${basePath}index.html` ||
              url.pathname === '/' ||
              url.pathname === '/index.html'
            ) {
              const copyForRoot = response.clone();
              caches.open(CACHE_NAME).then((cache) => {
                cache.put(basePath, copyForRoot.clone());
                cache.put(`${basePath}index.html`, copyForRoot);
              }).catch(() => {});
            }
          }
          return response;
        })
        .catch(async () => {
          const exact = await caches.match(request);
          if (exact) return exact;

          const adminPrefix = `${basePath}vortex-ops-7d91c4e8b2f64a1f`;
          if (url.pathname.startsWith(adminPrefix) || url.pathname.startsWith('/vortex-ops-7d91c4e8b2f64a1f')) {
            const adminShell =
              (await caches.match(`${adminPrefix}/`)) ||
              (await caches.match('/vortex-ops-7d91c4e8b2f64a1f/'));
            if (adminShell) return adminShell;
          }

          const shell =
            (await caches.match(basePath)) ||
            (await caches.match(`${basePath}index.html`)) ||
            (await caches.match('/')) ||
            (await caches.match('/index.html'));
          if (shell) return shell;

          return new Response(
            '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Vortex Market — Offline</title></head><body style="background:#0D0F13;color:#F3F4F6;font-family:sans-serif;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;padding:24px;text-align:center"><div><h2>Connection Unavailable</h2><p style="color:#9CA3AF">Please check your internet connection and reload.</p><button onclick="location.reload()" style="background:#10B981;color:#0D0F13;border:none;padding:10px 20px;border-radius:10px;font-weight:700;cursor:pointer">Retry</button></div></body></html>',
            {
              status: 503,
              statusText: 'Service Unavailable',
              headers: { 'Content-Type': 'text/html; charset=utf-8' },
            }
          );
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
          caches.open(CACHE_NAME).then((cache) => cache.put(request, copy)).catch(() => {});
        }
        return response;
      })
    );
    return;
  }

  // Un-hashed static assets (icons, manifests, /src/assets/* images): Network-First with cache fallback.
  const isStaticAsset = /\.(?:svg|png|jpg|jpeg|webp|gif|ico|woff2?|webmanifest)$/i.test(
    url.pathname
  );
  if (isStaticAsset) {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copy)).catch(() => {});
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
  const basePath = getBasePath();
  const targetUrl = (event.notification.data && event.notification.data.url) || basePath;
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