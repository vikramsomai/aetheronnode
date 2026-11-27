# Grass Foundation Clone: Web & Extension Sync Design

## Intent & Overview
Create a faithful, fully functional Grass Network (DePIN) clone that ties together the Next.js Web Dashboard and the Chrome Extension with bidirectional real-time synchronization, authentic Grass epoch rewards calculation, and the Grass 3-Tier Referral System.

## Architecture & Core Mechanics

### 1. Dual-Metric Points & Epoch Rewards System
- **Uptime Points**: Calculated as `uptime_seconds * (networkQuality / 100) * baseRate * deviceMultiplier`. Browser extension multiplier = 1.0x.
- **Network Points**: Calculated from bandwidth data processed (`dataProcessed_MB * (networkQuality / 100) * pointsPerMB`).
- **Network Quality Score**:
  - Residential IP simulation: 85%–100% quality.
  - VPN / Data center IP simulation: Drops to 0%, immediately halting point generation.
- **Epochs**: Operational cycles (currently Epoch 13) where total points (Uptime + Network + Referral commissions) accumulate toward snapshot rankings.
- **Tier Ranks**: Iron (0 pts) -> Bronze (5k pts) -> Silver (25k pts) -> Gold (100k pts) -> Platinum (250k pts) -> Diamond (500k pts) -> Conqueror (1M pts) -> Titan (5M pts).

### 2. Multi-Tier Referral System (Grass Standard)
- **Tier 1 (Direct Referrals)**: 20% passive commission on direct referee uptime points.
- **Tier 2 (Secondary Referrals)**: 10% commission on secondary referee uptime points.
- **Tier 3 (Tertiary Referrals)**: 5% commission on tertiary referee uptime points.
- **Milestone Bonuses**:
  - 100-Hour Uptime Milestone: Referee gets +5,000 points; Referrer gets +2,500 points.
- **Referral Code & Link**: Generated per user (`GRASS-<UID>`), query param support on `/signup?ref=CODE`.

### 3. Bidirectional Web & Extension Sync Protocol
- **Bridge Content Script (`content.js`)**: Runs on `http://localhost:3000/*` and bridges `window.postMessage` to `chrome.runtime.sendMessage`.
- **Auth Handshake**:
  - When user logs in on web, `AuthSync` dispatches `GRASS_AUTH_SYNC` with user session data (`uid`, `email`, `referralCode`).
  - Content script stores it in `chrome.storage.local`.
- **Node Telemetry & Heartbeat API**:
  - Next.js API route `/api/node/telemetry`: receives heartbeat pings from extension or web node simulator with `nodeId`, `userId`, `ipAddress`, `uptimeSeconds`, `dataProcessedMB`, `networkQuality`, and `status`.
  - Next.js API route `/api/node/status`: returns active connected nodes, total bandwidth shared, and live point accruals.
  - Next.js API route `/api/referrals`: provides referral tree metrics (Tier 1, Tier 2, Tier 3 counts and earnings).
  - Web Dashboard (`/dashboard`) polls/subscribes to `/api/node/status` to show the live status of the extension node in real time.
- **Popup UI (`popup.html` & `popup.js`)**:
  - Displays user profile (logged-in email or prompt to log in via dashboard).
  - Connect/Disconnect toggle controls the node.
  - Displays real-time Epoch 13 Earnings, Data Processed, Uptime, Network Quality, and direct link to web dashboard.

## Approaches Considered
- **Approach A (Selected)**: Direct Web-to-Extension Content Bridge with Next.js Backend Node Sync API routes + Firestore.
- **Approach B (Rejected)**: Pure In-Browser Cross-Extension Messaging without backend API. Rejected because stats would not persist across browser restarts or different devices.

## Constraints & Compatibility
- Next.js 16 (Turbopack) on React 19.
- Chrome Extension Manifest V3.
- Remove legacy work-email restriction on Login page so any user can register and connect.
