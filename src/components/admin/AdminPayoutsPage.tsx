import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Banknote,
  Building2,
  CheckCircle2,
  Clock,
  DollarSign,
  Loader2,
  Phone,
  RefreshCw,
  Search,
  ShieldCheck,
  Store,
  Users,
  X,
  XCircle,
  Zap,
} from 'lucide-react';
import type {
  AppEntry,
  DeveloperProfile,
  PayoutStatus,
  SellerPayout,
  UserPrivate,
  VipOrder,
} from '../../types/marketplace';
import { PAYOUT_ESCROW_HOLD_MS, USD_TO_TZS_RATE } from '../../lib/payoutService';
import { formatMoney, type CurrencyCode } from '../../lib/platformSettings';

interface AdminPayoutsPageProps {
  payouts: SellerPayout[];
  users: UserPrivate[];
  developers: DeveloperProfile[];
  vipOrders: VipOrder[];
  allApps: AppEntry[];
  currencyCode: CurrencyCode;
  onUpdatePayoutStatus: (
    payout: SellerPayout,
    status: PayoutStatus,
    notes?: { transactionRef?: string; rejectionReason?: string }
  ) => Promise<void>;
  onToggleSellerAutoPayout: (seller: UserPrivate, enabled: boolean) => Promise<void>;
  onRefresh: () => Promise<void>;
  onBack: () => void;
}

type PayoutsSubView = 'requests' | 'sellers';
type RequestStatusFilter = 'all' | 'pending' | 'processing' | 'completed' | 'rejected';
type SellerRuleFilter = 'all' | 'auto' | 'manual' | 'with_requests';

function getOrderMillis(raw: unknown): number {
  const ts = raw as { toMillis?: () => number } | Date | number | undefined;
  if (ts && typeof ts === 'object' && 'toMillis' in ts && typeof ts.toMillis === 'function') {
    return ts.toMillis();
  }
  if (ts instanceof Date) return ts.getTime();
  if (typeof ts === 'number' && Number.isFinite(ts)) return ts;
  return 0;
}

function formatDateTime(raw: unknown): string {
  const ms = getOrderMillis(raw);
  if (!ms) return 'Recent';
  return new Date(ms).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function AdminPayoutsPage({
  payouts,
  users,
  developers,
  vipOrders,
  allApps,
  currencyCode,
  onUpdatePayoutStatus,
  onToggleSellerAutoPayout,
  onRefresh,
  onBack,
}: AdminPayoutsPageProps) {
  const [subView, setSubView] = useState<PayoutsSubView>('requests');
  const [statusFilter, setStatusFilter] = useState<RequestStatusFilter>('all');
  const [sellerRuleFilter, setSellerRuleFilter] = useState<SellerRuleFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedSellerUid, setSelectedSellerUid] = useState<string>('');
  const [refreshing, setRefreshing] = useState(false);

  // Per-payout action inputs & busy state
  const [busyPayoutId, setBusyPayoutId] = useState<string | null>(null);
  const [txRefMap, setTxRefMap] = useState<Record<string, string>>({});
  const [rejectId, setRejectId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState('');

  // Per-seller auto-payout toggle optimistic + busy state
  const [togglingSellerUid, setTogglingSellerUid] = useState<string | null>(null);
  const [autoOverrides, setAutoOverrides] = useState<Record<string, boolean>>({});
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const showFeedback = (type: 'ok' | 'err', text: string) => {
    setFeedback({ type, text });
    window.setTimeout(() => setFeedback(null), 4500);
  };

  const nowMs = Date.now();

  // Compute complete Seller rows (combining users with role==='developer' or developer studios)
  const sellerRows = useMemo(() => {
    const devByOwner = new Map<string, DeveloperProfile>();
    for (const d of developers) {
      devByOwner.set(d.ownerUid, d);
    }

    const sellerUsers = users.filter(
      (u) => u.role === 'developer' || devByOwner.has(u.uid)
    );

    return sellerUsers.map((u) => {
      const studio = devByOwner.get(u.uid);
      const sellerOrders = vipOrders.filter(
        (o) => o.developerOwnerUid === u.uid && o.status !== 'refunded'
      );
      let netEarningsUsd = 0;
      let escrowHoldUsd = 0;
      let maturedNetUsd = 0;

      for (const ord of sellerOrders) {
        const net = Number(ord.sellerNetEarningsUsd || 0);
        netEarningsUsd += net;
        const ordMs = getOrderMillis(ord.createdAt);
        if (ordMs > 0 && nowMs - ordMs < PAYOUT_ESCROW_HOLD_MS) {
          escrowHoldUsd += net;
        } else {
          maturedNetUsd += net;
        }
      }

      const sellerPayouts = payouts.filter((p) => p.sellerUid === u.uid);
      const pendingUsd = sellerPayouts
        .filter((p) => p.status === 'pending' || p.status === 'processing')
        .reduce((s, p) => s + Number(p.amountUsd || 0), 0);
      const completedUsd = sellerPayouts
        .filter((p) => p.status === 'completed')
        .reduce((s, p) => s + Number(p.amountUsd || 0), 0);

      const availableBalanceUsd = Math.max(
        0,
        Math.round((maturedNetUsd - pendingUsd - completedUsd) * 100) / 100
      );

      const productCount = allApps.filter(
        (a) => a.developerOwnerUid === u.uid || (studio && a.developerId === studio.id)
      ).length;

      const autoPayout =
        autoOverrides[u.uid] !== undefined
          ? autoOverrides[u.uid]
          : Boolean(u.autoPayoutEnabled);

      return {
        user: u,
        studio,
        autoPayout,
        phone: u.phone || u.phoneNumber || '',
        productCount,
        orderCount: sellerOrders.length,
        netEarningsUsd: Math.round(netEarningsUsd * 100) / 100,
        escrowHoldUsd: Math.round(escrowHoldUsd * 100) / 100,
        availableBalanceUsd,
        sellerPayouts,
        pendingCount: sellerPayouts.filter((p) => p.status === 'pending' || p.status === 'processing').length,
        pendingUsd: Math.round(pendingUsd * 100) / 100,
        completedUsd: Math.round(completedUsd * 100) / 100,
        latestPayout: sellerPayouts[0] || null,
      };
    });
  }, [allApps, autoOverrides, developers, nowMs, payouts, users, vipOrders]);

  // KPI metrics
  const kpis = useMemo(() => {
    const pendingList = payouts.filter((p) => p.status === 'pending' || p.status === 'processing');
    const pendingUsd = pendingList.reduce((s, p) => s + Number(p.amountUsd || 0), 0);
    const completedUsd = payouts
      .filter((p) => p.status === 'completed')
      .reduce((s, p) => s + Number(p.amountUsd || 0), 0);
    const autoSellers = sellerRows.filter((r) => r.autoPayout).length;
    const totalEscrowUsd = sellerRows.reduce((s, r) => s + r.escrowHoldUsd, 0);
    return {
      pendingCount: pendingList.length,
      pendingUsd,
      completedUsd,
      autoSellers,
      totalSellers: sellerRows.length,
      totalEscrowUsd,
    };
  }, [payouts, sellerRows]);

  const filteredRequests = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return payouts.filter((p) => {
      if (selectedSellerUid && p.sellerUid !== selectedSellerUid) return false;
      if (statusFilter !== 'all' && p.status !== statusFilter) return false;
      if (!q) return true;
      const hay = [
        p.id,
        p.sellerUid,
        p.sellerName,
        p.sellerEmail,
        p.phoneNumber,
        p.accountNumber,
        p.accountName,
        p.bankName,
        p.payoutMethod,
        p.transactionRef,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [payouts, searchQuery, selectedSellerUid, statusFilter]);

  const filteredSellers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return sellerRows.filter((row) => {
      if (sellerRuleFilter === 'auto' && !row.autoPayout) return false;
      if (sellerRuleFilter === 'manual' && row.autoPayout) return false;
      if (sellerRuleFilter === 'with_requests' && row.sellerPayouts.length === 0) return false;
      if (!q) return true;
      const hay = [
        row.user.uid,
        row.user.displayName,
        row.user.username,
        row.user.email,
        row.phone,
        row.studio?.studioName,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [searchQuery, sellerRows, sellerRuleFilter]);

  const handlePayoutAction = async (
    payout: SellerPayout,
    nextStatus: PayoutStatus,
    notes?: { transactionRef?: string; rejectionReason?: string }
  ) => {
    setBusyPayoutId(payout.id);
    try {
      await onUpdatePayoutStatus(payout, nextStatus, notes);
      if (nextStatus === 'rejected') {
        setRejectId(null);
        setRejectReason('');
      }
      showFeedback(
        'ok',
        `Payout ${payout.id.slice(0, 12)} updated to ${nextStatus.toUpperCase()}.`
      );
    } catch (err) {
      showFeedback('err', err instanceof Error ? err.message : 'Unable to update payout status.');
    } finally {
      setBusyPayoutId(null);
    }
  };

  const handleToggleAutoPayout = async (seller: UserPrivate, nextEnabled: boolean) => {
    setTogglingSellerUid(seller.uid);
    setAutoOverrides((prev) => ({ ...prev, [seller.uid]: nextEnabled }));
    try {
      await onToggleSellerAutoPayout(seller, nextEnabled);
      showFeedback(
        'ok',
        `${seller.displayName || seller.email} switched to ${
          nextEnabled ? 'Auto-Payout Allowed' : 'Wait Admin Approval'
        }.`
      );
    } catch (err) {
      setAutoOverrides((prev) => ({ ...prev, [seller.uid]: !nextEnabled }));
      showFeedback(
        'err',
        err instanceof Error ? err.message : 'Failed to update seller payout mode.'
      );
    } finally {
      setTogglingSellerUid(null);
    }
  };

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await onRefresh();
    } finally {
      setRefreshing(false);
    }
  };

  const selectedSellerObj = selectedSellerUid
    ? sellerRows.find((r) => r.user.uid === selectedSellerUid)
    : null;

  return (
    <div className="space-y-6">
      {/* Top Full-Page Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-white/10">
        <div className="flex items-start gap-3">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold text-white transition-colors shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
            Back
          </button>
          <div className="min-w-0">
            <p className="text-[11px] font-bold uppercase tracking-widest text-emerald-400">
              Seller Disbursement Center
            </p>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-white leading-tight">
              Seller Payouts & Approval Control
            </h1>
            <p className="text-xs text-[#9CA3AF] mt-1">
              Review M-Pesa / Airtel / Bank payout requests and choose which sellers get Auto-Payout vs Wait Admin Approval.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleRefresh}
          disabled={refreshing}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#161922] hover:bg-white/10 border border-white/10 text-xs font-semibold text-white transition-colors shrink-0 self-start sm:self-center disabled:opacity-60"
        >
          <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin text-emerald-400' : ''}`} />
          <span>Refresh Data</span>
        </button>
      </div>

      {feedback && (
        <div
          className={`p-3.5 rounded-xl border text-xs font-medium flex items-center justify-between gap-3 ${
            feedback.type === 'ok'
              ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
              : 'bg-red-500/15 border-red-500/35 text-red-300'
          }`}
        >
          <span>{feedback.text}</span>
          <button type="button" onClick={() => setFeedback(null)} className="p-0.5 hover:text-white">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Summary KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 rounded-2xl bg-[#13161D] border border-white/10 space-y-1.5">
          <div className="flex items-center justify-between text-xs text-[#9CA3AF]">
            <span>Pending Review</span>
            <Clock className="w-4 h-4 text-amber-400" />
          </div>
          <p className="text-2xl font-bold font-mono text-amber-300 tabular-nums">
            {kpis.pendingCount}
          </p>
          <p className="text-[11px] font-mono text-[#9CA3AF] tabular-nums">
            {formatMoney(kpis.pendingUsd, currencyCode)} queued
          </p>
        </div>

        <div className="p-4 rounded-2xl bg-[#13161D] border border-white/10 space-y-1.5">
          <div className="flex items-center justify-between text-xs text-[#9CA3AF]">
            <span>Total Disbursed</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-400" />
          </div>
          <p className="text-2xl font-bold font-mono text-emerald-400 tabular-nums">
            {formatMoney(kpis.completedUsd, currencyCode)}
          </p>
          <p className="text-[11px] font-mono text-[#9CA3AF] tabular-nums">
            ≈ {Math.round(kpis.completedUsd * USD_TO_TZS_RATE).toLocaleString()} TZS
          </p>
        </div>

        <div className="p-4 rounded-2xl bg-[#13161D] border border-white/10 space-y-1.5">
          <div className="flex items-center justify-between text-xs text-[#9CA3AF]">
            <span>Auto-Payout Sellers</span>
            <Zap className="w-4 h-4 text-emerald-400" />
          </div>
          <p className="text-2xl font-bold font-mono text-white tabular-nums">
            {kpis.autoSellers}{' '}
            <span className="text-xs font-normal text-[#9CA3AF]">/ {kpis.totalSellers}</span>
          </p>
          <p className="text-[11px] text-[#9CA3AF]">Instant withdrawal enabled</p>
        </div>

        <div className="p-4 rounded-2xl bg-[#13161D] border border-white/10 space-y-1.5">
          <div className="flex items-center justify-between text-xs text-[#9CA3AF]">
            <span>24h Escrow Hold</span>
            <ShieldCheck className="w-4 h-4 text-blue-400" />
          </div>
          <p className="text-2xl font-bold font-mono text-blue-300 tabular-nums">
            {formatMoney(kpis.totalEscrowUsd, currencyCode)}
          </p>
          <p className="text-[11px] text-[#9CA3AF]">Protected against 24h refunds</p>
        </div>
      </div>

      {/* Primary Two Navigation Buttons inside Full Page */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[#13161D] border border-white/10 rounded-2xl p-2">
        <div className="grid grid-cols-2 gap-2 flex-1 max-w-xl">
          <button
            type="button"
            onClick={() => setSubView('requests')}
            className={`flex items-center justify-center gap-2 px-4 py-3 rounded-xl text-xs font-bold transition-colors whitespace-nowrap ${
              subView === 'requests'
                ? 'bg-emerald-500 text-[#0D0F13] shadow-lg shadow-emerald-500/20'
                : 'bg-white/[0.04] text-[#D1D5DB] hover:bg-white/[0.08] hover:text-white'
            }`}
          >
            <Banknote className="w-4 h-4 shrink-0" />
            <span>Payout Requests</span>
            <span
              className={`px-2 py-0.5 rounded-md font-mono text-[10px] ${
                subView === 'requests'
                  ? 'bg-black/20 text-[#0D0F13]'
                  : 'bg-amber-500/20 text-amber-300'
              }`}
            >
              {payouts.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setSubView('sellers')}
            className={`flex items-center justify-center gap-2 px-4 py-3 rounded-xl text-xs font-bold transition-colors whitespace-nowrap ${
              subView === 'sellers'
                ? 'bg-emerald-500 text-[#0D0F13] shadow-lg shadow-emerald-500/20'
                : 'bg-white/[0.04] text-[#D1D5DB] hover:bg-white/[0.08] hover:text-white'
            }`}
          >
            <Users className="w-4 h-4 shrink-0" />
            <span>All Sellers &amp; Requests</span>
            <span
              className={`px-2 py-0.5 rounded-md font-mono text-[10px] ${
                subView === 'sellers'
                  ? 'bg-black/20 text-[#0D0F13]'
                  : 'bg-white/10 text-white'
              }`}
            >
              {sellerRows.length}
            </span>
          </button>
        </div>

        {/* Search input shared across both views */}
        <div className="relative w-full sm:w-72">
          <Search className="w-4 h-4 text-[#9CA3AF] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={
              subView === 'requests'
                ? 'Search seller, phone, ref…'
                : 'Search seller, studio, phone…'
            }
            className="w-full pl-9 pr-8 py-2.5 rounded-xl bg-[#0D0F13] border border-white/10 focus:border-emerald-500 text-xs text-white placeholder-[#6B7280] outline-none"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#9CA3AF] hover:text-white"
              aria-label="Clear search"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* VIEW 1: PAYOUT REQUESTS */}
      {subView === 'requests' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'all', label: 'All Requests', count: payouts.length },
                  {
                    id: 'pending',
                    label: 'Pending',
                    count: payouts.filter((p) => p.status === 'pending').length,
                  },
                  {
                    id: 'processing',
                    label: 'Processing',
                    count: payouts.filter((p) => p.status === 'processing').length,
                  },
                  {
                    id: 'completed',
                    label: 'Completed',
                    count: payouts.filter((p) => p.status === 'completed').length,
                  },
                  {
                    id: 'rejected',
                    label: 'Rejected',
                    count: payouts.filter((p) => p.status === 'rejected').length,
                  },
                ] as { id: RequestStatusFilter; label: string; count: number }[]
              ).map((tab) => {
                const active = statusFilter === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setStatusFilter(tab.id)}
                    className={`px-3 py-1.5 rounded-lg text-[11px] font-semibold border transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                        : 'bg-[#13161D] text-[#9CA3AF] border-white/10 hover:text-white'
                    }`}
                  >
                    {tab.label} <span className="font-mono opacity-80">({tab.count})</span>
                  </button>
                );
              })}
            </div>

            {selectedSellerObj && (
              <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-blue-500/15 border border-blue-500/35 text-xs text-blue-300">
                <span>
                  Seller filter:{' '}
                  <strong>{selectedSellerObj.user.displayName || selectedSellerObj.user.email}</strong>
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedSellerUid('')}
                  className="hover:text-white"
                  aria-label="Clear seller filter"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>

          {filteredRequests.length === 0 ? (
            <div className="p-12 rounded-2xl bg-[#13161D] border border-white/10 text-center space-y-2">
              <DollarSign className="w-7 h-7 text-[#6B7280] mx-auto" />
              <p className="text-sm font-semibold text-white">No payout requests found</p>
              <p className="text-xs text-[#9CA3AF]">
                When sellers request withdrawals from their Seller Portal, requests appear here for disbursement or tracking.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredRequests.map((p) => {
                const isBusy = busyPayoutId === p.id;
                const refValue = txRefMap[p.id] ?? p.transactionRef ?? '';
                const isRejecting = rejectId === p.id;
                const sellerRow = sellerRows.find((r) => r.user.uid === p.sellerUid);

                return (
                  <div
                    key={p.id}
                    className="rounded-2xl bg-[#13161D] border border-white/10 p-4 sm:p-5 space-y-4 hover:border-white/20 transition-colors"
                  >
                    <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                      {/* Left: Seller & Method Details */}
                      <div className="space-y-1.5 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-bold text-white">{p.sellerName}</span>
                          <span className="text-xs text-[#9CA3AF] truncate">{p.sellerEmail}</span>
                          {p.autoApproved ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-500/30 text-[10px] font-bold text-emerald-300 uppercase">
                              <Zap className="w-3 h-3" />
                              Auto-Approved
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/15 border border-amber-500/30 text-[10px] font-bold text-amber-300 uppercase">
                              <Clock className="w-3 h-3" />
                              Admin Approval
                            </span>
                          )}
                          {p.status === 'completed' && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-500/20 text-emerald-300 text-[10px] font-bold uppercase">
                              <CheckCircle2 className="w-3 h-3" />
                              Completed
                            </span>
                          )}
                          {p.status === 'processing' && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-blue-500/20 text-blue-300 text-[10px] font-bold uppercase">
                              Processing
                            </span>
                          )}
                          {p.status === 'pending' && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/20 text-amber-300 text-[10px] font-bold uppercase">
                              Pending
                            </span>
                          )}
                          {p.status === 'rejected' && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-red-500/20 text-red-300 text-[10px] font-bold uppercase">
                              <XCircle className="w-3 h-3" />
                              Rejected
                            </span>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#D1D5DB]">
                          <span className="inline-flex items-center gap-1.5 font-mono">
                            {p.payoutMethod === 'bank' ? (
                              <Building2 className="w-3.5 h-3.5 text-emerald-400" />
                            ) : (
                              <Phone className="w-3.5 h-3.5 text-emerald-400" />
                            )}
                            <strong className="uppercase">{p.payoutMethod}</strong>:{' '}
                            <span className="select-all text-white">
                              {p.payoutMethod === 'bank'
                                ? `${p.bankName || 'Bank'} · ${p.accountNumber || '—'}`
                                : p.phoneNumber || '—'}
                            </span>
                          </span>
                          {p.accountName && (
                            <span className="text-[#9CA3AF]">
                              Account Name: <span className="text-white">{p.accountName}</span>
                            </span>
                          )}
                          <span className="text-[#9CA3AF] font-mono">
                            Requested: {formatDateTime(p.createdAt)}
                          </span>
                          <span className="text-[#6B7280] font-mono text-[11px] select-all">
                            #{p.id}
                          </span>
                        </div>

                        {p.transactionRef && (
                          <p className="text-[11px] font-mono text-emerald-300">
                            Transaction Ref: <span className="select-all">{p.transactionRef}</span>
                          </p>
                        )}
                        {p.rejectionReason && (
                          <p className="text-[11px] text-red-300">
                            Rejection Reason: {p.rejectionReason}
                          </p>
                        )}
                      </div>

                      {/* Right: Amounts + Quick Seller Rule Toggle */}
                      <div className="flex flex-wrap items-center gap-4 shrink-0">
                        <div className="text-left lg:text-right">
                          <p className="text-xl font-bold font-mono text-emerald-400 tabular-nums">
                            ${Number(p.amountUsd || 0).toFixed(2)}{' '}
                            <span className="text-xs font-normal text-[#9CA3AF]">USD</span>
                          </p>
                          <p className="text-xs font-mono text-[#9CA3AF] tabular-nums">
                            {Number(p.amountTzs || 0).toLocaleString()} TZS
                          </p>
                        </div>

                        {sellerRow && (
                          <button
                            type="button"
                            disabled={togglingSellerUid === sellerRow.user.uid}
                            onClick={() =>
                              handleToggleAutoPayout(sellerRow.user, !sellerRow.autoPayout)
                            }
                            className={`px-3 py-2 rounded-xl text-[11px] font-bold border transition-colors whitespace-nowrap shrink-0 disabled:opacity-50 ${
                              sellerRow.autoPayout
                                ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300 hover:bg-emerald-500/25'
                                : 'bg-amber-500/15 border-amber-500/35 text-amber-300 hover:bg-amber-500/25'
                            }`}
                            title="Click to switch seller's future payout mode"
                          >
                            {togglingSellerUid === sellerRow.user.uid ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin inline mr-1" />
                            ) : sellerRow.autoPayout ? (
                              'Auto Payout: ON'
                            ) : (
                              'Wait Admin Approval'
                            )}
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Action Bar for Pending / Processing Payouts */}
                    {(p.status === 'pending' || p.status === 'processing') && (
                      <div className="pt-3 border-t border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="flex-1 max-w-md">
                          <input
                            type="text"
                            value={refValue}
                            onChange={(e) =>
                              setTxRefMap((prev) => ({ ...prev, [p.id]: e.target.value }))
                            }
                            placeholder="Optional M-Pesa / Bank Transaction Ref (e.g. MP2604XX)"
                            className="w-full px-3 py-2 rounded-xl bg-[#0D0F13] border border-white/10 focus:border-emerald-500 text-xs font-mono text-white placeholder-[#6B7280] outline-none"
                          />
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          {p.status === 'pending' && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handlePayoutAction(p, 'processing')}
                              className="px-3.5 py-2 rounded-xl bg-blue-500/15 hover:bg-blue-500/25 border border-blue-500/35 text-xs font-bold text-blue-300 transition-colors disabled:opacity-50"
                            >
                              Mark Processing
                            </button>
                          )}

                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              handlePayoutAction(p, 'completed', {
                                transactionRef:
                                  refValue.trim() || `ADM-${p.id.slice(-8).toUpperCase()}`,
                              })
                            }
                            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-[#0D0F13] text-xs font-bold transition-colors disabled:opacity-50"
                          >
                            {isBusy ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <CheckCircle2 className="w-3.5 h-3.5" />
                            )}
                            Approve &amp; Send
                          </button>

                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => {
                              if (isRejecting) {
                                setRejectId(null);
                                setRejectReason('');
                              } else {
                                setRejectId(p.id);
                                setRejectReason('');
                              }
                            }}
                            className="px-3.5 py-2 rounded-xl bg-red-500/15 hover:bg-red-500/25 border border-red-500/35 text-xs font-bold text-red-300 transition-colors disabled:opacity-50"
                          >
                            Reject
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Inline Rejection Form */}
                    {isRejecting && (
                      <div className="p-3.5 rounded-xl bg-red-500/10 border border-red-500/30 flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                        <input
                          type="text"
                          value={rejectReason}
                          onChange={(e) => setRejectReason(e.target.value)}
                          placeholder="Reason for declining payout (e.g. Invalid phone / mismatched account name)…"
                          className="flex-1 px-3 py-2 rounded-lg bg-[#0D0F13] border border-red-500/30 text-xs text-white outline-none"
                        />
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() =>
                            handlePayoutAction(p, 'rejected', {
                              rejectionReason:
                                rejectReason.trim() ||
                                'Declined by administrator during payout verification.',
                            })
                          }
                          className="px-4 py-2 rounded-lg bg-red-500 hover:bg-red-400 text-white text-xs font-bold transition-colors shrink-0 disabled:opacity-50"
                        >
                          Confirm Rejection
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* VIEW 2: ALL SELLERS & AUTO-PAYOUT / ADMIN APPROVAL TOGGLE */}
      {subView === 'sellers' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'all', label: 'All Sellers', count: sellerRows.length },
                {
                  id: 'auto',
                  label: 'Auto-Payout Allowed',
                  count: sellerRows.filter((r) => r.autoPayout).length,
                },
                {
                  id: 'manual',
                  label: 'Wait Admin Approval',
                  count: sellerRows.filter((r) => !r.autoPayout).length,
                },
                {
                  id: 'with_requests',
                  label: 'With Payout Requests',
                  count: sellerRows.filter((r) => r.sellerPayouts.length > 0).length,
                },
              ] as { id: SellerRuleFilter; label: string; count: number }[]
            ).map((chip) => {
              const active = sellerRuleFilter === chip.id;
              return (
                <button
                  key={chip.id}
                  type="button"
                  onClick={() => setSellerRuleFilter(chip.id)}
                  className={`px-3 py-1.5 rounded-lg text-[11px] font-semibold border transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                      : 'bg-[#13161D] text-[#9CA3AF] border-white/10 hover:text-white'
                  }`}
                >
                  {chip.label} <span className="font-mono opacity-80">({chip.count})</span>
                </button>
              );
            })}
          </div>

          <div className="rounded-2xl bg-[#13161D] border border-white/15 overflow-hidden shadow-2xl">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse min-w-[1040px]">
                <thead>
                  <tr className="border-b border-white/10 bg-[#161922] text-[11px] font-semibold text-[#9CA3AF] uppercase tracking-wider">
                    <th className="py-3 px-4">Seller / Studio</th>
                    <th className="py-3 px-4">Registered Phone</th>
                    <th className="py-3 px-4 text-right">Net Earned</th>
                    <th className="py-3 px-4 text-right">24h Escrow</th>
                    <th className="py-3 px-4 text-right">Withdrawable</th>
                    <th className="py-3 px-4">Requests</th>
                    <th className="py-3 px-4 text-right">Payout Mode (Click to Switch)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5 text-xs text-[#D1D5DB]">
                  {filteredSellers.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-12 text-center text-[#9CA3AF]">
                        No sellers match your search or filter.
                      </td>
                    </tr>
                  ) : (
                    filteredSellers.map((row) => {
                      const isToggling = togglingSellerUid === row.user.uid;
                      return (
                        <tr key={row.user.uid} className="hover:bg-white/[0.02] transition-colors">
                          <td className="py-3.5 px-4">
                            <div className="flex items-center gap-2.5">
                              <div className="w-8 h-8 rounded-lg bg-blue-500/15 border border-blue-500/30 flex items-center justify-center text-blue-400 shrink-0">
                                <Store className="w-4 h-4" />
                              </div>
                              <div className="min-w-0">
                                <p className="font-bold text-white truncate max-w-[200px]">
                                  {row.studio?.studioName || row.user.displayName || row.user.username}
                                </p>
                                <p className="text-[11px] text-[#9CA3AF] truncate max-w-[220px]">
                                  {row.user.email} · {row.productCount} apps
                                </p>
                              </div>
                            </div>
                          </td>

                          <td className="py-3.5 px-4 font-mono text-white whitespace-nowrap select-all">
                            {row.phone || <span className="text-[#6B7280]">Not set</span>}
                          </td>

                          <td className="py-3.5 px-4 text-right font-mono font-semibold text-white tabular-nums whitespace-nowrap">
                            {formatMoney(row.netEarningsUsd, currencyCode)}
                          </td>

                          <td className="py-3.5 px-4 text-right font-mono text-blue-300 tabular-nums whitespace-nowrap">
                            {formatMoney(row.escrowHoldUsd, currencyCode)}
                          </td>

                          <td className="py-3.5 px-4 text-right font-mono font-bold text-emerald-400 tabular-nums whitespace-nowrap">
                            {formatMoney(row.availableBalanceUsd, currencyCode)}
                          </td>

                          <td className="py-3.5 px-4 whitespace-nowrap">
                            {row.sellerPayouts.length === 0 ? (
                              <span className="text-[11px] text-[#6B7280]">No requests</span>
                            ) : (
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedSellerUid(row.user.uid);
                                  setStatusFilter('all');
                                  setSubView('requests');
                                }}
                                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-[11px] font-mono text-white transition-colors"
                              >
                                <span>{row.sellerPayouts.length} req</span>
                                {row.pendingCount > 0 && (
                                  <span className="px-1.5 py-0.2 rounded bg-amber-500/20 text-amber-300 font-bold">
                                    {row.pendingCount} pending
                                  </span>
                                )}
                              </button>
                            )}
                          </td>

                          <td className="py-3.5 px-4 text-right whitespace-nowrap">
                            <button
                              type="button"
                              disabled={isToggling}
                              onClick={() => handleToggleAutoPayout(row.user, !row.autoPayout)}
                              className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-[11px] font-bold border transition-all active:scale-95 disabled:opacity-50 ${
                                row.autoPayout
                                  ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/45 hover:bg-emerald-500/30'
                                  : 'bg-amber-500/15 text-amber-300 border-amber-500/40 hover:bg-amber-500/25'
                              }`}
                              title={
                                row.autoPayout
                                  ? 'Auto-Payout Allowed — click to require Admin Approval'
                                  : 'Waiting Admin Approval — click to allow Auto-Payout'
                              }
                            >
                              {isToggling ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                              ) : row.autoPayout ? (
                                <Zap className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                              ) : (
                                <Clock className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                              )}
                              <span>
                                {row.autoPayout ? 'Auto-Payout Allowed' : 'Wait Admin Approval'}
                              </span>
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
