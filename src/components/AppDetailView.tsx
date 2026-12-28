import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  ChevronLeft,
  ChevronRight,
  Coins,
  Copy,
  Crown,
  Download,
  Flag,
  Heart,
  Loader2,
  Lock,
  MessageSquare,
  RotateCcw,
  Share2,
  ShieldCheck,
  Star,
  ThumbsUp,
  Unlock,
  UserCheck,
  UserPlus,
  X,
} from 'lucide-react';
import type {
  AppEntry,
  AppReview,
  AppVersion,
  DeveloperProfile,
  DownloadRecord,
  RefundRequest,
  ReportReason,
  UserPrivate,
  VipEligibilitySettings,
  VipMembership,
  VipOffer,
  VipOrder,
  VipPlan,
} from '../types/marketplace';
import { APP_ICON_PALETTES } from '../data/seedCatalog';
import { CustomSelect } from './admin/CustomSelect';
import { checkApkAvailability, requestSignedDownload } from '../lib/api';
import {
  fetchAppReviews,
  fetchAppVersions,
  recordDownloadAndIncrement,
  submitRefundRequest,
  submitReport,
  submitReview,
  voteReviewHelpful,
} from '../lib/marketplaceService';
import { checkSellerVipStatus } from '../lib/vipService';
import { AppIcon } from './AppIcon';
import { AnimatedCounter } from './AnimatedCounter';
import { formatCompactNumber, formatDate, isSafeUrl, shortHash } from '../lib/format';
import { formatAppDisplayPrice, getAppPricing } from '../lib/rewards';
import { resolveAppVipAccess } from '../lib/vipEngine';
import { usePreferences } from '../contexts/PreferencesContext';

interface AppDetailViewProps {
  app: AppEntry;
  allApps: AppEntry[];
  developer?: DeveloperProfile;
  user: UserPrivate | null;
  userDownloads?: DownloadRecord[];
  isSaved: boolean;
  isFollowingDev: boolean;
  hasDownloaded: boolean;
  actionMode?: 'download' | 'update';
  tokenBalance?: number;
  isUnlocked?: boolean;
  unlockProof?: string;
  vipMembership?: VipMembership | null;
  vipPlans?: VipPlan[];
  vipOffers?: VipOffer[];
  vipSettings?: VipEligibilitySettings | null;
  userVipOrders?: VipOrder[];
  userRefundRequests?: RefundRequest[];
  onRefundSubmitted?: (req: RefundRequest) => void;
  onUnlockWithTokens?: (app: AppEntry, customCost?: number) => Promise<{ ok: boolean; message: string }>;
  onPurchaseVipProduct?: (app: AppEntry, bundledApps?: AppEntry[]) => Promise<{ ok: boolean; message: string }>;
  onRedeemVipTokenOffer?: (offer: VipOffer, targetApps: AppEntry[]) => Promise<{ ok: boolean; message: string }>;
  onOpenVipMarket?: () => void;
  onOpenRewards?: () => void;
  onBack: () => void;
  onSelectApp: (app: AppEntry, mode?: 'download' | 'update') => void;
  onDownload: (app: AppEntry, version?: AppVersion | null) => void;
  onDownloaded?: (appId: string) => void;
  onToggleSave: (app: AppEntry) => void;
  onToggleFollow: (dev: DeveloperProfile) => void;
  onRequestAuth: () => void;
  onReviewUpdated: () => void;
  onOpenChat?: (app: AppEntry) => void;
}

type DownloadStage =
  | 'idle'
  | 'verifying'
  | 'checking-access'
  | 'signing'
  | 'downloading'
  | 'recording'
  | 'completed'
  | 'error';

function toDateObj(value: unknown): Date | null {
  if (!value) return null;
  if (
    typeof value === 'object' &&
    value !== null &&
    'toDate' in value &&
    typeof (value as { toDate: () => Date }).toDate === 'function'
  ) {
    return (value as { toDate: () => Date }).toDate();
  }
  if (value instanceof Date) return value;
  if (typeof value === 'string' || typeof value === 'number') {
    const parsed = new Date(value);
    if (!Number.isNaN(parsed.getTime())) return parsed;
  }
  return null;
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${Math.round(bytes)} B`;
}

export function AppDetailView({
  app,
  developer,
  user,
  isSaved,
  isFollowingDev,
  hasDownloaded,
  actionMode = 'download',
  tokenBalance = 0,
  isUnlocked = false,
  unlockProof,
  vipMembership = null,
  vipPlans = [],
  vipOffers = [],
  vipSettings = null,
  userVipOrders = [],
  userRefundRequests = [],
  onRefundSubmitted,
  onUnlockWithTokens,
  onPurchaseVipProduct,
  onRedeemVipTokenOffer,
  onOpenVipMarket,
  onOpenRewards,
  onBack,
  onDownloaded,
  onToggleSave,
  onToggleFollow,
  onRequestAuth,
  onReviewUpdated,
  onOpenChat,
}: AppDetailViewProps) {
  const { currency, formatPrice } = usePreferences();
  const [versions, setVersions] = useState<AppVersion[]>([]);
  const [reviews, setReviews] = useState<AppReview[]>([]);
  const [selectedVersion, setSelectedVersion] = useState<AppVersion | null>(null);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [descExpanded, setDescExpanded] = useState(false);
  const [copiedHash, setCopiedHash] = useState(false);
  const [shareCopied, setShareCopied] = useState(false);

  // Live server verification
  const [securityState, setSecurityState] = useState<'checking' | 'verified' | 'unavailable'>(
    'checking'
  );
  const [liveSha256, setLiveSha256] = useState(app.sha256);
  const [liveFileSizeLabel, setLiveFileSizeLabel] = useState(app.fileSizeLabel);

  // Inline real download state
  const [dlStage, setDlStage] = useState<DownloadStage>('idle');
  const [dlProgress, setDlProgress] = useState(0);
  const [dlLoadedBytes, setDlLoadedBytes] = useState(0);
  const [dlTotalBytes, setDlTotalBytes] = useState(0);
  const [dlUrl, setDlUrl] = useState('');
  const [dlFileName, setDlFileName] = useState('');
  const [dlError, setDlError] = useState('');
  const [sessionDownloadsDelta, setSessionDownloadsDelta] = useState(0);
  const [unlockBusy, setUnlockBusy] = useState(false);
  const downloadAbortRef = useRef<AbortController | null>(null);
  const [accessNotice, setAccessNotice] = useState<{
    ok: boolean;
    message: string;
    showRewards?: boolean;
    showVip?: boolean;
  } | null>(null);

  const pricing = useMemo(() => getAppPricing(app), [app]);
  const vipRes = useMemo(
    () =>
      resolveAppVipAccess({
        app,
        membership: vipMembership,
        plans: vipPlans,
        offers: vipOffers,
        settings: vipSettings,
        isUnlocked,
      }),
    [app, isUnlocked, vipMembership, vipOffers, vipPlans, vipSettings]
  );
  const requiresVipGate = !vipRes.canAccess && !isUnlocked;
  const effectiveTokenPrice =
    vipRes.effectiveTokenCost > 0 ? vipRes.effectiveTokenCost : pricing.tokenPrice;
  const requiresTokenUnlock = pricing.type === 'token' && !isUnlocked;
  const requiresPaidPurchase = pricing.type === 'paid' && !isUnlocked;

  // Review composer & filtering
  const [rating, setRating] = useState(5);
  const [hoverRating, setHoverRating] = useState<number | null>(null);
  const [reviewTitle, setReviewTitle] = useState('');
  const [reviewBody, setReviewBody] = useState('');
  const [submittingReview, setSubmittingReview] = useState(false);
  const [reviewNotice, setReviewNotice] = useState('');
  const [votedReviewers, setVotedReviewers] = useState<Set<string>>(new Set());
  const [starFilter, setStarFilter] = useState<number | 'all'>('all');
  const [commentSort, setCommentSort] = useState<'newest' | 'helpful' | 'highest' | 'lowest'>('newest');
  const [visibleReviewsCount, setVisibleReviewsCount] = useState(5);
  const [composerOpen, setComposerOpen] = useState(false);

  // Report modal
  const [reportTarget, setReportTarget] = useState<{ type: 'app' | 'review'; id: string } | null>(
    null
  );
  const [reportReason, setReportReason] = useState<ReportReason>('misleading');
  const [reportDetails, setReportDetails] = useState('');
  const [reportStatus, setReportStatus] = useState('');
  const [sellerIsVip, setSellerIsVip] = useState(false);

  // 24h Escrow refund request modal
  const [refundOpen, setRefundOpen] = useState(false);
  const [refundReason, setRefundReason] = useState<'broken' | 'misleading' | 'security' | 'other'>('broken');
  const [refundDetails, setRefundDetails] = useState('');
  const [refundBusy, setRefundBusy] = useState(false);
  const [refundMsg, setRefundMsg] = useState('');
  const [localRefund, setLocalRefund] = useState<RefundRequest | null>(null);

  const previewStripRef = useRef<HTMLDivElement>(null);
  const touchStartXRef = useRef<number | null>(null);

  const activeStorageId = selectedVersion?.apkStorageId || app.apkStorageId;
  const activeVersionLabel = selectedVersion?.versionName || app.currentVersion;
  const activeVersionCode = selectedVersion?.versionCode || app.currentVersionCode;
  const activeMinAndroid = selectedVersion?.minAndroid || app.minAndroid;
  const activeSha = liveSha256 || selectedVersion?.sha256 || app.sha256;
  const activeSizeLabel = liveFileSizeLabel || selectedVersion?.fileSizeLabel || app.fileSizeLabel;

  const palette = APP_ICON_PALETTES[app.id] || {
    bg: '#112520',
    accent: '#10B981',
    monogram: app.title.slice(0, 2).toUpperCase(),
  };

  // Cover image fills the entire hero card
  const coverImage = useMemo(() => {
    if (app.bannerUrl && isSafeUrl(app.bannerUrl)) return app.bannerUrl;
    const firstShot = (app.screenshots || []).find((u) => isSafeUrl(u));
    return firstShot || '';
  }, [app.bannerUrl, app.screenshots]);

  const screenshotsKey = (app.screenshots || []).join('|');
  const [coverFailed, setCoverFailed] = useState(false);
  const [backdropFailed, setBackdropFailed] = useState(false);
  const [failedShots, setFailedShots] = useState<Record<string, boolean>>({});

  useEffect(() => {
    setCoverFailed(false);
  }, [coverImage]);

  useEffect(() => {
    setFailedShots({});
  }, [app.id, screenshotsKey]);

  // Uploaded app page preview screenshots
  const previewScreenshots = useMemo(() => {
    return (app.screenshots || []).filter((u) => isSafeUrl(u) && !failedShots[u]);
  }, [app.screenshots, failedShots]);

  const activeCover = coverImage && !coverFailed ? coverImage : '';
  const heroBackdropSrc =
    activeCover || (app.iconUrl && isSafeUrl(app.iconUrl) ? app.iconUrl : '');

  useEffect(() => {
    setBackdropFailed(false);
  }, [heroBackdropSrc]);

  useEffect(() => {
    downloadAbortRef.current?.abort();
    downloadAbortRef.current = null;
    setSelectedVersion(null);
    setDescExpanded(false);
    setReviewNotice('');
    setDlStage('idle');
    setDlProgress(0);
    setDlLoadedBytes(0);
    setDlTotalBytes(0);
    setDlError('');
    setDlUrl('');
    setSessionDownloadsDelta(0);
    setAccessNotice(null);
    setLightboxIndex(null);
    setLocalRefund(null);
    setRefundMsg('');
  }, [app.id]);

  useEffect(() => {
    return () => {
      downloadAbortRef.current?.abort();
      downloadAbortRef.current = null;
    };
  }, []);

  const handleCancelDownload = useCallback(() => {
    downloadAbortRef.current?.abort();
    downloadAbortRef.current = null;
    setDlStage('idle');
    setDlProgress(0);
    setDlLoadedBytes(0);
    setDlTotalBytes(0);
    setDlError('');
  }, []);

  useEffect(() => {
    fetchAppVersions(app.id)
      .then((v) => setVersions(v))
      .catch(() => setVersions([]));
    fetchAppReviews(app.id)
      .then((r) => setReviews(r))
      .catch(() => setReviews([]));
    if (app.developerOwnerUid) {
      checkSellerVipStatus(app.developerOwnerUid)
        .then((res) => setSellerIsVip(res.isVipSeller))
        .catch(() => setSellerIsVip(false));
    } else {
      setSellerIsVip(false);
    }
  }, [app.developerOwnerUid, app.id, app.currentVersion, app.currentVersionCode, app.apkStorageId]);

  useEffect(() => {
    let cancelled = false;
    setSecurityState('checking');
    setLiveSha256(selectedVersion?.sha256 || app.sha256);
    setLiveFileSizeLabel(selectedVersion?.fileSizeLabel || app.fileSizeLabel);

    checkApkAvailability(activeStorageId)
      .then((meta) => {
        if (cancelled) return;
        if (meta.available) {
          setSecurityState('verified');
          setLiveSha256(meta.sha256);
          setLiveFileSizeLabel(meta.fileSizeLabel);
        } else {
          setSecurityState('unavailable');
        }
      })
      .catch(() => {
        if (!cancelled) setSecurityState('unavailable');
      });

    return () => {
      cancelled = true;
    };
  }, [activeStorageId, app.fileSizeLabel, app.sha256, selectedVersion]);

  useEffect(() => {
    if (lightboxIndex === null && !reportTarget) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (reportTarget) setReportTarget(null);
        else setLightboxIndex(null);
      }
      if (lightboxIndex === null) return;
      if (e.key === 'ArrowRight') {
        setLightboxIndex((prev) =>
          prev === null ? null : (prev + 1) % previewScreenshots.length
        );
      }
      if (e.key === 'ArrowLeft') {
        setLightboxIndex((prev) =>
          prev === null
            ? null
            : (prev - 1 + previewScreenshots.length) % previewScreenshots.length
        );
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKey);
    };
  }, [lightboxIndex, reportTarget, previewScreenshots.length]);

  const totalDownloads = (app.downloadCount || 0) + sessionDownloadsDelta;

  const avgDailyRate = useMemo(() => {
    const created = toDateObj(app.createdAt);
    if (!created || totalDownloads <= 0) return null;
    const days = Math.max(1, (Date.now() - created.getTime()) / (1000 * 60 * 60 * 24));
    return Math.round(totalDownloads / days);
  }, [app.createdAt, totalDownloads]);

  const handleCopyHash = async () => {
    if (!activeSha) return;
    try {
      await navigator.clipboard.writeText(activeSha);
      setCopiedHash(true);
      setTimeout(() => setCopiedHash(false), 1800);
    } catch {
      // Ignore
    }
  };

  const handleShare = async () => {
    const shareUrl = `${window.location.origin}/app/${encodeURIComponent(app.id)}`;
    if (navigator.share) {
      try {
        await navigator.share({
          title: `${app.title} — Vortex Premium Market`,
          text: app.shortDescription,
          url: shareUrl,
        });
        return;
      } catch {
        // Fallback to clipboard
      }
    }
    try {
      await navigator.clipboard.writeText(shareUrl);
      setShareCopied(true);
      setTimeout(() => setShareCopied(false), 1800);
    } catch {
      // Ignore
    }
  };

  const handlePrimaryAction = useCallback(async () => {
    if (unlockBusy) return;
    setAccessNotice(null);

    if (requiresVipGate) {
      if (!user) {
        onRequestAuth();
        return;
      }
      setAccessNotice({
        ok: false,
        message: vipRes.blockReason || 'Active VIP membership required for this release.',
        showVip: true,
      });
      return;
    }

    if (requiresTokenUnlock) {
      if (!user) {
        onRequestAuth();
        return;
      }
      if (tokenBalance < effectiveTokenPrice) {
        setAccessNotice({
          ok: false,
          message: `You need ${effectiveTokenPrice - tokenBalance} more VTX tokens to unlock this app.`,
          showRewards: true,
        });
        return;
      }
      setUnlockBusy(true);
      try {
        if (vipRes.vipTokenOffer && onRedeemVipTokenOffer) {
          const res = await onRedeemVipTokenOffer(vipRes.vipTokenOffer, [app]);
          setAccessNotice({ ok: res.ok, message: res.message, showRewards: !res.ok });
        } else if (onUnlockWithTokens) {
          const res = await onUnlockWithTokens(app, effectiveTokenPrice);
          setAccessNotice({ ok: res.ok, message: res.message, showRewards: !res.ok });
        }
      } finally {
        setUnlockBusy(false);
      }
      return;
    }

    if (requiresPaidPurchase) {
      if (!user) {
        onRequestAuth();
        return;
      }
      if (!onPurchaseVipProduct) {
        setAccessNotice({
          ok: false,
          message: 'Checkout service unavailable.',
        });
        return;
      }
      setUnlockBusy(true);
      try {
        const res = await onPurchaseVipProduct(app);
        if (res.message) {
          setAccessNotice({
            ok: res.ok,
            message: res.message,
          });
        }
      } finally {
        setUnlockBusy(false);
      }
      return;
    }

    if (
      dlStage === 'verifying' ||
      dlStage === 'checking-access' ||
      dlStage === 'signing' ||
      dlStage === 'downloading' ||
      dlStage === 'recording'
    ) {
      return;
    }

    setDlError('');
    setDlProgress(0);
    setDlLoadedBytes(0);
    setDlTotalBytes(0);

    downloadAbortRef.current?.abort();
    const controller = new AbortController();
    downloadAbortRef.current = controller;
    const isAbortedError = (e: unknown): boolean =>
      controller.signal.aborted || (e instanceof DOMException && e.name === 'AbortError');

    try {
      setDlStage('verifying');
      const availability = await checkApkAvailability(activeStorageId);
      if (controller.signal.aborted) return;
      if (!availability.available) {
        setSecurityState('unavailable');
        throw new Error('Package unavailable on server.');
      }
      setSecurityState('verified');
      setLiveSha256(availability.sha256);
      setLiveFileSizeLabel(availability.fileSizeLabel);

      setDlStage('checking-access');
      if (app.status !== 'approved') {
        throw new Error('Pending administrator approval.');
      }

      setDlStage('signing');
      const extMatch = activeStorageId.match(/(\.[a-zA-Z0-9]{1,16})$/);
      const fileExt = extMatch ? extMatch[1].toLowerCase() : '.apk';
      const fileName = `${app.id}-${activeVersionLabel}${fileExt}`;
      const signed = await requestSignedDownload({
        storageId: activeStorageId,
        fileName,
        expectedSha256: availability.sha256.length === 64 ? availability.sha256 : undefined,
        appId: app.id,
        membershipProof: vipMembership?.verificationProof,
        unlockProof,
        accessPolicy: {
          vipOnly: vipRes.isVipOnly || vipRes.isVipTokenExclusive,
          eligibleTiers: vipRes.eligibleTiers,
          earlyAccessStartAt: vipRes.earlyAccessStartMs
            ? new Date(vipRes.earlyAccessStartMs).toISOString()
            : app.earlyAccessStartAt,
          publicReleaseAt: vipRes.publicReleaseMs
            ? new Date(vipRes.publicReleaseMs).toISOString()
            : app.publicReleaseAt,
        },
      });
      if (controller.signal.aborted) return;
      setDlUrl(signed.downloadUrl);
      setDlFileName(fileName);
      setDlTotalBytes(signed.fileSizeBytes);

      setDlStage('downloading');
      const CHUNK_SIZE = 4 * 1024 * 1024; // 4 MB chunks stay well under Cloud Run / proxy response caps
      const totalSize = signed.fileSizeBytes || 0;
      const readErrorMsg = async (resp: Response): Promise<string> => {
        try {
          const data = (await resp.json()) as { error?: string };
          if (data?.error) return data.error;
        } catch {
          // Non-JSON proxy error
        }
        return `Download stream failed (HTTP ${resp.status}). Retry.`;
      };

      let blob: Blob;
      if (totalSize > 8 * 1024 * 1024) {
        const chunks: BlobPart[] = [];
        let offset = 0;
        let resolvedTotal = totalSize;
        while (offset < resolvedTotal) {
          if (controller.signal.aborted) return;
          const end = Math.min(offset + CHUNK_SIZE - 1, resolvedTotal - 1);
          let chunkResp: Response | null = null;
          let lastErr: Error | null = null;
          for (let attempt = 0; attempt < 3; attempt += 1) {
            if (controller.signal.aborted) return;
            try {
              const r = await fetch(signed.downloadUrl, {
                headers: { Range: `bytes=${offset}-${end}` },
                signal: controller.signal,
              });
              if (r.ok || r.status === 206) {
                chunkResp = r;
                break;
              }
              lastErr = new Error(await readErrorMsg(r));
              if (r.status === 403 || r.status === 404 || r.status === 409) {
                throw lastErr;
              }
            } catch (e) {
              if (isAbortedError(e)) return;
              lastErr = e instanceof Error ? e : new Error('Download stream failed. Retry.');
              if (
                lastErr.message.includes('expired') ||
                lastErr.message.includes('invalid') ||
                lastErr.message.includes('integrity') ||
                lastErr.message.includes('no longer available')
              ) {
                throw lastErr;
              }
            }
            if (controller.signal.aborted) return;
            await new Promise<void>((resolve) => {
              const timer = window.setTimeout(resolve, 600 * (attempt + 1));
              controller.signal.addEventListener(
                'abort',
                () => {
                  window.clearTimeout(timer);
                  resolve();
                },
                { once: true }
              );
            });
          }
          if (controller.signal.aborted) return;
          if (!chunkResp) {
            throw lastErr || new Error('Download stream failed. Retry.');
          }
          if (chunkResp.status === 200 && offset === 0) {
            const fullBlob = await chunkResp.blob();
            if (controller.signal.aborted) return;
            setDlLoadedBytes(fullBlob.size);
            blob = fullBlob;
            offset = resolvedTotal;
            chunks.length = 0;
            chunks.push(fullBlob);
            break;
          }
          const rangeHeader = chunkResp.headers.get('content-range') || '';
          const totalMatch = /\/(\d+)$/.exec(rangeHeader);
          if (totalMatch) {
            resolvedTotal = Number(totalMatch[1]);
            setDlTotalBytes(resolvedTotal);
          }
          const buf = await chunkResp.arrayBuffer();
          if (controller.signal.aborted) return;
          if (buf.byteLength === 0) {
            throw new Error('Download stream ended prematurely. Retry.');
          }
          chunks.push(buf);
          offset += buf.byteLength;
          setDlLoadedBytes(offset);
          if (resolvedTotal > 0) {
            setDlProgress(Math.min(100, Math.round((offset / resolvedTotal) * 100)));
          }
        }
        if (controller.signal.aborted) return;
        blob =
          chunks.length === 1 && chunks[0] instanceof Blob
            ? chunks[0]
            : new Blob(chunks, { type: 'application/vnd.android.package-archive' });
      } else {
        const response = await fetch(signed.downloadUrl, { signal: controller.signal });
        if (!response.ok) {
          throw new Error(await readErrorMsg(response));
        }
        const len = Number(response.headers.get('content-length') || 0);
        const expectedTotal = len > 0 ? len : totalSize;
        setDlTotalBytes(expectedTotal);

        if (response.body) {
          const reader = response.body.getReader();
          const chunks: BlobPart[] = [];
          let received = 0;
          while (true) {
            if (controller.signal.aborted) {
              await reader.cancel().catch(() => {});
              return;
            }
            const { done, value } = await reader.read();
            if (done) break;
            if (value) {
              chunks.push(value);
              received += value.byteLength;
              setDlLoadedBytes(received);
              if (expectedTotal > 0) {
                setDlProgress(Math.min(100, Math.round((received / expectedTotal) * 100)));
              }
            }
          }
          blob = new Blob(chunks, { type: 'application/vnd.android.package-archive' });
        } else {
          blob = await response.blob();
          setDlLoadedBytes(blob.size);
        }
      }

      if (controller.signal.aborted) return;
      setDlProgress(100);

      const objectUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = objectUrl;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(objectUrl), 10000);

      setDlStage('recording');
      await recordDownloadAndIncrement(
        app,
        {
          versionName: activeVersionLabel,
          versionCode: activeVersionCode,
          fileSizeLabel: signed.fileSizeLabel,
          sha256: signed.sha256,
        },
        user?.uid
      );
      if (onDownloaded) {
        onDownloaded(app.id);
      } else {
        setSessionDownloadsDelta((d) => d + 1);
      }
      setDlStage('completed');
    } catch (err) {
      if (isAbortedError(err)) {
        setDlStage('idle');
        setDlProgress(0);
        setDlLoadedBytes(0);
        setDlTotalBytes(0);
        setDlError('');
        return;
      }
      setDlStage('error');
      setDlError(err instanceof Error ? err.message : 'Download failed.');
    } finally {
      if (downloadAbortRef.current === controller) {
        downloadAbortRef.current = null;
      }
    }
  }, [
    activeStorageId,
    activeVersionCode,
    activeVersionLabel,
    app,
    dlStage,
    effectiveTokenPrice,
    onDownloaded,
    onPurchaseVipProduct,
    onRedeemVipTokenOffer,
    onRequestAuth,
    onUnlockWithTokens,
    requiresPaidPurchase,
    requiresTokenUnlock,
    requiresVipGate,
    tokenBalance,
    unlockBusy,
    unlockProof,
    user,
    vipMembership?.verificationProof,
    vipRes,
  ]);

  const handleReviewSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      onRequestAuth();
      return;
    }
    if (reviewBody.trim().length < 5) {
      setReviewNotice('Write at least 5 characters.');
      return;
    }
    setSubmittingReview(true);
    setReviewNotice('');
    try {
      await submitReview({
        app,
        user,
        rating,
        title: reviewTitle,
        body: reviewBody,
        verifiedDownload: hasDownloaded || dlStage === 'completed',
      });
      setReviewTitle('');
      setReviewBody('');
      setReviewNotice('Comment posted.');
      const updated = await fetchAppReviews(app.id);
      setReviews(updated);
      onReviewUpdated();
    } catch {
      setReviewNotice('Could not post right now.');
    } finally {
      setSubmittingReview(false);
    }
  };

  const handleHelpful = async (authorUid: string) => {
    if (!user) {
      onRequestAuth();
      return;
    }
    if (votedReviewers.has(authorUid)) return;
    const added = await voteReviewHelpful(app.id, authorUid, user.uid);
    if (added) {
      setVotedReviewers((prev) => new Set(prev).add(authorUid));
      setReviews((prev) =>
        prev.map((r) => (r.authorUid === authorUid ? { ...r, helpfulCount: r.helpfulCount + 1 } : r))
      );
    }
  };

  const handleSubmitReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      onRequestAuth();
      return;
    }
    if (!reportTarget || reportDetails.trim().length < 5) return;
    try {
      await submitReport({
        targetType: reportTarget.type,
        targetId: reportTarget.id,
        appId: app.id,
        appTitle: app.title,
        reason: reportReason,
        details: reportDetails,
        reporterUid: user.uid,
      });
      setReportStatus('Report sent.');
      setReportDetails('');
      setTimeout(() => {
        setReportTarget(null);
        setReportStatus('');
      }, 1100);
    } catch {
      setReportStatus('Failed to send.');
    }
  };

  const matchingPaidOrder = useMemo(() => {
    return (
      userVipOrders.find(
        (o) =>
          (o.appId === app.id || o.bundledAppIds?.includes(app.id)) &&
          Number(o.finalPaidUsd || 0) > 0
      ) || null
    );
  }, [app.id, userVipOrders]);

  const activeOrderCreatedMs = useMemo(
    () => (matchingPaidOrder ? toDateObj(matchingPaidOrder.createdAt)?.getTime() || Date.now() : 0),
    [matchingPaidOrder]
  );

  const existingRefundForApp = useMemo(() => {
    if (localRefund && localRefund.appId === app.id) return localRefund;
    if (!matchingPaidOrder) return null;
    return userRefundRequests.find((r) => r.orderId === matchingPaidOrder.id) || null;
  }, [app.id, localRefund, matchingPaidOrder, userRefundRequests]);

  const escrowHoursLeft = useMemo(() => {
    if (!matchingPaidOrder || matchingPaidOrder.status === 'refunded' || activeOrderCreatedMs <= 0) {
      return 0;
    }
    const remainingMs = 86_400_000 - (Date.now() - activeOrderCreatedMs);
    return remainingMs > 0 ? Math.max(1, Math.ceil(remainingMs / 3_600_000)) : 0;
  }, [activeOrderCreatedMs, matchingPaidOrder]);

  const handleSubmitRefund = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !matchingPaidOrder || refundBusy) return;
    if (refundDetails.trim().length < 10) {
      setRefundMsg('Please describe the issue in at least 10 characters.');
      return;
    }
    setRefundBusy(true);
    setRefundMsg('');
    try {
      const created = await submitRefundRequest({
        order: matchingPaidOrder,
        user,
        reason: refundReason,
        details: refundDetails,
      });
      setLocalRefund(created);
      onRefundSubmitted?.(created);
      setRefundMsg('24h escrow refund request submitted for admin review.');
      setRefundDetails('');
      window.setTimeout(() => {
        setRefundOpen(false);
        setRefundMsg('');
      }, 1300);
    } catch (err) {
      setRefundMsg(err instanceof Error ? err.message : 'Unable to submit refund request.');
    } finally {
      setRefundBusy(false);
    }
  };

  const isBusy =
    dlStage === 'verifying' ||
    dlStage === 'checking-access' ||
    dlStage === 'signing' ||
    dlStage === 'downloading' ||
    dlStage === 'recording';

  const scrollPreviews = (dir: -1 | 1) => {
    previewStripRef.current?.scrollBy({ left: dir * 340, behavior: 'smooth' });
  };

  const ratingBars = useMemo(() => {
    const counts = [0, 0, 0, 0, 0];
    reviews.forEach((r) => {
      if (r.rating >= 1 && r.rating <= 5) counts[r.rating - 1] += 1;
    });
    return [5, 4, 3, 2, 1].map((stars) => ({
      stars,
      count: counts[stars - 1],
      pct: reviews.length > 0 ? Math.round((counts[stars - 1] / reviews.length) * 100) : 0,
    }));
  }, [reviews]);

  const userExistingReview = useMemo(
    () => (user ? reviews.find((r) => r.authorUid === user.uid) || null : null),
    [reviews, user]
  );

  // Prefill composer when user already has a comment on this APK
  useEffect(() => {
    if (userExistingReview) {
      setRating(userExistingReview.rating);
      setReviewTitle(userExistingReview.title || '');
      setReviewBody(userExistingReview.body || '');
    }
  }, [userExistingReview?.authorUid]);

  const filteredReviews = useMemo(() => {
    const base = starFilter === 'all' ? [...reviews] : reviews.filter((r) => r.rating === starFilter);
    base.sort((a, b) => {
      if (commentSort === 'helpful') return (b.helpfulCount || 0) - (a.helpfulCount || 0);
      if (commentSort === 'highest') return b.rating - a.rating;
      if (commentSort === 'lowest') return a.rating - b.rating;
      const ta = toDateObj(a.updatedAt || a.createdAt)?.getTime() || 0;
      const tb = toDateObj(b.updatedAt || b.createdAt)?.getTime() || 0;
      return tb - ta;
    });
    return base;
  }, [commentSort, reviews, starFilter]);

  const displayedReviews = useMemo(
    () => filteredReviews.slice(0, visibleReviewsCount),
    [filteredReviews, visibleReviewsCount]
  );

  const ratingLabelMap: Record<number, string> = {
    1: 'Poor',
    2: 'Fair',
    3: 'Good',
    4: 'Great',
    5: 'Amazing',
  };

  const activePickerRating = hoverRating ?? rating;

  const avatarTint = (seed: string) => {
    const colors = [
      'from-emerald-500 to-teal-600',
      'from-amber-400 to-orange-500',
      'from-sky-500 to-indigo-600',
      'from-rose-500 to-pink-600',
      'from-violet-500 to-purple-600',
      'from-cyan-500 to-blue-600',
    ];
    let hash = 0;
    for (let i = 0; i < seed.length; i += 1) hash = (hash * 31 + seed.charCodeAt(i)) | 0;
    return colors[Math.abs(hash) % colors.length];
  };

  const descriptionText = app.description || app.shortDescription;
  const shouldTruncate = descriptionText.length > 210 && !descExpanded;
  const watermarkChar = (app.title || 'V').trim().charAt(0).toUpperCase();

  return (
    <div className="space-y-8 pb-10 max-w-4xl mx-auto">
      {/* 1. BLURRED LOW-LIGHT COVER HERO CARD WITH FLOATING FOOTER DOCK */}
      <section className="relative w-full rounded-[28px] sm:rounded-[34px] overflow-hidden bg-[#0D0F14] ring-1 ring-white/[0.10] shadow-[0_28px_64px_-24px_rgba(0,0,0,0.78)] spring-rise">
        {/* Blurred, low-light cover backdrop matching the product artwork */}
        {heroBackdropSrc && !backdropFailed ? (
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
            <img
              src={heroBackdropSrc}
              alt=""
              referrerPolicy="no-referrer"
              onError={() => setBackdropFailed(true)}
              className="w-full h-full object-cover scale-110 blur-2xl brightness-[0.34] contrast-110 saturate-125"
            />
            <div className="absolute inset-0 bg-gradient-to-b from-[#0A0C10]/55 via-[#0A0C10]/62 to-[#0A0C10]/92" />
          </div>
        ) : (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-24 -right-20 w-80 h-80 sm:w-[420px] sm:h-[420px] rounded-full blur-3xl opacity-30"
            style={{
              background: `radial-gradient(circle, ${palette.accent}45 0%, transparent 70%)`,
            }}
          />
        )}

        {/* Quiet typographic watermark for subtle editorial depth */}
        <span
          aria-hidden="true"
          className="pointer-events-none select-none absolute -right-4 top-6 sm:right-6 sm:-top-4 font-display font-extrabold text-[190px] sm:text-[260px] leading-none text-white/[0.035] tracking-tighter"
        >
          {watermarkChar}
        </span>

        {/* Top Navigation Controls */}
        <div className="relative z-20 flex items-center justify-between gap-2 px-4 pt-4 sm:px-6 sm:pt-6">
          <button
            type="button"
            onClick={onBack}
            className="w-10 h-10 rounded-full bg-black/45 hover:bg-black/65 backdrop-blur-md text-white border border-white/15 shadow-[0_8px_20px_-8px_rgba(0,0,0,0.6)] flex items-center justify-center transition-all active:scale-95"
            aria-label="Go back"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onToggleSave(app)}
              className={`w-10 h-10 rounded-full backdrop-blur-md border shadow-[0_8px_20px_-8px_rgba(0,0,0,0.6)] flex items-center justify-center transition-all active:scale-95 ${
                isSaved
                  ? 'bg-[#059669] border-[#10B981] text-white'
                  : 'bg-black/45 border-white/15 text-white/90 hover:bg-black/65'
              }`}
              aria-label={isSaved ? 'Remove from saved' : 'Save app'}
            >
              <Heart className={`w-4 h-4 ${isSaved ? 'fill-white' : ''}`} />
            </button>
            <button
              type="button"
              onClick={handleShare}
              className="w-10 h-10 rounded-full bg-black/45 hover:bg-black/65 backdrop-blur-md text-white/90 border border-white/15 shadow-[0_8px_20px_-8px_rgba(0,0,0,0.6)] flex items-center justify-center transition-all active:scale-95"
              aria-label={shareCopied ? 'Link copied' : 'Share'}
            >
              {shareCopied ? (
                <Check className="w-4 h-4 text-[#34D399]" />
              ) : (
                <Share2 className="w-4 h-4" />
              )}
            </button>
            <button
              type="button"
              onClick={() => {
                if (!user) return onRequestAuth();
                setReportTarget({ type: 'app', id: app.id });
              }}
              className="w-10 h-10 rounded-full bg-black/45 hover:bg-black/65 backdrop-blur-md text-white/90 border border-white/15 shadow-[0_8px_20px_-8px_rgba(0,0,0,0.6)] flex items-center justify-center transition-all active:scale-95"
              aria-label="Report app"
            >
              <Flag className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Main Editorial Content: crisp artwork + calm light typography over dark glass */}
        <div className="relative z-10 grid grid-cols-1 md:grid-cols-[1.08fr_0.92fr] gap-6 md:gap-9 items-center px-5 pt-5 pb-24 sm:px-8 sm:pt-6 sm:pb-28">
          {/* Artwork (shows first on mobile for instant visual hook) */}
          <div className="order-1 md:order-2 flex justify-center md:justify-end">
            <div className="relative w-full max-w-[360px] md:max-w-none">
              {activeCover ? (
                <div className="relative aspect-[16/10.5] w-full rounded-[22px] sm:rounded-[26px] overflow-hidden bg-[#0D0F13] shadow-[0_24px_48px_-14px_rgba(0,0,0,0.85)] ring-1 ring-white/20">
                  <img
                    src={activeCover}
                    alt={app.title}
                    referrerPolicy="no-referrer"
                    onError={() => setCoverFailed(true)}
                    className="w-full h-full object-cover"
                  />
                  <div
                    aria-hidden="true"
                    className="absolute inset-0 bg-gradient-to-tr from-black/20 via-transparent to-white/10 pointer-events-none"
                  />
                </div>
              ) : (
                <div className="aspect-[16/10.5] w-full rounded-[22px] sm:rounded-[26px] bg-[#161B24]/85 backdrop-blur-md ring-1 ring-white/15 shadow-[0_24px_48px_-16px_rgba(0,0,0,0.75)] flex items-center justify-center">
                  <div className="showcase-float">
                    <AppIcon
                      appId={app.id}
                      title={app.title}
                      iconUrl={app.iconUrl}
                      size="xl"
                      className="!w-28 !h-28 sm:!w-32 sm:!h-32 !rounded-[28px] shadow-[0_18px_36px_-12px_rgba(0,0,0,0.75)] !border-0 !text-4xl"
                    />
                  </div>
                </div>
              )}

              {/* App icon seal cleanly framed on bottom-left corner of artwork */}
              {activeCover && (
                <div className="absolute -bottom-5 left-4 sm:left-5 rounded-[18px] p-[3px] bg-[#10131A]/90 backdrop-blur-md ring-1 ring-white/25 shadow-[0_14px_28px_-8px_rgba(0,0,0,0.8)]">
                  <AppIcon
                    appId={app.id}
                    title={app.title}
                    iconUrl={app.iconUrl}
                    size="md"
                    className="!w-12 !h-12 sm:!w-14 sm:!h-14 !rounded-[15px] !border-0"
                  />
                </div>
              )}
            </div>
          </div>

          {/* Editorial Copy */}
          <div className={`order-2 md:order-1 min-w-0 ${activeCover ? 'pt-3 md:pt-0' : ''}`}>
            <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.09em] text-white/75">
              <span>{app.category}</span>
              <span className="text-white/30">•</span>
              <span
                className={`inline-flex items-center gap-1 ${
                  securityState === 'verified' ? 'text-[#34D399]' : 'text-white/70'
                }`}
              >
                {securityState === 'verified' && <ShieldCheck className="w-3.5 h-3.5" />}
                {securityState === 'verified'
                  ? 'Verified APK'
                  : securityState === 'checking'
                    ? 'Checking'
                    : 'Unavailable'}
              </span>
              <span className="text-white/30">•</span>
              {pricing.type === 'token' ? (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-400/20 border border-amber-400/30 text-amber-300 font-mono-nums">
                  {isUnlocked ? <Unlock className="w-3 h-3" /> : <Coins className="w-3 h-3" />}
                  {isUnlocked ? 'Unlocked' : `${effectiveTokenPrice} VTX`}
                </span>
              ) : pricing.type === 'paid' ? (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-sky-400/20 border border-sky-400/30 text-sky-200 font-mono-nums">
                  {isUnlocked ? <Unlock className="w-3 h-3" /> : <Lock className="w-3 h-3" />}
                  {isUnlocked
                    ? 'Unlocked'
                    : vipRes.discountPct > 0
                      ? `${formatAppDisplayPrice(app, currency, formatPrice, {
                          discountPct: vipRes.discountPct,
                          overrideUsd: vipRes.finalPriceUsd,
                        })} (-${vipRes.discountPct}% VIP)`
                      : formatAppDisplayPrice(app, currency, formatPrice, {
                          overrideUsd: pricing.priceUsd,
                        })}
                </span>
              ) : (
                <span className="px-2 py-0.5 rounded-full bg-emerald-400/20 border border-emerald-400/25 text-emerald-300">
                  Free
                </span>
              )}
              {(vipRes.isVipOnly || vipRes.earlyAccessStage === 'vip_only_window') && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#D4AF37]/25 border border-[#D4AF37]/35 text-[#FDE68A] font-semibold">
                  <Crown className="w-3 h-3" />
                  {vipRes.isVipOnly ? 'VIP Exclusive' : 'VIP Early Access'}
                </span>
              )}
            </div>

            <h1 className="mt-2 font-display text-[32px] sm:text-[42px] md:text-[46px] font-extrabold tracking-[-0.035em] leading-[1.04] text-white text-balance drop-shadow-[0_2px_10px_rgba(0,0,0,0.45)]">
              {app.title}
            </h1>

            <div className="mt-2 flex flex-wrap items-center gap-3">
              <p className="text-sm font-medium text-white/80 inline-flex items-center gap-1.5">
                <span>{app.developerName}</span>
                {developer?.verified && (
                  <ShieldCheck className="w-3.5 h-3.5 text-[#34D399] shrink-0" />
                )}
                {sellerIsVip && (
                  <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#FDE68A]">
                    · <Crown className="w-3 h-3 text-[#FBBF24]" /> VIP Seller
                  </span>
                )}
              </p>
              {onOpenChat && (
                <button
                  type="button"
                  onClick={() => onOpenChat(app)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/10 hover:bg-white/18 border border-white/15 backdrop-blur-md text-[11px] font-semibold text-white/90 hover:text-[#34D399] transition-colors shadow-sm"
                >
                  <MessageSquare className="w-3 h-3 text-[#34D399]" />
                  <span>Message Seller</span>
                </button>
              )}
            </div>

            {app.shortDescription && (
              <p className="mt-3.5 text-[14px] sm:text-[15px] leading-relaxed text-white/75 max-w-[44ch] line-clamp-2">
                {app.shortDescription}
              </p>
            )}

            {/* Quiet hairline metadata row */}
            <div className="mt-5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-medium text-white/65 font-mono-nums">
              <span className="text-white font-semibold">v{activeVersionLabel}</span>
              <span className="text-white/30">·</span>
              <span>Android {activeMinAndroid}+</span>
              <span className="text-white/30">·</span>
              <span>{activeSizeLabel}</span>
              <span className="text-white/30">·</span>
              <span>{formatCompactNumber(totalDownloads)} downloads</span>
            </div>
          </div>
        </div>

        {/* Floating Notice Strip for VIP gate / token unlock / paid checkout */}
        {accessNotice && !(isBusy || dlStage === 'completed' || dlStage === 'error') && (
          <div className="absolute bottom-[78px] sm:bottom-[84px] inset-x-4 sm:inset-x-6 z-30 rounded-2xl bg-[#12161F]/92 backdrop-blur-xl border border-white/15 shadow-[0_16px_34px_-12px_rgba(0,0,0,0.7)] px-4 py-2.5 flex items-center justify-between gap-3 modal-enter">
            <span
              className={`text-xs font-medium ${
                accessNotice.ok ? 'text-[#34D399]' : 'text-amber-300'
              }`}
            >
              {accessNotice.message}
            </span>
            <div className="flex items-center gap-2 shrink-0">
              {accessNotice.showVip && onOpenVipMarket && (
                <button
                  type="button"
                  onClick={onOpenVipMarket}
                  className="text-xs font-bold text-[#0D0F13] bg-[#10B981] hover:bg-[#34D399] px-3 py-1 rounded-full transition-colors"
                >
                  Open VIP Market
                </button>
              )}
              {accessNotice.showRewards && onOpenRewards && (
                <button
                  type="button"
                  onClick={onOpenRewards}
                  className="text-xs font-bold text-[#0F172A] bg-amber-300 hover:bg-amber-200 px-3 py-1 rounded-full transition-colors"
                >
                  Earn Tokens
                </button>
              )}
            </div>
          </div>
        )}

        {/* Floating Progress Strip above footer when actively downloading */}
        {(isBusy || dlStage === 'completed' || dlStage === 'error') && (
          <div className="absolute bottom-[78px] sm:bottom-[84px] inset-x-4 sm:inset-x-6 z-30 rounded-2xl bg-[#12161F]/92 backdrop-blur-xl border border-white/15 shadow-[0_16px_34px_-12px_rgba(0,0,0,0.7)] px-4 py-2.5 space-y-1.5 modal-enter">
            <div className="h-1.5 w-full rounded-full bg-white/15 overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-200 ease-out ${
                  dlStage === 'error' ? 'bg-rose-500' : 'bg-[#10B981]'
                }`}
                style={{
                  width: `${
                    dlStage === 'completed' || dlStage === 'recording'
                      ? 100
                      : dlStage === 'downloading'
                        ? Math.max(10, dlProgress)
                        : dlStage === 'error'
                          ? 100
                          : 18
                  }%`,
                }}
              />
            </div>
            <div className="flex items-center justify-between text-[11px] font-medium text-white/85 gap-2">
              <span className="truncate">
                {dlStage === 'verifying' && 'Verifying package availability & SHA-256…'}
                {dlStage === 'checking-access' && 'Checking download permissions…'}
                {dlStage === 'signing' && 'Generating secure expiring link…'}
                {dlStage === 'downloading' &&
                  `Downloading ${formatBytes(dlLoadedBytes)}${dlTotalBytes > 0 ? ` / ${formatBytes(dlTotalBytes)}` : ''}`}
                {dlStage === 'recording' && 'Recording download…'}
                {dlStage === 'completed' && `Verified APK saved (${shortHash(activeSha)})`}
                {dlStage === 'error' && dlError}
              </span>
              {(dlStage === 'verifying' ||
                dlStage === 'checking-access' ||
                dlStage === 'signing' ||
                dlStage === 'downloading') && (
                <button
                  type="button"
                  onClick={handleCancelDownload}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/10 hover:bg-rose-500/25 border border-white/15 hover:border-rose-400/40 text-[11px] font-semibold text-white/90 hover:text-rose-200 transition-colors shrink-0"
                >
                  <X className="w-3 h-3" />
                  <span>Cancel</span>
                </button>
              )}
              {dlStage === 'completed' && dlUrl && (
                <a
                  href={dlUrl}
                  download={dlFileName}
                  className="font-bold text-[#34D399] hover:underline shrink-0"
                >
                  Save again
                </a>
              )}
            </div>
          </div>
        )}

        {/* FLOATING FOOTER OVER CARD: Download Rate Count Pill + Download Button */}
        <div className="absolute bottom-4 inset-x-4 sm:bottom-5 sm:inset-x-6 z-20 flex items-center justify-between gap-3">
          {/* Floating Download Rate & Count Pill */}
          <div className="inline-flex items-center gap-3 rounded-full bg-[#10131A]/82 backdrop-blur-xl border border-white/15 shadow-[0_14px_30px_-10px_rgba(0,0,0,0.65)] px-3.5 sm:px-4 py-2 sm:py-2.5 min-w-0">
            <div className="flex items-center gap-2 min-w-0">
              <span className="w-7 h-7 rounded-full bg-[#10B981]/20 text-[#34D399] flex items-center justify-center shrink-0">
                <Download className="w-3.5 h-3.5" />
              </span>
              <div className="leading-none min-w-0">
                <p className="font-mono-nums text-[13px] font-bold text-white truncate">
                  <AnimatedCounter value={totalDownloads} compact />
                </p>
                <p className="text-[10px] font-medium text-white/65 mt-0.5 truncate">
                  {avgDailyRate !== null ? `${avgDailyRate}/day` : 'downloads'}
                </p>
              </div>
            </div>

            <div className="h-6 w-px bg-white/15 shrink-0" />

            <div className="flex items-center gap-1 shrink-0 pr-0.5">
              <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
              <span className="font-mono-nums text-[13px] font-bold text-white">
                {app.ratingCount > 0 ? app.ratingAvg.toFixed(1) : 'New'}
              </span>
            </div>
          </div>

          {/* Floating Primary Action Group (with Cancel button while actively downloading) */}
          <div className="flex items-center gap-2 shrink-0">
            {(dlStage === 'verifying' ||
              dlStage === 'checking-access' ||
              dlStage === 'signing' ||
              dlStage === 'downloading') && (
              <button
                type="button"
                onClick={handleCancelDownload}
                aria-label="Cancel download"
                title="Cancel download"
                className="w-11 h-11 rounded-full bg-[#10131A]/85 hover:bg-rose-500/90 border border-white/20 hover:border-rose-400 text-white flex items-center justify-center shadow-[0_14px_28px_-10px_rgba(0,0,0,0.65)] backdrop-blur-xl transition-all active:scale-95 shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              onClick={handlePrimaryAction}
              disabled={
                isBusy ||
                unlockBusy ||
                (!requiresVipGate && !requiresTokenUnlock && !requiresPaidPurchase && securityState === 'unavailable')
              }
              className={`cta-shimmer-wrap inline-flex items-center justify-center gap-2 px-5 sm:px-7 py-3 rounded-full text-sm font-semibold transition-all duration-200 active:scale-95 disabled:opacity-65 disabled:cursor-not-allowed shrink-0 ${
                requiresVipGate
                  ? 'bg-gradient-to-r from-[#92701C] to-[#10B981] text-[#0D0F13] shadow-[0_14px_28px_-8px_rgba(212,175,55,0.45)] hover:brightness-105 hover:-translate-y-0.5'
                  : requiresTokenUnlock
                    ? 'bg-gradient-to-r from-amber-400 to-orange-500 text-[#1A1103] shadow-[0_14px_28px_-8px_rgba(245,158,11,0.5)] hover:brightness-105 hover:-translate-y-0.5'
                    : requiresPaidPurchase
                    ? 'bg-gradient-to-r from-sky-500 to-indigo-600 text-white shadow-[0_14px_28px_-8px_rgba(14,165,233,0.45)] hover:brightness-105 hover:-translate-y-0.5'
                    : securityState === 'unavailable'
                      ? 'bg-amber-500/20 border border-amber-400/35 text-amber-200 shadow-none'
                      : dlStage === 'error'
                        ? 'bg-rose-500 text-white shadow-[0_14px_28px_-8px_rgba(244,63,94,0.45)]'
                        : dlStage === 'completed'
                          ? 'bg-[#059669] text-white shadow-[0_14px_28px_-8px_rgba(5,150,105,0.48)]'
                          : 'bg-gradient-to-r from-[#059669] to-[#10B981] text-white shadow-[0_14px_28px_-8px_rgba(5,150,105,0.48)] hover:brightness-105 hover:-translate-y-0.5'
              }`}
            >
              {isBusy || unlockBusy ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : requiresVipGate ? (
                <Crown className="w-4 h-4" />
              ) : requiresTokenUnlock ? (
                <Coins className="w-4 h-4" />
              ) : requiresPaidPurchase ? (
                <Lock className="w-4 h-4" />
              ) : securityState === 'unavailable' ? (
                <AlertCircle className="w-4 h-4" />
              ) : dlStage === 'completed' ? (
                <Check className="w-4 h-4" />
              ) : dlStage === 'error' ? (
                <AlertCircle className="w-4 h-4" />
              ) : (
                <Download className="w-4 h-4" />
              )}
              <span>
                {unlockBusy
                  ? 'Processing…'
                  : requiresVipGate
                    ? 'VIP Access Required'
                    : requiresTokenUnlock
                      ? `Unlock · ${effectiveTokenPrice} VTX`
                      : requiresPaidPurchase
                        ? vipRes.finalPriceUsd === 0
                          ? 'Claim VIP Bonus'
                          : `Buy · ${formatAppDisplayPrice(app, currency, formatPrice, {
                              discountPct: vipRes.discountPct,
                              overrideUsd: vipRes.finalPriceUsd,
                            })}`
                        : securityState === 'unavailable'
                          ? 'Unavailable'
                          : dlStage === 'downloading'
                            ? `${dlProgress}%`
                            : dlStage === 'verifying' || dlStage === 'signing' || dlStage === 'checking-access'
                              ? 'Checking…'
                              : dlStage === 'recording'
                                ? 'Saving…'
                                : dlStage === 'completed'
                                  ? actionMode === 'update'
                                    ? 'Updated'
                                    : 'Downloaded'
                                  : dlStage === 'error'
                                    ? 'Retry'
                                    : actionMode === 'update'
                                      ? 'Update'
                                      : 'Download'}
              </span>
            </button>
          </div>
        </div>
      </section>

      {!requiresVipGate && !requiresTokenUnlock && !requiresPaidPurchase && securityState === 'unavailable' && (
        <div className="mx-1 px-4 py-3 rounded-2xl bg-amber-500/10 border border-amber-400/25 text-amber-200 text-xs flex items-center gap-2.5">
          <AlertCircle className="w-4 h-4 text-amber-400 shrink-0" />
          <span>Faili la APK halipo kwenye server kwa sasa. Admin au seller anapaswa ku-upload upya APK ili Download ifanye kazi.</span>
        </div>
      )}

      {/* 2. SHORT DESCRIPTION OF THE APP */}
      <section className="space-y-4 px-1">
        <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-[#9CA3AF]">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
            <span className="font-mono-nums text-[#E5E7EB]">v{activeVersionLabel}</span>
            <span>{activeMinAndroid}</span>
            <span>Updated {formatDate(selectedVersion?.createdAt || app.updatedAt)}</span>
            <button
              type="button"
              onClick={handleCopyHash}
              className="inline-flex items-center gap-1 font-mono-nums text-[#34D399] hover:text-[#6EE7B7] transition-colors"
              title="Copy SHA-256 checksum"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              {securityState === 'verified' ? shortHash(activeSha) : securityState === 'unavailable' ? 'Unavailable' : 'Checking…'}
              {copiedHash ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
            </button>
          </div>

          {developer && (
            <button
              type="button"
              onClick={() => onToggleFollow(developer)}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#34D399] hover:text-[#6EE7B7] transition-colors"
            >
              {isFollowingDev ? (
                <>
                  <UserCheck className="w-3.5 h-3.5" /> Following {developer.studioName}
                </>
              ) : (
                <>
                  <UserPlus className="w-3.5 h-3.5" /> Follow {developer.studioName}
                </>
              )}
            </button>
          )}
        </div>

        <p className="text-[15px] sm:text-base text-[#D1D5DB] leading-[1.7] max-w-[68ch]">
          {shouldTruncate ? `${descriptionText.slice(0, 210).trim()}…` : descriptionText}
          {descriptionText.length > 210 && (
            <button
              type="button"
              onClick={() => setDescExpanded((v) => !v)}
              className="ml-2 text-sm font-semibold text-[#34D399] hover:underline"
            >
              {descExpanded ? 'Show less' : 'Read more'}
            </button>
          )}
        </p>

        {(selectedVersion?.changelog || app.whatsNew || '').trim().length > 0 && (
          <div className="rounded-2xl bg-[#14171F] border border-emerald-500/20 p-4 space-y-1.5 max-w-[68ch]">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#34D399]">
              What&apos;s New in v{activeVersionLabel}
            </p>
            <p className="text-xs sm:text-sm text-[#D1D5DB] leading-relaxed whitespace-pre-line">
              {(selectedVersion?.changelog || app.whatsNew || '').trim()}
            </p>
          </div>
        )}

        {/* Version Switcher (shown only when multiple versions exist) */}
        {versions.length > 1 && (
          <div className="flex flex-wrap items-center gap-2 pt-1">
            {versions.map((ver) => {
              const active = (selectedVersion?.id || versions[0]?.id) === ver.id;
              return (
                <button
                  key={ver.id}
                  type="button"
                  onClick={() => setSelectedVersion(ver)}
                  className={`px-3 py-1 rounded-lg font-mono-nums text-xs transition-all active:scale-95 ${
                    active
                      ? 'bg-[#10B981]/20 text-[#34D399] ring-1 ring-[#10B981]/40'
                      : 'bg-white/[0.04] text-[#9CA3AF] hover:text-white'
                  }`}
                >
                  v{ver.versionName} · {ver.fileSizeLabel}
                </button>
              );
            })}
          </div>
        )}

        {/* 24-Hour Escrow Buyer Protection Strip for Paid Apps */}
        {pricing.type === 'paid' && (
          <div className="rounded-2xl bg-[#14171F] border border-white/[0.08] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-2.5 text-xs">
              <ShieldCheck className="w-4 h-4 text-[#34D399] shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <p className="font-semibold text-[#F3F4F6]">24-Hour Escrow Buyer Protection</p>
                <p className="text-[#9CA3AF]">
                  {existingRefundForApp
                    ? `Escrow refund status: ${existingRefundForApp.status.toUpperCase()}${
                        existingRefundForApp.adminNote ? ` · ${existingRefundForApp.adminNote}` : ''
                      }`
                    : matchingPaidOrder?.status === 'refunded'
                      ? 'This order was refunded under Buyer Protection.'
                      : escrowHoursLeft > 0
                        ? `Eligible for a full refund if the APK fails to run (${escrowHoursLeft}h remaining in escrow window).`
                        : 'Paid purchases include a 24-hour refund review window if the app fails to work as described.'}
                </p>
              </div>
            </div>
            {matchingPaidOrder && !existingRefundForApp && escrowHoursLeft > 0 && (
              <button
                type="button"
                onClick={() => setRefundOpen(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/35 text-xs font-semibold text-amber-300 transition-colors shrink-0 self-start sm:self-center"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Request 24h Refund
              </button>
            )}
          </div>
        )}
      </section>

      {/* 3. APP PAGE PREVIEWS (only rendered when screenshots are uploaded) */}
      {previewScreenshots.length > 0 && (
        <section className="space-y-4">
          <div className="flex items-center justify-between px-1">
            <h2 className="text-lg font-bold text-[#F3F4F6] tracking-tight">Previews</h2>
            {previewScreenshots.length > 1 && (
              <div className="hidden sm:flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => scrollPreviews(-1)}
                  className="w-8 h-8 rounded-full bg-[#171A22] border border-white/10 text-[#D1D5DB] hover:text-white flex items-center justify-center active:scale-95 transition-all"
                  aria-label="Scroll previews left"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => scrollPreviews(1)}
                  className="w-8 h-8 rounded-full bg-[#171A22] border border-white/10 text-[#D1D5DB] hover:text-white flex items-center justify-center active:scale-95 transition-all"
                  aria-label="Scroll previews right"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            )}
          </div>

          <div
            ref={previewStripRef}
            className="flex gap-3.5 overflow-x-auto no-scrollbar snap-x snap-mandatory pb-1 -mx-5 px-5 sm:mx-0 sm:px-0"
          >
            {previewScreenshots.map((src, idx) => (
              <button
                key={`${src}-${idx}`}
                type="button"
                onClick={() => setLightboxIndex(idx)}
                className="group relative snap-start shrink-0 w-[76vw] sm:w-[290px] aspect-[16/9] rounded-2xl overflow-hidden bg-[#111419] ring-1 ring-white/10 hover:ring-[#10B981]/50 transition-all duration-300"
              >
                <img
                  src={src}
                  alt=""
                  aria-hidden="true"
                  referrerPolicy="no-referrer"
                  className="absolute inset-0 w-full h-full object-cover blur-xl scale-110 opacity-40"
                />
                <img
                  src={src}
                  alt={`${app.title} preview ${idx + 1}`}
                  referrerPolicy="no-referrer"
                  onError={() => setFailedShots((prev) => ({ ...prev, [src]: true }))}
                  className="relative z-10 w-full h-full object-contain transition-transform duration-300 group-hover:scale-[1.02]"
                />
              </button>
            ))}
          </div>
        </section>
      )}

      {/* 4. GOLD RATINGS & UPGRADED COMMENTS ON THE APK */}
      <section className="space-y-6 pt-6 border-t border-white/[0.08]">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-6">
          <div className="flex items-center gap-5 sm:gap-7">
            <div className="text-center shrink-0">
              <p className="text-4xl sm:text-5xl font-bold text-white tabular-nums leading-none">
                {app.ratingCount > 0 ? app.ratingAvg.toFixed(1) : '—'}
              </p>
              <div className="flex items-center justify-center gap-0.5 mt-2">
                {[1, 2, 3, 4, 5].map((s) => (
                  <Star
                    key={s}
                    className={`w-3.5 h-3.5 ${
                      s <= Math.round(app.ratingAvg || 0)
                        ? 'fill-amber-400 text-amber-400 drop-shadow-[0_0_5px_rgba(251,191,36,0.4)]'
                        : 'text-[#374151]'
                    }`}
                  />
                ))}
              </div>
              <p className="text-[11px] text-[#9CA3AF] mt-1.5 tabular-nums">
                {app.ratingCount} {app.ratingCount === 1 ? 'rating' : 'ratings'}
              </p>
            </div>

            {reviews.length > 0 && (
              <div className="space-y-1.5 w-48 sm:w-64">
                {ratingBars.map((bar) => {
                  const active = starFilter === bar.stars;
                  return (
                    <button
                      key={bar.stars}
                      type="button"
                      onClick={() => setStarFilter((prev) => (prev === bar.stars ? 'all' : bar.stars))}
                      className={`w-full flex items-center gap-2 text-[11px] transition-opacity ${
                        starFilter !== 'all' && !active ? 'opacity-45 hover:opacity-80' : 'opacity-100'
                      }`}
                    >
                      <span className="inline-flex items-center gap-0.5 w-7 justify-end tabular-nums text-[#E5E7EB]">
                        {bar.stars}
                        <Star className="w-2.5 h-2.5 fill-amber-400 text-amber-400" />
                      </span>
                      <div className="flex-1 h-2 rounded-full bg-white/[0.08] overflow-hidden">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-amber-500 to-amber-300 transition-all duration-300"
                          style={{ width: `${bar.pct}%` }}
                        />
                      </div>
                      <span className="w-8 text-right font-mono-nums text-[10px] text-[#9CA3AF]">
                        {bar.pct}%
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => {
              if (!user) return onRequestAuth();
              setComposerOpen((v) => !v);
            }}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-full text-xs font-bold text-[#141004] bg-gradient-to-r from-amber-300 via-amber-400 to-amber-500 hover:brightness-105 active:scale-95 transition-all shrink-0 shadow-[0_6px_18px_-6px_rgba(251,191,36,0.45)]"
          >
            <Star className="w-3.5 h-3.5 fill-[#141004]" />
            {composerOpen ? 'Close' : userExistingReview ? 'Edit review' : 'Rate & comment'}
          </button>
        </div>

        {/* Collapsible Upgraded Comment Composer */}
        {composerOpen && (
        <form
          onSubmit={handleReviewSubmit}
          className="modal-enter p-4 sm:p-5 rounded-2xl bg-[#14171F] border border-white/[0.08] space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="text-sm font-semibold text-[#F3F4F6]">
                {userExistingReview ? 'Update your review' : 'Rate & comment'}
              </span>
              {userExistingReview && (
                <p className="text-[11px] text-[#9CA3AF] mt-0.5">
                  You can edit your rating or comment anytime.
                </p>
              )}
            </div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-amber-400 min-w-[54px] text-right">
                {ratingLabelMap[activePickerRating]}
              </span>
              <div
                className="flex items-center gap-0.5"
                onMouseLeave={() => setHoverRating(null)}
              >
                {[1, 2, 3, 4, 5].map((star) => (
                  <button
                    key={star}
                    type="button"
                    onMouseEnter={() => setHoverRating(star)}
                    onClick={() => setRating(star)}
                    className="p-0.5 active:scale-90 transition-transform"
                    aria-label={`Rate ${star} stars`}
                  >
                    <Star
                      className={`w-5 h-5 transition-all duration-150 ${
                        star <= activePickerRating
                          ? 'fill-amber-400 text-amber-400 scale-105 drop-shadow-[0_0_6px_rgba(251,191,36,0.45)]'
                          : 'text-[#4B5563] hover:text-amber-300/70'
                      }`}
                    />
                  </button>
                ))}
              </div>
            </div>
          </div>

          <input
            type="text"
            value={reviewTitle}
            onChange={(e) => setReviewTitle(e.target.value)}
            maxLength={100}
            placeholder="Headline (optional)"
            className="w-full px-3.5 py-2 bg-[#0D0F13] border border-white/10 focus:border-amber-400/60 rounded-xl text-sm text-[#F3F4F6] placeholder:text-[#9CA3AF] outline-none"
          />
          <textarea
            value={reviewBody}
            onChange={(e) => setReviewBody(e.target.value)}
            maxLength={1500}
            rows={3}
            placeholder="Share how this APK performs, features you like, or any bugs…"
            className="w-full px-3.5 py-2.5 bg-[#0D0F13] border border-white/10 focus:border-amber-400/60 rounded-xl text-sm text-[#F3F4F6] placeholder:text-[#9CA3AF] outline-none resize-y"
          />
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 text-xs">
              <span className="text-[#34D399]">{reviewNotice}</span>
              <span className="font-mono-nums text-[10px] text-[#9CA3AF]">
                {reviewBody.length}/1500
              </span>
            </div>
            <button
              type="submit"
              disabled={submittingReview}
              className="px-5 py-2 text-xs font-bold text-[#141004] bg-gradient-to-r from-amber-300 via-amber-400 to-amber-500 hover:brightness-105 rounded-xl transition-all active:scale-95 disabled:opacity-60 shadow-[0_6px_18px_-6px_rgba(251,191,36,0.45)]"
            >
              {user ? (submittingReview ? 'Saving…' : userExistingReview ? 'Update' : 'Post') : 'Sign In'}
            </button>
          </div>
        </form>
        )}

        {/* Filter Chips & Sort Control */}
        {reviews.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
              <button
                type="button"
                onClick={() => setStarFilter('all')}
                className={`px-3 py-1 rounded-full text-xs font-medium transition-all whitespace-nowrap active:scale-95 ${
                  starFilter === 'all'
                    ? 'bg-amber-400 text-[#141004]'
                    : 'bg-white/[0.05] text-[#D1D5DB] hover:bg-white/[0.1]'
                }`}
              >
                All ({reviews.length})
              </button>
              {[5, 4, 3, 2, 1].map((s) => {
                const count = reviews.filter((r) => r.rating === s).length;
                if (count === 0) return null;
                const active = starFilter === s;
                return (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setStarFilter(s)}
                    className={`inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-medium transition-all whitespace-nowrap active:scale-95 ${
                      active
                        ? 'bg-amber-400 text-[#141004]'
                        : 'bg-white/[0.05] text-[#D1D5DB] hover:bg-white/[0.1]'
                    }`}
                  >
                    {s}
                    <Star className={`w-3 h-3 ${active ? 'fill-[#141004] text-[#141004]' : 'fill-amber-400 text-amber-400'}`} />
                    <span>({count})</span>
                  </button>
                );
              })}
            </div>

            <CustomSelect
              value={commentSort}
              onChange={(val) =>
                setCommentSort(val as 'newest' | 'helpful' | 'highest' | 'lowest')
              }
              accent="amber"
              className="min-w-[140px]"
              triggerClassName="bg-[#14171F] border-white/10 rounded-xl px-3 py-1.5 text-xs"
              options={[
                { value: 'newest', label: 'Newest' },
                { value: 'helpful', label: 'Most helpful' },
                { value: 'highest', label: 'Highest rated' },
                { value: 'lowest', label: 'Lowest rated' },
              ]}
            />
          </div>
        )}

        {/* Upgraded Comments List */}
        <div className="divide-y divide-white/[0.06]">
          {filteredReviews.length === 0 ? (
            <p className="text-sm text-[#9CA3AF] py-3">
              {reviews.length === 0
                ? 'No comments yet. Be the first to review.'
                : 'No comments match this star filter.'}
            </p>
          ) : (
            displayedReviews.map((rev) => {
              const initials = (rev.authorName || 'U')
                .split(' ')
                .map((w) => w[0])
                .join('')
                .slice(0, 2)
                .toUpperCase();
              const voted = votedReviewers.has(rev.authorUid);
              const isOwn = user?.uid === rev.authorUid;
              return (
                <article key={rev.authorUid} className="py-4 space-y-2">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={`w-9 h-9 rounded-full bg-gradient-to-br ${avatarTint(rev.authorUid)} text-white text-xs font-bold flex items-center justify-center shrink-0 shadow-sm`}
                      >
                        {initials}
                      </div>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span className="text-sm font-semibold text-[#F3F4F6] truncate">
                            {rev.authorName}
                            {isOwn ? ' (You)' : ''}
                          </span>
                          {rev.verifiedDownload && (
                            <span className="inline-flex items-center gap-0.5 text-[11px] font-medium text-[#34D399]">
                              <ShieldCheck className="w-3 h-3" /> Verified
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2 mt-0.5">
                          <span className="inline-flex items-center gap-0.5">
                            {[1, 2, 3, 4, 5].map((idx) => (
                              <Star
                                key={idx}
                                className={`w-3 h-3 ${
                                  idx <= rev.rating
                                    ? 'fill-amber-400 text-amber-400'
                                    : 'text-[#374151]'
                                }`}
                              />
                            ))}
                          </span>
                          <span className="text-[11px] text-[#7E8696] font-mono-nums">
                            {formatDate(rev.updatedAt)}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 text-xs shrink-0">
                      <button
                        type="button"
                        onClick={() => handleHelpful(rev.authorUid)}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full transition-all active:scale-95 ${
                          voted
                            ? 'bg-amber-400/15 text-amber-300'
                            : 'bg-white/[0.04] text-[#9CA3AF] hover:text-amber-300'
                        }`}
                        aria-label="Mark comment helpful"
                      >
                        <ThumbsUp className={`w-3 h-3 ${voted ? 'fill-amber-300' : ''}`} />
                        <span className="font-mono-nums">{rev.helpfulCount}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (!user) return onRequestAuth();
                          setReportTarget({ type: 'review', id: rev.authorUid });
                        }}
                        className="p-1.5 text-[#7E8696] hover:text-rose-400 transition-colors"
                        aria-label="Report comment"
                      >
                        <Flag className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="pl-12 space-y-1">
                    {rev.title && (
                      <h3 className="text-sm font-semibold text-[#F3F4F6]">{rev.title}</h3>
                    )}
                    <p className="text-sm text-[#C4C9D4] leading-relaxed">{rev.body}</p>
                  </div>
                </article>
              );
            })
          )}
        </div>

        {filteredReviews.length > visibleReviewsCount && (
          <button
            type="button"
            onClick={() => setVisibleReviewsCount((n) => n + 5)}
            className="w-full py-2.5 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] text-xs font-semibold text-[#E5E7EB] transition-colors active:scale-[0.99]"
          >
            Load more comments ({filteredReviews.length - visibleReviewsCount} remaining)
          </button>
        )}
      </section>

      {/* Full-Screen Preview Lightbox: Portaled above header/nav, zero scroll, zero crop */}
      {lightboxIndex !== null &&
        previewScreenshots[lightboxIndex] &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`${app.title} preview ${lightboxIndex + 1} of ${previewScreenshots.length}`}
            className="backdrop-enter fixed inset-0 z-[100] w-screen h-[100dvh] overflow-hidden bg-black flex items-center justify-center p-0 landscape:p-6 sm:landscape:p-10 select-none touch-none"
            onClick={() => setLightboxIndex(null)}
            onTouchStart={(e) => {
              touchStartXRef.current = e.touches[0]?.clientX ?? null;
            }}
            onTouchEnd={(e) => {
              if (touchStartXRef.current === null || previewScreenshots.length < 2) return;
              const endX = e.changedTouches[0]?.clientX ?? touchStartXRef.current;
              const delta = endX - touchStartXRef.current;
              touchStartXRef.current = null;
              if (Math.abs(delta) > 45) {
                setLightboxIndex((prev) => {
                  if (prev === null) return null;
                  return delta < 0
                    ? (prev + 1) % previewScreenshots.length
                    : (prev - 1 + previewScreenshots.length) % previewScreenshots.length;
                });
              }
            }}
          >
            {/* Close Button */}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setLightboxIndex(null);
              }}
              className="absolute top-4 right-4 z-20 w-10 h-10 rounded-full bg-black/65 backdrop-blur-md text-white hover:bg-white/20 border border-white/20 flex items-center justify-center active:scale-95"
              aria-label="Close preview"
            >
              <X className="w-5 h-5" />
            </button>

            {/* Prev / Next Navigation */}
            {previewScreenshots.length > 1 && (
              <>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setLightboxIndex(
                      (lightboxIndex - 1 + previewScreenshots.length) % previewScreenshots.length
                    );
                  }}
                  className="absolute left-3 landscape:left-5 top-1/2 -translate-y-1/2 z-20 w-10 h-10 sm:w-11 sm:h-11 rounded-full bg-black/60 backdrop-blur-md text-white hover:bg-white/20 border border-white/20 flex items-center justify-center active:scale-95"
                  aria-label="Previous preview"
                >
                  <ChevronLeft className="w-5 h-5" />
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setLightboxIndex((lightboxIndex + 1) % previewScreenshots.length);
                  }}
                  className="absolute right-3 landscape:right-5 top-1/2 -translate-y-1/2 z-20 w-10 h-10 sm:w-11 sm:h-11 rounded-full bg-black/60 backdrop-blur-md text-white hover:bg-white/20 border border-white/20 flex items-center justify-center active:scale-95"
                  aria-label="Next preview"
                >
                  <ChevronRight className="w-5 h-5" />
                </button>
              </>
            )}

            {/* Centered, uncropped preview image */}
            <div className="relative w-full h-full flex items-center justify-center pointer-events-none">
              <img
                key={previewScreenshots[lightboxIndex]}
                src={previewScreenshots[lightboxIndex]}
                alt={`${app.title} preview ${lightboxIndex + 1}`}
                referrerPolicy="no-referrer"
                draggable={false}
                onClick={(e) => e.stopPropagation()}
                className="banner-swap pointer-events-auto block max-w-full max-h-[100dvh] w-auto h-auto object-contain portrait:w-full landscape:max-w-[90vw] landscape:max-h-[84dvh] landscape:rounded-2xl landscape:border landscape:border-white/15 landscape:shadow-2xl"
              />
            </div>

            <span className="pointer-events-none absolute bottom-5 left-1/2 -translate-x-1/2 z-20 bg-black/65 backdrop-blur-md px-3.5 py-1 rounded-full border border-white/20 font-mono-nums text-xs text-white/90">
              {lightboxIndex + 1} / {previewScreenshots.length}
            </span>
          </div>,
          document.body
        )}

      {/* Report Modal */}
      {reportTarget &&
        typeof document !== 'undefined' &&
        createPortal(
          <div className="backdrop-enter fixed inset-0 z-[100] w-screen h-[100dvh] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
            <form
              onSubmit={handleSubmitReport}
              className="modal-enter w-full max-w-md bg-[#171A22] border border-white/10 rounded-2xl p-6 space-y-4 shadow-2xl"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold text-[#F3F4F6]">
                  Report {reportTarget.type === 'app' ? 'Application' : 'Comment'}
                </h3>
                <button
                  type="button"
                  onClick={() => setReportTarget(null)}
                  className="p-1 text-[#9CA3AF] hover:text-white"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="block text-xs text-[#9CA3AF]">
                <span className="block mb-1">Reason</span>
                <CustomSelect
                  value={reportReason}
                  onChange={(val) => setReportReason(val as ReportReason)}
                  accent="emerald"
                  triggerClassName="bg-[#0D0F13] border-white/10 rounded-xl px-3 py-2 text-sm"
                  options={[
                    { value: 'broken', label: 'Broken or non-working app' },
                    { value: 'malware', label: 'Suspicious or malicious file' },
                    { value: 'copyright', label: 'Copyright / unauthorized copy' },
                    { value: 'misleading', label: 'Misleading description' },
                    { value: 'spam', label: 'Spam content' },
                    { value: 'inappropriate', label: 'Inappropriate content' },
                    { value: 'other', label: 'Other issue' },
                  ]}
                />
              </div>
              <label className="block text-xs text-[#9CA3AF]">
                Details
                <textarea
                  required
                  minLength={5}
                  maxLength={1000}
                  rows={3}
                  value={reportDetails}
                  onChange={(e) => setReportDetails(e.target.value)}
                  placeholder="Describe the issue…"
                  className="mt-1 w-full bg-[#0D0F13] border border-white/10 rounded-xl px-3 py-2 text-sm text-[#F3F4F6] outline-none"
                />
              </label>
              {reportStatus && <p className="text-xs text-[#34D399]">{reportStatus}</p>}
              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setReportTarget(null)}
                  className="px-4 py-2 text-xs text-[#9CA3AF] hover:text-white"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 text-xs font-bold text-[#071611] bg-[#10B981] hover:bg-[#34D399] rounded-xl active:scale-95"
                >
                  Submit
                </button>
              </div>
            </form>
          </div>,
          document.body
        )}

      {/* 24-Hour Escrow Refund Request Modal */}
      {refundOpen &&
        matchingPaidOrder &&
        typeof document !== 'undefined' &&
        createPortal(
          <div className="backdrop-enter fixed inset-0 z-[100] w-screen h-[100dvh] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
            <form
              onSubmit={handleSubmitRefund}
              className="modal-enter w-full max-w-md bg-[#171A22] border border-amber-500/30 rounded-2xl p-6 space-y-4 shadow-2xl"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold text-[#F3F4F6]">24h Escrow Refund Request</h3>
                <button
                  type="button"
                  onClick={() => setRefundOpen(false)}
                  className="p-1 text-[#9CA3AF] hover:text-white"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <p className="text-xs text-[#9CA3AF] leading-relaxed">
                Order <span className="font-mono-nums text-white">{matchingPaidOrder.id}</span> ·{' '}
                <span className="font-mono-nums text-amber-300">
                  {formatPrice(matchingPaidOrder.finalPaidUsd)}
                </span>{' '}
                ({escrowHoursLeft}h left in 24h protection window)
              </p>
              <div className="block text-xs text-[#9CA3AF]">
                <span className="block mb-1">Refund Reason</span>
                <CustomSelect
                  value={refundReason}
                  onChange={(val) =>
                    setRefundReason(val as 'broken' | 'misleading' | 'security' | 'other')
                  }
                  accent="amber"
                  triggerClassName="bg-[#0D0F13] border-white/10 rounded-xl px-3 py-2 text-sm"
                  options={[
                    { value: 'broken', label: 'APK crashes or does not work' },
                    { value: 'misleading', label: 'Missing advertised features' },
                    { value: 'security', label: 'Security / safety concern' },
                    { value: 'other', label: 'Other purchase issue' },
                  ]}
                />
              </div>
              <label className="block text-xs text-[#9CA3AF]">
                Issue Details (required)
                <textarea
                  required
                  minLength={10}
                  maxLength={1000}
                  rows={3}
                  value={refundDetails}
                  onChange={(e) => setRefundDetails(e.target.value)}
                  placeholder="Describe why the app failed to run or match its description…"
                  className="mt-1 w-full bg-[#0D0F13] border border-white/10 rounded-xl px-3 py-2 text-sm text-[#F3F4F6] outline-none"
                />
              </label>
              {refundMsg && <p className="text-xs text-[#34D399]">{refundMsg}</p>}
              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setRefundOpen(false)}
                  className="px-4 py-2 text-xs text-[#9CA3AF] hover:text-white"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={refundBusy}
                  className="px-5 py-2 text-xs font-bold text-[#141004] bg-amber-400 hover:bg-amber-300 rounded-xl active:scale-95 disabled:opacity-60"
                >
                  {refundBusy ? 'Submitting…' : 'Submit Refund Request'}
                </button>
              </div>
            </form>
          </div>,
          document.body
        )}
    </div>
  );
}
