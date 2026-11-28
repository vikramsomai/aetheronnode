// Production Flow Smoke Test Suite (Testing Strategy & Verification Skill)
import assert from "node:assert";

const PORT = 3000;
const BASE_URL = `http://localhost:${PORT}`;

async function runTests() {
  console.log("🧪 Starting Aetheron Production Verification Tests...\n");

  // Test 1: Public Health Endpoint
  console.log("1. Checking /api/health...");
  const healthRes = await fetch(`${BASE_URL}/api/health`);
  assert.strictEqual(healthRes.status, 200, "Health should return 200 OK");
  const healthJson = await healthRes.json();
  assert.strictEqual(healthJson.status, "ok", "Health status should be ok");
  console.log("   ✅ /api/health passed:", healthJson.service);

  // Test 2: Public Network Stats
  console.log("2. Checking /api/network/stats...");
  const statsRes = await fetch(`${BASE_URL}/api/network/stats`);
  assert.strictEqual(statsRes.status, 200, "Network stats should return 200 OK");
  const statsJson = await statsRes.json();
  assert.ok(statsJson.stats, "Should contain stats object");
  console.log(`   ✅ /api/network/stats passed: ${statsJson.stats.onlineNodes} online nodes`);

  // Test 3: Public Robots & Sitemap
  console.log("3. Checking /robots.txt & /sitemap.xml...");
  const robotsRes = await fetch(`${BASE_URL}/robots.txt`);
  assert.strictEqual(robotsRes.status, 200);
  const robotsText = await robotsRes.text();
  assert.ok(robotsText.includes("PerplexityBot"), "Robots must mention PerplexityBot");
  assert.ok(robotsText.includes("sitemap.xml"), "Robots must reference sitemap.xml");

  const sitemapRes = await fetch(`${BASE_URL}/sitemap.xml`);
  assert.strictEqual(sitemapRes.status, 200);
  const sitemapText = await sitemapRes.text();
  assert.ok(sitemapText.includes("https://aetheronnode.com"), "Sitemap must contain canonical base URL");
  console.log("   ✅ /robots.txt and /sitemap.xml verified");

  // Test 4: AEO Knowledge Spec /llms.txt
  console.log("4. Checking /llms.txt...");
  const llmsRes = await fetch(`${BASE_URL}/llms.txt`);
  assert.strictEqual(llmsRes.status, 200);
  const llmsText = await llmsRes.text();
  assert.ok(llmsText.includes("Aetheron Protocol"), "llms.txt must have protocol header");
  console.log("   ✅ /llms.txt verified");

  // Test 5: Security Boundary - Reject unauthenticated access to protected APIs
  console.log("5. Checking Security Boundaries on Protected Routes...");
  const endpoints = [
    { url: "/api/node/status", method: "GET" },
    { url: "/api/node/daily-claim", method: "POST" },
    { url: "/api/node/telemetry", method: "POST", body: JSON.stringify({ isConnected: true }) },
  ];

  for (const ep of endpoints) {
    const res = await fetch(`${BASE_URL}${ep.url}`, {
      method: ep.method,
      headers: { "Content-Type": "application/json" },
      body: ep.body,
    });
    assert.strictEqual(res.status, 401, `${ep.url} without auth must return 401 Unauthorized`);
    console.log(`   🔒 Protected ${ep.url} rejected unauthenticated caller with 401 (secure)`);
  }

  // Test 6: Extension Zip Existence
  console.log("6. Checking /aetheron-node-extension.zip...");
  const zipRes = await fetch(`${BASE_URL}/aetheron-node-extension.zip`, { method: "HEAD" });
  assert.strictEqual(zipRes.status, 200, "Extension zip must be downloadable");
  console.log("   ✅ /aetheron-node-extension.zip is available for operators");

  console.log("\n🎉 ALL 6 VERIFICATION TEST SUITES PASSED CLEANLY!");
}

runTests().catch((err) => {
  console.error("❌ Test failure:", err);
  process.exit(1);
});
