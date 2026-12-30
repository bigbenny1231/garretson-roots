import * as THREE from "three";

export type WallMode = "auto" | "down" | "up";

function loadPbrTex(
  loader: THREE.TextureLoader,
  baseUrl: string,
  name: string,
  repeatX: number,
  repeatY: number
): { map: THREE.Texture; normalMap: THREE.Texture; roughnessMap: THREE.Texture } {
  const prep = (url: string, isColor: boolean) => {
    const t = loader.load(url);
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repeatX, repeatY);
    t.anisotropy = 4;
    if (isColor) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  return {
    map: prep(`${baseUrl}${name}_diff.jpg`, true),
    normalMap: prep(`${baseUrl}${name}_nor.jpg`, false),
    roughnessMap: prep(`${baseUrl}${name}_rough.jpg`, false),
  };
}

function makeTartanTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#5c1b18";
  ctx.fillRect(0, 0, 256, 256);

  // Dark forest green bands
  ctx.fillStyle = "rgba(24, 58, 38, 0.78)";
  for (let i = 0; i < 256; i += 64) {
    ctx.fillRect(i, 0, 24, 256);
    ctx.fillRect(0, i, 256, 24);
  }
  // Charcoal overchecks
  ctx.fillStyle = "rgba(18, 20, 24, 0.65)";
  for (let i = 28; i < 256; i += 64) {
    ctx.fillRect(i, 0, 8, 256);
    ctx.fillRect(0, i, 256, 8);
  }
  // Ochre/gold thin stripes
  ctx.fillStyle = "rgba(218, 168, 72, 0.85)";
  for (let i = 10; i < 256; i += 64) {
    ctx.fillRect(i, 0, 3, 256);
    ctx.fillRect(0, i, 256, 3);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  return tex;
}

function makeSoftCircleTex(inner: string, mid: string, outer: string): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext("2d")!;
  const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 60);
  g.addColorStop(0, inner);
  g.addColorStop(0.45, mid);
  g.addColorStop(1, outer);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

interface WallPiece {
  group: THREE.Group;
  normal: THREE.Vector3; // outward normal in world XZ
  currentScaleY: number;
}

interface SmokePuff {
  sprite: THREE.Sprite;
  phase: number;
  speed: number;
  driftX: number;
  driftZ: number;
}

export class CutawayCroft {
  public readonly group = new THREE.Group();
  public wallMode: WallMode = "auto";
  public readonly hearthLight: THREE.PointLight;
  public readonly spinningWheelMesh: THREE.Group;
  public isWheelSpinning = false;

  private walls: WallPiece[] = [];
  private roofSouthGroup = new THREE.Group();
  private roofNorthGroup = new THREE.Group();
  private roofSouthOpen = 1; // 1 = hidden/cutaway, 0 = full
  private roofNorthOpen = 0;
  private flames: THREE.Mesh[] = [];
  private smokePuffs: SmokePuff[] = [];
  private emberMat: THREE.MeshStandardMaterial;

  // Dimensions of the Kilmartin Highland blackhouse
  private readonly W = 7.4;
  private readonly D = 5.0;
  private readonly H = 2.35;
  private readonly T = 0.54; // thick dry-stone rubble walls

  constructor(mediaBase = "../media/") {
    this.group.name = "KilmartinCutawayCroft";
    const loader = new THREE.TextureLoader();
    const texBase = `${mediaBase}textures/`;

    const stone = loadPbrTex(loader, texBase, "castle_wall_slates", 2.4, 1.1);
    const thatch = loadPbrTex(loader, texBase, "reed_roof_04", 3.2, 2.2);
    const planks = loadPbrTex(loader, texBase, "brown_planks_03", 2, 2);
    const cobble = loadPbrTex(loader, texBase, "dry_river_pebbles", 3.5, 2.5);

    const stoneMat = new THREE.MeshStandardMaterial({
      map: stone.map,
      normalMap: stone.normalMap,
      normalScale: new THREE.Vector2(1.1, 1.1),
      roughnessMap: stone.roughnessMap,
      roughness: 0.92,
      color: new THREE.Color("#9e9a92"),
    });

    const stoneCapMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color("#5c5a54"),
      roughness: 0.95,
    });

    const thatchMat = new THREE.MeshStandardMaterial({
      map: thatch.map,
      normalMap: thatch.normalMap,
      normalScale: new THREE.Vector2(1.25, 1.25),
      roughnessMap: thatch.roughnessMap,
      roughness: 0.95,
      color: new THREE.Color("#8b734e"),
    });

    const woodMat = new THREE.MeshStandardMaterial({
      map: planks.map,
      normalMap: planks.normalMap,
      roughnessMap: planks.roughnessMap,
      roughness: 0.84,
      color: new THREE.Color("#9b734c"),
    });

    const darkWoodMat = new THREE.MeshStandardMaterial({
      map: planks.map,
      roughness: 0.88,
      color: new THREE.Color("#5a3f28"),
    });

    const ironMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color("#252426"),
      roughness: 0.58,
      metalness: 0.72,
    });

    // 1. Cobblestone floor with baked ambient occlusion darkening around walls
    const floorGeo = new THREE.PlaneGeometry(this.W - 0.3, this.D - 0.3, 12, 10);
    floorGeo.rotateX(-Math.PI / 2);
    const posAttr = floorGeo.attributes.position;
    const colors = new Float32Array(posAttr.count * 3);
    for (let i = 0; i < posAttr.count; i++) {
      const fx = posAttr.getX(i);
      const fz = posAttr.getZ(i);
      const edgeDistX = (this.W * 0.5 - 0.25) - Math.abs(fx);
      const edgeDistZ = (this.D * 0.5 - 0.25) - Math.abs(fz);
      const edgeAO = THREE.MathUtils.clamp(Math.min(edgeDistX, edgeDistZ) / 1.15, 0.42, 1.0);
      // Warm glow near central hearth
      const hearthDist = Math.hypot(fx - 0.25, fz - 0.15);
      const hearthWarm = THREE.MathUtils.clamp(1.18 - hearthDist * 0.12, 0.82, 1.18);
      colors[i * 3] = edgeAO * hearthWarm;
      colors[i * 3 + 1] = edgeAO * (0.94 + (hearthWarm - 0.9) * 0.45);
      colors[i * 3 + 2] = edgeAO * 0.86;
    }
    floorGeo.setAttribute("color", new THREE.BufferAttribute(colors, 3));

    const floorMat = new THREE.MeshStandardMaterial({
      map: cobble.map,
      normalMap: cobble.normalMap,
      roughnessMap: cobble.roughnessMap,
      roughness: 0.9,
      vertexColors: true,
      color: new THREE.Color("#8d8376"),
    });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.position.y = 0.04;
    floor.receiveShadow = true;
    this.group.add(floor);

    // Low stone foundation plinth
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(this.W + 0.3, 0.22, this.D + 0.3), stoneMat);
    plinth.position.y = -0.06;
    plinth.receiveShadow = true;
    this.group.add(plinth);

    // 2. Four directional walls (each anchored at y=0 so scale.y drops cleanly into a stub!)
    const addWall = (
      name: string,
      normal: THREE.Vector3,
      build: (g: THREE.Group) => void
    ) => {
      const g = new THREE.Group();
      g.name = name;
      build(g);
      this.group.add(g);
      this.walls.push({ group: g, normal, currentScaleY: 1 });
    };

    const halfW = this.W * 0.5;
    const halfD = this.D * 0.5;

    // North wall (-Z, back wall)
    addWall("WallNorth", new THREE.Vector3(0, 0, -1), (g) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(this.W, this.H, this.T), stoneMat);
      m.position.set(0, this.H * 0.5, -halfD + this.T * 0.5);
      m.castShadow = true;
      m.receiveShadow = true;
      g.add(m);
      const cap = new THREE.Mesh(new THREE.BoxGeometry(this.W + 0.04, 0.08, this.T + 0.04), stoneCapMat);
      cap.position.set(0, this.H + 0.03, -halfD + this.T * 0.5);
      g.add(cap);
    });

    // South wall (+Z, front wall with doorway opening on the right-center x=1.55)
    addWall("WallSouth", new THREE.Vector3(0, 0, 1), (g) => {
      // Left segment (-3.7 to +0.85 -> width 4.55)
      const left = new THREE.Mesh(new THREE.BoxGeometry(4.55, this.H, this.T), stoneMat);
      left.position.set(-1.425, this.H * 0.5, halfD - this.T * 0.5);
      left.castShadow = true;
      left.receiveShadow = true;
      g.add(left);
      // Right segment (+2.05 to +3.7 -> width 1.65)
      const right = new THREE.Mesh(new THREE.BoxGeometry(1.65, this.H, this.T), stoneMat);
      right.position.set(2.875, this.H * 0.5, halfD - this.T * 0.5);
      right.castShadow = true;
      right.receiveShadow = true;
      g.add(right);
      // Timber lintel above doorway
      const lintel = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.42, this.T + 0.04), darkWoodMat);
      lintel.name = "DoorLintel";
      lintel.position.set(1.45, this.H - 0.21, halfD - this.T * 0.5);
      lintel.castShadow = true;
      g.add(lintel);
      // Door jambs
      for (const jx of [0.88, 2.02]) {
        const jamb = new THREE.Mesh(new THREE.BoxGeometry(0.11, this.H - 0.4, this.T + 0.06), darkWoodMat);
        jamb.position.set(jx, (this.H - 0.4) * 0.5, halfD - this.T * 0.5);
        g.add(jamb);
      }
    });

    // West wall (-X, left gable wall)
    addWall("WallWest", new THREE.Vector3(-1, 0, 0), (g) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(this.T, this.H, this.D - this.T * 1.9), stoneMat);
      m.position.set(-halfW + this.T * 0.5, this.H * 0.5, 0);
      m.castShadow = true;
      m.receiveShadow = true;
      g.add(m);
    });

    // East wall (+X, right gable wall with small deep-set window)
    addWall("WallEast", new THREE.Vector3(1, 0, 0), (g) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(this.T, this.H, this.D - this.T * 1.9), stoneMat);
      m.position.set(halfW - this.T * 0.5, this.H * 0.5, 0);
      m.castShadow = true;
      m.receiveShadow = true;
      g.add(m);
    });

    // Low mossy courtyard kerb outside front-left (matching concept art!)
    const kerb1 = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.52, 0.46), stoneMat);
    kerb1.position.set(-1.7, 0.24, halfD + 1.15);
    kerb1.castShadow = true;
    kerb1.receiveShadow = true;
    this.group.add(kerb1);
    const kerb2 = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.52, 1.5), stoneMat);
    kerb2.position.set(-3.45, 0.24, halfD + 0.55);
    kerb2.castShadow = true;
    kerb2.receiveShadow = true;
    this.group.add(kerb2);

    // 3. Pitched Thatched Roof split into North (-Z) and South (+Z) halves for authentic cutaway!
    const slopeLen = 3.45;
    const roofAngle = 0.62; // ~35.5 deg Highland thatch pitch
    const ridgeY = this.H + Math.sin(roofAngle) * (slopeLen * 0.5) + 0.72;

    // Back roof half (-Z)
    const backSlope = new THREE.Mesh(new THREE.BoxGeometry(this.W + 1.05, 0.44, slopeLen), thatchMat);
    backSlope.position.set(0, this.H + 0.85, -1.35);
    backSlope.rotation.x = -roofAngle;
    backSlope.castShadow = true;
    backSlope.receiveShadow = true;
    this.roofNorthGroup.add(backSlope);

    // Back timber rafters visible from cutaway inside!
    for (let rx = -3.0; rx <= 3.0; rx += 1.2) {
      const rafter = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, slopeLen - 0.35), darkWoodMat);
      rafter.position.set(rx, this.H + 0.65, -1.25);
      rafter.rotation.x = -roofAngle;
      this.roofNorthGroup.add(rafter);
    }
    // Ridgepole
    const ridge = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, this.W + 0.9, 8), thatchMat);
    ridge.rotation.z = Math.PI / 2;
    ridge.position.set(0, ridgeY - 0.05, 0);
    this.roofNorthGroup.add(ridge);

    // Gable end triangles attached to North roof group so back cutaway frames nicely
    const gableShape = new THREE.Shape();
    gableShape.moveTo(-halfD + 0.15, 0);
    gableShape.lineTo(halfD - 0.15, 0);
    gableShape.lineTo(0, 1.82);
    gableShape.closePath();
    const gableGeo = new THREE.ExtrudeGeometry(gableShape, { depth: this.T * 0.9, bevelEnabled: false });
    gableGeo.rotateY(Math.PI / 2);
    const westGable = new THREE.Mesh(gableGeo, stoneMat);
    westGable.position.set(-halfW + 0.03, this.H - 0.05, 0);
    westGable.castShadow = true;
    this.roofNorthGroup.add(westGable);

    const eastGable = new THREE.Mesh(gableGeo, stoneMat);
    eastGable.position.set(halfW - this.T * 0.93, this.H - 0.05, 0);
    eastGable.castShadow = true;
    this.roofNorthGroup.add(eastGable);
    this.group.add(this.roofNorthGroup);

    // Front roof half (+Z) — drops/hides cleanly in cutaway mode!
    const frontSlope = new THREE.Mesh(new THREE.BoxGeometry(this.W + 1.05, 0.44, slopeLen), thatchMat);
    frontSlope.position.set(0, this.H + 0.85, 1.35);
    frontSlope.rotation.x = roofAngle;
    frontSlope.castShadow = true;
    frontSlope.receiveShadow = true;
    this.roofSouthGroup.add(frontSlope);
    for (let rx = -3.0; rx <= 3.0; rx += 1.2) {
      const rafter = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, slopeLen - 0.35), darkWoodMat);
      rafter.position.set(rx, this.H + 0.65, 1.25);
      rafter.rotation.x = roofAngle;
      this.roofSouthGroup.add(rafter);
    }
    this.group.add(this.roofSouthGroup);

    // 4. INTERIOR: Central Peat Hearth, Glowing Embers, Flames, Cauldron, Smoke
    const hearthX = 0.25;
    const hearthZ = 0.15;
    for (let i = 0; i < 11; i++) {
      const a = (i / 11) * Math.PI * 2;
      const st = new THREE.Mesh(new THREE.DodecahedronGeometry(0.16 + (i % 3) * 0.03, 0), stoneMat);
      st.scale.set(1.2, 0.65, 1.0);
      st.position.set(hearthX + Math.cos(a) * 0.56, 0.12, hearthZ + Math.sin(a) * 0.52);
      st.rotation.y = a;
      this.group.add(st);
    }
    this.emberMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color("#2a1208"),
      emissive: new THREE.Color("#ff5a14"),
      emissiveIntensity: 2.2,
      roughness: 0.9,
    });
    const embers = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.48, 0.12, 12), this.emberMat);
    embers.position.set(hearthX, 0.1, hearthZ);
    this.group.add(embers);

    // Peat logs on fire
    for (let i = 0; i < 4; i++) {
      const log = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.1, 0.12), darkWoodMat);
      log.position.set(hearthX + (i - 1.5) * 0.08, 0.18, hearthZ + (i % 2 === 0 ? 0.06 : -0.06));
      log.rotation.set(0.12, i * 0.85, 0.18);
      this.group.add(log);
    }

    // Multi-plane flame sprites
    const flameTex = makeSoftCircleTex(
      "rgba(255, 250, 210, 1.0)",
      "rgba(255, 140, 32, 0.85)",
      "rgba(220, 48, 8, 0.0)"
    );
    const flameMat = new THREE.MeshBasicMaterial({
      map: flameTex,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    for (let i = 0; i < 4; i++) {
      const fl = new THREE.Mesh(new THREE.PlaneGeometry(0.58 - i * 0.06, 0.82 - i * 0.08), flameMat);
      fl.position.set(hearthX + (i - 1.5) * 0.07, 0.48, hearthZ + (i % 2 === 0 ? 0.04 : -0.04));
      fl.rotation.y = (i * Math.PI) / 4;
      this.group.add(fl);
      this.flames.push(fl);
    }

    // Iron cauldron beside hearth
    const cauldron = new THREE.Mesh(new THREE.SphereGeometry(0.24, 12, 10), ironMat);
    cauldron.scale.set(1, 0.85, 1);
    cauldron.position.set(hearthX + 0.62, 0.24, hearthZ + 0.42);
    cauldron.castShadow = true;
    this.group.add(cauldron);

    // Warm hearth PointLight (non-shadow-casting for mobile perf!)
    this.hearthLight = new THREE.PointLight("#ff9842", 7.5, 9.5, 1.6);
    this.hearthLight.position.set(hearthX, 1.05, hearthZ);
    this.group.add(this.hearthLight);

    // Rising peat smoke puffs
    const smokeTex = makeSoftCircleTex(
      "rgba(224, 224, 226, 0.44)",
      "rgba(186, 192, 198, 0.2)",
      "rgba(160, 168, 174, 0.0)"
    );
    for (let i = 0; i < 7; i++) {
      const mat = new THREE.SpriteMaterial({
        map: smokeTex,
        transparent: true,
        depthWrite: false,
        opacity: 0.36,
      });
      const sp = new THREE.Sprite(mat);
      sp.position.set(hearthX, 0.9 + i * 0.55, hearthZ);
      this.group.add(sp);
      this.smokePuffs.push({
        sprite: sp,
        phase: i / 7,
        speed: 0.16 + (i % 3) * 0.03,
        driftX: (i % 2 === 0 ? 1 : -1) * 0.16,
        driftZ: -0.12 - (i % 3) * 0.05,
      });
    }

    // 5. INTERIOR FURNITURE (Period-accurate 1841 Argyll croft!)
    // Box Bed with Highland tartan blanket (back-left)
    const bedGroup = new THREE.Group();
    bedGroup.position.set(-2.05, 0.04, -1.25);
    const bedBase = new THREE.Mesh(new THREE.BoxGeometry(2.05, 0.52, 1.32), darkWoodMat);
    bedBase.position.y = 0.26;
    bedBase.castShadow = true;
    bedBase.receiveShadow = true;
    bedGroup.add(bedBase);
    const mattress = new THREE.Mesh(
      new THREE.BoxGeometry(1.92, 0.18, 1.2),
      new THREE.MeshStandardMaterial({ map: makeTartanTexture(), roughness: 0.92 })
    );
    mattress.position.y = 0.58;
    bedGroup.add(mattress);
    const pillow = new THREE.Mesh(
      new THREE.BoxGeometry(0.42, 0.16, 0.72),
      new THREE.MeshStandardMaterial({ color: "#d7cdb8", roughness: 0.95 })
    );
    pillow.position.set(-0.68, 0.68, 0);
    bedGroup.add(pillow);
    const headboard = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.15, 1.34), darkWoodMat);
    headboard.position.set(-0.98, 0.58, 0);
    bedGroup.add(headboard);
    this.group.add(bedGroup);

    // Spinning Wheel (front-left by hearth, where Annabella works!)
    const spinGroup = new THREE.Group();
    spinGroup.position.set(-1.18, 0.04, 0.52);
    spinGroup.rotation.y = 0.42;
    const basePlank = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.07, 0.34), woodMat);
    basePlank.position.y = 0.42;
    spinGroup.add(basePlank);
    for (const [lx, lz] of [[-0.32, -0.12], [-0.32, 0.12], [0.32, 0]]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.032, 0.44, 6), woodMat);
      leg.position.set(lx, 0.21, lz);
      spinGroup.add(leg);
    }
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.035, 0.52, 6), woodMat);
    post.position.set(-0.18, 0.68, 0);
    spinGroup.add(post);

    this.spinningWheelMesh = new THREE.Group();
    this.spinningWheelMesh.position.set(-0.18, 0.88, 0);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.026, 8, 18), woodMat);
    this.spinningWheelMesh.add(rim);
    for (let s = 0; s < 6; s++) {
      const spoke = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.62, 5), woodMat);
      spoke.rotation.z = (s * Math.PI) / 6;
      this.spinningWheelMesh.add(spoke);
    }
    spinGroup.add(this.spinningWheelMesh);
    this.group.add(spinGroup);

    // Stool next to spinning wheel
    const stool = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.24, 0.42, 8), woodMat);
    stool.position.set(-1.68, 0.25, 0.66);
    stool.castShadow = true;
    this.group.add(stool);

    // Wooden Kist (storage chest, front-left corner)
    const kist = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.56, 0.54), darkWoodMat);
    kist.position.set(-2.45, 0.32, 1.32);
    kist.rotation.y = 0.08;
    kist.castShadow = true;
    kist.receiveShadow = true;
    this.group.add(kist);

    // Rustic Table & Bench (back-right)
    const tableGroup = new THREE.Group();
    tableGroup.position.set(2.05, 0.04, -1.05);
    const top = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.09, 0.82), woodMat);
    top.position.y = 0.72;
    top.castShadow = true;
    top.receiveShadow = true;
    tableGroup.add(top);
    for (const [tx, tz] of [[-0.6, -0.3], [0.6, -0.3], [-0.6, 0.3], [0.6, 0.3]]) {
      const tleg = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.72, 0.09), darkWoodMat);
      tleg.position.set(tx, 0.36, tz);
      tableGroup.add(tleg);
    }
    // Earthenware bowl & mug on table
    const bowl = new THREE.Mesh(
      new THREE.CylinderGeometry(0.14, 0.09, 0.09, 10),
      new THREE.MeshStandardMaterial({ color: "#9c6d4e", roughness: 0.78 })
    );
    bowl.position.set(-0.24, 0.81, 0.08);
    tableGroup.add(bowl);
    const lantern = new THREE.Mesh(
      new THREE.CylinderGeometry(0.06, 0.07, 0.2, 8),
      new THREE.MeshStandardMaterial({ color: "#b89048", emissive: "#ff9b38", emissiveIntensity: 0.85, roughness: 0.45 })
    );
    lantern.position.set(0.35, 0.86, -0.1);
    tableGroup.add(lantern);
    this.group.add(tableGroup);
  }

  public update(dt: number, elapsed: number, cameraPos: THREE.Vector3): void {
    // 1. Sims-style cutaway wall calculation
    const toCam = new THREE.Vector3(
      cameraPos.x - this.group.position.x,
      0,
      cameraPos.z - this.group.position.z
    ).normalize();

    const rate = 1 - Math.exp(-8.0 * Math.min(dt, 0.1));

    for (const w of this.walls) {
      let targetScale = 1.0;
      if (this.wallMode === "down") {
        targetScale = 0.16;
      } else if (this.wallMode === "up") {
        targetScale = 1.0;
      } else {
        // Auto cutaway: drop walls facing the camera
        const dot = w.normal.dot(toCam);
        targetScale = dot > 0.12 ? 0.16 : 1.0;
      }
      w.currentScaleY += (targetScale - w.currentScaleY) * rate;
      w.group.scale.y = w.currentScaleY;
      const lintel = w.group.getObjectByName("DoorLintel");
      if (lintel) lintel.visible = w.currentScaleY > 0.45;
    }

    // Roof cutaway
    let targetSouthOpen = 0;
    let targetNorthOpen = 0;
    if (this.wallMode === "down") {
      targetSouthOpen = 1;
      targetNorthOpen = 1;
    } else if (this.wallMode === "up") {
      targetSouthOpen = 0;
      targetNorthOpen = 0;
    } else {
      // Auto cutaway: hide whichever roof slope faces the camera (South if cam is +Z, North if cam is -Z)
      targetSouthOpen = toCam.z > -0.15 ? 1 : 0;
      targetNorthOpen = toCam.z < -0.25 ? 1 : 0;
    }
    this.roofSouthOpen += (targetSouthOpen - this.roofSouthOpen) * rate;
    this.roofNorthOpen += (targetNorthOpen - this.roofNorthOpen) * rate;

    this.roofSouthGroup.visible = this.roofSouthOpen < 0.96;
    this.roofSouthGroup.position.y = this.roofSouthOpen * 1.4;
    this.roofSouthGroup.scale.setScalar(Math.max(0.01, 1 - this.roofSouthOpen * 0.95));

    this.roofNorthGroup.visible = this.roofNorthOpen < 0.96;
    this.roofNorthGroup.position.y = this.roofNorthOpen * 1.4;
    this.roofNorthGroup.scale.setScalar(Math.max(0.01, 1 - this.roofNorthOpen * 0.95));

    // 2. Hearth fire flicker + rising peat smoke
    const flicker =
      Math.sin(elapsed * 9.3) * 0.55 +
      Math.sin(elapsed * 16.7 + 1.2) * 0.35 +
      Math.cos(elapsed * 5.1) * 0.25;
    this.hearthLight.intensity = 7.4 + flicker * 1.25;
    this.emberMat.emissiveIntensity = 2.1 + flicker * 0.35;

    for (let i = 0; i < this.flames.length; i++) {
      const fl = this.flames[i];
      const s = 0.88 + Math.sin(elapsed * 11 + i * 1.7) * 0.16;
      fl.scale.set(0.95 + Math.cos(elapsed * 8 + i) * 0.08, s, 1);
    }

    for (const p of this.smokePuffs) {
      p.phase = (p.phase + dt * p.speed) % 1;
      const t = p.phase;
      p.sprite.position.set(
        0.25 + p.driftX * t * 2.2 + Math.sin(elapsed * 1.2 + t * 5) * 0.14,
        0.85 + t * 4.4,
        0.15 + p.driftZ * t * 2.2
      );
      const scale = 0.55 + t * 1.65;
      p.sprite.scale.set(scale, scale, 1);
      (p.sprite.material as THREE.SpriteMaterial).opacity = Math.sin(t * Math.PI) * 0.36;
    }

    // 3. Spinning wheel animation when Annabella is spinning
    if (this.isWheelSpinning) {
      this.spinningWheelMesh.rotation.z -= dt * 4.2;
    }
  }
}
