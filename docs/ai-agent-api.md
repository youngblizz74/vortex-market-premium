# External AI agent API

The backend exposes a scoped Firestore API at `/api/agent/v1`. It uses the
existing Firebase Admin initialization and Firestore database configured for
the application. Admin credentials are read from
`FIREBASE_SERVICE_ACCOUNT_JSON` or Application Default Credentials; never put
service-account JSON in source control or send it to the external agent.

## Configure credentials

Set two independent, randomly generated secrets in the backend's deployment
secret manager:

- `AI_AGENT_READ_API_KEY`: approved app data only.
- `AI_AGENT_WRITE_API_KEY`: app content edits and aggregate user/download counts.

Each key must be at least 32 characters. Keep the write key only in the trusted
agent's server-side secret store. Do not put either key in browser code or
prompts. The endpoints stay disabled until at least one valid key is configured.
Rotate a key by replacing it in both systems.

## Authentication and roles

Send the key as `Authorization: Bearer <key>`. The API is rate-limited to 30
requests per minute per client IP.

| Route | Reader | Operator |
| --- | --- | --- |
| `GET /apps?limit=25&cursor=<id>` | Approved apps | All app statuses |
| `GET /apps/:appId` | Approved apps only | Any app |
| `PATCH /apps/:appId` | Denied | Allowlisted content fields |
| `GET /users/summary` | Denied | Aggregate counts by account role |
| `GET /downloads/summary?appId=<id>` | Denied | Aggregate download count |

App pagination accepts `limit` from 1 to 50. A reader cannot request a
non-approved status. App responses use an explicit public-field projection;
they omit owner UIDs, storage object IDs, and other private fields.

The write route accepts only `title`, `category`, `shortDescription`,
`description`, `whatsNew`, `features`, `tags`, `iconUrl`, `bannerUrl`, and
`screenshots`, with length and URL validation. It cannot change app status,
ownership, pricing, version metadata, APK storage references, or signatures.
Each successful update is committed with an entry in `aiAgentAuditLogs`.

User profile documents and individual download records are never returned or
updated by this API. User and download routes expose counts only. Firebase
Admin SDK calls bypass Firestore Security Rules, so these route-level
allowlists and role checks are mandatory and must not be replaced with
client-supplied collection or document paths.

## Example

```sh
curl -H "Authorization: Bearer $AI_AGENT_READ_API_KEY" \
  "https://YOUR_BACKEND/api/agent/v1/apps?limit=25"
```

```sh
curl -X PATCH \
  -H "Authorization: Bearer $AI_AGENT_WRITE_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"shortDescription":"A concise updated description"}' \
  "https://YOUR_BACKEND/api/agent/v1/apps/APP_ID"
```
