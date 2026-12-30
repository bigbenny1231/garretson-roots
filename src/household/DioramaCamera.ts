import * as THREE from "three";

export interface DioramaCameraState {
  target: THREE.Vector3;
  yaw: number;      // radians around Y
  pitch: number;    // radians above horizon (0.30..1.18)
  distance: number; // meters from target (7..34)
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
 * Touch-first Sims-style diorama camera:
 * - One-finger drag: orbit smoothly around target (shift+drag or right-click on desktop pans)
 * - Two-finger pinch: zoom in/out
 * - Two-finger drag: pan target across the glen
 * - Quick tap (<12px movement, <320ms): fires onTap for character selection / walk-to-ground
 * - Fully testable via direct pointer methods or synthetic PointerEvents.
 */
export class DioramaCamera {
  public readonly current: DioramaCameraState;
  public readonly desired: DioramaCameraState;

  public minPitch = 0.28;   // ~16 deg
  public maxPitch = 1.16;   // ~66 deg
  public minDist = 7.2;
  public maxDist = 32.0;
  public boundsRadius = 18.0;
  public orbitSpeed = 0.0068;
  public panSpeed = 0.014;
  public damping = 9.5;
  public tapMaxDistPx = 12;
  public tapMaxDurationMs = 340;

  private pointers = new Map<number, PointerSample>();
  private lastPinchDist = 0;
  private lastMidX = 0;
  private lastMidY = 0;
  private gestureMoved = false;
  private el: HTMLElement | null = null;
  private onTapCb: ((ev: TapEvent) => void) | null = null;
  private boundHandlers: Array<[string, EventListener]> = [];

  constructor(initial?: Partial<{ target: [number, number, number]; yaw: number; pitch: number; distance: number }>) {
    const t = initial?.target ?? [0, 0.9, 0];
    const yaw = initial?.yaw ?? 0.56;
    const pitch = initial?.pitch ?? 0.54;
    const distance = initial?.distance ?? 15.6;

    this.current = {
      target: new THREE.Vector3(t[0], t[1], t[2]),
      yaw,
      pitch,
      distance,
    };
    this.desired = {
      target: new THREE.Vector3(t[0], t[1], t[2]),
      yaw,
      pitch,
      distance,
    };
  }

  public attach(el: HTMLElement, onTap: (ev: TapEvent) => void): void {
    this.detach();
    this.el = el;
    this.onTapCb = onTap;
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
      for (const [name, fn] of this.boundHandlers) {
        this.el.removeEventListener(name, fn);
      }
    }
    this.boundHandlers = [];
    this.pointers.clear();
    this.el = null;
  }

  public setImmediate(state: Partial<{ target: [number, number, number]; yaw: number; pitch: number; distance: number }>): void {
    if (state.target) {
      this.current.target.set(state.target[0], state.target[1], state.target[2]);
      this.desired.target.set(state.target[0], state.target[1], state.target[2]);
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

  public handlePointerDown(e: { pointerId: number; clientX: number; clientY: number; button?: number; shiftKey?: boolean; timeStamp?: number }): void {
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
      this.lastMidX = (a.x + b.x) * 0.5;
      this.lastMidY = (a.y + b.y) * 0.5;
    }
  }

  public handlePointerMove(e: { pointerId: number; clientX: number; clientY: number; buttons?: number; shiftKey?: boolean }): void {
    const prev = this.pointers.get(e.pointerId);
    if (!prev) return;

    const dx = e.clientX - prev.x;
    const dy = e.clientY - prev.y;
    prev.x = e.clientX;
    prev.y = e.clientY;

    if (Math.hypot(e.clientX - prev.startX, e.clientY - prev.startY) > this.tapMaxDistPx) {
      this.gestureMoved = true;
    }

    if (this.pointers.size === 1) {
      const isPan = Boolean(e.shiftKey) || (e.buttons !== undefined && (e.buttons & 2) !== 0);
      if (isPan) {
        this.panByPixels(dx, dy);
      } else {
        this.desired.yaw -= dx * this.orbitSpeed;
        this.desired.pitch = THREE.MathUtils.clamp(
          this.desired.pitch + dy * this.orbitSpeed * 0.85,
          this.minPitch,
          this.maxPitch
        );
      }
    } else if (this.pointers.size >= 2) {
      const [a, b] = Array.from(this.pointers.values());
      const dist = Math.hypot(b.x - a.x, b.y - a.y);
      const midX = (a.x + b.x) * 0.5;
      const midY = (a.y + b.y) * 0.5;

      if (this.lastPinchDist > 1) {
        const ratio = this.lastPinchDist / Math.max(1, dist);
        this.desired.distance = THREE.MathUtils.clamp(
          this.desired.distance * ratio,
          this.minDist,
          this.maxDist
        );
      }
      this.panByPixels(midX - this.lastMidX, midY - this.lastMidY);

      this.lastPinchDist = dist;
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
      if (moved <= this.tapMaxDistPx && dt <= this.tapMaxDurationMs && this.onTapCb) {
        const rect = this.el ? this.el.getBoundingClientRect() : { left: 0, top: 0, width: 390, height: 844 };
        const ndcX = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
        const ndcY = -(((e.clientY - rect.top) / Math.max(1, rect.height)) * 2 - 1);
        this.onTapCb({ clientX: e.clientX, clientY: e.clientY, ndcX, ndcY });
      }
    }
  }

  public handleWheel(e: { deltaY: number; preventDefault?: () => void }): void {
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
    // Right vector in XZ plane: (cosY, 0, -sinY)
    // Forward vector in XZ plane: (-sinY, 0, -cosY)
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
    const alpha = 1 - Math.exp(-this.damping * Math.min(dt, 0.1));
    this.current.target.lerp(this.desired.target, alpha);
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
    camera.lookAt(this.current.target);
  }
}
