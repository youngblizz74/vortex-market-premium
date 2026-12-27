import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import type {
  ActiveView,
  AppEntry,
  DeveloperProfile,
  HomeAd,
  MarketplaceCategory,
} from '../types/marketplace';
import { HERO_BANNER } from '../data/seedCatalog';
import { AppCard } from './AppCard';
import { AppIcon } from './AppIcon';
import { HomeAdsCard } from './HomeAdsCard';
import { ProductSkeletonCard } from './ProductSkeletonCard';
import { formatCompactNumber, formatDate, isSafeUrl } from '../lib/format';
import { usePreferences } from '../contexts/PreferencesContext';

interface HomeViewProps {
  apps: AppEntry[];
  developers: DeveloperProfile[];
  categories: MarketplaceCategory[];
  homeAds?: HomeAd[];
  followedDevIds: Set<string>;
  loadingCatalog?: boolean;
  onSelectApp: (app: AppEntry, mode?: 'download' | 'update') => void;
  onDownloadApp: (app: AppEntry) => void;
  onNavigate: (view: ActiveView, category?: string) => void;
  onOpenInternalPath?: (path: string) => void;
  onToggleFollow: (dev: DeveloperProfile) => void;
}

export function HomeView({
  apps,
  categories,
  homeAds = [],
  loadingCatalog = false,
  onSelectApp,
  onDownloadApp,
  onNavigate,
  onOpenInternalPath,
}: HomeViewProps) {
  const { t } = usePreferences();
  const [chartTab, setChartTab] = useState<'top' | 'trending' | 'new'>('top');

  const sortedByRecent = useMemo(() => {
    const toMs = (val: unknown): number => {
      if (!val) return 0;
      if (typeof val === 'number') return val;
      if (val instanceof Date) return val.getTime();
      if (typeof val === 'object' && val !== null && 'toMillis' in val) {
        return Number((val as { toMillis: () => number }).toMillis()) || 0;
      }
      if (typeof val === 'string') return Date.parse(val) || 0;
      return 0;
    };
    return [...apps].sort(
      (a, b) => toMs(b.updatedAt || b.createdAt) - toMs(a.updatedAt || a.createdAt)
    );
  }, [apps]);

  const featured = useMemo(() => {
    const withArt = sortedByRecent.filter((a) => a.featured && (a.bannerUrl || a.iconUrl));
    if (withArt.length >= 2) return withArt;
    const anyWithArt = sortedByRecent.filter((a) => a.bannerUrl);
    if (anyWithArt.length >= 2) return anyWithArt.slice(0, 6);
    return sortedByRecent.slice(0, 6);
  }, [sortedByRecent]);
  const [slideIndex, setSlideIndex] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [dragOffset, setDragOffset] = useState(0);
  const pointerStartRef = useRef<{ x: number; y: number } | null>(null);
  const isHorizontalSwipeRef = useRef(false);
  const didSwipeRef = useRef(false);

  const safeIndex = featured.length > 0 ? slideIndex % featured.length : 0;
  const currentSlide = featured[safeIndex];
  const [heroFailed, setHeroFailed] = useState(false);

  useEffect(() => {
    setHeroFailed(false);
  }, [currentSlide?.id, currentSlide?.bannerUrl]);

  useEffect(() => {
    if (featured.length <= 1 || isPaused) return;
    if (
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    ) {
      return;
    }
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        setSlideIndex((i) => (i + 1) % featured.length);
      }
    }, 5000);
    return () => window.clearInterval(timer);
  }, [featured.length, isPaused, safeIndex]);

  const goToNext = () => {
    if (featured.length <= 1) return;
    setSlideIndex((i) => (i + 1) % featured.length);
  };

  const goToPrev = () => {
    if (featured.length <= 1) return;
    setSlideIndex((i) => (i - 1 + featured.length) % featured.length);
  };

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (featured.length <= 1) return;
    const t = e.touches[0];
    if (!t) return;
    pointerStartRef.current = { x: t.clientX, y: t.clientY };
    isHorizontalSwipeRef.current = false;
    didSwipeRef.current = false;
    setIsPaused(true);
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    if (!pointerStartRef.current || featured.length <= 1) return;
    const t = e.touches[0];
    if (!t) return;
    const dx = t.clientX - pointerStartRef.current.x;
    const dy = t.clientY - pointerStartRef.current.y;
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
    const t = e.changedTouches[0];
    const start = pointerStartRef.current;
    pointerStartRef.current = null;
    if (t && isHorizontalSwipeRef.current) {
      const dx = t.clientX - start.x;
      if (dx <= -42) {
        goToNext();
      } else if (dx >= 42) {
        goToPrev();
      }
    }
    isHorizontalSwipeRef.current = false;
    setDragOffset(0);
    setIsPaused(false);
  };

  const chartApps = useMemo(() => {
    if (chartTab === 'trending') {
      return sortedByRecent.filter((a) => a.trending).slice(0, 9);
    }
    if (chartTab === 'new') {
      return sortedByRecent.slice(0, 9);
    }
    return [...apps]
      .sort((a, b) => b.downloadCount - a.downloadCount || b.ratingAvg - a.ratingAvg)
      .slice(0, 9);
  }, [apps, sortedByRecent, chartTab]);

  const chartColumns = useMemo(() => {
    const cols: AppEntry[][] = [];
    for (let i = 0; i < chartApps.length; i += 3) {
      cols.push(chartApps.slice(i, i + 3));
    }
    return cols;
  }, [chartApps]);

  const recommendedTiles = useMemo(
    () =>
      [...apps]
        .sort((a, b) => b.ratingAvg - a.ratingAvg || b.downloadCount - a.downloadCount)
        .slice(0, 6),
    [apps]
  );

  const featuredGames = useMemo(() => sortedByRecent.filter((a) => a.type === 'game'), [sortedByRecent]);
  const editorsChoice = useMemo(() => sortedByRecent.filter((a) => a.editorsChoice).slice(0, 6), [sortedByRecent]);
  const mediaBanners = useMemo(
    () => sortedByRecent.filter((a) => a.bannerUrl && a.type === 'app').slice(0, 4),
    [sortedByRecent]
  );
  const latestUpdates = useMemo(() => sortedByRecent.slice(0, 4), [sortedByRecent]);

  return (
    <div className="space-y-12 pb-6">
      {/* Category Scroll Strip */}
      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
        <button
          type="button"
          onClick={() => onNavigate('categories', 'All')}
          className="px-4 py-1.5 text-xs font-semibold rounded-full bg-[#F3F4F6] text-[#0D0F13] active:scale-95 transition-transform whitespace-nowrap shrink-0"
        >
          {t('home.forYou')}
        </button>
        {categories.map((cat) => (
          <button
            key={cat.id}
            type="button"
            onClick={() => onNavigate('categories', cat.name)}
            className="px-4 py-1.5 text-xs font-medium rounded-full bg-[#171A22] text-[#D1D5DB] hover:bg-[#222631] hover:text-white active:scale-95 transition-all whitespace-nowrap shrink-0"
          >
            {cat.name}
          </button>
        ))}
      </div>

      {/* Spotlight Hero Carousel */}
      {currentSlide && (
        <section className="space-y-3">
          <div
            onMouseEnter={() => setIsPaused(true)}
            onMouseLeave={() => setIsPaused(false)}
            onTouchStart={handleTouchStart}
            onTouchMove={handleTouchMove}
            onTouchEnd={handleTouchEnd}
            onTouchCancel={() => {
              pointerStartRef.current = null;
              isHorizontalSwipeRef.current = false;
              setDragOffset(0);
              setIsPaused(false);
            }}
            onClick={() => {
              if (didSwipeRef.current) {
                didSwipeRef.current = false;
                return;
              }
              onSelectApp(currentSlide);
            }}
            className="group relative rounded-3xl overflow-hidden bg-[#13161D] aspect-[16/10] sm:aspect-[21/9] cursor-pointer shadow-2xl touch-pan-y select-none"
          >
            <img
              key={currentSlide.id}
              src={
                currentSlide.bannerUrl && isSafeUrl(currentSlide.bannerUrl) && !heroFailed
                  ? currentSlide.bannerUrl
                  : HERO_BANNER
              }
              alt={currentSlide.title}
              referrerPolicy="no-referrer"
              onError={() => setHeroFailed(true)}
              draggable={false}
              className="banner-swap w-full h-full object-cover"
              style={{
                transform: dragOffset !== 0 ? `translate3d(${dragOffset}px, 0, 0) scale(1.03)` : undefined,
                transition: dragOffset !== 0 ? 'none' : 'transform 260ms cubic-bezier(0.22, 1, 0.36, 1)',
              }}
            />
            <div
              className="absolute inset-0 bg-gradient-to-t from-[#0D0F13] via-[#0D0F13]/40 to-transparent"
              aria-hidden="true"
            />

            {featured.length > 1 && (
              <>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    goToPrev();
                  }}
                  aria-label="Previous spotlight"
                  className="hidden sm:flex absolute left-4 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-black/45 backdrop-blur-md hover:bg-black/70 text-white active:scale-90 items-center justify-center transition-all opacity-0 group-hover:opacity-100 focus:opacity-100"
                >
                  <ChevronLeft className="w-5 h-5" />
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    goToNext();
                  }}
                  aria-label="Next spotlight"
                  className="hidden sm:flex absolute right-4 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-black/45 backdrop-blur-md hover:bg-black/70 text-white active:scale-90 items-center justify-center transition-all opacity-0 group-hover:opacity-100 focus:opacity-100"
                >
                  <ChevronRight className="w-5 h-5" />
                </button>
              </>
            )}

            <div
              key={`${currentSlide.id}-meta`}
              className="product-item-enter absolute inset-x-0 bottom-0 p-5 sm:p-7 flex flex-col sm:flex-row sm:items-end justify-between gap-4"
            >
              <div className="flex items-center gap-3.5 sm:gap-4 min-w-0">
                <AppIcon
                  appId={currentSlide.id}
                  title={currentSlide.title}
                  iconUrl={currentSlide.iconUrl}
                  size="lg"
                  className="!w-14 !h-14 sm:!w-16 sm:!h-16 !rounded-[18px] app-squircle"
                />
                <div className="min-w-0">
                  <p className="text-xs font-medium text-[#34D399]">
                    {currentSlide.category}
                  </p>
                  <h1 className="text-2xl sm:text-4xl font-bold text-white truncate leading-tight">
                    {currentSlide.title}
                  </h1>
                  <p className="text-xs text-[#D1D5DB] truncate mt-0.5">
                    {currentSlide.developerName} · {currentSlide.fileSizeLabel} ·{' '}
                    {formatCompactNumber(currentSlide.downloadCount || 0)} downloads
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onDownloadApp(currentSlide);
                }}
                className="self-start sm:self-end px-6 py-2.5 text-sm font-semibold text-[#0D0F13] bg-[#10B981] hover:bg-[#34D399] active:scale-95 rounded-full transition-all whitespace-nowrap shrink-0 shadow-lg"
              >
                {t('home.install')}
              </button>
            </div>
          </div>

          <div className="flex items-center justify-center gap-1.5">
            {featured.map((item, idx) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setSlideIndex(idx)}
                className={`h-1.5 rounded-full transition-all duration-300 ${
                  idx === slideIndex % featured.length
                    ? 'w-7 bg-[#10B981]'
                    : 'w-1.5 bg-white/20 hover:bg-white/40'
                }`}
                aria-label={`Spotlight ${item.title}`}
              />
            ))}
          </div>
        </section>
      )}

      {/* Clean Empty Marketplace State or Loading Skeletons */}
      {loadingCatalog && apps.length === 0 ? (
        <section className="space-y-8">
          <div className="space-y-4">
            <div className="h-6 w-48 bg-white/10 rounded-lg animate-pulse" />
            <div className="grid grid-flow-col auto-cols-[118px] sm:auto-cols-[132px] lg:auto-cols-auto lg:grid-flow-row lg:grid-cols-6 gap-4 sm:gap-5 overflow-x-auto no-scrollbar pb-1">
              {[1, 2, 3, 4, 5, 6].map((i) => (
                <div key={i} className="product-item-enter" style={{ animationDelay: `${i * 45}ms` }}>
                  <ProductSkeletonCard variant="tile" />
                </div>
              ))}
            </div>
          </div>

          <div className="space-y-5">
            <div className="h-6 w-36 bg-white/10 rounded-lg animate-pulse" />
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-x-8 gap-y-2">
              {[1, 2, 3, 4, 5, 6].map((i) => (
                <div key={i} className="product-item-enter" style={{ animationDelay: `${i * 50}ms` }}>
                  <ProductSkeletonCard variant="row" />
                </div>
              ))}
            </div>
          </div>
        </section>
      ) : apps.length === 0 && (
        <section className="rounded-3xl border border-white/10 bg-[#13161D] p-7 sm:p-10 text-center space-y-4">
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-[#34D399]">
            Official Marketplace Launch
          </p>
          <h1 className="font-display text-2xl sm:text-4xl font-semibold text-white">
            Vortex Premium Market
          </h1>
          <p className="max-w-lg mx-auto text-sm text-[#9CA3AF] leading-relaxed">
            The catalog is ready for verified Android apps and games. Once developers or administrators publish their first release, listings will appear here automatically.
          </p>
          <div className="pt-2 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => onNavigate('developer')}
              className="px-5 py-2.5 rounded-full bg-[#10B981] hover:bg-[#34D399] text-[#0D0F13] text-xs font-bold transition-colors"
            >
              Developer Portal
            </button>
            <button
              type="button"
              onClick={() => onNavigate('vip')}
              className="px-5 py-2.5 rounded-full border border-white/15 hover:border-white/30 text-white text-xs font-semibold transition-colors"
            >
              Explore VIP Access
            </button>
          </div>
        </section>
      )}

      {/* Recommended for you */}
      {recommendedTiles.length > 0 && (
        <section className="space-y-4">
          <div className="flex items-center justify-between gap-4">
            <h2 className="text-lg sm:text-xl font-semibold text-[#F3F4F6]">
              {t('home.recommended')}
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('apps')}
              className="text-xs font-medium text-[#34D399] hover:text-[#6EE7B7] whitespace-nowrap"
            >
              {t('home.seeAll')}
            </button>
          </div>
          <div className="grid grid-flow-col auto-cols-[118px] sm:auto-cols-[132px] lg:auto-cols-auto lg:grid-flow-row lg:grid-cols-6 gap-4 sm:gap-5 overflow-x-auto no-scrollbar pb-1">
            {recommendedTiles.map((app, i) => (
              <AppCard
                key={app.id}
                app={app}
                variant="tile"
                index={i}
                onSelect={onSelectApp}
                onDownload={onDownloadApp}
              />
            ))}
          </div>
        </section>
      )}

      {/* Top Charts */}
      {chartColumns.length > 0 && (
        <section className="space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <h2 className="text-lg sm:text-xl font-semibold text-[#F3F4F6]">
              {t('home.topCharts')}
          </h2>
          <div className="flex items-center gap-5 border-b border-white/[0.08] sm:border-0">
            {([
              { id: 'top', label: t('home.popular') },
              { id: 'trending', label: t('home.trending') },
              { id: 'new', label: t('home.new') },
            ] as const).map((tabItem) => (
              <button
                key={tabItem.id}
                type="button"
                onClick={() => setChartTab(tabItem.id)}
                className={`relative pb-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                  chartTab === tabItem.id
                    ? 'text-[#34D399]'
                    : 'text-[#9CA3AF] hover:text-[#F3F4F6]'
                }`}
              >
                {tabItem.label}
                {chartTab === tabItem.id && (
                  <span className="nav-pill-enter absolute inset-x-0 bottom-0 h-0.5 rounded-full bg-[#10B981]" />
                )}
              </button>
            ))}
          </div>
        </div>

        <div
          key={chartTab}
          className="grid grid-flow-col auto-cols-[88%] sm:auto-cols-[46%] lg:auto-cols-auto lg:grid-flow-row lg:grid-cols-3 gap-6 overflow-x-auto no-scrollbar pb-1"
        >
          {chartColumns.map((col, colIdx) => (
            <div key={colIdx} className="space-y-1">
              {col.map((app, rowIdx) => (
                <AppCard
                  key={app.id}
                  app={app}
                  variant="row"
                  index={colIdx * 3 + rowIdx}
                  rank={colIdx * 3 + rowIdx + 1}
                  onSelect={onSelectApp}
                  onDownload={onDownloadApp}
                />
              ))}
            </div>
          ))}
        </div>
      </section>
      )}

      {/* Games */}
      {featuredGames.length > 0 && (
        <section className="space-y-4">
          <div className="flex items-center justify-between gap-4">
            <h2 className="text-lg sm:text-xl font-semibold text-[#F3F4F6]">
              {t('home.gamesWorthPlaying')}
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('games')}
              className="text-xs font-medium text-[#34D399] hover:text-[#6EE7B7] whitespace-nowrap"
            >
              {t('home.seeAll')}
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {featuredGames.map((game, i) => (
              <AppCard
                key={game.id}
                app={game}
                variant="banner"
                index={i}
                onSelect={onSelectApp}
                onDownload={onDownloadApp}
              />
            ))}
          </div>
        </section>
      )}

      {/* Spotlight Apps */}
      {mediaBanners.length > 0 && (
        <section className="space-y-4">
          <div className="flex items-center justify-between gap-4">
            <h2 className="text-lg sm:text-xl font-semibold text-[#F3F4F6]">
              {t('home.inTheSpotlight')}
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('categories')}
              className="text-xs font-medium text-[#34D399] hover:text-[#6EE7B7] whitespace-nowrap"
            >
              {t('home.browseAll')}
            </button>
          </div>
          <div className="grid grid-flow-col auto-cols-[84%] sm:auto-cols-[48%] lg:auto-cols-auto lg:grid-flow-row lg:grid-cols-4 gap-5 overflow-x-auto no-scrollbar pb-1">
            {mediaBanners.map((app, i) => (
              <AppCard
                key={app.id}
                app={app}
                variant="banner"
                index={i}
                onSelect={onSelectApp}
                onDownload={onDownloadApp}
              />
            ))}
          </div>
        </section>
      )}

      {/* Staff Picks */}
      {editorsChoice.length > 0 && (
        <section className="space-y-4">
          <h2 className="text-lg sm:text-xl font-semibold text-[#F3F4F6]">
            {t('home.staffPicks')}
          </h2>
          <div className="grid grid-flow-col auto-cols-[118px] sm:auto-cols-[132px] lg:auto-cols-auto lg:grid-flow-row lg:grid-cols-6 gap-4 sm:gap-5 overflow-x-auto no-scrollbar pb-1">
            {editorsChoice.map((app, i) => (
              <AppCard
                key={app.id}
                app={app}
                variant="tile"
                index={i}
                onSelect={onSelectApp}
                onDownload={onDownloadApp}
              />
            ))}
          </div>
        </section>
      )}

      {/* Recently Updated */}
      {latestUpdates.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center justify-between gap-4">
            <h2 className="text-lg sm:text-xl font-semibold text-[#F3F4F6]">
              {t('home.recentlyUpdated')}
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('updates')}
              className="text-xs font-medium text-[#34D399] hover:text-[#6EE7B7] whitespace-nowrap"
            >
              {t('home.allUpdates')}
            </button>
          </div>
          <div className="divide-y divide-white/[0.07]">
            {latestUpdates.map((app, i) => (
              <div
                key={app.id}
                style={{ animationDelay: `${i * 40}ms` }}
                onClick={() => onSelectApp(app)}
                className="product-item-enter py-4 px-2 -mx-2 rounded-xl hover:bg-white/[0.03] active:scale-[0.995] transition-all cursor-pointer flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="flex items-start gap-3.5 min-w-0 flex-1">
                  <AppIcon
                    appId={app.id}
                    title={app.title}
                    iconUrl={app.iconUrl}
                    size="sm"
                    className="!w-11 !h-11 !rounded-[13px] app-squircle"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-baseline gap-2">
                      <h3 className="text-sm font-semibold text-[#F3F4F6]">{app.title}</h3>
                      <span className="font-mono-nums text-[11px] text-[#9CA3AF]">
                        v{app.currentVersion} · {formatDate(app.updatedAt)}
                      </span>
                    </div>
                    <p className="text-xs text-[#9CA3AF] leading-relaxed mt-0.5 line-clamp-1">
                      {app.whatsNew || app.shortDescription}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onSelectApp(app, 'update');
                  }}
                  className="self-start sm:self-center px-4 py-1.5 text-xs font-semibold text-[#34D399] bg-[#10B981]/12 hover:bg-[#10B981] hover:text-[#0D0F13] active:scale-95 rounded-full transition-all whitespace-nowrap shrink-0"
                >
                  {t('home.update')}
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Admin-Managed Ads & Announcements Card */}
      {homeAds.length > 0 && (
        <HomeAdsCard
          ads={homeAds}
          onOpenInternalPath={(path) => {
            if (onOpenInternalPath) {
              onOpenInternalPath(path);
            }
          }}
        />
      )}
    </div>
  );
}
