---
version: alpha
name: grass-foundation
description: Canonical Design System, Account Logic, and Multi-Tier Referral Architecture for Grass Foundation Web Portal and Chrome Extension Node.
colors:
  primary: "#26c764"
  primary-glow: "rgba(38, 199, 100, 0.35)"
  background: "#090c0a"
  card: "#111613"
  border: "#1d2520"
  muted: "#849389"
  destructive: "#f85149"
typography:
  sans:
    fontFamily: Inter, -apple-system, sans-serif
  mono:
    fontFamily: ui-monospace, SFMono-Regular, monospace
rounded:
  base: "0.85rem"
---

## Overview

The Grass Foundation design system and referral architecture defines the visual language, mathematical commission models, node synchronization contracts, and component standards powering the decentralized AI web-scraping network.

The platform links browser extension nodes with an enterprise web portal, translating shared residential internet bandwidth into real-time token points, tiered referral commissions, and epoch rewards.

---

## 1. Account & Node Architecture

### 1.1 Account Identity
Every user in the Grass ecosystem maintains a unified account profile:
- **`userId` (UID)**: Cryptographically unique identifier generated upon registration.
- **`userEmail`**: Verified contact email for authentication and notification digests.
- **`referralCode`**: Unique uppercase token in format `GRASS-[6-CHAR-HASH]` (e.g. `GRASS-VIP99`, `GRASS-E8A42F`).
- **`referrerId`**: Optional foreign key to the parent operator who referred this account.
- **`rank`**: Dynamic status determined by lifetime points.

### 1.2 Node Registration & Classification
Nodes connect to the network via browser extensions, desktop apps, or mobile daemons:
- **IP Quality Classification**:
  - `residential`: Residential ISP connection. Network Quality score: **85% - 100%**. Base point multiplier: **1.0x**.
  - `datacenter` / `vpn` / `proxy`: Commercial or anonymous route. Network Quality score: **0%**. Point accumulation is **suppressed immediately** to protect network data integrity against target website anti-bot bans.
- **Heartbeat & Telemetry Rate**: Nodes broadcast heartbeats every 3 seconds to `/api/node/telemetry` when active. If no heartbeat is received within 15 seconds, the node status transitions dynamically from `Online` to `Offline`.

### 1.3 Multi-Device Connected Fleet Architecture
Operators can attach and monitor multiple concurrent physical devices per account:
- **Device Identity**: Every client issues a unique `deviceId` (e.g. `dev-aeth-browser-01`, `dev-aeth-desktop-02`, `dev-aeth-mobile-03`).
- **Telemetry Contract**:
  ```ts
  interface DeviceNode {
    deviceId: string;
    deviceName: string;
    deviceType: "extension" | "desktop" | "mobile";
    ipAddress: string;          // e.g. "192.168.1.166"
    ipType: "residential" | "datacenter" | "vpn";
    networkQuality: number;     // 0 to 100%
    isConnected: boolean;
    status: "Online" | "Offline";
    uptimeSeconds: number;
    dataProcessedMB: number;
    uptimePoints: number;
    networkPoints: number;
    totalPoints: number;
    miningRatePerMin: number;
    lastPing: number;
    lastSeen: string;
  }
  ```
- **Live Fleet Aggregation**:
  - Fleet metrics dynamically display total count, active online count, and offline count.
  - Zero static dummy numbers: Every metric on the dashboard synchronizes bidirectionally with active extension and node telemetry.

---

## 2. Multi-Tier Referral Logic & Mathematical Model

Aetheron deploys an authentic **3-Tier Recursive Commission Tree** ("Family Tree"). Commissions are non-dilutive net additions minted by the network; they do not deduct from the referee's earnings.

```
       [YOU] (Operator / Genesis Root)
         │
         ├── Tier 1 (Direct Invites)         ──►  20% of Referee's Node Points
         │     │
         │     └── Tier 2 (Sub-Network)      ──►  10% of Sub-Referee's Node Points
         │           │
         │           └── Tier 3 (Extended)   ──►  5% of Downstream Network's Node Points
```

### 2.1 Recursive Lineage Data Model
```ts
interface RefereeNode {
  id: string;                  // Unique referee node identifier (e.g. "ref-1", "ref-4")
  email: string;               // Verified contact address
  tier: 1 | 2 | 3;             // Network depth level
  parentRefereeId: string | null; // Foreign key to inviter (null for Tier 1 direct)
  parentEmail: string | null;  // Human-readable lineage label ("You (Operator)" or parent email)
  uptimeHours: number;         // Cumulative qualifying uptime hours
  dataProcessedMB: number;     // Bandwidth volume routed through node
  pointsGenerated: number;     // Gross yield mined by referee node
  pointsContributed: number;   // Net commission cut forwarded to operator
  status: "Active" | "Idle";   // Real-time heartbeat availability
  milestoneReached: boolean;   // True when uptimeHours >= 100
  joinedAt: string;            // ISO timestamp or relative duration
}
```

### 2.2 Mathematical Commission Cascade
For an active epoch period:

$$\text{Points}_{\text{Referral}} = \sum_{i \in T_1} (0.20 \times P_{\text{uptime}, i}) + \sum_{j \in T_2} (0.10 \times P_{\text{uptime}, j}) + \sum_{k \in T_3} (0.05 \times P_{\text{uptime}, k}) + (2,500 \times M_{\text{unlocked}})$$

Where:
- $T_1$: Set of all operators directly invited via the operator's referral link (`?ref=AETH-CODE`).
- $T_2$: Set of all operators invited by members of $T_1$ (`parentRefereeId = id_{T1}`).
- $T_3$: Set of all operators invited by members of $T_2$ (`parentRefereeId = id_{T2}`).
- $P_{\text{uptime}}$: Total base node points accrued by each referee within the active epoch ($1.25\text{ pts/min} + 1.50\text{ pts/MB} \times \text{Quality}$).
- $M_{\text{unlocked}}$: Total direct referee nodes that have surpassed the $100\text{h}$ uptime threshold.

### 2.3 100-Hour Uptime Milestone Bonus
To incentivize genuine long-term residential node availability:
- **Condition**: Referee reaches cumulative $\ge 100\text{ hours}$ of active node uptime.
- **Referee Starter Bonus**: **+5,000 Points** directly credited to referee node.
- **Referrer Matching Bonus**: **+2,500 Points** directly credited to the direct (Tier 1) referrer.
- **Anti-Sybil Rule**: Only residential nodes with $\text{Quality} \ge 75\%$ accumulate qualifying uptime hours toward the milestone.

### 2.4 API Cascade Contract (`/api/referrals`)
- **GET `/api/referrals`**: Returns full 3-tier family tree, tier breakdowns ($T_1, T_2, T_3$), milestone counts, and live commissions.
- **POST `/api/referrals` (`action: "cascade"`)**:
  ```json
  {
    "action": "cascade",
    "refereeId": "ref-4",
    "addedHours": 10,
    "addedMB": 50
  }
  ```
  Calculates referee yield, propagates exact 20% (T1), 10% (T2), or 5% (T3) cut to operator, triggers $100\text{h}$ milestone when crossed, and atomically updates the global ledger.
- **POST `/api/referrals` (`action: "register"`)**:
  ```json
  {
    "action": "register",
    "email": "sarah.b@domain.com",
    "tier": 2,
    "parentRefereeId": "ref-1",
    "code": "AETH-VIP99"
  }
  ```
  Attaches referee node directly into the designated lineage tier.


### 2.3 Rank Progression System
Operators rank up dynamically as their total points (Personal Uptime + Network Data + Referral Commissions) hit cumulative milestones:

| Rank Level | Minimum Points Threshold | Network Perk |
| :--- | :--- | :--- |
| **Iron** | 0 pts | Standard 1.0x node accumulation |
| **Bronze** | 5,000 pts | Priority pool access |
| **Silver** | 25,000 pts | Tier 1 multiplier boost |
| **Gold** | 100,000 pts | Early airdrop snapshot allocation |
| **Platinum** | 250,000 pts | VIP bandwidth routing queues |
| **Diamond** | 500,000 pts | Epoch governance voting rights |
| **Conqueror** | 1,000,000 pts | Dedicated node routing infrastructure |
| **Titan** | 5,000,000 pts | Foundation advisory allocation |

---

## 3. Rewards & Epoch Accrual System

### 3.1 Dual-Metric Accumulation
Every active second of node execution yields two distinct reward streams:
1. **Uptime Points**:
   $$\text{Points}_{\text{uptime}} = \left( \frac{\text{Uptime Seconds}}{60} \right) \times 1.25 \times \left( \frac{\text{Network Quality}}{100} \right) \times \text{Multiplier}_{\text{device}}$$
   - Extension multiplier: `1.0x`
   - Desktop app multiplier: `2.0x`
   - Mobile node multiplier: `3.0x`

2. **Network Bandwidth Points**:
   $$\text{Points}_{\text{network}} = \text{Data Processed (MB)} \times 1.50 \times \left( \frac{\text{Network Quality}}{100} \right)$$

### 3.2 Epoch Daily Statistics & Historical Mining Graph
Epochs span 30-day accounting periods. The network tracks and exposes daily harvest history for transparent ledger auditability:
- **Daily Telemetry Contract**:
  ```ts
  interface DailyEpochStat {
    date: string;            // e.g. "Nov 18", "Nov 19", ..., "Nov 24 (Live)"
    dayNumber: number;       // Day 1 to Day 30
    uptimeHours: number;     // Active hours routed
    dataMB: number;          // Megabytes processed
    uptimePoints: number;    // Harvest from residential availability
    bandwidthPoints: number; // Harvest from verified web throughput
    referralPoints: number;  // Multi-tier commission cuts (20%/10%/5%)
    totalPoints: number;     // Combined daily yield
    isLive?: boolean;        // Active day streaming live telemetry
  }
  ```
- **Live Day Synchronization**:
  As nodes broadcast heartbeats, the active day (Day 7, Today) dynamically increments uptime hours and bandwidth points in real time.
- **Interactive Multi-Segment Filter**:
  The dashboard graph supports instant toggles for All Points, Uptime Only, Bandwidth Only, and Referral Commission with real-time hover tooltips.

---

## 4. Design System Tokens & Foundations

### 4.1 Color Hierarchy
```css
--bg-base: hsl(140 12% 4%);          /* #090c0a: Deep obsidian canvas */
--bg-surface: hsl(140 10% 7%);       /* #111613: Elevated card background */
--bg-surface-elevated: #161d18;      /* Hover and modal card surface */
--border-subtle: rgba(255, 255, 255, 0.08); /* 1px structural container boundary */
--border-hover: rgba(38, 199, 100, 0.35);   /* Emerald boundary on focus/hover */
--primary: #26c764;                  /* Grass electric emerald brand accent */
--primary-glow: rgba(38, 199, 100, 0.35);   /* Specular diffusion glow */
--text-primary: #f5fbf7;             /* High-contrast readable heading text */
--text-muted: #849389;               /* Supporting descriptions and secondary labels */
--destructive: #f85149;              /* Disconnection, error, or danger states */
```

### 4.2 Typography & Scale
- **Display Sans**: `Inter`, `-apple-system`, `sans-serif`. Used for structural navigation, headers, and body copy.
- **Tabular Mono**: `ui-monospace`, `SFMono-Regular`, `monospace`. Mandatory for real-time tickers, points, bandwidth MB values, and uptime clocks to prevent horizontal layout jank when numbers increment.
- **Letter Spacing**: `-0.02em` on displays; `-0.012em` on body text.

### 4.3 Motion & Interaction Principles (Emil Kowalski Craft)
- **Easting Curves**:
  - `var(--ease-out)`: `cubic-bezier(0.23, 1, 0.32, 1)` for immediate entry and hover feedback.
  - `var(--ease-in-out)`: `cubic-bezier(0.77, 0, 0.175, 1)` for shape morphing and drawer slides.
- **Micro-Interactions**:
  - `active:scale-[0.98]` on all clickable buttons for tactile confirmation.
  - Scale animations must never begin from `scale(0)`; start from `scale(0.95)` with `opacity: 0`.
  - Durations for interactive UI remain between `150ms` and `250ms`.

---

## 5. Component Library Specifications

### 5.1 NodeStatusBadge
Indicates real-time operational state of the DePIN node:
- **`Connected`**: Deep emerald pill (`rgba(38, 199, 100, 0.1)`), green border (`rgba(38, 199, 100, 0.3)`), with animated radar ping.
- **`Disconnected`**: Muted dark pill with red dot (`#f85149`).
- **`VPN Blocked`**: High-visibility amber/red alert warning that points generation is halted.

### 5.2 TierCard
Card representing a level in the 3-tier referral structure:
- Header: Tier name and percentage commission badge (`20%`, `10%`, `5%`).
- Body: Cumulative points earned from that tier with tabular font.
- Footer: Member count badge displaying total network breadth.

### 5.3 LivePointsTicker
Header element displaying total points accrued:
- Number rendered in 32px-40px bold tabular numerals with trailing decimal digits.
- Rate indicator pill displaying live accrual velocity (`+1.25/min`).

---

## 6. Web-to-Extension Sync Protocol

```
Web Dashboard (localhost:3000)                Chrome Extension (Manifest V3)
───────────────────────────────                ───────────────────────────────
AuthSync.tsx                                   content.js
  │                                              │
  ├─ postMessage("GRASS_AUTH_SYNC") ───────────► ├─ chrome.runtime.sendMessage("auth_sync")
  │                                              │    │
  │                                              │    ▼
  │                                            background.js
  │                                              │ Stores in chrome.storage.local
  │                                              │
  │◄── POST /api/node/telemetry ─────────────────┤ Heartbeat loop (every 3s)
  │    (uptime, MBs, quality, status)            │ (Simulates data & points)
  │                                              ▼
  ├─ GET /api/node/status                        popup.html / popup.js
  │  (Streams to dashboard UI)                   Displays synchronized state
```

---

## 7. Do's and Don'ts

| ✅ Do | ❌ Don't |
| :--- | :--- |
| Use `font-feature-settings: 'tnum'` on all dynamically incrementing point counters. | Don't use proportional fonts for live clocks or earnings, which cause jitter. |
| Suppress point accumulation when IP classification is VPN or Datacenter. | Don't credit points for commercial server IPs to prevent network sybil bans. |
| Use `var(--ease-out)` on buttons with `active:scale-[0.98]`. | Don't use `transition: all` or slow `ease-in` curves that feel sluggish. |
| Maintain the exact 20% / 10% / 5% multi-tier referral tree commission structure. | Don't deduct referral bonuses from the referee's personal point balance. |
| Enforce dark obsidian backgrounds with emerald brand highlights. | Don't introduce arbitrary neon colors or low-contrast text. |
