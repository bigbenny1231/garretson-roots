import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright-core");

const DIST = "/workspace/garretson-roots/dist";
const OUT = "/workspace/garretson-roots/verify-shots-v3";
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
};

const server = http.createServer((req, res) => {
  const urlPath = (req.url || "/").split("?")[0];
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
}, undefined, { timeout: 90000 });
console.log("__scotlandWorld & 3 fal rigged NPCs ready!");
await page.waitForTimeout(2000);

async function shoot(filename, waitMs = 650) {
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

// Measure Medium tier frame time
await page.evaluate(() => { window.__scotlandWorld.frameTimes = []; });
await page.waitForTimeout(1600);
const medMs = await page.evaluate(() => {
  const ft = window.__scotlandWorld.frameTimes;
  return ft.length ? Math.round((ft.reduce((a, b) => a + b, 0) / ft.length) * 10) / 10 : -1;
});
console.log("Medium tier avg frame time (SwiftShader CPU):", medMs, "ms");

// 1. Spawn view (exact default player spawn)
await shoot("01_spawn_view.png", 700);

// 2. Walking toward the fal croft & peat stack
await page.evaluate(() => { window.__scotlandWorld.setCameraPoseForShot(8.2, -5.2, 0.60, 0.0, 0); });
await shoot("02_walking_toward_croft.png", 700);

// 3. Inside the croft by the glowing peat fire
await page.evaluate(() => { window.__scotlandWorld.focusView("inside"); });
await shoot("03_inside_croft.png", 700);

// 4a. Rigged fal NPC turned toward player (Annabella McPherson)
await page.evaluate(() => {
  const w = window.__scotlandWorld;
  const ann = w.chars.npcs.find((n) => n.def.id === "npc-annabella") || w.chars.npcs[0];
  const ax = ann.root.position.x;
  const az = ann.root.position.z;
  const px = ax + 1.1;
  const pz = az + 2.3;
  const yaw = Math.atan2(-(ax - px), -(az - pz));
  w.setCameraPoseForShot(px, pz, yaw, 0.08, 0);
});
await shoot("04a_npc_turned.png", 1400);

// 4b. NPC turned toward player WITH dialogue card & citation
await page.evaluate(() => {
  const w = window.__scotlandWorld;
  const ann = w.chars.npcs.find((n) => n.def.id === "npc-annabella") || w.chars.npcs[0];
  w.activateNpc(ann.def);
});
await shoot("04b_npc_dialogue.png", 500);
await page.locator("#btn-npc-close").click();

// 5. Photoreal fal Kilmartin Standing Stones
await page.evaluate(() => { window.__scotlandWorld.setCameraPoseForShot(-14.2, -20.5, 0.76, 0.02, 0); });
await shoot("05_standing_stones.png", 700);

// 6. Close-up of instanced fal dry-stone dyke & grass/heather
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
const lowMs = await page.evaluate(() => {
  const ft = window.__scotlandWorld.frameTimes;
  return ft.length ? Math.round((ft.reduce((a, b) => a + b, 0) / ft.length) * 10) / 10 : -1;
});
console.log("Low tier avg frame time (SwiftShader CPU):", lowMs, "ms");

console.log("TOTAL ERRORS:", errors.length);
for (const e of errors) console.log(e);

await browser.close();
server.close();
