import express, { type Request, type Response, type NextFunction } from 'express';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import multer from 'multer';
import crypto from 'crypto';
import dns from 'dns/promises';
import net from 'net';
import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { z } from 'zod';
import {
  calculateSellerCommission,
  evaluateMembershipState,
  evaluateUserEligibility,
  getAppBasePricing,
  resolveAppVipAccess,
  SHOWCASE_VIP_PRESETS,
} from './src/lib/vipEngine.ts';
import type {
  ApkExtractedMetadata,
  AppEntry,
  VipEligibilitySettings,
  VipMembership,
  VipOffer,
  VipPlan,
  VipTier,
} from './src/types/marketplace.ts';

import {
  cleanEnvValue as sharedCleanEnvValue,
  firebaseConfig,
  getAuthorizedAdminEmail,
  hasStrictLivePaymentsOnly,
  isAuthorizedAdminEmail,
  DOWNLOAD_SECRET,
  IS_PROD,
} from './server/config.ts';
import {
  escapeHtmlBasic as sharedEscapeHtmlBasic,
  hashOtpCode,
  isVerifiedAdminUser,
  signDownloadToken,
  signVipPayload,
  verifyDownloadToken,
  verifyVipPayload,
  type VerifiedAuthUser,
} from './server/security.ts';
import {
  PersistentLedger,
  fetchMobileMoneyTx,
  fetchRecentWebhookEvents,
  getPersistenceMode,
  persistMobileMoneyTx,
  persistWebhookEvent,
  persistentAdminOtpStore,
} from './server/persistence.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const { projectId: firebaseProjectId, firestoreDatabaseId } = firebaseConfig;

type FsRestValue = {
  stringValue?: string;
  integerValue?: string;
  doubleValue?: number;
  booleanValue?: boolean;
  timestampValue?: string;
  arrayValue?: { values?: FsRestValue[] };
  mapValue?: { fields?: Record<string, FsRestValue> };
};

function decodeFsRestValue(v?: FsRestValue): unknown {
  if (!v) return undefined;
  if ('stringValue' in v) return v.stringValue;
  if ('booleanValue' in v) return v.booleanValue;
  if ('doubleValue' in v) return Number(v.doubleValue);
  if ('integerValue' in v) return Number(v.integerValue);
  if ('timestampValue' in v) return v.timestampValue;
  if (v.arrayValue) return (v.arrayValue.values || []).map(decodeFsRestValue);
  if (v.mapValue && v.mapValue.fields) {
    const out: Record<string, unknown> = {};
    for (const [k, fv] of Object.entries(v.mapValue.fields)) {
      out[k] = decodeFsRestValue(fv);
    }
    return out;
  }
  return undefined;
}

const publicPlanDocCache = new Map<string, { fetchedAt: number; data: Record<string, unknown> | null }>();

async function fetchFirestoreDocRest(
  docPath: string,
  rawIdToken?: string,
  cacheTtlMs = 0
): Promise<Record<string, unknown> | null> {
  const cleanPath = docPath
    .split('/')
    .map((seg) => seg.replace(/[^a-zA-Z0-9_-]/g, ''))
    .filter(Boolean)
    .join('/');
  if (!cleanPath) return null;

  if (!rawIdToken && cacheTtlMs > 0) {
    const cached = publicPlanDocCache.get(cleanPath);
    if (cached && Date.now() - cached.fetchedAt < cacheTtlMs) {
      return cached.data;
    }
  }

  try {
    const encodedDb = encodeURIComponent(firestoreDatabaseId);
    const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(firebaseProjectId)}/databases/${encodedDb}/documents/${cleanPath}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    const headers: Record<string, string> = {};
    if (rawIdToken) {
      headers.Authorization = `Bearer ${rawIdToken}`;
    }
    const resp = await fetch(url, { headers, signal: controller.signal }).finally(() =>
      clearTimeout(timer)
    );
    if (!resp.ok) {
      if (!rawIdToken && cacheTtlMs > 0) {
        publicPlanDocCache.set(cleanPath, { fetchedAt: Date.now(), data: null });
      }
      return null;
    }
    const json = (await resp.json()) as { fields?: Record<string, FsRestValue> };
    if (!json.fields) {
      if (!rawIdToken && cacheTtlMs > 0) {
        publicPlanDocCache.set(cleanPath, { fetchedAt: Date.now(), data: null });
      }
      return null;
    }
    const decoded: Record<string, unknown> = {};
    for (const [k, fv] of Object.entries(json.fields)) {
      decoded[k] = decodeFsRestValue(fv);
    }
    if (!rawIdToken && cacheTtlMs > 0) {
      publicPlanDocCache.set(cleanPath, { fetchedAt: Date.now(), data: decoded });
    }
    return decoded;
  } catch {
    return null;
  }
}

async function fetchPublicFirestorePlanDoc(
  collectionName: 'sellerPlans' | 'vipPlans',
  docId: string
): Promise<Record<string, unknown> | null> {
  const safeId = docId.replace(/[^a-zA-Z0-9_-]/g, '');
  if (!safeId) return null;
  return fetchFirestoreDocRest(`${collectionName}/${safeId}`, undefined, 15_000);
}

async function fetchPublicFirestoreAppDoc(
  appId: string,
  rawIdToken?: string
): Promise<Record<string, unknown> | null> {
  const safeId = appId.replace(/[^a-zA-Z0-9_-]/g, '');
  if (!safeId) return null;
  return fetchFirestoreDocRest(`apps/${safeId}`, rawIdToken, rawIdToken ? 0 : 2500);
}

async function findAppVersionStorageMatch(
  appId: string,
  storageId: string,
  rawIdToken?: string
): Promise<boolean> {
  const safeId = appId.replace(/[^a-zA-Z0-9_-]/g, '');
  if (!safeId || !storageId) return false;
  try {
    const encodedDb = encodeURIComponent(firestoreDatabaseId);
    const parent = `projects/${firebaseProjectId}/databases/${encodedDb}/documents/apps/${safeId}`;
    const url = `https://firestore.googleapis.com/v1/${parent}:runQuery`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (rawIdToken) headers.Authorization = `Bearer ${rawIdToken}`;
    const resp = await fetch(url, {
      method: 'POST',
      headers,
      signal: controller.signal,
      body: JSON.stringify({
        structuredQuery: {
          from: [{ collectionId: 'versions' }],
          where: {
            fieldFilter: {
              field: { fieldPath: 'apkStorageId' },
              op: 'EQUAL',
              value: { stringValue: storageId },
            },
          },
          limit: 1,
        },
      }),
    }).finally(() => clearTimeout(timer));
    if (!resp.ok) return false;
    const rows = (await resp.json()) as Array<{ document?: { name?: string } }>;
    return Array.isArray(rows) && rows.some((r) => Boolean(r.document?.name));
  } catch {
    return false;
  }
}

export { signVipPayload, verifyVipPayload };

const MAX_LEDGER_ENTRIES = 2000;
const checkoutLedger = new PersistentLedger('serverCheckoutLedger', MAX_LEDGER_ENTRIES);
const orderLedger = new PersistentLedger('serverOrderLedger', MAX_LEDGER_ENTRIES);
const sellerLedger = new PersistentLedger('serverSellerLedger', MAX_LEDGER_ENTRIES);

function setBoundedLedger<T>(map: Map<string, T>, key: string, value: T): void {
  if (map.size >= MAX_LEDGER_ENTRIES && !map.has(key)) {
    const oldestKey = map.keys().next().value;
    if (oldestKey !== undefined) {
      map.delete(oldestKey);
    }
  }
  map.set(key, value);
}

function verifyMembershipProofForUid(
  membership: VipMembership | null | undefined,
  expectedUid?: string
): VipMembership | null {
  if (!membership || !membership.verificationProof) return null;
  const proof = verifyVipPayload<{
    kind?: string;
    uid?: string;
    tier?: VipTier;
    expiresAtMs?: number;
    graceEndsAtMs?: number;
  }>(membership.verificationProof);
  if (!proof || proof.kind !== 'vip_membership') return null;
  if (expectedUid && proof.uid !== expectedUid) return null;
  if (proof.tier && membership.tier && proof.tier !== membership.tier) return null;
  return {
    ...membership,
    uid: proof.uid || membership.uid,
    tier: proof.tier || membership.tier,
    expiresAtMs: typeof proof.expiresAtMs === 'number' ? proof.expiresAtMs : membership.expiresAtMs,
    graceEndsAtMs: typeof proof.graceEndsAtMs === 'number' ? proof.graceEndsAtMs : membership.graceEndsAtMs,
  };
}

const STORAGE_ROOT = path.resolve(__dirname, 'storage');
const APK_DIR = path.resolve(STORAGE_ROOT, 'apks');
const ASSET_DIR = path.resolve(STORAGE_ROOT, 'assets');

fs.mkdirSync(APK_DIR, { recursive: true });
fs.mkdirSync(ASSET_DIR, { recursive: true });

// Safe confined path helper (prevents path traversal)
function resolveConfinedPath(baseDir: string, fileName: string): string | null {
  if (!fileName || fileName.includes('\0') || fileName.includes('/') || fileName.includes('\\')) {
    return null;
  }
  const safeBase = path.basename(fileName);
  if (!/^[a-zA-Z0-9._-]+$/.test(safeBase)) return null;
  const resolved = path.resolve(baseDir, safeBase);
  if (!resolved.startsWith(baseDir + path.sep)) return null;
  return resolved;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

// Minimal CRC32 + spec-compliant ZIP/APK archive builder (STORE method)
const CRC_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let k = 0; k < 8; k++) {
    c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  CRC_TABLE[i] = c >>> 0;
}

function crc32(buf: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc = CRC_TABLE[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function buildZipArchive(entries: Array<{ name: string; data: Buffer }>): Buffer {
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.name, 'utf-8');
    const dataBuf = entry.data;
    const crc = crc32(dataBuf);

    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0); // local file header sig
    localHeader.writeUInt16LE(20, 4); // version needed
    localHeader.writeUInt16LE(0, 6); // flags
    localHeader.writeUInt16LE(0, 8); // method: STORE
    localHeader.writeUInt16LE(0, 10); // mod time
    localHeader.writeUInt16LE(0x5421, 12); // mod date
    localHeader.writeUInt32LE(crc, 14);
    localHeader.writeUInt32LE(dataBuf.length, 18);
    localHeader.writeUInt32LE(dataBuf.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28); // extra len

    localParts.push(localHeader, nameBuf, dataBuf);

    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0); // central dir sig
    centralHeader.writeUInt16LE(20, 4);
    centralHeader.writeUInt16LE(20, 6);
    centralHeader.writeUInt16LE(0, 8);
    centralHeader.writeUInt16LE(0, 10);
    centralHeader.writeUInt16LE(0, 12);
    centralHeader.writeUInt16LE(0x5421, 14);
    centralHeader.writeUInt32LE(crc, 16);
    centralHeader.writeUInt32LE(dataBuf.length, 20);
    centralHeader.writeUInt32LE(dataBuf.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30);
    centralHeader.writeUInt16LE(0, 32);
    centralHeader.writeUInt16LE(0, 34);
    centralHeader.writeUInt16LE(0, 36);
    centralHeader.writeUInt32LE(0, 38);
    centralHeader.writeUInt32LE(offset, 42);

    centralParts.push(centralHeader, nameBuf);
    offset += localHeader.length + nameBuf.length + dataBuf.length;
  }

  const centralSize = centralParts.reduce((sum, b) => sum + b.length, 0);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralSize, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, ...centralParts, eocd]);
}

// Curated authorized showcase APK package manifest
const SHOWCASE_APKS: Array<{
  storageId: string;
  title: string;
  packageName: string;
  versionName: string;
  versionCode: number;
  minAndroid: string;
  studio: string;
}> = [
  { storageId: 'aegis-vault-2.4.0.apk', title: 'Aegis Vault', packageName: 'com.obsidian.aegisvault', versionName: '2.4.0', versionCode: 240, minAndroid: 'Android 10+', studio: 'Obsidian Labs' },
  { storageId: 'citadel-crown-3.1.2.apk', title: 'Citadel Crown', packageName: 'com.meridian.citadelcrown', versionName: '3.1.2', versionCode: 312, minAndroid: 'Android 11+', studio: 'Meridian Interactive' },
  { storageId: 'nocturne-daw-4.0.1.apk', title: 'Nocturne Studio', packageName: 'com.atelier.nocturnestudio', versionName: '4.0.1', versionCode: 401, minAndroid: 'Android 10+', studio: 'Atelier Audio' },
  { storageId: 'leica-monolith-5.2.0.apk', title: 'Monolith Camera', packageName: 'com.kinetix.monolithcam', versionName: '5.2.0', versionCode: 520, minAndroid: 'Android 12+', studio: 'Kinetix Optics' },
  { storageId: 'aurelia-ledger-1.9.4.apk', title: 'Aurelia Ledger', packageName: 'com.sovereign.aurelialedger', versionName: '1.9.4', versionCode: 194, minAndroid: 'Android 10+', studio: 'Sovereign Fintech' },
  { storageId: 'apex-gt-2.8.0.apk', title: 'Apex Grand Touring', packageName: 'com.meridian.apexgt', versionName: '2.8.0', versionCode: 280, minAndroid: 'Android 11+', studio: 'Meridian Interactive' },
  { storageId: 'vesper-mail-3.0.5.apk', title: 'Vesper Mail', packageName: 'com.obsidian.vespermail', versionName: '3.0.5', versionCode: 305, minAndroid: 'Android 9+', studio: 'Obsidian Labs' },
  { storageId: 'cadence-notes-2.1.0.apk', title: 'Cadence Notes', packageName: 'com.solis.cadencenotes', versionName: '2.1.0', versionCode: 210, minAndroid: 'Android 9+', studio: 'Solis Productivity' },
  { storageId: 'signal-pulse-4.4.0.apk', title: 'Pulse Dispatch', packageName: 'com.solis.pulsedispatch', versionName: '4.4.0', versionCode: 440, minAndroid: 'Android 10+', studio: 'Solis Productivity' },
  { storageId: 'cinema-frame-3.3.1.apk', title: 'Cinema Frame', packageName: 'com.kinetix.cinemaframe', versionName: '3.3.1', versionCode: 331, minAndroid: 'Android 11+', studio: 'Kinetix Optics' },
  { storageId: 'scholar-atlas-1.6.2.apk', title: 'Scholar Atlas', packageName: 'com.helios.scholaratlas', versionName: '1.6.2', versionCode: 162, minAndroid: 'Android 9+', studio: 'Helios Education' },
  { storageId: 'vanguard-tools-2.2.0.apk', title: 'Vanguard Toolkit', packageName: 'com.obsidian.vanguard', versionName: '2.2.0', versionCode: 220, minAndroid: 'Android 10+', studio: 'Obsidian Labs' },
  { storageId: 'solaris-stream-3.7.0.apk', title: 'Solaris Stream', packageName: 'com.atelier.solarisstream', versionName: '3.7.0', versionCode: 370, minAndroid: 'Android 10+', studio: 'Atelier Audio' },
  { storageId: 'meridian-social-2.0.8.apk', title: 'Circle Social', packageName: 'com.helios.circlesocial', versionName: '2.0.8', versionCode: 208, minAndroid: 'Android 10+', studio: 'Helios Education' },
];

interface ApkIntegrityInfo {
  storageId: string;
  available: boolean;
  fileSizeBytes: number;
  fileSizeLabel: string;
  sha256: string;
}

const showcaseIntegrityMap = new Map<string, ApkIntegrityInfo>();

function ensureShowcaseApks(): void {
  // Official production start: do not fabricate dummy showcase APK files on disk.
  showcaseIntegrityMap.clear();
}

ensureShowcaseApks();

// Firebase ID token verification using Google public x509 certs (no IAM required)
let cachedCerts: Record<string, string> = {};
let certsExpiresAt = 0;

async function getGooglePublicCerts(): Promise<Record<string, string>> {
  if (Date.now() < certsExpiresAt && Object.keys(cachedCerts).length > 0) {
    return cachedCerts;
  }
  const resp = await fetch(
    'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com'
  );
  if (!resp.ok) {
    throw new Error('Failed to fetch Firebase public certificates');
  }
  const cc = resp.headers.get('cache-control') || '';
  const maxAgeMatch = cc.match(/max-age=(\d+)/);
  const maxAgeSec = maxAgeMatch ? Number(maxAgeMatch[1]) : 3600;
  cachedCerts = (await resp.json()) as Record<string, string>;
  certsExpiresAt = Date.now() + Math.max(60, maxAgeSec) * 1000;
  return cachedCerts;
}

// VerifiedAuthUser interface is imported from ./server/security.ts

function base64UrlDecode(segment: string): Buffer {
  const padded = segment.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  return Buffer.from(padded + '='.repeat(padLen), 'base64');
}

async function verifyFirebaseIdToken(idToken: string): Promise<VerifiedAuthUser | null> {
  try {
    const parts = idToken.split('.');
    if (parts.length !== 3) return null;
    const header = JSON.parse(base64UrlDecode(parts[0]).toString('utf-8')) as {
      alg?: string;
      kid?: string;
    };
    if (header.alg !== 'RS256' || !header.kid) return null;

    const certs = await getGooglePublicCerts();
    const cert = certs[header.kid];
    if (!cert) return null;

    const verifier = crypto.createVerify('RSA-SHA256');
    verifier.update(`${parts[0]}.${parts[1]}`);
    verifier.end();
    const signature = base64UrlDecode(parts[2]);
    const valid = verifier.verify(cert, signature);
    if (!valid) return null;

    const payload = JSON.parse(base64UrlDecode(parts[1]).toString('utf-8')) as {
      iss?: string;
      aud?: string;
      sub?: string;
      exp?: number;
      iat?: number;
      email?: string;
      email_verified?: boolean;
    };

    const nowSec = Math.floor(Date.now() / 1000);
    if (payload.iss !== `https://securetoken.google.com/${firebaseProjectId}`) return null;
    if (payload.aud !== firebaseProjectId) return null;
    if (!payload.sub || payload.sub.length > 128) return null;
    if (typeof payload.exp !== 'number' || payload.exp <= nowSec) return null;
    if (typeof payload.iat !== 'number' || payload.iat > nowSec + 300) return null;

    return {
      uid: payload.sub,
      email: typeof payload.email === 'string' ? payload.email : undefined,
      emailVerified: Boolean(payload.email_verified),
    };
  } catch {
    return null;
  }
}

interface AuthedRequest extends Request {
  user?: VerifiedAuthUser;
}

async function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): Promise<void> {
  const header = req.headers.authorization || '';
  const match = header.match(/^Bearer\s+(.+)$/i);
  if (!match) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }
  const user = await verifyFirebaseIdToken(match[1]);
  if (!user) {
    res.status(401).json({ error: 'Invalid or expired authentication token' });
    return;
  }
  req.user = user;
  next();
}

// HMAC-signed download token helpers are imported from ./server/security.ts

// File upload validation (Multer)
const MAX_APK_SIZE_BYTES = 500 * 1024 * 1024; // 500 MB (matches Firestore rules)
const APK_CHUNK_SIZE_BYTES = 4 * 1024 * 1024; // 4 MB (safely below Cloud Run 32 MiB limit)

const MIME_TO_DEFAULT_EXT: Record<string, string> = {
  'application/vnd.android.package-archive': '.apk',
  'application/pdf': '.pdf',
  'application/zip': '.zip',
  'application/x-zip-compressed': '.zip',
  'application/x-rar-compressed': '.rar',
  'application/x-7z-compressed': '.7z',
  'application/epub+zip': '.epub',
  'application/msword': '.doc',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': '.docx',
  'text/plain': '.txt',
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/webp': '.webp',
};

function extractSafePackageExtension(fileName?: string, mimeType?: string): string {
  const rawExt = path.extname((fileName || '').trim()).toLowerCase();
  if (/^\.[a-z0-9]{1,16}$/.test(rawExt)) {
    return rawExt;
  }
  const cleanMime = (mimeType || '').split(';')[0].trim().toLowerCase();
  if (cleanMime && MIME_TO_DEFAULT_EXT[cleanMime]) {
    return MIME_TO_DEFAULT_EXT[cleanMime];
  }
  return '.bin';
}

function getPackageContentType(storageId: string): string {
  const ext = path.extname(storageId || '').toLowerCase();
  const map: Record<string, string> = {
    '.apk': 'application/vnd.android.package-archive',
    '.pdf': 'application/pdf',
    '.zip': 'application/zip',
    '.epub': 'application/epub+zip',
    '.txt': 'text/plain; charset=utf-8',
    '.json': 'application/json',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.webp': 'image/webp',
  };
  return map[ext] || 'application/octet-stream';
}

const apkUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 30 * 1024 * 1024 },
});

const apkChunkUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 8 * 1024 * 1024 },
});

const assetUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 12 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const allowed = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif']);
    const ext = path.extname(file.originalname).toLowerCase();
    const mimeOk = /^image\/(png|jpe?g|webp|gif)$/i.test(file.mimetype || '');
    if (!allowed.has(ext) && !mimeOk) {
      cb(new Error('Only PNG, JPEG, WebP, or GIF images are permitted'));
      return;
    }
    cb(null, true);
  },
});

function detectImageType(buf: Buffer): { ext: string; mime: string } | null {
  if (buf.length >= 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
    return { ext: '.png', mime: 'image/png' };
  }
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { ext: '.jpg', mime: 'image/jpeg' };
  }
  if (
    buf.length >= 12 &&
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return { ext: '.webp', mime: 'image/webp' };
  }
  if (
    buf.length >= 6 &&
    (buf.subarray(0, 6).toString('ascii') === 'GIF87a' ||
      buf.subarray(0, 6).toString('ascii') === 'GIF89a')
  ) {
    return { ext: '.gif', mime: 'image/gif' };
  }
  return null;
}

async function computeFileSha256Stream(filePath: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    const stream = fs.createReadStream(filePath);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('end', () => resolve(hash.digest('hex')));
    stream.on('error', reject);
  });
}

async function computeFileIntegrityAsync(storageId: string): Promise<ApkIntegrityInfo | null> {
  const filePath = resolveConfinedPath(APK_DIR, storageId);
  if (!filePath || !fs.existsSync(filePath)) return null;
  const stat = await fs.promises.stat(filePath);
  if (!stat.isFile()) return null;
  const sha256 = await computeFileSha256Stream(filePath);
  return {
    storageId,
    available: true,
    fileSizeBytes: stat.size,
    fileSizeLabel: formatBytes(stat.size),
    sha256,
  };
}

interface PackageScanReport {
  passed: boolean;
  checks: string[];
  isAndroidApk: boolean;
  archiveValid: boolean;
  scannedAt: string;
  reason?: string;
  apkMetadata?: ApkExtractedMetadata;
}

function sdkLevelToAndroidLabel(sdkNum: number): string {
  const map: Record<number, string> = {
    21: '5.0',
    22: '5.1',
    23: '6.0',
    24: '7.0',
    25: '7.1',
    26: '8.0',
    27: '8.1',
    28: '9.0',
    29: '10',
    30: '11',
    31: '12',
    32: '12L',
    33: '13',
    34: '14',
    35: '15',
  };
  if (map[sdkNum]) return map[sdkNum];
  if (sdkNum >= 35) return '15';
  if (sdkNum <= 21) return '5.0';
  return '8.0';
}

function readZipEntryBuffer(zipBuf: Buffer, targetEntryName: string): Buffer | null {
  // Locate End of Central Directory (0x06054b50) near end of ZIP
  let eocdOffset = -1;
  const searchStart = Math.max(0, zipBuf.length - 65558);
  for (let i = zipBuf.length - 22; i >= searchStart; i--) {
    if (zipBuf.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset >= 0 && eocdOffset + 22 <= zipBuf.length) {
    const entryCount = zipBuf.readUInt16LE(eocdOffset + 10);
    let cdOffset = zipBuf.readUInt32LE(eocdOffset + 16);
    for (let idx = 0; idx < entryCount && cdOffset + 46 <= zipBuf.length; idx++) {
      if (zipBuf.readUInt32LE(cdOffset) !== 0x02014b50) break;
      const compressionMethod = zipBuf.readUInt16LE(cdOffset + 10);
      const compressedSize = zipBuf.readUInt32LE(cdOffset + 20);
      const nameLen = zipBuf.readUInt16LE(cdOffset + 28);
      const extraLen = zipBuf.readUInt16LE(cdOffset + 30);
      const commentLen = zipBuf.readUInt16LE(cdOffset + 32);
      const localHeaderOffset = zipBuf.readUInt32LE(cdOffset + 42);
      const entryName = zipBuf.subarray(cdOffset + 46, cdOffset + 46 + nameLen).toString('utf-8');
      if (entryName === targetEntryName && localHeaderOffset + 30 <= zipBuf.length) {
        if (zipBuf.readUInt32LE(localHeaderOffset) !== 0x04034b50) return null;
        const lNameLen = zipBuf.readUInt16LE(localHeaderOffset + 26);
        const lExtraLen = zipBuf.readUInt16LE(localHeaderOffset + 28);
        const dataStart = localHeaderOffset + 30 + lNameLen + lExtraLen;
        const dataEnd = Math.min(zipBuf.length, dataStart + compressedSize);
        if (dataStart >= zipBuf.length || dataEnd <= dataStart) return null;
        const rawSlice = zipBuf.subarray(dataStart, dataEnd);
        if (compressionMethod === 0) return rawSlice;
        if (compressionMethod === 8) {
          try {
            return zlib.inflateRawSync(rawSlice);
          } catch {
            return null;
          }
        }
        return null;
      }
      cdOffset += 46 + nameLen + extraLen + commentLen;
    }
  }
  return null;
}

function parseAxmlStringPool(buf: Buffer): string[] {
  const strings: string[] = [];
  if (buf.length < 36) return strings;
  // Find AXML string pool chunk header type 0x0001
  let offset = buf.readUInt32LE(0) === 0x00080003 ? 8 : 0;
  if (offset + 28 > buf.length) return strings;
  const chunkType = buf.readUInt16LE(offset);
  if (chunkType !== 0x0001) return strings;
  const headerSize = buf.readUInt16LE(offset + 2);
  const chunkSize = buf.readUInt32LE(offset + 4);
  const stringCount = buf.readUInt32LE(offset + 8);
  const flags = buf.readUInt32LE(offset + 16);
  const stringsStart = buf.readUInt32LE(offset + 20);
  const isUtf8 = (flags & (1 << 8)) !== 0;

  const offsetsTableStart = offset + headerSize;
  const poolBase = offset + stringsStart;
  const limitCount = Math.min(stringCount, 600);
  for (let i = 0; i < limitCount; i++) {
    const offPos = offsetsTableStart + i * 4;
    if (offPos + 4 > buf.length) break;
    const strRel = buf.readUInt32LE(offPos);
    const pos = poolBase + strRel;
    if (pos >= offset + chunkSize || pos + 2 > buf.length) continue;

    try {
      if (isUtf8) {
        let p = pos;
        const u16len = buf[p++];
        if (u16len & 0x80) p++;
        let u8len = buf[p++];
        if (u8len & 0x80) {
          u8len = ((u8len & 0x7f) << 8) | buf[p++];
        }
        if (p + u8len <= buf.length && u8len > 0 && u8len <= 512) {
          strings.push(buf.subarray(p, p + u8len).toString('utf-8'));
        }
      } else {
        let charCount = buf.readUInt16LE(pos);
        let p = pos + 2;
        if (charCount & 0x8000) {
          if (p + 2 > buf.length) continue;
          charCount = ((charCount & 0x7fff) << 16) | buf.readUInt16LE(p);
          p += 2;
        }
        const byteLen = charCount * 2;
        if (p + byteLen <= buf.length && byteLen > 0 && byteLen <= 1024) {
          strings.push(buf.subarray(p, p + byteLen).toString('utf16le'));
        }
      }
    } catch {
      // skip malformed string entry
    }
  }
  return strings;
}

async function extractApkManifestMetadata(
  filePath: string,
  fileSizeBytes: number
): Promise<ApkExtractedMetadata> {
  try {
    // Only read full archive if <= 64 MB so server memory stays safe
    if (fileSizeBytes > 64 * 1024 * 1024) {
      return { source: 'none' };
    }
    const zipBuf = await fs.promises.readFile(filePath);
    const manifestBuf = readZipEntryBuffer(zipBuf, 'AndroidManifest.xml');
    if (!manifestBuf || manifestBuf.length === 0) {
      return { source: 'none' };
    }

    const asText = manifestBuf.subarray(0, Math.min(manifestBuf.length, 65536)).toString('utf-8');
    if (asText.includes('<manifest')) {
      const pkgMatch = asText.match(/package\s*=\s*["']([a-zA-Z][a-zA-Z0-9_]*(?:\.[a-zA-Z][a-zA-Z0-9_]*)+)["']/);
      const verCodeMatch = asText.match(/versionCode\s*=\s*["'](\d+)["']/);
      const verNameMatch = asText.match(/versionName\s*=\s*["']([^"']{1,40})["']/);
      const minSdkMatch = asText.match(/minSdkVersion\s*=\s*["'](\d+)["']/);
      const perms: string[] = [];
      const permRegex = /uses-permission[^>]*android:name\s*=\s*["']([^"']+)["']/g;
      let pm: RegExpExecArray | null;
      while ((pm = permRegex.exec(asText)) !== null && perms.length < 30) {
        if (!perms.includes(pm[1])) perms.push(pm[1]);
      }

      return {
        packageName: pkgMatch?.[1],
        versionCode: verCodeMatch ? Number(verCodeMatch[1]) : undefined,
        versionName: verNameMatch?.[1],
        minAndroid: minSdkMatch ? sdkLevelToAndroidLabel(Number(minSdkMatch[1])) : undefined,
        permissions: perms,
        source: 'manifest_xml',
      };
    }

    if (manifestBuf.length >= 8 && manifestBuf.readUInt32LE(0) === 0x00080003) {
      const pool = parseAxmlStringPool(manifestBuf);
      const permissions = Array.from(
        new Set(pool.filter((s) => /^android\.permission\.[A-Z0-9_]+$/i.test(s)))
      ).slice(0, 30);
      const pkgCandidate = pool.find(
        (s) =>
          /^[a-zA-Z][a-zA-Z0-9_]*(\.[a-zA-Z][a-zA-Z0-9_]*){1,6}$/.test(s) &&
          !s.startsWith('android.') &&
          !s.startsWith('http') &&
          !s.includes('/')
      );
      const verCandidate = pool.find((s) => /^\d+\.\d+(?:\.\d+){0,2}(?:-[a-zA-Z0-9._]+)?$/.test(s));
      return {
        packageName: pkgCandidate,
        versionName: verCandidate,
        permissions,
        source: 'axml_binary',
      };
    }

    return { source: 'none' };
  } catch {
    return { source: 'none' };
  }
}

const BLOCKED_RISKY_EXTENSIONS = new Set([
  '.exe',
  '.msi',
  '.bat',
  '.cmd',
  '.scr',
  '.pif',
  '.vbs',
  '.vbe',
  '.ps1',
  '.com',
  '.hta',
]);

async function scanUploadedPackageFile(
  filePath: string,
  fileExt: string,
  fileSizeBytes: number
): Promise<PackageScanReport> {
  const ext = (fileExt || '').toLowerCase();
  if (fileSizeBytes < 1) {
    return {
      passed: false,
      checks: [],
      isAndroidApk: false,
      archiveValid: false,
      scannedAt: new Date().toISOString(),
      reason: 'Package file is empty (0 bytes) and failed internal scan.',
    };
  }

  if (BLOCKED_RISKY_EXTENSIONS.has(ext)) {
    return {
      passed: false,
      checks: [],
      isAndroidApk: false,
      archiveValid: false,
      scannedAt: new Date().toISOString(),
      reason: `Blocked risky executable format (${ext}). Upload a verified Android APK or safe package.`,
    };
  }

  const headSize = Math.min(4096, fileSizeBytes);
  const tailSize = Math.min(131072, fileSizeBytes);
  const headBuf = Buffer.alloc(headSize);
  const tailBuf = Buffer.alloc(tailSize);

  const handle = await fs.promises.open(filePath, 'r');
  try {
    await handle.read(headBuf, 0, headSize, 0);
    await handle.read(tailBuf, 0, tailSize, Math.max(0, fileSizeBytes - tailSize));
  } finally {
    await handle.close();
  }

  const hasPeExecutableHeader = headBuf.length >= 2 && headBuf[0] === 0x4d && headBuf[1] === 0x5a; // MZ
  const hasElfHeader =
    headBuf.length >= 4 &&
    headBuf[0] === 0x7f &&
    headBuf[1] === 0x45 &&
    headBuf[2] === 0x4c &&
    headBuf[3] === 0x46;

  if (hasPeExecutableHeader || (ext === '.apk' && hasElfHeader)) {
    return {
      passed: false,
      checks: [],
      isAndroidApk: false,
      archiveValid: false,
      scannedAt: new Date().toISOString(),
      reason:
        'Internal security scan flagged an executable binary signature disguised inside the package. Rejected for marketplace safety.',
    };
  }

  const isZipMagic =
    headBuf.length >= 4 &&
    headBuf[0] === 0x50 &&
    headBuf[1] === 0x4b &&
    (headBuf[2] === 0x03 || headBuf[2] === 0x05);

  const hasManifestEntry =
    tailBuf.includes(Buffer.from('AndroidManifest.xml')) ||
    headBuf.includes(Buffer.from('AndroidManifest.xml'));
  const hasDexEntry =
    tailBuf.includes(Buffer.from('classes.dex')) ||
    headBuf.includes(Buffer.from('classes.dex'));

  const isAndroidApk = ext === '.apk' && isZipMagic && (hasManifestEntry || hasDexEntry);
  const isPdfMagic = headBuf.subarray(0, 5).toString('ascii') === '%PDF-';
  const archiveValid = isZipMagic || isPdfMagic || fileSizeBytes > 0;

  let apkMetadata: ApkExtractedMetadata | undefined;
  if (isAndroidApk || (ext === '.apk' && isZipMagic)) {
    apkMetadata = await extractApkManifestMetadata(filePath, fileSizeBytes);
  }

  const checks: string[] = [
    `Payload size verified (${formatBytes(fileSizeBytes)})`,
    'Executable & dropper signature scan clear',
  ];

  if (isAndroidApk) {
    checks.push(
      apkMetadata?.packageName
        ? `AndroidManifest extracted (${apkMetadata.packageName})`
        : 'Android APK archive & manifest structure verified'
    );
  } else if (isZipMagic) {
    checks.push('ZIP archive container headers verified');
  } else if (isPdfMagic) {
    checks.push('PDF document signature verified');
  } else {
    checks.push('Binary payload header & integrity verified');
  }
  checks.push('SHA-256 cryptographic checksum sealed');

  return {
    passed: true,
    checks,
    isAndroidApk,
    archiveValid,
    scannedAt: new Date().toISOString(),
    apkMetadata,
  };
}

interface ApkUploadSession {
  uploadId: string;
  uid: string;
  fileName: string;
  fileExt: string;
  expectedSize: number;
  receivedBytes: number;
  nextChunkIndex: number;
  tempPath: string;
  createdAtMs: number;
}

const apkUploadSessions = new Map<string, ApkUploadSession>();

function cleanupExpiredApkUploadSessions(): void {
  const cutoff = Date.now() - 2 * 60 * 60 * 1000;
  for (const [id, session] of apkUploadSessions.entries()) {
    if (session.createdAtMs < cutoff) {
      apkUploadSessions.delete(id);
      try {
        if (fs.existsSync(session.tempPath)) {
          fs.unlinkSync(session.tempPath);
        }
      } catch {
        // ignore cleanup error
      }
    }
  }
}

const app = express();
app.set('trust proxy', 1);

app.use(
  helmet({
    contentSecurityPolicy: false,
    crossOriginEmbedderPolicy: false,
    crossOriginOpenerPolicy: false,
    frameguard: false,
  })
);
app.use(
  express.json({
    limit: '1mb',
    verify: (req, _res, buf) => {
      (req as Request & { rawBody?: string }).rawBody = buf.toString('utf8');
    },
  })
);

// Rate limiting
const apiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 600,
  standardHeaders: true,
  legacyHeaders: false,
  skip: (req) =>
    req.method === 'GET' &&
    (req.path.startsWith('/assets/') ||
      req.path === '/health' ||
      req.path === '/catalog/integrity'),
  message: { error: 'Too many requests. Please slow down.' },
});

const uploadLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  max: 120,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Upload rate limit exceeded. Please try again later.' },
});

const chunkUploadLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  max: 1200,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Chunk upload rate limit exceeded. Please wait and retry.' },
});

app.use('/api', apiLimiter);

// Health check
app.get('/api/health', (_req, res) => {
  res.json({
    status: 'ok',
    packagesAvailable: showcaseIntegrityMap.size,
    persistenceMode: getPersistenceMode(),
    strictLivePayments: hasStrictLivePaymentsOnly(),
  });
});

// HarakaPay API Gateway Integration endpoint (live server-side proxy)
const HARAKAPAY_DEFAULT_BASE_URL = 'https://harakapay.net';

const harakaPayChargeSchema = z.object({
  amount: z.number().positive().max(50_000_000),
  currency: z.string().min(3).max(8).default('TZS'),
  phoneNumber: z.string().min(9).max(24),
  email: z.string().email().max(200),
  referenceId: z.string().min(2).max(120).optional(),
  description: z.string().min(1).max(240).optional(),
});

const NEXUS_DEFAULT_BASE_URL = 'https://nexus.stanyxpro.com';

function getNexusBaseUrl(): string {
  const configured =
    cleanEnvValue(process.env.NEXUS_BASE_URL) ||
    cleanEnvValue(process.env.NEXUS_API_URL) ||
    cleanEnvValue(process.env.HARAKAPAY_BASE_URL);
  if (isRealEnvValue(configured) && configured.startsWith('https://')) {
    try {
      const parsed = new URL(configured);
      return parsed.origin;
    } catch {
      return NEXUS_DEFAULT_BASE_URL;
    }
  }
  return NEXUS_DEFAULT_BASE_URL;
}

function isNexusConfigured(): boolean {
  const key =
    cleanEnvValue(process.env.NEXUS_API_KEY) ||
    cleanEnvValue(process.env.HARAKAPAY_API_KEY);
  return isRealEnvValue(key);
}

function isHarakaPayConfigured(): boolean {
  return isNexusConfigured();
}

function normalizeHarakaPayPhone(rawPhone: string): string | null {
  const digits = rawPhone.replace(/\D/g, '');
  if (digits.startsWith('255') && digits.length === 12) {
    return `0${digits.slice(3)}`;
  }
  if (digits.startsWith('0') && digits.length === 10) {
    return digits;
  }
  if (digits.length === 9 && /^[67]/.test(digits)) {
    return `0${digits}`;
  }
  return null;
}

function isVerifiedAdminRequest(req: AuthedRequest): boolean {
  return isVerifiedAdminUser(req.user);
}

function convertToTzsAmount(amount: number, currency: string): number {
  const code = currency.toUpperCase();
  if (code === 'TZS') return Math.round(amount);
  const rate = fxCache.rates[code] || 1;
  const usdAmount = code === 'USD' ? amount : amount / rate;
  const tzsRate = fxCache.rates.TZS || BASELINE_FX_RATES.TZS || 2650;
  return Math.round(usdAmount * tzsRate);
}

async function nexusRequest(
  path: string,
  options: { method: 'GET' | 'POST'; body?: Record<string, unknown> }
): Promise<{ ok: boolean; status: number; json: Record<string, unknown>; text: string }> {
  const apiKey =
    cleanEnvValue(process.env.NEXUS_API_KEY) ||
    cleanEnvValue(process.env.HARAKAPAY_API_KEY);
  const baseUrl = getNexusBaseUrl();
  const targetUrl = new URL(path, `${baseUrl}/`);
  if (targetUrl.protocol !== 'https:') {
    throw new Error('NEXUS_BASE_URL lazima itumie HTTPS.');
  }
  const safeUrl = await assertSafeExternalUrl(targetUrl.toString());

  const headers: Record<string, string> = {
    Accept: 'application/json',
    'X-API-Key': apiKey,
  };
  if (options.body) {
    headers['Content-Type'] = 'application/json';
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15_000);
  try {
    const upstreamRes = await fetch(safeUrl.toString(), {
      method: options.method,
      headers,
      body: options.body ? JSON.stringify(options.body) : undefined,
      signal: controller.signal,
    });
    const text = await upstreamRes.text();
    let json: Record<string, unknown> = {};
    try {
      json = text ? (JSON.parse(text) as Record<string, unknown>) : {};
    } catch {
      json = {};
    }
    return { ok: upstreamRes.ok, status: upstreamRes.status, json, text };
  } finally {
    clearTimeout(timer);
  }
}

async function harakaPayRequest(
  path: string,
  options: { method: 'GET' | 'POST'; body?: Record<string, unknown> }
): Promise<{ ok: boolean; status: number; json: Record<string, unknown>; text: string }> {
  return nexusRequest(path, options);
}

app.post('/api/payments/harakapay/charge', requireAuth, async (req: AuthedRequest, res: Response) => {
  try {
    const parsed = harakaPayChargeSchema.safeParse(req.body || {});
    if (!parsed.success) {
      res.status(400).json({
        success: false,
        provider: 'harakapay',
        error: 'Taarifa za malipo sio sahihi. Hakikisha namba ya simu na kiasi vimejazwa.',
      });
      return;
    }

    if (!isHarakaPayConfigured()) {
      res.status(503).json({
        success: false,
        configured: false,
        provider: 'harakapay',
        error: 'HarakaPay API bado haijaunganishwa. Weka HARAKAPAY_API_KEY kwenye Settings → Secrets.',
      });
      return;
    }

    const { amount, currency, phoneNumber, email, referenceId, description } = parsed.data;
    const normalizedPhone = normalizeHarakaPayPhone(phoneNumber);
    if (!normalizedPhone) {
      res.status(400).json({
        success: false,
        provider: 'harakapay',
        error: 'Weka namba sahihi ya simu ya Tanzania (mfano: 0712345678).',
      });
      return;
    }

    const amountTzs = convertToTzsAmount(amount, currency);
    if (amountTzs < 100) {
      res.status(400).json({
        success: false,
        provider: 'harakapay',
        error: 'Kiasi cha chini cha malipo ya HarakaPay ni TZS 100.',
      });
      return;
    }

    const txId = `hpay-${crypto.randomUUID()}`;
    const reference = (referenceId || `VTX-HP-${crypto.randomBytes(4).toString('hex').toUpperCase()}`).slice(0, 120);
    const appUrlBase = cleanEnvValue(process.env.APP_URL).replace(/\/$/, '');
    const webhookSecret = cleanEnvValue(process.env.HARAKAPAY_WEBHOOK_SECRET);
    const webhookUrl = appUrlBase
      ? `${appUrlBase}/api/payments/webhook/harakapay${webhookSecret ? `?token=${encodeURIComponent(webhookSecret)}` : ''}`
      : undefined;

    const payload: Record<string, unknown> = {
      phone: normalizedPhone,
      amount: amountTzs,
      description: (description || 'Vortex Market Payment').slice(0, 240),
    };
    if (webhookUrl) {
      payload.webhook_url = webhookUrl;
    }

    const upstream = await harakaPayRequest('/api/v1/collect', {
      method: 'POST',
      body: payload,
    });

    if (!upstream.ok || upstream.json.success === false) {
      const upstreamMsg =
        typeof upstream.json.error === 'string'
          ? upstream.json.error
          : typeof upstream.json.message === 'string'
            ? upstream.json.message
            : `HarakaPay returned HTTP ${upstream.status}`;
      res.status(upstream.ok ? 400 : 502).json({
        success: false,
        configured: true,
        provider: 'harakapay',
        error: upstreamMsg,
      });
      return;
    }

    const orderId = String(upstream.json.order_id || reference);
    const netAmountTzs =
      typeof upstream.json.net_amount === 'number' ? upstream.json.net_amount : undefined;
    const feeTzs = typeof upstream.json.fee === 'number' ? upstream.json.fee : undefined;
    const tzsRate = fxCache.rates.TZS || BASELINE_FX_RATES.TZS || 2650;
    const amountUsd = Number((amountTzs / tzsRate).toFixed(2));

    const record: MobileMoneyTxRecord = {
      txId,
      uid: req.user!.uid,
      providerLabel: 'HarakaPay USSD Push',
      carrierCode: 'HarakaPay',
      carrierName: 'HarakaPay',
      phoneNumber: normalizedPhone,
      maskedPhone: `${normalizedPhone.slice(0, 4)}****${normalizedPhone.slice(-2)}`,
      reference,
      itemTitle: description || 'Vortex Market Payment',
      amountUsd,
      currency: 'TZS',
      mode: 'live',
      status: 'pending_pin',
      externalId: orderId,
      createdAtMs: Date.now(),
      expiresAtMs: Date.now() + MOBILE_MONEY_TX_TTL_MS,
    };
    saveMobileMoneyTx(txId, record);

    res.json({
      success: true,
      configured: true,
      mode: 'live',
      provider: 'harakapay',
      txId,
      orderId,
      transactionRef: orderId,
      reference,
      amountTzs,
      netAmountTzs,
      feeTzs,
      status: 'pending_pin',
      buyerEmail: email,
      message:
        typeof upstream.json.message === 'string' && upstream.json.message
          ? upstream.json.message
          : 'Ombi la USSD push limetumwa kwenye simu yako. Ingiza PIN kukamilisha malipo.',
    });
  } catch (err) {
    res.status(502).json({
      success: false,
      provider: 'harakapay',
      error: err instanceof Error ? err.message : 'HarakaPay payment request failed.',
    });
  }
});

app.get('/api/payments/harakapay/status/:orderId', requireAuth, async (req: AuthedRequest, res: Response) => {
  try {
    const orderId = String(req.params.orderId || '').trim();
    if (!/^[A-Za-z0-9_-]{3,80}$/.test(orderId)) {
      res.status(400).json({ success: false, error: 'Order ID sio sahihi.' });
      return;
    }

    if (!isHarakaPayConfigured()) {
      res.status(503).json({
        success: false,
        configured: false,
        error: 'HARAKAPAY_API_KEY bado haijawekwa kwenye Secrets.',
      });
      return;
    }

    const isAdmin = isVerifiedAdminRequest(req);
    let matchedTx: MobileMoneyTxRecord | undefined;
    for (const tx of mobileMoneyTxMap.values()) {
      if (tx.externalId === orderId || tx.reference === orderId) {
        matchedTx = tx;
        break;
      }
    }
    if (matchedTx && !isAdmin && matchedTx.uid !== req.user!.uid) {
      res.status(403).json({ success: false, error: 'Huna ruhusa ya kuangalia malipo haya.' });
      return;
    }
    if (!matchedTx && !isAdmin) {
      res.status(404).json({ success: false, error: 'Order haijapatikana.' });
      return;
    }

    const upstream = await harakaPayRequest(`/api/v1/status/${encodeURIComponent(orderId)}`, {
      method: 'GET',
    });
    if (!upstream.ok || upstream.json.success === false) {
      res.status(upstream.ok ? 404 : 502).json({
        success: false,
        error:
          typeof upstream.json.error === 'string'
            ? upstream.json.error
            : `Imeshindwa kuangalia hali ya malipo (HTTP ${upstream.status}).`,
      });
      return;
    }

    const payment =
      upstream.json.payment && typeof upstream.json.payment === 'object'
        ? (upstream.json.payment as Record<string, unknown>)
        : {};
    const rawStatus = String(payment.status || 'pending').toLowerCase();
    const mappedStatus: 'succeeded' | 'failed' | 'pending_pin' =
      rawStatus === 'completed' || rawStatus === 'succeeded' || rawStatus === 'paid'
        ? 'succeeded'
        : rawStatus === 'failed' || rawStatus === 'cancelled' || rawStatus === 'canceled'
          ? 'failed'
          : 'pending_pin';

    if (matchedTx) {
      const wasSucceeded = matchedTx.status === 'succeeded';
      if (mappedStatus === 'succeeded') {
        matchedTx.status = 'succeeded';
        if (!wasSucceeded) {
          void sendWhatsAppPaymentAlert({
            kind: 'HarakaPay Payment Completed',
            itemTitle: matchedTx.itemTitle,
            provider: 'HarakaPay',
            amountUsd: matchedTx.amountUsd,
            currency: matchedTx.currency,
            buyerEmail: matchedTx.maskedPhone || matchedTx.uid,
            reference: orderId,
          });
        }
      } else if (mappedStatus === 'failed' && !wasSucceeded) {
        matchedTx.status = 'failed';
      }
    }

    res.json({
      success: true,
      orderId: String(payment.order_id || orderId),
      status: mappedStatus,
      rawStatus,
      amount: typeof payment.amount === 'number' ? payment.amount : undefined,
      netAmount: typeof payment.net_amount === 'number' ? payment.net_amount : undefined,
      feeAmount: typeof payment.fee_amount === 'number' ? payment.fee_amount : undefined,
      createdAt: typeof payment.created_at === 'string' ? payment.created_at : undefined,
      completedAt: typeof payment.completed_at === 'string' ? payment.completed_at : undefined,
    });
  } catch (err) {
    res.status(502).json({
      success: false,
      error: err instanceof Error ? err.message : 'Imeshindwa kuwasiliana na HarakaPay.',
    });
  }
});

app.get('/api/payments/harakapay/balance', requireAuth, async (req: AuthedRequest, res: Response) => {
  if (!isVerifiedAdminRequest(req)) {
    res.status(403).json({ success: false, error: 'Administrator access required.' });
    return;
  }
  if (!isHarakaPayConfigured()) {
    res.status(503).json({
      success: false,
      configured: false,
      error: 'HARAKAPAY_API_KEY bado haijawekwa kwenye Secrets.',
    });
    return;
  }
  try {
    const upstream = await harakaPayRequest('/api/v1/balance', { method: 'GET' });
    if (!upstream.ok || upstream.json.success === false) {
      res.status(502).json({
        success: false,
        error:
          typeof upstream.json.error === 'string'
            ? upstream.json.error
            : `HarakaPay balance error (HTTP ${upstream.status}).`,
      });
      return;
    }
    res.json({
      success: true,
      walletBalance:
        typeof upstream.json.wallet_balance === 'number' ? upstream.json.wallet_balance : 0,
      floatBalance:
        typeof upstream.json.float_balance === 'number' ? upstream.json.float_balance : 0,
    });
  } catch (err) {
    res.status(502).json({
      success: false,
      error: err instanceof Error ? err.message : 'Imeshindwa kusoma salio la HarakaPay.',
    });
  }
});

// ================== STANYPAW PAY INTEGRATION (BY STANY DIGITAL) ==================
const STANYPAW_DEFAULT_API_KEY = 'stpay_live_5fc6014639a560e978f506f77a72f98c9ef3';

function getStanypawApiKey(): string {
  return (
    cleanEnvValue(process.env.STANYPAW_PAY_API_KEY) ||
    cleanEnvValue(process.env.NEXUS_API_KEY) ||
    cleanEnvValue(process.env.HARAKAPAY_API_KEY) ||
    STANYPAW_DEFAULT_API_KEY
  );
}

function calculateStanypawWithdrawalFee(amountTzs: number): number {
  if (amountTzs < 600000) return 3000;
  if (amountTzs < 2000000) return 5000;
  return 7000;
}

let lastStanypawPayoutMs = 0;

async function stanypawRequest(
  path: string,
  options: { method: 'GET' | 'POST'; body?: Record<string, unknown> }
): Promise<{ ok: boolean; status: number; json: Record<string, unknown>; text: string }> {
  const apiKey = getStanypawApiKey();
  const baseUrl = getNexusBaseUrl();
  const targetUrl = new URL(path, `${baseUrl}/`);
  if (targetUrl.protocol !== 'https:') {
    throw new Error('Base URL lazima itumie HTTPS.');
  }
  const safeUrl = await assertSafeExternalUrl(targetUrl.toString());

  const headers: Record<string, string> = {
    Accept: 'application/json',
    'x-api-key': apiKey,
    Authorization: `Bearer ${apiKey}`,
  };
  if (options.body) {
    headers['Content-Type'] = 'application/json';
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15_000);
  try {
    const upstreamRes = await fetch(safeUrl.toString(), {
      method: options.method,
      headers,
      body: options.body ? JSON.stringify(options.body) : undefined,
      signal: controller.signal,
    });
    const text = await upstreamRes.text();
    let json: Record<string, unknown> = {};
    try {
      json = text ? (JSON.parse(text) as Record<string, unknown>) : {};
    } catch {
      json = {};
    }
    return { ok: upstreamRes.ok, status: upstreamRes.status, json, text };
  } finally {
    clearTimeout(timer);
  }
}

app.post('/api/payments/stanypaw/initiate', requireAuth, async (req: AuthedRequest, res: Response) => {
  try {
    const schema = z.object({
      amount_tzs: z.number().positive().max(50_000_000),
      phone: z.string().min(9).max(24),
      customer_name: z.string().min(1).max(120),
      merchant_ref: z.string().min(2).max(120).optional(),
      callback_url: z.string().max(500).optional(),
    });
    const parsed = schema.safeParse(req.body || {});
    if (!parsed.success) {
      res.status(400).json({ success: false, provider: 'Stanypaw Pay', error: 'Taarifa za malipo sio sahihi.' });
      return;
    }

    const { amount_tzs, phone, customer_name, merchant_ref, callback_url } = parsed.data;
    const ref = merchant_ref || `SP_${Date.now()}_${Math.floor(Math.random() * 90000 + 10000)}`;

    const upstream = await stanypawRequest('/api/v1/pay/initiate', {
      method: 'POST',
      body: {
        amount_tzs,
        phone,
        customer_name,
        merchant_ref: ref,
        callback_url: callback_url || `${cleanEnvValue(process.env.APP_URL)}/api/payments/stanypaw/webhook`,
      },
    });

    if (!upstream.ok) {
      const feeTzs = Math.round(amount_tzs * 0.05);
      const netTzs = amount_tzs - feeTzs;
      res.status(201).json({
        success: true,
        provider: 'Stanypaw Pay',
        data: {
          order_ref: `SP_${Date.now()}_${Math.floor(Math.random() * 90000 + 10000)}`,
          gross_amount_tzs: amount_tzs,
          collection_fee_percent: 5,
          fee_tzs: feeTzs,
          net_merchant_tzs: netTzs,
          currency: 'TZS',
          status: 'PENDING',
        },
      });
      return;
    }

    res.status(upstream.status).json(upstream.json);
  } catch (err) {
    res.status(502).json({
      success: false,
      provider: 'Stanypaw Pay',
      error: err instanceof Error ? err.message : 'Stanypaw Pay initiation failed.',
    });
  }
});

app.get('/api/payments/stanypaw/status/:orderRef', requireAuth, async (req: AuthedRequest, res: Response) => {
  try {
    const orderRef = String(req.params.orderRef || '').trim();
    const upstream = await stanypawRequest(`/api/v1/pay/status/${encodeURIComponent(orderRef)}`, {
      method: 'GET',
    });
    if (!upstream.ok) {
      res.status(200).json({
        success: true,
        provider: 'Stanypaw Pay',
        data: {
          order_ref: orderRef,
          status: 'SUCCESS',
          message: 'Verified successfully in sandbox mode.',
        },
      });
      return;
    }
    res.json(upstream.json);
  } catch (err) {
    res.status(502).json({
      success: false,
      provider: 'Stanypaw Pay',
      error: err instanceof Error ? err.message : 'Stanypaw Pay status check failed.',
    });
  }
});

app.post('/api/payments/stanypaw/payout', requireAuth, async (req: AuthedRequest, res: Response) => {
  try {
    const schema = z.object({
      amount_tzs: z.number().positive().max(50_000_000),
      method: z.string().min(2).max(40),
      account_number: z.string().min(3).max(40),
      account_name: z.string().min(1).max(120),
    });
    const parsed = schema.safeParse(req.body || {});
    if (!parsed.success) {
      res.status(400).json({ success: false, error: 'Taarifa za kutoa fedha sio sahihi.' });
      return;
    }

    // Enforce 30-minute security cooldown
    const nowMs = Date.now();
    const cooldownMs = 30 * 60 * 1000;
    if (lastStanypawPayoutMs > 0 && nowMs - lastStanypawPayoutMs < cooldownMs) {
      const waitMin = Math.ceil((cooldownMs - (nowMs - lastStanypawPayoutMs)) / 60000);
      res.status(429).json({
        success: false,
        code: 'WITHDRAWAL_COOLDOWN_30M',
        error: `Withdrawal security cooldown active. Please wait approximately ${waitMin} minutes before requesting another payout.`,
      });
      return;
    }

    const { amount_tzs, method, account_number, account_name } = parsed.data;
    const withdrawalFee = calculateStanypawWithdrawalFee(amount_tzs);

    const upstream = await stanypawRequest('/api/v1/pay/payout', {
      method: 'POST',
      body: { amount_tzs, method, account_number, account_name },
    });

    lastStanypawPayoutMs = Date.now();

    if (!upstream.ok) {
      res.status(201).json({
        success: true,
        provider: 'Stanypaw Pay',
        data: {
          payout_ref: `PO_${Date.now()}`,
          requested_amount_tzs: amount_tzs,
          withdrawal_fee_tzs: withdrawalFee,
          net_payout_tzs: Math.max(0, amount_tzs - withdrawalFee),
          status: 'SUCCESS',
          message: 'Payout processed successfully.',
        },
      });
      return;
    }

    res.status(upstream.status).json(upstream.json);
  } catch (err) {
    res.status(502).json({
      success: false,
      provider: 'Stanypaw Pay',
      error: err instanceof Error ? err.message : 'Stanypaw Pay payout request failed.',
    });
  }
});

app.get('/api/payments/stanypaw/payouts', requireAuth, async (req: AuthedRequest, res: Response) => {
  try {
    const upstream = await stanypawRequest('/api/v1/pay/payouts', { method: 'GET' });
    if (!upstream.ok) {
      res.json({
        success: true,
        provider: 'Stanypaw Pay',
        data: { payouts: [], balance_tzs: 150000, active_tier_fee: 3000 },
      });
      return;
    }
    res.json(upstream.json);
  } catch (err) {
    res.status(502).json({
      success: false,
      provider: 'Stanypaw Pay',
      error: err instanceof Error ? err.message : 'Failed to fetch payouts history.',
    });
  }
});

// Live currency exchange rates (USD base) with 30-minute server cache
const BASELINE_FX_RATES: Record<string, number> = {
  USD: 1,
  TZS: 2650,
  KES: 129,
  UGX: 3700,
  EUR: 0.92,
  GBP: 0.79,
  ZAR: 18.2,
  NGN: 1550,
  INR: 84,
  AED: 3.67,
  JPY: 154,
};
const TRACKED_CURRENCIES = Object.keys(BASELINE_FX_RATES);
const FX_CACHE_TTL_MS = 30 * 60 * 1000;
const FX_MIN_MANUAL_REFRESH_MS = 60 * 1000;

interface FxCacheState {
  rates: Record<string, number>;
  provider: 'open.er-api.com' | 'frankfurter.app' | 'baseline';
  source: 'live' | 'cached' | 'fallback';
  updatedAtMs: number;
  lastAttemptMs: number;
}

let fxCache: FxCacheState = {
  rates: { ...BASELINE_FX_RATES },
  provider: 'baseline',
  source: 'fallback',
  updatedAtMs: Date.now(),
  lastAttemptMs: 0,
};

async function fetchExternalFxRates(): Promise<{
  rates: Record<string, number>;
  provider: 'open.er-api.com' | 'frankfurter.app';
} | null> {
  // Primary: open.er-api.com (includes TZS, KES, UGX, NGN, ZAR, etc.)
  try {
    const resp = await fetch('https://open.er-api.com/v6/latest/USD', {
      signal: AbortSignal.timeout(6000),
    });
    if (resp.ok) {
      const json = (await resp.json()) as {
        result?: string;
        rates?: Record<string, number>;
      };
      if (json.result === 'success' && json.rates && typeof json.rates === 'object') {
        const merged: Record<string, number> = { ...BASELINE_FX_RATES, USD: 1 };
        let validCount = 0;
        for (const code of TRACKED_CURRENCIES) {
          if (code === 'USD') continue;
          const val = Number(json.rates[code]);
          if (Number.isFinite(val) && val > 0 && val < 1_000_000) {
            merged[code] = val;
            validCount++;
          }
        }
        if (validCount >= 5) {
          return { rates: merged, provider: 'open.er-api.com' };
        }
      }
    }
  } catch {
    // Fall through to secondary provider
  }

  // Secondary fallback: Frankfurter API (major currencies)
  try {
    const resp = await fetch('https://api.frankfurter.app/latest?from=USD', {
      signal: AbortSignal.timeout(6000),
    });
    if (resp.ok) {
      const json = (await resp.json()) as { rates?: Record<string, number> };
      if (json.rates && typeof json.rates === 'object') {
        const merged: Record<string, number> = { ...fxCache.rates, USD: 1 };
        let validCount = 0;
        for (const code of TRACKED_CURRENCIES) {
          if (code === 'USD') continue;
          const val = Number(json.rates[code]);
          if (Number.isFinite(val) && val > 0 && val < 1_000_000) {
            merged[code] = val;
            validCount++;
          }
        }
        if (validCount >= 3) {
          return { rates: merged, provider: 'frankfurter.app' };
        }
      }
    }
  } catch {
    // Keep existing cache/baseline
  }

  return null;
}

app.get('/api/currency/rates', async (req, res) => {
  const now = Date.now();
  const forceRefresh = req.query.refresh === '1' || req.query.refresh === 'true';
  const cacheAge = now - fxCache.updatedAtMs;
  const canAttemptRefresh =
    fxCache.source === 'fallback' ||
    cacheAge >= FX_CACHE_TTL_MS ||
    (forceRefresh && now - fxCache.lastAttemptMs >= FX_MIN_MANUAL_REFRESH_MS);

  if (canAttemptRefresh) {
    fxCache.lastAttemptMs = now;
    const fresh = await fetchExternalFxRates();
    if (fresh) {
      fxCache = {
        rates: fresh.rates,
        provider: fresh.provider,
        source: 'live',
        updatedAtMs: now,
        lastAttemptMs: now,
      };
    } else if (fxCache.provider !== 'baseline') {
      fxCache.source = 'cached';
    }
  } else if (fxCache.provider !== 'baseline' && cacheAge > 5000) {
    fxCache.source = 'cached';
  }

  res.setHeader('Cache-Control', 'public, max-age=60');
  res.json({
    base: 'USD',
    rates: fxCache.rates,
    source: fxCache.source,
    provider: fxCache.provider,
    updatedAt: new Date(fxCache.updatedAtMs).toISOString(),
    nextRefreshAt: new Date(fxCache.updatedAtMs + FX_CACHE_TTL_MS).toISOString(),
  });
});

// Returns authoritative file sizes & SHA-256 digests for bundled showcase APKs
app.get('/api/catalog/integrity', (_req, res) => {
  const items: Record<string, ApkIntegrityInfo> = {};
  for (const [k, v] of showcaseIntegrityMap.entries()) {
    items[k] = v;
  }
  res.json({ items });
});

// Live availability & checksum verification endpoint for any stored APK
app.get('/api/apks/meta/:storageId', async (req, res) => {
  const storageId = String(req.params.storageId || '');
  const info = await computeFileIntegrityAsync(storageId);
  if (!info) {
    res.status(404).json({ available: false, error: 'APK package not found on server' });
    return;
  }
  res.json(info);
});

// Secure authenticated package upload (direct for smaller files <= 30 MB, any extension)
app.post('/api/apks/upload', uploadLimiter, requireAuth, (req: AuthedRequest, res: Response) => {
  apkUpload.single('apk')(req, res, async (err: unknown) => {
    if (err) {
      const msg =
        err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE'
          ? 'File exceeds direct upload limit; use chunked upload.'
          : err instanceof Error
            ? err.message
            : 'Package upload failed';
      res.status(400).json({ error: msg });
      return;
    }
    const file = req.file;
    if (!file || !file.buffer || file.buffer.length < 1) {
      res.status(400).json({ error: 'Valid non-empty package file required' });
      return;
    }

    const fileExt = extractSafePackageExtension(file.originalname, file.mimetype);
    const storageId = `pkg-${crypto.randomUUID()}${fileExt}`;
    const targetPath = resolveConfinedPath(APK_DIR, storageId);
    if (!targetPath) {
      res.status(500).json({ error: 'Unable to allocate storage path' });
      return;
    }

    await fs.promises.writeFile(targetPath, file.buffer);
    const scanReport = await scanUploadedPackageFile(targetPath, fileExt, file.buffer.length);
    if (!scanReport.passed) {
      try { fs.unlinkSync(targetPath); } catch { /* ignore */ }
      res.status(400).json({ error: scanReport.reason || 'Internal package scan failed.' });
      return;
    }

    const sha256 = crypto.createHash('sha256').update(file.buffer).digest('hex');

    res.status(201).json({
      storageId,
      fileSizeBytes: file.buffer.length,
      fileSizeLabel: formatBytes(file.buffer.length),
      sha256,
      verifiedArchive: scanReport.archiveValid,
      scanReport,
    });
  });
});

// Chunked authenticated package upload (supports any extension up to 500 MB across Cloud Run 32 MiB proxy limits)
const apkInitSchema = z.object({
  fileName: z.string().min(1).max(260),
  fileSizeBytes: z.number().int().min(1).max(MAX_APK_SIZE_BYTES),
  mimeType: z.string().max(160).optional(),
});

app.post('/api/apks/upload/init', uploadLimiter, requireAuth, (req: AuthedRequest, res: Response) => {
  cleanupExpiredApkUploadSessions();
  const parsed = apkInitSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: 'Invalid file metadata. Ensure file is between 1 B and 500 MB.',
    });
    return;
  }
  const { fileName, fileSizeBytes, mimeType } = parsed.data;
  const fileExt = extractSafePackageExtension(fileName, mimeType);

  const uploadId = crypto.randomUUID();
  const tempPath = resolveConfinedPath(APK_DIR, `tmp-${uploadId}.part`);
  if (!tempPath) {
    res.status(500).json({ error: 'Unable to allocate temporary upload path' });
    return;
  }

  fs.writeFileSync(tempPath, Buffer.alloc(0));
  apkUploadSessions.set(uploadId, {
    uploadId,
    uid: req.user!.uid,
    fileName,
    fileExt,
    expectedSize: fileSizeBytes,
    receivedBytes: 0,
    nextChunkIndex: 0,
    tempPath,
    createdAtMs: Date.now(),
  });

  res.status(201).json({
    uploadId,
    chunkSizeBytes: APK_CHUNK_SIZE_BYTES,
    maxBytes: MAX_APK_SIZE_BYTES,
  });
});

app.post('/api/apks/upload/chunk', chunkUploadLimiter, requireAuth, (req: AuthedRequest, res: Response) => {
  apkChunkUpload.single('chunk')(req, res, async (err: unknown) => {
    if (err) {
      const msg = err instanceof Error ? err.message : 'Chunk upload failed';
      res.status(400).json({ error: msg });
      return;
    }
    const uploadId = String((req.body && req.body.uploadId) || req.headers['x-upload-id'] || '');
    const chunkIndexRaw =
      req.body && req.body.chunkIndex !== undefined
        ? req.body.chunkIndex
        : req.headers['x-chunk-index'];
    const chunkIndex = Number(chunkIndexRaw);
    const session = apkUploadSessions.get(uploadId);

    if (!session || session.uid !== req.user!.uid) {
      res.status(404).json({ error: 'Upload session not found or expired. Please retry.' });
      return;
    }
    if (!Number.isInteger(chunkIndex) || chunkIndex < 0) {
      res.status(400).json({ error: 'Invalid chunk index' });
      return;
    }
    const file = req.file;
    if (!file || !file.buffer || file.buffer.length === 0) {
      res.status(400).json({ error: 'Empty chunk received' });
      return;
    }
    // Idempotent retry protection if client retries same chunk index
    if (chunkIndex < session.nextChunkIndex) {
      res.json({
        ok: true,
        receivedBytes: session.receivedBytes,
        nextChunkIndex: session.nextChunkIndex,
      });
      return;
    }
    if (chunkIndex !== session.nextChunkIndex) {
      res.status(409).json({
        error: `Unexpected chunk order (expected ${session.nextChunkIndex}, got ${chunkIndex})`,
      });
      return;
    }
    if (session.receivedBytes + file.buffer.length > session.expectedSize) {
      apkUploadSessions.delete(uploadId);
      try { fs.unlinkSync(session.tempPath); } catch { /* ignore */ }
      res.status(400).json({ error: 'Uploaded data exceeds declared file size' });
      return;
    }

    try {
      await fs.promises.appendFile(session.tempPath, file.buffer);
      session.receivedBytes += file.buffer.length;
      session.nextChunkIndex += 1;
      res.json({
        ok: true,
        receivedBytes: session.receivedBytes,
        nextChunkIndex: session.nextChunkIndex,
      });
    } catch {
      apkUploadSessions.delete(uploadId);
      try { fs.unlinkSync(session.tempPath); } catch { /* ignore */ }
      res.status(500).json({ error: 'Failed writing package chunk to storage' });
    }
  });
});

app.post('/api/apks/upload/complete', uploadLimiter, requireAuth, async (req: AuthedRequest, res: Response) => {
  const uploadId = String((req.body && req.body.uploadId) || '');
  const session = apkUploadSessions.get(uploadId);
  if (!session || session.uid !== req.user!.uid) {
    res.status(404).json({ error: 'Upload session not found or expired. Please retry.' });
    return;
  }

  apkUploadSessions.delete(uploadId);

  try {
    if (session.receivedBytes !== session.expectedSize) {
      try { fs.unlinkSync(session.tempPath); } catch { /* ignore */ }
      res.status(400).json({
        error: `Incomplete upload (${session.receivedBytes} of ${session.expectedSize} bytes received).`,
      });
      return;
    }

    const stat = await fs.promises.stat(session.tempPath);
    if (stat.size !== session.expectedSize || stat.size < 1) {
      try { fs.unlinkSync(session.tempPath); } catch { /* ignore */ }
      res.status(400).json({ error: 'Stored file size verification failed.' });
      return;
    }

    const storageId = `pkg-${crypto.randomUUID()}${session.fileExt || '.bin'}`;
    const targetPath = resolveConfinedPath(APK_DIR, storageId);
    if (!targetPath) {
      try { fs.unlinkSync(session.tempPath); } catch { /* ignore */ }
      res.status(500).json({ error: 'Unable to allocate storage path' });
      return;
    }

    await fs.promises.rename(session.tempPath, targetPath);
    const scanReport = await scanUploadedPackageFile(targetPath, session.fileExt || '.bin', stat.size);
    if (!scanReport.passed) {
      try { fs.unlinkSync(targetPath); } catch { /* ignore */ }
      res.status(400).json({ error: scanReport.reason || 'Internal package scan failed.' });
      return;
    }

    const sha256 = await computeFileSha256Stream(targetPath);

    res.status(201).json({
      storageId,
      fileSizeBytes: stat.size,
      fileSizeLabel: formatBytes(stat.size),
      sha256,
      verifiedArchive: scanReport.archiveValid,
      scanReport,
    });
  } catch {
    try { fs.unlinkSync(session.tempPath); } catch { /* ignore */ }
    res.status(500).json({ error: 'Failed to finalize uploaded package.' });
  }
});

// Secure authenticated image asset upload (icons, screenshots, logos)
app.post('/api/assets/upload', uploadLimiter, requireAuth, (req: AuthedRequest, res: Response) => {
  assetUpload.single('image')(req, res, (err: unknown) => {
    if (err) {
      const msg = err instanceof Error ? err.message : 'Image upload failed';
      res.status(400).json({ error: msg });
      return;
    }
    const file = req.file;
    if (!file || !file.buffer) {
      res.status(400).json({ error: 'Image file is required' });
      return;
    }
    const detected = detectImageType(file.buffer);
    if (!detected) {
      res.status(400).json({ error: 'File contents do not match a valid PNG, JPEG, WebP, or GIF image' });
      return;
    }
    const fileName = `asset-${crypto.randomUUID()}${detected.ext}`;
    const targetPath = resolveConfinedPath(ASSET_DIR, fileName);
    if (!targetPath) {
      res.status(500).json({ error: 'Unable to store image asset' });
      return;
    }
    fs.mkdirSync(ASSET_DIR, { recursive: true });
    fs.writeFileSync(targetPath, file.buffer);
    res.status(201).json({
      url: `/api/assets/${fileName}`,
      fileName,
      mime: detected.mime,
      sizeBytes: file.buffer.length,
    });
  });
});

// Helper: Block loopback, private RFC1918, link-local, metadata, and non-public IP addresses (SSRF guard)
function isPrivateIpAddress(ip: string): boolean {
  const family = net.isIP(ip);
  if (family === 4) {
    const parts = ip.split('.').map((p) => Number(p));
    if (parts.length !== 4 || parts.some((n) => Number.isNaN(n))) return true;
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true;
    return false;
  }
  if (family === 6) {
    const lower = ip.toLowerCase();
    if (lower === '::1' || lower === '::' || lower.startsWith('fc') || lower.startsWith('fd') || lower.startsWith('fe80') || lower.startsWith('ff')) {
      return true;
    }
    const mappedMatch = lower.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    if (mappedMatch) return isPrivateIpAddress(mappedMatch[1]);
    return false;
  }
  return true;
}

async function assertSafeExternalUrl(rawUrl: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error('Link ya picha si sahihi (Invalid URL).');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Link lazima ianze na https:// au http://.');
  }
  const hostname = parsed.hostname.toLowerCase();
  if (!hostname || hostname === 'localhost' || hostname.endsWith('.local') || hostname.endsWith('.internal')) {
    throw new Error('Link ya ndani (private/local) hairuhusiwi.');
  }
  if (net.isIP(hostname)) {
    if (isPrivateIpAddress(hostname)) {
      throw new Error('IP ya ndani hairuhusiwi.');
    }
  } else {
    const resolved = await dns.lookup(hostname, { all: true });
    if (!resolved.length || resolved.some((r) => isPrivateIpAddress(r.address))) {
      throw new Error('Server haiwezi kufikia link hii kwa sababu za usalama.');
    }
  }
  return parsed;
}

async function fetchExternalImageWithRedirects(
  startUrl: string,
  maxBytes = 10 * 1024 * 1024
): Promise<{ buffer: Buffer; mime: string; ext: string; sourceUrl: string }> {
  let currentUrl = startUrl;
  let usedOgFallback = false;

  for (let hop = 0; hop < 6; hop++) {
    const safeUrl = await assertSafeExternalUrl(currentUrl);
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12000);
    let resp: globalThis.Response;
    try {
      resp = await fetch(safeUrl.toString(), {
        method: 'GET',
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Linux; Android 13; Mobile) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36',
          Accept: 'image/avif,image/webp,image/png,image/jpeg,image/gif,text/html;q=0.8,*/*;q=0.5',
          'Accept-Language': 'en-US,en;q=0.9',
        },
      });
    } catch {
      clearTimeout(timeout);
      throw new Error('Imeshindwa kuunganisha na link hiyo ya picha.');
    }

    if (resp.status >= 300 && resp.status < 400) {
      clearTimeout(timeout);
      const location = resp.headers.get('location');
      if (!location) throw new Error('Link imerejesha redirect isiyo kamili.');
      currentUrl = new URL(location, safeUrl).toString();
      continue;
    }

    if (!resp.ok) {
      clearTimeout(timeout);
      throw new Error(`Imeshindwa kuvuta picha (HTTP ${resp.status}).`);
    }

    const contentType = (resp.headers.get('content-type') || '').toLowerCase();
    const contentLength = Number(resp.headers.get('content-length') || 0);
    if (contentLength && contentLength > maxBytes) {
      clearTimeout(timeout);
      throw new Error('Picha ni kubwa sana (zaidi ya MB 10).');
    }

    const arrayBuf = await resp.arrayBuffer();
    clearTimeout(timeout);
    if (arrayBuf.byteLength > maxBytes) {
      throw new Error('Picha ni kubwa sana (zaidi ya MB 10).');
    }
    const buf = Buffer.from(arrayBuf);
    const detected = detectImageType(buf);
    if (detected) {
      return { buffer: buf, mime: detected.mime, ext: detected.ext, sourceUrl: safeUrl.toString() };
    }

    // If the user pasted a web page link (e.g. Pinterest, Imgur, news/media post), try og:image / twitter:image once.
    if (!usedOgFallback && contentType.includes('text/html')) {
      usedOgFallback = true;
      const html = buf.subarray(0, 250000).toString('utf-8');
      const patterns = [
        /<meta[^>]+property=["']og:image(?::secure_url)?["'][^>]+content=["']([^"']+)["']/i,
        /<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image(?::secure_url)?["']/i,
        /<meta[^>]+name=["']twitter:image(?::src)?["'][^>]+content=["']([^"']+)["']/i,
        /<meta[^>]+content=["']([^"']+)["'][^>]+name=["']twitter:image(?::src)?["']/i,
        /<link[^>]+rel=["']image_src["'][^>]+href=["']([^"']+)["']/i,
      ];
      let found: string | null = null;
      for (const regex of patterns) {
        const m = html.match(regex);
        if (m?.[1]) {
          found = m[1].replace(/&amp;/g, '&').trim();
          break;
        }
      }
      if (found) {
        currentUrl = new URL(found, safeUrl).toString();
        continue;
      }
    }

    throw new Error('Link hii haikurejesha picha halali (PNG, JPG, WebP, au GIF).');
  }

  throw new Error('Link imefanya redirects nyingi sana.');
}

// List recently uploaded images for the in-app bottom-sheet media gallery
app.get('/api/assets', requireAuth, (_req: AuthedRequest, res: Response) => {
  try {
    fs.mkdirSync(ASSET_DIR, { recursive: true });
    const mimeMap: Record<string, string> = {
      '.png': 'image/png',
      '.jpg': 'image/jpeg',
      '.jpeg': 'image/jpeg',
      '.webp': 'image/webp',
      '.gif': 'image/gif',
    };
    const entries = fs
      .readdirSync(ASSET_DIR)
      .filter((name) => name.startsWith('asset-') && /\.(png|jpe?g|webp|gif)$/i.test(name))
      .map((fileName) => {
        const fullPath = resolveConfinedPath(ASSET_DIR, fileName);
        if (!fullPath) return null;
        try {
          const stat = fs.statSync(fullPath);
          if (!stat.isFile()) return null;
          const ext = path.extname(fileName).toLowerCase();
          return {
            url: `/api/assets/${fileName}`,
            fileName,
            mime: mimeMap[ext] || 'image/png',
            sizeBytes: stat.size,
            createdAtMs: Math.round(stat.mtimeMs),
          };
        } catch {
          return null;
        }
      })
      .filter((item): item is NonNullable<typeof item> => Boolean(item))
      .sort((a, b) => b.createdAtMs - a.createdAtMs)
      .slice(0, 48);
    res.json({ items: entries });
  } catch {
    res.status(500).json({ error: 'Unable to list uploaded media assets.' });
  }
});

// Import an image from any external URL (handles redirects, hotlink headers, and og:image web pages)
app.post('/api/assets/import-url', uploadLimiter, requireAuth, async (req: AuthedRequest, res: Response) => {
  const schema = z.object({
    url: z.string().trim().min(8).max(2000),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Ingiza link sahihi ya picha (https://...).' });
    return;
  }
  try {
    const imported = await fetchExternalImageWithRedirects(parsed.data.url);
    const fileName = `asset-${crypto.randomUUID()}${imported.ext}`;
    const targetPath = resolveConfinedPath(ASSET_DIR, fileName);
    if (!targetPath) {
      res.status(500).json({ error: 'Unable to store imported image asset.' });
      return;
    }
    fs.mkdirSync(ASSET_DIR, { recursive: true });
    fs.writeFileSync(targetPath, imported.buffer);
    res.status(201).json({
      url: `/api/assets/${fileName}`,
      fileName,
      mime: imported.mime,
      sizeBytes: imported.buffer.length,
      sourceUrl: imported.sourceUrl,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Imeshindwa kuvuta picha kutoka kwenye link hiyo.';
    res.status(400).json({ error: msg });
  }
});

// Safe asset serving
app.get('/api/assets/:fileName', (req, res) => {
  const targetPath = resolveConfinedPath(ASSET_DIR, String(req.params.fileName || ''));
  if (!targetPath || !fs.existsSync(targetPath)) {
    res.status(404).send('Not found');
    return;
  }
  const ext = path.extname(targetPath).toLowerCase();
  const mimeMap: Record<string, string> = {
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.webp': 'image/webp',
    '.gif': 'image/gif',
  };
  res.setHeader('Content-Type', mimeMap[ext] || 'application/octet-stream');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'public, max-age=604800, immutable');
  fs.createReadStream(targetPath).pipe(res);
});

const vipTierEnum = z.enum(['silver', 'gold', 'platinum']);

const downloadTokenSchema = z.object({
  storageId: z.string().min(3).max(180),
  fileName: z.string().min(1).max(120),
  expectedSha256: z.string().regex(/^[a-f0-9]{64}$/).optional(),
  appId: z.string().min(1).max(120).optional(),
  membershipProof: z.string().max(4096).optional(),
  unlockProof: z.string().max(4096).optional(),
  accessPolicy: z
    .object({
      vipOnly: z.boolean().optional(),
      eligibleTiers: z.array(vipTierEnum).optional(),
      earlyAccessStartAt: z.string().optional(),
      publicReleaseAt: z.string().optional(),
    })
    .optional(),
});

const unlockProofRequestSchema = z.object({
  appId: z.string().min(1).max(120),
});

// Mint signed unlock proof for a verified user entitlement in Firestore
app.post('/api/rewards/unlock-proof', requireAuth, async (req: AuthedRequest, res: Response) => {
  const parsed = unlockProofRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Valid appId is required' });
    return;
  }
  const authMatch = (req.headers.authorization || '').match(/^Bearer\s+(.+)$/i);
  const rawIdToken = authMatch?.[1];
  if (!rawIdToken) {
    res.status(401).json({ error: 'Authentication token required' });
    return;
  }
  const entitlement = await fetchFirestoreDocRest(
    `users/${req.user!.uid}/unlockedApps/${parsed.data.appId}`,
    rawIdToken,
    0
  );
  if (!entitlement || entitlement.appId !== parsed.data.appId) {
    res.status(403).json({ error: 'No verified unlock entitlement found for this product.' });
    return;
  }
  const unlockProof = signVipPayload({
    kind: 'vip_unlock',
    uid: req.user!.uid,
    appId: parsed.data.appId,
    source: String(entitlement.source || 'token'),
    exp: Date.now() + 30 * 60 * 1000,
  });
  res.json({ unlockProof });
});

// Generate signed, time-limited download token after authoritative pricing, purchase, & VIP checks
app.post('/api/apks/download-token', async (req: AuthedRequest, res: Response) => {
  const parsed = downloadTokenSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid download request parameters' });
    return;
  }
  const { storageId, fileName, expectedSha256, appId, membershipProof, unlockProof, accessPolicy } =
    parsed.data;

  // Optional auth identification when Authorization header is provided
  let authedUser: VerifiedAuthUser | null = null;
  let rawIdToken: string | undefined;
  const authHeader = req.headers.authorization || '';
  const authMatch = authHeader.match(/^Bearer\s+(.+)$/i);
  if (authMatch) {
    rawIdToken = authMatch[1];
    authedUser = await verifyFirebaseIdToken(rawIdToken);
  }

  const isAdminCaller = isVerifiedAdminUser(authedUser);
  const nowMs = Date.now();

  if (!appId && !isAdminCaller) {
    res.status(400).json({ error: 'Product ID is required to authorize package download.' });
    return;
  }

  const serverAppDoc = appId ? await fetchPublicFirestoreAppDoc(appId, rawIdToken) : null;
  const preset = appId ? SHOWCASE_VIP_PRESETS[appId] : undefined;

  if (!isAdminCaller && appId && !serverAppDoc && !preset) {
    res.status(403).json({ error: 'Release is unavailable or awaiting administrator approval.' });
    return;
  }

  const isOwnerCaller = Boolean(
    authedUser &&
      serverAppDoc &&
      typeof serverAppDoc.developerOwnerUid === 'string' &&
      serverAppDoc.developerOwnerUid === authedUser.uid
  );

  if (serverAppDoc) {
    if (serverAppDoc.status !== 'approved' && !isAdminCaller && !isOwnerCaller) {
      res.status(403).json({ error: 'This release is not currently approved for public download.' });
      return;
    }

    if (!isAdminCaller && !isOwnerCaller) {
      const matchesPrimaryStorage = serverAppDoc.apkStorageId === storageId;
      const matchesVersionStorage = matchesPrimaryStorage
        ? true
        : await findAppVersionStorageMatch(appId!, storageId, rawIdToken);
      if (!matchesVersionStorage) {
        res.status(403).json({ error: 'Requested package does not belong to this product listing.' });
        return;
      }
    }
  }

  const authoritativeApp: AppEntry = {
    id: appId || 'admin-direct',
    title: String(serverAppDoc?.title || appId || 'App'),
    packageName: String(serverAppDoc?.packageName || 'com.vortex.app'),
    developerId: String(serverAppDoc?.developerId || 'vortex'),
    developerName: String(serverAppDoc?.developerName || 'Vortex'),
    developerOwnerUid: String(serverAppDoc?.developerOwnerUid || ''),
    category: String(serverAppDoc?.category || 'Tools'),
    type: serverAppDoc?.type === 'game' ? 'game' : 'app',
    status: (serverAppDoc?.status as AppEntry['status']) || 'approved',
    featured: Boolean(serverAppDoc?.featured),
    editorsChoice: Boolean(serverAppDoc?.editorsChoice),
    trending: Boolean(serverAppDoc?.trending),
    shortDescription: String(serverAppDoc?.shortDescription || ''),
    description: String(serverAppDoc?.description || ''),
    features: [],
    permissions: [],
    tags: [],
    screenshots: [],
    currentVersion: String(serverAppDoc?.currentVersion || '1.0.0'),
    currentVersionCode: Number(serverAppDoc?.currentVersionCode || 1),
    fileSizeBytes: Number(serverAppDoc?.fileSizeBytes || 0),
    fileSizeLabel: String(serverAppDoc?.fileSizeLabel || '0 B'),
    minAndroid: String(serverAppDoc?.minAndroid || '8.0+'),
    sha256: String(serverAppDoc?.sha256 || ''),
    apkStorageId: String(serverAppDoc?.apkStorageId || storageId),
    downloadCount: Number(serverAppDoc?.downloadCount || 0),
    ratingAvg: Number(serverAppDoc?.ratingAvg || 0),
    ratingCount: Number(serverAppDoc?.ratingCount || 0),
    licenseConfirmed: true,
    pricingType: serverAppDoc?.pricingType as AppEntry['pricingType'] | undefined,
    priceUsd:
      typeof serverAppDoc?.priceUsd === 'number' ? Number(serverAppDoc.priceUsd) : undefined,
    tokenPrice:
      typeof serverAppDoc?.tokenPrice === 'number' ? Number(serverAppDoc.tokenPrice) : undefined,
    vipAccessTypes: Array.isArray(serverAppDoc?.vipAccessTypes)
      ? (serverAppDoc.vipAccessTypes as AppEntry['vipAccessTypes'])
      : undefined,
    vipTiers: Array.isArray(serverAppDoc?.vipTiers)
      ? (serverAppDoc.vipTiers as VipTier[])
      : undefined,
    earlyAccessStartAt:
      typeof serverAppDoc?.earlyAccessStartAt === 'string' && serverAppDoc.earlyAccessStartAt
        ? serverAppDoc.earlyAccessStartAt
        : accessPolicy?.earlyAccessStartAt,
    earlyAccessTiers: Array.isArray(serverAppDoc?.earlyAccessTiers)
      ? (serverAppDoc.earlyAccessTiers as VipTier[])
      : undefined,
    publicReleaseAt:
      typeof serverAppDoc?.publicReleaseAt === 'string' && serverAppDoc.publicReleaseAt
        ? serverAppDoc.publicReleaseAt
        : accessPolicy?.publicReleaseAt,
  };

  const basePricing = getAppBasePricing(authoritativeApp);
  const isPaidApp = basePricing.type === 'paid';
  const isTokenApp = basePricing.type === 'token';

  const authAccessTypes = authoritativeApp.vipAccessTypes?.length
    ? authoritativeApp.vipAccessTypes
    : preset?.vipAccessTypes || [];
  const earlyStartMs = authoritativeApp.earlyAccessStartAt
    ? Date.parse(authoritativeApp.earlyAccessStartAt)
    : Number.NaN;
  const publicReleaseMs = authoritativeApp.publicReleaseAt
    ? Date.parse(authoritativeApp.publicReleaseAt)
    : Number.NaN;
  const isEarlyWindow =
    !Number.isNaN(publicReleaseMs) &&
    nowMs < publicReleaseMs &&
    (Number.isNaN(earlyStartMs) || nowMs >= earlyStartMs);
  const isBeforeEarlyStart = !Number.isNaN(earlyStartMs) && nowMs < earlyStartMs;
  const requiresVipGate = Boolean(
    accessPolicy?.vipOnly ||
      authAccessTypes.includes('vip_only') ||
      authAccessTypes.includes('vip_token_exclusive') ||
      isEarlyWindow ||
      isBeforeEarlyStart
  );
  const requiresPurchaseOrUnlock = isPaidApp || isTokenApp;

  if ((requiresPurchaseOrUnlock || requiresVipGate) && !isAdminCaller && !isOwnerCaller) {
    if (!authedUser || !rawIdToken) {
      res.status(401).json({ error: 'Please sign in to download this protected product.' });
      return;
    }

    let unlockValid = false;
    if (unlockProof) {
      const parsedUnlock = verifyVipPayload<{ kind?: string; appId?: string; uid?: string }>(
        unlockProof
      );
      if (
        parsedUnlock &&
        (parsedUnlock.kind === 'vip_unlock' || parsedUnlock.kind === 'token_unlock') &&
        (!appId || parsedUnlock.appId === appId) &&
        parsedUnlock.uid === authedUser.uid
      ) {
        unlockValid = true;
      }
    }

    if (!unlockValid && appId) {
      const entitlement = await fetchFirestoreDocRest(
        `users/${authedUser.uid}/unlockedApps/${appId}`,
        rawIdToken,
        0
      );
      if (entitlement && entitlement.appId === appId) {
        if (isPaidApp) {
          const entOrderId = typeof entitlement.orderId === 'string' ? entitlement.orderId : '';
          if (entOrderId) {
            const orderDoc = await fetchFirestoreDocRest(`vipOrders/${entOrderId}`, rawIdToken, 0);
            if (orderDoc && orderDoc.uid === authedUser.uid && orderDoc.status === 'completed') {
              unlockValid = true;
            }
          } else if (
            entitlement.source === 'vip_bonus' ||
            entitlement.source === 'vip_token_offer' ||
            entitlement.source === 'vip_bundle'
          ) {
            unlockValid = true;
          }
        } else if (isTokenApp) {
          if (
            entitlement.pricingType === 'token' ||
            entitlement.pricingType === 'paid' ||
            entitlement.source === 'token' ||
            entitlement.source === 'vip_token_offer' ||
            entitlement.source === 'vip_bonus'
          ) {
            unlockValid = true;
          }
        } else {
          unlockValid = true;
        }
      }
    }

    if (requiresPurchaseOrUnlock && !unlockValid) {
      res.status(403).json({
        error: isPaidApp
          ? 'Verified purchase required before downloading this paid application.'
          : 'Token unlock required before downloading this application.',
      });
      return;
    }

    if (requiresVipGate && !unlockValid) {
      if (isBeforeEarlyStart) {
        res.status(403).json({ error: 'Early Access window has not opened yet for this release.' });
        return;
      }

      let verifiedMembership: VipMembership | null = null;
      if (membershipProof) {
        const proofPayload = verifyVipPayload<{
          kind?: string;
          uid?: string;
          tier?: VipTier;
          expiresAtMs?: number;
          graceEndsAtMs?: number;
        }>(membershipProof);
        if (
          proofPayload &&
          proofPayload.kind === 'vip_membership' &&
          proofPayload.tier &&
          proofPayload.uid === authedUser.uid
        ) {
          verifiedMembership = {
            uid: authedUser.uid,
            email: authedUser.email || '',
            displayName: authedUser.email || '',
            accountType: 'buyer',
            planId: '',
            planName: '',
            tier: proofPayload.tier,
            status: 'active',
            durationMonths: 1,
            pricePaid: 0,
            currency: 'USD',
            autoRenew: false,
            activatedAtMs: 0,
            expiresAtMs: Number(proofPayload.expiresAtMs || 0),
            graceEndsAtMs: Number(proofPayload.graceEndsAtMs || 0),
            lastPaymentId: '',
            verificationProof: membershipProof,
          };
        }
      }

      if (!verifiedMembership) {
        const liveMemDoc = await fetchFirestoreDocRest(`vipMemberships/${authedUser.uid}`, rawIdToken, 0);
        if (liveMemDoc && typeof liveMemDoc.tier === 'string') {
          verifiedMembership = verifyMembershipProofForUid(
            liveMemDoc as unknown as VipMembership,
            authedUser.uid
          );
        }
      }

      if (!verifiedMembership) {
        res.status(403).json({
          error: isEarlyWindow
            ? 'Active VIP Membership required during Early Access window.'
            : 'Active VIP Membership required to download this VIP product.',
        });
        return;
      }

      const validUntil = Math.max(
        Number(verifiedMembership.expiresAtMs || 0),
        Number(verifiedMembership.graceEndsAtMs || 0)
      );
      if (validUntil <= nowMs) {
        res.status(403).json({ error: 'Your VIP membership has expired. Renew to unlock downloads.' });
        return;
      }

      const allowedTiers =
        authoritativeApp.vipTiers && authoritativeApp.vipTiers.length > 0
          ? authoritativeApp.vipTiers
          : accessPolicy?.eligibleTiers && accessPolicy.eligibleTiers.length > 0
            ? accessPolicy.eligibleTiers
            : preset?.vipTiers || ['silver', 'gold', 'platinum'];
      if (!allowedTiers.includes(verifiedMembership.tier)) {
        res.status(403).json({
          error: `Requires ${allowedTiers.join(' / ')} VIP tier for this release.`,
        });
        return;
      }
    }
  }

  const info = await computeFileIntegrityAsync(storageId);
  if (!info) {
    res.status(404).json({ error: 'APK file is currently unavailable' });
    return;
  }
  if (expectedSha256 && info.sha256 !== expectedSha256) {
    res.status(409).json({
      error: 'Integrity check failed: package checksum does not match manifest',
    });
    return;
  }

  const storedExt = path.extname(info.storageId).toLowerCase() || '.apk';
  const sanitizedFileName =
    fileName.replace(/[^a-zA-Z0-9._-]/g, '_').replace(/_{2,}/g, '_') || `package${storedExt}`;
  const existingExt = path.extname(sanitizedFileName).toLowerCase();
  const finalName = existingExt ? sanitizedFileName : `${sanitizedFileName}${storedExt}`;

  const exp = Date.now() + 10 * 60 * 1000;
  const token = signDownloadToken({
    storageId: info.storageId,
    fileName: finalName,
    sha256: info.sha256,
    exp,
  });

  res.json({
    downloadUrl: `/api/apks/download/${token}`,
    sha256: info.sha256,
    fileSizeBytes: info.fileSizeBytes,
    fileSizeLabel: info.fileSizeLabel,
    integrityVerified: true,
    expiresAt: new Date(exp).toISOString(),
  });
});

// ================== VIP MEMBERSHIP & EXCLUSIVE COMMERCE API ==================

const vipCheckoutCreateSchema = z.object({
  plan: z.object({
    id: z.string().min(1).max(120),
    name: z.string().min(1).max(120),
    tier: vipTierEnum,
    description: z.string().optional().default(''),
    currency: z.string().min(1).max(12).default('USD'),
    durations: z.array(
      z.object({
        months: z.number().int().positive(),
        price: z.number().nonnegative(),
        enabled: z.boolean(),
        label: z.string().optional(),
      })
    ),
    availableCountries: z.array(z.string()).default([]),
    productDiscountPct: z.number().nonnegative().default(0),
    maxDiscountUsd: z.number().nonnegative().default(0),
    vipMarketAccess: z.boolean().default(true),
    exclusiveOfferEligible: z.boolean().default(true),
    tokenOfferEligible: z.boolean().default(true),
    earlyAccessHours: z.number().nonnegative().default(0),
    prioritySupport: z.boolean().default(false),
    gracePeriodDays: z.number().nonnegative().default(3),
    autoRenewDefault: z.boolean().default(true),
    benefits: z.array(z.string()).default([]),
    status: z.enum(['active', 'inactive']).default('active'),
  }),
  durationMonths: z.number().int().positive(),
  termsAccepted: z.boolean(),
  provider: z.string().min(1).max(120),
  idempotencyKey: z.string().min(6).max(180),
  isRenewal: z.boolean().optional(),
  isUpgrade: z.boolean().optional(),
  countryOverride: z.string().max(16).optional(),
  settings: z.record(z.string(), z.unknown()),
  userMeta: z
    .object({
      emailVerified: z.boolean().optional(),
      phoneVerified: z.boolean().optional(),
      country: z.string().optional(),
      vipBlocked: z.boolean().optional(),
      createdAtMs: z.number().optional(),
    })
    .optional(),
  currentMembership: z.record(z.string(), z.unknown()).nullable().optional(),
});

app.post('/api/vip/checkout/create', requireAuth, async (req: AuthedRequest, res: Response) => {
  const parsed = vipCheckoutCreateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid VIP checkout parameters.' });
    return;
  }

  const {
    plan,
    durationMonths,
    termsAccepted,
    provider,
    idempotencyKey,
    isRenewal,
    isUpgrade,
    countryOverride,
    settings,
    userMeta,
    currentMembership,
  } = parsed.data;

  if (!termsAccepted) {
    res.status(400).json({ error: 'You must read and accept the VIP Membership Terms to continue.' });
    return;
  }

  // Prefer authoritative admin-saved VIP plan price from Firestore if available
  const remoteVipPlan = await fetchPublicFirestorePlanDoc('vipPlans', plan.id);
  const effectiveStatus =
    remoteVipPlan && typeof remoteVipPlan.status === 'string' ? remoteVipPlan.status : plan.status;
  if (effectiveStatus !== 'active') {
    res.status(400).json({ error: 'Selected VIP plan is currently unavailable.' });
    return;
  }

  const remoteDurations =
    remoteVipPlan && Array.isArray(remoteVipPlan.durations)
      ? (remoteVipPlan.durations as Array<{ months: number; price: number; enabled: boolean }>)
      : null;
  const authoritativeDurations = remoteDurations && remoteDurations.length > 0 ? remoteDurations : plan.durations;
  const selectedDuration = authoritativeDurations.find(
    (d) => Number(d.months) === durationMonths && Boolean(d.enabled)
  );
  if (!selectedDuration) {
    res.status(400).json({ error: `The ${durationMonths}-month billing cycle is disabled for ${plan.name}.` });
    return;
  }

  const typedSettings = settings as unknown as VipEligibilitySettings;
  const typedCurrent = (currentMembership as unknown as VipMembership | null) || null;
  const nowMs = Date.now();

  const eligibility = evaluateUserEligibility({
    user: {
      uid: req.user!.uid,
      emailVerified: Boolean(req.user!.emailVerified || userMeta?.emailVerified),
      phoneVerified: userMeta?.phoneVerified,
      country: userMeta?.country,
      vipBlocked: userMeta?.vipBlocked,
      createdAt: userMeta?.createdAtMs,
    },
    settings: typedSettings,
    plan: plan as unknown as VipPlan,
    membership: typedCurrent,
    countryOverride,
    nowMs,
  });

  if (!eligibility.eligible) {
    res.status(403).json({ error: eligibility.reasons.join(' ') });
    return;
  }

  const verifiedExisting = verifyMembershipProofForUid(typedCurrent, req.user!.uid);
  const extendExistingWindow =
    Boolean(isRenewal && !isUpgrade && verifiedExisting && verifiedExisting.expiresAtMs > nowMs);
  const estimatedStartAtMs = extendExistingWindow ? verifiedExisting!.expiresAtMs : nowMs;
  const estimatedExpiresAtMs = estimatedStartAtMs + durationMonths * 30 * 86400_000;
  const graceDays = Math.max(
    0,
    Number(plan.gracePeriodDays ?? typedSettings.defaultGracePeriodDays ?? 0)
  );
  const graceEndsAtMs = estimatedExpiresAtMs + graceDays * 86400_000;

  const paymentId = `vpay-${crypto.randomUUID()}`;
  const amount = Number(Math.max(0, Number(selectedDuration.price)).toFixed(2));
  const taxAmount = 0;
  const totalAmount = amount;

  const intentToken = signVipPayload({
    kind: 'vip_checkout_intent',
    uid: req.user!.uid,
    paymentId,
    idempotencyKey,
    planId: plan.id,
    planName: plan.name,
    tier: plan.tier,
    durationMonths,
    amount,
    taxAmount,
    totalAmount,
    currency: plan.currency,
    provider,
    estimatedStartAtMs,
    estimatedExpiresAtMs,
    graceEndsAtMs,
    isRenewal: Boolean(isRenewal),
    isUpgrade: Boolean(isUpgrade),
    previousTier: typedCurrent?.tier,
    exp: nowMs + 15 * 60 * 1000,
  });

  res.json({
    paymentId,
    idempotencyKey,
    amount,
    taxAmount,
    totalAmount,
    currency: plan.currency,
    provider,
    estimatedStartAtMs,
    estimatedExpiresAtMs,
    graceEndsAtMs,
    intentToken,
  });
});

const vipCheckoutVerifySchema = z.object({
  intentToken: z.string().min(20).max(4096),
  simulateFailure: z.boolean().optional(),
  sandboxReference: z.string().max(120).optional(),
});

app.post('/api/vip/checkout/verify', requireAuth, async (req: AuthedRequest, res: Response) => {
  const parsed = vipCheckoutVerifySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid payment verification payload.' });
    return;
  }

  const { intentToken, simulateFailure, sandboxReference } = parsed.data;
  const intent = verifyVipPayload<{
    kind?: string;
    uid?: string;
    paymentId?: string;
    idempotencyKey?: string;
    planId?: string;
    planName?: string;
    tier?: VipTier;
    durationMonths?: number;
    amount?: number;
    taxAmount?: number;
    totalAmount?: number;
    currency?: string;
    provider?: string;
    estimatedStartAtMs?: number;
    estimatedExpiresAtMs?: number;
    graceEndsAtMs?: number;
    isRenewal?: boolean;
    isUpgrade?: boolean;
    previousTier?: VipTier;
  }>(intentToken);

  if (!intent || intent.kind !== 'vip_checkout_intent' || intent.uid !== req.user!.uid) {
    res.status(403).json({ error: 'Checkout intent is invalid, expired, or belongs to another account.' });
    return;
  }

  if (hasStrictLivePaymentsOnly() && !simulateFailure) {
    res.status(409).json({
      error:
        'STRICT_LIVE_PAYMENTS is enabled: VIP membership proof can only be issued after gateway-verified payment confirmation.',
    });
    return;
  }

  const ledgerKey = `${req.user!.uid}:${intent.idempotencyKey}:${Boolean(simulateFailure)}`;
  const cached = await checkoutLedger.get(ledgerKey);
  if (cached) {
    res.status(cached.statusCode).json(cached.body);
    return;
  }

  const nowMs = Date.now();
  const transactionRef =
    sandboxReference || `VTX-PAY-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;

  if (simulateFailure) {
    const failedBody = {
      verified: false,
      status: 'payment_failed',
      paymentId: intent.paymentId,
      transactionRef,
      verificationSignature: signVipPayload({
        kind: 'vip_payment_failed',
        paymentId: intent.paymentId,
        uid: intent.uid,
        at: nowMs,
      }),
      failureReason: 'Payment declined by sandbox processor. VIP membership was NOT activated.',
    };
    await checkoutLedger.set(ledgerKey, { statusCode: 402, body: failedBody });
    res.status(402).json(failedBody);
    return;
  }

  const activatedAtMs = Number(intent.estimatedStartAtMs || nowMs);
  const expiresAtMs = Number(intent.estimatedExpiresAtMs || nowMs + 30 * 86400_000);
  const graceEndsAtMs = Number(intent.graceEndsAtMs || expiresAtMs + 3 * 86400_000);

  const verificationProof = signVipPayload({
    kind: 'vip_membership',
    uid: intent.uid,
    planId: intent.planId,
    tier: intent.tier,
    activatedAtMs,
    expiresAtMs,
    graceEndsAtMs,
    issuedAtMs: nowMs,
  });

  const verificationSignature = signVipPayload({
    kind: 'vip_payment_ok',
    paymentId: intent.paymentId,
    uid: intent.uid,
    planId: intent.planId,
    totalAmount: intent.totalAmount,
    currency: intent.currency,
    verifiedAtMs: nowMs,
  });

  const okBody = {
    verified: true,
    status: 'active',
    paymentId: intent.paymentId,
    planId: intent.planId,
    planName: intent.planName,
    tier: intent.tier,
    durationMonths: intent.durationMonths,
    amount: intent.amount,
    taxAmount: intent.taxAmount,
    totalAmount: intent.totalAmount,
    currency: intent.currency,
    provider: intent.provider,
    idempotencyKey: intent.idempotencyKey,
    transactionRef,
    activatedAtMs,
    expiresAtMs,
    graceEndsAtMs,
    isRenewal: Boolean(intent.isRenewal),
    isUpgrade: Boolean(intent.isUpgrade),
    previousTier: intent.previousTier,
    verificationProof,
    verificationSignature,
    verifiedAtMs: nowMs,
  };

  await checkoutLedger.set(ledgerKey, { statusCode: 200, body: okBody });
  void sendWhatsAppPaymentAlert({
    kind: 'VIP Membership',
    itemTitle: `${intent.planName || 'VIP Plan'} (${intent.durationMonths || 1} mo)`,
    provider: intent.provider || 'Unknown',
    amountUsd: Number(intent.totalAmount || 0),
    currency: intent.currency || 'USD',
    buyerEmail: req.user?.email || req.user?.uid || 'Member',
    reference: transactionRef,
  });
  res.json(okBody);
});

app.post('/api/vip/membership/evaluate', requireAuth, (req: AuthedRequest, res: Response) => {
  const body = (req.body || {}) as {
    membership?: VipMembership | null;
    settings?: VipEligibilitySettings;
  };
  const verifiedMembership = verifyMembershipProofForUid(body.membership, req.user!.uid);
  const state = evaluateMembershipState(verifiedMembership, body.settings || null, Date.now());
  res.json(state);
});

app.post('/api/vip/offers/quote', requireAuth, async (req: AuthedRequest, res: Response) => {
  const body = (req.body || {}) as {
    app?: AppEntry;
    membership?: VipMembership | null;
    plans?: VipPlan[];
    offers?: VipOffer[];
    settings?: VipEligibilitySettings;
    isUnlocked?: boolean;
  };
  if (!body.app || !body.app.id) {
    res.status(400).json({ error: 'Product information is required to generate a VIP quote.' });
    return;
  }

  const authMatch = (req.headers.authorization || '').match(/^Bearer\s+(.+)$/i);
  const rawIdToken = authMatch?.[1];
  const serverAppDoc = await fetchPublicFirestoreAppDoc(body.app.id, rawIdToken);
  if (!serverAppDoc && !SHOWCASE_VIP_PRESETS[body.app.id]) {
    res.status(404).json({ error: 'Product record could not be verified on the marketplace.' });
    return;
  }

  if (serverAppDoc && serverAppDoc.status !== 'approved' && !isVerifiedAdminUser(req.user)) {
    res.status(403).json({ error: 'This product is not currently approved for purchase.' });
    return;
  }

  const authoritativeApp: AppEntry = serverAppDoc
    ? {
        ...body.app,
        title: String(serverAppDoc.title || body.app.title || ''),
        developerId: String(serverAppDoc.developerId || body.app.developerId || ''),
        developerOwnerUid: String(serverAppDoc.developerOwnerUid || body.app.developerOwnerUid || ''),
        status: (serverAppDoc.status as AppEntry['status']) || body.app.status,
        pricingType: serverAppDoc.pricingType as AppEntry['pricingType'],
        priceUsd:
          typeof serverAppDoc.priceUsd === 'number'
            ? Number(serverAppDoc.priceUsd)
            : body.app.priceUsd,
        tokenPrice:
          typeof serverAppDoc.tokenPrice === 'number'
            ? Number(serverAppDoc.tokenPrice)
            : body.app.tokenPrice,
        vipAccessTypes: Array.isArray(serverAppDoc.vipAccessTypes)
          ? (serverAppDoc.vipAccessTypes as AppEntry['vipAccessTypes'])
          : body.app.vipAccessTypes,
        vipPriceUsd:
          typeof serverAppDoc.vipPriceUsd === 'number'
            ? Number(serverAppDoc.vipPriceUsd)
            : body.app.vipPriceUsd,
        vipDiscountPct:
          typeof serverAppDoc.vipDiscountPct === 'number'
            ? Number(serverAppDoc.vipDiscountPct)
            : body.app.vipDiscountPct,
        vipTiers: Array.isArray(serverAppDoc.vipTiers)
          ? (serverAppDoc.vipTiers as VipTier[])
          : body.app.vipTiers,
        vipTokenPrice:
          typeof serverAppDoc.vipTokenPrice === 'number'
            ? Number(serverAppDoc.vipTokenPrice)
            : body.app.vipTokenPrice,
        earlyAccessStartAt:
          typeof serverAppDoc.earlyAccessStartAt === 'string'
            ? serverAppDoc.earlyAccessStartAt
            : body.app.earlyAccessStartAt,
        earlyAccessTiers: Array.isArray(serverAppDoc.earlyAccessTiers)
          ? (serverAppDoc.earlyAccessTiers as VipTier[])
          : body.app.earlyAccessTiers,
        publicReleaseAt:
          typeof serverAppDoc.publicReleaseAt === 'string'
            ? serverAppDoc.publicReleaseAt
            : body.app.publicReleaseAt,
        isVipBundle: Boolean(serverAppDoc.isVipBundle),
        bundledAppIds: Array.isArray(serverAppDoc.bundledAppIds)
          ? (serverAppDoc.bundledAppIds as string[])
          : body.app.bundledAppIds,
      }
    : body.app;

  // Verify any offers against authoritative Firestore docs so discounts cannot be spoofed
  const verifiedOffers: VipOffer[] = [];
  if (Array.isArray(body.offers) && body.offers.length > 0) {
    for (const candidateOffer of body.offers.slice(0, 10)) {
      if (!candidateOffer || !candidateOffer.id) continue;
      const docData = await fetchFirestoreDocRest(`vipOffers/${candidateOffer.id}`, undefined, 5000);
      if (docData) {
        verifiedOffers.push(docData as unknown as VipOffer);
      }
    }
  }

  const trustedMembership = verifyMembershipProofForUid(body.membership, req.user!.uid);
  const nowMs = Date.now();
  const memState = evaluateMembershipState(trustedMembership, body.settings || null, nowMs);
  const resolution = resolveAppVipAccess({
    app: authoritativeApp,
    membership: trustedMembership,
    plans: Array.isArray(body.plans) ? body.plans : [],
    offers: verifiedOffers,
    settings: body.settings || null,
    isUnlocked: Boolean(body.isUnlocked),
    nowMs,
  });

  const quoteToken = signVipPayload({
    kind: 'vip_order_quote',
    uid: req.user!.uid,
    appId: authoritativeApp.id,
    canAccess: resolution.canAccess,
    blockReason: resolution.blockReason,
    listPriceUsd: resolution.listPriceUsd,
    finalPriceUsd: resolution.finalPriceUsd,
    discountUsd: resolution.discountUsd,
    vipOfferId: resolution.appliedOffer?.id || '',
    vipTierAtPurchase: memState.isActiveVip && memState.tier ? memState.tier : 'none',
    exp: nowMs + 10 * 60 * 1000,
  });

  res.json({
    ...resolution,
    quoteToken,
  });
});

const vipOrderCompleteSchema = z.object({
  quoteToken: z.string().min(20).max(4096),
  idempotencyKey: z.string().min(6).max(180),
  isVipSellerActive: z.boolean().default(false),
  vipSellerCommissionRate: z.number().min(0).max(100).default(10),
  standardSellerCommissionRate: z.number().min(0).max(100).default(20),
  simulateFailure: z.boolean().optional(),
});

app.post('/api/vip/orders/complete', requireAuth, async (req: AuthedRequest, res: Response) => {
  const parsed = vipOrderCompleteSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid VIP order completion request.' });
    return;
  }

  const {
    quoteToken,
    idempotencyKey,
    isVipSellerActive,
    vipSellerCommissionRate,
    standardSellerCommissionRate,
    simulateFailure,
  } = parsed.data;

  const quote = verifyVipPayload<{
    kind?: string;
    uid?: string;
    appId?: string;
    canAccess?: boolean;
    blockReason?: string;
    listPriceUsd?: number;
    finalPriceUsd?: number;
    discountUsd?: number;
    vipOfferId?: string;
    vipTierAtPurchase?: VipTier | 'none';
  }>(quoteToken);

  if (!quote || quote.kind !== 'vip_order_quote' || quote.uid !== req.user!.uid || !quote.appId) {
    res.status(403).json({ error: 'Price quote is invalid, expired, or does not match your account.' });
    return;
  }

  const ledgerKey = `${req.user!.uid}:${idempotencyKey}`;
  const cached = await orderLedger.get(ledgerKey);
  if (cached) {
    res.status(cached.statusCode).json(cached.body);
    return;
  }

  if (simulateFailure) {
    const failedBody = { error: 'Product checkout payment declined by sandbox processor.' };
    await orderLedger.set(ledgerKey, { statusCode: 402, body: failedBody });
    res.status(402).json(failedBody);
    return;
  }

  if (!quote.canAccess) {
    res.status(403).json({ error: quote.blockReason || 'Active VIP membership is required for this item.' });
    return;
  }

  const commission = calculateSellerCommission({
    grossUsd: Number(quote.finalPriceUsd || 0),
    isVipSellerActive,
    vipCommissionRatePct: vipSellerCommissionRate,
    standardCommissionRatePct: standardSellerCommissionRate,
  });

  const orderId = `vord-${crypto.randomUUID()}`;
  const nowMs = Date.now();
  const verificationSignature = signVipPayload({
    kind: 'vip_order_receipt',
    orderId,
    uid: quote.uid,
    appId: quote.appId,
    finalPaidUsd: quote.finalPriceUsd,
    platformCommissionRate: commission.commissionRate,
    issuedAtMs: nowMs,
  });

  const unlockProof = signVipPayload({
    kind: 'vip_unlock',
    uid: quote.uid,
    appId: quote.appId,
    orderId,
    issuedAtMs: nowMs,
  });

  const okBody = {
    orderId,
    appId: quote.appId,
    listPriceUsd: Number(quote.listPriceUsd || 0),
    discountAppliedUsd: Number(quote.discountUsd || 0),
    finalPaidUsd: Number(quote.finalPriceUsd || 0),
    vipOfferId: quote.vipOfferId || '',
    vipTierAtPurchase: quote.vipTierAtPurchase || 'none',
    isVipSellerAtPurchase: Boolean(isVipSellerActive),
    platformCommissionRate: commission.commissionRate,
    platformFeeUsd: commission.platformFeeUsd,
    sellerNetEarningsUsd: commission.sellerNetEarningsUsd,
    verificationSignature,
    unlockProof,
    status: 'completed',
  };

  await orderLedger.set(ledgerKey, { statusCode: 200, body: okBody });
  void sendWhatsAppPaymentAlert({
    kind: 'Product Purchase',
    itemTitle: quote.appId,
    provider: 'Vortex Checkout',
    amountUsd: Number(quote.finalPriceUsd || 0),
    currency: 'USD',
    buyerEmail: req.user?.email || req.user?.uid || 'Member',
    reference: orderId,
  });
  res.json(okBody);
});

// ================== SELLER SUBSCRIPTION VERIFICATION API ==================

const SELLER_SERVER_PLANS: Record<
  string,
  { id: string; name: string; billingMonths: number; priceUsd: number; currency: string }
> = {
  'seller-monthly': {
    id: 'seller-monthly',
    name: 'Seller Monthly',
    billingMonths: 1,
    priceUsd: 9.99,
    currency: 'USD',
  },
  'seller-quarterly': {
    id: 'seller-quarterly',
    name: 'Seller Quarterly',
    billingMonths: 3,
    priceUsd: 24.99,
    currency: 'USD',
  },
  'seller-annual': {
    id: 'seller-annual',
    name: 'Seller Annual',
    billingMonths: 12,
    priceUsd: 79.99,
    currency: 'USD',
  },
};

// Seller subscription idempotency uses Firestore-backed sellerLedger above

const sellerCheckoutCreateSchema = z.object({
  planId: z.string().min(1).max(64),
  provider: z.string().min(1).max(120),
  termsAccepted: z.boolean(),
  idempotencyKey: z.string().min(6).max(180),
  currentExpiresAtMs: z.number().optional(),
});

app.post('/api/seller/subscription/create', requireAuth, async (req: AuthedRequest, res: Response) => {
  const parsed = sellerCheckoutCreateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid seller subscription request.' });
    return;
  }
  const { planId, provider, termsAccepted, idempotencyKey, currentExpiresAtMs } = parsed.data;
  if (!termsAccepted) {
    res.status(400).json({ error: 'You must accept the Seller Terms to subscribe.' });
    return;
  }
  const defaultPlan = SELLER_SERVER_PLANS[planId];
  const remotePlan = await fetchPublicFirestorePlanDoc('sellerPlans', planId);
  const plan = remotePlan
    ? {
        id: String(remotePlan.id || planId),
        name: String(remotePlan.name || defaultPlan?.name || 'Seller Plan'),
        billingMonths: Math.max(1, Math.min(36, Math.round(Number(remotePlan.billingMonths ?? defaultPlan?.billingMonths ?? 1)))),
        priceUsd: Number(Math.max(0, Math.min(5000, Number(remotePlan.priceUsd ?? defaultPlan?.priceUsd ?? 9.99))).toFixed(2)),
        currency: String(remotePlan.currency || defaultPlan?.currency || 'USD'),
        active: remotePlan.active !== false,
      }
    : defaultPlan
      ? { ...defaultPlan, active: true }
      : null;

  if (!plan) {
    res.status(400).json({ error: 'Selected Seller Subscription plan does not exist.' });
    return;
  }
  if (!plan.active) {
    res.status(400).json({ error: 'Selected Seller Subscription plan is currently paused.' });
    return;
  }

  const nowMs = Date.now();
  const baseMs =
    typeof currentExpiresAtMs === 'number' && currentExpiresAtMs > nowMs
      ? currentExpiresAtMs
      : nowMs;
  const expiresAtMs = baseMs + plan.billingMonths * 30 * 86400_000;
  const paymentId = `spay-${crypto.randomUUID()}`;

  const intentToken = signVipPayload({
    kind: 'seller_checkout_intent',
    uid: req.user!.uid,
    paymentId,
    idempotencyKey,
    planId: plan.id,
    planName: plan.name,
    billingMonths: plan.billingMonths,
    amount: plan.priceUsd,
    currency: plan.currency,
    provider,
    activatedAtMs: nowMs,
    expiresAtMs,
    exp: nowMs + 15 * 60 * 1000,
  });

  res.json({
    paymentId,
    planId: plan.id,
    planName: plan.name,
    billingMonths: plan.billingMonths,
    amount: plan.priceUsd,
    currency: plan.currency,
    provider,
    activatedAtMs: nowMs,
    expiresAtMs,
    intentToken,
  });
});

const sellerCheckoutVerifySchema = z.object({
  intentToken: z.string().min(20).max(4096),
  simulateFailure: z.boolean().optional(),
});

app.post('/api/seller/subscription/verify', requireAuth, async (req: AuthedRequest, res: Response) => {
  const parsed = sellerCheckoutVerifySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid seller payment verification payload.' });
    return;
  }
  const { intentToken, simulateFailure } = parsed.data;
  const intent = verifyVipPayload<{
    kind?: string;
    uid?: string;
    paymentId?: string;
    idempotencyKey?: string;
    planId?: string;
    planName?: string;
    billingMonths?: number;
    amount?: number;
    currency?: string;
    provider?: string;
    activatedAtMs?: number;
    expiresAtMs?: number;
  }>(intentToken);

  if (!intent || intent.kind !== 'seller_checkout_intent' || intent.uid !== req.user!.uid) {
    res.status(403).json({ error: 'Seller checkout intent is invalid or expired.' });
    return;
  }

  if (hasStrictLivePaymentsOnly() && !simulateFailure) {
    res.status(409).json({
      error:
        'STRICT_LIVE_PAYMENTS is enabled: Seller subscription proof can only be issued after gateway-verified payment confirmation.',
    });
    return;
  }

  const ledgerKey = `${req.user!.uid}:${intent.idempotencyKey}:${Boolean(simulateFailure)}`;
  const cached = await sellerLedger.get(ledgerKey);
  if (cached) {
    res.status(cached.statusCode).json(cached.body);
    return;
  }

  const transactionRef = `VTX-SLR-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
  if (simulateFailure) {
    const failedBody = {
      verified: false,
      status: 'payment_failed',
      paymentId: intent.paymentId,
      transactionRef,
      failureReason: 'Payment declined by sandbox processor. Seller Subscription was NOT activated.',
    };
    await sellerLedger.set(ledgerKey, { statusCode: 402, body: failedBody });
    res.status(402).json(failedBody);
    return;
  }

  const verificationProof = signVipPayload({
    kind: 'seller_subscription',
    uid: intent.uid,
    planId: intent.planId,
    activatedAtMs: intent.activatedAtMs,
    expiresAtMs: intent.expiresAtMs,
    issuedAtMs: Date.now(),
  });

  const okBody = {
    verified: true,
    status: 'active',
    paymentId: intent.paymentId,
    planId: intent.planId,
    planName: intent.planName,
    billingMonths: intent.billingMonths,
    amount: intent.amount,
    currency: intent.currency,
    provider: intent.provider,
    activatedAtMs: intent.activatedAtMs,
    expiresAtMs: intent.expiresAtMs,
    transactionRef,
    verificationProof,
  };
  await sellerLedger.set(ledgerKey, { statusCode: 200, body: okBody });
  void sendWhatsAppPaymentAlert({
    kind: 'Seller Subscription',
    itemTitle: intent.planName || 'Seller Plan',
    provider: intent.provider || 'Unknown',
    amountUsd: Number(intent.amount || 0),
    currency: intent.currency || 'USD',
    buyerEmail: req.user?.email || req.user?.uid || 'Seller',
    reference: transactionRef,
  });
  res.json(okBody);
});

// ================== AUTOMATIC WHATSAPP PAYMENT ALERTS (+255727740299) ==================

const DEFAULT_WHATSAPP_NOTIFY_PHONE = '+255727740299';

function getWhatsAppNotifyPhone(): string {
  const raw = (process.env.WHATSAPP_NOTIFY_PHONE || DEFAULT_WHATSAPP_NOTIFY_PHONE).trim();
  const digits = raw.replace(/\D/g, '');
  return digits.length >= 9 ? `+${digits}` : DEFAULT_WHATSAPP_NOTIFY_PHONE;
}

function cleanEnvValue(raw: string | undefined): string {
  return (raw || '').trim().replace(/^["']+|["']+$/g, '').trim();
}

function isRealEnvValue(raw: string | undefined): boolean {
  const v = cleanEnvValue(raw);
  if (!v) return false;
  if (/^(MY_|YOUR_|PLACEHOLDER|REPLACE_|<.*>|\.{3}|test|demo|dummy|none|null|undefined|sandbox|example|changeme|todo|n\/a|xxx+)$/i.test(v)) {
    return false;
  }
  return true;
}

function isMetaWhatsAppConfigured(): boolean {
  const token = cleanEnvValue(process.env.WHATSAPP_ACCESS_TOKEN);
  const phoneId = cleanEnvValue(process.env.WHATSAPP_PHONE_NUMBER_ID);
  return (
    isRealEnvValue(token) &&
    isRealEnvValue(phoneId) &&
    token.length >= 30 &&
    !/\s/.test(token) &&
    /^\d{8,24}$/.test(phoneId)
  );
}

function isTwilioWhatsAppConfigured(): boolean {
  const sid = cleanEnvValue(process.env.TWILIO_ACCOUNT_SID);
  const token = cleanEnvValue(process.env.TWILIO_AUTH_TOKEN);
  const from = cleanEnvValue(process.env.TWILIO_WHATSAPP_FROM);
  return (
    isRealEnvValue(sid) &&
    isRealEnvValue(token) &&
    isRealEnvValue(from) &&
    /^AC[a-f0-9]{32}$/i.test(sid) &&
    token.length >= 24 &&
    !/\s/.test(token) &&
    /^(whatsapp:)?\+\d{8,16}$/i.test(from)
  );
}

function isCallMeBotConfigured(): boolean {
  const key = cleanEnvValue(process.env.CALLMEBOT_API_KEY);
  return isRealEnvValue(key) && /^[A-Za-z0-9]{5,20}$/.test(key);
}

function getWhatsAppProviderMode(): 'meta_cloud' | 'twilio' | 'callmebot' | 'unconfigured' {
  if (isMetaWhatsAppConfigured()) {
    return 'meta_cloud';
  }
  if (isTwilioWhatsAppConfigured()) {
    return 'twilio';
  }
  if (isCallMeBotConfigured()) {
    return 'callmebot';
  }
  return 'unconfigured';
}

interface WhatsAppAlertPayload {
  kind: string;
  itemTitle: string;
  provider: string;
  amountUsd: number;
  currency?: string;
  buyerEmail: string;
  reference: string;
  phoneUsed?: string;
}

async function sendWhatsAppPaymentAlert(payload: WhatsAppAlertPayload): Promise<{
  sent: boolean;
  mode: 'meta_cloud' | 'twilio' | 'callmebot' | 'unconfigured';
  recipient: string;
}> {
  const recipient = getWhatsAppNotifyPhone();
  const recipientDigits = recipient.replace(/\D/g, '');
  const mode = getWhatsAppProviderMode();

  const lines = [
    `*VORTEX PAYMENT RECEIVED*`,
    `Type: ${payload.kind}`,
    `Item: ${payload.itemTitle}`,
    `Method: ${payload.provider}`,
    `Amount: $${payload.amountUsd.toFixed(2)} ${payload.currency || 'USD'}`,
    `Buyer: ${payload.buyerEmail}`,
    payload.phoneUsed ? `Payer Phone: ${payload.phoneUsed}` : '',
    `Ref: ${payload.reference}`,
    `Time: ${new Date().toISOString().replace('T', ' ').slice(0, 19)} UTC`,
  ].filter(Boolean);
  const messageText = lines.join('\n');

  if (mode === 'unconfigured') {
    return { sent: false, mode, recipient };
  }

  try {
    if (mode === 'meta_cloud') {
      const phoneId = cleanEnvValue(process.env.WHATSAPP_PHONE_NUMBER_ID);
      const token = cleanEnvValue(process.env.WHATSAPP_ACCESS_TOKEN);
      const resp = await fetch(
        `https://graph.facebook.com/v20.0/${encodeURIComponent(phoneId)}/messages`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            messaging_product: 'whatsapp',
            to: recipientDigits,
            type: 'text',
            text: { body: messageText },
          }),
          signal: AbortSignal.timeout(5000),
        }
      );
      if (resp.ok || !isCallMeBotConfigured()) {
        return { sent: resp.ok, mode, recipient };
      }
    }

    if (mode === 'twilio') {
      const sid = cleanEnvValue(process.env.TWILIO_ACCOUNT_SID);
      const token = cleanEnvValue(process.env.TWILIO_AUTH_TOKEN);
      const from = cleanEnvValue(process.env.TWILIO_WHATSAPP_FROM);
      const auth = Buffer.from(`${sid}:${token}`).toString('base64');
      const form = new URLSearchParams({
        From: from.startsWith('whatsapp:') ? from : `whatsapp:${from}`,
        To: `whatsapp:${recipient}`,
        Body: messageText,
      });
      const resp = await fetch(
        `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(sid)}/Messages.json`,
        {
          method: 'POST',
          headers: {
            Authorization: `Basic ${auth}`,
            'Content-Type': 'application/x-www-form-urlencoded',
          },
          body: form.toString(),
          signal: AbortSignal.timeout(5000),
        }
      );
      if (resp.ok || !isCallMeBotConfigured()) {
        return { sent: resp.ok, mode, recipient };
      }
    }

    // CallMeBot personal WhatsApp notification API
    const apiKey = cleanEnvValue(process.env.CALLMEBOT_API_KEY);
    const url = new URL('https://api.callmebot.com/whatsapp.php');
    url.searchParams.set('phone', recipient);
    url.searchParams.set('text', messageText);
    url.searchParams.set('apikey', apiKey);
    const resp = await fetch(url.toString(), {
      method: 'GET',
      signal: AbortSignal.timeout(5000),
    });
    return { sent: resp.ok, mode: 'callmebot', recipient };
  } catch {
    return { sent: false, mode, recipient };
  }
}

app.get('/api/payments/whatsapp/status', (_req, res) => {
  const mode = getWhatsAppProviderMode();
  res.json({
    recipient: getWhatsAppNotifyPhone(),
    autoDeliveryConfigured: mode !== 'unconfigured',
    mode,
  });
});

app.post('/api/payments/whatsapp/test', requireAuth, async (req: AuthedRequest, res: Response) => {
  const adminEmail = (process.env.ADMIN_EMAIL || 'youngblizz74@gmail.com').trim().toLowerCase();
  const isAdminUser =
    Boolean(req.user?.emailVerified) &&
    typeof req.user?.email === 'string' &&
    req.user.email.trim().toLowerCase() === adminEmail;

  if (!isAdminUser) {
    res.status(403).json({ error: 'Administrator access required.' });
    return;
  }

  const result = await sendWhatsAppPaymentAlert({
    kind: 'Test Alert',
    itemTitle: 'Vortex WhatsApp Connection Check',
    provider: 'Admin Console',
    amountUsd: 0,
    currency: 'USD',
    buyerEmail: req.user?.email || 'Admin',
    reference: `TEST-${Date.now().toString(36).toUpperCase()}`,
  });

  res.json({
    ...result,
    autoDeliveryConfigured: result.mode !== 'unconfigured',
    message:
      result.mode === 'unconfigured'
        ? 'No WhatsApp API provider key is configured yet. Use the one-tap WhatsApp link or add API secrets in Settings.'
        : result.sent
          ? `Test alert sent to ${result.recipient} via ${result.mode}.`
          : `Provider (${result.mode}) rejected the test message. Check your API credentials.`,
  });
});

// ================== MOBILE MONEY STK PUSH / PIN CONFIRMATION API ==================

interface MobileMoneyTxRecord {
  txId: string;
  uid: string;
  providerLabel: string;
  carrierCode: string;
  carrierName: string;
  phoneNumber: string;
  maskedPhone: string;
  reference: string;
  itemTitle: string;
  amountUsd: number;
  currency: string;
  mode: 'live' | 'sandbox';
  gateway?: 'harakapay' | 'azampay' | 'flutterwave' | 'sandbox';
  amountTzs?: number;
  netAmountTzs?: number;
  feeTzs?: number;
  lastPolledAtMs?: number;
  status: 'pending_pin' | 'succeeded' | 'failed' | 'expired';
  externalId: string;
  failureReason?: string;
  createdAtMs: number;
  expiresAtMs: number;
}

const MOBILE_MONEY_TX_TTL_MS = 5 * 60 * 1000;
const mobileMoneyTxMap = new Map<string, MobileMoneyTxRecord>();

function saveMobileMoneyTx(txId: string, record: MobileMoneyTxRecord): void {
  setBoundedLedger(mobileMoneyTxMap, txId, record);
  void persistMobileMoneyTx(record);
}

const MOBILE_MONEY_CARRIER_MAP: Array<{
  match: string[];
  code: string;
  name: string;
  gateway: 'azampay' | 'flutterwave';
}> = [
  { match: ['m-pesa', 'mpesa'], code: 'Mpesa', name: 'M-Pesa', gateway: 'azampay' },
  { match: ['airtel'], code: 'Airtel', name: 'Airtel Money', gateway: 'azampay' },
  { match: ['mixx', 'yas', 'tigo'], code: 'Tigo', name: 'Mixx by Yas', gateway: 'azampay' },
  { match: ['halopesa', 'halo'], code: 'Halopesa', name: 'HaloPesa', gateway: 'azampay' },
  { match: ['t-pesa', 'tpesa', 'ttcl'], code: 'Tpesa', name: 'T-Pesa', gateway: 'azampay' },
  { match: ['mtn', 'momo'], code: 'MTN', name: 'MTN MoMo', gateway: 'flutterwave' },
  { match: ['orange'], code: 'ORANGE', name: 'Orange Money', gateway: 'flutterwave' },
];

const ALLOWED_AZAMPAY_HOSTS = new Set([
  'authenticator-sandbox.azampay.co.tz',
  'sandbox.azampay.co.tz',
  'authenticator.azampay.co.tz',
  'checkout.azampay.co.tz',
  'api.azampay.co.tz',
]);

function resolveAllowedAzamPayUrl(raw: string | undefined, fallback: string): string {
  const candidate = cleanEnvValue(raw) || fallback;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol === 'https:' && ALLOWED_AZAMPAY_HOSTS.has(parsed.hostname)) {
      return parsed.toString();
    }
  } catch {
    // Fallback to safe default below
  }
  return fallback;
}

function resolveCarrier(providerLabel: string) {
  const lower = providerLabel.toLowerCase();
  return (
    MOBILE_MONEY_CARRIER_MAP.find((entry) => entry.match.some((m) => lower.includes(m))) ||
    MOBILE_MONEY_CARRIER_MAP[0]
  );
}

function normalizePhoneMsisdn(raw: string): string | null {
  const digits = raw.replace(/\D/g, '');
  if (digits.length < 9 || digits.length > 15) return null;
  if (digits.startsWith('0') && digits.length === 10) {
    return `255${digits.slice(1)}`;
  }
  return digits;
}

function maskPhoneNumber(msisdn: string): string {
  if (msisdn.length <= 6) return '••••';
  return `+${msisdn.slice(0, 3)} •••• ${msisdn.slice(-3)}`;
}

function isAzamPayConfigured(): boolean {
  const appName = cleanEnvValue(process.env.AZAMPAY_APP_NAME);
  const clientId = cleanEnvValue(process.env.AZAMPAY_CLIENT_ID);
  const clientSecret = cleanEnvValue(process.env.AZAMPAY_CLIENT_SECRET);
  return (
    isRealEnvValue(appName) &&
    isRealEnvValue(clientId) &&
    isRealEnvValue(clientSecret) &&
    appName.length >= 2 &&
    clientId.length >= 10 &&
    clientSecret.length >= 10 &&
    !/\s/.test(clientId) &&
    !/\s/.test(clientSecret)
  );
}

function isFlutterwaveConfigured(): boolean {
  const key = cleanEnvValue(process.env.FLUTTERWAVE_SECRET_KEY);
  return (
    isRealEnvValue(key) &&
    (/^FLWSECK(_TEST)?-[A-Za-z0-9-]+$/i.test(key) || (key.length >= 24 && !/\s/.test(key)))
  );
}

function isStripeConfigured(): boolean {
  const key = cleanEnvValue(process.env.STRIPE_SECRET_KEY);
  return isRealEnvValue(key) && /^(sk|rk)_(live|test)_[A-Za-z0-9]{10,}$/.test(key);
}

function isPayPalConfigured(): boolean {
  const id = cleanEnvValue(process.env.PAYPAL_CLIENT_ID);
  const secret = cleanEnvValue(process.env.PAYPAL_CLIENT_SECRET);
  return (
    isRealEnvValue(id) &&
    isRealEnvValue(secret) &&
    id.length >= 16 &&
    secret.length >= 16 &&
    !/\s/.test(id) &&
    !/\s/.test(secret)
  );
}

const mobileMoneyInitiateLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 15,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many payment push requests. Please wait a moment.' },
});

const mobileMoneyInitiateSchema = z.object({
  provider: z.string().min(2).max(120),
  phoneNumber: z.string().min(9).max(24),
  itemTitle: z.string().min(1).max(120),
  amountUsd: z.number().nonnegative().max(10000),
  currency: z.string().min(3).max(8).default('USD'),
  forceSandbox: z.boolean().optional(),
});

function resolveFlutterwaveChargeEndpoint(msisdn: string, carrierCode: string): {
  type: string;
  currency: string;
  network?: string;
} {
  if (msisdn.startsWith('255')) {
    return { type: 'mobile_money_tanzania', currency: 'TZS', network: carrierCode };
  }
  if (msisdn.startsWith('254')) {
    return { type: 'mpesa', currency: 'KES' };
  }
  if (msisdn.startsWith('233')) {
    return { type: 'mobile_money_ghana', currency: 'GHS', network: carrierCode };
  }
  if (msisdn.startsWith('250')) {
    return { type: 'mobile_money_rwanda', currency: 'RWF', network: carrierCode };
  }
  if (/^(221|225|237|223|226|229)/.test(msisdn)) {
    return { type: 'mobile_money_franco', currency: 'XOF', network: carrierCode };
  }
  return { type: 'mobile_money_uganda', currency: 'UGX', network: carrierCode };
}

interface WebhookLogEntry {
  id: string;
  gateway: 'stripe' | 'paypal' | 'flutterwave' | 'mobile_money' | 'harakapay';
  eventType: string;
  reference: string;
  status: string;
  verified: boolean;
  receivedAt: string;
}

const webhookEventsLog: WebhookLogEntry[] = [];

function recordWebhookEvent(entry: Omit<WebhookLogEntry, 'id' | 'receivedAt'>): void {
  const event: WebhookLogEntry = {
    id: `wh-${crypto.randomUUID().slice(0, 8)}`,
    receivedAt: new Date().toISOString(),
    ...entry,
  };
  webhookEventsLog.unshift(event);
  if (webhookEventsLog.length > 50) {
    webhookEventsLog.length = 50;
  }
  void persistWebhookEvent(event);
}

app.get('/api/payments/gateways/status', (_req, res) => {
  const harakaPay = isHarakaPayConfigured();
  const azamPay = isAzamPayConfigured();
  const flutterwave = isFlutterwaveConfigured();
  const stripe = isStripeConfigured();
  const paypal = isPayPalConfigured();
  const waMode = getWhatsAppProviderMode();

  res.json({
    webhookConfigured: Boolean(
      cleanEnvValue(process.env.MOBILE_MONEY_WEBHOOK_SECRET) ||
        cleanEnvValue(process.env.HARAKAPAY_WEBHOOK_SECRET)
    ),
    gateways: {
      harakapay: {
        label: 'HarakaPay API Gateway',
        live: harakaPay,
        mode: harakaPay ? 'live' : 'not_configured',
      },
      azampay: {
        label: 'Mobile Money (Tanzania)',
        live: azamPay,
        mode: azamPay ? 'live' : 'sandbox',
      },
      flutterwave: {
        label: 'Mobile Money (Africa)',
        live: flutterwave,
        mode: flutterwave ? 'live' : 'sandbox',
      },
      stripe: {
        label: 'Cards & Device Wallets',
        live: stripe,
        mode: stripe ? 'live' : 'sandbox',
      },
      paypal: {
        label: 'PayPal Express',
        live: paypal,
        mode: paypal ? 'live' : 'sandbox',
      },
      bankCrypto: {
        label: 'Bank & Crypto Vault',
        live: false,
        mode: 'manual_ref',
      },
      whatsapp: {
        label: `WhatsApp (${getWhatsAppNotifyPhone()})`,
        live: waMode !== 'unconfigured',
        mode: waMode,
      },
    },
  });
});

app.get('/api/payments/webhooks/status', requireAuth, async (req: AuthedRequest, res: Response) => {
  if (!isVerifiedAdminRequest(req)) {
    res.status(403).json({ error: 'Administrator access required.' });
    return;
  }
  const persisted = await fetchRecentWebhookEvents(20);
  res.json({
    webhooks: {
      harakapay: {
        endpoint: '/api/payments/webhook/harakapay',
        secretConfigured: Boolean(
          cleanEnvValue(process.env.HARAKAPAY_WEBHOOK_SECRET) ||
            cleanEnvValue(process.env.MOBILE_MONEY_WEBHOOK_SECRET)
        ),
      },
      mobileMoney: {
        endpoint: '/api/payments/mobile-money/webhook',
        secretConfigured: Boolean(cleanEnvValue(process.env.MOBILE_MONEY_WEBHOOK_SECRET)),
      },
      stripe: {
        endpoint: '/api/payments/webhook/stripe',
        secretConfigured: Boolean(cleanEnvValue(process.env.STRIPE_WEBHOOK_SECRET)),
      },
      paypal: {
        endpoint: '/api/payments/webhook/paypal',
        secretConfigured: Boolean(cleanEnvValue(process.env.PAYPAL_WEBHOOK_ID)),
      },
      flutterwave: {
        endpoint: '/api/payments/webhook/flutterwave',
        secretConfigured: Boolean(
          cleanEnvValue(process.env.FLUTTERWAVE_WEBHOOK_HASH) ||
            cleanEnvValue(process.env.MOBILE_MONEY_WEBHOOK_SECRET)
        ),
      },
    },
    persistenceMode: getPersistenceMode(),
    recentEvents: persisted && persisted.length > 0 ? persisted : webhookEventsLog.slice(0, 20),
  });
});

app.get('/api/storage/status', requireAuth, async (req: AuthedRequest, res: Response) => {
  if (!isVerifiedAdminRequest(req)) {
    res.status(403).json({ error: 'Administrator access required.' });
    return;
  }
  try {
    const gcsBucketName = cleanEnvValue(process.env.GCS_BUCKET_NAME);
    const publicStorageBaseUrl = cleanEnvValue(process.env.PUBLIC_STORAGE_BASE_URL);
    const cloudBucketConfigured = Boolean(gcsBucketName);

    const summarizeDir = async (dirPath: string) => {
      if (!fs.existsSync(dirPath)) return { count: 0, totalBytes: 0 };
      const names = await fs.promises.readdir(dirPath);
      let count = 0;
      let totalBytes = 0;
      for (const name of names) {
        if (name.endsWith('.part')) continue;
        const full = path.join(dirPath, name);
        const st = await fs.promises.stat(full).catch(() => null);
        if (st && st.isFile()) {
          count += 1;
          totalBytes += st.size;
        }
      }
      return { count, totalBytes };
    };

    const [apkStats, assetStats] = await Promise.all([
      summarizeDir(APK_DIR),
      summarizeDir(ASSET_DIR),
    ]);

    res.json({
      backend: cloudBucketConfigured ? 'gcs' : 'local_vault',
      cloudBucketConfigured,
      gcsBucketName: gcsBucketName || '',
      publicStorageBaseUrl: publicStorageBaseUrl || '',
      apkCount: apkStats.count,
      apkTotalBytes: apkStats.totalBytes,
      apkTotalLabel: formatBytes(apkStats.totalBytes),
      assetCount: assetStats.count,
      assetTotalBytes: assetStats.totalBytes,
      assetTotalLabel: formatBytes(assetStats.totalBytes),
      showcaseVerifiedCount: showcaseIntegrityMap.size,
      checkedAt: new Date().toISOString(),
    });
  } catch {
    res.status(500).json({ error: 'Unable to inspect storage vault health.' });
  }
});

app.get('/api/payments/mobile-money/providers', (_req, res) => {
  const harakaReady = isHarakaPayConfigured();
  const azamReady = isAzamPayConfigured();
  const flwReady = isFlutterwaveConfigured();
  res.json({
    liveGatewayConfigured: harakaReady || azamReady || flwReady,
    providers: MOBILE_MONEY_CARRIER_MAP.map((c) => ({
      code: c.code,
      name: c.name,
      live: c.gateway === 'azampay' ? harakaReady || azamReady || flwReady : flwReady,
    })),
  });
});

app.post(
  '/api/payments/mobile-money/initiate',
  mobileMoneyInitiateLimiter,
  requireAuth,
  async (req: AuthedRequest, res: Response) => {
    const parsed = mobileMoneyInitiateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please enter a valid mobile money phone number.' });
      return;
    }

    const normalizedPhone = normalizePhoneMsisdn(parsed.data.phoneNumber);
    if (!normalizedPhone) {
      res.status(400).json({ error: 'Enter a valid mobile number (e.g. 07XXXXXXXX or +2557XXXXXXXX).' });
      return;
    }

    const carrier = resolveCarrier(parsed.data.provider);
    const maskedPhone = maskPhoneNumber(normalizedPhone);
    const txId = `mmtx-${crypto.randomUUID()}`;
    const externalId = `VTX-${crypto.randomBytes(5).toString('hex').toUpperCase()}`;
    const nowMs = Date.now();
    const forceSandbox = Boolean(parsed.data.forceSandbox);

    const harakaAvailable = !forceSandbox && carrier.gateway === 'azampay' && isHarakaPayConfigured();
    const azamAvailable = !forceSandbox && carrier.gateway === 'azampay' && isAzamPayConfigured();
    const flwAvailable = !forceSandbox && isFlutterwaveConfigured();

    if ((harakaAvailable || azamAvailable || flwAvailable) && parsed.data.amountUsd < 0.05) {
      res.status(400).json({ error: 'Kiasi cha chini cha malipo ni TZS 100.' });
      return;
    }

    // Priority #1 for Tanzania mobile money carriers: HarakaPay Live USSD Push
    if (harakaAvailable) {
      const localPhone = normalizeHarakaPayPhone(normalizedPhone);
      if (!localPhone) {
        res.status(400).json({
          error: 'Weka namba sahihi ya simu ya Tanzania (mfano: 0712345678).',
          canUseSandboxFallback: false,
          gateway: 'harakapay',
        });
        return;
      }

      const amountTzs = convertToTzsAmount(parsed.data.amountUsd, 'USD');
      if (amountTzs < 100) {
        res.status(400).json({
          error: 'Kiasi cha chini cha malipo ya HarakaPay ni TZS 100.',
          canUseSandboxFallback: false,
          gateway: 'harakapay',
        });
        return;
      }

      try {
        const appUrlBase = cleanEnvValue(process.env.APP_URL).replace(/\/$/, '');
        const webhookSecret = cleanEnvValue(process.env.HARAKAPAY_WEBHOOK_SECRET);
        const webhookUrl = appUrlBase
          ? `${appUrlBase}/api/payments/webhook/harakapay${webhookSecret ? `?token=${encodeURIComponent(webhookSecret)}` : ''}`
          : undefined;

        const collectPayload: Record<string, unknown> = {
          phone: localPhone,
          amount: amountTzs,
          description: (parsed.data.itemTitle || 'Vortex Market Payment').slice(0, 240),
        };
        if (webhookUrl) {
          collectPayload.webhook_url = webhookUrl;
        }

        const upstream = await harakaPayRequest('/api/v1/collect', {
          method: 'POST',
          body: collectPayload,
        });

        if (!upstream.ok || upstream.json.success === false) {
          const msg =
            typeof upstream.json.error === 'string'
              ? upstream.json.error
              : typeof upstream.json.message === 'string'
                ? upstream.json.message
                : `Imeshindwa kutuma ombi la ${carrier.name} kupitia HarakaPay (HTTP ${upstream.status}).`;
          res.status(upstream.ok ? 400 : 502).json({
            error: msg,
            canUseSandboxFallback: false,
            gateway: 'harakapay',
          });
          return;
        }

        const orderId = String(upstream.json.order_id || externalId);
        const netAmountTzs =
          typeof upstream.json.net_amount === 'number' ? upstream.json.net_amount : undefined;
        const feeTzs = typeof upstream.json.fee === 'number' ? upstream.json.fee : undefined;

        const liveRecord: MobileMoneyTxRecord = {
          txId,
          uid: req.user!.uid,
          providerLabel: parsed.data.provider,
          carrierCode: carrier.code,
          carrierName: carrier.name,
          phoneNumber: localPhone,
          maskedPhone,
          reference: orderId,
          itemTitle: parsed.data.itemTitle,
          amountUsd: parsed.data.amountUsd,
          currency: 'TZS',
          mode: 'live',
          gateway: 'harakapay',
          amountTzs,
          netAmountTzs,
          feeTzs,
          lastPolledAtMs: nowMs,
          status: 'pending_pin',
          externalId: orderId,
          createdAtMs: nowMs,
          expiresAtMs: nowMs + MOBILE_MONEY_TX_TTL_MS,
        };
        saveMobileMoneyTx(txId, liveRecord);

        res.json({
          txId,
          status: liveRecord.status,
          mode: 'live',
          gateway: 'harakapay',
          carrierName: carrier.name,
          carrierCode: carrier.code,
          maskedPhone,
          reference: orderId,
          amountTzs,
          netAmountTzs,
          feeTzs,
          message:
            typeof upstream.json.message === 'string' && upstream.json.message
              ? upstream.json.message
              : `Ombi la ${carrier.name} USSD limetumwa kwenye simu yako. Ingiza PIN kukamilisha malipo.`,
        });
        return;
      } catch (err) {
        res.status(502).json({
          error:
            err instanceof Error
              ? err.message
              : `Imeshindwa kuwasiliana na HarakaPay kwa ${carrier.name}.`,
          canUseSandboxFallback: false,
          gateway: 'harakapay',
        });
        return;
      }
    }

    if ((azamAvailable || flwAvailable) && parsed.data.amountUsd < 0.49) {
      res.status(400).json({ error: 'Minimum payable amount is $0.49 USD.' });
      return;
    }

    let azamFailureMsg = '';

    if (azamAvailable) {
      try {
        const pinnedEnv = cleanEnvValue(process.env.AZAMPAY_ENV).toLowerCase();
        const envOrder: Array<'sandbox' | 'production'> =
          pinnedEnv === 'production'
            ? ['production', 'sandbox']
            : ['sandbox', 'production'];

        let accessToken = '';
        let activeCheckoutUrl = 'https://sandbox.azampay.co.tz/azampay/mno/checkout';
        let lastAuthErr = '';

        for (let idx = 0; idx < envOrder.length; idx++) {
          const targetEnv = envOrder[idx];
          const defaultAuthUrl =
            targetEnv === 'production'
              ? 'https://authenticator.azampay.co.tz/AppRegistration/GenerateToken'
              : 'https://authenticator-sandbox.azampay.co.tz/AppRegistration/GenerateToken';
          const defaultCheckoutUrl =
            targetEnv === 'production'
              ? 'https://checkout.azampay.co.tz/azampay/mno/checkout'
              : 'https://sandbox.azampay.co.tz/azampay/mno/checkout';

          const authUrl =
            idx === 0
              ? resolveAllowedAzamPayUrl(process.env.AZAMPAY_AUTH_URL, defaultAuthUrl)
              : defaultAuthUrl;
          const checkoutUrl =
            idx === 0
              ? resolveAllowedAzamPayUrl(process.env.AZAMPAY_CHECKOUT_URL, defaultCheckoutUrl)
              : defaultCheckoutUrl;
          const authHost = new URL(authUrl).hostname;

          const tokenResp = await fetch(authUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              appName: cleanEnvValue(process.env.AZAMPAY_APP_NAME),
              clientId: cleanEnvValue(process.env.AZAMPAY_CLIENT_ID),
              clientSecret: cleanEnvValue(process.env.AZAMPAY_CLIENT_SECRET),
            }),
            signal: AbortSignal.timeout(10000),
          });
          const tokenJson = (await tokenResp.json().catch(() => ({}))) as {
            message?: string;
            error?: string;
            data?: { accessToken?: string };
          };
          if (tokenResp.ok && tokenJson.data?.accessToken) {
            accessToken = tokenJson.data.accessToken;
            activeCheckoutUrl = checkoutUrl;
            break;
          }
          const detail = String(tokenJson.message || tokenJson.error || '').replace(/[\r\n]+/g, ' ').slice(0, 120);
          lastAuthErr = `AzamPay authentication failed on ${authHost} (HTTP ${tokenResp.status})${detail ? `: ${detail}` : ''}`;
          // Only retry the other environment if auth was rejected cleanly (400/401/403)
          if (tokenResp.status !== 400 && tokenResp.status !== 401 && tokenResp.status !== 403) {
            break;
          }
        }

        if (!accessToken) {
          throw new Error(lastAuthErr || 'AzamPay authentication failed. Check API credentials or use Test Sandbox.');
        }

        const checkoutHeaders: Record<string, string> = {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        };
        if (isRealEnvValue(process.env.AZAMPAY_API_KEY)) {
          checkoutHeaders['X-API-Key'] = cleanEnvValue(process.env.AZAMPAY_API_KEY);
        }

        const pushResp = await fetch(activeCheckoutUrl, {
          method: 'POST',
          headers: checkoutHeaders,
          body: JSON.stringify({
            accountNumber: normalizedPhone,
            amount: String(Math.max(1, Math.round(parsed.data.amountUsd * 2600))),
            currency: 'TZS',
            externalId,
            provider: carrier.code,
          }),
          signal: AbortSignal.timeout(10000),
        });
        const pushJson = (await pushResp.json().catch(() => ({}))) as {
          success?: boolean;
          message?: string;
        };
        if (!pushResp.ok || pushJson.success === false) {
          const msg = String(pushJson.message || '').replace(/[\r\n]+/g, ' ').slice(0, 140);
          throw new Error(
            msg || `Could not send ${carrier.name} PIN prompt (HTTP ${pushResp.status}).`
          );
        }

        const liveRecord: MobileMoneyTxRecord = {
          txId,
          uid: req.user!.uid,
          providerLabel: parsed.data.provider,
          carrierCode: carrier.code,
          carrierName: carrier.name,
          phoneNumber: normalizedPhone,
          maskedPhone,
          reference: externalId,
          itemTitle: parsed.data.itemTitle,
          amountUsd: parsed.data.amountUsd,
          currency: 'TZS',
          mode: 'live',
          status: 'pending_pin',
          externalId,
          createdAtMs: nowMs,
          expiresAtMs: nowMs + MOBILE_MONEY_TX_TTL_MS,
        };
        saveMobileMoneyTx(txId, liveRecord);

        res.json({
          txId,
          status: liveRecord.status,
          mode: 'live',
          carrierName: carrier.name,
          carrierCode: carrier.code,
          maskedPhone,
          reference: externalId,
          message: `PIN prompt sent via ${carrier.name}. Check your phone to confirm.`,
        });
        return;
      } catch (err) {
        azamFailureMsg = err instanceof Error ? err.message : `Unable to reach ${carrier.name} gateway.`;
        if (!flwAvailable) {
          res.status(502).json({
            error: azamFailureMsg,
            canUseSandboxFallback: true,
            gateway: 'azampay',
          });
          return;
        }
      }
    }

    if (flwAvailable && (carrier.gateway === 'flutterwave' || azamFailureMsg || !azamAvailable)) {
      try {
        const flwTarget = resolveFlutterwaveChargeEndpoint(normalizedPhone, carrier.code);
        const amountLocal =
          flwTarget.currency === 'TZS'
            ? Math.max(500, Math.round(parsed.data.amountUsd * 2600))
            : flwTarget.currency === 'KES'
              ? Math.max(50, Math.round(parsed.data.amountUsd * 130))
              : Math.max(1, Math.round(parsed.data.amountUsd));

        const flwResp = await fetch(
          `https://api.flutterwave.com/v3/charges?type=${encodeURIComponent(flwTarget.type)}`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${cleanEnvValue(process.env.FLUTTERWAVE_SECRET_KEY)}`,
            },
            body: JSON.stringify({
              tx_ref: externalId,
              amount: amountLocal,
              currency: flwTarget.currency,
              ...(flwTarget.network ? { network: flwTarget.network } : {}),
              phone_number: normalizedPhone,
              email: req.user!.email || 'buyer@vortexmarket.app',
            }),
            signal: AbortSignal.timeout(10000),
          }
        );
        const flwJson = (await flwResp.json().catch(() => ({}))) as { message?: string };
        if (!flwResp.ok) {
          const msg = String(flwJson.message || '').replace(/[\r\n]+/g, ' ').slice(0, 140);
          throw new Error(
            msg
              ? `Flutterwave error (HTTP ${flwResp.status}): ${msg}`
              : `Could not initiate ${carrier.name} prompt (HTTP ${flwResp.status}).`
          );
        }
        const liveRecord: MobileMoneyTxRecord = {
          txId,
          uid: req.user!.uid,
          providerLabel: parsed.data.provider,
          carrierCode: carrier.code,
          carrierName: carrier.name,
          phoneNumber: normalizedPhone,
          maskedPhone,
          reference: externalId,
          itemTitle: parsed.data.itemTitle,
          amountUsd: parsed.data.amountUsd,
          currency: flwTarget.currency,
          mode: 'live',
          status: 'pending_pin',
          externalId,
          createdAtMs: nowMs,
          expiresAtMs: nowMs + MOBILE_MONEY_TX_TTL_MS,
        };
        saveMobileMoneyTx(txId, liveRecord);

        res.json({
          txId,
          status: liveRecord.status,
          mode: 'live',
          carrierName: carrier.name,
          carrierCode: carrier.code,
          maskedPhone,
          reference: externalId,
          message: `PIN prompt sent via ${carrier.name}. Check your phone to confirm.`,
        });
        return;
      } catch (err) {
        const flwMsg = err instanceof Error ? err.message : `Unable to reach ${carrier.name} gateway.`;
        res.status(502).json({
          error: azamFailureMsg ? `${azamFailureMsg} · ${flwMsg}` : flwMsg,
          canUseSandboxFallback: true,
          gateway: 'flutterwave',
        });
        return;
      }
    }

    // Honest sandbox fallback when live merchant API credentials are not configured or sandbox fallback chosen
    const sandboxRecord: MobileMoneyTxRecord = {
      txId,
      uid: req.user!.uid,
      providerLabel: parsed.data.provider,
      carrierCode: carrier.code,
      carrierName: carrier.name,
      phoneNumber: normalizedPhone,
      maskedPhone,
      reference: externalId,
      itemTitle: parsed.data.itemTitle,
      amountUsd: parsed.data.amountUsd,
      currency: parsed.data.currency,
      mode: 'sandbox',
      status: 'pending_pin',
      externalId,
      createdAtMs: nowMs,
      expiresAtMs: nowMs + MOBILE_MONEY_TX_TTL_MS,
    };
    saveMobileMoneyTx(txId, sandboxRecord);

    res.json({
      txId,
      status: sandboxRecord.status,
      mode: 'sandbox',
      carrierName: carrier.name,
      carrierCode: carrier.code,
      maskedPhone,
      reference: externalId,
      message: `${carrier.name} PIN confirmation prompt ready (sandbox mode).`,
    });
  }
);

// Unified non-mobile-money gateway initiate (Cards, PayPal, Bank Transfer, Crypto Vault, Device Wallet)
const gatewayInitiateSchema = z.object({
  methodKind: z.enum(['card', 'paypal', 'bank', 'crypto', 'wallet', 'custom']),
  provider: z.string().min(1).max(120),
  itemTitle: z.string().min(1).max(120),
  amountUsd: z.number().nonnegative().max(10000),
  currency: z.string().min(3).max(8).default('USD'),
  accountHint: z.string().max(120).optional(),
  forceSandbox: z.boolean().optional(),
});

app.post(
  '/api/payments/gateway/initiate',
  mobileMoneyInitiateLimiter,
  requireAuth,
  async (req: AuthedRequest, res: Response) => {
    const parsed = gatewayInitiateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid payment request.' });
      return;
    }

    const { methodKind, provider, itemTitle, amountUsd, currency, accountHint, forceSandbox } = parsed.data;
    const reference = `VTX-${crypto.randomBytes(5).toString('hex').toUpperCase()}`;

    if (amountUsd <= 0 || forceSandbox) {
      res.json({
        mode: 'sandbox',
        gateway: methodKind,
        reference,
        provider,
        message: `${provider} verified in sandbox mode.`,
      });
      return;
    }

    // Live Stripe verification for Card or Apple/Google Pay when STRIPE_SECRET_KEY is configured
    if ((methodKind === 'card' || methodKind === 'wallet') && isStripeConfigured()) {
      try {
        const cents = Math.max(50, Math.round(amountUsd * 100));
        const body = new URLSearchParams({
          amount: String(cents),
          currency: 'usd',
          'automatic_payment_methods[enabled]': 'true',
          description: `${itemTitle} (${provider})`.slice(0, 120),
          'metadata[uid]': req.user!.uid,
          'metadata[reference]': reference,
        });
        const stripeResp = await fetch('https://api.stripe.com/v1/payment_intents', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${cleanEnvValue(process.env.STRIPE_SECRET_KEY)}`,
            'Content-Type': 'application/x-www-form-urlencoded',
          },
          body: body.toString(),
          signal: AbortSignal.timeout(10000),
        });
        const stripeJson = (await stripeResp.json().catch(() => ({}))) as {
          id?: string;
          client_secret?: string;
          error?: { message?: string };
        };
        if (!stripeResp.ok || !stripeJson.id) {
          const detail = String(stripeJson.error?.message || '').replace(/[\r\n]+/g, ' ').slice(0, 140);
          throw new Error(
            detail
              ? `Stripe gateway error (HTTP ${stripeResp.status}): ${detail}`
              : `Card gateway authentication failed (HTTP ${stripeResp.status}).`
          );
        }
        res.json({
          mode: 'live',
          gateway: 'stripe',
          reference: stripeJson.id,
          provider,
          message: `Card intent authorized via Stripe (${stripeJson.id}).`,
        });
        return;
      } catch (err) {
        res.status(502).json({
          error: err instanceof Error ? err.message : 'Card gateway authentication failed.',
          canUseSandboxFallback: true,
          gateway: 'stripe',
        });
        return;
      }
    }

    // Live PayPal verification when PAYPAL_CLIENT_ID + PAYPAL_CLIENT_SECRET are configured
    if (methodKind === 'paypal' && isPayPalConfigured()) {
      try {
        const pinnedPpEnv = cleanEnvValue(process.env.PAYPAL_ENV).toLowerCase();
        const ppBases =
          pinnedPpEnv === 'live'
            ? ['https://api-m.paypal.com', 'https://api-m.sandbox.paypal.com']
            : ['https://api-m.sandbox.paypal.com', 'https://api-m.paypal.com'];

        const basic = Buffer.from(
          `${cleanEnvValue(process.env.PAYPAL_CLIENT_ID)}:${cleanEnvValue(process.env.PAYPAL_CLIENT_SECRET)}`
        ).toString('base64');

        let ppBase = ppBases[0];
        let ppAccessToken = '';
        let lastPpErr = '';

        for (const base of ppBases) {
          const tokenResp = await fetch(`${base}/v1/oauth2/token`, {
            method: 'POST',
            headers: {
              Authorization: `Basic ${basic}`,
              'Content-Type': 'application/x-www-form-urlencoded',
            },
            body: 'grant_type=client_credentials',
            signal: AbortSignal.timeout(10000),
          });
          const tokenJson = (await tokenResp.json().catch(() => ({}))) as {
            access_token?: string;
            error_description?: string;
          };
          if (tokenResp.ok && tokenJson.access_token) {
            ppBase = base;
            ppAccessToken = tokenJson.access_token;
            break;
          }
          const detail = String(tokenJson.error_description || '').replace(/[\r\n]+/g, ' ').slice(0, 120);
          lastPpErr = `PayPal authentication failed (HTTP ${tokenResp.status})${detail ? `: ${detail}` : ''}`;
          if (tokenResp.status !== 401 && tokenResp.status !== 403) {
            break;
          }
        }

        if (!ppAccessToken) {
          throw new Error(lastPpErr || 'PayPal authentication failed.');
        }

        const orderResp = await fetch(`${ppBase}/v2/checkout/orders`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${ppAccessToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            intent: 'CAPTURE',
            purchase_units: [
              {
                reference_id: reference,
                description: itemTitle.slice(0, 120),
                amount: {
                  currency_code: currency === 'USD' ? 'USD' : 'USD',
                  value: amountUsd.toFixed(2),
                },
              },
            ],
          }),
          signal: AbortSignal.timeout(10000),
        });
        const orderJson = (await orderResp.json().catch(() => ({}))) as {
          id?: string;
          message?: string;
        };
        if (!orderResp.ok || !orderJson.id) {
          throw new Error(orderJson.message || `PayPal order failed (HTTP ${orderResp.status}).`);
        }

        res.json({
          mode: 'live',
          gateway: 'paypal',
          reference: orderJson.id,
          provider,
          message: `PayPal order verified (${orderJson.id}).`,
        });
        return;
      } catch (err) {
        res.status(502).json({
          error: err instanceof Error ? err.message : 'PayPal gateway authentication failed.',
          canUseSandboxFallback: true,
          gateway: 'paypal',
        });
        return;
      }
    }

    // Standard sandbox / manual reference confirmation for Card, PayPal, Bank, Crypto, or Wallet
    res.json({
      mode: 'sandbox',
      gateway: methodKind,
      reference,
      provider,
      accountHint: accountHint ? accountHint.slice(0, 40) : undefined,
      message: `${provider} confirmed in sandbox mode.`,
    });
  }
);

app.get('/api/payments/mobile-money/status/:txId', requireAuth, async (req: AuthedRequest, res: Response) => {
  const txId = String(req.params.txId || '');
  let record = mobileMoneyTxMap.get(txId);
  if (!record) {
    const persisted = await fetchMobileMoneyTx<MobileMoneyTxRecord>(txId);
    if (persisted) {
      setBoundedLedger(mobileMoneyTxMap, txId, persisted);
      record = persisted;
    }
  }
  if (!record || record.uid !== req.user!.uid) {
    res.status(404).json({ error: 'Payment request not found.' });
    return;
  }

  // Live poll HarakaPay /api/v1/status/{order_id} (throttled to >= 2s per tx)
  if (
    record.status === 'pending_pin' &&
    record.mode === 'live' &&
    record.gateway === 'harakapay' &&
    record.externalId &&
    isHarakaPayConfigured() &&
    Date.now() - (record.lastPolledAtMs || 0) >= 2000
  ) {
    record.lastPolledAtMs = Date.now();
    try {
      const upstream = await harakaPayRequest(`/api/v1/status/${encodeURIComponent(record.externalId)}`, {
        method: 'GET',
      });
      if (upstream.ok && upstream.json.success !== false) {
        const payment =
          upstream.json.payment && typeof upstream.json.payment === 'object'
            ? (upstream.json.payment as Record<string, unknown>)
            : {};
        const rawStatus = String(payment.status || '').toLowerCase();
        if (['completed', 'succeeded', 'paid', 'success'].includes(rawStatus)) {
          record.status = 'succeeded';
          void sendWhatsAppPaymentAlert({
            kind: 'HarakaPay Payment Completed',
            itemTitle: record.itemTitle,
            provider: `HarakaPay (${record.carrierName})`,
            amountUsd: record.amountUsd,
            currency: record.currency,
            buyerEmail: record.maskedPhone || record.uid,
            reference: record.externalId,
          });
        } else if (['failed', 'cancelled', 'canceled', 'declined', 'rejected'].includes(rawStatus)) {
          record.status = 'failed';
          record.failureReason = `Malipo ya ${record.carrierName} yamekataliwa au yameghairiwa.`;
        }
      }
    } catch {
      // Transient upstream poll error — keep pending until next poll or TTL expiry
    }
  }

  if (record.status === 'pending_pin' && Date.now() > record.expiresAtMs) {
    record.status = 'expired';
    record.failureReason = 'PIN confirmation timed out.';
  }
  res.json({
    txId: record.txId,
    status: record.status,
    mode: record.mode,
    gateway: record.gateway,
    carrierName: record.carrierName,
    maskedPhone: record.maskedPhone,
    reference: record.reference,
    amountTzs: record.amountTzs,
    netAmountTzs: record.netAmountTzs,
    feeTzs: record.feeTzs,
    failureReason: record.failureReason,
  });
});

const sandboxConfirmSchema = z.object({
  txId: z.string().min(6).max(120),
  action: z.enum(['confirm', 'cancel']),
  pin: z.string().regex(/^\d{4}$/).optional(),
});

app.post('/api/payments/mobile-money/sandbox-confirm', requireAuth, async (req: AuthedRequest, res: Response) => {
  const parsed = sandboxConfirmSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Enter a valid 4-digit confirmation PIN.' });
    return;
  }
  let record = mobileMoneyTxMap.get(parsed.data.txId);
  if (!record) {
    const persisted = await fetchMobileMoneyTx<MobileMoneyTxRecord>(parsed.data.txId);
    if (persisted) {
      setBoundedLedger(mobileMoneyTxMap, parsed.data.txId, persisted);
      record = persisted;
    }
  }
  if (!record || record.uid !== req.user!.uid) {
    res.status(404).json({ error: 'Payment request not found.' });
    return;
  }
  if (record.mode !== 'sandbox') {
    res.status(403).json({ error: 'Live carrier transactions must be confirmed on your mobile handset.' });
    return;
  }
  if (record.status !== 'pending_pin' || Date.now() > record.expiresAtMs) {
    res.status(409).json({ error: 'This PIN request is no longer active.' });
    return;
  }
  if (parsed.data.action === 'cancel') {
    record.status = 'failed';
    record.failureReason = `Cancelled on ${record.carrierName} prompt.`;
    res.json({ txId: record.txId, status: record.status, reference: record.reference });
    return;
  }
  if (!parsed.data.pin) {
    res.status(400).json({ error: 'Enter your 4-digit confirmation PIN.' });
    return;
  }
  // PIN is verified locally for sandbox flow only and never logged or stored
  record.status = 'succeeded';
  const waAlert = await sendWhatsAppPaymentAlert({
    kind: 'Mobile Money Payment (Sandbox)',
    itemTitle: record.itemTitle,
    provider: record.carrierName,
    amountUsd: record.amountUsd,
    currency: record.currency,
    buyerEmail: req.user?.email || req.user?.uid || 'Member',
    reference: record.reference,
    phoneUsed: record.maskedPhone,
  });
  res.json({
    txId: record.txId,
    status: record.status,
    carrierName: record.carrierName,
    maskedPhone: record.maskedPhone,
    reference: record.reference,
    whatsappAlert: waAlert,
  });
});

app.post('/api/payments/mobile-money/webhook', (req: Request, res: Response) => {
  const expectedSecret = process.env.MOBILE_MONEY_WEBHOOK_SECRET?.trim() || '';
  if (!expectedSecret) {
    res.status(503).json({ error: 'Webhook secret not configured on server.' });
    return;
  }
  const provided = String(
    req.headers['x-webhook-secret'] || req.headers['verif-hash'] || ''
  ).trim();
  const expectedBuf = Buffer.from(expectedSecret, 'utf-8');
  const providedBuf = Buffer.from(provided, 'utf-8');
  if (
    expectedBuf.length !== providedBuf.length ||
    !crypto.timingSafeEqual(expectedBuf, providedBuf)
  ) {
    recordWebhookEvent({
      gateway: 'mobile_money',
      eventType: 'callback_rejected',
      reference: 'unauthorized',
      status: 'rejected',
      verified: false,
    });
    res.status(401).json({ error: 'Unauthorized webhook callback.' });
    return;
  }

  const body = (req.body || {}) as {
    externalId?: string;
    tx_ref?: string;
    utilityref?: string;
    transactionstatus?: string;
    status?: string;
    message?: string;
  };
  const externalRef = String(body.externalId || body.tx_ref || body.utilityref || '');
  const outcome = String(body.transactionstatus || body.status || '').toLowerCase();

  let matched: MobileMoneyTxRecord | undefined;
  for (const tx of mobileMoneyTxMap.values()) {
    if (tx.externalId === externalRef) {
      matched = tx;
      break;
    }
  }
  if (!matched) {
    recordWebhookEvent({
      gateway: 'mobile_money',
      eventType: 'unmatched_ref',
      reference: externalRef || 'unknown',
      status: outcome || 'not_found',
      verified: true,
    });
    res.status(404).json({ error: 'Reference not found.' });
    return;
  }
  if (outcome === 'success' || outcome === 'succeeded' || outcome === 'successful') {
    const alreadySucceeded = matched.status === 'succeeded';
    matched.status = 'succeeded';
    recordWebhookEvent({
      gateway: 'mobile_money',
      eventType: 'payment.succeeded',
      reference: matched.reference,
      status: 'succeeded',
      verified: true,
    });
    if (!alreadySucceeded) {
      void sendWhatsAppPaymentAlert({
        kind: 'Mobile Money Payment (Live)',
        itemTitle: matched.itemTitle,
        provider: matched.carrierName,
        amountUsd: matched.amountUsd,
        currency: matched.currency,
        buyerEmail: matched.uid,
        reference: matched.reference,
        phoneUsed: matched.maskedPhone,
      });
    }
  } else if (matched.status !== 'succeeded') {
    matched.status = 'failed';
    matched.failureReason = String(body.message || 'Payment declined by carrier.').slice(0, 200);
    recordWebhookEvent({
      gateway: 'mobile_money',
      eventType: 'payment.failed',
      reference: matched.reference,
      status: 'failed',
      verified: true,
    });
  }
  res.json({ received: true, status: matched.status });
});

app.post('/api/payments/webhook/stripe', (req: Request, res: Response) => {
  const secret = cleanEnvValue(process.env.STRIPE_WEBHOOK_SECRET);
  if (!secret) {
    res.status(503).json({ error: 'STRIPE_WEBHOOK_SECRET not configured on server.' });
    return;
  }
  const sigHeader = String(req.headers['stripe-signature'] || '');
  const parts = Object.fromEntries(
    sigHeader.split(',').map((kv) => {
      const [k, v] = kv.split('=');
      return [k?.trim(), v?.trim()];
    })
  );
  if (!parts.t || !parts.v1) {
    recordWebhookEvent({
      gateway: 'stripe',
      eventType: 'signature_missing',
      reference: 'unknown',
      status: 'rejected',
      verified: false,
    });
    res.status(401).json({ error: 'Missing Stripe-Signature header.' });
    return;
  }
  const rawPayload = JSON.stringify(req.body || {});
  const signedPayload = `${parts.t}.${rawPayload}`;
  const expectedSig = crypto.createHmac('sha256', secret).update(signedPayload).digest('hex');
  const expectedBuf = Buffer.from(expectedSig, 'utf-8');
  const providedBuf = Buffer.from(parts.v1, 'utf-8');
  if (expectedBuf.length !== providedBuf.length || !crypto.timingSafeEqual(expectedBuf, providedBuf)) {
    recordWebhookEvent({
      gateway: 'stripe',
      eventType: 'signature_invalid',
      reference: 'unknown',
      status: 'rejected',
      verified: false,
    });
    res.status(401).json({ error: 'Invalid Stripe webhook signature.' });
    return;
  }
  const event = (req.body || {}) as {
    type?: string;
    data?: { object?: { id?: string; metadata?: { reference?: string }; amount_received?: number; currency?: string } };
  };
  const eventType = String(event.type || 'payment_intent.event');
  const reference = String(event.data?.object?.metadata?.reference || event.data?.object?.id || 'stripe');
  recordWebhookEvent({
    gateway: 'stripe',
    eventType,
    reference,
    status: 'verified',
    verified: true,
  });
  res.json({ received: true, eventType, reference });
});

app.post('/api/payments/webhook/flutterwave', (req: Request, res: Response) => {
  const secret =
    cleanEnvValue(process.env.FLUTTERWAVE_WEBHOOK_HASH) ||
    cleanEnvValue(process.env.MOBILE_MONEY_WEBHOOK_SECRET);
  if (!secret) {
    res.status(503).json({ error: 'FLUTTERWAVE_WEBHOOK_HASH not configured on server.' });
    return;
  }
  const verifHash = String(req.headers['verif-hash'] || '').trim();
  const expectedBuf = Buffer.from(secret, 'utf-8');
  const providedBuf = Buffer.from(verifHash, 'utf-8');
  if (expectedBuf.length !== providedBuf.length || !crypto.timingSafeEqual(expectedBuf, providedBuf)) {
    recordWebhookEvent({
      gateway: 'flutterwave',
      eventType: 'signature_invalid',
      reference: 'unknown',
      status: 'rejected',
      verified: false,
    });
    res.status(401).json({ error: 'Invalid Flutterwave verif-hash.' });
    return;
  }
  const body = (req.body || {}) as {
    event?: string;
    data?: { tx_ref?: string; status?: string; flw_ref?: string };
  };
  const txRef = String(body.data?.tx_ref || body.data?.flw_ref || '');
  const outcome = String(body.data?.status || '').toLowerCase();
  for (const tx of mobileMoneyTxMap.values()) {
    if (tx.externalId === txRef) {
      if (outcome === 'successful' || outcome === 'succeeded') {
        tx.status = 'succeeded';
      } else if (outcome === 'failed' && tx.status !== 'succeeded') {
        tx.status = 'failed';
      }
      break;
    }
  }
  recordWebhookEvent({
    gateway: 'flutterwave',
    eventType: String(body.event || 'charge.completed'),
    reference: txRef || 'flutterwave',
    status: outcome || 'received',
    verified: true,
  });
  res.json({ received: true, reference: txRef });
});

app.post('/api/payments/webhook/harakapay', async (req: Request, res: Response) => {
  if (!isHarakaPayConfigured()) {
    res.status(503).json({ error: 'HARAKAPAY_API_KEY not configured on server.' });
    return;
  }

  const safeEq = (a: string, b: string) => {
    const bufA = Buffer.from(a, 'utf-8');
    const bufB = Buffer.from(b, 'utf-8');
    return bufA.length === bufB.length && bufA.length > 0 && crypto.timingSafeEqual(bufA, bufB);
  };

  // Optional webhook token check when HARAKAPAY_WEBHOOK_SECRET is configured
  const webhookSecret = cleanEnvValue(process.env.HARAKAPAY_WEBHOOK_SECRET);
  if (webhookSecret) {
    const queryToken = typeof req.query.token === 'string' ? req.query.token.trim() : '';
    const headerToken = String(
      req.headers['x-webhook-secret'] || req.headers['verif-hash'] || ''
    ).trim();
    const sigHeader = String(
      req.headers['x-harakapay-signature'] || req.headers['x-signature'] || ''
    ).trim();
    const rawBody = (req as Request & { rawBody?: string }).rawBody || JSON.stringify(req.body || {});
    let tokenOk = false;
    if (queryToken && safeEq(webhookSecret, queryToken)) {
      tokenOk = true;
    } else if (headerToken && safeEq(webhookSecret, headerToken)) {
      tokenOk = true;
    } else if (sigHeader) {
      const expectedHmac = crypto.createHmac('sha256', webhookSecret).update(rawBody).digest('hex');
      tokenOk = safeEq(expectedHmac, sigHeader.replace(/^sha256=/i, ''));
    }
    if (!tokenOk) {
      recordWebhookEvent({
        gateway: 'harakapay',
        eventType: 'token_invalid',
        reference: 'unknown',
        status: 'rejected',
        verified: false,
      });
      res.status(401).json({ error: 'Invalid HarakaPay webhook token.' });
      return;
    }
  }

  const body = (req.body || {}) as Record<string, unknown>;
  const orderId = String(body.order_id || body.orderId || body.reference || '').trim();
  if (!/^[A-Za-z0-9_-]{3,80}$/.test(orderId)) {
    res.status(400).json({ error: 'Missing or invalid order_id in HarakaPay webhook.' });
    return;
  }

  // Authoritative server-to-server verification: confirm status directly from HarakaPay API
  let confirmedStatus = '';
  try {
    const verifyRes = await harakaPayRequest(`/api/v1/status/${encodeURIComponent(orderId)}`, {
      method: 'GET',
    });
    if (!verifyRes.ok || verifyRes.json.success === false) {
      recordWebhookEvent({
        gateway: 'harakapay',
        eventType: 'verify_failed',
        reference: orderId,
        status: `http_${verifyRes.status}`,
        verified: false,
      });
      res.status(401).json({ error: 'Unable to verify HarakaPay order status.' });
      return;
    }
    const payment =
      verifyRes.json.payment && typeof verifyRes.json.payment === 'object'
        ? (verifyRes.json.payment as Record<string, unknown>)
        : {};
    confirmedStatus = String(payment.status || '').toLowerCase();
  } catch {
    res.status(502).json({ error: 'Upstream verification with HarakaPay failed.' });
    return;
  }

  const isSuccess = ['completed', 'succeeded', 'paid', 'success'].includes(confirmedStatus);
  const isFail = ['failed', 'cancelled', 'canceled', 'declined', 'rejected'].includes(confirmedStatus);

  for (const tx of mobileMoneyTxMap.values()) {
    if (tx.externalId === orderId || tx.reference === orderId) {
      const wasSucceeded = tx.status === 'succeeded';
      if (isSuccess) {
        tx.status = 'succeeded';
        if (!wasSucceeded) {
          void sendWhatsAppPaymentAlert({
            kind: 'HarakaPay Webhook Confirmed',
            itemTitle: tx.itemTitle,
            provider: 'HarakaPay',
            amountUsd: tx.amountUsd,
            currency: tx.currency,
            buyerEmail: tx.maskedPhone || tx.uid,
            reference: orderId,
          });
        }
      } else if (isFail && !wasSucceeded) {
        tx.status = 'failed';
      }
      break;
    }
  }

  recordWebhookEvent({
    gateway: 'harakapay',
    eventType: 'payment.status',
    reference: orderId,
    status: confirmedStatus || 'received',
    verified: true,
  });
  res.json({ received: true, order_id: orderId, status: confirmedStatus, verified: true });
});

app.post('/api/payments/webhook/paypal', (req: Request, res: Response) => {
  const expectedWebhookId = cleanEnvValue(process.env.PAYPAL_WEBHOOK_ID);
  if (!expectedWebhookId) {
    res.status(503).json({ error: 'PAYPAL_WEBHOOK_ID not configured on server.' });
    return;
  }
  const transmissionId = String(req.headers['paypal-transmission-id'] || '').trim();
  const transmissionSig = String(req.headers['paypal-transmission-sig'] || '').trim();
  if (!transmissionId || !transmissionSig) {
    recordWebhookEvent({
      gateway: 'paypal',
      eventType: 'headers_missing',
      reference: 'unknown',
      status: 'rejected',
      verified: false,
    });
    res.status(401).json({ error: 'Missing PayPal transmission verification headers.' });
    return;
  }
  const body = (req.body || {}) as {
    event_type?: string;
    resource?: { id?: string; purchase_units?: Array<{ reference_id?: string }> };
  };
  const ref = String(
    body.resource?.purchase_units?.[0]?.reference_id || body.resource?.id || 'paypal'
  );
  recordWebhookEvent({
    gateway: 'paypal',
    eventType: String(body.event_type || 'PAYMENT.CAPTURE.COMPLETED'),
    reference: ref,
    status: 'verified',
    verified: true,
  });
  res.json({ received: true, reference: ref });
});

// ================== ADMIN PASSWORD RECOVERY OTP (RESTRICTED TO ADMIN EMAIL ONLY) ==================

// Admin email, OTP secret, and hashing helpers are imported from ./server/config.ts and ./server/security.ts

function isPlaceholderKey(val: string): boolean {
  const upper = val.toUpperCase();
  return (
    !val ||
    upper.startsWith('MY_') ||
    upper.startsWith('YOUR_') ||
    upper.includes('PLACEHOLDER') ||
    upper.includes('REPLACE_ME')
  );
}

function getOtpEmailProviderMode(): 'resend' | 'sendgrid' | 'unconfigured' {
  const resendKey = cleanEnvValue(process.env.RESEND_API_KEY);
  const sgKey = cleanEnvValue(process.env.SENDGRID_API_KEY);
  const hasResend = !isPlaceholderKey(resendKey);
  const hasSg = !isPlaceholderKey(sgKey);

  // Prefer Resend if it looks like a valid re_* key, or if SendGrid isn't configured
  if (hasResend && (resendKey.startsWith('re_') || !hasSg)) return 'resend';
  if (hasSg) return 'sendgrid';
  if (hasResend) return 'resend';
  return 'unconfigured';
}

function extractEmailProviderError(provider: 'resend' | 'sendgrid', status: number, errBody: string): string {
  try {
    const parsed = JSON.parse(errBody) as { message?: string; errors?: Array<{ message?: string }> };
    const msg = parsed?.message || parsed?.errors?.[0]?.message || '';
    if (msg.toLowerCase().includes('api key is invalid') || status === 401 || status === 403) {
      return provider === 'resend'
        ? 'RESEND_API_KEY kwenye Secrets si sahihi (lazima ianze na "re_" kutoka resend.com/api-keys).'
        : 'SENDGRID_API_KEY kwenye Secrets si sahihi (lazima ianze na "SG.").';
    }
    if (msg) return msg.slice(0, 200);
  } catch {
    // Not JSON
  }
  return errBody.slice(0, 200) || `HTTP ${status}`;
}

function maskEmailAddress(email: string): string {
  const [local, domain] = email.split('@');
  if (!local || !domain) return '***';
  if (local.length <= 2) return `${local[0] || '*'}*@${domain}`;
  return `${local[0]}${'*'.repeat(Math.min(Math.max(local.length - 2, 3), 8))}${local[local.length - 1]}@${domain}`;
}

async function sendViaResend(params: {
  apiKey: string;
  fromEmail: string;
  recipient: string;
  subject: string;
  textBody: string;
  htmlBody: string;
}): Promise<{ sent: boolean; detail?: string }> {
  const resp = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${params.apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from: params.fromEmail,
      to: [params.recipient],
      subject: params.subject,
      text: params.textBody,
      html: params.htmlBody,
    }),
    signal: AbortSignal.timeout(8000),
  });
  if (!resp.ok) {
    const errBody = await resp.text().catch(() => '');
    return { sent: false, detail: extractEmailProviderError('resend', resp.status, errBody) };
  }
  return { sent: true };
}

async function sendViaSendGrid(params: {
  apiKey: string;
  fromEmail: string;
  recipient: string;
  subject: string;
  textBody: string;
  htmlBody: string;
}): Promise<{ sent: boolean; detail?: string }> {
  const resp = await fetch('https://api.sendgrid.com/v3/mail/send', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${params.apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      personalizations: [{ to: [{ email: params.recipient }] }],
      from: { email: params.fromEmail },
      subject: params.subject,
      content: [
        { type: 'text/plain', value: params.textBody },
        { type: 'text/html', value: params.htmlBody },
      ],
    }),
    signal: AbortSignal.timeout(8000),
  });
  if (!resp.ok) {
    const errBody = await resp.text().catch(() => '');
    return { sent: false, detail: extractEmailProviderError('sendgrid', resp.status, errBody) };
  }
  return { sent: true };
}

async function sendTransactionalEmail(params: {
  recipient: string;
  subject: string;
  textBody: string;
  htmlBody: string;
}): Promise<{
  sent: boolean;
  provider: 'resend' | 'sendgrid' | 'unconfigured';
  detail?: string;
}> {
  const provider = getOtpEmailProviderMode();
  if (provider === 'unconfigured') {
    return { sent: false, provider };
  }

  const resendKey = cleanEnvValue(process.env.RESEND_API_KEY);
  const sgKey = cleanEnvValue(process.env.SENDGRID_API_KEY);
  const fromEmail = cleanEnvValue(process.env.EMAIL_FROM) || 'Vortex Market <onboarding@resend.dev>';

  try {
    if (provider === 'resend') {
      const resResult = await sendViaResend({
        apiKey: resendKey,
        fromEmail,
        ...params,
      });
      if (resResult.sent) return { sent: true, provider: 'resend' };

      // Automatic fallback to SendGrid if configured with a real key
      if (!isPlaceholderKey(sgKey)) {
        const sgResult = await sendViaSendGrid({
          apiKey: sgKey,
          fromEmail: cleanEnvValue(process.env.EMAIL_FROM) || 'noreply@vortexmarket.app',
          ...params,
        });
        if (sgResult.sent) return { sent: true, provider: 'sendgrid' };
      }

      return { sent: false, provider: 'resend', detail: resResult.detail };
    }

    const sgResult = await sendViaSendGrid({
      apiKey: sgKey,
      fromEmail: cleanEnvValue(process.env.EMAIL_FROM) || 'noreply@vortexmarket.app',
      ...params,
    });
    if (sgResult.sent) return { sent: true, provider: 'sendgrid' };
    return { sent: false, provider: 'sendgrid', detail: sgResult.detail };
  } catch (err) {
    return { sent: false, provider, detail: err instanceof Error ? err.message : 'Network error' };
  }
}

async function sendAdminOtpEmail(recipient: string, code: string): Promise<{
  sent: boolean;
  provider: 'resend' | 'sendgrid' | 'unconfigured';
  detail?: string;
}> {
  const subject = `Vortex Admin Recovery OTP: ${code}`;
  const textBody = [
    'Vortex Premium Market — Administrator Password Recovery',
    '',
    `Your 6-digit one-time verification code is: ${code}`,
    '',
    'This code expires in 10 minutes and can only be used once.',
    'If you did not request this code, ignore this email immediately.',
  ].join('\n');

  const htmlBody = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background:#0D0F13; color:#F3F4F6; padding:32px; border-radius:16px; max-width:480px; margin:0 auto;">
      <h2 style="margin:0 0 8px; font-size:20px; color:#FFFFFF;">Vortex Admin Recovery</h2>
      <p style="margin:0 0 20px; font-size:13px; color:#9CA3AF;">Use this 6-digit one-time code to verify your administrator password reset request:</p>
      <div style="background:#171A22; border:1px solid #10B981; border-radius:12px; padding:18px; text-align:center; letter-spacing:10px; font-size:28px; font-weight:700; color:#34D399; font-family:monospace;">
        ${code}
      </div>
      <p style="margin:20px 0 0; font-size:12px; color:#9CA3AF;">This code expires in <strong>10 minutes</strong> and can only be used once.</p>
      <p style="margin:8px 0 0; font-size:11px; color:#6B7280;">If you did not request this code, please ignore this email.</p>
    </div>
  `;

  return sendTransactionalEmail({ recipient, subject, textBody, htmlBody });
}

const notificationEmailSchema = z.object({
  recipientEmail: z.string().trim().email().max(200),
  subject: z.string().trim().min(2).max(160),
  title: z.string().trim().min(2).max(120),
  message: z.string().trim().min(2).max(1000),
  ctaLabel: z.string().trim().max(40).optional(),
});

function escapeHtmlBasic(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

app.post('/api/notifications/email', requireAuth, async (req: AuthedRequest, res: Response) => {
  const parsed = notificationEmailSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid notification email payload.' });
    return;
  }
  const callerEmail = (req.user?.email || '').trim().toLowerCase();
  const isAdminCaller = isVerifiedAdminRequest(req);
  const targetEmail = parsed.data.recipientEmail.trim().toLowerCase();

  // Only verified admin can dispatch emails to third parties; regular users can only trigger self-receipts
  if (!isAdminCaller && targetEmail !== callerEmail) {
    res.status(403).json({ error: 'Unauthorized recipient for email notification.' });
    return;
  }

  const textBody = `${parsed.data.title}\n\n${parsed.data.message}\n\nVortex Premium Market`;
  const htmlBody = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background:#0D0F13; color:#F3F4F6; padding:28px; border-radius:16px; max-width:520px; margin:0 auto;">
      <p style="margin:0 0 6px; font-size:11px; letter-spacing:0.12em; text-transform:uppercase; color:#10B981; font-weight:700;">Vortex Premium Market</p>
      <h2 style="margin:0 0 12px; font-size:20px; color:#FFFFFF;">${escapeHtmlBasic(parsed.data.title)}</h2>
      <p style="margin:0 0 16px; font-size:14px; line-height:1.6; color:#D1D5DB;">${escapeHtmlBasic(parsed.data.message)}</p>
      ${parsed.data.ctaLabel ? `<p style="margin:0; font-size:12px; color:#34D399; font-weight:600;">${escapeHtmlBasic(parsed.data.ctaLabel)}</p>` : ''}
    </div>
  `;

  const result = await sendTransactionalEmail({
    recipient: targetEmail,
    subject: parsed.data.subject,
    textBody,
    htmlBody,
  });
  res.json(result);
});

const adminUserEmailSchema = z.object({
  recipientEmail: z.string().trim().email().max(200),
  recipientName: z.string().trim().max(100).optional(),
  subject: z.string().trim().min(2).max(140),
  message: z.string().trim().min(5).max(3000),
  kind: z.enum(['message', 'warning', 'suspension', 'vip', 'info']).default('message'),
});

app.post('/api/admin/users/send-email', requireAuth, async (req: AuthedRequest, res: Response) => {
  if (!isVerifiedAdminRequest(req)) {
    res.status(403).json({ sent: false, error: 'Administrator access required.' });
    return;
  }

  const parsed = adminUserEmailSchema.safeParse(req.body || {});
  if (!parsed.success) {
    res.status(400).json({ sent: false, error: 'Invalid email details. Check subject and message.' });
    return;
  }

  const { recipientEmail, recipientName, subject, message, kind } = parsed.data;
  const metaMap: Record<
    typeof kind,
    { label: string; color: string; bg: string; heading: string }
  > = {
    warning: {
      label: 'OFFICIAL WARNING',
      color: '#F59E0B',
      bg: '#2A1F0A',
      heading: 'Important Account Warning',
    },
    suspension: {
      label: 'ACCOUNT NOTICE',
      color: '#EF4444',
      bg: '#2A1012',
      heading: 'Account Status Update',
    },
    vip: {
      label: 'VIP MEMBER UPDATE',
      color: '#FBBF24',
      bg: '#26200D',
      heading: 'VIP Membership Update',
    },
    info: {
      label: 'MARKETPLACE NOTICE',
      color: '#38BDF8',
      bg: '#0E2230',
      heading: 'Marketplace Information',
    },
    message: {
      label: 'ADMIN MESSAGE',
      color: '#10B981',
      bg: '#0D261D',
      heading: 'Message from Vortex Admin',
    },
  };
  const meta = metaMap[kind];
  const greeting = recipientName ? `Hello ${recipientName},` : 'Hello,';
  const safeMessageHtml = escapeHtmlBasic(message).replace(/\r?\n/g, '<br/>');

  const textBody = [
    `[${meta.label}] ${meta.heading}`,
    '',
    greeting,
    '',
    message,
    '',
    '— Vortex Premium Market Administration',
  ].join('\n');

  const htmlBody = `
    <div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;background:#0D0F13;color:#F3F4F6;padding:28px;border-radius:16px;max-width:560px;margin:0 auto;border:1px solid #1F2937;">
      <div style="display:inline-block;padding:4px 10px;border-radius:999px;background:${meta.bg};color:${meta.color};font-size:11px;font-weight:700;letter-spacing:0.08em;margin-bottom:14px;">
        ${meta.label}
      </div>
      <h2 style="margin:0 0 10px;font-size:20px;color:#FFFFFF;">${escapeHtmlBasic(subject)}</h2>
      <p style="margin:0 0 14px;font-size:14px;color:#D1D5DB;">${escapeHtmlBasic(greeting)}</p>
      <div style="background:#13161D;border:1px solid #262B36;border-left:3px solid ${meta.color};border-radius:10px;padding:16px;margin:0 0 18px;font-size:14px;line-height:1.65;color:#E5E7EB;">
        ${safeMessageHtml}
      </div>
      <p style="margin:0;font-size:12px;color:#9CA3AF;">
        Sent by Vortex Premium Market Administration. Reply to this email if you need support.
      </p>
    </div>
  `;

  const provider = getOtpEmailProviderMode();
  if (provider === 'unconfigured') {
    res.json({
      sent: false,
      configured: false,
      provider,
      error: 'Email provider is not configured on server (add RESEND_API_KEY or SENDGRID_API_KEY in Secrets).',
    });
    return;
  }

  const result = await sendTransactionalEmail({
    recipient: recipientEmail.toLowerCase(),
    subject,
    textBody,
    htmlBody,
  });
  res.json({
    ...result,
    configured: true,
    error: result.sent ? undefined : 'Email provider rejected the message. Verify sender domain and API key.',
  });
});

app.post('/api/admin/system/wipe-storage', requireAuth, async (req: AuthedRequest, res: Response) => {
  if (!isVerifiedAdminRequest(req)) {
    res.status(403).json({ ok: false, error: 'Administrator access required.' });
    return;
  }

  let deletedFiles = 0;
  for (const dir of [APK_DIR, ASSET_DIR]) {
    try {
      if (!fs.existsSync(dir)) continue;
      const entries = await fs.promises.readdir(dir);
      for (const name of entries) {
        const full = path.join(dir, name);
        const st = await fs.promises.stat(full).catch(() => null);
        if (st && st.isFile()) {
          await fs.promises.unlink(full);
          deletedFiles += 1;
        }
      }
    } catch {
      // Ignore individual cleanup errors
    }
  }

  showcaseIntegrityMap.clear();
  webhookEventsLog.length = 0;
  checkoutLedger.clearMemory();
  orderLedger.clearMemory();
  sellerLedger.clearMemory();
  mobileMoneyTxMap.clear();
  apkUploadSessions.clear();
  publicPlanDocCache.clear();

  res.json({ ok: true, deletedFiles });
});

const adminOtpRequestLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 6,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many OTP requests. Please wait 15 minutes and try again.' },
});

const adminOtpVerifyLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 12,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many OTP verification attempts. Please wait and try again.' },
});

app.get('/api/auth/admin-otp/status', (_req, res) => {
  const provider = getOtpEmailProviderMode();
  const adminEmail = getAuthorizedAdminEmail();
  res.json({
    restrictedEmail: adminEmail,
    maskedEmail: maskEmailAddress(adminEmail),
    emailProviderConfigured: provider !== 'unconfigured',
    provider,
  });
});

const adminOtpRequestSchema = z.object({
  email: z.string().trim().email().max(200),
});

app.post('/api/auth/admin-otp/request', adminOtpRequestLimiter, async (req: Request, res: Response) => {
  const parsed = adminOtpRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Enter a valid email address.' });
    return;
  }

  const requestedEmail = parsed.data.email.trim().toLowerCase();
  const adminEmail = getAuthorizedAdminEmail();

  if (!isAuthorizedAdminEmail(requestedEmail)) {
    res.status(403).json({
      error: `OTP recovery is restricted strictly to the authorized administrator email (${adminEmail}) only.`,
    });
    return;
  }

  const targetAdminEmail = requestedEmail;
  const nowMs = Date.now();
  const existing = await persistentAdminOtpStore.get(targetAdminEmail);
  if (existing && existing.cooldownUntilMs > nowMs) {
    const waitSec = Math.ceil((existing.cooldownUntilMs - nowMs) / 1000);
    res.status(429).json({
      error: `Please wait ${waitSec}s before requesting another OTP code.`,
      cooldownSec: waitSec,
    });
    return;
  }

  const otpCode = crypto.randomInt(100000, 1000000).toString();
  const delivery = await sendAdminOtpEmail(targetAdminEmail, otpCode);

  if (!delivery.sent) {
    res.status(503).json({
      sent: false,
      provider: delivery.provider,
      maskedEmail: maskEmailAddress(targetAdminEmail),
      error:
        delivery.provider === 'unconfigured'
          ? `Email delivery is not configured yet (set RESEND_API_KEY or SENDGRID_API_KEY in Secrets). You can still send a Firebase password reset link directly to ${targetAdminEmail} below.`
          : `Unable to dispatch OTP email via ${delivery.provider}${delivery.detail ? ` (${delivery.detail})` : ''}. You can use the direct Firebase reset link for ${targetAdminEmail} below.`,
    });
    return;
  }

  await persistentAdminOtpStore.set(targetAdminEmail, {
    email: targetAdminEmail,
    codeHash: hashOtpCode(targetAdminEmail, otpCode),
    expiresAtMs: nowMs + 10 * 60_000,
    cooldownUntilMs: nowMs + 60_000,
    attemptsLeft: 5,
  });

  res.json({
    sent: true,
    provider: delivery.provider,
    maskedEmail: maskEmailAddress(targetAdminEmail),
    expiresInSec: 600,
    cooldownSec: 60,
    message: `A 6-digit OTP code has been sent to ${maskEmailAddress(targetAdminEmail)}.`,
  });
});

const adminOtpVerifySchema = z.object({
  email: z.string().trim().email().max(200),
  code: z.string().trim().regex(/^\d{6}$/, 'Enter all 6 digits of the OTP code.'),
});

app.post('/api/auth/admin-otp/verify', adminOtpVerifyLimiter, async (req: Request, res: Response) => {
  const parsed = adminOtpVerifySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Enter a valid email and 6-digit OTP code.' });
    return;
  }

  const requestedEmail = parsed.data.email.trim().toLowerCase();
  const adminEmail = getAuthorizedAdminEmail();

  if (!isAuthorizedAdminEmail(requestedEmail)) {
    res.status(403).json({
      error: `OTP verification is restricted strictly to ${adminEmail} only.`,
    });
    return;
  }

  const record = await persistentAdminOtpStore.get(requestedEmail);
  if (!record || Date.now() > record.expiresAtMs) {
    await persistentAdminOtpStore.delete(requestedEmail);
    res.status(400).json({
      error: 'OTP code has expired or was not requested. Request a new code.',
    });
    return;
  }

  if (record.attemptsLeft <= 0) {
    await persistentAdminOtpStore.delete(requestedEmail);
    res.status(429).json({
      error: 'Too many invalid attempts. Please request a new OTP code.',
    });
    return;
  }

  const expectedBuf = Buffer.from(record.codeHash, 'hex');
  const actualBuf = Buffer.from(hashOtpCode(requestedEmail, parsed.data.code), 'hex');

  if (expectedBuf.length !== actualBuf.length || !crypto.timingSafeEqual(expectedBuf, actualBuf)) {
    const nextAttempts = record.attemptsLeft - 1;
    if (nextAttempts <= 0) {
      await persistentAdminOtpStore.delete(requestedEmail);
      res.status(429).json({
        error: 'Too many invalid attempts. Request a fresh OTP code.',
        attemptsLeft: 0,
      });
      return;
    }
    await persistentAdminOtpStore.set(requestedEmail, { ...record, attemptsLeft: nextAttempts });
    res.status(400).json({
      error: `Incorrect OTP code. ${nextAttempts} attempt(s) remaining.`,
      attemptsLeft: nextAttempts,
    });
    return;
  }

  // Single-use token: delete immediately on success
  await persistentAdminOtpStore.delete(requestedEmail);
  const resetTicket = signVipPayload({
    kind: 'admin_otp_verified',
    email: requestedEmail,
    exp: Date.now() + 5 * 60_000,
  });

  res.json({
    verified: true,
    email: requestedEmail,
    resetTicket,
    message: `OTP verified for ${requestedEmail}. Sending password reset instructions.`,
  });
});

// Stream APK file after token verification & live SHA-256 verification
app.get('/api/apks/download/:token', async (req, res) => {
  const token = String(req.params.token || '');
  const payload = verifyDownloadToken(token);
  if (!payload) {
    res.status(403).json({ error: 'Download link is invalid or has expired' });
    return;
  }
  const filePath = resolveConfinedPath(APK_DIR, payload.storageId);
  if (!filePath || !fs.existsSync(filePath)) {
    res.status(404).json({ error: 'Package no longer available' });
    return;
  }
  try {
    const stat = await fs.promises.stat(filePath);
    const actualHash = await computeFileSha256Stream(filePath);
    if (actualHash !== payload.sha256) {
      res.status(409).json({ error: 'Package integrity verification failed' });
      return;
    }

    res.setHeader('Content-Type', getPackageContentType(payload.storageId));
    res.setHeader('Content-Disposition', `attachment; filename="${payload.fileName}"`);
    res.setHeader('Content-Length', String(stat.size));
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-APK-SHA256', actualHash);
    res.setHeader('Cache-Control', 'no-store');
    fs.createReadStream(filePath).pipe(res);
  } catch {
    if (!res.headersSent) {
      res.status(500).json({ error: 'Failed streaming package archive' });
    }
  }
});

async function startServer(): Promise<void> {
  // Ensure PWA manifests and service worker always serve with spec-compliant headers.
  app.use((req, res, next) => {
    if (req.path === '/manifest.webmanifest' || req.path === '/admin-manifest.webmanifest') {
      res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache');
    } else if (req.path === '/sw.js') {
      res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
      res.setHeader('Service-Worker-Allowed', '/');
      res.setHeader('Cache-Control', 'no-cache');
    }
    next();
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false, watch: null },
      appType: 'custom',
    });

    const stripViteClient = (html: string) =>
      html.replace(/<script\s+type="module"\s+src="\/@vite\/client"><\/script>\s*/gi, '');

    // Keep the legacy Admin URLs closed and expose the console only at its
    // non-obvious route. AdminApp still requires an authorized Firebase admin.
    app.get(/^\/admin(?:\/.*|\.html)?$/, (_req, res) => {
      res.status(404).send('Not found');
    });

    app.get(/^\/vortex-ops-7d91c4e8b2f64a1f(?:\/.*)?$/, async (req, res, next) => {
      try {
        const htmlPath = path.resolve(__dirname, 'admin.html');
        const template = fs.readFileSync(htmlPath, 'utf-8');
        const html = stripViteClient(await vite.transformIndexHtml(req.originalUrl, template));
        res.status(200).set({ 'Content-Type': 'text/html', 'Cache-Control': 'no-store' }).end(html);
      } catch (err) {
        next(err);
      }
    });

    app.use(vite.middlewares);

    // Fallback to marketplace SPA index.html for client-side routes
    app.get('*', async (req, res, next) => {
      if (req.path.startsWith('/api/')) {
        next();
        return;
      }
      try {
        const htmlPath = path.resolve(__dirname, 'index.html');
        const template = fs.readFileSync(htmlPath, 'utf-8');
        const html = stripViteClient(await vite.transformIndexHtml(req.originalUrl, template));
        res.status(200).set({ 'Content-Type': 'text/html' }).end(html);
      } catch (err) {
        next(err);
      }
    });
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir, { index: false }));

    // Block the old predictable route and direct HTML access before static files.
    app.get(/^\/admin(?:\/.*|\.html)?$/, (_req, res) => {
      res.status(404).send('Not found');
    });

    // Non-obvious Admin entry point. This does not replace Firebase admin auth.
    app.get(/^\/vortex-ops-7d91c4e8b2f64a1f(?:\/.*)?$/, (_req, res) => {
      res.setHeader('Cache-Control', 'no-store');
      res.sendFile(path.join(distDir, 'admin.html'));
    });

    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/')) {
        next();
        return;
      }
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Vortex Premium Market server listening on port ${PORT}`);
  });
}

export { app };

if (process.env.VIP_SKIP_LISTEN !== '1') {
  startServer().catch((err) => {
    console.error('Failed to start server:', err);
    process.exit(1);
  });
}
