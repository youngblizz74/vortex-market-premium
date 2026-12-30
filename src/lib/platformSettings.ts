import { doc, getDoc, onSnapshot, serverTimestamp, setDoc } from 'firebase/firestore';
import { db } from './firebase';
import {
  convertCurrencyToUsdLive,
  convertUsdToCurrencyLive,
  getLiveRateFromUsd,
} from './exchangeRates';

export type CurrencyCode = 'USD' | 'TZS' | 'KES' | 'UGX' | 'EUR' | 'GBP' | 'ZAR' | 'NGN';

export interface CurrencyConfig {
  code: CurrencyCode;
  symbol: string;
  name: string;
  rateFromUsd: number;
  decimals: number;
}

export const SUPPORTED_CURRENCIES: CurrencyConfig[] = [
  { code: 'USD', symbol: '$', name: 'US Dollar', rateFromUsd: 1, decimals: 2 },
  { code: 'TZS', symbol: 'TSh', name: 'Tanzanian Shilling', rateFromUsd: 2650, decimals: 0 },
  { code: 'KES', symbol: 'KSh', name: 'Kenyan Shilling', rateFromUsd: 129, decimals: 0 },
  { code: 'UGX', symbol: 'USh', name: 'Ugandan Shilling', rateFromUsd: 3700, decimals: 0 },
  { code: 'EUR', symbol: '€', name: 'Euro', rateFromUsd: 0.92, decimals: 2 },
  { code: 'GBP', symbol: '£', name: 'British Pound', rateFromUsd: 0.79, decimals: 2 },
  { code: 'ZAR', symbol: 'R', name: 'South African Rand', rateFromUsd: 18.2, decimals: 2 },
  { code: 'NGN', symbol: '₦', name: 'Nigerian Naira', rateFromUsd: 1550, decimals: 0 },
];

export const CURRENCY_MAP: Record<CurrencyCode, CurrencyConfig> = SUPPORTED_CURRENCIES.reduce(
  (acc, cur) => {
    acc[cur.code] = cur;
    return acc;
  },
  {} as Record<CurrencyCode, CurrencyConfig>
);

export interface PlatformSettings {
  currencyCode: CurrencyCode;
  defaultCommissionPct: number;
  autoApproveUploads: boolean;
  maintenanceMode: boolean;
  allowNewRegistrations: boolean;
  requireEmailVerification: boolean;
  enableSellerPayouts: boolean;
  enableVipSubscriptions: boolean;
  enableSellerSubscriptions: boolean;
  autoEndExpiredSubscriptions: boolean;
  supportEmail: string;
  announcementBanner: string;
  userAppName: string;
  userAppShortName: string;
  userAppTagline: string;
  userAppIconUrl: string;
  adminAppName: string;
  adminAppTagline: string;
  adminAppIconUrl: string;
}

export const DEFAULT_SUPPORT_EMAIL = 'vortexsupport@gmail.com';
export const DEFAULT_USER_APP_NAME = 'Vortex Premium Market';
export const DEFAULT_USER_APP_SHORT_NAME = 'VORTEX';
export const DEFAULT_USER_APP_TAGLINE = 'PREMIUM MARKET';
export const DEFAULT_USER_APP_ICON = '/pwa-512x512.png';
export const DEFAULT_ADMIN_APP_NAME = 'Vortex Admin';
export const DEFAULT_ADMIN_APP_TAGLINE = 'CONTROL PANEL';
export const DEFAULT_ADMIN_APP_ICON = '/admin-pwa-192x192.png';

export const DEFAULT_PLATFORM_SETTINGS: PlatformSettings = {
  currencyCode: 'USD',
  defaultCommissionPct: 15,
  autoApproveUploads: false,
  maintenanceMode: false,
  allowNewRegistrations: true,
  requireEmailVerification: false,
  enableSellerPayouts: true,
  enableVipSubscriptions: true,
  enableSellerSubscriptions: true,
  autoEndExpiredSubscriptions: false,
  supportEmail: DEFAULT_SUPPORT_EMAIL,
  announcementBanner: '',
  userAppName: DEFAULT_USER_APP_NAME,
  userAppShortName: DEFAULT_USER_APP_SHORT_NAME,
  userAppTagline: DEFAULT_USER_APP_TAGLINE,
  userAppIconUrl: DEFAULT_USER_APP_ICON,
  adminAppName: DEFAULT_ADMIN_APP_NAME,
  adminAppTagline: DEFAULT_ADMIN_APP_TAGLINE,
  adminAppIconUrl: DEFAULT_ADMIN_APP_ICON,
};

const STORAGE_KEY = 'vortex_platform_settings_v1';

export function isValidCurrencyCode(code: unknown): code is CurrencyCode {
  return typeof code === 'string' && code in CURRENCY_MAP;
}

export function isSafeBrandIconUrl(raw: unknown): raw is string {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 500) return false;
  return (
    trimmed.startsWith('https://') ||
    trimmed.startsWith('http://') ||
    trimmed.startsWith('/api/assets/') ||
    trimmed.startsWith('/pwa-') ||
    trimmed.startsWith('/admin-pwa-') ||
    trimmed.startsWith('/assets/')
  );
}

export function normalizePlatformSettings(raw: Partial<PlatformSettings> | null | undefined): PlatformSettings {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_PLATFORM_SETTINGS };
  const commission = Number(raw.defaultCommissionPct);
  const strOr = (val: unknown, fallback: string, maxLen: number): string => {
    if (typeof val !== 'string') return fallback;
    const trimmed = val.trim();
    return trimmed.length > 0 ? trimmed.slice(0, maxLen) : fallback;
  };
  return {
    currencyCode: isValidCurrencyCode(raw.currencyCode) ? raw.currencyCode : 'USD',
    defaultCommissionPct: Number.isFinite(commission)
      ? Math.min(50, Math.max(0, Math.round(commission)))
      : DEFAULT_PLATFORM_SETTINGS.defaultCommissionPct,
    autoApproveUploads: typeof raw.autoApproveUploads === 'boolean' ? raw.autoApproveUploads : false,
    maintenanceMode: typeof raw.maintenanceMode === 'boolean' ? raw.maintenanceMode : false,
    allowNewRegistrations: typeof raw.allowNewRegistrations === 'boolean' ? raw.allowNewRegistrations : true,
    requireEmailVerification:
      typeof raw.requireEmailVerification === 'boolean' ? raw.requireEmailVerification : false,
    enableSellerPayouts: typeof raw.enableSellerPayouts === 'boolean' ? raw.enableSellerPayouts : true,
    enableVipSubscriptions:
      typeof raw.enableVipSubscriptions === 'boolean' ? raw.enableVipSubscriptions : true,
    enableSellerSubscriptions:
      typeof raw.enableSellerSubscriptions === 'boolean' ? raw.enableSellerSubscriptions : true,
    autoEndExpiredSubscriptions:
      typeof raw.autoEndExpiredSubscriptions === 'boolean' ? raw.autoEndExpiredSubscriptions : false,
    supportEmail:
      typeof raw.supportEmail === 'string' && raw.supportEmail.trim().length > 0
        ? raw.supportEmail.trim().slice(0, 120)
        : DEFAULT_SUPPORT_EMAIL,
    announcementBanner: typeof raw.announcementBanner === 'string' ? raw.announcementBanner.slice(0, 240) : '',
    userAppName: strOr(raw.userAppName, DEFAULT_USER_APP_NAME, 80),
    userAppShortName: strOr(raw.userAppShortName, DEFAULT_USER_APP_SHORT_NAME, 32),
    userAppTagline: strOr(raw.userAppTagline, DEFAULT_USER_APP_TAGLINE, 80),
    userAppIconUrl: isSafeBrandIconUrl(raw.userAppIconUrl)
      ? raw.userAppIconUrl.trim()
      : DEFAULT_USER_APP_ICON,
    adminAppName: strOr(raw.adminAppName, DEFAULT_ADMIN_APP_NAME, 80),
    adminAppTagline: strOr(raw.adminAppTagline, DEFAULT_ADMIN_APP_TAGLINE, 80),
    adminAppIconUrl: isSafeBrandIconUrl(raw.adminAppIconUrl)
      ? raw.adminAppIconUrl.trim()
      : DEFAULT_ADMIN_APP_ICON,
  };
}

export function readCachedPlatformSettings(): PlatformSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_PLATFORM_SETTINGS };
    return normalizePlatformSettings(JSON.parse(raw) as Partial<PlatformSettings>);
  } catch {
    return { ...DEFAULT_PLATFORM_SETTINGS };
  }
}

export function writeCachedPlatformSettings(settings: PlatformSettings): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage errors
  }
}

export async function fetchPlatformSettings(): Promise<PlatformSettings> {
  const cached = readCachedPlatformSettings();
  try {
    const snap = await getDoc(doc(db, 'platformSettings', 'global'));
    if (snap.exists()) {
      const normalized = normalizePlatformSettings(snap.data() as Partial<PlatformSettings>);
      writeCachedPlatformSettings(normalized);
      return normalized;
    }
    return cached;
  } catch {
    return cached;
  }
}

export function subscribePlatformSettings(
  onUpdate: (settings: PlatformSettings) => void
): () => void {
  try {
    return onSnapshot(
      doc(db, 'platformSettings', 'global'),
      (snap) => {
        if (snap.exists()) {
          const normalized = normalizePlatformSettings(snap.data() as Partial<PlatformSettings>);
          writeCachedPlatformSettings(normalized);
          onUpdate(normalized);
        }
      },
      (err) => {
        console.warn('Platform settings listener warning:', err.message);
      }
    );
  } catch {
    return () => {};
  }
}

export async function savePlatformSettings(settings: PlatformSettings): Promise<PlatformSettings> {
  const clean = normalizePlatformSettings(settings);
  writeCachedPlatformSettings(clean);
  await setDoc(
    doc(db, 'platformSettings', 'global'),
    {
      ...clean,
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  );
  return clean;
}

export function getEffectiveRate(currencyCode: CurrencyCode = 'USD'): number {
  return getLiveRateFromUsd(currencyCode);
}

export function convertFromUsd(amountUsd: number, currencyCode: CurrencyCode = 'USD'): number {
  return convertUsdToCurrencyLive(amountUsd, currencyCode);
}

export function convertToUsd(amountLocal: number, currencyCode: CurrencyCode = 'USD'): number {
  return convertCurrencyToUsdLive(amountLocal, currencyCode);
}

export function formatLocalMoney(amountLocal: number, currencyCode: CurrencyCode = 'USD'): string {
  const cfg = CURRENCY_MAP[currencyCode] || CURRENCY_MAP.USD;
  const safe = Number.isFinite(amountLocal) ? amountLocal : 0;
  const formatted = safe.toLocaleString(undefined, {
    minimumFractionDigits: cfg.decimals,
    maximumFractionDigits: cfg.decimals,
  });
  return cfg.symbol === '$' || cfg.symbol === '€' || cfg.symbol === '£' || cfg.symbol === '₦' || cfg.symbol === 'R'
    ? `${cfg.symbol}${formatted}`
    : `${cfg.symbol} ${formatted}`;
}

export function formatMoney(amountUsd: number, currencyCode: CurrencyCode = 'USD'): string {
  const converted = convertFromUsd(amountUsd, currencyCode);
  return formatLocalMoney(converted, currencyCode);
}
