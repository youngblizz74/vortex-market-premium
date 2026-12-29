import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { createServer, type Server } from 'node:http';
import {
  aiAgentAppUpdateSchema,
  authenticateAgentKey,
  createAiAgentRouter,
} from '../server/aiAgentApi.ts';

const originalReadKey = process.env.AI_AGENT_READ_API_KEY;
const originalWriteKey = process.env.AI_AGENT_WRITE_API_KEY;
const readerKey = 'reader-key-for-tests-0123456789abcdef';
const operatorKey = 'operator-key-for-tests-0123456789ab';

process.env.AI_AGENT_READ_API_KEY = readerKey;
process.env.AI_AGENT_WRITE_API_KEY = operatorKey;

const app = express();
app.use(express.json());
app.use('/api/agent/v1', createAiAgentRouter(() => null));
const server: Server = createServer(app);

const serverReady = new Promise<number>((resolve) => {
  server.listen(0, '127.0.0.1', () => {
    const address = server.address();
    assert.ok(address && typeof address !== 'string');
    resolve(address.port);
  });
});

after(() => {
  server.close();
  if (originalReadKey === undefined) delete process.env.AI_AGENT_READ_API_KEY;
  else process.env.AI_AGENT_READ_API_KEY = originalReadKey;
  if (originalWriteKey === undefined) delete process.env.AI_AGENT_WRITE_API_KEY;
  else process.env.AI_AGENT_WRITE_API_KEY = originalWriteKey;
});

test('agent API keys resolve to separate least-privilege roles', () => {
  assert.equal(authenticateAgentKey(readerKey), 'reader');
  assert.equal(authenticateAgentKey(operatorKey), 'operator');
  assert.equal(authenticateAgentKey('wrong-agent-key'), null);
  assert.equal(authenticateAgentKey(''), null);
});

test('app updates allow content fields but reject privileged and unknown fields', () => {
  assert.equal(
    aiAgentAppUpdateSchema.safeParse({
      title: 'Updated title',
      description: 'Updated description',
      tags: ['safe'],
    }).success,
    true
  );
  assert.equal(
    aiAgentAppUpdateSchema.safeParse({ status: 'approved' }).success,
    false
  );
  assert.equal(
    aiAgentAppUpdateSchema.safeParse({ apkStorageId: 'private-package.apk' }).success,
    false
  );
  assert.equal(
    aiAgentAppUpdateSchema.safeParse({ iconUrl: 'javascript:alert(1)' }).success,
    false
  );
  assert.equal(aiAgentAppUpdateSchema.safeParse({}).success, false);
});

test('agent routes enforce authentication and operator-only data scopes', async () => {
  const port = await serverReady;
  const baseUrl = `http://127.0.0.1:${port}/api/agent/v1`;

  const unauthenticated = await fetch(`${baseUrl}/apps`);
  assert.equal(unauthenticated.status, 401);

  const readerSummary = await fetch(`${baseUrl}/users/summary`, {
    headers: { Authorization: `Bearer ${readerKey}` },
  });
  assert.equal(readerSummary.status, 403);

  const operatorSummary = await fetch(`${baseUrl}/users/summary`, {
    headers: { Authorization: `Bearer ${operatorKey}` },
  });
  assert.equal(operatorSummary.status, 503);
});
