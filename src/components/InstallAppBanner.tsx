import { useEffect, useState } from 'react';
import { Download, X, Smartphone, Share } from 'lucide-react';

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
    ? 'Add the Vortex Admin workspace to your home screen for quick, full-screen access.'
    : '{appDescription}';
  const [showBanner, setShowBanner] = useState(false);
  const [showInstructions, setShowInstructions] = useState(false);
  const [deferredPrompt, setDeferredPrompt] = useState<InstallPromptEvent | null>(null);

  useEffect(() => {
    if (isStandalone()) return;

    const onBeforeInstallPrompt = (event: Event) => {
      event.preventDefault();
      setDeferredPrompt(event as InstallPromptEvent);
      if (!wasRecentlyDismissed()) setShowBanner(true);
    };

    const onInstalled = () => {
      setShowBanner(false);
      setShowInstructions(false);
      setDeferredPrompt(null);
      try { localStorage.removeItem(DISMISS_KEY); } catch { /* storage may be unavailable */ }
    };

    window.addEventListener('beforeinstallprompt', onBeforeInstallPrompt);
    window.addEventListener('appinstalled', onInstalled);

    // Some browsers (including iOS Safari) do not expose beforeinstallprompt.
    // Show a gentle fallback so users can find the browser's own install action.
    const timer = window.setTimeout(() => {
      if (!wasRecentlyDismissed() && !isStandalone()) setShowBanner(true);
    }, 2500);

    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('beforeinstallprompt', onBeforeInstallPrompt);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  const handleInstall = async () => {
    if (!deferredPrompt) {
      setShowInstructions(true);
      return;
    }

    try {
      await deferredPrompt.prompt();
      const result = await deferredPrompt.userChoice;
      if (result.outcome === 'accepted') setShowBanner(false);
    } catch {
      setShowInstructions(true);
    } finally {
      setDeferredPrompt(null);
    }
  };

  const dismiss = () => {
    setShowBanner(false);
    setShowInstructions(false);
    try { localStorage.setItem(DISMISS_KEY, String(Date.now())); } catch { /* storage may be unavailable */ }
  };

  if (!showBanner && !showInstructions) return null;

  return (
    <>
      {showBanner && (
        <aside className="fixed bottom-4 left-4 right-4 sm:left-auto sm:right-6 sm:max-w-md z-[100] rounded-2xl border border-emerald-500/35 bg-[#13161D]/95 p-4 shadow-2xl backdrop-blur-xl" aria-label="Install Vortex Market">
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
              <p className="text-xs text-[#9CA3AF] mt-1 leading-relaxed">
                Add Vortex to your home screen for a full-screen app experience.
              </p>
              <div className="mt-3 flex items-center gap-2">
                <button type="button" onClick={handleInstall} className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-[#0D0F13] text-xs font-bold transition-colors flex items-center gap-1.5">
                  <Download className="w-3.5 h-3.5" />
                  <span>{deferredPrompt ? 'Install App' : 'How to Install'}</span>
                </button>
                <button type="button" onClick={dismiss} className="px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-[#D1D5DB] text-xs font-semibold">
                  Later
                </button>
              </div>
            </div>
          </div>
        </aside>
      )}

      {showInstructions && (
        <div className="fixed inset-0 z-[110] flex items-end sm:items-center justify-center bg-black/70 p-4" role="presentation" onClick={(event) => {
          if (event.target === event.currentTarget) setShowInstructions(false);
        }}>
          <section role="dialog" aria-modal="true" aria-labelledby="vortex-install-title" className="w-full max-w-md rounded-3xl border border-white/10 bg-[#13161D] p-5 shadow-2xl">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-xl bg-emerald-500/15 flex items-center justify-center text-emerald-400"><Smartphone className="w-5 h-5" /></div>
                <h3 id="vortex-install-title" className="font-display text-base font-bold text-white">{appTitle}</h3>
              </div>
              <button type="button" onClick={() => setShowInstructions(false)} className="p-2 text-[#9CA3AF] hover:text-white" aria-label="Close instructions"><X className="w-5 h-5" /></button>
            </div>
            <div className="mt-4 space-y-3 text-sm text-[#D1D5DB]">
              <div className="rounded-2xl bg-white/5 p-3">
                <p className="font-semibold text-white">Android · Chrome</p>
                <p className="mt-1">Open the browser menu (⋮), then choose <strong className="text-emerald-300">Install app</strong> or <strong className="text-emerald-300">Add to Home screen</strong>.</p>
              </div>
              <div className="rounded-2xl bg-white/5 p-3">
                <p className="font-semibold text-white">iPhone · Safari</p>
                <p className="mt-1 flex items-center gap-1.5">Tap <Share className="inline w-4 h-4" /> Share, choose <strong className="text-emerald-300">Add to Home Screen</strong>, then tap Add.</p>
              </div>
              <p className="text-xs text-[#9CA3AF]">The exact wording can vary by browser. If Install App is not listed, make sure this page is open over HTTPS and reload it.</p>
            </div>
            <button type="button" onClick={() => setShowInstructions(false)} className="mt-5 w-full rounded-xl bg-emerald-500 px-4 py-3 text-sm font-bold text-[#0D0F13]">Got it</button>
          </section>
        </div>
      )}
    </>
  );
}
