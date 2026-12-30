import React from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Crown,
  Globe,
  Loader2,
  Mail,
  Megaphone,
  Percent,
  RefreshCw,
  Save,
  Shield,
  Sliders,
  CheckSquare,
  Zap,
  AlertCircle,
  Copy,
  Check,
  Trash2,
} from 'lucide-react';
import {
  CURRENCY_MAP,
  SUPPORTED_CURRENCIES,
  formatMoney,
  getEffectiveRate,
  type CurrencyCode,
  type PlatformSettings,
} from '../../lib/platformSettings';
import {
  fetchLiveExchangeRates,
  getLiveFxSnapshot,
  subscribeLiveRates,
  type LiveFxSnapshot,
} from '../../lib/exchangeRates';
import { fetchNexusWalletBalance, fetchStorageStatus } from '../../lib/api';
import { CustomSelect } from './CustomSelect';

interface AdminPlatformSettingsPageProps {
  settings: PlatformSettings;
  saving: boolean;
  notice: string;
  error: string;
  processingBulk: boolean;
  actionStatus: string;
  onUpdateSetting: <K extends keyof PlatformSettings>(key: K, value: PlatformSettings[K]) => void;
  onSave: () => Promise<void>;
  onBulkApprovePending: () => Promise<void>;
  onGrantVipToSellers: () => Promise<void>;
  onWipeAllData?: () => Promise<{ deletedDocs: number; deletedFiles: number }>;
  onRefreshAll: () => void;
  onBack: () => void;
}

function ToggleRow({
  label,
  description,
  checked,
  onChange,
  accent = 'emerald',
}: {
  label: string;
  description: string;
  checked: boolean;
  onChange: (next: boolean) => void;
  accent?: 'emerald' | 'amber';
}) {
  return (
    <div className="flex items-center justify-between gap-4 p-3.5 rounded-xl bg-[#1A1F2B] border border-white/5">
      <div className="min-w-0">
        <p className="text-xs font-semibold text-white">{label}</p>
        <p className="text-[11px] text-[#9CA3AF] mt-0.5">{description}</p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ${
          checked
            ? accent === 'amber'
              ? 'bg-amber-500'
              : 'bg-emerald-500'
            : 'bg-white/15'
        }`}
      >
        <span
          className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow transition duration-200 ${
            checked ? 'translate-x-5' : 'translate-x-0'
          }`}
        />
      </button>
    </div>
  );
}

export function AdminPlatformSettingsPage({
  settings,
  saving,
  notice,
  error,
  processingBulk,
  actionStatus,
  onUpdateSetting,
  onSave,
  onBulkApprovePending,
  onGrantVipToSellers,
  onWipeAllData,
  onRefreshAll,
  onBack,
}: AdminPlatformSettingsPageProps) {
  const activeCurrency = CURRENCY_MAP[settings.currencyCode] || CURRENCY_MAP.USD;
  const [liveFx, setLiveFx] = React.useState<LiveFxSnapshot>(() => getLiveFxSnapshot());
  const [refreshingRates, setRefreshingRates] = React.useState(false);
  const [confirmWipe, setConfirmWipe] = React.useState(false);
  const [wipingData, setWipingData] = React.useState(false);

  interface IntegrationCheck {
    id: string;
    label: string;
    live: boolean;
    badge: string;
    hint: string;
  }
  const [integrations, setIntegrations] = React.useState<IntegrationCheck[]>([]);
  const [checkingIntegrations, setCheckingIntegrations] = React.useState(false);

  const [copiedKey, setCopiedKey] = React.useState('');

  const handleCopyText = React.useCallback(async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      try {
        const el = document.createElement('textarea');
        el.value = text;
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
    setCopiedKey(key);
    window.setTimeout(() => setCopiedKey(''), 2000);
  }, []);

  const loadIntegrationStatus = React.useCallback(async () => {
    setCheckingIntegrations(true);
    try {
      const [gwResp, otpResp, healthResp, storageResp] = await Promise.all([
        fetch('/api/payments/gateways/status').then((r) => (r.ok ? r.json() : null)).catch(() => null),
        fetch('/api/auth/admin-otp/status').then((r) => (r.ok ? r.json() : null)).catch(() => null),
        fetch('/api/health').then((r) => (r.ok ? r.json() : null)).catch(() => null),
        fetchStorageStatus().catch(() => null),
      ]);
      const items: IntegrationCheck[] = [];
      if (gwResp?.gateways) {
        const g = gwResp.gateways;
        const nexusLive = Boolean(g.nexus?.live);
        let nexusHint = 'Set STANYPAW_PAY_API_KEY or NEXUS_API_KEY in AI Studio Settings → Secrets.';
        let nexusBadge = nexusLive ? 'MAIN · LIVE' : 'NOT SET';
        let nexusOk = nexusLive;
        if (nexusLive) {
          const bal = await fetchNexusWalletBalance().catch(() => null);
          if (bal?.success) {
            nexusHint = `Connected to ${bal.baseUrl} · Wallet: TZS ${bal.walletBalanceTzs.toLocaleString()} · Earned: TZS ${bal.totalEarnedTzs.toLocaleString()}`;
          } else if (bal?.error) {
            nexusHint = `Key detected, wallet check failed: ${bal.error}`;
            nexusBadge = 'CHECK KEY';
            nexusOk = false;
          } else {
            nexusHint = 'Live Nexus StunPay API connected (https://nexus.stanyxpro.com).';
          }
        }
        items.push({
          id: 'nexus',
          label: 'Nexus StunPay (Main Gateway)',
          live: nexusOk,
          badge: nexusBadge,
          hint: nexusHint,
        });
        items.push({
          id: 'legacy_disconnected',
          label: 'HarakaPay / AzamPay / Flutterwave / Stripe / PayPal',
          live: false,
          badge: 'DISCONNECTED',
          hint: 'All third-party gateways are permanently disconnected. Payments run exclusively via https://nexus.stanyxpro.com.',
        });
        items.push({
          id: 'webhook',
          label: 'Nexus Webhook Verification',
          live: Boolean(gwResp.webhookConfigured),
          badge: gwResp.webhookConfigured ? 'PROTECTED' : 'OPTIONAL',
          hint: gwResp.webhookConfigured
            ? 'Signed Nexus StunPay callbacks verified.'
            : 'Optional: set NEXUS_WEBHOOK_SECRET in Secrets for signed callbacks.',
        });
        items.push({
          id: 'whatsapp',
          label: 'WhatsApp Payment Alerts',
          live: Boolean(g.whatsapp?.live),
          badge: g.whatsapp?.live ? 'LIVE' : 'OFF',
          hint: g.whatsapp?.live
            ? `Sending via ${String(g.whatsapp?.mode || 'configured provider')}.`
            : 'Set WHATSAPP_ACCESS_TOKEN or Twilio/CallMeBot keys.',
        });
      }
      if (otpResp) {
        const otpLive = Boolean(otpResp.emailProviderConfigured);
        const provider =
          typeof otpResp.provider === 'string' && otpResp.provider !== 'unconfigured'
            ? otpResp.provider.toUpperCase()
            : 'NOT SET';
        items.push({
          id: 'admin_otp_email',
          label: `Admin OTP Email (${String(otpResp.restrictedEmail || 'youngblizz74@gmail.com')})`,
          live: otpLive,
          badge: otpLive ? provider : 'NOT SET',
          hint: otpLive
            ? 'Real OTP codes deliver directly to admin inbox.'
            : 'Set RESEND_API_KEY or SENDGRID_API_KEY in Secrets.',
        });
      }
      if (healthResp) {
        const mode = String(healthResp.persistenceMode || 'unknown');
        items.push({
          id: 'server_health',
          label: 'Backend Server & Health',
          live: healthResp.status === 'ok',
          badge: healthResp.status === 'ok' ? mode.toUpperCase() : 'DOWN',
          hint: `Packages: ${Number(healthResp.uploadedPackagesCount ?? healthResp.packagesAvailable ?? 0)} APK(s) · Images: ${Number(healthResp.uploadedAssetsCount ?? 0)} file(s).${mode === 'memory' ? ' (Server cache is in-memory on Starter Tier; app records persist in Firestore.)' : ''}`,
        });
      }
      if (storageResp) {
        items.push({
          id: 'storage_vault',
          label: 'APK & Image Storage Vault',
          live: storageResp.cloudBucketConfigured,
          badge: storageResp.cloudBucketConfigured ? 'CLOUD GCS' : 'LOCAL DISK',
          hint: storageResp.cloudBucketConfigured
            ? `Bucket ${storageResp.gcsBucketName} · ${storageResp.apkCount} APK(s) (${storageResp.apkTotalLabel}) · ${storageResp.assetCount} image(s) (${storageResp.assetTotalLabel}).`
            : `${storageResp.apkCount} APK(s) (${storageResp.apkTotalLabel}) · ${storageResp.assetCount} image(s) (${storageResp.assetTotalLabel}) stored on this server disk only. Set GCS_BUCKET_NAME for shared cloud storage.`,
        });
      }
      setIntegrations(items);
    } finally {
      setCheckingIntegrations(false);
    }
  }, []);

  React.useEffect(() => {
    void loadIntegrationStatus();
  }, [loadIntegrationStatus]);

  React.useEffect(() => {
    const unsub = subscribeLiveRates((snap) => setLiveFx(snap));
    return unsub;
  }, []);

  const handleRefreshRates = async () => {
    setRefreshingRates(true);
    try {
      const snap = await fetchLiveExchangeRates(true);
      setLiveFx(snap);
    } finally {
      setRefreshingRates(false);
    }
  };

  const liveRate = getEffectiveRate(settings.currencyCode);
  const sellerSharePct = Math.max(0, 100 - (Number(settings.defaultCommissionPct) || 0));

  const currencyOptions = SUPPORTED_CURRENCIES.map((cur) => {
    const curLiveRate = getEffectiveRate(cur.code);
    return {
      value: cur.code,
      label: cur.name,
      badge: `${cur.code} · ${cur.symbol}`,
      description: `$1.00 USD ≈ ${cur.symbol} ${curLiveRate.toLocaleString(undefined, {
        maximumFractionDigits: cur.decimals === 0 ? 1 : 3,
      })}`,
    };
  });

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="p-5 sm:p-6 rounded-2xl bg-[#13161D] border border-white/10 flex flex-wrap items-center justify-between gap-4 shadow-xl">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/5 border border-white/10 text-xs font-semibold text-[#D1D5DB] hover:text-white hover:bg-white/10 transition-colors whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>Back</span>
          </button>
          <div className="min-w-0">
            <h1 className="text-lg sm:text-xl font-bold text-white flex items-center gap-2 truncate">
              <Sliders className="w-5 h-5 text-emerald-400 shrink-0" />
              Platform Settings
            </h1>
            <p className="text-xs text-[#9CA3AF] truncate">
              Manage display currency, seller commission cut, access controls, and announcements
            </p>
          </div>
        </div>

        <button
          type="button"
          disabled={saving}
          onClick={onSave}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-60 text-[#0D0F13] text-xs font-bold transition-colors shadow-lg whitespace-nowrap shrink-0"
        >
          {saving ? (
            <Loader2 className="w-4 h-4 animate-spin shrink-0" />
          ) : (
            <Save className="w-4 h-4 shrink-0" />
          )}
          <span>{saving ? 'Saving…' : 'Save Changes'}</span>
        </button>
      </div>

      {notice && (
        <div className="p-3.5 rounded-xl bg-emerald-500/15 border border-emerald-500/35 text-xs text-emerald-300 font-medium flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}
      {error && (
        <div className="p-3.5 rounded-xl bg-red-500/15 border border-red-500/35 text-xs text-red-300 font-medium">
          {error}
        </div>
      )}

      {/* Main Settings Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Currency & Pricing */}
        <section className="p-5 sm:p-6 rounded-2xl bg-[#13161D] border border-white/10 space-y-4">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-amber-400/15 border border-amber-400/30 flex items-center justify-center text-amber-400 shrink-0">
              <Globe className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-white">Currency & Pricing</h2>
              <p className="text-[11px] text-[#9CA3AF]">Choose the currency used across revenue and price cards</p>
            </div>
          </div>

          <div className="space-y-1.5">
            <span className="text-xs font-semibold text-[#D1D5DB]">Default Display Currency</span>
            <CustomSelect
              value={settings.currencyCode}
              options={currencyOptions}
              onChange={(val) => onUpdateSetting('currencyCode', val as CurrencyCode)}
              searchable
              accent="amber"
            />
          </div>

          <div className="grid grid-cols-2 gap-3 pt-1">
            <div className="p-3 rounded-xl bg-[#1A1F2B] border border-white/5">
              <p className="text-[10px] text-[#9CA3AF] uppercase font-semibold">Live FX Rate</p>
              <p className="text-sm font-bold text-amber-300 font-mono mt-0.5">
                1 USD = {activeCurrency.symbol} {liveRate.toLocaleString(undefined, { maximumFractionDigits: activeCurrency.decimals === 0 ? 1 : 3 })}
              </p>
              <p className="text-[10px] text-[#9CA3AF] truncate capitalize">
                {liveFx.source === 'fallback' ? 'Baseline rate' : `${liveFx.source} • ${liveFx.provider}`}
              </p>
            </div>
            <div className="p-3 rounded-xl bg-[#1A1F2B] border border-white/5">
              <p className="text-[10px] text-[#9CA3AF] uppercase font-semibold">$10.00 Preview</p>
              <p className="text-sm font-bold text-emerald-400 font-mono mt-0.5">
                {formatMoney(10, settings.currencyCode)}
              </p>
              <p className="text-[10px] text-[#9CA3AF]">Auto-updates every 30m</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] text-[#9CA3AF]">
            <span>
              Last updated:{' '}
              <span className="text-[#D1D5DB] font-mono">
                {new Date(liveFx.updatedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
              </span>
            </span>
            <button
              type="button"
              onClick={handleRefreshRates}
              disabled={refreshingRates}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold text-amber-300 transition-colors disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshingRates ? 'animate-spin' : ''}`} />
              <span>{refreshingRates ? 'Updating…' : 'Update Live Rates'}</span>
            </button>
          </div>
        </section>

        {/* Seller Cut (Direct Numeric Input, No Slider) */}
        <section className="p-5 sm:p-6 rounded-2xl bg-[#13161D] border border-white/10 space-y-4">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400 shrink-0">
              <Percent className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-white">Seller Commission Cut</h2>
              <p className="text-[11px] text-[#9CA3AF]">Type the exact percentage the platform keeps per sale (0–50%)</p>
            </div>
          </div>

          <label className="block space-y-1.5">
            <span className="text-xs font-semibold text-[#D1D5DB]">Default Platform Cut (%)</span>
            <div className="relative">
              <input
                type="number"
                min={0}
                max={50}
                step={1}
                value={settings.defaultCommissionPct ?? 0}
                onChange={(e) => {
                  const raw = e.target.value;
                  if (raw === '') {
                    onUpdateSetting('defaultCommissionPct', 0);
                    return;
                  }
                  const num = Math.min(50, Math.max(0, Math.round(Number(raw) || 0)));
                  onUpdateSetting('defaultCommissionPct', num);
                }}
                placeholder="15"
                className="w-full px-4 py-3 pr-12 rounded-xl bg-[#161A23] border border-white/15 focus:border-emerald-500 text-white text-base font-mono font-bold outline-none"
              />
              <span className="absolute right-4 top-1/2 -translate-y-1/2 text-sm font-bold text-emerald-400 pointer-events-none">
                %
              </span>
            </div>
          </label>

          <div className="grid grid-cols-2 gap-3 pt-1">
            <div className="p-3 rounded-xl bg-[#1A1F2B] border border-white/5">
              <p className="text-[10px] text-[#9CA3AF] uppercase font-semibold">Platform Keeps</p>
              <p className="text-sm font-bold text-amber-300 font-mono mt-0.5">
                {settings.defaultCommissionPct}% ({formatMoney(10 * (settings.defaultCommissionPct / 100), settings.currencyCode)})
              </p>
              <p className="text-[10px] text-[#9CA3AF]">Per $10 sale</p>
            </div>
            <div className="p-3 rounded-xl bg-[#1A1F2B] border border-white/5">
              <p className="text-[10px] text-[#9CA3AF] uppercase font-semibold">Seller Receives</p>
              <p className="text-sm font-bold text-emerald-400 font-mono mt-0.5">
                {sellerSharePct}% ({formatMoney(10 * (sellerSharePct / 100), settings.currencyCode)})
              </p>
              <p className="text-[10px] text-[#9CA3AF]">Net seller payout</p>
            </div>
          </div>
        </section>

        {/* Access & Platform Controls */}
        <section className="p-5 sm:p-6 rounded-2xl bg-[#13161D] border border-white/10 space-y-3">
          <div className="flex items-center gap-2.5 mb-1">
            <div className="w-9 h-9 rounded-xl bg-blue-500/15 border border-blue-500/30 flex items-center justify-center text-blue-400 shrink-0">
              <Shield className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-white">Access & Storefront Controls</h2>
              <p className="text-[11px] text-[#9CA3AF]">Enable or pause core marketplace capabilities</p>
            </div>
          </div>

          <ToggleRow
            label="Auto-Approve Uploads"
            description="Publish new APK submissions live without manual queue review"
            checked={Boolean(settings.autoApproveUploads)}
            onChange={(v) => onUpdateSetting('autoApproveUploads', v)}
          />
          <ToggleRow
            label="Allow New Registrations"
            description="Let new buyers and developers sign up for accounts"
            checked={Boolean(settings.allowNewRegistrations)}
            onChange={(v) => onUpdateSetting('allowNewRegistrations', v)}
          />
          <ToggleRow
            label="Require Email Verification"
            description="Require verified emails before purchasing or publishing"
            checked={Boolean(settings.requireEmailVerification)}
            onChange={(v) => onUpdateSetting('requireEmailVerification', v)}
          />
          <ToggleRow
            label="Enable Seller Payouts"
            description="Allow sellers to submit new withdrawal requests"
            checked={Boolean(settings.enableSellerPayouts)}
            onChange={(v) => onUpdateSetting('enableSellerPayouts', v)}
          />
          <ToggleRow
            label="Enable Seller Subscriptions"
            description="Keep standard seller license plans open for new signups and renewals"
            checked={Boolean(settings.enableSellerSubscriptions)}
            onChange={(v) => onUpdateSetting('enableSellerSubscriptions', v)}
          />
          <ToggleRow
            label="Enable VIP Subscriptions"
            description="Keep VIP plans open for new activations and renewals"
            checked={Boolean(settings.enableVipSubscriptions)}
            onChange={(v) => onUpdateSetting('enableVipSubscriptions', v)}
          />
          <ToggleRow
            label="Auto Subscription Ender"
            description="Automatically end expired VIP memberships and Seller subscriptions"
            checked={Boolean(settings.autoEndExpiredSubscriptions)}
            onChange={(v) => onUpdateSetting('autoEndExpiredSubscriptions', v)}
          />
          <ToggleRow
            label="Maintenance Mode"
            description="Show maintenance notice while performing platform updates"
            checked={Boolean(settings.maintenanceMode)}
            onChange={(v) => onUpdateSetting('maintenanceMode', v)}
            accent="amber"
          />
        </section>

        {/* Communication & Bulk Actions */}
        <div className="space-y-6">
          <section className="p-5 sm:p-6 rounded-2xl bg-[#13161D] border border-white/10 space-y-4">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-purple-500/15 border border-purple-500/30 flex items-center justify-center text-purple-300 shrink-0">
                <Megaphone className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-white">Support & Store Notice</h2>
                <p className="text-[11px] text-[#9CA3AF]">Contact details and optional storefront announcement</p>
              </div>
            </div>

            <label className="block space-y-1.5 text-xs">
              <span className="font-semibold text-[#D1D5DB] flex items-center gap-1.5">
                <Mail className="w-3.5 h-3.5 text-blue-400" />
                Support Email
              </span>
              <input
                type="email"
                maxLength={120}
                value={settings.supportEmail ?? ''}
                onChange={(e) => onUpdateSetting('supportEmail', e.target.value)}
                placeholder="vortexsupport@gmail.com"
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#161A23] border border-white/10 focus:border-emerald-500 text-white text-xs outline-none"
              />
            </label>

            <label className="block space-y-1.5 text-xs">
              <span className="font-semibold text-[#D1D5DB]">Store Announcement Banner</span>
              <textarea
                rows={3}
                maxLength={240}
                value={settings.announcementBanner ?? ''}
                onChange={(e) => onUpdateSetting('announcementBanner', e.target.value)}
                placeholder="Optional notice displayed across the marketplace…"
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#161A23] border border-white/10 focus:border-emerald-500 text-white text-xs outline-none"
              />
            </label>
          </section>

          <section className="p-5 sm:p-6 rounded-2xl bg-[#13161D] border border-white/10 space-y-3">
            <h2 className="text-sm font-bold text-white">Bulk Platform Actions</h2>
            {actionStatus && (
              <div className="p-2.5 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-[11px] text-emerald-300 font-medium">
                {actionStatus}
              </div>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={processingBulk}
                onClick={onBulkApprovePending}
                className="py-2.5 px-3 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 text-emerald-300 text-xs font-bold transition-colors flex items-center justify-center gap-1.5"
              >
                {processingBulk ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                ) : (
                  <CheckSquare className="w-3.5 h-3.5 shrink-0" />
                )}
                <span>Approve All Pending</span>
              </button>
              <button
                type="button"
                disabled={processingBulk}
                onClick={onGrantVipToSellers}
                className="py-2.5 px-3 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/35 text-amber-300 text-xs font-bold transition-colors flex items-center justify-center gap-1.5"
              >
                <Crown className="w-3.5 h-3.5 shrink-0" />
                <span>Grant 1yr VIP to Sellers</span>
              </button>
            </div>
            <button
              type="button"
              onClick={onRefreshAll}
              className="w-full py-2.5 px-3 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-[#D1D5DB] text-xs font-semibold transition-colors flex items-center justify-center gap-1.5"
            >
              <RefreshCw className="w-3.5 h-3.5 shrink-0" />
              <span>Refresh All Marketplace Data</span>
            </button>

            {onWipeAllData && (
              <div className="pt-2 border-t border-white/10 space-y-2">
                {!confirmWipe ? (
                  <button
                    type="button"
                    disabled={processingBulk || wipingData}
                    onClick={() => setConfirmWipe(true)}
                    className="w-full py-2.5 px-3 rounded-xl bg-red-500/15 hover:bg-red-500/25 border border-red-500/35 text-red-300 text-xs font-bold transition-colors flex items-center justify-center gap-1.5"
                  >
                    <Trash2 className="w-3.5 h-3.5 shrink-0" />
                    <span>Wipe All Test Data (Start Official Fresh)</span>
                  </button>
                ) : (
                  <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/35 space-y-2.5">
                    <p className="text-[11px] text-red-200 leading-relaxed">
                      Confirm wiping all apps, studios, test users, orders, payouts, ads, chats, and stored APKs? Your Admin account &amp; settings remain intact.
                    </p>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={wipingData}
                        onClick={async () => {
                          setWipingData(true);
                          try {
                            await onWipeAllData();
                            setConfirmWipe(false);
                          } finally {
                            setWipingData(false);
                          }
                        }}
                        className="flex-1 py-2 px-3 rounded-lg bg-red-500 hover:bg-red-400 text-white text-xs font-bold flex items-center justify-center gap-1.5 disabled:opacity-60"
                      >
                        {wipingData ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
                        <span>{wipingData ? 'Wiping…' : 'Confirm Wipe'}</span>
                      </button>
                      <button
                        type="button"
                        disabled={wipingData}
                        onClick={() => setConfirmWipe(false)}
                        className="py-2 px-3 rounded-lg bg-white/5 hover:bg-white/10 text-xs font-semibold text-[#D1D5DB]"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </section>
        </div>
      </div>

      {/* Live Payment Gateways, Webhook & Admin OTP Email Readiness */}
      <section className="p-5 sm:p-6 rounded-2xl bg-[#13161D] border border-white/10 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400 shrink-0">
              <Zap className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-bold text-white truncate">
                Live Payment & Email OTP Readiness
              </h2>
              <p className="text-[11px] text-[#9CA3AF]">
                Server-side status only — API secrets stay hidden and protected
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void loadIntegrationStatus()}
            disabled={checkingIntegrations}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold text-[#D1D5DB] disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${checkingIntegrations ? 'animate-spin' : ''}`} />
            <span>{checkingIntegrations ? 'Checking…' : 'Check Status'}</span>
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {integrations.map((item) => (
            <div
              key={item.id}
              className={`p-3.5 rounded-xl border space-y-1.5 ${
                item.live
                  ? 'bg-emerald-500/10 border-emerald-500/30'
                  : 'bg-[#1A1F2B] border-white/10'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-white truncate">{item.label}</span>
                <span
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold uppercase shrink-0 ${
                    item.live
                      ? 'bg-emerald-500/20 text-emerald-300'
                      : 'bg-amber-500/15 text-amber-300'
                  }`}
                >
                  {item.live ? (
                    <CheckCircle2 className="w-3 h-3" />
                  ) : (
                    <AlertCircle className="w-3 h-3" />
                  )}
                  {item.badge}
                </span>
              </div>
              <p className="text-[11px] text-[#9CA3AF] leading-relaxed">{item.hint}</p>
            </div>
          ))}
          {integrations.length === 0 && (
            <p className="text-xs text-[#9CA3AF] col-span-full py-4 text-center">
              {checkingIntegrations ? 'Checking server integrations…' : 'No status data returned yet.'}
            </p>
          )}
        </div>

        {/* One-Click Copy: Base URL & Nexus StunPay Webhook URL */}
        <div className="pt-4 border-t border-white/10 grid grid-cols-1 lg:grid-cols-3 gap-3">
          {[
            {
              key: 'app_base',
              label: 'App Base URL',
              value: typeof window !== 'undefined' ? window.location.origin : '',
            },
            {
              key: 'nexus_webhook',
              label: 'Nexus StunPay Webhook URL',
              value:
                typeof window !== 'undefined'
                  ? `${window.location.origin}/api/payments/nexus/webhook`
                  : '/api/payments/nexus/webhook',
            },
            {
              key: 'nexus_base',
              label: 'Nexus StunPay API Base URL',
              value: 'https://nexus.stanyxpro.com',
            },
          ].map((entry) => {
            const isCopied = copiedKey === entry.key;
            return (
              <div
                key={entry.key}
                className="p-3 rounded-xl bg-[#0D0F13] border border-white/10 flex items-center justify-between gap-2.5 min-w-0"
              >
                <div className="min-w-0 space-y-0.5">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-[#9CA3AF] block">
                    {entry.label}
                  </span>
                  <p className="text-[11px] font-mono text-emerald-300 truncate">{entry.value}</p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleCopyText(entry.key, entry.value)}
                  className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold shrink-0 transition-colors ${
                    isCopied
                      ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300'
                      : 'bg-white/5 hover:bg-white/10 border-white/10 text-white'
                  }`}
                >
                  {isCopied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                  <span>{isCopied ? 'Copied' : 'Copy'}</span>
                </button>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
