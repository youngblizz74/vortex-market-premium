import { convertUsdToCurrencyLive } from './exchangeRates';

export type CurrencyCode =
  | 'USD'
  | 'TZS'
  | 'KES'
  | 'UGX'
  | 'EUR'
  | 'GBP'
  | 'ZAR'
  | 'NGN'
  | 'INR'
  | 'AED'
  | 'JPY';

export type LanguageCode = 'en' | 'sw' | 'fr' | 'es' | 'ar';

export interface CurrencyOption {
  code: CurrencyCode;
  name: string;
  symbol: string;
  /** Approximate units per 1 USD used purely for display conversion. */
  rateFromUsd: number;
  decimals: number;
  iconKind: 'dollar' | 'euro' | 'pound' | 'rupee' | 'yen' | 'note';
  badgeText: string;
  accentBg: string;
}

export interface LanguageOption {
  code: LanguageCode;
  name: string;
  nativeName: string;
  shortCode: string;
  dir: 'ltr' | 'rtl';
}

export const CURRENCIES: CurrencyOption[] = [
  {
    code: 'USD',
    name: 'US Dollar',
    symbol: '$',
    rateFromUsd: 1,
    decimals: 2,
    iconKind: 'dollar',
    badgeText: '$',
    accentBg: 'bg-emerald-500/15 text-emerald-300 border-emerald-400/30',
  },
  {
    code: 'TZS',
    name: 'Tanzanian Shilling',
    symbol: 'TSh',
    rateFromUsd: 2600,
    decimals: 0,
    iconKind: 'note',
    badgeText: 'TSh',
    accentBg: 'bg-sky-500/15 text-sky-300 border-sky-400/30',
  },
  {
    code: 'KES',
    name: 'Kenyan Shilling',
    symbol: 'KSh',
    rateFromUsd: 130,
    decimals: 0,
    iconKind: 'note',
    badgeText: 'KSh',
    accentBg: 'bg-amber-500/15 text-amber-300 border-amber-400/30',
  },
  {
    code: 'UGX',
    name: 'Ugandan Shilling',
    symbol: 'USh',
    rateFromUsd: 3700,
    decimals: 0,
    iconKind: 'note',
    badgeText: 'USh',
    accentBg: 'bg-yellow-500/15 text-yellow-300 border-yellow-400/30',
  },
  {
    code: 'EUR',
    name: 'Euro',
    symbol: '€',
    rateFromUsd: 0.92,
    decimals: 2,
    iconKind: 'euro',
    badgeText: '€',
    accentBg: 'bg-indigo-500/15 text-indigo-300 border-indigo-400/30',
  },
  {
    code: 'GBP',
    name: 'British Pound',
    symbol: '£',
    rateFromUsd: 0.79,
    decimals: 2,
    iconKind: 'pound',
    badgeText: '£',
    accentBg: 'bg-purple-500/15 text-purple-300 border-purple-400/30',
  },
  {
    code: 'ZAR',
    name: 'South African Rand',
    symbol: 'R',
    rateFromUsd: 18.2,
    decimals: 2,
    iconKind: 'note',
    badgeText: 'R',
    accentBg: 'bg-teal-500/15 text-teal-300 border-teal-400/30',
  },
  {
    code: 'NGN',
    name: 'Nigerian Naira',
    symbol: '₦',
    rateFromUsd: 1550,
    decimals: 0,
    iconKind: 'note',
    badgeText: '₦',
    accentBg: 'bg-lime-500/15 text-lime-300 border-lime-400/30',
  },
  {
    code: 'INR',
    name: 'Indian Rupee',
    symbol: '₹',
    rateFromUsd: 84,
    decimals: 0,
    iconKind: 'rupee',
    badgeText: '₹',
    accentBg: 'bg-orange-500/15 text-orange-300 border-orange-400/30',
  },
  {
    code: 'AED',
    name: 'UAE Dirham',
    symbol: 'AED',
    rateFromUsd: 3.67,
    decimals: 2,
    iconKind: 'note',
    badgeText: 'DH',
    accentBg: 'bg-cyan-500/15 text-cyan-300 border-cyan-400/30',
  },
  {
    code: 'JPY',
    name: 'Japanese Yen',
    symbol: '¥',
    rateFromUsd: 154,
    decimals: 0,
    iconKind: 'yen',
    badgeText: '¥',
    accentBg: 'bg-rose-500/15 text-rose-300 border-rose-400/30',
  },
];

export const LANGUAGES: LanguageOption[] = [
  { code: 'en', name: 'English', nativeName: 'English', shortCode: 'EN', dir: 'ltr' },
  { code: 'sw', name: 'Swahili', nativeName: 'Kiswahili', shortCode: 'SW', dir: 'ltr' },
  { code: 'fr', name: 'French', nativeName: 'Français', shortCode: 'FR', dir: 'ltr' },
  { code: 'es', name: 'Spanish', nativeName: 'Español', shortCode: 'ES', dir: 'ltr' },
  { code: 'ar', name: 'Arabic', nativeName: 'العربية', shortCode: 'AR', dir: 'rtl' },
];

export const CURRENCY_MAP: Record<CurrencyCode, CurrencyOption> = CURRENCIES.reduce(
  (acc, item) => {
    acc[item.code] = item;
    return acc;
  },
  {} as Record<CurrencyCode, CurrencyOption>
);

export const LANGUAGE_MAP: Record<LanguageCode, LanguageOption> = LANGUAGES.reduce(
  (acc, item) => {
    acc[item.code] = item;
    return acc;
  },
  {} as Record<LanguageCode, LanguageOption>
);

export const STORAGE_CURRENCY_KEY = 'vortex_pref_currency';
export const STORAGE_LANGUAGE_KEY = 'vortex_pref_language';

export function isCurrencyCode(value: string | null | undefined): value is CurrencyCode {
  return Boolean(value && value in CURRENCY_MAP);
}

export function isLanguageCode(value: string | null | undefined): value is LanguageCode {
  return Boolean(value && value in LANGUAGE_MAP);
}

export function formatLocalCurrencyAmount(localAmount: number, currencyCode: CurrencyCode | string): string {
  const opt = CURRENCY_MAP[currencyCode as CurrencyCode] || CURRENCY_MAP.USD;
  const safe = Number.isFinite(localAmount) ? localAmount : 0;
  const formattedNumber = safe.toLocaleString(undefined, {
    minimumFractionDigits: opt.decimals,
    maximumFractionDigits: opt.decimals,
  });

  if (opt.symbol.length > 1) {
    return `${opt.symbol} ${formattedNumber}`;
  }
  return `${opt.symbol}${formattedNumber}`;
}

export function formatCurrencyAmount(usdAmount: number, currencyCode: CurrencyCode): string {
  const opt = CURRENCY_MAP[currencyCode] || CURRENCY_MAP.USD;
  const converted = convertUsdToCurrencyLive(usdAmount, opt.code);
  return formatLocalCurrencyAmount(converted, opt.code);
}
