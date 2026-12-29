import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { chromium } = require("/usr/local/lib/pnpm/5/.pnpm/playwright-core@1.59.1/node_modules/playwright-core/index.js");

const DIST = "/workspace/garretson-roots/dist";
const OUT = "/workspace/garretson-roots/verify-shots-v4";
fs.mkdirSync(OUT, { recursive: true });

const MIME = {
  ".html": "text/html",
  ".js": "application/javascript",
  ".css": "text/css",
  ".json": "application/json",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".hdr": "application/octet-stream",
  ".glb": "model/gltf-binary",
  ".gltf": "model/gltf+json",
  ".bin": "application/octet-stream",
  ".mp3": "audio/mpeg",
  ".mp4": "video/mp4",
  ".webmanifest": "application/manifest+json",
  ".svg": "image/svg+xml",
  ".wasm": "application/wasm",
};

const server = http.createServer((req, res) => {
  const urlPath = decodeURIComponent((req.url || "/").split("?")[0]);
  let filePath = path.join(DIST, urlPath === "/" ? "index.html" : urlPath);
  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    filePath = path.join(DIST, "index.html");
  }
  const ext = path.extname(filePath).toLowerCase();
  res.writeHead(200, { "Content-Type": MIME[ext] || "application/octet-stream" });
  fs.createReadStream(filePath).pipe(res);
});

await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const port = server.address().port;
const baseUrl = `http://127.0.0.1:${port}/?quality=medium`;
console.log("Serving dist at", baseUrl);

const browser = await chromium.launch({
  executablePath: "/usr/bin/google-chrome",
  headless: true,
  args: [
    "--no-sandbox",
    "--use-gl=angle",
    "--use-angle=swiftshader-webgl",
    "--enable-unsafe-swiftshader",
    "--ignore-gpu-blocklist",
  ],
});

const context = await browser.newContext({
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 1,
});
const page = await context.newPage();
const cdp = await context.newCDPSession(page);

const errors = [];
page.on("console", (msg) => {
  if (msg.type() === "error") {
    errors.push("CONSOLE ERROR: " + msg.text());
    console.log("CONSOLE ERROR:", msg.text());
  }
});
page.on("pageerror", (err) => {
  errors.push("PAGE ERROR: " + err.message);
  console.log("PAGE ERROR:", err.message);
});

await page.goto(baseUrl, { waitUntil: "domcontentloaded", timeout: 45000 });
await page.waitForTimeout(800);

const btnDirect = page.locator("#btn-enter-scotland-direct");
if (await btnDirect.isVisible()) await btnDirect.click();
else await page.locator("#btn-quick-scotland").click();

await page.waitForFunction(() => {
  const w = window.__scotlandWorld;
  return Boolean(w && w.ready && w.chars && w.chars.npcsLoaded && w.chars.npcs.length === 3);
}, undefined, { timeout: 120000 });
console.log("__scotlandWorld & 3 fal rigged NPCs ready!");
await page.waitForTimeout(2000);

async function shoot(filename, waitMs = 700) {
  await page.evaluate(() => {
    const w = window.__scotlandWorld;
    if (!w.rafId) { w.active = true; w.loop(); }
  });
  await page.waitForTimeout(waitMs);
  await page.evaluate(() => {
    const w = window.__scotlandWorld;
    if (w.rafId) { cancelAnimationFrame(w.rafId); w.rafId = 0; }
  });
  const { data } = await cdp.send("Page.captureScreenshot", { format: "png" });
  fs.writeFileSync(path.join(OUT, filename), Buffer.from(data, "base64"));
  console.log("Captured", filename, "(" + Math.round(Buffer.from(data, "base64").length / 1024) + " KB)");
}

// Measure Medium tier frame time & draw calls
await page.evaluate(() => { window.__scotlandWorld.frameTimes = []; });
await page.waitForTimeout(1600);
const medStats = await page.evaluate(() => {
  const w = window.__scotlandWorld;
  const ft = w.frameTimes;
  return {
    avgMs: ft.length ? Math.round((ft.reduce((a, b) => a + b, 0) / ft.length) * 10) / 10 : -1,
    calls: w.renderer.info.render.calls,
    triangles: w.renderer.info.render.triangles,
  };
});
console.log("Medium tier stats (SwiftShader CPU):", JSON.stringify(medStats));

// 1. Spawn view (exact default player spawn)
await shoot("01_spawn_view.png", 700);

// 2. Walking toward the fal croft & peat stack
await page.evaluate(() => { window.__scotlandWorld.setCameraPoseForShot(8.2, -5.2, 0.60, 0.0, 0); });
await shoot("02_walking_toward_croft.png", 700);

// 3. Inside the croft by the glowing peat fire (no Gothic chair; creepie stools, settle & kist!)
await page.evaluate(() => { window.__scotlandWorld.focusView("inside"); });
await shoot("03_inside_croft.png", 700);

// 4. Photoreal fal Kilmartin Standing Stones
await page.evaluate(() => { window.__scotlandWorld.setCameraPoseForShot(-14.2, -20.5, 0.76, 0.02, 0); });
await shoot("05_standing_stones.png", 700);

// 5. Close-up of instanced fal dry-stone dyke & dense grass/heather
await page.evaluate(() => { window.__scotlandWorld.setCameraPoseForShot(-9.2, -2.6, 0.96, 0.14, 0); });
await shoot("06_dyke_and_grass_closeup.png", 700);

// Switch to Low tier and measure frame time
await page.evaluate(() => {
  const w = window.__scotlandWorld;
  w.setQualityTier("low");
  w.frameTimes = [];
  if (!w.rafId) { w.active = true; w.loop(); }
});
await page.waitForTimeout(1600);
const lowStats = await page.evaluate(() => {
  const w = window.__scotlandWorld;
  const ft = w.frameTimes;
  return {
    avgMs: ft.length ? Math.round((ft.reduce((a, b) => a + b, 0) / ft.length) * 10) / 10 : -1,
    calls: w.renderer.info.render.calls,
    triangles: w.renderer.info.render.triangles,
  };
});
const meshBreakdown = await page.evaluate(() => {
    const w = window.__scotlandWorld;
    const rows = [];
    w.scene.traverse((o) => {
      if (o.isMesh && o.geometry) {
        const g = o.geometry;
        const baseTris = g.index ? g.index.count / 3 : (g.attributes.position ? g.attributes.position.count / 3 : 0);
        const count = o.isInstancedMesh ? o.count : 1;
        rows.push({ name: o.name || o.type, count, baseTris: Math.round(baseTris), totalTris: Math.round(baseTris * count) });
      }
    });
    rows.sort((a, b) => b.totalTris - a.totalTris);
    return rows.slice(0, 10);
  });
  console.log("Low tier stats (SwiftShader CPU):", JSON.stringify(lowStats));
  console.log("Top 10 meshes by triangles:", JSON.stringify(meshBreakdown));
console.log("Errors:", errors.length);
fs.writeFileSync(path.join(OUT, "perf.json"), JSON.stringify({ medium: medStats, low: lowStats, errors }, null, 2));

await browser.close();
server.close();
