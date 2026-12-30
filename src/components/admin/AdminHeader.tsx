import React from 'react';
import {
  Menu,
  LogOut,
  ArrowUpRight,
  Home,
  Users,
  UploadCloud,
  Megaphone,
  Activity,
  Crown,
  Settings,
  Globe,
  ShieldAlert,
  HardDrive,
  Award,
  DollarSign,
  Sparkles,
  Bell,
} from 'lucide-react';
import type { UserPrivate } from '../../types/marketplace';
import { isSafeUrl } from '../../lib/format';
import { CURRENCY_MAP, type CurrencyCode } from '../../lib/platformSettings';
import { GetAppButton } from '../InstallAppBanner';

export type AdminTab =
  | 'home'
  | 'ai-supervisor'
  | 'users'
  | 'upload'
  | 'app-management'
  | 'achievements'
  | 'diagnostics'
  | 'ads'
  | 'vip'
  | 'pricing'
  | 'safety'
  | 'utility'
  | 'payouts'
  | 'payment-methods'
  | 'subscriptions'
  | 'branding'
  | 'settings';

interface AdminHeaderProps {
  user: UserPrivate | null;
  currentTab: AdminTab;
  onSelectTab: (tab: AdminTab) => void;
  onToggleSideDrawer: () => void;
  onOpenSettings: () => void;
  onOpenNotifications?: () => void;
  onSignOut: () => void;
  currencyCode: CurrencyCode;
  safetyCount?: number;
  notificationCount?: number;
  adminAppName?: string;
  adminAppTagline?: string;
  adminAppIconUrl?: string;
}

const NAV_ITEMS: {
  id: AdminTab;
  label: string;
  shortLabel: string;
  Icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'home', label: 'Home', shortLabel: 'Home', Icon: Home },
  { id: 'ai-supervisor', label: 'AI Supervisor', shortLabel: 'AI Ops', Icon: Sparkles },
  { id: 'users', label: 'Users', shortLabel: 'Users', Icon: Users },
  { id: 'upload', label: 'Uploads', shortLabel: 'APKs', Icon: UploadCloud },
  { id: 'app-management', label: 'Apps', shortLabel: 'Manage', Icon: HardDrive },
  { id: 'achievements', label: 'Awards', shortLabel: 'Awards', Icon: Award },
  { id: 'diagnostics', label: 'Diagnostics', shortLabel: 'Health', Icon: Activity },
  { id: 'ads', label: 'Ads & Alerts', shortLabel: 'Ads', Icon: Megaphone },
  { id: 'vip', label: 'VIP', shortLabel: 'VIP', Icon: Crown },
  { id: 'pricing', label: 'Prices', shortLabel: 'Prices', Icon: DollarSign },
  { id: 'safety', label: 'Safety', shortLabel: 'Safety', Icon: ShieldAlert },
];

export function AdminHeader({
  user,
  currentTab,
  onSelectTab,
  onToggleSideDrawer,
  onOpenSettings,
  onOpenNotifications,
  onSignOut,
  currencyCode,
  safetyCount = 0,
  notificationCount = 0,
  adminAppName = 'Vortex Admin',
  adminAppTagline = 'CONTROL PANEL',
  adminAppIconUrl,
}: AdminHeaderProps) {
  const currency = CURRENCY_MAP[currencyCode] || CURRENCY_MAP.USD;
  const resolvedIcon =
    adminAppIconUrl && adminAppIconUrl.trim()
      ? adminAppIconUrl.trim()
      : `${import.meta.env.BASE_URL}admin-pwa-192x192.png`;

  return (
    <header className="sticky top-0 z-40 w-full bg-[#0D0F13]/95 backdrop-blur-md border-b border-white/[0.08] overflow-x-clip">
      <div className="max-w-[1440px] mx-auto px-3 sm:px-5 h-16 flex items-center justify-between gap-2 sm:gap-3 min-w-0">
        {/* Left: Menu + Brand */}
        <div className="flex items-center gap-2 sm:gap-2.5 min-w-0 shrink-0">
          <button
            type="button"
            onClick={onToggleSideDrawer}
            className="p-2 rounded-xl bg-white/5 text-[#9CA3AF] hover:text-white hover:bg-white/10 transition-colors shrink-0"
            aria-label="Open admin menu and settings"
          >
            <Menu className="w-5 h-5" />
          </button>

          <div className="flex items-center gap-2 min-w-0">
            <img
              src={resolvedIcon}
              alt={adminAppName}
              referrerPolicy="no-referrer"
              className="w-8 h-8 sm:w-9 sm:h-9 rounded-lg bg-transparent object-contain shrink-0"
            />
            <div className="min-w-0 hidden sm:block">
              <p className="font-display text-sm sm:text-base font-semibold text-white leading-none truncate">
                {adminAppName}
              </p>
              <p className="text-[10px] text-emerald-400 font-mono tracking-wide mt-0.5 truncate">
                {adminAppTagline}
              </p>
            </div>
          </div>
        </div>

        {/* Center: Navigation Tabs for Desktop */}
        <nav className="hidden lg:flex items-center gap-1 bg-[#161922] p-1 rounded-xl border border-white/[0.08] min-w-0 overflow-x-auto no-scrollbar">
          {NAV_ITEMS.map(({ id, label, Icon }) => {
            const active = currentTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => onSelectTab(id)}
                className={`flex items-center gap-1.5 px-2.5 xl:px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                  active
                    ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                    : 'text-[#9CA3AF] border border-transparent hover:text-white hover:bg-white/[0.04]'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{label}</span>
                {id === 'safety' && safetyCount > 0 && (
                  <span className="ml-0.5 text-[10px] font-mono font-bold text-amber-300">
                    ({safetyCount})
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Right: Get App, Currency quick button, Settings, Market link, Profile & Sign out */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <GetAppButton appMode="admin" variant="header" brandName={adminAppName} />

          <button
            type="button"
            onClick={onOpenSettings}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#161922] border border-white/10 text-[11px] font-mono font-semibold text-amber-300 hover:border-amber-400/40 hover:bg-amber-400/10 transition-colors whitespace-nowrap shrink-0"
            title="Change currency and platform settings"
          >
            <Globe className="w-3.5 h-3.5 shrink-0" />
            <span>{currency.code}</span>
          </button>

          <button
            type="button"
            onClick={onOpenNotifications}
            className="relative p-2 rounded-lg bg-white/5 border border-white/10 text-[#9CA3AF] hover:text-white hover:bg-white/10 transition-colors shrink-0"
            title="Arifa na Ujumbe wa Watumiaji"
            aria-label="Arifa na Ujumbe wa Watumiaji"
          >
            <Bell className="w-4 h-4" />
            {(notificationCount ?? 0) > 0 && (
              <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-violet-500 text-white font-mono text-[9px] font-bold flex items-center justify-center shadow-md animate-pulse">
                {notificationCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={onOpenSettings}
            className={`hidden sm:inline-flex items-center justify-center p-2 rounded-lg border transition-colors shrink-0 ${
              currentTab === 'settings'
                ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-400'
                : 'bg-white/5 border-white/10 text-[#9CA3AF] hover:text-white hover:bg-white/10'
            }`}
            title="Platform settings"
            aria-label="Platform settings"
          >
            <Settings className="w-4 h-4" />
          </button>


          <a
            href="/"
            className="hidden md:inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-white/10 text-xs text-[#9CA3AF] hover:text-white hover:border-white/25 transition-colors whitespace-nowrap shrink-0"
            title="Open Public Market"
          >
            <span className="hidden xl:inline">Market</span>
            <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
          </a>

          {user && (
            <div className="flex items-center gap-2 pl-1.5 sm:pl-2 border-l border-white/10 shrink-0">
              <div className="w-8 h-8 rounded-full overflow-hidden border border-emerald-500/40 bg-gray-800 flex items-center justify-center shrink-0">
                {user.photoURL && isSafeUrl(user.photoURL) ? (
                  <img src={user.photoURL} alt={user.displayName} className="w-full h-full object-cover" />
                ) : (
                  <span className="text-xs font-bold text-emerald-400">
                    {user.displayName?.[0] || 'A'}
                  </span>
                )}
              </div>
              <div className="hidden xl:block text-left min-w-0">
                <p className="text-xs font-semibold text-white truncate max-w-[110px]">
                  {user.displayName || 'Admin'}
                </p>
                <p className="text-[10px] text-emerald-400 font-semibold truncate">Administrator</p>
              </div>
            </div>
          )}

          <button
            type="button"
            onClick={onSignOut}
            className="p-2 rounded-xl bg-red-500/10 border border-red-500/20 text-red-400 hover:bg-red-500/20 transition-colors shrink-0"
            title="Sign Out"
            aria-label="Sign Out"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Mobile / Tablet Sub Navigation Bar */}
      <div className="lg:hidden flex items-center gap-1 bg-[#13161D] border-t border-white/[0.08] px-2 py-2 overflow-x-auto no-scrollbar">
        {NAV_ITEMS.map(({ id, shortLabel, Icon }) => {
          const active = currentTab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => onSelectTab(id)}
              className={`flex-1 min-w-[60px] flex flex-col items-center gap-1 px-2 py-1.5 rounded-xl text-[10px] font-medium whitespace-nowrap transition-colors shrink-0 ${
                active ? 'text-emerald-400 bg-emerald-500/10 border border-emerald-500/25' : 'text-[#9CA3AF] hover:text-white border border-transparent'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span>
                {shortLabel}
                {id === 'safety' && safetyCount > 0 ? ` (${safetyCount})` : ''}
              </span>
            </button>
          );
        })}
      </div>
    </header>
  );
}
