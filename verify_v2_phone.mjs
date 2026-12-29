import { spawn } from "node:child_process";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";

const distDir = "/workspace/garretson-roots/dist";
const shotDir = "/workspace/garretson-roots/verify-shots-v2";
fs.mkdirSync(shotDir, { recursive: true });

const mime = {
  ".html": "text/html",
  ".js": "application/javascript",
  ".css": "text/css",
  ".json": "application/json",
  ".webmanifest": "application/manifest+json",
  ".jpg": "image/jpeg",
  ".png": "image/png",
  ".mp4": "video/mp4",
  ".mp3": "audio/mpeg",
  ".svg": "image/svg+xml",
  ".gltf": "model/gltf+json",
  ".bin": "application/octet-stream",
  ".wasm": "application/wasm",
};

const server = http.createServer((req, res) => {
  const urlPath = (req.url || "/").split("?")[0];
  let filePath = path.join(distDir, urlPath === "/" ? "index.html" : urlPath);
  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    if (path.extname(urlPath) && path.extname(urlPath) !== ".html") {
      res.writeHead(404);
      res.end("Not found: " + urlPath);
      return;
    }
    filePath = path.join(distDir, "index.html");
  }
  const ext = path.extname(filePath).toLowerCase();
  res.writeHead(200, { "Content-Type": mime[ext] || "application/octet-stream" });
  fs.createReadStream(filePath).pipe(res);
});

await new Promise((r) => server.listen(4181, "127.0.0.1", r));

const chrome = spawn("google-chrome", [
  "--headless=new",
  "--no-sandbox",
  "--disable-gpu-sandbox",
  "--use-gl=angle",
  "--use-angle=swiftshader",
  "--enable-webgl",
  "--ignore-gpu-blocklist",
  "--remote-debugging-port=9235",
  "--window-size=390,844",
  "http://127.0.0.1:4181/"
], { stdio: "ignore" });

await new Promise((r) => setTimeout(r, 2800));

const targets = await (await fetch("http://127.0.0.1:9235/json")).json();
const pageTarget = targets.find((t) => t.type === "page");
const ws = new WebSocket(pageTarget.webSocketDebuggerUrl);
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
  if (data.method === "Runtime.exceptionThrown") {
    errors.push("EXCEPTION: " + JSON.stringify(data.params.exceptionDetails?.text || data.params.exceptionDetails));
  }
  if (data.method === "Log.entryAdded" && data.params.entry.level === "error") {
    errors.push("LOG_ERR: " + data.params.entry.text);
  }
});

const send = (method, params = {}) => new Promise((resolve) => {
  const id = msgId++;
  pending.set(id, resolve);
  ws.send(JSON.stringify({ id, method, params }));
});
const evalJs = (expression) => send("Runtime.evaluate", { expression, awaitPromise: true });
const shot = async (name) => {
  const res = await send("Page.captureScreenshot", { format: "png" });
  const p = path.join(shotDir, name);
  fs.writeFileSync(p, Buffer.from(res.result.data, "base64"));
  console.log("Captured:", p);
};

await send("Page.enable");
await send("Runtime.enable");
await send("Log.enable");
await send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
await send("Page.navigate", { url: "http://127.0.0.1:4181/" });
await new Promise((r) => setTimeout(r, 4500));

// 1. Dismiss welcome -> Live 3D Globe (1841)
await evalJs(`document.getElementById("btn-enter-globe").click()`);
await new Promise((r) => setTimeout(r, 3500));
await shot("01_globe_1841.png");

// 2. Move Time Slider to 1887 & open Scotland/Ontario event card
await evalJs(`window.__GARRETSON_V2__.setTimelineYear(1887); window.__GARRETSON_V2__.openGlobeEventById("ev-scotland-kilmartin");`);
await new Promise((r) => setTimeout(r, 1500));
await shot("02_globe_slider_event.png");

// 3. Trigger cinematic fly-down & capture mid-flight approach
await evalJs(`document.getElementById("btn-sheet-fly").click()`);
await new Promise((r) => setTimeout(r, 1400));
await shot("03_globe_flydown.png");

// Wait for Scotland Photoreal World to finish entering & loading textures + GLTF props
await new Promise((r) => setTimeout(r, 5500));
await evalJs(`window.__GARRETSON_V2__.focusScotland("croft")`);
await new Promise((r) => setTimeout(r, 1400));
await shot("04_scotland_croft_annabella.png");

// 5. Angle 2: Dry-stone dyke & Dugald McLean + misty sea loch
await evalJs(`window.__GARRETSON_V2__.focusScotland("dyke")`);
await new Promise((r) => setTimeout(r, 1400));
await shot("05_scotland_dyke_dugald.png");

// 6. Angle 3: Turn 180° to Kilmartin Glen & Session Clerk
await evalJs(`window.__GARRETSON_V2__.focusScotland("glen")`);
await new Promise((r) => setTimeout(r, 1400));
await shot("06_scotland_glen_minister.png");

// 7. Tap NPC Annabella -> Dialogue card with exact primary record & recreation disclaimer
await evalJs(`window.__GARRETSON_V2__.tapNpc("npc-annabella")`);
await new Promise((r) => setTimeout(r, 1400));
await shot("07_scotland_npc_dialogue.png");

console.log("CONSOLE ERRORS:", errors.length);
for (const e of errors) console.log(" ", e);

ws.close();
chrome.kill();
server.close();
