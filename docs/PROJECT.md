# Aetheron Protocol — Project Documentation

A production-style **DePIN (Decentralized Physical Infrastructure Network)** for
monetizing idle residential bandwidth to serve frontier AI data needs. Operators
install a browser node, route verified public web requests through their home
connection, and earn protocol points that convert to token allocations at epoch
close. The system is a monorepo with a **Next.js web portal/dashboard** and a
**Chrome Extension (Manifest V3)** node, backed by **Supabase** (Postgres + Auth +
RLS).

> Domain: `https://aetheronnode.com` · Brand: **Aetheron** · Token concept: **Aether Points**

---

## 1. Table of Contents

1. Architecture overview
2. Monorepo layout
3. Tech stack
4. Web application
   - Pages / routes
   - API endpoints
   - Data flow & sync
   - Baseline demo seeder
5. Chrome Extension
   - Manifest & permissions
   - Message / sync protocol
   - Telemetry & quality
6. Database (Supabase)
   - Tables
   - Functions & triggers
   - Row Level Security & grants
7. Economics model
   - Points accrual
   - Referral cascade (3-tier)
   - Ranks & milestones
8. Configuration & environment
9. Running locally
10. Build & deploy
11. Security notes
12. Known issues & fixes applied
13. File reference

---

## 2. Architecture Overview

```
                         ┌─────────────────────────────┐
                         │      Supabase (Postgres)      │
                         │  profiles · node_telemetry    │
                         │  referrals · daily_epoch_stats│
                         │  referral_edges/earnings      │
                         │  Auth (GoTrue) + RLS          │
                         └────────────▲────────────────┘
                                      │  REST (PostgREST) + JWT
                 ┌────────────────────┴─────────────────────┐
                 │                                            │
      ┌──────────▼───────────┐                    ┌───────────▼──────────┐
      │   Web Portal (Next)   │◄── postMessage ───►│  Chrome Extension MV3 │
      │  /  /dashboard /api/* │   (localStorage +  │  background + content │
      │  AuthSync bridges     │    window events)  │  + popup              │
      └───────────────────────┘                    └───────────────────────┘
                 │                                            │
                 └────────── POST /api/node/telemetry ────────┘
                            (heartbeat every ~3s, Bearer JWT)
```

- **Identity** is always derived from a verified Supabase JWT on the server — never
  trusted from the request body.
- **Source of truth** is Postgres. An in-memory store (`nodeStore.ts`) mirrors state
  for low-latency reads and as a fallback when the DB is unreachable.
- The **extension** and **web dashboard** stay in sync through the same per-user rows.

---

## 3. Monorepo Layout

```text
grass-foundation/
├── package.json              # Root (npm workspaces: web) + scripts
├── AGENTS.md / CLAUDE.md     # Agent guidance (Next.js breaking-change warning)
├── DESIGN.md                 # Canonical design system + economics spec
├── README.md                 # Quick start
├── supabase/
│   ├── schema.sql            # Full schema: tables, RLS, functions, triggers, grants
│   └── grants.sql            # Role-grant fix (anon/authenticated)
├── scripts/
│   ├── build-extension.js    # MV3 audit + ZIP packager (Chrome Web Store)
│   ├── generate-grass-promos.py
│   └── generate-grass-screenshots.py
├── extension/                # Chrome Extension (Manifest V3)
│   ├── manifest.json
│   ├── config.js             # AETHERON_CONFIG (default portal origin)
│   ├── background.js         # Service worker: auth, ticker, telemetry
│   ├── content.js            # Bridges web page <-> extension
│   ├── popup.html / popup.js # Node control UI
│   └── icons/
├── extension-dist/           # Built extension ZIP output
├── store-assets/            # Store listing media
└── web/                      # Next.js application (npm workspace)
    ├── src/
    │   ├── app/              # App Router: pages + API routes
    │   ├── components/       # AuthSync, NodeStatusBadge, PointsTicker, TierCard, WalletConnectModal
    │   └── lib/              # supabase, auth, nodeStore, referrals, clientFetch
    └── public/              # Static assets (logo, extension build)
```

---

## 4. Tech Stack

| Layer            | Technology                                                        |
| ---------------- | ----------------------------------------------------------------- |
| Web framework    | **Next.js 16.2.5** (App Router, React 19, TypeScript, Turbopack)  |
| Styling          | **Tailwind CSS v4** (`@theme` tokens in `globals.css`)            |
| Animation        | **framer-motion**                                                 |
| Icons            | **lucide-react**                                                  |
| Backend/DB/Auth  | **Supabase** (`@supabase/supabase-js`, Postgres, GoTrue, RLS)     |
| Extension        | **Chrome Manifest V3** (service worker, content script, popup)    |
| Package manager  | npm workspaces (`web`)                                            |

> Note: `firebase` is listed as a dependency but the live auth/data path uses Supabase.

---

## 5. Web Application (`web/`)

### 5.1 Pages / Routes

| Route                  | File                                   | Purpose                                             |
| ---------------------- | -------------------------------------- | --------------------------------------------------- |
| `/`                    | `app/page.tsx`                         | Marketing landing page (hero, how-it-works, rewards, network, calculator, privacy, FAQ, CTA) |
| `/login`               | `app/login/page.tsx`                   | Email/password + Google sign in                     |
| `/signup`              | `app/signup/page.tsx`                  | Registration (supports `?ref=` referral code)       |
| `/privacy`             | `app/privacy/page.tsx`                 | Privacy policy + host permissions                   |
| `/dashboard`           | `app/dashboard/page.tsx`               | Node overview: points, quality, fleet, epoch chart  |
| `/dashboard/rewards`   | `app/dashboard/rewards/page.tsx`       | 3-tier referral tree + earnings                     |
| `/dashboard/history`   | `app/dashboard/history/page.tsx`       | Epoch history / daily harvest                       |
| `/dashboard/profile`   | `app/dashboard/profile/page.tsx`       | Profile (Supabase-backed) + wallet + extension pairing |
| `/dashboard/settings`  | `app/dashboard/settings/page.tsx`      | Node settings (bandwidth limit, auto-sync)          |

`app/dashboard/layout.tsx` guards the dashboard (redirects to `/login` when no
session), renders the sidebar nav, wallet button, and "Residential Pool Active" header.

### 5.2 API Endpoints (App Router handlers)

| Method | Endpoint                | Auth | Description |
| ------ | ----------------------- | ---- | ----------- |
| GET    | `/api/node/status`      | JWT  | Fleet state, node, mining rates, month epoch stats, total points, rank, referral summary. Seeds a baseline on first load; persists points/rank to `profiles`. Query: `?monthOffset=-1|0|1`. |
| POST   | `/api/node/telemetry`   | JWT  | Heartbeat / device toggle from extension or "Connect this device". Server-authoritative uptime & points; persists `node_telemetry`; propagates referral commission. |
| GET    | `/api/referrals`        | JWT  | 3-tier tree + tier multipliers + milestone rules. |
| POST   | `/api/referrals`        | JWT  | Actions: `link_signup`, `cascade`/`simulate_cascade`, `register`, `add`. |
| GET    | `/api/profile`          | JWT  | Returns the user's `profiles` row (creates it if missing). |
| PATCH  | `/api/profile`          | JWT  | Update editable fields (payout `wallet_address`). |
| —      | `/api/debug/*`          | —    | Debug helpers. |

All `/api/*` routes call `verifyRequestUser(req)` (see `lib/auth.ts`) which verifies
the Bearer token via `supabase.auth.getUser(token)` and returns `{ userId, email, token }`.

### 5.3 Core Libraries (`web/src/lib`)

- **`supabase.ts`** — browser + server Supabase clients, `userScopedClient(token)`
  (RLS-scoped), auth helpers, telemetry/referral sync, wallet persistence,
  `seedUserBaselineToSupabase()`, `fetchUserDailyStats()`.
- **`auth.ts`** — `verifyRequestUser`, `extractBearerToken`, `supabaseForToken`.
- **`nodeStore.ts`** — in-memory per-user fleet state, points math, 3-tier referral
  engine, rank calc, month epoch generator, and `seedDemoState()` baseline seeder.
- **`referrals.ts`** — DB-backed referral engine (edges/earnings, O(1) code lookup,
  set-based commission via SQL functions).
- **`clientFetch.ts`** — `authedFetch()` attaches the session Bearer token.

### 5.4 Data Flow & Sync

1. `AuthSync.tsx` (mounted in root layout) watches Supabase auth and broadcasts the
   session to the extension via `window.postMessage({ type: "AETHERON_AUTH_SYNC" })`
   and `localStorage["aetheron_auth_user"]`.
2. The extension content script relays this to `background.js`, which stores it in
   `chrome.storage.local`.
3. `background.js` POSTs heartbeats to `/api/node/telemetry` (~every 3s) with the JWT.
4. The dashboard polls `/api/node/status` every 5s and renders live state.

### 5.5 Baseline Demo Seeder (no extension required)

To make the dashboard useful without the extension, `seedDemoState()` populates a
realistic per-user baseline the first time a user with no data loads the dashboard:
2 devices (one Online residential), ~60h uptime, points, a 30-day harvest chart, and a
3-tier referral tree. It is **idempotent** (runs once per user) and **never overwrites
real telemetry**. `seedUserBaselineToSupabase()` persists it to `node_telemetry`
(RLS-allowed) so tables are non-empty and survive restarts; the chart rehydrates from
`daily_epoch_stats` after a restart.

---

## 6. Chrome Extension (`extension/`)

### 6.1 Manifest (MV3)

- **Name:** Aetheron Node — AI Bandwidth Protocol (v2.0.0)
- **Permissions:** `storage`, `tabs`
- **Host permissions:** `*.aetheronnode.com`, `aetheronnode.com`,
  `aetheronnode.vercel.app`, the Supabase project URL.
- **Content scripts:** `config.js` + `content.js` at `document_start` on the portal origins.
- **Background:** service worker `background.js`; popup `popup.html`.

### 6.2 Sync / Message Protocol

| Direction        | Mechanism |
| ---------------- | --------- |
| Web → Extension  | `window.postMessage({ type: "AETHERON_AUTH_SYNC", payload })` + `localStorage["aetheron_auth_user"]` |
| Extension request| `{ type: "AETHERON_REQUEST_SYNC" }` (web replies with a fresh session) |
| Popup → Worker   | `chrome.runtime.sendMessage({ action: "connect" | "disconnect" | "logout" | "auth_sync" })` |

`background.js` only accepts a `portalOrigin` that passes `isAllowedPortalOrigin()`
(aetheronnode.com / its subdomains / the vercel app) to prevent token exfiltration.

### 6.3 Telemetry & Quality

- 1s ticker accrues real uptime while connected; every 3rd second sends telemetry.
- **Network quality (0–100)** is measured from real round-trip latency to
  `/api/node/status` (≤50ms → 100, ≥950ms → 0) — no fabricated/static values.
- Points = `(uptime/60) * 1.25 * (quality/100)`; bandwidth stays 0 until a proxy exists.

---

## 7. Database (Supabase)

### 7.1 Tables (`supabase/schema.sql`)

| Table | Key columns | Notes |
| ----- | ----------- | ----- |
| `profiles` | `id`(→auth.users), `email`, `referral_code`, `referred_by`, `tier1/2/3_count`, `total_points`, `rank_name`, `wallet_address`, `welcome_points` | One row per user; created by signup trigger. |
| `node_telemetry` | `node_id` (PK), `user_id`, `device_id`, `device_type`, `ip_type`, `network_quality`, `is_connected`, `uptime_seconds`, `data_processed_mb`, `uptime_points`, `network_points`, `total_points`, `mining_rate_per_min`, `last_ping` | One row per device; indexed for 1M-scale fleet queries. |
| `referrals` | `id` (PK), `user_id`, `email`, `tier`, `parent_id`, `points_generated`, `points_contributed`, `status`, `milestone_reached` | Legacy/edge referral rows. |
| `daily_epoch_stats` | `user_id`, `epoch`, `day_number`, `date_label`, `uptime_points`, `bandwidth_points`, `referral_points`, `total_points`, `is_live` | `UNIQUE(user_id, epoch, day_number)`. |
| `referral_edges` | `(parent_id, child_id)` PK, `tier` | Recursive 3-tier lineage. |
| `referral_earnings` | identity `id`, `user_id`, `child_id`, `tier`, `points` | Append-only commission ledger. |

### 7.2 Functions & Triggers

- `handle_new_user()` — **trigger** `on_auth_user_created` (AFTER INSERT on `auth.users`):
  creates the `profiles` row (with generated `referral_code`) and a live `daily_epoch_stats` row.
- `sweep_offline_nodes()` — marks nodes offline after 30s without ping (cron).
- `link_referral_signup(p_child, p_code)` — resolves parent by code, inserts 3-tier
  `referral_edges`, grants a one-time welcome bonus.
- `apply_referral_commission(p_child, p_points)` — recursive CTE propagates 20/10/5%
  cuts into `referral_earnings`.

### 7.3 Row Level Security & Grants

- RLS enabled on all tables; policies scope rows to `auth.uid() = user_id` (or `= id`
  for profiles). Writes to edges/earnings happen via `SECURITY DEFINER` functions.
- **Required grants** (top of `schema.sql`, also in `grants.sql`):
  ```sql
  GRANT USAGE ON SCHEMA public TO anon, authenticated;
  GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO anon, authenticated;
  GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO anon, authenticated;
  GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO anon, authenticated;
  ```
  Without these, PostgREST returns `42501 permission denied` and the app silently
  falls back to empty/in-memory.

---

## 8. Economics Model (see `DESIGN.md`)

### 8.1 Points Accrual (per active second)

- **Uptime points** = `(uptimeSeconds / 60) * 1.25 * (quality/100) * deviceMultiplier`
  - Extension `1.0×`, Desktop `2.0×`, Mobile `3.0×`.
- **Network points** = `dataProcessedMB * 1.50 * (quality/100)`.
- Only **residential** IPs with quality ≥ 75% accrue; datacenter/VPN/proxy are suppressed.

### 8.2 Referral Cascade (3-tier, non-dilutive)

- Tier 1 (direct) **20%**, Tier 2 **10%**, Tier 3 **5%** of referees' node points.
- **100-hour milestone:** referee `+5,000`, direct referrer `+2,500`.

### 8.3 Ranks

| Rank | Min points |
| ---- | ---------- |
| Iron | 0 |
| Bronze | 5,000 |
| Silver | 25,000 |
| Gold | 100,000 |
| Platinum | 250,000 |
| Diamond | 500,000 |
| Conqueror | 1,000,000 |
| Titan | 5,000,000 |

---

## 9. Configuration & Environment

`web/.env.local`:
```env
NEXT_PUBLIC_SUPABASE_URL=https://nudkbpzdqeflbiizogwk.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=sb_publishable_bw_ULpET94AQWw1OATl6KA_DB6l2PPJ
```
Hard-coded fallbacks for URL/anon key live in `lib/supabase.ts` and `lib/auth.ts`.
Canonical site URL: `https://aetheronnode.com` (`app/layout.tsx` metadata).

> Production: set these env vars in your host and rotate the anon key if exposed.

---

## 10. Running Locally

```bash
# Install (root, uses npm workspaces)
npm install

# Run web (dev) — from root or web/
npm run dev            # http://localhost:3000

# Lint / build
npm run lint
npm run build
```

Load the extension: `chrome://extensions` → Developer mode → **Load unpacked** →
select `extension/`.

---

## 11. Build & Deploy

- **Web:** `npm run build` (Next.js). Deploy to Vercel/Node; set env vars; add
  `aetheronnode.com` domain.
- **Extension:** `npm run build:extension` → audits MV3 compliance and packages
  `extension-dist/aetheron-extension-v<version>.zip` for the Chrome Web Store.
- **Database:** run `supabase/schema.sql`, then `supabase/migration_2026_12_security_fixes.sql`, in the Supabase SQL editor (both idempotent).
  Re-run after schema changes; ensure grants are applied.

---

## 12. Security Notes

- Server derives identity from the verified JWT; client-supplied `userId`/`email`/IP
  are never trusted (IP is taken from `x-forwarded-for`/`x-real-ip`).
- Uptime/points are accumulated server-side from real elapsed heartbeat time (not
  client counters) to prevent forgery.
- Extension only accepts trusted portal origins for auth payloads.
- RLS isolates every user's rows; privileged writes use `SECURITY DEFINER` functions.
- Wallet addresses are persisted per-user in `profiles.wallet_address`.

---

## 13. Known Issues & Fixes Applied

- **Tables showed 0 rows / dashboard empty:** the schema seeds nothing and the API
  roles lacked grants. Fixed by adding grants (`grants.sql`) + a baseline seeder that
  persists demo data on first load. Verify rows in the Supabase **Table Editor**
  (the anon key returns `[]` due to RLS).
- **`/api/profile` 500:** occurred when the `profiles` INSERT policy was missing.
  Fixed by adding the policy in `schema.sql` and a graceful fallback in the route.
- **Email confirmation is ON:** new signups require email confirmation before they can
  sign in (no session returned at signup). Disable in Supabase Auth settings for local
  testing, or confirm via email.
- **Domain:** `aetheronnode.com` is the canonical domain across metadata, extension
  host permissions, and privacy page.

---

## 14. File Reference (most important)

| Concern | File |
| ------- | ---- |
| Landing page | `web/src/app/page.tsx` |
| Dashboard | `web/src/app/dashboard/page.tsx` + `layout.tsx` |
| Profile (Supabase) | `web/src/app/dashboard/profile/page.tsx`, `web/src/app/api/profile/route.ts` |
| Node status API | `web/src/app/api/node/status/route.ts` |
| Telemetry API | `web/src/app/api/node/telemetry/route.ts` |
| Referrals API | `web/src/app/api/referrals/route.ts` |
| In-memory store + seeder | `web/src/lib/nodeStore.ts` |
| Supabase client + sync | `web/src/lib/supabase.ts` |
| Auth verify | `web/src/lib/auth.ts` |
| DB referral engine | `web/src/lib/referrals.ts` |
| Auth↔extension bridge | `web/src/components/AuthSync.tsx` |
| Extension worker | `extension/background.js` |
| Extension manifest | `extension/manifest.json` |
| DB schema/RLS/grants | `supabase/schema.sql`, `supabase/grants.sql` |
| Design + economics | `DESIGN.md` |