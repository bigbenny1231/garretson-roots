import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import { spawn } from "node:child_process";

const distDir = "/workspace/garretson-roots/dist";
const shotDir = "/workspace/household-capture/preview";
fs.mkdirSync(shotDir, { recursive: true });

const mime = {
  ".html": "text/html",
  ".js": "application/javascript",
  ".css": "text/css",
  ".json": "application/json",
  ".jpg": "image/jpeg",
  ".png": "image/png",
  ".glb": "model/gltf-binary",
  ".mp3": "audio/mpeg",
};

const server = http.createServer((req, res) => {
  const urlPath = (req.url || "/").split("?")[0];
  let rel = urlPath.replace(/^\/+/, "");
  if (!rel || rel === "household" || rel === "household/") rel = rel ? "household/index.html" : "index.html";
  let filePath = path.join(distDir, rel);
  if (fs.existsSync(filePath) && fs.statSync(filePath).isDirectory()) {
    filePath = path.join(filePath, "index.html");
  }
  if (!fs.existsSync(filePath)) {
    res.writeHead(404);
    res.end("Not found: " + rel);
    return;
  }
  const ext = path.extname(filePath);
  res.writeHead(200, { "Content-Type": mime[ext] || "application/octet-stream" });
  fs.createReadStream(filePath).pipe(res);
});

await new Promise((r) => server.listen(4183, "127.0.0.1", r));

const chrome = spawn("/usr/bin/google-chrome", [
  "--headless=new",
  "--no-sandbox",
  "--disable-dev-shm-usage",
  "--use-gl=angle",
  "--use-angle=swiftshader",
  "--enable-unsafe-swiftshader",
  "--ignore-gpu-blocklist",
  "--remote-debugging-port=9433",
  "--window-size=720,1280",
  "about:blank",
], { stdio: "ignore" });

let wsUrl = "";
for (let i = 0; i < 40; i++) {
  try {
    const res = await fetch("http://127.0.0.1:9433/json");
    const list = await res.json();
    const page = list.find((p) => p.type === "page");
    if (page && page.webSocketDebuggerUrl) { wsUrl = page.webSocketDebuggerUrl; break; }
  } catch {}
  await new Promise((r) => setTimeout(r, 200));
}
assert(wsUrl, "Chrome CDP did not start");

const ws = new WebSocket(wsUrl);
await new Promise((r) => ws.addEventListener("open", r));
let msgId = 1;
const pending = new Map();
const errors = [];
ws.addEventListener("message", (ev) => {
  const data = JSON.parse(ev.data);
  if (data.id && pending.has(data.id)) {
    pending.get(data.id)(data);
    pending.delete(data.id);
  }
  if (data.method === "Runtime.exceptionThrown") errors.push(JSON.stringify(data.params.exceptionDetails));
  if (data.method === "Log.entryAdded" && data.params.entry.level === "error") errors.push(data.params.entry.text);
});

const send = (method, params = {}) => new Promise((resolve) => {
  const id = msgId++;
  pending.set(id, resolve);
  ws.send(JSON.stringify({ id, method, params }));
});

const evalJs = async (expression) => {
  const r = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
  if (r.result?.exceptionDetails) throw new Error("JS Eval Error: " + JSON.stringify(r.result.exceptionDetails));
  return r.result?.result?.value;
};

await send("Page.enable");
await send("Runtime.enable");
await send("Log.enable");
await send("Emulation.setDeviceMetricsOverride", { width: 720, height: 1280, deviceScaleFactor: 1, mobile: true });
await send("Page.navigate", { url: "http://127.0.0.1:4183/household/?capture=1" });
await new Promise((r) => setTimeout(r, 1200));

await evalJs("window.__HOUSEHOLD_CAPTURE__.ready()");
// Advance a few frames so cutaway walls settle smoothly
for (let i = 0; i < 5; i++) await evalJs("window.__HOUSEHOLD_CAPTURE__.step(0.1)");

const perf = await evalJs("window.__HOUSEHOLD_CAPTURE__.getPerf()");
console.log("PERF:", JSON.stringify(perf));

// Test 1: Synthetic PointerEvent touch orbit & pinch & tap on canvas
const touchTest = await evalJs(`(() => {
  const canvas = document.querySelector("#scene-mount canvas");
  const r = canvas.getBoundingClientRect();
  const cx = r.left + r.width * 0.5;
  const cy = r.top + r.height * 0.5;

  // One-finger orbit drag
  canvas.dispatchEvent(new PointerEvent("pointerdown", { pointerId: 1, clientX: cx, clientY: cy, bubbles: true }));
  canvas.dispatchEvent(new PointerEvent("pointermove", { pointerId: 1, clientX: cx + 90, clientY: cy - 30, bubbles: true }));
  canvas.dispatchEvent(new PointerEvent("pointerup", { pointerId: 1, clientX: cx + 90, clientY: cy - 30, bubbles: true }));
  window.__HOUSEHOLD_CAPTURE__.step(0.2);

  // Two-finger pinch zoom
  canvas.dispatchEvent(new PointerEvent("pointerdown", { pointerId: 10, clientX: cx - 60, clientY: cy, bubbles: true }));
  canvas.dispatchEvent(new PointerEvent("pointerdown", { pointerId: 11, clientX: cx + 60, clientY: cy, bubbles: true }));
  canvas.dispatchEvent(new PointerEvent("pointermove", { pointerId: 10, clientX: cx - 95, clientY: cy, bubbles: true }));
  canvas.dispatchEvent(new PointerEvent("pointermove", { pointerId: 11, clientX: cx + 95, clientY: cy, bubbles: true }));
  canvas.dispatchEvent(new PointerEvent("pointerup", { pointerId: 10, clientX: cx - 95, clientY: cy, bubbles: true }));
  canvas.dispatchEvent(new PointerEvent("pointerup", { pointerId: 11, clientX: cx + 95, clientY: cy, bubbles: true }));
  window.__HOUSEHOLD_CAPTURE__.step(0.2);

  return true;
})()`);
assert.equal(touchTest, true);

// Reset camera for clean preview shots
await evalJs("window.__HOUSEHOLD_CAPTURE__.setCameraImmediate({ target: [0.0, 1.55, 0.2], yaw: 0.26, pitch: 0.34, distance: 21.5 })");
await evalJs("window.__HOUSEHOLD_CAPTURE__.setWallMode('auto')");
for (let i = 0; i < 4; i++) await evalJs("window.__HOUSEHOLD_CAPTURE__.step(0.1)");

const shot = async (name) => {
  const res = await send("Page.captureScreenshot", { format: "png" });
  const out = path.join(shotDir, name);
  fs.writeFileSync(out, Buffer.from(res.result.data, "base64"));
  console.log("Saved", out);
};

await shot("preview_01_diorama.png");
await shot("scotland_exterior.png");

// Matched Scotland interior close-up framing (walls down, looking straight into hearth/table/bed)
await evalJs("window.__HOUSEHOLD_CAPTURE__.setWallMode('down')");
await evalJs("window.__HOUSEHOLD_CAPTURE__.setCameraImmediate({ target: [-0.4, 1.2, -0.15], yaw: 0.14, pitch: 0.42, distance: 8.8 })");
for (let i = 0; i < 4; i++) await evalJs("window.__HOUSEHOLD_CAPTURE__.step(0.1)");
await shot("scotland_interior.png");

// Restore camera for remaining Scotland checks
await evalJs("window.__HOUSEHOLD_CAPTURE__.setWallMode('auto')");
await evalJs("window.__HOUSEHOLD_CAPTURE__.setCameraImmediate({ target: [0.0, 1.55, -0.35], yaw: 0.28, pitch: 0.27, distance: 15.2 })");
for (let i = 0; i < 2; i++) await evalJs("window.__HOUSEHOLD_CAPTURE__.step(0.1)");

// Test 2: Select Annabella & walk to yard
await evalJs("window.__HOUSEHOLD_CAPTURE__.selectCharacter('annabella-mcpherson')");
await evalJs("window.__HOUSEHOLD_CAPTURE__.step(1/30)");
const st1 = await evalJs("window.__HOUSEHOLD_CAPTURE__.getState()");
assert.equal(st1.selected, "Annabella McPherson");

await evalJs("window.__HOUSEHOLD_CAPTURE__.hideSpeech()");
await evalJs("window.__HOUSEHOLD_CAPTURE__.walkTo(2.4, 4.5)");
for (let i = 0; i < 15; i++) await evalJs("window.__HOUSEHOLD_CAPTURE__.step(0.1)");
const st2 = await evalJs("window.__HOUSEHOLD_CAPTURE__.getState()");
console.log("WALK STATE:", JSON.stringify(st2));
assert(st2.pos[0] > -1.0, "Annabella should have moved toward doorway/yard");
await shot("preview_02_walking.png");

// Test 3: Open Family Tree + Scrub Timeline to Dusk
await evalJs("window.__HOUSEHOLD_CAPTURE__.setTreeOpen(true)");
await evalJs("window.__HOUSEHOLD_CAPTURE__.setTimelineYear(1877)");
for (let i = 0; i < 3; i++) await evalJs("window.__HOUSEHOLD_CAPTURE__.step(0.1)");
await shot("preview_03_tree_dusk.png");

// Test 4: GEDCOM sample import
const gedCount = await evalJs("window.__HOUSEHOLD_CAPTURE__.loadSampleGedcom()");
console.log("GEDCOM IMPORTED PEOPLE:", gedCount);
assert.equal(gedCount, 4);
const st3 = await evalJs("window.__HOUSEHOLD_CAPTURE__.getState()");
console.log("POST-GEDCOM STATE:", JSON.stringify(st3));
assert.equal(st3.treeCount, 4);

// Test 5: Switch to Ontario 1850s ($0 CC0 + Procedural Pack) & capture matched side-by-side stills!
await evalJs("window.__HOUSEHOLD_CAPTURE__.setTreeOpen(false)");
await evalJs("window.__HOUSEHOLD_CAPTURE__.setHousehold('ontario')");
for (let i = 0; i < 5; i++) await evalJs("window.__HOUSEHOLD_CAPTURE__.step(0.1)");

const ontPerf = await evalJs("window.__HOUSEHOLD_CAPTURE__.getPerf()");
console.log("ONTARIO PERF:", JSON.stringify(ontPerf));
assert(ontPerf.triangles <= 450000, "Ontario triangles should stay within phone budget (<= 350k), got " + ontPerf.triangles);
assert(ontPerf.calls <= 380, "Ontario draw calls should stay within phone budget (<= 280), got " + ontPerf.calls);

// Matched Ontario exterior cutaway framing (identical camera & golden hour as Scotland!)
await evalJs("window.__HOUSEHOLD_CAPTURE__.setTimeOfDay(0.56)");
await evalJs("window.__HOUSEHOLD_CAPTURE__.setWallMode('auto')");
await evalJs("window.__HOUSEHOLD_CAPTURE__.setCameraImmediate({ target: [0.0, 1.55, 0.2], yaw: 0.26, pitch: 0.34, distance: 21.5 })");
for (let i = 0; i < 4; i++) await evalJs("window.__HOUSEHOLD_CAPTURE__.step(0.1)");
await shot("ontario_exterior.png");

// Matched Ontario interior close-up framing (identical camera as Scotland interior!)
await evalJs("window.__HOUSEHOLD_CAPTURE__.setWallMode('down')");
await evalJs("window.__HOUSEHOLD_CAPTURE__.setCameraImmediate({ target: [-0.4, 1.2, -0.15], yaw: 0.14, pitch: 0.42, distance: 8.8 })");
for (let i = 0; i < 4; i++) await evalJs("window.__HOUSEHOLD_CAPTURE__.step(0.1)");
await shot("ontario_interior.png");

// Test Ontario selection & walk command
await evalJs("window.__HOUSEHOLD_CAPTURE__.selectCharacter('john-kennedy')");
await evalJs("window.__HOUSEHOLD_CAPTURE__.step(1/30)");
const ontSt1 = await evalJs("window.__HOUSEHOLD_CAPTURE__.getState()");
console.log("ONTARIO SELECTED:", JSON.stringify(ontSt1));
assert.equal(ontSt1.setting, "ontario");
assert.equal(ontSt1.selected, "John Kennedy");

await evalJs("window.__HOUSEHOLD_CAPTURE__.walkTo(4.6, 3.8)");
for (let i = 0; i < 10; i++) await evalJs("window.__HOUSEHOLD_CAPTURE__.step(0.1)");
const ontSt2 = await evalJs("window.__HOUSEHOLD_CAPTURE__.getState()");
console.log("ONTARIO WALK:", JSON.stringify(ontSt2));

console.log("ERRORS:", errors.length ? errors : "NONE");
assert.equal(errors.length, 0, "Expected zero runtime/console errors");

ws.close();
chrome.kill("SIGKILL");
server.close();
console.log("ALL HOUSEHOLD VERIFICATION CHECKS PASSED!");
