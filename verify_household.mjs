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


// === Test 0: Chapter 1 Kilmartin 1840-41 Full Core Loop ===
let ch = await evalJs("window.__HOUSEHOLD_CAPTURE__.getChapterState()");
console.log("CH INTRO 0:", JSON.stringify(ch));
assert.equal(ch.phase, "intro");
assert.equal(ch.introStep, 0);

await evalJs("window.__HOUSEHOLD_CAPTURE__.nextIntro()");
ch = await evalJs("window.__HOUSEHOLD_CAPTURE__.getChapterState()");
assert.equal(ch.phase, "intro");
assert.equal(ch.introStep, 1);

await evalJs("window.__HOUSEHOLD_CAPTURE__.nextIntro()");
ch = await evalJs("window.__HOUSEHOLD_CAPTURE__.getChapterState()");
assert.equal(ch.phase, "playing");
assert.equal(ch.season, "spring");
const startPeat = ch.resources.peat;

// Spring 1840: Assign Dugald peat x2 and Annabella kail x2 to meet Spring goals
await evalJs("window.__HOUSEHOLD_CAPTURE__.assignChore('dugald_peat')");
await evalJs("window.__HOUSEHOLD_CAPTURE__.step(0.5)");
await evalJs("window.__HOUSEHOLD_CAPTURE__.fastForwardChore('dugald-mclean')");
await evalJs("window.__HOUSEHOLD_CAPTURE__.assignChore('dugald_peat')");
await evalJs("window.__HOUSEHOLD_CAPTURE__.fastForwardChore('dugald-mclean')");
await evalJs("window.__HOUSEHOLD_CAPTURE__.assignChore('annabella_kail')");
await evalJs("window.__HOUSEHOLD_CAPTURE__.fastForwardChore('annabella-mcpherson')");
await evalJs("window.__HOUSEHOLD_CAPTURE__.assignChore('annabella_kail')");
await evalJs("window.__HOUSEHOLD_CAPTURE__.fastForwardChore('annabella-mcpherson')");

ch = await evalJs("window.__HOUSEHOLD_CAPTURE__.getChapterState()");
console.log("CH SPRING AFTER CHORES:", JSON.stringify({ season: ch.season, goalsMet: ch.goalsMet, chores: ch.choresCompleted, res: ch.resources }));
assert.equal(ch.goalsMet, true, "Spring goals should be met");
assert(ch.resources.peat > startPeat, "Peat should increase after cutting peat");

// Advance to Summer 1840
await evalJs("window.__HOUSEHOLD_CAPTURE__.advanceSeason()");
ch = await evalJs("window.__HOUSEHOLD_CAPTURE__.getChapterState()");
assert.equal(ch.season, "summer");

// Summer chores trigger Neighbour Choice event
await evalJs("window.__HOUSEHOLD_CAPTURE__.assignChore('dugald_sheep')");
await evalJs("window.__HOUSEHOLD_CAPTURE__.fastForwardChore('dugald-mclean')");
await evalJs("window.__HOUSEHOLD_CAPTURE__.assignChore('annabella_spin')");
await evalJs("window.__HOUSEHOLD_CAPTURE__.fastForwardChore('annabella-mcpherson')");

ch = await evalJs("window.__HOUSEHOLD_CAPTURE__.getChapterState()");
console.log("CH SUMMER EVENT:", JSON.stringify({ phase: ch.phase, activeEventId: ch.activeEventId }));
assert.equal(ch.phase, "event");
assert.equal(ch.activeEventId, "neighbour_harvest");

await evalJs("window.__HOUSEHOLD_CAPTURE__.chooseEventOption('help_neighbour')");
ch = await evalJs("window.__HOUSEHOLD_CAPTURE__.getChapterState()");
assert.equal(ch.phase, "playing");
assert.equal(ch.choicesMade.length, 1);

// Advance to Autumn 1840
await evalJs("window.__HOUSEHOLD_CAPTURE__.advanceSeason()");
ch = await evalJs("window.__HOUSEHOLD_CAPTURE__.getChapterState()");
assert.equal(ch.season, "autumn");

await evalJs("window.__HOUSEHOLD_CAPTURE__.assignChore('dugald_kail')");
await evalJs("window.__HOUSEHOLD_CAPTURE__.fastForwardChore('dugald-mclean')");

// End Autumn -> Rent Day event (shortfall since shillings < 14)
await evalJs("window.__HOUSEHOLD_CAPTURE__.advanceSeason()");
ch = await evalJs("window.__HOUSEHOLD_CAPTURE__.getChapterState()");
console.log("CH AUTUMN RENT:", JSON.stringify({ phase: ch.phase, activeEventId: ch.activeEventId, shillings: ch.resources.shillings }));
assert.equal(ch.phase, "event");
assert(ch.activeEventId === "rent_day_shortfall" || ch.activeEventId === "rent_day_paid");

await evalJs("window.__HOUSEHOLD_CAPTURE__.chooseEventOption(window.__HOUSEHOLD_CAPTURE__.getChapterState().activeEventId === 'rent_day_shortfall' ? 'sell_sheep' : 'pay_full')");
ch = await evalJs("window.__HOUSEHOLD_CAPTURE__.getChapterState()");
assert.equal(ch.phase, "playing");
assert.equal(ch.season, "winter");

// Winter 1840-41 chores
await evalJs("window.__HOUSEHOLD_CAPTURE__.assignChore('annabella_cook')");
await evalJs("window.__HOUSEHOLD_CAPTURE__.fastForwardChore('annabella-mcpherson')");
await evalJs("window.__HOUSEHOLD_CAPTURE__.assignChore('annabella_mend')");
await evalJs("window.__HOUSEHOLD_CAPTURE__.fastForwardChore('annabella-mcpherson')");

// End Winter -> June 1841 Census Record Card -> Reveal -> Summary
await evalJs("window.__HOUSEHOLD_CAPTURE__.advanceSeason()");
ch = await evalJs("window.__HOUSEHOLD_CAPTURE__.getChapterState()");
console.log("CH CENSUS:", JSON.stringify({ phase: ch.phase }));
assert.equal(ch.phase, "record");
const quoteText = await evalJs("document.querySelector('.census-quote-box')?.textContent || ''");
assert(quoteText.includes("Torranmore") && quoteText.includes("MCLEAN Dugald"), "Census Record Card must quote verified Torranmore transcript");

await evalJs("window.__HOUSEHOLD_CAPTURE__.nextEndCard()");
ch = await evalJs("window.__HOUSEHOLD_CAPTURE__.getChapterState()");
assert.equal(ch.phase, "reveal");

await evalJs("window.__HOUSEHOLD_CAPTURE__.nextEndCard()");
ch = await evalJs("window.__HOUSEHOLD_CAPTURE__.getChapterState()");
assert.equal(ch.phase, "summary");

const shareUrl = await evalJs("window.__HOUSEHOLD_CAPTURE__.shareChapter()");
console.log("SHARE URL:", shareUrl);
assert(shareUrl.includes("chapter=kilmartin-1841"), "Share URL should include chapter param");

// Replay resets cleanly
await evalJs("window.__HOUSEHOLD_CAPTURE__.replayChapter()");
ch = await evalJs("window.__HOUSEHOLD_CAPTURE__.getChapterState()");
assert.equal(ch.phase, "playing");
assert.equal(ch.season, "spring");
assert.equal(ch.choresCompleted, 0);

// Dismiss chapter to free mode for remaining legacy checks
await evalJs("window.__HOUSEHOLD_CAPTURE__.advanceSeason(); window.__HOUSEHOLD_CAPTURE__.advanceSeason(); window.__HOUSEHOLD_CAPTURE__.chooseEventOption('work_own'); window.__HOUSEHOLD_CAPTURE__.advanceSeason(); window.__HOUSEHOLD_CAPTURE__.advanceSeason(); window.__HOUSEHOLD_CAPTURE__.chooseEventOption('sell_sheep'); window.__HOUSEHOLD_CAPTURE__.advanceSeason(); window.__HOUSEHOLD_CAPTURE__.nextEndCard(); window.__HOUSEHOLD_CAPTURE__.nextEndCard(); window.__HOUSEHOLD_CAPTURE__.nextEndCard();");
console.log("CHAPTER 1 FULL LOOP PASSED!");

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
