import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import { spawn } from "node:child_process";

const distDir = "/workspace/garretson-roots/dist";
const outDir = "/workspace/household-capture";
const framesDir = path.join(outDir, "visual_bar_frames");
fs.rmSync(framesDir, { recursive: true, force: true });
fs.mkdirSync(framesDir, { recursive: true });

const mime = {
  ".html":"text/html",".js":"application/javascript",".css":"text/css",".json":"application/json",
  ".jpg":"image/jpeg",".png":"image/png",".glb":"model/gltf-binary",".gltf":"model/gltf+json",
  ".bin":"application/octet-stream",".hdr":"application/octet-stream"
};
const server = http.createServer((req, res) => {
  const urlPath = (req.url || "/").split("?")[0];
  let rel = urlPath.replace(/^\/+/, "");
  if (!rel || rel === "household" || rel === "household/") rel = rel ? "household/index.html" : "index.html";
  let fp = path.join(distDir, rel);
  if (fs.existsSync(fp) && fs.statSync(fp).isDirectory()) fp = path.join(fp, "index.html");
  if (!fs.existsSync(fp)) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { "Content-Type": mime[path.extname(fp)] || "application/octet-stream" });
  fs.createReadStream(fp).pipe(res);
});
await new Promise((r) => server.listen(4190, "127.0.0.1", r));

const chrome = spawn("/usr/bin/google-chrome", [
  "--headless=new","--no-sandbox","--disable-dev-shm-usage",
  "--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader",
  "--ignore-gpu-blocklist","--remote-debugging-port=9440","--window-size=720,1280","about:blank"
], { stdio: "ignore" });

let wsUrl = "";
for (let i = 0; i < 40; i++) {
  try {
    const l = await (await fetch("http://127.0.0.1:9440/json")).json();
    const p = l.find((x) => x.type === "page");
    if (p?.webSocketDebuggerUrl) { wsUrl = p.webSocketDebuggerUrl; break; }
  } catch {}
  await new Promise((r) => setTimeout(r, 200));
}
const ws = new WebSocket(wsUrl);
await new Promise((r) => ws.addEventListener("open", r));
let id = 1; const pend = new Map();
ws.addEventListener("message", (e) => { const d = JSON.parse(e.data); if (d.id && pend.has(d.id)) { pend.get(d.id)(d); pend.delete(d.id); } });
const send = (m, p = {}) => new Promise((r) => { const i = id++; pend.set(i, r); ws.send(JSON.stringify({ id: i, method: m, params: p })); });
const ev = async (e) => (await send("Runtime.evaluate", { expression: e, awaitPromise: true, returnByValue: true })).result?.result?.value;

await send("Page.enable"); await send("Runtime.enable");
await send("Emulation.setDeviceMetricsOverride", { width: 720, height: 1280, deviceScaleFactor: 1, mobile: true });

// Start on Scotland 1841
await send("Page.navigate", { url: "http://127.0.0.1:4190/household/?capture=1" });
await new Promise((r) => setTimeout(r, 900));
await ev("window.__HOUSEHOLD_CAPTURE__.ready()");
await ev("window.__HOUSEHOLD_CAPTURE__.setTimeOfDay(0.56)");
await ev("window.__HOUSEHOLD_CAPTURE__.setWallMode('auto')");
await ev("window.__HOUSEHOLD_CAPTURE__.setCameraImmediate({ target: [0.0, 1.55, 0.2], yaw: -0.22, pitch: 0.36, distance: 22.5 })");
await ev("window.__HOUSEHOLD_CAPTURE__.setCameraDesired({ target: [-0.35, 1.35, -0.15], yaw: 0.16, pitch: 0.27, distance: 10.2 })");

const TOTAL = 660; // 22.0s @ 30fps
const lerp = (a, b, t) => a + (b - a) * Math.max(0, Math.min(1, t));

for (let f = 0; f < TOTAL; f++) {
  // Beat 1 (Scotland interior close-up & Annabella speech)
  if (f === 120) {
    await ev("window.__HOUSEHOLD_CAPTURE__.selectCharacter('annabella-mcpherson')");
  }
  if (f === 210) {
    await ev("window.__HOUSEHOLD_CAPTURE__.hideSpeech()");
    await ev("window.__HOUSEHOLD_CAPTURE__.selectCharacter('dugald-mclean')");
    await ev("window.__HOUSEHOLD_CAPTURE__.hideSpeech()");
    await ev("window.__HOUSEHOLD_CAPTURE__.walkTo(3.2, 4.4)");
    await ev("window.__HOUSEHOLD_CAPTURE__.setCameraDesired({ target: [1.5, 1.4, 1.8], yaw: 0.35, pitch: 0.33, distance: 16.0 })");
  }
  // Beat 2 (Switch live to Ontario 1850s! Exterior -> Interior zoom!)
  if (f === 270) {
    await ev("window.__HOUSEHOLD_CAPTURE__.setHousehold('ontario')");
    await ev("window.__HOUSEHOLD_CAPTURE__.setTimeOfDay(0.56)");
    await ev("window.__HOUSEHOLD_CAPTURE__.setWallMode('auto')");
    await ev("window.__HOUSEHOLD_CAPTURE__.setCameraImmediate({ target: [0.0, 1.55, 0.2], yaw: -0.24, pitch: 0.36, distance: 23.0 })");
    await ev("window.__HOUSEHOLD_CAPTURE__.setCameraDesired({ target: [-0.35, 1.35, -0.15], yaw: 0.14, pitch: 0.27, distance: 10.2 })");
    for (let k = 0; k < 4; k++) await ev("window.__HOUSEHOLD_CAPTURE__.step(0.05)");
  }
  // Beat 3 (Ontario zoomed interior: Nancy natural skin + 6-pane sunlit window + clutter!)
  if (f === 390) {
    await ev("window.__HOUSEHOLD_CAPTURE__.selectCharacter('nancy-ann-mclean')");
  }
  // Beat 4 (John Kennedy walks out past rigged dog & cow + Timeline dusk scrub!)
  if (f === 480) {
    await ev("window.__HOUSEHOLD_CAPTURE__.hideSpeech()");
    await ev("window.__HOUSEHOLD_CAPTURE__.selectCharacter('john-kennedy')");
    await ev("window.__HOUSEHOLD_CAPTURE__.hideSpeech()");
    await ev("window.__HOUSEHOLD_CAPTURE__.walkTo(4.8, 1.4)");
    await ev("window.__HOUSEHOLD_CAPTURE__.setCameraDesired({ target: [1.8, 1.45, 1.4], yaw: 0.34, pitch: 0.33, distance: 17.5 })");
  }
  if (f >= 540 && f <= 645 && f % 3 === 0) {
    const yr = Math.round(lerp(1852, 1887, (f - 540) / 105));
    await ev(`window.__HOUSEHOLD_CAPTURE__.setTimelineYear(${yr})`);
  }

  await ev("window.__HOUSEHOLD_CAPTURE__.step(1/30)");
  const shot = await send("Page.captureScreenshot", { format: "jpeg", quality: 90 });
  fs.writeFileSync(path.join(framesDir, `frame_${String(f).padStart(4, "0")}.jpg`), Buffer.from(shot.result.data, "base64"));
  if (f % 110 === 0 || f === TOTAL - 1) console.log(`Captured Visual Bar frame ${f + 1}/${TOTAL}`);
}

ws.close(); chrome.kill("SIGKILL"); server.close();
console.log("VISUAL BAR GAMEPLAY CAPTURE COMPLETE!");
