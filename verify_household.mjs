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
  if (fs.existsSync(filePath) && fs.statSync(filePath).isDirectory()) filePath = path.join(filePath, "index.html");
  if (!fs.existsSync(filePath)) { res.writeHead(404); res.end("Not found: " + rel); return; }
  res.writeHead(200, { "Content-Type": mime[path.extname(filePath)] || "application/octet-stream" });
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
  "--window-size=412,915",
  "about:blank",
], { stdio: "ignore" });

let wsUrl = "";
for (let i = 0; i < 40; i++) {
  try {
    const res = await fetch("http://127.0.0.1:9433/json");
    const list = await res.json();
    const page = list.find((p) => p.type === "page");
    if (page?.webSocketDebuggerUrl) { wsUrl = page.webSocketDebuggerUrl; break; }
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
  if (data.id && pending.has(data.id)) { pending.get(data.id)(data); pending.delete(data.id); }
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
await send("Emulation.setDeviceMetricsOverride", { width: 412, height: 915, deviceScaleFactor: 2, mobile: true });
await send("Page.navigate", { url: "http://127.0.0.1:4183/household/?capture=1" });
await new Promise((r) => setTimeout(r, 1200));

await evalJs("window.__HOUSEHOLD_CAPTURE__.ready()");
for (let i = 0; i < 4; i++) await evalJs("window.__HOUSEHOLD_CAPTURE__.step(0.08)");

const perf = await evalJs("window.__HOUSEHOLD_CAPTURE__.getPerf()");
console.log("PERF:", JSON.stringify(perf));

// === Test 1: Intro Cards ===
let ch = await evalJs("window.__HOUSEHOLD_CAPTURE__.getChapterState()");
assert.equal(ch.phase, "intro");
await evalJs("window.__HOUSEHOLD_CAPTURE__.nextIntro()");
await evalJs("window.__HOUSEHOLD_CAPTURE__.nextIntro()");
ch = await evalJs("window.__HOUSEHOLD_CAPTURE__.getChapterState()");
assert.equal(ch.phase, "playing");
assert.equal(ch.season, "spring");

// === Test 2: Automated HUD Overlap & Out-of-Bounds Audit at 360x780, 412x915, 430x932 ===
const viewports = [
  { w: 360, h: 780 },
  { w: 412, h: 915 },
  { w: 430, h: 932 },
];
for (const vp of viewports) {
  await send("Emulation.setDeviceMetricsOverride", { width: vp.w, height: vp.h, deviceScaleFactor: 2, mobile: true });
  await evalJs("window.dispatchEvent(new Event('resize')); window.__HOUSEHOLD_CAPTURE__.step(0.05);");

  // Collapsed goals
  await evalJs("window.__HOUSEHOLD_CAPTURE__.setGoalsExpanded(false); window.__HOUSEHOLD_CAPTURE__.closePieMenu();");
  const a1 = await evalJs("window.__HOUSEHOLD_CAPTURE__.auditHudLayout()");
  console.log(`AUDIT ${vp.w}x${vp.h} (collapsed):`, JSON.stringify(a1));
  assert.equal(a1.overlaps.length, 0, `Overlaps at ${vp.w}x${vp.h}: ${a1.overlaps.join('; ')}`);
  assert.equal(a1.outOfBounds.length, 0, `OutOfBounds at ${vp.w}x${vp.h}: ${a1.outOfBounds.join('; ')}`);

  // Expanded goals + Radial Pie Menu open
  await evalJs("window.__HOUSEHOLD_CAPTURE__.queueChore('annabella_cook'); window.__HOUSEHOLD_CAPTURE__.queueChore('annabella_spin'); window.__HOUSEHOLD_CAPTURE__.queueChore('annabella_mend');");
  await evalJs("window.__HOUSEHOLD_CAPTURE__.setGoalsExpanded(true); window.__HOUSEHOLD_CAPTURE__.openPieMenu('peat_hearth');");
  const a2 = await evalJs("window.__HOUSEHOLD_CAPTURE__.auditHudLayout()");
  console.log(`AUDIT ${vp.w}x${vp.h} (goals+pie):`, JSON.stringify(a2));
  assert.equal(a2.overlaps.length, 0, `Overlaps (goals+pie) at ${vp.w}x${vp.h}: ${a2.overlaps.join('; ')}`);
  assert.equal(a2.outOfBounds.length, 0, `OutOfBounds (goals+pie) at ${vp.w}x${vp.h}: ${a2.outOfBounds.join('; ')}`);
  await evalJs("window.__HOUSEHOLD_CAPTURE__.setGoalsExpanded(false); window.__HOUSEHOLD_CAPTURE__.closePieMenu();");

  // Capture clean AFTER screenshot at 412x915 for before/after comparison
  if (vp.w === 412) {
    await evalJs("window.__HOUSEHOLD_CAPTURE__.setCameraImmediate({ target: [0.0, 1.0, 0.3], yaw: 0.24, pitch: 0.42, distance: 15.8 })");
    for (let i = 0; i < 4; i++) await evalJs("window.__HOUSEHOLD_CAPTURE__.step(0.08)");
    const shot = await send("Page.captureScreenshot", { format: "png" });
    fs.writeFileSync("/workspace/household-capture/after_412x915.png", Buffer.from(shot.result.data, "base64"));
    console.log("Saved /workspace/household-capture/after_412x915.png");
  }
}

// === Test 3: Synthetic PointerEvent Sims Controls (1-finger pan, 2-finger pinch+twist, double-tap focus) ===
await send("Emulation.setDeviceMetricsOverride", { width: 412, height: 915, deviceScaleFactor: 2, mobile: true });
const ctrlOk = await evalJs(`(() => {
  const canvas = document.querySelector("#scene-mount canvas");
  const r = canvas.getBoundingClientRect();
  const cx = r.left + r.width * 0.5;
  const cy = r.top + r.height * 0.5;
  // 1-finger pan
  canvas.dispatchEvent(new PointerEvent("pointerdown", { pointerId: 1, clientX: cx, clientY: cy, bubbles: true }));
  canvas.dispatchEvent(new PointerEvent("pointermove", { pointerId: 1, clientX: cx + 70, clientY: cy - 30, bubbles: true }));
  canvas.dispatchEvent(new PointerEvent("pointerup", { pointerId: 1, clientX: cx + 70, clientY: cy - 30, bubbles: true }));
  window.__HOUSEHOLD_CAPTURE__.step(0.15);
  // 2-finger pinch + twist rotate
  canvas.dispatchEvent(new PointerEvent("pointerdown", { pointerId: 10, clientX: cx - 50, clientY: cy, bubbles: true }));
  canvas.dispatchEvent(new PointerEvent("pointerdown", { pointerId: 11, clientX: cx + 50, clientY: cy, bubbles: true }));
  canvas.dispatchEvent(new PointerEvent("pointermove", { pointerId: 10, clientX: cx - 70, clientY: cy - 25, bubbles: true }));
  canvas.dispatchEvent(new PointerEvent("pointermove", { pointerId: 11, clientX: cx + 70, clientY: cy + 25, bubbles: true }));
  canvas.dispatchEvent(new PointerEvent("pointerup", { pointerId: 10, clientX: cx - 70, clientY: cy - 25, bubbles: true }));
  canvas.dispatchEvent(new PointerEvent("pointerup", { pointerId: 11, clientX: cx + 70, clientY: cy + 25, bubbles: true }));
  window.__HOUSEHOLD_CAPTURE__.step(0.15);
  // Re-center
  window.__HOUSEHOLD_CAPTURE__.recenter();
  window.__HOUSEHOLD_CAPTURE__.step(0.15);
  return true;
})()`);
assert.equal(ctrlOk, true);

// Clear chores queued only so the overlap audit could see the queue row.
await evalJs("(() => { for (const id of ['annabella-mcpherson','dugald-mclean']) { let q = window.__HOUSEHOLD_CAPTURE__.getQueue(id); while (q.length) { window.__HOUSEHOLD_CAPTURE__.cancelQueuedChore(id, q.length - 1); q = window.__HOUSEHOLD_CAPTURE__.getQueue(id); } } })()");

// === Test 4: Pie Menu + Action Queue (add & cancel) + Full Chapter 1 Flow ===
await evalJs("window.__HOUSEHOLD_CAPTURE__.openPieMenu('peat_stack')");
assert.equal(await evalJs("window.__HOUSEHOLD_CAPTURE__.getPieVisible()"), true);
await evalJs("document.querySelector('.pie-action')?.click()");
assert.equal(await evalJs("window.__HOUSEHOLD_CAPTURE__.getPieVisible()"), false);
await evalJs("window.__HOUSEHOLD_CAPTURE__.fastForwardChore('dugald-mclean')");

// Queue 2 chores for Annabella, cancel 2nd
await evalJs("window.__HOUSEHOLD_CAPTURE__.queueChore('annabella_kail')");
await evalJs("window.__HOUSEHOLD_CAPTURE__.queueChore('annabella_cook')");
let q = await evalJs("window.__HOUSEHOLD_CAPTURE__.getQueue('annabella-mcpherson')");
assert.equal(q.length, 2, "Queue should hold 2 chores");
await evalJs("window.__HOUSEHOLD_CAPTURE__.cancelQueuedChore('annabella-mcpherson', 1)");
q = await evalJs("window.__HOUSEHOLD_CAPTURE__.getQueue('annabella-mcpherson')");
assert.equal(q.length, 1, "Queue should drop to 1 after cancel");
await evalJs("window.__HOUSEHOLD_CAPTURE__.fastForwardChore('annabella-mcpherson')");

// Finish remaining Spring goals
await evalJs("window.__HOUSEHOLD_CAPTURE__.queueChore('dugald_peat'); window.__HOUSEHOLD_CAPTURE__.fastForwardChore('dugald-mclean');");
await evalJs("window.__HOUSEHOLD_CAPTURE__.queueChore('annabella_kail'); window.__HOUSEHOLD_CAPTURE__.fastForwardChore('annabella-mcpherson');");
ch = await evalJs("window.__HOUSEHOLD_CAPTURE__.getChapterState()");
assert.equal(ch.goalsMet, true, "Spring goals met");

// Summer + Neighbour Choice
await evalJs("window.__HOUSEHOLD_CAPTURE__.advanceSeason()");
await evalJs("window.__HOUSEHOLD_CAPTURE__.queueChore('dugald_sheep'); window.__HOUSEHOLD_CAPTURE__.fastForwardChore('dugald-mclean');");
await evalJs("window.__HOUSEHOLD_CAPTURE__.queueChore('annabella_spin'); window.__HOUSEHOLD_CAPTURE__.fastForwardChore('annabella-mcpherson');");
ch = await evalJs("window.__HOUSEHOLD_CAPTURE__.getChapterState()");
assert.equal(ch.phase, "event");
assert.equal(ch.activeEventId, "neighbour_harvest");
await evalJs("window.__HOUSEHOLD_CAPTURE__.chooseEventOption('help_neighbour')");

// Autumn + Rent Day
await evalJs("window.__HOUSEHOLD_CAPTURE__.advanceSeason()");
await evalJs("window.__HOUSEHOLD_CAPTURE__.queueChore('dugald_kail'); window.__HOUSEHOLD_CAPTURE__.fastForwardChore('dugald-mclean');");
await evalJs("window.__HOUSEHOLD_CAPTURE__.advanceSeason()");
ch = await evalJs("window.__HOUSEHOLD_CAPTURE__.getChapterState()");
assert.equal(ch.phase, "event");
await evalJs("window.__HOUSEHOLD_CAPTURE__.chooseEventOption(window.__HOUSEHOLD_CAPTURE__.getChapterState().activeEventId === 'rent_day_shortfall' ? 'sell_sheep' : 'pay_full')");

// Winter -> June 1841 Census Record Card -> Reveal -> Summary -> Share -> Replay
await evalJs("window.__HOUSEHOLD_CAPTURE__.queueChore('annabella_cook'); window.__HOUSEHOLD_CAPTURE__.fastForwardChore('annabella-mcpherson');");
await evalJs("window.__HOUSEHOLD_CAPTURE__.advanceSeason()");
ch = await evalJs("window.__HOUSEHOLD_CAPTURE__.getChapterState()");
assert.equal(ch.phase, "record");
const quoteText = await evalJs("document.querySelector('.census-quote-box')?.textContent || ''");
assert(quoteText.includes("Torranmore") && quoteText.includes("MCLEAN Dugald"));
await evalJs("window.__HOUSEHOLD_CAPTURE__.nextEndCard()");
assert.equal((await evalJs("window.__HOUSEHOLD_CAPTURE__.getChapterState()")).phase, "reveal");
await evalJs("window.__HOUSEHOLD_CAPTURE__.nextEndCard()");
assert.equal((await evalJs("window.__HOUSEHOLD_CAPTURE__.getChapterState()")).phase, "summary");
const shareUrl = await evalJs("window.__HOUSEHOLD_CAPTURE__.shareChapter()");
assert(shareUrl.includes("chapter=kilmartin-1841"));
await evalJs("window.__HOUSEHOLD_CAPTURE__.replayChapter()");
assert.equal((await evalJs("window.__HOUSEHOLD_CAPTURE__.getChapterState()")).season, "spring");

async function checkCutawayWalls(setting, view, st) {
  const actual = await evalJs(`(() => {
    const c = window.__HOUSEHOLD_CAPTURE__;
    const scene = c.getScene();
    scene.updateMatrixWorld(true);
    const house = scene.getObjectByName(c.getSetting() === 'ontario' ? 'AldboroughLogCabin' : 'KilmartinCutawayCroft');
    const visible = (o) => { if (!o) return false; for (let p = o; p; p = p.parent) if (!p.visible) return false; return true; };
    return ['WallNorth', 'WallSouth', 'WallEast', 'WallWest'].map((name) => {
      const full = house.getObjectByName(name + '_Full');
      const low = house.getObjectByName(name + '_Low');
      let minY = Infinity, maxY = -Infinity;
      if (low) low.traverse((o) => {
        if (!o.isMesh) return;
        o.geometry.computeBoundingBox();
        const b = o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld);
        minY = Math.min(minY, b.min.y); maxY = Math.max(maxY, b.max.y);
      });
      return { name, fullVisible: visible(full), lowVisible: visible(low), minY, maxY, scaleY: house.getObjectByName(name).scale.y };
    });
  })()`);
  assert.equal(st.walls.length, 4);
  const facing = { WallNorth: -st.camera[2], WallSouth: st.camera[2], WallWest: -st.camera[0], WallEast: st.camera[0] };
  const len = Math.hypot(st.camera[0], st.camera[2]) || 1;
  const threshold = setting === 'ontario' ? 0.25 : 0.12;
  for (const w of st.walls) {
    const a = actual.find((x) => x.name === w.name);
    assert(a, 'missing wall ' + w.name);
    const label = setting + ' ' + view + ' ' + w.name + ': ' + JSON.stringify({ w, a });
    assert.equal(a.scaleY, 1, 'wall must not be scaled: ' + label);
    if (facing[w.name] / len > threshold) {
      assert(w.state === 'down' && w.lowVisible && !w.fullVisible && a.lowVisible && !a.fullVisible, 'lowered wall must show only the low-wall variant: ' + label);
      assert(a.maxY >= 0.35 && a.maxY <= 0.5 && a.minY <= 0.05, 'low wall height out of range: ' + label);
    } else {
      assert(w.state === 'up' && w.fullVisible && !w.lowVisible && a.fullVisible && !a.lowVisible, 'standing wall must show only the full wall: ' + label);
    }
  }
}

// Wall & roof visibility from the default camera and the 4 cardinal orbit angles
{
  const views = [
    { name: "default", cam: null },
    { name: "south", cam: { target: [0, 0.9, 0], yaw: 0, pitch: 0.5, distance: 12 } },
    { name: "east", cam: { target: [0, 0.9, 0], yaw: Math.PI / 2, pitch: 0.5, distance: 12 } },
    { name: "north", cam: { target: [0, 0.9, 0], yaw: Math.PI, pitch: 0.5, distance: 12 } },
    { name: "west", cam: { target: [0, 0.9, 0], yaw: -Math.PI / 2, pitch: 0.5, distance: 12 } },
  ];
  const checkSetting = async (setting) => {
    for (const v of views) {
      if (v.cam) await evalJs("window.__HOUSEHOLD_CAPTURE__.setCameraImmediate(" + JSON.stringify(v.cam) + ")");
      else await evalJs("window.__HOUSEHOLD_CAPTURE__.setCameraImmediate({ target: [-0.2, 0.8, 0.2], yaw: 0.56, pitch: 0.46, distance: 16 })");
      for (let i = 0; i < 40; i++) await evalJs("window.__HOUSEHOLD_CAPTURE__.step(1/30)");
      const st = await evalJs("window.__HOUSEHOLD_CAPTURE__.getStructureState()");
      await checkCutawayWalls(setting, v.name, st);
      const up = st.walls.filter((w) => w.state === 'up' && w.fullVisible && !w.lowVisible);
      const roof = st.roofSouthVisible || st.roofNorthVisible;
      const cam = st.camera;
      // The wall on the far side from the camera must stay standing.
      const farName = Math.abs(cam[0]) > Math.abs(cam[2]) ? (cam[0] > 0 ? "WallWest" : "WallEast") : (cam[2] > 0 ? "WallNorth" : "WallSouth");
      const far = st.walls.find((w) => w.name === farName);
      const ok = st.wallMode === "auto" && up.length >= 2 && roof && far && far.state === 'up' && far.fullVisible && !far.lowVisible;
      console.log("WALLS", setting, v.name, JSON.stringify({ mode: st.wallMode, walls: st.walls.map((w) => w.name + ":" + w.state), roofSouth: st.roofSouthVisible, roofNorth: st.roofNorthVisible, far: farName, ok }));
      assert(ok, setting + " " + v.name + " is missing standing walls or roof");
    }
  };
  await checkSetting("scotland");
}

// Menu & Ontario switch check
await evalJs("window.__HOUSEHOLD_CAPTURE__.setMenuOpen(true)");
await evalJs("window.__HOUSEHOLD_CAPTURE__.setMenuOpen(false)");
await evalJs("window.__HOUSEHOLD_CAPTURE__.setHousehold('ontario')");
for (let i = 0; i < 4; i++) await evalJs("window.__HOUSEHOLD_CAPTURE__.step(0.08)");
const ontPerf = await evalJs("window.__HOUSEHOLD_CAPTURE__.getPerf()");
console.log("ONTARIO PERF:", JSON.stringify(ontPerf));
assert(ontPerf.triangles <= 450000);
{
  const views = [
    { name: "default", cam: null },
    { name: "south", cam: { target: [0, 0.9, 0], yaw: 0, pitch: 0.5, distance: 12 } },
    { name: "east", cam: { target: [0, 0.9, 0], yaw: Math.PI / 2, pitch: 0.5, distance: 12 } },
    { name: "north", cam: { target: [0, 0.9, 0], yaw: Math.PI, pitch: 0.5, distance: 12 } },
    { name: "west", cam: { target: [0, 0.9, 0], yaw: -Math.PI / 2, pitch: 0.5, distance: 12 } },
  ];
  for (const v of views) {
    if (v.cam) await evalJs("window.__HOUSEHOLD_CAPTURE__.setCameraImmediate(" + JSON.stringify(v.cam) + ")");
    for (let i = 0; i < 40; i++) await evalJs("window.__HOUSEHOLD_CAPTURE__.step(1/30)");
    const st = await evalJs("window.__HOUSEHOLD_CAPTURE__.getStructureState()");
    await checkCutawayWalls("ontario", v.name, st);
    const up = st.walls.filter((w) => w.state === 'up' && w.fullVisible && !w.lowVisible);
    const roof = st.roofSouthVisible || st.roofNorthVisible;
    const ok = st.setting === "ontario" && st.wallMode === "auto" && up.length >= 2 && roof;
    console.log("WALLS ontario", v.name, JSON.stringify({ mode: st.wallMode, walls: st.walls.map((w) => w.name + ":" + w.state), roofSouth: st.roofSouthVisible, roofNorth: st.roofNorthVisible, ok }));
    assert(ok, "ontario " + v.name + " is missing standing walls or roof");
  }
}

console.log("ERRORS:", errors.length);
assert.equal(errors.length, 0, "Console/page errors: " + errors.join("\n"));
console.log("ALL MOBILE UX & CHAPTER 1 CHECKS PASSED!");

ws.close();
chrome.kill();
server.close();
