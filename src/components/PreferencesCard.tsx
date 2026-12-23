import { useState } from 'react';
import {
  Banknote,
  Check,
  DollarSign,
  Euro,
  Globe,
  IndianRupee,
  JapaneseYen,
  PoundSterling,
  RefreshCw,
} from 'lucide-react';
import { CURRENCIES, LANGUAGES, formatCurrencyAmount, type CurrencyOption } from '../lib/preferences';
import { usePreferences } from '../contexts/PreferencesContext';

export function CurrencyIcon({
  currency,
  size = 'md',
}: {
  currency: CurrencyOption;
  size?: 'sm' | 'md';
}) {
  const dims = size === 'sm' ? 'w-7 h-7 text-[10px]' : 'w-9 h-9 text-xs';
  const iconDims = size === 'sm' ? 'w-3.5 h-3.5' : 'w-4 h-4';

  const renderGlyph = () => {
    switch (currency.iconKind) {
      case 'dollar':
        return <DollarSign className={iconDims} />;
      case 'euro':
        return <Euro className={iconDims} />;
      case 'pound':
        return <PoundSterling className={iconDims} />;
      case 'rupee':
        return <IndianRupee className={iconDims} />;
      case 'yen':
        return <JapaneseYen className={iconDims} />;
      default:
        return (
          <span className="font-mono-nums font-bold leading-none tracking-tight">
            {currency.badgeText}
          </span>
        );
    }
  };

  return (
    <span
      className={`inline-flex items-center justify-center rounded-xl border shrink-0 ${dims} ${currency.accentBg}`}
      aria-hidden="true"
    >
      {renderGlyph()}
    </span>
  );
}

export function PreferencesCard() {
  const { currency, language, setCurrency, setLanguage, formatPrice, t, currencyInfo, liveFx, refreshRates } =
    usePreferences();
  const [refreshing, setRefreshing] = useState(false);

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await refreshRates();
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <section
      id="settings-preferences"
      className="space-y-6 bg-[#171A22] border border-white/[0.08] rounded-2xl p-6 sm:p-8"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/[0.07] pb-5">
        <div>
          <h2 className="text-lg font-semibold text-[#F3F4F6]">{t('settings.preferencesTitle')}</h2>
          <p className="text-xs text-[#9CA3AF] mt-1">{t('settings.preferencesSubtitle')}</p>
        </div>
        <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-[#101319] border border-white/10 self-start">
          <CurrencyIcon currency={currencyInfo} size="sm" />
          <div className="text-left leading-tight">
            <p className="text-[10px] text-[#9CA3AF]">{t('settings.samplePrice')}</p>
            <p className="font-mono-nums text-xs font-semibold text-[#34D399]">
              {formatPrice(9.99)}
            </p>
          </div>
        </div>
      </div>

      {/* Currency Selector */}
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="inline-flex items-center gap-2 text-sm font-semibold text-[#F3F4F6]">
            <Banknote className="w-4 h-4 text-[#10B981]" />
            <span>{t('settings.currencyLabel')}</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono-nums text-[11px] text-[#9CA3AF]">
              1 USD = {currencyInfo.symbol}{' '}
              {currencyInfo.rateFromUsd.toLocaleString(undefined, {
                maximumFractionDigits: currencyInfo.decimals === 0 ? 1 : 3,
              })}
            </span>
            <button
              type="button"
              onClick={handleRefresh}
              disabled={refreshing}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-[10px] font-semibold text-emerald-300 transition-colors disabled:opacity-60"
              title={`Rate source: ${liveFx.source}`}
            >
              <RefreshCw className={`w-3 h-3 ${refreshing ? 'animate-spin' : ''}`} />
              <span>{liveFx.source === 'fallback' ? 'Sync rates' : 'Live'}</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
          {CURRENCIES.map((item) => {
            const selected = item.code === currency;
            return (
              <button
                key={item.code}
                type="button"
                onClick={() => setCurrency(item.code)}
                className={`flex items-center gap-3 p-3 rounded-xl border text-left transition-all active:scale-[0.99] ${
                  selected
                    ? 'bg-[#10B981]/12 border-[#10B981]/60 shadow-[0_0_0_1px_rgba(16,185,129,0.2)]'
                    : 'bg-[#101319] border-white/[0.08] hover:border-white/20'
                }`}
              >
                <CurrencyIcon currency={item} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs font-semibold text-[#F3F4F6] truncate">
                      {item.name}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 text-[11px] text-[#9CA3AF] font-mono-nums mt-0.5">
                    <span>{item.code}</span>
                    <span aria-hidden="true">·</span>
                    <span className={selected ? 'text-[#34D399]' : 'text-[#D1D5DB]'}>
                      {formatCurrencyAmount(9.99, item.code)}
                    </span>
                  </div>
                </div>
                {selected && <Check className="w-4 h-4 text-[#10B981] shrink-0" />}
              </button>
            );
          })}
        </div>

        <p className="text-[11px] text-[#9CA3AF] leading-relaxed">
          {t('settings.currencyNote')}
        </p>
      </div>

      {/* Language Selector */}
      <div className="space-y-3 pt-4 border-t border-white/[0.07]">
        <div>
          <div className="inline-flex items-center gap-2 text-sm font-semibold text-[#F3F4F6]">
            <Globe className="w-4 h-4 text-[#10B981]" />
            <span>{t('settings.languageLabel')}</span>
          </div>
          <p className="text-xs text-[#9CA3AF] mt-1">{t('settings.languageSubtitle')}</p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
          {LANGUAGES.map((lang) => {
            const selected = lang.code === language;
            return (
              <button
                key={lang.code}
                type="button"
                onClick={() => setLanguage(lang.code)}
                className={`flex items-center gap-3 p-3 rounded-xl border text-left transition-all active:scale-[0.99] ${
                  selected
                    ? 'bg-[#10B981]/12 border-[#10B981]/60 shadow-[0_0_0_1px_rgba(16,185,129,0.2)]'
                    : 'bg-[#101319] border-white/[0.08] hover:border-white/20'
                }`}
              >
                <span
                  className={`w-9 h-9 rounded-xl border inline-flex items-center justify-center font-mono-nums text-xs font-bold shrink-0 ${
                    selected
                      ? 'bg-[#10B981]/20 border-[#10B981]/50 text-[#34D399]'
                      : 'bg-white/[0.04] border-white/10 text-[#D1D5DB]'
                  }`}
                >
                  {lang.shortCode}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold text-[#F3F4F6] truncate">{lang.nativeName}</p>
                  <p className="text-[11px] text-[#9CA3AF] truncate">{lang.name}</p>
                </div>
                {selected && <Check className="w-4 h-4 text-[#10B981] shrink-0" />}
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}
