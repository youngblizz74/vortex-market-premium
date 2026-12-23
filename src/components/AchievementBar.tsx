import { ChevronRight, Coins, Gift, Sparkles } from 'lucide-react';
import type { AchievementProgressItem } from '../lib/rewards';
import { usePreferences } from '../contexts/PreferencesContext';

interface AchievementBarProps {
  items: AchievementProgressItem[];
  tokenBalance: number;
  signedIn: boolean;
  onOpenRewards: () => void;
}

export function AchievementBar({
  items,
  tokenBalance,
  signedIn,
  onOpenRewards,
}: AchievementBarProps) {
  const { t } = usePreferences();
  const claimableCount = items.filter((i) => i.claimable).length;
  const active =
    items.find((i) => i.claimable) ||
    items.find((i) => !i.claimed) ||
    items[items.length - 1];

  if (!active) return null;

  return (
    <button
      type="button"
      onClick={onOpenRewards}
      className="group w-full mb-5 rounded-2xl bg-gradient-to-r from-[#161B24] via-[#172026] to-[#1A1C16] border border-white/[0.09] hover:border-amber-400/40 px-3.5 py-2.5 sm:px-4 sm:py-3 flex items-center gap-3 sm:gap-3.5 transition-all active:scale-[0.99] shadow-[0_10px_28px_-14px_rgba(0,0,0,0.65)] text-left"
      aria-label="Open achievements and token rewards center"
    >
      {/* Shining Animated Gift Icon */}
      <div className="relative shrink-0">
        <div className="gift-sheen-wrap w-10 h-10 rounded-xl bg-gradient-to-br from-amber-300 via-amber-400 to-orange-500 flex items-center justify-center shadow-[0_0_20px_-3px_rgba(251,191,36,0.65)]">
          <Gift className="gift-icon-float w-5 h-5 text-[#1A1103]" strokeWidth={2.2} />
        </div>
        <Sparkles className="gift-sparkle absolute -top-1.5 -right-1.5 w-3.5 h-3.5 text-amber-300 drop-shadow-[0_0_6px_rgba(252,211,77,0.9)]" />
      </div>

      {/* Achievement Progress Line */}
      <div className="min-w-0 flex-1 space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs sm:text-[13px] font-semibold text-[#F3F4F6] truncate">
            {claimableCount > 0
              ? `${t('ach.rewardReady')}: ${active.def.title} (+${active.def.rewardTokens})`
              : signedIn
                ? `${active.def.title} · +${active.def.rewardTokens}`
                : t('ach.signInToEarn')}
          </span>
          <span className="font-mono-nums text-[11px] font-semibold text-[#9CA3AF] shrink-0">
            {signedIn ? `${active.current}/${active.def.target}` : `${items.length} ${t('ach.missions')}`}
          </span>
        </div>

        <div className="h-1.5 w-full rounded-full bg-white/[0.08] overflow-hidden">
          <div
            className={`h-full rounded-full transition-all duration-500 ease-out ${
              claimableCount > 0
                ? 'bg-gradient-to-r from-amber-400 via-yellow-300 to-emerald-400'
                : 'bg-gradient-to-r from-[#10B981] to-[#34D399]'
            }`}
            style={{ width: `${Math.max(signedIn ? 4 : 12, active.pct)}%` }}
          />
        </div>
      </div>

      {/* Right Token Balance / Claim Indicator */}
      <div className="flex items-center gap-1.5 shrink-0">
        {claimableCount > 0 ? (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-400 text-[#1A1103] text-[11px] font-bold shadow-[0_0_14px_-2px_rgba(251,191,36,0.7)] animate-pulse">
            {t('ach.claim')} {claimableCount}
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-400/12 border border-amber-400/25 text-amber-300 font-mono-nums text-[11px] font-bold">
            <Coins className="w-3 h-3 text-amber-400" />
            {tokenBalance}
          </span>
        )}
        <ChevronRight className="w-4 h-4 text-[#7E8696] group-hover:text-amber-300 group-hover:translate-x-0.5 transition-all hidden sm:block" />
      </div>
    </button>
  );
}
