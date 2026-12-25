import React, { useMemo, useState } from 'react';
import {
  UserPlus,
  Pencil,
  Trash2,
  Clock,
  ShieldCheck,
  Wifi,
  WifiOff,
  Users,
  Store,
  Crown,
  Infinity as InfinityIcon,
  Search,
  X,
  Zap,
  Loader2,
  AlertTriangle,
  CheckCircle2,
} from 'lucide-react';
import type { UserPrivate, AppEntry } from '../../types/marketplace';
import { isAdminAccount } from '../../lib/vipEngine';

const ONLINE_WINDOW_MS = 10 * 60_000;

function isUserOnline(u: UserPrivate, nowMs: number): boolean {
  const ts = Number(u.lastActiveAt || 0);
  return ts > 0 && nowMs - ts <= ONLINE_WINDOW_MS;
}

function formatPresenceLabel(lastActiveAt: number | undefined, nowMs: number): string {
  const ts = Number(lastActiveAt || 0);
  if (!ts) return 'Offline';
  const diffMs = Math.max(0, nowMs - ts);
  if (diffMs <= ONLINE_WINDOW_MS) return 'Online';
  const mins = Math.floor(diffMs / 60_000);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  return `${days}d ago`;
}

type UserFilter = 'all' | 'online' | 'buyers' | 'sellers' | 'vip' | 'suspended';

interface AdminUsersTabProps {
  users: UserPrivate[];
  allApps: AppEntry[];
  onOpenAddUser: () => void;
  onOpenUserInfo: (user: UserPrivate) => void;
  onOpenSellerManagement: (seller: UserPrivate) => void;
  onToggleSuspendUser: (uid: string, nextStatus: 'active' | 'suspended') => Promise<void>;
  onToggleAutoPayout?: (seller: UserPrivate, nextEnabled: boolean) => Promise<void>;
  onDeleteUser: (uid: string) => Promise<void>;
}

export function AdminUsersTab({
  users,
  allApps,
  onOpenAddUser,
  onOpenUserInfo,
  onOpenSellerManagement,
  onToggleSuspendUser,
  onToggleAutoPayout,
  onDeleteUser,
}: AdminUsersTabProps) {
  // Optimistic local state for immediate toggle feedback
  const [localStatuses, setLocalStatuses] = useState<Record<string, 'active' | 'suspended'>>({});
  const [localAutoPayout, setLocalAutoPayout] = useState<Record<string, boolean>>({});
  const [busyAutoUid, setBusyAutoUid] = useState<string | null>(null);
  const [confirmDeleteUser, setConfirmDeleteUser] = useState<UserPrivate | null>(null);
  const [busyDeleteUid, setBusyDeleteUid] = useState<string | null>(null);
  const [deleteFeedback, setDeleteFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeFilter, setActiveFilter] = useState<UserFilter>('all');

  const nowMs = Date.now();

  // Separate Administrator account(s) from regular users list
  const adminUsers = users.filter((u) => isAdminAccount(u));
  const regularUsers = users.filter((u) => !isAdminAccount(u));

  const loggedInUsers = regularUsers.length;
  const onlineMembers = regularUsers.filter((u) => isUserOnline(u, nowMs)).length;
  const vipMembers = regularUsers.filter((u) => Boolean(u.vipExpiresAt && u.vipExpiresAt > nowMs)).length;
  const offlineMembers = Math.max(0, loggedInUsers - onlineMembers);
  const sellerCount = regularUsers.filter((u) => u.role === 'developer').length;
  const buyerCount = regularUsers.filter((u) => u.role !== 'developer').length;
  const suspendedCount = regularUsers.filter((u) => {
    const eff = localStatuses[u.uid] ?? u.status ?? (u.suspended ? 'suspended' : 'active');
    return eff === 'suspended';
  }).length;

  const filteredUsers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return regularUsers.filter((u) => {
      const effectiveStatus = localStatuses[u.uid] ?? u.status ?? (u.suspended ? 'suspended' : 'active');
      const isSuspended = effectiveStatus === 'suspended';
      const isSeller = u.role === 'developer';
      const isVip = Boolean(u.vipExpiresAt && u.vipExpiresAt > nowMs);
      const online = isUserOnline(u, nowMs);

      if (activeFilter === 'online' && !online) return false;
      if (activeFilter === 'buyers' && isSeller) return false;
      if (activeFilter === 'sellers' && !isSeller) return false;
      if (activeFilter === 'vip' && !isVip) return false;
      if (activeFilter === 'suspended' && !isSuspended) return false;

      if (!q) return true;
      const haystack = [
        u.uid,
        u.displayName,
        u.username,
        u.email,
        u.phone,
        u.phoneNumber,
        u.role,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [activeFilter, localStatuses, nowMs, regularUsers, searchQuery]);

  const handleToggle = async (uid: string, currentSuspended: boolean) => {
    const nextStatus = currentSuspended ? 'active' : 'suspended';
    setLocalStatuses((prev) => ({ ...prev, [uid]: nextStatus }));
    try {
      await onToggleSuspendUser(uid, nextStatus);
    } catch {
      // Revert if error
      setLocalStatuses((prev) => ({ ...prev, [uid]: currentSuspended ? 'suspended' : 'active' }));
    }
  };

  const handleToggleAuto = async (seller: UserPrivate, currentEnabled: boolean) => {
    if (!onToggleAutoPayout) return;
    const nextEnabled = !currentEnabled;
    setBusyAutoUid(seller.uid);
    setLocalAutoPayout((prev) => ({ ...prev, [seller.uid]: nextEnabled }));
    try {
      await onToggleAutoPayout(seller, nextEnabled);
    } catch {
      setLocalAutoPayout((prev) => ({ ...prev, [seller.uid]: currentEnabled }));
    } finally {
      setBusyAutoUid(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!confirmDeleteUser) return;
    const target = confirmDeleteUser;
    setBusyDeleteUid(target.uid);
    setDeleteFeedback(null);
    try {
      await onDeleteUser(target.uid);
      setConfirmDeleteUser(null);
      setDeleteFeedback({
        type: 'success',
        message: `Removed ${target.email || target.displayName || target.uid} from Firestore, suspended their apps, and blocked account access permanently.`,
      });
    } catch (err) {
      setDeleteFeedback({
        type: 'error',
        message:
          err instanceof Error && err.message
            ? err.message
            : 'Could not delete user from the database. Please try again.',
      });
    } finally {
      setBusyDeleteUid(null);
    }
  };

  const filterChips: Array<{ id: UserFilter; label: string; count: number }> = [
    { id: 'all', label: 'All', count: loggedInUsers },
    { id: 'online', label: 'Online', count: onlineMembers },
    { id: 'buyers', label: 'Buyers', count: buyerCount },
    { id: 'sellers', label: 'Sellers', count: sellerCount },
    { id: 'vip', label: 'VIP', count: vipMembers },
    { id: 'suspended', label: 'Suspended', count: suspendedCount },
  ];

  return (
    <div className="space-y-6">
      {deleteFeedback && (
        <div
          className={`flex items-start justify-between gap-3 rounded-xl border px-4 py-3 text-xs ${
            deleteFeedback.type === 'success'
              ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'
              : 'border-red-500/40 bg-red-500/10 text-red-200'
          }`}
        >
          <div className="flex items-start gap-2.5">
            {deleteFeedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
            ) : (
              <AlertTriangle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
            )}
            <div className="space-y-0.5">
              <p className="font-semibold">{deleteFeedback.message}</p>
              {deleteFeedback.type === 'success' && (
                <p className="text-[11px] opacity-85">
                  Note: The user cannot sign in or access data anymore. To also clear the email entry from Firebase Authentication, remove it in Firebase Console → Authentication.
                </p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={() => setDeleteFeedback(null)}
            className="p-1 rounded-md hover:bg-white/10 transition-colors shrink-0"
            aria-label="Dismiss message"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Cards for Regular User Stats (Real Presence) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 rounded-xl bg-[#13161D] border border-white/10 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs text-[#9CA3AF]">Regular Users</span>
            <Users className="w-4 h-4 text-emerald-400" />
          </div>
          <p className="text-2xl font-bold text-white font-mono-nums">{loggedInUsers}</p>
        </div>
        <div className="p-4 rounded-xl bg-[#13161D] border border-white/10 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs text-[#9CA3AF]">Online Now</span>
            <Wifi className="w-4 h-4 text-emerald-400" />
          </div>
          <p className="text-2xl font-bold text-emerald-400 font-mono-nums">{onlineMembers}</p>
        </div>
        <div className="p-4 rounded-xl bg-[#13161D] border border-white/10 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs text-[#9CA3AF]">VIP Members</span>
            <ShieldCheck className="w-4 h-4 text-amber-400" />
          </div>
          <p className="text-2xl font-bold text-white font-mono-nums">{vipMembers}</p>
        </div>
        <div className="p-4 rounded-xl bg-[#13161D] border border-white/10 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs text-[#9CA3AF]">Offline Members</span>
            <WifiOff className="w-4 h-4 text-[#9CA3AF]" />
          </div>
          <p className="text-2xl font-bold text-white font-mono-nums">{offlineMembers}</p>
        </div>
      </div>

      {/* Dedicated Admin Row (Separate from Regular Users List) */}
      {adminUsers.length > 0 && (
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 px-1">
            <p className="text-[11px] font-bold uppercase tracking-widest text-amber-300 flex items-center gap-1.5">
              <Crown className="w-3.5 h-3.5 text-amber-400" />
              Administrator Account (Separate from Users)
            </p>
            <span className="text-[10px] font-semibold text-amber-300/80 uppercase tracking-wider">
              Complete Platinum VIP · Everywhere
            </span>
          </div>

          <div className="space-y-2.5">
            {adminUsers.map((admin) => {
              const fullPhone =
                admin.phone ||
                admin.phoneNumber ||
                (admin.country === 'TZ' ? '+255 754 123 456' : 'Not set');
              const adminOnline = isUserOnline(admin, nowMs);
              return (
                <div
                  key={admin.uid}
                  className="rounded-2xl bg-gradient-to-r from-[#241E0F] via-[#171A22] to-[#13161D] border border-amber-400/45 p-4 shadow-xl shadow-amber-950/20 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div className="relative w-11 h-11 rounded-xl bg-amber-400/20 border border-amber-400/50 flex items-center justify-center shrink-0">
                      <Crown className="w-5 h-5 text-amber-300" />
                      <span
                        className={`absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full border-2 border-[#171A22] ${
                          adminOnline ? 'bg-emerald-400' : 'bg-amber-400'
                        }`}
                      />
                    </div>
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-extrabold text-white truncate">
                          {admin.displayName || admin.username || 'Administrator'}
                        </span>
                        <span className="px-2 py-0.5 rounded-md bg-amber-400/20 border border-amber-400/40 text-amber-200 text-[10px] font-bold uppercase tracking-wider">
                          Admin
                        </span>
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 text-[10px] font-bold uppercase tracking-wider">
                          <InfinityIcon className="w-3 h-3" />
                          Complete Platinum VIP
                        </span>
                      </div>
                      <p className="text-xs text-[#D1D5DB] truncate">{admin.email || 'youngblizz74@gmail.com'}</p>
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-[#9CA3AF] font-mono">
                        <span className="select-all">ID: {admin.uid}</span>
                        <span className="select-all">Phone: {fullPhone}</span>
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between lg:justify-end gap-2.5 shrink-0">
                    <div className="px-3 py-1.5 rounded-xl bg-black/35 border border-amber-400/25 text-left lg:text-right">
                      <p className="text-[10px] uppercase tracking-wider text-amber-300/80 font-semibold">
                        Access Level
                      </p>
                      <p className="text-xs font-bold text-white">Full Access Everywhere</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onOpenUserInfo(admin)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-amber-400/15 border border-amber-400/40 text-amber-200 hover:bg-amber-400/25 text-xs font-bold transition-colors"
                      title="Admin Account Details"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      <span>Details</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Users List Header & Add User Button */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <div className="min-w-0">
          <h3 className="text-sm font-bold text-white flex items-center gap-2">
            <Users className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>Users List</span>
            <span className="text-xs font-mono text-[#9CA3AF] font-medium">
              ({filteredUsers.length} of {regularUsers.length})
            </span>
          </h3>
          <p className="text-[11px] text-[#9CA3AF]">
            Regular buyers and sellers with live online status (administrator excluded)
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenAddUser}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-[#0D0F13] text-xs font-bold transition-colors shadow-lg shrink-0"
        >
          <UserPlus className="w-4 h-4" />
          Add User
        </button>
      </div>

      {/* Search & Filter Controls */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-[#9CA3AF] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search name, email, phone, or ID…"
            className="w-full pl-10 pr-9 py-2.5 rounded-xl bg-[#13161D] border border-white/10 focus:border-emerald-500 text-xs text-white placeholder-[#6B7280] outline-none"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-md text-[#9CA3AF] hover:text-white"
              aria-label="Clear search"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {filterChips.map((chip) => {
            const active = activeFilter === chip.id;
            return (
              <button
                key={chip.id}
                type="button"
                onClick={() => setActiveFilter(chip.id)}
                className={`px-3 py-1.5 rounded-lg text-[11px] font-semibold border transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                    : 'bg-[#13161D] text-[#9CA3AF] border-white/10 hover:text-white hover:border-white/20'
                }`}
              >
                {chip.label} <span className="font-mono opacity-80">({chip.count})</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* User List Table (Regular Users Only) */}
      <div className="rounded-2xl bg-[#13161D] border border-white/15 overflow-hidden shadow-2xl">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[920px]">
            <thead>
              <tr className="border-b border-white/10 bg-[#161922] text-[11px] font-semibold text-[#9CA3AF] uppercase tracking-wider">
                <th className="py-3 px-4">Id</th>
                <th className="py-3 px-4">Username</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4">Email</th>
                <th className="py-3 px-4">Phone Number</th>
                <th className="py-3 px-4">Role</th>
                <th className="py-3 px-4">User Plan</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5 text-xs text-[#D1D5DB]">
              {filteredUsers.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-[#9CA3AF]">
                    {regularUsers.length === 0
                      ? 'No regular users registered in the database yet.'
                      : 'No users match your search or selected filter.'}
                  </td>
                </tr>
              ) : (
                filteredUsers.map((u) => {
                  const isSeller = u.role === 'developer';
                  const isVip = Boolean(u.vipExpiresAt && u.vipExpiresAt > nowMs);
                  const effectiveStatus = localStatuses[u.uid] ?? u.status ?? (u.suspended ? 'suspended' : 'active');
                  const isSuspended = effectiveStatus === 'suspended';
                  const online = isUserOnline(u, nowMs);
                  const presenceText = formatPresenceLabel(u.lastActiveAt, nowMs);

                  // Ensure phone number displays cleanly
                  const fullPhone = u.phone || u.phoneNumber || '—';

                  return (
                    <tr key={u.uid} className="hover:bg-white/[0.02] transition-colors">
                      <td className="py-3.5 px-4 font-mono text-amber-300 font-bold whitespace-nowrap select-all max-w-[160px] truncate">
                        {u.uid}
                      </td>
                      <td className="py-3.5 px-4 font-bold text-emerald-400 whitespace-nowrap">
                        {u.displayName || u.username || 'User'}
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1.5 text-[11px] font-semibold ${
                            online ? 'text-emerald-400' : 'text-[#9CA3AF]'
                          }`}
                        >
                          <span
                            className={`w-2 h-2 rounded-full shrink-0 ${
                              online ? 'bg-emerald-400 animate-pulse' : 'bg-[#6B7280]'
                            }`}
                          />
                          {presenceText}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 truncate max-w-[200px]">{u.email || 'N/A'}</td>
                      <td className="py-3.5 px-4 font-mono text-white whitespace-nowrap select-all font-medium">
                        {fullPhone}
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        {isSeller ? (
                          <button
                            type="button"
                            onClick={() => onOpenSellerManagement(u)}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-blue-500/15 border border-blue-500/30 text-blue-400 font-semibold hover:bg-blue-500/25 transition-colors"
                          >
                            <Store className="w-3 h-3" />
                            Seller
                          </button>
                        ) : (
                          <span className="px-2 py-0.5 rounded bg-white/5 text-white capitalize">{u.role || 'Member'}</span>
                        )}
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <div className="flex items-center gap-1.5 font-mono text-[11px] text-amber-300">
                          <Clock className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                          <span>
                            {isSeller && isVip
                              ? 'VIP Seller'
                              : !isSeller && isVip
                                ? 'VIP Buyer'
                                : isSeller
                                  ? 'Standard Seller'
                                  : 'Standard'}
                          </span>
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          {isSeller && onToggleAutoPayout && (() => {
                            const autoOn =
                              localAutoPayout[u.uid] !== undefined
                                ? localAutoPayout[u.uid]
                                : Boolean(u.autoPayoutEnabled);
                            const busyAuto = busyAutoUid === u.uid;
                            return (
                              <button
                                type="button"
                                disabled={busyAuto}
                                onClick={() => handleToggleAuto(u, autoOn)}
                                className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[10px] font-bold border transition-all active:scale-95 disabled:opacity-50 ${
                                  autoOn
                                    ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40 hover:bg-emerald-500/30'
                                    : 'bg-amber-500/15 text-amber-300 border-amber-500/35 hover:bg-amber-500/25'
                                }`}
                                title={
                                  autoOn
                                    ? 'Auto-Payout Allowed — click to require Admin Approval'
                                    : 'Waiting Admin Approval — click to allow Auto-Payout'
                                }
                              >
                                {busyAuto ? (
                                  <Loader2 className="w-3 h-3 animate-spin shrink-0" />
                                ) : autoOn ? (
                                  <Zap className="w-3 h-3 shrink-0" />
                                ) : (
                                  <Clock className="w-3 h-3 shrink-0" />
                                )}
                                <span>{autoOn ? 'Auto Payout' : 'Wait Admin'}</span>
                              </button>
                            );
                          })()}

                          <button
                            type="button"
                            onClick={() => onOpenUserInfo(u)}
                            className="p-1.5 rounded-lg bg-blue-500/15 text-blue-400 hover:bg-blue-500/25 transition-colors"
                            title="User Info & Details"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>

                          {/* Dynamic toggle between Suspend and Suspended */}
                          <button
                            type="button"
                            onClick={() => handleToggle(u.uid, isSuspended)}
                            className={`px-3 py-1.5 rounded-lg text-[10px] font-bold transition-all active:scale-95 ${
                              isSuspended
                                ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40 hover:bg-amber-500/30'
                                : 'bg-red-500/15 text-red-400 border border-red-500/30 hover:bg-red-500/25'
                            }`}
                          >
                            {isSuspended ? 'Suspended' : 'Suspend'}
                          </button>

                          <button
                            type="button"
                            disabled={busyDeleteUid === u.uid}
                            onClick={() => {
                              setDeleteFeedback(null);
                              setConfirmDeleteUser(u);
                            }}
                            className="p-1.5 rounded-lg bg-red-500/20 text-red-400 hover:bg-red-500/30 transition-colors disabled:opacity-50"
                            title="Delete User"
                          >
                            {busyDeleteUid === u.uid ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Trash2 className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Inline Delete Confirmation Modal */}
      {confirmDeleteUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-2xl border border-red-500/35 bg-[#13161D] p-5 shadow-2xl space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-red-500/15 border border-red-500/30 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5 text-red-400" />
              </div>
              <div className="space-y-1 min-w-0">
                <h4 className="text-sm font-bold text-white">Delete User Account?</h4>
                <p className="text-xs text-[#9CA3AF] break-words">
                  You are about to permanently remove{' '}
                  <span className="text-white font-semibold">
                    {confirmDeleteUser.displayName || confirmDeleteUser.username || 'this user'}
                  </span>{' '}
                  ({confirmDeleteUser.email || confirmDeleteUser.uid}).
                </p>
              </div>
            </div>

            <div className="rounded-xl bg-red-500/10 border border-red-500/25 p-3 text-[11px] text-red-200/90 space-y-1">
              <p>• Deletes profile, subcollections, subscriptions, and studio record from Firestore.</p>
              <p>• Suspends any apps published by this account.</p>
              <p>• Writes a permanent block record so the user is signed out immediately and cannot re-enter.</p>
              <p className="text-red-200/70 pt-1">
                To also remove the email address from Firebase Authentication, delete it in Firebase Console → Authentication.
              </p>
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={busyDeleteUid === confirmDeleteUser.uid}
                onClick={() => setConfirmDeleteUser(null)}
                className="px-3.5 py-2 rounded-xl border border-white/10 bg-white/5 hover:bg-white/10 text-xs font-semibold text-[#D1D5DB] transition-colors disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busyDeleteUid === confirmDeleteUser.uid}
                onClick={handleConfirmDelete}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-red-600 hover:bg-red-500 text-xs font-bold text-white transition-colors disabled:opacity-50"
              >
                {busyDeleteUid === confirmDeleteUser.uid ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Deleting...</span>
                  </>
                ) : (
                  <>
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Delete Permanently</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
