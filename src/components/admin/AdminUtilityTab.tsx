import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  Server,
  Database,
  CheckCircle2,
  Globe,
  Sliders,
  HardDrive,
  Webhook,
  RefreshCw,
  Copy,
  Check,
  ShieldCheck,
  AlertCircle,
  Trash2,
  Loader2,
} from 'lucide-react';
import { CURRENCY_MAP, type PlatformSettings } from '../../lib/platformSettings';
import {
  fetchStorageStatus,
  fetchWebhookDiagnostics,
  type StorageVaultStatus,
  type WebhookDiagnosticsStatus,
} from '../../lib/api';

interface AdminUtilityTabProps {
  settings: PlatformSettings;
  appCount: number;
  userCount: number;
  onOpenSettings: () => void;
  onWipeAllData?: () => Promise<{ deletedDocs: number; deletedFiles: number }>;
}

export function AdminUtilityTab({
  settings,
  appCount,
  userCount,
  onOpenSettings,
  onWipeAllData,
}: AdminUtilityTabProps) {
  const currency = CURRENCY_MAP[settings.currencyCode] || CURRENCY_MAP.USD;
  const [storage, setStorage] = useState<StorageVaultStatus | null>(null);
  const [webhooks, setWebhooks] = useState<WebhookDiagnosticsStatus | null>(null);
  const [loadingDiag, setLoadingDiag] = useState(false);
  const [diagError, setDiagError] = useState('');
  const [copiedEndpoint, setCopiedEndpoint] = useState('');
  const [confirmWipe, setConfirmWipe] = useState(false);
  const [wiping, setWiping] = useState(false);
  const [wipeNotice, setWipeNotice] = useState('');

  const loadDiagnostics = useCallback(async () => {
    setLoadingDiag(true);
    setDiagError('');
    try {
      const [storageRes, webhookRes] = await Promise.all([
        fetchStorageStatus(),
        fetchWebhookDiagnostics(),
      ]);
      setStorage(storageRes);
      setWebhooks(webhookRes);
    } catch (err) {
      setDiagError(err instanceof Error ? err.message : 'Unable to load system diagnostics.');
    } finally {
      setLoadingDiag(false);
    }
  }, []);

  useEffect(() => {
    void loadDiagnostics();
  }, [loadDiagnostics]);

  const copyWebhookUrl = async (endpoint: string) => {
    const fullUrl = endpoint ? `${window.location.origin}${endpoint}` : window.location.origin;
    const key = endpoint || '__BASE__';
    try {
      await navigator.clipboard.writeText(fullUrl);
    } catch {
      try {
        const el = document.createElement('textarea');
        el.value = fullUrl;
        el.style.position = 'fixed';
        el.style.opacity = '0';
        document.body.appendChild(el);
        el.select();
        document.execCommand('copy');
        document.body.removeChild(el);
      } catch {
        return;
      }
    }
    setCopiedEndpoint(key);
    window.setTimeout(() => setCopiedEndpoint(''), 2000);
  };

  const webhookRows = webhooks
    ? [
        { key: 'nexus', label: 'Nexus StunPay Main Webhook', ...webhooks.webhooks.nexus },
        ...(webhooks.webhooks.harakapay
          ? [{ key: 'harakapay', label: 'HarakaPay (Disconnected)', ...webhooks.webhooks.harakapay }]
          : []),
        ...(webhooks.webhooks.stripe
          ? [{ key: 'stripe', label: 'Stripe (Disconnected)', ...webhooks.webhooks.stripe }]
          : []),
        ...(webhooks.webhooks.flutterwave
          ? [{ key: 'flutterwave', label: 'Flutterwave (Disconnected)', ...webhooks.webhooks.flutterwave }]
          : []),
      ]
    : [];

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="p-5 rounded-2xl bg-[#13161D] border border-white/10 space-y-3 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-[#9CA3AF] uppercase truncate">Application Status</span>
            <Server className="w-5 h-5 text-emerald-400 shrink-0" />
          </div>
          <p className="text-xl font-bold text-white">
            {settings.maintenanceMode ? 'Maintenance Mode' : 'Live & Operational'}
          </p>
          <p className="text-[11px] text-emerald-400 flex items-center gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
            <span>{settings.allowNewRegistrations ? 'New sign-ups open' : 'New sign-ups paused'}</span>
          </p>
        </div>

        <div className="p-5 rounded-2xl bg-[#13161D] border border-white/10 space-y-3 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-[#9CA3AF] uppercase truncate">Database (Firestore)</span>
            <Database className="w-5 h-5 text-blue-400 shrink-0" />
          </div>
          <p className="text-xl font-bold text-white font-mono-nums">
            {appCount} APKs · {userCount} Users
          </p>
          <p className="text-[11px] text-blue-400 flex items-center gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
            <span>Synced with active collections</span>
          </p>
        </div>

        <div className="p-5 rounded-2xl bg-[#13161D] border border-white/10 space-y-3 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-[#9CA3AF] uppercase truncate">Display Currency</span>
            <Globe className="w-5 h-5 text-amber-400 shrink-0" />
          </div>
          <p className="text-xl font-bold text-white">
            {currency.code} ({currency.symbol})
          </p>
          <p className="text-[11px] text-amber-400 truncate">
            {currency.name} · Seller cut {settings.defaultCommissionPct}%
          </p>
        </div>
      </div>

      {/* Storage Vault Health Monitor */}
      <div className="p-5 sm:p-6 rounded-2xl bg-[#13161D] border border-white/10 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <HardDrive className="w-4 h-4 text-emerald-400 shrink-0" />
              Storage Vault & Cloud Health Monitor
            </h3>
            <p className="text-xs text-[#9CA3AF] mt-0.5">
              Tracks APK package storage, verified icons/banners, and Google Cloud Storage readiness.
            </p>
          </div>
          <button
            type="button"
            disabled={loadingDiag}
            onClick={() => void loadDiagnostics()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold text-white transition-colors disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingDiag ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>

        {diagError && (
          <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-300 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{diagError}</span>
          </div>
        )}

        {storage && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
              <div className="p-4 rounded-xl bg-[#1C2029] border border-white/5 space-y-1">
                <span className="text-[#9CA3AF]">Active Backend</span>
                <p className="text-sm font-bold text-white">
                  {storage.backend === 'multi_pool'
                    ? 'Multi-Project Pool'
                    : storage.backend === 'gcs'
                      ? 'Google Cloud Storage'
                      : 'Local Server Disk'}
                </p>
                <p className="text-[11px] text-emerald-400 truncate">
                  {storage.pool?.configured
                    ? `${storage.pool.healthyNodeCount}/${storage.pool.nodeCount} projects online`
                    : storage.gcsBucketName
                      ? `Bucket: ${storage.gcsBucketName}`
                      : 'Add STORAGE_NODE_* in Secrets'}
                </p>
              </div>
              <div className="p-4 rounded-xl bg-[#1C2029] border border-white/5 space-y-1">
                <span className="text-[#9CA3AF]">Stored APK Packages</span>
                <p className="text-sm font-bold text-white font-mono-nums">{storage.apkCount} files</p>
                <p className="text-[11px] text-blue-400 font-mono-nums">{storage.apkTotalLabel}</p>
              </div>
              <div className="p-4 rounded-xl bg-[#1C2029] border border-white/5 space-y-1">
                <span className="text-[#9CA3AF]">Stored Media Assets</span>
                <p className="text-sm font-bold text-white font-mono-nums">{storage.assetCount} files</p>
                <p className="text-[11px] text-amber-400 font-mono-nums">{storage.assetTotalLabel}</p>
              </div>
              <div className="p-4 rounded-xl bg-[#1C2029] border border-white/5 space-y-1">
                <span className="text-[#9CA3AF]">Combined Cloud Capacity</span>
                <p className="text-sm font-bold text-white font-mono-nums">
                  {storage.pool?.configured ? storage.pool.combinedCapacityLabel : 'Not configured'}
                </p>
                <p className="text-[11px] text-[#9CA3AF]">
                  {storage.pool?.configured
                    ? `${storage.pool.combinedFreeLabel} free`
                    : `Checked ${new Date(storage.checkedAt).toLocaleTimeString()}`}
                </p>
              </div>
            </div>

            {storage.pool?.configured ? (
              <div className="p-4 rounded-xl bg-[#1C2029] border border-white/10 space-y-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-white">
                    Combined Pool Usage ({storage.pool.combinedUsedLabel} / {storage.pool.combinedCapacityLabel})
                  </span>
                  <span className="font-mono-nums text-emerald-400 font-semibold">
                    {storage.pool.combinedUsedPct}% used · {storage.pool.combinedFreeLabel} free
                  </span>
                </div>
                <div className="h-2.5 w-full rounded-full bg-white/10 overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-emerald-500 to-teal-400 rounded-full transition-all"
                    style={{ width: `${Math.min(100, storage.pool.combinedUsedPct)}%` }}
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 pt-1">
                  {storage.pool.nodes.map((node) => (
                    <div
                      key={node.id}
                      className="p-3 rounded-xl bg-[#13161D] border border-white/10 space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-white truncate">{node.label}</span>
                        <span
                          className={`text-[10px] font-bold uppercase shrink-0 ${
                            node.healthy ? 'text-emerald-400' : 'text-red-400'
                          }`}
                        >
                          {node.healthy ? 'Online' : 'Offline'}
                        </span>
                      </div>
                      <p className="text-[10px] text-[#9CA3AF] truncate font-mono">
                        {node.bucket} · {node.endpointHost}
                      </p>
                      <div className="flex items-center justify-between text-[10px] font-mono-nums text-[#D1D5DB]">
                        <span>{node.objectCount} files</span>
                        <span>
                          {node.usedLabel} / {node.maxLabel}
                        </span>
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
                        <div
                          className={`h-full rounded-full ${
                            node.usedPct >= 90 ? 'bg-red-500' : node.usedPct >= 75 ? 'bg-amber-400' : 'bg-emerald-500'
                          }`}
                          style={{ width: `${Math.min(100, node.usedPct)}%` }}
                        />
                      </div>
                      {node.error && (
                        <p className="text-[10px] text-red-400 truncate">{node.error}</p>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-400/20 text-[11px] text-amber-200 leading-relaxed">
                Multi-project storage pool is ready. Configure one or more S3-compatible buckets (Cloudflare R2, Backblaze B2, Supabase S3, AWS S3, or GCS S3) via server secrets <span className="font-mono">STORAGE_NODE_1_*</span>, <span className="font-mono">STORAGE_NODE_2_*</span> (or <span className="font-mono">STORAGE_POOL_JSON</span>) to combine their storage permanently.
              </div>
            )}
          </div>
        )}
      </div>

      {/* Payment Gateways & Webhook Diagnostics */}
      <div className="p-5 sm:p-6 rounded-2xl bg-[#13161D] border border-white/10 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <Webhook className="w-4 h-4 text-amber-400 shrink-0" />
              Payment Gateways & Webhook Endpoints
            </h3>
            <p className="text-xs text-[#9CA3AF] mt-0.5">
              Copy the Nexus StunPay callback URL for https://nexus.stanyxpro.com. Legacy gateway webhooks are permanently disconnected.
            </p>
          </div>
        </div>

        <div className="p-3.5 rounded-xl bg-[#1C2029] border border-emerald-500/25 flex items-center justify-between gap-3 min-w-0">
          <div className="min-w-0 space-y-1">
            <span className="text-xs font-bold text-white">App Base URL</span>
            <p className="text-[11px] font-mono text-emerald-300 truncate">
              {typeof window !== 'undefined' ? window.location.origin : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={() => void copyWebhookUrl('')}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 text-[11px] font-semibold text-emerald-200 shrink-0"
          >
            {copiedEndpoint === '__BASE__' ? (
              <>
                <Check className="w-3 h-3 text-emerald-400" />
                Copied
              </>
            ) : (
              <>
                <Copy className="w-3 h-3" />
                Copy Base URL
              </>
            )}
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {webhookRows.map((row) => (
            <div
              key={row.key}
              className="p-3.5 rounded-xl bg-[#1C2029] border border-white/10 flex items-center justify-between gap-3 min-w-0"
            >
              <div className="min-w-0 space-y-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-xs font-bold text-white">{row.label}</span>
                  <span
                    className={`inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-md border ${
                      row.disconnected
                        ? 'bg-zinc-800 text-zinc-400 border-zinc-700'
                        : row.secretConfigured
                          ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                          : 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                    }`}
                  >
                    <ShieldCheck className="w-3 h-3" />
                    {row.disconnected ? 'Disconnected' : row.secretConfigured ? 'Secret Configured' : 'Main Active'}
                  </span>
                </div>
                <p className="text-[11px] font-mono text-[#9CA3AF] truncate">{row.endpoint}</p>
              </div>
              <button
                type="button"
                onClick={() => void copyWebhookUrl(row.endpoint)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-[11px] font-semibold text-white shrink-0"
              >
                {copiedEndpoint === row.endpoint ? (
                  <>
                    <Check className="w-3 h-3 text-emerald-400" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="w-3 h-3" />
                    Copy URL
                  </>
                )}
              </button>
            </div>
          ))}
        </div>

        {webhooks && webhooks.recentEvents.length > 0 && (
          <div className="rounded-xl bg-[#0D0F13] border border-white/10 overflow-hidden">
            <div className="px-4 py-2.5 border-b border-white/10 text-[11px] font-bold uppercase tracking-wider text-[#9CA3AF]">
              Recent Webhook Events
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="text-[10px] uppercase text-[#9CA3AF] border-b border-white/5">
                  <tr>
                    <th className="py-2 px-3">Gateway</th>
                    <th className="py-2 px-3">Event</th>
                    <th className="py-2 px-3">Reference</th>
                    <th className="py-2 px-3">Signature</th>
                    <th className="py-2 px-3">Time</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {webhooks.recentEvents.map((ev) => (
                    <tr key={ev.id}>
                      <td className="py-2 px-3 font-semibold text-white uppercase">{ev.gateway}</td>
                      <td className="py-2 px-3 text-[#D1D5DB]">{ev.eventType}</td>
                      <td className="py-2 px-3 font-mono text-amber-300">{ev.reference}</td>
                      <td className="py-2 px-3">
                        <span className={ev.verified ? 'text-emerald-400 font-semibold' : 'text-amber-300'}>
                          {ev.verified ? 'Verified' : ev.status}
                        </span>
                      </td>
                      <td className="py-2 px-3 font-mono text-[#9CA3AF]">
                        {new Date(ev.receivedAt).toLocaleTimeString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {/* Active Platform Configuration */}
      <div className="p-5 sm:p-6 rounded-2xl bg-[#13161D] border border-white/10 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-sm font-bold text-white flex items-center gap-2">
            <Activity className="w-4 h-4 text-emerald-400 shrink-0" />
            Active Platform Configuration
          </h3>
          <button
            type="button"
            onClick={onOpenSettings}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-[#0D0F13] text-xs font-bold transition-colors whitespace-nowrap shrink-0"
          >
            <Sliders className="w-3.5 h-3.5 shrink-0" />
            Edit in Side Panel
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
          {[
            { label: 'Currency', value: `${currency.name} (${currency.code})` },
            { label: 'Default Seller Commission', value: `${settings.defaultCommissionPct}%` },
            { label: 'Auto-Approve Uploads', value: settings.autoApproveUploads ? 'Enabled' : 'Manual Review' },
            { label: 'Seller Payouts', value: settings.enableSellerPayouts ? 'Enabled' : 'Paused' },
            { label: 'VIP Subscriptions', value: settings.enableVipSubscriptions ? 'Enabled' : 'Paused' },
            { label: 'Email Verification Required', value: settings.requireEmailVerification ? 'Yes' : 'Optional' },
          ].map((item) => (
            <div key={item.label} className="p-3.5 rounded-xl bg-[#1C2029] border border-white/5 flex items-center justify-between gap-3">
              <span className="text-[#9CA3AF] truncate">{item.label}</span>
              <span className="text-white font-semibold whitespace-nowrap">{item.value}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Official Launch Clean Reset */}
      {onWipeAllData && (
        <div className="p-5 sm:p-6 rounded-2xl bg-[#191318] border border-red-500/30 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-red-300 flex items-center gap-2">
                <Trash2 className="w-4 h-4 shrink-0" />
                Wipe All Test Data &amp; Start Official Production
              </h3>
              <p className="text-xs text-[#D1D5DB]/80 mt-1 leading-relaxed">
                Removes all seeded or test apps, studios, non-admin test accounts, ads, notifications, chats, payouts, orders, VIP offers, and stored APK files so the marketplace begins 100% clean with real data.
              </p>
            </div>
            {!confirmWipe && (
              <button
                type="button"
                onClick={() => {
                  setWipeNotice('');
                  setConfirmWipe(true);
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-red-500/15 hover:bg-red-500/25 border border-red-500/40 text-xs font-bold text-red-300 transition-colors shrink-0"
              >
                <Trash2 className="w-3.5 h-3.5 shrink-0" />
                Wipe All Data
              </button>
            )}
          </div>

          {wipeNotice && (
            <div className="p-3 rounded-xl bg-emerald-500/15 border border-emerald-500/35 text-xs text-emerald-300 font-medium">
              {wipeNotice}
            </div>
          )}

          {confirmWipe && (
            <div className="p-3.5 rounded-xl bg-red-500/10 border border-red-500/35 flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-red-200 font-medium">
                Are you sure? This permanently deletes all marketplace data (your Admin account &amp; settings stay safe).
              </p>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={wiping}
                  onClick={async () => {
                    setWiping(true);
                    try {
                      const res = await onWipeAllData();
                      setConfirmWipe(false);
                      setWipeNotice(
                        `Cleared ${res.deletedDocs} database records and ${res.deletedFiles} stored files. Platform is now clean for real data.`
                      );
                      await loadDiagnostics();
                    } finally {
                      setWiping(false);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-red-500 hover:bg-red-400 text-white text-xs font-bold transition-colors disabled:opacity-60"
                >
                  {wiping ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
                  {wiping ? 'Wiping…' : 'Confirm Wipe'}
                </button>
                <button
                  type="button"
                  disabled={wiping}
                  onClick={() => setConfirmWipe(false)}
                  className="px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-xs font-semibold text-[#D1D5DB]"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

