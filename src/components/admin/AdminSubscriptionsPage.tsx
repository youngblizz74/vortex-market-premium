import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Crown,
  Loader2,
  Power,
  RefreshCw,
  Search,
  ShieldAlert,
  Store,
  UserCheck,
  Clock,
  CalendarPlus,
  Ban,
  RotateCcw,
} from 'lucide-react';
import {
  adminFetchAllSellerSubscriptions,
  adminSaveSellerPlan,
  adminUpdateSellerSubscription,
  fetchSellerPlans,
} from '../../lib/sellerService';
import {
  adminFetchAllVipData,
  adminManageMembership,
  adminSaveVipPlan,
} from '../../lib/vipService';
import { evaluateMembershipState, TIER_LABEL } from '../../lib/vipEngine';
import { formatMoney, type CurrencyCode, type PlatformSettings } from '../../lib/platformSettings';
import type {
  SellerPlan,
  SellerSubscription,
  UserPrivate,
  VipEligibilitySettings,
  VipMembership,
  VipPlan,
} from '../../types/marketplace';

interface AdminSubscriptionsPageProps {
  adminUser: UserPrivate | null;
  currencyCode: CurrencyCode;
  platformSettings: PlatformSettings;
  onUpdateMasterToggle: (
    key: 'enableSellerSubscriptions' | 'enableVipSubscriptions',
    next: boolean
  ) => Promise<void>;
  onRefreshAll: () => void;
  onBack: () => void;
}

type SectionView = 'all' | 'sellers' | 'vip';
type StatusFilter = 'all' | 'active' | 'expiring' | 'expired' | 'suspended';

export function AdminSubscriptionsPage({
  adminUser,
  currencyCode,
  platformSettings,
  onUpdateMasterToggle,
  onRefreshAll,
  onBack,
}: AdminSubscriptionsPageProps) {
  const [loading, setLoading] = useState(true);
  const [section, setSection] = useState<SectionView>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');

  const [sellerPlans, setSellerPlans] = useState<SellerPlan[]>([]);
  const [sellerSubs, setSellerSubs] = useState<SellerSubscription[]>([]);
  const [vipPlans, setVipPlans] = useState<VipPlan[]>([]);
  const [vipMemberships, setVipMemberships] = useState<VipMembership[]>([]);
  const [vipSettings, setVipSettings] = useState<VipEligibilitySettings | null>(null);

  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [sPlans, sSubs, vData] = await Promise.all([
        fetchSellerPlans(),
        adminFetchAllSellerSubscriptions(),
        adminFetchAllVipData(),
      ]);
      setSellerPlans(sPlans);
      setSellerSubs(sSubs);
      setVipPlans(vData.plans);
      setVipMemberships(vData.memberships);
      setVipSettings(vData.settings);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load subscription records.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const showTempNotice = (msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice(''), 4000);
  };

  // Exclude users who have a VIP Seller membership from Standard Seller Subscriptions list
  const vipSellerUids = useMemo(() => {
    const uids = new Set<string>();
    for (const m of vipMemberships) {
      if (m.accountType === 'seller') {
        const state = evaluateMembershipState(m, vipSettings);
        if (state.isActiveVip || m.status === 'active' || m.status === 'expiring_soon') {
          uids.add(m.uid);
        }
      }
    }
    return uids;
  }, [vipMemberships, vipSettings]);

  const nonVipSellerSubs = useMemo(
    () => sellerSubs.filter((s) => !vipSellerUids.has(s.uid)),
    [sellerSubs, vipSellerUids]
  );

  const matchesQuery = useCallback(
    (name?: string, email?: string, planName?: string) => {
      const q = searchQuery.trim().toLowerCase();
      if (!q) return true;
      return (
        (name || '').toLowerCase().includes(q) ||
        (email || '').toLowerCase().includes(q) ||
        (planName || '').toLowerCase().includes(q)
      );
    },
    [searchQuery]
  );

  const filteredSellerSubs = useMemo(() => {
    const nowMs = Date.now();
    return nonVipSellerSubs
      .filter((s) => matchesQuery(s.displayName, s.email, s.planName))
      .filter((s) => {
        if (statusFilter === 'all') return true;
        const isExpired = s.status === 'expired' || s.expiresAtMs <= nowMs;
        const isSuspended = s.status === 'suspended';
        const isExpiringSoon = !isExpired && !isSuspended && s.expiresAtMs - nowMs <= 7 * 86400_000;
        if (statusFilter === 'suspended') return isSuspended;
        if (statusFilter === 'expired') return isExpired && !isSuspended;
        if (statusFilter === 'expiring') return isExpiringSoon;
        if (statusFilter === 'active') return !isExpired && !isSuspended;
        return true;
      })
      .sort((a, b) => (b.expiresAtMs || 0) - (a.expiresAtMs || 0));
  }, [matchesQuery, nonVipSellerSubs, statusFilter]);

  const filteredVipMemberships = useMemo(() => {
    return vipMemberships
      .filter((m) => matchesQuery(m.displayName, m.email, m.planName))
      .filter((m) => {
        if (statusFilter === 'all') return true;
        const evalState = evaluateMembershipState(m, vipSettings);
        if (statusFilter === 'active') return evalState.isActiveVip;
        if (statusFilter === 'expiring') return evalState.isExpiringSoon && evalState.isActiveVip;
        if (statusFilter === 'expired') return evalState.effectiveStatus === 'expired';
        if (statusFilter === 'suspended') return evalState.effectiveStatus === 'suspended';
        return true;
      })
      .sort((a, b) => (b.expiresAtMs || 0) - (a.expiresAtMs || 0));
  }, [matchesQuery, statusFilter, vipMemberships, vipSettings]);

  const sellerMasterActive = platformSettings.enableSellerSubscriptions !== false;
  const vipMasterActive = platformSettings.enableVipSubscriptions !== false;

  const handleToggleMaster = async (
    key: 'enableSellerSubscriptions' | 'enableVipSubscriptions',
    next: boolean
  ) => {
    setBusyId(`master-${key}`);
    setError('');
    try {
      await onUpdateMasterToggle(key, next);
      const label = key === 'enableSellerSubscriptions' ? 'Seller Subscriptions' : 'VIP Subscriptions';
      showTempNotice(
        `${label} ${next ? 'activated' : 'deactivated'}. Users now see ${
          next ? 'active subscription plans' : '"Plan is deactivated"'
        }.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update subscription status.');
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleSellerPlan = async (plan: SellerPlan) => {
    if (!adminUser) return;
    const nextActive = !(plan.active !== false);
    setBusyId(`seller-plan-${plan.id}`);
    setError('');
    try {
      const updated = { ...plan, active: nextActive };
      await adminSaveSellerPlan(adminUser, updated);
      setSellerPlans((prev) => prev.map((p) => (p.id === plan.id ? updated : p)));
      showTempNotice(`${plan.name} is now ${nextActive ? 'Activated' : 'Deactivated'}.`);
      onRefreshAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update seller plan.');
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleVipPlan = async (plan: VipPlan) => {
    if (!adminUser) return;
    const nextStatus: 'active' | 'inactive' = plan.status === 'active' ? 'inactive' : 'active';
    setBusyId(`vip-plan-${plan.id}`);
    setError('');
    try {
      const updated: VipPlan = { ...plan, status: nextStatus };
      await adminSaveVipPlan(adminUser, updated);
      setVipPlans((prev) => prev.map((p) => (p.id === plan.id ? updated : p)));
      showTempNotice(`${plan.name} is now ${nextStatus === 'active' ? 'Activated' : 'Deactivated'}.`);
      onRefreshAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update VIP plan.');
    } finally {
      setBusyId(null);
    }
  };

  const handleSellerSubAction = async (
    sub: SellerSubscription,
    action: 'suspend' | 'restore' | 'extend_30d'
  ) => {
    if (!adminUser) return;
    setBusyId(`seller-sub-${sub.uid}-${action}`);
    setError('');
    try {
      await adminUpdateSellerSubscription({ admin: adminUser, sub, action });
      await loadData();
      onRefreshAll();
      showTempNotice(`Updated ${sub.displayName || sub.email} (${action.replace('_', ' ')}).`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update seller subscription.');
    } finally {
      setBusyId(null);
    }
  };

  const handleVipMemberAction = async (
    membership: VipMembership,
    action: 'suspend' | 'restore' | 'extend_30d'
  ) => {
    if (!adminUser) return;
    setBusyId(`vip-mem-${membership.uid}-${action}`);
    setError('');
    try {
      await adminManageMembership({
        admin: adminUser,
        targetMembership: membership,
        action,
      });
      await loadData();
      onRefreshAll();
      showTempNotice(`Updated VIP member ${membership.displayName || membership.email}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update VIP membership.');
    } finally {
      setBusyId(null);
    }
  };

  const activeNonVipSellersCount = useMemo(
    () =>
      nonVipSellerSubs.filter(
        (s) => s.status !== 'suspended' && s.status !== 'expired' && s.expiresAtMs > Date.now()
      ).length,
    [nonVipSellerSubs]
  );

  const activeVipCount = useMemo(
    () =>
      vipMemberships.filter((m) => evaluateMembershipState(m, vipSettings).isActiveVip).length,
    [vipMemberships, vipSettings]
  );

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="p-5 sm:p-6 rounded-2xl bg-[#13161D] border border-white/10 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/5 border border-white/10 text-xs font-semibold text-[#D1D5DB] hover:text-white hover:bg-white/10 transition-colors whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>Back</span>
          </button>
          <div className="min-w-0">
            <h1 className="text-lg sm:text-xl font-bold text-white flex items-center gap-2 truncate">
              <Crown className="w-5 h-5 text-amber-400 shrink-0" />
              Subscriptions Control
            </h1>
            <p className="text-xs text-[#9CA3AF] truncate">
              Activate or deactivate plans and manage Standard Seller &amp; VIP subscribers
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => void loadData()}
          disabled={loading}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold text-white transition-colors whitespace-nowrap shrink-0 disabled:opacity-60"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      {/* Feedback Alerts */}
      {notice && (
        <div className="p-3.5 rounded-xl bg-emerald-500/15 border border-emerald-500/35 text-xs text-emerald-300 font-medium flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}
      {error && (
        <div className="p-3.5 rounded-xl bg-red-500/15 border border-red-500/35 text-xs text-red-300 font-medium flex items-center gap-2">
          <ShieldAlert className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Top KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="p-4 rounded-xl bg-[#13161D] border border-white/10">
          <p className="text-[11px] text-[#9CA3AF] font-medium">Seller Subscriptions (Non-VIP)</p>
          <div className="flex items-baseline justify-between gap-2 mt-1.5">
            <span className="text-2xl font-bold text-white font-mono tabular-nums">
              {nonVipSellerSubs.length}
            </span>
            <span className="text-[11px] text-emerald-400 font-mono tabular-nums">
              {activeNonVipSellersCount} active
            </span>
          </div>
        </div>

        <div className="p-4 rounded-xl bg-[#13161D] border border-white/10">
          <p className="text-[11px] text-[#9CA3AF] font-medium">VIP Subscriptions</p>
          <div className="flex items-baseline justify-between gap-2 mt-1.5">
            <span className="text-2xl font-bold text-white font-mono tabular-nums">
              {vipMemberships.length}
            </span>
            <span className="text-[11px] text-amber-300 font-mono tabular-nums">
              {activeVipCount} active
            </span>
          </div>
        </div>

        <div className="p-4 rounded-xl bg-[#13161D] border border-white/10">
          <p className="text-[11px] text-[#9CA3AF] font-medium">Seller Plans Status</p>
          <p
            className={`text-sm font-bold mt-2 ${
              sellerMasterActive ? 'text-emerald-400' : 'text-red-400'
            }`}
          >
            {sellerMasterActive ? 'Active · Open to Users' : 'Deactivated'}
          </p>
        </div>

        <div className="p-4 rounded-xl bg-[#13161D] border border-white/10">
          <p className="text-[11px] text-[#9CA3AF] font-medium">VIP Plans Status</p>
          <p
            className={`text-sm font-bold mt-2 ${
              vipMasterActive ? 'text-emerald-400' : 'text-red-400'
            }`}
          >
            {vipMasterActive ? 'Active · Open to Users' : 'Deactivated'}
          </p>
        </div>
      </div>

      {/* Section Switcher & Search / Filter Toolbar */}
      <div className="p-4 rounded-2xl bg-[#13161D] border border-white/10 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { id: 'all', label: 'All Subscriptions' },
            { id: 'sellers', label: 'Seller Subscriptions (Non-VIP)' },
            { id: 'vip', label: 'VIP Subscriptions' },
          ].map((tab) => {
            const active = section === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSection(tab.id as SectionView)}
                className={`px-3.5 py-2 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-emerald-500 text-[#0D0F13]'
                    : 'bg-white/5 text-[#9CA3AF] hover:text-white border border-white/10'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative flex-1 sm:w-56 min-w-[180px]">
            <Search className="w-3.5 h-3.5 text-[#9CA3AF] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search user or plan..."
              className="w-full pl-8 pr-3 py-2 rounded-xl bg-[#0D0F13] border border-white/10 focus:border-emerald-500 text-xs text-white placeholder:text-[#6B7280] outline-none"
            />
          </div>

          <div className="flex items-center gap-1 bg-[#0D0F13] p-1 rounded-xl border border-white/10">
            {(['all', 'active', 'expiring', 'expired', 'suspended'] as StatusFilter[]).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-medium capitalize transition-colors whitespace-nowrap ${
                  statusFilter === st
                    ? 'bg-white/10 text-white'
                    : 'text-[#9CA3AF] hover:text-white'
                }`}
              >
                {st}
              </button>
            ))}
          </div>
        </div>
      </div>

      {loading ? (
        <div className="py-16 flex items-center justify-center gap-2 text-xs text-[#9CA3AF]">
          <Loader2 className="w-4 h-4 animate-spin text-emerald-400" />
          <span>Loading subscriptions...</span>
        </div>
      ) : (
        <div className="space-y-8">
          {/* SECTION 1: STANDARD SELLER SUBSCRIPTIONS (NON-VIP) */}
          {(section === 'all' || section === 'sellers') && (
            <section className="p-5 sm:p-6 rounded-2xl bg-[#13161D] border border-white/10 space-y-5">
              {/* Header + Master Toggle */}
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-white/[0.08]">
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400 shrink-0">
                    <Store className="w-5 h-5" />
                  </div>
                  <div>
                    <h2 className="text-base font-bold text-white">
                      Seller Subscriptions (Standard Sellers · Non-VIP)
                    </h2>
                    <p className="text-xs text-[#9CA3AF] mt-0.5">
                      Control seller licensing plans and view standard sellers only (VIP Sellers are separated below).
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={busyId === 'master-enableSellerSubscriptions'}
                  onClick={() =>
                    void handleToggleMaster('enableSellerSubscriptions', !sellerMasterActive)
                  }
                  className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold border transition-colors whitespace-nowrap shrink-0 disabled:opacity-60 ${
                    sellerMasterActive
                      ? 'bg-red-500/15 hover:bg-red-500/25 border-red-500/40 text-red-300'
                      : 'bg-emerald-500 hover:bg-emerald-400 border-emerald-400 text-[#0D0F13]'
                  }`}
                >
                  {busyId === 'master-enableSellerSubscriptions' ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Power className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {sellerMasterActive ? 'Deactivate All Seller Plans' : 'Activate Seller Plans'}
                  </span>
                </button>
              </div>

              {!sellerMasterActive && (
                <div className="p-3.5 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-200 flex items-center gap-2">
                  <Ban className="w-4 h-4 text-red-400 shrink-0" />
                  <span>
                    Seller Subscriptions are currently <strong>Deactivated</strong>. Users opening Seller Plans see <strong>"Plan is deactivated"</strong> and cannot subscribe or renew.
                  </span>
                </div>
              )}

              {/* Seller Plans Activation Grid */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {sellerPlans.map((plan) => {
                  const isPlanActive = plan.active !== false;
                  const effectiveActive = sellerMasterActive && isPlanActive;
                  const toggleBusy = busyId === `seller-plan-${plan.id}`;
                  return (
                    <div
                      key={plan.id}
                      className={`p-4 rounded-xl border space-y-3 flex flex-col justify-between ${
                        effectiveActive
                          ? 'bg-[#171B24] border-white/10'
                          : 'bg-[#141418] border-red-500/25'
                      }`}
                    >
                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-bold text-white truncate">{plan.name}</span>
                          <span
                            className={`text-[11px] font-semibold px-2 py-0.5 rounded-md border ${
                              effectiveActive
                                ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300'
                                : 'bg-red-500/15 border-red-500/30 text-red-300'
                            }`}
                          >
                            {!sellerMasterActive
                              ? 'Master Off'
                              : isPlanActive
                                ? 'Active'
                                : 'Deactivated'}
                          </span>
                        </div>
                        <div className="flex items-baseline gap-1.5 font-mono tabular-nums">
                          <span className="text-lg font-bold text-emerald-400">
                            {formatMoney(plan.priceUsd, currencyCode)}
                          </span>
                          <span className="text-[11px] text-[#9CA3AF]">
                            / {plan.billingMonths} {plan.billingMonths === 1 ? 'month' : 'months'}
                          </span>
                        </div>
                        <p className="text-[11px] text-[#9CA3AF] line-clamp-2">{plan.description}</p>
                      </div>

                      <button
                        type="button"
                        disabled={toggleBusy}
                        onClick={() => void handleToggleSellerPlan(plan)}
                        className={`w-full py-2 px-3 rounded-lg text-xs font-semibold border inline-flex items-center justify-center gap-1.5 transition-colors disabled:opacity-60 ${
                          isPlanActive
                            ? 'bg-red-500/10 hover:bg-red-500/20 border-red-500/30 text-red-300'
                            : 'bg-emerald-500/15 hover:bg-emerald-500/25 border-emerald-500/35 text-emerald-300'
                        }`}
                      >
                        {toggleBusy ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Power className="w-3.5 h-3.5" />
                        )}
                        <span>{isPlanActive ? 'Deactivate Plan' : 'Activate Plan'}</span>
                      </button>
                    </div>
                  );
                })}
              </div>

              {/* Subscribed Standard Sellers List */}
              <div className="space-y-3 pt-2">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-[#9CA3AF]">
                    Subscribed Non-VIP Sellers ({filteredSellerSubs.length})
                  </h3>
                  {vipSellerUids.size > 0 && (
                    <span className="text-[11px] text-[#9CA3AF]">
                      {vipSellerUids.size} VIP Seller(s) shown in VIP section below
                    </span>
                  )}
                </div>

                {filteredSellerSubs.length === 0 ? (
                  <div className="p-8 rounded-xl bg-[#0D0F13] border border-white/[0.06] text-center text-xs text-[#9CA3AF]">
                    No non-VIP seller subscriptions match your current filter.
                  </div>
                ) : (
                  <div className="overflow-x-auto rounded-xl border border-white/[0.08]">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-[#0D0F13] text-[#9CA3AF] border-b border-white/[0.08]">
                        <tr>
                          <th className="py-3 px-4 font-semibold">Seller</th>
                          <th className="py-3 px-4 font-semibold">Plan</th>
                          <th className="py-3 px-4 font-semibold">Amount</th>
                          <th className="py-3 px-4 font-semibold">Status</th>
                          <th className="py-3 px-4 font-semibold">Expires</th>
                          <th className="py-3 px-4 font-semibold text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/[0.06] bg-[#161922]">
                        {filteredSellerSubs.map((sub) => {
                          const nowMs = Date.now();
                          const expired = sub.status === 'expired' || sub.expiresAtMs <= nowMs;
                          const effectiveStatus =
                            sub.status === 'suspended'
                              ? 'suspended'
                              : expired
                                ? 'expired'
                                : sub.status;
                          return (
                            <tr key={sub.uid} className="hover:bg-white/[0.02]">
                              <td className="py-3 px-4">
                                <p className="font-semibold text-white">{sub.displayName || 'Seller'}</p>
                                <p className="text-[11px] text-[#9CA3AF]">{sub.email}</p>
                              </td>
                              <td className="py-3 px-4 text-[#D1D5DB] whitespace-nowrap">
                                {sub.planName}
                              </td>
                              <td className="py-3 px-4 font-mono tabular-nums text-white whitespace-nowrap">
                                {formatMoney(sub.pricePaid || 0, currencyCode)}
                              </td>
                              <td className="py-3 px-4 whitespace-nowrap">
                                <span
                                  className={`px-2 py-0.5 rounded-md text-[11px] font-semibold capitalize ${
                                    effectiveStatus === 'active'
                                      ? 'bg-emerald-500/15 text-emerald-300'
                                      : effectiveStatus === 'suspended'
                                        ? 'bg-red-500/15 text-red-300'
                                        : 'bg-amber-500/15 text-amber-300'
                                  }`}
                                >
                                  {effectiveStatus}
                                </span>
                              </td>
                              <td className="py-3 px-4 font-mono tabular-nums text-[#9CA3AF] whitespace-nowrap">
                                {new Date(sub.expiresAtMs).toLocaleDateString()}
                              </td>
                              <td className="py-3 px-4 text-right whitespace-nowrap">
                                <div className="inline-flex items-center gap-1.5">
                                  {effectiveStatus === 'suspended' || expired ? (
                                    <button
                                      type="button"
                                      disabled={busyId === `seller-sub-${sub.uid}-restore`}
                                      onClick={() => void handleSellerSubAction(sub, 'restore')}
                                      className="px-2.5 py-1 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 text-[11px] font-semibold inline-flex items-center gap-1"
                                    >
                                      <RotateCcw className="w-3 h-3" />
                                      Restore
                                    </button>
                                  ) : (
                                    <button
                                      type="button"
                                      disabled={busyId === `seller-sub-${sub.uid}-suspend`}
                                      onClick={() => void handleSellerSubAction(sub, 'suspend')}
                                      className="px-2.5 py-1 rounded-lg bg-red-500/15 hover:bg-red-500/25 text-red-300 text-[11px] font-semibold inline-flex items-center gap-1"
                                    >
                                      <Ban className="w-3 h-3" />
                                      Suspend
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    disabled={busyId === `seller-sub-${sub.uid}-extend_30d`}
                                    onClick={() => void handleSellerSubAction(sub, 'extend_30d')}
                                    className="px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-[#D1D5DB] text-[11px] font-semibold inline-flex items-center gap-1"
                                  >
                                    <CalendarPlus className="w-3 h-3" />
                                    +30d
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </section>
          )}

          {/* SECTION 2: VIP SUBSCRIPTIONS */}
          {(section === 'all' || section === 'vip') && (
            <section className="p-5 sm:p-6 rounded-2xl bg-[#13161D] border border-white/10 space-y-5">
              {/* Header + Master Toggle */}
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-white/[0.08]">
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-400 shrink-0">
                    <Crown className="w-5 h-5" />
                  </div>
                  <div>
                    <h2 className="text-base font-bold text-white">VIP Subscriptions</h2>
                    <p className="text-xs text-[#9CA3AF] mt-0.5">
                      Activate or deactivate VIP plans globally or individually and manage subscribed VIP buyers &amp; sellers.
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={busyId === 'master-enableVipSubscriptions'}
                  onClick={() =>
                    void handleToggleMaster('enableVipSubscriptions', !vipMasterActive)
                  }
                  className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold border transition-colors whitespace-nowrap shrink-0 disabled:opacity-60 ${
                    vipMasterActive
                      ? 'bg-red-500/15 hover:bg-red-500/25 border-red-500/40 text-red-300'
                      : 'bg-amber-400 hover:bg-amber-300 border-amber-300 text-[#0D0F13]'
                  }`}
                >
                  {busyId === 'master-enableVipSubscriptions' ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Power className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {vipMasterActive ? 'Deactivate All VIP Plans' : 'Activate VIP Plans'}
                  </span>
                </button>
              </div>

              {!vipMasterActive && (
                <div className="p-3.5 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-200 flex items-center gap-2">
                  <Ban className="w-4 h-4 text-red-400 shrink-0" />
                  <span>
                    VIP Subscriptions are currently <strong>Deactivated</strong>. Users visiting VIP Market see <strong>"Plan is deactivated"</strong> and cannot activate or upgrade plans.
                  </span>
                </div>
              )}

              {/* VIP Plans Activation Grid */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {vipPlans.map((plan) => {
                  const isPlanActive = plan.status === 'active';
                  const effectiveActive = vipMasterActive && isPlanActive;
                  const monthly =
                    plan.durations.find((d) => d.months === 1 && d.enabled) ||
                    plan.durations.find((d) => d.enabled);
                  const toggleBusy = busyId === `vip-plan-${plan.id}`;

                  return (
                    <div
                      key={plan.id}
                      className={`p-4 rounded-xl border space-y-3 flex flex-col justify-between ${
                        effectiveActive
                          ? 'bg-[#171B24] border-amber-400/20'
                          : 'bg-[#141418] border-red-500/25'
                      }`}
                    >
                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-bold text-white truncate">{plan.name}</span>
                          <span
                            className={`text-[11px] font-semibold px-2 py-0.5 rounded-md border ${
                              effectiveActive
                                ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300'
                                : 'bg-red-500/15 border-red-500/30 text-red-300'
                            }`}
                          >
                            {!vipMasterActive
                              ? 'Master Off'
                              : isPlanActive
                                ? 'Active'
                                : 'Deactivated'}
                          </span>
                        </div>
                        <div className="flex items-baseline justify-between gap-2">
                          <span className="text-lg font-bold text-amber-300 font-mono tabular-nums">
                            {formatMoney(monthly ? monthly.price : 0, currencyCode)}
                            <span className="text-[11px] text-[#9CA3AF] font-normal"> / mo</span>
                          </span>
                          <span className="text-[11px] font-mono text-emerald-300">
                            -{plan.productDiscountPct}% Off
                          </span>
                        </div>
                        <p className="text-[11px] text-[#9CA3AF] line-clamp-2">{plan.description}</p>
                      </div>

                      <button
                        type="button"
                        disabled={toggleBusy}
                        onClick={() => void handleToggleVipPlan(plan)}
                        className={`w-full py-2 px-3 rounded-lg text-xs font-semibold border inline-flex items-center justify-center gap-1.5 transition-colors disabled:opacity-60 ${
                          isPlanActive
                            ? 'bg-red-500/10 hover:bg-red-500/20 border-red-500/30 text-red-300'
                            : 'bg-emerald-500/15 hover:bg-emerald-500/25 border-emerald-500/35 text-emerald-300'
                        }`}
                      >
                        {toggleBusy ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Power className="w-3.5 h-3.5" />
                        )}
                        <span>{isPlanActive ? 'Deactivate Plan' : 'Activate Plan'}</span>
                      </button>
                    </div>
                  );
                })}
              </div>

              {/* Subscribed VIP Members Table */}
              <div className="space-y-3 pt-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#9CA3AF]">
                  Subscribed VIP Members ({filteredVipMemberships.length})
                </h3>

                {filteredVipMemberships.length === 0 ? (
                  <div className="p-8 rounded-xl bg-[#0D0F13] border border-white/[0.06] text-center text-xs text-[#9CA3AF]">
                    No VIP subscribers match your current filter.
                  </div>
                ) : (
                  <div className="overflow-x-auto rounded-xl border border-white/[0.08]">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-[#0D0F13] text-[#9CA3AF] border-b border-white/[0.08]">
                        <tr>
                          <th className="py-3 px-4 font-semibold">Member</th>
                          <th className="py-3 px-4 font-semibold">Type</th>
                          <th className="py-3 px-4 font-semibold">Tier / Plan</th>
                          <th className="py-3 px-4 font-semibold">Amount</th>
                          <th className="py-3 px-4 font-semibold">Status</th>
                          <th className="py-3 px-4 font-semibold">Expires</th>
                          <th className="py-3 px-4 font-semibold text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/[0.06] bg-[#161922]">
                        {filteredVipMemberships.map((m) => {
                          const evalState = evaluateMembershipState(m, vipSettings);
                          return (
                            <tr key={m.uid} className="hover:bg-white/[0.02]">
                              <td className="py-3 px-4">
                                <p className="font-semibold text-white">{m.displayName || 'VIP Member'}</p>
                                <p className="text-[11px] text-[#9CA3AF]">{m.email}</p>
                              </td>
                              <td className="py-3 px-4 whitespace-nowrap">
                                <span
                                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold ${
                                    m.accountType === 'seller'
                                      ? 'bg-amber-500/15 text-amber-300'
                                      : 'bg-white/5 text-[#D1D5DB]'
                                  }`}
                                >
                                  <UserCheck className="w-3 h-3" />
                                  {m.accountType === 'seller' ? 'VIP Seller' : 'Buyer'}
                                </span>
                              </td>
                              <td className="py-3 px-4 text-[#F3F4F6] whitespace-nowrap">
                                {TIER_LABEL[m.tier]} · {m.planName}
                              </td>
                              <td className="py-3 px-4 font-mono tabular-nums text-white whitespace-nowrap">
                                {formatMoney(m.pricePaid || 0, currencyCode)}
                              </td>
                              <td className="py-3 px-4 whitespace-nowrap">
                                <span
                                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold capitalize ${
                                    evalState.isActiveVip
                                      ? 'bg-emerald-500/15 text-emerald-300'
                                      : evalState.effectiveStatus === 'suspended'
                                        ? 'bg-red-500/15 text-red-300'
                                        : 'bg-amber-500/15 text-amber-300'
                                  }`}
                                >
                                  {evalState.isExpiringSoon && evalState.isActiveVip && (
                                    <Clock className="w-3 h-3" />
                                  )}
                                  {evalState.effectiveStatus.replace('_', ' ')}
                                </span>
                              </td>
                              <td className="py-3 px-4 font-mono tabular-nums text-[#9CA3AF] whitespace-nowrap">
                                {new Date(m.expiresAtMs).toLocaleDateString()}
                              </td>
                              <td className="py-3 px-4 text-right whitespace-nowrap">
                                <div className="inline-flex items-center gap-1.5">
                                  {evalState.effectiveStatus === 'suspended' ||
                                  !evalState.isActiveVip ? (
                                    <button
                                      type="button"
                                      disabled={busyId === `vip-mem-${m.uid}-restore`}
                                      onClick={() => void handleVipMemberAction(m, 'restore')}
                                      className="px-2.5 py-1 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 text-[11px] font-semibold inline-flex items-center gap-1"
                                    >
                                      <RotateCcw className="w-3 h-3" />
                                      Activate
                                    </button>
                                  ) : (
                                    <button
                                      type="button"
                                      disabled={busyId === `vip-mem-${m.uid}-suspend`}
                                      onClick={() => void handleVipMemberAction(m, 'suspend')}
                                      className="px-2.5 py-1 rounded-lg bg-red-500/15 hover:bg-red-500/25 text-red-300 text-[11px] font-semibold inline-flex items-center gap-1"
                                    >
                                      <Ban className="w-3 h-3" />
                                      Suspend
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    disabled={busyId === `vip-mem-${m.uid}-extend_30d`}
                                    onClick={() => void handleVipMemberAction(m, 'extend_30d')}
                                    className="px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-[#D1D5DB] text-[11px] font-semibold inline-flex items-center gap-1"
                                  >
                                    <CalendarPlus className="w-3 h-3" />
                                    +30d
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
