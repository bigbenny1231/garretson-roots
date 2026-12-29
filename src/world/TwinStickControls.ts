/**
 * Twin-stick touch controls (mobile-shooter style) shared by the Scotland world and the v1 worlds.
 *
 *  - Left half of the screen: floating virtual joystick that appears where the thumb lands.
 *    Up = forward relative to the camera, left/right = strafe. Never rotates the camera.
 *  - Right half: drag to look (yaw + pitch). A quick tap (no drag) interacts / tap-to-walks.
 *  - True multi-touch: every finger is tracked by pointerId, so both thumbs work at once.
 *  - Desktop: mouse drag looks (anywhere), WASD moves (handled by the engines), double-click locks the pointer.
 */

export interface TwinStickTarget {
  setJoystick(x: number, y: number): void;
  applyLookDelta(dx: number, dy: number, source: "touch" | "mouse"): void;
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

interface LookPointer {
  kind: "look";
  startX: number;
  startY: number;
  lastX: number;
  lastY: number;
  startT: number;
  dragged: boolean;
  source: "touch" | "mouse";
}

interface MovePointer {
  kind: "move";
  originX: number;
  originY: number;
}

const JOY_RADIUS = 54; // px of travel for full deflection
const JOY_DEADZONE = 0.1;
const TAP_SLOP_TOUCH = 12; // px
const TAP_SLOP_MOUSE = 6;
const TAP_MAX_MS = 450;

const DEFAULT_UI =
  "button, a, input, select, textarea, label, [role='dialog'], .sheet, .sheet-backdrop, .npc-dialogue, .welcome-overlay, .dropdown, .hud-bar, .world-subbar, .scotland-presets, .quiz-banner, .proximity-bar, .timeline-dock, .transition-veil, .touch-actions";

export class TwinStickControls {
  private pointers = new Map<number, LookPointer | MovePointer>();
  private movePointerId: number | null = null;
  private lookPointerId: number | null = null;
  private opts: TwinStickOptions;
  private uiSelector: string;
  private hintX = 0;
  private hintY = 0;

  constructor(opts: TwinStickOptions) {
    this.opts = opts;
    this.uiSelector = opts.uiSelector ? DEFAULT_UI + ", " + opts.uiSelector : DEFAULT_UI;
    opts.joystickZone.style.pointerEvents = "none";
    this.placeHint();

    window.addEventListener("pointerdown", this.onDown, { capture: true });
    window.addEventListener("pointermove", this.onMove, { capture: true, passive: false });
    window.addEventListener("pointerup", this.onUp, { capture: true });
    window.addEventListener("pointercancel", this.onCancel, { capture: true });
    window.addEventListener("blur", () => this.resetAll());
    window.addEventListener("resize", () => {
      if (this.movePointerId === null) this.placeHint();
    });

    // Stop the browser from scrolling, pinching or pull-to-refreshing while playing.
    const blockGesture = (e: Event) => {
      if (!this.opts.getTarget()) return;
      const t = e.target as Element | null;
      if (t && t instanceof Element && t.closest(".sheet, .npc-dialogue, .dropdown, .scotland-presets")) return;
      if (e.cancelable) e.preventDefault();
    };
    document.addEventListener("touchmove", blockGesture, { passive: false });
    document.addEventListener("gesturestart", blockGesture as EventListener, { passive: false } as AddEventListenerOptions);
    document.addEventListener("gesturechange", blockGesture as EventListener, { passive: false } as AddEventListenerOptions);

    // Desktop pointer lock: moving the mouse looks while locked.
    window.addEventListener("mousemove", (e) => {
      const target = this.opts.getTarget();
      if (!target || !document.pointerLockElement) return;
      target.applyLookDelta(e.movementX, e.movementY, "mouse");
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

  private onDown = (e: PointerEvent) => {
    const target = this.opts.getTarget();
    if (!target) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    if (this.isUi(e.target)) return;
    // Only react to touches that land on the world canvas / its wrappers.
    const el = e.target as Element | null;
    if (!(el instanceof HTMLCanvasElement) && !(el instanceof Element && el.closest("#scotland-wrap, #v1-world-wrap"))) return;

    const isTouch = e.pointerType !== "mouse";
    if (isTouch && e.clientX < window.innerWidth * 0.5) {
      if (this.movePointerId !== null) return; // second finger on the left half is ignored
      this.movePointerId = e.pointerId;
      this.pointers.set(e.pointerId, { kind: "move", originX: e.clientX, originY: e.clientY });
      const z = this.opts.joystickZone;
      z.style.left = e.clientX - 39 + "px";
      z.style.top = e.clientY - 39 + "px";
      z.classList.add("active");
      this.opts.joystickKnob.style.transform = "translate(0px, 0px)";
    } else {
      if (isTouch && this.lookPointerId !== null) return;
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
      });
    }
    try {
      (el as HTMLElement).setPointerCapture?.(e.pointerId);
    } catch {}
  };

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
      // Floating stick: if the thumb travels past the edge, drag the base along (standard mobile behaviour).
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
    } else {
      const dx = e.clientX - p.lastX;
      const dy = e.clientY - p.lastY;
      p.lastX = e.clientX;
      p.lastY = e.clientY;
      const slop = p.source === "touch" ? TAP_SLOP_TOUCH : TAP_SLOP_MOUSE;
      if (!p.dragged && Math.hypot(e.clientX - p.startX, e.clientY - p.startY) > slop) p.dragged = true;
      if (p.dragged && !document.pointerLockElement) target.applyLookDelta(dx, dy, p.source);
    }
  };

  private onUp = (e: PointerEvent) => {
    const p = this.pointers.get(e.pointerId);
    if (!p) return;
    this.pointers.delete(e.pointerId);
    if (p.kind === "move") {
      this.movePointerId = null;
      this.opts.getTarget()?.setJoystick(0, 0);
      this.placeHint();
    } else {
      if (this.lookPointerId === e.pointerId) this.lookPointerId = null;
      const quick = performance.now() - p.startT < TAP_MAX_MS || p.source === "mouse";
      if (!p.dragged && quick) this.opts.getTarget()?.handleTap(e.clientX, e.clientY);
    }
  };

  private onCancel = (e: PointerEvent) => {
    const p = this.pointers.get(e.pointerId);
    if (!p) return;
    this.pointers.delete(e.pointerId);
    if (p.kind === "move") {
      this.movePointerId = null;
      this.opts.getTarget()?.setJoystick(0, 0);
      this.placeHint();
    } else if (this.lookPointerId === e.pointerId) {
      this.lookPointerId = null;
    }
  };

  public resetAll() {
    this.pointers.clear();
    this.movePointerId = null;
    this.lookPointerId = null;
    this.opts.getTarget()?.setJoystick(0, 0);
    this.placeHint();
  }
}
