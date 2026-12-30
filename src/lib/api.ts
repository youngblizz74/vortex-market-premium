import { auth } from './firebase';
import type {
  ApkExtractedMetadata,
  ApkIntegrityMeta,
  AppEntry,
  VipEligibilitySettings,
  VipMembership,
  VipOffer,
  VipPlan,
  VipTier,
} from '../types/marketplace';
import type { AppVipResolution, EvaluatedMembershipState } from './vipEngine';
import { normalizeImageForUpload, type UploadImageKind } from './imageUpload';

async function authHeaders(forceRefresh = false): Promise<Record<string, string>> {
  const user = auth.currentUser;
  if (!user) throw new Error('Please sign in to continue.');
  const token = await user.getIdToken(forceRefresh);
  return { Authorization: `Bearer ${token}` };
}

async function optionalAuthHeaders(): Promise<Record<string, string>> {
  const user = auth.currentUser;
  if (!user) return {};
  try {
    const token = await user.getIdToken();
    return { Authorization: `Bearer ${token}` };
  } catch {
    return {};
  }
}

async function parseJsonSafe<T = Record<string, unknown>>(res: Response): Promise<T & { error?: string }> {
  const text = await res.text();
  if (!text) return {} as T & { error?: string };
  try {
    return JSON.parse(text) as T & { error?: string };
  } catch {
    if (res.status === 413) {
      return { error: 'File exceeds single-request size limit.' } as T & { error?: string };
    }
    return { error: `Server error (HTTP ${res.status})` } as T & { error?: string };
  }
}

function isNetworkFetchError(err: unknown): boolean {
  if (!(err instanceof TypeError)) return false;
  const msg = err.message.toLowerCase();
  return msg.includes('failed to fetch') || msg.includes('networkerror') || msg.includes('load failed');
}

function isStaticHostingWithoutApi(): boolean {
  if (typeof window === 'undefined') return false;
  const host = window.location.hostname.toLowerCase();
  return host.endsWith('.github.io') || host.endsWith('.pages.dev') || host.endsWith('.netlify.app');
}

function buildUnreachableApiError(input: string): Error {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return new Error('Hakuna mtandao wa intaneti. Angalia connection yako kisha jaribu tena.');
  }
  if (isStaticHostingWithoutApi()) {
    return new Error(
      'Upload inahitaji backend server (/api). Tovuti hii ya static (kama GitHub Pages) haina server ya kuhifadhi mafaili — tumia link ya live server.'
    );
  }
  return new Error(
    `Imeshindwa kuwasiliana na server (${input}). Jaribu ku-refresh ukurasa (session inaweza kuwa imeisha), au hakikisha server ya app iko hewani.`
  );
}

async function materializeBlobForUpload(blob: Blob, fileName: string, mimeType?: string): Promise<File> {
  const bytes = await blob.arrayBuffer();
  return new File([bytes], fileName, {
    type: mimeType || blob.type || 'application/octet-stream',
    lastModified: Date.now(),
  });
}

async function fetchWithAuthRetry(
  input: string,
  buildInit: (headers: Record<string, string>) => RequestInit
): Promise<Response> {
  let headers = await authHeaders(false);
  let res: Response;
  try {
    res = await fetch(input, buildInit(headers));
  } catch (err) {
    if (!isNetworkFetchError(err)) throw err;
    await new Promise((r) => setTimeout(r, 650));
    try {
      headers = await authHeaders(false);
      res = await fetch(input, buildInit(headers));
    } catch (retryErr) {
      if (isNetworkFetchError(retryErr)) {
        throw buildUnreachableApiError(input);
      }
      throw retryErr;
    }
  }

  if (res.status === 401 && auth.currentUser) {
    headers = await authHeaders(true);
    try {
      res = await fetch(input, buildInit(headers));
    } catch (err) {
      if (isNetworkFetchError(err)) {
        throw buildUnreachableApiError(input);
      }
      throw err;
    }
  }
  return res;
}

export async function fetchCatalogIntegrity(): Promise<Record<string, ApkIntegrityMeta>> {
  const res = await fetch('/api/catalog/integrity');
  if (!res.ok) return {};
  const data = (await res.json()) as { items?: Record<string, ApkIntegrityMeta> };
  return data.items || {};
}

export async function checkApkAvailability(storageId: string): Promise<ApkIntegrityMeta> {
  if (!storageId || !storageId.trim()) {
    return {
      storageId: '',
      available: false,
      fileSizeBytes: 0,
      fileSizeLabel: 'Unavailable',
      sha256: '',
    };
  }
  const res = await fetch(`/api/apks/meta/${encodeURIComponent(storageId)}`);
  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  if (!res.ok || !contentType.includes('application/json')) {
    return {
      storageId,
      available: false,
      fileSizeBytes: 0,
      fileSizeLabel: 'Unavailable',
      sha256: '',
    };
  }
  return (await res.json()) as ApkIntegrityMeta;
}

export async function verifySignedDownloadStream(
  downloadUrl: string,
  fileExt: string,
  signal?: AbortSignal
): Promise<void> {
  const resp = await fetch(downloadUrl, {
    method: 'GET',
    headers: { Range: 'bytes=0-3' },
    cache: 'no-store',
    signal,
  });

  const contentType = (resp.headers.get('content-type') || '').toLowerCase();
  if (!resp.ok && resp.status !== 206) {
    if (contentType.includes('application/json')) {
      const errData = (await resp.json().catch(() => ({}))) as { error?: string };
      if (errData?.error) throw new Error(errData.error);
    }
    throw new Error(`Package download failed (HTTP ${resp.status}). Please try again.`);
  }

  if (contentType.includes('text/html') || contentType.includes('application/json')) {
    throw new Error(
      'Server returned a web page instead of the APK package. Ensure you are using the live server URL and the APK is uploaded.'
    );
  }

  const normalizedExt = (fileExt || '').toLowerCase();
  if (
    normalizedExt === '.apk' ||
    normalizedExt === '.apks' ||
    normalizedExt === '.xapk' ||
    normalizedExt === '.aab'
  ) {
    // Only read the first chunk if Range 206 returned a tiny slice; otherwise cancel immediately after checking header.
    if (resp.status === 206) {
      const buf = await resp.arrayBuffer();
      const bytes = new Uint8Array(buf);
      if (bytes.length < 2 || bytes[0] !== 0x50 || bytes[1] !== 0x4b) {
        throw new Error('APK package archive is invalid or corrupted. Please contact admin to re-upload.');
      }
    } else if (resp.body) {
      const reader = resp.body.getReader();
      try {
        const { value } = await reader.read();
        if (value && value.byteLength >= 2 && (value[0] !== 0x50 || value[1] !== 0x4b)) {
          throw new Error('APK package archive is invalid or corrupted. Please contact admin to re-upload.');
        }
      } finally {
        await reader.cancel().catch(() => {});
      }
    }
  }
}

export async function requestSignedDownload(params: {
  storageId: string;
  fileName: string;
  expectedSha256?: string;
  appId?: string;
  membershipProof?: string;
  unlockProof?: string;
  accessPolicy?: {
    vipOnly?: boolean;
    eligibleTiers?: VipTier[];
    earlyAccessStartAt?: string;
    publicReleaseAt?: string;
  };
}): Promise<{
  downloadUrl: string;
  sha256: string;
  fileSizeBytes: number;
  fileSizeLabel: string;
  integrityVerified: boolean;
  expiresAt: string;
}> {
  const extraAuth = await optionalAuthHeaders();
  const res = await fetch('/api/apks/download-token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...extraAuth },
    body: JSON.stringify(params),
  });
  const data = await parseJsonSafe<{
    downloadUrl: string;
    sha256: string;
    fileSizeBytes: number;
    fileSizeLabel: string;
    integrityVerified: boolean;
    expiresAt: string;
  }>(res);
  if (!res.ok) {
    throw new Error(data.error || 'Could not generate secure download link.');
  }
  return data;
}

export async function requestUnlockProof(appId: string): Promise<string | null> {
  if (!auth.currentUser || !appId) return null;
  try {
    const headers = await authHeaders();
    const res = await fetch('/api/rewards/unlock-proof', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify({ appId }),
    });
    if (!res.ok) return null;
    const data = await parseJsonSafe<{ unlockProof?: string }>(res);
    return data.unlockProof || null;
  } catch {
    return null;
  }
}

const MAX_APK_UPLOAD_BYTES = 500 * 1024 * 1024;
const DIRECT_APK_THRESHOLD_BYTES = 1 * 1024 * 1024;

export interface PackageScanReport {
  passed: boolean;
  checks: string[];
  isAndroidApk: boolean;
  archiveValid: boolean;
  scannedAt: string;
  reason?: string;
  apkMetadata?: ApkExtractedMetadata;
}

export interface UploadedApkResult {
  storageId: string;
  fileSizeBytes: number;
  fileSizeLabel: string;
  sha256: string;
  verifiedArchive: boolean;
  scanReport?: PackageScanReport;
}

export async function uploadApkFile(
  file: File,
  onProgress?: (percent: number) => void
): Promise<UploadedApkResult> {
  if (file.size < 1) {
    throw new Error('The selected file is empty.');
  }
  if (file.size > MAX_APK_UPLOAD_BYTES) {
    throw new Error('File exceeds the 500 MB maximum limit.');
  }

  const normalizedName = (file.name || '').trim() || 'package.bin';

  // Fast single-request upload for smaller files (<= 1 MB)
  if (file.size <= DIRECT_APK_THRESHOLD_BYTES) {
    onProgress?.(20);
    const stableFile = await materializeBlobForUpload(file, normalizedName, file.type);
    const res = await fetchWithAuthRetry('/api/apks/upload', (headers) => {
      const form = new FormData();
      form.append('apk', stableFile, normalizedName);
      return { method: 'POST', headers, body: form };
    });
    const data = await parseJsonSafe<UploadedApkResult>(res);
    if (!res.ok) {
      throw new Error(data.error || 'File upload failed.');
    }
    onProgress?.(100);
    return data;
  }

  // Chunked upload for larger files (> 4 MB, bypasses 32 MiB proxy limits cleanly)
  onProgress?.(2);
  const initRes = await fetchWithAuthRetry('/api/apks/upload/init', (headers) => ({
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify({
      fileName: normalizedName,
      fileSizeBytes: file.size,
      mimeType: file.type || 'application/octet-stream',
    }),
  }));
  const initData = await parseJsonSafe<{ uploadId: string; chunkSizeBytes: number }>(initRes);
  if (!initRes.ok || !initData.uploadId) {
    throw new Error(initData.error || 'Could not start file upload.');
  }

  const chunkSize = initData.chunkSizeBytes || DIRECT_APK_THRESHOLD_BYTES;
  const totalChunks = Math.ceil(file.size / chunkSize);

  for (let idx = 0; idx < totalChunks; idx += 1) {
    const start = idx * chunkSize;
    const end = Math.min(file.size, start + chunkSize);
    const chunkBlob = await materializeBlobForUpload(
      file.slice(start, end),
      `chunk-${idx}.bin`,
      'application/octet-stream'
    );

    let lastErr: Error | null = null;
    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        const chunkRes = await fetchWithAuthRetry('/api/apks/upload/chunk', (headers) => {
          const form = new FormData();
          form.append('uploadId', initData.uploadId);
          form.append('chunkIndex', String(idx));
          form.append('chunk', chunkBlob, `chunk-${idx}.bin`);
          return { method: 'POST', headers, body: form };
        });
        const chunkJson = await parseJsonSafe(chunkRes);
        if (!chunkRes.ok) {
          throw new Error(chunkJson.error || `Chunk ${idx + 1} failed (HTTP ${chunkRes.status})`);
        }
        lastErr = null;
        break;
      } catch (err) {
        lastErr = err instanceof Error ? err : new Error('Chunk upload failed');
        if (attempt < 2) {
          await new Promise((r) => setTimeout(r, 500 * (attempt + 1)));
        }
      }
    }

    if (lastErr) {
      throw lastErr;
    }

    const pct = Math.min(95, Math.round(((idx + 1) / totalChunks) * 95));
    onProgress?.(pct);
  }

  const completeRes = await fetchWithAuthRetry('/api/apks/upload/complete', (headers) => ({
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify({ uploadId: initData.uploadId }),
  }));
  const completeData = await parseJsonSafe<UploadedApkResult>(completeRes);
  if (!completeRes.ok) {
    throw new Error(completeData.error || 'Could not finalize APK upload.');
  }
  onProgress?.(100);
  return completeData;
}

export async function uploadImageAsset(
  file: File,
  kind: UploadImageKind = 'screenshot'
): Promise<{ url: string }> {
  const preparedFile = await normalizeImageForUpload(file, kind);
  const stableFile = await materializeBlobForUpload(
    preparedFile,
    preparedFile.name || `${kind}.png`,
    preparedFile.type || 'image/png'
  );
  const res = await fetchWithAuthRetry('/api/assets/upload', (headers) => {
    const form = new FormData();
    form.append('image', stableFile, stableFile.name);
    return { method: 'POST', headers, body: form };
  });
  const data = await parseJsonSafe<{ url: string }>(res);
  if (!res.ok) {
    throw new Error(data.error || 'Image upload failed.');
  }
  return data;
}

export interface UploadedAssetItem {
  url: string;
  fileName: string;
  mime: string;
  sizeBytes: number;
  createdAtMs: number;
}

export async function listUploadedAssets(): Promise<UploadedAssetItem[]> {
  const res = await fetchWithAuthRetry('/api/assets', (headers) => ({
    method: 'GET',
    headers,
  }));
  const data = await parseJsonSafe<{ items?: UploadedAssetItem[] }>(res);
  if (!res.ok) {
    throw new Error(data.error || 'Could not load gallery media.');
  }
  return Array.isArray(data.items) ? data.items : [];
}

export async function importImageFromUrl(
  url: string,
  kind: UploadImageKind = 'screenshot'
): Promise<{ url: string; fileName: string; mime: string }> {
  const res = await fetchWithAuthRetry('/api/assets/import-url', (headers) => ({
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify({ url: url.trim() }),
  }));
  const data = await parseJsonSafe<{
    url: string;
    fileName: string;
    mime: string;
    sizeBytes?: number;
    persisted?: boolean;
  }>(res);
  if (!res.ok) {
    throw new Error(data.error || 'Could not fetch image from URL.');
  }
  if (!data.persisted || (typeof data.sizeBytes === 'number' && data.sizeBytes > 600_000)) {
    try {
      const imgResp = await fetch(data.url);
      if (imgResp.ok) {
        const blob = await imgResp.blob();
        const file = new File([blob], data.fileName || `${kind}.png`, {
          type: blob.type || data.mime || 'image/png',
        });
        const uploaded = await uploadImageAsset(file, kind);
        return {
          url: uploaded.url,
          fileName: uploaded.url.split('/').pop() || data.fileName,
          mime: data.mime,
        };
      }
    } catch {
      // Fall back to imported URL if client optimization fails
    }
  }
  return data;
}

// ================== VIP SERVER VERIFICATION API WRAPPERS ==================

export async function createVipCheckoutIntent(params: {
  plan: VipPlan;
  durationMonths: number;
  termsAccepted: boolean;
  provider: string;
  idempotencyKey: string;
  isRenewal?: boolean;
  isUpgrade?: boolean;
  countryOverride?: string;
  settings: VipEligibilitySettings;
  userMeta?: {
    emailVerified?: boolean;
    phoneVerified?: boolean;
    country?: string;
    vipBlocked?: boolean;
    createdAtMs?: number;
  };
  currentMembership?: VipMembership | null;
}): Promise<{
  paymentId: string;
  idempotencyKey: string;
  amount: number;
  taxAmount: number;
  totalAmount: number;
  currency: string;
  provider: string;
  estimatedStartAtMs: number;
  estimatedExpiresAtMs: number;
  graceEndsAtMs: number;
  intentToken: string;
}> {
  const headers = await authHeaders();
  const res = await fetch('/api/vip/checkout/create', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(params),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Unable to initiate VIP checkout.');
  }
  return data;
}

export async function verifyVipCheckoutPayment(params: {
  intentToken: string;
  simulateFailure?: boolean;
  sandboxReference?: string;
  paymentTxId?: string;
  paymentRef?: string;
  paymentMode?: 'live' | 'sandbox';
}): Promise<{
  verified: boolean;
  status: 'active' | 'payment_failed';
  paymentId: string;
  planId?: string;
  planName?: string;
  tier?: VipTier;
  durationMonths?: number;
  amount?: number;
  taxAmount?: number;
  totalAmount?: number;
  currency?: string;
  provider?: string;
  idempotencyKey?: string;
  transactionRef: string;
  activatedAtMs?: number;
  expiresAtMs?: number;
  graceEndsAtMs?: number;
  isRenewal?: boolean;
  isUpgrade?: boolean;
  previousTier?: VipTier;
  verificationProof?: string;
  verificationSignature: string;
  verifiedAtMs?: number;
  failureReason?: string;
}> {
  const headers = await authHeaders();
  const res = await fetch('/api/vip/checkout/verify', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(params),
  });
  const data = await res.json();
  if (!res.ok && res.status !== 402) {
    throw new Error(data.error || 'Payment verification failed.');
  }
  return data;
}

export async function evaluateMembershipOnServer(params: {
  membership: VipMembership | null;
  settings: VipEligibilitySettings;
}): Promise<EvaluatedMembershipState> {
  const headers = await authHeaders();
  const res = await fetch('/api/vip/membership/evaluate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(params),
  });
  if (!res.ok) {
    throw new Error('Could not evaluate VIP membership on server.');
  }
  return (await res.json()) as EvaluatedMembershipState;
}

export async function requestVipPriceQuote(params: {
  app: AppEntry;
  membership: VipMembership | null;
  plans: VipPlan[];
  offers: VipOffer[];
  settings: VipEligibilitySettings;
  isUnlocked: boolean;
}): Promise<AppVipResolution & { quoteToken: string }> {
  const headers = await authHeaders();
  const res = await fetch('/api/vip/offers/quote', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(params),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Could not compute VIP price quote.');
  }
  return data;
}

export async function completeVipProductOrder(params: {
  quoteToken: string;
  idempotencyKey: string;
  isVipSellerActive: boolean;
  vipSellerCommissionRate: number;
  standardSellerCommissionRate: number;
  simulateFailure?: boolean;
  paymentTxId?: string;
  paymentRef?: string;
  paymentMode?: 'live' | 'sandbox';
}): Promise<{
  orderId: string;
  appId: string;
  listPriceUsd: number;
  discountAppliedUsd: number;
  finalPaidUsd: number;
  vipOfferId: string;
  vipTierAtPurchase: VipTier | 'none';
  isVipSellerAtPurchase: boolean;
  platformCommissionRate: number;
  platformFeeUsd: number;
  sellerNetEarningsUsd: number;
  verificationSignature: string;
  unlockProof: string;
  status: 'completed';
}> {
  const headers = await authHeaders();
  const res = await fetch('/api/vip/orders/complete', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(params),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Order payment failed.');
  }
  return data;
}

// ================== SELLER SUBSCRIPTION SERVER API WRAPPERS ==================

export async function createSellerCheckoutIntent(params: {
  planId: string;
  provider: string;
  termsAccepted: boolean;
  idempotencyKey: string;
  currentExpiresAtMs?: number;
}): Promise<{
  paymentId: string;
  planId: string;
  planName: string;
  billingMonths: number;
  amount: number;
  currency: string;
  provider: string;
  activatedAtMs: number;
  expiresAtMs: number;
  intentToken: string;
}> {
  const headers = await authHeaders();
  const res = await fetch('/api/seller/subscription/create', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(params),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Unable to initiate Seller Subscription checkout.');
  }
  return data;
}

export async function verifySellerCheckoutPayment(params: {
  intentToken: string;
  simulateFailure?: boolean;
  paymentTxId?: string;
  paymentRef?: string;
  paymentMode?: 'live' | 'sandbox';
}): Promise<{
  verified: boolean;
  status: 'active' | 'payment_failed';
  paymentId: string;
  planId?: string;
  planName?: string;
  billingMonths?: number;
  amount?: number;
  currency?: string;
  provider?: string;
  activatedAtMs?: number;
  expiresAtMs?: number;
  transactionRef: string;
  verificationProof?: string;
  failureReason?: string;
}> {
  const headers = await authHeaders();
  const res = await fetch('/api/seller/subscription/verify', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(params),
  });
  const data = await res.json();
  if (!res.ok && res.status !== 402) {
    throw new Error(data.error || 'Seller payment verification failed.');
  }
  return data;
}

// ================== MOBILE MONEY STK PUSH / PIN CONFIRMATION WRAPPERS ==================

export interface MobileMoneyPushResponse {
  txId: string;
  status: 'pending_pin' | 'succeeded' | 'failed' | 'expired';
  mode: 'live' | 'sandbox';
  gateway?: 'nexus' | 'harakapay' | 'azampay' | 'flutterwave' | 'sandbox';
  carrierName: string;
  carrierCode?: string;
  maskedPhone: string;
  reference: string;
  amountTzs?: number;
  netAmountTzs?: number;
  feeTzs?: number;
  message?: string;
  failureReason?: string;
  pollError?: string;
}

export interface NexusWalletBalanceResponse {
  success: boolean;
  configured: boolean;
  provider: string;
  baseUrl: string;
  walletBalanceTzs: number;
  walletBalanceUsd: number;
  totalEarnedTzs: number;
  totalEarnedUsd: number;
  minPayoutTzs: number;
  payoutFeeTzs: number;
  payoutsCount: number;
  checkedAt?: string;
  error?: string;
}

export async function fetchNexusWalletBalance(): Promise<NexusWalletBalanceResponse> {
  const headers = await authHeaders();
  const res = await fetch('/api/payments/nexus/wallet', {
    method: 'GET',
    headers,
  });
  const data = (await res.json().catch(() => ({}))) as Partial<NexusWalletBalanceResponse>;
  if (!res.ok || data.success === false) {
    return {
      success: false,
      configured: Boolean(data.configured),
      provider: data.provider || 'Nexus StunPay',
      baseUrl: data.baseUrl || 'https://nexus.stanyxpro.com',
      walletBalanceTzs: typeof data.walletBalanceTzs === 'number' ? data.walletBalanceTzs : 0,
      walletBalanceUsd: typeof data.walletBalanceUsd === 'number' ? data.walletBalanceUsd : 0,
      totalEarnedTzs: typeof data.totalEarnedTzs === 'number' ? data.totalEarnedTzs : 0,
      totalEarnedUsd: typeof data.totalEarnedUsd === 'number' ? data.totalEarnedUsd : 0,
      minPayoutTzs: typeof data.minPayoutTzs === 'number' ? data.minPayoutTzs : 3500,
      payoutFeeTzs: typeof data.payoutFeeTzs === 'number' ? data.payoutFeeTzs : 3000,
      payoutsCount: typeof data.payoutsCount === 'number' ? data.payoutsCount : 0,
      error: data.error || `HTTP ${res.status}`,
    };
  }
  return {
    success: true,
    configured: true,
    provider: data.provider || 'Nexus StunPay',
    baseUrl: data.baseUrl || 'https://nexus.stanyxpro.com',
    walletBalanceTzs: typeof data.walletBalanceTzs === 'number' ? data.walletBalanceTzs : 0,
    walletBalanceUsd: typeof data.walletBalanceUsd === 'number' ? data.walletBalanceUsd : 0,
    totalEarnedTzs: typeof data.totalEarnedTzs === 'number' ? data.totalEarnedTzs : 0,
    totalEarnedUsd: typeof data.totalEarnedUsd === 'number' ? data.totalEarnedUsd : 0,
    minPayoutTzs: typeof data.minPayoutTzs === 'number' ? data.minPayoutTzs : 3500,
    payoutFeeTzs: typeof data.payoutFeeTzs === 'number' ? data.payoutFeeTzs : 3000,
    payoutsCount: typeof data.payoutsCount === 'number' ? data.payoutsCount : 0,
    checkedAt: data.checkedAt,
  };
}

export interface HarakaPayBalanceResponse {
  success: boolean;
  walletBalance: number;
  floatBalance: number;
  error?: string;
}

export async function fetchHarakaPayBalance(): Promise<HarakaPayBalanceResponse> {
  const wallet = await fetchNexusWalletBalance();
  return {
    success: wallet.success,
    walletBalance: wallet.walletBalanceTzs,
    floatBalance: wallet.totalEarnedTzs,
    error: wallet.error,
  };
}

export class GatewayInitiationError extends Error {
  canUseSandboxFallback: boolean;
  gateway?: string;

  constructor(message: string, options?: { canUseSandboxFallback?: boolean; gateway?: string }) {
    super(message);
    this.name = 'GatewayInitiationError';
    this.canUseSandboxFallback = Boolean(options?.canUseSandboxFallback);
    this.gateway = options?.gateway;
  }
}

export async function initiateMobileMoneyPush(params: {
  provider: string;
  phoneNumber: string;
  itemTitle: string;
  amountUsd: number;
  currency?: string;
  forceSandbox?: boolean;
}): Promise<MobileMoneyPushResponse> {
  const headers = await authHeaders();
  const res = await fetch('/api/payments/mobile-money/initiate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(params),
  });
  const data = (await res.json()) as Partial<MobileMoneyPushResponse> & {
    error?: string;
    canUseSandboxFallback?: boolean;
    gateway?: string;
  };
  if (!res.ok) {
    throw new GatewayInitiationError(data.error || 'Could not send mobile money PIN prompt.', {
      canUseSandboxFallback: data.canUseSandboxFallback,
      gateway: data.gateway,
    });
  }
  return data as MobileMoneyPushResponse;
}

export async function pollMobileMoneyStatus(txId: string): Promise<MobileMoneyPushResponse> {
  const headers = await authHeaders();
  const res = await fetch(`/api/payments/mobile-money/status/${encodeURIComponent(txId)}`, {
    method: 'GET',
    headers,
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Could not check payment status.');
  }
  return data as MobileMoneyPushResponse;
}

export async function confirmSandboxMobileMoneyPin(params: {
  txId: string;
  action: 'confirm' | 'cancel';
  pin?: string;
}): Promise<MobileMoneyPushResponse> {
  const headers = await authHeaders();
  const res = await fetch('/api/payments/mobile-money/sandbox-confirm', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(params),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Could not confirm PIN.');
  }
  return data as MobileMoneyPushResponse;
}

// ================== UNIFIED GATEWAY INITIATION & STATUS WRAPPERS ==================

export interface UnifiedGatewayResponse {
  mode: 'live' | 'sandbox';
  gateway: string;
  reference: string;
  provider: string;
  message: string;
}

export async function initiateUnifiedGatewayPayment(params: {
  methodKind: 'card' | 'paypal' | 'bank' | 'crypto' | 'wallet' | 'custom';
  provider: string;
  itemTitle: string;
  amountUsd: number;
  currency?: string;
  accountHint?: string;
  forceSandbox?: boolean;
}): Promise<UnifiedGatewayResponse> {
  const headers = await authHeaders();
  const res = await fetch('/api/payments/gateway/initiate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(params),
  });
  const data = (await res.json()) as Partial<UnifiedGatewayResponse> & {
    error?: string;
    canUseSandboxFallback?: boolean;
    gateway?: string;
  };
  if (!res.ok) {
    throw new GatewayInitiationError(data.error || 'Payment gateway authentication failed.', {
      canUseSandboxFallback: data.canUseSandboxFallback,
      gateway: data.gateway,
    });
  }
  return data as UnifiedGatewayResponse;
}

export interface PaymentGatewayEntry {
  label: string;
  live: boolean;
  mode: string;
  baseUrl?: string;
  disconnected?: boolean;
}

export interface AllGatewaysStatus {
  mainGateway?: string;
  webhookConfigured?: boolean;
  gateways: {
    nexus: PaymentGatewayEntry;
    harakapay?: PaymentGatewayEntry;
    azampay?: PaymentGatewayEntry;
    flutterwave: PaymentGatewayEntry;
    stripe: PaymentGatewayEntry;
    paypal?: PaymentGatewayEntry;
    bankCrypto: PaymentGatewayEntry;
    whatsapp: PaymentGatewayEntry;
  };
}

export async function fetchPaymentGatewaysStatus(): Promise<AllGatewaysStatus> {
  const res = await fetch('/api/payments/gateways/status', { method: 'GET' });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Could not load gateway status.');
  }
  return data as AllGatewaysStatus;
}

// ================== WHATSAPP PAYMENT ALERTS WRAPPERS ==================

export interface WhatsAppAlertStatus {
  recipient: string;
  autoDeliveryConfigured: boolean;
  mode: 'meta_cloud' | 'twilio' | 'callmebot' | 'unconfigured';
}

export interface WhatsAppTestAlertResult extends WhatsAppAlertStatus {
  sent: boolean;
  message: string;
}

export async function fetchWhatsAppStatus(): Promise<WhatsAppAlertStatus> {
  const res = await fetch('/api/payments/whatsapp/status', { method: 'GET' });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Could not load WhatsApp alert status.');
  }
  return data as WhatsAppAlertStatus;
}

export async function sendWhatsAppTestAlert(): Promise<WhatsAppTestAlertResult> {
  const headers = await authHeaders();
  const res = await fetch('/api/payments/whatsapp/test', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Could not send test alert.');
  }
  return data as WhatsAppTestAlertResult;
}

// ================== WEBHOOK DIAGNOSTICS, STORAGE VAULT & EMAIL NOTIFICATIONS ==================

export interface WebhookLogEntry {
  id: string;
  gateway: 'nexus' | 'stripe' | 'paypal' | 'flutterwave' | 'mobile_money' | 'harakapay';
  eventType: string;
  reference: string;
  status: string;
  verified: boolean;
  receivedAt: string;
}

export interface WebhookDiagnosticsStatus {
  webhooks: {
    nexus: { endpoint: string; secretConfigured: boolean; disconnected?: boolean };
    harakapay?: { endpoint: string; secretConfigured: boolean; disconnected?: boolean };
    mobileMoney?: { endpoint: string; secretConfigured: boolean; disconnected?: boolean };
    stripe?: { endpoint: string; secretConfigured: boolean; disconnected?: boolean };
    paypal?: { endpoint: string; secretConfigured: boolean; disconnected?: boolean };
    flutterwave?: { endpoint: string; secretConfigured: boolean; disconnected?: boolean };
  };
  recentEvents: WebhookLogEntry[];
}

export async function fetchWebhookDiagnostics(): Promise<WebhookDiagnosticsStatus> {
  const headers = await authHeaders();
  const res = await fetch('/api/payments/webhooks/status', {
    method: 'GET',
    headers,
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Could not load webhook diagnostics.');
  }
  return data as WebhookDiagnosticsStatus;
}

export interface StoragePoolNodeStatus {
  id: string;
  label: string;
  bucket: string;
  endpointHost: string;
  prefix: string;
  healthy: boolean;
  error?: string;
  objectCount: number;
  usedBytes: number;
  usedLabel: string;
  maxBytes: number;
  maxLabel: string;
  freeBytes: number;
  freeLabel: string;
  usedPct: number;
}

export interface StoragePoolSummaryStatus {
  configured: boolean;
  nodeCount: number;
  healthyNodeCount: number;
  combinedCapacityBytes: number;
  combinedCapacityLabel: string;
  combinedUsedBytes: number;
  combinedUsedLabel: string;
  combinedFreeBytes: number;
  combinedFreeLabel: string;
  combinedUsedPct: number;
  totalObjectCount: number;
  nodes: StoragePoolNodeStatus[];
}

export interface StorageVaultStatus {
  backend: 'multi_pool' | 'gcs' | 'local_vault';
  cloudBucketConfigured: boolean;
  gcsBucketName: string;
  publicStorageBaseUrl: string;
  apkCount: number;
  apkTotalBytes: number;
  apkTotalLabel: string;
  assetCount: number;
  assetTotalBytes: number;
  assetTotalLabel: string;
  showcaseVerifiedCount: number;
  pool?: StoragePoolSummaryStatus;
  checkedAt: string;
}

export async function fetchStorageStatus(): Promise<StorageVaultStatus> {
  const headers = await authHeaders();
  const res = await fetch('/api/storage/status', {
    method: 'GET',
    headers,
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Could not load storage vault diagnostics.');
  }
  return data as StorageVaultStatus;
}

export async function sendNotificationEmail(params: {
  recipientEmail: string;
  subject: string;
  title: string;
  message: string;
  ctaLabel?: string;
}): Promise<{ sent: boolean; provider: string }> {
  try {
    const headers = await authHeaders();
    const res = await fetch('/api/notifications/email', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify(params),
    });
    const data = await res.json().catch(() => ({}));
    return {
      sent: Boolean(res.ok && data.sent),
      provider: String(data.provider || 'unconfigured'),
    };
  } catch {
    return { sent: false, provider: 'unconfigured' };
  }
}

export type AdminEmailKind = 'message' | 'warning' | 'suspension' | 'vip' | 'info';

export interface AdminUserEmailResponse {
  sent: boolean;
  configured?: boolean;
  provider: 'resend' | 'sendgrid' | 'unconfigured' | string;
  error?: string;
}

export async function sendAdminUserEmail(params: {
  recipientEmail: string;
  recipientName?: string;
  subject: string;
  message: string;
  kind: AdminEmailKind;
}): Promise<AdminUserEmailResponse> {
  const headers = await authHeaders();
  const res = await fetch('/api/admin/users/send-email', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(params),
  });
  const data = (await res.json().catch(() => ({}))) as Partial<AdminUserEmailResponse>;
  return {
    sent: Boolean(data.sent),
    configured: data.configured,
    provider: data.provider || 'unconfigured',
    error: data.error,
  };
}

export async function fetchEmailProviderStatus(): Promise<{
  emailProviderConfigured: boolean;
  provider: string;
}> {
  try {
    const res = await fetch('/api/auth/admin-otp/status');
    if (!res.ok) return { emailProviderConfigured: false, provider: 'unconfigured' };
    const data = (await res.json()) as {
      emailProviderConfigured?: boolean;
      provider?: string;
    };
    return {
      emailProviderConfigured: Boolean(data.emailProviderConfigured),
      provider: data.provider || 'unconfigured',
    };
  } catch {
    return { emailProviderConfigured: false, provider: 'unconfigured' };
  }
}

export async function adminWipeServerStorage(): Promise<{ ok: boolean; deletedFiles: number }> {
  try {
    const headers = await authHeaders();
    const res = await fetch('/api/admin/system/wipe-storage', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
    });
    if (!res.ok) return { ok: false, deletedFiles: 0 };
    const data = (await res.json()) as { ok?: boolean; deletedFiles?: number };
    return { ok: Boolean(data.ok), deletedFiles: Number(data.deletedFiles || 0) };
  } catch {
    return { ok: false, deletedFiles: 0 };
  }
}

// ==================== ADMIN AI TYPES & METHODS ====================
export interface AdminApkAiScanSecurityCheck {
  title: string;
  status: 'passed' | 'warning' | 'failed';
  detail: string;
}

export interface AdminApkAiScanPermissionAudit {
  permission: string;
  risk: 'safe' | 'standard' | 'high';
  rationale: string;
}

export interface AdminApkAiScanResult {
  healthScore: number;
  verdict: 'CLEAN' | 'LOW_RISK' | 'SUSPICIOUS' | 'CRITICAL';
  summary: string;
  architectureSupport: string;
  targetAndroid: string;
  minAndroid: string;
  signatureStatus: string;
  threatsDetected: number;
  securityChecks: AdminApkAiScanSecurityCheck[];
  permissionsAudit: AdminApkAiScanPermissionAudit[];
  recommendation: 'APPROVE' | 'REVIEW' | 'REJECT' | 'SUSPEND';
  recommendationNotes: string;
  scannedAt: string;
  aiPowered?: boolean;
  diskInspection?: {
    foundOnDisk: boolean;
    actualDiskSizeBytes: number;
    sha256Computed: string;
    validZipMagic: boolean;
    hasAndroidManifest: boolean;
    hasClassesDex: boolean;
    hasSignatureFiles: boolean;
    nativeAbis: string[];
    totalEntriesInspected: number;
  };
}

export interface AdminAiOpsContext {
  totalApps?: number;
  approvedApps?: number;
  pendingApps?: number;
  suspendedApps?: number;
  totalUsers?: number;
  onlineUsers?: number;
  vipUsers?: number;
  totalDownloads?: number;
  totalRevenueUsd?: number;
  activeCurrency?: string;
  appsOverview?: Array<{
    id: string;
    title: string;
    status: string;
    downloads: number;
    price: number;
    version: string;
  }>;
}

export interface AdminAiOpsMessage {
  role: 'user' | 'model';
  text: string;
}

export async function scanApkWithAi(params: {
  appId: string;
  title: string;
  packageName?: string;
  versionName?: string;
  versionCode?: number;
  minAndroid?: string;
  fileSizeLabel?: string;
  sha256?: string;
  apkStorageId?: string;
  permissions?: string[];
}): Promise<AdminApkAiScanResult> {
  const res = await fetchWithAuthRetry('/api/admin/ai/scan-apk', (headers) => ({
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(params),
  }));
  const data = await parseJsonSafe<AdminApkAiScanResult>(res);
  if (!res.ok) {
    throw new Error(data.error || `Hitilafu ya ukaguzi wa APK (HTTP ${res.status})`);
  }
  return data;
}

export async function chatAdminAiOps(params: {
  message: string;
  history?: AdminAiOpsMessage[];
  context?: AdminAiOpsContext;
}): Promise<{ reply: string }> {
  const res = await fetchWithAuthRetry('/api/admin/ai/ops', (headers) => ({
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(params),
  }));
  const data = await parseJsonSafe<{ reply: string }>(res);
  if (!res.ok) {
    throw new Error(data.error || `Hitilafu ya AI Sentinel (HTTP ${res.status})`);
  }
  return { reply: data.reply || '' };
}

export interface GoogleEligibilityResult {
  exists: boolean;
  isAdmin: boolean;
  hasPhone: boolean;
  phone: string;
  displayName: string;
  emailVerified: boolean;
  message: string;
}

export async function checkGoogleAccountEligibility(
  idToken: string
): Promise<GoogleEligibilityResult> {
  const res = await fetch('/api/auth/google-eligibility', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({}),
  });
  const data = await parseJsonSafe<GoogleEligibilityResult>(res);
  if (!res.ok) {
    throw new Error(data.error || 'Could not verify account eligibility.');
  }
  return data;
}

export async function syncRegisteredProfileOnServer(
  idToken: string,
  phone: string,
  displayName?: string
): Promise<void> {
  const res = await fetch('/api/auth/register-profile', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({ phone, displayName }),
  });
  if (!res.ok) {
    const data = await parseJsonSafe(res);
    console.warn('register-profile warning:', data.error || res.status);
  }
}

export async function sendServerVerificationEmail(
  idToken: string,
  displayName?: string
): Promise<{
  sent: boolean;
  provider: 'resend' | 'sendgrid' | 'unconfigured';
  resendToken: string;
  detail?: string;
}> {
  const res = await fetch('/api/auth/verify-email/send', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({ displayName }),
  });
  const data = await parseJsonSafe<{
    sent: boolean;
    provider: 'resend' | 'sendgrid' | 'unconfigured';
    resendToken: string;
    detail?: string;
  }>(res);
  if (!res.ok) {
    throw new Error(data.error || 'Could not send verification email.');
  }
  return data;
}

export async function resendServerVerificationEmail(resendToken: string): Promise<{
  sent: boolean;
  provider: 'resend' | 'sendgrid' | 'unconfigured';
  resendToken: string;
  detail?: string;
}> {
  const res = await fetch('/api/auth/verify-email/resend', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ resendToken }),
  });
  const data = await parseJsonSafe<{
    sent: boolean;
    provider: 'resend' | 'sendgrid' | 'unconfigured';
    resendToken: string;
    detail?: string;
  }>(res);
  if (!res.ok) {
    throw new Error(data.error || 'Could not resend verification email.');
  }
  return data;
}

export async function confirmServerVerificationToken(token: string): Promise<{
  ok: boolean;
  uid: string;
  email: string;
  message: string;
}> {
  const res = await fetch('/api/auth/verify-email/confirm', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token }),
  });
  const data = await parseJsonSafe<{
    ok: boolean;
    uid: string;
    email: string;
    message: string;
  }>(res);
  if (!res.ok) {
    throw new Error(data.error || 'Could not confirm email.');
  }
  return data;
}

export async function checkServerEmailVerifiedStatus(idToken: string): Promise<{
  verified: boolean;
  uid: string;
  email: string;
}> {
  const res = await fetch('/api/auth/verify-email/status', {
    method: 'GET',
    headers: { Authorization: `Bearer ${idToken}` },
    cache: 'no-store',
  });
  if (!res.ok) {
    return { verified: false, uid: '', email: '' };
  }
  return parseJsonSafe<{ verified: boolean; uid: string; email: string }>(res);
}



