export type FxCurrencyCode =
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

export interface LiveFxSnapshot {
  base: 'USD';
  rates: Record<FxCurrencyCode, number>;
  source: 'live' | 'cached' | 'fallback';
  provider: string;
  updatedAt: string;
  nextRefreshAt?: string;
}

export const DEFAULT_BASELINE_RATES: Record<FxCurrencyCode, number> = {
  USD: 1,
  TZS: 2650,
  KES: 129,
  UGX: 3700,
  EUR: 0.92,
  GBP: 0.79,
  ZAR: 18.2,
  NGN: 1550,
  INR: 84,
  AED: 3.67,
  JPY: 154,
};

export const CURRENCY_DECIMALS: Record<FxCurrencyCode, number> = {
  USD: 2,
  TZS: 0,
  KES: 0,
  UGX: 0,
  EUR: 2,
  GBP: 2,
  ZAR: 2,
  NGN: 0,
  INR: 0,
  AED: 2,
  JPY: 0,
};

const FX_STORAGE_KEY = 'vortex_live_fx_rates_v1';
const AUTO_REFRESH_INTERVAL_MS = 30 * 60 * 1000;

function normalizeRates(raw?: Partial<Record<string, number>> | null): Record<FxCurrencyCode, number> {
  const result: Record<FxCurrencyCode, number> = { ...DEFAULT_BASELINE_RATES };
  if (!raw || typeof raw !== 'object') return result;
  for (const key of Object.keys(DEFAULT_BASELINE_RATES) as FxCurrencyCode[]) {
    if (key === 'USD') {
      result.USD = 1;
      continue;
    }
    const num = Number(raw[key]);
    if (Number.isFinite(num) && num > 0 && num < 1_000_000) {
      result[key] = num;
    }
  }
  return result;
}

function readCachedSnapshot(): LiveFxSnapshot {
  try {
    const raw = window.localStorage.getItem(FX_STORAGE_KEY);
    if (!raw) {
      return {
        base: 'USD',
        rates: { ...DEFAULT_BASELINE_RATES },
        source: 'fallback',
        provider: 'baseline',
        updatedAt: new Date().toISOString(),
      };
    }
    const parsed = JSON.parse(raw) as Partial<LiveFxSnapshot>;
    return {
      base: 'USD',
      rates: normalizeRates(parsed.rates),
      source: parsed.source === 'live' ? 'cached' : parsed.source || 'cached',
      provider: typeof parsed.provider === 'string' ? parsed.provider : 'baseline',
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : new Date().toISOString(),
      nextRefreshAt: typeof parsed.nextRefreshAt === 'string' ? parsed.nextRefreshAt : undefined,
    };
  } catch {
    return {
      base: 'USD',
      rates: { ...DEFAULT_BASELINE_RATES },
      source: 'fallback',
      provider: 'baseline',
      updatedAt: new Date().toISOString(),
    };
  }
}

let currentSnapshot: LiveFxSnapshot =
  typeof window !== 'undefined'
    ? readCachedSnapshot()
    : {
        base: 'USD',
        rates: { ...DEFAULT_BASELINE_RATES },
        source: 'fallback',
        provider: 'baseline',
        updatedAt: new Date().toISOString(),
      };

const listeners = new Set<(snap: LiveFxSnapshot) => void>();
let inFlightFetch: Promise<LiveFxSnapshot> | null = null;
let autoRefreshTimer: number | null = null;

function emitSnapshot(next: LiveFxSnapshot): void {
  currentSnapshot = next;
  try {
    window.localStorage.setItem(FX_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
  for (const listener of listeners) {
    try {
      listener(next);
    } catch {
      // ignore subscriber errors
    }
  }
}

export function getLiveFxSnapshot(): LiveFxSnapshot {
  return currentSnapshot;
}

export function getLiveRateFromUsd(currencyCode: string): number {
  const code = currencyCode.toUpperCase() as FxCurrencyCode;
  return currentSnapshot.rates[code] || DEFAULT_BASELINE_RATES[code] || 1;
}

export function convertUsdToCurrencyLive(amountUsd: number, currencyCode: string): number {
  const safe = Number.isFinite(amountUsd) ? amountUsd : 0;
  return safe * getLiveRateFromUsd(currencyCode);
}

export function convertCurrencyToUsdLive(amountLocal: number, currencyCode: string): number {
  const safe = Number.isFinite(amountLocal) ? amountLocal : 0;
  const rate = getLiveRateFromUsd(currencyCode);
  if (rate <= 0) return safe;
  return Number((safe / rate).toFixed(4));
}

export function roundLocalPrice(amountLocal: number, currencyCode: string): number {
  const code = currencyCode.toUpperCase() as FxCurrencyCode;
  const decimals = CURRENCY_DECIMALS[code] ?? 2;
  const safe = Number.isFinite(amountLocal) ? amountLocal : 0;
  if (decimals === 0) return Math.round(safe);
  return Number(safe.toFixed(decimals));
}

export async function fetchLiveExchangeRates(force = false): Promise<LiveFxSnapshot> {
  if (inFlightFetch && !force) return inFlightFetch;

  const url = force ? '/api/currency/rates?refresh=1' : '/api/currency/rates';
  const task = (async () => {
    try {
      const resp = await fetch(url);
      if (!resp.ok) return currentSnapshot;
      const json = (await resp.json()) as Partial<LiveFxSnapshot>;
      const next: LiveFxSnapshot = {
        base: 'USD',
        rates: normalizeRates(json.rates),
        source:
          json.source === 'live' || json.source === 'cached' || json.source === 'fallback'
            ? json.source
            : 'cached',
        provider: typeof json.provider === 'string' ? json.provider : 'live',
        updatedAt: typeof json.updatedAt === 'string' ? json.updatedAt : new Date().toISOString(),
        nextRefreshAt: typeof json.nextRefreshAt === 'string' ? json.nextRefreshAt : undefined,
      };
      emitSnapshot(next);
      return next;
    } catch {
      return currentSnapshot;
    } finally {
      inFlightFetch = null;
    }
  })();

  inFlightFetch = task;
  return task;
}

export function subscribeLiveRates(listener: (snap: LiveFxSnapshot) => void): () => void {
  listeners.add(listener);
  if (typeof window !== 'undefined' && autoRefreshTimer === null) {
    void fetchLiveExchangeRates(false);
    autoRefreshTimer = window.setInterval(() => {
      void fetchLiveExchangeRates(false);
    }, AUTO_REFRESH_INTERVAL_MS);
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0 && autoRefreshTimer !== null && typeof window !== 'undefined') {
      window.clearInterval(autoRefreshTimer);
      autoRefreshTimer = null;
    }
  };
}
