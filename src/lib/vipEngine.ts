import type {
  AppEntry,
  AppPricingType,
  VipCampaign,
  VipEligibilitySettings,
  VipMembership,
  VipMembershipStatus,
  VipOffer,
  VipOfferStatus,
  VipPlan,
  VipProductAccessType,
  VipTier,
} from '../types/marketplace';

export const TIER_RANK: Record<VipTier, number> = {
  silver: 1,
  gold: 2,
  platinum: 3,
};

export const TIER_LABEL: Record<VipTier, string> = {
  silver: 'VIP Silver',
  gold: 'VIP Gold',
  platinum: 'VIP Platinum',
};

export function createDefaultVipSettings(): VipEligibilitySettings {
  return {
    id: 'global',
    requireVerifiedEmail: false,
    requireVerifiedPhone: false,
    minAccountAgeDays: 0,
    eligibleCountries: [],
    defaultGracePeriodDays: 3,
    reminderScheduleDays: [7, 3, 1],
    autoExpireEnabled: true,
    vipSellerCommissionRate: 10,
    standardSellerCommissionRate: 20,
    sandboxPaymentsEnabled: true,
    paymentProviders: [
      'HarakaPay API Gateway',
      'Card (Visa / Mastercard)',
      'Mobile Money (M-Pesa / Airtel / Tigo)',
      'PayPal Express',
      'Bank Transfer',
      'Crypto Vault (USDT / BTC)',
      'Digital Wallet (Apple / Google Pay)',
    ],
    vipTermsText:
      'Vortex VIP Membership grants access to the VIP Market, tier-eligible product discounts, exclusive bundles, VIP Token Offers, and scheduled Early Access windows. Subscriptions activate only after backend payment verification and remain valid until the assigned expiration timestamp in UTC. Expired or suspended memberships revoke future VIP-only privileges while preserving your Buyer/Seller account, permanent paid/token product entitlements, reviews, and Token Wallet balance. VIP Seller benefits apply a reduced 10% platform commission (90% seller earnings) exclusively to new transactions completed while VIP Seller status is active.',
  };
}

export function createDefaultVipPlans(): VipPlan[] {
  return [
    {
      id: 'vip-silver',
      name: 'VIP Silver',
      tier: 'silver',
      description: 'Essential entry into the private Vortex VIP Market with curated discounts and VIP Token Offers.',
      currency: 'USD',
      durations: [
        { months: 1, price: 9.99, enabled: true, label: 'Monthly' },
        { months: 3, price: 26.99, enabled: true, label: 'Quarterly (Save 10%)' },
        { months: 6, price: 49.99, enabled: true, label: 'Biannual (Save 17%)' },
        { months: 12, price: 89.99, enabled: true, label: 'Annual (Save 25%)' },
      ],
      availableCountries: [],
      productDiscountPct: 10,
      maxDiscountUsd: 15,
      vipMarketAccess: true,
      exclusiveOfferEligible: true,
      tokenOfferEligible: true,
      earlyAccessHours: 12,
      prioritySupport: false,
      gracePeriodDays: 2,
      autoRenewDefault: true,
      benefits: [
        'Full access to VIP Market & Collections',
        '10% VIP discount on eligible Pro apps',
        'Selected VIP-only releases & offers',
        'Access to VIP Token Rewards & reduced VTX offers',
        '12-hour Early Access window on select drops',
      ],
      status: 'active',
    },
    {
      id: 'vip-gold',
      name: 'VIP Gold',
      tier: 'gold',
      description: 'Elevated collector standing with deeper discounts, digital bundles, and 48-hour priority Early Access.',
      currency: 'USD',
      durations: [
        { months: 1, price: 19.99, enabled: true, label: 'Monthly' },
        { months: 3, price: 52.99, enabled: true, label: 'Quarterly (Save 12%)' },
        { months: 6, price: 99.99, enabled: true, label: 'Biannual (Save 17%)' },
        { months: 12, price: 179.99, enabled: true, label: 'Annual (Save 25%)' },
      ],
      availableCountries: [],
      productDiscountPct: 20,
      maxDiscountUsd: 35,
      vipMarketAccess: true,
      exclusiveOfferEligible: true,
      tokenOfferEligible: true,
      earlyAccessHours: 48,
      prioritySupport: true,
      gracePeriodDays: 3,
      autoRenewDefault: true,
      benefits: [
        'All VIP Silver benefits included',
        '20% VIP discount on eligible Pro products',
        'Access to VIP Digital Bundles & Flash Deals',
        '48-hour Early Access to flagship APK launches',
        'Priority VIP Support queue',
      ],
      status: 'active',
    },
    {
      id: 'vip-platinum',
      name: 'VIP Platinum',
      tier: 'platinum',
      description: 'Highest Vortex concierge tier with maximum savings, Platinum-exclusive editions, and first-wave Early Access.',
      currency: 'USD',
      durations: [
        { months: 1, price: 34.99, enabled: true, label: 'Monthly' },
        { months: 3, price: 94.99, enabled: true, label: 'Quarterly (Save 10%)' },
        { months: 6, price: 174.99, enabled: true, label: 'Biannual (Save 17%)' },
        { months: 12, price: 319.99, enabled: true, label: 'Annual (Save 24%)' },
      ],
      availableCountries: [],
      productDiscountPct: 30,
      maxDiscountUsd: 75,
      vipMarketAccess: true,
      exclusiveOfferEligible: true,
      tokenOfferEligible: true,
      earlyAccessHours: 96,
      prioritySupport: true,
      gracePeriodDays: 5,
      autoRenewDefault: true,
      benefits: [
        'All VIP Gold benefits included',
        '30% maximum VIP discount tier',
        'Exclusive Platinum-only vault products & bundles',
        '96-hour first-wave Early Access priority',
        'Dedicated VIP concierge support',
      ],
      status: 'active',
    },
  ];
}

export function createDefaultVipOffers(nowMs = Date.now()): VipOffer[] {
  const day = 24 * 60 * 60 * 1000;
  const iso = (offsetMs: number) => new Date(nowMs + offsetMs).toISOString();
  return [
    {
      id: 'offer-vault-gold-25',
      title: 'Obsidian Vault Pro Privilege — 25% Off',
      description: 'Exclusive VIP discount on flagship security & finance suites for active VIP members.',
      offerType: 'exclusive_discount',
      status: 'active',
      eligibleTiers: ['silver', 'gold', 'platinum'],
      targetAppIds: ['aegis-vault', 'aurelia-ledger', 'citadel-crown'],
      bundledAppIds: [],
      discountType: 'percentage',
      discountValue: 25,
      startsAt: iso(-2 * day),
      endsAt: iso(28 * day),
      maxQuantity: 0,
      claimedCount: 12,
      perUserLimit: 1,
      stackable: false,
      badgeLabel: '25% VIP OFF',
      collectionTag: 'Security & Sovereign Suite',
    },
    {
      id: 'offer-flash-weekend',
      title: 'VIP Flash Drop — Apex & Citadel Duo',
      description: 'Limited-window 40% markdown for Gold and Platinum collectors.',
      offerType: 'flash_deal',
      status: 'active',
      eligibleTiers: ['gold', 'platinum'],
      targetAppIds: ['citadel-crown', 'aegis-vault'],
      bundledAppIds: [],
      discountType: 'percentage',
      discountValue: 40,
      startsAt: iso(-4 * 3600 * 1000),
      endsAt: iso(44 * 3600 * 1000),
      maxQuantity: 100,
      claimedCount: 19,
      perUserLimit: 1,
      stackable: false,
      badgeLabel: '40% FLASH',
      collectionTag: 'Flash Vault',
    },
    {
      id: 'offer-creator-bundle',
      title: 'Executive Creator Trio Bundle',
      description: 'Unlock Nocturne Studio, Monolith Camera, and Cinema Frame together with VIP bundle savings.',
      offerType: 'bundle',
      status: 'active',
      eligibleTiers: ['silver', 'gold', 'platinum'],
      targetAppIds: ['nocturne-studio'],
      bundledAppIds: ['nocturne-studio', 'monolith-camera', 'cinema-frame'],
      discountType: 'fixed_usd',
      discountValue: 6.0,
      startsAt: iso(-3 * day),
      endsAt: iso(30 * day),
      maxQuantity: 250,
      claimedCount: 31,
      perUserLimit: 1,
      stackable: false,
      badgeLabel: 'VIP BUNDLE',
      collectionTag: 'Creator Collections',
    },
    {
      id: 'offer-token-nocturne',
      title: 'VIP Token Vault — Nocturne Studio (20 VTX)',
      description: 'Reduced VTX redemption rate exclusive to active VIP members (standard: 45 VTX).',
      offerType: 'token_offer',
      status: 'active',
      eligibleTiers: ['silver', 'gold', 'platinum'],
      targetAppIds: ['nocturne-studio'],
      bundledAppIds: [],
      discountType: 'token_discount',
      discountValue: 25,
      tokenCost: 45,
      vipTokenCost: 20,
      startsAt: iso(-1 * day),
      endsAt: iso(45 * day),
      maxQuantity: 500,
      claimedCount: 24,
      perUserLimit: 1,
      stackable: false,
      badgeLabel: '20 VTX VIP',
      collectionTag: 'VIP Token Rewards',
    },
    {
      id: 'offer-token-apex-gt',
      title: 'Platinum & Gold Token Reserve — Apex GT (55 VTX)',
      description: 'Save 65 VTX on Apex Grand Touring exclusively with an active Gold or Platinum membership.',
      offerType: 'token_offer',
      status: 'active',
      eligibleTiers: ['gold', 'platinum'],
      targetAppIds: ['apex-gt'],
      bundledAppIds: [],
      discountType: 'token_discount',
      discountValue: 65,
      tokenCost: 120,
      vipTokenCost: 55,
      startsAt: iso(-1 * day),
      endsAt: iso(45 * day),
      maxQuantity: 300,
      claimedCount: 14,
      perUserLimit: 1,
      stackable: false,
      badgeLabel: '55 VTX VIP',
      collectionTag: 'VIP Token Rewards',
    },
    {
      id: 'offer-free-bonus-vesper',
      title: 'Complimentary VIP Bonus — Vesper Mail Pro Pack',
      description: 'Active VIP members can claim Vesper Mail vault perks at $0 bonus cost.',
      offerType: 'free_bonus',
      status: 'active',
      eligibleTiers: ['silver', 'gold', 'platinum'],
      targetAppIds: ['vesper-mail'],
      bundledAppIds: [],
      discountType: 'free_bonus',
      discountValue: 100,
      startsAt: iso(-2 * day),
      endsAt: iso(60 * day),
      maxQuantity: 0,
      claimedCount: 42,
      perUserLimit: 1,
      stackable: false,
      badgeLabel: 'VIP BONUS',
      collectionTag: 'Member Perks',
    },
  ];
}

export function createDefaultVipCampaigns(nowMs = Date.now()): VipCampaign[] {
  const day = 24 * 60 * 60 * 1000;
  return [
    {
      id: 'campaign-obsidian-season',
      title: 'Obsidian Vault Private Season',
      subtitle: 'Curated encrypted tools, flagship optical cameras, and limited studio releases.',
      theme: 'Obsidian & Gold',
      offerIds: ['offer-vault-gold-25', 'offer-creator-bundle', 'offer-token-nocturne'],
      featuredAppIds: ['aegis-vault', 'aurelia-ledger', 'monolith-camera', 'cinema-frame'],
      eligibleTiers: ['silver', 'gold', 'platinum'],
      startsAt: new Date(nowMs - 2 * day).toISOString(),
      endsAt: new Date(nowMs + 30 * day).toISOString(),
      status: 'active',
    },
  ];
}

export const SHOWCASE_VIP_PRESETS: Record<
  string,
  {
    vipAccessTypes: VipProductAccessType[];
    vipPriceUsd?: number;
    vipDiscountPct?: number;
    vipTiers?: VipTier[];
    vipTokenPrice?: number;
    earlyAccessOffsetHours?: { start: number; publicOffset: number };
    earlyAccessTiers?: VipTier[];
    vipCollection?: string;
    isVipBundle?: boolean;
    bundledAppIds?: string[];
  }
> = {
  'aegis-vault': {
    vipAccessTypes: ['standard_and_vip', 'vip_discount'],
    vipPriceUsd: 2.99,
    vipDiscountPct: 25,
    vipTiers: ['silver', 'gold', 'platinum'],
    vipCollection: 'Premium Apps',
  },
  'aurelia-ledger': {
    vipAccessTypes: ['vip_only', 'vip_discount'],
    vipPriceUsd: 3.49,
    vipDiscountPct: 30,
    vipTiers: ['gold', 'platinum'],
    vipCollection: 'Limited Editions',
  },
  'citadel-crown': {
    vipAccessTypes: ['standard_and_vip', 'vip_discount'],
    vipPriceUsd: 1.99,
    vipDiscountPct: 33,
    vipTiers: ['silver', 'gold', 'platinum'],
    vipCollection: 'Special Releases',
  },
  'nocturne-studio': {
    vipAccessTypes: ['standard_and_vip', 'token_redemption'],
    vipTokenPrice: 20,
    vipTiers: ['silver', 'gold', 'platinum'],
    vipCollection: 'Creator Collections',
  },
  'cinema-frame': {
    vipAccessTypes: ['vip_early_access', 'token_redemption'],
    vipTokenPrice: 50,
    vipTiers: ['gold', 'platinum'],
    earlyAccessTiers: ['gold', 'platinum'],
    earlyAccessOffsetHours: { start: -24, publicOffset: 72 },
    vipCollection: 'Creator Collections',
  },
  'apex-gt': {
    vipAccessTypes: ['vip_token_exclusive', 'vip_early_access'],
    vipTokenPrice: 55,
    vipTiers: ['gold', 'platinum'],
    earlyAccessTiers: ['platinum', 'gold'],
    earlyAccessOffsetHours: { start: -12, publicOffset: 96 },
    vipCollection: 'Limited Editions',
  },
  'monolith-camera': {
    vipAccessTypes: ['standard_and_vip', 'token_redemption'],
    vipTokenPrice: 35,
    vipTiers: ['silver', 'gold', 'platinum'],
    vipCollection: 'Creator Collections',
  },
  'scholar-atlas': {
    vipAccessTypes: ['standard_and_vip'],
    vipTiers: ['silver', 'gold', 'platinum'],
    vipCollection: 'VIP Digital Courses',
  },
};

export interface EvaluatedMembershipState {
  effectiveStatus: VipMembershipStatus;
  isActiveVip: boolean;
  isExpiringSoon: boolean;
  inGracePeriod: boolean;
  daysRemaining: number;
  hoursRemaining: number;
  progressPct: number;
  tier: VipTier | null;
  dueReminderDays: number[];
}

const DEFAULT_ADMIN_VIP_EMAIL = 'youngblizz74@gmail.com';
const DEFAULT_SUPPORT_VIP_EMAIL = 'vortexsupport@gmail.com';
const ADMIN_VIP_EMAIL = (() => {
  const candidate = (
    (import.meta as unknown as { env?: Record<string, string> })?.env?.VITE_ADMIN_EMAIL ||
    (typeof process !== 'undefined' ? process.env?.VITE_ADMIN_EMAIL || process.env?.ADMIN_EMAIL : undefined) ||
    ''
  )
    .trim()
    .toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(candidate) || candidate === DEFAULT_SUPPORT_VIP_EMAIL) {
    return DEFAULT_ADMIN_VIP_EMAIL;
  }
  return candidate;
})();
const ADMIN_COMPLETE_VIP_PROOF = 'admin-complete-platinum-vip-access-verified-0001';
const ADMIN_VIP_EXPIRES_MS = 4102444800000; // 2100-01-01T00:00:00Z

export function isAdminAccount(
  user?: { role?: string; email?: string | null } | null
): boolean {
  if (!user) return false;
  return (
    user.role === 'admin' ||
    (typeof user.email === 'string' && user.email.toLowerCase() === ADMIN_VIP_EMAIL)
  );
}

export function buildAdminVipMembership(user: {
  uid: string;
  email?: string | null;
  displayName?: string | null;
}): VipMembership {
  const email = user.email || ADMIN_VIP_EMAIL;
  return {
    uid: user.uid,
    email,
    displayName: user.displayName || 'Administrator',
    accountType: 'seller',
    planId: 'admin-complete-platinum',
    planName: 'Admin Complete Platinum VIP',
    tier: 'platinum',
    status: 'active',
    durationMonths: 1200,
    pricePaid: 0,
    currency: 'USD',
    autoRenew: true,
    activatedAtMs: Date.UTC(2024, 0, 1),
    expiresAtMs: ADMIN_VIP_EXPIRES_MS,
    graceEndsAtMs: ADMIN_VIP_EXPIRES_MS,
    verificationProof: ADMIN_COMPLETE_VIP_PROOF,
    lastPaymentId: 'admin-lifetime-access',
    blockedFromVip: false,
  };
}

export function evaluateMembershipState(
  membership: VipMembership | null | undefined,
  settings?: VipEligibilitySettings | null,
  nowMs = Date.now()
): EvaluatedMembershipState {
  if (!membership || membership.status === 'not_member') {
    return {
      effectiveStatus: 'not_member',
      isActiveVip: false,
      isExpiringSoon: false,
      inGracePeriod: false,
      daysRemaining: 0,
      hoursRemaining: 0,
      progressPct: 0,
      tier: null,
      dueReminderDays: [],
    };
  }

  if (membership.status === 'suspended' || membership.blockedFromVip) {
    return {
      effectiveStatus: 'suspended',
      isActiveVip: false,
      isExpiringSoon: false,
      inGracePeriod: false,
      daysRemaining: 0,
      hoursRemaining: 0,
      progressPct: 0,
      tier: membership.tier,
      dueReminderDays: [],
    };
  }

  if (membership.status === 'pending_payment' || membership.status === 'payment_verification' || membership.status === 'payment_failed') {
    return {
      effectiveStatus: membership.status,
      isActiveVip: false,
      isExpiringSoon: false,
      inGracePeriod: false,
      daysRemaining: 0,
      hoursRemaining: 0,
      progressPct: 0,
      tier: membership.tier,
      dueReminderDays: [],
    };
  }

  const activatedAt = Number(membership.activatedAtMs || 0);
  const expiresAt = Number(membership.expiresAtMs || 0);
  const graceDays = settings?.defaultGracePeriodDays ?? 3;
  const graceEndsAt = Number(membership.graceEndsAtMs || expiresAt + graceDays * 86400_000);
  const autoExpire = settings?.autoExpireEnabled ?? true;

  const totalSpan = Math.max(1, expiresAt - activatedAt);
  const remainingMs = expiresAt - nowMs;
  const daysRemaining = Math.max(0, Math.ceil(remainingMs / 86400_000));
  const hoursRemaining = Math.max(0, Math.ceil(remainingMs / 3600_000));
  const progressPct =
    remainingMs <= 0 ? 0 : Math.min(100, Math.max(0, Math.round((remainingMs / totalSpan) * 100)));

  const reminderDays = settings?.reminderScheduleDays || [7, 3, 1];
  const sent = new Set(membership.sentReminderDays || []);
  const dueReminderDays: number[] = [];

  if (remainingMs > 0) {
    for (const d of reminderDays) {
      if (daysRemaining <= d && !sent.has(d)) {
        dueReminderDays.push(d);
      }
    }
    const isExpiringSoon = daysRemaining <= 7;
    const effectiveStatus: VipMembershipStatus =
      membership.status === 'cancelled'
        ? 'cancelled'
        : membership.status === 'renewal_pending'
          ? 'renewal_pending'
          : isExpiringSoon
            ? 'expiring_soon'
            : 'active';

    return {
      effectiveStatus,
      isActiveVip: Boolean(membership.verificationProof && membership.verificationProof.length >= 20),
      isExpiringSoon,
      inGracePeriod: false,
      daysRemaining,
      hoursRemaining,
      progressPct,
      tier: membership.tier,
      dueReminderDays,
    };
  }

  // Expired timestamp reached
  if (autoExpire && nowMs <= graceEndsAt && membership.status !== 'cancelled') {
    if (!sent.has(0)) dueReminderDays.push(0);
    return {
      effectiveStatus: 'expired',
      isActiveVip: true, // Grace-period window retains access until graceEndsAt if configured > 0
      isExpiringSoon: false,
      inGracePeriod: graceEndsAt > expiresAt,
      daysRemaining: 0,
      hoursRemaining: 0,
      progressPct: 0,
      tier: membership.tier,
      dueReminderDays,
    };
  }

  if (!sent.has(0)) dueReminderDays.push(0);
  return {
    effectiveStatus: membership.status === 'cancelled' ? 'cancelled' : 'expired',
    isActiveVip: false,
    isExpiringSoon: false,
    inGracePeriod: false,
    daysRemaining: 0,
    hoursRemaining: 0,
    progressPct: 0,
    tier: membership.tier,
    dueReminderDays,
  };
}

export function evaluateUserEligibility(params: {
  user: {
    uid?: string;
    emailVerified?: boolean;
    phoneVerified?: boolean;
    country?: string;
    vipBlocked?: boolean;
    createdAt?: unknown;
  } | null;
  settings: VipEligibilitySettings;
  plan?: VipPlan | null;
  membership?: VipMembership | null;
  countryOverride?: string;
  nowMs?: number;
}): { eligible: boolean; reasons: string[] } {
  const { user, settings, plan, membership, countryOverride, nowMs = Date.now() } = params;
  const reasons: string[] = [];

  if (!user || !user.uid) {
    reasons.push('You must sign in to an existing registered VORTEX account.');
    return { eligible: false, reasons };
  }
  if (user.vipBlocked || membership?.blockedFromVip || membership?.status === 'suspended') {
    reasons.push('This account is restricted or suspended from VIP membership purchases.');
  }
  if (settings.requireVerifiedEmail && !user.emailVerified) {
    reasons.push('Verified email address is required before activating VIP.');
  }
  if (settings.requireVerifiedPhone && !user.phoneVerified) {
    reasons.push('Verified phone number is required by current VIP settings.');
  }

  const country = (countryOverride || user.country || '').trim().toUpperCase();
  if (settings.eligibleCountries.length > 0 && (!country || !settings.eligibleCountries.map((c) => c.toUpperCase()).includes(country))) {
    reasons.push(`Selected country (${country || 'Unspecified'}) is not enabled for VIP enrollment.`);
  }
  if (plan && plan.availableCountries.length > 0 && (!country || !plan.availableCountries.map((c) => c.toUpperCase()).includes(country))) {
    reasons.push(`${plan.name} is not available in ${country || 'your region'}.`);
  }

  if (settings.minAccountAgeDays > 0 && user.createdAt) {
    let createdMs = 0;
    if (typeof user.createdAt === 'number') createdMs = user.createdAt;
    else if (user.createdAt instanceof Date) createdMs = user.createdAt.getTime();
    else if (typeof user.createdAt === 'object' && user.createdAt !== null && 'toMillis' in user.createdAt) {
      createdMs = (user.createdAt as { toMillis: () => number }).toMillis();
    } else if (typeof user.createdAt === 'string') {
      createdMs = Date.parse(user.createdAt) || 0;
    }
    if (createdMs > 0) {
      const ageDays = (nowMs - createdMs) / 86400_000;
      if (ageDays < settings.minAccountAgeDays) {
        reasons.push(`Account must be at least ${settings.minAccountAgeDays} days old to enroll.`);
      }
    }
  }

  return { eligible: reasons.length === 0, reasons };
}

export function computeOfferLifecycleStatus(offer: VipOffer, nowMs = Date.now()): VipOfferStatus {
  if (offer.status === 'draft' || offer.status === 'paused' || offer.status === 'cancelled') {
    return offer.status;
  }
  if (offer.maxQuantity > 0 && offer.claimedCount >= offer.maxQuantity) {
    return 'sold_out';
  }
  const startMs = Date.parse(offer.startsAt || '');
  const endMs = Date.parse(offer.endsAt || '');
  if (!Number.isNaN(endMs) && nowMs > endMs) {
    return 'expired';
  }
  if (!Number.isNaN(startMs) && nowMs < startMs) {
    return 'scheduled';
  }
  return 'active';
}

export function getAppBasePricing(app: AppEntry): {
  type: AppPricingType;
  priceUsd: number;
  tokenPrice: number;
} {
  const presets: Record<string, { type: AppPricingType; priceUsd?: number; tokenPrice?: number }> = {
    'nocturne-studio': { type: 'token', tokenPrice: 45 },
    'monolith-camera': { type: 'token', tokenPrice: 60 },
    'cinema-frame': { type: 'token', tokenPrice: 90 },
    'apex-gt': { type: 'token', tokenPrice: 120 },
    'aegis-vault': { type: 'paid', priceUsd: 3.99 },
    'aurelia-ledger': { type: 'paid', priceUsd: 4.99 },
    'citadel-crown': { type: 'paid', priceUsd: 2.99 },
  };
  const rawPriceUsd = Number(app.priceUsd ?? 0);
  const rawTokenPrice = Number(app.tokenPrice ?? 0);
  const hasPositiveUsd = Number.isFinite(rawPriceUsd) && rawPriceUsd > 0;
  const hasPositiveTokens = Number.isFinite(rawTokenPrice) && rawTokenPrice > 0;
  if (app.pricingType === 'token' || (!app.pricingType && hasPositiveTokens)) {
    if (hasPositiveTokens) {
      return { type: 'token', priceUsd: 0, tokenPrice: Math.max(1, Math.round(rawTokenPrice)) };
    }
    return { type: 'free', priceUsd: 0, tokenPrice: 0 };
  }
  if (hasPositiveUsd) {
    const price = Math.max(0.000001, Number(rawPriceUsd.toFixed(6)));
    return { type: 'paid', priceUsd: price, tokenPrice: 0 };
  }
  if (
    app.pricingType === 'free' ||
    app.pricingType === 'paid' ||
    app.priceUsd !== undefined ||
    app.tokenPrice !== undefined
  ) {
    return { type: 'free', priceUsd: 0, tokenPrice: 0 };
  }
  const p = presets[app.id];
  if (p?.type === 'paid') return { type: 'paid', priceUsd: p.priceUsd || 2.99, tokenPrice: 0 };
  if (p?.type === 'token') return { type: 'token', priceUsd: 0, tokenPrice: p.tokenPrice || 50 };
  return { type: 'free', priceUsd: 0, tokenPrice: 0 };
}

export interface AppVipResolution {
  accessTypes: VipProductAccessType[];
  isVipOnly: boolean;
  isVipTokenExclusive: boolean;
  isEarlyAccessActive: boolean;
  earlyAccessStage: 'none' | 'upcoming' | 'vip_only_window' | 'public_open';
  earlyAccessStartMs: number | null;
  publicReleaseMs: number | null;
  eligibleTiers: VipTier[];
  canAccess: boolean;
  canUnlockWithVipDiscount: boolean;
  blockReason: string;
  listPriceUsd: number;
  finalPriceUsd: number;
  discountUsd: number;
  discountPct: number;
  appliedOffer: VipOffer | null;
  standardTokenCost: number;
  effectiveTokenCost: number;
  vipTokenOffer: VipOffer | null;
  vipCollection: string;
}

export function resolveAppVipAccess(params: {
  app: AppEntry;
  membership: VipMembership | null | undefined;
  plans: VipPlan[];
  offers: VipOffer[];
  settings?: VipEligibilitySettings | null;
  isUnlocked?: boolean;
  nowMs?: number;
}): AppVipResolution {
  const { app, membership, plans, offers, settings, isUnlocked = false, nowMs = Date.now() } = params;
  const preset = SHOWCASE_VIP_PRESETS[app.id];
  const accessTypes: VipProductAccessType[] =
    app.vipAccessTypes && app.vipAccessTypes.length > 0
      ? app.vipAccessTypes
      : preset?.vipAccessTypes || ['standard_only'];

  const eligibleTiers: VipTier[] =
    app.vipTiers && app.vipTiers.length > 0
      ? app.vipTiers
      : preset?.vipTiers || ['silver', 'gold', 'platinum'];

  const memState = evaluateMembershipState(membership, settings, nowMs);
  const activeTier = memState.isActiveVip ? memState.tier : null;
  const userPlan = activeTier ? plans.find((p) => p.tier === activeTier) || null : null;

  const isVipOnly = accessTypes.includes('vip_only');
  const isVipTokenExclusive = accessTypes.includes('vip_token_exclusive');

  // Early Access window calculation
  let earlyAccessStartMs: number | null = app.earlyAccessStartAt ? Date.parse(app.earlyAccessStartAt) : null;
  let publicReleaseMs: number | null = app.publicReleaseAt ? Date.parse(app.publicReleaseAt) : null;

  if (
    accessTypes.includes('vip_early_access') &&
    earlyAccessStartMs === null &&
    publicReleaseMs === null &&
    preset?.earlyAccessOffsetHours
  ) {
    // Stable relative window anchored to start of day UTC so it behaves deterministically across renders
    const anchor = nowMs - (nowMs % 3600_000);
    earlyAccessStartMs = anchor + preset.earlyAccessOffsetHours.start * 3600_000;
    publicReleaseMs = anchor + preset.earlyAccessOffsetHours.publicOffset * 3600_000;
  }

  let earlyAccessStage: AppVipResolution['earlyAccessStage'] = 'none';
  if (accessTypes.includes('vip_early_access') && publicReleaseMs !== null) {
    if (nowMs >= publicReleaseMs) {
      earlyAccessStage = 'public_open';
    } else if (earlyAccessStartMs !== null && nowMs < earlyAccessStartMs) {
      earlyAccessStage = 'upcoming';
    } else {
      earlyAccessStage = 'vip_only_window';
    }
  }

  const earlyTiers = app.earlyAccessTiers?.length
    ? app.earlyAccessTiers
    : preset?.earlyAccessTiers || eligibleTiers;

  const tierMatches = (allowed: VipTier[]) =>
    Boolean(activeTier && allowed.includes(activeTier));

  // Access gate (permanent entitlements remain accessible even after VIP expires!)
  let canAccess = true;
  let blockReason = '';

  if (!isUnlocked) {
    if (earlyAccessStage === 'upcoming') {
      canAccess = false;
      blockReason = `Early Access opens ${new Date(earlyAccessStartMs!).toLocaleDateString()}.`;
    } else if (earlyAccessStage === 'vip_only_window' && !tierMatches(earlyTiers)) {
      canAccess = false;
      blockReason = `Early Access exclusively open to ${earlyTiers.map((t) => TIER_LABEL[t]).join(' / ')} until ${new Date(publicReleaseMs!).toLocaleDateString()}.`;
    } else if ((isVipOnly || isVipTokenExclusive) && !tierMatches(eligibleTiers)) {
      canAccess = false;
      blockReason = `Requires an active ${eligibleTiers.map((t) => TIER_LABEL[t]).join(' or ')} membership.`;
    }
  }

  const base = getAppBasePricing(app);
  const listPriceUsd = base.type === 'paid' ? Math.max(0.000001, Number(base.priceUsd.toFixed(6))) : 0;

  // Evaluate active offers for this app (prevent double discounting by picking best single non-stackable rule)
  const matchingOffers = offers.filter((o) => {
    const lifecycle = computeOfferLifecycleStatus(o, nowMs);
    if (lifecycle !== 'active') return false;
    const targets = o.targetAppIds.includes(app.id) || o.bundledAppIds.includes(app.id);
    if (!targets) return false;
    if (!activeTier) return false;
    return o.eligibleTiers.includes(activeTier);
  });

  let appliedOffer: VipOffer | null = null;
  let finalPriceUsd = listPriceUsd;

  if (listPriceUsd > 0 && activeTier && userPlan?.exclusiveOfferEligible !== false) {
    const candidates: Array<{ price: number; offer: VipOffer | null }> = [];

    // Candidate 1: Product-level VIP price / discount
    if (accessTypes.includes('vip_discount') || (app.vipDiscountPct && app.vipDiscountPct > 0) || (app.vipPriceUsd && app.vipPriceUsd > 0)) {
      if (tierMatches(eligibleTiers)) {
        if (typeof app.vipPriceUsd === 'number' && app.vipPriceUsd > 0 && app.vipPriceUsd < listPriceUsd) {
          candidates.push({ price: app.vipPriceUsd, offer: null });
        } else if (typeof app.vipDiscountPct === 'number' && app.vipDiscountPct > 0) {
          candidates.push({ price: listPriceUsd * (1 - app.vipDiscountPct / 100), offer: null });
        } else if (preset?.vipPriceUsd && preset.vipPriceUsd < listPriceUsd) {
          candidates.push({ price: preset.vipPriceUsd, offer: null });
        }
      }
    }

    // Candidate 2: Plan-level VIP discount (unless product excluded)
    if (userPlan && userPlan.productDiscountPct > 0) {
      const pctDisc = listPriceUsd * (userPlan.productDiscountPct / 100);
      const capped = userPlan.maxDiscountUsd > 0 ? Math.min(pctDisc, userPlan.maxDiscountUsd) : pctDisc;
      candidates.push({ price: Math.max(0, listPriceUsd - capped), offer: null });
    }

    // Candidate 3: Active matching VIP Offers
    for (const offer of matchingOffers) {
      if (offer.discountType === 'free_bonus') {
        candidates.push({ price: 0, offer });
      } else if (offer.discountType === 'percentage') {
        candidates.push({ price: Math.max(0, listPriceUsd * (1 - offer.discountValue / 100)), offer });
      } else if (offer.discountType === 'fixed_usd') {
        candidates.push({ price: Math.max(0, listPriceUsd - offer.discountValue), offer });
      }
    }

    if (candidates.length > 0) {
      // Pick the single lowest non-stackable price (prevents double-discounting!)
      candidates.sort((a, b) => a.price - b.price);
      finalPriceUsd = Number(Math.max(0, candidates[0].price).toFixed(6));
      appliedOffer = candidates[0].offer;
    }
  } else if (activeTier) {
    const freeBonus = matchingOffers.find((o) => o.discountType === 'free_bonus');
    if (freeBonus) {
      appliedOffer = freeBonus;
      finalPriceUsd = 0;
    }
  }

  const discountUsd = Number(Math.max(0, listPriceUsd - finalPriceUsd).toFixed(6));
  const discountPct = listPriceUsd > 0 ? Math.round((discountUsd / listPriceUsd) * 100) : 0;

  // Token Offer & VIP Token Cost
  const standardTokenCost = base.type === 'token' ? base.tokenPrice : 0;
  const vipTokenOffer =
    matchingOffers.find((o) => o.offerType === 'token_offer' && typeof o.vipTokenCost === 'number') || null;

  let effectiveTokenCost = standardTokenCost;
  if (activeTier && userPlan?.tokenOfferEligible !== false) {
    if (vipTokenOffer && typeof vipTokenOffer.vipTokenCost === 'number') {
      effectiveTokenCost = Math.min(effectiveTokenCost || vipTokenOffer.vipTokenCost, vipTokenOffer.vipTokenCost);
    } else if (typeof app.vipTokenPrice === 'number' && app.vipTokenPrice > 0 && tierMatches(eligibleTiers)) {
      effectiveTokenCost = Math.min(effectiveTokenCost || app.vipTokenPrice, app.vipTokenPrice);
    } else if (preset?.vipTokenPrice && tierMatches(eligibleTiers)) {
      effectiveTokenCost = Math.min(effectiveTokenCost || preset.vipTokenPrice, preset.vipTokenPrice);
    }
  }

  return {
    accessTypes,
    isVipOnly,
    isVipTokenExclusive,
    isEarlyAccessActive: earlyAccessStage === 'vip_only_window',
    earlyAccessStage,
    earlyAccessStartMs,
    publicReleaseMs,
    eligibleTiers,
    canAccess,
    canUnlockWithVipDiscount: discountUsd > 0 || Boolean(vipTokenOffer && effectiveTokenCost < standardTokenCost),
    blockReason,
    listPriceUsd,
    finalPriceUsd,
    discountUsd,
    discountPct,
    appliedOffer,
    standardTokenCost,
    effectiveTokenCost,
    vipTokenOffer,
    vipCollection: app.vipCollection || preset?.vipCollection || 'VIP Vault',
  };
}

export function calculateSellerCommission(params: {
  grossUsd: number;
  isVipSellerActive: boolean;
  vipCommissionRatePct?: number;
  standardCommissionRatePct?: number;
}): {
  commissionRate: number;
  platformFeeUsd: number;
  sellerNetEarningsUsd: number;
} {
  const gross = Math.max(0, Number(params.grossUsd) || 0);
  const rate = params.isVipSellerActive
    ? Number(params.vipCommissionRatePct ?? 10)
    : Number(params.standardCommissionRatePct ?? 20);
  const platformFeeUsd = Number(((gross * rate) / 100).toFixed(2));
  const sellerNetEarningsUsd = Number(Math.max(0, gross - platformFeeUsd).toFixed(2));
  return {
    commissionRate: rate,
    platformFeeUsd,
    sellerNetEarningsUsd,
  };
}

/**
 * VIP Seller = an active Seller who is ALSO subscribed to VIP Market
 * (with Admin accounts granted complete VIP standing).
 */
export function isVipSellerQualified(params: {
  isSeller: boolean;
  vipMembership?: VipMembership | null;
  vipSettings?: VipEligibilitySettings | null;
  isAdmin?: boolean;
  nowMs?: number;
}): {
  isVipSeller: boolean;
  hasActiveVipMarket: boolean;
  tier: VipTier | null;
} {
  if (params.isAdmin) {
    return { isVipSeller: true, hasActiveVipMarket: true, tier: 'platinum' };
  }
  const evaluated = evaluateMembershipState(params.vipMembership, params.vipSettings, params.nowMs);
  const hasActiveVipMarket = evaluated.isActiveVip;
  return {
    isVipSeller: Boolean(params.isSeller && hasActiveVipMarket),
    hasActiveVipMarket,
    tier: evaluated.tier,
  };
}
