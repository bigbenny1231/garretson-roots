import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";

interface AnimalAgent {
  root: THREE.Group;
  modelWrap: THREE.Group;
  kind: "sheep" | "collie" | "hen";
  home: THREE.Vector2;
  radius: number;
  target: THREE.Vector2;
  speed: number;
  waitTimer: number;
  phase: number;
  facingYaw: number;
  baseYOffset: number;
}

function makeBlobShadowMat(): THREE.MeshBasicMaterial {
  const c = document.createElement("canvas");
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext("2d")!;
  const g = ctx.createRadialGradient(32, 32, 4, 32, 32, 30);
  g.addColorStop(0, "rgba(12, 14, 16, 0.46)");
  g.addColorStop(0.6, "rgba(12, 14, 16, 0.18)");
  g.addColorStop(1, "rgba(12, 14, 16, 0.0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  return new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false });
}

function normalizeModel(scene: THREE.Group, targetHeight: number): THREE.Group {
  const clone = scene.clone(true);
  clone.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(clone);
  const size = box.getSize(new THREE.Vector3());
  const scale = targetHeight / Math.max(0.05, size.y);
  clone.scale.setScalar(scale);
  clone.updateMatrixWorld(true);
  const b2 = new THREE.Box3().setFromObject(clone);
  const c2 = b2.getCenter(new THREE.Vector3());
  clone.position.set(-c2.x, -b2.min.y, -c2.z);
  clone.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) {
      const m = o as THREE.Mesh;
      m.castShadow = true;
      m.receiveShadow = true;
      const mats = Array.isArray(m.material) ? m.material : [m.material];
      for (const mat of mats) {
        if (mat && "envMapIntensity" in mat) {
          (mat as THREE.MeshStandardMaterial).envMapIntensity = 0.85;
        }
      }
    }
  });
  return clone;
}

export class DioramaAnimals {
  public readonly group = new THREE.Group();
  private agents: AnimalAgent[] = [];
  private rngState = 1841;
  private shadowMat: THREE.MeshBasicMaterial;
  private getGroundY: (x: number, z: number) => number;

  constructor(getGroundY: (x: number, z: number) => number) {
    this.group.name = "DioramaAnimals";
    this.getGroundY = getGroundY;
    this.shadowMat = makeBlobShadowMat();
  }

  public async loadModels(mediaBase: string): Promise<void> {
    const loader = new GLTFLoader();
    const fal = mediaBase + "fal/";
    const loadSafe = (f: string) => loader.loadAsync(fal + f).catch(() => null);

    const [sheepGltf, collieGltf, henGltf] = await Promise.all([
      loadSafe("sheep_blackface.glb"),
      loadSafe("collie_dog.glb"),
      loadSafe("hen_chicken.glb"),
    ]);

    const spawn = (
      kind: "sheep" | "collie" | "hen",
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
      const modelWrap = new THREE.Group();
      modelWrap.add(normalizeModel(gltf.scene, targetHeight));
      root.add(modelWrap);

      const sh = new THREE.Mesh(new THREE.PlaneGeometry(shadowW, shadowL), this.shadowMat);
      sh.rotation.x = -Math.PI / 2;
      sh.position.y = 0.025;
      root.add(sh);

      root.position.set(hx, this.getGroundY(hx, hz), hz);
      root.rotation.y = yaw;
      this.group.add(root);

      this.agents.push({
        root,
        modelWrap,
        kind,
        home: new THREE.Vector2(hx, hz),
        radius,
        target: new THREE.Vector2(hx, hz),
        speed,
        waitTimer: 1.8 + phase * 0.9,
        phase,
        facingYaw: yaw,
        baseYOffset: 0,
      });
    };

    // 3 Scottish Blackface Sheep in foreground-right pasture (framed like Concept Image 1!)
    spawn("sheep", sheepGltf, 3.8, 5.4, 0.94, 1.8, 0.48, 1.15, 1.35, -0.85, 0.2);
    spawn("sheep", sheepGltf, 5.1, 4.3, 0.90, 2.0, 0.46, 1.1, 1.3, -1.2, 1.6);
    spawn("sheep", sheepGltf, 2.5, 6.4, 0.88, 1.7, 0.45, 1.05, 1.25, -0.5, 2.9);

    // 1 Border Collie right beside the croft doorway & Dugald (matching Concept Image 1!)
    spawn("collie", collieGltf, 2.95, 3.65, 0.72, 1.9, 0.95, 0.85, 1.0, -0.55, 0.7);

    // 2 Speckled Hens near kailyard
    spawn("hen", henGltf, -4.4, 4.3, 0.42, 1.4, 0.58, 0.45, 0.45, 0.9, 1.1);
    spawn("hen", henGltf, -5.2, 5.1, 0.39, 1.4, 0.55, 0.42, 0.42, 2.2, 2.4);
  }

  private nextRand(): number {
    this.rngState = (this.rngState * 1664525 + 1013904223) >>> 0;
    return this.rngState / 4294967296;
  }

  public update(dt: number, elapsed: number, getGroundY: (x: number, z: number) => number): void {
    for (const a of this.agents) {
      const dx = a.target.x - a.root.position.x;
      const dz = a.target.y - a.root.position.z;
      const dist = Math.hypot(dx, dz);

      if (dist > 0.14) {
        const step = Math.min(dist, a.speed * dt);
        a.root.position.x += (dx / dist) * step;
        a.root.position.z += (dz / dist) * step;
        a.root.position.y = getGroundY(a.root.position.x, a.root.position.z);

        const targetYaw = Math.atan2(dx, dz);
        let diff = targetYaw - a.facingYaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        a.facingYaw += diff * Math.min(1, dt * 5.5);
        a.root.rotation.y = a.facingYaw;

        // Natural lively gait bob + slight roll
        const freq = a.kind === "hen" ? 13 : a.kind === "collie" ? 10 : 7.5;
        const amp = a.kind === "hen" ? 0.032 : 0.042;
        a.modelWrap.position.y = Math.abs(Math.sin(elapsed * freq + a.phase)) * amp;
        a.modelWrap.rotation.z = Math.sin(elapsed * freq + a.phase) * 0.055;
        a.modelWrap.rotation.x = 0.03;
      } else {
        a.modelWrap.position.y *= 0.85;
        a.modelWrap.rotation.z *= 0.85;
        // Grazing / pecking / alert breathing idle
        if (a.kind === "sheep") {
          a.modelWrap.rotation.x = 0.1 + Math.sin(elapsed * 2.1 + a.phase) * 0.06;
        } else if (a.kind === "hen") {
          const peck = Math.max(0, Math.sin(elapsed * 4.8 + a.phase));
          a.modelWrap.rotation.x = peck * 0.34;
        } else {
          a.modelWrap.rotation.x = Math.sin(elapsed * 2.5 + a.phase) * 0.03;
          a.modelWrap.rotation.y = Math.sin(elapsed * 1.4 + a.phase) * 0.14;
        }
        a.waitTimer -= dt;
        if (a.waitTimer <= 0) {
          const angle = this.nextRand() * Math.PI * 2;
          const r = this.nextRand() * a.radius;
          a.target.set(a.home.x + Math.cos(angle) * r, a.home.y + Math.sin(angle) * r);
          a.waitTimer = 2.6 + this.nextRand() * 4.0;
        }
      }
    }
  }
}
