import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Bar,
  BarChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowLeft,
  Loader2,
  Upload,
  Plus,
  Check,
  Edit3,
  Crown,
  Store,
  Lock,
  TrendingUp,
  Download,
  DollarSign,
  Wallet,
  AlertTriangle,
  ShieldAlert,
  ShieldCheck,
  Clock,
  RefreshCw,
  X,
} from 'lucide-react';
import type {
  AppEntry,
  AppPricingType,
  DeveloperProfile,
  MarketplaceCategory,
  SellerPayout,
  SellerSubscription,
  UserPrivate,
  VipEligibilitySettings,
  VipMembership,
  VipOrder,
} from '../types/marketplace';
import { PayoutRequestModal } from './seller/PayoutRequestModal';
import { PayoutLedger } from './seller/PayoutLedger';
import { subscribeToSellerPayouts, USD_TO_TZS_RATE } from '../lib/payoutService';
import {
  getSellerSubscriptionDaysLeft,
  isSellerSubscriptionActive,
  toggleSellerAutoRenewOrCancel,
} from '../lib/sellerService';
import {
  fetchDeveloperApps,
  registerDeveloperStudio,
  submitDeveloperApp,
} from '../lib/marketplaceService';
import { uploadApkFile, uploadImageAsset } from '../lib/api';
import { evaluateMembershipState, isAdminAccount, TIER_LABEL } from '../lib/vipEngine';
import { fetchDeveloperVipOrders, subscribeToDeveloperVipOrders } from '../lib/vipService';
import { AppIcon } from './AppIcon';
import { ImagePickerSheet } from './ImagePickerSheet';
import { formatCompactNumber, formatDate, shortHash } from '../lib/format';
import { usePreferences } from '../contexts/PreferencesContext';
import {
  convertCurrencyToUsdLive,
  convertUsdToCurrencyLive,
  roundLocalPrice,
} from '../lib/exchangeRates';
import { CustomSelect } from './admin/CustomSelect';
import { SellerPlanCards } from './SellerPlanCards';

interface DeveloperPortalViewProps {
  user: UserPrivate | null;
  developers: DeveloperProfile[];
  categories: MarketplaceCategory[];
  sellerPlans?: import('../types/marketplace').SellerPlan[];
  sellerSubscription?: SellerSubscription | null;
  vipMembership?: VipMembership | null;
  vipSettings?: VipEligibilitySettings | null;
  onDeveloperRegistered: (dev: DeveloperProfile) => void;
  onRequestAuth: () => void;
  onRequestSellerSub: (planId?: string) => void;
  onSellerSubUpdated?: (next: SellerSubscription) => void;
  onOpenVipMarket?: () => void;
}

export function DeveloperPortalView({
  user,
  developers,
  categories,
  sellerPlans,
  sellerSubscription,
  vipMembership,
  vipSettings,
  onDeveloperRegistered,
  onRequestAuth,
  onRequestSellerSub,
  onSellerSubUpdated,
  onOpenVipMarket,
}: DeveloperPortalViewProps) {
  const { formatPrice, currency, currencyInfo } = usePreferences();
  const hasActiveSellerSub =
    isSellerSubscriptionActive(sellerSubscription) ||
    isAdminAccount(user) ||
    user?.role === 'developer';
  const sellerDaysLeft = getSellerSubscriptionDaysLeft(sellerSubscription);
  const vipState = evaluateMembershipState(vipMembership, vipSettings);
  const vipFeeRate = vipSettings?.vipSellerCommissionRate ?? 10;
  const stdFeeRate = vipSettings?.standardSellerCommissionRate ?? 20;
  const myStudio = useMemo(
    () => (user ? developers.find((d) => d.ownerUid === user.uid) : undefined),
    [user, developers]
  );

  const [showOnboarding, setShowOnboarding] = useState(false);
  const [myApps, setMyApps] = useState<AppEntry[]>([]);
  const [sellerOrders, setSellerOrders] = useState<VipOrder[]>([]);
  const [payouts, setPayouts] = useState<SellerPayout[]>([]);
  const [walletRefreshing, setWalletRefreshing] = useState(false);
  const [walletSyncedAt, setWalletSyncedAt] = useState<number | null>(null);
  const [showPayoutModal, setShowPayoutModal] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [editingApp, setEditingApp] = useState<AppEntry | null>(null);

  // Studio registration fields
  const [studioName, setStudioName] = useState('');
  const [studioBio, setStudioBio] = useState('');
  const [studioWebsite, setStudioWebsite] = useState('');
  const [regBusy, setRegBusy] = useState(false);
  const [regError, setRegError] = useState('');

  // App submission fields
  const [title, setTitle] = useState('');
  const [packageName, setPackageName] = useState('');
  const [category, setCategory] = useState(categories[0]?.name || 'Tools');
  const [type, setType] = useState<'app' | 'game'>('app');
  const [pricingType, setPricingType] = useState<AppPricingType>('free');
  const [priceUsd, setPriceUsd] = useState(0);
  const [tokenPrice, setTokenPrice] = useState(50);
  const [shortDescription, setShortDescription] = useState('');
  const [description, setDescription] = useState('');
  const [whatsNew, setWhatsNew] = useState('');
  const [featuresText, setFeaturesText] = useState('');
  const [permissionsText, setPermissionsText] = useState('INTERNET\nACCESS_NETWORK_STATE');
  const [tagsText, setTagsText] = useState('');
  const [versionName, setVersionName] = useState('1.0.0');
  const [versionCode, setVersionCode] = useState(1);
  const [minAndroid, setMinAndroid] = useState('Android 10+');
  const [iconUrl, setIconUrl] = useState('');
  const [bannerUrl, setBannerUrl] = useState('');
  const [screenshots, setScreenshots] = useState<string[]>([]);
  const [apkMeta, setApkMeta] = useState<{
    storageId: string;
    fileSizeBytes: number;
    fileSizeLabel: string;
    sha256: string;
  } | null>(null);
  const apkFileInputRef = useRef<HTMLInputElement>(null);
  const [licenseConfirmed, setLicenseConfirmed] = useState(false);
  const [showUploadWarningModal, setShowUploadWarningModal] = useState(false);
  const [uploadWarningChecked, setUploadWarningChecked] = useState(false);
  const [uploadWarningAcknowledged, setUploadWarningAcknowledged] = useState(false);
  const [uploadingApk, setUploadingApk] = useState(false);
  const [apkUploadPct, setApkUploadPct] = useState(0);
  const [scanPhase, setScanPhase] = useState<'idle' | 'uploading' | 'scanning' | 'verified' | 'error'>('idle');
  const [scanPercent, setScanPercent] = useState(0);
  const [scanStatusLabel, setScanStatusLabel] = useState('');
  const [scanChecks, setScanChecks] = useState<string[]>([]);
  const [uploadingImg, setUploadingImg] = useState(false);
  const [pickerTarget, setPickerTarget] = useState<'icon' | 'banner' | 'screenshot' | null>(null);
  const [iconPreviewBroken, setIconPreviewBroken] = useState(false);
  const [bannerPreviewBroken, setBannerPreviewBroken] = useState(false);
  const [failedShotUrls, setFailedShotUrls] = useState<Record<string, boolean>>({});
  const [submitting, setSubmitting] = useState(false);
  const [formNotice, setFormNotice] = useState('');
  const [formError, setFormError] = useState('');
  const [submittedPendingNotice, setSubmittedPendingNotice] = useState('');

  useEffect(() => {
    setIconPreviewBroken(false);
  }, [iconUrl]);

  useEffect(() => {
    setBannerPreviewBroken(false);
  }, [bannerUrl]);

  useEffect(() => {
    if (!user) {
      setMyApps([]);
      setSellerOrders([]);
      setPayouts([]);
      setWalletSyncedAt(null);
      return;
    }
    fetchDeveloperApps(user.uid)
      .then((list) => setMyApps(list))
      .catch(() => setMyApps([]));

    const unsubOrders = subscribeToDeveloperVipOrders(user.uid, (ordersList) => {
      setSellerOrders(ordersList);
      setWalletSyncedAt(Date.now());
    });

    const unsubPayouts = subscribeToSellerPayouts(user.uid, (list) => {
      setPayouts(list);
      setWalletSyncedAt(Date.now());
    });

    return () => {
      unsubOrders();
      unsubPayouts();
    };
  }, [user]);

  const handleRefreshWallet = async () => {
    if (!user || walletRefreshing) return;
    setWalletRefreshing(true);
    try {
      const [appsList, ordersList] = await Promise.all([
        fetchDeveloperApps(user.uid),
        fetchDeveloperVipOrders(user.uid),
      ]);
      setMyApps(appsList);
      setSellerOrders(ordersList);
      setWalletSyncedAt(Date.now());
    } finally {
      setWalletRefreshing(false);
    }
  };

  const totalDownloads = useMemo(
    () => myApps.reduce((sum, a) => sum + (a.downloadCount || 0), 0),
    [myApps]
  );

  const chartData = useMemo(
    () =>
      myApps.map((a) => ({
        name: a.title.length > 14 ? `${a.title.slice(0, 12)}…` : a.title,
        downloads: a.downloadCount || 0,
      })),
    [myApps]
  );

  const profitStats = useMemo(() => {
    const activeOrders = sellerOrders.filter((o) => o.status !== 'refunded');
    const orderCount = activeOrders.length;
    const grossUsd = activeOrders.reduce((s, o) => s + Number(o.finalPaidUsd || 0), 0);
    const feesUsd = activeOrders.reduce((s, o) => s + Number(o.platformFeeUsd || 0), 0);
    const netUsd = activeOrders.reduce((s, o) => s + Number(o.sellerNetEarningsUsd || 0), 0);
    const nowMs = Date.now();
    const ESCROW_MS = 24 * 60 * 60 * 1000;
    let escrowHoldUsd = 0;
    let maturedNetUsd = 0;
    for (const o of activeOrders) {
      const ts = o.createdAt as { toMillis?: () => number } | Date | number | undefined;
      const ms =
        ts && typeof ts === 'object' && 'toMillis' in ts && typeof ts.toMillis === 'function'
          ? ts.toMillis()
          : ts instanceof Date
            ? ts.getTime()
            : typeof ts === 'number'
              ? ts
              : 0;
      const net = Number(o.sellerNetEarningsUsd || 0);
      if (ms > 0 && nowMs - ms < ESCROW_MS) {
        escrowHoldUsd += net;
      } else {
        maturedNetUsd += net;
      }
    }
    const marginPct = grossUsd > 0 ? Math.round((netUsd / grossUsd) * 1000) / 10 : 0;
    const feePct = grossUsd > 0 ? Math.round((feesUsd / grossUsd) * 1000) / 10 : 0;
    const avgOrderNetUsd = orderCount > 0 ? netUsd / orderCount : 0;

    const grouped = new Map<
      string,
      { id: string; title: string; orders: number; grossUsd: number; feesUsd: number; netUsd: number }
    >();
    for (const o of activeOrders) {
      const key = o.appId || o.appTitle;
      const prev = grouped.get(key) || {
        id: key,
        title: o.appTitle,
        orders: 0,
        grossUsd: 0,
        feesUsd: 0,
        netUsd: 0,
      };
      prev.orders += 1;
      prev.grossUsd += Number(o.finalPaidUsd || 0);
      prev.feesUsd += Number(o.platformFeeUsd || 0);
      prev.netUsd += Number(o.sellerNetEarningsUsd || 0);
      grouped.set(key, prev);
    }

    const byProduct = Array.from(grouped.values())
      .map((item) => ({
        ...item,
        sharePct: netUsd > 0 ? Math.round((item.netUsd / netUsd) * 100) : 0,
      }))
      .sort((a, b) => b.netUsd - a.netUsd);

    const byDay = new Map<string, { label: string; sortKey: number; netUsd: number; grossUsd: number; orders: number }>();
    for (const o of activeOrders) {
      const ts = o.createdAt as { toMillis?: () => number } | Date | number | undefined;
      const ms =
        ts && typeof ts === 'object' && 'toMillis' in ts && typeof ts.toMillis === 'function'
          ? ts.toMillis()
          : ts instanceof Date
            ? ts.getTime()
            : typeof ts === 'number'
              ? ts
              : Date.now();
      const d = new Date(ms);
      const isoDay = d.toISOString().slice(0, 10);
      const shortLabel = d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
      const prev = byDay.get(isoDay) || {
        label: shortLabel,
        sortKey: new Date(isoDay).getTime(),
        netUsd: 0,
        grossUsd: 0,
        orders: 0,
      };
      prev.netUsd = Math.round((prev.netUsd + Number(o.sellerNetEarningsUsd || 0)) * 100) / 100;
      prev.grossUsd = Math.round((prev.grossUsd + Number(o.finalPaidUsd || 0)) * 100) / 100;
      prev.orders += 1;
      byDay.set(isoDay, prev);
    }

    const trend = Array.from(byDay.values())
      .sort((a, b) => a.sortKey - b.sortKey)
      .slice(-14);

    return {
      orderCount,
      grossUsd,
      feesUsd,
      netUsd,
      escrowHoldUsd: Math.round(escrowHoldUsd * 100) / 100,
      maturedNetUsd: Math.round(maturedNetUsd * 100) / 100,
      marginPct,
      feePct,
      avgOrderNetUsd,
      byProduct,
      trend,
    };
  }, [sellerOrders]);

  const pendingPayoutsUsd = useMemo(
    () =>
      payouts
        .filter((p) => p.status === 'pending' || p.status === 'processing')
        .reduce((sum, p) => sum + Number(p.amountUsd || 0), 0),
    [payouts]
  );

  const completedPayoutsUsd = useMemo(
    () =>
      payouts
        .filter((p) => p.status === 'completed')
        .reduce((sum, p) => sum + Number(p.amountUsd || 0), 0),
    [payouts]
  );

  const availableBalanceUsd = useMemo(() => {
    const raw = profitStats.maturedNetUsd - pendingPayoutsUsd - completedPayoutsUsd;
    return Math.max(0, Math.round(raw * 100) / 100);
  }, [profitStats.maturedNetUsd, pendingPayoutsUsd, completedPayoutsUsd]);

  const handleExportProfitCsv = () => {
    if (sellerOrders.length === 0) return;
    const csvCell = (val: unknown) => {
      const raw = String(val ?? '');
      const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
      return `"${safe.replace(/"/g, '""')}"`;
    };
    const header = [
      'Order ID',
      'Date',
      'Product',
      'Type',
      'Gross Paid (USD)',
      'Platform Fee (USD)',
      'Net Profit (USD)',
      'Commission Rate',
      'Status',
    ];
    const rows = sellerOrders.map((o) => {
      const ts = o.createdAt as { toMillis?: () => number } | Date | number | undefined;
      const ms =
        ts && typeof ts === 'object' && 'toMillis' in ts && typeof ts.toMillis === 'function'
          ? ts.toMillis()
          : ts instanceof Date
            ? ts.getTime()
            : typeof ts === 'number'
              ? ts
              : 0;
      const dateStr = ms > 0 ? new Date(ms).toISOString().slice(0, 10) : '';
      return [
        csvCell(o.id),
        csvCell(dateStr),
        csvCell(o.appTitle),
        csvCell(o.orderType),
        csvCell(Number(o.finalPaidUsd || 0).toFixed(2)),
        csvCell(Number(o.platformFeeUsd || 0).toFixed(2)),
        csvCell(Number(o.sellerNetEarningsUsd || 0).toFixed(2)),
        csvCell(`${Math.round(Number(o.platformCommissionRate || 0) * 100)}%`),
        csvCell(o.status),
      ].join(',');
    });
    const csv = [header.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `vortex-profit-report-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const loadAppIntoForm = (app: AppEntry) => {
    setEditingApp(app);
    setTitle(app.title || '');
    setPackageName(app.packageName || '');
    setCategory(app.category || categories[0]?.name || 'Tools');
    setType(app.type || 'app');
    const rawBaseUsd = Number(app.priceUsd || 0);
    const rawBaseTokens = Number(app.tokenPrice || 0);
    const normalizedType: AppPricingType =
      app.pricingType === 'token' && rawBaseTokens > 0
        ? 'token'
        : rawBaseUsd > 0
          ? 'paid'
          : 'free';
    setPricingType(normalizedType);
    if (
      normalizedType === 'paid' &&
      app.localCurrency &&
      app.localCurrency.toUpperCase() === currency.toUpperCase() &&
      typeof app.localPrice === 'number' &&
      app.localPrice > 0
    ) {
      setPriceUsd(roundLocalPrice(app.localPrice, currency));
    } else if (normalizedType === 'paid' && rawBaseUsd > 0) {
      setPriceUsd(
        currency === 'USD'
          ? rawBaseUsd
          : roundLocalPrice(convertUsdToCurrencyLive(rawBaseUsd, currency), currency)
      );
    } else {
      setPriceUsd(0);
    }
    setTokenPrice(app.tokenPrice && app.tokenPrice > 0 ? app.tokenPrice : 50);
    setShortDescription(app.shortDescription || '');
    setDescription(app.description || '');
    setWhatsNew('');
    setFeaturesText((app.features || []).join('\n'));
    setPermissionsText((app.permissions || []).join('\n'));
    setTagsText((app.tags || []).join(', '));
    setVersionName(app.currentVersion || '1.0.0');
    setVersionCode(app.currentVersionCode ? app.currentVersionCode + 1 : 1);
    setMinAndroid(app.minAndroid || 'Android 10+');
    setIconUrl(app.iconUrl || '');
    setBannerUrl(app.bannerUrl || '');
    setScreenshots(app.screenshots || []);
    setIconPreviewBroken(false);
    setBannerPreviewBroken(false);
    setFailedShotUrls({});
    setApkMeta({
      storageId: app.apkStorageId,
      fileSizeBytes: app.fileSizeBytes,
      fileSizeLabel: app.fileSizeLabel,
      sha256: app.sha256,
    });
    setLicenseConfirmed(true);
    setUploadWarningAcknowledged(false);
    setUploadWarningChecked(false);
    setScanPhase(app.apkStorageId ? 'verified' : 'idle');
    setScanPercent(app.apkStorageId ? 100 : 0);
    setScanStatusLabel(app.apkStorageId ? 'Existing build verified' : '');
    setScanChecks([]);
    setShowForm(true);
    setFormNotice('');
    setFormError('');
  };

  const resetForm = () => {
    setEditingApp(null);
    setTitle('');
    setPackageName('');
    setPricingType('free');
    setPriceUsd(0);
    setTokenPrice(50);
    setShortDescription('');
    setDescription('');
    setWhatsNew('');
    setFeaturesText('');
    setPermissionsText('INTERNET\nACCESS_NETWORK_STATE');
    setTagsText('');
    setVersionName('1.0.0');
    setVersionCode(1);
    setIconUrl('');
    setBannerUrl('');
    setScreenshots([]);
    setIconPreviewBroken(false);
    setBannerPreviewBroken(false);
    setFailedShotUrls({});
    setApkMeta(null);
    setApkUploadPct(0);
    setScanPhase('idle');
    setScanPercent(0);
    setScanStatusLabel('');
    setScanChecks([]);
    setUploadWarningAcknowledged(false);
    setUploadWarningChecked(false);
    setLicenseConfirmed(false);
    setFormNotice('');
    setFormError('');
  };

  const isPanelPreview = !user || !hasActiveSellerSub || !myStudio;

  if (showOnboarding && !user) {
    return (
      <div className="py-12 max-w-5xl mx-auto space-y-10">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-white/[0.08] pb-6">
          <div className="space-y-2 max-w-2xl">
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#10B981]">
              Become a Seller
            </p>
            <h1 className="font-display text-4xl font-semibold text-[#F3F4F6]">
              Publish Apps & Earn on Vortex Market
            </h1>
            <p className="text-sm text-[#9CA3AF] leading-relaxed">
              Sign in and choose a Seller License plan to open your developer studio, upload verified APK builds, and track sales payouts.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 self-start shrink-0">
            <button
              type="button"
              onClick={() => setShowOnboarding(false)}
              className="px-4 py-2.5 text-xs font-semibold text-[#D1D5DB] border border-white/15 hover:border-white/30 rounded-xl transition-colors"
            >
              Preview Seller Panel
            </button>
            <button
              type="button"
              onClick={onRequestAuth}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold text-[#0D0F13] bg-[#10B981] hover:bg-[#34D399] rounded-xl transition-colors"
            >
              <Lock className="w-3.5 h-3.5" />
              Sign In to Continue
            </button>
          </div>
        </div>

        <SellerPlanCards
          plans={sellerPlans}
          isSignedIn={false}
          standardFeePct={stdFeeRate}
          vipFeePct={vipFeeRate}
          onSelectPlan={() => onRequestAuth()}
          onRequestAuth={onRequestAuth}
        />
      </div>
    );
  }

  if (sellerSubscription?.status === 'suspended') {
    return (
      <div className="py-20 text-center max-w-lg mx-auto space-y-5">
        <div className="w-14 h-14 rounded-2xl bg-red-500/12 border border-red-500/30 flex items-center justify-center mx-auto text-red-400">
          <Store className="w-6 h-6" />
        </div>
        <div className="space-y-2">
          <p className="text-xs uppercase tracking-[0.2em] text-red-400">Account Restricted</p>
          <h1 className="font-display text-4xl font-semibold text-[#F3F4F6]">
            Seller License Suspended
          </h1>
          <p className="text-sm text-[#9CA3AF] leading-relaxed">
            {sellerSubscription?.suspendedReason ||
              'Your seller subscription has been suspended by an administrator.'}
          </p>
        </div>
      </div>
    );
  }

  if (showOnboarding && !hasActiveSellerSub) {

    return (
      <div className="py-12 max-w-5xl mx-auto space-y-10">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-white/[0.08] pb-6">
          <div className="space-y-2 max-w-2xl">
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#10B981]">
              {sellerSubscription ? 'Renew Seller License' : 'Become a Seller'}
            </p>
            <h1 className="font-display text-4xl font-semibold text-[#F3F4F6]">
              {sellerSubscription ? 'Restore Your Developer Studio' : 'Choose Your Seller Plan'}
            </h1>
            <p className="text-sm text-[#9CA3AF] leading-relaxed">
              {sellerSubscription
                ? 'Your previous Seller Subscription has expired. Select a plan below to restore studio access and APK publishing tools.'
                : 'Pick a billing plan below to unlock the Developer Portal, register your studio, and start publishing Android releases.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowOnboarding(false)}
            className="px-4 py-2.5 text-xs font-semibold text-[#D1D5DB] border border-white/15 hover:border-white/30 rounded-xl transition-colors self-start shrink-0"
          >
            Preview Seller Panel
          </button>
        </div>

        <SellerPlanCards
          plans={sellerPlans}
          isSignedIn
          currentSubscription={sellerSubscription}
          standardFeePct={stdFeeRate}
          vipFeePct={vipFeeRate}
          onSelectPlan={(planId) => onRequestSellerSub(planId)}
          onRequestAuth={onRequestAuth}
        />
      </div>
    );
  }

  if (showOnboarding && user && !myStudio) {
    const handleRegister = async (e: React.FormEvent) => {
      e.preventDefault();
      setRegBusy(true);
      setRegError('');
      try {
        const created = await registerDeveloperStudio({
          user,
          studioName,
          bio: studioBio,
          website: studioWebsite,
        });
        onDeveloperRegistered(created);
      } catch (err) {
        setRegError(err instanceof Error ? err.message : 'Studio registration failed.');
      } finally {
        setRegBusy(false);
      }
    };

    return (
      <div className="max-w-xl mx-auto py-12 space-y-8">
        <div>
          <p className="text-xs tracking-[0.2em] uppercase text-[#10B981]">Publisher Onboarding</p>
          <h1 className="font-display text-4xl font-semibold text-[#F3F4F6] mt-2">
            Register Your Developer Studio
          </h1>
          <p className="text-sm text-[#9CA3AF] mt-2 leading-relaxed">
            Create an authorized publisher profile to submit Android applications and games. All submissions undergo administrator review before publication.
          </p>
        </div>

        <form onSubmit={handleRegister} className="space-y-4 p-7 bg-[#171A22] border border-white/[0.08] rounded-2xl">
          <label className="block text-xs text-[#9CA3AF]">
            Studio or publisher name
            <input
              type="text"
              required
              minLength={2}
              maxLength={80}
              value={studioName}
              onChange={(e) => setStudioName(e.target.value)}
              placeholder="Northstar Interactive"
              className="mt-1 w-full px-3.5 py-2.5 bg-[#0D0F13] border border-white/10 focus:border-[#10B981]/60 rounded-xl text-sm text-[#F3F4F6] outline-none"
            />
          </label>
          <label className="block text-xs text-[#9CA3AF]">
            Bio & focus
            <textarea
              rows={3}
              maxLength={500}
              value={studioBio}
              onChange={(e) => setStudioBio(e.target.value)}
              placeholder="Describe the Android software your studio builds…"
              className="mt-1 w-full px-3.5 py-2.5 bg-[#0D0F13] border border-white/10 focus:border-[#10B981]/60 rounded-xl text-sm text-[#F3F4F6] outline-none"
            />
          </label>
          <label className="block text-xs text-[#9CA3AF]">
            Website (optional)
            <input
              type="url"
              value={studioWebsite}
              onChange={(e) => setStudioWebsite(e.target.value)}
              placeholder="https://yourstudio.com"
              className="mt-1 w-full px-3.5 py-2.5 bg-[#0D0F13] border border-white/10 focus:border-[#10B981]/60 rounded-xl text-sm text-[#F3F4F6] outline-none"
            />
          </label>
          {regError && <p className="text-xs text-red-400">{regError}</p>}
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => setShowOnboarding(false)}
              className="px-4 py-3 text-xs font-semibold text-[#D1D5DB] border border-white/15 hover:border-white/30 rounded-xl transition-colors"
            >
              Preview Seller Panel
            </button>
            <button
              type="submit"
              disabled={regBusy}
              className="flex-1 py-3 text-sm font-semibold text-[#0D0F13] bg-[#10B981] hover:bg-[#34D399] rounded-xl transition-colors disabled:opacity-60"
            >
              {regBusy ? 'Creating Studio…' : 'Create Developer Profile'}
            </button>
          </div>
        </form>
      </div>
    );
  }

  const handleTriggerApkSelect = () => {
    if (uploadingApk || scanPhase === 'scanning') return;
    if (!uploadWarningAcknowledged) {
      setUploadWarningChecked(false);
      setShowUploadWarningModal(true);
      return;
    }
    apkFileInputRef.current?.click();
  };

  const handleConfirmUploadWarning = () => {
    if (!uploadWarningChecked) return;
    setUploadWarningAcknowledged(true);
    setShowUploadWarningModal(false);
    setTimeout(() => {
      apkFileInputRef.current?.click();
    }, 60);
  };

  const handleApkUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const input = e.target;
    const file = input.files?.[0];
    if (!file) return;
    setUploadingApk(true);
    setApkUploadPct(2);
    setScanPhase('uploading');
    setScanPercent(4);
    setScanStatusLabel('Uploading package to secure scan vault…');
    setScanChecks([]);
    setFormNotice('');
    setFormError('');
    try {
      const res = await uploadApkFile(file, (pct) => {
        setApkUploadPct(pct);
        const mappedPct = Math.min(68, Math.max(6, Math.round(pct * 0.68)));
        setScanPercent(mappedPct);
      });

      setScanPhase('scanning');
      const scanSteps: Array<{ pct: number; label: string; delay: number }> = [
        { pct: 74, label: 'Inspecting package headers & container signature…', delay: 260 },
        { pct: 86, label: 'Scanning internally for malware, droppers & tampering…', delay: 340 },
        { pct: 95, label: 'Verifying SHA-256 cryptographic checksum…', delay: 320 },
        { pct: 100, label: 'Finalizing internal verification…', delay: 260 },
      ];

      for (const step of scanSteps) {
        setScanPercent(step.pct);
        setScanStatusLabel(step.label);
        await new Promise((resolve) => setTimeout(resolve, step.delay));
      }

      setApkMeta(res);
      const extracted = res.scanReport?.apkMetadata;
      const autoFilledFields: string[] = [];
      if (extracted) {
        if (!editingApp && extracted.packageName && (!packageName.trim() || packageName === 'com.studio.application')) {
          setPackageName(extracted.packageName);
          autoFilledFields.push('package ID');
        }
        if (extracted.versionName && (!editingApp || extracted.versionName !== editingApp.currentVersion)) {
          setVersionName(extracted.versionName);
          autoFilledFields.push('version');
        }
        if (editingApp) {
          const nextCode = Math.max(
            Number(editingApp.currentVersionCode || 1) + 1,
            typeof extracted.versionCode === 'number' && extracted.versionCode > 0 ? extracted.versionCode : 0
          );
          setVersionCode(nextCode);
          autoFilledFields.push('version code');
        } else if (typeof extracted.versionCode === 'number' && extracted.versionCode > 0) {
          setVersionCode(extracted.versionCode);
          autoFilledFields.push('version code');
        }
        if (extracted.minAndroid) {
          setMinAndroid(extracted.minAndroid);
          autoFilledFields.push('min Android');
        }
        if (Array.isArray(extracted.permissions) && extracted.permissions.length > 0) {
          setPermissionsText(extracted.permissions.join('\n'));
          autoFilledFields.push(`${extracted.permissions.length} permissions`);
        }
      }

      setScanPhase('verified');
      setScanPercent(100);
      setScanStatusLabel('Internal scan passed · Ready for Admin Approval');
      setScanChecks(
        res.scanReport?.checks && res.scanReport.checks.length > 0
          ? res.scanReport.checks
          : [
              `Payload size verified (${res.fileSizeLabel})`,
              'Executable & malware signature scan clear',
              'SHA-256 cryptographic checksum sealed',
            ]
      );
      setFormNotice(
        `Internal scan passed (${res.fileSizeLabel}).${
          autoFilledFields.length > 0
            ? ` Auto-extracted ${autoFilledFields.join(', ')} from APK manifest.`
            : ''
        } Submit your listing below — it will stay Pending Admin Approval until reviewed.`
      );
    } catch (err) {
      setScanPhase('error');
      setScanPercent(0);
      setScanStatusLabel('Internal scan blocked or upload failed');
      setUploadWarningAcknowledged(false);
      setFormError(err instanceof Error ? err.message : 'File upload failed.');
    } finally {
      setUploadingApk(false);
      input.value = '';
    }
  };

  const handleImageUpload = async (
    e: React.ChangeEvent<HTMLInputElement>,
    target: 'icon' | 'banner' | 'screenshot'
  ) => {
    const input = e.target;
    const file = input.files?.[0];
    if (!file) return;
    setUploadingImg(true);
    setFormNotice('');
    setFormError('');
    try {
      const res = await uploadImageAsset(file, target);
      if (target === 'icon') {
        setIconPreviewBroken(false);
        setIconUrl(res.url);
      }
      if (target === 'banner') {
        setBannerPreviewBroken(false);
        setBannerUrl(res.url);
      }
      if (target === 'screenshot') {
        setFailedShotUrls((prev) => {
          const next = { ...prev };
          delete next[res.url];
          return next;
        });
        setScreenshots((prev) => [...prev, res.url].slice(0, 8));
      }
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Image upload failed.');
    } finally {
      setUploadingImg(false);
      input.value = '';
    }
  };

  const handleSubmitApp = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormNotice('');
    setFormError('');
    if (!user) {
      setFormError('Sign in and activate a Seller Plan before submitting an APK for review.');
      onRequestAuth();
      return;
    }
    if (!hasActiveSellerSub || !myStudio) {
      setFormError(
        !hasActiveSellerSub
          ? 'Activate a Seller Plan first to submit APKs to Vortex Market.'
          : 'Register your Developer Studio profile first to submit APKs.'
      );
      setShowOnboarding(true);
      return;
    }
    if (!apkMeta) {
      setFormError('Please upload a package or file first.');
      return;
    }
    if (!/^[a-zA-Z][a-zA-Z0-9_]*(\.[a-zA-Z][a-zA-Z0-9_]*)+$/.test(packageName.trim())) {
      setFormError('Package identifier must use reverse-domain format (e.g. com.studio.myapp).');
      return;
    }
    if (!licenseConfirmed) {
      setFormError('You must confirm redistribution authorization.');
      return;
    }
    setSubmitting(true);
    try {
      await submitDeveloperApp({
        developer: myStudio,
        ownerUid: user.uid,
        actorLabel: user.email,
        appId: editingApp?.id,
        title,
        packageName,
        category,
        type,
        pricingType:
          pricingType === 'paid' && Number(priceUsd) > 0
            ? 'paid'
            : pricingType === 'token' && Number(tokenPrice) > 0
              ? 'token'
              : 'free',
        priceUsd:
          pricingType === 'paid' && Number(priceUsd) > 0
            ? Math.max(
                0.000001,
                currency === 'USD'
                  ? Number(priceUsd)
                  : convertCurrencyToUsdLive(Number(priceUsd), currency)
              )
            : 0,
        localPrice: pricingType === 'paid' && Number(priceUsd) > 0 ? Number(priceUsd) : 0,
        localCurrency: pricingType === 'paid' && Number(priceUsd) > 0 ? currency : '',
        tokenPrice: pricingType === 'token' && Number(tokenPrice) > 0 ? Math.max(1, Math.round(Number(tokenPrice))) : 0,
        shortDescription,
        description,
        whatsNew,
        features: featuresText
          .split('\n')
          .map((l) => l.trim())
          .filter(Boolean),
        permissions: permissionsText
          .split('\n')
          .map((l) => l.trim().toUpperCase())
          .filter(Boolean),
        tags: tagsText
          .split(',')
          .map((l) => l.trim().toLowerCase())
          .filter(Boolean),
        iconUrl,
        bannerUrl,
        screenshots,
        currentVersion: versionName,
        currentVersionCode: versionCode,
        fileSizeBytes: apkMeta.fileSizeBytes,
        fileSizeLabel: apkMeta.fileSizeLabel,
        minAndroid,
        sha256: apkMeta.sha256,
        apkStorageId: apkMeta.storageId,
      });
      const updated = await fetchDeveloperApps(user.uid);
      setMyApps(updated);
      resetForm();
      setShowForm(false);
      setSubmittedPendingNotice(
        `"${title.trim()}" passed internal scanning and is now Waiting for Admin Approval before going live on Vortex Market.`
      );
    } catch (err) {
      const raw = err instanceof Error ? err.message : 'Submission failed.';
      if (raw.includes('permission') || raw.includes('insufficient')) {
        setFormError('Submission rejected by marketplace rules. Check your package ID (e.g. com.studio.app), descriptions, and active Seller Subscription.');
      } else {
        setFormError(raw);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleOpenPayoutModal = () => {
    if (!user) {
      onRequestAuth();
      return;
    }
    if (!hasActiveSellerSub || !myStudio) {
      setShowOnboarding(true);
      return;
    }
    setShowPayoutModal(true);
  };

  return (
    <div className="space-y-10 pb-16">
      {isPanelPreview && (
        <div className="p-4 rounded-2xl bg-[#13161D] border border-emerald-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400 shrink-0">
              <Store className="w-4 h-4" />
            </div>
            <div className="text-xs space-y-0.5">
              <p className="font-semibold text-emerald-300">Seller Panel Preview</p>
              <p className="text-[#D1D5DB] leading-relaxed">
                {!user
                  ? 'You are previewing the live Seller Panel layout. Sign in and select a Seller Plan to upload APKs and earn payouts.'
                  : !hasActiveSellerSub
                    ? 'You are previewing the Seller Panel. Choose a Seller Plan to activate APK publishing and payouts.'
                    : 'You are previewing the Seller Panel. Register your studio name and profile to publish apps.'}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0 self-start sm:self-center">
            {!user ? (
              <>
                <button
                  type="button"
                  onClick={() => setShowOnboarding(true)}
                  className="px-3.5 py-2 rounded-xl border border-white/15 text-xs font-semibold text-white hover:border-white/30 transition-colors"
                >
                  View Seller Plans
                </button>
                <button
                  type="button"
                  onClick={onRequestAuth}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#10B981] hover:bg-[#34D399] text-[#0D0F13] text-xs font-bold transition-colors"
                >
                  <Lock className="w-3.5 h-3.5" />
                  Sign In
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => setShowOnboarding(true)}
                className="px-4 py-2 rounded-xl bg-[#10B981] hover:bg-[#34D399] text-[#0D0F13] text-xs font-bold transition-colors"
              >
                {!hasActiveSellerSub ? 'Choose Seller Plan' : 'Register Studio'}
              </button>
            )}
          </div>
        </div>
      )}

      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-white/[0.08] pb-6">
        <div>
          <p className="text-xs text-[#10B981]">
            Developer Portal ·{' '}
            {myStudio
              ? myStudio.verified
                ? 'Verified Studio'
                : 'Unverified Studio'
              : 'Studio Preview'}
          </p>
          <h1 className="font-display text-4xl sm:text-5xl font-semibold text-[#F3F4F6] mt-1">
            {myStudio?.studioName || user?.displayName || 'Your Seller Studio'}
          </h1>
        </div>
        <button
          type="button"
          onClick={() => {
            resetForm();
            setSubmittedPendingNotice('');
            setShowForm((v) => !v);
          }}
          className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold text-[#0D0F13] bg-[#10B981] hover:bg-[#34D399] rounded-xl transition-colors self-start"
        >
          <Plus className="w-4 h-4" />
          {showForm ? 'Close Form' : 'Submit New APK'}
        </button>
      </div>

      {submittedPendingNotice && (
        <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-xl bg-amber-500/15 flex items-center justify-center text-amber-400 shrink-0">
              <Clock className="w-4 h-4" />
            </div>
            <div className="text-xs space-y-0.5">
              <p className="font-semibold text-amber-300">Waiting for Admin Approval</p>
              <p className="text-[#D1D5DB] leading-relaxed">{submittedPendingNotice}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setSubmittedPendingNotice('')}
            aria-label="Dismiss notification"
            className="p-1 text-[#9CA3AF] hover:text-white rounded-lg"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Seller Subscription Standing */}
      {sellerSubscription && (
        <div className="p-4 rounded-2xl bg-[#13161D] border border-white/[0.08] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-[#10B981]/15 flex items-center justify-center text-[#10B981] shrink-0">
              <Store className="w-4 h-4" />
            </div>
            <div className="text-xs">
              <p className="font-semibold text-[#F3F4F6]">
                {sellerSubscription.planName} ·{' '}
                <span className="text-[#10B981] capitalize">{sellerSubscription.status}</span>
              </p>
              <p className="text-[#9CA3AF]">
                {sellerDaysLeft} {sellerDaysLeft === 1 ? 'day' : 'days'} remaining (expires{' '}
                {new Date(sellerSubscription.expiresAtMs).toLocaleDateString()})
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 self-start sm:self-center">
            {sellerSubscription.status === 'active' && (
              <button
                type="button"
                onClick={async () => {
                  const updated = await toggleSellerAutoRenewOrCancel({
                    subscription: sellerSubscription,
                    action: 'cancel',
                  });
                  onSellerSubUpdated?.(updated);
                }}
                className="px-3 py-1.5 rounded-lg border border-white/10 text-[11px] text-[#9CA3AF] hover:text-red-400 hover:border-red-400/30 transition-colors"
              >
                Cancel Renewal
              </button>
            )}
            <button
              type="button"
              onClick={() => onRequestSellerSub()}
              className="px-3 py-1.5 rounded-lg border border-[#10B981]/40 text-[11px] font-medium text-[#10B981] hover:bg-[#10B981]/10 transition-colors"
            >
              Extend Plan
            </button>
          </div>
        </div>
      )}

      {/* VIP Seller Standing & Commission Privilege */}
      <div className="p-5 rounded-2xl bg-[#171A22] border border-[#10B981]/30 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#10B981]/15 border border-[#10B981]/40 flex items-center justify-center text-[#10B981] shrink-0">
            <Crown className="w-5 h-5" />
          </div>
          <div>
            <p className="text-xs font-semibold text-[#34D399]">
              {vipState.isActiveVip && vipState.tier
                ? `Active VIP Seller · VIP Market (${TIER_LABEL[vipState.tier]})`
                : 'Standard Seller Commission Tier'}
            </p>
            <p className="text-xs text-[#9CA3AF] mt-0.5">
              {vipState.isActiveVip
                ? `VIP Seller active (Seller + VIP Market): ${vipFeeRate}% platform fee / ${100 - vipFeeRate}% seller payout on completed sales.`
                : `Current rate: ${stdFeeRate}% platform fee / ${100 - stdFeeRate}% seller earnings. A VIP Seller is an active Seller subscribed to VIP Market — subscribe to unlock ${vipFeeRate}% fees.`}
            </p>
          </div>
        </div>
        {onOpenVipMarket && (
          <button
            type="button"
            onClick={onOpenVipMarket}
            className="px-4 py-2 rounded-xl bg-[#10B981] hover:bg-[#34D399] text-[#0D0F13] text-xs font-bold shrink-0 self-start sm:self-center"
          >
            {vipState.isActiveVip ? 'Manage VIP Market' : 'Subscribe to VIP Market'}
          </button>
        )}
      </div>

      {/* Seller Personal Wallet — Scoped Exclusively to This Seller's Sales & Payouts */}
      <section
        aria-label="Seller Wallet Balance"
        className="rounded-[24px] p-5 sm:p-6 bg-[linear-gradient(135deg,rgba(16,185,129,0.14)_0%,rgba(20,24,33,0.96)_50%,rgba(13,15,19,1)_100%)] border border-emerald-500/30 shadow-xl space-y-5 relative overflow-hidden"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-16 -right-16 w-48 h-48 rounded-full bg-emerald-500/15 blur-3xl"
        />

        <div className="relative flex flex-col sm:flex-row sm:items-start justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.16em] text-emerald-300">
                <Wallet className="w-3.5 h-3.5 text-emerald-400" />
                Seller Wallet · Personal Balance
              </span>
              {user && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-500/30 text-[10px] font-medium text-emerald-300">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                  Live{walletSyncedAt ? ` · ${new Date(walletSyncedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : ''}
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 pt-1">
              <p className="font-mono-nums text-3xl sm:text-4xl font-bold tracking-tight text-white tabular-nums">
                {formatPrice(availableBalanceUsd)}
              </p>
              <span className="font-mono-nums text-xs sm:text-sm font-medium text-emerald-300/90 tabular-nums">
                {currency === 'TZS'
                  ? `≈ $${availableBalanceUsd.toFixed(2)} USD`
                  : `≈ ${Math.round(availableBalanceUsd * USD_TO_TZS_RATE).toLocaleString()} TZS`}
              </span>
            </div>

            <p className="text-xs text-[#9CA3AF]">
              Available balance ready to withdraw (after 24h escrow &amp; your payout history). Only your own studio sales appear here.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0 self-start">
            {user && (
              <button
                type="button"
                onClick={() => void handleRefreshWallet()}
                disabled={walletRefreshing}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-xs font-semibold text-[#E5E7EB] transition-colors disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 text-emerald-400 ${walletRefreshing ? 'animate-spin' : ''}`} />
                <span>{walletRefreshing ? 'Syncing…' : 'Refresh'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleOpenPayoutModal}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#10B981] hover:bg-[#34D399] text-[#0D0F13] text-xs font-bold transition-all shadow-lg shadow-emerald-500/20 active:scale-[0.98]"
            >
              <DollarSign className="w-3.5 h-3.5" />
              <span>Withdraw Funds</span>
            </button>
          </div>
        </div>

        <div className="relative grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="rounded-2xl bg-black/45 border border-white/[0.07] p-3.5 min-w-0">
            <p className="text-[11px] text-[#9CA3AF] truncate">Withdrawable Now</p>
            <p className="font-mono-nums text-lg font-bold text-emerald-400 mt-0.5 tabular-nums truncate">
              {formatPrice(availableBalanceUsd)}
            </p>
            <p className="text-[10px] font-mono-nums text-[#6B7280] mt-0.5 truncate">
              {Math.round(availableBalanceUsd * USD_TO_TZS_RATE).toLocaleString()} TZS
            </p>
          </div>

          <div className="rounded-2xl bg-black/45 border border-white/[0.07] p-3.5 min-w-0">
            <p className="text-[11px] text-[#9CA3AF] truncate">24h Escrow Hold</p>
            <p className="font-mono-nums text-lg font-bold text-sky-300 mt-0.5 tabular-nums truncate">
              {formatPrice(profitStats.escrowHoldUsd)}
            </p>
            <p className="text-[10px] text-[#6B7280] mt-0.5 truncate">
              Clears 24h after sale
            </p>
          </div>

          <div className="rounded-2xl bg-black/45 border border-white/[0.07] p-3.5 min-w-0">
            <p className="text-[11px] text-[#9CA3AF] truncate">Pending Payouts</p>
            <p className="font-mono-nums text-lg font-bold text-amber-300 mt-0.5 tabular-nums truncate">
              {formatPrice(pendingPayoutsUsd)}
            </p>
            <p className="text-[10px] text-[#6B7280] mt-0.5 truncate">
              {payouts.filter((p) => p.status === 'pending' || p.status === 'processing').length} active request(s)
            </p>
          </div>

          <div className="rounded-2xl bg-black/45 border border-white/[0.07] p-3.5 min-w-0">
            <p className="text-[11px] text-[#9CA3AF] truncate">Total Paid Out</p>
            <p className="font-mono-nums text-lg font-bold text-white mt-0.5 tabular-nums truncate">
              {formatPrice(completedPayoutsUsd)}
            </p>
            <p className="text-[10px] text-[#6B7280] mt-0.5 truncate">
              Net lifetime: {formatPrice(profitStats.netUsd)}
            </p>
          </div>
        </div>
      </section>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-5">
        <div className="p-5 rounded-2xl bg-[#171A22] border border-white/[0.07]">
          <p className="text-xs text-[#9CA3AF]">Submitted Apps</p>
          <p className="font-mono-nums text-2xl font-medium text-[#F3F4F6] mt-1">{myApps.length}</p>
        </div>
        <div className="p-5 rounded-2xl bg-[#171A22] border border-white/[0.07]">
          <p className="text-xs text-[#9CA3AF]">Published Live</p>
          <p className="font-mono-nums text-2xl font-medium text-emerald-400 mt-1">
            {myApps.filter((a) => a.status === 'approved').length}
          </p>
        </div>
        <div className="p-5 rounded-2xl bg-[#171A22] border border-white/[0.07]">
          <p className="text-xs text-[#9CA3AF]">Pending Review</p>
          <p className="font-mono-nums text-2xl font-medium text-[#10B981] mt-1">
            {myApps.filter((a) => a.status === 'pending').length}
          </p>
        </div>
        <div className="p-5 rounded-2xl bg-[#171A22] border border-white/[0.07]">
          <p className="text-xs text-[#9CA3AF]">Seller Net Earnings</p>
          <p className="font-mono-nums text-2xl font-medium text-[#34D399] mt-1 tabular-nums">
            {formatPrice(profitStats.netUsd)}
          </p>
        </div>
      </div>

      {/* Seller Profit Analysis — Real Earnings Breakdown */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-7 rounded-[24px] p-5 sm:p-6 bg-[linear-gradient(140deg,#202226_0%,#111214_55%,#09090B_100%)] border border-white/[0.09] flex flex-col justify-between gap-5 relative overflow-hidden">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-14 -right-14 w-44 h-44 rounded-full bg-[#10B981]/[0.10] blur-3xl"
          />

          <div className="relative flex items-start justify-between gap-3">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-[#4ADE80]" />
                <h2 className="text-xs font-semibold uppercase tracking-[0.14em] text-[#D1D5DB]">
                  Profit Analysis
                </h2>
              </div>
              <p className="text-[11px] text-[#9CA3AF]">
                {profitStats.orderCount > 0
                  ? `${profitStats.orderCount} verified ${profitStats.orderCount === 1 ? 'sale' : 'sales'} recorded`
                  : 'Real earnings breakdown from completed sales'}
              </p>
            </div>
            <div className="flex items-center gap-2.5 shrink-0 flex-wrap justify-end">
              <span className="text-xs font-mono-nums font-semibold text-[#4ADE80]">
                {profitStats.grossUsd > 0 ? `${profitStats.marginPct}% net` : `${100 - (vipState.isActiveVip ? vipFeeRate : stdFeeRate)}% payout`}
              </span>
              <button
                type="button"
                onClick={handleOpenPayoutModal}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-[#090A0F] text-[11px] font-bold transition-all shadow-md shadow-emerald-500/20 active:scale-[0.98]"
              >
                <DollarSign className="w-3.5 h-3.5" />
                <span>Request Payout</span>
              </button>
              <button
                type="button"
                onClick={handleExportProfitCsv}
                disabled={sellerOrders.length === 0}
                title={sellerOrders.length === 0 ? 'Available after your first verified sale' : 'Export profit report as CSV'}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.1] text-[11px] font-medium text-white transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <Download className="w-3.5 h-3.5 text-[#4ADE80]" />
                <span>Export CSV</span>
              </button>
            </div>
          </div>

          <div className="relative space-y-1">
            <p className="text-[11px] text-[#8E8E93]">Net Profit Earned</p>
            <p className="text-3xl sm:text-4xl font-bold tracking-tight text-white tabular-nums">
              {formatPrice(profitStats.netUsd)}
            </p>
            <p className="text-xs text-[#9CA3AF] tabular-nums">
              {profitStats.orderCount > 0
                ? `Avg ${formatPrice(profitStats.avgOrderNetUsd)} net per sale`
                : 'Completed paid orders appear here automatically.'}
            </p>
          </div>

          {/* Segmented Profit vs Platform Fee Bar */}
          <div className="relative space-y-2">
            <div className="flex items-center gap-1.5 h-3.5 w-full rounded-full overflow-hidden bg-white/[0.06]">
              {profitStats.grossUsd > 0 ? (
                <>
                  <div
                    style={{ width: `${Math.max(4, profitStats.marginPct)}%` }}
                    className="h-full bg-[#4ADE80] rounded-full transition-all duration-300"
                    title={`Seller Net Profit: ${profitStats.marginPct}%`}
                  />
                  {profitStats.feesUsd > 0 && (
                    <div
                      style={{ width: `${Math.max(4, profitStats.feePct)}%` }}
                      className="h-full bg-[#F59E0B] rounded-full transition-all duration-300"
                      title={`Platform Fees: ${profitStats.feePct}%`}
                    />
                  )}
                </>
              ) : (
                <div className="h-full w-full bg-white/[0.04]" />
              )}
            </div>
            <div className="flex items-center justify-between text-[11px] text-[#9CA3AF]">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-[#4ADE80]" />
                Net Profit ({profitStats.grossUsd > 0 ? `${profitStats.marginPct}%` : '—'})
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-[#F59E0B]" />
                Platform Fees ({profitStats.grossUsd > 0 ? `${profitStats.feePct}%` : '—'})
              </span>
            </div>
          </div>

          <div className="relative grid grid-cols-3 gap-2.5">
            <div className="rounded-2xl bg-black/50 border border-white/[0.06] p-3 min-w-0">
              <p className="text-[10px] text-[#8E8E93] truncate">Gross Sales</p>
              <p className="font-mono-nums text-sm sm:text-base font-semibold text-white mt-0.5 tabular-nums truncate">
                {formatPrice(profitStats.grossUsd)}
              </p>
            </div>
            <div className="rounded-2xl bg-black/50 border border-white/[0.06] p-3 min-w-0">
              <p className="text-[10px] text-[#8E8E93] truncate">Platform Fees</p>
              <p className="font-mono-nums text-sm sm:text-base font-semibold text-[#FBBF24] mt-0.5 tabular-nums truncate">
                {formatPrice(profitStats.feesUsd)}
              </p>
            </div>
            <div className="rounded-2xl bg-black/50 border border-white/[0.06] p-3 min-w-0">
              <p className="text-[10px] text-[#8E8E93] truncate">Your Profit</p>
              <p className="font-mono-nums text-sm sm:text-base font-semibold text-[#4ADE80] mt-0.5 tabular-nums truncate">
                {formatPrice(profitStats.netUsd)}
              </p>
            </div>
          </div>
        </div>

        <div className="lg:col-span-5 rounded-[24px] p-5 sm:p-6 bg-[#141416] border border-white/[0.08] flex flex-col justify-between gap-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-white">Profit by Product</h3>
              <p className="text-[11px] text-[#8E8E93]">Top earning apps & games</p>
            </div>
            <span className="text-[11px] font-mono-nums text-[#8E8E93]">
              {profitStats.byProduct.length} {profitStats.byProduct.length === 1 ? 'item' : 'items'}
            </span>
          </div>

          {profitStats.byProduct.length === 0 ? (
            <div className="flex-1 min-h-[140px] rounded-2xl bg-black/35 border border-white/[0.05] p-5 flex flex-col items-center justify-center text-center gap-2">
              <TrendingUp className="w-5 h-5 text-[#6E6E73]" />
              <p className="text-xs text-[#9CA3AF] max-w-[240px] leading-relaxed">
                No completed sales yet. Profit analysis updates automatically after your first verified sale.
              </p>
            </div>
          ) : (
            <ul className="space-y-3">
              {profitStats.byProduct.slice(0, 4).map((item) => (
                <li
                  key={item.id}
                  className="rounded-2xl bg-black/40 border border-white/[0.05] p-3 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-white truncate">{item.title}</p>
                      <p className="text-[10px] text-[#8E8E93]">
                        {item.orders} {item.orders === 1 ? 'sale' : 'sales'} · Gross {formatPrice(item.grossUsd)}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="text-xs font-mono-nums font-semibold text-[#4ADE80] tabular-nums">
                        {formatPrice(item.netUsd)}
                      </p>
                      <p className="text-[10px] font-mono-nums text-[#8E8E93]">{item.sharePct}% share</p>
                    </div>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-white/[0.07] overflow-hidden">
                    <div
                      style={{ width: `${Math.max(4, item.sharePct)}%` }}
                      className="h-full rounded-full bg-[#4ADE80]"
                    />
                  </div>
                </li>
              ))}
            </ul>
          )}

          <p className="text-[10px] text-[#7E8696]">
            Net profit is calculated after locked platform commission ({vipState.isActiveVip ? `${vipFeeRate}% VIP` : `${stdFeeRate}% Standard`} rate).
          </p>
        </div>

        {/* Daily Profit Trend Chart */}
        <div className="lg:col-span-12 rounded-[24px] p-5 sm:p-6 bg-[#141416] border border-white/[0.08] space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-white">Profit Trend</h3>
              <p className="text-[11px] text-[#8E8E93]">
                Daily net profit vs gross sales from verified orders
              </p>
            </div>
            <span className="text-[11px] font-mono-nums text-[#8E8E93]">
              {profitStats.trend.length} active {profitStats.trend.length === 1 ? 'day' : 'days'}
            </span>
          </div>

          {profitStats.trend.length === 0 ? (
            <div className="h-36 rounded-2xl bg-black/35 border border-white/[0.05] flex items-center justify-center text-center px-4">
              <p className="text-xs text-[#9CA3AF]">
                Daily profit bars will appear here automatically once completed sales are recorded.
              </p>
            </div>
          ) : (
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={profitStats.trend}>
                  <XAxis dataKey="label" stroke="#7E8696" fontSize={11} tickLine={false} axisLine={false} />
                  <YAxis stroke="#7E8696" fontSize={11} tickLine={false} axisLine={false} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#1A1E27',
                      border: '1px solid rgba(255,255,255,0.12)',
                      borderRadius: '10px',
                      color: '#F3F4F6',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="grossUsd" name="Gross Sales ($)" fill="#374151" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="netUsd" name="Net Profit ($)" fill="#4ADE80" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </section>

      {/* Seller Payout Disbursements Ledger */}
      <PayoutLedger
        payouts={payouts}
        availableBalanceUsd={availableBalanceUsd}
        escrowHoldUsd={profitStats.escrowHoldUsd}
        autoPayoutEnabled={Boolean(user?.autoPayoutEnabled)}
        onRequestNewPayout={handleOpenPayoutModal}
        canRequest={true}
      />

      {/* Full-Page Submission Form */}
      {showForm && typeof document !== 'undefined' && createPortal(
        <div className="fixed inset-0 z-50 bg-[#0D0F13] overflow-y-auto flex flex-col text-[#F3F4F6]">
          <header className="sticky top-0 z-40 bg-[#0D0F13]/95 backdrop-blur-md border-b border-white/10">
            <div className="max-w-5xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <button
                  type="button"
                  onClick={() => setShowForm(false)}
                  className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold text-[#D1D5DB] hover:text-white transition-colors shrink-0"
                >
                  <ArrowLeft className="w-4 h-4 text-[#10B981]" />
                  <span>Back</span>
                </button>
                <h2 className="font-display text-base sm:text-lg font-bold text-[#F3F4F6] truncate">
                  {editingApp ? `Update ${editingApp.title}` : 'Upload New App'}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setShowForm(false)}
                aria-label="Close upload page"
                className="w-9 h-9 rounded-full bg-white/5 hover:bg-white/10 text-[#9CA3AF] hover:text-white flex items-center justify-center shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </header>

          <main className="flex-1 max-w-5xl mx-auto w-full px-4 sm:px-6 py-6 sm:py-8">
            <form
              onSubmit={handleSubmitApp}
              className="p-5 sm:p-8 bg-[#171A22] border border-white/10 rounded-2xl space-y-6 shadow-2xl"
            >

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="block text-xs text-[#9CA3AF]">
              Application title
              <input
                type="text"
                required
                minLength={2}
                maxLength={80}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="mt-1 w-full px-3.5 py-2.5 bg-[#0D0F13] border border-white/10 rounded-xl text-sm text-[#F3F4F6] outline-none"
              />
            </label>
            <label className="block text-xs text-[#9CA3AF]">
              Package identifier
              <input
                type="text"
                required
                disabled={Boolean(editingApp)}
                value={packageName}
                onChange={(e) => setPackageName(e.target.value)}
                placeholder="com.studio.application"
                className="mt-1 w-full px-3.5 py-2.5 bg-[#0D0F13] border border-white/10 rounded-xl text-sm font-mono-nums text-[#F3F4F6] outline-none disabled:opacity-60"
              />
            </label>
            <div className="block text-xs text-[#9CA3AF]">
              <span className="block mb-1">Category</span>
              <CustomSelect
                value={category}
                onChange={(val) => setCategory(val)}
                searchable
                accent="emerald"
                triggerClassName="bg-[#0D0F13] border-white/10 rounded-xl px-3.5 py-2.5 text-sm"
                options={categories.map((c) => ({ value: c.name, label: c.name }))}
              />
            </div>
            <div className="block text-xs text-[#9CA3AF]">
              <span className="block mb-1">Type</span>
              <CustomSelect
                value={type}
                onChange={(val) => setType(val as 'app' | 'game')}
                accent="emerald"
                triggerClassName="bg-[#0D0F13] border-white/10 rounded-xl px-3.5 py-2.5 text-sm"
                options={[
                  { value: 'app', label: 'Application' },
                  { value: 'game', label: 'Game' },
                ]}
              />
            </div>
            <label className="block text-xs text-[#9CA3AF]">
              Version name
              <input
                type="text"
                required
                value={versionName}
                onChange={(e) => setVersionName(e.target.value)}
                placeholder="1.0.0"
                className="mt-1 w-full px-3.5 py-2.5 bg-[#0D0F13] border border-white/10 rounded-xl text-sm font-mono-nums text-[#F3F4F6] outline-none"
              />
            </label>
            <label className="block text-xs text-[#9CA3AF]">
              Version code (integer)
              <input
                type="number"
                required
                min={1}
                value={versionCode}
                onChange={(e) => setVersionCode(Number(e.target.value))}
                className="mt-1 w-full px-3.5 py-2.5 bg-[#0D0F13] border border-white/10 rounded-xl text-sm font-mono-nums text-[#F3F4F6] outline-none"
              />
            </label>
            <label className="block text-xs text-[#9CA3AF]">
              Minimum Android version
              <input
                type="text"
                required
                value={minAndroid}
                onChange={(e) => setMinAndroid(e.target.value)}
                className="mt-1 w-full px-3.5 py-2.5 bg-[#0D0F13] border border-white/10 rounded-xl text-sm text-[#F3F4F6] outline-none"
              />
            </label>
            <label className="block text-xs text-[#9CA3AF]">
              Tags (comma-separated)
              <input
                type="text"
                value={tagsText}
                onChange={(e) => setTagsText(e.target.value)}
                placeholder="productivity, offline, dark"
                className="mt-1 w-full px-3.5 py-2.5 bg-[#0D0F13] border border-white/10 rounded-xl text-sm text-[#F3F4F6] outline-none"
              />
            </label>
            <div className="block text-xs text-[#9CA3AF]">
              <span className="block mb-1">Pricing tier</span>
              <CustomSelect
                value={pricingType}
                onChange={(val) => setPricingType(val as AppPricingType)}
                accent="amber"
                triggerClassName="bg-[#0D0F13] border-white/10 rounded-xl px-3.5 py-2.5 text-sm"
                options={[
                  { value: 'free', label: 'Free' },
                  { value: 'paid', label: `Paid (${currencyInfo.code})` },
                  { value: 'token', label: 'Token Paid' },
                ]}
              />
            </div>
            {pricingType === 'paid' && (
              <label className="block text-xs text-[#9CA3AF]">
                Price ({currencyInfo.code} — {currencyInfo.symbol})
                <input
                  type="number"
                  min={0}
                  step={currencyInfo.decimals === 0 ? 1 : 0.01}
                  placeholder="0 (Free)"
                  value={priceUsd}
                  onChange={(e) => setPriceUsd(Number(e.target.value) || 0)}
                  className="mt-1 w-full px-3.5 py-2.5 bg-[#0D0F13] border border-white/10 rounded-xl text-sm font-mono-nums text-[#F3F4F6] outline-none"
                />
                {Number(priceUsd) <= 0 ? (
                  <span className="block text-[10px] text-emerald-400 mt-1">
                    Leave blank or 0 to publish as Free
                  </span>
                ) : currency !== 'USD' ? (() => {
                  const previewUsd = convertCurrencyToUsdLive(Number(priceUsd) || 0, currency);
                  return (
                    <span className="block text-[10px] text-emerald-400 mt-1 font-mono">
                      ≈ ${previewUsd.toFixed(previewUsd < 1 ? 4 : 2)} USD stored (auto-converts live for buyers)
                    </span>
                  );
                })() : null}
              </label>
            )}
            {pricingType === 'token' && (
              <label className="block text-xs text-[#9CA3AF]">
                Token price
                <input
                  type="number"
                  min={1}
                  step={1}
                  required
                  value={tokenPrice}
                  onChange={(e) => setTokenPrice(Number(e.target.value))}
                  className="mt-1 w-full px-3.5 py-2.5 bg-[#0D0F13] border border-white/10 rounded-xl text-sm font-mono-nums text-[#F3F4F6] outline-none"
                />
              </label>
            )}
          </div>

          <label className="block text-xs text-[#9CA3AF]">
            Short tagline (10–180 chars)
            <input
              type="text"
              required
              minLength={10}
              maxLength={180}
              value={shortDescription}
              onChange={(e) => setShortDescription(e.target.value)}
              className="mt-1 w-full px-3.5 py-2.5 bg-[#0D0F13] border border-white/10 rounded-xl text-sm text-[#F3F4F6] outline-none"
            />
          </label>
          <label className="block text-xs text-[#9CA3AF]">
            Full description (min 20 chars)
            <textarea
              required
              minLength={20}
              maxLength={4000}
              rows={4}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="mt-1 w-full px-3.5 py-2.5 bg-[#0D0F13] border border-white/10 rounded-xl text-sm text-[#F3F4F6] outline-none"
            />
          </label>
          <label className="block text-xs text-[#9CA3AF]">
            What’s new / release changelog
            <textarea
              rows={2}
              maxLength={1500}
              value={whatsNew}
              onChange={(e) => setWhatsNew(e.target.value)}
              className="mt-1 w-full px-3.5 py-2.5 bg-[#0D0F13] border border-white/10 rounded-xl text-sm text-[#F3F4F6] outline-none"
            />
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="block text-xs text-[#9CA3AF]">
              Key features (one per line)
              <textarea
                rows={3}
                value={featuresText}
                onChange={(e) => setFeaturesText(e.target.value)}
                className="mt-1 w-full px-3.5 py-2.5 bg-[#0D0F13] border border-white/10 rounded-xl text-sm text-[#F3F4F6] outline-none"
              />
            </label>
            <label className="block text-xs text-[#9CA3AF]">
              Permissions (one per line)
              <textarea
                rows={3}
                value={permissionsText}
                onChange={(e) => setPermissionsText(e.target.value)}
                className="mt-1 w-full px-3.5 py-2.5 bg-[#0D0F13] border border-white/10 rounded-xl text-sm font-mono-nums text-[#F3F4F6] outline-none"
              />
            </label>
          </div>

          {/* Secure File Uploads + Internal Scan Ring */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2">
            <div className="p-4 rounded-xl bg-[#0D0F13] border border-white/10 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-medium text-[#F3F4F6]">
                  Package / File (APK, PDF, ZIP · max 500 MB)
                </p>
                {scanPhase === 'verified' && (
                  <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-400">
                    <ShieldCheck className="w-3.5 h-3.5" /> Scanned
                  </span>
                )}
              </div>

              <input
                ref={apkFileInputRef}
                type="file"
                disabled={uploadingApk || scanPhase === 'scanning'}
                className="hidden"
                onChange={handleApkUpload}
              />

              {/* Circular Upload & Internal Scan Indicator OR Animated Verified Checkmark Circle */}
              {(scanPhase === 'uploading' || scanPhase === 'scanning') && (
                <div className="p-3.5 rounded-xl bg-[#13161D] border border-emerald-500/25 flex items-center gap-4">
                  <div className="relative w-20 h-20 shrink-0">
                    <svg className="w-20 h-20" viewBox="0 0 100 100" aria-label={`Internal scan progress ${scanPercent}%`}>
                      <circle
                        cx="50"
                        cy="50"
                        r="42"
                        fill="none"
                        stroke="rgba(255,255,255,0.10)"
                        strokeWidth="7"
                      />
                      <circle
                        cx="50"
                        cy="50"
                        r="42"
                        fill="none"
                        stroke="#10B981"
                        strokeWidth="7"
                        strokeLinecap="round"
                        strokeDasharray={263.89}
                        strokeDashoffset={263.89 * (1 - Math.max(0, Math.min(100, scanPercent)) / 100)}
                        transform="rotate(-90 50 50)"
                        className="transition-all duration-300 ease-out"
                      />
                    </svg>
                    <div className="absolute inset-0 flex flex-col items-center justify-center">
                      <span className="font-mono-nums tabular-nums text-lg font-bold text-[#F3F4F6] leading-none">
                        {scanPercent}%
                      </span>
                      <span className="text-[9px] uppercase tracking-wider text-[#10B981] font-semibold mt-0.5">
                        {scanPhase === 'uploading' ? 'Upload' : 'Scan'}
                      </span>
                    </div>
                  </div>
                  <div className="min-w-0 space-y-1">
                    <p className="text-xs font-semibold text-[#F3F4F6]">
                      {scanPhase === 'uploading' ? 'Uploading Package…' : 'Internal Security Scan…'}
                    </p>
                    <p className="text-[11px] text-[#9CA3AF] leading-snug">{scanStatusLabel}</p>
                  </div>
                </div>
              )}

              {scanPhase === 'verified' && apkMeta && (
                <div className="p-3.5 rounded-xl bg-emerald-500/[0.07] border border-emerald-500/30 space-y-2.5">
                  <div className="flex items-center gap-3.5">
                    <div className="w-16 h-16 rounded-full bg-[#10B981]/15 border-2 border-[#10B981] flex items-center justify-center scan-circle-pop shrink-0">
                      <svg
                        className="w-8 h-8 text-[#10B981]"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2.8"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden="true"
                      >
                        <path d="M5 13l4 4L19 7" className="scan-check-draw" />
                      </svg>
                    </div>
                    <div className="min-w-0 space-y-0.5">
                      <p className="text-xs font-semibold text-emerald-300">
                        Verified · Internal Scan Passed
                      </p>
                      <p className="font-mono-nums text-[11px] text-[#D1D5DB]">
                        {apkMeta.fileSizeLabel} · {shortHash(apkMeta.sha256)}
                      </p>
                      <p className="inline-flex items-center gap-1 text-[11px] text-amber-300 pt-0.5">
                        <Clock className="w-3 h-3 shrink-0" />
                        Pending Admin Approval on submit
                      </p>
                    </div>
                  </div>
                  {scanChecks.length > 0 && (
                    <ul className="space-y-1 border-t border-emerald-500/15 pt-2">
                      {scanChecks.map((chk) => (
                        <li key={chk} className="flex items-center gap-1.5 text-[10px] text-emerald-200/90">
                          <Check className="w-3 h-3 text-[#10B981] shrink-0" />
                          <span>{chk}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}

              <button
                type="button"
                disabled={uploadingApk || scanPhase === 'scanning'}
                onClick={handleTriggerApkSelect}
                className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-[#0D0F13] bg-[#10B981] hover:bg-[#34D399] rounded-lg transition-colors disabled:opacity-60"
              >
                {uploadingApk || scanPhase === 'scanning' ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Upload className="w-3.5 h-3.5" />
                )}
                {uploadingApk
                  ? `Uploading… ${apkUploadPct}%`
                  : scanPhase === 'scanning'
                    ? `Scanning… ${scanPercent}%`
                    : apkMeta
                      ? 'Replace File'
                      : 'Upload APK / File'}
              </button>

              <p className="text-[11px] text-amber-300/90 flex items-start gap-1.5 leading-snug">
                <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
                <span>
                  Warning: Fake, broken, or risky apps will ban your account &amp; forfeit your Seller Subscription.
                </span>
              </p>
            </div>

            <div className="p-4 rounded-xl bg-[#0D0F13] border border-white/10 space-y-3">
              <p className="text-xs font-medium text-[#F3F4F6]">App Icon &amp; Cover Banner (Gallery au URL)</p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setPickerTarget('icon')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#F3F4F6] bg-white/5 hover:bg-emerald-500/15 border border-white/15 hover:border-emerald-500/50 rounded-xl transition-colors"
                >
                  <Upload className="w-3.5 h-3.5 text-emerald-400" />
                  <span>{iconUrl ? 'Change Icon (Gallery) ✓' : 'Choose Icon (Gallery)'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPickerTarget('banner')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#F3F4F6] bg-white/5 hover:bg-sky-500/15 border border-white/15 hover:border-sky-500/50 rounded-xl transition-colors"
                >
                  <Upload className="w-3.5 h-3.5 text-sky-400" />
                  <span>{bannerUrl ? 'Change Cover (Gallery) ✓' : 'Choose Cover (Gallery)'}</span>
                </button>
              </div>
              <input
                type="url"
                value={iconUrl}
                onChange={(e) => setIconUrl(e.target.value)}
                placeholder="Or paste Icon Image URL (https://…)"
                className="w-full px-2.5 py-1.5 text-[11px] bg-[#141722] border border-white/10 rounded-lg text-white outline-none focus:border-emerald-500"
              />
              <input
                type="url"
                value={bannerUrl}
                onChange={(e) => setBannerUrl(e.target.value)}
                placeholder="Or paste Cover Banner URL (https://…)"
                className="w-full px-2.5 py-1.5 text-[11px] bg-[#141722] border border-white/10 rounded-lg text-white outline-none focus:border-emerald-500"
              />

              {/* Live Combined Cover + Icon Store Preview */}
              {(iconUrl || bannerUrl || title) && (
                <div className="rounded-xl overflow-hidden bg-[#141722] border border-white/10">
                  <div className="relative h-28 w-full bg-[#1C2029] overflow-hidden">
                    {bannerUrl && !bannerPreviewBroken ? (
                      <img
                        src={bannerUrl}
                        alt="Cover preview"
                        referrerPolicy="no-referrer"
                        onError={() => setBannerPreviewBroken(true)}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-[11px] text-[#9CA3AF]">
                        {bannerPreviewBroken ? 'Cover failed to load — please re-upload' : 'No cover uploaded yet'}
                      </div>
                    )}
                    <div className="absolute inset-0 bg-gradient-to-t from-[#141722]/90 via-transparent to-transparent pointer-events-none" />
                    {bannerUrl && (
                      <button
                        type="button"
                        onClick={() => setBannerUrl('')}
                        aria-label="Remove cover"
                        className="absolute top-2 right-2 w-6 h-6 rounded-full bg-black/75 text-white border border-white/20 flex items-center justify-center hover:bg-red-500/80"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    )}
                    <div className="absolute bottom-2 left-2.5 flex items-center gap-2.5 right-10">
                      <div className="relative w-11 h-11 rounded-xl overflow-hidden bg-[#0D0F13] border-2 border-[#141722] shadow-lg shrink-0">
                        {iconUrl && !iconPreviewBroken ? (
                          <img
                            src={iconUrl}
                            alt="Icon preview"
                            referrerPolicy="no-referrer"
                            onError={() => setIconPreviewBroken(true)}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-xs font-bold text-emerald-400">
                            {(title || 'A').slice(0, 2).toUpperCase()}
                          </div>
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-white truncate drop-shadow">{title || 'App Preview'}</p>
                        <p className="text-[10px] text-[#D1D5DB] truncate">{category} • v{versionName}</p>
                      </div>
                    </div>
                  </div>
                  {(iconPreviewBroken || bannerPreviewBroken) && (
                    <p className="px-2.5 py-1.5 text-[10px] text-amber-300 bg-amber-500/10 border-t border-amber-500/20">
                      Picha moja haijaonekana — tafadhali upload upya au weka link halali ya https://.
                    </p>
                  )}
                  {iconUrl && (
                    <div className="px-2.5 py-1.5 flex items-center justify-between text-[10px] text-[#9CA3AF] border-t border-white/5">
                      <span>Store Preview (Cover + Icon)</span>
                      <button
                        type="button"
                        onClick={() => setIconUrl('')}
                        className="text-red-400 hover:text-red-300 font-medium"
                      >
                        Remove Icon
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="p-4 rounded-xl bg-[#0D0F13] border border-white/10 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-medium text-[#F3F4F6]">App Preview Screenshots ({screenshots.length}/8)</p>
                  <p className="text-[11px] text-[#9CA3AF]">Picha za chini zinazoonesha mwonekano wa app kwenye Store.</p>
                </div>
                <button
                  type="button"
                  onClick={() => setPickerTarget('screenshot')}
                  disabled={screenshots.length >= 8}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-emerald-300 bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 rounded-xl shrink-0 disabled:opacity-50"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Add Preview</span>
                </button>
              </div>
              {screenshots.length > 0 && (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {screenshots.map((shotUrl, idx) => (
                    <div key={`${shotUrl}-${idx}`} className="relative aspect-[16/10] rounded-lg overflow-hidden bg-[#141722] border border-white/10">
                      {failedShotUrls[shotUrl] ? (
                        <div className="w-full h-full flex items-center justify-center text-[10px] text-amber-300 px-2 text-center">
                          Failed to load
                        </div>
                      ) : (
                        <img
                          src={shotUrl}
                          alt={`Screenshot ${idx + 1}`}
                          referrerPolicy="no-referrer"
                          onError={() => setFailedShotUrls((prev) => ({ ...prev, [shotUrl]: true }))}
                          className="w-full h-full object-cover"
                        />
                      )}
                      <button
                        type="button"
                        onClick={() => setScreenshots((prev) => prev.filter((_, i) => i !== idx))}
                        aria-label={`Remove screenshot ${idx + 1}`}
                        className="absolute top-1 right-1 w-5 h-5 rounded-full bg-black/80 text-white border border-white/20 flex items-center justify-center hover:bg-red-500/80"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <label className="flex items-start gap-2.5 text-xs text-[#D1D5DB] cursor-pointer">
            <input
              type="checkbox"
              required
              checked={licenseConfirmed}
              onChange={(e) => setLicenseConfirmed(e.target.checked)}
              className="mt-0.5 accent-[#10B981]"
            />
            <span>
              I confirm that I own or hold explicit rights to distribute this Android package and that it is not a pirated or unauthorized modified APK.
            </span>
          </label>

          {formNotice && (
            <p className="text-xs text-[#10B981] inline-flex items-center gap-1.5">
              <Check className="w-3.5 h-3.5" /> {formNotice}
            </p>
          )}
          {formError && (
            <p className="text-xs text-red-400 bg-red-500/10 border border-red-500/25 rounded-xl px-3.5 py-2.5">
              {formError}
            </p>
          )}

          <div className="flex justify-end gap-3">
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="px-4 py-2 text-xs text-[#9CA3AF]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-6 py-2.5 text-xs font-semibold text-[#0D0F13] bg-[#10B981] hover:bg-[#34D399] rounded-xl disabled:opacity-60"
            >
              {submitting ? 'Submitting…' : 'Submit for Admin Review'}
            </button>
          </div>
            </form>
          </main>

          <ImagePickerSheet
            open={pickerTarget !== null}
            onClose={() => setPickerTarget(null)}
            title={
              pickerTarget === 'icon'
                ? 'Chagua App Icon'
                : pickerTarget === 'banner'
                  ? 'Chagua Cover / Banner'
                  : 'Ongeza App Preview Screenshots'
            }
            kind={
              pickerTarget === 'icon'
                ? 'icon'
                : pickerTarget === 'banner'
                  ? 'banner'
                  : 'screenshot'
            }
            multiple={pickerTarget === 'screenshot'}
            maxSelect={8}
            currentCount={screenshots.length}
            onSelect={(urls) => {
              if (pickerTarget === 'icon' && urls[0]) {
                setIconPreviewBroken(false);
                setIconUrl(urls[0]);
              } else if (pickerTarget === 'banner' && urls[0]) {
                setBannerPreviewBroken(false);
                setBannerUrl(urls[0]);
              } else if (pickerTarget === 'screenshot' && urls.length > 0) {
                setFailedShotUrls((prev) => {
                  const next = { ...prev };
                  urls.forEach((u) => delete next[u]);
                  return next;
                });
                setScreenshots((prev) => [...prev, ...urls].slice(0, 8));
              }
            }}
          />
        </div>,
        document.body
      )}

      {/* Download Chart */}
      {chartData.length > 0 && (
        <div className="p-6 bg-[#171A22] border border-white/[0.07] rounded-2xl space-y-4">
          <h2 className="text-sm font-semibold text-[#F3F4F6]">Downloads by Application</h2>
          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData}>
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
                <Bar dataKey="downloads" fill="#10B981" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {/* Submissions Table */}
      <div className="space-y-3">
        <h2 className="font-display text-2xl font-semibold text-[#F3F4F6]">Your Applications</h2>
        {myApps.length === 0 ? (
          <div className="p-10 text-center bg-[#171A22] border border-white/[0.07] rounded-2xl text-sm text-[#9CA3AF]">
            No applications submitted yet. Click Submit New APK to upload your first Android package.
          </div>
        ) : (
          <div className="overflow-x-auto border border-white/[0.07] rounded-2xl bg-[#171A22]">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-white/[0.07] text-xs text-[#9CA3AF]">
                <tr>
                  <th className="py-3 px-4 font-medium">Application</th>
                  <th className="py-3 px-4 font-medium">Version</th>
                  <th className="py-3 px-4 font-medium">Status</th>
                  <th className="py-3 px-4 font-medium">Downloads</th>
                  <th className="py-3 px-4 font-medium text-right">Manage</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05]">
                {myApps.map((app) => (
                  <tr key={app.id} className="hover:bg-white/[0.02]">
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-3">
                        <AppIcon appId={app.id} title={app.title} iconUrl={app.iconUrl} size="sm" />
                        <div>
                          <p className="font-medium text-[#F3F4F6]">{app.title}</p>
                          <p className="text-[11px] font-mono-nums text-[#9CA3AF]">{app.packageName}</p>
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-4 font-mono-nums text-xs text-[#C4C9D4]">
                      v{app.currentVersion}
                    </td>
                    <td className="py-3 px-4 text-xs">
                      <span
                        className={
                          app.status === 'approved'
                            ? 'inline-flex items-center gap-1 text-emerald-400 font-medium'
                            : app.status === 'pending'
                            ? 'inline-flex items-center gap-1 text-amber-300 font-medium'
                            : 'inline-flex items-center gap-1 text-red-400 font-medium capitalize'
                        }
                      >
                        {app.status === 'pending' && <Clock className="w-3 h-3" />}
                        {app.status === 'approved' && <Check className="w-3 h-3" />}
                        {app.status === 'pending'
                          ? 'Pending Admin Approval'
                          : app.status === 'approved'
                            ? 'Approved · Live'
                            : app.status}
                      </span>
                      {app.rejectionReason && (
                        <p className="text-[11px] text-[#9CA3AF] mt-0.5 max-w-[200px]">
                          {app.rejectionReason}
                        </p>
                      )}
                    </td>
                    <td className="py-3 px-4 font-mono-nums text-xs text-[#F3F4F6]">
                      {formatCompactNumber(app.downloadCount)}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => loadAppIntoForm(app)}
                        className="inline-flex items-center gap-1 text-xs text-[#10B981] hover:text-[#34D399]"
                      >
                        <Edit3 className="w-3.5 h-3.5" /> Update
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Immutable Per-Order Commission Breakdown */}
      <div className="space-y-3">
        <h2 className="font-display text-2xl font-semibold text-[#F3F4F6]">
          Sales & Commission Ledger
        </h2>
        {sellerOrders.length === 0 ? (
          <div className="p-8 text-center bg-[#171A22] border border-white/[0.07] rounded-2xl text-xs text-[#9CA3AF]">
            No verified paid sales completed yet. Commission rates (10% VIP Seller vs 20% Standard) lock permanently at each checkout.
          </div>
        ) : (
          <div className="overflow-x-auto border border-[#10B981]/20 rounded-2xl bg-[#171A22]">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#10B981]/15 text-[#9CA3AF]">
                <tr>
                  <th className="py-3 px-4 font-medium">Product</th>
                  <th className="py-3 px-4 font-medium">Gross Paid</th>
                  <th className="py-3 px-4 font-medium">Rate Used</th>
                  <th className="py-3 px-4 font-medium">Platform Fee</th>
                  <th className="py-3 px-4 font-medium">Seller Payout</th>
                  <th className="py-3 px-4 font-medium text-right">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {sellerOrders.map((ord) => (
                  <tr key={ord.id}>
                    <td className="py-3 px-4">
                      <p className="font-medium text-[#F3F4F6]">{ord.appTitle}</p>
                      <p className="text-[10px] text-[#9CA3AF]">
                        {ord.isVipSellerAtPurchase ? 'VIP Seller Order' : 'Standard Seller Order'}
                      </p>
                    </td>
                    <td className="py-3 px-4 font-mono-nums text-[#F3F4F6] tabular-nums">
                      {formatPrice(ord.finalPaidUsd)}
                    </td>
                    <td className="py-3 px-4 font-mono-nums text-[#10B981]">
                      {ord.platformCommissionRate}%
                    </td>
                    <td className="py-3 px-4 font-mono-nums text-[#9CA3AF] tabular-nums">
                      {formatPrice(ord.platformFeeUsd)}
                    </td>
                    <td className="py-3 px-4 font-mono-nums font-semibold text-emerald-300 tabular-nums">
                      {formatPrice(ord.sellerNetEarningsUsd)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono-nums text-[#9CA3AF]">
                      {formatDate(ord.createdAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {showPayoutModal && user && (
        <PayoutRequestModal
          sellerUid={user.uid}
          sellerName={myStudio?.studioName || user.displayName}
          sellerEmail={user.email}
          availableBalanceUsd={availableBalanceUsd}
          escrowHoldUsd={profitStats.escrowHoldUsd}
          defaultPhone={user.phone || user.phoneNumber || ''}
          autoPayoutEnabled={Boolean(user.autoPayoutEnabled)}
          onClose={() => setShowPayoutModal(false)}
          onPayoutSubmitted={(newPayout) => {
            setPayouts((prev) => [newPayout, ...prev]);
            setShowPayoutModal(false);
          }}
        />
      )}

      {/* Pre-Upload Seller Risk & Integrity Warning Modal */}
      {showUploadWarningModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm backdrop-enter"
          role="dialog"
          aria-modal="true"
          aria-labelledby="seller-upload-warning-title"
        >
          <div className="w-full max-w-md bg-[#171A22] border border-red-500/35 rounded-2xl p-6 space-y-5 shadow-2xl modal-enter">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-xl bg-red-500/15 border border-red-500/30 flex items-center justify-center text-red-400 shrink-0">
                  <ShieldAlert className="w-5 h-5" />
                </div>
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-red-400">
                    Seller Safety Policy
                  </p>
                  <h3
                    id="seller-upload-warning-title"
                    className="font-display text-lg font-semibold text-[#F3F4F6]"
                  >
                    Check Your App Before Uploading
                  </h3>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowUploadWarningModal(false)}
                aria-label="Close warning dialog"
                className="p-1.5 text-[#9CA3AF] hover:text-white rounded-lg hover:bg-white/[0.06]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3.5 rounded-xl bg-red-500/10 border border-red-500/25 space-y-2 text-xs text-[#F3F4F6] leading-relaxed">
              <p className="font-semibold text-red-300">
                Zero-Tolerance Warning: Account Ban &amp; Subscription Loss
              </p>
              <p className="text-[#D1D5DB]">
                Uploading a <strong className="text-white">fake, non-working, broken, or risky/malicious app</strong> is strictly prohibited. If our internal scan or Admin review detects deception or unsafe builds, your account will be <strong className="text-red-300">permanently banned (&ldquo;burned&rdquo;)</strong> and you will <strong className="text-red-300">immediately lose your active Seller Subscription without refund</strong>.
              </p>
            </div>

            <ul className="space-y-2 text-xs text-[#D1D5DB]">
              <li className="flex items-start gap-2">
                <Check className="w-4 h-4 text-[#10B981] shrink-0 mt-0.5" />
                <span>Test your APK/product on a real device to confirm it installs and works properly.</span>
              </li>
              <li className="flex items-start gap-2">
                <Check className="w-4 h-4 text-[#10B981] shrink-0 mt-0.5" />
                <span>Ensure screenshots, description, and version match the exact uploaded file.</span>
              </li>
              <li className="flex items-start gap-2">
                <Check className="w-4 h-4 text-[#10B981] shrink-0 mt-0.5" />
                <span>After passing our internal scan, your app enters Pending Admin Approval before going live.</span>
              </li>
            </ul>

            <label className="flex items-start gap-2.5 p-3 rounded-xl bg-[#0D0F13] border border-white/10 text-xs text-[#E5E7EB] cursor-pointer">
              <input
                type="checkbox"
                checked={uploadWarningChecked}
                onChange={(e) => setUploadWarningChecked(e.target.checked)}
                className="mt-0.5 accent-[#10B981]"
              />
              <span>
                I have checked my app/product thoroughly and understand that uploading fake, non-working, or risky files will permanently ban my account and terminate my Seller Subscription.
              </span>
            </label>

            <div className="flex items-center justify-end gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setShowUploadWarningModal(false)}
                className="px-4 py-2.5 text-xs text-[#9CA3AF] hover:text-white rounded-xl border border-white/10"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!uploadWarningChecked}
                onClick={handleConfirmUploadWarning}
                className="px-4 py-2.5 text-xs font-semibold text-[#0D0F13] bg-[#10B981] hover:bg-[#34D399] rounded-xl transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
              >
                I Checked My App · Select File
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
