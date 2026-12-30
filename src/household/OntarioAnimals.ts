import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import * as SkeletonUtils from "three/examples/jsm/utils/SkeletonUtils.js";
import { upgradeAnimalShading } from "./VisualBarHelpers";

interface RiggedAnimal {
  root: THREE.Group;
  kind: "cow" | "horse" | "dog";
  mixer: THREE.AnimationMixer;
  idleAction: THREE.AnimationAction | null;
  eatAction: THREE.AnimationAction | null;
  walkAction: THREE.AnimationAction | null;
  activeAnim: "idle" | "eat" | "walk";
  home: THREE.Vector2;
  radius: number;
  target: THREE.Vector2;
  speed: number;
  waitTimer: number;
  phase: number;
  facingYaw: number;
}

function makeBlobShadowMat(): THREE.MeshBasicMaterial {
  const c = document.createElement("canvas");
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext("2d")!;
  const g = ctx.createRadialGradient(32, 32, 4, 32, 32, 30);
  g.addColorStop(0, "rgba(12, 14, 16, 0.44)");
  g.addColorStop(0.6, "rgba(12, 14, 16, 0.16)");
  g.addColorStop(1, "rgba(12, 14, 16, 0.0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  return new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false });
}

export class OntarioAnimals {
  public readonly group = new THREE.Group();
  private agents: RiggedAnimal[] = [];
  private rngState = 1852;
  private shadowMat: THREE.MeshBasicMaterial;
  private getGroundY: (x: number, z: number) => number;

  constructor(getGroundY: (x: number, z: number) => number) {
    this.group.name = "OntarioRiggedAnimals";
    this.getGroundY = getGroundY;
    this.shadowMat = makeBlobShadowMat();
  }

  public async loadModels(mediaBase: string): Promise<void> {
    const loader = new GLTFLoader();
    const cc0 = mediaBase + "cc0/";
    const loadSafe = (f: string) => loader.loadAsync(cc0 + f).catch(() => null);

    const [cowGltf, horseGltf, dogGltf] = await Promise.all([
      loadSafe("Cow.glb"),
      loadSafe("Horse.glb"),
      loadSafe("Husky.glb"),
    ]);

    const spawn = (
      kind: "cow" | "horse" | "dog",
      gltf: any,
      hx: number,
      hz: number,
      targetHeight: number,
      radius: number,
      speed: number,
      shadowW: number,
      shadowL: number,
      yaw: number,
      phase: number
    ) => {
      if (!gltf) return;
      const root = new THREE.Group();
      const model = SkeletonUtils.clone(gltf.scene) as THREE.Group;
      upgradeAnimalShading(model, kind);
      model.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(model);
      const sz = box.getSize(new THREE.Vector3());
      model.scale.setScalar(targetHeight / Math.max(0.1, sz.y));
      model.updateMatrixWorld(true);
      const b2 = new THREE.Box3().setFromObject(model);
      model.position.y = -b2.min.y;

      model.traverse((o) => {
        if ((o as THREE.Mesh).isMesh) {
          const m = o as THREE.Mesh;
          m.castShadow = true;
          m.receiveShadow = true;
          m.frustumCulled = false;
          const mats = Array.isArray(m.material) ? m.material : [m.material];
          for (const mat of mats) {
            if (mat && "roughness" in mat) {
              const std = mat as THREE.MeshStandardMaterial;
              std.roughness = Math.max(0.72, std.roughness ?? 0.85);
              std.envMapIntensity = 0.78;
            }
          }
        }
      });
      root.add(model);

      const sh = new THREE.Mesh(new THREE.PlaneGeometry(shadowW, shadowL), this.shadowMat);
      sh.rotation.x = -Math.PI / 2;
      sh.position.y = 0.025;
      root.add(sh);

      root.position.set(hx, this.getGroundY(hx, hz), hz);
      root.rotation.y = yaw;
      this.group.add(root);

      const mixer = new THREE.AnimationMixer(model);
      const clips: THREE.AnimationClip[] = gltf.animations || [];
      const findClip = (re: RegExp) => clips.find((c) => re.test(c.name)) || null;
      const idleClip = findClip(/^Idle$/i) || findClip(/Idle/i) || clips[0] || null;
      const eatClip = findClip(/^Eating$/i) || findClip(/Eating/i) || idleClip;
      const walkClip = findClip(/^Walk$/i) || findClip(/Walk/i) || idleClip;

      const idleAction = idleClip ? mixer.clipAction(idleClip) : null;
      const eatAction = eatClip ? mixer.clipAction(eatClip) : null;
      const walkAction = walkClip ? mixer.clipAction(walkClip) : null;
      const startAct = kind === "dog" ? idleAction : eatAction || idleAction;
      if (startAct) startAct.play();

      this.agents.push({
        root,
        kind,
        mixer,
        idleAction,
        eatAction,
        walkAction,
        activeAnim: kind === "dog" ? "idle" : "eat",
        home: new THREE.Vector2(hx, hz),
        radius,
        target: new THREE.Vector2(hx, hz),
        speed,
        waitTimer: 1.6 + phase * 1.1,
        phase,
        facingYaw: yaw,
      });
    };

    // 2 CC0 Rigged Dairy Cows in the foreground/pasture
    spawn("cow", cowGltf, 4.4, 5.4, 1.48, 2.2, 0.56, 1.5, 2.1, -0.75, 0.3);
    spawn("cow", cowGltf, 6.2, 3.8, 1.42, 2.4, 0.52, 1.45, 2.0, -1.3, 1.7);

    // 1 CC0 Rigged Pioneer Workhorse near the log barn & split-rail fence
    spawn("horse", horseGltf, 8.2, 1.4, 1.82, 2.3, 0.78, 1.4, 2.3, -1.65, 0.9);

    // 1 CC0 Rigged Farm Dog near the cabin doorway & John Kennedy
    spawn("dog", dogGltf, 2.9, 3.9, 0.82, 2.1, 1.05, 0.85, 1.15, -0.45, 0.5);
  }

  private switchAnim(a: RiggedAnimal, next: "idle" | "eat" | "walk"): void {
    if (a.activeAnim === next) return;
    const map = { idle: a.idleAction, eat: a.eatAction, walk: a.walkAction };
    const from = map[a.activeAnim];
    const to = map[next] || a.idleAction;
    a.activeAnim = next;
    if (to && to !== from) {
      to.reset().fadeIn(0.25).play();
      if (from) from.fadeOut(0.25);
    }
  }

  private nextRand(): number {
    this.rngState = (this.rngState * 1664525 + 1013904223) >>> 0;
    return this.rngState / 4294967296;
  }

  public update(dt: number, _elapsed: number, getGroundY: (x: number, z: number) => number): void {
    for (const a of this.agents) {
      a.mixer.update(dt);

      const dx = a.target.x - a.root.position.x;
      const dz = a.target.y - a.root.position.z;
      const dist = Math.hypot(dx, dz);

      if (dist > 0.18) {
        const step = Math.min(dist, a.speed * dt);
        a.root.position.x += (dx / dist) * step;
        a.root.position.z += (dz / dist) * step;
        a.root.position.y = getGroundY(a.root.position.x, a.root.position.z);

        let diff = Math.atan2(dx, dz) - a.facingYaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        a.facingYaw += diff * Math.min(1, dt * 5.0);
        a.root.rotation.y = a.facingYaw;
        this.switchAnim(a, "walk");
      } else {
        this.switchAnim(a, a.kind === "dog" ? "idle" : "eat");
        a.waitTimer -= dt;
        if (a.waitTimer <= 0) {
          const angle = this.nextRand() * Math.PI * 2;
          const r = 0.6 + this.nextRand() * a.radius;
          a.target.set(a.home.x + Math.cos(angle) * r, a.home.y + Math.sin(angle) * r);
          a.waitTimer = 3.0 + this.nextRand() * 4.0;
        }
      }
    }
  }
}
