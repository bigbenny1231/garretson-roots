import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import {
  applyAntiTilingAndGrime,
  makeRoofUndersideTexture,
  populateLivedInInterior,
  createRealisticHearthFire,
  createCastIronCauldron,
  type RealisticHearthFire,
} from "./VisualBarHelpers";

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
    map: prep(baseUrl + name + "_diff.jpg", true),
    normalMap: prep(baseUrl + name + "_nor.jpg", false),
    roughnessMap: prep(baseUrl + name + "_rough.jpg", false),
  };
}

function makeTartanTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#7a221d";
  ctx.fillRect(0, 0, 256, 256);
  ctx.fillStyle = "rgba(26, 72, 46, 0.8)";
  for (let i = 0; i < 256; i += 64) {
    ctx.fillRect(i, 0, 24, 256);
    ctx.fillRect(0, i, 256, 24);
  }
  ctx.fillStyle = "rgba(18, 20, 24, 0.6)";
  for (let i = 28; i < 256; i += 64) {
    ctx.fillRect(i, 0, 8, 256);
    ctx.fillRect(0, i, 256, 8);
  }
  ctx.fillStyle = "rgba(232, 182, 82, 0.88)";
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

function makeThatchFringeTex(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 128;
  const ctx = c.getContext("2d")!;
  ctx.clearRect(0, 0, 256, 128);
  for (let i = 0; i < 160; i++) {
    const x = (i / 160) * 256;
    const len = 54 + ((i * 37) % 62);
    const w = 2.5 + (i % 3);
    ctx.fillStyle = i % 3 === 0 ? "#8a6f45" : i % 3 === 1 ? "#6e5634" : "#a38758";
    ctx.fillRect(x, 0, w, len);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.repeat.set(5, 1);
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
  normal: THREE.Vector3;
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
  public readonly spinningWheelPivot = new THREE.Group();
  public isWheelSpinning = false;

  private walls: WallPiece[] = [];
  private roofSouthGroup = new THREE.Group();
  private roofNorthGroup = new THREE.Group();
  private roofSouthOpen = 1;
  private roofNorthOpen = 0;
  private smokePuffs: SmokePuff[] = [];
  private hearthFire!: RealisticHearthFire;
  private mediaBase: string;
  private tableAnchor = new THREE.Group();
  private candleFlame: THREE.Mesh | null = null;
  private candleLight: THREE.PointLight | null = null;
  private hazeSprites: THREE.Sprite[] = [];

  private readonly W = 7.4;
  private readonly D = 5.0;
  private readonly H = 2.35;
  private readonly T = 0.54;

  constructor(mediaBase = "../media/") {
    this.mediaBase = mediaBase;
    this.group.name = "KilmartinCutawayCroft";
    const loader = new THREE.TextureLoader();
    const texBase = mediaBase + "textures/";

    const stone = loadPbrTex(loader, texBase, "castle_wall_slates", 2.4, 1.1);
    const thatch = loadPbrTex(loader, texBase, "thatch_roof_angled", 3.8, 2.6);
    const thatchUnder = loadPbrTex(loader, texBase, "reed_roof_04", 4.2, 2.8);
    const planks = loadPbrTex(loader, texBase, "brown_planks_03", 2, 2);
    const cobble = loadPbrTex(loader, texBase, "dry_river_pebbles", 3.5, 2.5);

    const stoneMat = applyAntiTilingAndGrime(new THREE.MeshStandardMaterial({
      map: stone.map,
      normalMap: stone.normalMap,
      normalScale: new THREE.Vector2(2.2, 2.2),
      roughnessMap: stone.roughnessMap,
      roughness: 0.92,
      envMapIntensity: 0.78,
      color: new THREE.Color("#aea79a"),
    }), { grimeHeight: 0.72, grimeStrength: 0.48, noiseScale: 1.55, noiseStrength: 0.20 });

    const stoneCapMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color("#6e725e"), // mossy top cap
      roughness: 0.94,
      envMapIntensity: 0.7,
    });

    const thatchMat = new THREE.MeshStandardMaterial({
      map: thatch.map,
      normalMap: thatch.normalMap,
      normalScale: new THREE.Vector2(1.35, 1.35),
      roughnessMap: thatch.roughnessMap,
      roughness: 0.94,
      envMapIntensity: 0.75,
      color: new THREE.Color("#b09464"),
    });

    const fringeMat = new THREE.MeshStandardMaterial({
      map: makeThatchFringeTex(),
      alphaTest: 0.35,
      side: THREE.DoubleSide,
      roughness: 0.95,
      envMapIntensity: 0.7,
    });

    const woodMat = new THREE.MeshStandardMaterial({
      map: planks.map,
      normalMap: planks.normalMap,
      roughnessMap: planks.roughnessMap,
      roughness: 0.82,
      envMapIntensity: 0.8,
      color: new THREE.Color("#b48658"),
    });

    const darkWoodMat = new THREE.MeshStandardMaterial({
      map: planks.map,
      roughness: 0.86,
      envMapIntensity: 0.75,
      color: new THREE.Color("#6f4f34"),
    });

    const ironMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color("#2a292d"),
      roughness: 0.52,
      metalness: 0.76,
      envMapIntensity: 1.0,
    });

    // 1. Cobblestone floor with warm baked hearth glow & corner AO
    const floorGeo = new THREE.PlaneGeometry(this.W - 0.3, this.D - 0.3, 12, 10);
    floorGeo.rotateX(-Math.PI / 2);
    const posAttr = floorGeo.attributes.position;
    const colors = new Float32Array(posAttr.count * 3);
    for (let i = 0; i < posAttr.count; i++) {
      const fx = posAttr.getX(i);
      const fz = posAttr.getZ(i);
      const edgeDistX = this.W * 0.5 - 0.25 - Math.abs(fx);
      const edgeDistZ = this.D * 0.5 - 0.25 - Math.abs(fz);
      const edgeAO = THREE.MathUtils.clamp(Math.min(edgeDistX, edgeDistZ) / 1.05, 0.5, 1.0);
      const hearthDist = Math.hypot(fx - 0.25, fz - 0.15);
      const hearthWarm = THREE.MathUtils.clamp(1.24 - hearthDist * 0.11, 0.88, 1.24);
      colors[i * 3] = edgeAO * hearthWarm;
      colors[i * 3 + 1] = edgeAO * (0.96 + (hearthWarm - 0.9) * 0.45);
      colors[i * 3 + 2] = edgeAO * 0.9;
    }
    floorGeo.setAttribute("color", new THREE.BufferAttribute(colors, 3));

    const floor = new THREE.Mesh(
      floorGeo,
      new THREE.MeshStandardMaterial({
        map: cobble.map,
        normalMap: cobble.normalMap,
        roughnessMap: cobble.roughnessMap,
        roughness: 0.88,
        vertexColors: true,
        envMapIntensity: 0.85,
        color: new THREE.Color("#a89c8e"),
      })
    );
    floor.position.y = 0.04;
    floor.receiveShadow = true;
    this.group.add(floor);

    const plinth = new THREE.Mesh(new THREE.BoxGeometry(this.W + 0.3, 0.22, this.D + 0.3), stoneMat);
    plinth.position.y = -0.06;
    plinth.receiveShadow = true;
    this.group.add(plinth);

    // 2. Four directional walls
    const addWall = (name: string, normal: THREE.Vector3, build: (g: THREE.Group) => void) => {
      const g = new THREE.Group();
      g.name = name;
      build(g);
      this.group.add(g);
      this.walls.push({ group: g, normal, currentScaleY: 1 });
    };

    const halfW = this.W * 0.5;
    const halfD = this.D * 0.5;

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

    addWall("WallSouth", new THREE.Vector3(0, 0, 1), (g) => {
      const left = new THREE.Mesh(new THREE.BoxGeometry(4.55, this.H, this.T), stoneMat);
      left.position.set(-1.425, this.H * 0.5, halfD - this.T * 0.5);
      left.castShadow = true;
      left.receiveShadow = true;
      g.add(left);
      const right = new THREE.Mesh(new THREE.BoxGeometry(1.65, this.H, this.T), stoneMat);
      right.position.set(2.875, this.H * 0.5, halfD - this.T * 0.5);
      right.castShadow = true;
      right.receiveShadow = true;
      g.add(right);
      const lintel = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.42, this.T + 0.04), darkWoodMat);
      lintel.name = "DoorLintel";
      lintel.position.set(1.45, this.H - 0.21, halfD - this.T * 0.5);
      lintel.castShadow = true;
      g.add(lintel);
      for (const jx of [0.88, 2.02]) {
        const jamb = new THREE.Mesh(new THREE.BoxGeometry(0.11, this.H - 0.4, this.T + 0.06), darkWoodMat);
        jamb.position.set(jx, (this.H - 0.4) * 0.5, halfD - this.T * 0.5);
        g.add(jamb);
      }
    });

    addWall("WallWest", new THREE.Vector3(-1, 0, 0), (g) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(this.T, this.H, this.D - this.T * 1.9), stoneMat);
      m.position.set(-halfW + this.T * 0.5, this.H * 0.5, 0);
      m.castShadow = true;
      m.receiveShadow = true;
      g.add(m);
    });

    addWall("WallEast", new THREE.Vector3(1, 0, 0), (g) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(this.T, this.H, this.D - this.T * 1.9), stoneMat);
      m.position.set(halfW - this.T * 0.5, this.H * 0.5, 0);
      m.castShadow = true;
      m.receiveShadow = true;
      g.add(m);
    });

    // Low stacked irregular dry-stone courtyard kerb (flat angular fieldstones, never bowling balls!)
    const mossCapMat = new THREE.MeshStandardMaterial({ color: "#526332", roughness: 0.96, envMapIntensity: 0.58 });
    for (let course = 0; course < 2; course++) {
      for (let i = 0; i < 11; i++) {
        const kx = -3.45 + i * 0.36 + (course * 0.16);
        const kz = halfD + 1.12 + ((i + course) % 2) * 0.03;
        const sw = 0.28 + ((i * 7 + course * 3) % 4) * 0.04;
        const sh = 0.13 + ((i + course) % 3) * 0.025;
        const sd = 0.26 + ((i * 5) % 3) * 0.035;
        const st = new THREE.Mesh(new THREE.BoxGeometry(sw, sh, sd), stoneMat);
        st.position.set(kx, 0.07 + course * 0.145, kz);
        st.rotation.set(((i % 3) - 1) * 0.04, ((i * 11 + course) % 7 - 3) * 0.08, ((i % 2) - 0.5) * 0.04);
        st.castShadow = true;
        st.receiveShadow = true;
        this.group.add(st);
        if (course === 1 && i % 3 === 0) {
          const moss = new THREE.Mesh(new THREE.BoxGeometry(sw * 0.72, 0.035, sd * 0.65), mossCapMat);
          moss.position.set(kx, 0.07 + course * 0.145 + sh * 0.52, kz);
          moss.rotation.y = i * 0.4;
          this.group.add(moss);
        }
      }
    }
    for (let course = 0; course < 2; course++) {
      for (let i = 0; i < 5; i++) {
        const kz = halfD + 0.06 + i * 0.27 + course * 0.11;
        const st = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.14, 0.25), stoneMat);
        st.position.set(-3.45, 0.07 + course * 0.145, kz);
        st.rotation.y = ((i + course) % 3 - 1) * 0.09;
        st.castShadow = true;
        st.receiveShadow = true;
        this.group.add(st);
      }
    }

    // 3. Pitched Thatched Roof with ragged overhanging thatch eaves!
    const slopeLen = 3.55;
    const roofAngle = 0.62;
    const ridgeY = this.H + Math.sin(roofAngle) * (slopeLen * 0.5) + 0.74;

    const thatchUnderMat = applyAntiTilingAndGrime(new THREE.MeshStandardMaterial({
      map: thatchUnder.map,
      normalMap: thatchUnder.normalMap,
      normalScale: new THREE.Vector2(1.85, 1.85),
      roughnessMap: thatchUnder.roughnessMap,
      color: new THREE.Color("#8b724e"), // warm bundled straw & heather thatch with subtle peat-smoke tone
      roughness: 0.96,
      envMapIntensity: 0.45,
    }), { grimeHeight: 0.3, grimeStrength: 0.18, noiseScale: 1.9, noiseStrength: 0.24 });

    const backSlope = new THREE.Mesh(
      new THREE.BoxGeometry(this.W + 1.15, 0.44, slopeLen),
      [thatchMat, thatchMat, thatchMat, thatchUnderMat, thatchMat, thatchMat]
    );
    backSlope.position.set(0, this.H + 0.86, -1.35);
    backSlope.rotation.x = -roofAngle;
    backSlope.castShadow = true;
    backSlope.receiveShadow = true;
    this.roofNorthGroup.add(backSlope);

    // Thick rounded bundled straw eave bolster (replaces jagged sawtooth comb!)
    const eaveBolster = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.21, this.W + 1.18, 10), thatchMat);
    eaveBolster.rotation.z = Math.PI / 2;
    eaveBolster.position.set(0, this.H - 0.12, -2.85);
    this.roofNorthGroup.add(eaveBolster);

    // 3D rough debarked round-pole birch rafters (cabers)
    for (let rx = -3.1; rx <= 3.15; rx += 1.04) {
      const rafter = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.068, slopeLen - 0.25, 7), darkWoodMat);
      rafter.rotation.x = Math.PI * 0.5 - roofAngle;
      rafter.position.set(rx, this.H + 0.62, -1.28);
      this.roofNorthGroup.add(rafter);
    }
    // 3D horizontal round-pole hazel purlins & woven heather-wattle laths supporting the straw thatch!
    for (let p = 0; p < 6; p++) {
      const frac = -0.42 + (p / 5) * 0.84;
      const pz = -1.35 + frac * (slopeLen - 0.45) * Math.cos(roofAngle);
      const py = this.H + 0.64 + frac * (slopeLen - 0.45) * Math.sin(roofAngle);
      const purlin = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.042, this.W + 0.55, 7), darkWoodMat);
      purlin.rotation.z = Math.PI / 2;
      purlin.position.set(0, py, pz);
      this.roofNorthGroup.add(purlin);
    }
    const ridge = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.19, this.W + 1.05, 9), thatchMat);
    ridge.rotation.z = Math.PI / 2;
    ridge.position.set(0, ridgeY - 0.05, 0);
    this.roofNorthGroup.add(ridge);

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

    const frontSlope = new THREE.Mesh(new THREE.BoxGeometry(this.W + 1.15, 0.46, slopeLen), thatchMat);
    frontSlope.position.set(0, this.H + 0.86, 1.35);
    frontSlope.rotation.x = roofAngle;
    frontSlope.castShadow = true;
    frontSlope.receiveShadow = true;
    this.roofSouthGroup.add(frontSlope);
    const frontBolster = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.21, this.W + 1.18, 10), thatchMat);
    frontBolster.rotation.z = Math.PI / 2;
    frontBolster.position.set(0, this.H - 0.12, 2.85);
    this.roofSouthGroup.add(frontBolster);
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
      const st = new THREE.Mesh(new THREE.DodecahedronGeometry(0.16 + (i % 3) * 0.03, 1), stoneMat);
      st.scale.set(1.2, 0.65, 1.0);
      st.position.set(hearthX + Math.cos(a) * 0.56, 0.12, hearthZ + Math.sin(a) * 0.52);
      st.rotation.y = a;
      this.group.add(st);
    }
    // Custom GLSL animated peat hearth fire with glowing ember bed, charred peat turves & rising sparks!
    this.hearthFire = createRealisticHearthFire({
      style: "peat",
      radius: 0.44,
      flameHeight: 0.64,
      lightIntensity: 10.5,
      lightDistance: 11.5,
    });
    this.hearthFire.group.position.set(hearthX, 0.05, hearthZ);
    this.group.add(this.hearthFire.group);
    this.hearthLight = this.hearthFire.light;

    // Dark hearth soot & ash ring around peat fire
    const sootDisc = new THREE.Mesh(
      new THREE.CircleGeometry(0.95, 16),
      new THREE.MeshBasicMaterial({ color: "#140e0a", transparent: true, opacity: 0.52, depthWrite: false })
    );
    sootDisc.rotation.x = -Math.PI / 2;
    sootDisc.position.set(hearthX, 0.052, hearthZ);
    this.group.add(sootDisc);

    // Authentic forged cast-iron 3-legged Scottish kail-pot cauldron suspended on iron tripod over the peat fire!
    const cauldron = createCastIronCauldron({
      radius: 0.18,
      standing: true,
      withTripod: true,
      withStew: true,
      withChainHeight: 0.24,
    });
    cauldron.position.set(hearthX, 0.05, hearthZ);
    // Raise the pot itself slightly so it hangs cleanly above the flames while tripod feet rest on hearth stones
    if (cauldron.children[0]) cauldron.children[0].position.y = 0.42;
    this.group.add(cauldron);

    const smokeTex = makeSoftCircleTex("rgba(235, 232, 228, 0.46)", "rgba(204, 206, 208, 0.22)", "rgba(180, 184, 188, 0.0)");
    for (let i = 0; i < 8; i++) {
      const sp = new THREE.Sprite(
        new THREE.SpriteMaterial({ map: smokeTex, transparent: true, depthWrite: false, opacity: 0.4 })
      );
      sp.position.set(hearthX, 0.9 + i * 0.55, hearthZ);
      this.group.add(sp);
      this.smokePuffs.push({
        sprite: sp,
        phase: i / 8,
        speed: 0.16 + (i % 3) * 0.03,
        driftX: (i % 2 === 0 ? 1 : -1) * 0.18,
        driftZ: -0.14 - (i % 3) * 0.05,
      });
    }

    // 5. INTERIOR FURNITURE
    const bedGroup = new THREE.Group();
    bedGroup.position.set(-2.05, 0.04, -1.25);
    const bedBase = new THREE.Mesh(new THREE.BoxGeometry(2.05, 0.52, 1.32), darkWoodMat);
    bedBase.position.y = 0.26;
    bedBase.castShadow = true;
    bedBase.receiveShadow = true;
    bedGroup.add(bedBase);
    const mattress = new THREE.Mesh(
      new THREE.BoxGeometry(1.92, 0.18, 1.2),
      new THREE.MeshStandardMaterial({ map: makeTartanTexture(), roughness: 0.9, envMapIntensity: 0.7 })
    );
    mattress.position.y = 0.58;
    bedGroup.add(mattress);
    const pillow = new THREE.Mesh(
      new THREE.BoxGeometry(0.42, 0.16, 0.72),
      new THREE.MeshStandardMaterial({ color: "#e4dbc7", roughness: 0.92 })
    );
    pillow.position.set(-0.68, 0.68, 0);
    bedGroup.add(pillow);
    const headboard = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.15, 1.34), darkWoodMat);
    headboard.position.set(-0.98, 0.58, 0);
    bedGroup.add(headboard);
    this.group.add(bedGroup);

    // Spinning Wheel anchor (loads real fal spinning_wheel.glb!)
    this.spinningWheelPivot.position.set(-1.12, 0.04, 0.55);
    this.spinningWheelPivot.rotation.y = 0.45;
    this.group.add(this.spinningWheelPivot);

    const stool = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.24, 0.42, 10), woodMat);
    stool.position.set(-1.68, 0.25, 0.66);
    stool.castShadow = true;
    this.group.add(stool);

    const kist = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.56, 0.54), darkWoodMat);
    kist.position.set(-2.45, 0.32, 1.32);
    kist.rotation.y = 0.08;
    kist.castShadow = true;
    kist.receiveShadow = true;
    this.group.add(kist);

    // Table anchor (loads real Poly Haven WoodenTable_01 + Lantern_01!)
    // 3D Instanced projecting fieldstones along inner North & West stone walls for real relief & mortar shadow depth!
    const reliefGeo = new THREE.DodecahedronGeometry(0.16, 0);
    const reliefMesh = new THREE.InstancedMesh(reliefGeo, stoneMat, 72);
    reliefMesh.castShadow = true; reliefMesh.receiveShadow = true;
    const rd = new THREE.Object3D();
    let rSeed = 1841;
    const rRand = () => { rSeed = (rSeed * 1664525 + 1013904223) >>> 0; return rSeed / 4294967296; };
    for (let i = 0; i < 52; i++) {
      const rx = -3.1 + rRand() * 6.2;
      const ry = 0.22 + rRand() * 1.95;
      rd.position.set(rx, ry, -this.D * 0.5 + 0.31);
      rd.rotation.set(rRand() * 0.4, rRand() * 0.5, rRand() * 0.3);
      rd.scale.set(1.1 + rRand() * 0.9, 0.65 + rRand() * 0.45, 0.45 + rRand() * 0.35);
      rd.updateMatrix();
      reliefMesh.setMatrixAt(i, rd.matrix);
    }
    for (let i = 52; i < 72; i++) {
      const rz = -2.0 + rRand() * 4.0;
      const ry = 0.22 + rRand() * 1.95;
      rd.position.set(-this.W * 0.5 + 0.31, ry, rz);
      rd.rotation.set(rRand() * 0.4, Math.PI * 0.5 + rRand() * 0.3, rRand() * 0.3);
      rd.scale.set(1.1 + rRand() * 0.8, 0.65 + rRand() * 0.45, 0.45 + rRand() * 0.35);
      rd.updateMatrix();
      reliefMesh.setMatrixAt(i, rd.matrix);
    }
    this.group.add(reliefMesh);

    // Horizontal smoke-blackened round-pole purlins under the back thatch roof slope
    const purlinMat = new THREE.MeshStandardMaterial({ color: "#2b1e14", roughness: 0.94 });
    for (const [py, pz] of [[this.H + 0.36, -2.08], [this.H + 0.78, -1.42], [this.H + 1.2, -0.76]]) {
      const purl = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.062, this.W + 0.5, 7), purlinMat);
      purl.rotation.z = Math.PI * 0.5;
      purl.position.set(0, py, pz);
      this.roofNorthGroup.add(purl);
    }
    // Exterior Scottish heather thatch-ropes (simmans) weighted with hanging fieldstones along eaves
    const ropeMat = new THREE.MeshStandardMaterial({ color: "#6b5a3e", roughness: 0.95 });
    for (let rx = -3.0; rx <= 3.0; rx += 1.5) {
      const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 3.6, 5), ropeMat);
      rope.position.set(rx, this.H + 1.12, -1.35);
      rope.rotation.x = Math.PI * 0.5 - 0.62;
      this.roofNorthGroup.add(rope);
      const wtStone = new THREE.Mesh(new THREE.DodecahedronGeometry(0.11, 0), stoneMat);
      wtStone.position.set(rx, this.H - 0.14, -2.86);
      this.roofNorthGroup.add(wtStone);
    }

    this.tableAnchor.position.set(2.05, 0.04, -1.05);
    this.group.add(this.tableAnchor);
  }

  public async loadProps(): Promise<void> {
    const loader = new GLTFLoader();
    const loadSafe = (url: string) => loader.loadAsync(url).catch(() => null);

    const [wheelGltf, tableGltf, lanternGltf] = await Promise.all([
      loadSafe(this.mediaBase + "fal/spinning_wheel.glb"),
      loadSafe(this.mediaBase + "props/WoodenTable_01/WoodenTable_01_1k.gltf"),
      loadSafe(this.mediaBase + "props/Lantern_01/Lantern_01_1k.gltf"),
    ]);

    const prep = (scene: THREE.Group, targetH: number) => {
      scene.updateMatrixWorld(true);
      const b = new THREE.Box3().setFromObject(scene);
      const sz = b.getSize(new THREE.Vector3());
      scene.scale.setScalar(targetH / Math.max(0.05, sz.y));
      scene.updateMatrixWorld(true);
      const b2 = new THREE.Box3().setFromObject(scene);
      const c2 = b2.getCenter(new THREE.Vector3());
      scene.position.set(-c2.x, -b2.min.y, -c2.z);
      scene.traverse((o) => {
        if ((o as THREE.Mesh).isMesh) {
          (o as THREE.Mesh).castShadow = true;
          (o as THREE.Mesh).receiveShadow = true;
        }
      });
      return scene;
    };

    if (wheelGltf) {
      this.spinningWheelPivot.add(prep(wheelGltf.scene, 1.02));
    }
    if (tableGltf) {
      const tbl = prep(tableGltf.scene, 0.78);
      tbl.rotation.y = Math.PI * 0.5;
      this.tableAnchor.add(tbl);
    }
    const clutter = await populateLivedInInterior(this.group, this.mediaBase, "scotland");
    this.candleFlame = clutter.candleFlame;
    this.candleLight = clutter.candleLight;
    this.hazeSprites = clutter.hazeSprites;
    if (lanternGltf) {
      const lan = prep(lanternGltf.scene, 0.28);
      lan.position.set(0.28, 0.78, -0.08);
      this.tableAnchor.add(lan);
    }
  }

  public update(dt: number, elapsed: number, cameraPos: THREE.Vector3): void {
    const toCam = new THREE.Vector3(
      cameraPos.x - this.group.position.x,
      0,
      cameraPos.z - this.group.position.z
    ).normalize();
    const rate = 1 - Math.exp(-8.0 * Math.min(dt, 0.1));

    for (const w of this.walls) {
      let targetScale = 1.0;
      if (this.wallMode === "down") targetScale = 0.16;
      else if (this.wallMode === "up") targetScale = 1.0;
      else targetScale = w.normal.dot(toCam) > 0.12 ? 0.16 : 1.0;

      w.currentScaleY += (targetScale - w.currentScaleY) * rate;
      w.group.scale.y = w.currentScaleY;
      const lintel = w.group.getObjectByName("DoorLintel");
      if (lintel) lintel.visible = w.currentScaleY > 0.45;
    }

    let targetSouthOpen = 0;
    let targetNorthOpen = 0;
    if (this.wallMode === "down") { targetSouthOpen = 1; targetNorthOpen = 1; }
    else if (this.wallMode === "up") { targetSouthOpen = 0; targetNorthOpen = 0; }
    else {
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

    this.hearthFire.update(elapsed, dt);

    for (const p of this.smokePuffs) {
      p.phase = (p.phase + dt * p.speed) % 1;
      const t = p.phase;
      p.sprite.position.set(
        0.25 + p.driftX * t * 2.3 + Math.sin(elapsed * 1.2 + t * 5) * 0.15,
        0.85 + t * 4.6,
        0.15 + p.driftZ * t * 2.3
      );
      const s = 0.58 + t * 1.75;
      p.sprite.scale.set(s, s, 1);
      (p.sprite.material as THREE.SpriteMaterial).opacity = Math.sin(t * Math.PI) * 0.4;
    }

    if (this.isWheelSpinning) {
      this.spinningWheelPivot.rotation.y = 0.45 + Math.sin(elapsed * 5.5) * 0.025;
    }
  }
}
