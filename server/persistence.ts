import crypto from 'crypto';
import { initializeApp, cert, getApps, applicationDefault, type App } from 'firebase-admin/app';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';
import { cleanEnvValue, firebaseConfig } from './config.ts';

let adminApp: App | null = null;
let adminDb: Firestore | null = null;
let initAttempted = false;

export type PersistenceMode = 'firestore' | 'memory';

function tryInitFirestoreAdmin(): Firestore | null {
  if (initAttempted) return adminDb;
  initAttempted = true;

  try {
    const rawSa = cleanEnvValue(process.env.FIREBASE_SERVICE_ACCOUNT_JSON);
    const hasAdc = Boolean(
      cleanEnvValue(process.env.GOOGLE_APPLICATION_CREDENTIALS) ||
        cleanEnvValue(process.env.K_SERVICE) || // Cloud Run
        cleanEnvValue(process.env.FIREBASE_ADMIN_USE_ADC)
    );

    if (!rawSa && !hasAdc) {
      return null;
    }

    if (getApps().length > 0) {
      adminApp = getApps()[0];
    } else if (rawSa) {
      const parsed = JSON.parse(rawSa);
      adminApp = initializeApp({
        credential: cert(parsed),
        projectId: firebaseConfig.projectId,
      });
    } else {
      adminApp = initializeApp({
        credential: applicationDefault(),
        projectId: firebaseConfig.projectId,
      });
    }

    adminDb =
      firebaseConfig.firestoreDatabaseId && firebaseConfig.firestoreDatabaseId !== '(default)'
        ? getFirestore(adminApp, firebaseConfig.firestoreDatabaseId)
        : getFirestore(adminApp);

    adminDb.settings({ ignoreUndefinedProperties: true });
    console.log(
      `[persistence] Firebase Admin Firestore connected (project=${firebaseConfig.projectId}, db=${firebaseConfig.firestoreDatabaseId})`
    );
    return adminDb;
  } catch (err) {
    console.warn(
      '[persistence] Firebase Admin Firestore unavailable, falling back to bounded in-memory storage:',
      err instanceof Error ? err.message : String(err)
    );
    adminDb = null;
    return null;
  }
}

export function getAdminFirestore(): Firestore | null {
  return tryInitFirestoreAdmin();
}

export function getPersistenceMode(): PersistenceMode {
  return tryInitFirestoreAdmin() ? 'firestore' : 'memory';
}

function safeDocId(raw: string): string {
  const hash = crypto.createHash('sha256').update(raw).digest('hex');
  return hash.slice(0, 48);
}

export interface LedgerEntry {
  statusCode: number;
  body: Record<string, unknown>;
}

/**
 * Bounded, dual-mode (Firestore + in-memory cache) idempotency ledger.
 * Ensures duplicate payment verification/order requests return identical results even across restarts.
 */
export class PersistentLedger {
  private readonly cache = new Map<string, LedgerEntry>();
  private readonly collectionName: string;
  private readonly maxEntries: number;
  private readonly ttlMs: number;

  constructor(collectionName: string, maxEntries = 2000, ttlMs = 7 * 24 * 60 * 60_000) {
    this.collectionName = collectionName;
    this.maxEntries = maxEntries;
    this.ttlMs = ttlMs;
  }

  private setCache(key: string, value: LedgerEntry): void {
    if (this.cache.size >= this.maxEntries && !this.cache.has(key)) {
      const oldestKey = this.cache.keys().next().value;
      if (oldestKey !== undefined) {
        this.cache.delete(oldestKey);
      }
    }
    this.cache.set(key, value);
  }

  async get(key: string): Promise<LedgerEntry | undefined> {
    const cached = this.cache.get(key);
    if (cached) return cached;

    const db = getAdminFirestore();
    if (!db) return undefined;

    try {
      const snap = await db.collection(this.collectionName).doc(safeDocId(key)).get();
      if (!snap.exists) return undefined;
      const data = snap.data() as {
        statusCode?: number;
        body?: Record<string, unknown>;
        expiresAtMs?: number;
      };
      if (typeof data.expiresAtMs === 'number' && Date.now() > data.expiresAtMs) {
        return undefined;
      }
      if (typeof data.statusCode === 'number' && data.body && typeof data.body === 'object') {
        const entry = { statusCode: data.statusCode, body: data.body };
        this.setCache(key, entry);
        return entry;
      }
    } catch {
      // Fall through silently if Firestore is transiently unreachable
    }
    return undefined;
  }

  async set(key: string, value: LedgerEntry): Promise<void> {
    this.setCache(key, value);

    const db = getAdminFirestore();
    if (!db) return;

    try {
      await db
        .collection(this.collectionName)
        .doc(safeDocId(key))
        .set({
          keyHash: safeDocId(key),
          statusCode: value.statusCode,
          body: value.body,
          createdAtMs: Date.now(),
          expiresAtMs: Date.now() + this.ttlMs,
        });
    } catch (err) {
      console.warn(`[persistence] Failed to persist ledger entry in ${this.collectionName}:`, err);
    }
  }

  clearMemory(): void {
    this.cache.clear();
  }
}

export interface PersistedAdminOtpRecord {
  email: string;
  codeHash: string;
  expiresAtMs: number;
  cooldownUntilMs: number;
  attemptsLeft: number;
}

const OTP_COLLECTION = 'serverAdminOtps';
const otpMemoryCache = new Map<string, PersistedAdminOtpRecord>();

export const persistentAdminOtpStore = {
  async get(email: string): Promise<PersistedAdminOtpRecord | undefined> {
    const key = email.trim().toLowerCase();
    const db = getAdminFirestore();
    if (db) {
      try {
        const snap = await db.collection(OTP_COLLECTION).doc(safeDocId(key)).get();
        if (snap.exists) {
          const data = snap.data() as PersistedAdminOtpRecord;
          otpMemoryCache.set(key, data);
          return data;
        }
        return undefined;
      } catch {
        // Fall back to in-memory cache
      }
    }
    return otpMemoryCache.get(key);
  },

  async set(email: string, record: PersistedAdminOtpRecord): Promise<void> {
    const key = email.trim().toLowerCase();
    otpMemoryCache.set(key, record);
    const db = getAdminFirestore();
    if (!db) return;
    try {
      await db.collection(OTP_COLLECTION).doc(safeDocId(key)).set(record);
    } catch (err) {
      console.warn('[persistence] Failed to persist admin OTP record:', err);
    }
  },

  async delete(email: string): Promise<void> {
    const key = email.trim().toLowerCase();
    otpMemoryCache.delete(key);
    const db = getAdminFirestore();
    if (!db) return;
    try {
      await db.collection(OTP_COLLECTION).doc(safeDocId(key)).delete();
    } catch {
      // Ignore deletion errors
    }
  },
};

export interface PersistedWebhookEvent {
  id: string;
  gateway: 'nexus' | 'stripe' | 'paypal' | 'flutterwave' | 'mobile_money' | 'harakapay';
  eventType: string;
  reference: string;
  status: string;
  verified: boolean;
  receivedAt: string;
}

const WEBHOOK_COLLECTION = 'serverWebhookEvents';

export async function persistWebhookEvent(event: PersistedWebhookEvent): Promise<void> {
  const db = getAdminFirestore();
  if (!db) return;
  try {
    await db.collection(WEBHOOK_COLLECTION).doc(safeDocId(event.id)).set(event);
  } catch {
    // Non-fatal
  }
}

export async function fetchRecentWebhookEvents(limitCount = 20): Promise<PersistedWebhookEvent[] | null> {
  const db = getAdminFirestore();
  if (!db) return null;
  try {
    const snap = await db
      .collection(WEBHOOK_COLLECTION)
      .orderBy('receivedAt', 'desc')
      .limit(limitCount)
      .get();
    return snap.docs.map((d) => d.data() as PersistedWebhookEvent);
  } catch {
    return null;
  }
}

export async function persistMobileMoneyTx<T extends { txId: string }>(tx: T): Promise<void> {
  const db = getAdminFirestore();
  if (!db) return;
  try {
    await db.collection('serverMobileMoneyTxs').doc(safeDocId(tx.txId)).set(tx);
  } catch {
    // Non-fatal
  }
}

export async function fetchMobileMoneyTx<T>(txId: string): Promise<T | null> {
  const db = getAdminFirestore();
  if (!db) return null;
  try {
    const snap = await db.collection('serverMobileMoneyTxs').doc(safeDocId(txId)).get();
    return snap.exists ? (snap.data() as T) : null;
  } catch {
    return null;
  }
}
