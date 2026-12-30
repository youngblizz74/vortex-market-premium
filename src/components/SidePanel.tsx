import { useMemo, useState } from 'react';
import {
  ArrowUpRight,
  Bell,
  Bookmark,
  ChevronRight,
  Code2,
  Coins,
  Compass,
  Crown,
  Gamepad2,
  Gift,
  Globe,
  Grid,
  HelpCircle,
  Home,
  Lock,
  LogIn,
  LogOut,
  RefreshCw,
  Search,
  Settings,
  Store,
  User as UserIcon,
  MessageSquare,
  X,
} from 'lucide-react';
import { signOut } from 'firebase/auth';
import { auth } from '../lib/firebase';
import { GetAppButton } from './InstallAppBanner';
import type {
  ActiveView,
  LegalPageKey,
  SellerSubscription,
  UserPrivate,
  VipEligibilitySettings,
  VipMembership,
} from '../types/marketplace';
import { evaluateMembershipState, isAdminAccount, TIER_LABEL } from '../lib/vipEngine';
import { isSellerSubscriptionActive } from '../lib/sellerService';
import { isSafeUrl } from '../lib/format';
import { usePreferences } from '../contexts/PreferencesContext';
import { CurrencyIcon } from './PreferencesCard';

export type ProfileSettingsSection = 'profile' | 'preferences' | 'notifications' | 'security';

interface SidePanelProps {
  open: boolean;
  activeView: ActiveView;
  user: UserPrivate | null;
  sellerSubscription?: SellerSubscription | null;
  vipMembership?: VipMembership | null;
  vipSettings?: VipEligibilitySettings | null;
  tokenBalance?: number;
  affordableTokenCount?: number;
  claimableCount?: number;
  onClose: () => void;
  onNavigate: (view: ActiveView) => void;
  onOpenProfileSection: (section: ProfileSettingsSection) => void;
  onOpenSellerSub: () => void;
  onRequestAuth: () => void;
  onOpenInfo: (key: LegalPageKey) => void;
}

interface SettingSearchItem {
  id: string;
  label: string;
  description: string;
  keywords: string;
  Icon: typeof Settings;
  action: () => void;
}

export function SidePanel({
  open,
  activeView,
  user,
  sellerSubscription,
  vipMembership,
  vipSettings,
  tokenBalance = 0,
  affordableTokenCount = 0,
  claimableCount = 0,
  onClose,
  onNavigate,
  onOpenProfileSection,
  onOpenSellerSub,
  onRequestAuth,
  onOpenInfo,
}: SidePanelProps) {
  const [settingsQuery, setSettingsQuery] = useState('');
  const { currencyInfo, languageInfo, platformSettings, t } = usePreferences();

  const vipState = evaluateMembershipState(vipMembership, vipSettings);
  const hasActiveSellerSub =
    isSellerSubscriptionActive(sellerSubscription) ||
    isAdminAccount(user) ||
    user?.role === 'developer';

  const go = (target: ActiveView) => {
    setSettingsQuery('');
    onNavigate(target);
    onClose();
  };

  const goProfileSection = (section: ProfileSettingsSection, allowGuest = false) => {
    setSettingsQuery('');
    onClose();
    if (user || allowGuest) {
      onOpenProfileSection(section);
    } else {
      onRequestAuth();
    }
  };

  const mainLinks: Array<{ id: ActiveView; label: string; Icon: typeof Home }> = [
    { id: 'home', label: t('nav.home'), Icon: Home },
    { id: 'apps', label: t('nav.apps'), Icon: Compass },
    { id: 'games', label: t('nav.games'), Icon: Gamepad2 },
    { id: 'library', label: t('library.title'), Icon: Bookmark },
    { id: 'categories', label: t('nav.categories'), Icon: Grid },
    { id: 'updates', label: t('nav.updates'), Icon: RefreshCw },
    { id: 'developer', label: 'Seller Portal', Icon: Store },
    { id: 'messages', label: 'In-App Messages', Icon: MessageSquare },
  ];

  const legalLinks: Array<{ key: LegalPageKey; label: string }> = [
    { key: 'about', label: t('legal.about') },
    { key: 'privacy', label: t('legal.privacy') },
    { key: 'terms', label: t('legal.terms') },
    { key: 'dmca', label: t('legal.dmca') },
    { key: 'guidelines', label: t('legal.guidelines') },
    { key: 'faq', label: t('legal.faq') },
    { key: 'contact', label: t('legal.contact') },
    { key: 'report-issue', label: t('legal.reportIssue') },
  ];

  const searchableSettings = useMemo<SettingSearchItem[]>(() => {
    const items: SettingSearchItem[] = [
      {
        id: 'preferences-currency-language',
        label: t('nav.currencyAndLanguage'),
        description: `${currencyInfo.name} (${currencyInfo.code}) · ${languageInfo.nativeName}`,
        keywords:
          'currency sarafu language lugha money price usd tzs kes ugx eur gbp zar ngn inr aed jpy swahili english french spanish arabic rtl translate',
        Icon: Globe,
        action: () => goProfileSection('preferences', true),
      },
      {
        id: 'account-profile',
        label: t('nav.accountSettings'),
        description: 'Display name, username, avatar & bio',
        keywords: 'account profile settings avatar photo name username bio edit',
        Icon: UserIcon,
        action: () => goProfileSection('profile'),
      },
      {
        id: 'notifications',
        label: 'Notification Preferences',
        description: 'Releases, updates & platform announcements',
        keywords: 'notifications alerts releases updates announcements email preferences bell',
        Icon: Bell,
        action: () => goProfileSection('notifications'),
      },
      {
        id: 'security',
        label: 'Security & Verification',
        description: 'Email verification & password reset',
        keywords: 'security password reset email verify verification auth login',
        Icon: Lock,
        action: () => goProfileSection('security'),
      },
      {
        id: 'vip',
        label: 'VIP Membership',
        description: vipState.isActiveVip && vipState.tier ? `${TIER_LABEL[vipState.tier]} active` : 'Plans, discounts & exclusive access',
        keywords: 'vip membership subscription plan billing renewal silver gold platinum',
        Icon: Crown,
        action: () => go('vip'),
      },
      {
        id: 'rewards',
        label: 'Token & Rewards Center',
        description: `${tokenBalance} VTX balance · achievements & referrals`,
        keywords: 'token rewards balance vtx referral gift achievements earn',
        Icon: Gift,
        action: () => go('rewards'),
      },
      {
        id: 'library',
        label: 'My Library',
        description: 'Saved apps, downloads & followed studios',
        keywords: 'library saved downloads history following bookmarks',
        Icon: Bookmark,
        action: () => go('library'),
      },
      {
        id: 'messages',
        label: 'Encrypted In-App Chat & Alerts',
        description: 'Direct communications with sellers & admin broadcasts',
        keywords: 'chat message messages in-app support broadcast notifications alert talk',
        Icon: MessageSquare,
        action: () => go('messages'),
      },
      hasActiveSellerSub
        ? {
            id: 'developer-portal',
            label: 'Developer Portal',
            description: 'Manage studio, APK builds & sales ledger',
            keywords: 'developer portal studio apk upload seller publish earnings',
            Icon: Code2,
            action: () => go('developer'),
          }
        : {
            id: 'become-seller',
            label: 'Become a Seller',
            description: 'Compare Seller Plans & unlock the Developer Portal',
            keywords: 'seller subscribe subscription developer portal publish studio upgrade plans',
            Icon: Store,
            action: () => go('seller'),
          },
      ...legalLinks.map((link) => ({
        id: `legal-${link.key}`,
        label: link.label,
        description: 'Help, policy & support',
        keywords: `${link.label} help legal policy support info ${link.key}`,
        Icon: HelpCircle,
        action: () => {
          setSettingsQuery('');
          onClose();
          onOpenInfo(link.key);
        },
      })),
    ];

    const q = settingsQuery.trim().toLowerCase();
    if (!q) return [];
    return items.filter((item) =>
      `${item.label} ${item.description} ${item.keywords}`.toLowerCase().includes(q)
    );
  }, [currencyInfo.code, currencyInfo.name, hasActiveSellerSub, languageInfo.nativeName, settingsQuery, t, tokenBalance, user, vipState.isActiveVip, vipState.tier]);

  if (!open) return null;

  const isSearchingSettings = settingsQuery.trim().length > 0;

  return (
    <div
      className="fixed inset-0 z-50 flex"
      role="dialog"
      aria-modal="true"
      aria-label="Navigation menu"
    >
      {/* Backdrop */}
      <div
        className="backdrop-enter fixed inset-0 bg-black/70 backdrop-blur-sm"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Drawer */}
      <aside className="drawer-enter relative z-10 w-[300px] max-w-[85vw] h-full bg-[#13161D] border-r border-white/[0.08] flex flex-col justify-between shadow-2xl">
        <div className="overflow-y-auto p-5 space-y-6">
          {/* Header */}
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => go('home')}
              className="flex items-center gap-2.5 min-w-0 font-display text-lg font-semibold tracking-[0.02em] text-[#F3F4F6] hover:text-[#10B981] transition-colors text-left leading-tight"
            >
              {platformSettings.userAppIconUrl && (
                <img
                  src={platformSettings.userAppIconUrl}
                  alt={platformSettings.userAppName}
                  className="w-7 h-7 rounded-lg object-contain shrink-0"
                />
              )}
              <span className="truncate">{platformSettings.userAppName || 'Vortex Premium Market'}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-2 text-[#9CA3AF] hover:text-[#F3F4F6] rounded-xl hover:bg-white/5 transition-colors"
              aria-label="Close side panel"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* User Summary */}
          <button
            type="button"
            onClick={() => {
              if (user) {
                go('profile');
              } else {
                onClose();
                onRequestAuth();
              }
            }}
            className="w-full flex items-center gap-3.5 p-3 rounded-2xl bg-[#1C2029] border border-white/[0.08] hover:border-[#10B981]/40 transition-colors text-left"
          >
            <div className="w-11 h-11 rounded-full overflow-hidden border border-[#10B981]/35 bg-[#222631] flex items-center justify-center shrink-0">
              {user?.photoURL && isSafeUrl(user.photoURL) ? (
                <img
                  src={user.photoURL}
                  alt={user.displayName}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              ) : (
                <UserIcon className="w-5 h-5 text-[#10B981]" />
              )}
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-[#F3F4F6] truncate">
                {user ? user.displayName : t('nav.signIn')}
              </p>
              <p className="text-xs text-[#9CA3AF] truncate">
                {user ? user.email : t('nav.accessLibraryHint')}
              </p>
            </div>
          </button>

          {/* Settings Search Bar */}
          <div className="flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl bg-[#1C2029] border border-white/[0.08] focus-within:border-[#10B981]/50 transition-colors">
            <Search className="w-4 h-4 text-[#10B981] shrink-0" />
            <input
              type="search"
              value={settingsQuery}
              onChange={(e) => setSettingsQuery(e.target.value)}
              placeholder={t('nav.searchSettingsPlaceholder')}
              aria-label={t('nav.searchSettingsPlaceholder')}
              className="flex-1 bg-transparent text-sm text-[#F3F4F6] placeholder:text-[#6B7280] outline-none min-w-0"
            />
            {isSearchingSettings && (
              <button
                type="button"
                onClick={() => setSettingsQuery('')}
                className="text-[#9CA3AF] hover:text-[#F3F4F6] shrink-0"
                aria-label="Clear settings search"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {isSearchingSettings ? (
            <div className="space-y-1.5">
              <p className="px-1 text-[11px] font-medium uppercase tracking-wider text-[#9CA3AF]">
                {t('nav.settingsResults')}
              </p>
              {searchableSettings.length === 0 ? (
                <p className="px-3.5 py-6 text-center text-xs text-[#9CA3AF] rounded-xl bg-[#1C2029]/60 border border-white/[0.05]">
                  {t('nav.noSettingsMatch')} “{settingsQuery.trim()}”.
                </p>
              ) : (
                searchableSettings.map((item) => {
                  const Icon = item.Icon;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={item.action}
                      className="w-full flex items-start gap-3 px-3 py-2.5 rounded-xl hover:bg-white/[0.05] text-left transition-colors"
                    >
                      <Icon className="w-4 h-4 text-[#10B981] shrink-0 mt-0.5" />
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium text-[#F3F4F6] truncate">{item.label}</p>
                        <p className="text-[11px] text-[#9CA3AF] truncate">{item.description}</p>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          ) : (
            <>
              {/* Token & Rewards Panel Center */}
              <button
                type="button"
                onClick={() => go('rewards')}
                className="w-full rounded-2xl bg-gradient-to-br from-[#1C212A] via-[#18211E] to-[#231C11] border border-amber-400/30 hover:border-amber-400/55 p-3.5 text-left transition-all active:scale-[0.99] space-y-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-2 text-xs font-bold text-amber-300">
                    <Gift className="w-4 h-4 text-amber-400" />
                    {t('nav.tokenRewardsCenter')}
                  </span>
                  {claimableCount > 0 ? (
                    <span className="px-2 py-0.5 rounded-full bg-amber-400 text-[#1A1103] text-[10px] font-bold">
                      {claimableCount} {t('nav.ready')}
                    </span>
                  ) : (
                    <ChevronRight className="w-4 h-4 text-amber-300/70" />
                  )}
                </div>
                <div className="flex items-end justify-between gap-2 pt-0.5">
                  <div>
                    <p className="inline-flex items-center gap-1.5 font-mono-nums text-xl font-extrabold text-white leading-none">
                      <Coins className="w-4 h-4 text-amber-400" />
                      {tokenBalance}
                    </p>
                    <p className="text-[10px] text-[#9CA3AF] mt-1">
                      {user ? `${affordableTokenCount} ${t('nav.tokenAppsAvailable')}` : t('nav.signInToEarn')}
                    </p>
                  </div>
                  <span className="text-[11px] font-semibold text-[#34D399]">{t('nav.viewAll')}</span>
                </div>
              </button>

              {/* Premium VIP Market Button */}
              <button
                type="button"
                onClick={() => go('vip')}
                className="w-full flex items-center justify-between gap-3 px-4 py-3 rounded-xl bg-amber-400/12 border border-amber-400/40 hover:bg-amber-400/20 transition-colors"
              >
                <span className="inline-flex items-center gap-2.5 text-sm font-semibold text-amber-300">
                  <Crown className="w-4 h-4 text-amber-400" />
                  {t('nav.vip')}
                </span>
                <span className="text-[11px] font-mono-nums text-amber-400">
                  {vipState.isActiveVip && vipState.tier
                    ? TIER_LABEL[vipState.tier].replace('VIP ', '')
                    : vipState.effectiveStatus === 'expired'
                      ? 'Expired'
                      : 'VIP'}
                </span>
              </button>

              {/* Navigation Links */}
              <nav className="space-y-1">
                {mainLinks.map(({ id, label, Icon }) => {
                  const active = activeView === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => go(id)}
                      className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors ${
                        active
                          ? 'bg-[#10B981]/12 text-[#10B981]'
                          : 'text-[#D1D5DB] hover:text-[#F3F4F6] hover:bg-white/[0.04]'
                      }`}
                    >
                      <Icon className="w-4 h-4 shrink-0" />
                      <span>{label}</span>
                    </button>
                  );
                })}
              </nav>

              {/* Workspaces & Account */}
              <div className="pt-4 border-t border-white/[0.07] space-y-1">
                {hasActiveSellerSub ? (
                  <button
                    type="button"
                    onClick={() => go('developer')}
                    className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors ${
                      activeView === 'developer'
                        ? 'bg-[#10B981]/12 text-[#10B981]'
                        : 'text-[#D1D5DB] hover:text-[#F3F4F6] hover:bg-white/[0.04]'
                    }`}
                  >
                    <Code2 className="w-4 h-4 shrink-0" />
                    <span>{t('nav.developer')}</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => go('seller')}
                    className="w-full flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl text-sm font-medium text-[#10B981] bg-[#10B981]/10 border border-[#10B981]/25 hover:bg-[#10B981]/15 transition-colors"
                  >
                    <span className="inline-flex items-center gap-3">
                      <Store className="w-4 h-4 shrink-0" />
                      <span>{t('nav.becomeSeller')}</span>
                    </span>
                    <ChevronRight className="w-4 h-4 opacity-80" />
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => goProfileSection('preferences', true)}
                  className="w-full flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl text-sm font-medium text-[#D1D5DB] hover:text-[#F3F4F6] hover:bg-white/[0.04] transition-colors"
                >
                  <span className="inline-flex items-center gap-2.5 min-w-0">
                    <CurrencyIcon currency={currencyInfo} size="sm" />
                    <span className="truncate">{t('nav.currencyAndLanguage')}</span>
                  </span>
                  <span className="font-mono-nums text-[10px] text-[#9CA3AF] shrink-0">
                    {currencyInfo.code} · {languageInfo.shortCode}
                  </span>
                </button>

                {user && (
                  <button
                    type="button"
                    onClick={() => go('profile')}
                    className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors ${
                      activeView === 'profile'
                        ? 'bg-[#10B981]/12 text-[#10B981]'
                        : 'text-[#D1D5DB] hover:text-[#F3F4F6] hover:bg-white/[0.04]'
                    }`}
                  >
                    <UserIcon className="w-4 h-4 shrink-0" />
                    <span>{t('nav.accountSettings')}</span>
                  </button>
                )}
              </div>

              {/* Legal / Support */}
              <div className="pt-4 border-t border-white/[0.07] space-y-1.5">
                {legalLinks.map((link) => (
                  <button
                    key={link.key}
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenInfo(link.key);
                    }}
                    className="block w-full text-left px-3.5 py-1.5 text-xs text-[#9CA3AF] hover:text-[#F3F4F6] transition-colors"
                  >
                    {link.label}
                  </button>
                ))}
              </div>
            </>
          )}
        </div>

        {/* Bottom Install & Auth Action */}
        <div className="p-4 border-t border-white/[0.07] space-y-2.5">
          <GetAppButton
            appMode="user"
            variant="drawer"
            brandName={platformSettings.userAppName}
          />
          {user ? (
            <button
              type="button"
              onClick={() => {
                signOut(auth);
                onClose();
              }}
              className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs font-medium text-[#9CA3AF] hover:text-red-400 border border-white/10 hover:border-red-400/30 transition-colors"
            >
              <LogOut className="w-4 h-4" />
              {t('nav.signOut')}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                onClose();
                onRequestAuth();
              }}
              className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold text-[#0D0F13] bg-[#10B981] hover:bg-[#34D399] transition-colors"
            >
              <LogIn className="w-4 h-4" />
              {t('nav.signIn')}
            </button>
          )}
        </div>
      </aside>
    </div>
  );
}
