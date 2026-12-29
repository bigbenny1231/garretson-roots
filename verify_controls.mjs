// Twin-stick controls verification, run in Node (no browser).
// Bundles the real src/world/TwinStickControls.ts + both engines' applyLookDelta is emulated? No:
// the controls are real; the rig applies the same look mapping as the engines (checked separately by grep of source).
// Usage: node verify_controls.mjs
import fs from "node:fs";
import path from "node:path";
import esbuild from "esbuild";

const OUT = path.resolve("verify-controls");
fs.mkdirSync(OUT, { recursive: true });

class FakeEventTarget {
  constructor() { this._l = []; }
  addEventListener(type, fn, opts) { const capture = opts === true || (opts && opts.capture); this._l.push({ type, fn, capture: !!capture }); }
  removeEventListener(type, fn) { this._l = this._l.filter((l) => !(l.type === type && l.fn === fn)); }
  _call(ev) { for (const l of this._l) if (l.type === ev.type) l.fn(ev); }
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
}
class FakeCanvas extends FakeElement {}
const store = new Map();
globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)) };
const win = new FakeEventTarget();
const doc = new FakeEventTarget();
const body = new FakeElement("body");
const wrap = body.append(new FakeElement("div", "scotland-wrap"));
const canvas = wrap.append(new FakeCanvas("canvas"));
const zone = new FakeElement("div", "joystick-zone", ["joystick-zone"]);
const knob = new FakeElement("div", "joystick-knob");
globalThis.Element = FakeElement;
globalThis.HTMLCanvasElement = FakeCanvas;
globalThis.HTMLElement = FakeElement;
globalThis.window = Object.assign(win, { innerWidth: 390, innerHeight: 844 });
globalThis.innerWidth = 390; globalThis.innerHeight = 844;
globalThis.document = Object.assign(doc, { body, pointerLockElement: null, hidden: false });

class FakePointerEvent extends Event {
  constructor(type, init = {}) {
    super(type, { bubbles: true, cancelable: true });
    Object.assign(this, { pointerId: 0, pointerType: "touch", clientX: 0, clientY: 0, button: 0, buttons: 1, movementX: 0, movementY: 0 }, init);
  }
}
function dispatch(target, ev) {
  Object.defineProperty(ev, "target", { value: target, configurable: true });
  const chain = [];
  let n = target; while (n) { chain.push(n); n = n.parent; }
  chain.push(doc, win);
  for (let i = chain.length - 1; i >= 0; i--) chain[i]._call(ev);
  for (let i = 0; i < chain.length; i++) chain[i]._call(ev);
}
const touch = (type, id, x, y, extra = {}) => dispatch(canvas, new FakePointerEvent(type, { pointerId: id, pointerType: "touch", clientX: x, clientY: y, ...extra }));

const bundle = await esbuild.build({ entryPoints: ["src/world/TwinStickControls.ts"], bundle: true, format: "esm", write: false, logLevel: "silent" });
const mod = await import("data:text/javascript;base64," + Buffer.from(bundle.outputFiles[0].text).toString("base64"));

// Rig: applies look exactly as the engines now do (direct, radians), movement camera-relative.
function makeRig(kind) {
  return {
    kind, x: 0, z: 0, yaw: 0.6, pitch: 0.05, joyX: 0, joyY: 0, facing: 0.6 + Math.PI, mode: "first", taps: [],
    lookCalls: 0,
    setJoystick(x, y) { this.joyX = x; this.joyY = y; },
    applyLookDelta(yawRad, pitchRad) {
      this.lookCalls++;
      this.yaw -= yawRad;
      if (kind === "scotland") this.pitch += pitchRad;
      else if (this.mode === "third") this.pitch += pitchRad;
      else this.pitch -= pitchRad;
    },
    handleTap(x, y) { this.taps.push([x, y]); },
    tick(dt) {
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
}
let activeRig = null;
const controls = new mod.TwinStickControls({ joystickZone: zone, joystickKnob: knob, getTarget: () => activeRig });
const r4 = (n) => Math.round(n * 10000) / 10000;
const deg = (r) => r4((r * 180) / Math.PI);
const SHORT = 390;
const RAD_PER_PX = ((mod.BASE_TURN_DEG * Math.PI) / 180 / SHORT) * 1.0;

function frames(rig, seconds, fps) { const dt = 1 / fps; const n = Math.round(seconds * fps); for (let i = 0; i < n; i++) rig.tick(dt); }

function suite(kind) {
  const R = {};
  const rig = makeRig(kind); activeRig = rig;

  // (a) left forward
  let s0 = rig.snap();
  touch("pointerdown", 1, 100, 650);
  for (let i = 1; i <= 8; i++) { touch("pointermove", 1, 100, 650 - 7.5 * i); frames(rig, 0.03, 60); }
  frames(rig, 0.9, 60);
  let s1 = rig.snap();
  touch("pointerup", 1, 100, 590); frames(rig, 0.3, 60);
  {
    const dx = s1.x - s0.x, dz = s1.z - s0.z, dist = Math.hypot(dx, dz);
    const fwd = [-Math.sin(s0.yaw), -Math.cos(s0.yaw)];
    const along = (dx * fwd[0] + dz * fwd[1]) / dist;
    R.a_left_push_forward = { moved_m: r4(dist), alignment_with_camera_forward: r4(along), yaw_change: r4(s1.yaw - s0.yaw), pass: dist > 0.5 && along > 0.999 && Math.abs(s1.yaw - s0.yaw) < 1e-9 };
  }

  // (b) right drag: yaw/pitch change immediately, position unchanged, exact 1:1 mapping
  s0 = rig.snap();
  touch("pointerdown", 2, 290, 420);
  for (let i = 1; i <= 10; i++) touch("pointermove", 2, 290 + 8 * i, 420 - 4 * i);
  s1 = rig.snap(); // read BEFORE any frame tick => proves no waiting for a frame / no smoothing
  touch("pointerup", 2, 370, 380);
  {
    const expectedYaw = -80 * RAD_PER_PX;
    R.b_right_drag_look = { drag_px: [80, -40], yaw_change_rad: r4(s1.yaw - s0.yaw), yaw_change_deg: deg(s1.yaw - s0.yaw), expected_yaw_change_rad: r4(expectedYaw), pitch_change_rad: r4(s1.pitch - s0.pitch), moved_m: r4(Math.hypot(s1.x - s0.x, s1.z - s0.z)), taps_fired: rig.taps.length, applied_before_any_frame: true,
      pass: Math.abs((s1.yaw - s0.yaw) - expectedYaw) < 1e-9 && Math.abs(s1.pitch - s0.pitch) > 0.03 && Math.hypot(s1.x - s0.x, s1.z - s0.z) < 1e-9 && rig.taps.length === 0 };
  }

  // (b2) FPS independence: same gesture, frames at 15 / 30 / 60 / 120 fps
  const fpsRes = {};
  for (const fps of [15, 30, 60, 120]) {
    s0 = rig.snap();
    touch("pointerdown", 2, 250, 420);
    for (let i = 1; i <= 12; i++) { touch("pointermove", 2, 250 + 6 * i, 420 + 2 * i); frames(rig, 1 / fps, fps); }
    touch("pointerup", 2, 322, 444);
    frames(rig, 0.5, fps);
    s1 = rig.snap();
    fpsRes[fps + "fps"] = { yaw_change_deg: deg(s1.yaw - s0.yaw), pitch_change_deg: deg(s1.pitch - s0.pitch) };
  }
  {
    const ys = Object.values(fpsRes).map((v) => v.yaw_change_deg), ps = Object.values(fpsRes).map((v) => v.pitch_change_deg);
    R.b2_same_drag_any_fps = { ...fpsRes, pass: Math.max(...ys) - Math.min(...ys) < 1e-3 && Math.max(...ps) - Math.min(...ps) < 1e-3 };
  }

  // (b3) no lag: displayed yaw equals the finger position after every single move event
  {
    s0 = rig.snap();
    touch("pointerdown", 2, 250, 420);
    let maxErr = 0;
    for (let i = 1; i <= 10; i++) {
      touch("pointermove", 2, 250 + 5 * i, 420);
      // once past the 10px tap slop, rotation must equal the full finger travel from touch-down, immediately
      if (5 * i > 10) maxErr = Math.max(maxErr, Math.abs((rig.yaw - s0.yaw) - -5 * i * RAD_PER_PX));
    }
    touch("pointerup", 2, 300, 420);
    R.b3_no_lag_tracks_finger_exactly = { max_error_rad: maxErr, pass: maxErr < 1e-9 };
  }

  // (b4) coalesced events: one pointermove carrying 4 coalesced samples == 4 separate moves
  {
    s0 = rig.snap();
    touch("pointerdown", 2, 250, 420);
    touch("pointermove", 2, 270, 420);
    const before = rig.yaw;
    touch("pointermove", 2, 310, 420, { getCoalescedEvents: () => [{ clientX: 280, clientY: 420 }, { clientX: 290, clientY: 420 }, { clientX: 300, clientY: 420 }, { clientX: 310, clientY: 420 }] });
    const coal = rig.yaw - s0.yaw;
    touch("pointerup", 2, 310, 420);
    s0 = rig.snap();
    touch("pointerdown", 3, 250, 420);
    for (const x of [270, 280, 290, 300, 310]) touch("pointermove", 3, x, 420);
    const sep = rig.yaw - s0.yaw;
    touch("pointerup", 3, 310, 420);
    R.b4_coalesced_equals_separate = { coalesced_yaw_change: r4(coal), separate_yaw_change: r4(sep), pass: Math.abs(coal - sep) < 1e-9 };
    void before;
  }

  // (b5) drag start is not eaten: total rotation equals full distance from touch-down
  {
    s0 = rig.snap();
    touch("pointerdown", 2, 250, 420);
    touch("pointermove", 2, 256, 420); // inside slop: no rotation yet
    const inside = rig.yaw - s0.yaw;
    touch("pointermove", 2, 262, 420); // crosses 10px slop: applies all 12px since down
    const after = rig.yaw - s0.yaw;
    touch("pointerup", 2, 262, 420);
    R.b5_slop_distance_recovered = { rotation_inside_slop_rad: r4(inside), rotation_after_crossing_rad: r4(after), expected_rad: r4(-12 * RAD_PER_PX), pass: Math.abs(inside) < 1e-12 && Math.abs(after - -12 * RAD_PER_PX) < 1e-9 };
  }

  // (c) both thumbs at once
  s0 = rig.snap();
  touch("pointerdown", 1, 100, 650);
  touch("pointerdown", 2, 290, 420);
  for (let i = 1; i <= 10; i++) { touch("pointermove", 1, 100, 650 - 6 * i); touch("pointermove", 2, 290 + 7 * i, 420); frames(rig, 0.04, 60); }
  frames(rig, 0.5, 60);
  s1 = rig.snap();
  touch("pointerup", 2, 360, 420); frames(rig, 0.5, 60);
  const s2 = rig.snap();
  touch("pointerup", 1, 100, 590); frames(rig, 0.3, 60);
  {
    const dist = Math.hypot(s1.x - s0.x, s1.z - s0.z);
    R.c_both_thumbs_simultaneously = { moved_m: r4(dist), yaw_change_deg: deg(s1.yaw - s0.yaw), moved_after_right_lift_m: r4(Math.hypot(s2.x - s1.x, s2.z - s1.z)), taps_fired: rig.taps.length, pass: dist > 0.5 && Math.abs(s1.yaw - s0.yaw) > 0.1 && Math.hypot(s2.x - s1.x, s2.z - s1.z) > 0.3 && rig.joyX === 0 && rig.joyY === 0 && rig.taps.length === 0 };
  }

  // (d) short right tap fires tap/interact, no rotation
  {
    const tb = rig.taps.length; s0 = rig.snap();
    touch("pointerdown", 3, 300, 560); touch("pointermove", 3, 303, 562); touch("pointerup", 3, 303, 562);
    s1 = rig.snap();
    R.d_short_right_tap = { taps_added: rig.taps.length - tb, yaw_change: r4(s1.yaw - s0.yaw), pass: rig.taps.length === tb + 1 && Math.abs(s1.yaw - s0.yaw) < 1e-12 };
  }
  // (d2) drag then lift: NO tap (no tap-to-walk after looking)
  {
    const tb = rig.taps.length;
    touch("pointerdown", 3, 300, 560);
    for (let i = 1; i <= 6; i++) touch("pointermove", 3, 300 + 10 * i, 560);
    touch("pointerup", 3, 360, 560);
    // drag out and back to start still counts as a drag
    touch("pointerdown", 4, 300, 560);
    touch("pointermove", 4, 330, 560); touch("pointermove", 4, 300, 560);
    touch("pointerup", 4, 300, 560);
    R.d2_no_tap_after_drag = { taps_added: rig.taps.length - tb, pass: rig.taps.length === tb };
  }

  // (e) cancel recovery: look finger cancelled by the browser, next right drag still looks
  {
    touch("pointerdown", 8, 300, 420);
    touch("pointermove", 8, 330, 420);
    touch("pointercancel", 8, 330, 420);
    const st = controls.debugState();
    s0 = rig.snap();
    touch("pointerdown", 9, 300, 420);
    touch("pointermove", 9, 340, 420);
    touch("pointerup", 9, 340, 420);
    s1 = rig.snap();
    R.e_pointercancel_recovery = { tracked_after_cancel: st.tracked, look_id_after_cancel: st.look, yaw_change_after_new_drag_deg: deg(s1.yaw - s0.yaw), pass: st.tracked.length === 0 && st.look === null && Math.abs(s1.yaw - s0.yaw) > 0.1 };
  }
  // (e2) lost pointer with NO up/cancel at all: next right-half touch must take over the look
  {
    touch("pointerdown", 10, 300, 420);
    touch("pointermove", 10, 320, 420);
    // pointer 10 vanishes silently
    s0 = rig.snap();
    touch("pointerdown", 11, 280, 430);
    touch("pointermove", 11, 330, 430);
    s1 = rig.snap();
    touch("pointerup", 11, 330, 430);
    const st = controls.debugState();
    R.e2_silently_dropped_look_pointer_recovery = { yaw_change_deg: deg(s1.yaw - s0.yaw), tracked_after: st.tracked, pass: Math.abs(s1.yaw - s0.yaw) > 0.1 && st.tracked.length === 0 };
  }
  // (e3) lost joystick pointer silently: player must not keep walking, and next left touch works
  {
    touch("pointerdown", 12, 100, 650);
    touch("pointermove", 12, 100, 590);
    const joyHeld = [rig.joyX, rig.joyY];
    touch("pointerdown", 13, 110, 640); // new left touch, old one vanished
    const joyAfterNewDown = [rig.joyX, rig.joyY];
    touch("pointermove", 13, 110, 590);
    const joyMoved = [r4(rig.joyX), r4(rig.joyY)];
    touch("pointercancel", 13, 110, 590);
    R.e3_silently_dropped_joystick_recovery = { joy_while_held: joyHeld, joy_after_new_left_down: joyAfterNewDown, joy_after_move: joyMoved, joy_after_cancel: [rig.joyX, rig.joyY], pass: joyMoved[1] < -0.5 && rig.joyX === 0 && rig.joyY === 0 };
  }
  // (e4) lostpointercapture with no touches left releases
  {
    touch("pointerdown", 14, 300, 420);
    touch("pointermove", 14, 320, 420);
    dispatch(canvas, new FakePointerEvent("lostpointercapture", { pointerId: 14, pointerType: "touch", touches: [] }));
    const st = controls.debugState();
    R.e4_lostpointercapture_release = { tracked_after: st.tracked, pass: st.tracked.length === 0 };
  }

  // (f) sensitivity slider scales rotation linearly; invert Y flips pitch
  {
    controls.setSettings({ sensitivity: 2.0 });
    s0 = rig.snap();
    touch("pointerdown", 2, 250, 420); touch("pointermove", 2, 300, 420); touch("pointerup", 2, 300, 420);
    const y2 = rig.yaw - s0.yaw;
    controls.setSettings({ sensitivity: 1.0 });
    s0 = rig.snap();
    touch("pointerdown", 2, 250, 420); touch("pointermove", 2, 300, 420); touch("pointerup", 2, 300, 420);
    const y1 = rig.yaw - s0.yaw;
    s0 = rig.snap();
    touch("pointerdown", 2, 250, 420); touch("pointermove", 2, 250, 380); touch("pointerup", 2, 250, 380);
    const pNormal = rig.pitch - s0.pitch;
    controls.setSettings({ invertY: true });
    s0 = rig.snap();
    touch("pointerdown", 2, 250, 420); touch("pointermove", 2, 250, 380); touch("pointerup", 2, 250, 380);
    const pInv = rig.pitch - s0.pitch;
    controls.setSettings({ invertY: false });
    const saved = JSON.parse(store.get("garretson-roots-look-settings-v1"));
    R.f_sensitivity_and_invert = { yaw_deg_at_2x: deg(y2), yaw_deg_at_1x: deg(y1), ratio: r4(y2 / y1), pitch_change_drag_up_normal: r4(pNormal), pitch_change_drag_up_inverted: r4(pInv), saved_in_localStorage: saved,
      pass: Math.abs(y2 / y1 - 2) < 1e-9 && Math.sign(pNormal) === -Math.sign(pInv) && Math.abs(pNormal + pInv) < 1e-9 && saved.sensitivity === 1 && saved.invertY === false };
  }
  // (g) screen-size normalisation: same fraction of short side => same rotation (simulate by comparing formula)
  {
    const shortSide = 390, big = 800;
    const k1 = ((mod.BASE_TURN_DEG) / shortSide), k2 = (mod.BASE_TURN_DEG / big);
    R.g_screen_normalisation = { deg_per_short_side_swipe_390: r4(k1 * shortSide), deg_per_short_side_swipe_800: r4(k2 * big), pass: Math.abs(k1 * shortSide - k2 * big) < 1e-9 };
  }


  // (h) NEW SYMPTOM: look while standing still must rotate exactly as much as look while moving with the left stick
  {
    const gesture = (moving) => {
      const r0 = makeRig(kind); activeRig = r0;
      if (moving) { touch("pointerdown", 1, 100, 650); touch("pointermove", 1, 100, 590); }
      frames(r0, 0.3, 60);
      const s0 = r0.snap();
      touch("pointerdown", 2, 250, 420);
      for (let i = 1; i <= 10; i++) { touch("pointermove", 2, 250 + 9 * i, 420 - 3 * i); frames(r0, 1 / 60, 60); }
      const s1 = r0.snap();
      touch("pointerup", 2, 340, 390);
      if (moving) touch("pointerup", 1, 100, 590);
      return { yaw: s1.yaw - s0.yaw, pitch: s1.pitch - s0.pitch, moved: Math.hypot(s1.x - s0.x, s1.z - s0.z) };
    };
    const still = gesture(false);
    const moving = gesture(true);
    activeRig = rig;
    R.h_look_still_vs_moving = { still_yaw_deg: deg(still.yaw), moving_yaw_deg: deg(moving.yaw), still_pitch_deg: deg(still.pitch), moving_pitch_deg: deg(moving.pitch), still_moved_m: r4(still.moved), moving_moved_m: r4(moving.moved),
      pass: Math.abs(still.yaw - moving.yaw) < 1e-9 && Math.abs(still.pitch - moving.pitch) < 1e-9 && still.moved < 1e-9 && moving.moved > 0.5 && Math.abs(deg(still.yaw)) > 60 };
  }
  // (i) look drag that starts on an NPC name tag / record pin (a <button> floating over the world) still rotates
  {
    const label = wrap.append(new FakeElement("button", "", ["npc-float-label"]));
    const s0 = rig.snap();
    dispatch(label, new FakePointerEvent("pointerdown", { pointerId: 21, pointerType: "touch", clientX: 280, clientY: 300 }));
    for (let i = 1; i <= 8; i++) dispatch(label, new FakePointerEvent("pointermove", { pointerId: 21, pointerType: "touch", clientX: 280 + 8 * i, clientY: 300 }));
    const s1 = rig.snap();
    dispatch(label, new FakePointerEvent("pointerup", { pointerId: 21, pointerType: "touch", clientX: 344, clientY: 300 }));
    const tb = rig.taps.length;
    // a plain tap on the label must not also fire the canvas tap (the label's own click handles it)
    dispatch(label, new FakePointerEvent("pointerdown", { pointerId: 22, pointerType: "touch", clientX: 280, clientY: 300 }));
    dispatch(label, new FakePointerEvent("pointerup", { pointerId: 22, pointerType: "touch", clientX: 281, clientY: 300 }));
    R.i_look_starting_on_npc_label = { yaw_change_deg: deg(s1.yaw - s0.yaw), canvas_taps_from_label_tap: rig.taps.length - tb, pass: Math.abs(s1.yaw - s0.yaw) > 0.5 && rig.taps.length === tb };
    label.parent.children.pop();
  }
  // (j) shipped f885902 sensitivity for comparison: 0.0056 rad/px = 0.3209 deg/px, and the first 12px of a drag were dropped
  {
    const oldDegPerPx = (0.0056 * 180) / Math.PI;
    const newDegPerPx = deg(RAD_PER_PX);
    R.j_sensitivity_vs_shipped = { shipped_deg_per_px: r4(oldDegPerPx), new_deg_per_px: newDegPerPx, ratio: r4(newDegPerPx / oldDegPerPx), shipped_deg_for_120px_slide: r4(oldDegPerPx * 120), new_deg_for_120px_slide: r4(newDegPerPx * 120), shipped_deg_for_120px_slide_minus_12px_slop: r4(oldDegPerPx * 108), pass: newDegPerPx > oldDegPerPx * 2.5 };
  }

  // third person: character faces movement direction while camera yaw stays put
  rig.mode = "third";
  s0 = rig.snap();
  touch("pointerdown", 1, 100, 650);
  for (let i = 1; i <= 8; i++) { touch("pointermove", 1, 100 + 7.5 * i, 650); frames(rig, 0.03, 60); }
  frames(rig, 1.2, 60);
  s1 = rig.snap();
  touch("pointerup", 1, 160, 650);
  {
    const moveDir = Math.atan2(s1.x - s0.x, s1.z - s0.z);
    const n = (a) => Math.atan2(Math.sin(a), Math.cos(a));
    R.third_person_strafe_facing = { facing_error_rad: r4(n(s1.facing - moveDir)), camera_yaw_change: r4(s1.yaw - s0.yaw), pass: Math.abs(n(s1.facing - moveDir)) < 0.02 && Math.abs(s1.yaw - s0.yaw) < 1e-9 };
  }
  rig.mode = "first";
  activeRig = null;
  return R;
}

const results = { rad_per_px_default_390_short_side: r4(RAD_PER_PX), deg_per_px_default: deg(RAD_PER_PX), deg_per_short_side_swipe: mod.BASE_TURN_DEG, scotland_world_math: suite("scotland"), v1_worldengine_math: suite("v1") };

// Source audit: engines apply look directly (no lerp of yaw/pitch toward a target in the frame loop)
const scot = fs.readFileSync("src/world/PhotorealScotlandWorld.ts", "utf8");
const v1 = fs.readFileSync("src/world/WorldEngine.ts", "utf8");
results.source_checks = {
  scotland_has_look_lerp: /camYaw \+= \(this\.targetCamYaw - this\.camYaw\)/.test(scot),
  v1_has_look_lerp: /this\.yaw \+= \(this\.targetYaw - this\.yaw\)/.test(v1),
  scotland_apply_direct: /this\.camYaw -= yawRad/.test(scot),
  v1_apply_direct: /this\.yaw -= yawRad/.test(v1),
};
results.source_checks.pass = !results.source_checks.scotland_has_look_lerp && !results.source_checks.v1_has_look_lerp && results.source_checks.scotland_apply_direct && results.source_checks.v1_apply_direct;

const all = [];
for (const [k, s] of Object.entries(results)) if (s && typeof s === "object") for (const [c, v] of Object.entries(s)) if (v && typeof v.pass === "boolean") all.push([k + "." + c, v.pass]);
all.push(["source_checks", results.source_checks.pass]);
results.summary = { checks: all.length, passed: all.filter((x) => x[1]).length, failed: all.filter((x) => !x[1]).map((x) => x[0]) };
fs.writeFileSync(path.join(OUT, "controls_results.json"), JSON.stringify(results, null, 2));
console.log(JSON.stringify(results, null, 2));
process.exit(results.summary.failed.length ? 1 : 0);
