import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import { spawn } from "node:child_process";

const distDir = "/workspace/garretson-roots/dist";
const outDir = "/workspace/household-capture/after_bar";
fs.mkdirSync(outDir, { recursive: true });
const mime = { ".html":"text/html",".js":"application/javascript",".css":"text/css",".json":"application/json",".jpg":"image/jpeg",".png":"image/png",".glb":"model/gltf-binary",".gltf":"model/gltf+json",".bin":"application/octet-stream",".hdr":"application/octet-stream" };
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
await new Promise((r) => server.listen(4189, "127.0.0.1", r));

const chrome = spawn("/usr/bin/google-chrome", [
  "--headless=new","--no-sandbox","--disable-dev-shm-usage",
  "--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader",
  "--ignore-gpu-blocklist","--remote-debugging-port=9439","--window-size=720,1280","about:blank"
], { stdio: "ignore" });

let wsUrl = "";
for (let i = 0; i < 40; i++) {
  try {
    const l = await (await fetch("http://127.0.0.1:9439/json")).json();
    const p = l.find((x) => x.type === "page");
    if (p?.webSocketDebuggerUrl) { wsUrl = p.webSocketDebuggerUrl; break; }
  } catch {}
  await new Promise((r) => setTimeout(r, 200));
}
const ws = new WebSocket(wsUrl);
await new Promise((r) => ws.addEventListener("open", r));
let id = 1; const pend = new Map(); const errors = [];
ws.addEventListener("message", (e) => {
  const d = JSON.parse(e.data);
  if (d.id && pend.has(d.id)) { pend.get(d.id)(d); pend.delete(d.id); }
  if (d.method === "Runtime.exceptionThrown") errors.push(JSON.stringify(d.params.exceptionDetails));
  if (d.method === "Log.entryAdded" && d.params.entry.level === "error") errors.push(d.params.entry.text);
});
const send = (m, p = {}) => new Promise((r) => { const i = id++; pend.set(i, r); ws.send(JSON.stringify({ id: i, method: m, params: p })); });
const ev = async (e) => (await send("Runtime.evaluate", { expression: e, awaitPromise: true, returnByValue: true })).result?.result?.value;
const shot = async (name) => {
  const r = await send("Page.captureScreenshot", { format: "png" });
  fs.writeFileSync(path.join(outDir, name), Buffer.from(r.result.data, "base64"));
};

await send("Page.enable"); await send("Runtime.enable"); await send("Log.enable");
await send("Emulation.setDeviceMetricsOverride", { width: 720, height: 1280, deviceScaleFactor: 1, mobile: true });

for (const setting of ["scotland", "ontario"]) {
  const q = setting === "ontario" ? "?household=ontario&capture=1" : "?capture=1";
  await send("Page.navigate", { url: "http://127.0.0.1:4189/household/" + q });
  await new Promise((r) => setTimeout(r, 900));
  await ev("window.__HOUSEHOLD_CAPTURE__.ready()");
  await ev("window.__HOUSEHOLD_CAPTURE__.setTimeOfDay(0.56)");
  await ev("window.__HOUSEHOLD_CAPTURE__.setWallMode('auto')");

  // 1. Exterior default
  await ev("window.__HOUSEHOLD_CAPTURE__.setCameraImmediate({ target: [0.0, 1.55, 0.2], yaw: 0.26, pitch: 0.34, distance: 21.5 })");
  for (let i = 0; i < 4; i++) await ev("window.__HOUSEHOLD_CAPTURE__.step(0.1)");
  const perf = await ev("window.__HOUSEHOLD_CAPTURE__.getPerf()");
  console.log(setting.toUpperCase() + " AFTER PERF:", JSON.stringify(perf));
  await shot(setting + "_ext.png");

  // 2. Zoomed interior close-up
  await ev("window.__HOUSEHOLD_CAPTURE__.setCameraImmediate({ target: [-0.35, 1.35, -0.15], yaw: 0.14, pitch: 0.27, distance: 10.6 })");
  for (let i = 0; i < 4; i++) await ev("window.__HOUSEHOLD_CAPTURE__.step(0.1)");
  await shot(setting + "_int.png");

  // 3. Character close-up
  await ev("window.__HOUSEHOLD_CAPTURE__.setCameraImmediate({ target: [-1.45, 1.25, 0.55], yaw: 0.35, pitch: 0.18, distance: 4.8 })");
  for (let i = 0; i < 4; i++) await ev("window.__HOUSEHOLD_CAPTURE__.step(0.1)");
  await shot(setting + "_char.png");
}

console.log("CONSOLE ERRORS:", errors.length ? errors : "NONE");
ws.close(); chrome.kill("SIGKILL"); server.close();
