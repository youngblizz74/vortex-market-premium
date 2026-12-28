import React, { useCallback, useEffect, useState } from 'react';
import {
  Wallet,
  Users,
  ShieldCheck,
  TrendingUp,
  Wifi,
  WifiOff,
  Award,
  Download,
  Clock,
  CheckCircle2,
  AlertTriangle,
  Store,
  Package,
  ArrowUpRight,
  Sliders,
  Crown,
  RefreshCw,
  Landmark,
  Sparkles,
} from 'lucide-react';
import type { AppEntry, UserPrivate } from '../../types/marketplace';
import { CURRENCY_MAP, formatMoney, type CurrencyCode } from '../../lib/platformSettings';
import { isAdminAccount } from '../../lib/vipEngine';
import { fetchNexusWalletBalance, type NexusWalletBalanceResponse } from '../../lib/api';

interface AdminHomeTabProps {
  allApps: AppEntry[];
  users: UserPrivate[];
  currencyCode: CurrencyCode;
  defaultCommissionPct: number;
  onNavigateTab?: (tab: any) => void;
}


export function AdminHomeTab({
  allApps,
  users,
  currencyCode,
  defaultCommissionPct,
  onNavigateTab,
}: AdminHomeTabProps) {
  const currency = CURRENCY_MAP[currencyCode] || CURRENCY_MAP.USD;
  const [nexusWallet, setNexusWallet] = useState<NexusWalletBalanceResponse | null>(null);
  const [loadingWallet, setLoadingWallet] = useState(true);

  const loadNexusWallet = useCallback(async () => {
    setLoadingWallet(true);
    try {
      const data = await fetchNexusWalletBalance();
      setNexusWallet(data);
    } finally {
      setLoadingWallet(false);
    }
  }, []);

  useEffect(() => {
    void loadNexusWallet();
    const interval = window.setInterval(() => {
      void loadNexusWallet();
    }, 60_000);
    return () => window.clearInterval(interval);
  }, [loadNexusWallet]);

  const totalIncomeUsd = allApps.reduce((sum, a) => sum + (a.priceUsd || 0) * (a.downloadCount || 0), 0);
  const platformFeeUsd = totalIncomeUsd * (defaultCommissionPct / 100);
  const adminUsers = users.filter((u) => isAdminAccount(u));
  const regularUsers = users.filter((u) => !isAdminAccount(u));

  const nowMs = Date.now();
  const loggedInUsers = regularUsers.length;
  const onlineUsers = regularUsers.filter((u) => {
    const ts = Number(u.lastActiveAt || 0);
    return ts > 0 && nowMs - ts <= 10 * 60_000;
  }).length;
  const offlineUsers = Math.max(0, loggedInUsers - onlineUsers);
  const vipUsers = regularUsers.filter((u) => Boolean(u.vipExpiresAt && u.vipExpiresAt > nowMs)).length;

  const approvedCount = allApps.filter((a) => a.status === 'approved').length;
  const pendingCount = allApps.filter((a) => a.status === 'pending').length;
  const suspendedCount = allApps.filter((a) => a.status === 'suspended').length;
  const paidAppsCount = allApps.filter((a) => (a.priceUsd || 0) > 0).length;
  const freeAppsCount = allApps.length - paidAppsCount;
  const totalDownloads = allApps.reduce((sum, a) => sum + (a.downloadCount || 0), 0);
  const totalSellers = new Set(allApps.map((a) => a.developerId).filter(Boolean)).size;
  const avgPriceUsd =
    paidAppsCount > 0
      ? allApps.reduce((sum, a) => sum + ((a.priceUsd || 0) > 0 ? a.priceUsd || 0 : 0), 0) /
        paidAppsCount
      : 0;

  const topApps = [...allApps]
    .sort((a, b) => (b.downloadCount || 0) - (a.downloadCount || 0))
    .slice(0, 4);

  const recentUsers = [...regularUsers].slice(0, 5);

  return (
    <div className="space-y-6">
      {/* AI Sentinel Quick Launch Banner */}
      <div className="rounded-2xl bg-gradient-to-r from-violet-950/70 via-[#181528] to-[#12161E] border border-violet-500/35 p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4 shadow-xl">
        <div className="flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-violet-500/20 border border-violet-500/35 flex items-center justify-center text-violet-400 shrink-0">
            <Sparkles className="w-6 h-6 animate-pulse" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-sm sm:text-base font-bold text-white">
                Vortex Sentinel AI • Msimamizi Mkuu wa Kiakili
              </h3>
              <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 text-[10px] font-bold">
                Online & Protecting
              </span>
            </div>
            <p className="text-xs text-[#9CA3AF] mt-0.5">
              Akili mnemba ya Gemini inasimamia usalama wa APKs zote, malware scan, mapato, na udhibiti wa soko.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => onNavigateTab?.('ai-supervisor')}
          className="px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-white font-bold text-xs shadow-lg shadow-violet-600/25 transition-all flex items-center gap-2 shrink-0"
        >
          <span>Fungua AI Supervisor</span>
          <ArrowUpRight className="w-4 h-4" />
        </button>
      </div>

      {/* Executive Wallet & Revenue Hero Grid */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 sm:gap-5">
        {/* Live Nexus StunPay Wallet Card */}
        <div className="rounded-2xl bg-gradient-to-br from-[#0F241E] via-[#131922] to-[#12161E] border border-emerald-400/35 p-5 sm:p-6 shadow-xl relative overflow-hidden flex flex-col justify-between gap-4">
          <div className="absolute top-0 right-0 w-56 h-56 bg-emerald-400/10 rounded-full blur-3xl pointer-events-none" />
          <div className="relative flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs font-bold text-emerald-400 uppercase tracking-widest flex items-center gap-1.5">
                <Landmark className="w-4 h-4 shrink-0" />
                Nexus StunPay Wallet · nexus.stanyxpro.com
              </p>
              <div className="flex flex-wrap items-baseline gap-2.5 mt-1.5">
                <h2 className="text-2xl sm:text-4xl font-extrabold text-white font-mono-nums break-words">
                  {loadingWallet && !nexusWallet
                    ? 'Loading…'
                    : nexusWallet?.success
                      ? `TZS ${(nexusWallet.walletBalanceTzs ?? 0).toLocaleString()}`
                      : 'TZS —'}
                </h2>
                {nexusWallet?.success && (
                  <span className="text-xs font-mono font-semibold text-emerald-300/90">
                    ({currencyCode === 'TZS'
                      ? `$${nexusWallet.walletBalanceUsd.toFixed(2)} USD`
                      : formatMoney(nexusWallet.walletBalanceUsd, currencyCode)})
                  </span>
                )}
              </div>
              <p className="text-xs text-[#9CA3AF] mt-1">
                {nexusWallet?.success ? (
                  <>
                    Total earned:{' '}
                    <span className="text-white font-mono font-semibold">
                      TZS {nexusWallet.totalEarnedTzs.toLocaleString()}
                    </span>{' '}
                    · Min payout TZS {nexusWallet.minPayoutTzs.toLocaleString()} · Fee TZS{' '}
                    {nexusWallet.payoutFeeTzs.toLocaleString()}
                  </>
                ) : nexusWallet && !nexusWallet.configured ? (
                  <span className="text-amber-300">
                    {nexusWallet.error || 'Set STANYPAW_PAY_API_KEY or NEXUS_API_KEY in Settings → Secrets.'}
                  </span>
                ) : nexusWallet?.error ? (
                  <span className="text-rose-300">{nexusWallet.error}</span>
                ) : (
                  'Syncing live balance from https://nexus.stanyxpro.com…'
                )}
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <span
                className={`px-2.5 py-1 rounded-lg border text-[10px] font-bold uppercase tracking-wider ${
                  nexusWallet?.success
                    ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                    : nexusWallet?.configured === false ||
                        (nexusWallet?.error || '').toLowerCase().includes('api key')
                      ? 'bg-amber-500/15 border-amber-500/35 text-amber-300'
                      : 'bg-white/5 border-white/10 text-[#9CA3AF]'
                }`}
              >
                {nexusWallet?.success
                  ? 'Main Gateway Live'
                  : nexusWallet?.configured === false
                    ? 'Key Needed'
                    : (nexusWallet?.error || '').toLowerCase().includes('api key')
                      ? 'Key Error'
                      : loadingWallet
                        ? 'Checking'
                        : 'Offline'}
              </span>
              <button
                type="button"
                onClick={() => void loadNexusWallet()}
                disabled={loadingWallet}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 text-xs font-semibold text-emerald-200 transition-colors disabled:opacity-50"
                title="Refresh Nexus StunPay Wallet Balance"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingWallet ? 'animate-spin' : ''}`} />
                Refresh
              </button>
            </div>
          </div>

          <div className="relative pt-3 border-t border-white/10 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#9CA3AF]">
            <span>
              Provider: <strong className="text-white">{nexusWallet?.provider || 'Stanypaw Pay Tanzania'}</strong>
            </span>
            <span>
              Payouts recorded: <strong className="text-emerald-300 font-mono">{nexusWallet?.payoutsCount ?? 0}</strong>
              {nexusWallet?.checkedAt && (
                <> · Updated {new Date(nexusWallet.checkedAt).toLocaleTimeString()}</>
              )}
            </span>
          </div>
        </div>

        {/* Big Income Card */}
        <div className="rounded-2xl bg-gradient-to-br from-[#1C2029] via-[#161B22] to-[#1F1B12] border border-amber-400/30 p-5 sm:p-6 shadow-xl relative overflow-hidden flex flex-col justify-between gap-4">
          <div className="absolute top-0 right-0 w-64 h-64 bg-amber-400/5 rounded-full blur-3xl pointer-events-none" />
          <div className="relative flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div className="min-w-0">
              <p className="text-xs font-bold text-amber-400 uppercase tracking-widest flex items-center gap-1.5">
                <Wallet className="w-4 h-4 shrink-0" />
                Total Marketplace Revenue ({currency.code})
              </p>
              <h2 className="text-2xl sm:text-4xl font-extrabold text-white font-mono-nums mt-1 break-words">
                {formatMoney(totalIncomeUsd, currencyCode)}
              </h2>
              <p className="text-xs text-[#9CA3AF] mt-1">
                Estimated platform share ({defaultCommissionPct}%):{' '}
                <span className="text-emerald-400 font-mono font-semibold">
                  {formatMoney(platformFeeUsd, currencyCode)}
                </span>
              </p>
            </div>
            <div className="flex items-center gap-2 bg-amber-400/10 border border-amber-400/30 px-4 py-2.5 rounded-xl shrink-0">
              <TrendingUp className="w-5 h-5 text-amber-400 shrink-0" />
              <div>
                <p className="text-[10px] text-[#9CA3AF]">Active Currency</p>
                <p className="text-xs font-bold text-amber-300">
                  {currency.name} ({currency.symbol})
                </p>
              </div>
            </div>
          </div>
          <div className="relative pt-3 border-t border-white/10 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#9CA3AF]">
            <span>All other gateways disconnected · Exclusive to Nexus StunPay</span>
            {onNavigateTab && (
              <button
                type="button"
                onClick={() => onNavigateTab('settings')}
                className="text-amber-300 hover:text-amber-200 font-semibold inline-flex items-center gap-1"
              >
                Gateway Settings <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* User Stats Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="p-4 rounded-xl bg-[#13161D] border border-white/10 space-y-2 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs text-[#9CA3AF] font-medium truncate">Registered Users</span>
            <Users className="w-4 h-4 text-emerald-400 shrink-0" />
          </div>
          <p className="text-2xl font-bold text-white font-mono-nums">{loggedInUsers}</p>
          <p className="text-[10px] text-emerald-400 flex items-center gap-1">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
            Active accounts
          </p>
        </div>

        <div className="p-4 rounded-xl bg-[#13161D] border border-white/10 space-y-2 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs text-[#9CA3AF] font-medium truncate">Online Members</span>
            <Wifi className="w-4 h-4 text-blue-400 shrink-0" />
          </div>
          <p className="text-2xl font-bold text-white font-mono-nums">{onlineUsers}</p>
          <p className="text-[10px] text-blue-400">Active sessions</p>
        </div>

        <div className="p-4 rounded-xl bg-[#13161D] border border-white/10 space-y-2 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs text-[#9CA3AF] font-medium truncate">Offline Members</span>
            <WifiOff className="w-4 h-4 text-[#9CA3AF] shrink-0" />
          </div>
          <p className="text-2xl font-bold text-white font-mono-nums">{offlineUsers}</p>
          <p className="text-[10px] text-[#9CA3AF]">Inactive past 24h</p>
        </div>

        <div className="p-4 rounded-xl bg-[#13161D] border border-white/10 space-y-2 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs text-[#9CA3AF] font-medium truncate">VIP Subscribers</span>
            <ShieldCheck className="w-4 h-4 text-amber-400 shrink-0" />
          </div>
          <p className="text-2xl font-bold text-white font-mono-nums">{vipUsers}</p>
          <p className="text-[10px] text-amber-400">Active VIP tier status</p>
        </div>
      </div>

      {/* Catalog & Revenue Breakdown Cards (Replaces Graph) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="p-4 rounded-xl bg-[#13161D] border border-white/10 space-y-2 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs text-[#9CA3AF] truncate">Total Downloads</span>
            <Download className="w-4 h-4 text-emerald-400 shrink-0" />
          </div>
          <p className="text-2xl font-bold text-white font-mono-nums">
            {totalDownloads.toLocaleString()}
          </p>
          <p className="text-[10px] text-[#9CA3AF]">Across {allApps.length} listed APKs</p>
        </div>

        <div className="p-4 rounded-xl bg-[#13161D] border border-white/10 space-y-2 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs text-[#9CA3AF] truncate">Paid vs Free APKs</span>
            <Package className="w-4 h-4 text-blue-400 shrink-0" />
          </div>
          <p className="text-2xl font-bold text-white font-mono-nums">
            {paidAppsCount} <span className="text-sm text-[#9CA3AF] font-normal">/ {freeAppsCount}</span>
          </p>
          <p className="text-[10px] text-blue-400">
            Avg paid price: {formatMoney(avgPriceUsd, currencyCode)}
          </p>
        </div>

        <div className="p-4 rounded-xl bg-[#13161D] border border-white/10 space-y-2 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs text-[#9CA3AF] truncate">Moderation Queue</span>
            <Clock className="w-4 h-4 text-amber-400 shrink-0" />
          </div>
          <p className="text-2xl font-bold text-white font-mono-nums">{pendingCount}</p>
          <div className="flex flex-wrap items-center gap-2 text-[10px]">
            <span className="text-emerald-400 inline-flex items-center gap-1">
              <CheckCircle2 className="w-3 h-3" /> {approvedCount} live
            </span>
            <span className="text-red-400 inline-flex items-center gap-1">
              <AlertTriangle className="w-3 h-3" /> {suspendedCount} suspended
            </span>
          </div>
        </div>

        <div className="p-4 rounded-xl bg-[#13161D] border border-white/10 space-y-2 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs text-[#9CA3AF] truncate">Active Sellers</span>
            <Store className="w-4 h-4 text-purple-400 shrink-0" />
          </div>
          <p className="text-2xl font-bold text-white font-mono-nums">{totalSellers}</p>
          <p className="text-[10px] text-purple-300">
            Seller cut: {defaultCommissionPct}% platform
          </p>
        </div>
      </div>

      {/* Lower Related Content Cards Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-6">
        {/* Top Performing Products Card */}
        <div className="p-5 rounded-2xl bg-[#13161D] border border-white/10 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <Award className="w-4 h-4 text-amber-400 shrink-0" />
              <h3 className="text-sm font-bold text-white truncate">Top Performing Products</h3>
            </div>
            {onNavigateTab && (
              <button
                type="button"
                onClick={() => onNavigateTab('upload')}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-400 hover:text-emerald-300 whitespace-nowrap shrink-0"
              >
                Manage APKs
                <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {topApps.length === 0 ? (
            <p className="py-6 text-center text-xs text-[#9CA3AF]">No products published yet.</p>
          ) : (
            <div className="space-y-2.5">
              {topApps.map((app, index) => (
                <div
                  key={app.id}
                  className="p-3 rounded-xl bg-[#1A1F2B] border border-white/5 flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="w-7 h-7 rounded-lg bg-amber-400/15 border border-amber-400/30 flex items-center justify-center text-xs font-bold text-amber-300 shrink-0">
                      #{index + 1}
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-white truncate">{app.title}</p>
                      <p className="text-[10px] text-[#9CA3AF] truncate">
                        {(app.downloadCount || 0).toLocaleString()} downloads · {app.category}
                      </p>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-xs font-mono font-bold text-emerald-400">
                      {app.priceUsd && app.priceUsd > 0
                        ? formatMoney(app.priceUsd * (app.downloadCount || 0), currencyCode)
                        : 'FREE'}
                    </p>
                    <p className="text-[10px] text-[#9CA3AF] font-mono">
                      {app.priceUsd && app.priceUsd > 0
                        ? `${formatMoney(app.priceUsd, currencyCode)} ea`
                        : 'No charge'}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Recent Accounts & Quick Settings Card */}
        <div className="p-5 rounded-2xl bg-[#13161D] border border-white/10 space-y-4 flex flex-col justify-between">
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <Users className="w-4 h-4 text-emerald-400 shrink-0" />
                <h3 className="text-sm font-bold text-white truncate">Recent Registered Accounts</h3>
              </div>
              {onNavigateTab && (
                <button
                  type="button"
                  onClick={() => onNavigateTab('users')}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-400 hover:text-emerald-300 whitespace-nowrap shrink-0"
                >
                  View All
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {adminUsers.length > 0 && (
              <div className="space-y-2 pb-2 border-b border-white/10">
                {adminUsers.map((admin) => (
                  <div
                    key={admin.uid}
                    className="p-3 rounded-xl bg-gradient-to-r from-[#241E0F] to-[#1A1F2B] border border-amber-400/40 flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Crown className="w-4 h-4 text-amber-300 shrink-0" />
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-white truncate">
                          {admin.displayName || admin.username || 'Administrator'}
                        </p>
                        <p className="text-[10px] text-amber-200/80 truncate">{admin.email || admin.uid}</p>
                      </div>
                    </div>
                    <span className="px-2 py-0.5 rounded-md bg-amber-400/20 border border-amber-400/35 text-[10px] font-bold text-amber-200 uppercase tracking-wider shrink-0">
                      Admin · Platinum VIP
                    </span>
                  </div>
                ))}
              </div>
            )}

            {recentUsers.length === 0 ? (
              <p className="py-6 text-center text-xs text-[#9CA3AF]">No regular accounts yet.</p>
            ) : (
              <div className="space-y-2">
                {recentUsers.map((u) => {
                  const isSuspended = (u as unknown as { status?: string }).status === 'suspended';
                  return (
                    <div
                      key={u.uid}
                      className="p-3 rounded-xl bg-[#1A1F2B] border border-white/5 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-white truncate">
                          {u.displayName || u.username || 'Member'}
                        </p>
                        <p className="text-[10px] text-[#9CA3AF] truncate">{u.email || u.uid}</p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="px-2 py-0.5 rounded-md bg-white/5 text-[10px] text-[#D1D5DB] capitalize font-medium">
                          {u.role || 'user'}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-md text-[10px] font-semibold ${
                            isSuspended
                              ? 'bg-red-500/15 text-red-400'
                              : 'bg-emerald-500/15 text-emerald-400'
                          }`}
                        >
                          {isSuspended ? 'Suspended' : 'Active'}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {onNavigateTab && (
            <button
              type="button"
              onClick={() => onNavigateTab('settings')}
              className="w-full py-2.5 px-4 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold text-white transition-colors flex items-center justify-center gap-2"
            >
              <Sliders className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              <span>Open Full Platform Settings ({currency.code} · {defaultCommissionPct}% Cut)</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
