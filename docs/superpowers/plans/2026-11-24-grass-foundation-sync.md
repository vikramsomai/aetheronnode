# Grass Foundation Web & Extension Sync Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a synchronized Grass Foundation clone featuring real-time node telemetry sync between the Chrome Extension and Web Dashboard, full Grass 3-Tier Referral engine (20%/10%/5%), and authentic Epoch 13 dual-metric rewards.

**Architecture:** Next.js API endpoints manage node registrations, telemetry heartbeats, and referral calculations. A browser content script bridges user authentication and node commands between the Web Dashboard and the Chrome Extension via `window.postMessage` and `chrome.storage.local`. Real-time polling/state on the dashboard updates live node connectivity, network quality score, and points.

**Tech Stack:** Next.js 16 (Turbopack, App Router), React 19, TypeScript, Tailwind CSS v4, Framer Motion, Chrome Extension Manifest V3 (Service Worker, Content Script).

**Spec:** `docs/superpowers/specs/2026-11-24-grass-foundation-sync-design.md`

## Global Constraints
- Clean Manifest V3 compatibility with permissions `storage`, `alarms`, and host access to `http://localhost:3000/*`.
- Remove legacy work-email restriction from Login page.
- Full support for 3-tier referral commissions (Tier 1: 20%, Tier 2: 10%, Tier 3: 5%) and 100-hour uptime milestone bonuses (+2,500 pts / +5,000 pts).
- Next.js build (`npm run build`) must compile cleanly without TypeScript or ESLint errors.

## Review Focus
1. Node telemetry persistence: Node disconnect/connect in extension must be reflected in the Web Dashboard within seconds.
2. IP Network Quality: VPN simulation or low quality must accurately suppress points calculation according to Grass spec.
3. Referral code capture: Signing up with `?ref=GRASS-XYZ` must link the new user to the referrer's Tier 1 network.
4. Extension popup: Must show connected user email, current Epoch 13 earnings, and direct dashboard shortcut.
5. Error handling: Graceful fallback when extension runs without web dashboard open or vice-versa.

---

### Task 1: Node Telemetry & Referral Core API Routes

**Files:**
- Create: `web/src/lib/nodeStore.ts`
- Create: `web/src/app/api/node/telemetry/route.ts`
- Create: `web/src/app/api/node/status/route.ts`
- Create: `web/src/app/api/referrals/route.ts`

- [ ] **Step 1: Create in-memory / persistent node & referral store** in `web/src/lib/nodeStore.ts` defining node states, telemetry records, 3-tier calculations, and epoch reward aggregators.
- [ ] **Step 2: Implement `/api/node/telemetry` POST endpoint** to accept heartbeats from the extension, update node metrics (uptime, IP, network quality, data processed, points earned), and calculate points based on Grass formulas.
- [ ] **Step 3: Implement `/api/node/status` GET endpoint** to return the active node's live status, network quality, total points, and 24h trend data.
- [ ] **Step 4: Implement `/api/referrals` GET and POST endpoints** returning the user's Tier 1 (20%), Tier 2 (10%), and Tier 3 (5%) referral hierarchy and milestone progress.

---

### Task 2: Auth Sync Bridge & Referral Signup Flow

**Files:**
- Modify: `web/src/components/AuthSync.tsx`
- Modify: `web/src/app/login/page.tsx`
- Modify: `web/src/app/signup/page.tsx`

- [ ] **Step 1: Update `AuthSync.tsx`** to broadcast `GRASS_AUTH_SYNC` with user UID, email, and referral code, and respond to `GRASS_REQUEST_SYNC` from the extension content script.
- [ ] **Step 2: Remove work email check in `login/page.tsx`** so any standard email can authenticate.
- [ ] **Step 3: Update `signup/page.tsx`** to read `?ref=CODE` query parameter, display referral code badge, and register the referral in the store.

---

### Task 3: Extension Chrome Manifest V3 & Telemetry Sync

**Files:**
- Modify: `extension/manifest.json`
- Modify: `extension/content.js`
- Modify: `extension/background.js`
- Modify: `extension/popup.html`
- Modify: `extension/popup.js`

- [ ] **Step 1: Update `extension/manifest.json`** to grant permissions for `http://localhost:3000/*` and set correct description and icons.
- [ ] **Step 2: Update `extension/content.js`** to relay `GRASS_AUTH_SYNC` from the web app to `background.js` and notify the web app of extension connectivity.
- [ ] **Step 3: Update `extension/background.js`** to handle connection heartbeats, send periodic telemetry to `http://localhost:3000/api/node/telemetry`, and manage extension state.
- [ ] **Step 4: Update `extension/popup.html` & `extension/popup.js`** to display Grass branding, user email sync indicator, Epoch 13 earnings, network quality meter (residential vs VPN), and active connection controls.

---

### Task 4: Web Dashboard Real-Time Integration

**Files:**
- Modify: `web/src/app/dashboard/page.tsx`
- Modify: `web/src/app/dashboard/rewards/page.tsx`
- Modify: `web/src/app/dashboard/history/page.tsx`
- Modify: `web/src/app/dashboard/layout.tsx`

- [ ] **Step 1: Update `web/src/app/dashboard/page.tsx`** to fetch real-time node telemetry from `/api/node/status` (live connection indicator, residential IP, network score, live earnings ticker).
- [ ] **Step 2: Update `web/src/app/dashboard/rewards/page.tsx`** to display the authentic Grass 3-Tier Referral tree (Tier 1 20%, Tier 2 10%, Tier 3 5%), 100-Hour Uptime milestone bonus tracker, and user's copyable referral link.
- [ ] **Step 3: Update `web/src/app/dashboard/history/page.tsx`** with Epoch 13 activity breakdown (Uptime points, Network usage points, Tier referral earnings).
- [ ] **Step 4: Update `web/src/app/dashboard/layout.tsx`** to include Grass Foundation branding and live sync status badge.

---

### Task 5: Verification & Production Build

- [ ] **Step 1: Run `npm run build --prefix web`** to ensure clean Next.js build with zero errors.
- [ ] **Step 2: Verify Extension files** syntax and manifest integrity.
- [ ] **Step 3: Verify live communication** between Next.js dev server and extension telemetry endpoints.
