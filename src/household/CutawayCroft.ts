import { CleanCutaway, makeCutawayCapMaterial, type WallCutawayState } from "./CleanCutaway";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import {
  applyAntiTilingAndGrime,
  makeRoofUndersideTexture,
  populateLivedInInterior,
  placeOnSurface,
  makeFibrousThatchUndersidePBR,
  createAngularHearthStone,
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
  cutaway?: CleanCutaway;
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

    // Low stacked irregular dry-stone courtyard kerb (merged into 2 draw calls!)
    const mossCapMat = new THREE.MeshStandardMaterial({ color: "#526332", roughness: 0.96, envMapIntensity: 0.58 });
    const kerbGeos: THREE.BufferGeometry[] = [];
    const mossGeos: THREE.BufferGeometry[] = [];
    for (let course = 0; course < 2; course++) {
      for (let i = 0; i < 11; i++) {
        const kx = -3.45 + i * 0.36 + (course * 0.16);
        const kz = halfD + 1.12 + ((i + course) % 2) * 0.03;
        const sw = 0.28 + ((i * 7 + course * 3) % 4) * 0.04;
        const sh = 0.13 + ((i + course) % 3) * 0.025;
        const sd = 0.26 + ((i * 5) % 3) * 0.035;
        const bg = new THREE.BoxGeometry(sw, sh, sd);
        bg.rotateX(((i % 3) - 1) * 0.04);
        bg.rotateY(((i * 11 + course) % 7 - 3) * 0.08);
        bg.rotateZ(((i % 2) - 0.5) * 0.04);
        bg.translate(kx, 0.07 + course * 0.145, kz);
        kerbGeos.push(bg);
        if (course === 1 && i % 3 === 0) {
          const mg = new THREE.BoxGeometry(sw * 0.72, 0.035, sd * 0.65);
          mg.rotateY(i * 0.4);
          mg.translate(kx, 0.07 + course * 0.145 + sh * 0.52, kz);
          mossGeos.push(mg);
        }
      }
    }
    for (let course = 0; course < 2; course++) {
      for (let i = 0; i < 5; i++) {
        const kz = halfD + 0.06 + i * 0.27 + course * 0.11;
        const bg = new THREE.BoxGeometry(0.28, 0.14, 0.25);
        bg.rotateY(((i + course) % 3 - 1) * 0.09);
        bg.translate(-3.45, 0.07 + course * 0.145, kz);
        kerbGeos.push(bg);
      }
    }
    const kerbMesh = new THREE.Mesh(mergeGeometries(kerbGeos, false), stoneMat);
    kerbMesh.castShadow = true; kerbMesh.receiveShadow = true;
    this.group.add(kerbMesh);
    if (mossGeos.length) this.group.add(new THREE.Mesh(mergeGeometries(mossGeos, false), mossCapMat));

    // 3. Pitched Thatched Roof with ragged overhanging thatch eaves!
    const slopeLen = 3.55;
    const roofAngle = 0.62;
    const ridgeY = this.H + Math.sin(roofAngle) * (slopeLen * 0.5) + 0.74;

    const fibrousThatch = makeFibrousThatchUndersidePBR();
    const thatchUnderMat = applyAntiTilingAndGrime(new THREE.MeshStandardMaterial({
      map: fibrousThatch.map,
      bumpMap: fibrousThatch.bumpMap,
      bumpScale: 0.09,
      roughnessMap: fibrousThatch.roughnessMap,
      color: new THREE.Color("#ded2b8"), // golden-grey fibrous straw & heather thatch (NEVER smooth red-brown wood!)
      roughness: 0.98,
      envMapIntensity: 0.58,
    }), { grimeHeight: 0.3, grimeStrength: 0.12, noiseScale: 1.8, noiseStrength: 0.16 });

    const backSlopePivot = new THREE.Group();
    backSlopePivot.position.set(0, this.H + 0.86, -1.35);
    backSlopePivot.rotation.x = -roofAngle;

    const backSlope = new THREE.Mesh(
      new THREE.BoxGeometry(this.W + 1.15, 0.44, slopeLen),
      [thatchMat, thatchMat, thatchMat, thatchUnderMat, thatchMat, thatchMat]
    );
    backSlope.castShadow = true;
    backSlope.receiveShadow = true;
    backSlopePivot.add(backSlope);

    // 3D proud round-pole birch rafters (cabers) + horizontal debarked hazel purlins (merged into 1 draw call!)
    const poleGeos: THREE.BufferGeometry[] = [];
    for (let rx = -3.1; rx <= 3.15; rx += 1.04) {
      const rg = new THREE.CylinderGeometry(0.052, 0.062, slopeLen - 0.18, 6);
      rg.rotateX(Math.PI * 0.5);
      rg.translate(rx, -0.268, 0);
      poleGeos.push(rg);
    }
    for (let p = 0; p < 6; p++) {
      const lz = -slopeLen * 0.43 + (p / 5) * (slopeLen * 0.86);
      const pg = new THREE.CylinderGeometry(0.032, 0.038, this.W + 0.65, 6);
      pg.rotateZ(Math.PI * 0.5);
      pg.translate(0, -0.232, lz); // proud & visible right under the bundled straw thatch!
      poleGeos.push(pg);
    }
    backSlopePivot.add(new THREE.Mesh(mergeGeometries(poleGeos, false), darkWoodMat));

    // 3D projecting horizontal bundled straw/heather sheaves resting directly on top of the hazel purlins
    const sheafGeos: THREE.BufferGeometry[] = [];
    for (let p = 0; p < 5; p++) {
      const lz = -slopeLen * 0.34 + (p / 4) * (slopeLen * 0.68);
      const sg = new THREE.CylinderGeometry(0.044, 0.050, this.W + 0.4, 6);
      sg.scale(1.0, 0.46, 1.4);
      sg.rotateZ(Math.PI * 0.5);
      sg.translate(0, -0.214, lz);
      sheafGeos.push(sg);
    }
    backSlopePivot.add(new THREE.Mesh(mergeGeometries(sheafGeos, false), thatchUnderMat));
    this.roofNorthGroup.add(backSlopePivot);

    const eaveBolster = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.21, this.W + 1.18, 8), thatchMat);
    eaveBolster.rotation.z = Math.PI / 2;
    eaveBolster.position.set(0, this.H - 0.12, -2.85);
    this.roofNorthGroup.add(eaveBolster);

    const ridge = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.19, this.W + 1.05, 8), thatchMat);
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
    // 12 flat, angular, irregular chiseled hearth curb fieldstones, partly sooted toward the fire (1 merged draw call!)
    const hearthStoneGeos: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 + ((i % 2) * 0.06);
      const sw = 0.28 + ((i * 5) % 3) * 0.04;
      const sd = 0.21 + ((i * 7) % 3) * 0.03;
      const sh = 0.095 + ((i * 3) % 3) * 0.022;
      const sg = createAngularHearthStone(i + 31, sw, sd, sh);
      sg.rotateY(-a + ((i % 3) - 1) * 0.14);
      sg.translate(hearthX + Math.cos(a) * 0.54, 0.03, hearthZ + Math.sin(a) * 0.50);
      hearthStoneGeos.push(sg);
    }
    const hearthRingMat = stoneMat.clone();
    hearthRingMat.color = new THREE.Color("#6e665c"); // partly sooted angular fieldstones
    const hearthRing = new THREE.Mesh(mergeGeometries(hearthStoneGeos, false), hearthRingMat);
    hearthRing.receiveShadow = true;
    this.group.add(hearthRing);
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
    // Attach each set of projecting stones to its own wall so they never float when that wall is lowered.
    for (const [wallName, from, to] of [["WallNorth", 0, 52], ["WallWest", 52, 72]] as const) {
      const part = new THREE.InstancedMesh(reliefGeo, stoneMat, to - from);
      part.castShadow = true;
      part.receiveShadow = true;
      const matrix = new THREE.Matrix4();
      for (let i = from; i < to; i++) {
        reliefMesh.getMatrixAt(i, matrix);
        part.setMatrixAt(i - from, matrix);
      }
      this.group.getObjectByName(wallName)!.add(part);
    }
    reliefMesh.dispose();

    const cutCapMat = makeCutawayCapMaterial(stoneMat, "#c2bba9");
    for (const w of this.walls) {
      w.cutaway = new CleanCutaway(this.group, w.group, this.H + 0.07, "stone", stoneMat, cutCapMat);
    }

    // Exterior Scottish heather thatch-ropes (simmans) weighted with hanging fieldstones (merged into 2 draw calls!)
    const ropeMat = new THREE.MeshStandardMaterial({ color: "#6b5a3e", roughness: 0.95 });
    const ropeGeos: THREE.BufferGeometry[] = [];
    const wtGeos: THREE.BufferGeometry[] = [];
    for (let rx = -3.0; rx <= 3.0; rx += 1.5) {
      const rg = new THREE.CylinderGeometry(0.016, 0.016, 3.6, 5);
      rg.rotateX(Math.PI * 0.5 - 0.62);
      rg.translate(rx, this.H + 1.12, -1.35);
      ropeGeos.push(rg);
      const wg = new THREE.DodecahedronGeometry(0.11, 0);
      wg.translate(rx, this.H - 0.14, -2.86);
      wtGeos.push(wg);
    }
    this.roofNorthGroup.add(new THREE.Mesh(mergeGeometries(ropeGeos, false), ropeMat));
    this.roofNorthGroup.add(new THREE.Mesh(mergeGeometries(wtGeos, false), stoneMat));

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
          (o as THREE.Mesh).castShadow = false;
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
      tbl.name = "dining_table"; this.tableAnchor.add(tbl);
    }
    const clutter = await populateLivedInInterior(this.group, this.mediaBase, "scotland");
    this.candleFlame = clutter.candleFlame;
    this.candleLight = clutter.candleLight;
    this.hazeSprites = clutter.hazeSprites;
    let lantern: THREE.Group | null = null;
    if (lanternGltf) {
      const lan = prep(lanternGltf.scene, 0.28);
      lan.traverse((m) => { if ((m as THREE.Mesh).isMesh) (m as THREE.Mesh).castShadow = false; });
      lan.position.set(0.28, 0.78, -0.08);
      lan.name = "table_lantern";
      this.tableAnchor.add(lan);
      lantern = lan;
    }
    const table = this.tableAnchor.getObjectByName("dining_table");
    if (table) {
      placeOnSurface(table, 0.05); // croft plinth/floor walking surface
      const tb = new THREE.Box3().setFromObject(table);
      const cx = (tb.min.x + tb.max.x) * 0.5;
      const cz = (tb.min.z + tb.max.z) * 0.5;
      placeOnSurface(clutter.candle, table, { x: cx - 0.18, z: cz + 0.62 });
      const jug = this.group.getObjectByName("table_jug");
      if (jug) placeOnSurface(jug, table, { x: cx + 0.12, z: cz + 0.1 });
      const bowl = this.group.getObjectByName("table_bowl");
      if (bowl) placeOnSurface(bowl, table, { x: cx - 0.1, z: cz - 0.62 });
      if (lantern) placeOnSurface(lantern, table, { x: cx + 0.2, z: cz - 0.1 });
    }
    // Floor props were placed at y=0.06, but the croft floor surface is the plinth top at 0.05.
    for (const nm of ["floor_bucket", "floor_pot", "floor_axe"]) {
      const o = this.group.getObjectByName(nm);
      if (o) placeOnSurface(o, 0.05);
    }
    // Wall shelf was buried inside the 0.54 m stone north wall; bring its back to the inner wall face.
    const shelf = this.group.getObjectByName("wall_shelf");
    const north = this.group.getObjectByName("WallNorth");
    if (shelf && north) {
      const wallBox = new THREE.Box3().setFromObject(north);
      const innerZ = wallBox.max.z; // room-facing face of the north wall
      const sb = new THREE.Box3().setFromObject(shelf);
      shelf.position.z += innerZ - 0.012 - sb.min.z; // seat the back 12 mm into the stone face
    }
  }

  public getCutawayState(): { wallMode: WallMode; walls: WallCutawayState[]; roofSouthVisible: boolean; roofNorthVisible: boolean } {
    return {
      wallMode: this.wallMode,
      walls: this.walls.map((w) => w.cutaway!.state()),
      roofSouthVisible: this.roofSouthGroup.visible,
      roofNorthVisible: this.roofNorthGroup.visible,
    };
  }

  public update(dt: number, elapsed: number, cameraPos: THREE.Vector3): void {
    const toCam = new THREE.Vector3(
      cameraPos.x - this.group.position.x,
      0,
      cameraPos.z - this.group.position.z
    ).normalize();
    const rate = 1 - Math.exp(-8.0 * Math.min(dt, 0.1));

    for (const w of this.walls) {
      const lowered = this.wallMode === "down" || (this.wallMode === "auto" && w.normal.dot(toCam) > 0.12);
      w.cutaway!.update(dt, lowered);
      w.currentScaleY = w.cutaway!.ratio;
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
