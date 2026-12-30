import * as THREE from "three";

interface AnimalAgent {
  root: THREE.Group;
  kind: "sheep" | "collie" | "hen";
  legs: THREE.Object3D[];
  head: THREE.Object3D;
  tail?: THREE.Object3D;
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
  g.addColorStop(0, "rgba(10, 12, 14, 0.52)");
  g.addColorStop(0.6, "rgba(10, 12, 14, 0.22)");
  g.addColorStop(1, "rgba(10, 12, 14, 0.0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  return new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false });
}

export class DioramaAnimals {
  public readonly group = new THREE.Group();
  private agents: AnimalAgent[] = [];
  private rngState = 1841;

  constructor(getGroundY: (x: number, z: number) => number) {
    this.group.name = "DioramaAnimals";
    const shadowMat = makeBlobShadowMat();

    // Shared stylized PBR materials (keeps draw calls & material switches low)
    const woolMat = new THREE.MeshStandardMaterial({ color: "#ddd4c2", roughness: 0.96 });
    const darkFaceMat = new THREE.MeshStandardMaterial({ color: "#2b2826", roughness: 0.88 });
    const hornMat = new THREE.MeshStandardMaterial({ color: "#9c8b6e", roughness: 0.72 });
    const collieBlack = new THREE.MeshStandardMaterial({ color: "#1f1e22", roughness: 0.86 });
    const collieWhite = new THREE.MeshStandardMaterial({ color: "#ece6da", roughness: 0.9 });
    const henRusset = new THREE.MeshStandardMaterial({ color: "#8c4a2b", roughness: 0.88 });
    const henCream = new THREE.MeshStandardMaterial({ color: "#d5bc93", roughness: 0.9 });
    const combRed = new THREE.MeshStandardMaterial({ color: "#b63428", roughness: 0.75 });
    const beakGold = new THREE.MeshStandardMaterial({ color: "#d9a244", roughness: 0.7 });

    // 1. Four Highland Blackface Sheep near front-right meadow & stone dyke
    const sheepHomes: Array<[number, number]> = [
      [5.6, 5.4],
      [6.9, 4.1],
      [4.5, 6.8],
      [7.8, 6.0],
    ];
    for (let i = 0; i < sheepHomes.length; i++) {
      const [hx, hz] = sheepHomes[i];
      const root = new THREE.Group();

      const body = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.52, 0.96), woolMat);
      body.position.set(0, 0.58, 0);
      body.castShadow = true;
      root.add(body);

      const fleece = new THREE.Mesh(new THREE.DodecahedronGeometry(0.38, 1), woolMat);
      fleece.scale.set(0.95, 0.82, 1.35);
      fleece.position.set(0, 0.62, -0.02);
      fleece.castShadow = true;
      root.add(fleece);

      const head = new THREE.Group();
      head.position.set(0, 0.68, 0.52);
      const skull = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.25, 0.36), darkFaceMat);
      skull.position.set(0, 0, 0.12);
      skull.castShadow = true;
      head.add(skull);
      for (const side of [-1, 1]) {
        const ear = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.06, 0.08), darkFaceMat);
        ear.position.set(side * 0.16, 0.06, 0.02);
        ear.rotation.z = -side * 0.35;
        head.add(ear);
        const horn = new THREE.Mesh(new THREE.TorusGeometry(0.085, 0.024, 5, 8, Math.PI * 1.3), hornMat);
        horn.position.set(side * 0.13, 0.09, 0.05);
        horn.rotation.y = side * Math.PI * 0.5;
        head.add(horn);
      }
      root.add(head);

      const legs: THREE.Object3D[] = [];
      for (const [lx, lz] of [[-0.19, 0.32], [0.19, 0.32], [-0.19, -0.32], [0.19, -0.32]]) {
        const pivot = new THREE.Group();
        pivot.position.set(lx, 0.38, lz);
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.038, 0.4, 6), darkFaceMat);
        leg.position.y = -0.18;
        leg.castShadow = true;
        pivot.add(leg);
        root.add(pivot);
        legs.push(pivot);
      }

      const sh = new THREE.Mesh(new THREE.PlaneGeometry(1.15, 1.35), shadowMat);
      sh.rotation.x = -Math.PI / 2;
      sh.position.y = 0.03;
      root.add(sh);

      root.position.set(hx, getGroundY(hx, hz), hz);
      root.rotation.y = i * 1.4 + 0.5;
      this.group.add(root);
      this.agents.push({
        root,
        kind: "sheep",
        legs,
        head,
        home: new THREE.Vector2(hx, hz),
        radius: 2.3,
        target: new THREE.Vector2(hx, hz),
        speed: 0.52,
        waitTimer: 1.5 + i * 1.1,
        phase: i * 1.7,
        facingYaw: root.rotation.y,
      });
    }

    // 2. Border Collie near croft doorway (like Concept Image 1!)
    {
      const hx = 3.1;
      const hz = 4.2;
      const root = new THREE.Group();

      const torso = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.32, 0.72), collieBlack);
      torso.position.set(0, 0.46, 0);
      torso.castShadow = true;
      root.add(torso);

      const ruff = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.34, 0.24), collieWhite);
      ruff.position.set(0, 0.48, 0.28);
      root.add(ruff);

      const head = new THREE.Group();
      head.position.set(0, 0.62, 0.4);
      const skull = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.21, 0.26), collieBlack);
      skull.position.set(0, 0.04, 0.06);
      head.add(skull);
      const snout = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.11, 0.18), collieWhite);
      snout.position.set(0, 0.0, 0.22);
      head.add(snout);
      for (const side of [-1, 1]) {
        const ear = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.12, 4), collieBlack);
        ear.position.set(side * 0.08, 0.18, 0.04);
        ear.rotation.z = -side * 0.2;
        head.add(ear);
      }
      root.add(head);

      const tail = new THREE.Group();
      tail.position.set(0, 0.54, -0.36);
      const tailMesh = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.08, 0.34), collieBlack);
      tailMesh.position.set(0, 0.04, -0.14);
      tailMesh.rotation.x = 0.38;
      tail.add(tailMesh);
      root.add(tail);

      const legs: THREE.Object3D[] = [];
      for (const [lx, lz] of [[-0.11, 0.24], [0.11, 0.24], [-0.11, -0.24], [0.11, -0.24]]) {
        const pivot = new THREE.Group();
        pivot.position.set(lx, 0.34, lz);
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.03, 0.34, 6), collieWhite);
        leg.position.y = -0.16;
        leg.castShadow = true;
        pivot.add(leg);
        root.add(pivot);
        legs.push(pivot);
      }

      const sh = new THREE.Mesh(new THREE.PlaneGeometry(0.82, 1.05), shadowMat);
      sh.rotation.x = -Math.PI / 2;
      sh.position.y = 0.03;
      root.add(sh);

      root.position.set(hx, getGroundY(hx, hz), hz);
      root.rotation.y = -0.5;
      this.group.add(root);
      this.agents.push({
        root,
        kind: "collie",
        legs,
        head,
        tail,
        home: new THREE.Vector2(hx, hz),
        radius: 2.6,
        target: new THREE.Vector2(hx, hz),
        speed: 1.05,
        waitTimer: 2.0,
        phase: 0.4,
        facingYaw: -0.5,
      });
    }

    // 3. Three Speckled Hens near kailyard (-5.2, 4.4)
    const henHomes: Array<[number, number]> = [
      [-4.8, 4.2],
      [-5.6, 5.1],
      [-4.1, 5.4],
    ];
    for (let i = 0; i < henHomes.length; i++) {
      const [hx, hz] = henHomes[i];
      const root = new THREE.Group();
      const bodyMat = i % 2 === 0 ? henRusset : henCream;

      const body = new THREE.Mesh(new THREE.SphereGeometry(0.17, 8, 7), bodyMat);
      body.scale.set(0.88, 0.85, 1.25);
      body.position.set(0, 0.24, 0);
      body.castShadow = true;
      root.add(body);

      const head = new THREE.Group();
      head.position.set(0, 0.34, 0.16);
      const hmesh = new THREE.Mesh(new THREE.SphereGeometry(0.085, 7, 6), bodyMat);
      head.add(hmesh);
      const comb = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.06, 0.08), combRed);
      comb.position.set(0, 0.09, 0.01);
      head.add(comb);
      const beak = new THREE.Mesh(new THREE.ConeGeometry(0.028, 0.08, 4), beakGold);
      beak.rotation.x = Math.PI * 0.5;
      beak.position.set(0, -0.01, 0.1);
      head.add(beak);
      root.add(head);

      const legs: THREE.Object3D[] = [];
      for (const lx of [-0.06, 0.06]) {
        const pivot = new THREE.Group();
        pivot.position.set(lx, 0.14, 0);
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.14, 4), beakGold);
        leg.position.y = -0.07;
        pivot.add(leg);
        root.add(pivot);
        legs.push(pivot);
      }

      const sh = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.48), shadowMat);
      sh.rotation.x = -Math.PI / 2;
      sh.position.y = 0.02;
      root.add(sh);

      root.position.set(hx, getGroundY(hx, hz), hz);
      root.rotation.y = i * 2.1;
      this.group.add(root);
      this.agents.push({
        root,
        kind: "hen",
        legs,
        head,
        home: new THREE.Vector2(hx, hz),
        radius: 1.7,
        target: new THREE.Vector2(hx, hz),
        speed: 0.65,
        waitTimer: 0.8 + i * 0.7,
        phase: i * 2.2,
        facingYaw: root.rotation.y,
      });
    }
  }

  private nextRand(): number {
    // Deterministic LCG so offline video capture is reproducible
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
        a.facingYaw += diff * Math.min(1, dt * 6);
        a.root.rotation.y = a.facingYaw;

        const stride = Math.sin(elapsed * (a.kind === "hen" ? 13 : 8.5) + a.phase);
        for (let i = 0; i < a.legs.length; i++) {
          a.legs[i].rotation.x = stride * (i % 2 === 0 ? 0.42 : -0.42);
        }
        a.head.rotation.x = Math.sin(elapsed * 5 + a.phase) * 0.08;
      } else {
        for (const l of a.legs) l.rotation.x *= 0.85;
        // Idle grazing / pecking animation
        if (a.kind === "sheep") {
          a.head.rotation.x = 0.42 + Math.sin(elapsed * 2.4 + a.phase) * 0.14;
        } else if (a.kind === "hen") {
          const peck = Math.max(0, Math.sin(elapsed * 5.2 + a.phase));
          a.head.rotation.x = peck * 0.72;
        } else {
          a.head.rotation.x = Math.sin(elapsed * 1.8) * 0.12;
        }
        a.waitTimer -= dt;
        if (a.waitTimer <= 0) {
          const angle = this.nextRand() * Math.PI * 2;
          const r = this.nextRand() * a.radius;
          a.target.set(a.home.x + Math.cos(angle) * r, a.home.y + Math.sin(angle) * r);
          a.waitTimer = 2.2 + this.nextRand() * 3.8;
        }
      }

      if (a.tail) {
        a.tail.rotation.y = Math.sin(elapsed * 11.5) * 0.45;
      }
    }
  }
}
