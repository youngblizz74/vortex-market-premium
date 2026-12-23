import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Coins,
  Copy,
  Gift,
  Lock,
  Share2,
  Sparkles,
  Tag,
  Unlock,
  Users,
} from 'lucide-react';
import type { AppEntry, UserPrivate, UserRewardsSummary } from '../types/marketplace';
import {
  type AchievementProgressItem,
  getAppPricing,
  readPendingReferral,
} from '../lib/rewards';
import { AppIcon } from './AppIcon';
import { usePreferences } from '../contexts/PreferencesContext';

interface RewardsCenterViewProps {
  user: UserPrivate | null;
  rewards: UserRewardsSummary | null;
  achievements: AchievementProgressItem[];
  apps: AppEntry[];
  unlockedIds: Set<string>;
  onBack: () => void;
  onRequestAuth: () => void;
  onClaimAchievement: (achievementId: string) => Promise<void>;
  onRedeemReferral: (code: string) => Promise<{ ok: boolean; message: string }>;
  onUnlockWithTokens: (app: AppEntry) => Promise<{ ok: boolean; message: string }>;
  onSelectApp: (app: AppEntry) => void;
}

export function RewardsCenterView({
  user,
  rewards,
  achievements,
  apps,
  unlockedIds,
  onBack,
  onRequestAuth,
  onClaimAchievement,
  onRedeemReferral,
  onUnlockWithTokens,
  onSelectApp,
}: RewardsCenterViewProps) {
  const { formatPrice } = usePreferences();
  const [tierFilter, setTierFilter] = useState<'available' | 'token' | 'paid' | 'free'>('available');
  const [claimingId, setClaimingId] = useState<string | null>(null);
  const [unlockingId, setUnlockingId] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [refInput, setRefInput] = useState(() => readPendingReferral());
  const [refFeedback, setRefFeedback] = useState<{ ok: boolean; message: string } | null>(null);
  const [refBusy, setRefBusy] = useState(false);
  const [unlockFeedback, setUnlockFeedback] = useState<{ ok: boolean; message: string } | null>(null);

  useEffect(() => {
    if (!refInput) {
      const pending = readPendingReferral();
      if (pending) setRefInput(pending);
    }
  }, [refInput]);

  const tokenBalance = rewards?.tokenBalance ?? 0;
  const referralCode = rewards?.referralCode || '';
  const referralLink =
    referralCode && typeof window !== 'undefined'
      ? `${window.location.origin}/?ref=${encodeURIComponent(referralCode)}`
      : '';

  const categorized = useMemo(() => {
    const tokenApps: Array<{ app: AppEntry; tokenPrice: number; affordable: boolean; unlocked: boolean }> = [];
    const paidApps: Array<{ app: AppEntry; priceUsd: number; unlocked: boolean }> = [];
    const freeApps: AppEntry[] = [];

    apps.forEach((app) => {
      const p = getAppPricing(app);
      const unlocked = unlockedIds.has(app.id);
      if (p.type === 'token') {
        tokenApps.push({
          app,
          tokenPrice: p.tokenPrice,
          affordable: tokenBalance >= p.tokenPrice,
          unlocked,
        });
      } else if (p.type === 'paid') {
        paidApps.push({ app, priceUsd: p.priceUsd, unlocked });
      } else {
        freeApps.push(app);
      }
    });

    tokenApps.sort((a, b) => a.tokenPrice - b.tokenPrice);
    const availableNow = tokenApps.filter((item) => item.unlocked || item.affordable);
    return { tokenApps, paidApps, freeApps, availableNow };
  }, [apps, tokenBalance, unlockedIds]);

  const handleCopy = async (text: string, which: 'code' | 'link') => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      if (which === 'code') {
        setCopiedCode(true);
        setTimeout(() => setCopiedCode(false), 1800);
      } else {
        setCopiedLink(true);
        setTimeout(() => setCopiedLink(false), 1800);
      }
    } catch {
      // Ignore clipboard failures
    }
  };

  const handleShareLink = async () => {
    if (!referralLink) return;
    if (navigator.share) {
      try {
        await navigator.share({
          title: 'Join Vortex Premium Market',
          text: `Use my referral code ${referralCode} to earn bonus tokens on Vortex Premium Market!`,
          url: referralLink,
        });
        return;
      } catch {
        // Fallback to copy
      }
    }
    handleCopy(referralLink, 'link');
  };

  const handleClaim = async (id: string) => {
    if (!user) return onRequestAuth();
    setClaimingId(id);
    try {
      await onClaimAchievement(id);
    } finally {
      setClaimingId(null);
    }
  };

  const handleRedeem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return onRequestAuth();
    if (!refInput.trim()) return;
    setRefBusy(true);
    setRefFeedback(null);
    try {
      const res = await onRedeemReferral(refInput);
      setRefFeedback(res);
      if (res.ok) setRefInput('');
    } finally {
      setRefBusy(false);
    }
  };

  const handleUnlock = async (app: AppEntry) => {
    if (!user) return onRequestAuth();
    setUnlockingId(app.id);
    setUnlockFeedback(null);
    try {
      const res = await onUnlockWithTokens(app);
      setUnlockFeedback(res);
    } finally {
      setUnlockingId(null);
    }
  };

  const claimableCount = achievements.filter((a) => a.claimable).length;

  return (
    <div className="space-y-8 pb-10 max-w-4xl mx-auto">
      {/* Top Bar */}
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={onBack}
          className="w-10 h-10 rounded-full bg-[#171A22] border border-white/10 flex items-center justify-center text-[#F3F4F6] hover:border-white/25 active:scale-95 transition-all"
          aria-label="Go back"
        >
          <ArrowLeft className="w-4 h-4" />
        </button>
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#F3F4F6] tracking-tight">
            Rewards & Token Center
          </h1>
          <p className="text-xs sm:text-sm text-[#9CA3AF]">
            Complete achievements, invite friends, and unlock token-paid apps.
          </p>
        </div>
      </div>

      {/* Token Wallet Hero */}
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#191D24] via-[#17211F] to-[#211B10] border border-amber-400/25 p-6 sm:p-8 shadow-2xl">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-16 -right-12 w-56 h-56 rounded-full bg-amber-400/15 blur-3xl"
        />
        <div className="relative flex flex-col sm:flex-row sm:items-center justify-between gap-6">
          <div className="space-y-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-amber-300">
              <Sparkles className="w-3.5 h-3.5" />
              Your Token Wallet
            </span>
            <div className="flex items-baseline gap-2.5">
              <span className="font-display font-extrabold text-4xl sm:text-5xl text-white tabular-nums tracking-tight">
                {user ? tokenBalance : 0}
              </span>
              <span className="text-sm font-semibold text-amber-300">Tokens</span>
            </div>
            <p className="text-xs text-[#9CA3AF]">
              {user
                ? `${rewards?.totalEarned ?? 0} earned · ${rewards?.totalSpent ?? 0} spent · ${categorized.availableNow.length} token apps available`
                : 'Sign in to track your progress, claim bonuses, and spend tokens.'}
            </p>
          </div>

          <div className="flex flex-wrap gap-2.5">
            <div className="rounded-2xl bg-black/30 border border-white/10 px-4 py-3 text-center min-w-[96px]">
              <p className="font-mono-nums text-lg font-bold text-[#34D399]">
                {categorized.availableNow.length}
              </p>
              <p className="text-[10px] uppercase tracking-wider text-[#9CA3AF]">Ready</p>
            </div>
            <div className="rounded-2xl bg-black/30 border border-white/10 px-4 py-3 text-center min-w-[96px]">
              <p className="font-mono-nums text-lg font-bold text-amber-300">
                {rewards?.referralCount ?? 0}
              </p>
              <p className="text-[10px] uppercase tracking-wider text-[#9CA3AF]">Invites</p>
            </div>
            <div className="rounded-2xl bg-black/30 border border-white/10 px-4 py-3 text-center min-w-[96px]">
              <p className="font-mono-nums text-lg font-bold text-white">
                {claimableCount}
              </p>
              <p className="text-[10px] uppercase tracking-wider text-[#9CA3AF]">Claimable</p>
            </div>
          </div>
        </div>

        {!user && (
          <div className="relative mt-6 pt-5 border-t border-white/10 flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-[#D1D5DB]">
              Create or sign in to your account to get your instant <strong>+25 Welcome Bonus</strong>.
            </p>
            <button
              type="button"
              onClick={onRequestAuth}
              className="px-5 py-2.5 rounded-full bg-amber-400 hover:bg-amber-300 text-[#1A1103] text-xs font-bold active:scale-95 transition-all"
            >
              Sign In to Claim
            </button>
          </div>
        )}
      </section>

      {/* Referral Invite Card */}
      <section className="rounded-3xl bg-[#141820] border border-white/[0.08] p-5 sm:p-6 space-y-5">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#10B981]/14 text-[#34D399] flex items-center justify-center shrink-0">
            <Users className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base sm:text-lg font-semibold text-[#F3F4F6]">
              Invite Friends & Earn Tokens
            </h2>
            <p className="text-xs text-[#9CA3AF] mt-0.5">
              Share your code: you earn <strong>+30 Tokens</strong> per friend and unlock referral achievements, while your friend receives <strong>+25 Tokens</strong>.
            </p>
          </div>
        </div>

        {user && referralCode ? (
          <div className="flex flex-col sm:flex-row gap-2.5">
            <div className="flex-1 flex items-center justify-between gap-2 rounded-xl bg-[#0D0F13] border border-white/10 px-3.5 py-2.5">
              <span className="font-mono-nums text-sm font-bold text-amber-300 tracking-wider truncate">
                {referralCode}
              </span>
              <button
                type="button"
                onClick={() => handleCopy(referralCode, 'code')}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#D1D5DB] hover:text-white shrink-0"
              >
                {copiedCode ? <Check className="w-3.5 h-3.5 text-[#34D399]" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedCode ? 'Copied' : 'Copy'}
              </button>
            </div>
            <button
              type="button"
              onClick={handleShareLink}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#10B981] hover:bg-[#34D399] text-[#071611] text-xs font-bold active:scale-95 transition-all shrink-0"
            >
              {copiedLink ? <Check className="w-4 h-4" /> : <Share2 className="w-4 h-4" />}
              {copiedLink ? 'Link Copied' : 'Share Invite Link'}
            </button>
          </div>
        ) : (
          <p className="text-xs text-[#9CA3AF] bg-[#0D0F13] border border-white/[0.06] rounded-xl px-4 py-3">
            Sign in to generate your unique referral code.
          </p>
        )}

        {/* Redeem Friend Referral Code */}
        {(!rewards?.referredByCode || !user) && (
          <form onSubmit={handleRedeem} className="pt-3 border-t border-white/[0.07] space-y-2.5">
            <label className="block text-xs font-medium text-[#D1D5DB]">
              Have a friend&apos;s referral code?
            </label>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={refInput}
                onChange={(e) => setRefInput(e.target.value.toUpperCase())}
                placeholder="VTX-ABCD12"
                maxLength={24}
                className="flex-1 rounded-xl bg-[#0D0F13] border border-white/10 px-3.5 py-2.5 text-sm font-mono-nums text-white outline-none focus:border-amber-400/50"
              />
              <button
                type="submit"
                disabled={refBusy || !refInput.trim()}
                className="px-5 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-50 text-[#1A1103] text-xs font-bold active:scale-95 transition-all shrink-0"
              >
                {refBusy ? 'Applying…' : 'Redeem +25'}
              </button>
            </div>
            {refFeedback && (
              <p className={`text-xs font-medium ${refFeedback.ok ? 'text-[#34D399]' : 'text-rose-400'}`}>
                {refFeedback.message}
              </p>
            )}
          </form>
        )}
        {rewards?.referredByCode && (
          <p className="text-xs text-[#34D399] font-medium inline-flex items-center gap-1.5">
            <Check className="w-3.5 h-3.5" />
            Referral redeemed ({rewards.referredByCode})
          </p>
        )}
      </section>

      {/* Achievements List */}
      <section className="space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-lg font-semibold text-[#F3F4F6] inline-flex items-center gap-2">
            <Gift className="w-5 h-5 text-amber-400" />
            Achievements
          </h2>
          <span className="text-xs font-mono-nums text-[#9CA3AF]">
            {achievements.filter((a) => a.claimed).length}/{achievements.length} claimed
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          {achievements.map((item) => (
            <article
              key={item.def.id}
              className={`rounded-2xl p-4 border transition-all space-y-3 ${
                item.claimable
                  ? 'bg-gradient-to-br from-amber-400/12 to-[#171A22] border-amber-400/45 shadow-[0_0_24px_-12px_rgba(251,191,36,0.45)]'
                  : item.claimed
                    ? 'bg-[#141820]/70 border-white/[0.06] opacity-80'
                    : 'bg-[#141820] border-white/[0.08]'
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h3 className="text-sm font-semibold text-[#F3F4F6] truncate">
                    {item.def.title}
                  </h3>
                  <p className="text-xs text-[#9CA3AF] mt-0.5 leading-relaxed">
                    {item.def.description}
                  </p>
                </div>
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-400/12 text-amber-300 font-mono-nums text-[11px] font-bold shrink-0">
                  <Coins className="w-3 h-3 text-amber-400" />+{item.def.rewardTokens}
                </span>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px] font-mono-nums text-[#9CA3AF]">
                  <span>
                    {item.current} / {item.def.target}
                  </span>
                  <span>{item.pct}%</span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-white/[0.08] overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-500 ${
                      item.claimed
                        ? 'bg-[#10B981]'
                        : item.claimable
                          ? 'bg-gradient-to-r from-amber-400 to-yellow-300'
                          : 'bg-[#10B981]/80'
                    }`}
                    style={{ width: `${Math.max(item.current > 0 ? 6 : 0, item.pct)}%` }}
                  />
                </div>
              </div>

              <div className="flex justify-end">
                {item.claimed ? (
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#34D399]">
                    <Check className="w-3.5 h-3.5" /> Claimed
                  </span>
                ) : item.claimable ? (
                  <button
                    type="button"
                    disabled={claimingId === item.def.id}
                    onClick={() => handleClaim(item.def.id)}
                    className="px-4 py-1.5 rounded-full bg-amber-400 hover:bg-amber-300 text-[#1A1103] text-xs font-bold active:scale-95 transition-all"
                  >
                    {claimingId === item.def.id ? 'Claiming…' : `Claim +${item.def.rewardTokens}`}
                  </button>
                ) : (
                  <span className="text-[11px] text-[#7E8696]">In progress</span>
                )}
              </div>
            </article>
          ))}
        </div>
      </section>

      {/* Catalog by Pricing Tier */}
      <section className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h2 className="text-lg font-semibold text-[#F3F4F6] inline-flex items-center gap-2">
            <Tag className="w-5 h-5 text-[#34D399]" />
            Products by Your Access
          </h2>
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            {(
              [
                { id: 'available', label: `Ready (${categorized.availableNow.length})` },
                { id: 'token', label: `Token Paid (${categorized.tokenApps.length})` },
                { id: 'paid', label: `Paid (${categorized.paidApps.length})` },
                { id: 'free', label: `Free (${categorized.freeApps.length})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setTierFilter(tab.id)}
                className={`px-3.5 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-all ${
                  tierFilter === tab.id
                    ? 'bg-[#10B981] text-[#071611]'
                    : 'bg-[#171A22] text-[#D1D5DB] hover:bg-[#222631]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {unlockFeedback && (
          <p className={`text-xs font-medium ${unlockFeedback.ok ? 'text-[#34D399]' : 'text-amber-300'}`}>
            {unlockFeedback.message}
          </p>
        )}

        {(tierFilter === 'available' || tierFilter === 'token') && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            {(tierFilter === 'available' ? categorized.availableNow : categorized.tokenApps).length === 0 ? (
              <div className="sm:col-span-2 rounded-2xl bg-[#141820] border border-white/[0.07] p-8 text-center space-y-2">
                <p className="text-sm font-medium text-[#E5E7EB]">
                  No token apps unlocked for {tokenBalance} tokens yet.
                </p>
                <p className="text-xs text-[#9CA3AF]">
                  Claim achievements above or invite a friend to unlock your first token-paid app.
                </p>
              </div>
            ) : (
              (tierFilter === 'available' ? categorized.availableNow : categorized.tokenApps).map(
                ({ app, tokenPrice, affordable, unlocked }) => (
                  <div
                    key={app.id}
                    onClick={() => onSelectApp(app)}
                    className="rounded-2xl bg-[#141820] border border-white/[0.08] hover:border-amber-400/35 p-4 flex items-center gap-3.5 cursor-pointer transition-all"
                  >
                    <AppIcon appId={app.id} title={app.title} iconUrl={app.iconUrl} size="md" />
                    <div className="min-w-0 flex-1">
                      <h3 className="text-sm font-semibold text-[#F3F4F6] truncate">{app.title}</h3>
                      <p className="text-xs text-[#9CA3AF] truncate">{app.category}</p>
                      <p className="mt-1 inline-flex items-center gap-1 text-[11px] font-mono-nums font-semibold text-amber-300">
                        <Coins className="w-3 h-3 text-amber-400" />
                        {unlocked
                          ? 'Unlocked'
                          : affordable
                            ? `${tokenPrice} Tokens · Ready`
                            : `Need ${tokenPrice - tokenBalance} more`}
                      </p>
                    </div>
                    {unlocked ? (
                      <span className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-[#10B981]/15 text-[#34D399] text-xs font-semibold shrink-0">
                        <Unlock className="w-3.5 h-3.5" /> Open
                      </span>
                    ) : affordable ? (
                      <button
                        type="button"
                        disabled={unlockingId === app.id}
                        onClick={(e) => {
                          e.stopPropagation();
                          handleUnlock(app);
                        }}
                        className="px-3.5 py-1.5 rounded-full bg-amber-400 hover:bg-amber-300 text-[#1A1103] text-xs font-bold shrink-0 active:scale-95 transition-all"
                      >
                        {unlockingId === app.id ? '…' : 'Unlock'}
                      </button>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-white/[0.06] text-[#9CA3AF] text-xs font-semibold shrink-0">
                        <Lock className="w-3 h-3" /> {tokenPrice}
                      </span>
                    )}
                  </div>
                )
              )
            )}
          </div>
        )}

        {tierFilter === 'paid' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            {categorized.paidApps.map(({ app, priceUsd, unlocked }) => (
              <div
                key={app.id}
                onClick={() => onSelectApp(app)}
                className="rounded-2xl bg-[#141820] border border-white/[0.08] hover:border-amber-400/35 p-4 flex items-center gap-3.5 cursor-pointer transition-all"
              >
                <AppIcon appId={app.id} title={app.title} iconUrl={app.iconUrl} size="md" />
                <div className="min-w-0 flex-1">
                  <h3 className="text-sm font-semibold text-[#F3F4F6] truncate">{app.title}</h3>
                  <p className="text-xs text-[#9CA3AF] truncate">{app.developerName}</p>
                </div>
                <span className="px-3.5 py-1.5 rounded-full bg-amber-400/15 border border-amber-400/30 text-amber-300 font-mono-nums text-xs font-bold shrink-0">
                  {unlocked ? 'Owned' : formatPrice(priceUsd)}
                </span>
              </div>
            ))}
          </div>
        )}

        {tierFilter === 'free' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            {categorized.freeApps.map((app) => (
              <div
                key={app.id}
                onClick={() => onSelectApp(app)}
                className="rounded-2xl bg-[#141820] border border-white/[0.08] hover:border-[#10B981]/35 p-4 flex items-center gap-3.5 cursor-pointer transition-all"
              >
                <AppIcon appId={app.id} title={app.title} iconUrl={app.iconUrl} size="md" />
                <div className="min-w-0 flex-1">
                  <h3 className="text-sm font-semibold text-[#F3F4F6] truncate">{app.title}</h3>
                  <p className="text-xs text-[#9CA3AF] truncate">{app.category}</p>
                </div>
                <span className="px-3.5 py-1.5 rounded-full bg-[#10B981]/14 text-[#34D399] text-xs font-semibold shrink-0">
                  Free
                </span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
