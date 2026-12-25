import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Check, ExternalLink, MessageCircle, RefreshCw, Send, ShieldAlert, Trash2, X } from 'lucide-react';
import type {
  AppEntry,
  AuditLogItem,
  DeveloperProfile,
  MarketplaceCategory,
  ReportItem,
  SellerSubscription,
  UserPrivate,
} from '../types/marketplace';
import {
  adminFetchAllSellerSubscriptions,
  adminUpdateSellerSubscription,
} from '../lib/sellerService';
import {
  adminDeleteApp,
  adminDeleteCategory,
  adminFetchAuditLogs,
  adminFetchReports,
  adminFetchUsers,
  adminResolveReport,
  adminSetAppStatus,
  adminToggleAppFlag,
  adminUpdateDeveloper,
  adminUpsertCategory,
  createNotification,
  ensureCategoriesIfNeeded,
  fetchAllAppsForAdmin,
} from '../lib/marketplaceService';
import { auth } from '../lib/firebase';
import {
  fetchPaymentGatewaysStatus,
  fetchWhatsAppStatus,
  sendWhatsAppTestAlert,
  type AllGatewaysStatus,
  type WhatsAppAlertStatus,
} from '../lib/api';
import { AppIcon } from './AppIcon';
import { AdminVipControlCenter } from './AdminVipControlCenter';
import { AdminHomeAdsPanel } from './AdminHomeAdsPanel';
import { formatCompactNumber, formatDate, slugifyId } from '../lib/format';

interface AdminDashboardViewProps {
  user: UserPrivate | null;
  isAdmin: boolean;
  categories: MarketplaceCategory[];
  developers: DeveloperProfile[];
  onDataChanged: () => void;
}

type AdminTab =
  | 'overview'
  | 'vip'
  | 'sellers'
  | 'submissions'
  | 'apps'
  | 'categories'
  | 'developers'
  | 'users'
  | 'reports'
  | 'notifications'
  | 'ads'
  | 'logs';

export function AdminDashboardView({
  user,
  isAdmin,
  categories,
  developers,
  onDataChanged,
}: AdminDashboardViewProps) {
  const [tab, setTab] = useState<AdminTab>('overview');
  const [allApps, setAllApps] = useState<AppEntry[]>([]);
  const [users, setUsers] = useState<UserPrivate[]>([]);
  const [reports, setReports] = useState<ReportItem[]>([]);
  const [logs, setLogs] = useState<AuditLogItem[]>([]);
  const [sellerSubs, setSellerSubs] = useState<SellerSubscription[]>([]);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [search, setSearch] = useState('');

  // Reject reason state
  const [rejectingId, setRejectingId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState('');

  // Category form
  const [catName, setCatName] = useState('');
  const [catDesc, setCatDesc] = useState('');

  // Broadcast form
  const [broadcastTitle, setBroadcastTitle] = useState('');
  const [broadcastMsg, setBroadcastMsg] = useState('');

  // WhatsApp & All-Methods Gateways status
  const [waStatus, setWaStatus] = useState<WhatsAppAlertStatus | null>(null);
  const [allGateways, setAllGateways] = useState<AllGatewaysStatus | null>(null);
  const [waTesting, setWaTesting] = useState(false);
  const [waFeedback, setWaFeedback] = useState('');

  const loadAdminData = useCallback(async () => {
    if (!isAdmin) return;
    setBusy(true);
    try {
      const [appsData, usersData, reportsData, logsData, subsData, waData, gwData] = await Promise.all([
        fetchAllAppsForAdmin(),
        adminFetchUsers(),
        adminFetchReports(),
        adminFetchAuditLogs(),
        adminFetchAllSellerSubscriptions().catch(() => [] as SellerSubscription[]),
        fetchWhatsAppStatus().catch(() => null),
        fetchPaymentGatewaysStatus().catch(() => null),
      ]);
      setAllApps(appsData);
      setUsers(usersData);
      setReports(reportsData);
      setLogs(logsData);
      setSellerSubs(subsData);
      setWaStatus(waData);
      setAllGateways(gwData);
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Unable to load admin records.');
    } finally {
      setBusy(false);
    }
  }, [isAdmin]);

  const handleTestWhatsApp = async () => {
    setWaTesting(true);
    setWaFeedback('');
    try {
      const res = await sendWhatsAppTestAlert();
      setWaStatus({
        recipient: res.recipient,
        autoDeliveryConfigured: res.autoDeliveryConfigured,
        mode: res.mode,
      });
      setWaFeedback(res.message);
    } catch (err) {
      setWaFeedback(err instanceof Error ? err.message : 'Could not run WhatsApp test.');
    } finally {
      setWaTesting(false);
    }
  };

  useEffect(() => {
    loadAdminData();
  }, [loadAdminData]);

  const pendingApps = useMemo(() => allApps.filter((a) => a.status === 'pending'), [allApps]);
  const publishedApps = useMemo(() => allApps.filter((a) => a.status === 'approved'), [allApps]);
  const openReports = useMemo(() => reports.filter((r) => r.status === 'open'), [reports]);
  const totalDownloads = useMemo(
    () => allApps.reduce((sum, a) => sum + (a.downloadCount || 0), 0),
    [allApps]
  );

  const categoryChartData = useMemo(() => {
    const counts = new Map<string, number>();
    for (const a of allApps) {
      counts.set(a.category, (counts.get(a.category) || 0) + 1);
    }
    return Array.from(counts.entries()).map(([name, count]) => ({
      name: name.length > 10 ? name.slice(0, 9) : name,
      count,
    }));
  }, [allApps]);

  const filteredApps = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return allApps;
    return allApps.filter(
      (a) =>
        a.title.toLowerCase().includes(q) ||
        a.developerName.toLowerCase().includes(q) ||
        a.status.toLowerCase().includes(q)
    );
  }, [allApps, search]);

  if (!user || !isAdmin) {
    return (
      <div className="py-24 text-center max-w-md mx-auto space-y-3">
        <ShieldAlert className="w-8 h-8 text-[#10B981] mx-auto" />
        <h1 className="font-display text-3xl font-semibold text-[#F3F4F6]">
          Administrator Access Required
        </h1>
        <p className="text-sm text-[#9CA3AF]">
          Sign in with an authorized administrator account to access marketplace governance and analytics.
        </p>
      </div>
    );
  }

  const handleSeed = async () => {
    if (!auth.currentUser) return;
    setBusy(true);
    const synced = await ensureCategoriesIfNeeded(auth.currentUser);
    setNotice(synced ? 'Categories initialized in Firestore.' : 'Categories already configured.');
    await loadAdminData();
    onDataChanged();
    setBusy(false);
  };

  const handleStatus = async (app: AppEntry, status: AppEntry['status'], reason?: string) => {
    await adminSetAppStatus({ admin: user, app, status, rejectionReason: reason });
    setRejectingId(null);
    setRejectReason('');
    setNotice(`${app.title} marked as ${status}.`);
    await loadAdminData();
    onDataChanged();
  };

  const handleFlag = async (
    app: AppEntry,
    flag: 'featured' | 'editorsChoice' | 'trending',
    value: boolean
  ) => {
    await adminToggleAppFlag(user, app, flag, value);
    await loadAdminData();
    onDataChanged();
  };

  const handleDeleteApp = async (app: AppEntry) => {
    await adminDeleteApp(user, app);
    setNotice(`Deleted ${app.title}.`);
    await loadAdminData();
    onDataChanged();
  };

  const handleAddCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!catName.trim()) return;
    const id = slugifyId(catName);
    await adminUpsertCategory(user, {
      id,
      name: catName.trim(),
      description: catDesc.trim(),
      order: categories.length + 1,
    });
    setCatName('');
    setCatDesc('');
    setNotice('Category saved.');
    onDataChanged();
  };

  const handleBroadcast = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!broadcastTitle.trim() || !broadcastMsg.trim()) return;
    await createNotification({
      recipientUid: 'broadcast',
      type: 'announcement',
      title: broadcastTitle.trim(),
      message: broadcastMsg.trim(),
    });
    setBroadcastTitle('');
    setBroadcastMsg('');
    setNotice('Announcement broadcast published to all users.');
    onDataChanged();
  };

  const tabs: Array<{ id: AdminTab; label: string; count?: number }> = [
    { id: 'overview', label: 'Overview' },
    { id: 'vip', label: 'VIP Control Center' },
    { id: 'sellers', label: 'Seller Subscriptions', count: sellerSubs.length },
    { id: 'submissions', label: 'Submissions', count: pendingApps.length },
    { id: 'apps', label: 'Applications', count: allApps.length },
    { id: 'categories', label: 'Categories', count: categories.length },
    { id: 'developers', label: 'Developers', count: developers.length },
    { id: 'users', label: 'Users', count: users.length },
    { id: 'reports', label: 'Reports', count: openReports.length },
    { id: 'ads', label: 'Home Ads' },
    { id: 'notifications', label: 'Announcements' },
    { id: 'logs', label: 'Audit Logs' },
  ];

  return (
    <div className="space-y-8 pb-16">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-white/[0.08] pb-6">
        <div>
          <p className="text-xs text-[#10B981]">Administration Console</p>
          <h1 className="font-display text-4xl sm:text-5xl font-semibold text-[#F3F4F6] mt-1">
            Marketplace Operations
          </h1>
        </div>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={handleSeed}
            disabled={busy}
            className="px-3.5 py-2 text-xs text-[#10B981] border border-[#10B981]/40 rounded-lg hover:bg-[#10B981]/10"
          >
            Sync Categories
          </button>
          <button
            type="button"
            onClick={loadAdminData}
            disabled={busy}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs text-[#F3F4F6] border border-white/15 rounded-lg hover:border-[#10B981]/40"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${busy ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {notice && <p className="text-xs text-[#10B981]">{notice}</p>}

      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`px-3.5 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
              tab === t.id
                ? 'bg-[#10B981] text-[#0D0F13] border-[#10B981]'
                : 'bg-[#171A22] text-[#C4C9D4] border-white/10 hover:border-[#10B981]/40'
            }`}
          >
            {t.label}
            {typeof t.count === 'number' && (
              <span className="font-mono-nums opacity-75 ml-1">{t.count}</span>
            )}
          </button>
        ))}
      </div>

      {tab === 'overview' && (
        <div className="space-y-8">
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
            <div className="p-5 bg-[#171A22] border border-white/[0.07] rounded-2xl">
              <p className="text-xs text-[#9CA3AF]">Registered Users</p>
              <p className="font-mono-nums text-2xl font-medium text-[#F3F4F6] mt-1">{users.length}</p>
            </div>
            <div className="p-5 bg-[#171A22] border border-white/[0.07] rounded-2xl">
              <p className="text-xs text-[#9CA3AF]">Published Apps</p>
              <p className="font-mono-nums text-2xl font-medium text-[#F3F4F6] mt-1">{publishedApps.length}</p>
            </div>
            <div className="p-5 bg-[#171A22] border border-white/[0.07] rounded-2xl">
              <p className="text-xs text-[#9CA3AF]">Pending Review</p>
              <p className="font-mono-nums text-2xl font-medium text-[#10B981] mt-1">{pendingApps.length}</p>
            </div>
            <div className="p-5 bg-[#171A22] border border-white/[0.07] rounded-2xl">
              <p className="text-xs text-[#9CA3AF]">Total Downloads</p>
              <p className="font-mono-nums text-2xl font-medium text-[#F3F4F6] mt-1">
                {formatCompactNumber(totalDownloads)}
              </p>
            </div>
            <div className="p-5 bg-[#171A22] border border-white/[0.07] rounded-2xl">
              <p className="text-xs text-[#9CA3AF]">Open Reports</p>
              <p className="font-mono-nums text-2xl font-medium text-red-400 mt-1">{openReports.length}</p>
            </div>
          </div>

          {/* Main Payment Gateway Status */}
          {allGateways && (
            <div className="p-5 bg-[#171A22] border border-white/[0.07] rounded-2xl space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-[#F3F4F6]">Payment Gateways (Nexus StunPay Main)</h2>
                <span className="text-[11px] text-[#9CA3AF]">
                  Payments route exclusively through https://nexus.stanyxpro.com
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
                {[
                  allGateways.gateways.nexus,
                  allGateways.gateways.azampay,
                  allGateways.gateways.flutterwave,
                  allGateways.gateways.stripe,
                  allGateways.gateways.paypal,
                ].map((gw) => (
                  <div
                    key={gw.label}
                    className="rounded-xl bg-[#101319] border border-white/[0.06] p-3 space-y-1"
                  >
                    <p className="text-[11px] text-[#9CA3AF] truncate">{gw.label}</p>
                    <p
                      className={`text-xs font-semibold ${
                        gw.disconnected
                          ? 'text-zinc-500'
                          : gw.live
                            ? 'text-[#4ADE80]'
                            : 'text-[#FBBF24]'
                      }`}
                    >
                      {gw.disconnected ? 'Disconnected' : gw.live ? 'Main Live API' : 'Key Needed'}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* WhatsApp Payment Alerts Card */}
          <div className="p-6 bg-[linear-gradient(140deg,#181C1A_0%,#13161B_60%,#111318_100%)] border border-[#10B981]/25 rounded-2xl flex flex-col lg:flex-row lg:items-center justify-between gap-5">
            <div className="flex items-start gap-4 min-w-0">
              <div className="w-11 h-11 rounded-2xl bg-[#10B981]/15 border border-[#10B981]/30 flex items-center justify-center shrink-0">
                <MessageCircle className="w-5 h-5 text-[#34D399]" />
              </div>
              <div className="space-y-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-sm font-semibold text-[#F3F4F6]">WhatsApp Payment Alerts</h2>
                  <span
                    className={`text-[11px] font-medium ${
                      waStatus?.autoDeliveryConfigured ? 'text-[#4ADE80]' : 'text-[#FBBF24]'
                    }`}
                  >
                    {waStatus?.autoDeliveryConfigured
                      ? `Live (${waStatus.mode.replace('_', ' ')})`
                      : 'One-Tap Mode'}
                  </span>
                </div>
                <p className="text-xs text-[#9CA3AF]">
                  Recipient:{' '}
                  <span className="font-mono-nums font-medium text-[#F3F4F6]">
                    {waStatus?.recipient || '+255727740299'}
                  </span>{' '}
                  · Every verified VIP, Seller, bundle, and mobile money payment triggers this alert.
                </p>
                {waFeedback && (
                  <p className="text-xs text-[#34D399] pt-1">{waFeedback}</p>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={handleTestWhatsApp}
                disabled={waTesting}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#10B981] hover:bg-[#34D399] text-[#052E1C] text-xs font-bold transition-colors disabled:opacity-60"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{waTesting ? 'Testing…' : 'Test Alert'}</span>
              </button>
              <a
                href={`https://wa.me/${(waStatus?.recipient || '+255727740299').replace(/\D/g, '')}?text=${encodeURIComponent('Vortex Admin Test: WhatsApp payment alerts are linked.')}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#1B1F27] hover:bg-[#242934] border border-white/10 text-xs font-medium text-[#E5E7EB] transition-colors"
              >
                <span>Open WhatsApp</span>
                <ExternalLink className="w-3.5 h-3.5 text-[#34D399]" />
              </a>
            </div>
          </div>

          <div className="p-6 bg-[#171A22] border border-white/[0.07] rounded-2xl space-y-4">
            <h2 className="text-sm font-semibold text-[#F3F4F6]">Catalog Distribution by Category</h2>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={categoryChartData}>
                  <XAxis dataKey="name" stroke="#7E8696" fontSize={11} tickLine={false} axisLine={false} />
                  <YAxis stroke="#7E8696" fontSize={11} tickLine={false} axisLine={false} allowDecimals={false} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#1A1E27',
                      border: '1px solid rgba(255,255,255,0.12)',
                      borderRadius: '10px',
                      color: '#F3F4F6',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="count" fill="#10B981" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      )}

      {tab === 'submissions' && (
        pendingApps.length === 0 ? (
          <div className="p-12 text-center bg-[#171A22] border border-white/[0.07] rounded-2xl text-sm text-[#9CA3AF]">
            No pending APK submissions waiting for approval.
          </div>
        ) : (
          <div className="space-y-4">
            {pendingApps.map((app) => (
              <div
                key={app.id}
                className="p-6 bg-[#171A22] border border-white/[0.08] rounded-2xl space-y-4"
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                  <div className="flex items-start gap-4">
                    <AppIcon appId={app.id} title={app.title} iconUrl={app.iconUrl} size="md" />
                    <div>
                      <h3 className="text-base font-semibold text-[#F3F4F6]">
                        {app.title} · v{app.currentVersion}
                      </h3>
                      <p className="text-xs text-[#9CA3AF]">
                        {app.developerName} · {app.category} · {app.fileSizeLabel} · {app.packageName}
                      </p>
                      <p className="text-sm text-[#D1D5DB] mt-2 max-w-2xl">{app.shortDescription}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleStatus(app, 'approved')}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-[#0D0F13] bg-[#10B981] hover:bg-[#34D399] rounded-lg"
                    >
                      <Check className="w-3.5 h-3.5" /> Approve
                    </button>
                    <button
                      type="button"
                      onClick={() => setRejectingId(app.id)}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs text-red-400 border border-red-400/30 rounded-lg hover:bg-red-400/10"
                    >
                      <X className="w-3.5 h-3.5" /> Reject
                    </button>
                  </div>
                </div>
                {rejectingId === app.id && (
                  <div className="flex flex-col sm:flex-row gap-2 pt-3 border-t border-white/[0.07]">
                    <input
                      type="text"
                      value={rejectReason}
                      onChange={(e) => setRejectReason(e.target.value)}
                      placeholder="Reason for rejection (sent to developer)…"
                      className="flex-1 px-3 py-2 bg-[#0D0F13] border border-white/10 rounded-lg text-xs text-[#F3F4F6] outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => handleStatus(app, 'rejected', rejectReason)}
                      className="px-4 py-2 text-xs font-medium text-white bg-red-600 rounded-lg"
                    >
                      Confirm Reject
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )
      )}

      {tab === 'apps' && (
        <div className="space-y-4">
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter applications…"
            className="w-full max-w-sm px-3.5 py-2 bg-[#171A22] border border-white/10 rounded-xl text-sm text-[#F3F4F6] outline-none"
          />
          <div className="overflow-x-auto border border-white/[0.07] rounded-2xl bg-[#171A22]">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-white/[0.07] text-[#9CA3AF]">
                <tr>
                  <th className="py-3 px-4 font-medium">App</th>
                  <th className="py-3 px-4 font-medium">Status</th>
                  <th className="py-3 px-4 font-medium">Downloads</th>
                  <th className="py-3 px-4 font-medium">Curation Flags</th>
                  <th className="py-3 px-4 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05]">
                {filteredApps.map((app) => (
                  <tr key={app.id} className="hover:bg-white/[0.02]">
                    <td className="py-3 px-4">
                      <p className="font-semibold text-[#F3F4F6]">{app.title}</p>
                      <p className="text-[#9CA3AF]">{app.developerName} · v{app.currentVersion}</p>
                    </td>
                    <td className="py-3 px-4 capitalize text-[#10B981]">{app.status}</td>
                    <td className="py-3 px-4 font-mono-nums text-[#F3F4F6]">
                      {formatCompactNumber(app.downloadCount)}
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex flex-wrap gap-2">
                        {(['featured', 'editorsChoice', 'trending'] as const).map((flag) => (
                          <button
                            key={flag}
                            type="button"
                            onClick={() => handleFlag(app, flag, !app[flag])}
                            className={`px-2 py-1 rounded border transition-colors ${
                              app[flag]
                                ? 'border-[#10B981]/60 text-[#10B981] bg-[#10B981]/10'
                                : 'border-white/10 text-[#9CA3AF]'
                            }`}
                          >
                            {flag === 'editorsChoice' ? 'Editor' : flag}
                          </button>
                        ))}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-right space-x-2 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() =>
                          handleStatus(app, app.status === 'suspended' ? 'approved' : 'suspended')
                        }
                        className="text-[#9CA3AF] hover:text-[#10B981]"
                      >
                        {app.status === 'suspended' ? 'Restore' : 'Suspend'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteApp(app)}
                        className="text-red-400 hover:text-red-300"
                        aria-label={`Delete ${app.title}`}
                      >
                        <Trash2 className="w-3.5 h-3.5 inline" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'categories' && (
        <div className="space-y-6">
          <form onSubmit={handleAddCategory} className="flex flex-col sm:flex-row gap-3 max-w-2xl">
            <input
              type="text"
              required
              value={catName}
              onChange={(e) => setCatName(e.target.value)}
              placeholder="New category name"
              className="flex-1 px-3.5 py-2 bg-[#171A22] border border-white/10 rounded-xl text-sm text-[#F3F4F6] outline-none"
            />
            <input
              type="text"
              value={catDesc}
              onChange={(e) => setCatDesc(e.target.value)}
              placeholder="Short description"
              className="flex-1 px-3.5 py-2 bg-[#171A22] border border-white/10 rounded-xl text-sm text-[#F3F4F6] outline-none"
            />
            <button
              type="submit"
              className="px-5 py-2 text-xs font-semibold text-[#0D0F13] bg-[#10B981] rounded-xl whitespace-nowrap"
            >
              Add Category
            </button>
          </form>

          <div className="divide-y divide-white/[0.06] border border-white/[0.07] rounded-2xl bg-[#171A22]">
            {categories.map((cat) => (
              <div key={cat.id} className="p-4 flex items-center justify-between gap-4">
                <div>
                  <p className="text-sm font-medium text-[#F3F4F6]">{cat.name}</p>
                  <p className="text-xs text-[#9CA3AF]">{cat.description}</p>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    await adminDeleteCategory(user, cat.id);
                    onDataChanged();
                  }}
                  className="text-xs text-red-400 hover:text-red-300"
                >
                  Delete
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'developers' && (
        <div className="overflow-x-auto border border-white/[0.07] rounded-2xl bg-[#171A22]">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-white/[0.07] text-[#9CA3AF]">
              <tr>
                <th className="py-3 px-4 font-medium">Studio</th>
                <th className="py-3 px-4 font-medium">Verified</th>
                <th className="py-3 px-4 font-medium">Status</th>
                <th className="py-3 px-4 font-medium">Followers</th>
                <th className="py-3 px-4 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.05]">
              {developers.map((dev) => (
                <tr key={dev.id}>
                  <td className="py-3 px-4 font-medium text-[#F3F4F6]">{dev.studioName}</td>
                  <td className="py-3 px-4">{dev.verified ? 'Yes' : 'No'}</td>
                  <td className="py-3 px-4 capitalize">{dev.status}</td>
                  <td className="py-3 px-4 font-mono-nums">{formatCompactNumber(dev.followerCount)}</td>
                  <td className="py-3 px-4 text-right space-x-3">
                    <button
                      type="button"
                      onClick={async () => {
                        await adminUpdateDeveloper(user, dev, { verified: !dev.verified });
                        onDataChanged();
                      }}
                      className="text-[#10B981]"
                    >
                      {dev.verified ? 'Unverify' : 'Verify'}
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await adminUpdateDeveloper(user, dev, {
                          status: dev.status === 'active' ? 'suspended' : 'active',
                        });
                        onDataChanged();
                      }}
                      className="text-[#9CA3AF] hover:text-red-400"
                    >
                      {dev.status === 'active' ? 'Suspend' : 'Activate'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'users' && (
        <div className="overflow-x-auto border border-white/[0.07] rounded-2xl bg-[#171A22]">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-white/[0.07] text-[#9CA3AF]">
              <tr>
                <th className="py-3 px-4 font-medium">User</th>
                <th className="py-3 px-4 font-medium">Email</th>
                <th className="py-3 px-4 font-medium">Role</th>
                <th className="py-3 px-4 font-medium">Joined</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.05]">
              {users.map((u) => (
                <tr key={u.uid}>
                  <td className="py-3 px-4 font-medium text-[#F3F4F6]">{u.displayName}</td>
                  <td className="py-3 px-4 text-[#9CA3AF]">{u.email}</td>
                  <td className="py-3 px-4 capitalize text-[#10B981]">{u.role}</td>
                  <td className="py-3 px-4 font-mono-nums text-[#9CA3AF]">{formatDate(u.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'reports' && (
        reports.length === 0 ? (
          <div className="p-12 text-center bg-[#171A22] border border-white/[0.07] rounded-2xl text-sm text-[#9CA3AF]">
            No reports have been submitted.
          </div>
        ) : (
          <div className="space-y-3">
            {reports.map((rpt) => (
              <div
                key={rpt.id}
                className="p-5 bg-[#171A22] border border-white/[0.07] rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div>
                  <p className="text-sm font-semibold text-[#F3F4F6]">
                    {rpt.appTitle || rpt.targetId} · <span className="capitalize text-[#10B981]">{rpt.reason}</span>
                  </p>
                  <p className="text-xs text-[#D1D5DB] mt-1">{rpt.details}</p>
                  <p className="text-[11px] font-mono-nums text-[#9CA3AF] mt-1">
                    Status: {rpt.status} · {formatDate(rpt.createdAt)}
                  </p>
                </div>
                {rpt.status === 'open' && (
                  <div className="flex gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={async () => {
                        await adminResolveReport(user, rpt, 'resolved');
                        await loadAdminData();
                      }}
                      className="px-3 py-1.5 text-xs bg-[#10B981] text-[#0D0F13] font-medium rounded-lg"
                    >
                      Resolve
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await adminResolveReport(user, rpt, 'dismissed');
                        await loadAdminData();
                      }}
                      className="px-3 py-1.5 text-xs border border-white/15 text-[#9CA3AF] rounded-lg"
                    >
                      Dismiss
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )
      )}

      {tab === 'notifications' && (
        <form onSubmit={handleBroadcast} className="max-w-xl p-6 bg-[#171A22] border border-white/[0.08] rounded-2xl space-y-4">
          <h2 className="font-display text-2xl font-semibold text-[#F3F4F6]">
            Broadcast Announcement
          </h2>
          <label className="block text-xs text-[#9CA3AF]">
            Title
            <input
              type="text"
              required
              maxLength={100}
              value={broadcastTitle}
              onChange={(e) => setBroadcastTitle(e.target.value)}
              placeholder="New security update available"
              className="mt-1 w-full px-3.5 py-2.5 bg-[#0D0F13] border border-white/10 rounded-xl text-sm text-[#F3F4F6] outline-none"
            />
          </label>
          <label className="block text-xs text-[#9CA3AF]">
            Message
            <textarea
              required
              maxLength={500}
              rows={3}
              value={broadcastMsg}
              onChange={(e) => setBroadcastMsg(e.target.value)}
              className="mt-1 w-full px-3.5 py-2.5 bg-[#0D0F13] border border-white/10 rounded-xl text-sm text-[#F3F4F6] outline-none"
            />
          </label>
          <button
            type="submit"
            className="px-5 py-2.5 text-xs font-semibold text-[#0D0F13] bg-[#10B981] hover:bg-[#34D399] rounded-xl"
          >
            Publish Announcement
          </button>
        </form>
      )}

      {tab === 'logs' && (
        <div className="overflow-x-auto border border-white/[0.07] rounded-2xl bg-[#171A22]">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-white/[0.07] text-[#9CA3AF]">
              <tr>
                <th className="py-3 px-4 font-medium">Action</th>
                <th className="py-3 px-4 font-medium">Actor</th>
                <th className="py-3 px-4 font-medium">Details</th>
                <th className="py-3 px-4 font-medium">Timestamp</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.05]">
              {logs.map((log) => (
                <tr key={log.id}>
                  <td className="py-3 px-4 font-mono-nums text-[#10B981]">{log.action}</td>
                  <td className="py-3 px-4 text-[#F3F4F6]">{log.actorLabel}</td>
                  <td className="py-3 px-4 text-[#C4C9D4]">{log.details}</td>
                  <td className="py-3 px-4 font-mono-nums text-[#9CA3AF]">{formatDate(log.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'sellers' && (
        sellerSubs.length === 0 ? (
          <div className="p-12 text-center bg-[#171A22] border border-white/[0.07] rounded-2xl text-sm text-[#9CA3AF]">
            No seller subscriptions recorded yet.
          </div>
        ) : (
          <div className="overflow-x-auto border border-white/[0.07] rounded-2xl bg-[#171A22]">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-white/[0.07] text-[#9CA3AF]">
                <tr>
                  <th className="py-3 px-4 font-medium">Seller</th>
                  <th className="py-3 px-4 font-medium">Plan</th>
                  <th className="py-3 px-4 font-medium">Status</th>
                  <th className="py-3 px-4 font-medium">Expires</th>
                  <th className="py-3 px-4 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05]">
                {sellerSubs.map((sub) => (
                  <tr key={sub.uid} className="hover:bg-white/[0.02]">
                    <td className="py-3 px-4">
                      <p className="font-medium text-[#F3F4F6]">{sub.displayName}</p>
                      <p className="text-[#9CA3AF]">{sub.email}</p>
                    </td>
                    <td className="py-3 px-4 text-[#F3F4F6]">
                      {sub.planName} · ${Number(sub.pricePaid || 0).toFixed(2)}
                    </td>
                    <td className="py-3 px-4 capitalize text-[#10B981]">{sub.status}</td>
                    <td className="py-3 px-4 font-mono-nums text-[#9CA3AF]">
                      {new Date(sub.expiresAtMs).toLocaleDateString()}
                    </td>
                    <td className="py-3 px-4 text-right space-x-3 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={async () => {
                          await adminUpdateSellerSubscription({ admin: user, sub, action: 'extend_30d' });
                          setNotice(`Extended seller license for ${sub.email} by 30 days.`);
                          await loadAdminData();
                        }}
                        className="text-[#10B981] hover:text-[#34D399]"
                      >
                        +30d
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await adminUpdateSellerSubscription({
                            admin: user,
                            sub,
                            action: sub.status === 'suspended' ? 'restore' : 'suspend',
                          });
                          setNotice(`Updated seller status for ${sub.email}.`);
                          await loadAdminData();
                        }}
                        className="text-[#9CA3AF] hover:text-red-400"
                      >
                        {sub.status === 'suspended' ? 'Restore' : 'Suspend'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      )}

      {tab === 'vip' && (
        <AdminVipControlCenter
          adminUser={user}
          allApps={allApps}
          onCatalogChanged={() => {
            loadAdminData();
            onDataChanged();
          }}
        />
      )}

      {tab === 'ads' && (
        <AdminHomeAdsPanel
          onAdsChanged={() => {
            onDataChanged();
          }}
        />
      )}
    </div>
  );
}
