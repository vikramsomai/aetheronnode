# Grass Foundation (Grass Clone)

A decentralized physical infrastructure (DePIN) bandwidth-sharing network monorepo, featuring a Web Dashboard and a Chrome Extension.

## Project Structure

```text
grass-foundation/
├── extension/          # Chrome Extension (Manifest V3)
│   ├── manifest.json   # Extension configuration
│   ├── background.js   # Background service worker
│   ├── content.js      # Content script for web integration
│   ├── popup.html      # Extension popup UI
│   ├── popup.js        # Extension connection & stats logic
│   └── icons/          # Extension icons
└── web/                # Next.js Web Dashboard & Portal
    ├── src/            # Application source code
    │   ├── app/        # Next.js App Router (Dashboard, Auth, Rewards, Settings)
    │   ├── components/ # Shared UI components & Auth sync
    │   └── lib/        # Firebase & network utilities
    ├── public/         # Static assets
    └── package.json    # Web dependencies & scripts
```

## Getting Started

### 1. Web Dashboard

```bash
# From root directory:
npm run dev

# Or directly in web directory:
cd web
npm run dev
```
Open [http://localhost:3000](http://localhost:3000) to view the dashboard.

### 2. Chrome Extension

1. Open Chrome and navigate to `chrome://extensions/`
2. Enable **Developer mode** (toggle in top right)
3. Click **Load unpacked**
4. Select the `extension/` folder in this repository (`c:\Users\vikram somai\.gemini\antigravity\scratch\grass-foundation\extension`)
