import { useEffect, useState } from 'react';

interface VortexSplashScreenProps {
  /** True while the app is actively initializing (no artificial delay). */
  active: boolean;
  ariaLabel?: string;
  appName?: string;
  subtitle?: string;
  ownerName?: string;
  logoSrc?: string;
  logoAlt?: string;
}

const EXIT_FADE_MS = 380;

export function VortexSplashScreen({
  active,
  ariaLabel = 'Vortex Premium Market loading',
  appName = 'VORTEX',
  subtitle = 'PREMIUM MARKET',
  ownerName,
  logoSrc,
  logoAlt = 'Vortex',
}: VortexSplashScreenProps) {
  const [mounted, setMounted] = useState(active);
  const [exiting, setExiting] = useState(false);
  const cleanWordmark = (appName || 'VORTEX').trim().toUpperCase() || 'VORTEX';
  const leadChar = cleanWordmark.slice(0, 1);
  const restChars = cleanWordmark.slice(1);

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
      className={`fixed inset-0 z-[120] flex items-center justify-center bg-[#000000] transition-opacity duration-[380ms] ease-out ${
        exiting ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
    >
      <div className="flex flex-col items-center justify-center px-6 text-center">
        {logoSrc && (
          <img
            src={logoSrc}
            alt={logoAlt}
            className="vortex-splash-logo"
          />
        )}
        <div className="vortex-splash-wordmark" aria-hidden="true">
          <span className="vortex-splash-v">{leadChar}</span>
          {restChars && (
            <span className="vortex-splash-rest-track">
              <span className="vortex-splash-rest">{restChars}</span>
            </span>
          )}
        </div>
        <p className="vortex-splash-subtitle" aria-hidden="true">
          {subtitle}
        </p>
        {ownerName && (
          <p className="vortex-splash-credit" aria-hidden="true">
            {ownerName}
          </p>
        )}
      </div>
    </div>
  );
}
