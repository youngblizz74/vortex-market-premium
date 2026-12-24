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
}

export function AdminUtilityTab({ settings, appCount, userCount, onOpenSettings }: AdminUtilityTabProps) {
  const currency = CURRENCY_MAP[settings.currencyCode] || CURRENCY_MAP.USD;
  const [storage, setStorage] = useState<StorageVaultStatus | null>(null);
  const [webhooks, setWebhooks] = useState<WebhookDiagnosticsStatus | null>(null);
  const [loadingDiag, setLoadingDiag] = useState(false);
  const [diagError, setDiagError] = useState('');
  const [copiedEndpoint, setCopiedEndpoint] = useState('');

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
        { key: 'harakapay', label: 'HarakaPay Live Webhook', ...webhooks.webhooks.harakapay },
        { key: 'stripe', label: 'Stripe Live Webhook', ...webhooks.webhooks.stripe },
        { key: 'flutterwave', label: 'Flutterwave Card/Mobile Webhook', ...webhooks.webhooks.flutterwave },
        { key: 'paypal', label: 'PayPal Orders Webhook', ...webhooks.webhooks.paypal },
        { key: 'mobileMoney', label: 'Mobile Money STK Callback', ...webhooks.webhooks.mobileMoney },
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
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
            <div className="p-4 rounded-xl bg-[#1C2029] border border-white/5 space-y-1">
              <span className="text-[#9CA3AF]">Active Backend</span>
              <p className="text-sm font-bold text-white">
                {storage.backend === 'gcs' ? 'Google Cloud Storage' : 'Local Persistent Vault'}
              </p>
              <p className="text-[11px] text-emerald-400 truncate">
                {storage.gcsBucketName ? `Bucket: ${storage.gcsBucketName}` : 'Ready for GCS_BUCKET_NAME'}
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
              <span className="text-[#9CA3AF]">Showcase Verified Builds</span>
              <p className="text-sm font-bold text-white font-mono-nums">
                {storage.showcaseVerifiedCount} builds
              </p>
              <p className="text-[11px] text-[#9CA3AF]">
                Checked {new Date(storage.checkedAt).toLocaleTimeString()}
              </p>
            </div>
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
              Copy callback URLs into your Stripe, Flutterwave, PayPal, or Mobile Money provider dashboards.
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
                      row.secretConfigured
                        ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                        : 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                    }`}
                  >
                    <ShieldCheck className="w-3 h-3" />
                    {row.secretConfigured ? 'Secret Configured' : 'Sandbox Ready'}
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
    </div>
  );
}

