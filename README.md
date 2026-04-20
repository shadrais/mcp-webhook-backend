# mcp-webhook-backend

Minimal Node.js + Express service that logs **every** inbound webhook request from the 11Labs MCP so we can inspect the real payload shape before building the production webhook handlers.

Every request is persisted in **two** places:

1. **MongoDB** — full structured document (headers, query, params, body, raw body, timing, response) in the `webhooklogs` collection.
2. **Files under `LOG_DIR`**:
   - `webhooks-YYYY-MM-DD.log` — human-readable daily append-only log (never rotated, never deleted).
   - `requests/<timestamp>_<uuid>.json` — one JSON file per request with the complete entry.

The service responds `200 OK` immediately and persists in the background so the provider never times out.

---

## Endpoints

| Method | Path              | Purpose                                                    |
| ------ | ----------------- | ---------------------------------------------------------- |
| ANY    | `/webhook`        | Main webhook sink. Logs and acks.                          |
| ANY    | `/webhook/:name`  | Named sink, e.g. `/webhook/elevenlabs-call-ended`.          |
| ANY    | `/w/*`            | Catch-all so any path the provider sends to is captured.   |
| GET    | `/health`         | Liveness probe for Dokploy / Traefik.                      |
| GET    | `/logs/recent`    | Last N logs from Mongo. Query: `?limit=50&source=xxx`.     |
| GET    | `/logs/:id`       | Fetch a single stored log by its UUID.                     |

---

## Local run

```bash
cp .env.example .env
# fill in MONGODB_URI
npm install
npm start
```

Send a test webhook:

```bash
curl -X POST http://localhost:3000/webhook/test \
  -H "Content-Type: application/json" \
  -d '{"hello":"world","tool":"11labs"}'
```

You will see:

- a new document in Mongo (`webhooklogs` collection),
- a line appended to `logs/webhooks-<today>.log`,
- a full JSON dump in `logs/requests/<ts>_<uuid>.json`.

---

## Deploy to Dokploy (one-click, no Dockerfile)

1. **Create the application** in Dokploy → _Application_ → connect this Git repo (or upload).
2. **Build type**: leave as **Nixpacks** (the default). Dokploy will detect `package.json` + `nixpacks.toml` and:
   - install with `npm ci --omit=dev`
   - start with `npm start`
3. **Port**: set the application port to `3000` (matches the default `PORT` env).
4. **Environment variables** (Dokploy → _Environment_ tab):

   ```env
   PORT=3000
   HOST=0.0.0.0
   MONGODB_URI=mongodb://user:pass@host:27017/mcp_webhooks?authSource=admin
   MONGODB_DB_NAME=mcp_webhooks
   LOG_DIR=/app/logs
   ```

5. **Persistent volume** (so log files survive redeploys):
   - Dokploy → _Volumes_ → add a volume mount:
     - Mount type: **Volume**
     - Host / Volume name: `mcp-webhook-logs`
     - Container path: `/app/logs`
6. **Domain**: add a domain in Dokploy → _Domains_. It will auto-provision HTTPS via Traefik.
7. Click **Deploy**. Dokploy pulls, builds with Nixpacks, and starts the service. The 11Labs MCP can now send webhooks to `https://<your-domain>/webhook`.

### Health check

Point Dokploy's health check at `GET /health`. It returns `{ "status": "ok" }`.

---

## What gets captured

For every request the service stores:

- `receivedAt`, `source` (path name or `default`)
- `method`, `url`, `originalUrl`, `path`, `baseUrl`, `protocol`, `httpVersion`, `hostname`
- `ip`, `ips` (respects `trust proxy` for Traefik / Dokploy)
- `headers` (full), `contentType`, `contentLength`, `userAgent`
- `query`, `params`, `cookies`
- `body` (parsed JSON / urlencoded / text / raw)
- `rawBody` (exact UTF-8 string as received — useful for signature verification later)
- `response.status`, `response.body`, `response.durationMs`

This is intentionally over-capturing so we have enough data to design the real webhook logic.

---

## Notes

- Log files are **append-only** and **never rotated or deleted** (short-term debugging tool, as requested). If disk usage becomes a concern later, attach a bigger volume or add a manual cleanup job.
- If MongoDB is temporarily unreachable the service keeps working and still writes file logs; it logs a warning and resumes DB writes when the connection recovers.
- Body size limit is 25 MB; bump it in `src/index.js` if 11Labs ever sends larger payloads.
