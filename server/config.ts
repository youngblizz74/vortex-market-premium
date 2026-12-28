import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

export const IS_PROD = process.env.NODE_ENV === 'production';
export const DEFAULT_ADMIN_EMAIL = 'youngblizz74@gmail.com';
export const DEFAULT_SUPPORT_EMAIL = 'vortexsupport@gmail.com';
const ADMIN_EMAIL_FORMAT_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function cleanEnvValue(raw: string | undefined): string {
  if (!raw) return '';
  return raw.trim().replace(/^["']|["']$/g, '').trim();
}

export interface FirebaseServerConfig {
  projectId: string;
  firestoreDatabaseId: string;
  storageBucket: string;
}

export function loadFirebaseServerConfig(): FirebaseServerConfig {
  let projectId = cleanEnvValue(process.env.FIREBASE_PROJECT_ID) || 'regal-fulcrum-w4flp';
  let firestoreDatabaseId = cleanEnvValue(process.env.FIRESTORE_DATABASE_ID) || '(default)';
  let storageBucket = cleanEnvValue(process.env.FIREBASE_STORAGE_BUCKET) || '';

  try {
    const cfgPath = path.resolve(ROOT_DIR, 'firebase-applet-config.json');
    if (fs.existsSync(cfgPath)) {
      const parsed = JSON.parse(fs.readFileSync(cfgPath, 'utf-8')) as Record<string, unknown>;
      if (typeof parsed.projectId === 'string' && parsed.projectId.length > 0) {
        projectId = parsed.projectId;
      }
      if (typeof parsed.firestoreDatabaseId === 'string' && parsed.firestoreDatabaseId.length > 0) {
        firestoreDatabaseId = parsed.firestoreDatabaseId;
      }
      if (typeof parsed.storageBucket === 'string' && parsed.storageBucket.length > 0) {
        storageBucket = parsed.storageBucket;
      }
    }
  } catch {
    // Fall back to environment or default values if config file is unreadable
  }

  return { projectId, firestoreDatabaseId, storageBucket };
}

export const firebaseConfig = loadFirebaseServerConfig();

function resolveSecret(envName: string, fallback?: string): string {
  const val = cleanEnvValue(process.env[envName]);
  if (val.length >= 16) return val;
  if (fallback) return fallback;

  const generated = crypto.randomBytes(32).toString('hex');
  if (IS_PROD) {
    console.warn(
      `[security] ${envName} is missing or shorter than 16 chars in production. Using an ephemeral in-memory secret; tokens will invalidate on restart.`
    );
  }
  return generated;
}

export const DOWNLOAD_SECRET = resolveSecret('DOWNLOAD_TOKEN_SECRET');
export const VIP_RECEIPT_SECRET = resolveSecret('VIP_RECEIPT_SECRET', DOWNLOAD_SECRET);
export const ADMIN_OTP_SECRET = resolveSecret('ADMIN_OTP_SECRET', DOWNLOAD_SECRET);

export function getAuthorizedAdminEmail(): string {
  const candidate = cleanEnvValue(process.env.ADMIN_EMAIL).toLowerCase();
  if (!ADMIN_EMAIL_FORMAT_REGEX.test(candidate) || candidate === DEFAULT_SUPPORT_EMAIL) {
    return DEFAULT_ADMIN_EMAIL;
  }
  return candidate;
}

export function getAuthorizedSupportEmail(): string {
  const candidate = cleanEnvValue(process.env.SUPPORT_EMAIL).toLowerCase();
  if (!ADMIN_EMAIL_FORMAT_REGEX.test(candidate) || candidate === DEFAULT_ADMIN_EMAIL) {
    return DEFAULT_SUPPORT_EMAIL;
  }
  return candidate;
}

export function isAuthorizedAdminEmail(email: string): boolean {
  const normalized = email.trim().toLowerCase();
  return normalized === DEFAULT_ADMIN_EMAIL || normalized === getAuthorizedAdminEmail();
}

export function shouldAllowSandboxPayments(): boolean {
  const flag = cleanEnvValue(process.env.ALLOW_SANDBOX_PAYMENTS).toLowerCase();
  if (flag === 'true' || flag === '1') return true;
  if (flag === 'false' || flag === '0') return false;
  // Default to enabled outside strict live-only mode so existing AI Studio preview/sandbox flows continue to work
  return true;
}

export function hasStrictLivePaymentsOnly(): boolean {
  const flag = cleanEnvValue(process.env.STRICT_LIVE_PAYMENTS).toLowerCase();
  return flag === 'true' || flag === '1';
}
