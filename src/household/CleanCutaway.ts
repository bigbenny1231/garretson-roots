import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

export const LOW_WALL_HEIGHT = 0.45;

export interface WallCutawayState {
  name: string;
  scaleY: number;
  state: "up" | "down" | "transition";
  fullVisible: boolean;
  lowVisible: boolean;
  height: number;
}

type Part = THREE.BufferGeometry;

/** Builds separate, unscaled cutaway walls along the four sides of either house. */
export class CleanCutaway {
  public readonly full = new THREE.Group();
  public readonly low = new THREE.Group();
  private readonly cap = new THREE.Group();
  private readonly plane = new THREE.Plane(new THREE.Vector3(0, -1, 0), 100);
  private progress = 0;
  private clipped: Array<{ mesh: THREE.Mesh; original: THREE.Material | THREE.Material[]; cut: THREE.Material | THREE.Material[] }> | null = null;
  private usingCut = false;

  constructor(
    private readonly house: THREE.Group,
    private readonly wall: THREE.Group,
    private readonly fullHeight: number,
    style: "stone" | "log",
    bodyMat: THREE.MeshStandardMaterial,
    capMat: THREE.MeshStandardMaterial,
    chinkMat?: THREE.MeshStandardMaterial
  ) {
    this.full.name = wall.name + "_Full";
    this.low.name = wall.name + "_Low";
    this.cap.name = wall.name + "_LowCap";
    for (const child of [...wall.children]) {
      // Lighting stays active regardless of which wall representation is shown.
      if ((child as THREE.Light).isLight) continue;
      this.full.add(child);
    }
    wall.add(this.full);
    this.low.add(this.cap);
    house.add(this.low);
    this.build(style, bodyMat, capMat, chinkMat);
    this.low.visible = false;
  }

  private build(
    style: "stone" | "log",
    bodyMat: THREE.MeshStandardMaterial,
    capMat: THREE.MeshStandardMaterial,
    chinkMat?: THREE.MeshStandardMaterial
  ): void {
    const name = this.wall.name;
    const alongX = name === "WallNorth" || name === "WallSouth";
    const sign = name === "WallNorth" || name === "WallWest" ? -1 : 1;
    const stone = style === "stone";
    const hx = 3.7;
    const hz = stone ? 2.5 : 2.6;
    const halfT = stone ? 0.27 : 0.16;
    const center = sign * ((alongX ? hz : hx) - (stone ? halfT : 0));

    // North and south walls own the corner squares; east and west walls butt against them.
    let start: number;
    let end: number;
    if (alongX) {
      const outer = hx + (stone ? 0 : halfT);
      start = -outer;
      end = outer;
    } else {
      const inner = hz - (stone ? halfT * 2 : halfT);
      start = -inner;
      end = inner;
    }
    const segments: Array<[number, number]> = name === "WallSouth"
      ? [[start, stone ? 0.85 : 0.86], [stone ? 2.05 : 2.04, end]]
      : [[start, end]];

    this.low.position.set(alongX ? 0 : center, 0, alongX ? center : 0);
    if (!alongX) this.low.rotation.y = -Math.PI / 2;

    const body: Part[] = [];
    const caps: Part[] = [];
    const chinks: Part[] = [];
    const top = LOW_WALL_HEIGHT;
    const capBottom = stone ? 0.35 : 0.395;

    // Match the texel density of the standing walls instead of stretching a full texture over a short wall.
    const uvStone = (geo: THREE.BufferGeometry) => {
      const p = geo.attributes.position;
      const n = geo.attributes.normal;
      const uv = geo.attributes.uv;
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
        if (Math.abs(n.getY(i)) > 0.5) {
          uv.setXY(i, x / 5.0, z / 2.35 + 0.31);
        } else if (Math.abs(n.getX(i)) > 0.5) {
          uv.setXY(i, z / 5.0, y / 2.35);
        } else {
          uv.setXY(i, (x + (alongX ? 3.7 : 2.5)) / (alongX ? 7.4 : 5.0), y / 2.35);
        }
      }
    };
    const uvWood = (geo: THREE.BufferGeometry) => {
      const p = geo.attributes.position;
      const n = geo.attributes.normal;
      const uv = geo.attributes.uv;
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
        uv.setXY(i, x / 3.0, Math.abs(n.getY(i)) > 0.5 ? z : y);
      }
    };

    const box = (list: Part[], a: number, b: number, y0: number, y1: number, width: number, wood = false) => {
      if (b - a <= 0) return;
      const g = new THREE.BoxGeometry(b - a, y1 - y0, width);
      g.translate((a + b) / 2, (y0 + y1) / 2, 0);
      if (wood) uvWood(g); else uvStone(g);
      list.push(g);
    };

    // Closed extrusion of a log cross-section, truncated flat beneath the top cap.
    const log = (a: number, b: number, cy: number, ry: number, rz: number) => {
      const profile: THREE.Vector2[] = [];
      const steps = 12;
      for (let i = 0; i < steps; i++) {
        const ang = (i / steps) * Math.PI * 2;
        profile.push(new THREE.Vector2(Math.cos(ang) * rz, Math.min(capBottom + 0.01, cy + Math.sin(ang) * ry)));
      }
      const positions: number[] = [];
      const normals: number[] = [];
      const uvs: number[] = [];
      const tri = (v0: number[], v1: number[], v2: number[], nn: number[][], t: number[][]) => {
        positions.push(...v0, ...v2, ...v1);
        normals.push(...nn[0], ...nn[2], ...nn[1]);
        uvs.push(...t[0], ...t[2], ...t[1]);
      };
      const point = (x: number, i: number) => [x, profile[i % steps].y, profile[i % steps].x];
      const norm = (i: number) => {
        const ang = ((i % steps) / steps) * Math.PI * 2;
        const v = new THREE.Vector3(0, Math.sin(ang), Math.cos(ang)).normalize();
        if (profile[i % steps].y >= capBottom + 0.0099 && Math.sin(ang) > 0.5) return [0, 1, 0];
        return v.toArray();
      };
      for (let i = 0; i < steps; i++) {
        const j = i + 1;
        const u0 = i / steps, u1 = j / steps;
        const va = a / 3.2, vb = b / 3.2;
        // Profile angle runs from +Z toward +Y; this winding faces outward.
        tri(point(a, i), point(a, j), point(b, j), [norm(i), norm(j), norm(j)], [[u0, va], [u1, va], [u1, vb]]);
        tri(point(a, i), point(b, j), point(b, i), [norm(i), norm(j), norm(i)], [[u0, va], [u1, vb], [u0, vb]]);
        const ca = [a, cy, 0], cb = [b, cy, 0];
        tri(ca, point(a, j), point(a, i), [[-1, 0, 0], [-1, 0, 0], [-1, 0, 0]],
          [[0.5, 0.5], [0.5 + profile[j % steps].x, 0.5 + (profile[j % steps].y - cy)], [0.5 + profile[i].x, 0.5 + (profile[i].y - cy)]]);
        tri(cb, point(b, i), point(b, j), [[1, 0, 0], [1, 0, 0], [1, 0, 0]],
          [[0.5, 0.5], [0.5 + profile[i].x, 0.5 + (profile[i].y - cy)], [0.5 + profile[j % steps].x, 0.5 + (profile[j % steps].y - cy)]]);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
      g.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
      g.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
      body.push(g);
    };

    for (const [a, b] of segments) {
      if (stone) {
        box(body, a, b, -0.08, capBottom, halfT * 2);
        // Flat capstone course. A continuous recessed mortar bed keeps the narrow joints closed.
        box(caps, a, b, capBottom, top - 0.012, halfT * 2 - 0.012);
        const count = Math.max(1, Math.round((b - a) / 0.92));
        const step = (b - a) / count;
        for (let i = 0; i < count; i++) {
          const ca = a + i * step + (i === 0 ? 0 : 0.004);
          const cb = a + (i + 1) * step - (i === count - 1 ? 0 : 0.004);
          box(caps, ca, cb, capBottom, top, halfT * 2);
        }
      } else {
        // Close any corner seam by bedding the logs slightly into the adjoining north/south wall.
        const ba = !alongX ? a - 0.10 : a;
        const bb = !alongX ? b + 0.10 : b;
        box(chinks, ba, bb, -0.08, capBottom + 0.01, halfT * 2 - 0.055, true);
        log(ba, bb, 0.075, 0.17, halfT);
        log(ba, bb, 0.315, 0.155, halfT);
        box(caps, a, b, capBottom, top, halfT * 2, true);
      }
    }

    const add = (parent: THREE.Group, list: Part[], mat: THREE.Material, suffix: string) => {
      if (!list.length) return;
      const prepared = list.map((g) => {
        const n = g.index ? g.toNonIndexed() : g;
        n.clearGroups();
        return n;
      });
      const merged = mergeGeometries(prepared, false);
      if (!merged) throw new Error("Could not merge cutaway wall " + name);
      const mesh = new THREE.Mesh(merged, mat);
      mesh.name = name + "_" + suffix;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      parent.add(mesh);
      prepared.forEach((g) => g.dispose());
    };
    add(this.low, body, bodyMat, "LowBody");
    if (chinkMat) add(this.low, chinks, chinkMat, "LowChinking");
    add(this.cap, caps, capMat, "LowCapstone");
  }

  private prepareClipping(): void {
    if (this.clipped) return;
    const clones = new Map<THREE.Material, THREE.Material>();
    const cut = (m: THREE.Material): THREE.Material => {
      let c = clones.get(m);
      if (!c) {
        c = m.clone();
        c.onBeforeCompile = m.onBeforeCompile;
        c.customProgramCacheKey = m.customProgramCacheKey;
        c.clippingPlanes = [this.plane];
        c.clipShadows = true;
        clones.set(m, c);
      }
      return c;
    };
    this.clipped = [];
    this.full.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh || !mesh.material) return;
      const original = mesh.material;
      this.clipped!.push({
        mesh,
        original,
        cut: Array.isArray(original) ? original.map(cut) : cut(original),
      });
    });
  }

  private setClipping(on: boolean): void {
    if (on) this.prepareClipping();
    if (this.usingCut === on || !this.clipped) return;
    for (const item of this.clipped) item.mesh.material = on ? item.cut : item.original;
    this.usingCut = on;
  }

  /** Returns a logical height ratio for compatibility with existing cutaway diagnostics. */
  public update(dt: number, lowered: boolean): void {
    const target = lowered ? 1 : 0;
    const delta = Math.max(0, Math.min(dt, 0.1)) / 0.3;
    if (this.progress < target) this.progress = Math.min(target, this.progress + delta);
    else if (this.progress > target) this.progress = Math.max(target, this.progress - delta);
    this.wall.scale.y = 1;

    if (this.progress === 0) {
      this.setClipping(false);
      this.full.visible = true;
      this.low.visible = false;
      this.cap.position.y = 0;
    } else if (this.progress === 1) {
      this.full.visible = false;
      this.low.visible = true;
      this.cap.position.y = 0;
      for (const ch of this.low.children) ch.visible = true;
    } else {
      const e = this.progress * this.progress * (3 - 2 * this.progress);
      const cutTop = THREE.MathUtils.lerp(this.fullHeight, LOW_WALL_HEIGHT, e);
      this.setClipping(true);
      const worldY = this.house.getWorldPosition(new THREE.Vector3()).y;
      // Cut just below the moving cap's top so the closed cap covers the opening.
      this.plane.constant = worldY + cutTop - 0.015;
      this.full.visible = true;
      this.low.visible = true;
      for (const ch of this.low.children) ch.visible = ch === this.cap;
      this.cap.position.y = cutTop - LOW_WALL_HEIGHT;
    }
  }

  public get ratio(): number {
    return 1 - this.progress * 0.84;
  }

  public state(): WallCutawayState {
    const state = this.progress === 0 ? "up" : this.progress === 1 ? "down" : "transition";
    return {
      name: this.wall.name,
      scaleY: this.ratio,
      state,
      fullVisible: this.wall.visible && this.full.visible,
      lowVisible: this.low.visible,
      height: state === "down" ? LOW_WALL_HEIGHT : state === "up" ? this.fullHeight : LOW_WALL_HEIGHT + this.cap.position.y,
    };
  }
}

export function makeCutawayCapMaterial(base: THREE.MeshStandardMaterial, color: string): THREE.MeshStandardMaterial {
  const m = base.clone();
  m.color = new THREE.Color(color);
  m.normalScale = base.normalScale.clone().multiplyScalar(0.45);
  return m;
}
