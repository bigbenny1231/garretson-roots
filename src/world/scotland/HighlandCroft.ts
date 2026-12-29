import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";

export interface ColliderBox {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

function makeSmokeTex(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext("2d")!;
  const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 60);
  g.addColorStop(0, "rgba(218, 220, 222, 0.58)");
  g.addColorStop(0.45, "rgba(182, 188, 192, 0.28)");
  g.addColorStop(1, "rgba(160, 168, 174, 0.0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

function makeEmberTex(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#160d09";
  ctx.fillRect(0, 0, 128, 128);
  const g = ctx.createRadialGradient(64, 64, 6, 64, 64, 58);
  g.addColorStop(0, "rgba(255, 110, 24, 0.95)");
  g.addColorStop(0.45, "rgba(180, 42, 8, 0.65)");
  g.addColorStop(0.8, "rgba(40, 18, 10, 0.9)");
  g.addColorStop(1, "rgba(18, 12, 10, 1.0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 90; i++) {
    const a = i * 2.39996;
    const r = Math.sqrt(i / 90) * 56;
    ctx.fillStyle = i % 3 === 0 ? "#120a07" : i % 3 === 1 ? "#2b160d" : "#ff6618";
    ctx.beginPath();
    ctx.arc(64 + Math.cos(a) * r, 64 + Math.sin(a) * r, 2 + (i % 4), 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeFlameTex(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext("2d")!;
  const g = ctx.createRadialGradient(64, 84, 4, 64, 68, 56);
  g.addColorStop(0, "rgba(255, 250, 210, 1.0)");
  g.addColorStop(0.28, "rgba(255, 168, 52, 0.92)");
  g.addColorStop(0.65, "rgba(220, 62, 12, 0.45)");
  g.addColorStop(1, "rgba(120, 18, 0, 0.0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

export class HighlandCroft {
  public readonly group = new THREE.Group();
  public readonly exteriorGroup = new THREE.Group();
  public readonly interiorGroup = new THREE.Group();
  public readonly exteriorColliders: ColliderBox[] = [];
  public readonly interiorColliders: ColliderBox[] = [];
  public readonly cameraOccluders: THREE.Object3D[] = [];
  public readonly center = new THREE.Vector3();
  public readonly interiorBounds: ColliderBox;
  public isInteriorMode = false;

  private fireLight!: THREE.PointLight;
  private hearthGlow!: THREE.PointLight;
  private flames: Array<{ sprite: THREE.Sprite; phase: number; baseY: number; baseScale: number }> = [];
  private smokeSprites: Array<{ sprite: THREE.Sprite; phase: number; inside: boolean; origin: THREE.Vector3 }> = [];
  private chimneySmokeOrigin = new THREE.Vector3(-1.35, 5.45, -1.35);

  constructor(cx: number, cy: number, cz: number, maxAniso: number, smokeCount: number) {
    this.center.set(cx, cy, cz);
    this.group.position.set(cx, cy, cz);
    this.group.name = "HighlandBlackhouseCroft";

    this.exteriorGroup.name = "FalCroftExterior";
    this.interiorGroup.name = "WalkableCroftInterior";
    this.interiorGroup.visible = false;
    this.group.add(this.exteriorGroup);
    this.group.add(this.interiorGroup);

    const W = 10.4;
    const D = 6.2;
    const H = 2.55;
    const T = 0.65;

    this.interiorBounds = {
      minX: cx - W / 2 + T,
      maxX: cx + W / 2 - T,
      minZ: cz - D / 2 + T,
      maxZ: cz + D / 2 - T,
    };

    // Exterior footprint collider (matches scaled fal croft shell, leaving front doorway clear for trigger)
    this.exteriorColliders.push({
      minX: cx - 3.65,
      maxX: cx + 3.65,
      minZ: cz - 3.85,
      maxZ: cz + 3.45,
    });
    // Peat stack collider beside west gable
    this.exteriorColliders.push({
      minX: cx - 6.1,
      maxX: cx - 4.0,
      minZ: cz - 0.5,
      maxZ: cz + 1.7,
    });

    this.buildInteriorRoom(cx, cz, W, D, H, T, maxAniso, smokeCount);
  }

  public getActiveColliders(): ColliderBox[] {
    return this.isInteriorMode ? this.interiorColliders : this.exteriorColliders;
  }

  public setInteriorMode(inside: boolean) {
    this.isInteriorMode = inside;
    this.exteriorGroup.visible = !inside;
    this.interiorGroup.visible = inside;
  }

  public getDoorTriggerWorldPos(): THREE.Vector3 {
    return new THREE.Vector3(this.center.x + 0.5, this.center.y, this.center.z + 4.35);
  }

  public isNearExteriorDoor(x: number, z: number): boolean {
    const d = this.getDoorTriggerWorldPos();
    return Math.hypot(x - d.x, z - d.z) < 1.65;
  }

  public isNearInteriorExit(x: number, z: number): boolean {
    return Math.abs(x - this.center.x) < 1.1 && z > this.center.z + 2.35;
  }

  /** Load photoreal fal.ai croft_blackhouse.glb & peat_stack.glb for the exterior */
  public async loadFalExterior(): Promise<void> {
    const loader = new GLTFLoader();
    const [croftRes, peatRes] = await Promise.allSettled([
      loader.loadAsync("media/fal/croft_blackhouse.glb"),
      loader.loadAsync("media/fal/peat_stack.glb"),
    ]);

    if (croftRes.status === "fulfilled") {
      const root = croftRes.value.scene;
      root.scale.setScalar(9.6);
      // Orient gable doorway + chimney facing SE/S toward the approaching footpath & spawn vista
      root.rotation.y = 0.28;
      root.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(root);
      const center = box.getCenter(new THREE.Vector3());
      root.position.x -= center.x;
      root.position.z -= center.z;
      root.position.y -= box.min.y + 0.16; // sink rubble foundation flush into pad

      root.traverse((o) => {
        if ((o as THREE.Mesh).isMesh) {
          const m = o as THREE.Mesh;
          m.castShadow = true;
          m.receiveShadow = true;
          const mats = Array.isArray(m.material) ? m.material : [m.material];
          for (const mat of mats) {
            if (mat && "roughness" in mat) {
              const std = mat as THREE.MeshStandardMaterial;
              std.roughness = Math.max(0.76, std.roughness ?? 0.85);
              std.envMapIntensity = 0.55;
            }
          }
        }
      });

      this.exteriorGroup.add(root);
      this.cameraOccluders.push(root);

      // Compute chimney top position (highest point of croft) for rising peat smoke
      root.updateMatrixWorld(true);
      const finalBox = new THREE.Box3().setFromObject(root);
      const topY = finalBox.max.y - this.center.y;
      // Place peat smoke plume directly above the stone chimney on the front-left gable
      this.chimneySmokeOrigin.set(-0.65, Math.max(5.0, topY + 0.05), 2.55);
      for (const sm of this.smokeSprites) {
        if (!sm.inside) sm.origin.copy(this.chimneySmokeOrigin);
      }
    }

    if (peatRes.status === "fulfilled") {
      const peat = peatRes.value.scene;
      peat.scale.setScalar(1.85);
      peat.rotation.y = 0.45;
      peat.updateMatrixWorld(true);
      const pbox = new THREE.Box3().setFromObject(peat);
      const pc = pbox.getCenter(new THREE.Vector3());
      peat.position.x = -5.0 - pc.x;
      peat.position.z = 0.65 - pc.z;
      peat.position.y = -pbox.min.y - 0.08;
      peat.traverse((o) => {
        if ((o as THREE.Mesh).isMesh) {
          const m = o as THREE.Mesh;
          m.castShadow = true;
          m.receiveShadow = true;
          const mats = Array.isArray(m.material) ? m.material : [m.material];
          for (const mat of mats) {
            if (mat && "roughness" in mat) {
              const std = mat as THREE.MeshStandardMaterial;
              std.roughness = Math.max(0.88, std.roughness ?? 0.92);
              std.envMapIntensity = 0.45;
            }
          }
        }
      });
      this.exteriorGroup.add(peat);
      this.cameraOccluders.push(peat);
    }
  }

  private buildInteriorRoom(
    cx: number,
    cz: number,
    W: number,
    D: number,
    H: number,
    T: number,
    maxAniso: number,
    smokeCount: number
  ) {
    const loader = new THREE.TextureLoader();
    const loadPbr = (prefix: string, rx: number, ry: number) => {
      const diff = loader.load("media/textures/" + prefix + "_diff.jpg");
      const nor = loader.load("media/textures/" + prefix + "_nor.jpg");
      const rough = loader.load("media/textures/" + prefix + "_rough.jpg");
      diff.colorSpace = THREE.SRGBColorSpace;
      for (const t of [diff, nor, rough]) {
        t.wrapS = THREE.RepeatWrapping;
        t.wrapT = THREE.RepeatWrapping;
        t.repeat.set(rx, ry);
        t.anisotropy = Math.min(8, maxAniso);
      }
      return { diff, nor, rough };
    };

    const stonePbr = loadPbr("castle_wall_slates", 2.8, 1.3);
    const thatchPbr = loadPbr("reed_roof_04", 4.0, 2.2);
    const woodPbr = loadPbr("brown_planks_03", 1.5, 1.5);
    const floorPbr = loadPbr("brown_mud_rocks_01", 3.0, 2.0);

    const stoneMat = new THREE.MeshStandardMaterial({
      map: stonePbr.diff,
      normalMap: stonePbr.nor,
      normalScale: new THREE.Vector2(1.25, 1.25),
      roughnessMap: stonePbr.rough,
      roughness: 0.92,
      color: new THREE.Color("#b4aa9a"),
    });

    const thatchMat = new THREE.MeshStandardMaterial({
      map: thatchPbr.diff,
      normalMap: thatchPbr.nor,
      normalScale: new THREE.Vector2(1.3, 1.3),
      roughnessMap: thatchPbr.rough,
      roughness: 0.96,
      color: new THREE.Color("#6e5e46"),
      side: THREE.DoubleSide,
    });

    const woodMat = new THREE.MeshStandardMaterial({
      map: woodPbr.diff,
      normalMap: woodPbr.nor,
      roughnessMap: woodPbr.rough,
      roughness: 0.88,
      color: new THREE.Color("#6b523b"),
    });

    const darkIronMat = new THREE.MeshStandardMaterial({
      color: "#1e1f22",
      roughness: 0.52,
      metalness: 0.78,
    });

    const addWall = (x: number, y: number, z: number, sx: number, sy: number, sz: number, collide = true) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), stoneMat);
      m.position.set(x, y, z);
      m.castShadow = true;
      m.receiveShadow = true;
      this.interiorGroup.add(m);
      if (collide) {
        this.interiorColliders.push({
          minX: cx + x - sx / 2,
          maxX: cx + x + sx / 2,
          minZ: cz + z - sz / 2,
          maxZ: cz + z + sz / 2,
        });
      }
      return m;
    };

    // Flagstone / beaten-earth floor
    const floor = new THREE.Mesh(
      new THREE.BoxGeometry(W - 0.1, 0.12, D - 0.1),
      new THREE.MeshStandardMaterial({
        map: floorPbr.diff,
        normalMap: floorPbr.nor,
        roughnessMap: floorPbr.rough,
        roughness: 0.95,
        color: new THREE.Color("#7e705c"),
      })
    );
    floor.position.set(0, 0.0, 0);
    floor.receiveShadow = true;
    this.interiorGroup.add(floor);

    const doorW = 1.42;
    const doorH = 2.02;

    addWall(0, H / 2, -D / 2 + T / 2, W, H, T);
    addWall(-W / 2 + T / 2, H / 2, 0, T, H, D);
    addWall(W / 2 - T / 2, H / 2, 0, T, H, D);
    addWall(-(doorW / 2 + (W / 2 - doorW / 2) / 2), H / 2, D / 2 - T / 2, W / 2 - doorW / 2, H, T);
    addWall(doorW / 2 + (W / 2 - doorW / 2) / 2, H / 2, D / 2 - T / 2, W / 2 - doorW / 2, H, T);
    addWall(0, doorH + (H - doorH) / 2, D / 2 - T / 2, doorW + 0.1, H - doorH, T, false);

    // Timber doorway frame & ajar door
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(doorW + 0.55, 0.18, T + 0.12), woodMat);
    lintel.position.set(0, doorH + 0.06, D / 2 - T / 2);
    this.interiorGroup.add(lintel);

    const openDoor = new THREE.Mesh(new THREE.BoxGeometry(1.18, doorH - 0.06, 0.08), woodMat);
    openDoor.position.set(-doorW / 2 + 0.15, doorH / 2, D / 2 - 0.72);
    openDoor.rotation.y = 1.15;
    this.interiorGroup.add(openDoor);

    // Interior gable roof enclosure
    const ridgeH = 2.45;
    const gableShape = new THREE.Shape();
    gableShape.moveTo(-D / 2, 0);
    gableShape.lineTo(D / 2, 0);
    gableShape.lineTo(0, ridgeH);
    gableShape.closePath();
    const gableGeo = new THREE.ExtrudeGeometry(gableShape, { depth: T, bevelEnabled: false });

    const westGable = new THREE.Mesh(gableGeo, stoneMat);
    westGable.rotation.y = Math.PI / 2;
    westGable.position.set(-W / 2, H - 0.02, 0);
    this.interiorGroup.add(westGable);

    const eastGable = new THREE.Mesh(gableGeo, stoneMat);
    eastGable.rotation.y = Math.PI / 2;
    eastGable.position.set(W / 2 - T, H - 0.02, 0);
    this.interiorGroup.add(eastGable);

    const slopeLen = Math.hypot(D / 2 + 0.4, ridgeH + 0.15);
    const slopeAngle = Math.atan2(ridgeH + 0.15, D / 2 + 0.4);
    for (const side of [-1, 1]) {
      const slope = new THREE.Mesh(new THREE.BoxGeometry(W + 0.6, 0.25, slopeLen), thatchMat);
      slope.position.set(0, H + ridgeH * 0.48, side * (D / 4 + 0.15));
      slope.rotation.x = side * slopeAngle;
      this.interiorGroup.add(slope);
    }

    for (let bx = -3.8; bx <= 3.85; bx += 1.9) {
      const tieBeam = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.09, D - T * 1.6, 6), woodMat);
      tieBeam.rotation.x = Math.PI / 2;
      tieBeam.position.set(bx, H - 0.08, 0);
      this.interiorGroup.add(tieBeam);
    }

    // Central peat hearth
    const hearthX = -0.6;
    const hearthZ = -0.35;

    for (let i = 0; i < 11; i++) {
      const a = (i / 11) * Math.PI * 2;
      const hs = new THREE.Mesh(new THREE.DodecahedronGeometry(0.22, 0), stoneMat);
      hs.position.set(hearthX + Math.cos(a) * 0.72, 0.14, hearthZ + Math.sin(a) * 0.64);
      hs.scale.set(1.2, 0.72, 1.0);
      hs.rotation.y = a;
      hs.receiveShadow = true;
      this.interiorGroup.add(hs);
    }

    const emberTex = makeEmberTex();
    const emberBed = new THREE.Mesh(
      new THREE.CylinderGeometry(0.56, 0.64, 0.14, 14),
      new THREE.MeshStandardMaterial({
        map: emberTex,
        emissiveMap: emberTex,
        emissive: new THREE.Color("#ff5a14"),
        emissiveIntensity: 1.55,
        roughness: 0.95,
      })
    );
    emberBed.position.set(hearthX, 0.11, hearthZ);
    this.interiorGroup.add(emberBed);

    const peatMat = new THREE.MeshStandardMaterial({ color: "#2b2019", roughness: 0.98 });
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 + 0.3;
      const brick = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.11, 0.14), peatMat);
      brick.position.set(hearthX + Math.cos(a) * 0.24, 0.22, hearthZ + Math.sin(a) * 0.22);
      brick.rotation.set(0.35, a, 0.25);
      this.interiorGroup.add(brick);
    }

    const flameTex = makeFlameTex();
    for (let i = 0; i < 5; i++) {
      const sp = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: flameTex,
          transparent: true,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      const baseScale = 0.55 + (i % 3) * 0.16;
      sp.scale.set(baseScale * 0.72, baseScale * 1.15, 1);
      const baseY = 0.42 + (i % 2) * 0.1;
      sp.position.set(
        hearthX + (Math.random() - 0.5) * 0.26,
        baseY,
        hearthZ + (Math.random() - 0.5) * 0.22
      );
      this.interiorGroup.add(sp);
      this.flames.push({ sprite: sp, phase: i * 1.4, baseY, baseScale });
    }

    const chain = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 2.35, 5), darkIronMat);
    chain.position.set(hearthX, 2.1, hearthZ);
    this.interiorGroup.add(chain);
    const cauldron = new THREE.Mesh(new THREE.SphereGeometry(0.28, 12, 10), darkIronMat);
    cauldron.scale.set(1.0, 0.85, 1.0);
    cauldron.position.set(hearthX, 0.82, hearthZ);
    cauldron.castShadow = true;
    this.interiorGroup.add(cauldron);

    this.fireLight = new THREE.PointLight("#ff8c3a", 7.2, 13.0, 1.45);
    this.fireLight.position.set(hearthX, 1.15, hearthZ);
    this.interiorGroup.add(this.fireLight);

    this.hearthGlow = new THREE.PointLight("#ff5214", 3.6, 6.0, 1.7);
    this.hearthGlow.position.set(hearthX, 0.45, hearthZ);
    this.interiorGroup.add(this.hearthGlow);

    for (let row = 0; row < 4; row++) {
      for (let col = 0; col < 3; col++) {
        const pb = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.13, 0.18), peatMat);
        pb.position.set(-2.4 + col * 0.38, 0.1 + row * 0.135, -2.05 + (row % 2) * 0.06);
        pb.rotation.y = (Math.random() - 0.5) * 0.14;
        this.interiorGroup.add(pb);
      }
    }

    // Period-authentic 1841 Argyll Highland blackhouse furniture (replaces anachronistic Gothic chair):
    // 1. Two three-legged Highland creepie stools by the peat hearth
    const addCreepieStool = (sx: number, sz: number, rotY: number) => {
      const stool = new THREE.Group();
      stool.position.set(sx, 0.06, sz);
      stool.rotation.y = rotY;
      const seat = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.23, 0.055, 12), woodMat);
      seat.scale.set(1.15, 1.0, 0.88);
      seat.position.y = 0.40;
      seat.castShadow = true;
      seat.receiveShadow = true;
      stool.add(seat);
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2 + 0.35;
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.018, 0.42, 6), woodMat);
        leg.position.set(Math.cos(a) * 0.14, 0.20, Math.sin(a) * 0.12);
        leg.rotation.set(Math.sin(a) * 0.18, 0, -Math.cos(a) * 0.18);
        leg.castShadow = true;
        stool.add(leg);
      }
      this.interiorGroup.add(stool);
    };
    addCreepieStool(1.25, -0.58, 0.4);
    addCreepieStool(0.62, -1.42, -0.7);

    // 2. Low rustic plank settle bench along the hearthside stone wall
    const settle = new THREE.Group();
    settle.position.set(1.85, 0.06, -1.85);
    settle.rotation.y = -0.35;
    const settleSeat = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.065, 0.46), woodMat);
    settleSeat.position.y = 0.42;
    settleSeat.castShadow = true;
    settleSeat.receiveShadow = true;
    settle.add(settleSeat);
    const settleBack = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.62, 0.055), woodMat);
    settleBack.position.set(0, 0.72, -0.20);
    settleBack.rotation.x = -0.08;
    settleBack.castShadow = true;
    settle.add(settleBack);
    for (const lx of [-0.62, 0.62]) {
      const side = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.64, 0.44), woodMat);
      side.position.set(lx, 0.32, 0);
      side.castShadow = true;
      settle.add(side);
    }
    this.interiorGroup.add(settle);

    // 3. Highland oak blanket kist (chest) with forged iron straps & hasp against the back wall
    const kist = new THREE.Group();
    kist.position.set(-1.35, 0.06, -2.05);
    kist.rotation.y = 0.04;
    const kistBody = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.54, 0.56), woodMat);
    kistBody.position.y = 0.31;
    kistBody.castShadow = true;
    kistBody.receiveShadow = true;
    kist.add(kistBody);
    const kistLid = new THREE.Mesh(new THREE.BoxGeometry(1.24, 0.065, 0.60), woodMat);
    kistLid.position.y = 0.61;
    kistLid.castShadow = true;
    kist.add(kistLid);
    for (const sx of [-0.46, 0.46]) {
      const strap = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.56, 0.58), darkIronMat);
      strap.position.set(sx, 0.32, 0);
      kist.add(strap);
    }
    const hasp = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.14, 0.03), darkIronMat);
    hasp.position.set(0, 0.52, 0.30);
    kist.add(hasp);
    this.interiorGroup.add(kist);

    const dresser = new THREE.Mesh(new THREE.BoxGeometry(0.65, 1.55, 2.1), woodMat);
    dresser.position.set(-4.15, 0.82, -0.5);
    dresser.castShadow = true;
    dresser.receiveShadow = true;
    this.interiorGroup.add(dresser);

    const smokeTex = makeSmokeTex();
    const insideCount = Math.max(4, Math.floor(smokeCount * 0.35));
    const outsideCount = Math.max(6, smokeCount - insideCount);
    for (let i = 0; i < insideCount; i++) {
      const sp = new THREE.Sprite(
        new THREE.SpriteMaterial({ map: smokeTex, transparent: true, opacity: 0.22, depthWrite: false })
      );
      this.interiorGroup.add(sp);
      this.smokeSprites.push({
        sprite: sp,
        phase: i / insideCount,
        inside: true,
        origin: new THREE.Vector3(hearthX, 0.9, hearthZ),
      });
    }
    for (let i = 0; i < outsideCount; i++) {
      const sp = new THREE.Sprite(
        new THREE.SpriteMaterial({ map: smokeTex, transparent: true, opacity: 0.42, depthWrite: false })
      );
      this.exteriorGroup.add(sp);
      this.smokeSprites.push({
        sprite: sp,
        phase: i / outsideCount,
        inside: false,
        origin: this.chimneySmokeOrigin.clone(),
      });
    }

    void this.loadScannedInteriorProps();
  }

  private async loadScannedInteriorProps() {
    const gltf = new GLTFLoader();
    try {
      const tbl = await gltf.loadAsync("media/props/WoodenTable_01/WoodenTable_01_1k.gltf");
      const root = tbl.scene;
      root.position.set(2.55, 0.06, -0.85);
      root.rotation.y = Math.PI * 0.5;
      root.scale.setScalar(1.05);
      root.traverse((o) => {
        if ((o as THREE.Mesh).isMesh) {
          o.castShadow = true;
          o.receiveShadow = true;
        }
      });
      this.interiorGroup.add(root);
    } catch { /* non-fatal */ }

    try {
      const lan = await gltf.loadAsync("media/props/Lantern_01/Lantern_01_1k.gltf");
      const l1 = lan.scene;
      l1.position.set(2.45, 0.84, -0.65);
      l1.scale.setScalar(1.25);
      this.interiorGroup.add(l1);
    } catch { /* non-fatal */ }
  }

  public isInside(x: number, z: number): boolean {
    if (!this.isInteriorMode) return false;
    const b = this.interiorBounds;
    return x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ;
  }

  public update(elapsed: number) {
    const flick =
      Math.sin(elapsed * 9.5) * 0.55 +
      Math.sin(elapsed * 16.3 + 1.2) * 0.35 +
      Math.cos(elapsed * 5.2) * 0.25;
    this.fireLight.intensity = 7.0 + flick * 1.45;
    this.hearthGlow.intensity = 3.5 + flick * 0.75;

    for (const f of this.flames) {
      const s = 0.86 + Math.sin(elapsed * 11.5 + f.phase) * 0.22;
      f.sprite.scale.set(
        f.baseScale * 0.68 * s,
        f.baseScale * 1.18 * (1.0 + Math.cos(elapsed * 14 + f.phase) * 0.18),
        1
      );
      f.sprite.position.y = f.baseY + Math.sin(elapsed * 8.5 + f.phase) * 0.04;
    }

    for (const sm of this.smokeSprites) {
      const t = (elapsed * (sm.inside ? 0.22 : 0.10) + sm.phase) % 1;
      if (sm.inside) {
        sm.sprite.position.set(
          sm.origin.x + Math.sin(elapsed * 1.5 + sm.phase * 6.28) * 0.16 * t,
          sm.origin.y + t * 2.5,
          sm.origin.z + Math.cos(elapsed * 1.2 + sm.phase * 6.28) * 0.12 * t
        );
        const sc = 0.45 + t * 0.95;
        sm.sprite.scale.set(sc, sc, 1);
        (sm.sprite.material as THREE.SpriteMaterial).opacity = Math.sin(t * Math.PI) * 0.22;
      } else {
        sm.sprite.position.set(
          sm.origin.x + t * 4.8 + Math.sin(elapsed * 0.75 + sm.phase * 6.28) * 0.55,
          sm.origin.y + t * 5.6,
          sm.origin.z - t * 2.4
        );
        const sc = 0.75 + t * 3.8;
        sm.sprite.scale.set(sc, sc * 0.85, 1);
        (sm.sprite.material as THREE.SpriteMaterial).opacity = Math.sin(t * Math.PI) * 0.44;
      }
    }
  }
}
