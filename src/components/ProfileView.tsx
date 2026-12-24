import { useEffect, useState } from 'react';
import { sendEmailVerification, sendPasswordResetEmail, signOut } from 'firebase/auth';
import {
  BellRing,
  Camera,
  Code2,
  Copy,
  Crown,
  Download,
  ExternalLink,
  LogOut,
  Check,
  Loader2,
  MessageCircle,
  Receipt,
  RotateCcw,
  Store,
  X,
} from 'lucide-react';
import { auth } from '../lib/firebase';
import { submitRefundRequest, updateUserProfile } from '../lib/marketplaceService';
import {
  getNotificationPermission,
  requestNotificationPermission,
  showBrowserNotification,
  type BrowserNotifPermission,
} from '../lib/notifications';
import { isSellerSubscriptionActive } from '../lib/sellerService';
import { fetchUserVipState } from '../lib/vipService';
import type {
  ActiveView,
  RefundRequest,
  SellerSubscription,
  UserPrivate,
  VipEligibilitySettings,
  VipMembership,
  VipMembershipPayment,
  VipOrder,
} from '../types/marketplace';
import { evaluateMembershipState, isAdminAccount, TIER_LABEL } from '../lib/vipEngine';
import { isSafeUrl } from '../lib/format';
import { usePreferences } from '../contexts/PreferencesContext';
import { PreferencesCard } from './PreferencesCard';
import { ImagePickerSheet } from './ImagePickerSheet';
import type { ProfileSettingsSection } from './SidePanel';

interface ProfileViewProps {
  user: UserPrivate;
  sellerSubscription?: SellerSubscription | null;
  vipMembership?: VipMembership | null;
  vipSettings?: VipEligibilitySettings | null;
  refundRequests?: RefundRequest[];
  focusSection?: ProfileSettingsSection | null;
  onProfileSaved: (updated: UserPrivate) => void;
  onRefundSubmitted?: (req: RefundRequest) => void;
  onNavigate: (view: ActiveView) => void;
  onOpenSellerSub: () => void;
  onNotificationPermissionChange?: (perm: BrowserNotifPermission) => void;
}

export function ProfileView({
  user,
  sellerSubscription,
  vipMembership,
  vipSettings,
  refundRequests = [],
  focusSection,
  onProfileSaved,
  onRefundSubmitted,
  onNavigate,
  onOpenSellerSub,
  onNotificationPermissionChange,
}: ProfileViewProps) {
  const { t } = usePreferences();
  const vipState = evaluateMembershipState(vipMembership, vipSettings);
  const hasActiveSellerSub = isSellerSubscriptionActive(sellerSubscription) || isAdminAccount(user);

  useEffect(() => {
    if (!focusSection) return;
    const el = document.getElementById(`settings-${focusSection}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [focusSection]);
  const [displayName, setDisplayName] = useState(user.displayName ?? '');
  const [username, setUsername] = useState(user.username ?? '');
  const [bio, setBio] = useState(user.bio || '');
  const [photoURL, setPhotoURL] = useState(user.photoURL || '');
  const [notifReleases, setNotifReleases] = useState(Boolean(user.notifReleases));
  const [notifUpdates, setNotifUpdates] = useState(Boolean(user.notifUpdates));
  const [notifAnnouncements, setNotifAnnouncements] = useState(Boolean(user.notifAnnouncements));

  const [saving, setSaving] = useState(false);
  const [showAvatarPicker, setShowAvatarPicker] = useState(false);
  const [notice, setNotice] = useState('');
  const [receiptOrders, setReceiptOrders] = useState<VipOrder[]>([]);
  const [receiptPayments, setReceiptPayments] = useState<VipMembershipPayment[]>([]);
  const [receiptsLoading, setReceiptsLoading] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [pushPermission, setPushPermission] = useState<BrowserNotifPermission>(() =>
    getNotificationPermission()
  );
  const [localRefunds, setLocalRefunds] = useState<RefundRequest[]>([]);
  const [refundOrderTarget, setRefundOrderTarget] = useState<VipOrder | null>(null);
  const [refundDetails, setRefundDetails] = useState('');
  const [refundBusy, setRefundBusy] = useState(false);
  const [refundError, setRefundError] = useState('');

  useEffect(() => {
    let active = true;
    setReceiptsLoading(true);
    fetchUserVipState(user.uid)
      .then((res) => {
        if (!active) return;
        setReceiptOrders(res.orders || []);
        setReceiptPayments((res.payments || []).filter((p) => p.status === 'succeeded'));
      })
      .catch(() => {
        if (!active) return;
        setReceiptOrders([]);
        setReceiptPayments([]);
      })
      .finally(() => {
        if (active) setReceiptsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [user.uid]);

  const allRefunds = [...localRefunds, ...refundRequests];

  const receipts = [
    ...receiptPayments.map((p) => {
      const ts = p.createdAt as { toMillis?: () => number } | Date | undefined;
      const ms =
        ts && typeof ts === 'object' && 'toMillis' in ts && typeof ts.toMillis === 'function'
          ? ts.toMillis()
          : ts instanceof Date
            ? ts.getTime()
            : 0;
      return {
        id: `pay-${p.id}`,
        title: p.planName || 'VIP Membership',
        ref: p.transactionRef || p.id,
        method: p.provider || 'Card / Mobile Money',
        dateMs: ms,
        kind: 'Subscription',
        orderObj: null as VipOrder | null,
      };
    }),
    ...receiptOrders.map((o) => {
      const ts = o.createdAt as { toMillis?: () => number } | Date | undefined;
      const ms =
        ts && typeof ts === 'object' && 'toMillis' in ts && typeof ts.toMillis === 'function'
          ? ts.toMillis()
          : ts instanceof Date
            ? ts.getTime()
            : 0;
      return {
        id: `ord-${o.id}`,
        title: o.appTitle || 'App Purchase',
        ref: o.id,
        method: o.orderType === 'bundle' ? 'Bundle Purchase' : 'Product Purchase',
        dateMs: ms,
        kind: o.orderType === 'bundle' ? 'Bundle' : 'Order',
        orderObj: o,
      };
    }),
  ].sort((a, b) => b.dateMs - a.dateMs);

  const handleEnablePushNotifications = async () => {
    const perm = await requestNotificationPermission();
    setPushPermission(perm);
    onNotificationPermissionChange?.(perm);
    if (perm === 'granted') {
      await showBrowserNotification({
        title: 'Vortex Alerts Enabled',
        body: 'You will now receive instant alerts for new releases, updates, approvals, and VIP drops.',
        tag: 'vortex-notif-enabled',
        url: '/notifications',
      });
    }
    setNotice(
      perm === 'granted'
        ? 'Browser push alerts enabled for new events, approvals, and updates.'
        : 'Browser notification permission was not granted.'
    );
  };

  const handleSubmitOrderRefund = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!refundOrderTarget || refundBusy) return;
    if (refundDetails.trim().length < 10) {
      setRefundError('Please explain the issue (at least 10 characters).');
      return;
    }
    setRefundBusy(true);
    setRefundError('');
    try {
      const created = await submitRefundRequest({
        order: refundOrderTarget,
        user,
        reason: 'broken',
        details: refundDetails,
      });
      setLocalRefunds((prev) => [created, ...prev]);
      onRefundSubmitted?.(created);
      setRefundOrderTarget(null);
      setRefundDetails('');
      setNotice('24h escrow refund request sent to administrators.');
    } catch (err) {
      setRefundError(err instanceof Error ? err.message : 'Unable to submit refund request.');
    } finally {
      setRefundBusy(false);
    }
  };

  const handleCopyReceiptRef = async (id: string, ref: string) => {
    try {
      await navigator.clipboard.writeText(ref);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId(null), 1800);
    } catch {
      setCopiedId(null);
    }
  };

  const handleDownloadReceipt = (item: { title: string; ref: string; method: string; dateMs: number; kind: string }) => {
    const lines = [
      'VORTEX PREMIUM MARKET — PAYMENT RECEIPT',
      '=======================================',
      `Type: ${item.kind}`,
      `Item: ${item.title}`,
      `Reference: ${item.ref}`,
      `Method: ${item.method}`,
      `Account: ${user.displayName} (${user.email})`,
      item.dateMs > 0 ? `Date: ${new Date(item.dateMs).toISOString().replace('T', ' ').slice(0, 19)} UTC` : '',
      `Support: +255727740299 (WhatsApp)`,
      '=======================================',
    ].filter(Boolean);
    const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const safeRef = item.ref.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32) || 'receipt';
    a.download = `vortex-${safeRef}.txt`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setNotice('');
    try {
      await updateUserProfile(user.uid, {
        displayName,
        username,
        bio,
        photoURL,
        notifReleases,
        notifUpdates,
        notifAnnouncements,
      });
      onProfileSaved({
        ...user,
        displayName: displayName.trim(),
        username: username.trim(),
        bio: bio.trim(),
        photoURL: photoURL.trim(),
        notifReleases,
        notifUpdates,
        notifAnnouncements,
      });
      setNotice('Account settings saved.');
    } catch {
      setNotice('Could not save profile changes.');
    } finally {
      setSaving(false);
    }
  };

  const handleVerifyEmail = async () => {
    if (!auth.currentUser) return;
    try {
      await sendEmailVerification(auth.currentUser);
      setNotice('Verification email sent.');
    } catch {
      setNotice('Could not send verification email.');
    }
  };

  const handlePasswordReset = async () => {
    if (!user.email) return;
    const hasPasswordProvider = auth.currentUser?.providerData?.some(
      (provider) => provider.providerId === 'password'
    );
    if (!hasPasswordProvider) {
      setNotice('This account uses Google Sign-In and does not have a separate password.');
      return;
    }
    try {
      await sendPasswordResetEmail(auth, user.email);
      setNotice('Password reset instructions sent to your email.');
    } catch {
      setNotice('Password reset is available for email/password accounts.');
    }
  };

  return (
    <div className="max-w-4xl space-y-10 pb-16">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-white/[0.08] pb-6">
        <div>
          <h1 className="font-display text-4xl sm:text-5xl font-semibold text-[#F3F4F6]">
            {t('settings.title')}
          </h1>
          <p className="text-sm text-[#9CA3AF] mt-2 flex flex-wrap items-center gap-2">
            <span>
              {user.email} · {hasActiveSellerSub ? 'Seller Account' : 'Member Account'}
            </span>
            {vipState.isActiveVip && vipState.tier && (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-[#D4AF37]/15 border border-[#D4AF37]/40 text-xs font-semibold text-[#F4E2A1]">
                <Crown className="w-3 h-3 text-[#D4AF37]" />
                {TIER_LABEL[vipState.tier]}
              </span>
            )}
          </p>
        </div>
        <button
          type="button"
          onClick={() => signOut(auth)}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-[#9CA3AF] hover:text-red-400 border border-white/10 rounded-lg transition-colors self-start"
        >
          <LogOut className="w-3.5 h-3.5" />
          {t('nav.signOut')}
        </button>
      </div>

      {/* Role Workspaces */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <button
          type="button"
          onClick={() => onNavigate('vip')}
          className="text-left p-5 rounded-2xl bg-[#121212] border border-[#D4AF37]/30 hover:border-[#D4AF37]/60 transition-colors"
        >
          <div className="flex items-center gap-2.5 text-[#F4E2A1] text-sm font-semibold">
            <Crown className="w-4 h-4 text-[#D4AF37]" />
            {t('settings.vipTitle')}
          </div>
          <p className="text-xs text-[#AAA18E] mt-1.5">
            {vipState.isActiveVip && vipState.tier
              ? `${TIER_LABEL[vipState.tier]} active (${vipState.daysRemaining}d left). Manage renewals & privileges.`
              : vipState.effectiveStatus === 'expired'
                ? 'Membership expired. Renew to restore discounts, bundles, and Early Access.'
                : 'Unlock VIP-only apps, member discounts, bundles, and reduced VTX offers.'}
          </p>
        </button>

        {hasActiveSellerSub ? (
          <button
            type="button"
            onClick={() => onNavigate('developer')}
            className="text-left p-5 rounded-2xl bg-[#171A22] border border-white/[0.08] hover:border-[#10B981]/40 transition-colors"
          >
            <div className="flex items-center gap-2.5 text-[#10B981] text-sm font-semibold">
              <Code2 className="w-4 h-4" />
              {t('settings.devPortalTitle')}
            </div>
            <p className="text-xs text-[#9CA3AF] mt-1.5">
              Register your studio, upload APK builds, publish updates, and monitor download statistics.
            </p>
          </button>
        ) : (
          <button
            type="button"
            onClick={() => onNavigate('seller')}
            className="text-left p-5 rounded-2xl bg-[#171A22] border border-[#10B981]/30 hover:border-[#10B981]/60 transition-colors"
          >
            <div className="flex items-center gap-2.5 text-[#10B981] text-sm font-semibold">
              <Store className="w-4 h-4" />
              {t('settings.becomeSellerTitle')}
            </div>
            <p className="text-xs text-[#9CA3AF] mt-1.5">
              Compare Monthly, Quarterly & Annual Seller Plans to unlock the Developer Portal and publish apps.
            </p>
          </button>
        )}
      </div>

      {/* Display Currency & Language Preferences */}
      <PreferencesCard />

      {/* Payment Receipts History */}
      <section className="bg-[#171A22] border border-white/[0.08] rounded-2xl p-6 sm:p-8 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Receipt className="w-4 h-4 text-[#10B981]" />
            <div>
              <h2 className="text-sm font-semibold text-[#F3F4F6]">Payment Receipts</h2>
              <p className="text-[11px] text-[#9CA3AF]">
                Verified subscriptions and purchases saved to your account
              </p>
            </div>
          </div>
          <span className="text-xs font-mono-nums text-[#9CA3AF]">
            {receipts.length} {receipts.length === 1 ? 'receipt' : 'receipts'}
          </span>
        </div>

        {receiptsLoading ? (
          <div className="py-6 flex items-center justify-center gap-2 text-xs text-[#9CA3AF]">
            <Loader2 className="w-4 h-4 animate-spin text-[#10B981]" />
            <span>Loading receipts…</span>
          </div>
        ) : receipts.length === 0 ? (
          <div className="rounded-xl bg-[#101319] border border-white/[0.06] p-5 text-xs text-[#9CA3AF]">
            No verified payment receipts yet. Completed VIP, seller, or app purchases will appear here automatically.
          </div>
        ) : (
          <ul className="space-y-2.5">
            {receipts.slice(0, 10).map((item) => (
              <li
                key={item.id}
                className="rounded-xl bg-[#101319] border border-white/[0.06] p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold text-[#F3F4F6] truncate">{item.title}</span>
                    <span className="text-[10px] font-medium text-[#34D399] shrink-0">{item.kind}</span>
                  </div>
                  <p className="text-[11px] text-[#9CA3AF] truncate">
                    <span className="font-mono-nums">{item.ref}</span>
                    {item.dateMs > 0 ? ` · ${new Date(item.dateMs).toLocaleDateString()}` : ''}
                    {` · ${item.method}`}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleCopyReceiptRef(item.id, item.ref)}
                    className="h-8 px-2.5 rounded-lg bg-[#1A1F29] hover:bg-[#232936] border border-white/10 text-[11px] text-[#E5E7EB] inline-flex items-center gap-1 transition-colors"
                  >
                    {copiedId === item.id ? (
                      <Check className="w-3 h-3 text-[#4ADE80]" />
                    ) : (
                      <Copy className="w-3 h-3" />
                    )}
                    <span>{copiedId === item.id ? 'Copied' : 'Copy'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDownloadReceipt(item)}
                    className="h-8 px-2.5 rounded-lg bg-[#1A1F29] hover:bg-[#232936] border border-white/10 text-[11px] text-[#E5E7EB] inline-flex items-center gap-1 transition-colors"
                  >
                    <Download className="w-3 h-3" />
                    <span>Save</span>
                  </button>
                  <a
                    href={`https://wa.me/255727740299?text=${encodeURIComponent(`Vortex Receipt\nItem: ${item.title}\nRef: ${item.ref}\nAccount: ${user.email}`)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="h-8 px-2.5 rounded-lg bg-[#10B981]/15 hover:bg-[#10B981]/25 border border-[#10B981]/30 text-[11px] font-medium text-[#34D399] inline-flex items-center gap-1 transition-colors"
                  >
                    <MessageCircle className="w-3 h-3" />
                    <span>WhatsApp</span>
                  </a>
                  {item.orderObj && Number(item.orderObj.finalPaidUsd || 0) > 0 && (() => {
                    const order = item.orderObj!;
                    const existingRef = allRefunds.find((r) => r.orderId === order.id);
                    const withinWindow =
                      item.dateMs > 0 && Date.now() - item.dateMs <= 86_400_000;
                    if (order.status === 'refunded' || existingRef?.status === 'approved') {
                      return (
                        <span className="h-8 px-2.5 rounded-lg bg-emerald-500/10 border border-emerald-500/25 text-[11px] font-medium text-emerald-300 inline-flex items-center">
                          Refunded
                        </span>
                      );
                    }
                    if (existingRef) {
                      return (
                        <span className="h-8 px-2.5 rounded-lg bg-amber-500/10 border border-amber-500/25 text-[11px] font-medium text-amber-300 inline-flex items-center capitalize">
                          Refund: {existingRef.status}
                        </span>
                      );
                    }
                    if (!withinWindow) return null;
                    return (
                      <button
                        type="button"
                        onClick={() => {
                          setRefundOrderTarget(order);
                          setRefundDetails('');
                          setRefundError('');
                        }}
                        className="h-8 px-2.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 text-[11px] font-medium text-amber-300 inline-flex items-center gap-1 transition-colors"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>24h Refund</span>
                      </button>
                    );
                  })()}
                </div>
              </li>
            ))}
          </ul>
        )}

        {refundOrderTarget && (
          <form
            onSubmit={handleSubmitOrderRefund}
            className="rounded-xl bg-[#101319] border border-amber-500/30 p-4 space-y-3"
          >
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold text-amber-300">
                Request 24h Escrow Refund — {refundOrderTarget.appTitle}
              </p>
              <button
                type="button"
                onClick={() => setRefundOrderTarget(null)}
                className="text-[#9CA3AF] hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <textarea
              required
              minLength={10}
              maxLength={1000}
              rows={2}
              value={refundDetails}
              onChange={(e) => setRefundDetails(e.target.value)}
              placeholder="Explain why the paid APK failed or requires a refund…"
              className="w-full px-3 py-2 bg-[#171A22] border border-white/10 rounded-lg text-xs text-white outline-none"
            />
            {refundError && <p className="text-[11px] text-red-400">{refundError}</p>}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRefundOrderTarget(null)}
                className="px-3 py-1.5 text-xs text-[#9CA3AF] hover:text-white"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={refundBusy}
                className="px-4 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-[#141004] text-xs font-bold disabled:opacity-60"
              >
                {refundBusy ? 'Submitting…' : 'Submit Refund Request'}
              </button>
            </div>
          </form>
        )}
      </section>

      {/* Quick WhatsApp Support Card */}
      <section className="rounded-2xl bg-[linear-gradient(140deg,#151C19_0%,#12161B_100%)] border border-[#10B981]/25 p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-[#10B981]/15 border border-[#10B981]/30 flex items-center justify-center shrink-0">
            <MessageCircle className="w-5 h-5 text-[#34D399]" />
          </div>
          <div className="min-w-0 space-y-0.5">
            <h2 className="text-sm font-semibold text-[#F3F4F6]">Quick WhatsApp Support</h2>
            <p className="text-xs text-[#9CA3AF]">
              Need help with a payment, mobile money PIN prompt, or receipt? Chat directly on{' '}
              <span className="font-mono-nums text-[#F3F4F6]">+255727740299</span>.
            </p>
          </div>
        </div>
        <a
          href={`https://wa.me/255727740299?text=${encodeURIComponent(`Hello Vortex Support, I need help with my account (${user.email}).`)}`}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#10B981] hover:bg-[#34D399] text-[#052E1C] text-xs font-bold shrink-0 transition-colors"
        >
          <span>Chat on WhatsApp</span>
          <ExternalLink className="w-3.5 h-3.5" />
        </a>
      </section>

      {/* Profile Form */}
      <form id="settings-profile" onSubmit={handleSave} className="space-y-6 bg-[#171A22] border border-white/[0.08] rounded-2xl p-6 sm:p-8">
        <div className="flex items-center gap-5">
          <div className="relative w-20 h-20 rounded-full overflow-hidden border border-[#10B981]/35 bg-[#101319] flex items-center justify-center shrink-0">
            {photoURL && isSafeUrl(photoURL) ? (
              <img src={photoURL} alt={displayName} referrerPolicy="no-referrer" className="w-full h-full object-cover" />
            ) : (
              <span className="font-display text-2xl text-[#10B981]">
                {(displayName || 'U').slice(0, 1).toUpperCase()}
              </span>
            )}
          </div>
          <div>
            <button
              type="button"
              onClick={() => setShowAvatarPicker(true)}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-[#F3F4F6] border border-white/15 hover:border-[#10B981]/50 rounded-lg cursor-pointer transition-colors"
            >
              <Camera className="w-3.5 h-3.5" />
              {t('settings.uploadAvatar')}
            </button>
            <p className="text-[11px] text-[#9CA3AF] mt-1.5">PNG, JPEG, WebP, or GIF up to 12 MB.</p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <label className="block text-xs text-[#9CA3AF]">
            {t('settings.displayName')}
            <input
              type="text"
              required
              maxLength={80}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="mt-1 w-full px-3.5 py-2.5 bg-[#101319] border border-white/10 focus:border-[#10B981]/60 rounded-xl text-sm text-[#F3F4F6] outline-none"
            />
          </label>
          <label className="block text-xs text-[#9CA3AF]">
            {t('settings.username')}
            <input
              type="text"
              required
              minLength={2}
              maxLength={40}
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className="mt-1 w-full px-3.5 py-2.5 bg-[#101319] border border-white/10 focus:border-[#10B981]/60 rounded-xl text-sm text-[#F3F4F6] outline-none"
            />
          </label>
        </div>

        <label className="block text-xs text-[#9CA3AF]">
          {t('settings.bio')}
          <textarea
            rows={3}
            maxLength={300}
            value={bio}
            onChange={(e) => setBio(e.target.value)}
            placeholder="…"
            className="mt-1 w-full px-3.5 py-2.5 bg-[#101319] border border-white/10 focus:border-[#10B981]/60 rounded-xl text-sm text-[#F3F4F6] outline-none"
          />
        </label>

        <div id="settings-notifications" className="space-y-3 pt-4 border-t border-white/[0.07]">
          <h2 className="text-sm font-semibold text-[#F3F4F6]">{t('settings.notificationsTitle')}</h2>
          <label className="flex items-center justify-between text-sm text-[#D1D5DB] cursor-pointer">
            <span>{t('settings.notifReleases')}</span>
            <input
              type="checkbox"
              checked={notifReleases}
              onChange={(e) => setNotifReleases(e.target.checked)}
              className="accent-[#10B981] w-4 h-4"
            />
          </label>
          <label className="flex items-center justify-between text-sm text-[#D1D5DB] cursor-pointer">
            <span>{t('settings.notifUpdates')}</span>
            <input
              type="checkbox"
              checked={notifUpdates}
              onChange={(e) => setNotifUpdates(e.target.checked)}
              className="accent-[#10B981] w-4 h-4"
            />
          </label>
          <label className="flex items-center justify-between text-sm text-[#D1D5DB] cursor-pointer">
            <span>{t('settings.notifAnnouncements')}</span>
            <input
              type="checkbox"
              checked={notifAnnouncements}
              onChange={(e) => setNotifAnnouncements(e.target.checked)}
              className="accent-[#10B981] w-4 h-4"
            />
          </label>
          {pushPermission !== 'unsupported' && (
            <div className="flex items-center justify-between gap-3 pt-2">
              <div className="min-w-0">
                <p className="text-sm text-[#D1D5DB] flex items-center gap-1.5">
                  <BellRing className="w-3.5 h-3.5 text-[#10B981]" />
                  <span>Browser Push Alerts</span>
                </p>
                <p className="text-[11px] text-[#9CA3AF]">
                  Receive instant desktop/mobile notifications for app approvals & refunds
                </p>
              </div>
              {pushPermission === 'granted' ? (
                <span className="text-xs font-semibold text-emerald-400 shrink-0">Enabled</span>
              ) : (
                <button
                  type="button"
                  onClick={handleEnablePushNotifications}
                  className="px-3 py-1.5 rounded-lg bg-[#10B981]/15 hover:bg-[#10B981]/25 border border-[#10B981]/35 text-xs font-semibold text-[#34D399] shrink-0"
                >
                  {pushPermission === 'denied' ? 'Blocked in Browser' : 'Enable Alerts'}
                </button>
              )}
            </div>
          )}
        </div>

        <div id="settings-security" className="space-y-3 pt-4 border-t border-white/[0.07]">
          <h2 className="text-sm font-semibold text-[#F3F4F6]">{t('settings.securityTitle')}</h2>
          <div className="flex flex-wrap items-center gap-3">
            {user.emailVerified || auth.currentUser?.emailVerified ? (
              <span className="inline-flex items-center gap-1.5 text-xs text-emerald-400">
                <Check className="w-4 h-4" /> {t('settings.emailVerified')}
              </span>
            ) : (
              <button
                type="button"
                onClick={handleVerifyEmail}
                className="px-3.5 py-2 text-xs text-[#10B981] border border-[#10B981]/40 rounded-lg hover:bg-[#10B981]/10"
              >
                {t('settings.sendVerification')}
              </button>
            )}
            <button
              type="button"
              onClick={handlePasswordReset}
              className="px-3.5 py-2 text-xs text-[#F3F4F6] border border-white/15 hover:border-[#10B981]/40 rounded-lg"
            >
              {t('settings.resetPassword')}
            </button>
          </div>
        </div>

        <div className="flex items-center justify-between gap-4 pt-2">
          <span className="text-xs text-[#10B981]">{notice}</span>
          <button
            type="submit"
            disabled={saving}
            className="px-6 py-2.5 text-xs font-semibold text-[#0D0F13] bg-[#10B981] hover:bg-[#34D399] rounded-xl transition-colors disabled:opacity-60"
          >
            {saving ? t('settings.saving') : t('settings.saveChanges')}
          </button>
        </div>
      </form>

      <ImagePickerSheet
        open={showAvatarPicker}
        onClose={() => setShowAvatarPicker(false)}
        title="Chagua Picha ya Profaili"
        subtitle="Upload kutoka kwenye kifaa, chagua kutoka Gallery, au vuta kupitia link."
        kind="avatar"
        onSelect={(urls) => {
          if (urls[0]) {
            setPhotoURL(urls[0]);
            setNotice('Avatar selected. Click Save Changes to apply.');
          }
        }}
      />
    </div>
  );
}
