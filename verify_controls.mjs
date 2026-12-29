// Twin-stick controls verification, run in Node (no browser).
// Bundles the real src/world/TwinStickControls.ts with esbuild, gives it a minimal fake DOM
// (window/document event targets with capture + bubble propagation, canvas inside #scotland-wrap),
// and connects it to a player/camera rig that uses the same movement + look math as
// PhotorealScotlandWorld.ts (camera-relative forward/right, touch look sensitivity 0.0056 / 0.0044,
// character facing lerps toward movement direction). Synthetic touch PointerEvents with distinct
// pointerIds are dispatched on the canvas. Usage: node verify_controls.mjs
import fs from "node:fs";
import path from "node:path";
import esbuild from "esbuild";

const OUT = path.resolve("verify-controls");
fs.mkdirSync(OUT, { recursive: true });

// ---------- minimal fake DOM ----------
class FakeEventTarget {
  constructor() { this._l = []; }
  addEventListener(type, fn, opts) { const capture = opts === true || (opts && opts.capture); this._l.push({ type, fn, capture: !!capture }); }
  removeEventListener(type, fn) { this._l = this._l.filter((l) => !(l.type === type && l.fn === fn)); }
  _call(ev, phase) { for (const l of this._l) if (l.type === ev.type && (phase === "bubble" ? !l.capture || true : l.capture)) { l.fn(ev); } }
}
class FakeElement extends FakeEventTarget {
  constructor(tag, id = "", classes = []) {
    super();
    this.tagName = tag.toUpperCase(); this.id = id; this.classes = new Set(classes); this.parent = null; this.children = [];
    this.style = {};
    const self = this;
    this.classList = { add: (...c) => c.forEach((x) => self.classes.add(x)), remove: (...c) => c.forEach((x) => self.classes.delete(x)), contains: (c) => self.classes.has(c),
      toggle: (c, force) => { const on = force === undefined ? !self.classes.has(c) : force; on ? self.classes.add(c) : self.classes.delete(c); return on; } };
  }
  append(c) { c.parent = this; this.children.push(c); return c; }
  matches(sel) {
    return sel.split(",").map((s) => s.trim()).some((s) => {
      if (s.startsWith("#")) return this.id === s.slice(1);
      if (s.startsWith(".")) return this.classes.has(s.slice(1));
      if (s.startsWith("[")) return false;
      return this.tagName === s.toUpperCase();
    });
  }
  closest(sel) { let n = this; while (n) { if (n.matches(sel)) return n; n = n.parent; } return null; }
  setPointerCapture() {}
  getBoundingClientRect() { return { left: 0, top: 0, width: globalThis.innerWidth, height: globalThis.innerHeight }; }
}
class FakeCanvas extends FakeElement {}

const win = new FakeEventTarget();
const doc = new FakeEventTarget();
const body = new FakeElement("body");
const wrap = body.append(new FakeElement("div", "scotland-wrap"));
const canvas = wrap.append(new FakeCanvas("canvas"));
const button = body.append(new FakeElement("button", "btn-camera-mode"));
const zone = new FakeElement("div", "joystick-zone", ["joystick-zone"]);
const knob = new FakeElement("div", "joystick-knob");

globalThis.Element = FakeElement;
globalThis.HTMLCanvasElement = FakeCanvas;
globalThis.HTMLElement = FakeElement;
globalThis.window = Object.assign(win, { innerWidth: 390, innerHeight: 844 });
globalThis.innerWidth = 390; globalThis.innerHeight = 844;
globalThis.document = Object.assign(doc, { body, pointerLockElement: null });

class FakePointerEvent extends Event {
  constructor(type, init = {}) {
    super(type, { bubbles: true, cancelable: true });
    Object.assign(this, { pointerId: 0, pointerType: "touch", clientX: 0, clientY: 0, button: 0, buttons: 1, movementX: 0, movementY: 0 }, init);
  }
}
globalThis.PointerEvent = FakePointerEvent;

function dispatch(target, ev) {
  Object.defineProperty(ev, "target", { value: target, configurable: true });
  const chain = [];
  let n = target; while (n) { chain.push(n); n = n.parent; }
  chain.push(doc, win);
  // capture: window -> ... -> target
  for (let i = chain.length - 1; i >= 0; i--) { chain[i]._call(ev, "capture"); if (ev._stop) break; }
  for (let i = 0; i < chain.length; i++) { chain[i]._call(ev, "bubble"); if (ev._stop) break; }
}
const touch = (type, id, x, y, target = canvas) => dispatch(target, new FakePointerEvent(type, { pointerId: id, pointerType: "touch", clientX: x, clientY: y }));

// ---------- load the real controls module ----------
const bundle = await esbuild.build({ entryPoints: ["src/world/TwinStickControls.ts"], bundle: true, format: "esm", write: false, logLevel: "silent" });
const mod = await import("data:text/javascript;base64," + Buffer.from(bundle.outputFiles[0].text).toString("base64"));

// ---------- player/camera rig (same math as PhotorealScotlandWorld) ----------
function makeRig(kind) {
  const rig = {
    x: 0, z: 0, yaw: 0.6, targetYaw: 0.6, pitch: 0.05, targetPitch: 0.05, joyX: 0, joyY: 0, facing: 0.6 + Math.PI,
    mode: "first", taps: [], interacts: 0,
    setJoystick(x, y) { this.joyX = x; this.joyY = y; },
    applyLookDelta(dx, dy, source) {
      if (kind === "scotland") {
        this.targetYaw -= dx * (source === "touch" ? 0.0056 : 0.0046);
        this.targetPitch = Math.max(-0.55, Math.min(0.7, this.targetPitch + dy * (source === "touch" ? 0.0044 : 0.0038)));
      } else {
        this.targetYaw -= dx * (source === "touch" ? 0.0058 : 0.0048);
        this.targetPitch = Math.max(-0.55, Math.min(0.32, this.targetPitch - dy * (source === "touch" ? 0.0044 : 0.0038)));
      }
    },
    handleTap(x, y) { this.taps.push([x, y]); },
    tick(dt) {
      const k = 1 - Math.exp(-dt * 18);
      this.yaw += (this.targetYaw - this.yaw) * k;
      this.pitch += (this.targetPitch - this.pitch) * k;
      const mag = Math.hypot(this.joyX, this.joyY);
      if (mag > 0.02) {
        const c = Math.min(1, mag), nx = this.joyX / mag, ny = this.joyY / mag;
        let speed = 1.6 + (4.0 - 1.6) * c; if (c >= 0.97) speed = 6.0;
        const fwd = [-Math.sin(this.yaw), -Math.cos(this.yaw)], right = [Math.cos(this.yaw), -Math.sin(this.yaw)];
        const mx = (fwd[0] * -ny + right[0] * nx) * speed, mz = (fwd[1] * -ny + right[1] * nx) * speed;
        this.x += mx * dt; this.z += mz * dt;
        const moveYaw = Math.atan2(mx, mz);
        let d = moveYaw - this.facing; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI;
        this.facing += d * Math.min(1, dt * 10);
      }
    },
    snap() { return { x: this.x, z: this.z, yaw: this.yaw, pitch: this.pitch, facing: this.facing }; },
  };
  return rig;
}

let activeRig = null;
new mod.TwinStickControls({ joystickZone: zone, joystickKnob: knob, getTarget: () => activeRig });

const DT = 1 / 60;
function tickFor(rig, seconds) { const n = Math.round(seconds / DT); for (let i = 0; i < n; i++) rig.tick(DT); }
const r4 = (n) => Math.round(n * 10000) / 10000;
const norm = (a) => Math.atan2(Math.sin(a), Math.cos(a));
function drag(id, x0, y0, x1, y1, rig, steps = 8) {
  touch("pointerdown", id, x0, y0);
  for (let i = 1; i <= steps; i++) { touch("pointermove", id, x0 + ((x1 - x0) * i) / steps, y0 + ((y1 - y0) * i) / steps); tickFor(rig, 0.03); }
}

function suite(kind) {
  const R = {};
  const rig = makeRig(kind); activeRig = rig;
  tickFor(rig, 0.5);

  // (a) left thumb pushes up -> forward relative to camera, yaw unchanged
  let s0 = rig.snap();
  drag(1, 100, 650, 100, 590, rig);
  tickFor(rig, 0.9);
  let s1 = rig.snap();
  touch("pointerup", 1, 100, 590); tickFor(rig, 0.3);
  {
    const dx = s1.x - s0.x, dz = s1.z - s0.z, dist = Math.hypot(dx, dz);
    const fwd = [-Math.sin(s0.yaw), -Math.cos(s0.yaw)];
    const along = (dx * fwd[0] + dz * fwd[1]) / dist;
    R.a_left_push_forward = { moved_m: r4(dist), alignment_with_camera_forward: r4(along), yaw_before: r4(s0.yaw), yaw_after: r4(s1.yaw), yaw_change: r4(s1.yaw - s0.yaw), pitch_change: r4(s1.pitch - s0.pitch), joystick_after_release: [rig.joyX, rig.joyY], pass: dist > 0.5 && along > 0.999 && Math.abs(s1.yaw - s0.yaw) < 1e-4 && rig.joyX === 0 && rig.joyY === 0 };
  }
  // (a2) left thumb pushes right -> strafe right, yaw unchanged
  s0 = rig.snap();
  drag(1, 100, 650, 160, 650, rig);
  tickFor(rig, 0.9);
  s1 = rig.snap();
  touch("pointerup", 1, 160, 650); tickFor(rig, 0.3);
  {
    const dx = s1.x - s0.x, dz = s1.z - s0.z, dist = Math.hypot(dx, dz);
    const right = [Math.cos(s0.yaw), -Math.sin(s0.yaw)];
    const along = (dx * right[0] + dz * right[1]) / dist;
    R.a2_left_push_strafe_right = { moved_m: r4(dist), alignment_with_camera_right: r4(along), yaw_change: r4(s1.yaw - s0.yaw), pass: dist > 0.5 && along > 0.999 && Math.abs(s1.yaw - s0.yaw) < 1e-4 };
  }
  // left-half touch must never rotate the camera, even a long sideways drag
  s0 = rig.snap();
  drag(1, 60, 500, 180, 520, rig); touch("pointerup", 1, 180, 520); tickFor(rig, 0.5);
  s1 = rig.snap();
  R.a3_left_half_never_looks = { yaw_change: r4(s1.yaw - s0.yaw), pitch_change: r4(s1.pitch - s0.pitch), pass: Math.abs(s1.yaw - s0.yaw) < 1e-4 && Math.abs(s1.pitch - s0.pitch) < 1e-4 };

  // (b) right drag -> yaw/pitch change, position unchanged
  s0 = rig.snap();
  drag(2, 290, 420, 370, 380, rig, 10); tickFor(rig, 0.6);
  s1 = rig.snap();
  touch("pointerup", 2, 370, 380); tickFor(rig, 0.3);
  R.b_right_drag_look = { yaw_before: r4(s0.yaw), yaw_after: r4(s1.yaw), yaw_change: r4(s1.yaw - s0.yaw), pitch_before: r4(s0.pitch), pitch_after: r4(s1.pitch), pitch_change: r4(s1.pitch - s0.pitch), moved_m: r4(Math.hypot(s1.x - s0.x, s1.z - s0.z)), taps_fired: rig.taps.length, pass: Math.abs(s1.yaw - s0.yaw) > 0.1 && Math.abs(s1.pitch - s0.pitch) > 0.03 && Math.hypot(s1.x - s0.x, s1.z - s0.z) < 1e-9 && rig.taps.length === 0 };

  // (c) both thumbs at once, interleaved events with distinct pointerIds
  s0 = rig.snap();
  touch("pointerdown", 1, 100, 650);
  touch("pointerdown", 2, 290, 420);
  for (let i = 1; i <= 10; i++) { touch("pointermove", 1, 100, 650 - 6 * i); touch("pointermove", 2, 290 + 7 * i, 420); tickFor(rig, 0.04); }
  tickFor(rig, 0.5);
  s1 = rig.snap();
  const joyDuring = [r4(rig.joyX), r4(rig.joyY)];
  touch("pointerup", 2, 360, 420); tickFor(rig, 0.5);
  let s2 = rig.snap();
  const joyAfterRightLift = [r4(rig.joyX), r4(rig.joyY)];
  touch("pointerup", 1, 100, 590); tickFor(rig, 0.3);
  {
    const dx = s1.x - s0.x, dz = s1.z - s0.z, dist = Math.hypot(dx, dz);
    R.c_both_thumbs_simultaneously = { moved_m: r4(dist), yaw_change_while_both_held: r4(s1.yaw - s0.yaw), joystick_while_both_held: joyDuring, joystick_after_right_thumb_lifted: joyAfterRightLift, moved_after_right_lift_m: r4(Math.hypot(s2.x - s1.x, s2.z - s1.z)), joystick_after_left_lift: [rig.joyX, rig.joyY], taps_fired: rig.taps.length, pass: dist > 0.5 && Math.abs(s1.yaw - s0.yaw) > 0.1 && Math.hypot(s2.x - s1.x, s2.z - s1.z) > 0.3 && rig.joyX === 0 && rig.joyY === 0 };
  }
  // (c2) reverse release order: lifting the left thumb stops movement but right thumb can keep looking
  s0 = rig.snap();
  touch("pointerdown", 5, 110, 640); touch("pointermove", 5, 110, 585);
  touch("pointerdown", 6, 300, 400);
  tickFor(rig, 0.5);
  touch("pointerup", 5, 110, 585); tickFor(rig, 0.2);
  s1 = rig.snap();
  touch("pointermove", 6, 340, 400); tickFor(rig, 0.5);
  s2 = rig.snap();
  touch("pointerup", 6, 340, 400);
  R.c2_left_lift_first = { moved_after_left_lift_m: r4(Math.hypot(s2.x - s1.x, s2.z - s1.z)), yaw_change_after_left_lift: r4(s2.yaw - s1.yaw), pass: Math.hypot(s2.x - s1.x, s2.z - s1.z) < 1e-9 && Math.abs(s2.yaw - s1.yaw) > 0.1 };

  // (d) short right tap (small movement, quick) -> interact/tap handler fires
  const tapsBefore = rig.taps.length;
  s0 = rig.snap();
  touch("pointerdown", 3, 300, 560); tickFor(rig, 0.08); touch("pointermove", 3, 303, 562); touch("pointerup", 3, 303, 562);
  s1 = rig.snap();
  R.d_short_right_tap = { taps_before: tapsBefore, taps_after: rig.taps.length, tap_at: rig.taps.at(-1) ?? null, yaw_change: r4(s1.yaw - s0.yaw), moved_m: r4(Math.hypot(s1.x - s0.x, s1.z - s0.z)), pass: rig.taps.length === tapsBefore + 1 && Math.abs(s1.yaw - s0.yaw) < 1e-4 };
  // (d2) short left tap must NOT interact
  const tb = rig.taps.length;
  touch("pointerdown", 4, 90, 600); touch("pointerup", 4, 90, 600);
  R.d2_short_left_tap_no_interact = { taps_added: rig.taps.length - tb, pass: rig.taps.length === tb };
  // (d3) touch on a UI button is ignored by the controls
  const tb2 = rig.taps.length; s0 = rig.snap();
  touch("pointerdown", 7, 340, 700, button); touch("pointermove", 7, 300, 700, button); touch("pointerup", 7, 300, 700, button); tickFor(rig, 0.3);
  s1 = rig.snap();
  R.d3_ui_button_touch_ignored = { yaw_change: r4(s1.yaw - s0.yaw), taps_added: rig.taps.length - tb2, pass: Math.abs(s1.yaw - s0.yaw) < 1e-4 && rig.taps.length === tb2 };

  // third person: character faces movement direction while camera yaw stays put
  rig.mode = "third";
  s0 = rig.snap();
  drag(1, 100, 650, 160, 650, rig); tickFor(rig, 1.2);
  s1 = rig.snap();
  touch("pointerup", 1, 160, 650);
  {
    const moveDir = Math.atan2(s1.x - s0.x, s1.z - s0.z);
    R.third_person_strafe_facing = { facing_before: r4(s0.facing), facing_after: r4(s1.facing), movement_dir: r4(moveDir), facing_error_rad: r4(norm(s1.facing - moveDir)), camera_yaw_change: r4(s1.yaw - s0.yaw), pass: Math.abs(norm(s1.facing - moveDir)) < 0.02 && Math.abs(s1.yaw - s0.yaw) < 1e-4 };
  }
  // floating joystick visual follows the left thumb
  touch("pointerdown", 1, 80, 700);
  R.joystick_visual = { zone_left: zone.style.left, zone_top: zone.style.top, active: zone.classList.contains("active"), pointer_events: zone.style.pointerEvents };
  touch("pointerup", 1, 80, 700);
  activeRig = null;
  return R;
}

const results = { scotland_world_math: suite("scotland"), v1_worldengine_math: suite("v1") };
const all = [];
for (const [k, s] of Object.entries(results)) for (const [c, v] of Object.entries(s)) if (typeof v.pass === "boolean") all.push([k + "." + c, v.pass]);
results.summary = { checks: all.length, passed: all.filter((x) => x[1]).length, failed: all.filter((x) => !x[1]).map((x) => x[0]) };
fs.writeFileSync(path.join(OUT, "controls_results.json"), JSON.stringify(results, null, 2));
console.log(JSON.stringify(results, null, 2));
process.exit(results.summary.failed.length ? 1 : 0);
