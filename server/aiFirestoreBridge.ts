import crypto from 'crypto';
import express, { type NextFunction, type Request, type Response, type Router } from 'express';
import rateLimit from 'express-rate-limit';
import { FieldValue, type CollectionReference, type DocumentData, type Query } from 'firebase-admin/firestore';
import { z } from 'zod';
import { cleanEnvValue, firebaseConfig } from './config.ts';
import { getAdminFirestore } from './persistence.ts';
import { isVerifiedAdminUser, type VerifiedAuthUser } from './security.ts';

export type AiAgentRole = 'reader' | 'operator' | 'admin';

export interface AiAgentAuthContext {
  principal: string;
  role: AiAgentRole;
  authMethod: 'api_key' | 'firebase_admin';
}

export interface AiBridgeDeps {
  verifyFirebaseIdToken?: (idToken: string) => Promise<VerifiedAuthUser | null>;
}

const ALLOWED_COLLECTIONS = ['apps', 'users', 'downloads'] as const;
type AllowedCollection = (typeof ALLOWED_COLLECTIONS)[number];

const DOC_ID_REGEX = /^[a-zA-Z0-9_-]{1,128}$/;

interface CollectionPolicy {
  redactedFields: Set<string>;
  updatableFieldsByRole: Record<AiAgentRole, Set<string>>;
  filterableFields: Set<string>;
}

const COLLECTION_POLICIES: Record<AllowedCollection, CollectionPolicy> = {
  apps: {
    redactedFields: new Set(['internalNotes', 'adminSecret']),
    filterableFields: new Set([
      'status',
      'category',
      'type',
      'featured',
      'editorsChoice',
      'trending',
      'pricingType',
      'developerId',
      'developerOwnerUid',
      'packageName',
    ]),
    updatableFieldsByRole: {
      reader: new Set(),
      operator: new Set([
        'status',
        'featured',
        'editorsChoice',
        'trending',
        'shortDescription',
        'description',
        'tags',
        'category',
      ]),
      admin: new Set([
        'status',
        'featured',
        'editorsChoice',
        'trending',
        'shortDescription',
        'description',
        'tags',
        'category',
        'title',
        'pricingType',
        'priceUsd',
        'tokenPrice',
        'vipAccessTypes',
        'vipTiers',
      ]),
    },
  },
  users: {
    redactedFields: new Set([
      'otpHash',
      'verificationProof',
      'fcmToken',
      'privateKey',
      'secret',
    ]),
    filterableFields: new Set(['role', 'accountType', 'country', 'vipTier', 'status']),
    updatableFieldsByRole: {
      reader: new Set(),
      operator: new Set(['supportNotes', 'flagReason']),
      admin: new Set(['supportNotes', 'flagReason', 'status', 'accountType']),
    },
  },
  downloads: {
    redactedFields: new Set(['downloadToken', 'ipAddress']),
    filterableFields: new Set(['appId', 'userId', 'uid', 'versionCode', 'status']),
    updatableFieldsByRole: {
      reader: new Set(),
      operator: new Set(['status', 'notes']),
      admin: new Set(['status', 'notes', 'verified']),
    },
  },
};

const ROLE_WEIGHT: Record<AiAgentRole, number> = {
  reader: 1,
  operator: 2,
  admin: 3,
};

function hasRequiredRole(actual: AiAgentRole, required: AiAgentRole): boolean {
  return ROLE_WEIGHT[actual] >= ROLE_WEIGHT[required];
}

function timingSafeEqualStr(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Loads API keys from environment variables without hardcoding any secrets.
 * Supports:
 * - AI_AGENT_API_KEYS='{"<key>":"admin"}' or comma-separated "<key>:<role>"
 * - AI_AGENT_READER_KEY, AI_AGENT_OPERATOR_KEY, AI_AGENT_ADMIN_KEY
 */
function loadConfiguredApiKeys(): Array<{ key: string; role: AiAgentRole; label: string }> {
  const entries: Array<{ key: string; role: AiAgentRole; label: string }> = [];

  const addIfValid = (rawKey: string | undefined, role: AiAgentRole, label: string) => {
    const cleaned = cleanEnvValue(rawKey);
    if (cleaned.length >= 16) {
      entries.push({ key: cleaned, role, label });
    }
  };

  addIfValid(process.env.AI_AGENT_READER_KEY, 'reader', 'env-reader');
  addIfValid(process.env.AI_AGENT_OPERATOR_KEY, 'operator', 'env-operator');
  addIfValid(process.env.AI_AGENT_ADMIN_KEY, 'admin', 'env-admin');

  const rawMulti = cleanEnvValue(process.env.AI_AGENT_API_KEYS);
  if (rawMulti) {
    if (rawMulti.startsWith('{')) {
      try {
        const parsed = JSON.parse(rawMulti) as Record<string, unknown>;
        for (const [k, v] of Object.entries(parsed)) {
          if (v === 'reader' || v === 'operator' || v === 'admin') {
            addIfValid(k, v, `env-json-${v}`);
          }
        }
      } catch {
        console.warn('[ai-firestore-bridge] Failed to parse AI_AGENT_API_KEYS JSON');
      }
    } else {
      for (const pair of rawMulti.split(',')) {
        const idx = pair.lastIndexOf(':');
        if (idx > 0) {
          const k = pair.slice(0, idx);
          const r = pair.slice(idx + 1).trim();
          if (r === 'reader' || r === 'operator' || r === 'admin') {
            addIfValid(k, r, `env-list-${r}`);
          }
        }
      }
    }
  }

  return entries;
}

function sanitizeDocForRole(
  collection: AllowedCollection,
  data: DocumentData,
  role: AiAgentRole
): Record<string, unknown> {
  const policy = COLLECTION_POLICIES[collection];
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(data)) {
    if (role !== 'admin' && policy.redactedFields.has(key)) {
      continue;
    }
    out[key] = value;
  }
  return out;
}

const querySchema = z.object({
  collection: z.enum(ALLOWED_COLLECTIONS),
  userId: z.string().regex(DOC_ID_REGEX).optional(),
  filters: z
    .array(
      z.object({
        field: z.string().min(1).max(64),
        op: z.enum(['==', '!=', '<', '<=', '>', '>=', 'array-contains']),
        value: z.union([z.string(), z.number(), z.boolean(), z.null()]),
      })
    )
    .max(5)
    .optional(),
  orderBy: z
    .object({
      field: z.string().min(1).max(64),
      direction: z.enum(['asc', 'desc']).default('desc'),
    })
    .optional(),
  limit: z.number().int().min(1).max(100).default(25),
});

const updateSchema = z.object({
  userId: z.string().regex(DOC_ID_REGEX).optional(),
  updates: z.record(z.string(), z.unknown()).refine((obj) => Object.keys(obj).length > 0, {
    message: 'At least one field is required in updates.',
  }),
  reason: z.string().min(3).max(240).optional(),
});

function resolveTargetCollectionRef(
  collection: AllowedCollection,
  userId?: string
): { ref: CollectionReference | Query; isCollectionGroup: boolean } {
  const db = getAdminFirestore();
  if (!db) {
    throw new Error('FIRESTORE_UNAVAILABLE');
  }
  if (collection === 'downloads') {
    if (userId) {
      return {
        ref: db.collection('users').doc(userId).collection('downloads'),
        isCollectionGroup: false,
      };
    }
    return { ref: db.collectionGroup('downloads'), isCollectionGroup: true };
  }
  return { ref: db.collection(collection), isCollectionGroup: false };
}

/**
 * Express router providing authenticated, role-based Firestore access for external AI agents.
 */
export function createAiFirestoreRouter(deps: AiBridgeDeps = {}): Router {
  const router = express.Router();

  const bridgeLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 120,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'AI agent rate limit exceeded. Please slow down.' },
  });

  router.use(bridgeLimiter);

  const requireAiAuth =
    (minRole: AiAgentRole) => async (req: Request, res: Response, next: NextFunction) => {
      const apiKeyHeader =
        typeof req.headers['x-ai-api-key'] === 'string' ? req.headers['x-ai-api-key'].trim() : '';
      const authHeader =
        typeof req.headers.authorization === 'string' ? req.headers.authorization.trim() : '';
      const bearerToken = authHeader.match(/^Bearer\s+(.+)$/i)?.[1]?.trim() || '';

      let authCtx: AiAgentAuthContext | null = null;

      // 1. Check dedicated AI API keys (env-configured)
      const candidateKey = apiKeyHeader || (bearerToken && !bearerToken.includes('.') ? bearerToken : '');
      if (candidateKey) {
        const configured = loadConfiguredApiKeys();
        for (const entry of configured) {
          if (timingSafeEqualStr(candidateKey, entry.key)) {
            authCtx = {
              principal: entry.label,
              role: entry.role,
              authMethod: 'api_key',
            };
            break;
          }
        }
      }

      // 2. Fallback: Firebase Admin ID token (JWT)
      if (!authCtx && bearerToken && bearerToken.includes('.') && deps.verifyFirebaseIdToken) {
        const user = await deps.verifyFirebaseIdToken(bearerToken);
        if (isVerifiedAdminUser(user)) {
          authCtx = {
            principal: user!.email || user!.uid,
            role: 'admin',
            authMethod: 'firebase_admin',
          };
        }
      }

      if (!authCtx) {
        res.status(401).json({ error: 'Unauthorized: valid AI agent API key or Admin token required.' });
        return;
      }

      if (!hasRequiredRole(authCtx.role, minRole)) {
        res.status(403).json({
          error: `Forbidden: requires '${minRole}' role (current role: '${authCtx.role}').`,
        });
        return;
      }

      (req as Request & { aiAuth?: AiAgentAuthContext }).aiAuth = authCtx;
      next();
    };

  router.get('/health', requireAiAuth('reader'), (req, res) => {
    const authCtx = (req as Request & { aiAuth?: AiAgentAuthContext }).aiAuth!;
    const db = getAdminFirestore();
    res.json({
      ok: Boolean(db),
      connected: Boolean(db),
      projectId: firebaseConfig.projectId,
      firestoreDatabaseId: firebaseConfig.firestoreDatabaseId,
      role: authCtx.role,
      principal: authCtx.principal,
    });
  });

  router.post('/query', requireAiAuth('reader'), async (req, res) => {
    const parsed = querySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid query payload', details: parsed.error.flatten() });
      return;
    }
    const authCtx = (req as Request & { aiAuth?: AiAgentAuthContext }).aiAuth!;
    const { collection, userId, filters, orderBy, limit } = parsed.data;
    const policy = COLLECTION_POLICIES[collection];

    try {
      if (filters) {
        for (const f of filters) {
          if (!policy.filterableFields.has(f.field)) {
            res.status(400).json({
              error: `Field '${f.field}' is not filterable on collection '${collection}'.`,
            });
            return;
          }
        }
      }

      if (orderBy && !policy.filterableFields.has(orderBy.field) && orderBy.field !== 'updatedAt') {
        res.status(400).json({
          error: `Field '${orderBy.field}' cannot be used for ordering on '${collection}'.`,
        });
        return;
      }

      let { ref } = resolveTargetCollectionRef(collection, userId);

      if (filters) {
        for (const f of filters) {
          ref = ref.where(f.field, f.op, f.value);
        }
      }

      if (orderBy) {
        ref = ref.orderBy(orderBy.field, orderBy.direction);
      }

      const snap = await ref.limit(limit).get();
      const items = snap.docs.map((doc) => ({
        id: doc.id,
        path: doc.ref.path,
        data: sanitizeDocForRole(collection, doc.data(), authCtx.role),
      }));

      res.json({ collection, count: items.length, items });
    } catch (err) {
      if (err instanceof Error && err.message === 'FIRESTORE_UNAVAILABLE') {
        res.status(503).json({ error: 'Firestore Admin SDK is not initialized. Check server credentials.' });
        return;
      }
      console.error('[ai-firestore-bridge] query error:', err);
      res.status(500).json({ error: 'Failed to query Firestore collection.' });
    }
  });

  router.get('/collections/:collection/:docId', requireAiAuth('reader'), async (req, res) => {
    const rawCol = String(req.params.collection || '');
    const docId = String(req.params.docId || '');
    const userId = typeof req.query.userId === 'string' ? req.query.userId : undefined;

    if (!ALLOWED_COLLECTIONS.includes(rawCol as AllowedCollection)) {
      res.status(400).json({ error: 'Unsupported collection.' });
      return;
    }
    if (!DOC_ID_REGEX.test(docId)) {
      res.status(400).json({ error: 'Invalid document ID.' });
      return;
    }
    if (rawCol === 'downloads' && (!userId || !DOC_ID_REGEX.test(userId))) {
      res.status(400).json({ error: 'Valid userId query parameter is required to read a download document.' });
      return;
    }

    const collection = rawCol as AllowedCollection;
    const authCtx = (req as Request & { aiAuth?: AiAgentAuthContext }).aiAuth!;

    try {
      const db = getAdminFirestore();
      if (!db) {
        res.status(503).json({ error: 'Firestore Admin SDK is not initialized.' });
        return;
      }
      const docRef =
        collection === 'downloads'
          ? db.collection('users').doc(userId!).collection('downloads').doc(docId)
          : db.collection(collection).doc(docId);

      const snap = await docRef.get();
      if (!snap.exists) {
        res.status(404).json({ error: 'Document not found.' });
        return;
      }

      res.json({
        id: snap.id,
        path: snap.ref.path,
        data: sanitizeDocForRole(collection, snap.data() || {}, authCtx.role),
      });
    } catch (err) {
      console.error('[ai-firestore-bridge] read error:', err);
      res.status(500).json({ error: 'Failed to read Firestore document.' });
    }
  });

  router.patch('/collections/:collection/:docId', requireAiAuth('operator'), async (req, res) => {
    const rawCol = String(req.params.collection || '');
    const docId = String(req.params.docId || '');
    if (!ALLOWED_COLLECTIONS.includes(rawCol as AllowedCollection)) {
      res.status(400).json({ error: 'Unsupported collection.' });
      return;
    }
    if (!DOC_ID_REGEX.test(docId)) {
      res.status(400).json({ error: 'Invalid document ID.' });
      return;
    }

    const parsed = updateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid update payload', details: parsed.error.flatten() });
      return;
    }

    const collection = rawCol as AllowedCollection;
    const authCtx = (req as Request & { aiAuth?: AiAgentAuthContext }).aiAuth!;
    const { userId, updates, reason } = parsed.data;

    if (collection === 'downloads' && !userId) {
      res.status(400).json({ error: 'userId is required when updating a user download document.' });
      return;
    }

    const allowedFields = COLLECTION_POLICIES[collection].updatableFieldsByRole[authCtx.role];
    const filteredUpdates: Record<string, unknown> = {};
    const rejectedFields: string[] = [];

    for (const [key, val] of Object.entries(updates)) {
      if (!allowedFields.has(key)) {
        rejectedFields.push(key);
        continue;
      }
      filteredUpdates[key] = val;
    }

    if (rejectedFields.length > 0) {
      res.status(403).json({
        error: `Field(s) not permitted for role '${authCtx.role}' on '${collection}': ${rejectedFields.join(', ')}`,
      });
      return;
    }

    try {
      const db = getAdminFirestore();
      if (!db) {
        res.status(503).json({ error: 'Firestore Admin SDK is not initialized.' });
        return;
      }

      const docRef =
        collection === 'downloads'
          ? db.collection('users').doc(userId!).collection('downloads').doc(docId)
          : db.collection(collection).doc(docId);

      const snap = await docRef.get();
      if (!snap.exists) {
        res.status(404).json({ error: 'Document not found.' });
        return;
      }

      await docRef.update({
        ...filteredUpdates,
        updatedAt: FieldValue.serverTimestamp(),
        lastModifiedByAi: authCtx.principal,
      });

      await db.collection('aiAgentAuditLogs').add({
        principal: authCtx.principal,
        role: authCtx.role,
        collection,
        docPath: docRef.path,
        updatedFields: Object.keys(filteredUpdates),
        reason: reason || 'ai-agent-update',
        createdAt: FieldValue.serverTimestamp(),
      });

      res.json({
        ok: true,
        id: docId,
        path: docRef.path,
        updatedFields: Object.keys(filteredUpdates),
      });
    } catch (err) {
      console.error('[ai-firestore-bridge] update error:', err);
      res.status(500).json({ error: 'Failed to update Firestore document.' });
    }
  });

  return router;
}
