import React, { useState, useMemo } from 'react';
import {
  CreditCard,
  CheckCircle2,
  XCircle,
  RefreshCw,
  Search,
  Filter,
  Shield,
  Zap,
  Smartphone,
  Wallet,
  Landmark,
  ArrowLeft,
  Check,
  AlertCircle,
  Eye,
  EyeOff,
  Sliders,
  Radio,
} from 'lucide-react';
import { usePaymentMethodsManager } from '../../lib/paymentMethodsService';
import { PaymentMethodIcon } from '../PaymentMethodIcons';
import type { PaymentMethodOption } from '../../lib/paymentMethods';

interface AdminPaymentMethodsTabProps {
  onBack?: () => void;
}

export function AdminPaymentMethodsTab({ onBack }: AdminPaymentMethodsTabProps) {
  const {
    allMethods,
    disabledSet,
    toggleMethod,
    setMethodEnabled,
    enableAll,
    counts,
    isSyncing,
    error,
    lastSynced,
  } = usePaymentMethodsManager();

  const [searchQuery, setSearchQuery] = useState('');
  const [filterType, setFilterType] = useState<'all' | 'gateways' | 'cards' | 'carriers' | 'active' | 'deactivated'>('all');
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [feedbackNotice, setFeedbackNotice] = useState<string>('');

  const toggleableDisabledCount = useMemo(
    () => allMethods.filter((m) => !m.disconnected && disabledSet.has(m.id)).length,
    [allMethods, disabledSet]
  );

  // Handle card click to toggle
  const handleToggle = async (method: PaymentMethodOption & { isCarrier?: boolean; enabled: boolean }) => {
    setTogglingId(method.id);
    const willBeEnabled = !method.enabled;
    try {
      await toggleMethod(method.id);
      setFeedbackNotice(
        willBeEnabled
          ? `Enabled "${method.fullName}" — now active and selectable by customers in market checkout.`
          : `Deactivated "${method.fullName}" — now grayed out as "Deactive" on market checkout pages.`
      );
      setTimeout(() => setFeedbackNotice(''), 4500);
    } catch {
      // Error handled by hook
    } finally {
      setTogglingId(null);
    }
  };

  const filteredMethods = useMemo(() => {
    return allMethods.filter((method) => {
      // Filter by type
      if (filterType === 'gateways' && method.isCarrier) return false;
      if (filterType === 'cards' && method.kind !== 'card') return false;
      if (filterType === 'carriers' && !method.isCarrier) return false;
      if (filterType === 'active' && method.disabled) return false;
      if (filterType === 'deactivated' && !method.disabled) return false;

      // Filter by search
      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase().trim();
      return (
        method.fullName.toLowerCase().includes(q) ||
        method.shortName.toLowerCase().includes(q) ||
        method.providerValue.toLowerCase().includes(q) ||
        method.subtitle.toLowerCase().includes(q) ||
        method.badgeText.toLowerCase().includes(q)
      );
    });
  }, [allMethods, filterType, searchQuery]);

  return (
    <div className="space-y-6 pb-12">
      {/* Top Header Card */}
      <div className="p-6 rounded-2xl bg-[#141824] border border-white/10 shadow-xl space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            {onBack && (
              <button
                type="button"
                onClick={onBack}
                className="p-2 rounded-xl bg-white/5 hover:bg-white/10 text-[#9CA3AF] hover:text-white transition-colors"
                title="Go back"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
            )}
            <div className="w-11 h-11 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400 shrink-0">
              <CreditCard className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-2.5">
                <h1 className="text-xl font-bold text-white tracking-tight">Payment Method Manager</h1>
                <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-400 text-[10px] font-bold uppercase tracking-wider border border-emerald-500/30 flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                  Live Auto-Refresh
                </span>
              </div>
              <p className="text-xs text-[#9CA3AF] mt-0.5">
                Switch payment methods between Active and Deactivated. Changes sync automatically in real-time across the app without page reload.
              </p>
            </div>
          </div>

          {/* Quick Actions & Sync status */}
          <div className="flex items-center gap-2 self-start md:self-auto">
            <button
              type="button"
              onClick={enableAll}
              disabled={isSyncing || toggleableDisabledCount === 0}
              className="px-3.5 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-xs font-semibold text-white border border-white/10 disabled:opacity-40 disabled:cursor-not-allowed transition-colors flex items-center gap-2"
              title="Enable all toggleable methods"
            >
              <CheckCircle2 className="w-4 h-4 text-emerald-400" />
              <span>Enable All ({allMethods.filter((m) => !m.disconnected).length})</span>
            </button>
          </div>
        </div>

        {/* Stats Row */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2">
          <div className="p-3 rounded-xl bg-[#181D2A] border border-white/5">
            <p className="text-[10px] font-bold text-[#9CA3AF] uppercase tracking-wider">Total Methods</p>
            <p className="text-xl font-bold text-white mt-0.5 font-mono">{counts.total}</p>
          </div>

          <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/20">
            <p className="text-[10px] font-bold text-emerald-400 uppercase tracking-wider">Active (Enabled)</p>
            <p className="text-xl font-bold text-emerald-300 mt-0.5 font-mono">{counts.active}</p>
          </div>

          <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/20">
            <p className="text-[10px] font-bold text-rose-400 uppercase tracking-wider">Deactivated</p>
            <p className="text-xl font-bold text-rose-300 mt-0.5 font-mono">{counts.disabled}</p>
          </div>

          <div className="p-3 rounded-xl bg-[#181D2A] border border-white/5 flex flex-col justify-between">
            <p className="text-[10px] font-bold text-[#9CA3AF] uppercase tracking-wider">Sync State</p>
            <div className="flex items-center gap-1.5 text-xs text-emerald-400 font-medium">
              <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
              <span>{isSyncing ? 'Updating Server...' : 'Real-time Live'}</span>
            </div>
          </div>
        </div>

        <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/25 text-xs text-amber-200 flex items-center gap-2">
          <Shield className="w-4 h-4 text-amber-400 shrink-0" />
          <span>
            Main Live Gateway: <strong className="text-white">Nexus StunPay (https://nexus.stanyxpro.com)</strong>. Toggle <strong className="text-white">Visa / Mastercard</strong> and mobile carriers on/off below — changes sync immediately across checkout modals. Live card settlement still requires a connected card processor API key.
          </span>
        </div>

        {/* Notice Banner */}
        {feedbackNotice && (
          <div className="p-3 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-xs text-emerald-200 flex items-center gap-2 animate-fadeIn">
            <Check className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>{feedbackNotice}</span>
          </div>
        )}

        {error && (
          <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/30 text-xs text-rose-200 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
            <span>{error}</span>
          </div>
        )}
      </div>

      {/* Filter and Search Bar */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 p-3 rounded-2xl bg-[#141824] border border-white/10">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[#9CA3AF] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search payment methods (e.g. Nexus, M-Pesa, Airtel, Yas)..."
            className="w-full pl-9 pr-3 py-2 rounded-xl bg-[#181D2A] border border-white/10 text-xs text-white placeholder-[#6B7280] outline-none focus:border-emerald-500/50"
          />
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0">
          {(
            [
              { id: 'all', label: 'All Methods' },
              { id: 'gateways', label: 'Main Gateways' },
              { id: 'cards', label: 'Cards' },
              { id: 'carriers', label: 'Mobile Money STK' },
              { id: 'active', label: `Active (${counts.active})` },
              { id: 'deactivated', label: `Deactivated (${counts.disabled})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilterType(tab.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
                filterType === tab.id
                  ? 'bg-emerald-500 text-[#0D0F13]'
                  : 'bg-white/5 text-[#9CA3AF] hover:text-white hover:bg-white/10'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Payment Methods Cards Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {filteredMethods.map((method) => {
          const isDisconnected = Boolean(method.disconnected);
          const isEnabled = !isDisconnected && method.enabled;
          const isToggling = togglingId === method.id;

          return (
            <div
              key={method.id}
              onClick={() => {
                if (!isDisconnected) void handleToggle(method);
              }}
              role="button"
              aria-disabled={isDisconnected}
              tabIndex={isDisconnected ? -1 : 0}
              onKeyDown={(e) => {
                if (!isDisconnected && (e.key === 'Enter' || e.key === ' ')) {
                  e.preventDefault();
                  void handleToggle(method);
                }
              }}
              className={`group relative p-5 rounded-2xl border text-left transition-all duration-200 flex flex-col justify-between select-none ${
                isDisconnected
                  ? 'bg-[#101219] border-white/5 opacity-55 grayscale cursor-not-allowed'
                  : isEnabled
                    ? 'bg-[#181D2B] border-emerald-500/30 hover:border-emerald-500/60 shadow-lg hover:shadow-emerald-500/5 cursor-pointer'
                    : 'bg-[#12151E] border-white/5 hover:border-white/15 opacity-70 hover:opacity-90 cursor-pointer'
              }`}
            >
              {/* Card Header: Icon, Badge, and Status Indicator */}
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <PaymentMethodIcon
                      kind={method.kind}
                      mobileBrand={method.mobileBrand}
                      iconSrc={method.iconSrc}
                      iconCircle={method.iconCircle}
                      iconScale={method.iconScale}
                      size="md"
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <h2 className="text-sm font-bold text-white truncate group-hover:text-emerald-300 transition-colors">
                          {method.fullName}
                        </h2>
                      </div>
                      <p className="text-[11px] text-[#9CA3AF] truncate mt-0.5">
                        {method.subtitle}
                      </p>
                    </div>
                  </div>

                  {/* Status Badge */}
                  <span
                    className={`px-2.5 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider shrink-0 border flex items-center gap-1.5 ${
                      isDisconnected
                        ? 'bg-zinc-900 text-zinc-500 border-zinc-800'
                        : isEnabled
                          ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
                          : 'bg-zinc-800 text-zinc-400 border-zinc-700'
                    }`}
                  >
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        isDisconnected ? 'bg-zinc-600' : isEnabled ? 'bg-emerald-400 animate-pulse' : 'bg-zinc-500'
                      }`}
                    />
                    {isDisconnected ? 'Disconnected' : isEnabled ? 'Active' : 'Deactive'}
                  </span>
                </div>

                {/* Method Badges & Ending Hint */}
                <div className="flex items-center gap-2 mt-3 pt-3 border-t border-white/5 text-[11px]">
                  <span className="px-2 py-0.5 rounded-md bg-white/5 text-[#D1D5DB] font-medium text-[10px]">
                    {method.badgeText}
                  </span>
                  <span className="text-[#6B7280]">·</span>
                  <span className="text-[#9CA3AF] text-[11px] truncate">
                    {method.isCarrier ? 'Mobile Carrier' : 'Primary Gateway'} ({method.endingHint})
                  </span>
                </div>
              </div>

              {/* Bottom Interactive Switch Section */}
              <div className="mt-4 pt-4 border-t border-white/10 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-white flex items-center gap-1.5">
                    {isDisconnected ? (
                      <span className="text-zinc-500 flex items-center gap-1">
                        <XCircle className="w-3.5 h-3.5" />
                        Gateway Disconnected
                      </span>
                    ) : isEnabled ? (
                      <span className="text-rose-400 flex items-center gap-1 hover:underline">
                        <XCircle className="w-3.5 h-3.5" />
                        Click to Disable
                      </span>
                    ) : (
                      <span className="text-emerald-400 flex items-center gap-1 hover:underline">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Click to Enable
                      </span>
                    )}
                  </p>
                  <p className="text-[10px] text-[#9CA3AF] truncate mt-0.5">
                    {isDisconnected
                      ? 'Routed exclusively through Nexus StunPay (nexus.stanyxpro.com)'
                      : isEnabled
                        ? 'Live on market checkout pages'
                        : 'Disabled: Grayed out and unselectable on market pages'}
                  </p>
                </div>

                {/* Switch Graphic */}
                <div
                  aria-label={isDisconnected ? `${method.fullName} disconnected` : isEnabled ? `Disable ${method.fullName}` : `Enable ${method.fullName}`}
                  className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors duration-200 ease-in-out p-0.5 ${
                    isDisconnected ? 'bg-zinc-800' : isEnabled ? 'bg-emerald-500' : 'bg-zinc-700'
                  }`}
                >
                  <span
                    className={`inline-block h-5 w-5 transform rounded-full bg-white shadow-md transition duration-200 ease-in-out ${
                      isEnabled ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  />
                </div>
              </div>

              {/* In-flight loading overlay */}
              {isToggling && (
                <div className="absolute inset-0 bg-black/50 backdrop-blur-[1px] rounded-2xl flex items-center justify-center gap-2 text-xs font-semibold text-white">
                  <RefreshCw className="w-4 h-4 animate-spin text-emerald-400" />
                  <span>Updating...</span>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {filteredMethods.length === 0 && (
        <div className="p-12 text-center rounded-2xl bg-[#141824] border border-white/10 space-y-3">
          <CreditCard className="w-10 h-10 text-[#6B7280] mx-auto" />
          <h2 className="text-base font-bold text-white">No Payment Methods Found</h2>
          <p className="text-xs text-[#9CA3AF] max-w-sm mx-auto">
            No methods match your search query &ldquo;{searchQuery}&rdquo;. Clear your search or reset filters to view all available payment methods.
          </p>
          <button
            type="button"
            onClick={() => {
              setSearchQuery('');
              setFilterType('all');
            }}
            className="px-4 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-xs font-semibold text-white transition-colors"
          >
            Clear Filters
          </button>
        </div>
      )}
    </div>
  );
}
