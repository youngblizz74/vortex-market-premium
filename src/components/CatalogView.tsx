import { useMemo, useState } from 'react';
import { Download, Search, SlidersHorizontal, X } from 'lucide-react';
import type { AppEntry, MarketplaceCategory } from '../types/marketplace';
import { AppCard } from './AppCard';
import { AppIcon } from './AppIcon';
import { formatDate } from '../lib/format';
import { usePreferences } from '../contexts/PreferencesContext';
import { CustomSelect } from './admin/CustomSelect';

interface CatalogViewProps {
  mode: 'apps' | 'games' | 'categories' | 'updates';
  apps: AppEntry[];
  categories: MarketplaceCategory[];
  searchQuery: string;
  selectedCategory: string;
  onSearchChange: (value: string) => void;
  onCategoryChange: (category: string) => void;
  onSelectApp: (app: AppEntry, mode?: 'download' | 'update') => void;
  onDownloadApp: (app: AppEntry) => void;
}

type SortOption = 'popular' | 'rating' | 'updated' | 'size' | 'name';

function toTimestampMs(val: unknown): number {
  if (!val) return 0;
  if (typeof val === 'number') return val;
  if (val instanceof Date) return val.getTime();
  if (typeof val === 'object' && val !== null) {
    if ('toMillis' in val && typeof (val as { toMillis?: () => number }).toMillis === 'function') {
      return (val as { toMillis: () => number }).toMillis();
    }
    if ('seconds' in val && typeof (val as { seconds?: number }).seconds === 'number') {
      return (val as { seconds: number }).seconds * 1000;
    }
  }
  if (typeof val === 'string') return Date.parse(val) || 0;
  return 0;
}

export function CatalogView({
  mode,
  apps,
  categories,
  searchQuery,
  selectedCategory,
  onSearchChange,
  onCategoryChange,
  onSelectApp,
  onDownloadApp,
}: CatalogViewProps) {
  const { t } = usePreferences();
  const [sortBy, setSortBy] = useState<SortOption>(mode === 'updates' ? 'updated' : 'popular');
  const [typeFilter, setTypeFilter] = useState<'all' | 'app' | 'game'>('all');

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    let list = [...apps];

    if (mode === 'apps') list = list.filter((a) => a.type === 'app');
    if (mode === 'games') list = list.filter((a) => a.type === 'game');
    if (mode === 'categories' && typeFilter !== 'all') {
      list = list.filter((a) => a.type === typeFilter);
    }

    if (selectedCategory && selectedCategory !== 'All') {
      list = list.filter((a) => a.category === selectedCategory);
    }

    if (q) {
      list = list.filter((a) => {
        const haystack = [
          a.title,
          a.developerName,
          a.category,
          a.shortDescription,
          a.packageName,
          ...(a.tags || []),
        ]
          .join(' ')
          .toLowerCase();
        return haystack.includes(q);
      });
    }

    list.sort((a, b) => {
      switch (sortBy) {
        case 'rating':
          return b.ratingAvg - a.ratingAvg || b.ratingCount - a.ratingCount;
        case 'size':
          return a.fileSizeBytes - b.fileSizeBytes;
        case 'name':
          return a.title.localeCompare(b.title);
        case 'updated': {
          const ta = toTimestampMs(a.updatedAt || a.createdAt);
          const tb = toTimestampMs(b.updatedAt || b.createdAt);
          return tb - ta || b.currentVersionCode - a.currentVersionCode;
        }
        default:
          return b.downloadCount - a.downloadCount || b.ratingAvg - a.ratingAvg;
      }
    });

    return list;
  }, [apps, mode, searchQuery, selectedCategory, sortBy, typeFilter]);

  const headings: Record<typeof mode, { title: string; subtitle: string }> = {
    apps: {
      title: t('catalog.appsTitle'),
      subtitle: t('catalog.appsSubtitle'),
    },
    games: {
      title: t('catalog.gamesTitle'),
      subtitle: t('catalog.gamesSubtitle'),
    },
    categories: {
      title: t('catalog.categoriesTitle'),
      subtitle: t('catalog.categoriesSubtitle'),
    },
    updates: {
      title: t('catalog.updatesTitle'),
      subtitle: t('catalog.updatesSubtitle'),
    },
  };

  return (
    <div className="space-y-8 pb-12">
      <div className="border-b border-white/[0.08] pb-6">
        <h1 className="font-display text-4xl sm:text-5xl font-semibold text-[#F3F4F6]">
          {headings[mode].title}
        </h1>
        <p className="text-sm text-[#9CA3AF] mt-2 max-w-2xl">{headings[mode].subtitle}</p>
      </div>

      {/* Search & Sort Controls */}
      <div className="flex flex-col lg:flex-row gap-4 lg:items-center justify-between">
        <div className="relative flex-1 max-w-xl">
          <Search className="w-4 h-4 text-[#7E8696] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder={t('catalog.searchPlaceholder')}
            className="w-full pl-10 pr-10 py-2.5 bg-[#171A22] border border-white/10 focus:border-[#10B981]/60 rounded-xl text-sm text-[#F3F4F6] placeholder:text-[#6B7280] outline-none"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => onSearchChange('')}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-[#7E8696] hover:text-[#F3F4F6]"
              aria-label="Clear search"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {mode === 'categories' && (
            <div className="flex items-center p-1 bg-[#171A22] border border-white/10 rounded-lg">
              {(['all', 'app', 'game'] as const).map((typeOpt) => (
                <button
                  key={typeOpt}
                  type="button"
                  onClick={() => setTypeFilter(typeOpt)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-all active:scale-95 capitalize ${
                    typeFilter === typeOpt
                      ? 'bg-[#10B981] text-[#0D0F13]'
                      : 'text-[#9CA3AF] hover:text-[#F3F4F6]'
                  }`}
                >
                  {typeOpt === 'all' ? t('catalog.all') : `${typeOpt}s`}
                </button>
              ))}
            </div>
          )}

          <div className="inline-flex items-center gap-2 text-xs text-[#9CA3AF]">
            <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
            <span className="sr-only">Sort applications</span>
            <CustomSelect
              value={sortBy}
              onChange={(val) => setSortBy(val as SortOption)}
              accent="emerald"
              className="min-w-[155px]"
              triggerClassName="bg-[#171A22] border-white/10 rounded-lg px-3 py-2 text-xs"
              options={[
                { value: 'popular', label: t('catalog.sortPopular') },
                { value: 'rating', label: t('catalog.sortRating') },
                { value: 'updated', label: t('catalog.sortUpdated') },
                { value: 'size', label: t('catalog.sortSize') },
                { value: 'name', label: t('catalog.sortName') },
              ]}
            />
          </div>
        </div>
      </div>

      {/* Category Filter Bar */}
      {mode !== 'games' && (
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
          <button
            type="button"
            onClick={() => onCategoryChange('All')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-lg border transition-all active:scale-95 whitespace-nowrap shrink-0 ${
              selectedCategory === 'All' || !selectedCategory
                ? 'bg-[#10B981] text-[#0D0F13] border-[#10B981]'
                : 'bg-[#171A22] text-[#C4C9D4] border-white/10 hover:border-[#10B981]/40'
            }`}
          >
            {t('catalog.allCategories')}
          </button>
          {categories.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => onCategoryChange(cat.name)}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-lg border transition-all active:scale-95 whitespace-nowrap shrink-0 ${
                selectedCategory === cat.name
                  ? 'bg-[#10B981] text-[#0D0F13] border-[#10B981]'
                  : 'bg-[#171A22] text-[#C4C9D4] border-white/10 hover:border-[#10B981]/40'
              }`}
            >
              {cat.name}
            </button>
          ))}
        </div>
      )}

      {/* Results Count */}
      <p className="text-xs text-[#9CA3AF] font-mono-nums">
        Showing {filtered.length} {filtered.length === 1 ? 'listing' : 'listings'}
        {selectedCategory && selectedCategory !== 'All' ? ` in ${selectedCategory}` : ''}
      </p>

      {/* Results Body */}
      {filtered.length === 0 ? (
        <div className="py-16 text-center bg-[#171A22] border border-white/[0.07] rounded-2xl">
          <p className="text-base text-[#F3F4F6] font-medium">{t('catalog.noMatchesTitle')}</p>
          <p className="text-xs text-[#9CA3AF] mt-2">
            {t('catalog.noMatchesDesc')}
          </p>
          <button
            type="button"
            onClick={() => {
              onSearchChange('');
              onCategoryChange('All');
              setTypeFilter('all');
            }}
            className="mt-5 px-4 py-2 text-xs font-medium text-[#0D0F13] bg-[#10B981] hover:bg-[#34D399] rounded-lg transition-all active:scale-95"
          >
            {t('catalog.resetFilters')}
          </button>
        </div>
      ) : mode === 'updates' ? (
        <div className="divide-y divide-white/[0.07] border-t border-b border-white/[0.07]">
          {filtered.map((app, idx) => (
            <div
              key={app.id}
              onClick={() => onSelectApp(app)}
              style={{ animationDelay: `${Math.min(idx, 10) * 35}ms` }}
              className="product-item-enter py-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-white/[0.025] px-3 -mx-3 rounded-xl cursor-pointer transition-all"
            >
              <div className="flex items-start gap-4 min-w-0">
                <AppIcon appId={app.id} title={app.title} iconUrl={app.iconUrl} size="md" />
                <div className="min-w-0">
                  <div className="flex flex-wrap items-baseline gap-2">
                    <h3 className="text-base font-semibold text-[#F3F4F6]">{app.title}</h3>
                    <span className="font-mono-nums text-xs text-[#10B981]">
                      v{app.currentVersion}
                    </span>
                    <span className="text-xs text-[#9CA3AF]">
                      {app.developerName} · {formatDate(app.updatedAt)}
                    </span>
                  </div>
                  <p className="text-sm text-[#C4C9D4] leading-relaxed mt-1.5 max-w-2xl">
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
                className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold text-[#0D0F13] bg-[#10B981] hover:bg-[#34D399] rounded-lg transition-all active:scale-95 whitespace-nowrap shrink-0"
              >
                <Download className="w-3.5 h-3.5" />
                {t('home.update')}
              </button>
            </div>
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-x-8 gap-y-2">
          {filtered.map((app, idx) => (
            <AppCard
              key={app.id}
              app={app}
              index={idx}
              variant={mode === 'games' ? 'banner' : 'row'}
              rank={mode === 'games' ? undefined : idx + 1}
              onSelect={onSelectApp}
              onDownload={onDownloadApp}
            />
          ))}
        </div>
      )}
    </div>
  );
}
