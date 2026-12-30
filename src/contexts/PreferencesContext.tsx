import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  CURRENCY_MAP,
  formatCurrencyAmount,
  isCurrencyCode,
  isLanguageCode,
  LANGUAGE_MAP,
  STORAGE_CURRENCY_KEY,
  STORAGE_LANGUAGE_KEY,
  type CurrencyCode,
  type CurrencyOption,
  type LanguageCode,
  type LanguageOption,
} from '../lib/preferences';
import {
  fetchLiveExchangeRates,
  getLiveFxSnapshot,
  getLiveRateFromUsd,
  subscribeLiveRates,
  type LiveFxSnapshot,
} from '../lib/exchangeRates';
import {
  DEFAULT_PLATFORM_SETTINGS,
  fetchPlatformSettings,
  readCachedPlatformSettings,
  subscribePlatformSettings,
  type PlatformSettings,
} from '../lib/platformSettings';
import { translate, type TranslationKey } from '../lib/i18n';

interface PreferencesContextValue {
  currency: CurrencyCode;
  currencyInfo: CurrencyOption;
  platformCurrency: CurrencyCode;
  platformSettings: PlatformSettings;
  liveFx: LiveFxSnapshot;
  language: LanguageCode;
  languageInfo: LanguageOption;
  setCurrency: (next: CurrencyCode) => void;
  setLanguage: (next: LanguageCode) => void;
  refreshRates: () => Promise<void>;
  formatPrice: (usdAmount: number) => string;
  t: (key: TranslationKey) => string;
}

const PreferencesContext = createContext<PreferencesContextValue | null>(null);

function readSavedUserCurrency(): CurrencyCode | null {
  try {
    const saved = window.localStorage.getItem(STORAGE_CURRENCY_KEY);
    if (isCurrencyCode(saved)) return saved;
  } catch {
    // ignore storage errors
  }
  return null;
}

function readInitialLanguage(): LanguageCode {
  try {
    const saved = window.localStorage.getItem(STORAGE_LANGUAGE_KEY);
    if (isLanguageCode(saved)) return saved;
  } catch {
    // ignore storage errors
  }
  return 'en';
}

export function PreferencesProvider({ children }: { children: ReactNode }) {
  const [userCurrency, setUserCurrency] = useState<CurrencyCode | null>(() => readSavedUserCurrency());
  const [platformSettings, setPlatformSettings] = useState<PlatformSettings>(() =>
    readCachedPlatformSettings()
  );
  const platformCurrency: CurrencyCode = isCurrencyCode(platformSettings.currencyCode)
    ? platformSettings.currencyCode
    : 'USD';
  const [liveFx, setLiveFx] = useState<LiveFxSnapshot>(() => getLiveFxSnapshot());
  const [language, setLanguageState] = useState<LanguageCode>(() => readInitialLanguage());

  // Subscribe to real-time live FX exchange rates (auto-refreshes every 30 min)
  useEffect(() => {
    const unsub = subscribeLiveRates((snap) => {
      setLiveFx(snap);
    });
    return unsub;
  }, []);

  // Load & live-sync admin's platform currency so users without a personal override inherit it automatically
  useEffect(() => {
    let mounted = true;
    fetchPlatformSettings()
      .then((settings) => {
        if (mounted) {
          setPlatformSettings(settings);
        }
      })
      .catch(() => {
        // Keep cached defaults
      });
    const unsub = subscribePlatformSettings((settings) => {
      if (mounted) {
        setPlatformSettings(settings);
      }
    });
    return () => {
      mounted = false;
      unsub();
    };
  }, []);

  useEffect(() => {
    const langInfo = LANGUAGE_MAP[language] || LANGUAGE_MAP.en;
    document.documentElement.lang = langInfo.code;
    document.documentElement.dir = langInfo.dir;
  }, [language]);

  const effectiveCurrency: CurrencyCode = userCurrency || platformCurrency || 'USD';

  const setCurrency = useCallback((next: CurrencyCode) => {
    setUserCurrency(next);
    try {
      window.localStorage.setItem(STORAGE_CURRENCY_KEY, next);
    } catch {
      // ignore storage errors
    }
  }, []);

  const setLanguage = useCallback((next: LanguageCode) => {
    setLanguageState(next);
    try {
      window.localStorage.setItem(STORAGE_LANGUAGE_KEY, next);
    } catch {
      // ignore storage errors
    }
  }, []);

  const refreshRates = useCallback(async () => {
    const snap = await fetchLiveExchangeRates(true);
    setLiveFx(snap);
  }, []);

  // Re-evaluate price formatting whenever currency OR live FX rates update
  const formatPrice = useCallback(
    (usdAmount: number) => formatCurrencyAmount(usdAmount, effectiveCurrency),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [effectiveCurrency, liveFx.updatedAt, liveFx.rates]
  );

  const t = useCallback(
    (key: TranslationKey) => translate(language, key),
    [language]
  );

  const baseInfo = CURRENCY_MAP[effectiveCurrency] || CURRENCY_MAP.USD;
  const currencyInfo = useMemo<CurrencyOption>(
    () => ({
      ...baseInfo,
      rateFromUsd: getLiveRateFromUsd(baseInfo.code),
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [baseInfo, liveFx.updatedAt, liveFx.rates]
  );

  const value = useMemo<PreferencesContextValue>(
    () => ({
      currency: effectiveCurrency,
      currencyInfo,
      platformCurrency,
      platformSettings,
      liveFx,
      language,
      languageInfo: LANGUAGE_MAP[language] || LANGUAGE_MAP.en,
      setCurrency,
      setLanguage,
      refreshRates,
      formatPrice,
      t,
    }),
    [effectiveCurrency, currencyInfo, platformCurrency, platformSettings, liveFx, language, setCurrency, setLanguage, refreshRates, formatPrice, t]
  );

  return <PreferencesContext.Provider value={value}>{children}</PreferencesContext.Provider>;
}

export function usePreferences(): PreferencesContextValue {
  const ctx = useContext(PreferencesContext);
  if (!ctx) {
    return {
      currency: 'USD',
      currencyInfo: CURRENCY_MAP.USD,
      platformCurrency: 'USD',
      platformSettings: { ...DEFAULT_PLATFORM_SETTINGS },
      liveFx: getLiveFxSnapshot(),
      language: 'en',
      languageInfo: LANGUAGE_MAP.en,
      setCurrency: () => {},
      setLanguage: () => {},
      refreshRates: async () => {},
      formatPrice: (usd) => formatCurrencyAmount(usd, 'USD'),
      t: (key) => translate('en', key),
    };
  }
  return ctx;
}
