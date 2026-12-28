const BUILD_ID_STORAGE_KEY = 'vortex_market_build_id';
const RELOAD_COOLDOWN_KEY = 'vortex_sw_reloaded_at';
const RELOAD_COOLDOWN_MS = 10_000;
const VERSION_CHECK_INTERVAL_MS = 60_000;

let initialized = false;

function canSafelyReload(): boolean {
  try {
    const last = Number(window.sessionStorage.getItem(RELOAD_COOLDOWN_KEY) || 0);
    if (last > 0 && Date.now() - last < RELOAD_COOLDOWN_MS) {
      return false;
    }
    window.sessionStorage.setItem(RELOAD_COOLDOWN_KEY, String(Date.now()));
  } catch {
    // Ignore storage restriction errors
  }
  return true;
}

async function clearShellCaches(): Promise<void> {
  if (typeof caches === 'undefined') return;
  try {
    const keys = await caches.keys();
    await Promise.all(keys.map((k) => caches.delete(k)));
  } catch {
    // Ignore cache clear failures
  }
}

export function initPwaAutoUpdater(logPrefix = 'Vortex'): void {
  if (typeof window === 'undefined' || initialized) return;
  initialized = true;

  let reloading = false;
  let lastVersionCheckAt = 0;

  const triggerReloadOnce = (nextBuildId?: string) => {
    if (reloading) return;
    if (nextBuildId) {
      try {
        window.localStorage.setItem(BUILD_ID_STORAGE_KEY, nextBuildId);
      } catch {
        // Ignore storage errors
      }
    }
    if (!canSafelyReload()) return;
    reloading = true;
    window.location.reload();
  };

  const checkServerBuildVersion = async (
    reg?: ServiceWorkerRegistration | null
  ): Promise<void> => {
    const now = Date.now();
    if (now - lastVersionCheckAt < 15_000) return;
    lastVersionCheckAt = now;

    try {
      const res = await fetch('/api/app-version', { cache: 'no-store' });
      if (!res.ok) return;
      const contentType = (res.headers.get('content-type') || '').toLowerCase();
      if (!contentType.includes('application/json')) return;
      const data = (await res.json()) as { buildId?: string };
      const remoteBuildId = String(data?.buildId || '').trim();
      if (!remoteBuildId) return;

      let prevBuildId = '';
      try {
        prevBuildId = window.localStorage.getItem(BUILD_ID_STORAGE_KEY) || '';
      } catch {
        prevBuildId = '';
      }

      if (!prevBuildId) {
        try {
          window.localStorage.setItem(BUILD_ID_STORAGE_KEY, remoteBuildId);
        } catch {
          // Ignore storage errors
        }
        return;
      }

      if (prevBuildId !== remoteBuildId) {
        await clearShellCaches();
        if (reg) {
          await reg.update().catch(() => {});
        }
        triggerReloadOnce(remoteBuildId);
      }
    } catch {
      // Offline or transient network issue; check again next cycle
    }
  };

  if (!('serviceWorker' in navigator)) {
    window.addEventListener('load', () => {
      void checkServerBuildVersion(null);
    });
    return;
  }

  let hadController = Boolean(navigator.serviceWorker.controller);

  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController) {
      hadController = true;
      return;
    }
    triggerReloadOnce();
  });

  navigator.serviceWorker.addEventListener('message', (event) => {
    const data = event.data as { type?: string; buildId?: string } | undefined;
    if (data?.type === 'VORTEX_SW_ACTIVATED' && data.buildId && data.buildId !== '__VORTEX_BUILD_ID__') {
      try {
        const prev = window.localStorage.getItem(BUILD_ID_STORAGE_KEY) || '';
        if (prev && prev !== data.buildId) {
          triggerReloadOnce(data.buildId);
        } else if (!prev) {
          window.localStorage.setItem(BUILD_ID_STORAGE_KEY, data.buildId);
        }
      } catch {
        // Ignore storage errors
      }
    }
  });

  const promoteWaitingWorker = (reg: ServiceWorkerRegistration) => {
    if (reg.waiting) {
      reg.waiting.postMessage({ type: 'SKIP_WAITING' });
    }
  };

  const registerAndMonitor = () => {
    const rawBase = (import.meta.env?.BASE_URL || '/').trim();
    const baseScope = rawBase.endsWith('/') ? rawBase : `${rawBase}/`;
    const swScope = window.location.pathname.startsWith('/vortex-market-premium/')
      ? '/vortex-market-premium/'
      : baseScope;
    const swUrl = `${swScope}sw.js`;

    // Unregister any old service worker from a mismatched scope (e.g. /vortex-market-premium/ on /)
    navigator.serviceWorker
      .getRegistrations()
      .then((regs) =>
        Promise.all(
          regs
            .filter((r) => {
              try {
                return new URL(r.scope).pathname !== swScope;
              } catch {
                return false;
              }
            })
            .map((r) => r.unregister().catch(() => false))
        )
      )
      .catch(() => {});

    navigator.serviceWorker
      .register(swUrl, { scope: swScope, updateViaCache: 'none' })
      .then((reg) => {
        promoteWaitingWorker(reg);

        reg.addEventListener('updatefound', () => {
          const installing = reg.installing;
          if (!installing) return;
          installing.addEventListener('statechange', () => {
            if (installing.state === 'installed' && navigator.serviceWorker.controller) {
              promoteWaitingWorker(reg);
            }
          });
        });

        const checkNow = () => {
          if (document.visibilityState === 'hidden') return;
          reg.update().catch(() => {});
          void checkServerBuildVersion(reg);
        };

        void reg.update().catch(() => {});
        void checkServerBuildVersion(reg);

        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible') {
            checkNow();
          }
        });
        window.addEventListener('focus', checkNow);
        window.addEventListener('online', checkNow);
        window.setInterval(checkNow, VERSION_CHECK_INTERVAL_MS);
      })
      .catch((error) => {
        console.warn(`${logPrefix} service worker registration skipped:`, error);
        void checkServerBuildVersion(null);
      });
  };

  registerAndMonitor();
}
