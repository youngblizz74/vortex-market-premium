import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CalendarClock,
  Check,
  Clock,
  Coins,
  Crown,
  Download,
  Flame,
  Gift,
  HeadphonesIcon,
  Layers,
  Loader2,
  Lock,
  PackageCheck,
  Percent,
  ShieldCheck,
  Sparkles,
  Tag,
  Unlock,
} from 'lucide-react';
import vipVaultHero from '../assets/images/vip_vault_hero_1797899928715.jpg';
import { CustomSelect } from './admin/CustomSelect';
import type {
  AppEntry,
  UnlockedAppRecord,
  UserPrivate,
  UserRewardsSummary,
  VipCampaign,
  VipEligibilitySettings,
  VipMembership,
  VipMembershipEvent,
  VipMembershipPayment,
  VipOffer,
  VipOrder,
  VipPlan,
  VipRedemption,
  VipSupportTicket,
} from '../types/marketplace';
import {
  computeOfferLifecycleStatus,
  evaluateMembershipState,
  resolveAppVipAccess,
  TIER_LABEL,
} from '../lib/vipEngine';
import { createVipSupportTicket } from '../lib/vipService';
import { AppIcon } from './AppIcon';
import { VipCheckoutModal } from './VipCheckoutModal';
import { VipMembershipDashboard } from './VipMembershipDashboard';
import { formatDate } from '../lib/format';
import { usePreferences } from '../contexts/PreferencesContext';

type VipSectionId =
  | 'home'
  | 'exclusive'
  | 'offers'
  | 'flash'
  | 'early'
  | 'collections'
  | 'bundles'
  | 'tokens'
  | 'benefits'
  | 'support';

interface VipMarketViewProps {
  apps: AppEntry[];
  user: UserPrivate | null;
  isSeller: boolean;
  rewards: UserRewardsSummary | null;
  unlockedIds: Set<string>;
  plans: VipPlan[];
  settings: VipEligibilitySettings;
  offers: VipOffer[];
  campaigns: VipCampaign[];
  membership: VipMembership | null;
  payments: VipMembershipPayment[];
  events: VipMembershipEvent[];
  orders: VipOrder[];
  redemptions: VipRedemption[];
  supportTickets: VipSupportTicket[];
  onBack: () => void;
  onSelectApp: (app: AppEntry) => void;
  onDownloadApp: (app: AppEntry) => void;
  onOpenRewards: () => void;
  onRequestAuth: () => void;
  onMembershipUpdated: (membership: VipMembership, payment?: VipMembershipPayment) => void;
  onPurchaseVipProduct: (
    app: AppEntry,
    bundledApps?: AppEntry[]
  ) => Promise<{ ok: boolean; message: string; order?: VipOrder; unlocked?: UnlockedAppRecord[] }>;
  onRedeemVipTokenOffer: (
    offer: VipOffer,
    targetApps: AppEntry[]
  ) => Promise<{ ok: boolean; message: string }>;
  onSupportTicketCreated: (ticket: VipSupportTicket) => void;
}

const VIP_SECTIONS: Array<{ id: VipSectionId; label: string; Icon: typeof Crown }> = [
  { id: 'home', label: 'VIP Home', Icon: Crown },
  { id: 'exclusive', label: 'Exclusive Products', Icon: Lock },
  { id: 'offers', label: 'VIP Offers', Icon: Tag },
  { id: 'flash', label: 'Flash Deals', Icon: Flame },
  { id: 'early', label: 'Early Access', Icon: Clock },
  { id: 'collections', label: 'VIP Collections', Icon: Layers },
  { id: 'bundles', label: 'VIP Bundles', Icon: PackageCheck },
  { id: 'tokens', label: 'VIP Token Rewards', Icon: Coins },
  { id: 'benefits', label: 'Membership Benefits', Icon: ShieldCheck },
  { id: 'support', label: 'VIP Support', Icon: HeadphonesIcon },
];

const COLLECTION_GROUPS = [
  'All Collections',
  'Premium Apps',
  'VIP Digital Courses',
  'Creator Collections',
  'Limited Editions',
  'Special Releases',
];

export function VipMarketView({
  apps,
  user,
  isSeller,
  rewards,
  unlockedIds,
  plans,
  settings,
  offers,
  campaigns,
  membership,
  payments,
  events,
  orders,
  redemptions,
  supportTickets,
  onBack,
  onSelectApp,
  onDownloadApp,
  onOpenRewards,
  onRequestAuth,
  onMembershipUpdated,
  onPurchaseVipProduct,
  onRedeemVipTokenOffer,
  onSupportTicketCreated,
}: VipMarketViewProps) {
  const { formatPrice, platformSettings } = usePreferences();
  const vipMasterActive = platformSettings.enableVipSubscriptions !== false;
  const [section, setSection] = useState<VipSectionId>('home');
  const [exclusiveFilter, setExclusiveFilter] = useState<'all' | 'vip_only' | 'vip_discount' | 'token_vault' | 'unlocked'>('all');
  const [collectionFilter, setCollectionFilter] = useState<string>('All Collections');
  const [checkoutPlan, setCheckoutPlan] = useState<VipPlan | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [actionFeedback, setActionFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const [supportSubject, setSupportSubject] = useState('');
  const [supportCategory, setSupportCategory] = useState<VipSupportTicket['category']>('membership');
  const [supportMessage, setSupportMessage] = useState('');
  const [sendingSupport, setSendingSupport] = useState(false);

  const nowMs = Date.now();
  const memState = useMemo(
    () => evaluateMembershipState(membership, settings, nowMs),
    [membership, nowMs, settings]
  );

  const activePlans = useMemo(
    () => (vipMasterActive ? plans.filter((p) => p.status === 'active') : []),
    [plans, vipMasterActive]
  );
  const currentPlan = useMemo(
    () => (membership ? plans.find((p) => p.id === membership.planId || p.tier === membership.tier) || null : null),
    [membership, plans]
  );

  const tokenBalance = rewards?.tokenBalance || 0;

  const resolvedApps = useMemo(() => {
    return apps.map((app) => ({
      app,
      vip: resolveAppVipAccess({
        app,
        membership,
        plans,
        offers,
        settings,
        isUnlocked: unlockedIds.has(app.id),
        nowMs,
      }),
    }));
  }, [apps, membership, nowMs, offers, plans, settings, unlockedIds]);

  const vipCatalogApps = useMemo(
    () =>
      resolvedApps.filter(
        ({ vip }) =>
          vip.isVipOnly ||
          vip.isVipTokenExclusive ||
          vip.earlyAccessStage !== 'none' ||
          vip.accessTypes.includes('vip_discount') ||
          vip.accessTypes.includes('standard_and_vip') ||
          vip.discountPct > 0 ||
          vip.standardTokenCost > 0
      ),
    [resolvedApps]
  );

  const filteredExclusiveApps = useMemo(() => {
    return vipCatalogApps.filter(({ app, vip }) => {
      if (exclusiveFilter === 'vip_only') return vip.isVipOnly || vip.isVipTokenExclusive;
      if (exclusiveFilter === 'vip_discount') return vip.discountPct > 0 || vip.accessTypes.includes('vip_discount');
      if (exclusiveFilter === 'token_vault') return vip.effectiveTokenCost > 0 || vip.standardTokenCost > 0;
      if (exclusiveFilter === 'unlocked') return unlockedIds.has(app.id);
      return true;
    });
  }, [exclusiveFilter, unlockedIds, vipCatalogApps]);

  const activeOffers = useMemo(
    () =>
      offers.filter((o) => {
        const st = computeOfferLifecycleStatus(o, nowMs);
        return st === 'active' || st === 'scheduled';
      }),
    [nowMs, offers]
  );

  const flashDeals = useMemo(
    () => activeOffers.filter((o) => o.offerType === 'flash_deal'),
    [activeOffers]
  );

  const bundleOffers = useMemo(
    () => activeOffers.filter((o) => o.offerType === 'bundle'),
    [activeOffers]
  );

  const tokenAndBonusOffers = useMemo(
    () => activeOffers.filter((o) => o.offerType === 'token_offer' || o.offerType === 'free_bonus'),
    [activeOffers]
  );

  const earlyAccessApps = useMemo(
    () => resolvedApps.filter(({ vip }) => vip.earlyAccessStage !== 'none'),
    [resolvedApps]
  );

  const collectionApps = useMemo(() => {
    if (collectionFilter === 'All Collections') return vipCatalogApps;
    return vipCatalogApps.filter(
      ({ vip }) => vip.vipCollection.toLowerCase() === collectionFilter.toLowerCase()
    );
  }, [collectionFilter, vipCatalogApps]);

  const openCheckoutForBestPlan = (preferredTier?: 'silver' | 'gold' | 'platinum') => {
    if (!vipMasterActive) {
      setActionFeedback({
        ok: false,
        text: 'Plan is deactivated — VIP subscriptions are temporarily paused by the administrator.',
      });
      return;
    }
    const requestedPlan = preferredTier ? plans.find((p) => p.tier === preferredTier) : null;
    if (requestedPlan && requestedPlan.status !== 'active') {
      setActionFeedback({
        ok: false,
        text: `${requestedPlan.name} — Plan is deactivated by the administrator.`,
      });
      return;
    }
    if (!user) {
      onRequestAuth();
      return;
    }
    const target =
      (requestedPlan && requestedPlan.status === 'active' ? requestedPlan : null) ||
      (currentPlan && currentPlan.status === 'active' ? currentPlan : null) ||
      activePlans.find((p) => p.tier === 'gold') ||
      activePlans[0] ||
      null;
    if (!target) {
      setActionFeedback({
        ok: false,
        text: 'Plan is deactivated — no active VIP subscription plans are available right now.',
      });
      return;
    }
    setCheckoutPlan(target);
  };

  const handlePurchaseApp = async (app: AppEntry, bundledApps?: AppEntry[]) => {
    if (!user) {
      onRequestAuth();
      return;
    }
    setBusyId(app.id);
    setActionFeedback(null);
    try {
      const res = await onPurchaseVipProduct(app, bundledApps);
      if (res.message) {
        setActionFeedback({ ok: res.ok, text: res.message });
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleRedeemOffer = async (offer: VipOffer) => {
    if (!user) {
      onRequestAuth();
      return;
    }
    const targetIds = Array.from(new Set([...offer.targetAppIds, ...offer.bundledAppIds]));
    const targetApps = apps.filter((a) => targetIds.includes(a.id));
    setBusyId(offer.id);
    setActionFeedback(null);
    try {
      const res = await onRedeemVipTokenOffer(offer, targetApps);
      setActionFeedback({ ok: res.ok, text: res.message });
    } finally {
      setBusyId(null);
    }
  };

  const handleSupportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      onRequestAuth();
      return;
    }
    if (supportSubject.trim().length < 3 || supportMessage.trim().length < 10) {
      setActionFeedback({ ok: false, text: 'Enter a subject and at least 10 characters of detail.' });
      return;
    }
    setSendingSupport(true);
    setActionFeedback(null);
    try {
      const ticket = await createVipSupportTicket({
        user,
        vipTier: memState.isActiveVip && memState.tier ? memState.tier : 'none',
        prioritySupport: Boolean(memState.isActiveVip && currentPlan?.prioritySupport),
        subject: supportSubject,
        category: supportCategory,
        message: supportMessage,
      });
      onSupportTicketCreated(ticket);
      setSupportSubject('');
      setSupportMessage('');
      setActionFeedback({ ok: true, text: 'VIP Support request created and routed to priority queue.' });
    } catch (err) {
      setActionFeedback({
        ok: false,
        text: err instanceof Error ? err.message : 'Unable to submit VIP support ticket.',
      });
    } finally {
      setSendingSupport(false);
    }
  };

  const renderAppVipCard = (app: AppEntry, vip: ReturnType<typeof resolveAppVipAccess>) => {
    const unlocked = unlockedIds.has(app.id);
    const isWorking = busyId === app.id;
    const isPaid = vip.listPriceUsd > 0;
    const isToken = vip.standardTokenCost > 0 || vip.effectiveTokenCost > 0;
    const matchingTokenOffer = vip.vipTokenOffer;

    return (
      <article
        key={app.id}
        className="rounded-2xl bg-[#121212] border border-[#D4AF37]/20 hover:border-[#D4AF37]/45 p-5 flex flex-col justify-between gap-4 transition-colors"
      >
        <div className="space-y-3.5">
          <div className="flex items-start gap-3.5">
            <button
              type="button"
              onClick={() => onSelectApp(app)}
              className="shrink-0 focus:outline-none"
            >
              <AppIcon
                appId={app.id}
                title={app.title}
                iconUrl={app.iconUrl}
                size="md"
                className="!rounded-[16px] ring-1 ring-[#D4AF37]/25"
              />
            </button>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-1.5 mb-1">
                {vip.isVipOnly && (
                  <span className="px-2 py-0.5 rounded-md bg-[#D4AF37]/15 border border-[#D4AF37]/35 text-[10px] font-semibold uppercase tracking-wider text-[#F4E2A1]">
                    VIP Only
                  </span>
                )}
                {vip.earlyAccessStage === 'vip_only_window' && (
                  <span className="px-2 py-0.5 rounded-md bg-amber-400/15 border border-amber-400/35 text-[10px] font-semibold uppercase tracking-wider text-amber-300">
                    Early Access
                  </span>
                )}
                {vip.discountPct > 0 && (
                  <span className="px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-400/30 font-mono-nums text-[10px] font-bold text-emerald-300">
                    -{vip.discountPct}% VIP
                  </span>
                )}
                {unlocked && (
                  <span className="px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-400/30 text-[10px] font-semibold text-emerald-300">
                    Unlocked
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => onSelectApp(app)}
                className="text-left block w-full"
              >
                <h3 className="text-base font-semibold text-[#F8F4E8] hover:text-[#F4E2A1] truncate transition-colors">
                  {app.title}
                </h3>
              </button>
              <p className="text-xs text-[#AAA18E] truncate">
                {app.developerName} · {vip.vipCollection}
              </p>
            </div>
          </div>

          <p className="text-xs text-[#AAA18E] leading-relaxed line-clamp-2">
            {app.shortDescription}
          </p>

          {!vip.canAccess && !unlocked && (
            <div className="p-2.5 rounded-xl bg-[#1A1A1A] border border-[#D4AF37]/20 flex items-start gap-2 text-[11px] text-[#F4E2A1]">
              <Lock className="w-3.5 h-3.5 text-[#D4AF37] shrink-0 mt-0.5" />
              <span>{vip.blockReason}</span>
            </div>
          )}

          {vip.earlyAccessStage === 'vip_only_window' && vip.publicReleaseMs && (
            <p className="text-[11px] font-mono-nums text-[#AAA18E] tabular-nums">
              Public release: {new Date(vip.publicReleaseMs).toLocaleDateString()}
            </p>
          )}
        </div>

        <div className="pt-3 border-t border-[#D4AF37]/15 flex items-center justify-between gap-3">
          <div className="min-w-0">
            {isPaid ? (
              <div className="flex items-baseline gap-2 font-mono-nums tabular-nums">
                <span className="text-sm font-bold text-[#F4E2A1]">
                  {formatPrice(vip.finalPriceUsd)}
                </span>
                {vip.discountUsd > 0 && (
                  <span className="text-xs text-[#AAA18E] line-through">
                    {formatPrice(vip.listPriceUsd)}
                  </span>
                )}
              </div>
            ) : isToken ? (
              <div className="flex items-baseline gap-2 font-mono-nums tabular-nums">
                <span className="inline-flex items-center gap-1 text-sm font-bold text-[#F4E2A1]">
                  <Coins className="w-3.5 h-3.5 text-[#D4AF37]" />
                  {vip.effectiveTokenCost} VTX
                </span>
                {vip.standardTokenCost > vip.effectiveTokenCost && (
                  <span className="text-xs text-[#AAA18E] line-through">
                    {vip.standardTokenCost} VTX
                  </span>
                )}
              </div>
            ) : (
              <span className="text-xs font-semibold text-emerald-300">Included with Tier</span>
            )}
          </div>

          {unlocked || (!isPaid && !isToken && vip.canAccess) ? (
            <button
              type="button"
              onClick={() => onDownloadApp(app)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#D4AF37] hover:bg-[#F4E2A1] text-[#080808] text-xs font-bold transition-colors shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              Download APK
            </button>
          ) : !vip.canAccess ? (
            <button
              type="button"
              onClick={() => openCheckoutForBestPlan(vip.eligibleTiers[0])}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#D4AF37]/45 text-[#F4E2A1] hover:bg-[#D4AF37]/15 text-xs font-semibold transition-colors shrink-0"
            >
              <Crown className="w-3.5 h-3.5" />
              {memState.isActiveVip ? 'Upgrade Tier' : 'Join VIP'}
            </button>
          ) : isPaid ? (
            <button
              type="button"
              disabled={isWorking}
              onClick={() => handlePurchaseApp(app)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#D4AF37] hover:bg-[#F4E2A1] disabled:opacity-50 text-[#080808] text-xs font-bold transition-colors shrink-0"
            >
              {isWorking ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Unlock className="w-3.5 h-3.5" />}
              {vip.finalPriceUsd === 0 ? 'Claim Free' : `Buy ${formatPrice(vip.finalPriceUsd)}`}
            </button>
          ) : matchingTokenOffer ? (
            <button
              type="button"
              disabled={isWorking}
              onClick={() => handleRedeemOffer(matchingTokenOffer)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#D4AF37] hover:bg-[#F4E2A1] disabled:opacity-50 text-[#080808] text-xs font-bold transition-colors shrink-0"
            >
              {isWorking ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Coins className="w-3.5 h-3.5" />}
              Redeem {vip.effectiveTokenCost} VTX
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onSelectApp(app)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-[#D4AF37]/35 text-[#F4E2A1] hover:bg-[#D4AF37]/15 text-xs font-semibold transition-colors shrink-0"
            >
              View Release
            </button>
          )}
        </div>
      </article>
    );
  };

  return (
    <div className="min-h-screen -mx-5 sm:-mx-8 px-5 sm:px-8 py-6 bg-[#090A0F] text-[#F3F4F6] rounded-3xl border border-white/10 space-y-8">
      {/* Top Header Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-white/[0.08] pb-5">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#141720] border border-white/10 text-xs text-[#9CA3AF] hover:text-[#F3F4F6] transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Standard Market
          </button>
          <div>
            <p className="text-[11px] uppercase tracking-[0.2em] text-[#10B981] font-semibold">
              VIP Subscriber Vault
            </p>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#F3F4F6]">
              Vortex VIP Market
            </h1>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={onOpenRewards}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#141720] border border-white/10 text-xs font-mono-nums text-[#34D399] hover:border-[#10B981]/50 transition-colors tabular-nums"
          >
            <Coins className="w-4 h-4 text-[#10B981]" />
            {tokenBalance} VTX
          </button>

          {memState.isActiveVip && memState.tier ? (
            <button
              type="button"
              onClick={() => setSection('benefits')}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#10B981]/15 border border-[#10B981]/40 text-xs font-semibold text-[#34D399]"
            >
              <Crown className="w-4 h-4 text-[#10B981]" />
              {TIER_LABEL[memState.tier]} {isSeller && '· Seller'}
            </button>
          ) : (
            <button
              type="button"
              disabled={!vipMasterActive || activePlans.length === 0}
              onClick={() => openCheckoutForBestPlan('gold')}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#10B981] hover:bg-[#34D399] disabled:bg-white/10 disabled:text-[#9CA3AF] disabled:cursor-not-allowed text-[#0D0F13] text-xs font-bold transition-colors"
            >
              <Crown className="w-4 h-4" />
              {vipMasterActive && activePlans.length > 0 ? 'Upgrade to VIP' : 'Plan Deactivated'}
            </button>
          )}
        </div>
      </div>

      {!vipMasterActive && (
        <div className="p-4 rounded-2xl bg-red-950/40 border border-red-500/35 flex items-start gap-3 text-xs text-red-200">
          <AlertTriangle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
          <div>
            <p className="font-bold text-red-100">Plan is Deactivated</p>
            <p className="text-red-200/90 mt-0.5">
              VIP subscriptions are currently deactivated by the administrator. New VIP activations and tier upgrades are temporarily disabled.
            </p>
          </div>
        </div>
      )}

      {/* Expiry / Grace / Suspension Banners */}
      {memState.effectiveStatus === 'suspended' && (
        <div className="p-4 rounded-2xl bg-red-950/40 border border-red-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 text-xs text-red-200">
            <AlertTriangle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
            <span>
              Your VIP membership is suspended ({membership?.suspendedReason || 'Policy review'}). Your standard Vortex account and unlocked items remain secure.
            </span>
          </div>
          <button
            type="button"
            onClick={() => setSection('support')}
            className="px-4 py-2 rounded-xl bg-[#141720] border border-red-500/30 text-xs font-semibold text-red-200 shrink-0"
          >
            Contact VIP Support
          </button>
        </div>
      )}

      {memState.isExpiringSoon && memState.isActiveVip && membership && (
        <div className="p-4 rounded-2xl bg-amber-950/30 border border-amber-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 text-xs text-amber-200">
            <CalendarClock className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <span>
              {membership.planName} expires in {memState.daysRemaining} {memState.daysRemaining === 1 ? 'day' : 'days'} (
              <span className="font-mono-nums">{new Date(membership.expiresAtMs).toLocaleDateString()}</span>).
            </span>
          </div>
          <button
            type="button"
            onClick={() => openCheckoutForBestPlan(membership.tier)}
            className="px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-bold shrink-0"
          >
            Renew Now
          </button>
        </div>
      )}

      {/* Feedback Bar */}
      {actionFeedback && (
        <div
          className={`p-3.5 rounded-xl border text-xs flex items-center justify-between gap-3 ${
            actionFeedback.ok
              ? 'bg-emerald-950/35 border-emerald-500/35 text-emerald-200'
              : 'bg-red-950/35 border-red-500/35 text-red-200'
          }`}
        >
          <span>{actionFeedback.text}</span>
          <button
            type="button"
            onClick={() => setActionFeedback(null)}
            className="text-[11px] opacity-75 hover:opacity-100"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Navigation Pills Bar */}
      <nav aria-label="VIP Market sections" className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
        {VIP_SECTIONS.map(({ id, label, Icon }) => {
          const active = section === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setSection(id)}
              className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-2xl text-xs font-semibold border transition-all whitespace-nowrap shrink-0 ${
                active
                  ? 'bg-[#10B981] text-[#0D0F13] border-[#10B981] shadow-lg shadow-[#10B981]/20'
                  : 'bg-[#141720] text-[#9CA3AF] border-white/[0.08] hover:text-[#F3F4F6] hover:border-white/20'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {label}
            </button>
          );
        })}
      </nav>

      {/* SECTION 1: VIP HOME (Inspired by Reference E-Commerce Apps) */}
      {section === 'home' && (
        <div className="space-y-10">
          {/* Hero Banner Card */}
          <section className="relative rounded-[28px] overflow-hidden bg-gradient-to-r from-[#14231E] via-[#0D1814] to-[#0A0D12] border border-[#10B981]/30 p-7 sm:p-10 flex flex-col md:flex-row items-center justify-between gap-6">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -right-16 -top-16 w-64 h-64 rounded-full bg-[#10B981]/15 blur-3xl"
            />
            <div className="relative z-10 space-y-4 max-w-xl">
              <span className="inline-flex items-center px-3 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider bg-[#10B981]/20 text-[#34D399] border border-[#10B981]/40">
                Exclusive VIP Vault
              </span>
              <h2 className="font-display text-3xl sm:text-4xl lg:text-5xl font-bold text-white leading-tight">
                Run Better. Be Stronger. <span className="text-[#34D399]">Unlock Pro.</span>
              </h2>
              <p className="text-xs sm:text-sm text-[#9CA3AF] leading-relaxed">
                Explore elite Android software, secure Early Access releases, and premium creator bundles with verified VIP privileges.
              </p>
              <div className="flex flex-wrap items-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setSection('exclusive')}
                  className="px-6 py-3 rounded-2xl bg-[#10B981] hover:bg-[#34D399] text-[#0D0F13] text-xs font-bold transition-all shadow-lg shadow-[#10B981]/25 active:scale-95"
                >
                  Shop Exclusive Catalog
                </button>
                <button
                  type="button"
                  onClick={() => setSection('offers')}
                  className="px-6 py-3 rounded-2xl bg-[#1E2330] border border-white/10 text-xs font-semibold text-white hover:bg-[#252B3B] transition-colors"
                >
                  View Active Offers ({activeOffers.length})
                </button>
              </div>
            </div>

            <div className="relative z-10 w-full md:w-[380px] rounded-2xl bg-[#141720]/80 backdrop-blur-md border border-white/10 p-5 space-y-3 shrink-0">
              <div className="flex items-center justify-between border-b border-white/[0.08] pb-3">
                <span className="text-xs text-[#9CA3AF]">Account Status</span>
                <span className="text-xs font-bold text-[#34D399]">
                  {memState.isActiveVip && memState.tier ? TIER_LABEL[memState.tier] : 'Standard Member'}
                </span>
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-[#9CA3AF]">Token Balance</span>
                <span className="font-mono-nums font-bold text-white">{tokenBalance} VTX</span>
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-[#9CA3AF]">VIP Orders Completed</span>
                <span className="font-mono-nums font-bold text-white">{orders.length}</span>
              </div>
              <button
                type="button"
                onClick={() => setSection('benefits')}
                className="w-full mt-2 py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-xs font-semibold text-white transition-colors"
              >
                View Membership Dashboard
              </button>
            </div>
          </section>

          {/* Quick Category / Feature Icons Bar */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            <button
              type="button"
              onClick={() => setSection('exclusive')}
              className="p-4 rounded-2xl bg-[#141720] border border-white/[0.08] hover:border-[#10B981]/50 flex items-center gap-3.5 transition-all text-left group"
            >
              <div className="w-10 h-10 rounded-xl bg-[#10B981]/15 flex items-center justify-center text-[#10B981] group-hover:scale-105 transition-transform">
                <Crown className="w-5 h-5" />
              </div>
              <div>
                <p className="text-xs font-bold text-white">VIP Vault</p>
                <p className="text-[11px] text-[#9CA3AF]">{vipCatalogApps.length} releases</p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => setSection('offers')}
              className="p-4 rounded-2xl bg-[#141720] border border-white/[0.08] hover:border-[#10B981]/50 flex items-center gap-3.5 transition-all text-left group"
            >
              <div className="w-10 h-10 rounded-xl bg-amber-500/15 flex items-center justify-center text-amber-400 group-hover:scale-105 transition-transform">
                <Tag className="w-5 h-5" />
              </div>
              <div>
                <p className="text-xs font-bold text-white">Special Offers</p>
                <p className="text-[11px] text-[#9CA3AF]">{activeOffers.length} active</p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => setSection('flash')}
              className="p-4 rounded-2xl bg-[#141720] border border-white/[0.08] hover:border-[#10B981]/50 flex items-center gap-3.5 transition-all text-left group"
            >
              <div className="w-10 h-10 rounded-xl bg-red-500/15 flex items-center justify-center text-red-400 group-hover:scale-105 transition-transform">
                <Flame className="w-5 h-5" />
              </div>
              <div>
                <p className="text-xs font-bold text-white">Flash Deals</p>
                <p className="text-[11px] text-[#9CA3AF]">{flashDeals.length} deals</p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => setSection('early')}
              className="p-4 rounded-2xl bg-[#141720] border border-white/[0.08] hover:border-[#10B981]/50 flex items-center gap-3.5 transition-all text-left group"
            >
              <div className="w-10 h-10 rounded-xl bg-purple-500/15 flex items-center justify-center text-purple-400 group-hover:scale-105 transition-transform">
                <Clock className="w-5 h-5" />
              </div>
              <div>
                <p className="text-xs font-bold text-white">Early Access</p>
                <p className="text-[11px] text-[#9CA3AF]">{earlyAccessApps.length} items</p>
              </div>
            </button>
          </div>

          {/* Featured VIP Products Section (Grid) */}
          <section className="space-y-5">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-display text-xl font-bold text-white">Featured VIP Picks</h3>
                <p className="text-xs text-[#9CA3AF]">Curated top-tier software and games</p>
              </div>
              <button
                type="button"
                onClick={() => setSection('exclusive')}
                className="text-xs font-semibold text-[#10B981] hover:text-[#34D399]"
              >
                View All
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {vipCatalogApps.slice(0, 6).map(({ app, vip }) => renderAppVipCard(app, vip))}
            </div>
          </section>

          {/* Distinctly Styled VIP Plan Cards at Bottom */}
          <section className="space-y-6 pt-6">
            <div className="text-center max-w-xl mx-auto space-y-2">
              <span className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#10B981]">
                Subscription Tiers
              </span>
              <h2 className="font-display text-3xl font-bold text-white">
                Choose Your VIP Standing
              </h2>
              <p className="text-xs text-[#9CA3AF]">
                Select a membership tier to unlock instant access to private vault privileges, discounted pricing, and priority releases.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 pt-2">
              {plans.map((plan) => {
                  const isPlanDeactivated = !vipMasterActive || plan.status !== 'active';
                  const isCurrent = membership?.tier === plan.tier && memState.isActiveVip;
                  const monthly = plan.durations.find((d) => d.months === 1 && d.enabled) || plan.durations.find((d) => d.enabled);
                  const tierKey = plan.tier;

                  const themeClasses =
                    isPlanDeactivated
                      ? 'bg-[#121318] border-red-500/35 text-slate-300 opacity-90'
                      : tierKey === 'silver'
                        ? 'bg-[linear-gradient(145deg,#1E222B_0%,#13161D_100%)] border-slate-700/50 hover:border-slate-500 text-slate-100 shadow-xl'
                        : tierKey === 'gold'
                          ? 'bg-[linear-gradient(145deg,#182620_0%,#0F1A15_100%)] border-[#10B981]/60 hover:border-[#34D399] text-white shadow-2xl ring-1 ring-[#10B981]/30'
                          : 'bg-[linear-gradient(145deg,#24162B_0%,#140C18_100%)] border-purple-500/50 hover:border-purple-400 text-purple-100 shadow-xl';

                  const badgeBg =
                    isPlanDeactivated
                      ? 'bg-red-500/15 text-red-300 border-red-500/35'
                      : tierKey === 'silver'
                        ? 'bg-slate-500/20 text-slate-300 border-slate-400/30'
                        : tierKey === 'gold'
                          ? 'bg-[#10B981]/20 text-[#34D399] border-[#10B981]/40'
                          : 'bg-purple-500/20 text-purple-300 border-purple-400/30';

                  const buttonCls =
                    isPlanDeactivated
                      ? 'bg-white/10 text-[#9CA3AF] cursor-not-allowed'
                      : tierKey === 'silver'
                        ? 'bg-slate-200 hover:bg-white text-slate-900'
                        : tierKey === 'gold'
                          ? 'bg-[#10B981] hover:bg-[#34D399] text-[#0D0F13]'
                          : 'bg-purple-300 hover:bg-purple-200 text-purple-950';

                  return (
                    <div
                      key={plan.id}
                      className={`p-7 rounded-[28px] border flex flex-col justify-between gap-6 transition-all duration-300 relative overflow-hidden ${themeClasses}`}
                    >
                      <div className="space-y-4">
                        <div className="flex items-center justify-between gap-2">
                          <span className={`px-3 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider border ${badgeBg}`}>
                            {plan.name}
                          </span>
                          {isPlanDeactivated ? (
                            <span className="text-[11px] font-semibold text-red-300 bg-red-500/15 border border-red-500/30 px-2.5 py-0.5 rounded-md">
                              Plan is Deactivated
                            </span>
                          ) : isCurrent ? (
                            <span className="text-xs font-semibold text-emerald-400 bg-emerald-500/15 px-2.5 py-0.5 rounded-full">
                              Active Tier
                            </span>
                          ) : null}
                        </div>

                        <div>
                          <p className="font-mono-nums text-3xl font-bold tracking-tight tabular-nums">
                            {formatPrice(monthly ? monthly.price : 0)}
                          </p>
                          <p className="text-[11px] opacity-75 mt-0.5">
                            per {monthly?.months || 1} {monthly?.months === 1 ? 'month' : 'months'}
                          </p>
                        </div>

                        <p className="text-xs opacity-85 leading-relaxed">{plan.description}</p>

                        {isPlanDeactivated && (
                          <div className="p-3 rounded-xl bg-red-950/35 border border-red-500/30 text-[11px] text-red-200">
                            This plan is deactivated by the administrator and cannot be activated right now.
                          </div>
                        )}

                        <ul className="space-y-2 pt-3 border-t border-white/10 text-xs">
                          {plan.benefits.map((b, i) => (
                            <li key={i} className="flex items-start gap-2">
                              <Check className="w-3.5 h-3.5 shrink-0 mt-0.5 text-[#10B981]" />
                              <span className="opacity-90">{b}</span>
                            </li>
                          ))}
                        </ul>
                      </div>

                      <button
                        type="button"
                        disabled={isPlanDeactivated}
                        onClick={() => openCheckoutForBestPlan(plan.tier)}
                        className={`w-full py-3 rounded-2xl text-xs font-bold transition-all active:scale-[0.98] ${buttonCls}`}
                      >
                        {isPlanDeactivated
                          ? 'Plan Deactivated'
                          : isCurrent
                            ? 'Manage Subscription'
                            : `Activate ${plan.name}`}
                      </button>
                    </div>
                  );
                })}
            </div>
          </section>
        </div>
      )}

      {/* SECTION 2: EXCLUSIVE PRODUCTS */}
      {section === 'exclusive' && (
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="font-editorial text-3xl font-semibold text-[#F8F4E8]">
                Exclusive VIP Catalog
              </h2>
              <p className="text-xs text-[#AAA18E] mt-1">
                VIP-only products, member discounts, and early-access releases verified against your membership standing.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {(
                [
                  { id: 'all', label: 'All VIP Items' },
                  { id: 'vip_only', label: 'VIP Only' },
                  { id: 'vip_discount', label: 'VIP Discounts' },
                  { id: 'token_vault', label: 'Token Vault' },
                  { id: 'unlocked', label: 'My Unlocked' },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setExclusiveFilter(f.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium border ${
                    exclusiveFilter === f.id
                      ? 'bg-[#D4AF37] text-[#080808] border-[#D4AF37]'
                      : 'bg-[#121212] text-[#AAA18E] border-[#D4AF37]/20'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredExclusiveApps.map(({ app, vip }) => renderAppVipCard(app, vip))}
          </div>
        </div>
      )}

      {/* SECTION 3: VIP OFFERS & SECTION 4: FLASH DEALS */}
      {(section === 'offers' || section === 'flash') && (
        <div className="space-y-6">
          <div>
            <h2 className="font-editorial text-3xl font-semibold text-[#F8F4E8]">
              {section === 'flash' ? 'VIP Flash Deals' : 'Exclusive VIP Offers'}
            </h2>
            <p className="text-xs text-[#AAA18E] mt-1">
              {section === 'flash'
                ? 'Time-limited markdowns with tracked claim limits and server-verified single best price guarantees.'
                : 'Configured discounts, bundles, bonus perks, and reduced token redemptions.'}
            </p>
          </div>

          {(section === 'flash' ? flashDeals : activeOffers).length === 0 ? (
            <div className="p-10 text-center rounded-2xl bg-[#121212] border border-[#D4AF37]/20 text-xs text-[#AAA18E]">
              No {section === 'flash' ? 'flash deals' : 'VIP offers'} are active right now.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {(section === 'flash' ? flashDeals : activeOffers).map((offer) => {
                const lifecycle = computeOfferLifecycleStatus(offer, nowMs);
                const tierEligible = Boolean(
                  memState.isActiveVip && memState.tier && offer.eligibleTiers.includes(memState.tier)
                );
                const primaryApp = apps.find((a) => offer.targetAppIds.includes(a.id)) || apps[0];
                const bundledApps = apps.filter((a) => offer.bundledAppIds.includes(a.id));
                const remainingQty =
                  offer.maxQuantity > 0 ? Math.max(0, offer.maxQuantity - offer.claimedCount) : null;

                return (
                  <article
                    key={offer.id}
                    className="p-6 rounded-2xl bg-[#121212] border border-[#D4AF37]/25 flex flex-col justify-between gap-4"
                  >
                    <div className="space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="px-2.5 py-0.5 rounded-md bg-[#D4AF37]/15 border border-[#D4AF37]/35 text-[10px] font-bold uppercase tracking-wider text-[#F4E2A1]">
                          {offer.badgeLabel || offer.offerType.replace('_', ' ')}
                        </span>
                        <span className="font-mono-nums text-[11px] text-[#AAA18E] capitalize">
                          {lifecycle.replace('_', ' ')}
                        </span>
                      </div>

                      <h3 className="font-editorial text-2xl font-semibold text-[#F8F4E8]">
                        {offer.title}
                      </h3>
                      <p className="text-xs text-[#AAA18E] leading-relaxed">{offer.description}</p>

                      <div className="flex flex-wrap gap-3 text-[11px] font-mono-nums text-[#AAA18E] pt-1">
                        <span>Tiers: {offer.eligibleTiers.map((t) => TIER_LABEL[t]).join(', ')}</span>
                        <span>Ends: {new Date(offer.endsAt).toLocaleDateString()}</span>
                        {remainingQty !== null && <span>Left: {remainingQty}</span>}
                      </div>
                    </div>

                    <div className="pt-3 border-t border-[#D4AF37]/15 flex items-center justify-between gap-3">
                      {offer.offerType === 'token_offer' || offer.offerType === 'free_bonus' ? (
                        <button
                          type="button"
                          disabled={!tierEligible || busyId === offer.id || lifecycle !== 'active'}
                          onClick={() => handleRedeemOffer(offer)}
                          className="px-4 py-2 rounded-xl bg-[#D4AF37] hover:bg-[#F4E2A1] disabled:opacity-45 text-[#080808] text-xs font-bold transition-colors"
                        >
                          {offer.offerType === 'free_bonus'
                            ? 'Claim $0 VIP Bonus'
                            : `Redeem ${offer.vipTokenCost ?? offer.tokenCost ?? 0} VTX`}
                        </button>
                      ) : primaryApp ? (
                        <button
                          type="button"
                          disabled={!tierEligible || busyId === primaryApp.id || lifecycle !== 'active'}
                          onClick={() => handlePurchaseApp(primaryApp, bundledApps.length > 0 ? bundledApps : undefined)}
                          className="px-4 py-2 rounded-xl bg-[#D4AF37] hover:bg-[#F4E2A1] disabled:opacity-45 text-[#080808] text-xs font-bold transition-colors"
                        >
                          {offer.offerType === 'bundle' ? 'Unlock Bundle' : 'Apply VIP Offer'}
                        </button>
                      ) : null}

                      {!tierEligible && (
                        <button
                          type="button"
                          onClick={() => openCheckoutForBestPlan(offer.eligibleTiers[0])}
                          className="text-xs font-semibold text-[#F4E2A1] hover:underline"
                        >
                          Requires {offer.eligibleTiers.map((t) => TIER_LABEL[t]).join(' / ')}
                        </button>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* SECTION 5: EARLY ACCESS */}
      {section === 'early' && (
        <div className="space-y-6">
          <div>
            <h2 className="font-editorial text-3xl font-semibold text-[#F8F4E8]">
              Priority Early Access Drops
            </h2>
            <p className="text-xs text-[#AAA18E] mt-1">
              Unreleased and newly staged Android packages accessible exclusively during configured VIP windows before public opening.
            </p>
          </div>
          {earlyAccessApps.length === 0 ? (
            <div className="p-10 text-center rounded-2xl bg-[#121212] border border-[#D4AF37]/20 text-xs text-[#AAA18E]">
              No Early Access launches are currently scheduled.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {earlyAccessApps.map(({ app, vip }) => renderAppVipCard(app, vip))}
            </div>
          )}
        </div>
      )}

      {/* SECTION 6: VIP COLLECTIONS */}
      {section === 'collections' && (
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="font-editorial text-3xl font-semibold text-[#F8F4E8]">
                VIP Collections & Campaigns
              </h2>
              <p className="text-xs text-[#AAA18E] mt-1">
                Private suites across productivity, digital courses, creator tooling, and limited editions.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {COLLECTION_GROUPS.map((group) => (
                <button
                  key={group}
                  type="button"
                  onClick={() => setCollectionFilter(group)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium border ${
                    collectionFilter === group
                      ? 'bg-[#D4AF37] text-[#080808] border-[#D4AF37]'
                      : 'bg-[#121212] text-[#AAA18E] border-[#D4AF37]/20'
                  }`}
                >
                  {group}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {collectionApps.map(({ app, vip }) => renderAppVipCard(app, vip))}
          </div>
        </div>
      )}

      {/* SECTION 7: VIP BUNDLES */}
      {section === 'bundles' && (
        <div className="space-y-6">
          <div>
            <h2 className="font-editorial text-3xl font-semibold text-[#F8F4E8]">VIP Digital Bundles</h2>
            <p className="text-xs text-[#AAA18E] mt-1">
              Multi-app vault packages unlocking every included APK permanently with combined bundle savings.
            </p>
          </div>
          {bundleOffers.length === 0 ? (
            <div className="p-10 text-center rounded-2xl bg-[#121212] border border-[#D4AF37]/20 text-xs text-[#AAA18E]">
              No active VIP bundles are available right now.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {bundleOffers.map((bundle) => {
                const included = apps.filter((a) => bundle.bundledAppIds.includes(a.id));
                const leadApp = included[0] || apps[0];
                const eligible = Boolean(
                  memState.isActiveVip && memState.tier && bundle.eligibleTiers.includes(memState.tier)
                );
                return (
                  <article
                    key={bundle.id}
                    className="p-6 rounded-2xl bg-[#121212] border border-[#D4AF37]/30 space-y-4"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold uppercase tracking-wider text-[#D4AF37]">
                        {bundle.badgeLabel || 'VIP BUNDLE'}
                      </span>
                      <span className="font-mono-nums text-xs text-emerald-300">
                        Save {formatPrice(bundle.discountValue)}
                      </span>
                    </div>
                    <h3 className="font-editorial text-2xl font-semibold text-[#F8F4E8]">
                      {bundle.title}
                    </h3>
                    <p className="text-xs text-[#AAA18E]">{bundle.description}</p>
                    <div className="space-y-2 pt-2 border-t border-[#D4AF37]/15">
                      <p className="text-[11px] uppercase tracking-wider text-[#AAA18E]">
                        Included Packages ({included.length})
                      </p>
                      <div className="flex flex-wrap gap-2">
                        {included.map((item) => (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => onSelectApp(item)}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#1A1A1A] border border-[#D4AF37]/20 text-xs text-[#F8F4E8] hover:border-[#D4AF37]/50"
                          >
                            <Check className="w-3 h-3 text-[#D4AF37]" />
                            {item.title}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="pt-2 flex items-center justify-between">
                      {eligible && leadApp ? (
                        <button
                          type="button"
                          disabled={busyId === leadApp.id}
                          onClick={() => handlePurchaseApp(leadApp, included)}
                          className="px-5 py-2.5 rounded-xl bg-[#D4AF37] hover:bg-[#F4E2A1] text-[#080808] text-xs font-bold"
                        >
                          Unlock Entire Bundle
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => openCheckoutForBestPlan(bundle.eligibleTiers[0])}
                          className="px-5 py-2.5 rounded-xl border border-[#D4AF37]/40 text-[#F4E2A1] text-xs font-semibold hover:bg-[#D4AF37]/15"
                        >
                          Join VIP to Unlock Bundle
                        </button>
                      )}
                      <span className="font-mono-nums text-[11px] text-[#AAA18E]">
                        {bundle.claimedCount} claimed
                      </span>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* SECTION 8: VIP TOKEN REWARDS */}
      {section === 'tokens' && (
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="font-editorial text-3xl font-semibold text-[#F8F4E8]">
                VIP Token Rewards & Reduced VTX Offers
              </h2>
              <p className="text-xs text-[#AAA18E] mt-1">
                Active VIP members unlock exclusive token-only titles and discounted VTX token pricing with atomic balance protection.
              </p>
            </div>
            <div className="p-3.5 rounded-xl bg-[#121212] border border-[#D4AF37]/30 flex items-center gap-4">
              <div>
                <p className="text-[10px] uppercase tracking-wider text-[#AAA18E]">Wallet Balance</p>
                <p className="font-mono-nums text-lg font-bold text-[#F4E2A1] tabular-nums">
                  {tokenBalance} VTX
                </p>
              </div>
              <button
                type="button"
                onClick={onOpenRewards}
                className="px-3 py-1.5 rounded-lg bg-[#1A1A1A] border border-[#D4AF37]/25 text-xs text-[#D4AF37] hover:bg-[#D4AF37]/10"
              >
                Earn VTX
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {tokenAndBonusOffers.map((offer) => {
              const tierEligible = Boolean(
                memState.isActiveVip && memState.tier && offer.eligibleTiers.includes(memState.tier)
              );
              const cost = offer.vipTokenCost ?? offer.tokenCost ?? 0;
              const targetIds = Array.from(new Set([...offer.targetAppIds, ...offer.bundledAppIds]));
              const allUnlocked = targetIds.length > 0 && targetIds.every((id) => unlockedIds.has(id));
              return (
                <article
                  key={offer.id}
                  className="p-6 rounded-2xl bg-[#121212] border border-[#D4AF37]/25 space-y-4"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#D4AF37]">
                      {offer.offerType === 'free_bonus' ? (
                        <Gift className="w-3.5 h-3.5" />
                      ) : (
                        <Percent className="w-3.5 h-3.5" />
                      )}
                      {offer.badgeLabel || 'VIP TOKEN OFFER'}
                    </span>
                    <span className="font-mono-nums text-xs text-[#AAA18E] tabular-nums">
                      {typeof offer.tokenCost === 'number' && offer.tokenCost > cost ? (
                        <>
                          <span className="line-through mr-2">{offer.tokenCost} VTX</span>
                          <strong className="text-[#F4E2A1]">{cost} VTX</strong>
                        </>
                      ) : cost > 0 ? (
                        <strong className="text-[#F4E2A1]">{cost} VTX</strong>
                      ) : (
                        <strong className="text-emerald-300">Complimentary</strong>
                      )}
                    </span>
                  </div>

                  <h3 className="font-editorial text-2xl font-semibold text-[#F8F4E8]">{offer.title}</h3>
                  <p className="text-xs text-[#AAA18E] leading-relaxed">{offer.description}</p>

                  <div className="flex items-center justify-between pt-2 border-t border-[#D4AF37]/15">
                    {allUnlocked ? (
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-300">
                        <Check className="w-3.5 h-3.5" /> Permanently Unlocked
                      </span>
                    ) : tierEligible ? (
                      <button
                        type="button"
                        disabled={busyId === offer.id}
                        onClick={() => handleRedeemOffer(offer)}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#D4AF37] hover:bg-[#F4E2A1] disabled:opacity-50 text-[#080808] text-xs font-bold"
                      >
                        {busyId === offer.id && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                        {cost > 0 ? `Redeem ${cost} VTX` : 'Claim VIP Bonus'}
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => openCheckoutForBestPlan(offer.eligibleTiers[0])}
                        className="px-4 py-2 rounded-xl border border-[#D4AF37]/40 text-xs font-semibold text-[#F4E2A1] hover:bg-[#D4AF37]/15"
                      >
                        Requires {offer.eligibleTiers.map((t) => TIER_LABEL[t]).join(' / ')}
                      </button>
                    )}

                    <span className="text-[11px] font-mono-nums text-[#AAA18E]">
                      {offer.eligibleTiers.map((t) => TIER_LABEL[t]).join(' · ')}
                    </span>
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      )}

      {/* SECTION 9: MEMBERSHIP BENEFITS & DASHBOARD */}
      {section === 'benefits' && (
        <VipMembershipDashboard
          membership={membership}
          plans={plans}
          settings={settings}
          payments={payments}
          events={events}
          isSeller={isSeller}
          onSelectPlanToCheckout={(plan) => {
            if (!vipMasterActive || plan.status !== 'active') {
              setActionFeedback({
                ok: false,
                text: `${plan.name} — Plan is deactivated by the administrator.`,
              });
              return;
            }
            if (!user) {
              onRequestAuth();
              return;
            }
            setCheckoutPlan(plan);
          }}
          onMembershipUpdated={(next) => onMembershipUpdated(next)}
          onOpenSupport={() => setSection('support')}
        />
      )}

      {/* SECTION 10: VIP SUPPORT */}
      {section === 'support' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <form
            onSubmit={handleSupportSubmit}
            className="p-6 rounded-2xl bg-[#121212] border border-[#D4AF37]/25 space-y-4"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-editorial text-2xl font-semibold text-[#F8F4E8]">
                VIP Concierge Support
              </h2>
              {memState.isActiveVip && currentPlan?.prioritySupport && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#D4AF37]/15 border border-[#D4AF37]/35 text-[11px] font-semibold text-[#F4E2A1]">
                  <Sparkles className="w-3 h-3" /> Priority Queue
                </span>
              )}
            </div>
            <p className="text-xs text-[#AAA18E]">
              Questions about membership renewals, payment verification, Early Access windows, or Seller commission rates.
            </p>
            <div className="block text-xs text-[#AAA18E]">
              <span className="block mb-1.5">Category</span>
              <CustomSelect
                value={supportCategory}
                onChange={(val) => setSupportCategory(val as VipSupportTicket['category'])}
                accent="amber"
                triggerClassName="bg-[#1A1A1A] border-[#D4AF37]/20 rounded-xl px-3.5 py-2.5 text-sm text-[#F8F4E8]"
                options={[
                  { value: 'membership', label: 'Membership & Renewals' },
                  { value: 'billing', label: 'Payment Verification' },
                  { value: 'early_access', label: 'Early Access Eligibility' },
                  { value: 'downloads', label: 'VIP Downloads & Unlocks' },
                  { value: 'seller_vip', label: 'VIP Seller Commission' },
                  { value: 'other', label: 'Other Concierge Request' },
                ]}
              />
            </div>
            <label className="block text-xs text-[#AAA18E]">
              Subject
              <input
                type="text"
                required
                maxLength={120}
                value={supportSubject}
                onChange={(e) => setSupportSubject(e.target.value)}
                placeholder="Summary of your inquiry…"
                className="mt-1.5 w-full px-3.5 py-2.5 rounded-xl bg-[#1A1A1A] border border-[#D4AF37]/20 text-sm text-[#F8F4E8] outline-none"
              />
            </label>
            <label className="block text-xs text-[#AAA18E]">
              Details
              <textarea
                rows={4}
                required
                maxLength={1500}
                value={supportMessage}
                onChange={(e) => setSupportMessage(e.target.value)}
                placeholder="Include any order ID or transaction reference if applicable…"
                className="mt-1.5 w-full px-3.5 py-2.5 rounded-xl bg-[#1A1A1A] border border-[#D4AF37]/20 text-sm text-[#F8F4E8] outline-none"
              />
            </label>
            <button
              type="submit"
              disabled={sendingSupport}
              className="px-5 py-2.5 rounded-xl bg-[#D4AF37] hover:bg-[#F4E2A1] disabled:opacity-50 text-[#080808] text-xs font-bold"
            >
              {sendingSupport ? 'Submitting…' : 'Send Support Request'}
            </button>
          </form>

          <section className="p-6 rounded-2xl bg-[#121212] border border-[#D4AF37]/20 space-y-4">
            <h3 className="font-editorial text-2xl font-semibold text-[#F8F4E8]">
              Your Support Requests
            </h3>
            {supportTickets.length === 0 ? (
              <p className="text-xs text-[#AAA18E]">No support tickets opened yet.</p>
            ) : (
              <div className="space-y-3 max-h-[420px] overflow-y-auto pr-1">
                {supportTickets.map((t) => (
                  <div
                    key={t.id}
                    className="p-4 rounded-xl bg-[#1A1A1A] border border-[#D4AF37]/15 space-y-2 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-[#F8F4E8]">{t.subject}</span>
                      <span className="capitalize text-[11px] text-[#D4AF37]">{t.status.replace('_', ' ')}</span>
                    </div>
                    <p className="text-[#AAA18E]">{t.message}</p>
                    {t.adminReply && (
                      <div className="p-2.5 rounded-lg bg-[#080808] border border-[#D4AF37]/20 text-[#F4E2A1]">
                        <p className="text-[10px] uppercase tracking-wider text-[#D4AF37] mb-0.5">
                          Administrator Reply
                        </p>
                        <p>{t.adminReply}</p>
                      </div>
                    )}
                    <p className="text-[10px] font-mono-nums text-[#AAA18E]">
                      {t.priority === 'priority' ? 'Priority Queue' : 'Standard Queue'} · {formatDate(t.createdAt)}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* Server-Verified VIP Checkout Modal */}
      {checkoutPlan && user && (
        <VipCheckoutModal
          user={user}
          isSeller={isSeller}
          plan={checkoutPlan}
          settings={settings}
          currentMembership={membership}
          onClose={() => setCheckoutPlan(null)}
          onSuccess={(nextMembership, payment) => {
            setCheckoutPlan(null);
            onMembershipUpdated(nextMembership, payment);
            setActionFeedback({
              ok: true,
              text: `${nextMembership.planName} verified and activated until ${new Date(nextMembership.expiresAtMs).toLocaleDateString()}.`,
            });
          }}
        />
      )}
    </div>
  );
}
