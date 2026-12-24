import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  User as UserIcon,
  Shield,
  Store,
  MessageCircle,
  Send,
  Clock,
  Phone,
  Mail,
  Crown,
  CheckCircle2,
  AlertTriangle,
  Trash2,
  Copy,
  Check,
  Save,
  RefreshCw,
  ExternalLink,
  Ban,
  ShieldCheck,
  History,
  ShoppingBag,
  Flag,
  Loader2,
  Zap,
  Sparkles,
  FileText,
  XCircle,
} from 'lucide-react';
import type {
  AppEntry,
  AuditLogItem,
  NotificationItem,
  NotificationKind,
  ReportItem,
  UserPrivate,
  VipOrder,
} from '../../types/marketplace';
import { isSafeUrl } from '../../lib/format';
import {
  fetchEmailProviderStatus,
  sendAdminUserEmail,
  type AdminEmailKind,
} from '../../lib/api';
import {
  adminDeleteNotification,
  adminFetchUserAuditLogs,
  adminFetchUserNotifications,
  adminSendUserNotification,
  adminSetUserVipExpiry,
  adminUpdateUserProfile,
} from '../../lib/marketplaceService';
import { isAdminAccount } from '../../lib/vipEngine';

type TabId = 'overview' | 'chat' | 'email' | 'activity';

interface UserInfoModalProps {
  adminUser: UserPrivate | null;
  user: UserPrivate | null;
  userApps: AppEntry[];
  userOrders?: VipOrder[];
  userReports?: ReportItem[];
  open: boolean;
  onClose: () => void;
  onUserUpdated: (updated: UserPrivate) => Promise<void> | void;
  onToggleSuspendUser: (uid: string, nextStatus: 'active' | 'suspended') => Promise<void>;
  onDeleteUser: (uid: string) => Promise<void>;
  onOpenSellerManagement?: (seller: UserPrivate) => void;
}

const CHAT_PRESETS: Array<{ label: string; title: string; body: string; type: NotificationKind }> = [
  {
    label: 'Welcome',
    title: 'Welcome to Vortex Market',
    body: 'Thanks for joining Vortex Premium Market. Reply to support anytime if you need help.',
    type: 'account',
  },
  {
    label: 'Verified',
    title: 'Account Verified',
    body: 'Your account review is complete and verified. You can now use all marketplace features.',
    type: 'account',
  },
  {
    label: 'Payout Update',
    title: 'Seller Payout Update',
    body: 'We have reviewed your payout account. Please check your Seller Studio for the latest status.',
    type: 'payout_update',
  },
  {
    label: 'Order Help',
    title: 'Support Follow-Up',
    body: 'We noticed an update regarding your recent order. Reach out if anything looks incorrect.',
    type: 'account',
  },
];

const EMAIL_TEMPLATES: Array<{
  label: string;
  kind: AdminEmailKind;
  subject: string;
  body: string;
}> = [
  {
    label: 'Policy Warning',
    kind: 'warning',
    subject: 'Official Warning: Marketplace Policy Violation',
    body: 'We detected activity on your account that violates Vortex Market policies. Please review our guidelines and correct the issue immediately to avoid account suspension.',
  },
  {
    label: 'APK / Copyright',
    kind: 'warning',
    subject: 'Action Required: Uploaded App Review Warning',
    body: 'One or more of your uploaded apps triggered a quality or copyright review. Please update or remove the affected listing within 48 hours to keep your seller privileges active.',
  },
  {
    label: 'Suspicious Activity',
    kind: 'warning',
    subject: 'Security Warning: Unusual Account Activity',
    body: 'We noticed unusual activity associated with your account. If this was you, confirm your identity. Otherwise, change your password immediately and contact support.',
  },
  {
    label: 'Suspension Notice',
    kind: 'suspension',
    subject: 'Important: Your Vortex Account Has Been Suspended',
    body: 'Your Vortex Market account has been temporarily suspended due to repeated policy violations or unresolved security concerns. Reply to this email to submit an appeal.',
  },
  {
    label: 'VIP Welcome',
    kind: 'vip',
    subject: 'Your Vortex VIP Membership Update',
    body: 'Good news! Your VIP membership status has been updated by our team. Enjoy exclusive discounts, early releases, and priority support across Vortex Market.',
  },
];

function formatDate(val: unknown): string {
  if (!val) return '—';
  let ms = 0;
  if (val instanceof Date) ms = val.getTime();
  else if (typeof (val as { toMillis?: () => number }).toMillis === 'function') {
    ms = (val as { toMillis: () => number }).toMillis();
  } else if (typeof val === 'number') {
    ms = val;
  }
  if (!ms) return '—';
  return new Date(ms).toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function cleanWhatsappDigits(phone?: string): string {
  if (!phone) return '';
  const digits = phone.replace(/\D/g, '');
  if (digits.startsWith('0') && digits.length === 10) return `255${digits.slice(1)}`;
  return digits;
}

export function UserInfoModal({
  adminUser,
  user,
  userApps,
  userOrders = [],
  userReports = [],
  open,
  onClose,
  onUserUpdated,
  onToggleSuspendUser,
  onDeleteUser,
  onOpenSellerManagement,
}: UserInfoModalProps) {
  const [activeTab, setActiveTab] = useState<TabId>('overview');

  // Editable Profile State
  const [role, setRole] = useState<'user' | 'developer' | 'admin'>('user');
  const [displayName, setDisplayName] = useState('');
  const [username, setUsername] = useState('');
  const [phone, setPhone] = useState('');
  const [country, setCountry] = useState('');
  const [bio, setBio] = useState('');
  const [status, setStatus] = useState<'active' | 'suspended'>('active');
  const [emailVerified, setEmailVerified] = useState(false);
  const [phoneVerified, setPhoneVerified] = useState(false);
  const [vipBlocked, setVipBlocked] = useState(false);
  const [autoPayoutEnabled, setAutoPayoutEnabled] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);

  // VIP Control
  const [customVipDate, setCustomVipDate] = useState('');
  const [busyVip, setBusyVip] = useState(false);

  // Feedback & Utility
  const [banner, setBanner] = useState<{ kind: 'success' | 'error' | 'warn'; text: string } | null>(
    null
  );
  const [copiedKey, setCopiedKey] = useState<string>('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busyDanger, setBusyDanger] = useState(false);

  // Direct Chat / Notifications State
  const [chatHistory, setChatHistory] = useState<NotificationItem[]>([]);
  const [loadingChat, setLoadingChat] = useState(false);
  const [chatTitle, setChatTitle] = useState('Message from Admin');
  const [chatType, setChatType] = useState<NotificationKind>('account');
  const [chatBody, setChatBody] = useState('');
  const [chatAlsoEmail, setChatAlsoEmail] = useState(false);
  const [sendingChat, setSendingChat] = useState(false);

  // Email & Warning State
  const [emailStatus, setEmailStatus] = useState<{
    emailProviderConfigured: boolean;
    provider: string;
  }>({ emailProviderConfigured: false, provider: 'unconfigured' });
  const [emailKind, setEmailKind] = useState<AdminEmailKind>('warning');
  const [emailSubject, setEmailSubject] = useState('');
  const [emailBody, setEmailBody] = useState('');
  const [emailAlsoInApp, setEmailAlsoInApp] = useState(true);
  const [sendingEmail, setSendingEmail] = useState(false);

  // Audit Logs State
  const [auditLogs, setAuditLogs] = useState<AuditLogItem[]>([]);
  const [loadingLogs, setLoadingLogs] = useState(false);

  const showNotice = useCallback(
    (kind: 'success' | 'error' | 'warn', text: string) => {
      setBanner({ kind, text });
    },
    []
  );

  // Sync form state whenever selected user changes
  useEffect(() => {
    if (!open || !user) return;
    setActiveTab('overview');
    setRole(user.role || 'user');
    setDisplayName(user.displayName || '');
    setUsername(user.username || '');
    setPhone(user.phone || user.phoneNumber || '');
    setCountry(user.country || '');
    setBio(user.bio || '');
    setStatus(user.status === 'suspended' || user.suspended ? 'suspended' : 'active');
    setEmailVerified(Boolean(user.emailVerified));
    setPhoneVerified(Boolean(user.phoneVerified));
    setVipBlocked(Boolean(user.vipBlocked));
    setAutoPayoutEnabled(Boolean(user.autoPayoutEnabled));
    setBanner(null);
    setConfirmDelete(false);
    setCustomVipDate(
      user.vipExpiresAt && user.vipExpiresAt > Date.now()
        ? new Date(user.vipExpiresAt).toISOString().slice(0, 10)
        : ''
    );
    setEmailSubject('');
    setEmailBody('');
    setChatBody('');
  }, [open, user]);

  const loadUserHistory = useCallback(async (uid: string) => {
    setLoadingChat(true);
    setLoadingLogs(true);
    try {
      const [notifs, logs] = await Promise.all([
        adminFetchUserNotifications(uid).catch(() => []),
        adminFetchUserAuditLogs(uid).catch(() => []),
      ]);
      setChatHistory(notifs);
      setAuditLogs(logs);
    } finally {
      setLoadingChat(false);
      setLoadingLogs(false);
    }
  }, []);

  useEffect(() => {
    if (!open || !user) return;
    void loadUserHistory(user.uid);
    void fetchEmailProviderStatus().then(setEmailStatus);
  }, [open, user, loadUserHistory]);

  const nowMs = Date.now();
  const isTargetRootAdmin = user ? isAdminAccount(user) : false;
  const isSelf = Boolean(user && adminUser && user.uid === adminUser.uid);
  const isVipActive = Boolean(user?.vipExpiresAt && user.vipExpiresAt > nowMs);
  const isOnline = Boolean(user?.lastActiveAt && nowMs - user.lastActiveAt <= 10 * 60_000);
  const totalDownloads = useMemo(
    () => userApps.reduce((sum, app) => sum + (app.downloadCount || 0), 0),
    [userApps]
  );
  const totalSpentUsd = useMemo(
    () => userOrders.reduce((sum, ord) => sum + (ord.finalPaidUsd || 0), 0),
    [userOrders]
  );

  if (!open || !user) return null;

  const waDigits = cleanWhatsappDigits(phone || user.phone || user.phoneNumber);
  const mailtoHref = user.email
    ? `mailto:${encodeURIComponent(user.email)}?subject=${encodeURIComponent(
        emailSubject || 'Message from Vortex Market Admin'
      )}&body=${encodeURIComponent(emailBody || '')}`
    : '';

  const copyValue = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(''), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminUser) {
      showNotice('error', 'Admin session is not ready. Refresh and try again.');
      return;
    }
    setSavingProfile(true);
    setBanner(null);
    try {
      const updated = await adminUpdateUserProfile(adminUser, user, {
        role: isSelf && role !== 'admin' ? 'admin' : role,
        displayName,
        username,
        phone,
        country,
        bio,
        status,
        emailVerified,
        phoneVerified,
        vipBlocked,
        autoPayoutEnabled,
      });
      await onUserUpdated(updated);
      showNotice('success', 'User profile, role, and settings saved to Firestore.');
      void loadUserHistory(user.uid);
    } catch (err) {
      showNotice('error', err instanceof Error ? err.message : 'Failed to save user changes.');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleGrantVipDays = async (days: number, label: string) => {
    if (!adminUser) return;
    setBusyVip(true);
    setBanner(null);
    try {
      const base =
        days <= 0
          ? 0
          : Math.max(Date.now(), user.vipExpiresAt || 0) + days * 24 * 60 * 60 * 1000;
      const updated = await adminSetUserVipExpiry(adminUser, user, base, label);
      setCustomVipDate(base > Date.now() ? new Date(base).toISOString().slice(0, 10) : '');
      await onUserUpdated(updated);
      showNotice(
        'success',
        days <= 0 ? 'VIP access revoked and user notified.' : `Granted VIP (${label}) successfully.`
      );
      void loadUserHistory(user.uid);
    } catch (err) {
      showNotice('error', err instanceof Error ? err.message : 'Failed to update VIP status.');
    } finally {
      setBusyVip(false);
    }
  };

  const handleSetCustomVipDate = async () => {
    if (!adminUser || !customVipDate) return;
    const ms = new Date(`${customVipDate}T23:59:59`).getTime();
    if (!Number.isFinite(ms)) return;
    setBusyVip(true);
    setBanner(null);
    try {
      const updated = await adminSetUserVipExpiry(
        adminUser,
        user,
        ms,
        `Until ${customVipDate}`
      );
      await onUserUpdated(updated);
      showNotice('success', `VIP expiry set to ${customVipDate}.`);
      void loadUserHistory(user.uid);
    } catch (err) {
      showNotice('error', err instanceof Error ? err.message : 'Failed to set custom VIP date.');
    } finally {
      setBusyVip(false);
    }
  };

  const handleSendChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminUser || !chatBody.trim()) return;
    setSendingChat(true);
    setBanner(null);
    try {
      const sentNotif = await adminSendUserNotification({
        admin: adminUser,
        recipientUid: user.uid,
        type: chatType,
        title: chatTitle.trim() || 'Message from Admin',
        message: chatBody.trim(),
      });
      setChatHistory((prev) => [sentNotif, ...prev]);

      let emailNote = '';
      if (chatAlsoEmail && user.email) {
        const em = await sendAdminUserEmail({
          recipientEmail: user.email,
          recipientName: user.displayName,
          subject: chatTitle.trim() || 'Message from Vortex Admin',
          message: chatBody.trim(),
          kind: 'message',
        });
        emailNote = em.sent
          ? ' + emailed via ' + em.provider
          : ' (email copy not sent — provider not configured)';
      }

      setChatBody('');
      showNotice('success', `Message delivered to user's Notification Center${emailNote}.`);
    } catch (err) {
      showNotice('error', err instanceof Error ? err.message : 'Failed to send message.');
    } finally {
      setSendingChat(false);
    }
  };

  const handleDeleteChatNotif = async (notifId: string) => {
    try {
      await adminDeleteNotification(notifId);
      setChatHistory((prev) => prev.filter((item) => item.id !== notifId));
    } catch (err) {
      showNotice('error', err instanceof Error ? err.message : 'Failed to delete notification.');
    }
  };

  const handleSendWarningEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminUser || !emailSubject.trim() || !emailBody.trim()) {
      showNotice('error', 'Please fill in both subject and message.');
      return;
    }
    setSendingEmail(true);
    setBanner(null);
    try {
      let inAppDelivered = false;
      if (emailAlsoInApp) {
        const notifType: NotificationKind =
          emailKind === 'suspension'
            ? 'vip_suspension'
            : emailKind === 'vip'
              ? 'vip_welcome'
              : emailKind === 'warning'
                ? 'account'
                : 'announcement';
        const notif = await adminSendUserNotification({
          admin: adminUser,
          recipientUid: user.uid,
          type: notifType,
          title: emailSubject.trim().slice(0, 100),
          message: emailBody.trim().slice(0, 500),
        });
        setChatHistory((prev) => [notif, ...prev]);
        inAppDelivered = true;
      }

      if (!user.email) {
        showNotice(
          inAppDelivered ? 'warn' : 'error',
          inAppDelivered
            ? 'User has no email address — delivered as in-app notification instead.'
            : 'User has no email address on file.'
        );
        return;
      }

      const emailRes = await sendAdminUserEmail({
        recipientEmail: user.email,
        recipientName: user.displayName,
        subject: emailSubject.trim(),
        message: emailBody.trim(),
        kind: emailKind,
      });

      if (emailRes.sent) {
        showNotice(
          'success',
          `Email sent to ${user.email} via ${emailRes.provider}${
            inAppDelivered ? ' and delivered in-app.' : '.'
          }`
        );
        setEmailSubject('');
        setEmailBody('');
      } else if (emailRes.configured === false) {
        showNotice(
          'warn',
          inAppDelivered
            ? 'Saved as in-app warning notification. Add RESEND_API_KEY or SENDGRID_API_KEY in Secrets to deliver real emails (or use "Open in Mail App").'
            : 'Email provider not configured yet. Add RESEND_API_KEY or SENDGRID_API_KEY in Secrets, or enable in-app delivery.'
        );
      } else {
        showNotice(
          'warn',
          `${emailRes.error || 'Email delivery failed.'}${
            inAppDelivered ? ' In-app warning was still delivered.' : ''
          }`
        );
      }
      void loadUserHistory(user.uid);
    } catch (err) {
      showNotice('error', err instanceof Error ? err.message : 'Failed to send warning/email.');
    } finally {
      setSendingEmail(false);
    }
  };

  const handleQuickSuspendToggle = async () => {
    const nextStatus = status === 'suspended' ? 'active' : 'suspended';
    setBusyDanger(true);
    setBanner(null);
    try {
      await onToggleSuspendUser(user.uid, nextStatus);
      setStatus(nextStatus);
      showNotice(
        nextStatus === 'suspended' ? 'warn' : 'success',
        nextStatus === 'suspended'
          ? 'Account suspended. User access has been restricted.'
          : 'Account reactivated and restored.'
      );
      if (adminUser) {
        await adminSendUserNotification({
          admin: adminUser,
          recipientUid: user.uid,
          type: 'account',
          title: nextStatus === 'suspended' ? 'Account Suspended' : 'Account Reactivated',
          message:
            nextStatus === 'suspended'
              ? 'Your account has been suspended by an administrator. Contact support to appeal.'
              : 'Your account has been reactivated. Welcome back to Vortex Market.',
        }).catch(() => {});
        void loadUserHistory(user.uid);
      }
    } catch (err) {
      showNotice('error', err instanceof Error ? err.message : 'Could not update account status.');
    } finally {
      setBusyDanger(false);
    }
  };

  const handleConfirmDelete = async () => {
    setBusyDanger(true);
    try {
      await onDeleteUser(user.uid);
      onClose();
    } catch (err) {
      showNotice('error', err instanceof Error ? err.message : 'Failed to delete user.');
      setBusyDanger(false);
    }
  };

  const tabs: Array<{ id: TabId; label: string; icon: React.ReactNode; badge?: number }> = [
    { id: 'overview', label: 'Overview & Edit', icon: <Shield className="w-4 h-4" /> },
    {
      id: 'chat',
      label: 'Direct Chat',
      icon: <MessageCircle className="w-4 h-4" />,
      badge: chatHistory.length,
    },
    { id: 'email', label: 'Email & Warning', icon: <AlertTriangle className="w-4 h-4" /> },
    {
      id: 'activity',
      label: 'Apps, Orders & Logs',
      icon: <History className="w-4 h-4" />,
      badge: userApps.length + userOrders.length + userReports.length,
    },
  ];

  return (
    <div className="fixed inset-0 z-50 bg-[#0D0F13] overflow-y-auto flex flex-col text-[#F3F4F6]">
      {/* Sticky Top Header */}
      <header className="sticky top-0 z-40 bg-[#0D0F13]/95 backdrop-blur-md border-b border-white/10">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={onClose}
              className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-white/5 border border-white/10 text-xs font-semibold text-[#9CA3AF] hover:text-white hover:bg-white/10 transition-colors whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>Back to Users</span>
            </button>
            <div className="h-4 w-px bg-white/15 hidden sm:block shrink-0" />
            <span className="font-bold text-white text-sm sm:text-base truncate">
              {user.displayName || user.username || 'User'}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void copyValue('uid', user.uid)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white/5 border border-white/10 text-[11px] font-mono text-[#D1D5DB] hover:bg-white/10 transition-colors"
              title="Copy User ID"
            >
              {copiedKey === 'uid' ? (
                <Check className="w-3.5 h-3.5 text-emerald-400" />
              ) : (
                <Copy className="w-3.5 h-3.5 text-[#9CA3AF]" />
              )}
              <span className="hidden sm:inline">Copy UID</span>
            </button>
            {waDigits && (
              <a
                href={`https://wa.me/${waDigits}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-[11px] font-semibold text-emerald-300 hover:bg-emerald-500/25 transition-colors"
                title="Open WhatsApp chat"
              >
                <Phone className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">WhatsApp</span>
              </a>
            )}
            {user.email && (
              <button
                type="button"
                onClick={() => setActiveTab('email')}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-amber-500/15 border border-amber-500/30 text-[11px] font-semibold text-amber-300 hover:bg-amber-500/25 transition-colors"
              >
                <Mail className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Warn / Email</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-6xl mx-auto w-full px-4 sm:px-6 py-6 sm:py-8 space-y-6">
        {/* Identity Hero Card */}
        <section className="p-5 sm:p-6 rounded-2xl bg-[#13161D] border border-white/10 shadow-2xl space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-4 min-w-0">
              <div className="relative w-16 h-16 rounded-2xl overflow-hidden border-2 border-emerald-500/40 bg-[#1C2029] flex items-center justify-center shrink-0">
                {user.photoURL && isSafeUrl(user.photoURL) ? (
                  <img
                    src={user.photoURL}
                    alt={user.displayName}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <UserIcon className="w-8 h-8 text-emerald-400" />
                )}
                <span
                  className={`absolute bottom-1 right-1 w-3 h-3 rounded-full border-2 border-[#13161D] ${
                    isOnline ? 'bg-emerald-400' : 'bg-[#6B7280]'
                  }`}
                />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h1 className="text-xl font-bold text-white truncate">
                    {user.displayName || 'Unnamed User'}
                  </h1>
                  <span className="px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-[10px] font-bold uppercase font-mono">
                    {role}
                  </span>
                  {isVipActive && (
                    <span className="px-2 py-0.5 rounded-md bg-amber-400/20 border border-amber-400/40 text-amber-300 text-[10px] font-bold inline-flex items-center gap-1">
                      <Crown className="w-3 h-3" />
                      VIP
                    </span>
                  )}
                  {status === 'suspended' && (
                    <span className="px-2 py-0.5 rounded-md bg-red-500/20 border border-red-500/40 text-red-300 text-[10px] font-bold inline-flex items-center gap-1">
                      <Ban className="w-3 h-3" />
                      SUSPENDED
                    </span>
                  )}
                </div>
                <p className="text-xs text-[#9CA3AF] mt-1 truncate">
                  @{user.username || 'user'} · {user.email || 'No email'} ·{' '}
                  {isOnline ? (
                    <span className="text-emerald-400 font-semibold">Online now</span>
                  ) : (
                    <span>Last seen: {formatDate(user.lastActiveAt)}</span>
                  )}
                </p>
                <p className="text-[11px] font-mono text-[#6B7280] mt-0.5 select-all truncate">
                  UID: {user.uid}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 flex-wrap shrink-0">
              {role === 'developer' && onOpenSellerManagement && (
                <button
                  type="button"
                  onClick={() => onOpenSellerManagement(user)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-blue-500/15 border border-blue-500/35 text-blue-300 hover:bg-blue-500/25 text-xs font-bold transition-colors"
                >
                  <Store className="w-3.5 h-3.5" />
                  Seller Studio
                </button>
              )}
              <button
                type="button"
                disabled={busyVip}
                onClick={() => void handleGrantVipDays(30, '30 Days')}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-amber-400/15 border border-amber-400/35 text-amber-300 hover:bg-amber-400/25 text-xs font-bold transition-colors disabled:opacity-50"
              >
                <Crown className="w-3.5 h-3.5" />
                +30d VIP
              </button>
            </div>
          </div>

          {/* KPI Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 pt-4 border-t border-white/10">
            <div className="p-3.5 rounded-xl bg-[#1C2029] border border-white/5">
              <p className="text-[10px] uppercase font-bold text-[#9CA3AF]">VIP Status</p>
              <p className="text-sm font-bold text-white mt-1">
                {isVipActive
                  ? `Active · ${new Date(user.vipExpiresAt!).toLocaleDateString()}`
                  : 'Standard'}
              </p>
            </div>
            <div className="p-3.5 rounded-xl bg-[#1C2029] border border-white/5">
              <p className="text-[10px] uppercase font-bold text-[#9CA3AF]">Published Apps</p>
              <p className="text-sm font-bold text-emerald-400 font-mono-nums mt-1">
                {userApps.length} · {totalDownloads.toLocaleString()} dl
              </p>
            </div>
            <div className="p-3.5 rounded-xl bg-[#1C2029] border border-white/5">
              <p className="text-[10px] uppercase font-bold text-[#9CA3AF]">Orders / Spent</p>
              <p className="text-sm font-bold text-white font-mono-nums mt-1">
                {userOrders.length} · ${totalSpentUsd.toFixed(2)}
              </p>
            </div>
            <div className="p-3.5 rounded-xl bg-[#1C2029] border border-white/5">
              <p className="text-[10px] uppercase font-bold text-[#9CA3AF]">Account Checks</p>
              <p className="text-sm font-bold mt-1 flex items-center gap-2 flex-wrap">
                <span className={emailVerified ? 'text-emerald-400' : 'text-[#6B7280]'}>
                  Email {emailVerified ? '✓' : '—'}
                </span>
                <span className={phoneVerified ? 'text-emerald-400' : 'text-[#6B7280]'}>
                  Phone {phoneVerified ? '✓' : '—'}
                </span>
              </p>
            </div>
          </div>
        </section>

        {/* Feedback Banner */}
        {banner && (
          <div
            className={`p-3.5 rounded-xl border text-xs font-semibold flex items-center justify-between gap-3 ${
              banner.kind === 'success'
                ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                : banner.kind === 'warn'
                  ? 'bg-amber-500/15 border-amber-500/35 text-amber-200'
                  : 'bg-red-500/15 border-red-500/35 text-red-300'
            }`}
          >
            <div className="flex items-center gap-2">
              {banner.kind === 'success' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              ) : (
                <AlertTriangle className="w-4 h-4 shrink-0" />
              )}
              <span>{banner.text}</span>
            </div>
            <button
              type="button"
              onClick={() => setBanner(null)}
              className="text-current opacity-70 hover:opacity-100"
            >
              <XCircle className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Navigation Tabs */}
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          {tabs.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold border transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-emerald-500/20 border-emerald-500/45 text-emerald-300'
                    : 'bg-[#13161D] border-white/10 text-[#9CA3AF] hover:text-white hover:border-white/20'
                }`}
              >
                {tab.icon}
                <span>{tab.label}</span>
                {typeof tab.badge === 'number' && tab.badge > 0 && (
                  <span className="px-1.5 py-0.5 rounded-md bg-white/10 text-[10px] font-mono text-white">
                    {tab.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* TAB 1: OVERVIEW & EDIT */}
        {activeTab === 'overview' && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <form
              onSubmit={handleSaveProfile}
              className="lg:col-span-2 p-5 sm:p-6 rounded-2xl bg-[#13161D] border border-white/10 space-y-5"
            >
              <div className="flex items-center justify-between border-b border-white/10 pb-3">
                <h2 className="text-sm font-bold text-white flex items-center gap-2">
                  <Shield className="w-4 h-4 text-emerald-400" />
                  Edit Role, Profile & Permissions
                </h2>
                <button
                  type="submit"
                  disabled={savingProfile}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-[#0D0F13] text-xs font-bold transition-colors disabled:opacity-50"
                >
                  {savingProfile ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Save className="w-3.5 h-3.5" />
                  )}
                  Save Changes
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <label className="space-y-1.5 block">
                  <span className="text-[11px] font-semibold text-[#9CA3AF] uppercase">
                    Account Role
                  </span>
                  <select
                    value={role}
                    disabled={isSelf}
                    onChange={(e) => setRole(e.target.value as 'user' | 'developer' | 'admin')}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#0D0F13] border border-white/10 text-xs text-white focus:border-emerald-500 outline-none disabled:opacity-60"
                  >
                    <option value="user">Buyer / Regular User</option>
                    <option value="developer">Seller / Developer Studio</option>
                    <option value="admin">Administrator</option>
                  </select>
                  {isSelf && (
                    <span className="text-[10px] text-amber-300/80 block">
                      You cannot demote your own active admin account.
                    </span>
                  )}
                </label>

                <label className="space-y-1.5 block">
                  <span className="text-[11px] font-semibold text-[#9CA3AF] uppercase">
                    Account Status
                  </span>
                  <select
                    value={status}
                    disabled={isTargetRootAdmin}
                    onChange={(e) => setStatus(e.target.value as 'active' | 'suspended')}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#0D0F13] border border-white/10 text-xs text-white focus:border-emerald-500 outline-none disabled:opacity-60"
                  >
                    <option value="active">Active</option>
                    <option value="suspended">Suspended</option>
                  </select>
                </label>

                <label className="space-y-1.5 block">
                  <span className="text-[11px] font-semibold text-[#9CA3AF] uppercase">
                    Display Name
                  </span>
                  <input
                    type="text"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    maxLength={80}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#0D0F13] border border-white/10 text-xs text-white focus:border-emerald-500 outline-none"
                  />
                </label>

                <label className="space-y-1.5 block">
                  <span className="text-[11px] font-semibold text-[#9CA3AF] uppercase">
                    Username
                  </span>
                  <input
                    type="text"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    maxLength={40}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#0D0F13] border border-white/10 text-xs text-white font-mono focus:border-emerald-500 outline-none"
                  />
                </label>

                <label className="space-y-1.5 block">
                  <span className="text-[11px] font-semibold text-[#9CA3AF] uppercase">
                    Phone Number
                  </span>
                  <input
                    type="text"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+255 7XX XXX XXX"
                    maxLength={40}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#0D0F13] border border-white/10 text-xs text-white font-mono focus:border-emerald-500 outline-none"
                  />
                </label>

                <label className="space-y-1.5 block">
                  <span className="text-[11px] font-semibold text-[#9CA3AF] uppercase">
                    Country Code / Region
                  </span>
                  <input
                    type="text"
                    value={country}
                    onChange={(e) => setCountry(e.target.value)}
                    placeholder="TZ"
                    maxLength={64}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#0D0F13] border border-white/10 text-xs text-white focus:border-emerald-500 outline-none"
                  />
                </label>
              </div>

              <label className="space-y-1.5 block">
                <span className="text-[11px] font-semibold text-[#9CA3AF] uppercase">
                  Bio / Admin Notes Visible on Profile
                </span>
                <textarea
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                  maxLength={300}
                  rows={3}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#0D0F13] border border-white/10 text-xs text-white focus:border-emerald-500 outline-none resize-none"
                />
              </label>

              {/* Permission Switches */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                {[
                  {
                    label: 'Email Verified',
                    desc: 'Mark email address as verified',
                    value: emailVerified,
                    set: setEmailVerified,
                    icon: <ShieldCheck className="w-4 h-4 text-emerald-400" />,
                  },
                  {
                    label: 'Phone Verified',
                    desc: 'Mark phone number as verified',
                    value: phoneVerified,
                    set: setPhoneVerified,
                    icon: <Phone className="w-4 h-4 text-blue-400" />,
                  },
                  {
                    label: 'Block VIP Access',
                    desc: 'Prevent user from buying VIP plans',
                    value: vipBlocked,
                    set: setVipBlocked,
                    icon: <Ban className="w-4 h-4 text-red-400" />,
                  },
                  {
                    label: 'Seller Auto-Payout',
                    desc: 'Allow automatic payouts without manual hold',
                    value: autoPayoutEnabled,
                    set: setAutoPayoutEnabled,
                    icon: <Zap className="w-4 h-4 text-amber-400" />,
                  },
                ].map((toggle) => (
                  <button
                    key={toggle.label}
                    type="button"
                    onClick={() => toggle.set(!toggle.value)}
                    className={`p-3.5 rounded-xl border text-left flex items-center justify-between gap-3 transition-colors ${
                      toggle.value
                        ? 'bg-emerald-500/10 border-emerald-500/35'
                        : 'bg-[#0D0F13] border-white/10 hover:border-white/20'
                    }`}
                  >
                    <div className="flex items-start gap-2.5 min-w-0">
                      <div className="mt-0.5 shrink-0">{toggle.icon}</div>
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-white">{toggle.label}</p>
                        <p className="text-[10px] text-[#9CA3AF] truncate">{toggle.desc}</p>
                      </div>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase shrink-0 ${
                        toggle.value
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : 'bg-white/10 text-[#9CA3AF]'
                      }`}
                    >
                      {toggle.value ? 'ON' : 'OFF'}
                    </span>
                  </button>
                ))}
              </div>
            </form>

            {/* Side Column: VIP Control & Danger Zone */}
            <div className="space-y-6">
              <div className="p-5 rounded-2xl bg-[#13161D] border border-amber-400/25 space-y-4">
                <h3 className="text-sm font-bold text-amber-300 flex items-center gap-2">
                  <Crown className="w-4 h-4 text-amber-400" />
                  VIP Membership Control
                </h3>
                <p className="text-xs text-[#9CA3AF]">
                  {isVipActive ? (
                    <>
                      Active until{' '}
                      <span className="text-white font-semibold">
                        {new Date(user.vipExpiresAt!).toLocaleDateString()}
                      </span>
                    </>
                  ) : (
                    'User does not currently have active VIP access.'
                  )}
                </p>

                <div className="grid grid-cols-2 gap-2">
                  {[
                    { days: 7, label: '+7 Days' },
                    { days: 30, label: '+30 Days' },
                    { days: 90, label: '+90 Days' },
                    { days: 365, label: '+1 Year' },
                  ].map((opt) => (
                    <button
                      key={opt.days}
                      type="button"
                      disabled={busyVip}
                      onClick={() => void handleGrantVipDays(opt.days, opt.label)}
                      className="px-3 py-2 rounded-xl bg-amber-400/15 border border-amber-400/30 text-amber-200 hover:bg-amber-400/25 text-xs font-bold transition-colors disabled:opacity-50"
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                <div className="space-y-2 pt-2 border-t border-white/10">
                  <label className="text-[10px] font-bold uppercase text-[#9CA3AF] block">
                    Set Custom Expiry Date
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="date"
                      value={customVipDate}
                      onChange={(e) => setCustomVipDate(e.target.value)}
                      className="flex-1 px-3 py-2 rounded-xl bg-[#0D0F13] border border-white/10 text-xs text-white outline-none focus:border-amber-400"
                    />
                    <button
                      type="button"
                      disabled={busyVip || !customVipDate}
                      onClick={() => void handleSetCustomVipDate()}
                      className="px-3 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold text-white disabled:opacity-40"
                    >
                      Set
                    </button>
                  </div>
                </div>

                {isVipActive && (
                  <button
                    type="button"
                    disabled={busyVip}
                    onClick={() => void handleGrantVipDays(0, 'Revoked')}
                    className="w-full py-2 rounded-xl bg-red-500/15 border border-red-500/30 text-red-300 hover:bg-red-500/25 text-xs font-bold transition-colors disabled:opacity-50"
                  >
                    Revoke VIP Immediately
                  </button>
                )}
              </div>

              {!isTargetRootAdmin && (
                <div className="p-5 rounded-2xl bg-[#13161D] border border-red-500/25 space-y-3">
                  <h3 className="text-sm font-bold text-red-300 flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 text-red-400" />
                    Moderation & Danger Zone
                  </h3>
                  <button
                    type="button"
                    disabled={busyDanger}
                    onClick={() => void handleQuickSuspendToggle()}
                    className={`w-full py-2.5 rounded-xl border text-xs font-bold transition-colors disabled:opacity-50 flex items-center justify-center gap-2 ${
                      status === 'suspended'
                        ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300 hover:bg-emerald-500/25'
                        : 'bg-amber-500/15 border-amber-500/35 text-amber-300 hover:bg-amber-500/25'
                    }`}
                  >
                    <Ban className="w-3.5 h-3.5" />
                    {status === 'suspended' ? 'Reactivate Account' : 'Suspend Account'}
                  </button>

                  {!confirmDelete ? (
                    <button
                      type="button"
                      disabled={busyDanger}
                      onClick={() => setConfirmDelete(true)}
                      className="w-full py-2.5 rounded-xl bg-red-500/15 border border-red-500/35 text-red-300 hover:bg-red-500/25 text-xs font-bold transition-colors flex items-center justify-center gap-2"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Delete User Permanently
                    </button>
                  ) : (
                    <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/40 space-y-2.5">
                      <p className="text-[11px] text-red-200 leading-relaxed">
                        Confirm permanent deletion of <strong>{user.displayName}</strong>? This
                        removes their user document from Firestore.
                      </p>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => setConfirmDelete(false)}
                          className="flex-1 py-2 rounded-lg bg-white/10 text-xs font-semibold text-white"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          disabled={busyDanger}
                          onClick={() => void handleConfirmDelete()}
                          className="flex-1 py-2 rounded-lg bg-red-600 hover:bg-red-500 text-xs font-bold text-white disabled:opacity-50"
                        >
                          {busyDanger ? 'Deleting…' : 'Confirm Delete'}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 2: DIRECT CHAT (REAL FIRESTORE NOTIFICATIONS) */}
        {activeTab === 'chat' && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-2 p-5 sm:p-6 rounded-2xl bg-[#13161D] border border-white/10 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-bold text-white flex items-center gap-2">
                    <MessageCircle className="w-4 h-4 text-emerald-400" />
                    Real-Time Message History
                  </h2>
                  <p className="text-[11px] text-[#9CA3AF]">
                    Delivered directly into the user&apos;s Notification Center & header pop-up
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void loadUserHistory(user.uid)}
                  className="p-2 rounded-xl bg-white/5 border border-white/10 text-[#9CA3AF] hover:text-white"
                  title="Refresh history"
                >
                  <RefreshCw className={`w-4 h-4 ${loadingChat ? 'animate-spin' : ''}`} />
                </button>
              </div>

              <div className="max-h-[420px] overflow-y-auto space-y-2.5 pr-1">
                {loadingChat ? (
                  <div className="py-12 flex items-center justify-center text-xs text-[#9CA3AF] gap-2">
                    <Loader2 className="w-4 h-4 animate-spin text-emerald-400" />
                    Loading message history…
                  </div>
                ) : chatHistory.length === 0 ? (
                  <div className="py-12 text-center text-xs text-[#9CA3AF] border border-dashed border-white/10 rounded-xl">
                    No messages or notifications sent to this user yet.
                  </div>
                ) : (
                  chatHistory.map((item) => (
                    <div
                      key={item.id}
                      className="p-3.5 rounded-xl bg-[#1C2029] border border-white/10 space-y-1.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-xs font-bold text-white">{item.title}</span>
                            <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 text-[9px] font-mono uppercase">
                              {item.type}
                            </span>
                            <span
                              className={`text-[9px] font-semibold ${
                                item.read ? 'text-emerald-400' : 'text-amber-300'
                              }`}
                            >
                              {item.read ? 'Read' : 'Unread'}
                            </span>
                          </div>
                          <p className="text-[10px] text-[#6B7280] mt-0.5">
                            {formatDate(item.createdAt)}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleDeleteChatNotif(item.id)}
                          className="p-1.5 rounded-lg text-[#9CA3AF] hover:text-red-400 hover:bg-red-500/10 transition-colors shrink-0"
                          title="Delete notification"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <p className="text-xs text-[#D1D5DB] leading-relaxed whitespace-pre-wrap">
                        {item.message}
                      </p>
                    </div>
                  ))
                )}
              </div>
            </div>

            <form
              onSubmit={handleSendChat}
              className="p-5 rounded-2xl bg-[#13161D] border border-white/10 space-y-4 h-fit"
            >
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <Send className="w-4 h-4 text-emerald-400" />
                Send Direct Message
              </h3>

              <div className="flex flex-wrap gap-1.5">
                {CHAT_PRESETS.map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => {
                      setChatTitle(preset.title);
                      setChatBody(preset.body);
                      setChatType(preset.type);
                    }}
                    className="px-2.5 py-1 rounded-lg bg-white/5 border border-white/10 text-[10px] font-semibold text-[#D1D5DB] hover:border-emerald-500/40 hover:text-emerald-300 transition-colors"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>

              <label className="space-y-1 block">
                <span className="text-[10px] font-bold uppercase text-[#9CA3AF]">Category</span>
                <select
                  value={chatType}
                  onChange={(e) => setChatType(e.target.value as NotificationKind)}
                  className="w-full px-3 py-2 rounded-xl bg-[#0D0F13] border border-white/10 text-xs text-white outline-none focus:border-emerald-500"
                >
                  <option value="account">Account Message</option>
                  <option value="announcement">Announcement</option>
                  <option value="payout_update">Payout Update</option>
                  <option value="vip_welcome">VIP Message</option>
                </select>
              </label>

              <label className="space-y-1 block">
                <span className="text-[10px] font-bold uppercase text-[#9CA3AF]">Title</span>
                <input
                  type="text"
                  value={chatTitle}
                  onChange={(e) => setChatTitle(e.target.value)}
                  maxLength={100}
                  className="w-full px-3 py-2 rounded-xl bg-[#0D0F13] border border-white/10 text-xs text-white outline-none focus:border-emerald-500"
                />
              </label>

              <label className="space-y-1 block">
                <span className="text-[10px] font-bold uppercase text-[#9CA3AF]">Message</span>
                <textarea
                  value={chatBody}
                  onChange={(e) => setChatBody(e.target.value)}
                  rows={4}
                  maxLength={500}
                  placeholder="Write your message to this user…"
                  className="w-full px-3 py-2 rounded-xl bg-[#0D0F13] border border-white/10 text-xs text-white outline-none focus:border-emerald-500 resize-none"
                />
                <span className="text-[10px] text-[#6B7280] block text-right">
                  {chatBody.length}/500
                </span>
              </label>

              {user.email && (
                <label className="flex items-center gap-2 text-xs text-[#D1D5DB] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={chatAlsoEmail}
                    onChange={(e) => setChatAlsoEmail(e.target.checked)}
                    className="accent-emerald-500"
                  />
                  <span>Also send copy to {user.email}</span>
                </label>
              )}

              <button
                type="submit"
                disabled={sendingChat || !chatBody.trim()}
                className="w-full py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-[#0D0F13] text-xs font-bold transition-colors disabled:opacity-50 flex items-center justify-center gap-2"
              >
                {sendingChat ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Send className="w-4 h-4" />
                )}
                Deliver Message
              </button>
            </form>
          </div>
        )}

        {/* TAB 3: EMAIL & OFFICIAL WARNING */}
        {activeTab === 'email' && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <form
              onSubmit={handleSendWarningEmail}
              className="lg:col-span-2 p-5 sm:p-6 rounded-2xl bg-[#13161D] border border-white/10 space-y-5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3">
                <div>
                  <h2 className="text-sm font-bold text-white flex items-center gap-2">
                    <Mail className="w-4 h-4 text-amber-400" />
                    Send Official Email / Warning
                  </h2>
                  <p className="text-[11px] text-[#9CA3AF]">
                    Recipient: <span className="text-white font-mono">{user.email || 'No email'}</span>
                  </p>
                </div>
                <span
                  className={`px-2.5 py-1 rounded-lg text-[10px] font-bold uppercase border ${
                    emailStatus.emailProviderConfigured
                      ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                      : 'bg-amber-500/15 border-amber-500/35 text-amber-300'
                  }`}
                >
                  {emailStatus.emailProviderConfigured
                    ? `Email LIVE (${emailStatus.provider})`
                    : 'In-App Ready · Email Key Not Set'}
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                {(
                  [
                    { id: 'warning', label: 'Warning' },
                    { id: 'message', label: 'Message' },
                    { id: 'suspension', label: 'Suspension' },
                    { id: 'vip', label: 'VIP Notice' },
                    { id: 'info', label: 'Info' },
                  ] as Array<{ id: AdminEmailKind; label: string }>
                ).map((k) => (
                  <button
                    key={k.id}
                    type="button"
                    onClick={() => setEmailKind(k.id)}
                    className={`py-2 px-2 rounded-xl text-[11px] font-bold border transition-colors ${
                      emailKind === k.id
                        ? k.id === 'warning' || k.id === 'suspension'
                          ? 'bg-amber-500/20 border-amber-500/45 text-amber-200'
                          : 'bg-emerald-500/20 border-emerald-500/45 text-emerald-300'
                        : 'bg-[#0D0F13] border-white/10 text-[#9CA3AF] hover:text-white'
                    }`}
                  >
                    {k.label}
                  </button>
                ))}
              </div>

              <label className="space-y-1.5 block">
                <span className="text-[11px] font-semibold text-[#9CA3AF] uppercase">Subject</span>
                <input
                  type="text"
                  value={emailSubject}
                  onChange={(e) => setEmailSubject(e.target.value)}
                  maxLength={140}
                  placeholder="e.g. Official Warning: Policy Violation"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#0D0F13] border border-white/10 text-xs text-white focus:border-amber-400 outline-none"
                />
              </label>

              <label className="space-y-1.5 block">
                <span className="text-[11px] font-semibold text-[#9CA3AF] uppercase">
                  Email / Warning Message
                </span>
                <textarea
                  value={emailBody}
                  onChange={(e) => setEmailBody(e.target.value)}
                  rows={6}
                  maxLength={3000}
                  placeholder="Write the official warning or notice for this user…"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#0D0F13] border border-white/10 text-xs text-white focus:border-amber-400 outline-none resize-y"
                />
              </label>

              <label className="flex items-center gap-2 text-xs text-[#D1D5DB] cursor-pointer">
                <input
                  type="checkbox"
                  checked={emailAlsoInApp}
                  onChange={(e) => setEmailAlsoInApp(e.target.checked)}
                  className="accent-amber-500"
                />
                <span>Also deliver as in-app notification & warning alert</span>
              </label>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button
                  type="submit"
                  disabled={sendingEmail || !emailSubject.trim() || !emailBody.trim()}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-[#0D0F13] text-xs font-bold transition-colors disabled:opacity-50"
                >
                  {sendingEmail ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Send className="w-4 h-4" />
                  )}
                  Send Warning / Email
                </button>
                {mailtoHref && (
                  <a
                    href={mailtoHref}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-white/5 border border-white/10 text-xs font-semibold text-[#D1D5DB] hover:bg-white/10 transition-colors"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    Open in Mail App
                  </a>
                )}
              </div>
            </form>

            {/* Quick Warning Templates */}
            <div className="p-5 rounded-2xl bg-[#13161D] border border-white/10 space-y-3 h-fit">
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-amber-400" />
                One-Click Templates
              </h3>
              <p className="text-[11px] text-[#9CA3AF]">
                Load a professional warning or update template and customize before sending.
              </p>
              <div className="space-y-2">
                {EMAIL_TEMPLATES.map((tpl) => (
                  <button
                    key={tpl.label}
                    type="button"
                    onClick={() => {
                      setEmailKind(tpl.kind);
                      setEmailSubject(tpl.subject);
                      setEmailBody(tpl.body);
                    }}
                    className="w-full p-3 rounded-xl bg-[#1C2029] border border-white/5 hover:border-amber-400/40 text-left transition-colors space-y-0.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-white">{tpl.label}</span>
                      <span className="text-[9px] uppercase font-mono text-amber-300">
                        {tpl.kind}
                      </span>
                    </div>
                    <p className="text-[10px] text-[#9CA3AF] truncate">{tpl.subject}</p>
                  </button>
                ))}
              </div>
              {!emailStatus.emailProviderConfigured && (
                <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/25 text-[11px] text-amber-200 leading-relaxed">
                  To deliver emails directly from the server, add{' '}
                  <code className="font-mono text-white">RESEND_API_KEY</code> or{' '}
                  <code className="font-mono text-white">SENDGRID_API_KEY</code> in{' '}
                  <strong>Settings → Secrets</strong>. In-app warnings work immediately right now.
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 4: APPS, ORDERS, REPORTS & AUDIT LOGS */}
        {activeTab === 'activity' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Published Apps */}
            <div className="p-5 rounded-2xl bg-[#13161D] border border-white/10 space-y-3">
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <Store className="w-4 h-4 text-blue-400" />
                Published Apps ({userApps.length})
              </h3>
              {userApps.length === 0 ? (
                <p className="text-xs text-[#9CA3AF] py-6 text-center border border-dashed border-white/10 rounded-xl">
                  No apps published by this user.
                </p>
              ) : (
                <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                  {userApps.map((app) => (
                    <div
                      key={app.id}
                      className="p-3 rounded-xl bg-[#1C2029] border border-white/5 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-white truncate">{app.title}</p>
                        <p className="text-[10px] text-[#9CA3AF]">
                          {app.category} · {(app.downloadCount || 0).toLocaleString()} downloads
                        </p>
                      </div>
                      <span className="px-2 py-0.5 rounded bg-white/10 text-[10px] font-bold uppercase text-emerald-300 shrink-0">
                        {app.status}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Orders / Purchases */}
            <div className="p-5 rounded-2xl bg-[#13161D] border border-white/10 space-y-3">
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <ShoppingBag className="w-4 h-4 text-emerald-400" />
                Purchases & Orders ({userOrders.length})
              </h3>
              {userOrders.length === 0 ? (
                <p className="text-xs text-[#9CA3AF] py-6 text-center border border-dashed border-white/10 rounded-xl">
                  No recorded orders for this user yet.
                </p>
              ) : (
                <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                  {userOrders.map((ord) => (
                    <div
                      key={ord.id}
                      className="p-3 rounded-xl bg-[#1C2029] border border-white/5 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-white truncate">{ord.appTitle}</p>
                        <p className="text-[10px] text-[#9CA3AF] font-mono">
                          {ord.id} · {formatDate(ord.createdAt)}
                        </p>
                      </div>
                      <span className="text-xs font-bold text-emerald-400 font-mono-nums shrink-0">
                        ${(ord.finalPaidUsd || 0).toFixed(2)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Reports */}
            <div className="p-5 rounded-2xl bg-[#13161D] border border-white/10 space-y-3">
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <Flag className="w-4 h-4 text-red-400" />
                Related Safety Reports ({userReports.length})
              </h3>
              {userReports.length === 0 ? (
                <p className="text-xs text-[#9CA3AF] py-6 text-center border border-dashed border-white/10 rounded-xl">
                  Clean record — no reports linked to this user.
                </p>
              ) : (
                <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                  {userReports.map((rep) => (
                    <div
                      key={rep.id}
                      className="p-3 rounded-xl bg-[#1C2029] border border-white/5 space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-white capitalize">
                          {rep.reason} · {rep.appTitle || rep.targetType}
                        </span>
                        <span className="px-2 py-0.5 rounded bg-red-500/15 text-red-300 text-[10px] font-bold uppercase">
                          {rep.status}
                        </span>
                      </div>
                      <p className="text-[11px] text-[#9CA3AF]">{rep.details}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Audit Logs */}
            <div className="p-5 rounded-2xl bg-[#13161D] border border-white/10 space-y-3">
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <FileText className="w-4 h-4 text-amber-400" />
                Admin Audit Trail ({auditLogs.length})
              </h3>
              {loadingLogs ? (
                <div className="py-6 flex items-center justify-center text-xs text-[#9CA3AF] gap-2">
                  <Loader2 className="w-4 h-4 animate-spin text-amber-400" />
                  Loading logs…
                </div>
              ) : auditLogs.length === 0 ? (
                <p className="text-xs text-[#9CA3AF] py-6 text-center border border-dashed border-white/10 rounded-xl">
                  No admin actions recorded for this user yet.
                </p>
              ) : (
                <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                  {auditLogs.map((log) => (
                    <div
                      key={log.id}
                      className="p-3 rounded-xl bg-[#1C2029] border border-white/5 space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-bold font-mono text-amber-300">
                          {log.action}
                        </span>
                        <span className="text-[10px] text-[#6B7280] flex items-center gap-1">
                          <Clock className="w-3 h-3" />
                          {formatDate(log.createdAt)}
                        </span>
                      </div>
                      <p className="text-[11px] text-[#D1D5DB]">{log.details}</p>
                      <p className="text-[10px] text-[#6B7280]">By: {log.actorLabel}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
