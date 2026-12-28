import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Check,
  Clock,
  Coins,
  CreditCard,
  Crown,
  Download,
  Flame,
  History,
  Layers,
  Loader2,
  Package,
  Percent,
  Plus,
  RefreshCw,
  Settings,
  ShieldAlert,
  Sparkles,
  Tag,
  Trash2,
  Users,
} from 'lucide-react';
import type {
  AppEntry,
  AppPricingType,
  UserPrivate,
  VipCampaign,
  VipEligibilitySettings,
  VipMembership,
  VipMembershipEvent,
  VipMembershipPayment,
  VipOffer,
  VipOfferStatus,
  VipOfferType,
  VipOrder,
  VipPlan,
  VipProductAccessType,
  VipRedemption,
  VipSupportTicket,
  VipTier,
} from '../types/marketplace';
import {
  adminDeleteVipOffer,
  adminFetchAllVipData,
  adminManageMembership,
  adminSaveVipCampaign,
  adminSaveVipOffer,
  adminSaveVipPlan,
  adminSaveVipSettings,
  adminUpdateAppVipConfig,
  adminUpdateSupportTicket,
} from '../lib/vipService';
import {
  computeOfferLifecycleStatus,
  createDefaultVipSettings,
  evaluateMembershipState,
  TIER_LABEL,
} from '../lib/vipEngine';
import { formatDate, slugifyId } from '../lib/format';
import {
  CURRENCY_MAP,
  convertFromUsd,
  convertToUsd,
  formatMoney,
  type CurrencyCode,
} from '../lib/platformSettings';
import { roundLocalPrice } from '../lib/exchangeRates';
import { CustomMultiSelect, CustomSelect } from './admin/CustomSelect';

type AdminVipSection =
  | 'overview'
  | 'plans'
  | 'active_members'
  | 'expired_members'
  | 'payments'
  | 'history'
  | 'products'
  | 'offers'
  | 'flash_deals'
  | 'early_access'
  | 'bundles'
  | 'token_offers'
  | 'campaigns'
  | 'discounts'
  | 'renewals'
  | 'reports'
  | 'settings';

const ADMIN_VIP_MENU: Array<{ id: AdminVipSection; label: string; Icon: typeof Crown }> = [
  { id: 'overview', label: 'VIP Overview', Icon: Crown },
  { id: 'plans', label: 'Membership Plans', Icon: Layers },
  { id: 'active_members', label: 'Active Members', Icon: Users },
  { id: 'expired_members', label: 'Expired Members', Icon: ShieldAlert },
  { id: 'payments', label: 'Pending Payments', Icon: CreditCard },
  { id: 'history', label: 'Membership History', Icon: History },
  { id: 'products', label: 'VIP Products', Icon: Package },
  { id: 'offers', label: 'VIP Offers', Icon: Tag },
  { id: 'flash_deals', label: 'Flash Deals', Icon: Flame },
  { id: 'early_access', label: 'Early Access', Icon: Clock },
  { id: 'bundles', label: 'VIP Bundles', Icon: Layers },
  { id: 'token_offers', label: 'VIP Token Offers', Icon: Coins },
  { id: 'campaigns', label: 'VIP Campaigns', Icon: Sparkles },
  { id: 'discounts', label: 'VIP Discounts', Icon: Percent },
  { id: 'renewals', label: 'Membership Renewals', Icon: RefreshCw },
  { id: 'reports', label: 'VIP Reports', Icon: Download },
  { id: 'settings', label: 'VIP Settings', Icon: Settings },
];

const ALL_TIERS: VipTier[] = ['silver', 'gold', 'platinum'];
const ALL_ACCESS_TYPES: VipProductAccessType[] = [
  'standard_only',
  'vip_only',
  'standard_and_vip',
  'vip_early_access',
  'vip_discount',
  'token_redemption',
  'vip_token_exclusive',
];

interface AdminVipControlCenterProps {
  adminUser: UserPrivate;
  allApps: AppEntry[];
  currencyCode?: CurrencyCode;
  onCatalogChanged: () => void;
}

export function AdminVipControlCenter({
  adminUser,
  allApps,
  currencyCode = 'USD',
  onCatalogChanged,
}: AdminVipControlCenterProps) {
  const activeCurrency = CURRENCY_MAP[currencyCode] || CURRENCY_MAP.USD;
  const [section, setSection] = useState<AdminVipSection>('overview');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [search, setSearch] = useState('');

  const [plans, setPlans] = useState<VipPlan[]>([]);
  const [settings, setSettings] = useState<VipEligibilitySettings>(createDefaultVipSettings());
  const [memberships, setMemberships] = useState<VipMembership[]>([]);
  const [payments, setPayments] = useState<VipMembershipPayment[]>([]);
  const [events, setEvents] = useState<VipMembershipEvent[]>([]);
  const [offers, setOffers] = useState<VipOffer[]>([]);
  const [campaigns, setCampaigns] = useState<VipCampaign[]>([]);
  const [orders, setOrders] = useState<VipOrder[]>([]);
  const [redemptions, setRedemptions] = useState<VipRedemption[]>([]);
  const [supportTickets, setSupportTickets] = useState<VipSupportTicket[]>([]);

  // Active editor states
  const [editingPlan, setEditingPlan] = useState<VipPlan | null>(null);
  const [planBenefitsText, setPlanBenefitsText] = useState('');
  const [suspendReasons, setSuspendReasons] = useState<Record<string, string>>({});
  const [vipListFilter, setVipListFilter] = useState<'all' | 'active' | 'expiring' | 'expired'>('all');
  const [paymentStatusFilter, setPaymentStatusFilter] = useState<'all' | 'succeeded' | 'failed' | 'pending'>('all');

  // Product VIP config editor
  const [selectedProductId, setSelectedProductId] = useState<string>('');
  const [prodPricingType, setProdPricingType] = useState<'free' | 'paid' | 'token'>('free');
  const [prodPriceUsd, setProdPriceUsd] = useState<number>(0);
  const [prodTokenPrice, setProdTokenPrice] = useState<number>(0);
  const [prodAccessTypes, setProdAccessTypes] = useState<VipProductAccessType[]>(['standard_only']);
  const [prodVipPriceUsd, setProdVipPriceUsd] = useState<number>(0);
  const [prodVipDiscountPct, setProdVipDiscountPct] = useState<number>(0);
  const [prodVipTiers, setProdVipTiers] = useState<VipTier[]>(['silver', 'gold', 'platinum']);
  const [prodVipTokenPrice, setProdVipTokenPrice] = useState<number>(0);
  const [prodEarlyStart, setProdEarlyStart] = useState<string>('');
  const [prodPublicRelease, setProdPublicRelease] = useState<string>('');
  const [prodCollection, setProdCollection] = useState<string>('');
  const [prodIsBundle, setProdIsBundle] = useState<boolean>(false);
  const [prodBundledIds, setProdBundledIds] = useState<string[]>([]);

  // Offer composer
  const [offerDraft, setOfferDraft] = useState<{
    id: string;
    title: string;
    description: string;
    offerType: VipOfferType;
    status: VipOfferStatus;
    eligibleTiers: VipTier[];
    targetAppIds: string[];
    bundledAppIds: string[];
    discountType: VipOffer['discountType'];
    discountValue: number;
    tokenCost: number;
    vipTokenCost: number;
    startsAt: string;
    endsAt: string;
    maxQuantity: number;
    badgeLabel: string;
    collectionTag: string;
  }>(() => ({
    id: '',
    title: '',
    description: '',
    offerType: 'exclusive_discount',
    status: 'active',
    eligibleTiers: ['silver', 'gold', 'platinum'],
    targetAppIds: [],
    bundledAppIds: [],
    discountType: 'percentage',
    discountValue: 20,
    tokenCost: 50,
    vipTokenCost: 25,
    startsAt: new Date(Date.now() - 3600_000).toISOString().slice(0, 16),
    endsAt: new Date(Date.now() + 14 * 86400_000).toISOString().slice(0, 16),
    maxQuantity: 0,
    badgeLabel: 'VIP OFFER',
    collectionTag: 'VIP Vault',
  }));

  // Campaign composer
  const [campDraft, setCampDraft] = useState<{
    id: string;
    title: string;
    subtitle: string;
    theme: string;
    eligibleTiers: VipTier[];
    status: VipCampaign['status'];
    startsAt: string;
    endsAt: string;
  }>(() => ({
    id: '',
    title: '',
    subtitle: '',
    theme: 'Obsidian & Gold',
    eligibleTiers: ['silver', 'gold', 'platinum'],
    status: 'active',
    startsAt: new Date(Date.now() - 3600_000).toISOString().slice(0, 16),
    endsAt: new Date(Date.now() + 30 * 86400_000).toISOString().slice(0, 16),
  }));

  // Support reply state
  const [ticketReplies, setTicketReplies] = useState<Record<string, string>>({});

  const loadVipAdmin = useCallback(async () => {
    setBusy(true);
    try {
      const data = await adminFetchAllVipData();
      setPlans(data.plans);
      setSettings(data.settings);
      setMemberships(data.memberships);
      setPayments(data.payments);
      setEvents(data.events);
      setOffers(data.offers);
      setCampaigns(data.campaigns);
      setOrders(data.orders);
      setRedemptions(data.redemptions);
      setSupportTickets(data.supportTickets);
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Unable to load VIP administration records.');
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    loadVipAdmin();
  }, [loadVipAdmin]);

  useEffect(() => {
    if (!selectedProductId && allApps.length > 0) {
      loadAppIntoProductEditor(allApps[0]);
    }
  }, [allApps, selectedProductId]);

  const loadAppIntoProductEditor = (app: AppEntry) => {
    setSelectedProductId(app.id);
    const basePrice = Number(app.priceUsd || 0);
    const baseTokens = Number(app.tokenPrice || 0);
    const effectiveType: AppPricingType =
      app.pricingType === 'token' && baseTokens > 0
        ? 'token'
        : basePrice > 0
          ? 'paid'
          : 'free';
    setProdPricingType(effectiveType);
    setProdPriceUsd(
      basePrice > 0 ? roundLocalPrice(convertFromUsd(basePrice, currencyCode), currencyCode) : 0
    );
    setProdTokenPrice(Number(app.tokenPrice || 0));
    setProdAccessTypes(app.vipAccessTypes?.length ? app.vipAccessTypes : ['standard_only']);
    const baseVipPrice = Number(app.vipPriceUsd || 0);
    setProdVipPriceUsd(
      baseVipPrice > 0 ? roundLocalPrice(convertFromUsd(baseVipPrice, currencyCode), currencyCode) : 0
    );
    setProdVipDiscountPct(Number(app.vipDiscountPct || 0));
    setProdVipTiers(app.vipTiers?.length ? app.vipTiers : ['silver', 'gold', 'platinum']);
    setProdVipTokenPrice(Number(app.vipTokenPrice || 0));
    setProdEarlyStart(app.earlyAccessStartAt ? app.earlyAccessStartAt.slice(0, 16) : '');
    setProdPublicRelease(app.publicReleaseAt ? app.publicReleaseAt.slice(0, 16) : '');
    setProdCollection(app.vipCollection || '');
    setProdIsBundle(Boolean(app.isVipBundle));
    setProdBundledIds(app.bundledAppIds || []);
  };

  const nowMs = Date.now();
  const evaluatedMemberships = useMemo(
    () =>
      memberships.map((m) => ({
        membership: m,
        evalState: evaluateMembershipState(m, settings, nowMs),
      })),
    [memberships, nowMs, settings]
  );

  const activeMembers = useMemo(
    () => evaluatedMemberships.filter(({ evalState }) => evalState.isActiveVip),
    [evaluatedMemberships]
  );

  const expiredOrInactiveMembers = useMemo(
    () => evaluatedMemberships.filter(({ evalState }) => !evalState.isActiveVip),
    [evaluatedMemberships]
  );

  const expiringSoonMembers = useMemo(
    () => evaluatedMemberships.filter(({ evalState }) => evalState.isExpiringSoon && evalState.isActiveVip),
    [evaluatedMemberships]
  );

  // Real cash revenue only (never count token redemptions as USD revenue)
  const cashSubscriptionRevenue = useMemo(
    () =>
      payments
        .filter((p) => p.status === 'succeeded')
        .reduce((sum, p) => sum + Number(p.totalAmount || 0), 0),
    [payments]
  );

  const cashOrderRevenue = useMemo(
    () =>
      orders
        .filter((o) => o.status === 'completed')
        .reduce((sum, o) => sum + Number(o.finalPaidUsd || 0), 0),
    [orders]
  );

  const totalTokensSpentOnVip = useMemo(
    () => redemptions.reduce((sum, r) => sum + Number(r.tokensSpent || 0), 0),
    [redemptions]
  );

  const tierCounts = useMemo(() => {
    const counts: Record<VipTier, number> = { silver: 0, gold: 0, platinum: 0 };
    for (const { membership, evalState } of activeMembers) {
      if (evalState.tier) counts[evalState.tier] += 1;
      else if (membership.tier) counts[membership.tier] += 1;
    }
    return counts;
  }, [activeMembers]);

  const formatRemainingTime = (expiresAtMs: number, graceEndsAtMs?: number): {
    label: string;
    pctRemaining: number;
    tone: 'emerald' | 'amber' | 'red';
  } => {
    const diff = expiresAtMs - nowMs;
    if (diff <= 0) {
      if (graceEndsAtMs && graceEndsAtMs > nowMs) {
        const gHours = Math.max(1, Math.ceil((graceEndsAtMs - nowMs) / 3600_000));
        return { label: `Grace: ${gHours}h left`, pctRemaining: 5, tone: 'amber' };
      }
      return { label: 'Expired', pctRemaining: 0, tone: 'red' };
    }
    const totalDays = Math.floor(diff / 86400_000);
    const remHours = Math.floor((diff % 86400_000) / 3600_000);
    const remMins = Math.max(1, Math.floor((diff % 3600_000) / 60_000));

    let label = '';
    if (totalDays >= 30) {
      const months = Math.floor(totalDays / 30);
      const d = totalDays % 30;
      label = d > 0 ? `${months}mo ${d}d left` : `${months}mo left`;
    } else if (totalDays > 0) {
      label = remHours > 0 ? `${totalDays}d ${remHours}h left` : `${totalDays}d left`;
    } else if (remHours > 0) {
      label = `${remHours}h ${remMins}m left`;
    } else {
      label = `${remMins}m left`;
    }

    const tone = totalDays <= 7 ? 'amber' : 'emerald';
    return { label, pctRemaining: 100, tone };
  };

  const filteredOverviewVips = useMemo(() => {
    let list = [...evaluatedMemberships];
    if (vipListFilter === 'active') {
      list = list.filter(({ evalState }) => evalState.isActiveVip);
    } else if (vipListFilter === 'expiring') {
      list = list.filter(({ evalState }) => evalState.isActiveVip && evalState.isExpiringSoon);
    } else if (vipListFilter === 'expired') {
      list = list.filter(({ evalState }) => !evalState.isActiveVip);
    }
    // Sort active soonest-expiring first, then expired most-recent first
    return list.sort((a, b) => {
      if (a.evalState.isActiveVip !== b.evalState.isActiveVip) {
        return a.evalState.isActiveVip ? -1 : 1;
      }
      if (a.evalState.isActiveVip) {
        return a.membership.expiresAtMs - b.membership.expiresAtMs;
      }
      return b.membership.expiresAtMs - a.membership.expiresAtMs;
    });
  }, [evaluatedMemberships, vipListFilter]);

  const handleSavePlan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingPlan) return;
    setBusy(true);
    try {
      const updated: VipPlan = {
        ...editingPlan,
        benefits: planBenefitsText
          .split('\n')
          .map((s) => s.trim())
          .filter(Boolean),
      };
      await adminSaveVipPlan(adminUser, updated);
      setEditingPlan(null);
      setNotice(`Saved plan ${updated.name}.`);
      await loadVipAdmin();
    } finally {
      setBusy(false);
    }
  };

  const handleSaveProductConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    const target = allApps.find((a) => a.id === selectedProductId);
    if (!target) return;
    setBusy(true);
    try {
      await adminUpdateAppVipConfig(adminUser, target, {
        pricingType: prodPricingType,
        priceUsd:
          prodPricingType === 'paid'
            ? currencyCode === 'USD'
              ? Number(prodPriceUsd) || 0
              : convertToUsd(Number(prodPriceUsd) || 0, currencyCode)
            : 0,
        tokenPrice: prodPricingType === 'token' ? Math.max(0, Math.round(Number(prodTokenPrice) || 0)) : 0,
        vipAccessTypes: prodAccessTypes.length ? prodAccessTypes : ['standard_only'],
        vipPriceUsd:
          currencyCode === 'USD'
            ? Number(prodVipPriceUsd) || 0
            : convertToUsd(Number(prodVipPriceUsd) || 0, currencyCode),
        vipDiscountPct: Number(prodVipDiscountPct) || 0,
        vipTiers: prodVipTiers.length ? prodVipTiers : ['silver', 'gold', 'platinum'],
        vipTokenPrice: Math.max(0, Math.round(Number(prodVipTokenPrice) || 0)),
        earlyAccessStartAt: prodEarlyStart ? new Date(prodEarlyStart).toISOString() : '',
        earlyAccessTiers: prodVipTiers,
        publicReleaseAt: prodPublicRelease ? new Date(prodPublicRelease).toISOString() : '',
        vipCollection: prodCollection.trim(),
        isVipBundle: prodIsBundle,
        bundledAppIds: prodBundledIds,
      });
      setNotice(`Saved VIP product rules for ${target.title}.`);
      onCatalogChanged();
    } finally {
      setBusy(false);
    }
  };

  const handleSaveOffer = async (e: React.FormEvent, forcedType?: VipOfferType) => {
    e.preventDefault();
    if (!offerDraft.title.trim()) return;
    setBusy(true);
    try {
      const id = offerDraft.id || `${slugifyId(offerDraft.title)}-${Date.now().toString(36)}`;
      const payload: VipOffer = {
        id,
        title: offerDraft.title.trim(),
        description: offerDraft.description.trim() || offerDraft.title.trim(),
        offerType: forcedType || offerDraft.offerType,
        status: offerDraft.status,
        eligibleTiers: offerDraft.eligibleTiers.length ? offerDraft.eligibleTiers : ['silver', 'gold', 'platinum'],
        targetAppIds: offerDraft.targetAppIds,
        bundledAppIds: offerDraft.bundledAppIds,
        discountType: offerDraft.discountType,
        discountValue: Number(offerDraft.discountValue) || 0,
        tokenCost: Number(offerDraft.tokenCost) || 0,
        vipTokenCost: Number(offerDraft.vipTokenCost) || 0,
        startsAt: new Date(offerDraft.startsAt || Date.now()).toISOString(),
        endsAt: new Date(offerDraft.endsAt || Date.now() + 7 * 86400_000).toISOString(),
        maxQuantity: Math.max(0, Math.round(Number(offerDraft.maxQuantity) || 0)),
        claimedCount: offers.find((o) => o.id === id)?.claimedCount || 0,
        perUserLimit: 1,
        stackable: false,
        badgeLabel: offerDraft.badgeLabel.trim(),
        collectionTag: offerDraft.collectionTag.trim(),
      };
      await adminSaveVipOffer(adminUser, payload);
      setNotice(`Saved offer "${payload.title}".`);
      setOfferDraft((prev) => ({ ...prev, id: '', title: '', description: '' }));
      await loadVipAdmin();
    } finally {
      setBusy(false);
    }
  };

  const handleSaveCampaign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!campDraft.title.trim()) return;
    setBusy(true);
    try {
      const id = campDraft.id || `camp-${slugifyId(campDraft.title)}`;
      await adminSaveVipCampaign(adminUser, {
        id,
        title: campDraft.title.trim(),
        subtitle: campDraft.subtitle.trim(),
        theme: campDraft.theme.trim() || 'Obsidian & Gold',
        offerIds: [],
        featuredAppIds: [],
        eligibleTiers: campDraft.eligibleTiers,
        startsAt: new Date(campDraft.startsAt || Date.now()).toISOString(),
        endsAt: new Date(campDraft.endsAt || Date.now() + 30 * 86400_000).toISOString(),
        status: campDraft.status,
      });
      setNotice(`Saved campaign "${campDraft.title}".`);
      setCampDraft((prev) => ({ ...prev, id: '', title: '', subtitle: '' }));
      await loadVipAdmin();
    } finally {
      setBusy(false);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await adminSaveVipSettings(adminUser, settings);
      setNotice('Global VIP governance & eligibility rules saved.');
      await loadVipAdmin();
    } finally {
      setBusy(false);
    }
  };

  const handleDownloadCsvReport = () => {
    const rows = [
      ['Metric', 'Value'],
      ['Active VIP Members', String(activeMembers.length)],
      ['Expiring Soon Members', String(expiringSoonMembers.length)],
      ['Inactive/Expired Members', String(expiredOrInactiveMembers.length)],
      ['Cash Subscription Revenue (USD)', cashSubscriptionRevenue.toFixed(2)],
      ['Cash VIP Product Revenue (USD)', cashOrderRevenue.toFixed(2)],
      ['Token Redemptions Count', String(redemptions.length)],
      ['VTX Tokens Spent via VIP Offers', String(totalTokensSpentOnVip)],
    ];
    const csv = rows.map((r) => r.map((c) => `"${c.replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `vortex-vip-report-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const renderOfferManager = (filterType?: VipOfferType, heading?: string) => {
    const list = filterType ? offers.filter((o) => o.offerType === filterType) : offers;
    const defaultDiscountType: VipOffer['discountType'] =
      filterType === 'token_offer' ? 'token_discount' : filterType === 'bundle' ? 'fixed_usd' : 'percentage';

    return (
      <div className="space-y-6">
        <form
          onSubmit={(e) => handleSaveOffer(e, filterType)}
          className="p-5 rounded-2xl bg-[#121212] border border-[#D4AF37]/25 space-y-4"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-[#F8F4E8]">
              {offerDraft.id ? `Editing: ${offerDraft.title}` : `Create ${heading || 'VIP Offer'}`}
            </h3>
            {offerDraft.id && (
              <button
                type="button"
                onClick={() => setOfferDraft((p) => ({ ...p, id: '', title: '', description: '' }))}
                className="text-xs text-[#AAA18E] hover:text-[#F8F4E8]"
              >
                Reset
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
            <label className="text-[#AAA18E]">
              Title
              <input
                type="text"
                required
                value={offerDraft.title}
                onChange={(e) => setOfferDraft({ ...offerDraft, title: e.target.value })}
                className="mt-1 w-full px-3 py-2 rounded-lg bg-[#1A1A1A] border border-white/10 text-[#F8F4E8]"
              />
            </label>
            {!filterType && (
              <div className="text-[#AAA18E] space-y-1">
                <span>Offer Type</span>
                <CustomSelect
                  value={offerDraft.offerType}
                  onChange={(val) =>
                    setOfferDraft({ ...offerDraft, offerType: val as VipOfferType })
                  }
                  accent="amber"
                  options={[
                    { value: 'exclusive_discount', label: 'Exclusive Discount' },
                    { value: 'flash_deal', label: 'Flash Deal' },
                    { value: 'limited_time', label: 'Limited Time' },
                    { value: 'bundle', label: 'VIP Bundle' },
                    { value: 'early_access', label: 'Early Access' },
                    { value: 'free_bonus', label: 'Free VIP Bonus' },
                    { value: 'token_offer', label: 'VIP Token Offer' },
                    { value: 'seasonal_campaign', label: 'Seasonal Campaign' },
                  ]}
                />
              </div>
            )}
            <div className="text-[#AAA18E] space-y-1">
              <span>Discount Rule</span>
              <CustomSelect
                value={filterType ? defaultDiscountType : offerDraft.discountType}
                onChange={(val) =>
                  setOfferDraft({
                    ...offerDraft,
                    discountType: val as VipOffer['discountType'],
                  })
                }
                accent="amber"
                options={[
                  { value: 'percentage', label: 'Percentage Off (%)' },
                  { value: 'fixed_usd', label: 'Fixed USD Off ($)' },
                  { value: 'token_discount', label: 'VIP Token Cost (VTX)' },
                  { value: 'free_bonus', label: 'Complimentary ($0 Bonus)' },
                ]}
              />
            </div>
            <label className="text-[#AAA18E]">
              Discount Value (% or $)
              <input
                type="number"
                step="0.01"
                value={offerDraft.discountValue}
                onChange={(e) => setOfferDraft({ ...offerDraft, discountValue: Number(e.target.value) })}
                className="mt-1 w-full px-3 py-2 rounded-lg bg-[#1A1A1A] border border-white/10 font-mono-nums text-[#F8F4E8]"
              />
            </label>
            <label className="text-[#AAA18E]">
              VIP Token Cost (if Token Offer)
              <input
                type="number"
                min={0}
                value={offerDraft.vipTokenCost}
                onChange={(e) => setOfferDraft({ ...offerDraft, vipTokenCost: Number(e.target.value) })}
                className="mt-1 w-full px-3 py-2 rounded-lg bg-[#1A1A1A] border border-white/10 font-mono-nums text-[#F8F4E8]"
              />
            </label>
            <label className="text-[#AAA18E]">
              Max Claims (0 = unlimited)
              <input
                type="number"
                min={0}
                value={offerDraft.maxQuantity}
                onChange={(e) => setOfferDraft({ ...offerDraft, maxQuantity: Number(e.target.value) })}
                className="mt-1 w-full px-3 py-2 rounded-lg bg-[#1A1A1A] border border-white/10 font-mono-nums text-[#F8F4E8]"
              />
            </label>
            <label className="text-[#AAA18E]">
              Starts At
              <input
                type="datetime-local"
                value={offerDraft.startsAt}
                onChange={(e) => setOfferDraft({ ...offerDraft, startsAt: e.target.value })}
                className="mt-1 w-full px-3 py-2 rounded-lg bg-[#1A1A1A] border border-white/10 font-mono-nums text-[#F8F4E8]"
              />
            </label>
            <label className="text-[#AAA18E]">
              Ends At
              <input
                type="datetime-local"
                value={offerDraft.endsAt}
                onChange={(e) => setOfferDraft({ ...offerDraft, endsAt: e.target.value })}
                className="mt-1 w-full px-3 py-2 rounded-lg bg-[#1A1A1A] border border-white/10 font-mono-nums text-[#F8F4E8]"
              />
            </label>
            <label className="text-[#AAA18E]">
              Badge Label
              <input
                type="text"
                value={offerDraft.badgeLabel}
                onChange={(e) => setOfferDraft({ ...offerDraft, badgeLabel: e.target.value })}
                className="mt-1 w-full px-3 py-2 rounded-lg bg-[#1A1A1A] border border-white/10 text-[#F8F4E8]"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="text-[#AAA18E] space-y-1.5">
              <span>Target Apps</span>
              <CustomMultiSelect
                values={offerDraft.targetAppIds}
                onChange={(next) => setOfferDraft({ ...offerDraft, targetAppIds: next })}
                placeholder="Search target apps…"
                accent="amber"
                options={allApps.map((a) => ({ value: a.id, label: a.title, description: a.category }))}
              />
            </div>
            <div className="text-[#AAA18E] space-y-1.5">
              <span>Bundled Apps (if Bundle)</span>
              <CustomMultiSelect
                values={offerDraft.bundledAppIds}
                onChange={(next) => setOfferDraft({ ...offerDraft, bundledAppIds: next })}
                placeholder="Search bundled apps…"
                accent="amber"
                options={allApps.map((a) => ({ value: a.id, label: a.title, description: a.category }))}
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 text-xs">
              <span className="text-[#AAA18E]">Tiers:</span>
              {ALL_TIERS.map((tier) => (
                <label key={tier} className="inline-flex items-center gap-1.5 text-[#F8F4E8]">
                  <input
                    type="checkbox"
                    checked={offerDraft.eligibleTiers.includes(tier)}
                    onChange={(e) =>
                      setOfferDraft({
                        ...offerDraft,
                        eligibleTiers: e.target.checked
                          ? [...offerDraft.eligibleTiers, tier]
                          : offerDraft.eligibleTiers.filter((t) => t !== tier),
                      })
                    }
                    className="accent-[#D4AF37]"
                  />
                  {TIER_LABEL[tier]}
                </label>
              ))}
            </div>

            <button
              type="submit"
              disabled={busy}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#D4AF37] hover:bg-[#F4E2A1] text-[#080808] text-xs font-bold"
            >
              <Plus className="w-3.5 h-3.5" />
              Save {heading || 'Offer'}
            </button>
          </div>
        </form>

        <div className="space-y-3">
          {list.map((offer) => {
            const lifecycle = computeOfferLifecycleStatus(offer, nowMs);
            return (
              <div
                key={offer.id}
                className="p-4 rounded-xl bg-[#121212] border border-[#D4AF37]/20 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-[#F8F4E8]">{offer.title}</span>
                    <span className="px-2 py-0.5 rounded bg-[#D4AF37]/15 text-[#F4E2A1] capitalize">
                      {lifecycle}
                    </span>
                  </div>
                  <p className="text-[#AAA18E] mt-0.5">
                    {offer.offerType} · Claimed: {offer.claimedCount}
                    {offer.maxQuantity > 0 ? ` / ${offer.maxQuantity}` : ''} · Ends{' '}
                    {new Date(offer.endsAt).toLocaleDateString()}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={async () => {
                      await adminSaveVipOffer(adminUser, {
                        ...offer,
                        status: offer.status === 'paused' ? 'active' : 'paused',
                      });
                      await loadVipAdmin();
                    }}
                    className="px-3 py-1.5 rounded-lg border border-[#D4AF37]/30 text-[#F4E2A1]"
                  >
                    {offer.status === 'paused' ? 'Activate' : 'Pause'}
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await adminDeleteVipOffer(adminUser, offer.id);
                      await loadVipAdmin();
                    }}
                    className="p-1.5 text-red-400 hover:text-red-300"
                    aria-label={`Delete ${offer.title}`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[240px_1fr] gap-6 items-start">
      {/* Left VIP Control Sidebar */}
      <aside className="rounded-2xl bg-[#0D0E12] border border-[#D4AF37]/25 p-3 flex lg:flex-col gap-1 overflow-x-auto no-scrollbar">
        {ADMIN_VIP_MENU.map(({ id, label, Icon }) => {
          const active = section === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setSection(id)}
              className={`flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium whitespace-nowrap text-left transition-colors ${
                active
                  ? 'bg-[#D4AF37] text-[#080808] font-bold'
                  : 'text-[#AAA18E] hover:text-[#F8F4E8] hover:bg-white/[0.04]'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span>{label}</span>
            </button>
          );
        })}
      </aside>

      {/* Main Content Area */}
      <div className="space-y-6 min-w-0">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#D4AF37]/20 pb-4">
          <div>
            <p className="text-[11px] uppercase tracking-[0.16em] text-[#D4AF37] font-semibold">
              Super Admin VIP Command Center
            </p>
            <h2 className="font-editorial text-2xl sm:text-3xl font-semibold text-[#F8F4E8]">
              {ADMIN_VIP_MENU.find((m) => m.id === section)?.label}
            </h2>
          </div>
          <button
            type="button"
            onClick={loadVipAdmin}
            disabled={busy}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#121212] border border-[#D4AF37]/30 text-xs text-[#F4E2A1]"
          >
            {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
            Sync VIP Records
          </button>
        </div>

        {notice && (
          <div className="p-3 rounded-xl bg-[#121212] border border-[#D4AF37]/35 text-xs text-[#F4E2A1]">
            {notice}
          </div>
        )}

        {/* 1. VIP OVERVIEW */}
        {section === 'overview' && (
          <div className="space-y-6">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="p-4 rounded-2xl bg-[#121212] border border-[#D4AF37]/20">
                <p className="text-xs text-[#AAA18E]">Active VIP Members</p>
                <p className="font-mono-nums text-2xl font-bold text-[#F4E2A1] mt-1 tabular-nums">
                  {activeMembers.length}
                </p>
              </div>
              <div className="p-4 rounded-2xl bg-[#121212] border border-[#D4AF37]/20">
                <p className="text-xs text-[#AAA18E]">Cash Revenue (Subscriptions + Orders)</p>
                <p className="font-mono-nums text-2xl font-bold text-emerald-300 mt-1 tabular-nums">
                  {formatMoney(cashSubscriptionRevenue + cashOrderRevenue, currencyCode)}
                </p>
              </div>
              <div className="p-4 rounded-2xl bg-[#121212] border border-[#D4AF37]/20">
                <p className="text-xs text-[#AAA18E]">Expiring Soon</p>
                <p className="font-mono-nums text-2xl font-bold text-amber-300 mt-1 tabular-nums">
                  {expiringSoonMembers.length}
                </p>
              </div>
              <div className="p-4 rounded-2xl bg-[#121212] border border-[#D4AF37]/20">
                <p className="text-xs text-[#AAA18E]">VTX Token Redemptions</p>
                <p className="font-mono-nums text-2xl font-bold text-[#F8F4E8] mt-1 tabular-nums">
                  {redemptions.length} ({totalTokensSpentOnVip} VTX)
                </p>
              </div>
            </div>

            {/* VIP Tier Summary Cards */}
            <div className="grid grid-cols-3 gap-3">
              {ALL_TIERS.map((tier) => (
                <div
                  key={tier}
                  className="p-3.5 rounded-2xl bg-[#121212] border border-white/10 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <p className="text-[11px] uppercase tracking-wider text-[#AAA18E] font-semibold">
                      {TIER_LABEL[tier]}
                    </p>
                    <p className="text-xs text-[#7B7465] truncate">Active plan members</p>
                  </div>
                  <span
                    className={`font-mono-nums text-xl font-bold px-2.5 py-0.5 rounded-lg ${
                      tier === 'platinum'
                        ? 'bg-[#E5E7EB]/10 text-[#F8F4E8]'
                        : tier === 'gold'
                        ? 'bg-[#D4AF37]/15 text-[#F4E2A1]'
                        : 'bg-slate-400/10 text-slate-300'
                    }`}
                  >
                    {tierCounts[tier]}
                  </span>
                </div>
              ))}
            </div>

            {/* VIP Members List with Plan & Remaining Time */}
            <div className="p-5 rounded-2xl bg-[#121212] border border-[#D4AF37]/20 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-semibold text-[#F8F4E8] flex items-center gap-2">
                    <Crown className="w-4 h-4 text-[#D4AF37]" />
                    <span>VIP Members, Plans & Remaining Time</span>
                  </h3>
                  <p className="text-[11px] text-[#AAA18E] mt-0.5">
                    Sorted by soonest expiration so you can monitor active subscriptions
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {([
                    { id: 'all', label: `All (${evaluatedMemberships.length})` },
                    { id: 'active', label: `Active (${activeMembers.length})` },
                    { id: 'expiring', label: `Expiring (${expiringSoonMembers.length})` },
                    { id: 'expired', label: `Expired (${expiredOrInactiveMembers.length})` },
                  ] as const).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setVipListFilter(tab.id)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors whitespace-nowrap ${
                        vipListFilter === tab.id
                          ? 'bg-[#D4AF37]/20 text-[#F4E2A1] border border-[#D4AF37]/40'
                          : 'bg-[#1A1A1A] text-[#AAA18E] border border-white/10 hover:text-[#F8F4E8]'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              </div>

              {filteredOverviewVips.length === 0 ? (
                <div className="py-10 text-center rounded-xl bg-[#1A1A1A]/60 border border-dashed border-white/10">
                  <Crown className="w-7 h-7 text-[#D4AF37]/40 mx-auto mb-2" />
                  <p className="text-xs text-[#AAA18E]">No VIP members match this filter yet.</p>
                </div>
              ) : (
                <div className="divide-y divide-white/[0.06] rounded-xl border border-white/10 bg-[#171717] overflow-hidden">
                  {filteredOverviewVips.slice(0, 20).map(({ membership, evalState }) => {
                    const rem = formatRemainingTime(membership.expiresAtMs, membership.graceEndsAtMs);
                    const totalDurationMs = Math.max(
                      86400_000,
                      membership.expiresAtMs - (membership.activatedAtMs || membership.expiresAtMs - (membership.durationMonths || 1) * 30 * 86400_000)
                    );
                    const msLeft = Math.max(0, membership.expiresAtMs - nowMs);
                    const barPct = evalState.isActiveVip
                      ? Math.max(4, Math.min(100, Math.round((msLeft / totalDurationMs) * 100)))
                      : 0;
                    const tier = (evalState.tier || membership.tier || 'silver') as VipTier;
                    const initial = (membership.displayName || membership.email || 'V')[0]?.toUpperCase() || 'V';

                    return (
                      <div
                        key={membership.uid}
                        className="p-3.5 sm:p-4 hover:bg-white/[0.025] transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div
                            className={`w-9 h-9 rounded-xl flex items-center justify-center text-xs font-bold shrink-0 border ${
                              tier === 'platinum'
                                ? 'bg-white/10 border-white/25 text-white'
                                : tier === 'gold'
                                ? 'bg-[#D4AF37]/15 border-[#D4AF37]/40 text-[#F4E2A1]'
                                : 'bg-slate-500/15 border-slate-400/30 text-slate-200'
                            }`}
                          >
                            {initial}
                          </div>
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <p className="text-xs sm:text-sm font-semibold text-[#F8F4E8] truncate">
                                {membership.displayName || 'VIP Member'}
                              </p>
                              <span
                                className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider ${
                                  tier === 'platinum'
                                    ? 'bg-white/15 text-white'
                                    : tier === 'gold'
                                    ? 'bg-[#D4AF37]/20 text-[#F4E2A1]'
                                    : 'bg-slate-500/20 text-slate-200'
                                }`}
                              >
                                {TIER_LABEL[tier]}
                              </span>
                            </div>
                            <p className="text-[11px] text-[#AAA18E] truncate mt-0.5">
                              {membership.email} · <span className="text-[#D4AF37]/90 font-medium">{membership.planName || `${TIER_LABEL[tier]} VIP`}</span>
                            </p>
                          </div>
                        </div>

                        <div className="sm:w-56 shrink-0 space-y-1.5">
                          <div className="flex items-center justify-between gap-2 text-[11px]">
                            <span
                              className={`inline-flex items-center gap-1 font-mono font-semibold ${
                                rem.tone === 'emerald'
                                  ? 'text-emerald-400'
                                  : rem.tone === 'amber'
                                  ? 'text-amber-300'
                                  : 'text-red-400'
                              }`}
                            >
                              <Clock className="w-3 h-3 shrink-0" />
                              {rem.label}
                            </span>
                            <span className="text-[10px] text-[#8E8677] capitalize">
                              {evalState.effectiveStatus}
                            </span>
                          </div>
                          <div className="h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
                            <div
                              className={`h-full rounded-full transition-all ${
                                rem.tone === 'emerald'
                                  ? 'bg-emerald-400'
                                  : rem.tone === 'amber'
                                  ? 'bg-amber-400'
                                  : 'bg-red-500/70'
                              }`}
                              style={{ width: `${barPct}%` }}
                            />
                          </div>
                          <p className="text-[10px] text-[#8E8677] flex items-center justify-between">
                            <span>{membership.durationMonths ? `${membership.durationMonths} mo cycle` : 'Subscription'}</span>
                            <span>
                              {evalState.isActiveVip ? 'Ends ' : 'Ended '}
                              {formatDate(membership.expiresAtMs)}
                            </span>
                          </p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {filteredOverviewVips.length > 20 && (
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => setSection('active_members')}
                    className="text-xs font-semibold text-[#D4AF37] hover:text-[#F4E2A1] transition-colors"
                  >
                    View all {filteredOverviewVips.length} VIP members →
                  </button>
                </div>
              )}
            </div>

            {/* Priority Support Queue Snapshot */}
            <div className="p-5 rounded-2xl bg-[#121212] border border-[#D4AF37]/20 space-y-3">
              <h3 className="text-sm font-semibold text-[#F8F4E8]">
                VIP Concierge Support Queue ({supportTickets.filter((t) => t.status !== 'resolved').length} open)
              </h3>
              {supportTickets.length === 0 ? (
                <p className="text-xs text-[#AAA18E]">No VIP support tickets.</p>
              ) : (
                <div className="space-y-3">
                  {supportTickets.slice(0, 8).map((t) => (
                    <div
                      key={t.id}
                      className="p-3.5 rounded-xl bg-[#1A1A1A] border border-white/10 space-y-2 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-[#F8F4E8]">
                          {t.subject} · {t.displayName} ({t.vipTier})
                        </span>
                        <span className="text-[#D4AF37] capitalize">{t.priority} / {t.status}</span>
                      </div>
                      <p className="text-[#AAA18E]">{t.message}</p>
                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={ticketReplies[t.id] ?? t.adminReply ?? ''}
                          onChange={(e) => setTicketReplies({ ...ticketReplies, [t.id]: e.target.value })}
                          placeholder="Reply to member…"
                          className="flex-1 px-3 py-1.5 rounded-lg bg-[#080808] border border-white/10 text-[#F8F4E8]"
                        />
                        <button
                          type="button"
                          onClick={async () => {
                            await adminUpdateSupportTicket(
                              adminUser,
                              t,
                              'resolved',
                              ticketReplies[t.id] ?? t.adminReply ?? ''
                            );
                            setNotice(`Resolved ticket ${t.id}.`);
                            await loadVipAdmin();
                          }}
                          className="px-3 py-1.5 rounded-lg bg-[#D4AF37] text-[#080808] font-bold"
                        >
                          Reply & Resolve
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* 2. MEMBERSHIP PLANS */}
        {section === 'plans' && (
          <div className="space-y-5">
            {editingPlan && (
              <form
                onSubmit={handleSavePlan}
                className="p-5 rounded-2xl bg-[#121212] border border-[#D4AF37]/40 space-y-4 text-xs"
              >
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-[#F4E2A1]">
                    Configure Plan: {editingPlan.name} ({TIER_LABEL[editingPlan.tier]})
                  </h3>
                  <button type="button" onClick={() => setEditingPlan(null)} className="text-[#AAA18E]">
                    Cancel
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <label className="text-[#AAA18E]">
                    Plan Name
                    <input
                      type="text"
                      value={editingPlan.name ?? ''}
                      onChange={(e) => setEditingPlan({ ...editingPlan, name: e.target.value })}
                      className="mt-1 w-full px-3 py-2 rounded-lg bg-[#1A1A1A] border border-white/10 text-[#F8F4E8]"
                    />
                  </label>
                  <label className="text-[#AAA18E]">
                    Product Discount (%)
                    <input
                      type="number"
                      min={0}
                      max={95}
                      value={editingPlan.productDiscountPct ?? 0}
                      onChange={(e) =>
                        setEditingPlan({ ...editingPlan, productDiscountPct: Number(e.target.value) })
                      }
                      className="mt-1 w-full px-3 py-2 rounded-lg bg-[#1A1A1A] border border-white/10 font-mono-nums text-[#F8F4E8]"
                    />
                  </label>
                  <label className="text-[#AAA18E]">
                    Early Access Hours
                    <input
                      type="number"
                      min={0}
                      value={editingPlan.earlyAccessHours ?? 0}
                      onChange={(e) =>
                        setEditingPlan({ ...editingPlan, earlyAccessHours: Number(e.target.value) })
                      }
                      className="mt-1 w-full px-3 py-2 rounded-lg bg-[#1A1A1A] border border-white/10 font-mono-nums text-[#F8F4E8]"
                    />
                  </label>
                  <label className="text-[#AAA18E]">
                    Grace Period (days)
                    <input
                      type="number"
                      min={0}
                      value={editingPlan.gracePeriodDays ?? 0}
                      onChange={(e) =>
                        setEditingPlan({ ...editingPlan, gracePeriodDays: Number(e.target.value) })
                      }
                      className="mt-1 w-full px-3 py-2 rounded-lg bg-[#1A1A1A] border border-white/10 font-mono-nums text-[#F8F4E8]"
                    />
                  </label>
                  <div className="text-[#AAA18E] space-y-1">
                    <span>Status</span>
                    <CustomSelect
                      value={editingPlan.status ?? 'active'}
                      onChange={(val) =>
                        setEditingPlan({
                          ...editingPlan,
                          status: val as 'active' | 'inactive',
                        })
                      }
                      accent="amber"
                      options={[
                        { value: 'active', label: 'Active', badge: 'ON' },
                        { value: 'inactive', label: 'Inactive', badge: 'OFF' },
                      ]}
                    />
                  </div>
                </div>

                {/* Durations & Dynamic Prices */}
                <div className="space-y-2">
                  <p className="font-semibold text-[#AAA18E]">Billing Durations & Prices</p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                    {(editingPlan.durations || []).map((dur, idx) => (
                      <div key={dur.months} className="p-3 rounded-xl bg-[#1A1A1A] border border-white/10 space-y-2">
                        <label className="flex items-center justify-between">
                          <span className="font-semibold text-[#F8F4E8]">{dur.months} Months</span>
                          <input
                            type="checkbox"
                            checked={Boolean(dur.enabled)}
                            onChange={(e) => {
                              const next = [...(editingPlan.durations || [])];
                              next[idx] = { ...dur, enabled: e.target.checked };
                              setEditingPlan({ ...editingPlan, durations: next });
                            }}
                            className="accent-[#D4AF37]"
                          />
                        </label>
                        <input
                          type="number"
                          step="0.01"
                          min={0}
                          value={dur.price ?? 0}
                          onChange={(e) => {
                            const next = [...(editingPlan.durations || [])];
                            next[idx] = { ...dur, price: Number(e.target.value) };
                            setEditingPlan({ ...editingPlan, durations: next });
                          }}
                          className="w-full px-2.5 py-1.5 rounded bg-[#080808] border border-white/10 font-mono-nums text-[#F4E2A1]"
                        />
                      </div>
                    ))}
                  </div>
                </div>

                <label className="block text-[#AAA18E]">
                  Configured Benefits (one per line — only these appear on VIP pages)
                  <textarea
                    rows={4}
                    value={planBenefitsText}
                    onChange={(e) => setPlanBenefitsText(e.target.value)}
                    className="mt-1 w-full px-3 py-2 rounded-lg bg-[#1A1A1A] border border-white/10 text-[#F8F4E8]"
                  />
                </label>

                <button
                  type="submit"
                  className="px-5 py-2.5 rounded-xl bg-[#D4AF37] text-[#080808] font-bold"
                >
                  Save Plan Configuration
                </button>
              </form>
            )}

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {plans.map((p) => (
                <div key={p.id} className="p-5 rounded-2xl bg-[#121212] border border-[#D4AF37]/25 space-y-3 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-sm text-[#F4E2A1]">{p.name}</span>
                    <span className="capitalize text-[#AAA18E]">{p.status}</span>
                  </div>
                  <p className="text-[#AAA18E]">{p.description}</p>
                  <p className="font-mono-nums text-[#F8F4E8]">
                    Discount: {p.productDiscountPct}% · Early Access: {p.earlyAccessHours}h · Grace: {p.gracePeriodDays}d
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingPlan(p);
                      setPlanBenefitsText((p.benefits || []).join('\n'));
                    }}
                    className="w-full py-2 rounded-xl border border-[#D4AF37]/40 text-[#F4E2A1] font-semibold hover:bg-[#D4AF37]/10"
                  >
                    Edit Plan & Prices
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* 3. ACTIVE MEMBERS & 4. EXPIRED MEMBERS */}
        {(section === 'active_members' || section === 'expired_members') && (
          <div className="space-y-4">
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search member name or email…"
              className="w-full max-w-sm px-3.5 py-2 rounded-xl bg-[#121212] border border-[#D4AF37]/25 text-xs text-[#F8F4E8] outline-none"
            />
            {(section === 'active_members' ? activeMembers : expiredOrInactiveMembers).length === 0 ? (
              <div className="p-10 text-center rounded-2xl bg-[#121212] border border-[#D4AF37]/20 text-xs text-[#AAA18E]">
                No members match this filter.
              </div>
            ) : (
              <div className="space-y-3">
                {(section === 'active_members' ? activeMembers : expiredOrInactiveMembers)
                  .filter(({ membership }) => {
                    const q = search.trim().toLowerCase();
                    if (!q) return true;
                    return (
                      membership.email.toLowerCase().includes(q) ||
                      membership.displayName.toLowerCase().includes(q)
                    );
                  })
                  .map(({ membership, evalState }) => (
                    <div
                      key={membership.uid}
                      className="p-4 rounded-2xl bg-[#121212] border border-[#D4AF37]/20 flex flex-col lg:flex-row lg:items-center justify-between gap-4 text-xs"
                    >
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-sm text-[#F8F4E8]">{membership.displayName}</span>
                          <span className="px-2 py-0.5 rounded bg-[#D4AF37]/15 text-[#F4E2A1]">
                            {TIER_LABEL[membership.tier]} · {membership.accountType}
                          </span>
                          <span className="text-[#AAA18E] capitalize">{evalState.effectiveStatus.replace('_', ' ')}</span>
                        </div>
                        <p className="text-[#AAA18E] font-mono-nums">
                          {membership.email} · Expires {new Date(membership.expiresAtMs).toLocaleDateString()}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={async () => {
                            await adminManageMembership({
                              admin: adminUser,
                              targetMembership: membership,
                              action: 'extend_30d',
                            });
                            await loadVipAdmin();
                          }}
                          className="px-3 py-1.5 rounded-lg bg-[#D4AF37] text-[#080808] font-bold"
                        >
                          Extend +30d
                        </button>
                        {evalState.effectiveStatus === 'suspended' ? (
                          <button
                            type="button"
                            onClick={async () => {
                              await adminManageMembership({
                                admin: adminUser,
                                targetMembership: membership,
                                action: 'restore',
                              });
                              await loadVipAdmin();
                            }}
                            className="px-3 py-1.5 rounded-lg border border-emerald-400/40 text-emerald-300"
                          >
                            Restore
                          </button>
                        ) : (
                          <div className="flex items-center gap-1.5">
                            <input
                              type="text"
                              value={suspendReasons[membership.uid] || ''}
                              onChange={(e) =>
                                setSuspendReasons({ ...suspendReasons, [membership.uid]: e.target.value })
                              }
                              placeholder="Suspend reason…"
                              className="px-2.5 py-1.5 rounded-lg bg-[#1A1A1A] border border-white/10 text-[#F8F4E8] w-36"
                            />
                            <button
                              type="button"
                              onClick={async () => {
                                await adminManageMembership({
                                  admin: adminUser,
                                  targetMembership: membership,
                                  action: 'suspend',
                                  reason: suspendReasons[membership.uid] || 'Suspended by Super Admin',
                                });
                                await loadVipAdmin();
                              }}
                              className="px-3 py-1.5 rounded-lg border border-red-400/35 text-red-300"
                            >
                              Suspend
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
              </div>
            )}
          </div>
        )}

        {/* 5. PENDING & VERIFIED PAYMENTS */}
        {section === 'payments' && (
          <div className="space-y-4">
            <div className="flex gap-2">
              {(['all', 'succeeded', 'failed', 'pending'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setPaymentStatusFilter(st)}
                  className={`px-3 py-1.5 rounded-lg text-xs capitalize border ${
                    paymentStatusFilter === st
                      ? 'bg-[#D4AF37] text-[#080808] border-[#D4AF37] font-bold'
                      : 'bg-[#121212] text-[#AAA18E] border-white/10'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
            <div className="overflow-x-auto rounded-2xl bg-[#121212] border border-[#D4AF37]/20">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#D4AF37]/15 text-[#AAA18E]">
                  <tr>
                    <th className="py-3 px-4">User / Ref</th>
                    <th className="py-3 px-4">Plan</th>
                    <th className="py-3 px-4">Provider</th>
                    <th className="py-3 px-4">Total</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4">Date</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06]">
                  {payments
                    .filter((p) => paymentStatusFilter === 'all' || p.status === paymentStatusFilter)
                    .map((p) => (
                      <tr key={p.id}>
                        <td className="py-3 px-4">
                          <p className="text-[#F8F4E8]">{p.userEmail}</p>
                          <p className="font-mono-nums text-[10px] text-[#AAA18E]">{p.transactionRef}</p>
                        </td>
                        <td className="py-3 px-4 text-[#F4E2A1]">{p.planName} ({p.durationMonths}m)</td>
                        <td className="py-3 px-4 text-[#AAA18E]">{p.provider}</td>
                        <td className="py-3 px-4 font-mono-nums text-[#F8F4E8]">${p.totalAmount.toFixed(2)}</td>
                        <td className="py-3 px-4 capitalize">
                          <span className={p.status === 'succeeded' ? 'text-emerald-300' : 'text-red-300'}>
                            {p.status}
                          </span>
                        </td>
                        <td className="py-3 px-4 font-mono-nums text-[#AAA18E]">{formatDate(p.createdAt)}</td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* 6. MEMBERSHIP HISTORY */}
        {section === 'history' && (
          <div className="space-y-3">
            {events.map((ev) => (
              <div
                key={ev.id}
                className="p-4 rounded-xl bg-[#121212] border border-[#D4AF37]/20 flex items-center justify-between gap-4 text-xs"
              >
                <div>
                  <span className="font-semibold text-[#D4AF37] capitalize">{ev.eventType.replace('_', ' ')}</span>
                  <p className="text-[#F8F4E8] mt-0.5">{ev.summary}</p>
                  <p className="font-mono-nums text-[10px] text-[#AAA18E] mt-0.5">UID: {ev.uid}</p>
                </div>
                <span className="font-mono-nums text-[#AAA18E] shrink-0">{formatDate(ev.createdAt)}</span>
              </div>
            ))}
          </div>
        )}

        {/* 7. VIP PRODUCTS */}
        {section === 'products' && (
          <form
            onSubmit={handleSaveProductConfig}
            className="p-6 rounded-2xl bg-[#121212] border border-[#D4AF37]/25 space-y-5 text-xs"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="text-[#AAA18E] space-y-1">
                <span>Select Catalog Product</span>
                <CustomSelect
                  value={selectedProductId}
                  onChange={(val) => {
                    const found = allApps.find((a) => a.id === val);
                    if (found) loadAppIntoProductEditor(found);
                  }}
                  searchable
                  accent="amber"
                  placeholder="Choose a product…"
                  options={allApps.map((a) => ({
                    value: a.id,
                    label: a.title,
                    description: a.category,
                  }))}
                />
              </div>

              <label className="text-[#AAA18E]">
                VIP Collection Tag
                <input
                  type="text"
                  value={prodCollection}
                  onChange={(e) => setProdCollection(e.target.value)}
                  placeholder="Premium Apps / Limited Editions / VIP Digital Courses"
                  className="mt-1 w-full px-3 py-2.5 rounded-xl bg-[#1A1A1A] border border-white/10 text-sm text-[#F8F4E8]"
                />
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="text-[#AAA18E] space-y-1">
                <span>Base Store Pricing</span>
                <CustomSelect
                  value={prodPricingType}
                  onChange={(val) => setProdPricingType(val as 'free' | 'paid' | 'token')}
                  accent="amber"
                  options={[
                    { value: 'free', label: 'Free' },
                    { value: 'paid', label: `Paid (${activeCurrency.code})` },
                    { value: 'token', label: 'Token Paid (VTX)' },
                  ]}
                />
              </div>
              <label className="text-[#AAA18E]">
                List Price ({activeCurrency.code})
                <input
                  type="number"
                  step={activeCurrency.decimals === 0 ? '1' : '0.01'}
                  min={0}
                  value={prodPriceUsd}
                  onChange={(e) => setProdPriceUsd(Number(e.target.value))}
                  className="mt-1 w-full px-3 py-2 rounded-lg bg-[#1A1A1A] border border-white/10 font-mono-nums text-[#F8F4E8]"
                />
                {currencyCode !== 'USD' && prodPriceUsd > 0 && (() => {
                  const previewUsd = convertToUsd(prodPriceUsd, currencyCode);
                  return (
                    <span className="block text-[10px] text-emerald-400 mt-0.5 font-mono">
                      ≈ ${previewUsd.toFixed(previewUsd < 1 ? 4 : 2)} USD
                    </span>
                  );
                })()}
              </label>
              <label className="text-[#AAA18E]">
                Standard Token Cost (VTX)
                <input
                  type="number"
                  min={0}
                  value={prodTokenPrice}
                  onChange={(e) => setProdTokenPrice(Number(e.target.value))}
                  className="mt-1 w-full px-3 py-2 rounded-lg bg-[#1A1A1A] border border-white/10 font-mono-nums text-[#F8F4E8]"
                />
              </label>
              <label className="text-[#AAA18E]">
                VIP Special Price ({activeCurrency.code})
                <input
                  type="number"
                  step={activeCurrency.decimals === 0 ? '1' : '0.01'}
                  min={0}
                  value={prodVipPriceUsd}
                  onChange={(e) => setProdVipPriceUsd(Number(e.target.value))}
                  className="mt-1 w-full px-3 py-2 rounded-lg bg-[#1A1A1A] border border-white/10 font-mono-nums text-[#F4E2A1]"
                />
                {currencyCode !== 'USD' && prodVipPriceUsd > 0 && (() => {
                  const previewUsd = convertToUsd(prodVipPriceUsd, currencyCode);
                  return (
                    <span className="block text-[10px] text-amber-300 mt-0.5 font-mono">
                      ≈ ${previewUsd.toFixed(previewUsd < 1 ? 4 : 2)} USD
                    </span>
                  );
                })()}
              </label>
              <label className="text-[#AAA18E]">
                VIP Discount (%)
                <input
                  type="number"
                  min={0}
                  max={95}
                  value={prodVipDiscountPct}
                  onChange={(e) => setProdVipDiscountPct(Number(e.target.value))}
                  className="mt-1 w-full px-3 py-2 rounded-lg bg-[#1A1A1A] border border-white/10 font-mono-nums text-[#F4E2A1]"
                />
              </label>
              <label className="text-[#AAA18E]">
                VIP Token Cost (VTX)
                <input
                  type="number"
                  min={0}
                  value={prodVipTokenPrice}
                  onChange={(e) => setProdVipTokenPrice(Number(e.target.value))}
                  className="mt-1 w-full px-3 py-2 rounded-lg bg-[#1A1A1A] border border-white/10 font-mono-nums text-[#F4E2A1]"
                />
              </label>
            </div>

            <div className="space-y-2">
              <p className="text-[#AAA18E] font-semibold">VIP Access Rules (multi-select)</p>
              <div className="flex flex-wrap gap-2">
                {ALL_ACCESS_TYPES.map((t) => {
                  const active = prodAccessTypes.includes(t);
                  return (
                    <button
                      key={t}
                      type="button"
                      onClick={() =>
                        setProdAccessTypes((prev) =>
                          active ? prev.filter((x) => x !== t) : [...prev, t]
                        )
                      }
                      className={`px-3 py-1.5 rounded-lg border ${
                        active
                          ? 'bg-[#D4AF37]/20 border-[#D4AF37] text-[#F4E2A1]'
                          : 'bg-[#1A1A1A] border-white/10 text-[#AAA18E]'
                      }`}
                    >
                      {t}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="text-[#AAA18E]">
                Early Access Start (optional)
                <input
                  type="datetime-local"
                  value={prodEarlyStart}
                  onChange={(e) => setProdEarlyStart(e.target.value)}
                  className="mt-1 w-full px-3 py-2 rounded-lg bg-[#1A1A1A] border border-white/10 font-mono-nums text-[#F8F4E8]"
                />
              </label>
              <label className="text-[#AAA18E]">
                Public Release Date (optional)
                <input
                  type="datetime-local"
                  value={prodPublicRelease}
                  onChange={(e) => setProdPublicRelease(e.target.value)}
                  className="mt-1 w-full px-3 py-2 rounded-lg bg-[#1A1A1A] border border-white/10 font-mono-nums text-[#F8F4E8]"
                />
              </label>
            </div>

            <button
              type="submit"
              disabled={busy}
              className="px-5 py-2.5 rounded-xl bg-[#D4AF37] hover:bg-[#F4E2A1] text-[#080808] font-bold"
            >
              Save Product VIP Rules
            </button>
          </form>
        )}

        {/* 8. VIP OFFERS, 9. FLASH DEALS, 11. VIP BUNDLES, 12. TOKEN OFFERS */}
        {section === 'offers' && renderOfferManager(undefined, 'VIP Offer')}
        {section === 'flash_deals' && renderOfferManager('flash_deal', 'Flash Deal')}
        {section === 'bundles' && renderOfferManager('bundle', 'VIP Bundle')}
        {section === 'token_offers' && renderOfferManager('token_offer', 'VIP Token Offer')}

        {/* 10. EARLY ACCESS */}
        {section === 'early_access' && (
          <div className="space-y-4">
            <p className="text-xs text-[#AAA18E]">
              Products configured with <span className="text-[#F4E2A1]">vip_early_access</span>. Edit any title in VIP Products to change launch dates.
            </p>
            <div className="space-y-3">
              {allApps
                .filter((a) => a.vipAccessTypes?.includes('vip_early_access') || a.earlyAccessStartAt)
                .map((app) => (
                  <div
                    key={app.id}
                    className="p-4 rounded-xl bg-[#121212] border border-[#D4AF37]/20 flex items-center justify-between gap-4 text-xs"
                  >
                    <div>
                      <p className="font-semibold text-[#F8F4E8]">{app.title}</p>
                      <p className="font-mono-nums text-[#AAA18E] mt-0.5">
                        Window: {app.earlyAccessStartAt ? new Date(app.earlyAccessStartAt).toLocaleString() : 'Auto'} →{' '}
                        {app.publicReleaseAt ? new Date(app.publicReleaseAt).toLocaleString() : 'Scheduled'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        loadAppIntoProductEditor(app);
                        setSection('products');
                      }}
                      className="px-3 py-1.5 rounded-lg border border-[#D4AF37]/40 text-[#F4E2A1]"
                    >
                      Configure Window
                    </button>
                  </div>
                ))}
            </div>
          </div>
        )}

        {/* 13. VIP CAMPAIGNS */}
        {section === 'campaigns' && (
          <div className="space-y-5">
            <form
              onSubmit={handleSaveCampaign}
              className="p-5 rounded-2xl bg-[#121212] border border-[#D4AF37]/25 space-y-4 text-xs"
            >
              <h3 className="text-sm font-semibold text-[#F8F4E8]">Launch VIP Campaign</h3>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <label className="text-[#AAA18E]">
                  Campaign Title
                  <input
                    type="text"
                    required
                    value={campDraft.title}
                    onChange={(e) => setCampDraft({ ...campDraft, title: e.target.value })}
                    className="mt-1 w-full px-3 py-2 rounded-lg bg-[#1A1A1A] border border-white/10 text-[#F8F4E8]"
                  />
                </label>
                <label className="text-[#AAA18E]">
                  Theme
                  <input
                    type="text"
                    value={campDraft.theme}
                    onChange={(e) => setCampDraft({ ...campDraft, theme: e.target.value })}
                    className="mt-1 w-full px-3 py-2 rounded-lg bg-[#1A1A1A] border border-white/10 text-[#F8F4E8]"
                  />
                </label>
                <div className="text-[#AAA18E] space-y-1">
                  <span>Status</span>
                  <CustomSelect
                    value={campDraft.status}
                    onChange={(val) =>
                      setCampDraft({ ...campDraft, status: val as VipCampaign['status'] })
                    }
                    accent="amber"
                    options={[
                      { value: 'active', label: 'Active' },
                      { value: 'scheduled', label: 'Scheduled' },
                      { value: 'paused', label: 'Paused' },
                      { value: 'ended', label: 'Ended' },
                    ]}
                  />
                </div>
              </div>
              <label className="block text-[#AAA18E]">
                Subtitle
                <input
                  type="text"
                  value={campDraft.subtitle}
                  onChange={(e) => setCampDraft({ ...campDraft, subtitle: e.target.value })}
                  className="mt-1 w-full px-3 py-2 rounded-lg bg-[#1A1A1A] border border-white/10 text-[#F8F4E8]"
                />
              </label>
              <button type="submit" className="px-4 py-2 rounded-xl bg-[#D4AF37] text-[#080808] font-bold">
                Save Campaign
              </button>
            </form>

            <div className="space-y-3">
              {campaigns.map((c) => (
                <div key={c.id} className="p-4 rounded-xl bg-[#121212] border border-[#D4AF37]/20 flex items-center justify-between text-xs">
                  <div>
                    <p className="font-semibold text-[#F8F4E8]">{c.title} ({c.theme})</p>
                    <p className="text-[#AAA18E]">{c.subtitle}</p>
                  </div>
                  <span className="capitalize text-[#D4AF37]">{c.status}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* 14. VIP DISCOUNTS SUMMARY */}
        {section === 'discounts' && (
          <div className="space-y-4 text-xs">
            <div className="p-5 rounded-2xl bg-[#121212] border border-[#D4AF37]/20 space-y-2">
              <p className="font-semibold text-[#F4E2A1]">Anti-Double-Discount Enforcement Active</p>
              <p className="text-[#AAA18E]">
                The pricing engine evaluates plan discounts, product VIP overrides, and active promotional offers together, automatically applying only the single lowest valid price so discounts never compound destructively.
              </p>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {plans.map((p) => (
                <div key={p.id} className="p-4 rounded-xl bg-[#121212] border border-[#D4AF37]/20 space-y-1">
                  <p className="font-semibold text-[#F8F4E8]">{p.name}</p>
                  <p className="font-mono-nums text-[#F4E2A1]">{p.productDiscountPct}% off (max ${p.maxDiscountUsd})</p>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* 15. MEMBERSHIP RENEWALS */}
        {section === 'renewals' && (
          <div className="space-y-3 text-xs">
            {memberships.map((m) => {
              const st = evaluateMembershipState(m, settings, nowMs);
              return (
                <div key={m.uid} className="p-4 rounded-xl bg-[#121212] border border-[#D4AF37]/20 flex items-center justify-between">
                  <div>
                    <p className="font-semibold text-[#F8F4E8]">{m.displayName} ({m.planName})</p>
                    <p className="font-mono-nums text-[#AAA18E]">
                      Auto-renew: {m.autoRenew ? 'ON' : 'OFF'} · Expires: {new Date(m.expiresAtMs).toLocaleDateString()} ({st.daysRemaining}d left)
                    </p>
                  </div>
                  <span className="capitalize text-[#D4AF37]">{st.effectiveStatus.replace('_', ' ')}</span>
                </div>
              );
            })}
          </div>
        )}

        {/* 16. VIP REPORTS */}
        {section === 'reports' && (
          <div className="space-y-5 text-xs">
            <div className="flex items-center justify-between">
              <p className="text-[#AAA18E]">
                Real USD subscription & product revenue separated cleanly from non-cash VTX Token Redemptions.
              </p>
              <button
                type="button"
                onClick={handleDownloadCsvReport}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#D4AF37] text-[#080808] font-bold"
              >
                <Download className="w-3.5 h-3.5" />
                Export CSV Report
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <div className="p-5 rounded-2xl bg-[#121212] border border-[#D4AF37]/20">
                <p className="text-[#AAA18E]">Subscription Cash Revenue</p>
                <p className="font-mono-nums text-2xl font-bold text-emerald-300 mt-1">
                  ${cashSubscriptionRevenue.toFixed(2)}
                </p>
              </div>
              <div className="p-5 rounded-2xl bg-[#121212] border border-[#D4AF37]/20">
                <p className="text-[#AAA18E]">VIP Product Order Revenue</p>
                <p className="font-mono-nums text-2xl font-bold text-emerald-300 mt-1">
                  ${cashOrderRevenue.toFixed(2)}
                </p>
              </div>
              <div className="p-5 rounded-2xl bg-[#121212] border border-[#D4AF37]/20">
                <p className="text-[#AAA18E]">Non-Cash VTX Token Volume</p>
                <p className="font-mono-nums text-2xl font-bold text-[#F4E2A1] mt-1">
                  {totalTokensSpentOnVip} VTX ({redemptions.length} claims)
                </p>
              </div>
            </div>
          </div>
        )}

        {/* 17. VIP SETTINGS */}
        {section === 'settings' && (
          <form onSubmit={handleSaveSettings} className="p-6 rounded-2xl bg-[#121212] border border-[#D4AF37]/25 space-y-5 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="flex items-center justify-between p-3 rounded-xl bg-[#1A1A1A] border border-white/10">
                <span className="text-[#F8F4E8]">Require Verified Email for VIP</span>
                <input
                  type="checkbox"
                  checked={Boolean(settings.requireVerifiedEmail)}
                  onChange={(e) =>
                    setSettings({ ...settings, requireVerifiedEmail: e.target.checked })
                  }
                  className="accent-[#D4AF37]"
                />
              </label>
              <label className="flex items-center justify-between p-3 rounded-xl bg-[#1A1A1A] border border-white/10">
                <span className="text-[#F8F4E8]">Require Verified Phone for VIP</span>
                <input
                  type="checkbox"
                  checked={Boolean(settings.requireVerifiedPhone)}
                  onChange={(e) =>
                    setSettings({ ...settings, requireVerifiedPhone: e.target.checked })
                  }
                  className="accent-[#D4AF37]"
                />
              </label>
              <label className="flex items-center justify-between p-3 rounded-xl bg-[#1A1A1A] border border-white/10">
                <span className="text-[#F8F4E8]">Automatic Expiration Enforcement</span>
                <input
                  type="checkbox"
                  checked={Boolean(settings.autoExpireEnabled)}
                  onChange={(e) =>
                    setSettings({ ...settings, autoExpireEnabled: e.target.checked })
                  }
                  className="accent-[#D4AF37]"
                />
              </label>
              <label className="text-[#AAA18E]">
                Minimum Account Age (days)
                <input
                  type="number"
                  min={0}
                  value={settings.minAccountAgeDays ?? 0}
                  onChange={(e) =>
                    setSettings({ ...settings, minAccountAgeDays: Number(e.target.value) })
                  }
                  className="mt-1 w-full px-3 py-2 rounded-lg bg-[#1A1A1A] border border-white/10 font-mono-nums text-[#F8F4E8]"
                />
              </label>
              <label className="text-[#AAA18E]">
                VIP Seller Commission Fee (%)
                <input
                  type="number"
                  min={0}
                  max={50}
                  value={settings.vipSellerCommissionRate ?? 0}
                  onChange={(e) =>
                    setSettings({ ...settings, vipSellerCommissionRate: Number(e.target.value) })
                  }
                  className="mt-1 w-full px-3 py-2 rounded-lg bg-[#1A1A1A] border border-white/10 font-mono-nums text-[#F4E2A1]"
                />
              </label>
              <label className="text-[#AAA18E]">
                Standard Seller Commission Fee (%)
                <input
                  type="number"
                  min={0}
                  max={50}
                  value={settings.standardSellerCommissionRate ?? 0}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      standardSellerCommissionRate: Number(e.target.value),
                    })
                  }
                  className="mt-1 w-full px-3 py-2 rounded-lg bg-[#1A1A1A] border border-white/10 font-mono-nums text-[#F8F4E8]"
                />
              </label>
              <label className="text-[#AAA18E]">
                Default Grace Period (days)
                <input
                  type="number"
                  min={0}
                  max={30}
                  value={settings.defaultGracePeriodDays ?? 0}
                  onChange={(e) =>
                    setSettings({ ...settings, defaultGracePeriodDays: Number(e.target.value) })
                  }
                  className="mt-1 w-full px-3 py-2 rounded-lg bg-[#1A1A1A] border border-white/10 font-mono-nums text-[#F8F4E8]"
                />
              </label>
              <label className="text-[#AAA18E]">
                Eligible Countries (comma-separated ISO codes, blank = all)
                <input
                  type="text"
                  value={(settings.eligibleCountries || []).join(', ')}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      eligibleCountries: e.target.value
                        .split(',')
                        .map((c) => c.trim().toUpperCase())
                        .filter(Boolean),
                    })
                  }
                  placeholder="US, TZ, GB"
                  className="mt-1 w-full px-3 py-2 rounded-lg bg-[#1A1A1A] border border-white/10 text-[#F8F4E8]"
                />
              </label>
            </div>

            <label className="block text-[#AAA18E]">
              VIP Membership Terms & Renewal Conditions
              <textarea
                rows={4}
                value={settings.vipTermsText ?? ''}
                onChange={(e) => setSettings({ ...settings, vipTermsText: e.target.value })}
                className="mt-1 w-full px-3 py-2 rounded-lg bg-[#1A1A1A] border border-white/10 text-[#F8F4E8]"
              />
            </label>

            <button
              type="submit"
              disabled={busy}
              className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-[#D4AF37] hover:bg-[#F4E2A1] text-[#080808] font-bold"
            >
              <Check className="w-3.5 h-3.5" />
              Save VIP Policy Settings
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
