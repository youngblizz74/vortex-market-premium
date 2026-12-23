import { useEffect, useState } from 'react';
import { Download, X } from 'lucide-react';

type InstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform?: string }>;
};

const DISMISS_KEY = 'vortex_install_dismissed_at';
const DISMISS_DAYS = 7;

function isStandalone() {
  return window.matchMedia('(display-mode: standalone)').matches ||
    (window.navigator as Navigator & { standalone?: boolean }).standalone === true;
}

function wasRecentlyDismissed() {
  try {
    const dismissedAt = Number(localStorage.getItem(DISMISS_KEY) || 0);
    return dismissedAt > 0 && Date.now() - dismissedAt < DISMISS_DAYS * 24 * 60 * 60 * 1000;
  } catch {
    return false;
  }
}

interface InstallAppBannerProps {
  appMode?: 'admin' | 'user';
}

export function InstallAppBanner({ appMode = 'user' }: InstallAppBannerProps) {
  const appTitle = appMode === 'admin' ? 'Install Vortex Admin' : 'Install Vortex Market';
  const appDescription = appMode === 'admin'
    ? 'Install the Vortex Admin workspace for quick, full-screen access.'
    : 'Install Vortex on your device for a full-screen app experience.';
  const [showBanner, setShowBanner] = useState(false);
  const [deferredPrompt, setDeferredPrompt] = useState<InstallPromptEvent | null>(null);

  useEffect(() => {
    if (isStandalone()) return;

    const onBeforeInstallPrompt = (event: Event) => {
      // Keep the browser's native install prompt available for the button click.
      event.preventDefault();
      const installEvent = event as InstallPromptEvent;
      setDeferredPrompt(installEvent);
      if (!wasRecentlyDismissed()) setShowBanner(true);
    };

    const onInstalled = () => {
      setShowBanner(false);
      setDeferredPrompt(null);
      try { localStorage.removeItem(DISMISS_KEY); } catch { /* storage may be unavailable */ }
    };

    window.addEventListener('beforeinstallprompt', onBeforeInstallPrompt);
    window.addEventListener('appinstalled', onInstalled);

    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstallPrompt);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  const handleInstall = async () => {
    // Never replace a real installation with a browser shortcut tutorial.
    if (!deferredPrompt) {
      setShowBanner(false);
      return;
    }

    const installEvent = deferredPrompt;
    setDeferredPrompt(null);

    try {
      await installEvent.prompt();
      await installEvent.userChoice;
      setShowBanner(false);
    } catch (error) {
      console.error('Vortex native install prompt failed:', error);
      setShowBanner(false);
    }
  };

  const dismiss = () => {
    setShowBanner(false);
    setDeferredPrompt(null);
    try { localStorage.setItem(DISMISS_KEY, String(Date.now())); } catch { /* storage may be unavailable */ }
  };

  // Only show the install banner when the browser has supplied its native PWA prompt.
  // If installability requirements are not met, do not mislead users with "Create shortcut" instructions.
  if (!showBanner || !deferredPrompt || isStandalone()) return null;

  return (
    <aside
      className="fixed bottom-4 left-4 right-4 sm:left-auto sm:right-6 sm:max-w-md z-[100] rounded-2xl border border-emerald-500/35 bg-[#13161D]/95 p-4 shadow-2xl backdrop-blur-xl"
      aria-label={appTitle}
      aria-live="polite"
    >
      <div className="flex items-start gap-3.5">
        <div className="w-11 h-11 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400 shrink-0">
          <Download className="w-5 h-5" />
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <h4 className="font-display text-sm font-bold text-white">{appTitle}</h4>
            <button type="button" onClick={dismiss} className="text-[#9CA3AF] hover:text-white p-1" aria-label="Close install banner">
              <X className="w-4 h-4" />
            </button>
          </div>
          <p className="text-xs text-[#9CA3AF] mt-1 leading-relaxed">{appDescription}</p>
          <div className="mt-3 flex items-center gap-2">
            <button
              type="button"
              onClick={handleInstall}
              className="min-h-11 px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-[#0D0F13] text-xs font-bold transition-colors flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Install App</span>
            </button>
            <button type="button" onClick={dismiss} className="min-h-11 px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-[#D1D5DB] text-xs font-semibold">
              Later
            </button>
          </div>
        </div>
      </div>
    </aside>
  );
}
