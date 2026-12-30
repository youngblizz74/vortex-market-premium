import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  CalendarClock,
  Check,
  CreditCard,
  History,
  RefreshCw,
  ShieldCheck,
  ShoppingBag,
  Tag,
  XCircle,
} from 'lucide-react';
import type {
  VipEligibilitySettings,
  VipMembership,
  VipMembershipEvent,
  VipMembershipPayment,
  VipMembershipStatus,
  VipPlan,
} from '../types/marketplace';
import { evaluateMembershipState, TIER_LABEL } from '../lib/vipEngine';
import { toggleVipAutoRenewOrCancel } from '../lib/vipService';
import { formatDate } from '../lib/format';
import { usePreferences } from '../contexts/PreferencesContext';

interface VipMembershipDashboardProps {
  membership: VipMembership | null;
  plans: VipPlan[];
  settings: VipEligibilitySettings;
  payments: VipMembershipPayment[];
  events: VipMembershipEvent[];
  isSeller: boolean;
  stats?: {
    vipProductsCount: number;
    activeOffersCount: number;
    vipOrdersCount: number;
    totalSavingsUsd: number;
  };
  onSelectPlanToCheckout: (plan: VipPlan) => void;
  onMembershipUpdated: (next: VipMembership) => void;
  onOpenSupport: () => void;
  onJumpToSection?: (section: 'exclusive' | 'offers' | 'home') => void;
  onOpenOrders?: () => void;
}

const STATUS_DISPLAY: Record<VipMembershipStatus, { label: string; cls: string }> = {
  not_member: { label: 'Inactive', cls: 'text-[#AAA18E]' },
  pending_payment: { label: 'Pending Payment', cls: 'text-amber-300' },
  payment_verification: { label: 'Verifying Payment', cls: 'text-amber-300' },
  active: { label: 'Active', cls: 'text-[#D4AF37]' },
  expiring_soon: { label: 'Expiring Soon', cls: 'text-amber-300' },
  expired: { label: 'Expired', cls: 'text-red-400' },
  renewal_pending: { label: 'Renewal Pending', cls: 'text-amber-300' },
  cancelled: { label: 'Cancelled', cls: 'text-[#AAA18E]' },
  suspended: { label: 'Suspended', cls: 'text-red-400' },
  payment_failed: { label: 'Payment Failed', cls: 'text-red-400' },
};

export function VipMembershipDashboard({
  membership,
  plans,
  settings,
  payments,
  events,
  isSeller,
  stats,
  onSelectPlanToCheckout,
  onMembershipUpdated,
  onOpenSupport,
  onJumpToSection,
  onOpenOrders,
}: VipMembershipDashboardProps) {
  const { formatPrice, platformSettings } = usePreferences();
  const vipMasterActive = platformSettings.enableVipSubscriptions !== false;
  const [busyAction, setBusyAction] = useState(false);
  const [showTerms, setShowTerms] = useState(false);
  const [actionNotice, setActionNotice] = useState('');

  const evalState = useMemo(
    () => evaluateMembershipState(membership, settings, Date.now()),
    [membership, settings]
  );

  const currentPlan = useMemo(
    () => (membership ? plans.find((p) => p.id === membership.planId || p.tier === membership.tier) || null : null),
    [membership, plans]
  );

  const statusMeta = STATUS_DISPLAY[evalState.effectiveStatus];

  const handleToggleAutoRenew = async () => {
    if (!membership || busyAction) return;
    setBusyAction(true);
    setActionNotice('');
    try {
      const updated = await toggleVipAutoRenewOrCancel({
        membership,
        action: membership.autoRenew ? 'disable_autorenew' : 'enable_autorenew',
      });
      onMembershipUpdated(updated);
      setActionNotice(updated.autoRenew ? 'Auto-renewal enabled.' : 'Auto-renewal disabled.');
    } finally {
      setBusyAction(false);
    }
  };

  const handleCancelMembership = async () => {
    if (!membership || busyAction) return;
    setBusyAction(true);
    setActionNotice('');
    try {
      const updated = await toggleVipAutoRenewOrCancel({
        membership,
        action: 'cancel',
      });
      onMembershipUpdated(updated);
      setActionNotice('Auto-renewal cancelled. Paid access continues until expiry.');
    } finally {
      setBusyAction(false);
    }
  };

  const countdownLabel =
    !membership || !evalState.isActiveVip
      ? evalState.effectiveStatus === 'expired'
        ? 'Expired'
        : 'Inactive'
      : evalState.hoursRemaining < 24
        ? 'Less than 24 hours remaining'
        : `${evalState.daysRemaining} ${evalState.daysRemaining === 1 ? 'day' : 'days'} remaining`;

  return (
    <div className="space-y-8">
      {/* Large Digital Membership Card + Real Stats */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-7 bg-gradient-to-br from-[#1A1710] via-[#121212] to-[#080808] border border-[#D4AF37]/30 rounded-2xl p-6 sm:p-8 flex flex-col justify-between gap-8 relative overflow-hidden">
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_top_right,rgba(212,175,55,0.14),transparent_55%)]" />
          <div className="relative flex items-start justify-between gap-4">
            <div>
              <p className="text-[11px] font-semibold tracking-[0.2em] uppercase text-[#D4AF37]">
                Vortex VIP
              </p>
              <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[#F8F4E8] mt-1">
                {membership && evalState.tier ? TIER_LABEL[evalState.tier] : 'Standard Account'}
              </h2>
            </div>
            <span className={`text-xs font-semibold ${statusMeta.cls}`}>
              {statusMeta.label}
              {evalState.inGracePeriod ? ' (Grace Period)' : ''}
            </span>
          </div>

          {membership ? (
            <div className="relative space-y-5">
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 text-xs">
                <div>
                  <p className="text-[#AAA18E]">Member</p>
                  <p className="text-[#F8F4E8] font-medium mt-1 truncate">{membership.displayName}</p>
                </div>
                <div>
                  <p className="text-[#AAA18E]">Activated</p>
                  <p className="font-mono-nums text-[#F8F4E8] mt-1">
                    {new Date(membership.activatedAtMs).toLocaleDateString()}
                  </p>
                </div>
                <div>
                  <p className="text-[#AAA18E]">Expires</p>
                  <p className="font-mono-nums text-[#F4E2A1] mt-1">
                    {new Date(membership.expiresAtMs).toLocaleDateString()}
                  </p>
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[#AAA18E] tabular-nums">{countdownLabel}</span>
                  <span className="font-mono-nums text-[#F8F4E8] tabular-nums">{evalState.progressPct}%</span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-white/[0.08] overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-[#2FB86E] via-[#D4AF37] to-[#F4E2A1] transition-all duration-300"
                    style={{ width: `${evalState.progressPct}%` }}
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/[0.08] text-[11px] text-[#AAA18E]">
                <span className="font-mono-nums">ID: {membership.lastPaymentId.slice(0, 18)}</span>
                <span>{isSeller ? 'VIP Seller Rate Active' : 'VIP Buyer Member'}</span>
              </div>
            </div>
          ) : (
            <p className="relative text-sm text-[#AAA18E]">
              Activate a membership plan to unlock verified privileges, exclusive pricing, and priority releases.
            </p>
          )}
        </div>

        {/* Real Statistics Column */}
        <div className="lg:col-span-5 grid grid-cols-2 gap-4">
          <div className="p-5 rounded-2xl bg-[#121212] border border-white/[0.07] flex flex-col justify-between">
            <p className="text-xs text-[#AAA18E]">VIP Products</p>
            <p className="font-mono-nums text-2xl sm:text-3xl font-semibold text-[#F8F4E8] mt-3 tabular-nums">
              {stats?.vipProductsCount ?? 0}
            </p>
          </div>
          <div className="p-5 rounded-2xl bg-[#121212] border border-white/[0.07] flex flex-col justify-between">
            <p className="text-xs text-[#AAA18E]">Active Offers</p>
            <p className="font-mono-nums text-2xl sm:text-3xl font-semibold text-[#D4AF37] mt-3 tabular-nums">
              {stats?.activeOffersCount ?? 0}
            </p>
          </div>
          <div className="p-5 rounded-2xl bg-[#121212] border border-white/[0.07] flex flex-col justify-between">
            <p className="text-xs text-[#AAA18E]">VIP Orders</p>
            <p className="font-mono-nums text-2xl sm:text-3xl font-semibold text-[#F8F4E8] mt-3 tabular-nums">
              {stats?.vipOrdersCount ?? 0}
            </p>
          </div>
          <div className="p-5 rounded-2xl bg-[#121212] border border-white/[0.07] flex flex-col justify-between">
            <p className="text-xs text-[#AAA18E]">Verified Savings</p>
            <p className="font-mono-nums text-2xl sm:text-3xl font-semibold text-[#F4E2A1] mt-3 tabular-nums">
              {formatPrice(stats?.totalSavingsUsd ?? 0)}
            </p>
          </div>
        </div>
      </div>

      {/* Status Warnings */}
      {evalState.effectiveStatus === 'suspended' && (
        <div className="p-4 rounded-xl bg-red-950/30 border border-red-400/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 text-xs text-red-200">
            <AlertTriangle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
            <span>
              {membership?.suspendedReason || 'Your membership is currently suspended by an administrator.'}
            </span>
          </div>
          <button
            type="button"
            onClick={onOpenSupport}
            className="px-4 py-2 rounded-lg bg-[#121212] border border-red-400/30 text-xs font-medium text-red-200 hover:bg-red-950/50 shrink-0"
          >
            Contact Support
          </button>
        </div>
      )}

      {evalState.isExpiringSoon && evalState.isActiveVip && currentPlan && (
        <div className="p-4 rounded-xl bg-[#1A1A1A] border border-[#D4AF37]/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 text-xs text-[#D8DFDA]">
            <CalendarClock className="w-4 h-4 text-[#D4AF37] shrink-0 mt-0.5" />
            <span>
              Your Vortex VIP membership expires in{' '}
              <strong className="font-mono-nums text-[#F8F4E8]">{evalState.daysRemaining}</strong>{' '}
              {evalState.daysRemaining === 1 ? 'day' : 'days'}. Renew now to avoid losing access to exclusive offers.
            </span>
          </div>
          <button
            type="button"
            onClick={() => onSelectPlanToCheckout(currentPlan)}
            className="px-4 py-2 rounded-lg bg-[#D4AF37] hover:bg-[#F4E2A1] text-[#080808] text-xs font-semibold shrink-0"
          >
            Renew Now
          </button>
        </div>
      )}

      {/* Quick Actions */}
      <section className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {onJumpToSection && (
          <button
            type="button"
            onClick={() => onJumpToSection('exclusive')}
            className="p-4 rounded-xl bg-[#121212] border border-white/[0.07] hover:border-[#D4AF37]/35 text-left transition-colors group"
          >
            <ShoppingBag className="w-4 h-4 text-[#D4AF37]" />
            <p className="text-xs font-medium text-[#F8F4E8] mt-2.5 flex items-center justify-between">
              Explore VIP Market <ArrowUpRight className="w-3.5 h-3.5 text-[#AAA18E] group-hover:text-[#D4AF37]" />
            </p>
          </button>
        )}
        {onJumpToSection && (
          <button
            type="button"
            onClick={() => onJumpToSection('offers')}
            className="p-4 rounded-xl bg-[#121212] border border-white/[0.07] hover:border-[#D4AF37]/35 text-left transition-colors group"
          >
            <Tag className="w-4 h-4 text-[#D4AF37]" />
            <p className="text-xs font-medium text-[#F8F4E8] mt-2.5 flex items-center justify-between">
              Exclusive Offers <ArrowUpRight className="w-3.5 h-3.5 text-[#AAA18E] group-hover:text-[#D4AF37]" />
            </p>
          </button>
        )}
        {onOpenOrders && (
          <button
            type="button"
            onClick={onOpenOrders}
            className="p-4 rounded-xl bg-[#121212] border border-white/[0.07] hover:border-[#D4AF37]/35 text-left transition-colors group"
          >
            <CreditCard className="w-4 h-4 text-[#D4AF37]" />
            <p className="text-xs font-medium text-[#F8F4E8] mt-2.5 flex items-center justify-between">
              My VIP Orders <ArrowUpRight className="w-3.5 h-3.5 text-[#AAA18E] group-hover:text-[#D4AF37]" />
            </p>
          </button>
        )}
        {currentPlan && (
          <button
            type="button"
            onClick={() => onSelectPlanToCheckout(currentPlan)}
            className="p-4 rounded-xl bg-[#1A1A1A] border border-[#D4AF37]/25 hover:border-[#D4AF37]/50 text-left transition-colors group"
          >
            <RefreshCw className="w-4 h-4 text-[#D4AF37]" />
            <p className="text-xs font-medium text-[#F8F4E8] mt-2.5 flex items-center justify-between">
              Renew Plan <ArrowUpRight className="w-3.5 h-3.5 text-[#D4AF37]" />
            </p>
          </button>
        )}
      </section>

      {/* Active Plan Benefits & Controls */}
      {membership && (
        <section className="rounded-2xl bg-[#121212] border border-white/[0.07] p-6 space-y-5">
          {currentPlan && (
            <div className="space-y-3">
              <h3 className="text-sm font-semibold text-[#F8F4E8]">
                Included {currentPlan.name} Benefits
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs text-[#C4CCC6]">
                {currentPlan.benefits.map((b, idx) => (
                  <div key={idx} className="flex items-start gap-2">
                    <Check className="w-3.5 h-3.5 text-[#D4AF37] shrink-0 mt-0.5" />
                    <span>{b}</span>
                  </div>
                ))}
                {isSeller && (
                  <div className="flex items-start gap-2 text-[#F4E2A1]">
                    <ShieldCheck className="w-3.5 h-3.5 text-[#D4AF37] shrink-0 mt-0.5" />
                    <span>
                      VIP Seller Commission: {settings.vipSellerCommissionRate}% fee ({100 - settings.vipSellerCommissionRate}% payout)
                    </span>
                  </div>
                )}
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-3 pt-4 border-t border-white/[0.07]">
            <button
              type="button"
              disabled={busyAction}
              onClick={handleToggleAutoRenew}
              className="px-4 py-2 rounded-xl bg-[#080808] border border-white/[0.08] hover:border-[#D4AF37]/40 text-xs font-medium text-[#F8F4E8] disabled:opacity-50"
            >
              {membership.autoRenew ? 'Disable Auto-Renew' : 'Enable Auto-Renew'}
            </button>
            {evalState.isActiveVip && evalState.effectiveStatus !== 'cancelled' && (
              <button
                type="button"
                disabled={busyAction}
                onClick={handleCancelMembership}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#080808] border border-red-400/25 hover:bg-red-950/35 text-xs font-medium text-red-300 disabled:opacity-50"
              >
                <XCircle className="w-3.5 h-3.5" />
                Cancel Auto-Renewal
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowTerms((v) => !v)}
              className="text-xs text-[#AAA18E] hover:text-[#D4AF37] underline ml-auto"
            >
              {showTerms ? 'Hide Terms' : 'Membership Terms'}
            </button>
          </div>

          {actionNotice && <p className="text-xs text-[#D4AF37]">{actionNotice}</p>}
          {showTerms && (
            <p className="p-4 rounded-xl bg-[#080808] border border-white/[0.07] text-xs text-[#AAA18E] leading-relaxed">
              {settings.vipTermsText}
            </p>
          )}
        </section>
      )}

      {/* Upgrade / Compare Tiers */}
      <section className="space-y-4">
        <h3 className="text-lg font-semibold text-[#F8F4E8]">Membership Plans</h3>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {plans.map((plan) => {
              const isDeactivated = !vipMasterActive || plan.status !== 'active';
              const isCurrent = membership?.tier === plan.tier && evalState.isActiveVip;
              const monthly = plan.durations.find((d) => d.months === 1 && d.enabled) || plan.durations.find((d) => d.enabled);
              const isRecommended = plan.tier === 'gold';
              return (
                <div
                  key={plan.id}
                  className={`p-6 rounded-2xl flex flex-col justify-between gap-5 border ${
                    isDeactivated
                      ? 'bg-[#121216] border-red-500/35 opacity-85'
                      : isCurrent || isRecommended
                        ? 'bg-[#1A1A1A]/70 border-[#D4AF37]/35'
                        : 'bg-[#121212] border-white/[0.07]'
                  }`}
                >
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <h4 className="text-base font-semibold text-[#F8F4E8]">{plan.name}</h4>
                      {isDeactivated ? (
                        <span className="text-[11px] font-semibold text-red-300">Plan is Deactivated</span>
                      ) : isCurrent ? (
                        <span className="text-[11px] font-medium text-[#D4AF37]">Current</span>
                      ) : isRecommended ? (
                        <span className="text-[11px] font-medium text-[#F4E2A1]">Recommended</span>
                      ) : null}
                    </div>
                    <p className="font-mono-nums text-2xl font-semibold text-[#F8F4E8] tabular-nums">
                      {formatPrice(monthly ? monthly.price : 0)}
                      <span className="text-xs font-normal text-[#AAA18E]"> / {monthly?.months || 1} mo</span>
                    </p>
                    <p className="text-xs text-[#AAA18E] leading-relaxed">{plan.description}</p>
                    <ul className="space-y-1.5 pt-2 border-t border-white/[0.07] text-xs text-[#C4CCC6]">
                      {plan.benefits.slice(0, 4).map((b, i) => (
                        <li key={i} className="flex items-start gap-2">
                          <Check className="w-3.5 h-3.5 text-[#D4AF37] shrink-0 mt-0.5" />
                          <span>{b}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                  <button
                    type="button"
                    disabled={isDeactivated}
                    onClick={() => onSelectPlanToCheckout(plan)}
                    className={`w-full py-2.5 rounded-xl text-xs font-semibold transition-colors ${
                      isDeactivated
                        ? 'bg-white/10 text-[#9CA3AF] cursor-not-allowed'
                        : isCurrent || isRecommended
                          ? 'bg-[#D4AF37] hover:bg-[#F4E2A1] text-[#080808]'
                          : 'bg-[#080808] border border-white/[0.1] hover:border-[#D4AF37]/40 text-[#F8F4E8]'
                    }`}
                  >
                    {isDeactivated
                      ? 'Plan Deactivated'
                      : isCurrent
                        ? 'Extend / Renew'
                        : `Select ${plan.name}`}
                  </button>
                </div>
              );
            })}
        </div>
      </section>

      {/* Billing History & Activity Log */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 rounded-2xl bg-[#121212] border border-white/[0.07] p-6 space-y-4">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#F8F4E8]">
            <CreditCard className="w-4 h-4 text-[#D4AF37]" />
            Payment History
          </div>
          {payments.length === 0 ? (
            <p className="text-xs text-[#AAA18E] py-6">No membership payments recorded yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-white/[0.07] text-[#AAA18E]">
                  <tr>
                    <th className="pb-2.5 pr-3 font-medium">Plan</th>
                    <th className="pb-2.5 pr-3 font-medium">Reference</th>
                    <th className="pb-2.5 pr-3 font-medium">Amount</th>
                    <th className="pb-2.5 pr-3 font-medium">Status</th>
                    <th className="pb-2.5 font-medium text-right">Date</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.05]">
                  {payments.map((p) => (
                    <tr key={p.id}>
                      <td className="py-3 pr-3 text-[#F8F4E8]">{p.planName} ({p.durationMonths}m)</td>
                      <td className="py-3 pr-3 font-mono-nums text-[#AAA18E]">{p.transactionRef.slice(0, 12)}</td>
                      <td className="py-3 pr-3 font-mono-nums text-[#F8F4E8] tabular-nums">{formatPrice(p.totalAmount)}</td>
                      <td className={`py-3 pr-3 capitalize ${p.status === 'succeeded' ? 'text-[#D4AF37]' : p.status === 'failed' ? 'text-red-400' : 'text-amber-300'}`}>
                        {p.status}
                      </td>
                      <td className="py-3 font-mono-nums text-[#AAA18E] text-right">{formatDate(p.createdAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="lg:col-span-5 rounded-2xl bg-[#121212] border border-white/[0.07] p-6 space-y-4">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#F8F4E8]">
            <History className="w-4 h-4 text-[#D4AF37]" />
            Membership Activity
          </div>
          {events.length === 0 ? (
            <p className="text-xs text-[#AAA18E] py-6">Membership lifecycle events appear here.</p>
          ) : (
            <div className="divide-y divide-white/[0.05] max-h-72 overflow-y-auto">
              {events.map((ev) => (
                <div key={ev.id} className="py-3 space-y-0.5">
                  <div className="flex items-baseline justify-between gap-2 text-xs">
                    <span className="font-medium text-[#F8F4E8] capitalize">{ev.eventType.replace('_', ' ')}</span>
                    <span className="font-mono-nums text-[10px] text-[#AAA18E]">{formatDate(ev.createdAt)}</span>
                  </div>
                  <p className="text-xs text-[#AAA18E] leading-relaxed">{ev.summary}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
