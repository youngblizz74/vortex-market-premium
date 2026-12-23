import { useEffect, useRef, useState } from 'react';
import { ArrowUpRight, ChevronLeft, ChevronRight, Megaphone } from 'lucide-react';
import type { HomeAd } from '../types/marketplace';
import { HERO_BANNER } from '../data/seedCatalog';
import { isSafeUrl } from '../lib/format';
import { usePreferences } from '../contexts/PreferencesContext';

interface HomeAdsCardProps {
  ads: HomeAd[];
  onOpenInternalPath: (path: string) => void;
}

const SLIDE_INTERVAL_MS = 6500;

export function HomeAdsCard({ ads, onOpenInternalPath }: HomeAdsCardProps) {
  const { t } = usePreferences();
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [progress, setProgress] = useState(0);
  const [dragOffset, setDragOffset] = useState(0);
  const pointerStartRef = useRef<{ x: number; y: number } | null>(null);
  const isHorizontalSwipeRef = useRef(false);
  const didSwipeRef = useRef(false);

  const count = ads.length;
  const safeIndex = count > 0 ? index % count : 0;
  const current = ads[safeIndex];

  useEffect(() => {
    setProgress(0);
    if (count <= 1 || paused) return;
    if (
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    ) {
      return;
    }
    const tickMs = 100;
    let elapsed = 0;
    const timer = window.setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      elapsed += tickMs;
      if (elapsed >= SLIDE_INTERVAL_MS) {
        elapsed = 0;
        setProgress(0);
        setIndex((i) => (i + 1) % count);
      } else {
        setProgress(Math.min(100, (elapsed / SLIDE_INTERVAL_MS) * 100));
      }
    }, tickMs);
    return () => window.clearInterval(timer);
  }, [count, paused, safeIndex]);

  if (!current) return null;

  const hasValidImage = Boolean(current.imageUrl && isSafeUrl(current.imageUrl));
  const rawCtaUrl = (current.ctaUrl || '').trim();
  const isInternalLink = rawCtaUrl.startsWith('/') && !rawCtaUrl.startsWith('//');
  const isExternalLink = !isInternalLink && Boolean(rawCtaUrl && isSafeUrl(rawCtaUrl));
  const hasCtaTarget = isInternalLink || isExternalLink;
  const ctaText = current.ctaLabel?.trim() || 'Learn More';

  const goPrev = () => {
    if (count <= 1) return;
    setIndex((i) => (i - 1 + count) % count);
  };
  const goNext = () => {
    if (count <= 1) return;
    setIndex((i) => (i + 1) % count);
  };

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (count <= 1) return;
    const touch = e.touches[0];
    if (!touch) return;
    pointerStartRef.current = { x: touch.clientX, y: touch.clientY };
    isHorizontalSwipeRef.current = false;
    didSwipeRef.current = false;
    setPaused(true);
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    if (!pointerStartRef.current || count <= 1) return;
    const touch = e.touches[0];
    if (!touch) return;
    const dx = touch.clientX - pointerStartRef.current.x;
    const dy = touch.clientY - pointerStartRef.current.y;
    if (!isHorizontalSwipeRef.current && Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy)) {
      isHorizontalSwipeRef.current = true;
    }
    if (isHorizontalSwipeRef.current) {
      didSwipeRef.current = true;
      setDragOffset(Math.max(-96, Math.min(96, dx * 0.45)));
    }
  };

  const handleTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    if (!pointerStartRef.current) return;
    const touch = e.changedTouches[0];
    const start = pointerStartRef.current;
    pointerStartRef.current = null;
    if (touch && isHorizontalSwipeRef.current) {
      const dx = touch.clientX - start.x;
      if (dx <= -42) goNext();
      else if (dx >= 42) goPrev();
    }
    isHorizontalSwipeRef.current = false;
    setDragOffset(0);
    setPaused(false);
  };

  const openAdAction = () => {
    if (!hasCtaTarget) return;
    if (isInternalLink) {
      onOpenInternalPath(rawCtaUrl);
    } else if (isExternalLink) {
      const link = document.createElement('a');
      link.href = rawCtaUrl;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.click();
    }
  };

  return (
    <section aria-label="Featured promotions and announcements" className="space-y-3 pt-2">
      <div className="flex items-center justify-between gap-3">
        <div className="inline-flex items-center gap-2">
          <Megaphone className="w-4 h-4 text-[#10B981]" />
          <h2 className="text-lg sm:text-xl font-semibold text-[#F3F4F6]">
            {t('home.announcementsPromotions')}
          </h2>
        </div>
        {count > 1 && (
          <span className="font-mono-nums text-[11px] text-[#9CA3AF]">
            {safeIndex + 1} / {count}
          </span>
        )}
      </div>

      {/* Unified Full-Bleed Sliding Card matching Spotlight Hero Carousel */}
      <div
        tabIndex={count > 1 ? 0 : undefined}
        onKeyDown={(e) => {
          if (count <= 1) return;
          if (e.key === 'ArrowLeft') goPrev();
          if (e.key === 'ArrowRight') goNext();
        }}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onTouchCancel={() => {
          pointerStartRef.current = null;
          isHorizontalSwipeRef.current = false;
          setDragOffset(0);
          setPaused(false);
        }}
        onMouseEnter={() => setPaused(true)}
        onMouseLeave={() => setPaused(false)}
        onFocus={() => setPaused(true)}
        onBlur={() => setPaused(false)}
        onClick={() => {
          if (didSwipeRef.current) {
            didSwipeRef.current = false;
            return;
          }
          if (hasCtaTarget) {
            openAdAction();
          }
        }}
        className={`group relative rounded-3xl overflow-hidden bg-[#13161D] aspect-[16/10] sm:aspect-[21/9] shadow-2xl touch-pan-y select-none focus:outline-none focus:ring-1 focus:ring-[#10B981]/50 ${
          hasCtaTarget ? 'cursor-pointer' : ''
        }`}
      >
        <img
          key={current.id}
          src={hasValidImage ? current.imageUrl : HERO_BANNER}
          alt={current.title}
          referrerPolicy="no-referrer"
          draggable={false}
          className="banner-swap w-full h-full object-cover"
          style={{
            transform: dragOffset !== 0 ? `translate3d(${dragOffset}px, 0, 0) scale(1.03)` : undefined,
            transition: dragOffset !== 0 ? 'none' : 'transform 260ms cubic-bezier(0.22, 1, 0.36, 1)',
          }}
        />

        {/* Gradient scrim inside the card for crisp text legibility */}
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-t from-[#0D0F13] via-[#0D0F13]/55 to-[#0D0F13]/15"
        />

        {/* Floating Prev/Next Buttons inside card (matching Spotlight Hero Carousel) */}
        {count > 1 && (
          <>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                goPrev();
              }}
              aria-label="Previous announcement"
              className="hidden sm:flex absolute left-4 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-black/45 backdrop-blur-md hover:bg-black/70 text-white active:scale-90 items-center justify-center transition-all opacity-0 group-hover:opacity-100 focus:opacity-100 z-10"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                goNext();
              }}
              aria-label="Next announcement"
              className="hidden sm:flex absolute right-4 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-black/45 backdrop-blur-md hover:bg-black/70 text-white active:scale-90 items-center justify-center transition-all opacity-0 group-hover:opacity-100 focus:opacity-100 z-10"
            >
              <ChevronRight className="w-5 h-5" />
            </button>
          </>
        )}

        {/* All Details Overlaid Inside the Card */}
        <div
          key={`${current.id}-meta`}
          className="product-item-enter absolute inset-x-0 bottom-0 p-5 sm:p-7 flex flex-col sm:flex-row sm:items-end justify-between gap-4 z-10"
        >
          <div className="min-w-0 space-y-1.5 max-w-2xl">
            <span className="inline-block text-[11px] font-semibold uppercase tracking-wider text-[#34D399]">
              {current.badge?.trim() || 'Featured'}
            </span>
            <h3 className="text-xl sm:text-3xl font-bold text-white leading-tight line-clamp-1">
              {current.title}
            </h3>
            <p className="text-xs sm:text-sm text-[#D1D5DB] leading-relaxed line-clamp-2">
              {current.description}
            </p>
          </div>

          {hasCtaTarget && (
            isInternalLink ? (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenInternalPath(rawCtaUrl);
                }}
                className="self-start sm:self-end inline-flex items-center gap-1.5 px-6 py-2.5 text-sm font-semibold text-[#0D0F13] bg-[#10B981] hover:bg-[#34D399] active:scale-95 rounded-full transition-all whitespace-nowrap shrink-0 shadow-lg"
              >
                <span>{ctaText}</span>
                <ArrowUpRight className="w-4 h-4" />
              </button>
            ) : (
              <a
                href={rawCtaUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={(e) => e.stopPropagation()}
                className="self-start sm:self-end inline-flex items-center gap-1.5 px-6 py-2.5 text-sm font-semibold text-[#0D0F13] bg-[#10B981] hover:bg-[#34D399] active:scale-95 rounded-full transition-all whitespace-nowrap shrink-0 shadow-lg"
              >
                <span>{ctaText}</span>
                <ArrowUpRight className="w-4 h-4" />
              </a>
            )
          )}
        </div>

        {/* Thin auto-advance bar along bottom edge inside card */}
        {count > 1 && (
          <div className="absolute inset-x-0 bottom-0 h-[2px] bg-white/[0.08] overflow-hidden z-20" aria-hidden="true">
            <div
              className="h-full bg-[#10B981]/85 transition-[width] duration-100 ease-linear"
              style={{ width: `${progress}%` }}
            />
          </div>
        )}
      </div>

      {/* Centered slide indicators below card (matching Spotlight Hero Carousel) */}
      {count > 1 && (
        <div className="flex items-center justify-center gap-1.5">
          {ads.map((item, idx) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setIndex(idx)}
              aria-label={`View announcement ${idx + 1}: ${item.title}`}
              className={`h-1.5 rounded-full transition-all duration-300 ${
                idx === safeIndex
                  ? 'w-7 bg-[#10B981]'
                  : 'w-1.5 bg-white/20 hover:bg-white/40'
              }`}
            />
          ))}
        </div>
      )}
    </section>
  );
}

