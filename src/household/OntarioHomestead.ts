import * as THREE from "three";

function makeWheatCardTex(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 128; c.height = 128;
  const ctx = c.getContext("2d")!;
  ctx.clearRect(0, 0, 128, 128);
  for (let i = 0; i < 16; i++) {
    const bx = 18 + (i / 15) * 92;
    const lean = ((i % 5) - 2) * 8;
    const h = 76 + ((i * 19) % 40);
    ctx.strokeStyle = i % 2 === 0 ? "#c8a34a" : "#b08b36";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(bx, 128);
    ctx.quadraticCurveTo(bx + lean * 0.5, 128 - h * 0.5, bx + lean, 128 - h);
    ctx.stroke();
    // Golden grain ear at top
    ctx.fillStyle = "#e0bd62";
    ctx.beginPath();
    ctx.ellipse(bx + lean, 128 - h + 6, 4.5, 10, lean * 0.02, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeCrossedCardGeo(w: number, h: number): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  const hw = w * 0.5;
  const pos = new Float32Array([
    -hw, 0, 0,  hw, 0, 0,  hw, h, 0,  -hw, h, 0,
    0, 0, -hw,  0, 0, hw,  0, h, hw,  0, h, -hw,
  ]);
  const uv = new Float32Array([0, 0, 1, 0, 1, 1, 0, 1, 0, 0, 1, 0, 1, 1, 0, 1]);
  const norm = new Float32Array([
    0, 0.7, 0.7, 0, 0.7, 0.7, 0, 0.7, 0.7, 0, 0.7, 0.7,
    0.7, 0.7, 0, 0.7, 0.7, 0, 0.7, 0.7, 0, 0.7, 0.7, 0,
  ]);
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  g.setAttribute("normal", new THREE.BufferAttribute(norm, 3));
  g.setIndex([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]);
  return g;
}

/**
 * 1850s Upper Canada / Aldborough Township (Elgin County, Ontario) Backwoods Homestead Grounds.
 * 100% procedural/code-built instanced geometry + CC0 Poly Haven PBR textures:
 * - Zig-zag snake (split-rail) fences
 * - Stump-filled cleared wheat/oats & potato field
 * - Hardwood forest edge (sugar maple, beech, elm)
 * - Maple-sugar kettle over outdoor fire
 * - Notched log barn
 * - Pioneer counterweighted well sweep
 */
export class OntarioHomestead {
  public readonly group = new THREE.Group();
  private sugarFireLight: THREE.PointLight;
  private sugarFlame: THREE.Mesh;

  constructor(mediaBase: string, getGroundY: (x: number, z: number) => number) {
    this.group.name = "AldboroughHomesteadGrounds";
    const loader = new THREE.TextureLoader();
    const ontTex = mediaBase + "textures/ontario/";
    const baseTex = mediaBase + "textures/";

    const loadTex = (url: string, rx = 1, ry = 1) => {
      const t = loader.load(url);
      t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(rx, ry); t.colorSpace = THREE.SRGBColorSpace;
      return t;
    };

    const barkMat = new THREE.MeshStandardMaterial({
      map: loadTex(ontTex + "bark_brown_02_diff.jpg", 2, 1),
      roughness: 0.92, envMapIntensity: 0.72, color: "#9c7854",
    });
    const splitRailMat = new THREE.MeshStandardMaterial({
      map: loadTex(ontTex + "dark_wooden_planks_diff.jpg", 2, 1),
      roughness: 0.9, envMapIntensity: 0.72, color: "#a88966",
    });
    const shakeMat = new THREE.MeshStandardMaterial({
      map: loadTex(ontTex + "roof_07_diff.jpg", 3, 2),
      roughness: 0.9, envMapIntensity: 0.75, color: "#8c765c",
    });
    const stoneMat = new THREE.MeshStandardMaterial({
      map: loadTex(baseTex + "castle_wall_slates_diff.jpg", 2, 2),
      roughness: 0.92, envMapIntensity: 0.75, color: "#aea89c",
    });
    const cutWoodMat = new THREE.MeshStandardMaterial({ color: "#d4b07e", roughness: 0.88, envMapIntensity: 0.7 });
    const ironMat = new THREE.MeshStandardMaterial({ color: "#26262a", roughness: 0.48, metalness: 0.78 });

    // 1. ZIG-ZAG SNAKE (SPLIT-RAIL) FENCES (single InstancedMesh!)
    const railTransforms: Array<{ x: number; y: number; z: number; rotY: number }> = [];
    const addSnakeLine = (pts: Array<[number, number]>) => {
      for (let i = 0; i < pts.length - 1; i++) {
        const [x1, z1] = pts[i];
        const [x2, z2] = pts[i + 1];
        const len = Math.hypot(x2 - x1, z2 - z1);
        const segs = Math.max(1, Math.round(len / 2.6));
        const baseAngle = Math.atan2(x2 - x1, z2 - z1);
        for (let s = 0; s < segs; s++) {
          const t = (s + 0.5) / segs;
          const zig = (s % 2 === 0 ? 1 : -1) * 0.34;
          const mx = THREE.MathUtils.lerp(x1, x2, t) + Math.cos(baseAngle) * zig * 0.45;
          const mz = THREE.MathUtils.lerp(z1, z2, t) - Math.sin(baseAngle) * zig * 0.45;
          const gy = getGroundY(mx, mz);
          const yaw = baseAngle + (s % 2 === 0 ? 0.32 : -0.32);
          for (let r = 0; r < 4; r++) {
            railTransforms.push({ x: mx, y: gy + 0.22 + r * 0.24, z: mz, rotY: yaw });
          }
        }
      }
    };
    addSnakeLine([[-11.5, 8.2], [-3.2, 8.6], [1.2, 8.8]]);
    addSnakeLine([[4.2, 8.8], [11.2, 8.4], [12.8, 1.5]]);
    addSnakeLine([[-11.5, 8.2], [-12.2, -5.5]]);

    const railGeo = new THREE.BoxGeometry(0.11, 0.11, 2.95);
    const railsMesh = new THREE.InstancedMesh(railGeo, splitRailMat, railTransforms.length);
    railsMesh.castShadow = true;
    railsMesh.receiveShadow = true;
    const dummy = new THREE.Object3D();
    railTransforms.forEach((rt, idx) => {
      dummy.position.set(rt.x, rt.y, rt.z);
      dummy.rotation.set(0, rt.rotY, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      railsMesh.setMatrixAt(idx, dummy.matrix);
    });
    this.group.add(railsMesh);

    // 2. STUMP-FILLED CLEARED FIELD (Wheat/Oats & Potatoes at x: -10.5..-4.2, z: 3.4..7.8)
    const soil = new THREE.Mesh(
      new THREE.BoxGeometry(6.2, 0.14, 4.4),
      new THREE.MeshStandardMaterial({ color: "#4e3927", roughness: 0.96 })
    );
    soil.position.set(-7.4, getGroundY(-7.4, 5.6) + 0.03, 5.6);
    soil.receiveShadow = true;
    this.group.add(soil);

    // Hewn hardwood stumps scattered in cleared field & pasture
    const stumpSpots: Array<[number, number, number]> = [
      [-9.2, 4.4, 0.36], [-6.4, 6.8, 0.32], [-8.1, 6.2, 0.28],
      [-5.2, 4.9, 0.3], [7.2, 6.8, 0.34], [-9.8, -1.8, 0.38],
      [-4.6, -6.2, 0.35], [4.2, -7.2, 0.32],
    ];
    for (const [sx, sz, sr] of stumpSpots) {
      const stump = new THREE.Mesh(
        new THREE.CylinderGeometry(sr * 0.86, sr * 1.18, 0.62, 9),
        [barkMat, cutWoodMat, barkMat]
      );
      stump.position.set(sx, getGroundY(sx, sz) + 0.28, sz);
      stump.castShadow = true;
      stump.receiveShadow = true;
      this.group.add(stump);
    }

    // Instanced golden wheat/oats stalks in cleared field
    const wheatGeo = makeCrossedCardGeo(0.75, 0.88);
    const wheatMat = new THREE.MeshStandardMaterial({
      map: makeWheatCardTex(),
      alphaTest: 0.4,
      alphaToCoverage: true,
      side: THREE.DoubleSide,
      roughness: 0.88,
      envMapIntensity: 0.78,
    });
    const wheatCount = 95;
    const wheatMesh = new THREE.InstancedMesh(wheatGeo, wheatMat, wheatCount);
    let wIdx = 0;
    for (let r = 0; r < 5; r++) {
      for (let c = 0; c < 19; c++) {
        if (wIdx >= wheatCount) break;
        const wx = -10.1 + c * 0.31;
        const wz = 3.8 + r * 0.82 + ((c % 2) * 0.14);
        dummy.position.set(wx, getGroundY(wx, wz) + 0.04, wz);
        dummy.rotation.set(0, (wIdx * 0.7) % Math.PI, 0);
        const s = 0.82 + (wIdx % 4) * 0.08;
        dummy.scale.set(s, s, s);
        dummy.updateMatrix();
        wheatMesh.setMatrixAt(wIdx++, dummy.matrix);
      }
    }
    this.group.add(wheatMesh);

    // 3. NOTCHED LOG BARN (East side of barnyard, x=9.8, z=-4.2)
    const barn = new THREE.Group();
    barn.position.set(9.8, getGroundY(9.8, -4.2), -4.2);
    barn.rotation.y = -0.35;
    const barnBody = new THREE.Mesh(new THREE.BoxGeometry(5.2, 3.2, 4.2), barkMat);
    barnBody.position.y = 1.6;
    barnBody.castShadow = true;
    barnBody.receiveShadow = true;
    barn.add(barnBody);
    // Double barn doors & hayloft hatch
    const barnDoor = new THREE.Mesh(new THREE.BoxGeometry(1.7, 2.2, 0.14), splitRailMat);
    barnDoor.position.set(0, 1.1, 2.12);
    barn.add(barnDoor);
    const loftDoor = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.85, 0.14), splitRailMat);
    loftDoor.position.set(0, 2.65, 2.12);
    barn.add(loftDoor);
    // Gable shake roof
    for (const side of [-1, 1]) {
      const slope = new THREE.Mesh(new THREE.BoxGeometry(5.8, 0.24, 2.85), shakeMat);
      slope.position.set(0, 3.85, side * 1.15);
      slope.rotation.x = side * 0.56;
      slope.castShadow = true;
      barn.add(slope);
    }
    this.group.add(barn);

    // 4. PIONEER COUNTERWEIGHTED WELL SWEEP (West-front yard x=-5.6, z=1.6)
    const well = new THREE.Group();
    well.position.set(-5.6, getGroundY(-5.6, 1.6), 1.6);
    const curb = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 0.78, 0.76, 12), stoneMat);
    curb.position.y = 0.38;
    curb.castShadow = true;
    well.add(curb);
    const waterDisc = new THREE.Mesh(
      new THREE.CircleGeometry(0.56, 12),
      new THREE.MeshStandardMaterial({ color: "#2d4c5c", roughness: 0.15, metalness: 0.5 })
    );
    waterDisc.rotation.x = -Math.PI / 2;
    waterDisc.position.y = 0.72;
    well.add(waterDisc);
    const fulcrum = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.12, 2.65, 7), barkMat);
    fulcrum.position.set(-1.35, 1.32, 0);
    fulcrum.castShadow = true;
    well.add(fulcrum);
    const sweepPole = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.08, 4.2, 7), splitRailMat);
    sweepPole.rotation.z = Math.PI * 0.5 - 0.24;
    sweepPole.position.set(-0.95, 2.58, 0);
    sweepPole.castShadow = true;
    well.add(sweepPole);
    const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 1.6, 5), cutWoodMat);
    rope.position.set(0.05, 1.78, 0);
    well.add(rope);
    const bucket = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.13, 0.26, 10), splitRailMat);
    bucket.position.set(0.05, 0.96, 0);
    well.add(bucket);
    this.group.add(well);

    // 5. MAPLE-SUGAR KETTLE TRIPOD & OUTDOOR FIRE (East-front clearing x=5.5, z=-0.8)
    const sugar = new THREE.Group();
    sugar.position.set(5.5, getGroundY(5.5, -0.8), -0.8);
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + 0.4;
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 2.25, 6), barkMat);
      pole.position.set(Math.cos(a) * 0.46, 0.98, Math.sin(a) * 0.46);
      pole.rotation.set(Math.sin(a) * 0.36, 0, -Math.cos(a) * 0.36);
      pole.castShadow = true;
      sugar.add(pole);
    }
    const kettle = new THREE.Mesh(new THREE.SphereGeometry(0.38, 14, 12), ironMat);
    kettle.scale.set(1.05, 0.78, 1.05);
    kettle.position.y = 0.62;
    kettle.castShadow = true;
    sugar.add(kettle);
    this.sugarFlame = new THREE.Mesh(
      new THREE.ConeGeometry(0.24, 0.46, 6),
      new THREE.MeshBasicMaterial({ color: "#ff9a2e", transparent: true, opacity: 0.85 })
    );
    this.sugarFlame.position.y = 0.24;
    sugar.add(this.sugarFlame);
    this.sugarFireLight = new THREE.PointLight("#ff8c30", 4.5, 6.5, 1.6);
    this.sugarFireLight.position.set(0, 0.55, 0);
    sugar.add(this.sugarFireLight);
    // Wooden sap bucket nearby
    const sapBucket = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.14, 0.28, 10), splitRailMat);
    sapBucket.position.set(0.9, 0.14, 0.42);
    sugar.add(sapBucket);
    this.group.add(sugar);

    // 6. HARDWOOD FOREST EDGE (Sugar Maple, American Beech, Elm — Instanced trunks & layered canopies!)
    const treeSpots: Array<[number, number, number, "maple" | "beech" | "elm"]> = [
      [-13.5, -10.5, 1.25, "maple"], [-9.5, -12.8, 1.35, "beech"], [-5.2, -13.6, 1.18, "maple"],
      [-0.8, -14.2, 1.4, "elm"], [3.8, -13.8, 1.22, "beech"], [8.4, -13.2, 1.3, "maple"],
      [13.5, -11.4, 1.28, "elm"], [-15.2, -4.5, 1.2, "beech"], [-15.6, 1.8, 1.15, "maple"],
      [15.4, -5.8, 1.26, "maple"], [15.8, 2.2, 1.18, "elm"], [-14.2, -15.5, 1.45, "maple"],
      [-7.4, -16.8, 1.4, "elm"], [1.5, -17.5, 1.35, "maple"], [10.8, -16.5, 1.42, "beech"],
    ];

    const trunkGeo = new THREE.CylinderGeometry(0.18, 0.3, 3.6, 7);
    trunkGeo.translate(0, 1.8, 0);
    const trunks = new THREE.InstancedMesh(trunkGeo, barkMat, treeSpots.length);
    trunks.castShadow = true;

    const canopyGeo = new THREE.DodecahedronGeometry(1.85, 1);
    const mapleMat = new THREE.MeshStandardMaterial({ color: "#b8682e", roughness: 0.9, envMapIntensity: 0.7 }); // warm golden-amber sugar maple
    const beechMat = new THREE.MeshStandardMaterial({ color: "#4e7338", roughness: 0.9, envMapIntensity: 0.7 }); // rich deep beech green
    const elmMat = new THREE.MeshStandardMaterial({ color: "#68823c", roughness: 0.9, envMapIntensity: 0.7 });   // sunlit elm olive-green

    const canopyGroups = {
      maple: [] as Array<[number, number, number, number]>,
      beech: [] as Array<[number, number, number, number]>,
      elm: [] as Array<[number, number, number, number]>,
    };

    treeSpots.forEach(([tx, tz, sc, kind], i) => {
      const gy = getGroundY(tx, tz);
      dummy.position.set(tx, gy - 0.1, tz);
      dummy.rotation.set(0, i * 1.3, 0);
      dummy.scale.set(sc, sc * 1.1, sc);
      dummy.updateMatrix();
      trunks.setMatrixAt(i, dummy.matrix);

      // 3 overlapping foliage crowns per tree for lush organic hardwood silhouettes
      canopyGroups[kind].push([tx, gy + 3.8 * sc, tz, sc * 1.05]);
      canopyGroups[kind].push([tx + 0.85 * sc, gy + 3.2 * sc, tz + 0.45 * sc, sc * 0.78]);
      canopyGroups[kind].push([tx - 0.75 * sc, gy + 3.3 * sc, tz - 0.55 * sc, sc * 0.75]);
    });
    this.group.add(trunks);

    const addCanopyInst = (list: Array<[number, number, number, number]>, mat: THREE.Material) => {
      const im = new THREE.InstancedMesh(canopyGeo, mat, list.length);
      im.castShadow = true;
      im.receiveShadow = true;
      list.forEach(([cx, cy, cz, cs], i) => {
        dummy.position.set(cx, cy, cz);
        dummy.rotation.set(i * 0.4, i * 1.1, 0);
        dummy.scale.set(cs * 1.15, cs * 0.82, cs * 1.1);
        dummy.updateMatrix();
        im.setMatrixAt(i, dummy.matrix);
      });
      this.group.add(im);
    };
    addCanopyInst(canopyGroups.maple, mapleMat);
    addCanopyInst(canopyGroups.beech, beechMat);
    addCanopyInst(canopyGroups.elm, elmMat);
  }

  public update(_dt: number, elapsed: number): void {
    const f = 0.85 + Math.sin(elapsed * 12.0) * 0.18;
    this.sugarFlame.scale.set(1, f, 1);
    this.sugarFireLight.intensity = 4.2 + Math.sin(elapsed * 10.4) * 0.9;
  }
}
