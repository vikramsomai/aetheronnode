/**
 * Aetheron Extension Production Builder & Packager
 * Validates Manifest V3 compliance, icons, security policies,
 * and packages a production-ready ZIP for Chrome Web Store.
 */

const fs = require("fs");
const path = require("path");
const { execSync } = require("child_process");

const ROOT_DIR = path.resolve(__dirname, "..");
const SRC_DIR = path.join(ROOT_DIR, "extension");
const DIST_DIR = path.join(ROOT_DIR, "extension-dist");
// Production files are staged here; every audit and the zip use the staged copy.
const EXT_DIR = path.join(DIST_DIR, ".stage");

console.log("=================================================");
console.log(" 🚀 Aetheron Extension Production Build & Audit  ");
console.log("=================================================\n");

// 0. Stage a production copy. The source manifest keeps localhost entries so the
//    extension can be loaded unpacked against a local dashboard; the store build
//    must not carry them, so they are stripped here.
if (!fs.existsSync(path.join(SRC_DIR, "manifest.json"))) {
  console.error("❌ Fatal: manifest.json not found in extension directory!");
  process.exit(1);
}
fs.rmSync(EXT_DIR, { recursive: true, force: true });
fs.mkdirSync(DIST_DIR, { recursive: true });
// Store-listing images, docs and dotfiles are uploaded to the Web Store separately;
// they must not ship inside the extension package.
const EXCLUDE = new Set(["store-assets"]);
fs.cpSync(SRC_DIR, EXT_DIR, {
  recursive: true,
  filter: (src) => {
    const name = path.basename(src);
    if (src === SRC_DIR) return true;
    return !EXCLUDE.has(name) && !name.startsWith(".") && !name.endsWith(".md");
  },
});
const isDevHost = (pattern) => /localhost|127\.0\.0\.1/i.test(pattern);
{
  const stagedManifestPath = path.join(EXT_DIR, "manifest.json");
  const m = JSON.parse(fs.readFileSync(stagedManifestPath, "utf-8"));
  const before = JSON.stringify(m);
  m.host_permissions = (m.host_permissions || []).filter((p) => !isDevHost(p));
  for (const cs of m.content_scripts || []) {
    cs.matches = (cs.matches || []).filter((p) => !isDevHost(p));
  }
  fs.writeFileSync(stagedManifestPath, JSON.stringify(m, null, 2) + "\n");

  // Production code must not trust a localhost dashboard either.
  const stagedConfigPath = path.join(EXT_DIR, "config.js");
  const cfg = fs.readFileSync(stagedConfigPath, "utf-8");
  if (!/ALLOW_DEV_ORIGINS:\s*true/.test(cfg)) {
    console.error("❌ config.js must declare ALLOW_DEV_ORIGINS: true (the build switches it off)");
    process.exit(1);
  }
  fs.writeFileSync(stagedConfigPath, cfg.replace(/ALLOW_DEV_ORIGINS:\s*true/, "ALLOW_DEV_ORIGINS: false"));
  console.log(
    before === JSON.stringify(m)
      ? "[0/5] Staged production copy (no dev hosts to strip)"
      : "[0/5] Staged production copy (localhost / 127.0.0.1 removed from manifest)"
  );
}

// 1. Audit Manifest
const manifestPath = path.join(EXT_DIR, "manifest.json");
const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf-8"));
console.log(`[1/5] Auditing Manifest V3...`);
console.log(`  - Name: ${manifest.name}`);
console.log(`  - Version: ${manifest.version}`);
console.log(`  - Manifest Version: ${manifest.manifest_version}`);

if (manifest.manifest_version !== 3) {
  console.error("❌ Fatal: Manifest version must be 3!");
  process.exit(1);
}

// Chrome Web Store upload limits (the store rejects the package otherwise).
const STORE_LIMITS = { name: 75, short_name: 12, description: 132 };
for (const [field, max] of Object.entries(STORE_LIMITS)) {
  const value = manifest[field];
  if (typeof value === "string" && [...value].length > max) {
    console.error(`❌ Store limit: manifest ${field} is ${[...value].length} characters (max ${max})`);
    process.exit(1);
  }
}
console.log(`  - Description: ${[...(manifest.description || "")].length}/132 characters`);

// 2. Audit Required Assets & Scripts
console.log(`\n[2/5] Auditing Files & Declarations...`);
const requiredFiles = [
  "manifest.json",
  "config.js",
  "background.js",
  "content.js",
  "popup.html",
  "popup.js",
  "icons/icon-16.png",
  "icons/icon-32.png",
  "icons/icon-48.png",
  "icons/icon-128.png",
];

for (const rel of requiredFiles) {
  const full = path.join(EXT_DIR, rel);
  if (!fs.existsSync(full)) {
    console.error(`❌ Missing required file: ${rel}`);
    process.exit(1);
  }
  const stat = fs.statSync(full);
  console.log(`  ✓ ${rel.padEnd(20)} (${(stat.size / 1024).toFixed(2)} KB)`);
}

// 3. Security & Policy Check
console.log(`\n[3/5] Running Security & Chrome Policy Checks...`);

// Blue Argon (no remote code): scan EVERY extension/*.js for eval / new Function,
// and popup.html for any external <script src="http(s)://...">. Remote/dynamically
// fetched code is forbidden in MV3 and is a hard store rejection.
const jsAudits = fs
  .readdirSync(EXT_DIR)
  .filter((f) => f.endsWith(".js"))
  .map((f) => ({ file: f, code: fs.readFileSync(path.join(EXT_DIR, f), "utf-8") }));
for (const { file, code } of jsAudits) {
  if (/\beval\s*\(/.test(code) || /\bnew\s+Function\s*\(/.test(code) || /\bFunction\s*\(/.test(code)) {
    console.error(`❌ Blue Argon violation: eval/Function constructor found in ${file}!`);
    process.exit(1);
  }
}
const bgCode = fs.readFileSync(path.join(EXT_DIR, "background.js"), "utf-8");

// Check popup HTML doesn't contain inline event handlers or external scripts.
const popupHtml = fs.readFileSync(path.join(EXT_DIR, "popup.html"), "utf-8");
if (/onclick\s*=/i.test(popupHtml) || /onload\s*=/i.test(popupHtml)) {
  console.error("❌ Policy violation: Inline event handlers found in popup.html!");
  process.exit(1);
}
const externalScript = popupHtml.match(
  /<script[^>]+src\s*=\s*["']https?:\/\/[^"']+["']/i
);
if (externalScript) {
  console.error(`❌ Blue Argon violation: external <script> in popup.html: ${externalScript[0]}`);
  process.exit(1);
}
console.log("  ✓ No eval/Function constructors in any extension JS (Blue Argon)");
console.log("  ✓ No external <script> or inline event handlers in popup HTML (CSP compliant)");

// MV3 wake-up: background.js must register chrome.alarms.onAlarm at the TOP LEVEL
// and drive heartbeats from a recurring chrome.alarms alarm (reliable across MV3
// service-worker suspension, unlike setTimeout/setInterval). The "alarms" permission
// is verified as actively used by the Purple Potassium check below.
if (!/chrome\.alarms\.onAlarm/.test(bgCode)) {
  console.error("❌ MV3 violation: background.js must register chrome.alarms.onAlarm at the top level!");
  process.exit(1);
}
if (!/chrome\.alarms\.create\s*\(/.test(bgCode)) {
  console.error("❌ MV3 violation: background.js must create a recurring chrome.alarms heartbeat!");
  process.exit(1);
}
if (/setInterval\s*\(/.test(bgCode)) {
  console.error("❌ MV3 violation: setInterval found in background.js (unreliable in service workers)!");
  process.exit(1);
}
console.log("  ✓ MV3 keepalive via top-level chrome.alarms heartbeat (no setInterval)");

// Host-permission lock: only the production portal + Supabase auth are allowed.
// Reject localhost / vercel / staging / broad <all_urls> so the extension cannot
// be pointed at an untrusted endpoint.
const allowedHostSuffixes = [".aetheronnode.com", "aetheronnode.com", ".supabase.co"];
const hostPerms = Array.isArray(manifest.host_permissions) ? manifest.host_permissions : [];
for (const hp of hostPerms) {
  // Wildcard hosts (e.g. https://*.example.com) trigger an in-depth store review.
  if (hp === "<all_urls>" || hp.includes("*://") || /^https?:\/\/\*/.test(hp)) {
    console.error(`❌ Policy violation: broad host permission '${hp}' is not allowed!`);
    process.exit(1);
  }
  if (/localhost|127\.0\.0\.1|vercel\.app|staging/i.test(hp)) {
    console.error(`❌ Policy violation: non-production host permission '${hp}' is not allowed!`);
    process.exit(1);
  }
  const m = hp.match(/^https:\/\/([^/]+)/);
  if (!m) {
    console.error(`❌ Policy violation: host permission '${hp}' must be https:// and scoped!`);
    process.exit(1);
  }
  const host = m[1].replace(/^\*/, "");
  if (!allowedHostSuffixes.some((s) => host === s.replace(/^\*/, "") || host.endsWith(s))) {
    console.error(`❌ Policy violation: host permission '${hp}' is not in the allowed allowlist!`);
    process.exit(1);
  }
}
// content_scripts matches must obey the same lock.
for (const cs of manifest.content_scripts || []) {
  for (const match of cs.matches || []) {
    if (/localhost|127\.0\.0\.1|vercel\.app|staging|<all_urls>/i.test(match) || /^https?:\/\/\*/.test(match)) {
      console.error(`❌ Policy violation: content script match '${match}' is not production-locked!`);
      process.exit(1);
    }
  }
}
console.log("  ✓ Host permissions: exact hosts only (" + hostPerms.join(", ") + ")");

// Purple Potassium guard: every declared permission must be actively used in code.
// Chrome Web Store rejects manifests that request permissions the extension never
// calls. We read every extension/*.js and require >=1 matching API call per permission.
const jsFiles = fs
  .readdirSync(EXT_DIR)
  .filter((f) => f.endsWith(".js"))
  .map((f) => fs.readFileSync(path.join(EXT_DIR, f), "utf-8"));
const allJs = jsFiles.join("\n");

// Map a manifest permission to the API token(s) that prove it is used. Most are
// chrome.<permission>; a few use a different namespace or a web platform API.
function permissionApiTokens(perm) {
  const map = {
    storage: ["chrome.storage"],
    tabs: ["chrome.tabs"],
    alarms: ["chrome.alarms"],
    scripting: ["chrome.scripting"],
    webRequest: ["chrome.webRequest"],
    declarativeNetRequest: ["chrome.declarativeNetRequest"],
    identity: ["chrome.identity"],
    notifications: ["chrome.notifications"],
    cookies: ["chrome.cookies"],
    downloads: ["chrome.downloads"],
    bookmarks: ["chrome.bookmarks"],
    history: ["chrome.history"],
    geolocation: ["navigator.geolocation"],
    clipboardRead: ["navigator.clipboard"],
    clipboardWrite: ["navigator.clipboard"],
    activeTab: [], // manifest-only grant; enables per-tab access, no direct API call
  };
  return map[perm] || [`chrome.${perm}`];
}

const declaredPerms = Array.isArray(manifest.permissions) ? manifest.permissions : [];
const unusedPerms = [];
for (const perm of declaredPerms) {
  const tokens = permissionApiTokens(perm);
  if (tokens.length === 0) continue; // manifest-only permission (e.g. activeTab)
  const used = tokens.some((tok) => allJs.includes(tok + ".") || allJs.includes(tok + " "));
  if (!used) unusedPerms.push(perm);
}
if (unusedPerms.length > 0) {
  console.error(
    `❌ Purple Potassium violation: unused permission(s) declared but never called in code: ${unusedPerms.join(
      ", "
    )}`
  );
  console.error("   Remove them from manifest.json permissions, or wire up the API in extension/*.js.");
  process.exit(1);
}
console.log(
  `  ✓ All ${declaredPerms.length} permissions actively used in code (${declaredPerms.join(", ") || "none"})`
);
console.log("  ✓ Least-privilege permissions audited");

// 4. Create Output Directory
if (!fs.existsSync(DIST_DIR)) {
  fs.mkdirSync(DIST_DIR, { recursive: true });
}

// 5. Package into Production ZIP
console.log(`\n[4/5] Packaging Extension for Chrome Web Store...`);
const zipFileName = `aetheron-extension-v${manifest.version}.zip`;
const zipFilePath = path.join(DIST_DIR, zipFileName);

// Remove existing zip if any
if (fs.existsSync(zipFilePath)) {
  fs.unlinkSync(zipFilePath);
}

// Use PowerShell Compress-Archive for native cross-platform zip on Windows
try {
  const psCmd = `powershell -Command "Compress-Archive -Path '${EXT_DIR}\\*' -DestinationPath '${zipFilePath}' -Force"`;
  execSync(psCmd, { stdio: "inherit" });
} catch (e) {
  console.error("❌ Failed to create ZIP archive:", e.message);
  process.exit(1);
}

// 6. Verify ZIP archive
console.log(`\n[5/5] Verifying Production Distribution...`);
if (!fs.existsSync(zipFilePath)) {
  console.error("❌ Zip archive generation failed!");
  process.exit(1);
}

const zipStat = fs.statSync(zipFilePath);
if (zipStat.size === 0) {
  console.error("❌ Zip archive is empty!");
  process.exit(1);
}

// Verify the archive actually contains manifest.json at its root (not nested in a
// subfolder), which is required for Chrome to load the unpacked package.
try {
  const listing = execSync(
    `powershell -Command "Add-Type -AssemblyName System.IO.Compression.FileSystem; ` +
      `[System.IO.Compression.ZipFile]::OpenRead('${zipFilePath}').Entries | ` +
      `ForEach-Object { $_.FullName }"`,
    { encoding: "utf-8" }
  );
  const entries = listing.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
  if (!entries.includes("manifest.json")) {
    console.error("❌ Zip verification failed: manifest.json not found at archive root!");
    console.error(`   Entries: ${entries.join(", ")}`);
    process.exit(1);
  }
  console.log(`  ✓ Archive verified: manifest.json present at root (${entries.length} entries)`);
} catch (e) {
  console.error("❌ Failed to verify ZIP contents:", e.message);
  process.exit(1);
}

// 6. Publish the same package where the website's download button serves it,
//    plus the unpacked copy under web/public/extension.
const WEB_PUBLIC = path.join(ROOT_DIR, "web", "public");
if (fs.existsSync(WEB_PUBLIC)) {
  fs.copyFileSync(zipFilePath, path.join(WEB_PUBLIC, "aetheron-node-extension.zip"));
  const unpacked = path.join(WEB_PUBLIC, "extension");
  fs.rmSync(unpacked, { recursive: true, force: true });
  fs.cpSync(EXT_DIR, unpacked, { recursive: true });
  console.log("  ✓ Published to web/public/aetheron-node-extension.zip and web/public/extension/");
}
fs.rmSync(EXT_DIR, { recursive: true, force: true });

console.log(`\n🎉 Production Build Complete!`);
console.log(`-------------------------------------------------`);
console.log(`  Package: ${zipFileName}`);
console.log(`  Location: ${zipFilePath}`);
console.log(`  Size: ${(zipStat.size / 1024).toFixed(2)} KB`);
console.log(`  Target: Chrome Web Store Developer Dashboard`);
console.log(`-------------------------------------------------\n`);
