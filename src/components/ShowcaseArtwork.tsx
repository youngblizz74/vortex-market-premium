import { useRef, useState } from 'react';
import { ShieldCheck, Star } from 'lucide-react';
import type { AppEntry } from '../types/marketplace';
import { AppIcon } from './AppIcon';
import { APP_ICON_PALETTES } from '../data/seedCatalog';
import { isSafeUrl } from '../lib/format';

interface ShowcaseArtworkProps {
  app: AppEntry;
  versionLabel: string;
  fileSizeLabel: string;
  gallery: string[];
  securityVerified: boolean;
  onOpenGallery: (index: number) => void;
}

export function ShowcaseArtwork({
  app,
  versionLabel,
  fileSizeLabel,
  gallery,
  securityVerified,
  onOpenGallery,
}: ShowcaseArtworkProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [parallax, setParallax] = useState({ x: 0, y: 0 });

  const primaryArt = gallery[0] && isSafeUrl(gallery[0]) ? gallery[0] : '';
  const secondaryArt = gallery[1] && isSafeUrl(gallery[1]) ? gallery[1] : primaryArt;

  const palette = APP_ICON_PALETTES[app.id] || {
    bg: '#14332A',
    accent: '#10B981',
    monogram: app.title.slice(0, 2).toUpperCase(),
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced || !containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / rect.width - 0.5;
    const ny = (e.clientY - rect.top) / rect.height - 0.5;
    setParallax({ x: nx * 12, y: ny * 10 });
  };

  const handleMouseLeave = () => {
    setParallax({ x: 0, y: 0 });
  };

  return (
    <div
      ref={containerRef}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      className="relative flex items-center justify-center min-h-[290px] sm:min-h-[340px] lg:min-h-[365px] select-none py-3"
    >
      {/* Subtle Decorative Ambient Backdrops */}
      <div
        aria-hidden="true"
        className="absolute w-56 h-56 sm:w-72 sm:h-72 rounded-full bg-gradient-to-br from-[#10B981]/20 via-[#34D399]/14 to-transparent blur-3xl pointer-events-none"
        style={{
          transform: `translate3d(${parallax.x * -0.5}px, ${parallax.y * -0.5}px, 0)`,
          transition: 'transform 320ms cubic-bezier(0.22, 1, 0.36, 1)',
        }}
      />
      <div
        aria-hidden="true"
        className="hidden sm:block absolute w-[250px] h-[250px] rounded-full border border-[#10B981]/14 pointer-events-none"
        style={{
          transform: `translate3d(${parallax.x * -0.25}px, ${parallax.y * -0.25}px, 0)`,
          transition: 'transform 420ms cubic-bezier(0.22, 1, 0.36, 1)',
        }}
      />

      {/* Secondary Tilted Screenshot Preview Card (background depth layer) */}
      {secondaryArt && (
        <div
          className="hidden sm:block absolute left-2 xl:left-0 bottom-8 z-[5]"
          style={{
            transform: `translate3d(${parallax.x * -0.4}px, ${parallax.y * -0.3}px, 0)`,
            transition: 'transform 340ms cubic-bezier(0.22, 1, 0.36, 1)',
          }}
        >
          <button
            type="button"
            onClick={() => onOpenGallery(gallery.length > 1 ? 1 : 0)}
            className="w-[162px] aspect-[16/10] rounded-2xl overflow-hidden bg-white p-1 shadow-[0_18px_40px_-14px_rgba(15,23,20,0.22)] ring-1 ring-black/[0.06] showcase-float-alt group cursor-pointer focus:outline-none block"
            aria-label="Preview screenshot"
          >
            <div className="w-full h-full rounded-[11px] overflow-hidden bg-[#E5ECE8]">
              <img
                src={secondaryArt}
                alt={`${app.title} preview screen`}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover transition-transform duration-500 ease-out group-hover:scale-105"
              />
            </div>
          </button>
        </div>
      )}

      {/* Primary Floating Android Device Mockup */}
      <div
        className="relative z-10"
        style={{
          transform: `perspective(1100px) translate3d(${parallax.x * 0.8}px, ${parallax.y * 0.8}px, 0) rotateY(${parallax.x * 0.3}deg) rotateX(${parallax.y * -0.2}deg)`,
          transition: 'transform 260ms cubic-bezier(0.22, 1, 0.36, 1)',
        }}
      >
        <div className="showcase-float">
        <div className="w-[198px] sm:w-[218px] rounded-[32px] bg-[#121615] p-[7px] showcase-phone-shadow ring-1 ring-black/15">
          {/* Device Screen */}
          <div className="relative rounded-[25px] overflow-hidden bg-[#0F1413] aspect-[9/15.8] flex flex-col">
            {/* Subtle Android Camera Punch-Hole */}
            <div
              aria-hidden="true"
              className="absolute top-2.5 left-1/2 -translate-x-1/2 z-20 w-2.5 h-2.5 rounded-full bg-black ring-1 ring-white/10"
            />

            {/* Hero Screenshot Backdrop inside Phone */}
            <button
              type="button"
              onClick={() => gallery.length > 0 && onOpenGallery(0)}
              className="relative flex-1 w-full text-left overflow-hidden group"
              aria-label={`Open ${app.title} full screenshot`}
            >
              {primaryArt ? (
                <img
                  src={primaryArt}
                  alt={`${app.title} showcase`}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover transition-transform duration-700 ease-out group-hover:scale-[1.04]"
                />
              ) : (
                <div
                  className="w-full h-full"
                  style={{
                    background: `linear-gradient(155deg, ${palette.accent} 0%, ${palette.bg} 100%)`,
                  }}
                />
              )}

              {/* Legibility Gradient */}
              <div className="absolute inset-0 bg-gradient-to-t from-[#0A0F0D] via-[#0A0F0D]/35 to-black/25" />

              {/* Status Bar Time */}
              <div className="absolute top-2.5 left-4 right-4 flex items-center justify-between text-[10px] font-medium text-white/85">
                <span className="tabular-nums">9:41</span>
                <span className="text-[9px] tracking-wide uppercase text-white/75">5G</span>
              </div>

              {/* In-Device App Preview Sheet */}
              <div className="absolute bottom-0 left-0 right-0 p-4 space-y-3">
                <div className="flex items-center gap-3">
                  <AppIcon
                    appId={app.id}
                    title={app.title}
                    iconUrl={app.iconUrl}
                    size="md"
                    className="!w-12 !h-12 !rounded-2xl shadow-lg ring-1 ring-white/20"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-white truncate leading-tight">
                      {app.title}
                    </p>
                    <p className="text-[11px] text-white/75 truncate mt-0.5">
                      {app.developerName}
                    </p>
                  </div>
                </div>

                <div className="flex items-center justify-between text-[10px] text-white/85 pt-2 border-t border-white/15">
                  <span className="inline-flex items-center gap-1 font-medium tabular-nums">
                    <Star className="w-3 h-3 fill-[#34D399] text-[#34D399]" />
                    {app.ratingCount > 0 ? app.ratingAvg.toFixed(1) : 'New'}
                  </span>
                  <span className="font-mono-nums text-white/80">v{versionLabel}</span>
                  <span className="font-mono-nums text-white/80">{fileSizeLabel}</span>
                </div>

                <div className="w-full py-2 rounded-xl bg-gradient-to-r from-[#059669] via-[#10B981] to-[#34D399] text-center text-[11px] font-bold tracking-wide text-white shadow-lg">
                  OPEN IN VORTEX
                </div>
              </div>
            </button>

            {/* Bottom Home Gesture Indicator */}
            <div
              aria-hidden="true"
              className="absolute bottom-1.5 left-1/2 -translate-x-1/2 w-20 h-[3px] rounded-full bg-white/35"
            />
          </div>
        </div>
        </div>

        {/* Floating Live Verification Tag */}
        {securityVerified && (
          <div
            className="hidden sm:flex items-center gap-2 absolute -right-5 top-10 bg-white/95 backdrop-blur-md px-3 py-2 rounded-xl shadow-[0_14px_30px_-12px_rgba(15,23,20,0.18)] ring-1 ring-black/[0.06]"
            style={{
              transform: `translate3d(${parallax.x * 0.35}px, ${parallax.y * 0.35}px, 0)`,
              transition: 'transform 340ms cubic-bezier(0.22, 1, 0.36, 1)',
            }}
          >
            <span className="w-6 h-6 rounded-lg bg-emerald-50 flex items-center justify-center">
              <ShieldCheck className="w-3.5 h-3.5 text-[#059669]" />
            </span>
            <div className="leading-tight pr-0.5">
              <p className="text-[10px] font-semibold text-[#0F1714]">Verified APK</p>
              <p className="text-[9px] text-[#5F6E67]">SHA-256 ok</p>
            </div>
          </div>
        )}
      </div>

      {/* Soft Realistic Ground Shadow */}
      <div
        aria-hidden="true"
        className="absolute bottom-1 w-36 sm:w-44 h-4 rounded-full bg-[#0F1714]/14 blur-lg pointer-events-none"
      />
    </div>
  );
}
