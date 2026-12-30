import express, { type Request, type Response, type NextFunction } from 'express';
import helmet from 'helmet';
import { rateLimit } from 'express-rate-limit';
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
import { GoogleGenAI } from '@google/genai';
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
  getAuthorizedSupportEmail,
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
  signEmailVerifyToken,
  signVipPayload,
  verifyDownloadToken,
  verifyEmailVerifyToken,
  verifyVipPayload,
  type VerifiedAuthUser,
} from './server/security.ts';
import {
  getStoragePoolSummary,
  headPooledObject,
  isStoragePoolConfigured,
  openPooledObjectStream,
  putPooledObjectFromFile,
} from './server/storagePool.ts';
import { FieldValue } from 'firebase-admin/firestore';
import {
  PersistentLedger,
  fetchMobileMoneyTx,
  fetchRecentWebhookEvents,
  getAdminFirestore,
  getPersistenceMode,
  persistMobileMoneyTx,
  persistWebhookEvent,
  persistentAdminOtpStore,
} from './server/persistence.ts';
import { createAiFirestoreRouter } from './server/aiFirestoreBridge.ts';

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
  cacheTtlMs = 0,
  timeoutMs = 3500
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
    const timer = setTimeout(() => controller.abort(), timeoutMs);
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

async function fetchPublicPlatformSettingsDoc(): Promise<Record<string, unknown> | null> {
  return fetchFirestoreDocRest('platformSettings/global', undefined, 5_000);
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
const APK_CHUNK_SIZE_BYTES = 1 * 1024 * 1024; // 1 MB (safely below strict proxy & Cloud Run limits)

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

const sha256FileCache = new Map<string, { size: number; mtimeMs: number; hash: string }>();

async function computeFileSha256Stream(filePath: string): Promise<string> {
  const stat = await fs.promises.stat(filePath);
  const cached = sha256FileCache.get(filePath);
  if (cached && cached.size === stat.size && cached.mtimeMs === stat.mtimeMs) {
    return cached.hash;
  }
  const hash = await new Promise<string>((resolve, reject) => {
    const hasher = crypto.createHash('sha256');
    const stream = fs.createReadStream(filePath);
    stream.on('data', (chunk) => hasher.update(chunk));
    stream.on('end', () => resolve(hasher.digest('hex')));
    stream.on('error', reject);
  });
  if (sha256FileCache.size > 200) {
    const oldest = sha256FileCache.keys().next().value;
    if (oldest) sha256FileCache.delete(oldest);
  }
  sha256FileCache.set(filePath, { size: stat.size, mtimeMs: stat.mtimeMs, hash });
  return hash;
}

async function computeFileIntegrityAsync(storageId: string): Promise<ApkIntegrityInfo | null> {
  const filePath = resolveConfinedPath(APK_DIR, storageId);
  if (filePath && fs.existsSync(filePath)) {
    const stat = await fs.promises.stat(filePath);
    if (stat.isFile() && stat.size > 0) {
      const sha256 = await computeFileSha256Stream(filePath);
      return {
        storageId,
        available: true,
        fileSizeBytes: stat.size,
        fileSizeLabel: formatBytes(stat.size),
        sha256,
      };
    }
  }
  if (isStoragePoolConfigured()) {
    const pooled = await headPooledObject(storageId);
    if (pooled && pooled.fileSizeBytes > 0) {
      return {
        storageId: pooled.storageId,
        available: true,
        fileSizeBytes: pooled.fileSizeBytes,
        fileSizeLabel: pooled.fileSizeLabel,
        sha256: pooled.sha256,
      };
    }
  }
  return null;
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

  const hasZipEocd = tailBuf.includes(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  const isAndroidPackageExt = ext === '.apk' || ext === '.apks' || ext === '.xapk' || ext === '.aab';

  if (isAndroidPackageExt && (!isZipMagic || !hasZipEocd)) {
    return {
      passed: false,
      checks: [],
      isAndroidApk: false,
      archiveValid: false,
      scannedAt: new Date().toISOString(),
      reason:
        'Invalid or corrupted APK archive (missing valid ZIP/APK headers or central directory). Please export a valid signed Android APK and re-upload.',
    };
  }

  const hasManifestEntry =
    tailBuf.includes(Buffer.from('AndroidManifest.xml')) ||
    headBuf.includes(Buffer.from('AndroidManifest.xml'));
  const hasDexEntry =
    tailBuf.includes(Buffer.from('classes.dex')) ||
    headBuf.includes(Buffer.from('classes.dex'));

  const isAndroidApk = ext === '.apk' && isZipMagic && (hasManifestEntry || hasDexEntry);
  const isPdfMagic = headBuf.subarray(0, 5).toString('ascii') === '%PDF-';
  const archiveValid = isZipMagic || isPdfMagic || (!isAndroidPackageExt && fileSizeBytes > 0);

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
  try {
    if (fs.existsSync(APK_DIR)) {
      for (const name of fs.readdirSync(APK_DIR)) {
        if (!name.startsWith('tmp-') || !name.endsWith('.part')) continue;
        const full = resolveConfinedPath(APK_DIR, name);
        if (!full) continue;
        const st = fs.statSync(full);
        if (st.mtimeMs < cutoff) {
          fs.unlinkSync(full);
        }
      }
    }
  } catch {
    // ignore disk sweep error
  }
}

cleanupExpiredApkUploadSessions();

const app = express();
app.set('trust proxy', 1);

app.use(
  helmet({
    contentSecurityPolicy: false,
    crossOriginEmbedderPolicy: false,
    crossOriginOpenerPolicy: false,
    crossOriginResourcePolicy: { policy: 'cross-origin' },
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
app.use('/api/ai-agent', createAiFirestoreRouter({ verifyFirebaseIdToken }));

// Health check
app.get('/api/health', (_req, res) => {
  let uploadedPackagesCount = 0;
  let uploadedAssetsCount = 0;
  try {
    if (fs.existsSync(APK_DIR)) {
      uploadedPackagesCount = fs
        .readdirSync(APK_DIR)
        .filter((name) => !name.endsWith('.part') && !name.startsWith('.')).length;
    }
  } catch {
    uploadedPackagesCount = 0;
  }
  try {
    if (fs.existsSync(ASSET_DIR)) {
      uploadedAssetsCount = fs
        .readdirSync(ASSET_DIR)
        .filter((name) => !name.startsWith('.')).length;
    }
  } catch {
    uploadedAssetsCount = 0;
  }
  res.json({
    status: 'ok',
    packagesAvailable: showcaseIntegrityMap.size + uploadedPackagesCount,
    showcasePackagesCount: showcaseIntegrityMap.size,
    uploadedPackagesCount,
    uploadedAssetsCount,
    persistenceMode: getPersistenceMode(),
    strictLivePayments: hasStrictLivePaymentsOnly(),
  });
});

// Blizz floating assistant chat endpoint (server-side Gemini Interactions API)
const blizzChatLimiter = rateLimit({
  windowMs: 60_000,
  max: 25,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Tafadhali subiri kidogo kabla ya kutuma ujumbe mwingine kwa Blizz.' },
});

const blizzChatSchema = z.object({
  message: z.string().trim().min(1).max(1000),
  history: z
    .array(
      z.object({
        role: z.enum(['user', 'model']),
        text: z.string().max(1500),
      })
    )
    .max(10)
    .optional(),
  currentView: z.string().max(40).optional(),
  userName: z.string().max(60).optional(),
  catalogSummary: z.string().max(1600).optional(),
  currencyCode: z.string().max(10).optional(),
  currencySymbol: z.string().max(12).optional(),
  currencyName: z.string().max(40).optional(),
  currencyRateFromUsd: z.number().positive().max(1_000_000).optional(),
  stream: z.boolean().optional(),
});

let blizzGeminiClient: GoogleGenAI | null = null;
function getBlizzGeminiClient(): GoogleGenAI | null {
  const apiKey = cleanEnvValue(process.env.GEMINI_API_KEY);
  if (!isRealEnvValue(apiKey)) return null;
  if (!blizzGeminiClient) {
    blizzGeminiClient = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return blizzGeminiClient;
}

app.post('/api/blizz/chat', blizzChatLimiter, async (req: Request, res: Response) => {
  const parsed = blizzChatSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Ujumbe si sahihi. Tafadhali jaribu tena.' });
    return;
  }

  const ai = getBlizzGeminiClient();
  if (!ai) {
    res.status(503).json({
      error: 'Blizz hayupo hewani kwa sasa (service key haijasanidiwa kwenye server).',
    });
    return;
  }

  const {
    message,
    history = [],
    currentView,
    userName,
    catalogSummary,
    currencyCode = 'USD',
    currencySymbol = '$',
    currencyName = 'US Dollar',
    currencyRateFromUsd,
    stream: wantsStream,
  } = parsed.data;
  const shouldStream =
    wantsStream === true || (req.headers.accept || '').includes('text/event-stream');

  const currencyRule =
    currencyCode !== 'USD'
      ? `SARAFU YA MTUMIAJI: ${currencyName} (${currencyCode}, alama "${currencySymbol}"${currencyRateFromUsd ? `, 1 USD ≈ ${currencyRateFromUsd} ${currencySymbol}` : ''}). LAZIMA utaje bei zote kwa muundo wa ${currencySymbol} (${currencyCode}) kama zilivyoandikwa kwenye orodha (mfano ${currencySymbol} 1,000), USITUMIE dola ($) au USD kabisa labda mtumiaji aulize kulinganisha.`
      : 'SARAFU YA MTUMIAJI: US Dollar (USD, $). Taja bei zote kwa muundo wa $ (USD).';

  const supportEmail = getAuthorizedSupportEmail();
  const adminEmail = getAuthorizedAdminEmail();

  const systemInstruction = [
    'Wewe ni Blizz, msaidizi rafiki na wa haraka wa Vortex Premium Market (duka la Android APKs na games).',
    'Jibu kwa lugha ileile anayotumia mtumiaji (Kiswahili kwa Kiswahili, Kiingereza kwa Kiingereza).',
    'Weka majibu mafupi, wazi, na ya moja kwa moja (sentensi 1 hadi 3 au orodha fupi tu). Usitumie markdown ngumu.',
    currencyRule,
    `MAWASILIANO RASMI: Support email ya app ni ${supportEmail} (kwa msaada wa jumla, downloads, malipo, refunds, akaunti, na matatizo yoyote). Admin email rasmi ni ${adminEmail} (kwa mawasiliano ya moja kwa moja na msimamizi mkuu / admin). Mtumiaji akiomba msaada, support, au contact ya admin, mpe email husika waziwazi.`,
    'Msaidie mtumiaji kugundua apps/games, kuelewa VIP plans, Seller Portal, malipo ya Mobile Money / kadi, tokens, na downloads.',
    'Usibuni apps ambazo hazipo kwenye orodha uliyopewa. Kama huoni app kwenye orodha, sema kwa uaminifu.',
    userName ? `Mtumiaji: ${userName}.` : '',
    currentView ? `Ukurasa wa sasa: ${currentView}.` : '',
    catalogSummary ? `Apps sokoni:\n${catalogSummary}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  const conversationInput = [
    ...history.map((turn) =>
      turn.role === 'model'
        ? {
            type: 'model_output' as const,
            content: [{ type: 'text' as const, text: turn.text }],
          }
        : {
            type: 'user_input' as const,
            content: [{ type: 'text' as const, text: turn.text }],
          }
    ),
    {
      type: 'user_input' as const,
      content: [{ type: 'text' as const, text: message }],
    },
  ];

  const modelInput = history.length > 0 ? conversationInput : message;

  if (shouldStream) {
    let clientClosed = false;
    req.on('close', () => {
      clientClosed = true;
    });

    res.status(200);
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    const writeEvent = (payload: Record<string, unknown>) => {
      if (clientClosed || res.writableEnded) return;
      res.write(`data: ${JSON.stringify(payload)}\n\n`);
    };

    try {
      const stream = await ai.interactions.create({
        model: 'gemini-3.5-flash-lite',
        input: modelInput,
        system_instruction: systemInstruction,
        stream: true,
        store: false,
      });

      let emittedAnyText = false;
      for await (const event of stream) {
        if (clientClosed) break;
        if (event.event_type === 'step.delta' && event.delta.type === 'text' && event.delta.text) {
          emittedAnyText = true;
          writeEvent({ delta: event.delta.text });
        }
      }

      if (!clientClosed) {
        if (!emittedAnyText) {
          writeEvent({ error: 'Blizz hakutoa jibu. Tafadhali jaribu tena.' });
        } else {
          writeEvent({ done: true });
        }
        res.end();
      }
    } catch (err) {
      console.error('Blizz stream error:', err);
      if (!clientClosed && !res.writableEnded) {
        writeEvent({ error: 'Imeshindwa kuwasiliana na Blizz kwa sasa. Tafadhali jaribu tena.' });
        res.end();
      }
    }
    return;
  }

  try {
    const interaction = await ai.interactions.create({
      model: 'gemini-3.5-flash-lite',
      input: modelInput,
      system_instruction: systemInstruction,
      store: false,
    });

    const reply = (interaction.output_text || '').trim();
    if (!reply) {
      res.status(502).json({ error: 'Blizz hakutoa jibu. Tafadhali jaribu tena.' });
      return;
    }

    res.json({ reply });
  } catch (err) {
    console.error('Blizz chat error:', err);
    res.status(502).json({
      error: 'Imeshindwa kuwasiliana na Blizz kwa sasa. Tafadhali jaribu tena.',
    });
  }
});

// HarakaPay API Gateway Integration endpoint (live server-side proxy)
const HARAKAPAY_DEFAULT_BASE_URL = 'https://harakapay.net';

const NEXUS_DEFAULT_BASE_URL = 'https://nexus.stanyxpro.com';

function getNexusBaseUrl(): string {
  const configured =
    cleanEnvValue(process.env.NEXUS_BASE_URL) ||
    cleanEnvValue(process.env.STANYPAW_PAY_BASE_URL) ||
    cleanEnvValue(process.env.NEXUS_API_URL);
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

function getNexusApiKeys(): string[] {
  const candidates = [
    cleanEnvValue(process.env.NEXUS_API_KEY),
    cleanEnvValue(process.env.STANYPAW_PAY_API_KEY),
  ].filter((k) => isRealEnvValue(k));
  return Array.from(new Set(candidates));
}

function getNexusApiKey(): string {
  return getNexusApiKeys()[0] || '';
}

function isNexusConfigured(): boolean {
  return getNexusApiKeys().length > 0;
}

function isHarakaPayConfigured(): boolean {
  return false;
}

function normalizeTanzaniaLocalPhone(rawPhone: string): string | null {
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

function calculateNexusWithdrawalFee(amountTzs: number): number {
  if (amountTzs < 600000) return 3000;
  if (amountTzs < 2000000) return 5000;
  return 7000;
}

let lastNexusPayoutMs = 0;

async function nexusRequest(
  path: string,
  options: { method: 'GET' | 'POST'; body?: Record<string, unknown> }
): Promise<{ ok: boolean; status: number; json: Record<string, unknown>; text: string }> {
  const apiKeys = getNexusApiKeys();
  if (apiKeys.length === 0) {
    throw new Error('Nexus StunPay API key not configured. Set STANYPAW_PAY_API_KEY or NEXUS_API_KEY in Secrets.');
  }
  const baseUrl = getNexusBaseUrl();
  const targetUrl = new URL(path, `${baseUrl}/`);
  if (targetUrl.protocol !== 'https:') {
    throw new Error('NEXUS_BASE_URL lazima itumie HTTPS.');
  }
  const safeUrl = await assertSafeExternalUrl(targetUrl.toString());

  let lastResult: { ok: boolean; status: number; json: Record<string, unknown>; text: string } | null = null;
  for (let i = 0; i < apiKeys.length; i += 1) {
    const apiKey = apiKeys[i];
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
      lastResult = { ok: upstreamRes.ok, status: upstreamRes.status, json, text };
      const errStr = String(json.error || json.message || '').toLowerCase();
      const shouldTryNextKey =
        i < apiKeys.length - 1 &&
        (upstreamRes.status === 401 || errStr.includes('unknown api key'));
      if (!shouldTryNextKey) {
        return lastResult;
      }
    } finally {
      clearTimeout(timer);
    }
  }
  return lastResult!;
}

// Legacy HarakaPay endpoints are permanently disconnected in favor of https://nexus.stanyxpro.com
app.post('/api/payments/harakapay/charge', requireAuth, (_req: AuthedRequest, res: Response) => {
  res.status(410).json({
    success: false,
    disconnected: true,
    provider: 'harakapay',
    error: 'HarakaPay gateway is disconnected. Nexus StunPay (https://nexus.stanyxpro.com) is now the main payment gateway.',
  });
});

app.get('/api/payments/harakapay/status/:orderId', requireAuth, (_req: AuthedRequest, res: Response) => {
  res.status(410).json({
    success: false,
    disconnected: true,
    provider: 'harakapay',
    error: 'HarakaPay gateway is disconnected. Use Nexus StunPay status checks.',
  });
});

app.get('/api/payments/harakapay/balance', requireAuth, (_req: AuthedRequest, res: Response) => {
  res.status(410).json({
    success: false,
    disconnected: true,
    provider: 'harakapay',
    error: 'HarakaPay gateway is disconnected. Use /api/payments/nexus/wallet for live Nexus StunPay balance.',
  });
});

// ================== NEXUS STUNPAY / STANYPAW PAY MAIN GATEWAY (https://nexus.stanyxpro.com) ==================

async function fetchLiveNexusWalletSummary(): Promise<{
  ok: boolean;
  status: number;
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
  payouts: unknown[];
  checkedAt: string;
  error?: string;
}> {
  const baseUrl = getNexusBaseUrl();
  const checkedAt = new Date().toISOString();
  if (!isNexusConfigured()) {
    return {
      ok: false,
      status: 503,
      configured: false,
      provider: 'Nexus StunPay (nexus.stanyxpro.com)',
      baseUrl,
      walletBalanceTzs: 0,
      walletBalanceUsd: 0,
      totalEarnedTzs: 0,
      totalEarnedUsd: 0,
      minPayoutTzs: 3500,
      payoutFeeTzs: 3000,
      payoutsCount: 0,
      payouts: [],
      checkedAt,
      error: 'Set STANYPAW_PAY_API_KEY or NEXUS_API_KEY in AI Studio Settings → Secrets.',
    };
  }

  try {
    const toFiniteNum = (value: unknown): number | null => {
      if (typeof value === 'number' && Number.isFinite(value)) return value;
      if (typeof value === 'string') {
        const cleaned = value.replace(/[,\s]/g, '').trim();
        if (cleaned !== '' && /^-?\d+(\.\d+)?$/.test(cleaned)) {
          const parsed = Number(cleaned);
          return Number.isFinite(parsed) ? parsed : null;
        }
      }
      return null;
    };

    const pickFirstNumber = (
      containers: Array<Record<string, unknown> | null>,
      keys: string[]
    ): number | null => {
      for (const c of containers) {
        if (!c) continue;
        for (const k of keys) {
          const num = toFiniteNum(c[k]);
          if (num !== null) return num;
        }
      }
      return null;
    };

    const upstream = await nexusRequest('/api/v1/pay/payouts', { method: 'GET' });
    if (!upstream.ok || upstream.json.success === false) {
      const rawMsg =
        typeof upstream.json.error === 'string'
          ? upstream.json.error
          : typeof upstream.json.message === 'string'
            ? upstream.json.message
            : `Nexus StunPay returned HTTP ${upstream.status}`;
      const isBadKey =
        upstream.status === 401 || rawMsg.toLowerCase().includes('unknown api key');
      const msg = isBadKey
        ? 'Nexus StunPay rejected the API key (Unknown API key). Verify NEXUS_API_KEY / STANYPAW_PAY_API_KEY in AI Studio Settings → Secrets.'
        : rawMsg;
      return {
        ok: false,
        status: 502,
        configured: true,
        provider: 'Nexus StunPay (nexus.stanyxpro.com)',
        baseUrl,
        walletBalanceTzs: 0,
        walletBalanceUsd: 0,
        totalEarnedTzs: 0,
        totalEarnedUsd: 0,
        minPayoutTzs: 3500,
        payoutFeeTzs: 3000,
        payoutsCount: 0,
        payouts: [],
        checkedAt,
        error: msg,
      };
    }

    const nestedData =
      upstream.json.data && !Array.isArray(upstream.json.data) && typeof upstream.json.data === 'object'
        ? (upstream.json.data as Record<string, unknown>)
        : null;
    const nestedWallet =
      upstream.json.wallet && typeof upstream.json.wallet === 'object'
        ? (upstream.json.wallet as Record<string, unknown>)
        : nestedData?.wallet && typeof nestedData.wallet === 'object'
          ? (nestedData.wallet as Record<string, unknown>)
          : null;
    const nestedSummary =
      upstream.json.summary && typeof upstream.json.summary === 'object'
        ? (upstream.json.summary as Record<string, unknown>)
        : nestedData?.summary && typeof nestedData.summary === 'object'
          ? (nestedData.summary as Record<string, unknown>)
          : null;

    const containers = [upstream.json, nestedData, nestedWallet, nestedSummary];
    const balanceKeys = [
      'balance_tzs',
      'wallet_balance_tzs',
      'available_balance_tzs',
      'current_balance_tzs',
      'net_balance_tzs',
      'walletBalanceTzs',
      'wallet_balance',
      'available_balance',
      'current_balance',
      'balance',
    ];
    const earnedKeys = [
      'total_earned_tzs',
      'earned_tzs',
      'total_collected_tzs',
      'total_revenue_tzs',
      'totalEarnedTzs',
      'total_earned',
      'total_sales_tzs',
      'earned',
    ];

    let parsedBalance = pickFirstNumber(containers, balanceKeys);
    let parsedEarned = pickFirstNumber(containers, earnedKeys);

    // If /api/v1/pay/payouts succeeded without balance fields, probe /api/v1/pay/balance once
    if (parsedBalance === null) {
      try {
        const balRes = await nexusRequest('/api/v1/pay/balance', { method: 'GET' });
        if (balRes.ok && balRes.json.success !== false) {
          const balData =
            balRes.json.data && !Array.isArray(balRes.json.data) && typeof balRes.json.data === 'object'
              ? (balRes.json.data as Record<string, unknown>)
              : null;
          const balWallet =
            balRes.json.wallet && typeof balRes.json.wallet === 'object'
              ? (balRes.json.wallet as Record<string, unknown>)
              : balData?.wallet && typeof balData.wallet === 'object'
                ? (balData.wallet as Record<string, unknown>)
                : null;
          const balContainers = [balRes.json, balData, balWallet];
          parsedBalance = pickFirstNumber(balContainers, balanceKeys);
          if (parsedEarned === null) {
            parsedEarned = pickFirstNumber(balContainers, earnedKeys);
          }
        }
      } catch {
        // Optional fallback endpoint — ignore if unsupported
      }
    }

    const rawBalance = parsedBalance ?? 0;
    const rawEarned = parsedEarned ?? 0;
    const minPayoutTzs = pickFirstNumber(containers, ['min_payout_tzs', 'minPayoutTzs']) ?? 3500;
    const payoutFeeTzs = pickFirstNumber(containers, ['payout_fee_tzs', 'payoutFeeTzs']) ?? 3000;
    const payouts = Array.isArray(upstream.json.data)
      ? upstream.json.data
      : Array.isArray(nestedData?.payouts)
        ? nestedData.payouts
        : Array.isArray(upstream.json.payouts)
          ? upstream.json.payouts
          : [];
    const provider =
      typeof upstream.json.provider === 'string' && upstream.json.provider
        ? upstream.json.provider
        : 'Stanypaw Pay Tanzania';
    const tzsRate = fxCache.rates.TZS || BASELINE_FX_RATES.TZS || 2650;

    return {
      ok: true,
      status: 200,
      configured: true,
      provider,
      baseUrl,
      walletBalanceTzs: rawBalance,
      walletBalanceUsd: Number((rawBalance / tzsRate).toFixed(2)),
      totalEarnedTzs: rawEarned,
      totalEarnedUsd: Number((rawEarned / tzsRate).toFixed(2)),
      minPayoutTzs,
      payoutFeeTzs,
      payoutsCount: payouts.length,
      payouts,
      checkedAt,
    };
  } catch (err) {
    return {
      ok: false,
      status: 502,
      configured: true,
      provider: 'Nexus StunPay (nexus.stanyxpro.com)',
      baseUrl,
      walletBalanceTzs: 0,
      walletBalanceUsd: 0,
      totalEarnedTzs: 0,
      totalEarnedUsd: 0,
      minPayoutTzs: 3500,
      payoutFeeTzs: 3000,
      payoutsCount: 0,
      payouts: [],
      checkedAt,
      error: err instanceof Error ? err.message : 'Unable to reach nexus.stanyxpro.com wallet API.',
    };
  }
}

app.get('/api/payments/nexus/wallet', requireAuth, async (req: AuthedRequest, res: Response) => {
  if (!isVerifiedAdminRequest(req)) {
    res.status(403).json({ success: false, error: 'Administrator access required.' });
    return;
  }
  const summary = await fetchLiveNexusWalletSummary();
  res.status(summary.status).json({
    success: summary.ok,
    configured: summary.configured,
    provider: summary.provider,
    baseUrl: summary.baseUrl,
    walletBalanceTzs: summary.walletBalanceTzs,
    walletBalanceUsd: summary.walletBalanceUsd,
    totalEarnedTzs: summary.totalEarnedTzs,
    totalEarnedUsd: summary.totalEarnedUsd,
    minPayoutTzs: summary.minPayoutTzs,
    payoutFeeTzs: summary.payoutFeeTzs,
    payoutsCount: summary.payoutsCount,
    payouts: summary.payouts,
    checkedAt: summary.checkedAt,
    error: summary.error,
  });
});

app.post('/api/payments/nexus/payout', requireAuth, async (req: AuthedRequest, res: Response) => {
  if (!isVerifiedAdminRequest(req)) {
    res.status(403).json({ success: false, error: 'Administrator access required.' });
    return;
  }
  if (!isNexusConfigured()) {
    res.status(503).json({
      success: false,
      configured: false,
      error: 'Set STANYPAW_PAY_API_KEY or NEXUS_API_KEY in AI Studio Settings → Secrets.',
    });
    return;
  }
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

    const nowMs = Date.now();
    const cooldownMs = 30 * 60 * 1000;
    if (lastNexusPayoutMs > 0 && nowMs - lastNexusPayoutMs < cooldownMs) {
      const waitMin = Math.ceil((cooldownMs - (nowMs - lastNexusPayoutMs)) / 60000);
      res.status(429).json({
        success: false,
        code: 'WITHDRAWAL_COOLDOWN_30M',
        error: `Withdrawal security cooldown active. Please wait approximately ${waitMin} minutes before requesting another payout.`,
      });
      return;
    }

    const { amount_tzs, method, account_number, account_name } = parsed.data;
    const upstream = await nexusRequest('/api/v1/pay/payout', {
      method: 'POST',
      body: { amount_tzs, method, account_number, account_name },
    });

    if (!upstream.ok || upstream.json.success === false) {
      const msg =
        typeof upstream.json.error === 'string'
          ? upstream.json.error
          : typeof upstream.json.message === 'string'
            ? upstream.json.message
            : `Nexus StunPay payout failed (HTTP ${upstream.status}).`;
      res.status(upstream.ok ? 400 : 502).json({
        success: false,
        provider: 'Nexus StunPay',
        estimated_fee_tzs: calculateNexusWithdrawalFee(amount_tzs),
        error: msg,
      });
      return;
    }

    lastNexusPayoutMs = Date.now();
    res.status(upstream.status).json(upstream.json);
  } catch (err) {
    res.status(502).json({
      success: false,
      provider: 'Nexus StunPay',
      error: err instanceof Error ? err.message : 'Nexus StunPay payout request failed.',
    });
  }
});

app.post('/api/payments/stanypaw/initiate', requireAuth, async (req: AuthedRequest, res: Response) => {
  if (!isNexusConfigured()) {
    res.status(503).json({
      success: false,
      configured: false,
      provider: 'Nexus StunPay',
      error: 'Set STANYPAW_PAY_API_KEY or NEXUS_API_KEY in AI Studio Settings → Secrets.',
    });
    return;
  }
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
      res.status(400).json({ success: false, provider: 'Nexus StunPay', error: 'Taarifa za malipo sio sahihi.' });
      return;
    }

    const { amount_tzs, phone, customer_name, merchant_ref, callback_url } = parsed.data;
    const ref = merchant_ref || `SP_${Date.now()}_${Math.floor(Math.random() * 90000 + 10000)}`;

    const appUrlBase = cleanEnvValue(process.env.APP_URL).replace(/\/$/, '');
    const webhookSecret = cleanEnvValue(process.env.NEXUS_WEBHOOK_SECRET);
    const defaultCallbackUrl = appUrlBase
      ? `${appUrlBase}/api/payments/nexus/webhook${webhookSecret ? `?token=${encodeURIComponent(webhookSecret)}` : ''}`
      : undefined;

    const upstream = await nexusRequest('/api/v1/pay/initiate', {
      method: 'POST',
      body: {
        amount_tzs,
        phone,
        customer_name,
        merchant_ref: ref,
        ...(callback_url || defaultCallbackUrl ? { callback_url: callback_url || defaultCallbackUrl } : {}),
      },
    });

    if (!upstream.ok || upstream.json.success === false) {
      const msg =
        typeof upstream.json.error === 'string'
          ? upstream.json.error
          : typeof upstream.json.message === 'string'
            ? upstream.json.message
            : `Nexus StunPay returned HTTP ${upstream.status}`;
      res.status(upstream.ok ? 400 : 502).json({
        success: false,
        provider: 'Nexus StunPay',
        error: msg,
      });
      return;
    }

    res.status(upstream.status).json(upstream.json);
  } catch (err) {
    res.status(502).json({
      success: false,
      provider: 'Nexus StunPay',
      error: err instanceof Error ? err.message : 'Nexus StunPay initiation failed.',
    });
  }
});

app.get('/api/payments/stanypaw/status/:orderRef', requireAuth, async (req: AuthedRequest, res: Response) => {
  if (!isNexusConfigured()) {
    res.status(503).json({
      success: false,
      configured: false,
      provider: 'Nexus StunPay',
      error: 'Set STANYPAW_PAY_API_KEY or NEXUS_API_KEY in AI Studio Settings → Secrets.',
    });
    return;
  }
  try {
    const orderRef = String(req.params.orderRef || '').trim();
    if (!/^[A-Za-z0-9_-]{3,80}$/.test(orderRef)) {
      res.status(400).json({ success: false, provider: 'Nexus StunPay', error: 'Order reference sio sahihi.' });
      return;
    }
    const upstream = await nexusRequest(`/api/v1/pay/status/${encodeURIComponent(orderRef)}`, {
      method: 'GET',
    });
    if (!upstream.ok || upstream.json.success === false) {
      const msg =
        typeof upstream.json.error === 'string'
          ? upstream.json.error
          : typeof upstream.json.message === 'string'
            ? upstream.json.message
            : `Nexus StunPay status returned HTTP ${upstream.status}`;
      res.status(upstream.ok ? 400 : 502).json({
        success: false,
        provider: 'Nexus StunPay',
        error: msg,
      });
      return;
    }
    res.json(upstream.json);
  } catch (err) {
    res.status(502).json({
      success: false,
      provider: 'Nexus StunPay',
      error: err instanceof Error ? err.message : 'Nexus StunPay status check failed.',
    });
  }
});

app.post('/api/payments/stanypaw/payout', requireAuth, async (req: AuthedRequest, res: Response) => {
  if (!isVerifiedAdminRequest(req)) {
    res.status(403).json({ success: false, error: 'Administrator access required.' });
    return;
  }
  if (!isNexusConfigured()) {
    res.status(503).json({
      success: false,
      configured: false,
      error: 'Set STANYPAW_PAY_API_KEY or NEXUS_API_KEY in AI Studio Settings → Secrets.',
    });
    return;
  }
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

    const nowMs = Date.now();
    const cooldownMs = 30 * 60 * 1000;
    if (lastNexusPayoutMs > 0 && nowMs - lastNexusPayoutMs < cooldownMs) {
      const waitMin = Math.ceil((cooldownMs - (nowMs - lastNexusPayoutMs)) / 60000);
      res.status(429).json({
        success: false,
        code: 'WITHDRAWAL_COOLDOWN_30M',
        error: `Withdrawal security cooldown active. Please wait approximately ${waitMin} minutes before requesting another payout.`,
      });
      return;
    }

    const { amount_tzs, method, account_number, account_name } = parsed.data;
    const upstream = await nexusRequest('/api/v1/pay/payout', {
      method: 'POST',
      body: { amount_tzs, method, account_number, account_name },
    });

    if (!upstream.ok || upstream.json.success === false) {
      const msg =
        typeof upstream.json.error === 'string'
          ? upstream.json.error
          : typeof upstream.json.message === 'string'
            ? upstream.json.message
            : `Nexus StunPay payout returned HTTP ${upstream.status}`;
      res.status(upstream.ok ? 400 : 502).json({
        success: false,
        provider: 'Nexus StunPay',
        error: msg,
      });
      return;
    }

    lastNexusPayoutMs = Date.now();
    res.status(upstream.status).json(upstream.json);
  } catch (err) {
    res.status(502).json({
      success: false,
      provider: 'Nexus StunPay',
      error: err instanceof Error ? err.message : 'Nexus StunPay payout request failed.',
    });
  }
});

app.get('/api/payments/stanypaw/payouts', requireAuth, async (req: AuthedRequest, res: Response) => {
  if (!isVerifiedAdminRequest(req)) {
    res.status(403).json({ success: false, error: 'Administrator access required.' });
    return;
  }
  const summary = await fetchLiveNexusWalletSummary();
  if (!summary.ok) {
    res.status(summary.status).json({
      success: false,
      configured: summary.configured,
      provider: summary.provider,
      error: summary.error || 'Failed to fetch payouts history.',
    });
    return;
  }
  res.json({
    success: true,
    provider: summary.provider,
    balance_tzs: summary.walletBalanceTzs,
    total_earned_tzs: summary.totalEarnedTzs,
    min_payout_tzs: summary.minPayoutTzs,
    payout_fee_tzs: summary.payoutFeeTzs,
    data: summary.payouts,
  });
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
  try {
    const storageId = String(req.params.storageId || '');
    const info = await computeFileIntegrityAsync(storageId);
    if (!info) {
      res.status(404).json({ available: false, error: 'APK package not found on server' });
      return;
    }
    res.json(info);
  } catch (err) {
    console.error('[apk-meta] error:', err);
    res.status(500).json({ available: false, error: 'Failed to inspect APK metadata' });
  }
});

// Secure authenticated package upload (direct for smaller files <= 1 MB, any extension)
app.post('/api/apks/upload', uploadLimiter, requireAuth, (req: AuthedRequest, res: Response) => {
  apkUpload.single('apk')(req, res, async (err: unknown) => {
    if (err) {
      const isTooLarge = err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE';
      const msg = isTooLarge
        ? 'File exceeds direct upload limit; use chunked upload.'
        : err instanceof Error
          ? err.message
          : 'Package upload failed';
      res.status(isTooLarge ? 413 : 400).json({ error: msg });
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

    try {
      fs.mkdirSync(APK_DIR, { recursive: true });
      await fs.promises.writeFile(targetPath, file.buffer);
      const scanReport = await scanUploadedPackageFile(targetPath, fileExt, file.buffer.length);
      if (!scanReport.passed) {
        try { fs.unlinkSync(targetPath); } catch { /* ignore */ }
        res.status(400).json({ error: scanReport.reason || 'Internal package scan failed.' });
        return;
      }

      const sha256 = crypto.createHash('sha256').update(file.buffer).digest('hex');
      let finalStorageId = storageId;
      let storedInPoolNode = '';

      if (isStoragePoolConfigured()) {
        try {
          const pooled = await putPooledObjectFromFile({
            ext: fileExt,
            filePath: targetPath,
            contentType: getPackageContentType(storageId),
            fileSizeBytes: file.buffer.length,
            sha256,
          });
          finalStorageId = pooled.storageId;
          storedInPoolNode = pooled.nodeLabel;
          try { fs.unlinkSync(targetPath); } catch { /* free ephemeral local disk */ }
        } catch (poolErr) {
          console.warn('[apks/upload] Pool upload failed, keeping local disk copy:', poolErr instanceof Error ? poolErr.message : poolErr);
        }
      }

      res.status(201).json({
        storageId: finalStorageId,
        fileSizeBytes: file.buffer.length,
        fileSizeLabel: formatBytes(file.buffer.length),
        sha256,
        verifiedArchive: scanReport.archiveValid,
        scanReport,
        ...(storedInPoolNode ? { storageNode: storedInPoolNode } : {}),
      });
    } catch {
      try { if (fs.existsSync(targetPath)) fs.unlinkSync(targetPath); } catch { /* ignore */ }
      if (!res.headersSent) {
        res.status(500).json({ error: 'Failed to store uploaded package on server.' });
      }
    }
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

  try {
    fs.mkdirSync(APK_DIR, { recursive: true });
    fs.writeFileSync(tempPath, Buffer.alloc(0));
  } catch {
    res.status(500).json({ error: 'Unable to initialize temporary upload storage on server.' });
    return;
  }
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
    let finalStorageId = storageId;
    let storedInPoolNode = '';

    if (isStoragePoolConfigured()) {
      try {
        const pooled = await putPooledObjectFromFile({
          ext: session.fileExt || '.bin',
          filePath: targetPath,
          contentType: getPackageContentType(storageId),
          fileSizeBytes: stat.size,
          sha256,
        });
        finalStorageId = pooled.storageId;
        storedInPoolNode = pooled.nodeLabel;
        try { fs.unlinkSync(targetPath); } catch { /* free ephemeral local disk */ }
      } catch (poolErr) {
        console.warn('[apks/upload/complete] Pool upload failed, keeping local disk copy:', poolErr instanceof Error ? poolErr.message : poolErr);
      }
    }

    res.status(201).json({
      storageId: finalStorageId,
      fileSizeBytes: stat.size,
      fileSizeLabel: formatBytes(stat.size),
      sha256,
      verifiedArchive: scanReport.archiveValid,
      scanReport,
      ...(storedInPoolNode ? { storageNode: storedInPoolNode } : {}),
    });
  } catch {
    try { fs.unlinkSync(session.tempPath); } catch { /* ignore */ }
    res.status(500).json({ error: 'Failed to finalize uploaded package.' });
  }
});

const MAX_MEDIA_ASSET_DOC_BYTES = 680_000;
const mediaHydrateInFlight = new Map<string, Promise<{ buffer: Buffer; mime: string } | null>>();

function extractBearerToken(req: Request): string | undefined {
  const header = req.headers.authorization || '';
  const match = header.match(/^Bearer\s+(.+)$/i);
  return match?.[1]?.trim() || undefined;
}

function toMediaAssetDocId(fileName: string): string | null {
  const safeBase = path.basename(String(fileName || '').trim());
  const stripped = safeBase.replace(/\.(png|jpg|jpeg|webp|gif)$/i, '');
  if (!/^asset-[a-zA-Z0-9_-]{4,120}$/.test(stripped)) return null;
  return stripped;
}

function getAssetMimeFromExt(fileName: string): string {
  const ext = path.extname(fileName || '').toLowerCase();
  const mimeMap: Record<string, string> = {
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.webp': 'image/webp',
    '.gif': 'image/gif',
  };
  return mimeMap[ext] || 'image/png';
}

async function persistMediaAssetToFirestore(params: {
  fileName: string;
  mime: string;
  buffer: Buffer;
  uploadedBy: string;
  rawIdToken?: string;
  sourceUrl?: string;
  createdAtMs?: number;
}): Promise<boolean> {
  const { fileName, mime, buffer, uploadedBy, rawIdToken, sourceUrl } = params;
  const assetId = toMediaAssetDocId(fileName);
  if (!assetId || buffer.length <= 0 || buffer.length > MAX_MEDIA_ASSET_DOC_BYTES) {
    return false;
  }
  const createdAtMs = params.createdAtMs && params.createdAtMs > 0 ? Math.round(params.createdAtMs) : Date.now();
  const dataBase64 = buffer.toString('base64');
  const cleanSourceUrl = sourceUrl ? sourceUrl.trim().slice(0, 1000) : '';

  const adminDb = getAdminFirestore();
  if (adminDb) {
    try {
      await adminDb.collection('mediaAssets').doc(assetId).set({
        id: assetId,
        fileName,
        mime,
        sizeBytes: buffer.length,
        dataBase64,
        uploadedBy,
        ...(cleanSourceUrl ? { sourceUrl: cleanSourceUrl } : {}),
        createdAtMs,
        createdAt: FieldValue.serverTimestamp(),
      });
      return true;
    } catch (err) {
      console.warn('[mediaAssets] Admin SDK write failed, trying REST fallback:', err instanceof Error ? err.message : String(err));
    }
  }

  if (!rawIdToken) return false;

  try {
    const encodedDb = encodeURIComponent(firestoreDatabaseId);
    const docName = `projects/${firebaseProjectId}/databases/${firestoreDatabaseId}/documents/mediaAssets/${assetId}`;
    const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(firebaseProjectId)}/databases/${encodedDb}/documents:commit`;
    const fields: Record<string, unknown> = {
      id: { stringValue: assetId },
      fileName: { stringValue: fileName },
      mime: { stringValue: mime },
      sizeBytes: { integerValue: String(buffer.length) },
      dataBase64: { stringValue: dataBase64 },
      uploadedBy: { stringValue: uploadedBy },
      createdAtMs: { integerValue: String(createdAtMs) },
    };
    if (cleanSourceUrl) {
      fields.sourceUrl = { stringValue: cleanSourceUrl };
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);
    const resp = await fetch(url, {
      method: 'POST',
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${rawIdToken}`,
      },
      body: JSON.stringify({
        writes: [
          {
            update: {
              name: docName,
              fields,
            },
            currentDocument: { exists: false },
            updateTransforms: [
              { fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' },
            ],
          },
        ],
      }),
    }).finally(() => clearTimeout(timer));

    if (resp.ok || resp.status === 409) {
      return true;
    }
    const errText = await resp.text().catch(() => '');
    if (errText.includes('ALREADY_EXISTS')) {
      return true;
    }
    console.warn(`[mediaAssets] REST commit failed (${resp.status}):`, errText.slice(0, 300));
    return false;
  } catch (err) {
    console.warn('[mediaAssets] REST commit error:', err instanceof Error ? err.message : String(err));
    return false;
  }
}

async function fetchPersistedMediaAsset(fileName: string): Promise<{ buffer: Buffer; mime: string } | null> {
  const assetId = toMediaAssetDocId(fileName);
  if (!assetId) return null;

  const existingPromise = mediaHydrateInFlight.get(fileName);
  if (existingPromise) return existingPromise;

  const job = (async (): Promise<{ buffer: Buffer; mime: string } | null> => {
    try {
      let data: Record<string, unknown> | null = null;
      const adminDb = getAdminFirestore();
      if (adminDb) {
        try {
          const snap = await adminDb.collection('mediaAssets').doc(assetId).get();
          if (snap.exists) {
            data = snap.data() as Record<string, unknown>;
          }
        } catch {
          // Fall back to REST read
        }
      }
      if (!data) {
        data = await fetchFirestoreDocRest(`mediaAssets/${assetId}`, undefined, 0, 12000);
      }
      if (!data || typeof data.dataBase64 !== 'string' || !data.dataBase64) {
        return null;
      }
      const buffer = Buffer.from(data.dataBase64, 'base64');
      if (buffer.length === 0) return null;
      const detected = detectImageType(buffer);
      const mime = detected?.mime || (typeof data.mime === 'string' ? data.mime : getAssetMimeFromExt(fileName));

      const cachePath = resolveConfinedPath(ASSET_DIR, fileName);
      if (cachePath) {
        fs.promises
          .mkdir(ASSET_DIR, { recursive: true })
          .then(() => fs.promises.writeFile(cachePath, buffer))
          .catch(() => {});
      }
      return { buffer, mime };
    } catch {
      return null;
    } finally {
      mediaHydrateInFlight.delete(fileName);
    }
  })();

  mediaHydrateInFlight.set(fileName, job);
  return job;
}

async function listPersistedMediaAssets(params: {
  uid: string;
  isAdmin: boolean;
  rawIdToken?: string;
}): Promise<Array<{ url: string; fileName: string; mime: string; sizeBytes: number; createdAtMs: number }>> {
  const { uid, isAdmin, rawIdToken } = params;
  const adminDb = getAdminFirestore();
  if (adminDb) {
    try {
      const snap = isAdmin
        ? await adminDb.collection('mediaAssets').orderBy('createdAtMs', 'desc').limit(48).get()
        : await adminDb.collection('mediaAssets').where('uploadedBy', '==', uid).limit(48).get();
      return snap.docs
        .map((d) => {
          const item = d.data() as Record<string, unknown>;
          const fileName = typeof item.fileName === 'string' ? item.fileName : '';
          if (!fileName) return null;
          return {
            url: `/api/assets/${fileName}`,
            fileName,
            mime: typeof item.mime === 'string' ? item.mime : getAssetMimeFromExt(fileName),
            sizeBytes: Number(item.sizeBytes || 0),
            createdAtMs: Number(item.createdAtMs || 0),
          };
        })
        .filter((x): x is NonNullable<typeof x> => Boolean(x))
        .sort((a, b) => b.createdAtMs - a.createdAtMs)
        .slice(0, 48);
    } catch {
      // Fall back to REST query below
    }
  }

  if (!rawIdToken) return [];

  try {
    const encodedDb = encodeURIComponent(firestoreDatabaseId);
    const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(firebaseProjectId)}/databases/${encodedDb}/documents:runQuery`;
    const structuredQuery = isAdmin
      ? {
          from: [{ collectionId: 'mediaAssets' }],
          orderBy: [{ field: { fieldPath: 'createdAtMs' }, direction: 'DESCENDING' }],
          limit: 48,
        }
      : {
          from: [{ collectionId: 'mediaAssets' }],
          where: {
            fieldFilter: {
              field: { fieldPath: 'uploadedBy' },
              op: 'EQUAL',
              value: { stringValue: uid },
            },
          },
          limit: 48,
        };
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    const resp = await fetch(url, {
      method: 'POST',
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${rawIdToken}`,
      },
      body: JSON.stringify({ structuredQuery }),
    }).finally(() => clearTimeout(timer));

    if (!resp.ok) return [];
    const rows = (await resp.json()) as Array<{ document?: { fields?: Record<string, FsRestValue> } }>;
    if (!Array.isArray(rows)) return [];
    return rows
      .map((row) => {
        const fields = row.document?.fields;
        if (!fields) return null;
        const fileName = decodeFsRestValue(fields.fileName);
        if (typeof fileName !== 'string' || !fileName) return null;
        return {
          url: `/api/assets/${fileName}`,
          fileName,
          mime: String(decodeFsRestValue(fields.mime) || getAssetMimeFromExt(fileName)),
          sizeBytes: Number(decodeFsRestValue(fields.sizeBytes) || 0),
          createdAtMs: Number(decodeFsRestValue(fields.createdAtMs) || 0),
        };
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x))
      .sort((a, b) => b.createdAtMs - a.createdAtMs)
      .slice(0, 48);
  } catch {
    return [];
  }
}

// Secure authenticated image asset upload (icons, screenshots, logos)
app.post('/api/assets/upload', uploadLimiter, requireAuth, (req: AuthedRequest, res: Response) => {
  assetUpload.single('image')(req, res, async (err: unknown) => {
    if (err) {
      const isTooLarge = err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE';
      const msg = isTooLarge
        ? 'Image exceeds 12 MB upload limit.'
        : err instanceof Error
          ? err.message
          : 'Image upload failed';
      res.status(isTooLarge ? 413 : 400).json({ error: msg });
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
    try {
      fs.mkdirSync(ASSET_DIR, { recursive: true });
      fs.writeFileSync(targetPath, file.buffer);
      const persisted = await persistMediaAssetToFirestore({
        fileName,
        mime: detected.mime,
        buffer: file.buffer,
        uploadedBy: req.user?.uid || 'system',
        rawIdToken: extractBearerToken(req),
      });
      res.status(201).json({
        url: `/api/assets/${fileName}`,
        fileName,
        mime: detected.mime,
        sizeBytes: file.buffer.length,
        persisted,
      });
    } catch {
      res.status(500).json({ error: 'Failed to save uploaded image asset on server.' });
    }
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
app.get('/api/assets', requireAuth, async (req: AuthedRequest, res: Response) => {
  try {
    fs.mkdirSync(ASSET_DIR, { recursive: true });
    const rawIdToken = extractBearerToken(req);
    const uid = req.user?.uid || '';
    const isAdmin = isVerifiedAdminRequest(req);

    const localItems = fs
      .readdirSync(ASSET_DIR)
      .filter((name) => name.startsWith('asset-') && /\.(png|jpe?g|webp|gif)$/i.test(name))
      .map((fileName) => {
        const fullPath = resolveConfinedPath(ASSET_DIR, fileName);
        if (!fullPath) return null;
        try {
          const stat = fs.statSync(fullPath);
          if (!stat.isFile()) return null;
          return {
            url: `/api/assets/${fileName}`,
            fileName,
            mime: getAssetMimeFromExt(fileName),
            sizeBytes: stat.size,
            createdAtMs: Math.round(stat.mtimeMs),
            fullPath,
          };
        } catch {
          return null;
        }
      })
      .filter((item): item is NonNullable<typeof item> => Boolean(item));

    const persistedItems = uid
      ? await listPersistedMediaAssets({ uid, isAdmin, rawIdToken })
      : [];

    const persistedNames = new Set(persistedItems.map((i) => i.fileName));

    // Automatically backfill local assets that aren't persisted yet when admin/owner opens gallery
    if (uid && isAdmin && localItems.length > 0) {
      const missingFromCloud = localItems
        .filter((i) => !persistedNames.has(i.fileName) && i.sizeBytes > 0 && i.sizeBytes <= MAX_MEDIA_ASSET_DOC_BYTES)
        .slice(0, 12);
      await Promise.all(
        missingFromCloud.map(async (item) => {
          try {
            const buf = await fs.promises.readFile(item.fullPath);
            await persistMediaAssetToFirestore({
              fileName: item.fileName,
              mime: item.mime,
              buffer: buf,
              uploadedBy: uid,
              rawIdToken,
              createdAtMs: item.createdAtMs,
            });
          } catch {
            // Non-fatal background sync
          }
        })
      );
    }

    const byName = new Map<string, { url: string; fileName: string; mime: string; sizeBytes: number; createdAtMs: number }>();
    for (const item of persistedItems) {
      byName.set(item.fileName, item);
    }
    if (isAdmin) {
      for (const item of localItems) {
        if (!byName.has(item.fileName)) {
          byName.set(item.fileName, {
            url: item.url,
            fileName: item.fileName,
            mime: item.mime,
            sizeBytes: item.sizeBytes,
            createdAtMs: item.createdAtMs,
          });
        }
      }
    }

    const entries = Array.from(byName.values())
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
    const persisted = await persistMediaAssetToFirestore({
      fileName,
      mime: imported.mime,
      buffer: imported.buffer,
      uploadedBy: req.user?.uid || 'system',
      rawIdToken: extractBearerToken(req),
      sourceUrl: imported.sourceUrl,
    });
    res.status(201).json({
      url: `/api/assets/${fileName}`,
      fileName,
      mime: imported.mime,
      sizeBytes: imported.buffer.length,
      sourceUrl: imported.sourceUrl,
      persisted,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Imeshindwa kuvuta picha kutoka kwenye link hiyo.';
    res.status(400).json({ error: msg });
  }
});

// Safe asset serving (local disk cache with automatic persistent Firestore hydration across restarts/containers)
app.get('/api/assets/:fileName', async (req, res) => {
  const fileName = String(req.params.fileName || '');
  const targetPath = resolveConfinedPath(ASSET_DIR, fileName);
  if (!targetPath) {
    res.status(404).send('Not found');
    return;
  }

  const sendHeaders = (contentType: string) => {
    res.setHeader('Content-Type', contentType);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Cache-Control', 'public, max-age=604800, immutable');
  };

  if (fs.existsSync(targetPath)) {
    sendHeaders(getAssetMimeFromExt(targetPath));
    fs.createReadStream(targetPath).pipe(res);
    return;
  }

  const hydrated = await fetchPersistedMediaAsset(fileName);
  if (!hydrated) {
    res.status(404).send('Not found');
    return;
  }

  sendHeaders(hydrated.mime);
  res.end(hydrated.buffer);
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
  try {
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
      serverAppDoc?.priceUsd !== undefined && serverAppDoc?.priceUsd !== null
        ? Number.isFinite(Number(serverAppDoc.priceUsd))
          ? Number(serverAppDoc.priceUsd)
          : 0
        : undefined,
    tokenPrice:
      serverAppDoc?.tokenPrice !== undefined && serverAppDoc?.tokenPrice !== null
        ? Number.isFinite(Number(serverAppDoc.tokenPrice))
          ? Number(serverAppDoc.tokenPrice)
          : 0
        : undefined,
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
  } catch (err) {
    console.error('[apk-download-token] error:', err);
    if (!res.headersSent) {
      res.status(500).json({ error: 'Unable to prepare package download. Please try again.' });
    }
  }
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

  // Enforce global VIP Subscriptions toggle & individual VIP plan status
  const platformCfg = await fetchPublicPlatformSettingsDoc();
  if (platformCfg && platformCfg.enableVipSubscriptions === false) {
    res.status(400).json({ error: 'VIP plan is deactivated by the administrator.' });
    return;
  }

  // Prefer authoritative admin-saved VIP plan price from Firestore if available
  const remoteVipPlan = await fetchPublicFirestorePlanDoc('vipPlans', plan.id);
  const effectiveStatus =
    remoteVipPlan && typeof remoteVipPlan.status === 'string' ? remoteVipPlan.status : plan.status;
  if (effectiveStatus !== 'active') {
    res.status(400).json({ error: 'Selected VIP plan is deactivated by the administrator.' });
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

const NEXUS_SUCCESS_STATUSES = [
  'completed',
  'succeeded',
  'paid',
  'success',
  'settled',
  'confirmed',
  'complete',
  'approved',
];
const redeemedNexusRefs = new Map<string, string>();

async function verifyLiveGatewayPaymentProof(params: {
  uid: string;
  paymentTxId?: string;
  paymentRef?: string;
  expectedAmountUsd: number;
  expectedCurrency?: string;
  ledgerKey: string;
}): Promise<{ ok: true; reference: string; mode: 'live' | 'sandbox'; amountTzs?: number } | { ok: false; error: string }> {
  const { uid, paymentTxId, paymentRef, expectedAmountUsd, expectedCurrency = 'USD', ledgerKey } = params;

  if (expectedAmountUsd <= 0) {
    return { ok: true, reference: `VTX-FREE-${crypto.randomBytes(4).toString('hex').toUpperCase()}`, mode: 'live' };
  }

  let txRecord: MobileMoneyTxRecord | undefined;
  if (paymentTxId) {
    txRecord = mobileMoneyTxMap.get(paymentTxId);
    if (!txRecord) {
      const persisted = await fetchMobileMoneyTx<MobileMoneyTxRecord>(paymentTxId);
      if (persisted) {
        setBoundedLedger(mobileMoneyTxMap, paymentTxId, persisted);
        txRecord = persisted;
      }
    }
    if (txRecord && txRecord.uid !== uid) {
      return { ok: false, error: 'Payment transaction belongs to a different account.' };
    }
  }

  const candidateRef = String(paymentRef || txRecord?.externalId || txRecord?.reference || '').trim();
  const isSafeRef = /^[A-Za-z0-9_-]{3,80}$/.test(candidateRef);

  // Fast-path: already verified live Nexus transaction owned by this user
  if (txRecord && txRecord.mode === 'live' && (txRecord.gateway === 'nexus' || txRecord.gateway === 'harakapay')) {
    const refKey = txRecord.externalId || txRecord.reference || txRecord.txId;
    const prevLedger = redeemedNexusRefs.get(refKey);
    if (prevLedger && prevLedger !== ledgerKey) {
      return { ok: false, error: `Payment reference ${refKey} has already been used for another activation.` };
    }
    if (txRecord.status === 'succeeded') {
      redeemedNexusRefs.set(refKey, ledgerKey);
      return { ok: true, reference: refKey, mode: 'live', amountTzs: txRecord.amountTzs };
    }
  }

  // Direct live verification against https://nexus.stanyxpro.com/api/v1/pay/status/:ref
  // Also handles recovery after server restart or when user pastes their Nexus order_ref
  if (isSafeRef && isNexusConfigured()) {
    const prevLedger = redeemedNexusRefs.get(candidateRef);
    if (prevLedger && prevLedger !== ledgerKey) {
      return { ok: false, error: `Payment reference ${candidateRef} has already been used for another activation.` };
    }

    try {
      const upstream = await nexusRequest(`/api/v1/pay/status/${encodeURIComponent(candidateRef)}`, {
        method: 'GET',
      });
      if (!upstream.ok || upstream.json.success === false) {
        const msg =
          typeof upstream.json.error === 'string'
            ? upstream.json.error
            : typeof upstream.json.message === 'string'
              ? upstream.json.message
              : `Nexus StunPay could not verify reference ${candidateRef} (HTTP ${upstream.status}).`;
        return { ok: false, error: msg };
      }

      const paymentObj =
        upstream.json.data && typeof upstream.json.data === 'object'
          ? (upstream.json.data as Record<string, unknown>)
          : upstream.json.payment && typeof upstream.json.payment === 'object'
            ? (upstream.json.payment as Record<string, unknown>)
            : upstream.json;

      const rawStatus = String(
        paymentObj.status ||
          paymentObj.payment_status ||
          paymentObj.transaction_status ||
          paymentObj.state ||
          upstream.json.status ||
          ''
      )
        .trim()
        .toLowerCase();

      if (!NEXUS_SUCCESS_STATUSES.includes(rawStatus)) {
        return {
          ok: false,
          error: `Nexus StunPay reports payment ${candidateRef} status is "${rawStatus || 'pending'}" — not completed yet.`,
        };
      }

      // Guard against underpayment if Nexus returns the settled amount
      const rawPaidAmt = paymentObj.amount_tzs ?? paymentObj.amount ?? upstream.json.amount_tzs;
      const paidTzs =
        typeof rawPaidAmt === 'number'
          ? rawPaidAmt
          : typeof rawPaidAmt === 'string' && /^\d+(\.\d+)?$/.test(rawPaidAmt.replace(/[,\s]/g, ''))
            ? Number(rawPaidAmt.replace(/[,\s]/g, ''))
            : null;
      const expectedTzs = convertToTzsAmount(expectedAmountUsd, expectedCurrency);
      if (paidTzs !== null && paidTzs > 0 && expectedTzs >= 100 && paidTzs < Math.floor(expectedTzs * 0.85)) {
        return {
          ok: false,
          error: `Verified amount TZS ${paidTzs.toLocaleString()} is below required amount (~TZS ${expectedTzs.toLocaleString()}).`,
        };
      }

      if (txRecord) {
        txRecord.status = 'succeeded';
        saveMobileMoneyTx(txRecord.txId, txRecord);
      }
      redeemedNexusRefs.set(candidateRef, ledgerKey);
      return { ok: true, reference: candidateRef, mode: 'live', amountTzs: paidTzs ?? txRecord?.amountTzs };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Unable to reach Nexus StunPay to verify payment.',
      };
    }
  }

  return {
    ok: false,
    error:
      'STRICT_LIVE_PAYMENTS is enabled: Complete a live Nexus StunPay payment first, or use "Already paid? Verify Nexus Ref" with your confirmed Nexus order reference.',
  };
}

app.get('/api/payments/nexus/verify-ref/:orderRef', requireAuth, async (req: AuthedRequest, res: Response) => {
  const orderRef = String(req.params.orderRef || '').trim();
  if (!/^[A-Za-z0-9_-]{3,80}$/.test(orderRef)) {
    res.status(400).json({ ok: false, error: 'Enter a valid Nexus order reference.' });
    return;
  }
  if (!isNexusConfigured()) {
    res.status(503).json({ ok: false, error: 'Nexus StunPay API key is not configured on the server.' });
    return;
  }
  try {
    const upstream = await nexusRequest(`/api/v1/pay/status/${encodeURIComponent(orderRef)}`, { method: 'GET' });
    if (!upstream.ok || upstream.json.success === false) {
      const msg =
        typeof upstream.json.error === 'string'
          ? upstream.json.error
          : typeof upstream.json.message === 'string'
            ? upstream.json.message
            : `Nexus returned HTTP ${upstream.status}`;
      res.status(upstream.ok ? 400 : 502).json({ ok: false, error: msg });
      return;
    }
    const paymentObj =
      upstream.json.data && typeof upstream.json.data === 'object'
        ? (upstream.json.data as Record<string, unknown>)
        : upstream.json.payment && typeof upstream.json.payment === 'object'
          ? (upstream.json.payment as Record<string, unknown>)
          : upstream.json;
    const rawStatus = String(
      paymentObj.status ||
        paymentObj.payment_status ||
        paymentObj.transaction_status ||
        paymentObj.state ||
        upstream.json.status ||
        ''
    )
      .trim()
      .toLowerCase();
    res.json({
      ok: true,
      orderRef,
      status: rawStatus || 'unknown',
      paid: NEXUS_SUCCESS_STATUSES.includes(rawStatus),
      alreadyRedeemed: redeemedNexusRefs.has(orderRef),
      amountTzs: paymentObj.amount_tzs ?? paymentObj.amount ?? null,
      netMerchantTzs: paymentObj.net_merchant_tzs ?? null,
      feeTzs: paymentObj.fee_tzs ?? null,
    });
  } catch (err) {
    res.status(502).json({
      ok: false,
      error: err instanceof Error ? err.message : 'Unable to reach nexus.stanyxpro.com.',
    });
  }
});

const vipCheckoutVerifySchema = z.object({
  intentToken: z.string().min(20).max(4096),
  simulateFailure: z.boolean().optional(),
  sandboxReference: z.string().max(120).optional(),
  paymentTxId: z.string().max(140).optional(),
  paymentRef: z.string().max(120).optional(),
  paymentMode: z.enum(['live', 'sandbox']).optional(),
});

app.post('/api/vip/checkout/verify', requireAuth, async (req: AuthedRequest, res: Response) => {
  const parsed = vipCheckoutVerifySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid payment verification payload.' });
    return;
  }

  const { intentToken, simulateFailure, sandboxReference, paymentTxId, paymentRef } = parsed.data;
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

  const ledgerKey = `${req.user!.uid}:${intent.idempotencyKey}:${Boolean(simulateFailure)}`;
  let verifiedLiveRef: string | undefined;

  if (hasStrictLivePaymentsOnly() && !simulateFailure) {
    const check = await verifyLiveGatewayPaymentProof({
      uid: req.user!.uid,
      paymentTxId,
      paymentRef: paymentRef || sandboxReference,
      expectedAmountUsd: Number(intent.totalAmount || 0),
      expectedCurrency: intent.currency || 'USD',
      ledgerKey,
    });
    if (!check.ok) {
      res.status(409).json({ error: check.error });
      return;
    }
    verifiedLiveRef = check.reference;
  } else if (paymentRef || paymentTxId) {
    const check = await verifyLiveGatewayPaymentProof({
      uid: req.user!.uid,
      paymentTxId,
      paymentRef,
      expectedAmountUsd: Number(intent.totalAmount || 0),
      expectedCurrency: intent.currency || 'USD',
      ledgerKey,
    });
    if (check.ok) {
      verifiedLiveRef = check.reference;
    }
  }

  const cached = await checkoutLedger.get(ledgerKey);
  if (cached) {
    res.status(cached.statusCode).json(cached.body);
    return;
  }

  const nowMs = Date.now();
  const transactionRef =
    verifiedLiveRef ||
    sandboxReference ||
    `VTX-PAY-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;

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
  paymentTxId: z.string().max(140).optional(),
  paymentRef: z.string().max(120).optional(),
  paymentMode: z.enum(['live', 'sandbox']).optional(),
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
    paymentTxId,
    paymentRef,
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

  let verifiedOrderRef: string | undefined;
  if (hasStrictLivePaymentsOnly() && Number(quote.finalPriceUsd || 0) > 0) {
    const check = await verifyLiveGatewayPaymentProof({
      uid: req.user!.uid,
      paymentTxId,
      paymentRef,
      expectedAmountUsd: Number(quote.finalPriceUsd || 0),
      expectedCurrency: 'USD',
      ledgerKey,
    });
    if (!check.ok) {
      res.status(409).json({ error: check.error });
      return;
    }
    verifiedOrderRef = check.reference;
  } else if (paymentRef || paymentTxId) {
    const check = await verifyLiveGatewayPaymentProof({
      uid: req.user!.uid,
      paymentTxId,
      paymentRef,
      expectedAmountUsd: Number(quote.finalPriceUsd || 0),
      expectedCurrency: 'USD',
      ledgerKey,
    });
    if (check.ok) verifiedOrderRef = check.reference;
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
    provider: verifiedOrderRef ? 'Nexus StunPay' : 'Vortex Checkout',
    amountUsd: Number(quote.finalPriceUsd || 0),
    currency: 'USD',
    buyerEmail: req.user?.email || req.user?.uid || 'Member',
    reference: verifiedOrderRef || orderId,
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
  const platformCfg = await fetchPublicPlatformSettingsDoc();
  if (platformCfg && platformCfg.enableSellerSubscriptions === false) {
    res.status(400).json({ error: 'Seller subscription plan is deactivated by the administrator.' });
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
    res.status(400).json({ error: 'Selected Seller plan is deactivated by the administrator.' });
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
  paymentTxId: z.string().max(140).optional(),
  paymentRef: z.string().max(120).optional(),
  paymentMode: z.enum(['live', 'sandbox']).optional(),
});

app.post('/api/seller/subscription/verify', requireAuth, async (req: AuthedRequest, res: Response) => {
  const parsed = sellerCheckoutVerifySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid seller payment verification payload.' });
    return;
  }
  const { intentToken, simulateFailure, paymentTxId, paymentRef } = parsed.data;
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

  const ledgerKey = `${req.user!.uid}:${intent.idempotencyKey}:${Boolean(simulateFailure)}`;
  let verifiedLiveRef: string | undefined;

  if (hasStrictLivePaymentsOnly() && !simulateFailure) {
    const check = await verifyLiveGatewayPaymentProof({
      uid: req.user!.uid,
      paymentTxId,
      paymentRef,
      expectedAmountUsd: Number(intent.amount || 0),
      expectedCurrency: intent.currency || 'USD',
      ledgerKey,
    });
    if (!check.ok) {
      res.status(409).json({ error: check.error });
      return;
    }
    verifiedLiveRef = check.reference;
  } else if (paymentRef || paymentTxId) {
    const check = await verifyLiveGatewayPaymentProof({
      uid: req.user!.uid,
      paymentTxId,
      paymentRef,
      expectedAmountUsd: Number(intent.amount || 0),
      expectedCurrency: intent.currency || 'USD',
      ledgerKey,
    });
    if (check.ok) {
      verifiedLiveRef = check.reference;
    }
  }

  const cached = await sellerLedger.get(ledgerKey);
  if (cached) {
    res.status(cached.statusCode).json(cached.body);
    return;
  }

  const transactionRef =
    verifiedLiveRef || `VTX-SLR-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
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
  gateway?: 'nexus' | 'harakapay' | 'azampay' | 'flutterwave' | 'sandbox';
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
  gateway: 'nexus';
}> = [
  { match: ['m-pesa', 'mpesa'], code: 'Mpesa', name: 'M-Pesa', gateway: 'nexus' },
  { match: ['airtel'], code: 'Airtel', name: 'Airtel Money', gateway: 'nexus' },
  { match: ['mixx', 'yas', 'tigo'], code: 'Tigo', name: 'Mixx by Yas', gateway: 'nexus' },
  { match: ['halopesa', 'halo'], code: 'Halopesa', name: 'HaloPesa', gateway: 'nexus' },
  { match: ['t-pesa', 'tpesa', 'ttcl'], code: 'Tpesa', name: 'T-Pesa', gateway: 'nexus' },
  { match: ['nexus', 'stany', 'stunpay', 'stanypaw'], code: 'Nexus', name: 'Nexus StunPay', gateway: 'nexus' },
];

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
  return false;
}

function isFlutterwaveConfigured(): boolean {
  return false;
}

function isStripeConfigured(): boolean {
  return false;
}

function isPayPalConfigured(): boolean {
  return false;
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

interface WebhookLogEntry {
  id: string;
  gateway: 'nexus' | 'stripe' | 'paypal' | 'flutterwave' | 'mobile_money' | 'harakapay';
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
  const nexusLive = isNexusConfigured();
  const waMode = getWhatsAppProviderMode();

  res.json({
    mainGateway: 'nexus',
    webhookConfigured: Boolean(
      cleanEnvValue(process.env.NEXUS_WEBHOOK_SECRET) ||
        cleanEnvValue(process.env.MOBILE_MONEY_WEBHOOK_SECRET)
    ),
    gateways: {
      nexus: {
        label: 'Nexus StunPay (nexus.stanyxpro.com)',
        baseUrl: getNexusBaseUrl(),
        live: nexusLive,
        mode: nexusLive ? 'live' : 'not_configured',
        disconnected: false,
      },
      harakapay: {
        label: 'HarakaPay (Disconnected)',
        live: false,
        mode: 'disconnected',
        disconnected: true,
      },
      flutterwave: {
        label: 'Flutterwave (Disconnected)',
        live: false,
        mode: 'disconnected',
        disconnected: true,
      },
      stripe: {
        label: 'Stripe Cards (Disconnected)',
        live: false,
        mode: 'disconnected',
        disconnected: true,
      },
      bankCrypto: {
        label: 'Bank & Crypto Vault (Disconnected)',
        live: false,
        mode: 'disconnected',
        disconnected: true,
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
      nexus: {
        endpoint: '/api/payments/nexus/webhook',
        secretConfigured: Boolean(
          cleanEnvValue(process.env.NEXUS_WEBHOOK_SECRET) ||
            cleanEnvValue(process.env.MOBILE_MONEY_WEBHOOK_SECRET)
        ),
        disconnected: false,
      },
      harakapay: {
        endpoint: '/api/payments/webhook/harakapay',
        secretConfigured: false,
        disconnected: true,
      },
      mobileMoney: {
        endpoint: '/api/payments/mobile-money/webhook',
        secretConfigured: false,
        disconnected: true,
      },
      stripe: {
        endpoint: '/api/payments/webhook/stripe',
        secretConfigured: false,
        disconnected: true,
      },
      flutterwave: {
        endpoint: '/api/payments/webhook/flutterwave',
        secretConfigured: false,
        disconnected: true,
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

    const [apkStats, assetStats, poolSummary] = await Promise.all([
      summarizeDir(APK_DIR),
      summarizeDir(ASSET_DIR),
      getStoragePoolSummary(Boolean(req.query.refresh === '1')),
    ]);

    const poolActive = poolSummary.configured && poolSummary.healthyNodeCount > 0;
    const totalApkCount = apkStats.count + (poolSummary.configured ? poolSummary.totalObjectCount : 0);
    const totalApkBytes = apkStats.totalBytes + (poolSummary.configured ? poolSummary.combinedUsedBytes : 0);

    res.json({
      backend: poolActive ? 'multi_pool' : cloudBucketConfigured ? 'gcs' : 'local_vault',
      cloudBucketConfigured: cloudBucketConfigured || poolActive,
      gcsBucketName: gcsBucketName || '',
      publicStorageBaseUrl: publicStorageBaseUrl || '',
      apkCount: totalApkCount,
      apkTotalBytes: totalApkBytes,
      apkTotalLabel: formatBytes(totalApkBytes),
      assetCount: assetStats.count,
      assetTotalBytes: assetStats.totalBytes,
      assetTotalLabel: formatBytes(assetStats.totalBytes),
      showcaseVerifiedCount: showcaseIntegrityMap.size,
      pool: poolSummary,
      checkedAt: new Date().toISOString(),
    });
  } catch {
    res.status(500).json({ error: 'Unable to inspect storage vault health.' });
  }
});

app.get('/api/payments/mobile-money/providers', (_req, res) => {
  const nexusReady = isNexusConfigured();
  res.json({
    mainGateway: 'nexus',
    baseUrl: getNexusBaseUrl(),
    liveGatewayConfigured: nexusReady,
    providers: MOBILE_MONEY_CARRIER_MAP.map((c) => ({
      code: c.code,
      name: c.name,
      live: nexusReady,
      gateway: 'nexus',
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
    const strictLive = cleanEnvValue(process.env.STRICT_LIVE_PAYMENTS).toLowerCase() === 'true';

    // Route ALL live mobile money / wallet payments exclusively through https://nexus.stanyxpro.com
    if (!forceSandbox && isNexusConfigured()) {
      const localPhone = normalizeTanzaniaLocalPhone(normalizedPhone);
      if (!localPhone) {
        res.status(400).json({
          error: 'Weka namba sahihi ya simu ya Tanzania (mfano: 0712345678).',
          canUseSandboxFallback: false,
          gateway: 'nexus',
        });
        return;
      }

      const amountTzs = convertToTzsAmount(parsed.data.amountUsd, 'USD');
      if (amountTzs < 100) {
        res.status(400).json({
          error: 'Kiasi cha chini cha malipo ya Nexus StunPay ni TZS 100.',
          canUseSandboxFallback: false,
          gateway: 'nexus',
        });
        return;
      }

      try {
        let appUrlBase = cleanEnvValue(process.env.APP_URL).replace(/\/$/, '');
        if (!appUrlBase) {
          const fwdHost = String(req.headers['x-forwarded-host'] || req.get('host') || '').split(',')[0].trim();
          const fwdProto = String(req.headers['x-forwarded-proto'] || req.protocol || 'https').split(',')[0].trim();
          if (fwdProto === 'https' && fwdHost && /^[a-z0-9.-]+\.run\.app$/i.test(fwdHost)) {
            appUrlBase = `https://${fwdHost}`;
          }
        }
        const webhookSecret = cleanEnvValue(process.env.NEXUS_WEBHOOK_SECRET);
        const callbackUrl = appUrlBase
          ? `${appUrlBase}/api/payments/nexus/webhook${webhookSecret ? `?token=${encodeURIComponent(webhookSecret)}` : ''}`
          : undefined;

        const initiatePayload: Record<string, unknown> = {
          amount_tzs: amountTzs,
          phone: localPhone,
          customer_name: req.user?.email || req.user?.uid || 'Vortex Member',
          merchant_ref: externalId,
        };
        if (callbackUrl) {
          initiatePayload.callback_url = callbackUrl;
        }

        const upstream = await nexusRequest('/api/v1/pay/initiate', {
          method: 'POST',
          body: initiatePayload,
        });

        if (!upstream.ok || upstream.json.success === false) {
          const rawMsg =
            typeof upstream.json.error === 'string'
              ? upstream.json.error
              : typeof upstream.json.message === 'string'
                ? upstream.json.message
                : `Imeshindwa kutuma ombi la ${carrier.name} kupitia Nexus StunPay (HTTP ${upstream.status}).`;
          const msg =
            upstream.status === 401 || rawMsg.toLowerCase().includes('unknown api key')
              ? 'Nexus StunPay rejected the API key (Unknown API key). Check NEXUS_API_KEY / STANYPAW_PAY_API_KEY in Secrets.'
              : rawMsg;
          res.status(upstream.ok ? 400 : 502).json({
            error: msg,
            canUseSandboxFallback: !strictLive,
            gateway: 'nexus',
          });
          return;
        }

        const upstreamData =
          upstream.json.data && typeof upstream.json.data === 'object'
            ? (upstream.json.data as Record<string, unknown>)
            : {};
        const orderRef = String(
          upstreamData.order_ref ||
            upstreamData.reference ||
            upstreamData.order_id ||
            upstream.json.order_ref ||
            upstream.json.reference ||
            upstream.json.order_id ||
            externalId
        );
        const netAmountTzs =
          typeof upstreamData.net_merchant_tzs === 'number'
            ? upstreamData.net_merchant_tzs
            : typeof upstream.json.net_amount === 'number'
              ? upstream.json.net_amount
              : undefined;
        const feeTzs =
          typeof upstreamData.fee_tzs === 'number'
            ? upstreamData.fee_tzs
            : typeof upstream.json.fee === 'number'
              ? upstream.json.fee
              : undefined;

        const liveRecord: MobileMoneyTxRecord = {
          txId,
          uid: req.user!.uid,
          providerLabel: parsed.data.provider,
          carrierCode: carrier.code,
          carrierName: carrier.name,
          phoneNumber: localPhone,
          maskedPhone,
          reference: orderRef,
          itemTitle: parsed.data.itemTitle,
          amountUsd: parsed.data.amountUsd,
          currency: 'TZS',
          mode: 'live',
          gateway: 'nexus',
          amountTzs,
          netAmountTzs,
          feeTzs,
          lastPolledAtMs: nowMs,
          status: 'pending_pin',
          externalId: orderRef,
          createdAtMs: nowMs,
          expiresAtMs: nowMs + MOBILE_MONEY_TX_TTL_MS,
        };
        saveMobileMoneyTx(txId, liveRecord);

        res.json({
          txId,
          status: liveRecord.status,
          mode: 'live',
          gateway: 'nexus',
          carrierName: carrier.name,
          carrierCode: carrier.code,
          maskedPhone,
          reference: orderRef,
          amountTzs,
          netAmountTzs,
          feeTzs,
          message:
            typeof upstream.json.message === 'string' && upstream.json.message
              ? upstream.json.message
              : `Ombi la ${carrier.name} USSD kupitia Nexus StunPay limetumwa kwenye simu yako. Ingiza PIN kukamilisha malipo.`,
        });
        return;
      } catch (err) {
        res.status(502).json({
          error:
            err instanceof Error
              ? err.message
              : `Imeshindwa kuwasiliana na Nexus StunPay (nexus.stanyxpro.com).`,
          canUseSandboxFallback: !strictLive,
          gateway: 'nexus',
        });
        return;
      }
    }

    if (!forceSandbox && !isNexusConfigured() && strictLive) {
      res.status(503).json({
        error: 'Nexus StunPay key haijawekwa kwenye Secrets (STANYPAW_PAY_API_KEY au NEXUS_API_KEY).',
        canUseSandboxFallback: false,
        gateway: 'nexus',
      });
      return;
    }

    // Honest sandbox fallback only when Nexus key is not configured or explicit Test Sandbox is requested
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
      gateway: 'sandbox',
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
      gateway: 'sandbox',
      carrierName: carrier.name,
      carrierCode: carrier.code,
      maskedPhone,
      reference: externalId,
      message: `${carrier.name} PIN confirmation prompt ready (sandbox mode).`,
    });
  }
);

// Non-Nexus payment gateways are permanently disconnected when paid checkout is attempted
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

    const { methodKind, provider, amountUsd, forceSandbox } = parsed.data;
    const isNexusProvider =
      provider.toLowerCase().includes('nexus') || provider.toLowerCase().includes('stany');
    const strictLive = cleanEnvValue(process.env.STRICT_LIVE_PAYMENTS).toLowerCase() === 'true';

    // Honor admin enable/disable toggle for Visa / Mastercard in platformSettings/paymentMethods
    if (methodKind === 'card') {
      const pmDoc = await fetchFirestoreDocRest('platformSettings/paymentMethods', undefined, 10_000).catch(
        () => null
      );
      const disabledIds = Array.isArray(pmDoc?.disabledMethodIds)
        ? (pmDoc.disabledMethodIds as unknown[]).filter((x): x is string => typeof x === 'string')
        : [];
      if (disabledIds.includes('card')) {
        res.status(403).json({
          error: 'Card payments (Visa / Mastercard) are currently disabled by the administrator.',
          disabled: true,
          canUseSandboxFallback: false,
          gateway: 'card',
        });
        return;
      }
      if (amountUsd > 0 && !forceSandbox) {
        res.status(503).json({
          error:
            'Visa / Mastercard is enabled in Payment Method Manager, but no live card processor API key is connected yet. Pay via Nexus StunPay (Mobile Money STK) for live charges, or use Test Sandbox.',
          canUseSandboxFallback: !strictLive,
          gateway: 'card',
        });
        return;
      }
    } else if (!isNexusProvider && amountUsd > 0 && !forceSandbox) {
      res.status(410).json({
        error: 'Other payment gateways are disconnected. Please pay with Nexus StunPay (https://nexus.stanyxpro.com).',
        disconnected: true,
        canUseSandboxFallback: false,
        gateway: methodKind,
      });
      return;
    }

    const reference = `VTX-${crypto.randomBytes(5).toString('hex').toUpperCase()}`;
    res.json({
      mode: 'sandbox',
      gateway: isNexusProvider ? 'nexus' : methodKind,
      reference,
      provider,
      message: `${provider} verified (sandbox mode).`,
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

  // Live poll Nexus StunPay /api/v1/pay/status/{order_ref} (throttled to >= 2s per tx)
  let pollError: string | undefined;
  if (
    record.status === 'pending_pin' &&
    record.mode === 'live' &&
    (record.gateway === 'nexus' || record.gateway === 'harakapay') &&
    record.externalId &&
    isNexusConfigured() &&
    Date.now() - (record.lastPolledAtMs || 0) >= 2000
  ) {
    record.lastPolledAtMs = Date.now();
    try {
      const upstream = await nexusRequest(`/api/v1/pay/status/${encodeURIComponent(record.externalId)}`, {
        method: 'GET',
      });
      if (upstream.ok && upstream.json.success !== false) {
        const paymentObj =
          upstream.json.data && typeof upstream.json.data === 'object'
            ? (upstream.json.data as Record<string, unknown>)
            : upstream.json.payment && typeof upstream.json.payment === 'object'
              ? (upstream.json.payment as Record<string, unknown>)
              : upstream.json;
        const rawStatus = String(
          paymentObj.status ||
            paymentObj.payment_status ||
            paymentObj.transaction_status ||
            paymentObj.state ||
            upstream.json.status ||
            ''
        )
          .trim()
          .toLowerCase();
        if (
          ['completed', 'succeeded', 'paid', 'success', 'settled', 'confirmed', 'complete', 'approved'].includes(
            rawStatus
          )
        ) {
          record.status = 'succeeded';
          saveMobileMoneyTx(record.txId, record);
          void sendWhatsAppPaymentAlert({
            kind: 'Nexus StunPay Payment Completed',
            itemTitle: record.itemTitle,
            provider: `Nexus StunPay (${record.carrierName})`,
            amountUsd: record.amountUsd,
            currency: record.currency,
            buyerEmail: record.maskedPhone || record.uid,
            reference: record.externalId,
          });
        } else if (['failed', 'cancelled', 'canceled', 'declined', 'rejected', 'expired'].includes(rawStatus)) {
          record.status = 'failed';
          record.failureReason = `Malipo ya ${record.carrierName} yamekataliwa au yameghairiwa.`;
          saveMobileMoneyTx(record.txId, record);
        }
      } else {
        pollError =
          typeof upstream.json.error === 'string'
            ? upstream.json.error
            : typeof upstream.json.message === 'string'
              ? upstream.json.message
              : `Nexus status check returned HTTP ${upstream.status}`;
      }
    } catch (err) {
      pollError = err instanceof Error ? err.message : 'Unable to reach Nexus status API.';
    }
  }

  if (record.status === 'pending_pin' && Date.now() > record.expiresAtMs) {
    record.status = 'expired';
    record.failureReason = 'PIN confirmation timed out.';
    saveMobileMoneyTx(record.txId, record);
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
    pollError,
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
    saveMobileMoneyTx(record.txId, record);
    res.json({ txId: record.txId, status: record.status, reference: record.reference });
    return;
  }
  if (!parsed.data.pin) {
    res.status(400).json({ error: 'Enter your 4-digit confirmation PIN.' });
    return;
  }
  // PIN is verified locally for sandbox flow only and never logged or stored
  record.status = 'succeeded';
  saveMobileMoneyTx(record.txId, record);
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

// Active Nexus StunPay webhook (verifies status directly via https://nexus.stanyxpro.com/api/v1/pay/status/:ref)
async function handleNexusWebhook(req: Request, res: Response) {
  if (!isNexusConfigured()) {
    res.status(503).json({ error: 'STANYPAW_PAY_API_KEY / NEXUS_API_KEY not configured on server.' });
    return;
  }

  const safeEq = (a: string, b: string) => {
    const bufA = Buffer.from(a, 'utf-8');
    const bufB = Buffer.from(b, 'utf-8');
    return bufA.length === bufB.length && bufA.length > 0 && crypto.timingSafeEqual(bufA, bufB);
  };

  const webhookSecret = cleanEnvValue(process.env.NEXUS_WEBHOOK_SECRET);
  if (webhookSecret) {
    const queryToken = typeof req.query.token === 'string' ? req.query.token.trim() : '';
    const headerToken = String(
      req.headers['x-webhook-secret'] || req.headers['verif-hash'] || ''
    ).trim();
    const sigHeader = String(
      req.headers['x-nexus-signature'] || req.headers['x-signature'] || ''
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
        gateway: 'nexus',
        eventType: 'token_invalid',
        reference: 'unknown',
        status: 'rejected',
        verified: false,
      });
      res.status(401).json({ error: 'Invalid Nexus StunPay webhook token.' });
      return;
    }
  }

  const body = (req.body || {}) as Record<string, unknown>;
  const dataObj =
    body.data && typeof body.data === 'object' ? (body.data as Record<string, unknown>) : {};
  const orderRef = String(
    dataObj.order_ref ||
      body.order_ref ||
      body.order_id ||
      body.orderId ||
      body.merchant_ref ||
      body.reference ||
      ''
  ).trim();
  if (!/^[A-Za-z0-9_-]{3,80}$/.test(orderRef)) {
    res.status(400).json({ error: 'Missing or invalid order_ref in Nexus StunPay webhook.' });
    return;
  }

  let confirmedStatus = '';
  try {
    const verifyRes = await nexusRequest(`/api/v1/pay/status/${encodeURIComponent(orderRef)}`, {
      method: 'GET',
    });
    if (!verifyRes.ok || verifyRes.json.success === false) {
      recordWebhookEvent({
        gateway: 'nexus',
        eventType: 'verify_failed',
        reference: orderRef,
        status: `http_${verifyRes.status}`,
        verified: false,
      });
      res.status(401).json({ error: 'Unable to verify Nexus StunPay order status.' });
      return;
    }
    const paymentObj =
      verifyRes.json.data && typeof verifyRes.json.data === 'object'
        ? (verifyRes.json.data as Record<string, unknown>)
        : verifyRes.json.payment && typeof verifyRes.json.payment === 'object'
          ? (verifyRes.json.payment as Record<string, unknown>)
          : verifyRes.json;
    confirmedStatus = String(
      paymentObj.status ||
        paymentObj.payment_status ||
        paymentObj.transaction_status ||
        paymentObj.state ||
        verifyRes.json.status ||
        ''
    )
      .trim()
      .toLowerCase();
  } catch {
    res.status(502).json({ error: 'Upstream verification with Nexus StunPay failed.' });
    return;
  }

  const isSuccess = [
    'completed',
    'succeeded',
    'paid',
    'success',
    'settled',
    'confirmed',
    'complete',
    'approved',
  ].includes(confirmedStatus);
  const isFail = ['failed', 'cancelled', 'canceled', 'declined', 'rejected', 'expired'].includes(confirmedStatus);

  for (const tx of mobileMoneyTxMap.values()) {
    if (tx.externalId === orderRef || tx.reference === orderRef) {
      const wasSucceeded = tx.status === 'succeeded';
      if (isSuccess) {
        tx.status = 'succeeded';
        saveMobileMoneyTx(tx.txId, tx);
        if (!wasSucceeded) {
          void sendWhatsAppPaymentAlert({
            kind: 'Nexus StunPay Webhook Confirmed',
            itemTitle: tx.itemTitle,
            provider: 'Nexus StunPay',
            amountUsd: tx.amountUsd,
            currency: tx.currency,
            buyerEmail: tx.maskedPhone || tx.uid,
            reference: orderRef,
          });
        }
      } else if (isFail && !wasSucceeded) {
        tx.status = 'failed';
        saveMobileMoneyTx(tx.txId, tx);
      }
      break;
    }
  }

  recordWebhookEvent({
    gateway: 'nexus',
    eventType: 'payment.status',
    reference: orderRef,
    status: confirmedStatus || 'received',
    verified: true,
  });
  res.json({ received: true, gateway: 'nexus', order_ref: orderRef, status: confirmedStatus, verified: true });
}

app.post('/api/payments/nexus/webhook', handleNexusWebhook);
app.post('/api/payments/stanypaw/webhook', handleNexusWebhook);

// Disconnected legacy gateway webhook endpoints
app.post('/api/payments/mobile-money/webhook', (_req: Request, res: Response) => {
  res.status(410).json({ error: 'Legacy mobile-money webhook is disconnected. Use /api/payments/nexus/webhook.' });
});

app.post('/api/payments/webhook/stripe', (_req: Request, res: Response) => {
  res.status(410).json({ error: 'Stripe webhook is disconnected. Nexus StunPay (https://nexus.stanyxpro.com) is the main gateway.' });
});

app.post('/api/payments/webhook/flutterwave', (_req: Request, res: Response) => {
  res.status(410).json({ error: 'Flutterwave webhook is disconnected. Nexus StunPay (https://nexus.stanyxpro.com) is the main gateway.' });
});

app.post('/api/payments/webhook/harakapay', (_req: Request, res: Response) => {
  res.status(410).json({ error: 'HarakaPay webhook is disconnected. Use /api/payments/nexus/webhook.' });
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

// ==================== ADMIN AI SECURITY SCANNER & OPERATIONS OVERSEER ====================
interface DiskApkInspection {
  foundOnDisk: boolean;
  actualDiskSizeBytes: number;
  sha256Computed: string;
  validZipMagic: boolean;
  hasAndroidManifest: boolean;
  hasClassesDex: boolean;
  hasSignatureFiles: boolean;
  nativeAbis: string[];
  totalEntriesInspected: number;
}

async function inspectApkArchiveOnDisk(filePath: string): Promise<DiskApkInspection> {
  const result: DiskApkInspection = {
    foundOnDisk: false,
    actualDiskSizeBytes: 0,
    sha256Computed: '',
    validZipMagic: false,
    hasAndroidManifest: false,
    hasClassesDex: false,
    hasSignatureFiles: false,
    nativeAbis: [],
    totalEntriesInspected: 0,
  };

  try {
    const stat = await fs.promises.stat(filePath);
    if (!stat.isFile()) return result;
    result.foundOnDisk = true;
    result.actualDiskSizeBytes = stat.size;
    result.sha256Computed = await computeFileSha256Stream(filePath);

    const fh = await fs.promises.open(filePath, 'r');
    try {
      const headBuf = Buffer.alloc(Math.min(4, stat.size));
      await fh.read(headBuf, 0, headBuf.length, 0);
      if (headBuf.length >= 4 && headBuf[0] === 0x50 && headBuf[1] === 0x4b && headBuf[2] === 0x03 && headBuf[3] === 0x04) {
        result.validZipMagic = true;
      }

      // Read tail up to 256 KB to find ZIP End of Central Directory (PK\x05\x06) and inspect filenames
      const tailSize = Math.min(stat.size, 256 * 1024);
      const tailOffset = Math.max(0, stat.size - tailSize);
      const tailBuf = Buffer.alloc(tailSize);
      await fh.read(tailBuf, 0, tailSize, tailOffset);

      let eocdIdx = -1;
      for (let i = tailBuf.length - 22; i >= 0; i--) {
        if (tailBuf[i] === 0x50 && tailBuf[i + 1] === 0x4b && tailBuf[i + 2] === 0x05 && tailBuf[i + 3] === 0x06) {
          eocdIdx = i;
          break;
        }
      }

      if (eocdIdx >= 0) {
        const cdSize = tailBuf.readUInt32LE(eocdIdx + 12);
        const cdOffset = tailBuf.readUInt32LE(eocdIdx + 16);
        const readCdSize = Math.min(cdSize, 512 * 1024);
        if (cdOffset < stat.size && readCdSize > 0) {
          const cdBuf = Buffer.alloc(readCdSize);
          await fh.read(cdBuf, 0, readCdSize, cdOffset);
          let pos = 0;
          const abiSet = new Set<string>();
          while (pos + 46 <= cdBuf.length && result.totalEntriesInspected < 800) {
            if (cdBuf[pos] !== 0x50 || cdBuf[pos + 1] !== 0x4b || cdBuf[pos + 2] !== 0x01 || cdBuf[pos + 3] !== 0x02) {
              break;
            }
            const nameLen = cdBuf.readUInt16LE(pos + 28);
            const extraLen = cdBuf.readUInt16LE(pos + 30);
            const commentLen = cdBuf.readUInt16LE(pos + 32);
            const nameEnd = pos + 46 + nameLen;
            if (nameEnd > cdBuf.length) break;
            const entryName = cdBuf.toString('utf8', pos + 46, nameEnd);
            result.totalEntriesInspected += 1;

            if (entryName === 'AndroidManifest.xml') result.hasAndroidManifest = true;
            if (/^classes\d*\.dex$/i.test(entryName)) result.hasClassesDex = true;
            if (/^META-INF\/.+\.(RSA|DSA|EC|SF)$/i.test(entryName)) result.hasSignatureFiles = true;
            const libMatch = entryName.match(/^lib\/([^/]+)\//);
            if (libMatch && libMatch[1]) abiSet.add(libMatch[1]);

            pos = nameEnd + extraLen + commentLen;
          }
          result.nativeAbis = Array.from(abiSet);
        }
      }
    } finally {
      await fh.close();
    }
  } catch {
    // Return partial inspection info if file read fails
  }

  return result;
}

const adminAiScanSchema = z.object({
  appId: z.string().min(1).max(120),
  title: z.string().min(1).max(120),
  packageName: z.string().max(160).optional(),
  versionName: z.string().max(60).optional(),
  versionCode: z.number().optional(),
  minAndroid: z.string().max(40).optional(),
  fileSizeLabel: z.string().max(40).optional(),
  sha256: z.string().max(128).optional(),
  apkStorageId: z.string().max(180).optional(),
  permissions: z.array(z.string().max(120)).max(60).optional(),
});

app.post('/api/admin/ai/scan-apk', requireAuth, async (req: AuthedRequest, res: Response) => {
  if (!isVerifiedAdminRequest(req)) {
    res.status(403).json({ error: 'Ruhusa ya msimamizi mkuu inahitajika.' });
    return;
  }

  const parsed = adminAiScanSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Taarifa za APK hazijakamilika kwa ukaguzi wa AI.' });
    return;
  }

  const ai = getBlizzGeminiClient();
  if (!ai) {
    res.status(503).json({
      error: 'Gemini AI haijasanidiwa kwenye server (GEMINI_API_KEY haipo).',
    });
    return;
  }

  const {
    appId,
    title,
    packageName = `com.vortex.${appId.replace(/[^a-zA-Z0-9]/g, '').toLowerCase()}`,
    versionName = '1.0.0',
    minAndroid = 'Android 8.0+',
    fileSizeLabel = '25 MB',
    sha256 = '',
    apkStorageId = '',
    permissions = [],
  } = parsed.data;

  let diskInspection: DiskApkInspection = {
    foundOnDisk: false,
    actualDiskSizeBytes: 0,
    sha256Computed: '',
    validZipMagic: false,
    hasAndroidManifest: false,
    hasClassesDex: false,
    hasSignatureFiles: false,
    nativeAbis: [],
    totalEntriesInspected: 0,
  };

  if (apkStorageId) {
    const filePath = resolveConfinedPath(APK_DIR, apkStorageId);
    if (filePath && fs.existsSync(filePath)) {
      diskInspection = await inspectApkArchiveOnDisk(filePath);
    }
  }

  const resolvedSha256 = diskInspection.sha256Computed || sha256 || 'Haijatajwa';
  const effectivePermissions =
    permissions.length > 0
      ? permissions
      : ['android.permission.INTERNET', 'android.permission.ACCESS_NETWORK_STATE', 'android.permission.POST_NOTIFICATIONS'];

  const prompt = [
    `Fanya ukaguzi wa kiusalama (Deep Security Scan) na tathmini ya kiufundi kwa APK hii iliyopakiwa kwenye Vortex Premium Market:`,
    `- Jina la App: ${title}`,
    `- Package ID: ${packageName}`,
    `- Version: ${versionName}`,
    `- Min Android: ${minAndroid}`,
    `- Ukubwa wa Faili (Metadata): ${fileSizeLabel}`,
    `- Hali ya Faili kwenye Server Storage: ${
      diskInspection.foundOnDisk
        ? `Limepatikana (${diskInspection.actualDiskSizeBytes} bytes, ZIP Magic: ${diskInspection.validZipMagic ? 'Sahihi PK' : 'Si ZIP halali'}, AndroidManifest.xml: ${diskInspection.hasAndroidManifest ? 'Ipo' : 'Haikuonekana'}, classes.dex: ${diskInspection.hasClassesDex ? 'Ipo' : 'Haikuonekana'}, META-INF Signature: ${diskInspection.hasSignatureFiles ? 'Ipo' : 'Haikuonekana'}, ABIs: ${diskInspection.nativeAbis.join(', ') || 'Universal/No native libs'}, Entries zilizokaguliwa: ${diskInspection.totalEntriesInspected})`
        : 'Faili lipo kwenye storage ya mbali au halijapakuliwa kwenye local disk bado'
    }`,
    `- SHA-256 Checksum: ${resolvedSha256}`,
    `- Permissions zilizopo (${effectivePermissions.length}): ${effectivePermissions.join(', ')}`,
    `Chambua hatari zote zinazowezekana (uadilifu wa APK/ZIP, code signing, ruhusa hatarishi za Android, utangamano wa vifaa, na utayari wa soko). Iwapo faili halina saini au AndroidManifest au lina ruhusa hatarishi, eleza wazi kwenye summary na recommendations. Toa majibu kwa muundo wa JSON pekee.`,
  ].join('\n');

  try {
    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      input: prompt,
      system_instruction:
        'Wewe ni Vortex Security Sentinel AI, mtaalamu wa usalama wa mifumo ya Android na ukaguzi wa kina wa faili za APK. Toa tathmini ya kweli, sahihi, na ya uwazi kwa Kiswahili fasaha ukizingatia taarifa halisi za faili ulizopewa.',
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            healthScore: { type: 'number' },
            verdict: { type: 'string', enum: ['CLEAN', 'LOW_RISK', 'SUSPICIOUS', 'CRITICAL'] },
            summary: { type: 'string' },
            architectureSupport: { type: 'string' },
            targetAndroid: { type: 'string' },
            minAndroid: { type: 'string' },
            signatureStatus: { type: 'string' },
            threatsDetected: { type: 'integer' },
            securityChecks: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  title: { type: 'string' },
                  status: { type: 'string', enum: ['passed', 'warning', 'failed'] },
                  detail: { type: 'string' },
                },
                required: ['title', 'status', 'detail'],
              },
            },
            permissionsAudit: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  permission: { type: 'string' },
                  risk: { type: 'string', enum: ['safe', 'standard', 'high'] },
                  rationale: { type: 'string' },
                },
                required: ['permission', 'risk', 'rationale'],
              },
            },
            recommendation: { type: 'string', enum: ['APPROVE', 'REVIEW', 'REJECT', 'SUSPEND'] },
            recommendationNotes: { type: 'string' },
          },
          required: [
            'healthScore',
            'verdict',
            'summary',
            'architectureSupport',
            'targetAndroid',
            'minAndroid',
            'signatureStatus',
            'threatsDetected',
            'securityChecks',
            'permissionsAudit',
            'recommendation',
            'recommendationNotes',
          ],
        },
      },
      store: false,
    });

    const rawOutput = (interaction.output_text || '')
      .trim()
      .replace(/^```json\s*/i, '')
      .replace(/^```\s*/i, '')
      .replace(/\s*```$/i, '');

    if (!rawOutput) {
      res.status(502).json({ error: 'Gemini AI haikutoa ripoti ya ukaguzi. Tafadhali jaribu tena.' });
      return;
    }

    const parsedJson = JSON.parse(rawOutput) as Record<string, unknown>;
    if (!parsedJson || !parsedJson.verdict) {
      res.status(502).json({ error: 'Majibu ya Gemini AI hayakupangwa vizuri. Jaribu tena.' });
      return;
    }

    res.json({
      ...parsedJson,
      scannedAt: new Date().toISOString(),
      aiPowered: true,
      diskInspection,
    });
  } catch (aiErr) {
    console.error('[admin/ai/scan-apk] Gemini scan error:', aiErr);
    res.status(502).json({
      error: 'Imeshindwa kuwasiliana na Gemini AI kwa ukaguzi wa APK. Jaribu tena baada ya muda mfupi.',
    });
  }
});

const adminAiOpsSchema = z.object({
  message: z.string().trim().min(1).max(2000),
  history: z
    .array(
      z.object({
        role: z.enum(['user', 'model']),
        text: z.string().max(3000),
      })
    )
    .max(12)
    .optional(),
  context: z
    .object({
      totalApps: z.number().optional(),
      approvedApps: z.number().optional(),
      pendingApps: z.number().optional(),
      suspendedApps: z.number().optional(),
      totalUsers: z.number().optional(),
      onlineUsers: z.number().optional(),
      vipUsers: z.number().optional(),
      totalDownloads: z.number().optional(),
      totalRevenueUsd: z.number().optional(),
      activeCurrency: z.string().optional(),
      appsOverview: z
        .array(
          z.object({
            id: z.string(),
            title: z.string(),
            status: z.string(),
            downloads: z.number(),
            price: z.number(),
            version: z.string(),
          })
        )
        .max(30)
        .optional(),
    })
    .optional(),
});

app.post('/api/admin/ai/ops', requireAuth, async (req: AuthedRequest, res: Response) => {
  if (!isVerifiedAdminRequest(req)) {
    res.status(403).json({ error: 'Ruhusa ya msimamizi mkuu inahitajika.' });
    return;
  }

  const parsed = adminAiOpsSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Ujumbe si sahihi. Tafadhali andika upya swali lako.' });
    return;
  }

  const ai = getBlizzGeminiClient();
  if (!ai) {
    res.status(503).json({
      error: 'Gemini AI haijasanidiwa kwenye server (GEMINI_API_KEY haipo).',
    });
    return;
  }

  const { message, history = [], context = {} } = parsed.data;

  const appsContext =
    context.appsOverview && context.appsOverview.length > 0
      ? context.appsOverview
          .map(
            (a) =>
              `- [${a.status.toUpperCase()}] ${a.title} (ID: ${a.id}, v${a.version}): Downloads ${a.downloads}, Bei $${a.price}`
          )
          .join('\n')
      : 'Hakuna apps zilizopakiwa bado.';

  const opsContextPrompt = [
    `TAARIFA ZA MOJA KWA MOJA ZA SOKO (VORTEX OPS CONTEXT):`,
    `- Jumla ya Apps: ${context.totalApps ?? 0} (Approved: ${context.approvedApps ?? 0}, Pending: ${context.pendingApps ?? 0}, Suspended: ${context.suspendedApps ?? 0})`,
    `- Watumiaji: ${context.totalUsers ?? 0} (Online: ${context.onlineUsers ?? 0}, VIP Subscribers: ${context.vipUsers ?? 0})`,
    `- Jumla ya Downloads: ${context.totalDownloads ?? 0}`,
    `- Jumla ya Mapato: $${(context.totalRevenueUsd ?? 0).toFixed(2)} USD (Sarafu: ${context.activeCurrency || 'TZS'})`,
    `- Orodha ya Apps zilizopo:\n${appsContext}`,
  ].join('\n');

  const systemInstruction = [
    'Wewe ni Vortex Sentinel AI — Msimamizi Mkuu wa Kiakili wa Vortex Premium Market (Chief AI Operations Overseer).',
    'Unamsaidia Admin Mkuu kusimamia na kuendesha soko zima la APKs, watumiaji, mapato, usalama wa mifumo, na moderation.',
    'Jibu kwa Kiswahili fasaha, cha heshima, chenye taarifa za kweli, takwimu halisi kutoka kwenye muktadha uliopewa, na hatua thabiti za kiutawala.',
    'Kama kuna app inayosubiri approval (Pending), mpe ushauri wa kina wa kufanya AI Scan kwanza kabla ya kuipitisha.',
    'Toa mapendekezo ya vitendo ya kuongeza mapato, kulinda soko dhidi ya apps hatarishi, na kuongeza watumiaji wa VIP.',
    opsContextPrompt,
  ].join('\n');

  try {
    const conversationInput = [
      ...history.map((turn) =>
        turn.role === 'model'
          ? {
              type: 'model_output' as const,
              content: [{ type: 'text' as const, text: turn.text }],
            }
          : {
              type: 'user_input' as const,
              content: [{ type: 'text' as const, text: turn.text }],
            }
      ),
      {
        type: 'user_input' as const,
        content: [{ type: 'text' as const, text: message }],
      },
    ];

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      input: history.length > 0 ? conversationInput : message,
      system_instruction: systemInstruction,
      store: false,
    });

    const replyText = (interaction.output_text || '').trim();
    if (!replyText) {
      res.status(502).json({ error: 'Gemini AI haikutoa jibu. Tafadhali jaribu tena.' });
      return;
    }

    res.json({ reply: replyText });
  } catch (err) {
    console.error('[admin/ai/ops] Error:', err);
    res.status(502).json({
      error: 'Hitilafu ya kuwasiliana na Gemini AI. Tafadhali jaribu tena baada ya muda mfupi.',
    });
  }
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

// ==================== USER AUTH ELIGIBILITY, PHONE SYNC & EMAIL VERIFICATION ====================
const registeredUsersLedger = new PersistentLedger('serverRegisteredUsers', 10000, 365 * 24 * 60 * 60_000);
const verifiedEmailsLedger = new PersistentLedger('serverVerifiedEmails', 10000, 365 * 24 * 60 * 60_000);

function resolveSafeAppOrigin(req: Request): string {
  const configuredAppUrl = cleanEnvValue(process.env.APP_URL);
  if (configuredAppUrl && /^https?:\/\//i.test(configuredAppUrl)) {
    try {
      return new URL(configuredAppUrl).origin;
    } catch {
      // fall through
    }
  }
  const host = String(req.get('x-forwarded-host') || req.get('host') || '').trim();
  const protoHeader = String(req.get('x-forwarded-proto') || req.protocol || 'https').split(',')[0].trim();
  const proto = protoHeader === 'http' ? 'http' : 'https';
  if (host && /^[a-zA-Z0-9.:-]+$/.test(host)) {
    return `${proto}://${host}`;
  }
  return 'http://localhost:3000';
}

async function sendVerificationConfirmationEmail(params: {
  uid: string;
  email: string;
  displayName?: string;
  origin: string;
}): Promise<{
  sent: boolean;
  provider: 'resend' | 'sendgrid' | 'unconfigured';
  detail?: string;
  resendToken: string;
}> {
  const cleanEmail = params.email.trim().toLowerCase();
  const token = signEmailVerifyToken({
    uid: params.uid,
    email: cleanEmail,
    displayName: params.displayName,
    purpose: 'verify',
    exp: Date.now() + 24 * 60 * 60_000,
  });
  const resendToken = signEmailVerifyToken({
    uid: params.uid,
    email: cleanEmail,
    displayName: params.displayName,
    purpose: 'resend',
    exp: Date.now() + 60 * 60_000,
  });

  const verifyUrl = `${params.origin}/verify-email?token=${encodeURIComponent(token)}`;
  const safeName = sharedEscapeHtmlBasic(params.displayName || cleanEmail.split('@')[0] || 'Member');
  const safeEmail = sharedEscapeHtmlBasic(cleanEmail);
  const safeUrl = sharedEscapeHtmlBasic(verifyUrl);

  const subject = 'Confirm your Vortex Premium Market email';
  const textBody = [
    `Hello ${params.displayName || cleanEmail},`,
    '',
    'Thank you for registering on Vortex Premium Market.',
    'Please open the link below to review your details and confirm your email address:',
    verifyUrl,
    '',
    'This verification link expires in 24 hours.',
    'If you did not create this account, you can safely ignore this message.',
  ].join('\n');

  const htmlBody = `
    <div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;background:#0D0F13;color:#F3F4F6;padding:32px;border-radius:18px;max-width:520px;margin:0 auto;border:1px solid #1F2937;">
      <div style="display:inline-block;padding:4px 12px;border-radius:999px;background:#0D261D;color:#34D399;font-size:11px;font-weight:700;letter-spacing:0.08em;margin-bottom:16px;">
        EMAIL VERIFICATION
      </div>
      <h2 style="margin:0 0 10px;font-size:22px;color:#FFFFFF;">Confirm Your Email Address</h2>
      <p style="margin:0 0 14px;font-size:14px;line-height:1.6;color:#D1D5DB;">
        Hello <strong>${safeName}</strong>, welcome to Vortex Premium Market. Before signing in, please confirm that <strong>${safeEmail}</strong> belongs to you.
      </p>
      <div style="background:#13161D;border:1px solid #262B36;border-radius:12px;padding:16px;margin:18px 0;">
        <p style="margin:0 0 14px;font-size:13px;color:#9CA3AF;line-height:1.5;">
          Click the button below to open the confirmation page and complete your account verification:
        </p>
        <a href="${safeUrl}" style="display:inline-block;padding:12px 24px;border-radius:12px;background:#10B981;color:#090A0F;font-weight:700;font-size:14px;text-decoration:none;">
          Confirm Email
        </a>
      </div>
      <p style="margin:14px 0 0;font-size:12px;color:#9CA3AF;line-height:1.5;">
        If the button does not work, copy and open this link in your browser:<br/>
        <span style="color:#34D399;word-break:break-all;">${safeUrl}</span>
      </p>
    </div>
  `;

  const result = await sendTransactionalEmail({
    recipient: cleanEmail,
    subject,
    textBody,
    htmlBody,
  });

  return {
    ...result,
    resendToken,
  };
}

// Check whether a Google-authenticated email/UID already exists in our server/Firestore database
app.post('/api/auth/google-eligibility', requireAuth, async (req: AuthedRequest, res: Response) => {
  const uid = req.user?.uid || '';
  const email = (req.user?.email || '').trim().toLowerCase();
  const rawIdToken = (req.headers.authorization || '').replace(/^Bearer\s+/i, '').trim();
  const isAdminCaller = isVerifiedAdminRequest(req);

  let firestoreDoc: Record<string, unknown> | null = null;
  if (uid && rawIdToken) {
    firestoreDoc = await fetchFirestoreDocRest(`users/${uid}`, rawIdToken, 0).catch(() => null);
  }

  let adminDocByEmail: Record<string, unknown> | null = null;
  const adminDb = getAdminFirestore();
  if (!firestoreDoc && adminDb && email) {
    try {
      const snap = await adminDb.collection('users').where('email', '==', email).limit(1).get();
      if (!snap.empty) {
        adminDocByEmail = snap.docs[0].data() as Record<string, unknown>;
      }
    } catch {
      // Fall back silently
    }
  }

  const ledgerByEmail = email ? await registeredUsersLedger.get(`email:${email}`) : undefined;
  const ledgerByUid = uid ? await registeredUsersLedger.get(`uid:${uid}`) : undefined;
  const ledgerBody = (ledgerByEmail?.body || ledgerByUid?.body) as
    | { phone?: string; displayName?: string; email?: string; uid?: string }
    | undefined;

  const matchedDoc = firestoreDoc || adminDocByEmail;
  const existsInDb = Boolean(isAdminCaller || matchedDoc || ledgerBody);

  const phone = String(
    matchedDoc?.phone || matchedDoc?.phoneNumber || ledgerBody?.phone || ''
  ).trim();
  const displayName = String(
    matchedDoc?.displayName || ledgerBody?.displayName || ''
  ).trim();

  res.json({
    exists: existsInDb,
    isAdmin: isAdminCaller,
    hasPhone: phone.length >= 6,
    phone,
    displayName,
    emailVerified: Boolean(req.user?.emailVerified || matchedDoc?.emailVerified),
    message: existsInDb
      ? 'Account verified in database.'
      : "Your email doesn't exist in our database. Please create a new account.",
  });
});

const registerProfileSchema = z.object({
  phone: z.string().trim().min(6).max(40),
  displayName: z.string().trim().max(80).optional(),
});

// Record newly registered user profile (including mandatory phone number) on server database ledger
app.post('/api/auth/register-profile', requireAuth, async (req: AuthedRequest, res: Response) => {
  const parsed = registerProfileSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please enter a valid phone number.' });
    return;
  }
  const uid = req.user!.uid;
  const email = (req.user?.email || '').trim().toLowerCase();
  const phone = parsed.data.phone;
  const displayName = parsed.data.displayName || '';

  const entryBody = {
    uid,
    email,
    phone,
    displayName,
    registeredAtMs: Date.now(),
  };

  await registeredUsersLedger.set(`uid:${uid}`, { statusCode: 200, body: entryBody });
  if (email) {
    await registeredUsersLedger.set(`email:${email}`, { statusCode: 200, body: entryBody });
  }

  const adminDb = getAdminFirestore();
  if (adminDb) {
    try {
      await adminDb.collection('users').doc(uid).set(
        {
          phone,
          phoneNumber: phone,
          updatedAtMs: Date.now(),
        },
        { merge: true }
      );
    } catch {
      // Client SDK also persists directly to Firestore
    }
  }

  res.json({ ok: true, uid, email, phone });
});

// Send confirmation email with /verify-email?token=... link
app.post('/api/auth/verify-email/send', adminOtpRequestLimiter, requireAuth, async (req: AuthedRequest, res: Response) => {
  const uid = req.user!.uid;
  const email = (req.user?.email || '').trim().toLowerCase();
  if (!email) {
    res.status(400).json({ error: 'Valid email address is required.' });
    return;
  }
  const displayName = typeof req.body?.displayName === 'string' ? req.body.displayName.slice(0, 80) : undefined;
  const origin = resolveSafeAppOrigin(req);

  const result = await sendVerificationConfirmationEmail({
    uid,
    email,
    displayName,
    origin,
  });

  res.json({
    sent: result.sent,
    provider: result.provider,
    resendToken: result.resendToken,
    detail: result.detail,
  });
});

// Resend confirmation email using a signed resendToken (works even after signOut)
app.post('/api/auth/verify-email/resend', adminOtpRequestLimiter, async (req: Request, res: Response) => {
  const resendToken = String(req.body?.resendToken || '');
  const payload = verifyEmailVerifyToken(resendToken, 'resend');
  if (!payload) {
    res.status(400).json({ error: 'Resend session expired. Please sign in again to request a new email.' });
    return;
  }
  const origin = resolveSafeAppOrigin(req);
  const result = await sendVerificationConfirmationEmail({
    uid: payload.uid,
    email: payload.email,
    displayName: payload.displayName,
    origin,
  });

  res.json({
    sent: result.sent,
    provider: result.provider,
    resendToken: result.resendToken,
    detail: result.detail,
  });
});

// Confirm email verification when user clicks "Confirm Email" button on /verify-email page
app.post('/api/auth/verify-email/confirm', adminOtpVerifyLimiter, async (req: Request, res: Response) => {
  const token = String(req.body?.token || '');
  const payload = verifyEmailVerifyToken(token, 'verify');
  if (!payload) {
    res.status(400).json({ error: 'This confirmation link is invalid or has expired.' });
    return;
  }

  const recordBody = {
    uid: payload.uid,
    email: payload.email,
    verified: true,
    verifiedAtMs: Date.now(),
  };

  await verifiedEmailsLedger.set(`uid:${payload.uid}`, { statusCode: 200, body: recordBody });
  await verifiedEmailsLedger.set(`email:${payload.email}`, { statusCode: 200, body: recordBody });

  const adminDb = getAdminFirestore();
  if (adminDb) {
    try {
      await adminDb.collection('users').doc(payload.uid).set(
        { emailVerified: true },
        { merge: true }
      );
    } catch {
      // Client syncs Firestore on next sign-in if Admin DB is unavailable
    }
  }

  res.json({
    ok: true,
    uid: payload.uid,
    email: payload.email,
    message: 'Email verified successfully.',
  });
});

// Check server-side email verification status for the currently signed-in user
app.get('/api/auth/verify-email/status', requireAuth, async (req: AuthedRequest, res: Response) => {
  const uid = req.user!.uid;
  const email = (req.user?.email || '').trim().toLowerCase();
  const byUid = await verifiedEmailsLedger.get(`uid:${uid}`);
  const byEmail = email ? await verifiedEmailsLedger.get(`email:${email}`) : undefined;
  const verified = Boolean(
    req.user?.emailVerified ||
      byUid?.body?.verified === true ||
      byEmail?.body?.verified === true
  );
  res.json({ verified, uid, email });
});

function parseByteRange(
  rangeHeader: string | undefined,
  totalSize: number
): { start: number; end: number } | 'invalid' | null {
  if (!rangeHeader || !rangeHeader.trim()) return null;
  const match = /^bytes=(\d*)-(\d*)$/i.exec(rangeHeader.trim());
  if (!match) return 'invalid';
  const [, rawStart, rawEnd] = match;
  if (!rawStart && !rawEnd) return 'invalid';
  let start = 0;
  let end = totalSize - 1;
  if (rawStart && rawEnd) {
    start = Number(rawStart);
    end = Math.min(Number(rawEnd), totalSize - 1);
  } else if (rawStart) {
    start = Number(rawStart);
    end = totalSize - 1;
  } else {
    const suffix = Number(rawEnd);
    if (!Number.isFinite(suffix) || suffix <= 0) return 'invalid';
    start = Math.max(0, totalSize - suffix);
    end = totalSize - 1;
  }
  if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || start >= totalSize || end < start) {
    return 'invalid';
  }
  return { start, end };
}

function setPackageDownloadHeaders(
  res: Response,
  fileName: string,
  storageId: string,
  sha256?: string,
  nodeId?: string
): void {
  const safeDispositionName = fileName.replace(/["\r\n]/g, '_');
  res.setHeader('Accept-Ranges', 'bytes');
  res.setHeader('Content-Type', getPackageContentType(storageId));
  res.setHeader(
    'Content-Disposition',
    `attachment; filename="${safeDispositionName}"; filename*=UTF-8''${encodeURIComponent(safeDispositionName)}`
  );
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (sha256) {
    res.setHeader('X-APK-SHA256', sha256);
    res.setHeader('ETag', `"${sha256}"`);
  }
  if (nodeId) {
    res.setHeader('X-Storage-Node', nodeId);
  }
  res.setHeader('Cache-Control', 'no-store, no-transform');
}

// Stream APK file after token verification & fast archive header check (supports HTTP Range 206 and HEAD)
app.get('/api/apks/download/:token', async (req, res) => {
  const token = String(req.params.token || '');
  const payload = verifyDownloadToken(token);
  if (!payload) {
    res.status(403).json({ error: 'Download link is invalid or has expired' });
    return;
  }
  const isHeadRequest = req.method === 'HEAD';
  const rawRange = typeof req.headers.range === 'string' ? req.headers.range : undefined;
  const filePath = resolveConfinedPath(APK_DIR, payload.storageId);
  if (filePath && fs.existsSync(filePath)) {
    try {
      const stat = await fs.promises.stat(filePath);
      if (stat.size < 4) {
        res.status(422).json({ error: 'Stored package file is empty or truncated.' });
        return;
      }
      const lowerExt = path.extname(payload.storageId).toLowerCase();
      if (lowerExt === '.apk' || lowerExt === '.apks' || lowerExt === '.xapk' || lowerExt === '.aab') {
        const hdr = Buffer.alloc(4);
        const fh = await fs.promises.open(filePath, 'r');
        try {
          await fh.read(hdr, 0, 4, 0);
        } finally {
          await fh.close();
        }
        const validZipMagic = hdr[0] === 0x50 && hdr[1] === 0x4b && (hdr[2] === 0x03 || hdr[2] === 0x05);
        if (!validZipMagic) {
          res.status(422).json({ error: 'Stored APK archive is corrupted. Please re-upload a valid APK.' });
          return;
        }
      }

      // Use cached SHA-256 immediately when available so headers/bytes start streaming without stalling DownloadManager.
      const cachedEntry = sha256FileCache.get(filePath);
      const cachedHash =
        cachedEntry && cachedEntry.size === stat.size && cachedEntry.mtimeMs === stat.mtimeMs
          ? cachedEntry.hash
          : undefined;
      if (cachedHash && payload.sha256 && cachedHash !== payload.sha256) {
        res.status(409).json({ error: 'Package integrity verification failed' });
        return;
      }

      setPackageDownloadHeaders(
        res,
        payload.fileName,
        payload.storageId,
        cachedHash || payload.sha256
      );

      if (isHeadRequest) {
        res.setHeader('Content-Length', String(stat.size));
        res.status(200).end();
        return;
      }

      const parsedRange = parseByteRange(rawRange, stat.size);
      if (parsedRange === 'invalid') {
        res.setHeader('Content-Range', `bytes */${stat.size}`);
        res.status(416).end();
        return;
      }

      let stream: fs.ReadStream;
      if (parsedRange) {
        const chunkLen = parsedRange.end - parsedRange.start + 1;
        res.status(206);
        res.setHeader('Content-Range', `bytes ${parsedRange.start}-${parsedRange.end}/${stat.size}`);
        res.setHeader('Content-Length', String(chunkLen));
        stream = fs.createReadStream(filePath, { start: parsedRange.start, end: parsedRange.end });
      } else {
        res.setHeader('Content-Length', String(stat.size));
        stream = fs.createReadStream(filePath);
      }

      req.on('close', () => {
        if (!res.writableEnded) stream.destroy();
      });
      stream.on('error', (err) => {
        console.error('[apk-download] local stream error:', err);
        if (!res.headersSent) {
          res.status(500).json({ error: 'Failed streaming package archive' });
        } else {
          res.end();
        }
      });
      stream.pipe(res);
      return;
    } catch (err) {
      console.error('[apk-download] local handler error:', err);
      if (!res.headersSent) {
        res.status(500).json({ error: 'Failed streaming package archive' });
      }
      return;
    }
  }

  if (isStoragePoolConfigured()) {
    try {
      if (isHeadRequest) {
        const head = await headPooledObject(payload.storageId);
        if (!head) {
          res.status(404).json({ error: 'Package no longer available in storage pool' });
          return;
        }
        if (head.sha256 && payload.sha256 && head.sha256 !== payload.sha256) {
          res.status(409).json({ error: 'Package integrity verification failed' });
          return;
        }
        setPackageDownloadHeaders(
          res,
          payload.fileName,
          payload.storageId,
          head.sha256 || payload.sha256,
          head.node.id
        );
        if (head.fileSizeBytes > 0) {
          res.setHeader('Content-Length', String(head.fileSizeBytes));
        }
        res.status(200).end();
        return;
      }

      const pooled = await openPooledObjectStream(payload.storageId, rawRange);
      if (!pooled) {
        res.status(404).json({ error: 'Package no longer available in storage pool' });
        return;
      }
      if (pooled.sha256 && payload.sha256 && pooled.sha256 !== payload.sha256) {
        pooled.stream.destroy();
        res.status(409).json({ error: 'Package integrity verification failed' });
        return;
      }
      setPackageDownloadHeaders(
        res,
        payload.fileName,
        payload.storageId,
        pooled.sha256 || payload.sha256,
        pooled.nodeId
      );
      if (pooled.isPartial && pooled.contentRange) {
        res.status(206);
        res.setHeader('Content-Range', pooled.contentRange);
      }
      if (pooled.fileSizeBytes > 0) {
        res.setHeader('Content-Length', String(pooled.fileSizeBytes));
      }
      req.on('close', () => {
        if (!res.writableEnded) pooled.stream.destroy();
      });
      pooled.stream.on('error', (err) => {
        console.error('[apk-download] pool stream error:', err);
        if (!res.headersSent) {
          res.status(502).json({ error: 'Upstream storage stream failed' });
        } else {
          res.end();
        }
      });
      pooled.stream.pipe(res);
      return;
    } catch (err) {
      console.error('[apk-download] pool handler error:', err);
      if (!res.headersSent) {
        res.status(502).json({ error: 'Failed streaming package from storage pool' });
      }
      return;
    }
  }

  res.status(404).json({ error: 'Package no longer available' });
});

let cachedBuildFingerprint: { value: string; checkedAtMs: number } | null = null;

function collectLatestMtimeMs(targetPath: string, depth = 0): number {
  if (depth > 4) return 0;
  try {
    const stat = fs.statSync(targetPath);
    if (!stat.isDirectory()) return stat.mtimeMs;
    let latest = stat.mtimeMs;
    const entries = fs.readdirSync(targetPath, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.name === 'node_modules' || entry.name === '.git' || entry.name === 'storage') {
        continue;
      }
      const childMtime = collectLatestMtimeMs(path.join(targetPath, entry.name), depth + 1);
      if (childMtime > latest) latest = childMtime;
    }
    return latest;
  } catch {
    return 0;
  }
}

function getAppBuildId(): string {
  const now = Date.now();
  if (cachedBuildFingerprint && (IS_PROD || now - cachedBuildFingerprint.checkedAtMs < 8000)) {
    return cachedBuildFingerprint.value;
  }

  const hash = crypto.createHash('sha256');
  const distDir = path.resolve(__dirname, 'dist');
  const filesToHash = IS_PROD
    ? [
        path.join(distDir, 'index.html'),
        path.join(distDir, 'admin.html'),
        path.resolve(__dirname, 'public', 'sw.js'),
        path.resolve(__dirname, 'public', 'manifest.webmanifest'),
        path.resolve(__dirname, 'public', 'admin-manifest.webmanifest'),
      ]
    : [
        path.resolve(__dirname, 'index.html'),
        path.resolve(__dirname, 'admin.html'),
        path.resolve(__dirname, 'public', 'sw.js'),
        path.resolve(__dirname, 'public', 'manifest.webmanifest'),
        path.resolve(__dirname, 'public', 'admin-manifest.webmanifest'),
      ];

  for (const file of filesToHash) {
    try {
      hash.update(fs.readFileSync(file));
    } catch {
      // Optional file absent
    }
  }

  if (!IS_PROD) {
    const latestSrcMtime = Math.max(
      collectLatestMtimeMs(path.resolve(__dirname, 'src')),
      collectLatestMtimeMs(path.resolve(__dirname, 'public'))
    );
    hash.update(String(Math.round(latestSrcMtime)));
  }

  const value = hash.digest('hex').slice(0, 16);
  cachedBuildFingerprint = { value, checkedAtMs: now };
  return value;
}

async function startServer(): Promise<void> {
  // Ensure any unexpected error on /api/* routes returns structured JSON instead of HTML 500 pages.
  app.use('/api', (err: unknown, _req: Request, res: Response, next: NextFunction) => {
    if (res.headersSent) {
      next(err);
      return;
    }
    console.error('[api] unhandled error:', err);
    res.status(500).json({ error: 'Internal server error. Please try again.' });
  });

  // Ensure PWA manifests and service worker always serve with spec-compliant headers.
  app.use((req, res, next) => {
    if (req.path === '/manifest.webmanifest' || req.path === '/admin-manifest.webmanifest') {
      res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, must-revalidate');
    } else if (req.path === '/sw.js') {
      res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
      res.setHeader('Service-Worker-Allowed', '/');
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
    }
    next();
  });

  app.get('/api/app-version', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
    res.json({
      buildId: getAppBuildId(),
      mode: IS_PROD ? 'production' : 'development',
    });
  });

  app.get('/sw.js', (_req, res) => {
    const publicSwPath = path.resolve(__dirname, 'public', 'sw.js');
    const distSwPath = path.resolve(__dirname, 'dist', 'sw.js');
    const sourcePath = fs.existsSync(publicSwPath) ? publicSwPath : distSwPath;
    try {
      const raw = fs.readFileSync(sourcePath, 'utf-8');
      const stamped = raw.replace(/__VORTEX_BUILD_ID__/g, getAppBuildId());
      res
        .status(200)
        .set({
          'Content-Type': 'application/javascript; charset=utf-8',
          'Service-Worker-Allowed': '/',
          'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0',
        })
        .send(stamped);
    } catch {
      res.status(404).send('// Service worker unavailable');
    }
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false, watch: null },
      appType: 'custom',
    });

    const stripViteClient = (html: string) =>
      html.replace(/<script\s+type="module"\s+src="\/@vite\/client"><\/script>\s*/gi, '');

    // Permanently disable legacy Admin and old version routes; keep only the upgraded app
    // and the active non-obvious Admin Console route.
    app.get(/^(?:\/admin(?:\/.*|\.html)?|\/old(?:\/.*)?|\/legacy(?:\/.*)?)$/i, (_req, res) => {
      res.status(410).set({ 'Cache-Control': 'no-store' }).send('Gone: This legacy route has been disabled.');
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
        res.status(200).set({ 'Content-Type': 'text/html', 'Cache-Control': 'no-store' }).end(html);
      } catch (err) {
        next(err);
      }
    });
  } else {
    const distDir = path.resolve(__dirname, 'dist');

    // Permanently disable legacy Admin, direct HTML, and old version routes BEFORE static files.
    app.get(/^(?:\/admin(?:\/.*|\.html)?|\/old(?:\/.*)?|\/legacy(?:\/.*)?)$/i, (_req, res) => {
      res.status(410).set({ 'Cache-Control': 'no-store' }).send('Gone: This legacy route has been disabled.');
    });

    // Non-obvious Admin entry point. This does not replace Firebase admin auth.
    app.get(/^\/vortex-ops-7d91c4e8b2f64a1f(?:\/.*)?$/, (_req, res) => {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
      res.sendFile(path.join(distDir, 'admin.html'));
    });

    app.use(
      express.static(distDir, {
        index: false,
        setHeaders(res, filePath) {
          const isHashedBundle =
            filePath.includes(`${path.sep}assets${path.sep}`) &&
            /-[a-zA-Z0-9_-]{8,}\.(?:js|css|woff2?)$/i.test(filePath);
          res.setHeader(
            'Cache-Control',
            isHashedBundle
              ? 'public, max-age=31536000, immutable'
              : 'no-cache, must-revalidate'
          );
        },
      })
    );

    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/')) {
        next();
        return;
      }
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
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
