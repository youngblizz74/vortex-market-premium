import React, { useEffect, useState } from 'react';
import { Download, Sparkles, X, RefreshCw } from 'lucide-react';

export function InstallAppBanner() {
  const [showBanner, setShowBanner] = useState(false);
  const [hasUpdate, setHasUpdate] = useState(false);
  const [deferredPrompt, setDeferredPrompt] = useState<any>(null);

  useEffect(() => {
    // Check if running as PWA or standalone
    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as any).standalone === true;

    // Check if there's a stored update flag
    const updateAvailable = localStorage.getItem('vortex_app_update_available') === 'true';
    setHasUpdate(updateAvailable);

    // If already installed as PWA and no update, don't show prompt
    if (isStandalone && !updateAvailable) {
      setShowBanner(false);
      return;
    }

    const handler = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e);
      setShowBanner(true);
    };

    window.addEventListener('beforeinstallprompt', handler);

    // Show banner by default for browser visitors if not dismissed recently
    const dismissed = localStorage.getItem('vortex_install_dismissed');
    if (!isStandalone && !dismissed) {
      setShowBanner(true);
    } else if (updateAvailable) {
      setShowBanner(true);
    }

    return () => {
      window.removeEventListener('beforeinstallprompt', handler);
    };
  }, []);

  const handleInstallClick = async () => {
    if (deferredPrompt) {
      deferredPrompt.prompt();
      const choiceResult = await deferredPrompt.userChoice;
      if (choiceResult.outcome === 'accepted') {
        setShowBanner(false);
        localStorage.setItem('vortex_install_dismissed', 'true');
        localStorage.removeItem('vortex_app_update_available');
      }
      setDeferredPrompt(null);
    } else {
      // Fallback instruction for browsers without beforeinstallprompt
      alert('To install Vortex Market, tap your browser menu (...) and select "Add to Home Screen" or "Install App".');
    }
  };

  const handleDismiss = () => {
    setShowBanner(false);
    localStorage.setItem('vortex_install_dismissed', 'true');
  };

  if (!showBanner) return null;

  return (
    <div className="fixed bottom-4 left-4 right-4 sm:left-auto sm:right-6 sm:max-w-md z-50 bg-[#13161D] border border-emerald-500/40 rounded-2xl p-4 shadow-2xl backdrop-blur-xl animate-bounce-subtle">
      <div className="flex items-start gap-3.5">
        <div className="w-10 h-10 rounded-xl bg-emerald-500/20 border border-emerald-500/40 flex items-center justify-center text-emerald-400 shrink-0">
          {hasUpdate ? <RefreshCw className="w-5 h-5 animate-spin" /> : <Download className="w-5 h-5" />}
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <h4 className="font-display text-sm font-bold text-white truncate">
              {hasUpdate ? 'New App Update Available!' : 'Install Vortex Market App'}
            </h4>
            <button
              type="button"
              onClick={handleDismiss}
              className="text-[#9CA3AF] hover:text-white p-1"
              aria-label="Dismiss banner"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <p className="text-xs text-[#9CA3AF] mt-0.5 leading-relaxed">
            {hasUpdate
              ? 'A fresh performance update with bug fixes & new VIP APKs is ready for installation.'
              : 'Install our fast PWA app for instant offline access, push alerts, and high-speed downloads.'}
          </p>

          <div className="mt-3 flex items-center gap-2.5">
            <button
              type="button"
              onClick={handleInstallClick}
              className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-[#0D0F13] text-xs font-bold transition-colors shadow-lg flex items-center gap-1.5"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>{hasUpdate ? 'Update Now' : 'Get App Now'}</span>
            </button>
            <button
              type="button"
              onClick={handleDismiss}
              className="px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-[#D1D5DB] text-xs font-semibold transition-colors"
            >
              Later
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
