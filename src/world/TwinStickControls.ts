/**
 * Twin-stick touch controls (mobile-shooter style) shared by the Scotland world and the v1 worlds.
 *
 *  - Left half of the screen: floating virtual joystick that appears where the thumb lands.
 *    Up = forward relative to the camera, left/right = strafe. Never rotates the camera.
 *  - Right half: drag to look (yaw + pitch). Raw 1:1 deltas, applied immediately on every pointermove
 *    (coalesced samples included), normalised by the short screen side so the feel is the same on
 *    every phone. A quick tap (no drag) interacts / tap-to-walks.
 *  - True multi-touch: every finger is tracked by pointerId, so both thumbs work at once.
 *  - Lost-pointer recovery: pointercancel, lostpointercapture, and stale pointers detected from the
 *    live Touch list are released so the look finger can never get stuck.
 *  - Desktop: mouse drag looks (anywhere), WASD moves (handled by the engines), double-click locks the pointer.
 *
 * Look deltas are delivered to the engine in RADIANS with a world-independent meaning:
 *   yawRad   > 0 => turn the view to the right
 *   pitchRad > 0 => look downward (finger dragged down, unless invert-Y is on)
 */

export interface TwinStickTarget {
  setJoystick(x: number, y: number): void;
  applyLookDelta(yawRad: number, pitchRad: number, source: "touch" | "mouse"): void;
  handleTap(clientX: number, clientY: number): void;
}

export interface TwinStickOptions {
  /** Returns the engine that should receive input right now, or null if no walkable world is showing. */
  getTarget: () => TwinStickTarget | null;
  joystickZone: HTMLElement;
  joystickKnob: HTMLElement;
  /** Extra elements (besides buttons/links/inputs) whose touches must not start a joystick or look drag. */
  uiSelector?: string;
}

export interface LookSettings {
  /** Multiplier. 1.0 = a swipe across the short screen side turns the view by BASE_TURN_DEG. */
  sensitivity: number;
  invertY: boolean;
}

const SETTINGS_KEY = "garretson-roots-look-settings-v1";
export const BASE_TURN_DEG = 400; // short-side swipe at sensitivity 1.0 (a ~45% swipe turns ~180 deg)
export const DEFAULT_LOOK_SETTINGS: LookSettings = { sensitivity: 1.0, invertY: false };
export const SENS_MIN = 0.3;
export const SENS_MAX = 2.5;

/** Mouse: radians per CSS pixel (unchanged desktop feel). */
const MOUSE_RAD_PER_PX = 0.0046;
const MOUSE_PITCH_RATIO = 0.0038 / 0.0046;

const JOY_RADIUS = 54; // px of travel for full deflection
const JOY_DEADZONE = 0.1;
const TAP_SLOP_TOUCH = 10; // px
const TAP_SLOP_MOUSE = 6;
const TAP_MAX_MS = 450;

/** Floating world labels are <button>s, but a look drag that starts on one must still rotate the camera. */
const WORLD_LABELS = ".npc-float-label, .photoreal-hotspot-pin";

const DEFAULT_UI =
  "button, a, input, select, textarea, label, [role='dialog'], .sheet, .sheet-backdrop, .npc-dialogue, .welcome-overlay, .dropdown, .hud-bar, .world-subbar, .scotland-presets, .quiz-banner, .proximity-bar, .timeline-dock, .transition-veil, .touch-actions, .look-settings";

export function loadLookSettings(): LookSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (raw) {
      const o = JSON.parse(raw);
      const s = Number(o.sensitivity);
      return {
        sensitivity: Number.isFinite(s) ? Math.min(SENS_MAX, Math.max(SENS_MIN, s)) : DEFAULT_LOOK_SETTINGS.sensitivity,
        invertY: Boolean(o.invertY),
      };
    }
  } catch {}
  return { ...DEFAULT_LOOK_SETTINGS };
}

export function saveLookSettings(s: LookSettings) {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(s));
  } catch {}
}

interface LookPointer {
  kind: "look";
  startX: number;
  startY: number;
  lastX: number;
  lastY: number;
  startT: number;
  dragged: boolean;
  source: "touch" | "mouse";
  captureEl: Element | null;
  /** Touch began on an NPC name tag / record pin (buttons that float over the world). */
  onWorldLabel: boolean;
}

interface MovePointer {
  kind: "move";
  originX: number;
  originY: number;
  captureEl: Element | null;
}

export class TwinStickControls {
  private pointers = new Map<number, LookPointer | MovePointer>();
  private movePointerId: number | null = null;
  private lookPointerId: number | null = null;
  private opts: TwinStickOptions;
  private uiSelector: string;
  private hintX = 0;
  private hintY = 0;
  public settings: LookSettings = loadLookSettings();
  private listeners: Array<(s: LookSettings) => void> = [];
  private suppressClickUntil = 0;

  constructor(opts: TwinStickOptions) {
    this.opts = opts;
    this.uiSelector = opts.uiSelector ? DEFAULT_UI + ", " + opts.uiSelector : DEFAULT_UI;
    opts.joystickZone.style.pointerEvents = "none";
    this.placeHint();

    // A look drag that started or ended on an NPC tag / record pin must not also "click" it.
    window.addEventListener(
      "click",
      (e) => {
        if (performance.now() < this.suppressClickUntil && e.target instanceof Element && e.target.closest(WORLD_LABELS)) {
          this.suppressClickUntil = 0;
          e.stopPropagation();
          e.preventDefault();
        }
      },
      { capture: true }
    );
    window.addEventListener("pointerdown", this.onDown, { capture: true });
    window.addEventListener("pointermove", this.onMove, { capture: true, passive: false });
    window.addEventListener("pointerup", this.onUp, { capture: true });
    window.addEventListener("pointercancel", this.onCancel, { capture: true });
    window.addEventListener("lostpointercapture", this.onLostCapture as EventListener, { capture: true });
    window.addEventListener("blur", () => this.resetAll());
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) this.resetAll();
    });
    window.addEventListener("resize", () => {
      if (this.movePointerId === null) this.placeHint();
    });

    // Stop the browser from scrolling, pinching or pull-to-refreshing while playing.
    const blockGesture = (e: Event) => {
      if (!this.opts.getTarget()) return;
      const t = e.target as Element | null;
      if (t && t instanceof Element && t.closest(".sheet, .npc-dialogue, .dropdown, .scotland-presets, .look-settings")) return;
      if (e.cancelable) e.preventDefault();
    };
    document.addEventListener("touchmove", blockGesture, { passive: false });
    document.addEventListener("gesturestart", blockGesture as EventListener, { passive: false } as AddEventListenerOptions);
    document.addEventListener("gesturechange", blockGesture as EventListener, { passive: false } as AddEventListenerOptions);

    // Desktop pointer lock: moving the mouse looks while locked.
    window.addEventListener("mousemove", (e) => {
      const target = this.opts.getTarget();
      if (!target || !document.pointerLockElement) return;
      const dy = this.settings.invertY ? -e.movementY : e.movementY;
      target.applyLookDelta(e.movementX * MOUSE_RAD_PER_PX, dy * MOUSE_RAD_PER_PX * MOUSE_PITCH_RATIO, "mouse");
    });
    window.addEventListener("dblclick", (e) => {
      const target = this.opts.getTarget();
      if (!target || this.isUi(e.target)) return;
      const el = document.body;
      if (!document.pointerLockElement && el.requestPointerLock) {
        try {
          const p = el.requestPointerLock() as unknown as Promise<void> | undefined;
          if (p && typeof p.catch === "function") p.catch(() => {});
        } catch {}
      }
    });
  }

  public onSettingsChanged(fn: (s: LookSettings) => void) {
    this.listeners.push(fn);
  }

  public setSettings(patch: Partial<LookSettings>) {
    const s = { ...this.settings, ...patch };
    s.sensitivity = Math.min(SENS_MAX, Math.max(SENS_MIN, s.sensitivity));
    this.settings = s;
    saveLookSettings(s);
    for (const fn of this.listeners) fn(s);
  }

  /** Radians of rotation per CSS pixel of finger travel on this screen. */
  public touchRadPerPx(): number {
    const shortSide = Math.max(240, Math.min(window.innerWidth, window.innerHeight));
    return ((BASE_TURN_DEG * Math.PI) / 180 / shortSide) * this.settings.sensitivity;
  }

  private isUi(t: EventTarget | null): boolean {
    return t instanceof Element && Boolean(t.closest(this.uiSelector));
  }

  private placeHint() {
    const z = this.opts.joystickZone;
    const safeBottom = 0;
    this.hintX = 16 + 39;
    this.hintY = window.innerHeight - (78 + safeBottom) - 39;
    z.style.left = this.hintX - 39 + "px";
    z.style.top = this.hintY - 39 + "px";
    z.style.bottom = "auto";
    z.classList.remove("active", "sprinting");
    this.opts.joystickKnob.style.transform = "translate(0px, 0px)";
  }

  /**
   * Drop tracked touch pointers that the browser no longer reports as touching.
   * Android can drop a pointer without pointerup/pointercancel (system gesture, palm rejection,
   * too many fingers); without this the look finger would be ignored forever.
   */
  private reconcileTouches(e: PointerEvent) {
    if (e.pointerType === "mouse") return;
    const live = (e as unknown as { targetTouches?: TouchList }).targetTouches;
    const all = (e as unknown as { touches?: TouchList }).touches;
    const list = all ?? live;
    if (!list) return;
    const ids = new Set<number>();
    for (let i = 0; i < list.length; i++) ids.add(list[i].identifier);
    // Touch identifiers and pointerIds are not guaranteed equal on every browser, so only use the
    // count: if fewer fingers are on the glass than we track, something was lost.
    if (list.length < this.countTouchPointers() + 1) {
      // Not conclusive by itself when ids differ; fall back to id matching only if ids line up.
      const tracked = [...this.pointers.keys()];
      const anyMatch = tracked.some((id) => ids.has(id)) || ids.has(e.pointerId);
      if (anyMatch) {
        for (const id of tracked) {
          if (!ids.has(id) && id !== e.pointerId) this.release(id, false);
        }
      } else if (list.length === 1 && tracked.length > 0) {
        for (const id of tracked) this.release(id, false);
      }
    }
  }

  private countTouchPointers() {
    return this.pointers.size;
  }

  private release(id: number, fireTap: boolean, upX?: number, upY?: number) {
    const p = this.pointers.get(id);
    if (!p) return;
    this.pointers.delete(id);
    if (p.kind === "move") {
      if (this.movePointerId === id) this.movePointerId = null;
      this.opts.getTarget()?.setJoystick(0, 0);
      this.placeHint();
    } else {
      if (this.lookPointerId === id) this.lookPointerId = null;
      if (p.dragged && p.onWorldLabel) this.suppressClickUntil = performance.now() + 400;
      if (fireTap) {
        const quick = performance.now() - p.startT < TAP_MAX_MS || p.source === "mouse";
        // A tap that began on a world label is handled by that label's own click.
        if (!p.dragged && quick && !p.onWorldLabel) this.opts.getTarget()?.handleTap(upX ?? p.lastX, upY ?? p.lastY);
      }
    }
  }

  private onDown = (e: PointerEvent) => {
    const target = this.opts.getTarget();
    if (!target) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    const onWorldLabel = e.target instanceof Element && Boolean(e.target.closest(WORLD_LABELS));
    if (this.isUi(e.target) && !onWorldLabel) return;
    // Only react to touches that land on the world canvas / its wrappers / floating world labels.
    const el = e.target as Element | null;
    if (!(el instanceof HTMLCanvasElement) && !(el instanceof Element && el.closest("#scotland-wrap, #v1-world-wrap"))) return;

    this.reconcileTouches(e);
    // Same id pressed again means the previous release was lost.
    if (this.pointers.has(e.pointerId)) this.release(e.pointerId, false);

    const isTouch = e.pointerType !== "mouse";
    if (isTouch && e.clientX < window.innerWidth * 0.5) {
      if (this.movePointerId !== null) this.release(this.movePointerId, false);
      this.movePointerId = e.pointerId;
      this.pointers.set(e.pointerId, { kind: "move", originX: e.clientX, originY: e.clientY, captureEl: el });
      const z = this.opts.joystickZone;
      z.style.left = e.clientX - 39 + "px";
      z.style.top = e.clientY - 39 + "px";
      z.classList.add("active");
      this.opts.joystickKnob.style.transform = "translate(0px, 0px)";
    } else {
      if (isTouch && this.lookPointerId !== null) this.release(this.lookPointerId, false);
      if (!isTouch && document.pointerLockElement) return;
      this.lookPointerId = e.pointerId;
      this.pointers.set(e.pointerId, {
        kind: "look",
        startX: e.clientX,
        startY: e.clientY,
        lastX: e.clientX,
        lastY: e.clientY,
        startT: performance.now(),
        dragged: false,
        source: isTouch ? "touch" : "mouse",
        captureEl: el,
        onWorldLabel,
      });
    }
    try {
      (el as HTMLElement).setPointerCapture?.(e.pointerId);
    } catch {}
  };

  private applyLook(p: LookPointer, x: number, y: number, target: TwinStickTarget) {
    const dx = x - p.lastX;
    const dy = y - p.lastY;
    p.lastX = x;
    p.lastY = y;
    if (dx === 0 && dy === 0) return;
    if (p.source === "mouse") {
      if (document.pointerLockElement) return;
      const my = this.settings.invertY ? -dy : dy;
      target.applyLookDelta(dx * MOUSE_RAD_PER_PX, my * MOUSE_RAD_PER_PX * MOUSE_PITCH_RATIO, "mouse");
      return;
    }
    const k = this.touchRadPerPx();
    const py = this.settings.invertY ? -dy : dy;
    target.applyLookDelta(dx * k, py * k, "touch");
  }

  private onMove = (e: PointerEvent) => {
    const p = this.pointers.get(e.pointerId);
    if (!p) return;
    const target = this.opts.getTarget();
    if (!target) {
      this.resetAll();
      return;
    }
    if (e.cancelable) e.preventDefault();

    if (p.kind === "move") {
      let dx = e.clientX - p.originX;
      let dy = e.clientY - p.originY;
      let d = Math.hypot(dx, dy);
      if (d > JOY_RADIUS * 1.35) {
        const pull = d - JOY_RADIUS * 1.35;
        p.originX += (dx / d) * pull;
        p.originY += (dy / d) * pull;
        this.opts.joystickZone.style.left = p.originX - 39 + "px";
        this.opts.joystickZone.style.top = p.originY - 39 + "px";
        dx = e.clientX - p.originX;
        dy = e.clientY - p.originY;
        d = Math.hypot(dx, dy);
      }
      const kx = d > JOY_RADIUS ? (dx / d) * JOY_RADIUS : dx;
      const ky = d > JOY_RADIUS ? (dy / d) * JOY_RADIUS : dy;
      this.opts.joystickKnob.style.transform = `translate(${kx}px, ${ky}px)`;
      let mag = Math.min(1, d / JOY_RADIUS);
      let ox = 0;
      let oy = 0;
      if (mag > JOY_DEADZONE) {
        const scaled = (mag - JOY_DEADZONE) / (1 - JOY_DEADZONE);
        ox = (dx / d) * scaled;
        oy = (dy / d) * scaled;
        mag = scaled;
      } else {
        mag = 0;
      }
      this.opts.joystickZone.classList.toggle("sprinting", mag >= 0.97);
      target.setJoystick(ox, oy);
      return;
    }

    // Look: use coalesced samples when the browser merged several touch updates into one event.
    let samples: Array<{ x: number; y: number }> = [];
    const getCoalesced = (e as unknown as { getCoalescedEvents?: () => PointerEvent[] }).getCoalescedEvents;
    if (typeof getCoalesced === "function") {
      try {
        const cs = getCoalesced.call(e);
        if (cs && cs.length) samples = cs.map((c) => ({ x: c.clientX, y: c.clientY }));
      } catch {}
    }
    if (!samples.length) samples = [{ x: e.clientX, y: e.clientY }];
    // The last coalesced sample can lag the event position on some browsers; make sure we end at the event position.
    const last = samples[samples.length - 1];
    if (last.x !== e.clientX || last.y !== e.clientY) samples.push({ x: e.clientX, y: e.clientY });

    for (const s of samples) {
      if (!p.dragged) {
        const slop = p.source === "touch" ? TAP_SLOP_TOUCH : TAP_SLOP_MOUSE;
        if (Math.hypot(s.x - p.startX, s.y - p.startY) > slop) {
          // Drag recognised: apply everything moved since touch-down, so the start of the drag is not eaten.
          p.dragged = true;
          p.lastX = p.startX;
          p.lastY = p.startY;
          this.applyLook(p, s.x, s.y, target);
        }
      } else {
        this.applyLook(p, s.x, s.y, target);
      }
    }
    // Keep last position current even while still inside the tap slop.
    if (!p.dragged) {
      p.lastX = e.clientX;
      p.lastY = e.clientY;
    }
  };

  private onUp = (e: PointerEvent) => {
    const p = this.pointers.get(e.pointerId);
    if (!p) return;
    if (p.kind === "look" && p.dragged) {
      const target = this.opts.getTarget();
      // Include the final movement between the last pointermove and the lift.
      if (target) this.applyLook(p, e.clientX, e.clientY, target);
    }
    this.release(e.pointerId, true, e.clientX, e.clientY);
  };

  private onCancel = (e: PointerEvent) => {
    this.release(e.pointerId, false);
  };

  private onLostCapture = (e: PointerEvent) => {
    // Capture is lost after pointerup/pointercancel too; only act if we still think the pointer is down
    // and the element really lost it while the finger is gone. We cannot know that reliably, so only
    // release when the browser reports no touches left.
    const touches = (e as unknown as { touches?: TouchList }).touches;
    if (touches && touches.length === 0 && e.pointerType !== "mouse") {
      this.release(e.pointerId, false);
    }
  };

  public resetAll() {
    this.pointers.clear();
    this.movePointerId = null;
    this.lookPointerId = null;
    this.opts.getTarget()?.setJoystick(0, 0);
    this.placeHint();
  }

  /** Debug snapshot for tests. */
  public debugState() {
    return { tracked: [...this.pointers.keys()], move: this.movePointerId, look: this.lookPointerId, settings: { ...this.settings } };
  }
}
