import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import { spawn } from "node:child_process";

const distDir = "/workspace/garretson-roots/dist";
const outDir = "/workspace/household-capture";
const framesDir = path.join(outDir, "ontario_frames");
fs.rmSync(framesDir, { recursive: true, force: true });
fs.mkdirSync(framesDir, { recursive: true });

const mime = {
  ".html": "text/html",
  ".js": "application/javascript",
  ".css": "text/css",
  ".json": "application/json",
  ".jpg": "image/jpeg",
  ".png": "image/png",
  ".glb": "model/gltf-binary",
  ".gltf": "model/gltf+json",
  ".bin": "application/octet-stream",
  ".hdr": "application/octet-stream",
};

const server = http.createServer((req, res) => {
  const urlPath = (req.url || "/").split("?")[0];
  let rel = urlPath.replace(/^\/+/, "");
  if (!rel || rel === "household" || rel === "household/") rel = rel ? "household/index.html" : "index.html";
  let filePath = path.join(distDir, rel);
  if (fs.existsSync(filePath) && fs.statSync(filePath).isDirectory()) filePath = path.join(filePath, "index.html");
  if (!fs.existsSync(filePath)) { res.writeHead(404); res.end("404"); return; }
  res.writeHead(200, { "Content-Type": mime[path.extname(filePath)] || "application/octet-stream" });
  fs.createReadStream(filePath).pipe(res);
});

await new Promise((r) => server.listen(4186, "127.0.0.1", r));

const chrome = spawn("/usr/bin/google-chrome", [
  "--headless=new",
  "--no-sandbox",
  "--disable-dev-shm-usage",
  "--use-gl=angle",
  "--use-angle=swiftshader",
  "--enable-unsafe-swiftshader",
  "--ignore-gpu-blocklist",
  "--remote-debugging-port=9436",
  "--window-size=720,1280",
  "about:blank",
], { stdio: "ignore" });

let wsUrl = "";
for (let i = 0; i < 40; i++) {
  try {
    const list = await (await fetch("http://127.0.0.1:9436/json")).json();
    const page = list.find((p) => p.type === "page");
    if (page?.webSocketDebuggerUrl) { wsUrl = page.webSocketDebuggerUrl; break; }
  } catch {}
  await new Promise((r) => setTimeout(r, 200));
}
if (!wsUrl) throw new Error("Chrome CDP failed to start");

const ws = new WebSocket(wsUrl);
await new Promise((r) => ws.addEventListener("open", r));
let msgId = 1;
const pending = new Map();
ws.addEventListener("message", (ev) => {
  const d = JSON.parse(ev.data);
  if (d.id && pending.has(d.id)) { pending.get(d.id)(d); pending.delete(d.id); }
});
const send = (method, params = {}) => new Promise((resolve) => {
  const id = msgId++;
  pending.set(id, resolve);
  ws.send(JSON.stringify({ id, method, params }));
});
const evalJs = async (expression) => {
  const r = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
  if (r.result?.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails));
  return r.result?.result?.value;
};

await send("Page.enable");
await send("Runtime.enable");
await send("Emulation.setDeviceMetricsOverride", { width: 720, height: 1280, deviceScaleFactor: 1, mobile: true });

// First re-shoot clean interior side-by-side pair with walls='auto' (back wall UP!)
const captureShot = async (dest) => {
  const res = await send("Page.captureScreenshot", { format: "png" });
  fs.writeFileSync(dest, Buffer.from(res.result.data, "base64"));
};

await send("Page.navigate", { url: "http://127.0.0.1:4186/household/?capture=1" });
await new Promise((r) => setTimeout(r, 900));
await evalJs("window.__HOUSEHOLD_CAPTURE__.ready()");
await evalJs("window.__HOUSEHOLD_CAPTURE__.setWallMode('auto')");
await evalJs("window.__HOUSEHOLD_CAPTURE__.setCameraImmediate({ target: [-0.35, 1.35, -0.15], yaw: 0.14, pitch: 0.27, distance: 10.6 })");
for (let i = 0; i < 6; i++) await evalJs("window.__HOUSEHOLD_CAPTURE__.step(0.1)");
await captureShot(path.join(outDir, "preview/scotland_interior_v2.png"));

// Now navigate directly to Ontario 1850s for matched interior + 20s gameplay capture!
await send("Page.navigate", { url: "http://127.0.0.1:4186/household/?household=ontario&capture=1" });
await new Promise((r) => setTimeout(r, 900));
await evalJs("window.__HOUSEHOLD_CAPTURE__.ready()");
await evalJs("window.__HOUSEHOLD_CAPTURE__.setTimeOfDay(0.56)");
await evalJs("window.__HOUSEHOLD_CAPTURE__.setWallMode('auto')");
await evalJs("window.__HOUSEHOLD_CAPTURE__.setCameraImmediate({ target: [-0.35, 1.35, -0.15], yaw: 0.14, pitch: 0.27, distance: 10.6 })");
for (let i = 0; i < 6; i++) await evalJs("window.__HOUSEHOLD_CAPTURE__.step(0.1)");
await captureShot(path.join(outDir, "preview/ontario_interior_v2.png"));
console.log("Captured clean matched interior pair!");

// Start 600-frame (20.0s @ 30fps) deterministic Ontario gameplay capture!
await evalJs("window.__HOUSEHOLD_CAPTURE__.setCameraImmediate({ target: [0.0, 1.6, 0.2], yaw: -0.25, pitch: 0.38, distance: 25.5 })");
await evalJs("window.__HOUSEHOLD_CAPTURE__.setCameraDesired({ target: [0.0, 1.5, 0.1], yaw: 0.26, pitch: 0.32, distance: 17.5 })");

const TOTAL_FRAMES = 600;
const lerp = (a, b, t) => a + (b - a) * Math.max(0, Math.min(1, t));

for (let f = 0; f < TOTAL_FRAMES; f++) {
  // Beat triggers
  if (f === 105) {
    await evalJs("window.__HOUSEHOLD_CAPTURE__.selectCharacter('nancy-ann-mclean')");
    await evalJs("window.__HOUSEHOLD_CAPTURE__.setCameraDesired({ target: [-1.1, 1.4, 0.2], yaw: 0.18, pitch: 0.29, distance: 11.4 })");
  }
  if (f === 225) {
    await evalJs("window.__HOUSEHOLD_CAPTURE__.hideSpeech()");
    await evalJs("window.__HOUSEHOLD_CAPTURE__.selectCharacter('john-kennedy')");
    await evalJs("window.__HOUSEHOLD_CAPTURE__.hideSpeech()");
    await evalJs("window.__HOUSEHOLD_CAPTURE__.walkTo(4.8, 1.2)");
    await evalJs("window.__HOUSEHOLD_CAPTURE__.setCameraDesired({ target: [2.8, 1.4, 1.6], yaw: 0.42, pitch: 0.33, distance: 16.5 })");
  }
  if (f === 375) {
    await evalJs("window.__HOUSEHOLD_CAPTURE__.setTreeOpen(true)");
  }
  if (f === 465) {
    await evalJs("window.__HOUSEHOLD_CAPTURE__.setTreeOpen(false)");
    await evalJs("window.__HOUSEHOLD_CAPTURE__.setCameraDesired({ target: [0.0, 1.55, 0.1], yaw: 0.24, pitch: 0.32, distance: 19.5 })");
  }
  if (f >= 480 && f <= 585 && f % 3 === 0) {
    const yr = Math.round(lerp(1852, 1887, (f - 480) / 105));
    await evalJs(`window.__HOUSEHOLD_CAPTURE__.setTimelineYear(${yr})`);
  }

  await evalJs("window.__HOUSEHOLD_CAPTURE__.step(1/30)");
  const shot = await send("Page.captureScreenshot", { format: "jpeg", quality: 90 });
  const fname = path.join(framesDir, `frame_${String(f).padStart(4, "0")}.jpg`);
  fs.writeFileSync(fname, Buffer.from(shot.result.data, "base64"));
  if (f % 100 === 0 || f === TOTAL_FRAMES - 1) {
    console.log(`Captured Ontario frame ${f + 1}/${TOTAL_FRAMES}`);
  }
}

ws.close();
chrome.kill("SIGKILL");
server.close();
console.log("ONTARIO GAMEPLAY CAPTURE COMPLETE!");
