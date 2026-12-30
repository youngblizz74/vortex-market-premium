import { useEffect, useState } from 'react';
import { Download, X, Smartphone, Share, Monitor, ExternalLink } from 'lucide-react';
import { openInstallGuideModal, usePWAInstall } from '../lib/pwaInstall';
import { usePreferences } from '../contexts/PreferencesContext';

const DISMISS_DAYS = 7;

function getDismissKey(appMode: 'admin' | 'user') {
  return appMode === 'admin'
    ? 'vortex_install_dismissed_at_admin'
    : 'vortex_install_dismissed_at_user';
}

function wasRecentlyDismissed(appMode: 'admin' | 'user') {
  try {
    const dismissedAt = Number(localStorage.getItem(getDismissKey(appMode)) || 0);
    return dismissedAt > 0 && Date.now() - dismissedAt < DISMISS_DAYS * 24 * 60 * 60 * 1000;
  } catch {
    return false;
  }
}

interface InstallAppBannerProps {
  appMode?: 'admin' | 'user';
  brandName?: string;
  brandIconUrl?: string;
}

export function GetAppButton({
  appMode = 'user',
  variant = 'header',
  brandName,
}: {
  appMode?: 'admin' | 'user';
  variant?: 'header' | 'drawer';
  brandName?: string;
}) {
  const { isInstallable, isInstalled, triggerInstall } = usePWAInstall();
  const { platformSettings } = usePreferences();
  const resolvedBrand =
    brandName?.trim() ||
    (appMode === 'admin' ? platformSettings.adminAppName : platformSettings.userAppName) ||
    (appMode === 'admin' ? 'Vortex Admin' : 'Vortex App');

  if (isInstalled) return null;

  const handleClick = async () => {
    const outcome = await triggerInstall();
    if (outcome === 'unavailable') {
      openInstallGuideModal();
    }
  };

  if (variant === 'drawer') {
    return (
      <button
        type="button"
        onClick={handleClick}
        className="w-full flex items-center justify-between gap-3 px-3.5 py-3 rounded-xl text-xs font-bold bg-emerald-500/15 text-emerald-300 border border-emerald-500/35 hover:bg-emerald-500/25 transition-colors"
      >
        <span className="flex items-center gap-2.5 min-w-0">
          <Download className="w-4 h-4 text-emerald-400 shrink-0" />
          <span className="truncate">Get {resolvedBrand}</span>
        </span>
        <span className="px-2 py-0.5 rounded-md bg-emerald-500 text-[#0D0F13] text-[10px] font-extrabold shrink-0">
          {isInstallable ? 'INSTALL' : 'GET'}
        </span>
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={handleClick}
      className="inline-flex items-center gap-1 sm:gap-1.5 px-2 sm:px-2.5 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-[#0D0F13] text-[11px] font-extrabold transition-colors whitespace-nowrap shrink-0 shadow-sm active:scale-95"
      title={`Install ${resolvedBrand}`}
    >
      <Download className="w-3.5 h-3.5 shrink-0" />
      <span className="hidden min-[420px]:inline">{isInstallable ? 'Install App' : 'Get App'}</span>
      <span className="min-[420px]:hidden">{isInstallable ? 'Install' : 'Get'}</span>
    </button>
  );
}

export function InstallAppBanner({
  appMode = 'user',
  brandName,
  brandIconUrl,
}: InstallAppBannerProps) {
  const { isInstallable, isInstalled, isIOS, isInIframe, isInAppBrowser, triggerInstall } =
    usePWAInstall();
  const { platformSettings } = usePreferences();
  const resolvedName =
    brandName?.trim() ||
    (appMode === 'admin' ? platformSettings.adminAppName : platformSettings.userAppName) ||
    (appMode === 'admin' ? 'Vortex Admin' : 'Vortex Market');
  const resolvedIcon =
    brandIconUrl?.trim() ||
    (appMode === 'admin' ? platformSettings.adminAppIconUrl : platformSettings.userAppIconUrl) ||
    `${import.meta.env.BASE_URL}${appMode === 'admin' ? 'admin-pwa-192x192.png' : 'pwa-192x192.png'}`;
  const appTitle = `Get ${resolvedName}`;
  const appDescription =
    appMode === 'admin'
      ? `Install ${resolvedName} on your phone or desktop for instant full-screen access.`
      : `Install ${resolvedName} on your home screen for a fast, full-screen app experience.`;

  const [showBanner, setShowBanner] = useState(false);
  const [showInstructions, setShowInstructions] = useState(false);

  useEffect(() => {
    if (isInstalled) {
      setShowBanner(false);
      setShowInstructions(false);
      return;
    }

    if (isInstallable && !wasRecentlyDismissed(appMode)) {
      setShowBanner(true);
    }

    const timer = window.setTimeout(() => {
      if (!isInstalled && !wasRecentlyDismissed(appMode)) {
        setShowBanner(true);
      }
    }, 1400);

    const onOpenGuide = () => {
      setShowInstructions(true);
    };

    window.addEventListener('vortex:open-install-guide', onOpenGuide);

    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('vortex:open-install-guide', onOpenGuide);
    };
  }, [appMode, isInstallable, isInstalled]);

  const handleInstall = async () => {
    const outcome = await triggerInstall();
    if (outcome === 'accepted') {
      setShowBanner(false);
      setShowInstructions(false);
      try {
        localStorage.removeItem(getDismissKey(appMode));
      } catch {
        /* storage may be unavailable */
      }
      return;
    }
    if (outcome === 'unavailable') {
      setShowInstructions(true);
    }
  };

  const dismiss = () => {
    setShowBanner(false);
    setShowInstructions(false);
    try {
      localStorage.setItem(getDismissKey(appMode), String(Date.now()));
    } catch {
      /* storage may be unavailable */
    }
  };

  if (isInstalled || (!showBanner && !showInstructions)) return null;

  const currentUrl = typeof window !== 'undefined' ? window.location.href : '/';

  return (
    <>
      {showBanner && (
        <aside
          className={`fixed left-4 right-4 sm:left-auto sm:right-6 sm:max-w-md z-[100] rounded-2xl border border-emerald-500/35 bg-[#13161D]/95 p-4 shadow-2xl backdrop-blur-xl ${
            appMode === 'user' ? 'bottom-[88px] sm:bottom-6' : 'bottom-4'
          }`}
          aria-label={appTitle}
        >
          <div className="flex items-start gap-3.5">
            <img
              src={resolvedIcon}
              alt={resolvedName}
              referrerPolicy="no-referrer"
              className="w-12 h-12 rounded-xl bg-transparent object-contain shrink-0"
            />
            <div className="flex-1 min-w-0">
              <div className="flex items-center justify-between gap-2">
                <h4 className="font-display text-sm font-bold text-white">{appTitle}</h4>
                <button
                  type="button"
                  onClick={dismiss}
                  className="text-[#9CA3AF] hover:text-white p-1"
                  aria-label="Close install banner"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <p className="text-xs text-[#9CA3AF] mt-1 leading-relaxed">{appDescription}</p>
              <div className="mt-3 flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleInstall}
                  className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-[#0D0F13] text-xs font-extrabold transition-colors flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{isInstallable ? 'Install App' : 'Get App'}</span>
                </button>
                <button
                  type="button"
                  onClick={dismiss}
                  className="px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-[#D1D5DB] text-xs font-semibold"
                >
                  Later
                </button>
              </div>
            </div>
          </div>
        </aside>
      )}

      {showInstructions && (
        <div
          className="fixed inset-0 z-[110] flex items-end sm:items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          role="presentation"
          onClick={(event) => {
            if (event.target === event.currentTarget) setShowInstructions(false);
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="vortex-install-title"
            className="w-full max-w-md rounded-3xl border border-white/10 bg-[#13161D] p-5 shadow-2xl"
          >
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <img
                  src={resolvedIcon}
                  alt={resolvedName}
                  referrerPolicy="no-referrer"
                  className="w-10 h-10 rounded-lg bg-transparent object-contain shrink-0"
                />
                <h3 id="vortex-install-title" className="font-display text-base font-bold text-white">
                  {appTitle}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowInstructions(false)}
                className="p-2 text-[#9CA3AF] hover:text-white"
                aria-label="Close instructions"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="mt-4 space-y-3 text-sm text-[#D1D5DB]">
              {isInstallable && (
                <button
                  type="button"
                  onClick={handleInstall}
                  className="w-full rounded-2xl bg-emerald-500 hover:bg-emerald-400 px-4 py-3 text-sm font-extrabold text-[#0D0F13] transition-colors flex items-center justify-center gap-2 shadow-lg"
                >
                  <Download className="w-4 h-4" />
                  <span>Install {resolvedName} Now</span>
                </button>
              )}

              {isInIframe && (
                <div className="rounded-2xl border border-amber-400/30 bg-amber-400/10 p-3 text-xs text-amber-200 leading-relaxed space-y-2">
                  <p>
                    Browsers disable direct app installation inside embedded previews (or only show{' '}
                    <strong>Create shortcut</strong>). Open this page directly in Chrome, Edge, or Safari to get the 1-tap{' '}
                    <strong>Install</strong> button.
                  </p>
                  <a
                    href={currentUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 text-[#0D0F13] px-3 py-1.5 text-xs font-extrabold hover:bg-amber-300 transition-colors"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Open Directly in Browser</span>
                  </a>
                </div>
              )}

              {isInAppBrowser && !isInIframe && (
                <div className="rounded-2xl border border-amber-400/30 bg-amber-400/10 p-3 text-xs text-amber-200 leading-relaxed">
                  You are inside an in-app browser, which only supports shortcuts. Tap the top-right menu (⋮) and choose{' '}
                  <strong>Open in Chrome</strong> or <strong>Open in Safari</strong> to install the full app.
                </div>
              )}

              {!isIOS && (
                <div className="rounded-2xl bg-white/5 p-3">
                  <p className="font-semibold text-white flex items-center gap-2">
                    <Smartphone className="w-4 h-4 text-emerald-400 shrink-0" />
                    <span>Android · Chrome / Edge</span>
                  </p>
                  <p className="mt-1 text-xs text-[#D1D5DB]">
                    Tap the browser menu (<strong className="text-white">⋮</strong>) and choose{' '}
                    <strong className="text-emerald-300">Add to Home screen</strong> →{' '}
                    <strong className="text-emerald-300">Install</strong> (avoid <em>Create shortcut</em> or Incognito tabs).
                  </p>
                </div>
              )}

              <div className="rounded-2xl bg-white/5 p-3">
                <p className="font-semibold text-white flex items-center gap-2">
                  <Share className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span>iPhone / iPad · Safari</span>
                </p>
                <p className="mt-1 text-xs text-[#D1D5DB]">
                  Tap <strong className="text-white">Share</strong> in Safari, scroll down and choose{' '}
                  <strong className="text-emerald-300">Add to Home Screen</strong>, then tap <strong className="text-white">Add</strong>.
                </p>
              </div>

              {!isIOS && (
                <div className="rounded-2xl bg-white/5 p-3">
                  <p className="font-semibold text-white flex items-center gap-2">
                    <Monitor className="w-4 h-4 text-emerald-400 shrink-0" />
                    <span>Desktop · Chrome / Edge</span>
                  </p>
                  <p className="mt-1 text-xs text-[#D1D5DB]">
                    Click the <strong className="text-emerald-300">Install</strong> icon in the address bar or open browser menu →{' '}
                    <strong className="text-emerald-300">
                      Cast, save, and share → Install {resolvedName}
                    </strong>.
                  </p>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => setShowInstructions(false)}
              className="mt-5 w-full rounded-xl bg-emerald-500 hover:bg-emerald-400 px-4 py-3 text-sm font-bold text-[#0D0F13] transition-colors"
            >
              Got it
            </button>
          </section>
        </div>
      )}
    </>
  );
}
