import type { AchievementDefinition, AppEntry, AppPricingType } from '../types/marketplace';

export interface ResolvedPricing {
  type: AppPricingType;
  priceUsd: number;
  tokenPrice: number;
  label: string;
}

// Showcase pricing defaults for existing seeded apps without explicit pricingType stored in Firestore
const SHOWCASE_PRICING: Record<string, { type: AppPricingType; priceUsd?: number; tokenPrice?: number }> = {
  'nocturne-studio': { type: 'token', tokenPrice: 45 },
  'monolith-camera': { type: 'token', tokenPrice: 60 },
  'cinema-frame': { type: 'token', tokenPrice: 90 },
  'apex-gt': { type: 'token', tokenPrice: 120 },
  'aegis-vault': { type: 'paid', priceUsd: 3.99 },
  'aurelia-ledger': { type: 'paid', priceUsd: 4.99 },
  'citadel-crown': { type: 'paid', priceUsd: 2.99 },
};

export function getAppPricing(app: AppEntry): ResolvedPricing {
  if (app.pricingType === 'paid') {
    const price = Number(app.priceUsd ?? 0) > 0 ? Number(app.priceUsd) : 2.99;
    return { type: 'paid', priceUsd: price, tokenPrice: 0, label: `$${price.toFixed(2)}` };
  }
  if (app.pricingType === 'token') {
    const tokens = Math.max(1, Math.round(Number(app.tokenPrice ?? 0) || 50));
    return { type: 'token', priceUsd: 0, tokenPrice: tokens, label: `${tokens} Tokens` };
  }
  if (app.pricingType === 'free') {
    return { type: 'free', priceUsd: 0, tokenPrice: 0, label: 'Free' };
  }

  const preset = SHOWCASE_PRICING[app.id];
  if (preset?.type === 'paid' && preset.priceUsd) {
    return {
      type: 'paid',
      priceUsd: preset.priceUsd,
      tokenPrice: 0,
      label: `$${preset.priceUsd.toFixed(2)}`,
    };
  }
  if (preset?.type === 'token' && preset.tokenPrice) {
    return {
      type: 'token',
      priceUsd: 0,
      tokenPrice: preset.tokenPrice,
      label: `${preset.tokenPrice} Tokens`,
    };
  }
  return { type: 'free', priceUsd: 0, tokenPrice: 0, label: 'Free' };
}

export function getReferralCode(uid: string): string {
  const clean = uid.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
  const suffix = clean.slice(0, 6).padEnd(6, 'X');
  let hash = 0;
  for (let i = 0; i < uid.length; i += 1) {
    hash = (hash * 31 + uid.charCodeAt(i)) | 0;
  }
  const check = Math.abs(hash % 90 + 10).toString();
  return `VTX-${suffix.slice(0, 4)}${check}`;
}

export const PENDING_REF_KEY = 'vortex_pending_ref';

export function savePendingReferralFromUrl(): void {
  try {
    const params = new URLSearchParams(window.location.search);
    const ref = params.get('ref')?.trim().toUpperCase();
    if (ref && /^VTX-[A-Z0-9]{4,12}$/.test(ref)) {
      window.localStorage.setItem(PENDING_REF_KEY, ref);
    }
  } catch {
    // Ignore storage errors
  }
}

export function readPendingReferral(): string {
  try {
    return window.localStorage.getItem(PENDING_REF_KEY) || '';
  } catch {
    return '';
  }
}

export function clearPendingReferral(): void {
  try {
    window.localStorage.removeItem(PENDING_REF_KEY);
  } catch {
    // Ignore storage errors
  }
}

export const ACHIEVEMENTS: AchievementDefinition[] = [
  {
    id: 'welcome-bonus',
    title: 'Welcome Member',
    description: 'Sign in to activate your Vortex wallet.',
    rewardTokens: 25,
    target: 1,
    metric: 'signin',
  },
  {
    id: 'first-install',
    title: 'First Install',
    description: 'Download your first verified APK.',
    rewardTokens: 20,
    target: 1,
    metric: 'downloads',
  },
  {
    id: 'collector-5',
    title: 'Collector Pack',
    description: 'Download at least 5 APKs to earn bonus tokens.',
    rewardTokens: 60,
    target: 5,
    metric: 'downloads',
  },
  {
    id: 'curator-3',
    title: 'Library Curator',
    description: 'Save 3 favorite apps or games.',
    rewardTokens: 20,
    target: 3,
    metric: 'saved',
  },
  {
    id: 'invite-1',
    title: 'Invite a Friend',
    description: 'Refer 1 friend using your invite code.',
    rewardTokens: 50,
    target: 1,
    metric: 'referrals',
  },
  {
    id: 'reviewer-2',
    title: 'Trusted Voice',
    description: 'Write helpful reviews on 2 apps.',
    rewardTokens: 35,
    target: 2,
    metric: 'reviews',
  },
  {
    id: 'ambassador-3',
    title: 'Market Ambassador',
    description: 'Invite 3 friends to join Vortex Market.',
    rewardTokens: 120,
    target: 3,
    metric: 'referrals',
  },
];

export interface AchievementProgressItem {
  def: AchievementDefinition;
  current: number;
  pct: number;
  completed: boolean;
  claimed: boolean;
  claimable: boolean;
}

export function evaluateAchievements(params: {
  signedIn: boolean;
  downloadCount: number;
  savedCount: number;
  referralCount: number;
  reviewCount: number;
  claimedIds: string[];
}): AchievementProgressItem[] {
  const claimedSet = new Set(params.claimedIds);
  return ACHIEVEMENTS.map((def) => {
    let raw = 0;
    if (def.metric === 'signin') raw = params.signedIn ? 1 : 0;
    else if (def.metric === 'downloads') raw = params.downloadCount;
    else if (def.metric === 'saved') raw = params.savedCount;
    else if (def.metric === 'referrals') raw = params.referralCount;
    else if (def.metric === 'reviews') raw = params.reviewCount;

    const current = Math.min(raw, def.target);
    const pct = Math.min(100, Math.round((current / def.target) * 100));
    const completed = raw >= def.target;
    const claimed = claimedSet.has(def.id);
    return {
      def,
      current,
      pct,
      completed,
      claimed,
      claimable: completed && !claimed,
    };
  });
}
