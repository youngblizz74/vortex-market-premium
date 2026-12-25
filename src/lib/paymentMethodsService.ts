import { useEffect, useState, useMemo, useCallback } from 'react';
import {
  doc,
  getDoc,
  onSnapshot,
  serverTimestamp,
  setDoc,
} from 'firebase/firestore';
import { db } from './firebase';
import {
  DEFAULT_PAYMENT_METHODS,
  MOBILE_MONEY_METHODS,
  type PaymentMethodOption,
} from './paymentMethods';

export interface PaymentMethodsConfig {
  disabledMethodIds: string[];
  updatedAt?: unknown;
  updatedBy?: string;
}

const STORAGE_KEY = 'vortex_disabled_payment_methods_cache';
const CUSTOM_EVENT_KEY = 'vortex:payment-methods-updated';

/**
 * Returns cached disabled IDs from localStorage for immediate flicker-free render.
 */
export function getCachedDisabledMethodIds(): string[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

/**
 * Persists disabled IDs to localStorage and notifies other active components.
 */
export function writeCachedDisabledMethodIds(ids: string[]): void {
  try {
    const unique = Array.from(new Set(ids));
    localStorage.setItem(STORAGE_KEY, JSON.stringify(unique));
    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent(CUSTOM_EVENT_KEY, { detail: { disabledMethodIds: unique } })
      );
    }
  } catch {
    // Ignore storage issues in restricted iframes
  }
}

/**
 * All known payment methods across both top-level gateways and mobile money carriers.
 */
export function getAllMarketplacePaymentMethods(): (PaymentMethodOption & { isCarrier?: boolean })[] {
  const topLevel = DEFAULT_PAYMENT_METHODS.map((m) => ({ ...m, isCarrier: false }));
  const carriers = MOBILE_MONEY_METHODS.map((c) => ({ ...c, isCarrier: true }));
  return [...topLevel, ...carriers];
}

/**
 * Read the current payment methods config once from Firestore.
 */
export async function fetchPaymentMethodsConfig(): Promise<PaymentMethodsConfig> {
  const cached = getCachedDisabledMethodIds();
  try {
    const snap = await getDoc(doc(db, 'platformSettings', 'paymentMethods'));
    if (snap.exists()) {
      const data = snap.data() as Partial<PaymentMethodsConfig>;
      const ids = Array.isArray(data.disabledMethodIds)
        ? data.disabledMethodIds.filter((x): x is string => typeof x === 'string')
        : [];
      writeCachedDisabledMethodIds(ids);
      return { disabledMethodIds: ids, updatedAt: data.updatedAt, updatedBy: data.updatedBy };
    }
  } catch {
    // Fall back to cache on network issue
  }
  return { disabledMethodIds: cached };
}

/**
 * Save disabled payment methods to Firestore (Admin only) and update local cache.
 */
export async function savePaymentMethodsConfig(
  disabledMethodIds: string[],
  updatedBy: string = 'admin'
): Promise<void> {
  const cleanIds = Array.from(new Set(disabledMethodIds)).slice(0, 100);
  writeCachedDisabledMethodIds(cleanIds);

  await setDoc(
    doc(db, 'platformSettings', 'paymentMethods'),
    {
      disabledMethodIds: cleanIds,
      updatedAt: serverTimestamp(),
      updatedBy: updatedBy.slice(0, 100),
    },
    { merge: true }
  );
}

/**
 * Toggle a payment method enabled/disabled in Firestore.
 */
export async function togglePaymentMethodStatus(
  methodId: string,
  updatedBy?: string
): Promise<boolean> {
  const current = getCachedDisabledMethodIds();
  const set = new Set(current);
  let nowEnabled = false;

  if (set.has(methodId)) {
    set.delete(methodId);
    nowEnabled = true;
  } else {
    set.add(methodId);
    nowEnabled = false;
  }

  const nextList = Array.from(set);
  await savePaymentMethodsConfig(nextList, updatedBy);
  return nowEnabled;
}

/**
 * Set a payment method status explicitly.
 */
export async function setPaymentMethodStatus(
  methodId: string,
  enabled: boolean,
  updatedBy?: string
): Promise<void> {
  const current = getCachedDisabledMethodIds();
  const set = new Set(current);

  if (enabled) {
    set.delete(methodId);
  } else {
    set.add(methodId);
  }

  await savePaymentMethodsConfig(Array.from(set), updatedBy);
}

/**
 * Enable all payment methods at once.
 */
export async function enableAllPaymentMethods(updatedBy?: string): Promise<void> {
  await savePaymentMethodsConfig([], updatedBy);
}

/**
 * Subscribe to real-time changes to payment methods in Firestore.
 * Automatically updates localStorage and triggers the callback whenever Firestore changes.
 */
export function subscribePaymentMethodsConfig(
  onUpdate: (config: PaymentMethodsConfig) => void
): () => void {
  try {
    const unsub = onSnapshot(
      doc(db, 'platformSettings', 'paymentMethods'),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as Partial<PaymentMethodsConfig>;
          const ids = Array.isArray(data.disabledMethodIds)
            ? data.disabledMethodIds.filter((x): x is string => typeof x === 'string')
            : [];
          writeCachedDisabledMethodIds(ids);
          onUpdate({
            disabledMethodIds: ids,
            updatedAt: data.updatedAt,
            updatedBy: data.updatedBy,
          });
        } else {
          onUpdate({ disabledMethodIds: getCachedDisabledMethodIds() });
        }
      },
      (err) => {
        console.warn('Real-time payment methods listener warning:', err.message);
        onUpdate({ disabledMethodIds: getCachedDisabledMethodIds() });
      }
    );
    return unsub;
  } catch {
    return () => {};
  }
}

/**
 * React Hook that provides live, auto-refreshing payment method status.
 * Automatically synchronizes internally whenever an admin enables/disables any method.
 */
export function usePaymentMethodsManager() {
  const [disabledIds, setDisabledIds] = useState<string[]>(() => getCachedDisabledMethodIds());
  const [loading, setLoading] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [error, setError] = useState<string>('');
  const [lastSynced, setLastSynced] = useState<Date | null>(null);

  // Real-time Firestore synchronization
  useEffect(() => {
    // 1. Listen for Firestore updates live
    const unsub = subscribePaymentMethodsConfig((config) => {
      setDisabledIds(config.disabledMethodIds);
      setLastSynced(new Date());
      setLoading(false);
    });

    // 2. Also listen for internal window events (immediate same-tab or cross-component reactivity)
    const handleLocalUpdate = (e: Event) => {
      const customEvent = e as CustomEvent<{ disabledMethodIds?: string[] }>;
      if (Array.isArray(customEvent.detail?.disabledMethodIds)) {
        setDisabledIds(customEvent.detail.disabledMethodIds);
      }
    };
    window.addEventListener(CUSTOM_EVENT_KEY, handleLocalUpdate);

    return () => {
      unsub();
      window.removeEventListener(CUSTOM_EVENT_KEY, handleLocalUpdate);
    };
  }, []);

  const disabledSet = useMemo(() => new Set(disabledIds), [disabledIds]);

  /**
   * Check if a method or provider is deactivated.
   * Checks both method id ('nexus-stanyxpro', 'stanypaw-pay', 'mm-mpesa')
   * and providerValue ('Stanypaw Pay', 'Nexus StanyxPro Wallet').
   */
  const isMethodDisabled = useCallback(
    (idOrProvider: string): boolean => {
      if (!idOrProvider) return false;
      if (disabledSet.has(idOrProvider)) return true;

      // Find by id, providerValue, or shortName match
      const matched = getAllMarketplacePaymentMethods().find(
        (m) =>
          m.id === idOrProvider ||
          m.providerValue.toLowerCase() === idOrProvider.toLowerCase() ||
          m.shortName.toLowerCase() === idOrProvider.toLowerCase()
      );
      if (matched && (matched.disconnected || disabledSet.has(matched.id))) {
        return true;
      }

      // If checking 'mobile_money', check if ALL active TZ mobile money carriers are disabled
      if (idOrProvider === 'mobile_money' || idOrProvider.toLowerCase().includes('mobile money')) {
        const activePool = MOBILE_MONEY_METHODS.filter((c) => !c.disconnected);
        const allCarriersDisabled = activePool.every((c) => disabledSet.has(c.id));
        if (allCarriersDisabled || disabledSet.has('mobile_money')) {
          return true;
        }
      }

      return false;
    },
    [disabledSet]
  );

  const toggleMethod = useCallback(
    async (methodId: string) => {
      const target = getAllMarketplacePaymentMethods().find((m) => m.id === methodId);
      if (target?.disconnected) return;
      setIsSyncing(true);
      setError('');
      try {
        await togglePaymentMethodStatus(methodId);
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'Failed to update payment method';
        setError(msg);
      } finally {
        setIsSyncing(false);
      }
    },
    []
  );

  const setMethodEnabled = useCallback(
    async (methodId: string, enabled: boolean) => {
      const target = getAllMarketplacePaymentMethods().find((m) => m.id === methodId);
      if (target?.disconnected && enabled) return;
      setIsSyncing(true);
      setError('');
      try {
        await setPaymentMethodStatus(methodId, enabled);
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'Failed to update payment method';
        setError(msg);
      } finally {
        setIsSyncing(false);
      }
    },
    []
  );

  const enableAll = useCallback(async () => {
    setIsSyncing(true);
    setError('');
    try {
      await enableAllPaymentMethods();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to enable all methods';
      setError(msg);
    } finally {
      setIsSyncing(false);
    }
  }, []);

  const allMethods = useMemo(() => {
    return getAllMarketplacePaymentMethods().map((method) => {
      const isDisconnected = Boolean(method.disconnected);
      const isDisabled = isDisconnected || disabledSet.has(method.id);
      return {
        ...method,
        enabled: !isDisabled,
        disabled: isDisabled,
        disconnected: isDisconnected,
      };
    });
  }, [disabledSet]);

  const activeMethods = useMemo(() => {
    return DEFAULT_PAYMENT_METHODS.filter((m) => !m.disconnected && !isMethodDisabled(m.id));
  }, [isMethodDisabled]);

  const activeCarriers = useMemo(() => {
    return MOBILE_MONEY_METHODS.filter((c) => !c.disconnected && !disabledSet.has(c.id));
  }, [disabledSet]);

  const counts = useMemo(() => {
    const total = allMethods.length;
    const disabledCount = allMethods.filter((m) => m.disabled).length;
    const activeCount = total - disabledCount;
    return { total, active: activeCount, disabled: disabledCount };
  }, [allMethods]);

  return {
    disabledIds,
    disabledSet,
    isMethodDisabled,
    toggleMethod,
    setMethodEnabled,
    enableAll,
    allMethods,
    activeMethods,
    activeCarriers,
    counts,
    loading,
    isSyncing,
    error,
    lastSynced,
  };
}
