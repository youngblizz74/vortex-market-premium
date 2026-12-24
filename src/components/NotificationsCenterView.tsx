import { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Bell,
  BellRing,
  CheckCheck,
  Crown,
  Megaphone,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Wallet,
} from 'lucide-react';
import type { NotificationItem, NotificationKind } from '../types/marketplace';
import type { BrowserNotifPermission } from '../lib/notifications';
import { formatDate } from '../lib/format';

interface NotificationsCenterViewProps {
  notifications: NotificationItem[];
  unreadCount: number;
  notificationPermission?: BrowserNotifPermission;
  onEnableNotifications?: () => void;
  onBack: () => void;
  onNotificationClick: (notif: NotificationItem) => void;
  onMarkAllRead: () => void;
}

type FilterKey = 'all' | 'unread' | 'updates' | 'vip' | 'announcements';

function getKindMeta(type: NotificationKind) {
  if (type.startsWith('vip_')) {
    return {
      label: 'VIP',
      Icon: Crown,
      iconClass: 'text-amber-300 bg-amber-400/15 border-amber-400/35',
    };
  }
  if (type === 'approval' || type === 'rejection') {
    return {
      label: type === 'approval' ? 'Approved' : 'Review',
      Icon: ShieldCheck,
      iconClass:
        type === 'approval'
          ? 'text-emerald-300 bg-emerald-500/15 border-emerald-500/35'
          : 'text-rose-300 bg-rose-500/15 border-rose-500/35',
    };
  }
  if (type === 'refund_request' || type === 'refund_resolved' || type === 'payout_update') {
    return {
      label: 'Payments',
      Icon: Wallet,
      iconClass: 'text-sky-300 bg-sky-500/15 border-sky-500/35',
    };
  }
  if (type === 'release' || type === 'update') {
    return {
      label: type === 'release' ? 'New Release' : 'Update',
      Icon: RefreshCw,
      iconClass: 'text-emerald-300 bg-emerald-500/15 border-emerald-500/35',
    };
  }
  if (type === 'announcement') {
    return {
      label: 'Announcement',
      Icon: Megaphone,
      iconClass: 'text-purple-300 bg-purple-500/15 border-purple-500/35',
    };
  }
  return {
    label: 'Account',
    Icon: Sparkles,
    iconClass: 'text-[#D1D5DB] bg-white/10 border-white/15',
  };
}

export function NotificationsCenterView({
  notifications,
  unreadCount,
  notificationPermission = 'unsupported',
  onEnableNotifications,
  onBack,
  onNotificationClick,
  onMarkAllRead,
}: NotificationsCenterViewProps) {
  const [filter, setFilter] = useState<FilterKey>('all');

  const filtered = useMemo(() => {
    return notifications.filter((n) => {
      const isUnread = !n.read && n.recipientUid !== 'broadcast';
      if (filter === 'unread') return isUnread;
      if (filter === 'updates') {
        return n.type === 'release' || n.type === 'update' || n.type === 'approval' || n.type === 'rejection';
      }
      if (filter === 'vip') {
        return n.type.startsWith('vip_');
      }
      if (filter === 'announcements') {
        return n.type === 'announcement' || n.recipientUid === 'broadcast';
      }
      return true;
    });
  }, [notifications, filter]);

  const filters: Array<{ key: FilterKey; label: string; count?: number }> = [
    { key: 'all', label: 'Zote', count: notifications.length },
    { key: 'unread', label: 'Hazijasomwa', count: unreadCount },
    { key: 'updates', label: 'Updates & Apps' },
    { key: 'vip', label: 'VIP & Ofa' },
    { key: 'announcements', label: 'Matangazo' },
  ];

  return (
    <div className="max-w-3xl mx-auto space-y-6 pb-20">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-5">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="w-10 h-10 rounded-full bg-white/5 hover:bg-white/10 border border-white/10 flex items-center justify-center text-[#F3F4F6] transition-colors shrink-0"
            aria-label="Back"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div className="min-w-0">
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-white truncate flex items-center gap-2.5">
              <span>Notification Center</span>
              {unreadCount > 0 && (
                <span className="inline-flex items-center justify-center min-w-[24px] h-6 px-2 rounded-full bg-emerald-500 text-[#0D0F13] text-xs font-bold tabular-nums">
                  {unreadCount}
                </span>
              )}
            </h1>
            <p className="text-xs text-[#9CA3AF] mt-0.5">
              Arifa zote za akaunti, updates za apps, malipo, VIP na matangazo ya Vortex.
            </p>
          </div>
        </div>

        {unreadCount > 0 && (
          <button
            type="button"
            onClick={onMarkAllRead}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 text-xs font-semibold text-emerald-300 transition-colors shrink-0"
          >
            <CheckCheck className="w-4 h-4" />
            <span>Soma Zote</span>
          </button>
        )}
      </div>

      {notificationPermission !== 'unsupported' &&
        notificationPermission !== 'granted' &&
        onEnableNotifications && (
          <div className="rounded-2xl border border-emerald-500/35 bg-emerald-500/10 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-emerald-500/20 border border-emerald-500/35 flex items-center justify-center text-emerald-300 shrink-0">
                <BellRing className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-white">
                  {notificationPermission === 'denied'
                    ? 'Notifications Blocked in Browser'
                    : 'Turn On Live Event Alerts'}
                </p>
                <p className="text-xs text-[#D1D5DB] mt-0.5">
                  {notificationPermission === 'denied'
                    ? 'Allow notifications in your browser site settings so new app drops and updates reach your device.'
                    : 'Get instant device alerts for new app releases, updates, VIP offers, and account activity.'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onEnableNotifications}
              className="self-start sm:self-center inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-[#0D0F13] text-xs font-bold transition-colors shrink-0"
            >
              <Bell className="w-3.5 h-3.5" />
              <span>
                {notificationPermission === 'denied' ? 'How to Enable' : 'Allow Notifications'}
              </span>
            </button>
          </div>
        )}

      {/* Filter Tabs */}
      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
        {filters.map((item) => {
          const active = filter === item.key;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => setFilter(item.key)}
              className={`px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 transition-colors border ${
                active
                  ? 'bg-emerald-500 text-[#0D0F13] border-emerald-400'
                  : 'bg-[#171A22] text-[#9CA3AF] hover:text-white border-white/10'
              }`}
            >
              {item.label}
              {typeof item.count === 'number' ? ` (${item.count})` : ''}
            </button>
          );
        })}
      </div>

      {/* List */}
      {filtered.length === 0 ? (
        <div className="py-16 px-6 rounded-3xl bg-[#13161D] border border-white/10 text-center space-y-3">
          <div className="w-14 h-14 rounded-2xl bg-white/5 border border-white/10 flex items-center justify-center mx-auto text-[#9CA3AF]">
            <Bell className="w-6 h-6" />
          </div>
          <h2 className="text-base font-bold text-white">
            {filter === 'unread' ? 'Umeshasoma arifa zote!' : 'Hakuna arifa kwenye kategoria hii'}
          </h2>
          <p className="text-xs text-[#9CA3AF] max-w-sm mx-auto">
            Utapata arifa hapa pindi apps zinapopata updates, malipo yakikamilika, au admin akitoa matangazo mapya.
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {filtered.map((n) => {
            const isUnread = !n.read && n.recipientUid !== 'broadcast';
            const meta = getKindMeta(n.type);
            const Icon = meta.Icon;
            return (
              <button
                key={n.id}
                type="button"
                onClick={() => onNotificationClick(n)}
                className={`w-full text-left p-4 sm:p-5 rounded-2xl border transition-all flex items-start gap-3.5 ${
                  isUnread
                    ? 'bg-[#14201C] border-emerald-500/40 hover:border-emerald-400/70'
                    : 'bg-[#171A22] border-white/[0.08] hover:border-white/20'
                }`}
              >
                <div className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${meta.iconClass}`}>
                  <Icon className="w-4 h-4" />
                </div>
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      {isUnread && (
                        <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0" aria-hidden="true" />
                      )}
                      <h3 className={`text-sm font-semibold truncate ${isUnread ? 'text-white' : 'text-[#E5E7EB]'}`}>
                        {n.title}
                      </h3>
                    </div>
                    <span className="font-mono-nums text-[10px] text-[#9CA3AF] shrink-0">
                      {formatDate(n.createdAt)}
                    </span>
                  </div>
                  <p className="text-xs text-[#9CA3AF] leading-relaxed">{n.message}</p>
                  <div className="flex items-center gap-2 pt-1">
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-[#9CA3AF]">
                      {meta.label}
                    </span>
                    {n.linkAppId && (
                      <span className="text-[10px] font-semibold text-emerald-400">
                        · Fungua app →
                      </span>
                    )}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
