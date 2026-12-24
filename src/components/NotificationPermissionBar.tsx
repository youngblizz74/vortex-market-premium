import { useEffect, useState } from 'react';
import { Bell, BellRing, CheckCircle2, Settings, X } from 'lucide-react';
import {
  dismissNotificationPrompt,
  getNotificationPermission,
  isNotificationSupported,
  requestNotificationPermission,
  shouldShowNotificationPrompt,
  showBrowserNotification,
  type BrowserNotifPermission,
} from '../lib/notifications';

interface NotificationPermissionBarProps {
  forceOpen?: boolean;
  onForceOpenConsumed?: () => void;
  onPermissionChange?: (permission: BrowserNotifPermission) => void;
}

export function NotificationPermissionBar({
  forceOpen = false,
  onForceOpenConsumed,
  onPermissionChange,
}: NotificationPermissionBarProps) {
  const [visible, setVisible] = useState(false);
  const [permission, setPermission] = useState<BrowserNotifPermission>(() =>
    getNotificationPermission()
  );
  const [requesting, setRequesting] = useState(false);
  const [feedback, setFeedback] = useState('');

  useEffect(() => {
    if (!isNotificationSupported()) return;
    setPermission(Notification.permission);
    if (!shouldShowNotificationPrompt()) return;

    const timer = window.setTimeout(() => {
      if (Notification.permission === 'default') {
        setVisible(true);
      }
    }, 2400);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!forceOpen) return;
    const current = getNotificationPermission();
    setPermission(current);
    setFeedback('');
    if (current === 'denied') {
      setFeedback(
        'Notifications are currently blocked in your browser settings. Click the lock/tune icon next to the address bar to allow notifications.'
      );
    }
    setVisible(true);
    onForceOpenConsumed?.();
  }, [forceOpen, onForceOpenConsumed]);

  if (!visible || !isNotificationSupported()) return null;

  const handleDismiss = () => {
    dismissNotificationPrompt();
    setVisible(false);
    setFeedback('');
  };

  const handleAllow = async () => {
    setRequesting(true);
    setFeedback('');
    try {
      const next = await requestNotificationPermission();
      setPermission(next);
      onPermissionChange?.(next);

      if (next === 'granted') {
        await showBrowserNotification({
          title: 'Vortex Alerts Enabled',
          body: 'You will now receive instant notifications for new apps, updates, VIP offers, and account events.',
          tag: 'vortex-notif-enabled',
          url: '/',
        });
        setFeedback('Notifications enabled! You will now receive real-time event alerts.');
        window.setTimeout(() => {
          setVisible(false);
          setFeedback('');
        }, 1800);
      } else if (next === 'denied') {
        setFeedback(
          'Browser blocked notifications. Tap the site permissions icon in your browser address bar to allow notifications.'
        );
      } else {
        setFeedback('Permission prompt closed. Tap Allow Notifications whenever you are ready.');
      }
    } finally {
      setRequesting(false);
    }
  };

  return (
    <div
      className="fixed top-20 left-3 right-3 sm:left-1/2 sm:-translate-x-1/2 sm:max-w-lg z-[95] animate-slide-down"
      role="dialog"
      aria-label="Enable event notifications"
    >
      <div className="rounded-2xl border border-emerald-500/40 bg-[#13161D]/95 backdrop-blur-xl p-3.5 sm:p-4 shadow-[0_20px_50px_rgba(0,0,0,0.65)]">
        <div className="flex items-start gap-3">
          <div className="relative w-10 h-10 rounded-xl bg-emerald-500/15 border border-emerald-500/35 flex items-center justify-center text-emerald-400 shrink-0">
            {permission === 'granted' ? (
              <CheckCircle2 className="w-5 h-5" />
            ) : (
              <BellRing className="w-5 h-5" />
            )}
            {permission === 'default' && (
              <span className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-emerald-400 ring-2 ring-[#13161D] animate-pulse" />
            )}
          </div>

          <div className="flex-1 min-w-0">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="font-display text-sm font-bold text-white leading-tight">
                  {permission === 'granted'
                    ? 'Live Event Alerts Active'
                    : permission === 'denied'
                    ? 'Notifications Blocked'
                    : 'Allow Event Notifications'}
                </p>
                <p className="text-xs text-[#9CA3AF] mt-1 leading-relaxed">
                  {permission === 'granted'
                    ? 'Instant alerts are active for new releases, updates, VIP drops, and order activity.'
                    : 'Get instant alerts whenever new apps launch, updates ship, VIP offers drop, or account events occur.'}
                </p>
              </div>
              <button
                type="button"
                onClick={handleDismiss}
                className="p-1 text-[#9CA3AF] hover:text-white rounded-lg hover:bg-white/5 shrink-0"
                aria-label="Dismiss notification prompt"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {feedback && (
              <p
                className={`mt-2 text-[11px] leading-relaxed ${
                  permission === 'granted' ? 'text-emerald-300' : 'text-amber-300'
                }`}
              >
                {feedback}
              </p>
            )}

            {permission !== 'granted' && (
              <div className="mt-3 flex flex-wrap items-center gap-2">
                {permission === 'denied' ? (
                  <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-400/15 border border-amber-400/35 text-[11px] font-semibold text-amber-200">
                    <Settings className="w-3.5 h-3.5" />
                    Enable in Browser Site Settings
                  </span>
                ) : (
                  <button
                    type="button"
                    disabled={requesting}
                    onClick={handleAllow}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-[#0D0F13] text-xs font-extrabold transition-colors disabled:opacity-60"
                  >
                    <Bell className="w-3.5 h-3.5" />
                    <span>{requesting ? 'Requesting…' : 'Allow Notifications'}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleDismiss}
                  className="px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-xs font-semibold text-[#D1D5DB] transition-colors"
                >
                  Not now
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
