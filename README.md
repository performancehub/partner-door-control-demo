# Performance Hub: Partner API Door/Gate Controller Control Demo

This sample is a small downloadable SaaS-style app for partners integrating with the Performance Hub Partner API Door/Gate Controller endpoints.

[View the Partner API documentation](https://docs.performancehub.co/api-docs/partner#access-control-doors-list)

![Partner Door Control Demo dashboard](./public/app-screenshot.png)

It demonstrates the recommended flow:

1. Your partner application decides whether a member is allowed to enter.
2. Your server calls Performance Hub with your partner API key.
3. Performance Hub sends the command to the Door/Gate Controller.
4. The API returns success only after the physical relay confirms it unlocked.

## What This Sample Shows

- Authenticating to the Partner API with HTTP Basic Auth using the API key as the username and an empty password.
- Discovering facilities available to the partner account with `GET /facilities`.
- Listing Door/Gate Controllers with `GET /access-control/doors?facility_id=...`.
- Refreshing a single Door/Gate Controller with `GET /access-control/doors/{door_id}`.
- Unlocking a Door/Gate Controller with `POST /access-control/doors/{door_id}/unlock`.
- Keeping the partner API key on the server side of the sample app.
- Inspecting local app requests and proxied Partner API requests in the developer API log.
- Opening the relevant Partner API docs directly from each Partner API log entry.

## Run Locally

Install dependencies:

```bash
npm install
```

Start the demo:

```bash
npm start
```

Open [http://localhost:3000](http://localhost:3000). If another app is already using port `3000`, Next.js automatically chooses the next available port and prints it in the terminal.

On first load, choose the stage or production Partner API endpoint, then paste your Performance Hub partner API key into the setup panel. The sample verifies it with `GET /auth/ping`, stores the key and endpoint in an in-memory session on the local server, and sets an httpOnly browser cookie that only contains the session ID.

After setup, the dashboard discovers facilities, lists Door/Gate Controllers for the selected facility, and lets you submit an unlock request. The bottom developer API log shows each Partner API request/response, with local app proxy requests hidden by default.

## Optional Environment Setup

You can also configure the sample with environment variables:

```bash
cp .env.example .env.local
```

Then edit `.env.local`:

```bash
PH_PARTNER_API_BASE_URL=https://stage.partner-api.performancehub.co/partner/v1
PH_PARTNER_SECRET_KEY=sk_live_YOUR_PARTNER_SECRET_KEY
NEXT_PUBLIC_PH_PARTNER_DOCS_URL=https://docs.performancehub.co/api-docs/partner
```

Supported Partner API hosts are:

- `stage.partner-api.performancehub.co`
- `partner-api.performancehub.co`

If `PH_PARTNER_SECRET_KEY` is set, the sample uses that key instead of asking for one in the browser.

`NEXT_PUBLIC_PH_PARTNER_DOCS_URL` controls where the developer toolbar opens documentation links for each logged API request.

## Security Model

Do not put partner API secret keys in browser code, localStorage, mobile apps, or public repositories.

This sample lets you paste a key and choose an endpoint in the webpage for local developer convenience, but the browser never calls the Partner API directly. The key is posted to the local Next.js server, stored in memory, and used only by server routes under `src/app/api`.

For production partner apps:

- Store the API key in a server-side secret manager.
- Keep authorization decisions in your own application.
- Log member access attempts and unlock outcomes in your own database.
- Retry timeouts only according to your own access control and safety rules.

## Project Structure

```text
src/app/page.tsx
  One-page SaaS demo UI.

src/app/api/session/route.ts
  Verifies, stores, checks, and clears the local API key session.

src/app/api/facilities/route.ts
  Proxies facility discovery to the Partner API.

src/app/api/doors/route.ts
  Proxies Door/Gate Controller discovery to the Partner API.

src/app/api/doors/[doorId]/route.ts
  Proxies single Door/Gate Controller status refreshes to the Partner API.

src/app/api/doors/[doorId]/unlock/route.ts
  Proxies unlock commands to the Partner API.

src/lib/performanceHubClient.ts
  Shared Partner API client, Basic Auth header construction, and error handling.

src/lib/keySession.ts
  In-memory local key session used by the downloadable sample.
```

## API Endpoints Used

```bash
curl https://stage.partner-api.performancehub.co/partner/v1/facilities \
  -u sk_live_YOUR_PARTNER_SECRET_KEY:

curl "https://stage.partner-api.performancehub.co/partner/v1/access-control/doors?facility_id=facility_id" \
  -u sk_live_YOUR_PARTNER_SECRET_KEY:

curl "https://stage.partner-api.performancehub.co/partner/v1/access-control/doors/door_id?facility_id=facility_id" \
  -u sk_live_YOUR_PARTNER_SECRET_KEY:

curl -X POST "https://stage.partner-api.performancehub.co/partner/v1/access-control/doors/door_id/unlock" \
  -u sk_live_YOUR_PARTNER_SECRET_KEY: \
  -H "Content-Type: application/json" \
  -d '{
    "facility_id": "facility_id",
    "member_id": "mem_12345",
    "first_name": "Jane",
    "last_name": "Smith",
    "idempotency_key": "unlock_20260501_0001"
  }'
```

## Optional Extensions

This sample does not include SQLite or another database because the core integration does not require durable local data. A production-style partner app could add SQLite or Postgres to persist members, access rules, check-ins, and unlock audit history.
