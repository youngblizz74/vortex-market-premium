import { useEffect, useState } from 'react';

interface VortexSplashScreenProps {
  /** True while the app is actively initializing on first cold boot. */
  active: boolean;
  ariaLabel?: string;
  subtitle?: string;
  ownerName?: string;
  logoSrc?: string;
  logoAlt?: string;
}

const EXIT_FADE_MS = 420;

export function VortexSplashScreen({
  active,
  ariaLabel = 'Vortex Premium Market loading',
  subtitle = 'PREMIUM ANDROID APK VERIFIED PLATFORM',
  ownerName = 'VORTEX PREMIUM MARKET',
  logoSrc,
  logoAlt = 'Vortex',
}: VortexSplashScreenProps) {
  const [mounted, setMounted] = useState(active);
  const [exiting, setExiting] = useState(false);

  useEffect(() => {
    if (active) {
      setMounted(true);
      setExiting(false);
      return;
    }

    if (!mounted) return;
    setExiting(true);
    const timer = window.setTimeout(() => {
      setMounted(false);
      setExiting(false);
    }, EXIT_FADE_MS);

    return () => window.clearTimeout(timer);
  }, [active, mounted]);

  if (!mounted) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      aria-label={ariaLabel}
      className={`fixed inset-0 z-[120] flex items-center justify-center bg-[#07090D] transition-opacity duration-[420ms] ease-out ${
        exiting ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
    >
      {/* Ambient background glow */}
      <div className="absolute inset-0 overflow-hidden pointer-events-none">
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[360px] h-[360px] rounded-full bg-emerald-500/12 blur-[100px]" />
        <div className="absolute top-1/4 right-1/4 w-[240px] h-[240px] rounded-full bg-sky-500/10 blur-[90px]" />
      </div>

      <div className="relative z-10 flex flex-col items-center justify-center px-6 text-center max-w-md">
        {logoSrc ? (
          <img src={logoSrc} alt={logoAlt} className="vortex-splash-logo" />
        ) : (
          <div className="vortex-splash-emblem">
            <span className="vortex-splash-emblem-core">V</span>
          </div>
        )}

        <div className="vortex-splash-wordmark" aria-hidden="true">
          <span className="vortex-splash-v">V</span>
          <span className="vortex-splash-rest-track">
            <span className="vortex-splash-rest">ORTEX</span>
          </span>
        </div>

        <p className="vortex-splash-subtitle mt-2 text-xs sm:text-sm font-bold tracking-[0.2em] text-[#34D399]" aria-hidden="true">
          {subtitle}
        </p>

        {ownerName && (
          <div className="vortex-splash-badge mt-2 text-[11px] text-[#9CA3AF] font-medium" aria-hidden="true">
            <span className="vortex-splash-dot" />
            <span>{ownerName}</span>
          </div>
        )}

        {/* Pulsing loading bar */}
        <div className="vortex-splash-bar mt-6" aria-hidden="true">
          <div className="vortex-splash-bar-fill" />
        </div>
      </div>
    </div>
  );
}
