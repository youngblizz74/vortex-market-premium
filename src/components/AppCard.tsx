import { useEffect, useState } from 'react';
import { Coins, Crown, Download, Star } from 'lucide-react';
import type { AppEntry } from '../types/marketplace';
import { AppIcon } from './AppIcon';
import { formatCompactNumber, isSafeUrl } from '../lib/format';
import { formatAppDisplayPrice, getAppPricing } from '../lib/rewards';
import { SHOWCASE_VIP_PRESETS } from '../lib/vipEngine';
import { usePreferences } from '../contexts/PreferencesContext';

export type AppCardVariant = 'row' | 'tile' | 'banner' | 'default';

interface AppCardProps {
  app: AppEntry;
  variant?: AppCardVariant;
  rank?: number;
  index?: number;
  onSelect: (app: AppEntry) => void;
  onDownload: (app: AppEntry) => void;
  compact?: boolean;
}

export function AppCard({
  app,
  variant = 'default',
  rank,
  index = 0,
  onSelect,
  onDownload,
}: AppCardProps) {
  const { currency, formatPrice, t } = usePreferences();
  const [bannerFailed, setBannerFailed] = useState(false);

  useEffect(() => {
    setBannerFailed(false);
  }, [app.bannerUrl]);

  const ratingText = app.ratingCount > 0 ? app.ratingAvg.toFixed(1) : t('home.new');
  const delayStyle = { animationDelay: `${Math.min(index, 10) * 35}ms` };
  const pricing = getAppPricing(app);
  const priceLabel =
    pricing.type === 'paid'
      ? formatAppDisplayPrice(app, currency, formatPrice, { overrideUsd: pricing.priceUsd })
      : pricing.label;
  const preset = SHOWCASE_VIP_PRESETS[app.id];
  const vipTypes = app.vipAccessTypes?.length ? app.vipAccessTypes : preset?.vipAccessTypes || [];
  const isVipOnlyTag = vipTypes.includes('vip_only') || vipTypes.includes('vip_token_exclusive');
  const isEarlyTag = vipTypes.includes('vip_early_access');
  const vipDiscPct = app.vipDiscountPct || preset?.vipDiscountPct || 0;
  const vipLabel = isVipOnlyTag
    ? 'VIP'
    : isEarlyTag
      ? 'Early'
      : vipDiscPct > 0
        ? `-${vipDiscPct}% VIP`
        : '';

  const renderPriceBadge = (compactOverlay = false) => {
    if (pricing.type === 'free') return null;
    if (pricing.type === 'token') {
      return (
        <span
          className={`inline-flex items-center gap-0.5 rounded-full font-mono-nums font-bold shrink-0 ${
            compactOverlay
              ? 'px-1.5 py-0.5 text-[10px] bg-black/75 backdrop-blur-sm text-amber-300 ring-1 ring-amber-400/35'
              : 'px-2 py-0.5 text-[10px] bg-amber-400/15 text-amber-300 border border-amber-400/30'
          }`}
        >
          <Coins className="w-2.5 h-2.5 shrink-0" />
          {pricing.tokenPrice}
        </span>
      );
    }
    return (
      <span
        className={`inline-flex items-center rounded-full font-mono-nums font-bold shrink-0 ${
          compactOverlay
            ? 'px-1.5 py-0.5 text-[10px] bg-black/75 backdrop-blur-sm text-sky-300 ring-1 ring-sky-400/35'
            : 'px-2 py-0.5 text-[10px] bg-sky-400/15 text-sky-300 border border-sky-400/30'
        }`}
      >
        {priceLabel}
      </span>
    );
  };

  if (variant === 'row') {
    return (
      <article
        style={delayStyle}
        onClick={() => onSelect(app)}
        className="product-item-enter group flex items-center gap-3 py-2.5 px-2.5 -mx-2.5 rounded-2xl hover:bg-white/[0.045] active:scale-[0.99] transition-[background-color,transform] duration-150 cursor-pointer"
      >
        {typeof rank === 'number' && (
          <span className="font-mono-nums text-xs font-medium text-[#9CA3AF] w-5 text-center shrink-0">
            {rank}
          </span>
        )}
        <AppIcon
          appId={app.id}
          title={app.title}
          iconUrl={app.iconUrl}
          size="md"
          className="!rounded-[16px] app-squircle transition-transform duration-200 group-hover:scale-[1.04]"
        />
        <div className="min-w-0 flex-1 space-y-0.5">
          <h3 className="text-[14px] font-semibold text-[#F3F4F6] truncate group-hover:text-white transition-colors leading-snug">
            {app.title}
          </h3>
          <p className="text-[12px] text-[#9CA3AF] truncate leading-tight">
            {app.category}
            {app.developerName ? ` · ${app.developerName}` : ''}
            {vipLabel ? ` · ${vipLabel}` : ''}
          </p>
          <div className="flex items-center gap-1.5 text-[11px] text-[#9CA3AF] font-mono-nums leading-tight overflow-hidden whitespace-nowrap">
            <span className="inline-flex items-center gap-0.5 text-[#E5E7EB] shrink-0">
              {ratingText}
              {app.ratingCount > 0 && <Star className="w-2.5 h-2.5 fill-amber-400 text-amber-400" />}
            </span>
            <span aria-hidden="true" className="shrink-0">·</span>
            <span className="shrink-0">{app.fileSizeLabel}</span>
            <span aria-hidden="true" className="shrink-0">·</span>
            <span className="inline-flex items-center gap-0.5 shrink-0">
              <Download className="w-2.5 h-2.5" />
              {formatCompactNumber(app.downloadCount || 0)}
            </span>
          </div>
        </div>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            if (pricing.type === 'free') onDownload(app);
            else onSelect(app);
          }}
          className={`px-3.5 py-1.5 text-xs font-semibold rounded-full active:scale-95 transition-all duration-150 whitespace-nowrap shrink-0 ${
            pricing.type === 'token'
              ? 'text-amber-300 bg-amber-400/12 hover:bg-amber-400 hover:text-[#141004]'
              : pricing.type === 'paid'
                ? 'text-sky-300 bg-sky-400/12 hover:bg-sky-400 hover:text-[#08131A]'
                : 'text-[#34D399] bg-[#10B981]/12 hover:bg-[#10B981] hover:text-[#0D0F13]'
          }`}
        >
          {pricing.type === 'token' ? `${pricing.tokenPrice} Tkn` : pricing.type === 'paid' ? priceLabel : t('home.get')}
        </button>
      </article>
    );
  }

  if (variant === 'tile') {
    return (
      <article
        style={delayStyle}
        onClick={() => onSelect(app)}
        className="product-item-enter group flex flex-col cursor-pointer min-w-0 active:scale-[0.97] transition-transform duration-150"
      >
        <div className="relative w-full aspect-square rounded-[22.5%] overflow-hidden bg-[#171A22] app-squircle transition-transform duration-200 ease-out group-hover:-translate-y-1">
          <AppIcon
            appId={app.id}
            title={app.title}
            iconUrl={app.iconUrl}
            size="xl"
            className="!w-full !h-full !rounded-none !border-0 !text-3xl transition-transform duration-300 group-hover:scale-[1.04]"
          />
          {pricing.type !== 'free' && (
            <div className="absolute top-2 left-2 z-10 max-w-[calc(100%-16px)]">{renderPriceBadge(true)}</div>
          )}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              if (pricing.type === 'free') onDownload(app);
              else onSelect(app);
            }}
            aria-label={pricing.type === 'free' ? `Download ${app.title}` : `View ${app.title}`}
            className="absolute bottom-2 right-2 w-8 h-8 rounded-full bg-black/70 backdrop-blur-sm hover:bg-[#10B981] text-white hover:text-[#0D0F13] active:scale-90 flex items-center justify-center opacity-0 group-hover:opacity-100 focus:opacity-100 transition-all duration-150"
          >
            {pricing.type === 'token' ? (
              <Coins className="w-3.5 h-3.5 text-amber-300" />
            ) : (
              <Download className="w-3.5 h-3.5" />
            )}
          </button>
        </div>
        <h3 className="text-[13px] font-medium text-[#F3F4F6] mt-2.5 group-hover:text-white transition-colors leading-[1.3] line-clamp-2 min-h-[2.6em]">
          {app.title}
        </h3>
        <div className="flex items-center gap-1.5 text-[11px] text-[#9CA3AF] mt-1 whitespace-nowrap overflow-hidden leading-tight">
          <span className="inline-flex items-center gap-0.5 text-[#D1D5DB] tabular-nums shrink-0">
            {ratingText}
            {app.ratingCount > 0 && <Star className="w-2.5 h-2.5 fill-amber-400 text-amber-400" />}
          </span>
          <span aria-hidden="true" className="shrink-0">·</span>
          <span className="inline-flex items-center gap-0.5 font-mono-nums truncate">
            <Download className="w-2.5 h-2.5 shrink-0" />
            {formatCompactNumber(app.downloadCount || 0)}
          </span>
        </div>
      </article>
    );
  }

  if (variant === 'banner') {
    return (
      <article
        style={delayStyle}
        onClick={() => onSelect(app)}
        className="product-item-enter group flex flex-col gap-3 cursor-pointer min-w-0 active:scale-[0.985] transition-transform duration-150"
      >
        <div className="relative aspect-[16/9] w-full rounded-2xl overflow-hidden bg-[#171A22] shadow-lg">
          {app.bannerUrl && isSafeUrl(app.bannerUrl) && !bannerFailed ? (
            <img
              src={app.bannerUrl}
              alt={app.title}
              referrerPolicy="no-referrer"
              onError={() => setBannerFailed(true)}
              className="w-full h-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.04]"
            />
          ) : (
            <div className="w-full h-full flex items-center justify-center bg-[#1C2029]">
              <AppIcon appId={app.id} title={app.title} iconUrl={app.iconUrl} size="lg" />
            </div>
          )}
          {pricing.type !== 'free' && (
            <div className="absolute top-3 left-3 z-10">{renderPriceBadge(true)}</div>
          )}
        </div>
        <div className="flex items-center gap-3 min-w-0">
          <AppIcon
            appId={app.id}
            title={app.title}
            iconUrl={app.iconUrl}
            size="sm"
            className="!w-11 !h-11 !rounded-[13px] app-squircle"
          />
          <div className="min-w-0 flex-1 space-y-0.5 overflow-hidden">
            <h3 className="text-[14px] font-semibold text-[#F3F4F6] truncate group-hover:text-white transition-colors leading-snug">
              {app.title}
            </h3>
            <div className="text-[11.5px] text-[#9CA3AF] flex items-center gap-1.5 min-w-0 overflow-hidden leading-tight whitespace-nowrap">
              <span className="truncate shrink-0">{app.category}</span>
              <span aria-hidden="true" className="shrink-0">·</span>
              <span className="inline-flex items-center gap-0.5 text-[#D1D5DB] tabular-nums shrink-0">
                {ratingText}
                {app.ratingCount > 0 && <Star className="w-2.5 h-2.5 fill-amber-400 text-amber-400" />}
              </span>
              <span aria-hidden="true" className="shrink-0">·</span>
              <span className="inline-flex items-center gap-0.5 font-mono-nums shrink-0">
                <Download className="w-2.5 h-2.5" />
                {formatCompactNumber(app.downloadCount || 0)}
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              if (pricing.type === 'free') onDownload(app);
              else onSelect(app);
            }}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-full active:scale-95 transition-all duration-150 whitespace-nowrap shrink-0 ${
              pricing.type === 'token'
                ? 'text-[#141004] bg-amber-400 hover:bg-amber-300'
                : pricing.type === 'paid'
                  ? 'text-[#08131A] bg-sky-400 hover:bg-sky-300'
                  : 'text-[#0D0F13] bg-[#10B981] hover:bg-[#34D399]'
            }`}
          >
            {pricing.type === 'token' ? `${pricing.tokenPrice} Tkn` : pricing.type === 'paid' ? priceLabel : t('home.install')}
          </button>
        </div>
      </article>
    );
  }

  return (
    <article
      style={delayStyle}
      onClick={() => onSelect(app)}
      className="product-item-enter group flex flex-col justify-between p-4 rounded-2xl bg-[#171A22]/75 hover:bg-[#1C2029] active:scale-[0.985] transition-all duration-150 cursor-pointer"
    >
      <div className="flex items-center gap-3.5 min-w-0">
        <AppIcon
          appId={app.id}
          title={app.title}
          iconUrl={app.iconUrl}
          size="md"
          className="!rounded-[16px] app-squircle"
        />
        <div className="min-w-0 flex-1 space-y-0.5">
          <h3 className="text-[15px] font-semibold text-[#F3F4F6] truncate group-hover:text-white transition-colors leading-snug">
            {app.title}
          </h3>
          <p className="text-xs text-[#9CA3AF] truncate leading-tight flex items-center gap-1">
            <span className="truncate">{app.developerName}</span>
            {vipLabel && (
              <span className="inline-flex items-center gap-0.5 text-[#F4E2A1] font-medium shrink-0">
                · <Crown className="w-2.5 h-2.5 text-[#D4AF37]" /> {vipLabel}
              </span>
            )}
          </p>
          <div className="flex items-center gap-1.5 text-[11px] text-[#9CA3AF] font-mono-nums whitespace-nowrap overflow-hidden leading-tight">
            <span className="inline-flex items-center gap-0.5 text-[#D1D5DB] shrink-0">
              {ratingText}
              {app.ratingCount > 0 && <Star className="w-2.5 h-2.5 fill-amber-400 text-amber-400" />}
            </span>
            <span aria-hidden="true" className="shrink-0">·</span>
            <span className="inline-flex items-center gap-0.5 shrink-0">
              <Download className="w-2.5 h-2.5" />
              {formatCompactNumber(app.downloadCount || 0)}
            </span>
            <span aria-hidden="true" className="shrink-0">·</span>
            <span className="truncate">{app.fileSizeLabel}</span>
          </div>
        </div>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            if (pricing.type === 'free') onDownload(app);
            else onSelect(app);
          }}
          className={`px-3.5 py-1.5 text-xs font-semibold rounded-full active:scale-95 transition-all duration-150 whitespace-nowrap shrink-0 ${
            pricing.type === 'token'
              ? 'text-amber-300 bg-amber-400/12 hover:bg-amber-400 hover:text-[#141004]'
              : pricing.type === 'paid'
                ? 'text-sky-300 bg-sky-400/12 hover:bg-sky-400 hover:text-[#08131A]'
                : 'text-[#34D399] bg-[#10B981]/12 hover:bg-[#10B981] hover:text-[#0D0F13]'
          }`}
        >
          {pricing.type === 'token' ? `${pricing.tokenPrice} Tkn` : pricing.type === 'paid' ? priceLabel : t('home.install')}
        </button>
      </div>
      <p className="text-xs text-[#9CA3AF] leading-relaxed mt-3 line-clamp-2 min-h-[2.45rem]">
        {app.shortDescription}
      </p>
    </article>
  );
}
