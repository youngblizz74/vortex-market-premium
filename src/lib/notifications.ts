import type { NotificationKind, UserPrivate } from '../types/marketplace';

export type BrowserNotifPermission = NotificationPermission | 'unsupported';

const DISMISS_STORAGE_KEY = 'vortex_notif_prompt_dismissed_at';
const DISMISS_COOLDOWN_MS = 7 * 24 * 60 * 60 * 1000;

export function isNotificationSupported(): boolean {
  return typeof window !== 'undefined' && 'Notification' in window;
}

export function getNotificationPermission(): BrowserNotifPermission {
  if (!isNotificationSupported()) return 'unsupported';
  return Notification.permission;
}

export function shouldShowNotificationPrompt(): boolean {
  if (!isNotificationSupported()) return false;
  if (Notification.permission !== 'default') return false;
  try {
    const raw = window.localStorage.getItem(DISMISS_STORAGE_KEY);
    if (raw) {
      const dismissedAt = Number(raw);
      if (Number.isFinite(dismissedAt) && Date.now() - dismissedAt < DISMISS_COOLDOWN_MS) {
        return false;
      }
    }
  } catch {
    // Ignore storage errors
  }
  return true;
}

export function dismissNotificationPrompt(): void {
  try {
    window.localStorage.setItem(DISMISS_STORAGE_KEY, String(Date.now()));
  } catch {
    // Ignore storage errors
  }
}

export function clearNotificationPromptDismiss(): void {
  try {
    window.localStorage.removeItem(DISMISS_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

export async function requestNotificationPermission(): Promise<BrowserNotifPermission> {
  if (!isNotificationSupported()) return 'unsupported';
  try {
    const result = await Notification.requestPermission();
    return result;
  } catch {
    return getNotificationPermission();
  }
}

export function isNotificationAllowedByPrefs(
  kind: NotificationKind,
  profile?: UserPrivate | null
): boolean {
  if (!profile) return true;
  if (kind === 'release') return profile.notifReleases !== false;
  if (kind === 'update') return profile.notifUpdates !== false;
  if (kind === 'announcement' || kind === 'vip_offer' || kind === 'vip_early_access') {
    return profile.notifAnnouncements !== false;
  }
  return true;
}

export async function showBrowserNotification(params: {
  title: string;
  body: string;
  tag?: string;
  icon?: string;
  url?: string;
}): Promise<boolean> {
  if (!isNotificationSupported() || Notification.permission !== 'granted') {
    return false;
  }

  const icon = params.icon || '/pwa-192x192.png';
  const badge = '/pwa-192x192.png';

  // Prefer Service Worker registration notifications (required for Android Chrome & installed PWAs)
  if ('serviceWorker' in navigator) {
    try {
      const reg = await Promise.race([
        navigator.serviceWorker.ready,
        new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 1200)),
      ]);
      if (reg && typeof reg.showNotification === 'function') {
        await reg.showNotification(params.title, {
          body: params.body,
          icon,
          badge,
          tag: params.tag,
          data: { url: params.url || '/' },
        });
        return true;
      }
    } catch {
      // Fall back to direct Notification constructor
    }
  }

  try {
    const n = new Notification(params.title, {
      body: params.body,
      icon,
      tag: params.tag,
    });
    n.onclick = () => {
      try {
        window.focus();
        n.close();
      } catch {
        // Ignore
      }
    };
    return true;
  } catch {
    return false;
  }
}
