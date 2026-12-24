import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Crown,
  DollarSign,
  Loader2,
  Percent,
  RefreshCw,
  RotateCcw,
  Save,
  Store,
  AlertTriangle,
} from 'lucide-react';
import type {
  SellerPlan,
  UserPrivate,
  VipEligibilitySettings,
  VipPlan,
} from '../../types/marketplace';
import {
  adminSaveVipPlan,
  adminSaveVipSettings,
  fetchVipCatalogData,
} from '../../lib/vipService';
import {
  createDefaultVipPlans,
  createDefaultVipSettings,
  TIER_RANK,
} from '../../lib/vipEngine';
import {
  adminSaveSellerPlan,
  fetchSellerPlans,
  SELLER_PLANS,
} from '../../lib/sellerService';
import {
  CURRENCY_MAP,
  convertFromUsd,
  convertToUsd,
  formatMoney,
  type CurrencyCode,
} from '../../lib/platformSettings';
import { roundLocalPrice } from '../../lib/exchangeRates';

interface AdminPriceCenterTabProps {
  adminUser: UserPrivate;
  currencyCode: CurrencyCode;
  onPricesChanged?: () => void;
}

type SectionFilter = 'all' | 'vip' | 'seller';

export function AdminPriceCenterTab({
  adminUser,
  currencyCode,
  onPricesChanged,
}: AdminPriceCenterTabProps) {
  const activeCurrency = CURRENCY_MAP[currencyCode] || CURRENCY_MAP.USD;
  const [section, setSection] = useState<SectionFilter>('all');
  const [inputCurrency, setInputCurrency] = useState<'USD' | CurrencyCode>('USD');

  const [loading, setLoading] = useState(true);
  const [vipPlans, setVipPlans] = useState<VipPlan[]>(() => createDefaultVipPlans());
  const [vipSettings, setVipSettings] = useState<VipEligibilitySettings>(() =>
    createDefaultVipSettings()
  );
  const [sellerPlans, setSellerPlans] = useState<SellerPlan[]>(() =>
    SELLER_PLANS.map((p) => ({ ...p, active: true }))
  );
  const [featuresDraft, setFeaturesDraft] = useState<Record<string, string>>({});

  const [dirtyVipIds, setDirtyVipIds] = useState<Set<string>>(new Set());
  const [dirtySellerIds, setDirtySellerIds] = useState<Set<string>>(new Set());
  const [dirtyCommissions, setDirtyCommissions] = useState(false);

  const [savingId, setSavingId] = useState<string | null>(null);
  const [savingAll, setSavingAll] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  const showToast = (msg: string) => {
    setNotice(msg);
    setError('');
    window.setTimeout(() => setNotice((prev) => (prev === msg ? '' : prev)), 4000);
  };

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [vipCatalog, remoteSellerPlans] = await Promise.all([
        fetchVipCatalogData(),
        fetchSellerPlans(),
      ]);
      const sortedVip = [...vipCatalog.plans].sort(
        (a, b) => (TIER_RANK[a.tier] || 0) - (TIER_RANK[b.tier] || 0)
      );
      setVipPlans(sortedVip);
      setVipSettings({ ...createDefaultVipSettings(), ...vipCatalog.settings });
      const normalizedSeller = [...remoteSellerPlans].sort(
        (a, b) => a.billingMonths - b.billingMonths
      );
      setSellerPlans(normalizedSeller);
      const draftMap: Record<string, string> = {};
      for (const sp of normalizedSeller) {
        draftMap[sp.id] = (sp.features || []).join('\n');
      }
      setFeaturesDraft(draftMap);
      setDirtyVipIds(new Set());
      setDirtySellerIds(new Set());
      setDirtyCommissions(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Imeshindwa kupakia bei za subscriptions.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const toEditableValue = (usdAmount: number): string => {
    const safeUsd = Number.isFinite(usdAmount) ? usdAmount : 0;
    if (inputCurrency === 'USD') {
      return Number(safeUsd.toFixed(2)).toString();
    }
    return String(roundLocalPrice(convertFromUsd(safeUsd, inputCurrency), inputCurrency));
  };

  const fromEditableValue = (raw: string): number => {
    const parsed = parseFloat(raw);
    if (!Number.isFinite(parsed) || parsed < 0) return 0;
    if (inputCurrency === 'USD') {
      return Number(Math.min(5000, parsed).toFixed(2));
    }
    return Number(Math.min(5000, convertToUsd(parsed, inputCurrency)).toFixed(2));
  };

  // --- VIP Draft Updaters ---
  const markVipDirty = (planId: string) => {
    setDirtyVipIds((prev) => new Set(prev).add(planId));
  };

  const updateVipField = <K extends keyof VipPlan>(
    planId: string,
    key: K,
    value: VipPlan[K]
  ) => {
    setVipPlans((prev) => prev.map((p) => (p.id === planId ? { ...p, [key]: value } : p)));
    markVipDirty(planId);
  };

  const updateVipDuration = (
    planId: string,
    idx: number,
    patch: Partial<VipPlan['durations'][number]>
  ) => {
    setVipPlans((prev) =>
      prev.map((p) => {
        if (p.id !== planId) return p;
        const nextDurations = p.durations.map((d, i) => (i === idx ? { ...d, ...patch } : d));
        return { ...p, durations: nextDurations };
      })
    );
    markVipDirty(planId);
  };

  const handleSaveVipPlan = async (plan: VipPlan) => {
    setSavingId(plan.id);
    setError('');
    try {
      await adminSaveVipPlan(adminUser, plan);
      setDirtyVipIds((prev) => {
        const next = new Set(prev);
        next.delete(plan.id);
        return next;
      });
      showToast(`Bei za "${plan.name}" zimehifadhiwa kikamilifu ✓`);
      onPricesChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : `Imeshindwa kuhifadhi ${plan.name}.`);
    } finally {
      setSavingId(null);
    }
  };

  const handleResetVipPlan = (planId: string) => {
    const def = createDefaultVipPlans().find((p) => p.id === planId);
    if (!def) return;
    setVipPlans((prev) => prev.map((p) => (p.id === planId ? { ...def, createdAt: p.createdAt } : p)));
    markVipDirty(planId);
    showToast(`Bei za awali za ${def.name} zimerudishwa (Bonyeza Save kuhifadhi).`);
  };

  // --- Seller Draft Updaters ---
  const markSellerDirty = (planId: string) => {
    setDirtySellerIds((prev) => new Set(prev).add(planId));
  };

  const updateSellerField = <K extends keyof SellerPlan>(
    planId: string,
    key: K,
    value: SellerPlan[K]
  ) => {
    setSellerPlans((prev) => prev.map((p) => (p.id === planId ? { ...p, [key]: value } : p)));
    markSellerDirty(planId);
  };

  const handleSaveSellerPlan = async (plan: SellerPlan) => {
    setSavingId(plan.id);
    setError('');
    try {
      const featureLines = (featuresDraft[plan.id] || '')
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean);
      const updatedPlan: SellerPlan = {
        ...plan,
        features: featureLines.length > 0 ? featureLines : plan.features,
      };
      await adminSaveSellerPlan(adminUser, updatedPlan);
      setDirtySellerIds((prev) => {
        const next = new Set(prev);
        next.delete(plan.id);
        return next;
      });
      showToast(`Bei ya "${plan.name}" imehifadhiwa kikamilifu ✓`);
      onPricesChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : `Imeshindwa kuhifadhi ${plan.name}.`);
    } finally {
      setSavingId(null);
    }
  };

  const handleResetSellerPlan = (planId: string) => {
    const def = SELLER_PLANS.find((p) => p.id === planId);
    if (!def) return;
    setSellerPlans((prev) =>
      prev.map((p) => (p.id === planId ? { ...def, active: true, createdAt: p.createdAt } : p))
    );
    setFeaturesDraft((prev) => ({ ...prev, [planId]: def.features.join('\n') }));
    markSellerDirty(planId);
    showToast(`Bei ya awali ya ${def.name} imerudishwa (Bonyeza Save kuhifadhi).`);
  };

  // --- Commission Rates Save ---
  const handleSaveCommissions = async () => {
    setSavingId('commissions');
    setError('');
    try {
      await adminSaveVipSettings(adminUser, vipSettings);
      setDirtyCommissions(false);
      showToast('Asilimia za kamisheni zimehifadhiwa ✓');
      onPricesChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Imeshindwa kuhifadhi kamisheni.');
    } finally {
      setSavingId(null);
    }
  };

  // --- Save All Dirty ---
  const totalDirtyCount = dirtyVipIds.size + dirtySellerIds.size + (dirtyCommissions ? 1 : 0);

  const handleSaveAll = async () => {
    if (totalDirtyCount === 0) return;
    setSavingAll(true);
    setError('');
    try {
      for (const plan of vipPlans) {
        if (dirtyVipIds.has(plan.id)) {
          await adminSaveVipPlan(adminUser, plan);
        }
      }
      for (const plan of sellerPlans) {
        if (dirtySellerIds.has(plan.id)) {
          const featureLines = (featuresDraft[plan.id] || '')
            .split('\n')
            .map((line) => line.trim())
            .filter(Boolean);
          await adminSaveSellerPlan(adminUser, {
            ...plan,
            features: featureLines.length > 0 ? featureLines : plan.features,
          });
        }
      }
      if (dirtyCommissions) {
        await adminSaveVipSettings(adminUser, vipSettings);
      }
      setDirtyVipIds(new Set());
      setDirtySellerIds(new Set());
      setDirtyCommissions(false);
      showToast('Mabadiliko yote ya bei yamehifadhiwa na yako LIVE ✓');
      onPricesChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Baadhi ya bei zimeshindwa kuhifadhiwa.');
    } finally {
      setSavingAll(false);
    }
  };

  const totalVipCycles = useMemo(
    () => vipPlans.reduce((sum, p) => sum + (p.durations?.length || 0), 0),
    [vipPlans]
  );

  const tierAccent = (tier: VipPlan['tier']) => {
    if (tier === 'platinum') {
      return {
        border: 'border-sky-400/35',
        headerBg: 'bg-sky-500/10',
        badge: 'text-sky-300',
        icon: 'text-sky-300',
      };
    }
    if (tier === 'gold') {
      return {
        border: 'border-amber-400/40',
        headerBg: 'bg-amber-500/10',
        badge: 'text-amber-300',
        icon: 'text-amber-400',
      };
    }
    return {
      border: 'border-white/15',
      headerBg: 'bg-white/5',
      badge: 'text-[#E5E7EB]',
      icon: 'text-[#D1D5DB]',
    };
  };

  return (
    <div className="space-y-6 pb-12">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-white/10 pb-5">
        <div className="space-y-1.5 min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-amber-300 flex items-center gap-1.5">
            <DollarSign className="w-3.5 h-3.5 shrink-0" />
            <span>Revenue &amp; Subscription Pricing</span>
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">
            Price Center
          </h1>
          <p className="text-xs sm:text-sm text-[#9CA3AF] max-w-2xl">
            Hariri bei zote za subscriptions za <strong className="text-amber-300">VIP Membership</strong> na{' '}
            <strong className="text-emerald-400">Seller License</strong> pamoja na kamisheni za platform. Mabadiliko yanaanza kufanya kazi mara moja kwenye app na checkout.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {currencyCode !== 'USD' && (
            <div className="inline-flex rounded-xl bg-[#13161D] border border-white/10 p-1 text-xs">
              <button
                type="button"
                onClick={() => setInputCurrency('USD')}
                className={`px-3 py-1.5 rounded-lg font-semibold transition-colors ${
                  inputCurrency === 'USD'
                    ? 'bg-emerald-500/20 text-emerald-300'
                    : 'text-[#9CA3AF] hover:text-white'
                }`}
              >
                USD ($)
              </button>
              <button
                type="button"
                onClick={() => setInputCurrency(currencyCode)}
                className={`px-3 py-1.5 rounded-lg font-semibold transition-colors ${
                  inputCurrency === currencyCode
                    ? 'bg-amber-400/20 text-amber-300'
                    : 'text-[#9CA3AF] hover:text-white'
                }`}
              >
                {activeCurrency.code} ({activeCurrency.symbol})
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={loadAll}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold text-[#D1D5DB] transition-colors disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>

          <button
            type="button"
            onClick={handleSaveAll}
            disabled={totalDirtyCount === 0 || savingAll}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 text-[#0D0F13] text-xs font-bold transition-colors"
          >
            {savingAll ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            <span>
              {totalDirtyCount > 0 ? `Save All (${totalDirtyCount})` : 'Saved'}
            </span>
          </button>
        </div>
      </div>

      {/* Notices */}
      {notice && (
        <div className="p-3.5 rounded-xl bg-emerald-500/15 border border-emerald-500/35 text-xs font-semibold text-emerald-300 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}
      {error && (
        <div className="p-3.5 rounded-xl bg-red-500/15 border border-red-500/35 text-xs font-semibold text-red-300 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="p-4 rounded-2xl bg-[#13161D] border border-white/10 space-y-1">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-[#9CA3AF]">
            VIP Tiers
          </p>
          <p className="text-2xl font-bold text-amber-300 font-mono-nums">{vipPlans.length}</p>
          <p className="text-[11px] text-[#9CA3AF]">{totalVipCycles} billing cycles editable</p>
        </div>
        <div className="p-4 rounded-2xl bg-[#13161D] border border-white/10 space-y-1">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-[#9CA3AF]">
            Seller Plans
          </p>
          <p className="text-2xl font-bold text-emerald-400 font-mono-nums">{sellerPlans.length}</p>
          <p className="text-[11px] text-[#9CA3AF]">Monthly, Quarterly &amp; Annual</p>
        </div>
        <div className="p-4 rounded-2xl bg-[#13161D] border border-white/10 space-y-1">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-[#9CA3AF]">
            Standard Fee
          </p>
          <p className="text-2xl font-bold text-white font-mono-nums">
            {vipSettings.standardSellerCommissionRate}%
          </p>
          <p className="text-[11px] text-[#9CA3AF]">
            Seller keeps {100 - vipSettings.standardSellerCommissionRate}%
          </p>
        </div>
        <div className="p-4 rounded-2xl bg-[#13161D] border border-white/10 space-y-1">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-[#9CA3AF]">
            VIP Seller Fee
          </p>
          <p className="text-2xl font-bold text-emerald-300 font-mono-nums">
            {vipSettings.vipSellerCommissionRate}%
          </p>
          <p className="text-[11px] text-[#9CA3AF]">
            Seller keeps {100 - vipSettings.vipSellerCommissionRate}%
          </p>
        </div>
      </div>

      {/* Filter Tabs */}
      <div className="inline-flex flex-wrap gap-1.5 p-1 rounded-2xl bg-[#13161D] border border-white/10 text-xs">
        {[
          { id: 'all' as const, label: 'Zote (All Plans)' },
          { id: 'vip' as const, label: 'VIP Subscriptions' },
          { id: 'seller' as const, label: 'Seller Subscriptions' },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setSection(tab.id)}
            className={`px-4 py-2 rounded-xl font-semibold transition-colors ${
              section === tab.id
                ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/35'
                : 'text-[#9CA3AF] hover:text-white border border-transparent'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="py-20 flex flex-col items-center justify-center gap-3 text-xs text-[#9CA3AF]">
          <Loader2 className="w-6 h-6 animate-spin text-emerald-400" />
          <span>Inapakia mipango yote ya bei…</span>
        </div>
      ) : (
        <div className="space-y-8">
          {/* SELLER SUBSCRIPTIONS SECTION */}
          {(section === 'all' || section === 'seller') && (
            <section className="space-y-4">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-500/35 flex items-center justify-center text-emerald-400">
                    <Store className="w-4 h-4" />
                  </div>
                  <div>
                    <h2 className="text-lg font-bold text-white">Seller Subscriptions</h2>
                    <p className="text-xs text-[#9CA3AF]">
                      Bei za kujiunga na Developer Portal (zinatumika kwenye ukurasa wa Seller na Checkout).
                    </p>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                {sellerPlans.map((plan) => {
                  const isDirty = dirtySellerIds.has(plan.id);
                  const isSaving = savingId === plan.id;
                  const monthlyEq = plan.priceUsd / Math.max(1, plan.billingMonths);

                  return (
                    <div
                      key={plan.id}
                      className={`rounded-2xl bg-[#13161D] border p-5 space-y-4 flex flex-col justify-between transition-colors ${
                        isDirty ? 'border-emerald-400/70' : 'border-white/10'
                      }`}
                    >
                      <div className="space-y-4">
                        {/* Card Top */}
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0 flex-1 space-y-1">
                            <p className="text-[10px] font-mono uppercase tracking-wider text-emerald-400">
                              {plan.id}
                            </p>
                            <input
                              type="text"
                              value={plan.name}
                              onChange={(e) => updateSellerField(plan.id, 'name', e.target.value)}
                              className="w-full bg-transparent border-b border-white/15 focus:border-emerald-400 text-base font-bold text-white pb-1 outline-none"
                            />
                          </div>
                          <button
                            type="button"
                            onClick={() => updateSellerField(plan.id, 'active', plan.active === false)}
                            className={`px-2.5 py-1 rounded-lg text-[10px] font-bold border shrink-0 transition-colors ${
                              plan.active !== false
                                ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                                : 'bg-red-500/15 border-red-500/35 text-red-300'
                            }`}
                          >
                            {plan.active !== false ? 'ACTIVE' : 'PAUSED'}
                          </button>
                        </div>

                        {/* Price Input */}
                        <div className="p-3.5 rounded-xl bg-[#0D0F13] border border-white/10 space-y-2">
                          <div className="flex items-center justify-between text-[11px] text-[#9CA3AF]">
                            <span>Bei ({inputCurrency})</span>
                            <span className="font-mono text-emerald-300">
                              {inputCurrency === 'USD'
                                ? currencyCode !== 'USD'
                                  ? `≈ ${formatMoney(plan.priceUsd, currencyCode)}`
                                  : `≈ $${monthlyEq.toFixed(2)}/mo`
                                : `≈ $${plan.priceUsd.toFixed(2)} USD`}
                            </span>
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-bold text-emerald-400 shrink-0">
                              {CURRENCY_MAP[inputCurrency]?.symbol || '$'}
                            </span>
                            <input
                              type="number"
                              min="0"
                              step={inputCurrency === 'TZS' || inputCurrency === 'UGX' || inputCurrency === 'KES' || inputCurrency === 'NGN' ? '100' : '0.01'}
                              value={toEditableValue(plan.priceUsd)}
                              onChange={(e) =>
                                updateSellerField(plan.id, 'priceUsd', fromEditableValue(e.target.value))
                              }
                              className="w-full bg-transparent text-2xl font-bold text-white font-mono-nums outline-none"
                            />
                          </div>
                          <p className="text-[10px] text-[#9CA3AF] font-mono-nums">
                            Wastani: {formatMoney(monthlyEq, currencyCode)} / mwezi
                          </p>
                        </div>

                        {/* Duration & Badge */}
                        <div className="grid grid-cols-2 gap-3">
                          <label className="space-y-1 text-[11px] text-[#9CA3AF]">
                            <span>Miezi (Months)</span>
                            <input
                              type="number"
                              min="1"
                              max="36"
                              value={plan.billingMonths}
                              onChange={(e) =>
                                updateSellerField(
                                  plan.id,
                                  'billingMonths',
                                  Math.max(1, Math.min(36, Math.round(Number(e.target.value) || 1)))
                                )
                              }
                              className="w-full px-3 py-2 rounded-lg bg-[#0D0F13] border border-white/10 focus:border-emerald-400 text-xs text-white font-mono-nums outline-none"
                            />
                          </label>
                          <label className="space-y-1 text-[11px] text-[#9CA3AF]">
                            <span>Badge Label</span>
                            <input
                              type="text"
                              maxLength={40}
                              value={plan.badge || ''}
                              onChange={(e) => updateSellerField(plan.id, 'badge', e.target.value)}
                              placeholder="e.g. Save 17%"
                              className="w-full px-3 py-2 rounded-lg bg-[#0D0F13] border border-white/10 focus:border-emerald-400 text-xs text-white outline-none"
                            />
                          </label>
                        </div>

                        {/* Description */}
                        <label className="block space-y-1 text-[11px] text-[#9CA3AF]">
                          <span>Maelezo (Description)</span>
                          <textarea
                            rows={2}
                            maxLength={500}
                            value={plan.description}
                            onChange={(e) => updateSellerField(plan.id, 'description', e.target.value)}
                            className="w-full px-3 py-2 rounded-lg bg-[#0D0F13] border border-white/10 focus:border-emerald-400 text-xs text-white outline-none resize-none"
                          />
                        </label>

                        {/* Features */}
                        <label className="block space-y-1 text-[11px] text-[#9CA3AF]">
                          <span>Faida / Features (mstari mmoja kila moja)</span>
                          <textarea
                            rows={4}
                            value={featuresDraft[plan.id] ?? (plan.features || []).join('\n')}
                            onChange={(e) => {
                              setFeaturesDraft((prev) => ({ ...prev, [plan.id]: e.target.value }));
                              markSellerDirty(plan.id);
                            }}
                            className="w-full px-3 py-2 rounded-lg bg-[#0D0F13] border border-white/10 focus:border-emerald-400 text-[11px] text-white outline-none leading-relaxed"
                          />
                        </label>
                      </div>

                      {/* Actions */}
                      <div className="flex items-center justify-between gap-2 pt-3 border-t border-white/10">
                        <button
                          type="button"
                          onClick={() => handleResetSellerPlan(plan.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-2 rounded-lg text-[11px] text-[#9CA3AF] hover:text-white hover:bg-white/5 transition-colors"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>Default</span>
                        </button>
                        <button
                          type="button"
                          disabled={isSaving || !isDirty}
                          onClick={() => handleSaveSellerPlan(plan)}
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 text-[#0D0F13] text-xs font-bold transition-colors"
                        >
                          {isSaving ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Save className="w-3.5 h-3.5" />
                          )}
                          <span>{isDirty ? 'Save Plan' : 'Saved'}</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* VIP SUBSCRIPTIONS SECTION */}
          {(section === 'all' || section === 'vip') && (
            <section className="space-y-4">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-amber-500/15 border border-amber-500/35 flex items-center justify-center text-amber-400">
                  <Crown className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-lg font-bold text-white">VIP Subscriptions</h2>
                  <p className="text-xs text-[#9CA3AF]">
                    Hariri bei za VIP Silver, Gold &amp; Platinum kwa kila muda (Monthly, Quarterly, Biannual, Annual).
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
                {vipPlans.map((plan) => {
                  const accent = tierAccent(plan.tier);
                  const isDirty = dirtyVipIds.has(plan.id);
                  const isSaving = savingId === plan.id;

                  return (
                    <div
                      key={plan.id}
                      className={`rounded-2xl bg-[#13161D] border overflow-hidden flex flex-col justify-between transition-colors ${
                        isDirty ? 'border-amber-400/80' : accent.border
                      }`}
                    >
                      <div className="space-y-4">
                        {/* Header Strip */}
                        <div className={`px-5 py-4 border-b border-white/10 ${accent.headerBg} flex items-center justify-between gap-3`}>
                          <div className="min-w-0 flex-1 space-y-1">
                            <p className={`text-[10px] font-bold uppercase tracking-widest ${accent.badge}`}>
                              TIER · {plan.tier}
                            </p>
                            <input
                              type="text"
                              value={plan.name}
                              onChange={(e) => updateVipField(plan.id, 'name', e.target.value)}
                              className="w-full bg-transparent border-b border-white/15 focus:border-amber-400 text-base font-bold text-white pb-0.5 outline-none"
                            />
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              updateVipField(
                                plan.id,
                                'status',
                                plan.status === 'active' ? 'inactive' : 'active'
                              )
                            }
                            className={`px-2.5 py-1 rounded-lg text-[10px] font-bold border shrink-0 transition-colors ${
                              plan.status === 'active'
                                ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                                : 'bg-red-500/15 border-red-500/35 text-red-300'
                            }`}
                          >
                            {plan.status === 'active' ? 'ACTIVE' : 'INACTIVE'}
                          </button>
                        </div>

                        <div className="px-5 space-y-4">
                          {/* Duration Prices List */}
                          <div className="space-y-2.5">
                            <p className="text-[11px] font-semibold uppercase tracking-wide text-[#9CA3AF]">
                              Billing Cycles &amp; Prices ({inputCurrency})
                            </p>
                            {plan.durations.map((dur, idx) => (
                              <div
                                key={`${plan.id}-${dur.months}`}
                                className={`p-3 rounded-xl border transition-colors ${
                                  dur.enabled
                                    ? 'bg-[#0D0F13] border-white/10'
                                    : 'bg-[#0D0F13]/50 border-white/5 opacity-60'
                                }`}
                              >
                                <div className="flex items-center justify-between gap-2 mb-2">
                                  <div className="flex items-center gap-2 min-w-0">
                                    <span className="text-xs font-bold text-white shrink-0">
                                      {dur.months} {dur.months === 1 ? 'Month' : 'Months'}
                                    </span>
                                    <input
                                      type="text"
                                      value={dur.label || ''}
                                      onChange={(e) =>
                                        updateVipDuration(plan.id, idx, { label: e.target.value })
                                      }
                                      placeholder="Label"
                                      className="bg-transparent text-[10px] text-[#9CA3AF] focus:text-white border-b border-transparent focus:border-white/20 outline-none w-28 truncate"
                                    />
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      updateVipDuration(plan.id, idx, { enabled: !dur.enabled })
                                    }
                                    className={`text-[10px] font-bold px-2 py-0.5 rounded border ${
                                      dur.enabled
                                        ? 'border-emerald-500/35 text-emerald-300 bg-emerald-500/10'
                                        : 'border-white/15 text-[#9CA3AF]'
                                    }`}
                                  >
                                    {dur.enabled ? 'ON' : 'OFF'}
                                  </button>
                                </div>

                                <div className="flex items-center justify-between gap-3">
                                  <div className="flex items-center gap-1.5 flex-1 min-w-0">
                                    <span className="text-xs font-bold text-amber-400 shrink-0">
                                      {CURRENCY_MAP[inputCurrency]?.symbol || '$'}
                                    </span>
                                    <input
                                      type="number"
                                      min="0"
                                      step={
                                        inputCurrency === 'TZS' ||
                                        inputCurrency === 'UGX' ||
                                        inputCurrency === 'KES' ||
                                        inputCurrency === 'NGN'
                                          ? '100'
                                          : '0.01'
                                      }
                                      value={toEditableValue(dur.price)}
                                      onChange={(e) =>
                                        updateVipDuration(plan.id, idx, {
                                          price: fromEditableValue(e.target.value),
                                        })
                                      }
                                      className="w-full px-2 py-1 rounded-lg bg-[#161922] border border-white/10 focus:border-amber-400 text-sm font-bold text-white font-mono-nums outline-none"
                                    />
                                  </div>
                                  <span className="text-[10px] text-[#9CA3AF] font-mono shrink-0">
                                    {inputCurrency === 'USD' && currencyCode !== 'USD'
                                      ? formatMoney(dur.price, currencyCode)
                                      : `$${Number(dur.price).toFixed(2)}`}
                                  </span>
                                </div>
                              </div>
                            ))}
                          </div>

                          {/* Discount Cap Row */}
                          <div className="grid grid-cols-2 gap-3 pt-1">
                            <label className="space-y-1 text-[11px] text-[#9CA3AF]">
                              <span>Punguzo la Apps (%)</span>
                              <input
                                type="number"
                                min="0"
                                max="90"
                                value={plan.productDiscountPct}
                                onChange={(e) =>
                                  updateVipField(
                                    plan.id,
                                    'productDiscountPct',
                                    Math.max(0, Math.min(90, Number(e.target.value) || 0))
                                  )
                                }
                                className="w-full px-3 py-2 rounded-lg bg-[#0D0F13] border border-white/10 focus:border-amber-400 text-xs text-white font-mono-nums outline-none"
                              />
                            </label>
                            <label className="space-y-1 text-[11px] text-[#9CA3AF]">
                              <span>Upeo Punguzo (USD)</span>
                              <input
                                type="number"
                                min="0"
                                max="500"
                                step="1"
                                value={plan.maxDiscountUsd}
                                onChange={(e) =>
                                  updateVipField(
                                    plan.id,
                                    'maxDiscountUsd',
                                    Math.max(0, Math.min(500, Number(e.target.value) || 0))
                                  )
                                }
                                className="w-full px-3 py-2 rounded-lg bg-[#0D0F13] border border-white/10 focus:border-amber-400 text-xs text-white font-mono-nums outline-none"
                              />
                            </label>
                          </div>
                        </div>
                      </div>

                      {/* Actions */}
                      <div className="px-5 py-3.5 mt-4 border-t border-white/10 flex items-center justify-between gap-2 bg-black/20">
                        <button
                          type="button"
                          onClick={() => handleResetVipPlan(plan.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-2 rounded-lg text-[11px] text-[#9CA3AF] hover:text-white hover:bg-white/5 transition-colors"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>Default</span>
                        </button>
                        <button
                          type="button"
                          disabled={isSaving || !isDirty}
                          onClick={() => handleSaveVipPlan(plan)}
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-40 text-[#141004] text-xs font-bold transition-colors"
                        >
                          {isSaving ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Save className="w-3.5 h-3.5" />
                          )}
                          <span>{isDirty ? 'Save Tier' : 'Saved'}</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* PLATFORM COMMISSION RATES */}
          <section className="rounded-2xl bg-[#13161D] border border-white/10 p-5 sm:p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-sky-500/15 border border-sky-500/35 flex items-center justify-center text-sky-400">
                  <Percent className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-white">Seller Commission Rates</h2>
                  <p className="text-xs text-[#9CA3AF]">
                    Asilimia ya makato ya platform kwenye mauzo ya paid apps kwa Standard Seller vs VIP Seller.
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={savingId === 'commissions' || !dirtyCommissions}
                onClick={handleSaveCommissions}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-sky-500 hover:bg-sky-400 disabled:opacity-40 text-[#07131C] text-xs font-bold transition-colors shrink-0"
              >
                {savingId === 'commissions' ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Save className="w-3.5 h-3.5" />
                )}
                <span>{dirtyCommissions ? 'Save Commissions' : 'Saved'}</span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="p-4 rounded-xl bg-[#0D0F13] border border-white/10 space-y-2 block">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-white">Standard Seller Fee (%)</span>
                  <span className="text-emerald-400 font-mono">
                    Seller gets {100 - vipSettings.standardSellerCommissionRate}%
                  </span>
                </div>
                <input
                  type="number"
                  min="0"
                  max="50"
                  value={vipSettings.standardSellerCommissionRate}
                  onChange={(e) => {
                    const next = Math.max(0, Math.min(50, Math.round(Number(e.target.value) || 0)));
                    setVipSettings((prev) => ({ ...prev, standardSellerCommissionRate: next }));
                    setDirtyCommissions(true);
                  }}
                  className="w-full px-3 py-2 rounded-lg bg-[#161922] border border-white/10 focus:border-sky-400 text-lg font-bold text-white font-mono-nums outline-none"
                />
              </label>

              <label className="p-4 rounded-xl bg-[#0D0F13] border border-white/10 space-y-2 block">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-white">VIP Seller Fee (%)</span>
                  <span className="text-amber-300 font-mono">
                    Seller gets {100 - vipSettings.vipSellerCommissionRate}%
                  </span>
                </div>
                <input
                  type="number"
                  min="0"
                  max="50"
                  value={vipSettings.vipSellerCommissionRate}
                  onChange={(e) => {
                    const next = Math.max(0, Math.min(50, Math.round(Number(e.target.value) || 0)));
                    setVipSettings((prev) => ({ ...prev, vipSellerCommissionRate: next }));
                    setDirtyCommissions(true);
                  }}
                  className="w-full px-3 py-2 rounded-lg bg-[#161922] border border-white/10 focus:border-amber-400 text-lg font-bold text-white font-mono-nums outline-none"
                />
              </label>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
