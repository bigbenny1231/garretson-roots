import * as THREE from "three";
import { MeshoptSimplifier } from "meshoptimizer/meshopt_simplifier.module.js";

type Mode = "auto" | "down" | "up";
type Uniform<T> = { value: T };

export function approach(value: number, target: number, dt: number): number {
  const d = Math.max(0, Math.min(dt, 0.1)) / 0.3;
  return value < target ? Math.min(target, value + d) : Math.max(target, value - d);
}

export function segmentHitsBox(a: THREE.Vector3, b: THREE.Vector3, box: THREE.Box3): boolean {
  let near = 0;
  let far = 1;
  for (let axis = 0; axis < 3; axis++) {
    const start = axis === 0 ? a.x : axis === 1 ? a.y : a.z;
    const end = axis === 0 ? b.x : axis === 1 ? b.y : b.z;
    const min = axis === 0 ? box.min.x : axis === 1 ? box.min.y : box.min.z;
    const max = axis === 0 ? box.max.x : axis === 1 ? box.max.y : box.max.z;
    const delta = end - start;
    if (Math.abs(delta) < 1e-8) {
      if (start < min || start > max) return false;
    } else {
      let u = (min - start) / delta;
      let v = (max - start) / delta;
      if (u > v) { const t = u; u = v; v = t; }
      near = Math.max(near, u);
      far = Math.min(far, v);
      if (near > far) return false;
    }
  }
  return true;
}

const DITHER = "float viewDither = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));";

export type FadeKind = "uniform" | "instance" | "tree";

/** Screen-door fade keeps the original opaque rendering and avoids transparency sorting. */
export function installFade(mat: THREE.Material, kind: FadeKind, uniform?: Uniform<number> | Uniform<number[]>, key = ""): void {
  const previous = mat.onBeforeCompile;
  const previousKey = mat.customProgramCacheKey();
  mat.onBeforeCompile = (shader, renderer) => {
    previous.call(mat, shader, renderer);
    if (kind === "uniform") {
      shader.uniforms.uViewFade = uniform!;
      shader.fragmentShader = shader.fragmentShader.replace("#include <common>", "#include <common>\nuniform float uViewFade;");
    } else {
      if (kind === "tree") shader.uniforms.uTreeViewFade = uniform!;
      const attr = kind === "tree"
        ? "uniform float uTreeViewFade[16];"
        : "uniform float uTreeViewFade[16];";
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", "#include <common>\nattribute float aViewFade;\nvarying float vViewFade;\n" + (kind === "tree" ? attr : ""))
        .replace("#include <begin_vertex>", "#include <begin_vertex>\n" + (kind === "tree"
          ? "vViewFade = uTreeViewFade[int(aViewFade + 0.5)];"
          : "vViewFade = aViewFade;"));
      shader.fragmentShader = shader.fragmentShader.replace("#include <common>", "#include <common>\nvarying float vViewFade;");
    }
    const value = kind === "uniform" ? "uViewFade" : "vViewFade";
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <alphatest_fragment>",
      "#include <alphatest_fragment>\n" + DITHER + "\nif (" + value + " < 0.999 && viewDither >= " + value + ") discard;"
    );
  };
  mat.customProgramCacheKey = () => previousKey + "|view-fade-" + kind + (key ? "-" + key : "");
  mat.needsUpdate = true;
}

function cloneMaterial(m: THREE.Material): THREE.Material {
  const c = m.clone();
  c.onBeforeCompile = m.onBeforeCompile;
  c.customProgramCacheKey = m.customProgramCacheKey;
  return c;
}

export class ObjectFade {
  public visibility = 1;
  public readonly uniform = { value: 1 };
  private records: Array<{ mesh: THREE.Mesh; original: THREE.Material | THREE.Material[]; fade: THREE.Material | THREE.Material[]; shadow: boolean }> | null = null;
  private active = false;

  constructor(public readonly root: THREE.Object3D, initiallyVisible = true) {
    this.visibility = initiallyVisible ? 1 : 0;
  }

  private prepare(): void {
    if (this.records) return;
    this.records = [];
    const clones = new Map<THREE.Material, THREE.Material>();
    const get = (m: THREE.Material) => {
      let c = clones.get(m);
      if (!c) {
        c = cloneMaterial(m);
        installFade(c, "uniform", this.uniform);
        clones.set(m, c);
      }
      return c;
    };
    this.root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh || !mesh.material) return;
      const original = mesh.material;
      this.records!.push({
        mesh,
        original,
        fade: Array.isArray(original) ? original.map(get) : get(original),
        shadow: mesh.castShadow,
      });
    });
  }

  public update(dt: number, show: boolean, immediate = false): void {
    const target = show ? 1 : 0;
    this.visibility = immediate ? target : approach(this.visibility, target, dt);
    this.apply();
  }

  public apply(): void {
    const v = this.visibility;
    this.uniform.value = v * v * (3 - 2 * v);
    this.root.visible = v > 0.001;
    const fading = v > 0.001 && v < 0.999;
    if (fading) this.prepare();
    if (this.records && (fading !== this.active)) {
      for (const r of this.records) {
        r.mesh.material = fading ? r.fade : r.original;
        r.mesh.castShadow = fading ? r.shadow && v > 0.5 : r.shadow;
      }
      this.active = fading;
    }
  }
}

export const INTERIOR_POINTS: THREE.Vector3[] = [
  new THREE.Vector3(0, 0.12, 0),
  new THREE.Vector3(-2.5, 0.12, -1.4),
  new THREE.Vector3(2.5, 0.12, -1.4),
  new THREE.Vector3(-2.5, 0.12, 1.4),
  new THREE.Vector3(2.5, 0.12, 1.4),
  new THREE.Vector3(0, 1.1, 0),
];

export class HouseRoofCutaway {
  private roofs: Array<{
    fade: ObjectFade;
    parts: Array<{ box: THREE.Box3; inverse: THREE.Matrix4 }>;
  }>;
  private chimney: ObjectFade | null = null;
  private chimneyBox = new THREE.Box3();
  private first = true;
  private readonly localA = new THREE.Vector3();
  private readonly localB = new THREE.Vector3();
  private readonly point = new THREE.Vector3();

  constructor(private readonly house: THREE.Group, south: THREE.Group, north: THREE.Group, private readonly ontario: boolean) {
    south.name = "RoofSouth";
    north.name = "RoofNorth";
    house.updateMatrixWorld(true);
    const inverseHouse = house.matrixWorld.clone().invert();
    this.roofs = [south, north].map((roof, i) => {
      const parts: Array<{ box: THREE.Box3; inverse: THREE.Matrix4 }> = [];
      roof.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh) return;
        m.geometry.computeBoundingBox();
        const relative = inverseHouse.clone().multiply(m.matrixWorld);
        parts.push({ box: m.geometry.boundingBox!.clone(), inverse: relative.invert() });
      });
      return { fade: new ObjectFade(roof, i === 1), parts };
    });
    const stack = house.getObjectByName("ChimneyStack");
    if (stack) {
      this.chimney = new ObjectFade(stack);
      this.chimneyBox.setFromObject(stack).applyMatrix4(inverseHouse).expandByScalar(0.12);
      stack.traverse((o) => { o.userData.viewOccluder = "chimney"; });
    }
    for (const roof of [south, north]) roof.traverse((o) => { o.userData.viewOccluder = "roof"; });
  }

  public update(dt: number, mode: Mode, cameraPos: THREE.Vector3): void {
    const cam = this.house.worldToLocal(cameraPos.clone());
    const len = Math.hypot(cam.x, cam.z) || 1;
    const x = cam.x / len;
    const z = cam.z / len;
    let hide = [false, false];

    if (mode === "down") hide = [true, true];
    else if (mode === "auto") {
      hide[0] = z > -0.15;
      hide[1] = z < (this.ontario ? -0.35 : -0.25);
      const gable = Math.abs(x) > Math.abs(z) * 0.85;
      if (gable) hide = [true, true];
      else {
        for (let i = 0; i < 2; i++) {
          if (hide[i]) continue;
          const blocked = this.roofs[i].parts.some((part) => {
            this.localA.copy(cam).applyMatrix4(part.inverse);
            return INTERIOR_POINTS.some((p) => {
              this.localB.copy(p).applyMatrix4(part.inverse);
              return segmentHitsBox(this.localA, this.localB, part.box);
            });
          });
          if (blocked) {
            hide = [true, true];
            break;
          }
        }
      }
    }

    for (let i = 0; i < 2; i++) {
      const roof = this.roofs[i].fade;
      roof.root.position.set(0, 0, 0);
      roof.root.scale.set(1, 1, 1);
      roof.update(dt, !hide[i]);
    }

    if (this.chimney) {
      let block = false;
      if (mode === "down") block = true;
      else if (mode === "auto") {
        block = (x < -0.35 && Math.abs(x) > Math.abs(z) * 0.55)
          || INTERIOR_POINTS.some((p) => segmentHitsBox(cam, this.point.copy(p), this.chimneyBox));
      }
      this.chimney.update(dt, !block, this.first);
    }
    this.first = false;
  }

  public state(): { south: number; north: number; chimney: number } {
    return {
      south: this.roofs[0].fade.visibility,
      north: this.roofs[1].fade.visibility,
      chimney: this.chimney ? this.chimney.visibility : 1,
    };
  }
}

interface TreeSet {
  trees: Array<{ trunk: THREE.Box3; crown: THREE.Box3; visibility: number }>;
  uniform: Uniform<number[]>;
  meshes: THREE.Object3D[];
}

const treeRegistry = new WeakMap<THREE.Object3D, TreeSet>();

export function registerTrees(
  wood: THREE.Mesh,
  leaves: THREE.InstancedMesh[],
  leafTrees: number[][],
  bases: Array<{ x: number; y: number; z: number; scale: number }>
): void {
  const uniform = { value: new Array<number>(16).fill(1) };
  const trees = bases.map((b) => ({
    trunk: new THREE.Box3(new THREE.Vector3(b.x - 0.55, b.y, b.z - 0.55), new THREE.Vector3(b.x + 0.55, b.y + 4.2 * b.scale, b.z + 0.55)),
    crown: new THREE.Box3(),
    visibility: 1,
  }));

  wood.updateMatrixWorld(true);
  installFade(wood.material as THREE.Material, "tree", uniform);
  wood.name = "TreeTrunks";
  wood.userData.viewOccluder = "tree";
  wood.userData.keepSeparate = true;

  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  installFade(depth, "tree", uniform);
  wood.customDepthMaterial = depth;
  const distance = new THREE.MeshDistanceMaterial();
  installFade(distance, "tree", uniform);
  wood.customDistanceMaterial = distance;

  leaves.forEach((im, li) => {
    im.geometry = im.geometry.clone();
    im.geometry.setAttribute("aViewFade", new THREE.InstancedBufferAttribute(new Float32Array(leafTrees[li]), 1));
    im.geometry.userData.treeIds = leafTrees[li];
    installFade(im.material as THREE.Material, "tree", uniform);
    im.name = "TreeLeaves";
    im.userData.viewOccluder = "tree";
    const m = new THREE.Matrix4();
    const box = new THREE.Box3();
    im.geometry.computeBoundingBox();
    for (let i = 0; i < im.count; i++) {
      im.getMatrixAt(i, m);
      m.premultiply(im.matrixWorld);
      box.copy(im.geometry.boundingBox!).applyMatrix4(m);
      trees[leafTrees[li][i]].crown.union(box);
    }
  });

  // Include trunks and branches in the individual tree bounds.
  const pos = wood.geometry.attributes.position;
  const ids = wood.geometry.attributes.aViewFade;
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i).applyMatrix4(wood.matrixWorld);
    const t = trees[ids.getX(i)];
    if (!t) continue;
    t.trunk.expandByPoint(v);
  }

  const set: TreeSet = { trees, uniform, meshes: [wood, ...leaves] };
  treeRegistry.set(wood, set);
}

interface PackedInstances {
  mesh: THREE.InstancedMesh;
  matrices: THREE.Matrix4[];
  colors: THREE.Color[] | null;
  boxes: THREE.Sphere[];
  fades: Float32Array;
  treeIds: number[] | null;
  treeSet: TreeSet | null;
  fadeAttr: THREE.InstancedBufferAttribute | null;
}

interface OutdoorObject {
  root: THREE.Object3D;
  box: THREE.Box3;
  fade: ObjectFade;
}

export class OutdoorViewCutaway {
  private treeSets: TreeSet[] = [];
  private instances: PackedInstances[] = [];
  private objects: OutdoorObject[] = [];
  private lods: Array<{ mesh: THREE.Mesh; high: THREE.BufferGeometry; low: THREE.BufferGeometry }> = [];
  private zoomed = false;
  private first = true;
  private readonly frustum = new THREE.Frustum();
  private readonly projection = new THREE.Matrix4();
  private readonly targets = INTERIOR_POINTS.map((p) => p.clone());
  private readonly tmpSegmentA = new THREE.Vector3();
  private readonly tmpSegmentB = new THREE.Vector3();

  constructor(scene: THREE.Scene, house: THREE.Group, homestead: THREE.Group | null, excluded: THREE.Object3D[], wallCabbages?: unknown) {
    void wallCabbages;
    scene.updateMatrixWorld(true);

    scene.traverse((o) => {
      const set = treeRegistry.get(o);
      if (set) this.treeSets.push(set);
    });

    const roots = [...scene.children, ...(homestead ? homestead.children : [])];
    const skip = new Set<THREE.Object3D>([house, ...excluded]);
    if (homestead) skip.add(homestead);

    const lodCache = new Map<THREE.BufferGeometry, THREE.BufferGeometry | null>();

    for (const root of roots) {
      if (skip.has(root)) continue;
      root.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh) return;

        if ((mesh as THREE.InstancedMesh).isInstancedMesh) {
          const im = mesh as THREE.InstancedMesh;
          if (im.userData.viewOccluder === "tree" || im.userData.viewOccluder === "foliage") {
            this.addInstances(im);
          }
          return;
        }

        if (isIndoor(root)) return;
        const g = mesh.geometry;
        if (!g || !g.index || (g.groups && g.groups.length > 1)) return;
        const tris = g.index.count / 3;
        if (tris < 1200 || !MeshoptSimplifier.supported) return;
        if (mesh.name === "KilmartinTerrain") return;

        if (!lodCache.has(g)) lodCache.set(g, simplifyGeometry(g, tris > 10000 ? 0.28 : 0.4));
        const low = lodCache.get(g);
        if (low) this.lods.push({ mesh, high: g, low });
      });

      if (root.userData.viewOccluder === "tree" || root.userData.viewOccluder === "foliage") continue;
      if ((root as THREE.InstancedMesh).isInstancedMesh || (root as THREE.Sprite).isSprite || (root as THREE.Light).isLight) continue;
      if (!root.userData.outdoorProp && !(homestead && root.parent === homestead && root !== homestead && isHomesteadObject(root))) continue;

      const box = new THREE.Box3().setFromObject(root);
      if (box.isEmpty() || box.max.y < 0.3) continue;
      const size = box.getSize(new THREE.Vector3());
      if (size.x > 16 || size.z > 16) continue;
      root.traverse((o) => { if (!o.userData.viewOccluder) o.userData.viewOccluder = "outdoor"; });
      this.objects.push({ root, box: box.expandByScalar(0.15), fade: new ObjectFade(root) });
    }
  }

  private addInstances(im: THREE.InstancedMesh): void {
    const treeSet = this.treeSets.find((s) => s.meshes.includes(im)) ?? null;
    let treeIds: number[] | null = null;
    if (treeSet) {
      const attr = im.geometry.attributes.aViewFade as THREE.BufferAttribute;
      treeIds = Array.from({ length: im.count }, (_, i) => attr.getX(i));
    }
    const count = im.count;
    const matrices: THREE.Matrix4[] = [];
    const colors: THREE.Color[] | null = im.instanceColor ? [] : null;
    const boxes: THREE.Sphere[] = [];
    im.geometry.computeBoundingSphere();
    const base = im.geometry.boundingSphere!;
    for (let i = 0; i < count; i++) {
      const m = new THREE.Matrix4();
      im.getMatrixAt(i, m);
      matrices.push(m);
      if (colors) {
        const c = new THREE.Color();
        im.getColorAt(i, c);
        colors.push(c);
      }
      const world = im.matrixWorld.clone().multiply(m);
      const sphere = base.clone().applyMatrix4(world);
      boxes.push(sphere);
    }
    let fadeAttr: THREE.InstancedBufferAttribute | null = null;
    if (!treeSet) {
      im.geometry = im.geometry.clone();
      fadeAttr = new THREE.InstancedBufferAttribute(new Float32Array(count).fill(1), 1);
      fadeAttr.setUsage(THREE.DynamicDrawUsage);
      im.geometry.setAttribute("aViewFade", fadeAttr);
      const material = cloneMaterial(im.material as THREE.Material);
      installFade(material, "instance");
      im.material = material;
    }
    this.instances.push({
      mesh: im,
      matrices,
      colors,
      boxes,
      fades: new Float32Array(count).fill(1),
      treeIds,
      treeSet,
      fadeAttr,
    });
  }

  private blocksSphere(cam: THREE.Vector3, s: THREE.Sphere): boolean {
    for (const target of this.targets) {
      this.tmpSegmentA.subVectors(target, cam);
      this.tmpSegmentB.subVectors(s.center, cam);
      const len2 = this.tmpSegmentA.lengthSq();
      if (len2 < 0.0001) continue;
      const t = this.tmpSegmentB.dot(this.tmpSegmentA) / len2;
      if (t <= 0 || t >= 1) continue;
      const dx = this.tmpSegmentB.x - this.tmpSegmentA.x * t;
      const dy = this.tmpSegmentB.y - this.tmpSegmentA.y * t;
      const dz = this.tmpSegmentB.z - this.tmpSegmentA.z * t;
      const r = s.radius * 0.85;
      if (dx * dx + dy * dy + dz * dz < r * r) return true;
    }
    return false;
  }

  public update(dt: number, camera: THREE.PerspectiveCamera, mode: Mode): void {
    camera.updateMatrixWorld();
    const cam = camera.position;
    const enabled = mode !== "up";

    this.projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this.frustum.setFromProjectionMatrix(this.projection);

    const distance = Math.hypot(cam.x, cam.z);
    if (!this.zoomed && distance > 11.5) this.zoomed = true;
    else if (this.zoomed && distance < 10.5) this.zoomed = false;
    for (const lod of this.lods) lod.mesh.geometry = this.zoomed ? lod.low : lod.high;

    for (const set of this.treeSets) {
      set.trees.forEach((tree, i) => {
        let block = false;
        if (enabled) {
          // Check the crown and trunk separately so empty space beside the trunk doesn't hide distant trees.
          for (const p of this.targets) {
            if (segmentHitsBox(cam, p, tree.crown) || segmentHitsBox(cam, p, tree.trunk)) {
              block = true;
              break;
            }
          }
        }
        tree.visibility = this.first ? (block ? 0 : 1) : approach(tree.visibility, block ? 0 : 1, dt);
        const v = tree.visibility;
        set.uniform.value[i] = v * v * (3 - 2 * v);
      });
    }

    for (const obj of this.objects) {
      let block = false;
      if (enabled) {
        for (const p of this.targets) {
          if (segmentHitsBox(cam, p, obj.box)) { block = true; break; }
        }
      }
      obj.fade.update(dt, !block, this.first);
    }

    for (const set of this.instances) {
      let n = 0;
      const im = set.mesh;
      for (let i = 0; i < set.matrices.length; i++) {
        const sphere = set.boxes[i];
        let visible = true;
        let fade = 1;

        if (set.treeSet && set.treeIds) {
          fade = set.treeSet.trees[set.treeIds[i]].visibility;
          if (fade <= 0.001) visible = false;
          // Reduce distant canopy density when zoomed out.
          if (visible && this.zoomed && (i % 3 === 2) && sphere.center.distanceToSquared(cam) > 13 * 13) visible = false;
        } else {
          const block = enabled && sphere.center.y + sphere.radius > 0.25 && this.blocksSphere(cam, sphere);
          set.fades[i] = this.first ? (block ? 0 : 1) : approach(set.fades[i], block ? 0 : 1, dt);
          fade = set.fades[i];
          if (fade <= 0.001) visible = false;
          if (visible && !this.frustum.intersectsSphere(sphere)) visible = false;
          if (visible && this.zoomed) {
            const d2 = sphere.center.distanceToSquared(cam);
            if (d2 > 28 * 28) visible = false;
            else if ((i % 2 === 1) && d2 > 12 * 12) visible = false;
            else if ((i % 4 === 0) && d2 > 20 * 20) visible = false;
          }
        }

        if (!visible) continue;
        im.setMatrixAt(n, set.matrices[i]);
        if (set.colors) im.setColorAt(n, set.colors[i]);
        if (set.fadeAttr) set.fadeAttr.setX(n, fade * fade * (3 - 2 * fade));
        else if (set.treeIds) (im.geometry.attributes.aViewFade as THREE.BufferAttribute).setX(n, set.treeIds[i]);
        n++;
      }
      im.count = n;
      im.instanceMatrix.needsUpdate = true;
      if (im.instanceColor) im.instanceColor.needsUpdate = true;
      if (im.geometry.attributes.aViewFade) (im.geometry.attributes.aViewFade as THREE.BufferAttribute).needsUpdate = true;
      im.boundingSphere = null;
      im.computeBoundingSphere();
      im.boundingBox = null;
    }
    this.first = false;
  }

  public testData(): unknown {
    return this.treeSets.map((s) => ({
      visible: s.trees.map((t) => Number(t.visibility.toFixed(2))),
      trunks: s.trees.map((t) => [t.trunk.min.toArray(), t.trunk.max.toArray()]),
      crowns: s.trees.map((t) => [t.crown.min.toArray(), t.crown.max.toArray()]),
    }));
  }

  public blockers(camera: THREE.Vector3, target: THREE.Vector3): string[] {
    const out: string[] = [];
    for (const set of this.treeSets) {
      set.trees.forEach((t, i) => {
        if (t.visibility > 0.01 && (segmentHitsBox(camera, target, t.crown) || segmentHitsBox(camera, target, t.trunk))) out.push("tree " + i);
      });
    }
    return out;
  }
}

function isIndoor(root: THREE.Object3D): boolean {
  return false && !!root;
}

function isHomesteadObject(root: THREE.Object3D): boolean {
  return root instanceof THREE.Group;
}

function simplifyGeometry(g: THREE.BufferGeometry, ratio: number): THREE.BufferGeometry | null {
  try {
    const p = g.attributes.position;
    const positions = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      positions[i * 3] = p.getX(i);
      positions[i * 3 + 1] = p.getY(i);
      positions[i * 3 + 2] = p.getZ(i);
    }
    const src = g.index!;
    const indices = new Uint32Array(src.count);
    for (let i = 0; i < src.count; i++) indices[i] = src.getX(i);
    const target = Math.max(3, Math.floor(indices.length * ratio / 3) * 3);
    const [simplified] = MeshoptSimplifier.simplify(indices, positions, 3, target, 0.08);
    if (simplified.length >= indices.length * 0.9) return null;
    const low = new THREE.BufferGeometry();
    for (const [name, attr] of Object.entries(g.attributes)) low.setAttribute(name, attr);
    low.setIndex(new THREE.BufferAttribute(simplified, 1));
    g.computeBoundingBox();
    g.computeBoundingSphere();
    low.boundingBox = g.boundingBox!.clone();
    low.boundingSphere = g.boundingSphere!.clone();
    return low;
  } catch {
    return null;
  }
}
