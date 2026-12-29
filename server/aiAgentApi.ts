import crypto from 'crypto';
import express, { type NextFunction, type Request, type Response } from 'express';
import { rateLimit } from 'express-rate-limit';
import { FieldPath, FieldValue, Timestamp, type Firestore } from 'firebase-admin/firestore';
import { z } from 'zod';
import { getAdminFirestore } from './persistence.ts';

type AgentRole = 'reader' | 'operator';

interface AgentRequest extends Request {
  agentRole?: AgentRole;
}

const safeMediaUrl = z
  .string()
  .max(500)
  .refine(
    (value) =>
      value === '' ||
      /^https?:\/\//i.test(value) ||
      value.startsWith('/src/assets/') ||
      value.startsWith('/api/assets/'),
    'Use an HTTPS/HTTP URL or a supported local asset path'
  );

const appUpdateSchema = z
  .object({
    title: z.string().trim().min(2).max(80).optional(),
    category: z.string().trim().min(2).max(50).optional(),
    shortDescription: z.string().trim().max(240).optional(),
    description: z.string().trim().max(10_000).optional(),
    whatsNew: z.string().trim().max(2_000).optional(),
    features: z.array(z.string().trim().min(1).max(200)).max(30).optional(),
    tags: z.array(z.string().trim().min(1).max(40)).max(30).optional(),
    iconUrl: safeMediaUrl.optional(),
    bannerUrl: safeMediaUrl.optional(),
    screenshots: z.array(safeMediaUrl).max(12).optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, 'At least one editable field is required');

const publicAppFields = [
  'title',
  'packageName',
  'developerName',
  'category',
  'type',
  'status',
  'featured',
  'editorsChoice',
  'trending',
  'shortDescription',
  'description',
  'whatsNew',
  'features',
  'tags',
  'iconUrl',
  'bannerUrl',
  'screenshots',
  'currentVersion',
  'currentVersionCode',
  'fileSizeLabel',
  'minAndroid',
  'downloadCount',
  'ratingAvg',
  'ratingCount',
  'pricingType',
  'priceUsd',
  'localPrice',
  'localCurrency',
  'tokenPrice',
] as const;

function validDocumentId(value: unknown): value is string {
  return typeof value === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(value);
}

function configuredApiKeys(): Array<{ key: string; role: AgentRole }> {
  const readerKey = process.env.AI_AGENT_READ_API_KEY?.trim() || '';
  const operatorKey = process.env.AI_AGENT_WRITE_API_KEY?.trim() || '';
  const keys: Array<{ key: string; role: AgentRole }> = [];
  if (readerKey.length >= 32) keys.push({ key: readerKey, role: 'reader' });
  if (operatorKey.length >= 32) keys.push({ key: operatorKey, role: 'operator' });
  return keys;
}

export function authenticateAgentKey(candidate: string): AgentRole | null {
  if (!candidate || candidate.length > 512) return null;
  const actual = Buffer.from(candidate, 'utf8');
  for (const configured of configuredApiKeys()) {
    const expected = Buffer.from(configured.key, 'utf8');
    if (actual.length === expected.length && crypto.timingSafeEqual(actual, expected)) {
      return configured.role;
    }
  }
  return null;
}

function requireAgentRole(minimum: AgentRole) {
  return (req: AgentRequest, res: Response, next: NextFunction): void => {
    const role = req.agentRole;
    if (role !== 'operator' && minimum === 'operator') {
      res.status(403).json({ error: 'Operator role required' });
      return;
    }
    next();
  };
}

function serializeTimestamp(value: unknown): unknown {
  if (value instanceof Timestamp) return value.toDate().toISOString();
  return value;
}

function publicApp(id: string, data: FirebaseFirestore.DocumentData) {
  const result: Record<string, unknown> = { id };
  for (const field of publicAppFields) {
    if (Object.hasOwn(data, field)) result[field] = serializeTimestamp(data[field]);
  }
  return result;
}

function sendFirestoreError(res: Response, error: unknown): void {
  console.error('[ai-agent-api] Firestore operation failed:', error);
  res.status(503).json({ error: 'Database operation unavailable' });
}

export function createAiAgentRouter(getDb: () => Firestore | null = getAdminFirestore) {
  const router = express.Router();

  router.use(
    rateLimit({
      windowMs: 60_000,
      limit: 30,
      standardHeaders: true,
      legacyHeaders: false,
      message: { error: 'Too many agent API requests' },
    })
  );

  router.use((req: AgentRequest, res: Response, next: NextFunction) => {
    if (configuredApiKeys().length === 0) {
      res.status(503).json({ error: 'Agent API is not configured' });
      return;
    }
    const match = (req.headers.authorization || '').match(/^Bearer\s+(.+)$/i);
    const role = match ? authenticateAgentKey(match[1]) : null;
    if (!role) {
      res.status(401).json({ error: 'Valid agent API bearer token required' });
      return;
    }
    req.agentRole = role;
    next();
  });

  router.get('/apps', async (req: AgentRequest, res: Response) => {
    const requestedStatus = typeof req.query.status === 'string' ? req.query.status : undefined;
    const status = requestedStatus || (req.agentRole === 'operator' ? undefined : 'approved');
    if (
      status !== undefined &&
      !['approved', 'pending', 'rejected', 'suspended'].includes(status)
    ) {
      res.status(400).json({ error: 'Invalid app status filter' });
      return;
    }
    if (req.agentRole !== 'operator' && status !== 'approved') {
      res.status(403).json({ error: 'Reader role may only access approved apps' });
      return;
    }

    const limit = Number(req.query.limit ?? 25);
    if (!Number.isInteger(limit) || limit < 1 || limit > 50) {
      res.status(400).json({ error: 'limit must be an integer from 1 to 50' });
      return;
    }
    const cursor = req.query.cursor;
    if (cursor !== undefined && !validDocumentId(cursor)) {
      res.status(400).json({ error: 'Invalid pagination cursor' });
      return;
    }

    const db = getDb();
    if (!db) {
      res.status(503).json({ error: 'Firestore Admin is not configured' });
      return;
    }

    try {
      let query: FirebaseFirestore.Query = db.collection('apps');
      if (status) query = query.where('status', '==', status);
      query = query.orderBy(FieldPath.documentId()).limit(limit + 1);
      if (cursor) query = query.startAfter(cursor);
      const snapshot = await query.get();
      const hasMore = snapshot.docs.length > limit;
      const docs = snapshot.docs.slice(0, limit);
      res.json({
        items: docs.map((doc) => publicApp(doc.id, doc.data())),
        nextCursor: hasMore ? docs.at(-1)?.id ?? null : null,
      });
    } catch (error) {
      sendFirestoreError(res, error);
    }
  });

  router.get('/apps/:appId', async (req: AgentRequest, res: Response) => {
    const { appId } = req.params;
    if (!validDocumentId(appId)) {
      res.status(400).json({ error: 'Invalid app ID' });
      return;
    }
    const db = getDb();
    if (!db) {
      res.status(503).json({ error: 'Firestore Admin is not configured' });
      return;
    }

    try {
      const snapshot = await db.collection('apps').doc(appId).get();
      if (!snapshot.exists) {
        res.status(404).json({ error: 'App not found' });
        return;
      }
      const data = snapshot.data()!;
      if (req.agentRole !== 'operator' && data.status !== 'approved') {
        res.status(404).json({ error: 'App not found' });
        return;
      }
      res.json({ item: publicApp(snapshot.id, data) });
    } catch (error) {
      sendFirestoreError(res, error);
    }
  });

  router.patch(
    '/apps/:appId',
    requireAgentRole('operator'),
    async (req: AgentRequest, res: Response) => {
      const { appId } = req.params;
      if (!validDocumentId(appId)) {
        res.status(400).json({ error: 'Invalid app ID' });
        return;
      }
      const parsed = appUpdateSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: 'Invalid app update',
          details: parsed.error.issues.map(({ path, message }) => ({
            path: path.join('.'),
            message,
          })),
        });
        return;
      }
      const db = getDb();
      if (!db) {
        res.status(503).json({ error: 'Firestore Admin is not configured' });
        return;
      }

      try {
        const doc = db.collection('apps').doc(appId);
        const update = {
          ...parsed.data,
          updatedAt: FieldValue.serverTimestamp(),
        };
        const exists = await db.runTransaction(async (transaction) => {
          const snapshot = await transaction.get(doc);
          if (!snapshot.exists) return false;
          transaction.update(doc, update);
          transaction.create(db.collection('aiAgentAuditLogs').doc(), {
            actor: 'ai-agent:operator',
            action: 'app.update',
            appId,
            fields: Object.keys(parsed.data),
            createdAt: FieldValue.serverTimestamp(),
          });
          return true;
        });
        if (!exists) {
          res.status(404).json({ error: 'App not found' });
          return;
        }
        const updated = await doc.get();
        res.json({ item: publicApp(updated.id, updated.data()!) });
      } catch (error) {
        sendFirestoreError(res, error);
      }
    }
  );

  router.get('/users/summary', requireAgentRole('operator'), async (_req, res) => {
    const db = getDb();
    if (!db) {
      res.status(503).json({ error: 'Firestore Admin is not configured' });
      return;
    }
    try {
      const users = db.collection('users');
      const [all, standard, developers, admins] = await Promise.all([
        users.count().get(),
        users.where('role', '==', 'user').count().get(),
        users.where('role', '==', 'developer').count().get(),
        users.where('role', '==', 'admin').count().get(),
      ]);
      res.json({
        total: all.data().count,
        byRole: {
          user: standard.data().count,
          developer: developers.data().count,
          admin: admins.data().count,
        },
      });
    } catch (error) {
      sendFirestoreError(res, error);
    }
  });

  router.get('/downloads/summary', requireAgentRole('operator'), async (req, res) => {
    const appId = req.query.appId;
    if (appId !== undefined && !validDocumentId(appId)) {
      res.status(400).json({ error: 'Invalid app ID' });
      return;
    }
    const db = getDb();
    if (!db) {
      res.status(503).json({ error: 'Firestore Admin is not configured' });
      return;
    }
    try {
      let query: FirebaseFirestore.Query = db.collectionGroup('downloads');
      if (appId) query = query.where('appId', '==', appId);
      const result = await query.count().get();
      res.json({ appId: appId || null, total: result.data().count });
    } catch (error) {
      sendFirestoreError(res, error);
    }
  });

  return router;
}

export const aiAgentAppUpdateSchema = appUpdateSchema;
