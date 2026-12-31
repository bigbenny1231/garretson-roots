import * as THREE from "three";

export interface DioramaCameraState {
  target: THREE.Vector3;
  yaw: number;      // radians around Y
  pitch: number;    // radians above horizon (0.28..1.16)
  distance: number; // meters from target (6.8..32)
}

export interface TapEvent {
  clientX: number;
  clientY: number;
  ndcX: number;
  ndcY: number;
}

interface PointerSample {
  id: number;
  x: number;
  y: number;
  startX: number;
  startY: number;
  startTime: number;
}

/**
 * Sims Mobile / Sims FreePlay touch-first diorama camera:
 * - One-finger drag: smoothly PAN across the croft & yard (right-drag or Shift+drag on desktop orbits)
 * - Two-finger pinch: ZOOM in/out
 * - Two-finger twist: ROTATE (orbit) camera around target
 * - Quick tap (<=16px, <=380ms): fires onTap (select person, open object pie menu, or walk to ground)
 * - Double-tap (<=320ms, <=28px): fires onDoubleTap (focuses camera smoothly on selected person)
 * - Fully testable via direct pointer methods or synthetic PointerEvents.
 */
export class DioramaCamera {
  public readonly current: DioramaCameraState;
  public readonly desired: DioramaCameraState;

  public minPitch = 0.28;
  public maxPitch = 1.16;
  public minDist = 6.8;
  public maxDist = 32.0;
  public boundsRadius = 11.0;
  public orbitSpeed = 0.0068;
  public panSpeed = 0.0175;
  public damping = 10.0;
  public tapMaxDistPx = 16;
  public tapMaxDurationMs = 380;

  private pointers = new Map<number, PointerSample>();
  private lastPinchDist = 0;
  private lastTwistAngle = 0;
  private lastMidX = 0;
  private lastMidY = 0;
  private gestureMoved = false;
  private lastTapTime = 0;
  private lastTapX = 0;
  private lastTapY = 0;
  private el: HTMLElement | null = null;
  private onTapCb: ((ev: TapEvent) => void) | null = null;
  private onDoubleTapCb: ((ev: TapEvent) => void) | null = null;
  private onHoverCb: ((ev: TapEvent) => void) | null = null;
  private boundHandlers: Array<[string, EventListener]> = [];
  /** Timed focus move (recenter / double-tap). Eased over focusDuration seconds. */
  public focusDuration = 1.4;
  private focusAnim: null | {
    t: number;
    from: { tx: number; ty: number; tz: number; yaw: number; pitch: number; distance: number };
    to: { tx: number; ty: number; tz: number; yaw: number; pitch: number; distance: number };
  } = null;

  constructor(initial?: Partial<{ target: [number, number, number]; yaw: number; pitch: number; distance: number }>) {
    const t = initial?.target ?? [0, 0.9, 0];
    const yaw = initial?.yaw ?? 0.56;
    const pitch = initial?.pitch ?? 0.54;
    const distance = initial?.distance ?? 15.6;

    this.current = { target: new THREE.Vector3(t[0], t[1], t[2]), yaw, pitch, distance };
    this.desired = { target: new THREE.Vector3(t[0], t[1], t[2]), yaw, pitch, distance };
  }

  public attach(
    el: HTMLElement,
    onTap: (ev: TapEvent) => void,
    onDoubleTap?: (ev: TapEvent) => void,
    onHover?: (ev: TapEvent) => void
  ): void {
    this.detach();
    this.el = el;
    this.onTapCb = onTap;
    this.onDoubleTapCb = onDoubleTap || null;
    this.onHoverCb = onHover || null;
    el.style.touchAction = "none";

    const onDown = (e: Event) => this.handlePointerDown(e as PointerEvent);
    const onMove = (e: Event) => this.handlePointerMove(e as PointerEvent);
    const onUp = (e: Event) => this.handlePointerUp(e as PointerEvent);
    const onWheel = (e: Event) => this.handleWheel(e as WheelEvent);
    const onCtx = (e: Event) => e.preventDefault();

    this.boundHandlers = [
      ["pointerdown", onDown],
      ["pointermove", onMove],
      ["pointerup", onUp],
      ["pointercancel", onUp],
      ["wheel", onWheel],
      ["contextmenu", onCtx],
    ];
    for (const [name, fn] of this.boundHandlers) {
      el.addEventListener(name, fn, { passive: false });
    }
  }

  public detach(): void {
    if (this.el) {
      for (const [name, fn] of this.boundHandlers) this.el.removeEventListener(name, fn);
    }
    this.boundHandlers = [];
    this.pointers.clear();
    this.el = null;
  }

  public setImmediate(state: Partial<{ target: [number, number, number]; yaw: number; pitch: number; distance: number }>): void {
    this.focusAnim = null;
    if (state.target) {
      this.current.target.set(state.target[0], state.target[1], state.target[2]);
      this.desired.target.set(state.target[0], state.target[1], state.target[2]);
      this.clampTarget();
      this.current.target.copy(this.desired.target);
    }
    if (state.yaw !== undefined) {
      this.current.yaw = state.yaw;
      this.desired.yaw = state.yaw;
    }
    if (state.pitch !== undefined) {
      const p = THREE.MathUtils.clamp(state.pitch, this.minPitch, this.maxPitch);
      this.current.pitch = p;
      this.desired.pitch = p;
    }
    if (state.distance !== undefined) {
      const d = THREE.MathUtils.clamp(state.distance, this.minDist, this.maxDist);
      this.current.distance = d;
      this.desired.distance = d;
    }
  }

  public setDesired(state: Partial<{ target: [number, number, number]; yaw: number; pitch: number; distance: number }>): void {
    this.focusAnim = null;
    if (state.target) {
      this.desired.target.set(state.target[0], state.target[1], state.target[2]);
      this.clampTarget();
    }
    if (state.yaw !== undefined) this.desired.yaw = state.yaw;
    if (state.pitch !== undefined) {
      this.desired.pitch = THREE.MathUtils.clamp(state.pitch, this.minPitch, this.maxPitch);
    }
    if (state.distance !== undefined) {
      this.desired.distance = THREE.MathUtils.clamp(state.distance, this.minDist, this.maxDist);
    }
  }

  /** Start an eased move of the camera to a framing, lasting at least 1.2 s. */
  public focusTo(state: Partial<{ target: [number, number, number]; yaw: number; pitch: number; distance: number }>, duration = this.focusDuration): void {
    const to = {
      tx: state.target ? state.target[0] : this.desired.target.x,
      ty: state.target ? state.target[1] : this.desired.target.y,
      tz: state.target ? state.target[2] : this.desired.target.z,
      yaw: state.yaw ?? this.desired.yaw,
      pitch: THREE.MathUtils.clamp(state.pitch ?? this.desired.pitch, this.minPitch, this.maxPitch),
      distance: THREE.MathUtils.clamp(state.distance ?? this.desired.distance, this.minDist, this.maxDist),
    };
    const r = Math.hypot(to.tx, to.tz);
    if (r > this.boundsRadius) { to.tx *= this.boundsRadius / r; to.tz *= this.boundsRadius / r; }
    to.ty = THREE.MathUtils.clamp(to.ty, 0.3, 3.0);
    // Take the short way around.
    let dy = to.yaw - this.current.yaw;
    while (dy > Math.PI) dy -= Math.PI * 2;
    while (dy < -Math.PI) dy += Math.PI * 2;
    to.yaw = this.current.yaw + dy;
    this.focusAnim = {
      t: 0,
      from: { tx: this.current.target.x, ty: this.current.target.y, tz: this.current.target.z, yaw: this.current.yaw, pitch: this.current.pitch, distance: this.current.distance },
      to,
    };
  }

  public isFocusing(): boolean { return this.focusAnim !== null; }

  public handlePointerDown(e: { pointerId: number; clientX: number; clientY: number; button?: number; shiftKey?: boolean; timeStamp?: number }): void {
    this.focusAnim = null;
    const now = typeof e.timeStamp === "number" && e.timeStamp > 0 ? e.timeStamp : performance.now();
    this.pointers.set(e.pointerId, {
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      startX: e.clientX,
      startY: e.clientY,
      startTime: now,
    });
    if (this.pointers.size === 1) {
      this.gestureMoved = false;
    } else if (this.pointers.size === 2) {
      this.gestureMoved = true;
      const [a, b] = Array.from(this.pointers.values());
      this.lastPinchDist = Math.hypot(b.x - a.x, b.y - a.y);
      this.lastTwistAngle = Math.atan2(b.y - a.y, b.x - a.x);
      this.lastMidX = (a.x + b.x) * 0.5;
      this.lastMidY = (a.y + b.y) * 0.5;
    }
  }

  public handlePointerMove(e: { pointerId: number; clientX: number; clientY: number; buttons?: number; shiftKey?: boolean; pointerType?: string }): void {
    const prev = this.pointers.get(e.pointerId);
    if (!prev) {
      if (this.onHoverCb && e.pointerType === "mouse") {
        this.onHoverCb(this.toTapEvent(e.clientX, e.clientY));
      }
      return;
    }

    const dx = e.clientX - prev.x;
    const dy = e.clientY - prev.y;
    prev.x = e.clientX;
    prev.y = e.clientY;

    if (Math.hypot(e.clientX - prev.startX, e.clientY - prev.startY) > this.tapMaxDistPx) {
      this.gestureMoved = true;
    }

    if (this.pointers.size === 1) {
      // Sims Mobile / FreePlay convention: 1-finger drag PANS; desktop right-drag or Shift+drag ORBITS.
      const isOrbit = Boolean(e.shiftKey) || (e.buttons !== undefined && (e.buttons & 2) !== 0);
      if (isOrbit) {
        this.desired.yaw -= dx * this.orbitSpeed;
        this.desired.pitch = THREE.MathUtils.clamp(
          this.desired.pitch + dy * this.orbitSpeed * 0.85,
          this.minPitch,
          this.maxPitch
        );
      } else if (this.gestureMoved) {
        this.panByPixels(dx, dy);
      }
    } else if (this.pointers.size >= 2) {
      const [a, b] = Array.from(this.pointers.values());
      const dist = Math.hypot(b.x - a.x, b.y - a.y);
      const angle = Math.atan2(b.y - a.y, b.x - a.x);
      const midX = (a.x + b.x) * 0.5;
      const midY = (a.y + b.y) * 0.5;

      // Two-finger pinch zoom
      if (this.lastPinchDist > 1) {
        const ratio = this.lastPinchDist / Math.max(1, dist);
        this.desired.distance = THREE.MathUtils.clamp(
          this.desired.distance * ratio,
          this.minDist,
          this.maxDist
        );
      }

      // Two-finger twist rotate (orbit)
      let dAngle = angle - this.lastTwistAngle;
      while (dAngle > Math.PI) dAngle -= Math.PI * 2;
      while (dAngle < -Math.PI) dAngle += Math.PI * 2;
      if (Math.abs(dAngle) < 0.6) {
        this.desired.yaw += dAngle * 1.15;
      }

      // Gentle vertical tilt from two-finger vertical slide
      const dMidY = midY - this.lastMidY;
      this.desired.pitch = THREE.MathUtils.clamp(
        this.desired.pitch + dMidY * 0.0022,
        this.minPitch,
        this.maxPitch
      );

      this.lastPinchDist = dist;
      this.lastTwistAngle = angle;
      this.lastMidX = midX;
      this.lastMidY = midY;
    }
  }

  public handlePointerUp(e: { pointerId: number; clientX: number; clientY: number; timeStamp?: number }): void {
    const rec = this.pointers.get(e.pointerId);
    this.pointers.delete(e.pointerId);

    if (this.pointers.size === 1) {
      const remaining = Array.from(this.pointers.values())[0];
      remaining.startX = remaining.x;
      remaining.startY = remaining.y;
    }

    if (rec && this.pointers.size === 0 && !this.gestureMoved) {
      const now = typeof e.timeStamp === "number" && e.timeStamp > 0 ? e.timeStamp : performance.now();
      const moved = Math.hypot(e.clientX - rec.startX, e.clientY - rec.startY);
      const dt = Math.max(0, now - rec.startTime);
      if (moved <= this.tapMaxDistPx && dt <= this.tapMaxDurationMs) {
        const tapEv = this.toTapEvent(e.clientX, e.clientY);
        const sinceLast = now - this.lastTapTime;
        const distLast = Math.hypot(e.clientX - this.lastTapX, e.clientY - this.lastTapY);
        if (this.onDoubleTapCb && sinceLast > 0 && sinceLast <= 320 && distLast <= 28) {
          this.lastTapTime = 0;
          this.onDoubleTapCb(tapEv);
        } else {
          this.lastTapTime = now;
          this.lastTapX = e.clientX;
          this.lastTapY = e.clientY;
          if (this.onTapCb) this.onTapCb(tapEv);
        }
      }
    }
  }

  private toTapEvent(clientX: number, clientY: number): TapEvent {
    const rect = this.el ? this.el.getBoundingClientRect() : { left: 0, top: 0, width: 412, height: 915 };
    const ndcX = ((clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
    const ndcY = -(((clientY - rect.top) / Math.max(1, rect.height)) * 2 - 1);
    return { clientX, clientY, ndcX, ndcY };
  }

  public handleWheel(e: { deltaY: number; preventDefault?: () => void }): void {
    this.focusAnim = null;
    if (e.preventDefault) e.preventDefault();
    const factor = 1 + Math.sign(e.deltaY) * Math.min(0.2, Math.abs(e.deltaY) * 0.0012);
    this.desired.distance = THREE.MathUtils.clamp(
      this.desired.distance * factor,
      this.minDist,
      this.maxDist
    );
  }

  private panByPixels(dx: number, dy: number): void {
    const scale = (this.desired.distance / 15) * this.panSpeed;
    const sinY = Math.sin(this.current.yaw);
    const cosY = Math.cos(this.current.yaw);
    this.desired.target.x -= dx * scale * cosY + dy * scale * sinY;
    this.desired.target.z -= -dx * scale * sinY + dy * scale * cosY;
    this.clampTarget();
  }

  private clampTarget(): void {
    const r = Math.hypot(this.desired.target.x, this.desired.target.z);
    if (r > this.boundsRadius) {
      const k = this.boundsRadius / r;
      this.desired.target.x *= k;
      this.desired.target.z *= k;
    }
    this.desired.target.y = THREE.MathUtils.clamp(this.desired.target.y, 0.3, 3.0);
  }

  public update(dt: number, camera: THREE.PerspectiveCamera): void {
    if (this.focusAnim) {
      const f = this.focusAnim;
      f.t += Math.max(0, dt);
      const u = Math.min(1, f.t / Math.max(1.2, this.focusDuration));
      const e = u * u * (3 - 2 * u);
      const L = (a: number, b: number) => a + (b - a) * e;
      this.current.target.set(L(f.from.tx, f.to.tx), L(f.from.ty, f.to.ty), L(f.from.tz, f.to.tz));
      this.current.yaw = L(f.from.yaw, f.to.yaw);
      this.current.pitch = L(f.from.pitch, f.to.pitch);
      this.current.distance = L(f.from.distance, f.to.distance);
      this.desired.target.copy(this.current.target);
      this.desired.yaw = this.current.yaw;
      this.desired.pitch = this.current.pitch;
      this.desired.distance = this.current.distance;
      if (u >= 1) this.focusAnim = null;
    }
    const alpha = this.focusAnim ? 1 : 1 - Math.exp(-this.damping * Math.min(dt, 0.1));
    this.current.target.lerp(this.desired.target, alpha);
    const tr = Math.hypot(this.current.target.x, this.current.target.z);
    if (tr > this.boundsRadius) {
      const k = this.boundsRadius / tr;
      this.current.target.x *= k;
      this.current.target.z *= k;
    }
    this.current.target.y = THREE.MathUtils.clamp(this.current.target.y, 0.3, 3.0);
    this.current.distance = THREE.MathUtils.clamp(this.current.distance, this.minDist, this.maxDist);
    this.current.pitch = THREE.MathUtils.clamp(this.current.pitch, this.minPitch, this.maxPitch);
    this.current.yaw += (this.desired.yaw - this.current.yaw) * alpha;
    this.current.pitch += (this.desired.pitch - this.current.pitch) * alpha;
    this.current.distance += (this.desired.distance - this.current.distance) * alpha;

    const cosP = Math.cos(this.current.pitch);
    const sinP = Math.sin(this.current.pitch);
    const sinY = Math.sin(this.current.yaw);
    const cosY = Math.cos(this.current.yaw);

    camera.position.set(
      this.current.target.x + this.current.distance * cosP * sinY,
      this.current.target.y + this.current.distance * sinP,
      this.current.target.z + this.current.distance * cosP * cosY
    );
    this.constrainCamera(camera);
    camera.lookAt(this.current.target);
  }

  /** Keep the eye on the lot, above the ground, and out of the house volume. */
  private constrainCamera(camera: THREE.PerspectiveCamera): void {
    // Terrain is 110 across. A fully zoomed-out camera can sit near radius 50,
    // so this only stops the eye leaving the ground plane, not a normal zoom.
    const lot = 52;
    const r = Math.hypot(camera.position.x, camera.position.z);
    if (r > lot) {
      const k = lot / r;
      camera.position.x *= k;
      camera.position.z *= k;
    }
    const minY = 1.85;
    if (camera.position.y < minY) camera.position.y = minY;

    // Croft footprint is about |x|<3.45, |z|<2.25, walls to 2.35, ridge near 4.
    const insideX = Math.abs(camera.position.x) < 3.9;
    const insideZ = Math.abs(camera.position.z) < 2.7;
    if (insideX && insideZ && camera.position.y < 4.4) {
      const dx = camera.position.x - this.current.target.x;
      const dz = camera.position.z - this.current.target.z;
      const len = Math.hypot(dx, dz) || 1;
      const ux = dx / len;
      const uz = dz / len;
      for (let i = 0; i < 24; i++) {
        if (!(Math.abs(camera.position.x) < 3.9 && Math.abs(camera.position.z) < 2.7 && camera.position.y < 4.4)) break;
        camera.position.x += ux * 0.35;
        camera.position.z += uz * 0.35;
      }
      if (Math.abs(camera.position.x) < 3.9 && Math.abs(camera.position.z) < 2.7 && camera.position.y < 4.4) {
        camera.position.y = 4.6;
      }
    }
  }
}
