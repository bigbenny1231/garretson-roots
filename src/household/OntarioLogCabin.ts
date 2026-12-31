import { CleanCutaway, makeCutawayCapMaterial, type WallCutawayState } from "./CleanCutaway";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import type { WallMode } from "./CutawayCroft";
import {
  applyAntiTilingAndGrime,
  makeChinkingTexture,
  makeRoofUndersideTexture,
  makeSplitCedarShakeTextures,
  populateLivedInInterior,
  placeOnSurface,
  createRealisticHearthFire,
  createCastIronCauldron,
  createCastIronDutchOven,
  type RealisticHearthFire,
} from "./VisualBarHelpers";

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

function makePatchworkQuiltTex(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext("2d")!;
  const palette = ["#8c3128", "#2d4c68", "#c99642", "#e3d6be", "#3e5c3a", "#6e3b4c"];
  const sq = 32;
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      ctx.fillStyle = palette[(x * 3 + y * 5) % palette.length];
      ctx.fillRect(x * sq, y * sq, sq, sq);
      ctx.strokeStyle = "rgba(30,22,16,0.35)";
      ctx.lineWidth = 1.5;
      ctx.strokeRect(x * sq + 1, y * sq + 1, sq - 2, sq - 2);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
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

/**
 * 1850s Upper Canada / Aldborough Township (Elgin County, Ontario) Backwoods Log Cabin.
 * 100% procedural/code-built geometry textured with CC0 Poly Haven PBR maps + CC0 table/lantern.
 * Features:
 * - Stacked saddle-notched round logs with pale lime-and-clay chinking
 * - Split-gable cedar shake roof with Sims-style Auto / Down / Up cutaway
 * - Fieldstone & stick-and-clay gable chimney with iron hearth crane, hanging pot & roaring fire
 * - Rope bed with patchwork quilt, split-log benches, spinning wheel, butter churn, felling axe & broadaxe
 */
export class OntarioLogCabin {
  public readonly group = new THREE.Group();
  public wallMode: WallMode = "auto";
  public readonly hearthLight: THREE.PointLight;
  public readonly spinningWheelMesh = new THREE.Group();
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
  private readonly D = 5.2;
  private readonly H = 2.48;

  constructor(mediaBase = "../media/") {
    this.mediaBase = mediaBase;
    this.group.name = "AldboroughLogCabin";
    const loader = new THREE.TextureLoader();
    const ontTex = mediaBase + "textures/ontario/";
    const baseTex = mediaBase + "textures/";

    const bark = loadPbrTex(loader, ontTex, "bark_brown_02", 2.8, 0.9);
    const planks = loadPbrTex(loader, ontTex, "dark_wooden_planks", 2.6, 2.2);
    const roofBoards = loadPbrTex(loader, ontTex, "roof_planks", 3.2, 2.2);
    const cedarShakes = makeSplitCedarShakeTextures();
    const stone = loadPbrTex(loader, baseTex, "castle_wall_slates", 1.8, 2.2);

    const logMat = applyAntiTilingAndGrime(new THREE.MeshStandardMaterial({
      map: bark.map,
      normalMap: bark.normalMap,
      normalScale: new THREE.Vector2(1.35, 1.35),
      roughnessMap: bark.roughnessMap,
      roughness: 0.92,
      envMapIntensity: 0.72,
      color: new THREE.Color("#8c6544"),
    }), { grimeHeight: 0.65, grimeStrength: 0.44, noiseScale: 1.5, noiseStrength: 0.18 });

    

    const chinkMat = applyAntiTilingAndGrime(new THREE.MeshStandardMaterial({
      map: makeChinkingTexture(),
      color: new THREE.Color("#8b7d68"), // weathered earthy mud-and-lime chinking (never bright white!)
      roughness: 0.98,
      envMapIntensity: 0.55,
    }), { grimeHeight: 0.7, grimeStrength: 0.45, noiseScale: 2.0, noiseStrength: 0.22 });

    const shakeUnderMat = applyAntiTilingAndGrime(new THREE.MeshStandardMaterial({
      map: roofBoards.map,
      normalMap: roofBoards.normalMap,
      normalScale: new THREE.Vector2(1.75, 1.75),
      roughnessMap: roofBoards.roughnessMap,
      color: new THREE.Color("#8f7054"), // aged rough-sawn roof sheathing boards & split cedar shakes
      roughness: 0.94,
      envMapIntensity: 0.52,
    }), { grimeHeight: 0.35, grimeStrength: 0.22, noiseScale: 1.6, noiseStrength: 0.18 });

    const shakeMat = applyAntiTilingAndGrime(new THREE.MeshStandardMaterial({
      map: cedarShakes.map,
      bumpMap: cedarShakes.bumpMap,
      bumpScale: 0.045,
      roughnessMap: cedarShakes.roughnessMap,
      roughness: 0.93,
      envMapIntensity: 0.65,
      color: new THREE.Color("#b8a896"), // weathered hand-split cedar shakes (never red brick tiles!)
    }), { grimeHeight: 0.3, grimeStrength: 0.16, noiseScale: 1.4, noiseStrength: 0.16 });

    const woodMat = new THREE.MeshStandardMaterial({
      map: planks.map,
      normalMap: planks.normalMap,
      roughnessMap: planks.roughnessMap,
      roughness: 0.84,
      envMapIntensity: 0.78,
      color: new THREE.Color("#b4885c"),
    });

    const darkWoodMat = new THREE.MeshStandardMaterial({
      map: planks.map,
      roughness: 0.88,
      envMapIntensity: 0.7,
      color: new THREE.Color("#6e4d30"),
    });

    const stoneMat = applyAntiTilingAndGrime(new THREE.MeshStandardMaterial({
      map: stone.map,
      normalMap: stone.normalMap,
      roughnessMap: stone.roughnessMap,
      roughness: 0.94,
      envMapIntensity: 0.72,
      color: new THREE.Color("#9e978b"),
    }), { grimeHeight: 0.75, grimeStrength: 0.48, noiseScale: 1.6, noiseStrength: 0.2 });

    const ironMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color("#26262a"),
      roughness: 0.48,
      metalness: 0.78,
      envMapIntensity: 1.0,
    });

    const steelMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color("#9aa3ad"),
      roughness: 0.32,
      metalness: 0.86,
      envMapIntensity: 1.15,
    });

    // 1. Split-puncheon plank floor with warm hearth glow & corner AO
    const floorGeo = new THREE.PlaneGeometry(this.W - 0.3, this.D - 0.3, 12, 10);
    floorGeo.rotateX(-Math.PI / 2);
    const pos = floorGeo.attributes.position;
    const cols = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      const fx = pos.getX(i);
      const fz = pos.getZ(i);
      const edgeAO = THREE.MathUtils.clamp(
        Math.min(this.W * 0.5 - 0.25 - Math.abs(fx), this.D * 0.5 - 0.25 - Math.abs(fz)) / 1.1,
        0.52,
        1.0
      );
      const hearthDist = Math.hypot(fx + 2.85, fz - 0.05);
      const warm = THREE.MathUtils.clamp(1.24 - hearthDist * 0.08, 0.88, 1.24);
      cols[i * 3] = edgeAO * warm;
      cols[i * 3 + 1] = edgeAO * (0.96 + (warm - 0.9) * 0.45);
      cols[i * 3 + 2] = edgeAO * 0.9;
    }
    floorGeo.setAttribute("color", new THREE.BufferAttribute(cols, 3));
    const floor = new THREE.Mesh(
      floorGeo,
      new THREE.MeshStandardMaterial({
        map: planks.map,
        normalMap: planks.normalMap,
        roughnessMap: planks.roughnessMap,
        roughness: 0.86,
        vertexColors: true,
        envMapIntensity: 0.8,
        color: new THREE.Color("#b08c64"),
      })
    );
    floor.position.y = 0.06;
    floor.receiveShadow = true;
    this.group.add(floor);

    // Corner foundation boulders (authentic Upper Canada cabin construction — no full cellar!)
    const halfW = this.W * 0.5;
    const halfD = this.D * 0.5;
    for (const [cx, cz] of [[-halfW, -halfD], [halfW, -halfD], [-halfW, halfD], [halfW, halfD]]) {
      const b = new THREE.Mesh(new THREE.DodecahedronGeometry(0.36, 1), stoneMat);
      b.scale.set(1.2, 0.65, 1.1);
      b.position.set(cx, 0.08, cz);
      this.group.add(b);
    }

    // Helper: build stacked round notched logs with pale chinking strips between courses
    const logR = 0.145;
    const courses = 8;
    const courseStep = this.H / courses;

    const unitLogX = new THREE.CylinderGeometry(logR, logR, 1.0, 8);
    unitLogX.rotateZ(Math.PI / 2);
    const unitChink = new THREE.BoxGeometry(1.0, 0.055, logR * 1.42);
    let curLogs: THREE.Matrix4[] = [];
    let curChinks: THREE.Matrix4[] = [];
    const wallDummy = new THREE.Object3D();

    let logSeed = 1852;
    const lRand = () => { logSeed = (logSeed * 1664525 + 1013904223) >>> 0; return logSeed / 4294967296; };

    const addLogCourseX = (_g: THREE.Group, xStart: number, xEnd: number, z: number, y: number, overhang = 0.38) => {
      const len = xEnd - xStart + overhang * 2 + (lRand() - 0.5) * 0.14;
      const cx = (xStart + xEnd) * 0.5;
      const rVar = 0.88 + lRand() * 0.24;
      wallDummy.position.set(cx, y + (lRand() - 0.5) * 0.015, z + (lRand() - 0.5) * 0.02);
      wallDummy.rotation.set((lRand() - 0.5) * 0.04, 0, (lRand() - 0.5) * 0.012);
      wallDummy.scale.set(len, rVar, rVar * (0.94 + lRand() * 0.12));
      wallDummy.updateMatrix();
      curLogs.push(wallDummy.matrix.clone());

      wallDummy.position.set(cx, y + courseStep * 0.5, z);
      wallDummy.rotation.set(0, 0, 0);
      wallDummy.scale.set(Math.max(0.2, xEnd - xStart - 0.18), 0.78 + lRand() * 0.35, 0.78);
      wallDummy.updateMatrix();
      curChinks.push(wallDummy.matrix.clone());
    };

    const addLogCourseZ = (_g: THREE.Group, zStart: number, zEnd: number, x: number, y: number, overhang = 0.38) => {
      const len = zEnd - zStart + overhang * 2 + (lRand() - 0.5) * 0.14;
      const cz = (zStart + zEnd) * 0.5;
      const rVar = 0.88 + lRand() * 0.24;
      wallDummy.position.set(x + (lRand() - 0.5) * 0.02, y + (lRand() - 0.5) * 0.015, cz);
      wallDummy.rotation.set((lRand() - 0.5) * 0.012, Math.PI / 2, (lRand() - 0.5) * 0.04);
      wallDummy.scale.set(len, rVar, rVar * (0.94 + lRand() * 0.12));
      wallDummy.updateMatrix();
      curLogs.push(wallDummy.matrix.clone());

      wallDummy.position.set(x, y + courseStep * 0.5, cz);
      wallDummy.rotation.set(0, Math.PI / 2, 0);
      wallDummy.scale.set(Math.max(0.2, zEnd - zStart - 0.18), 0.78 + lRand() * 0.35, 0.78);
      wallDummy.updateMatrix();
      curChinks.push(wallDummy.matrix.clone());
    };

    const addWall = (name: string, normal: THREE.Vector3, build: (g: THREE.Group) => void) => {
      const g = new THREE.Group();
      g.name = name;
      curLogs = [];
      curChinks = [];
      build(g);
      if (curLogs.length > 0) {
        const im = new THREE.InstancedMesh(unitLogX, logMat, curLogs.length);
        im.castShadow = true; im.receiveShadow = true;
        curLogs.forEach((m, idx) => im.setMatrixAt(idx, m));
        g.add(im);
      }
      if (curChinks.length > 0) {
        const cm = new THREE.InstancedMesh(unitChink, chinkMat, curChinks.length);
        curChinks.forEach((m, idx) => cm.setMatrixAt(idx, m));
        g.add(cm);
      }
      this.group.add(g);
      this.walls.push({ group: g, normal, currentScaleY: 1 });
    };

    // North wall (-Z) with 6-pane pioneer window opening!
    addWall("WallNorth", new THREE.Vector3(0, 0, -1), (g) => {
      for (let i = 0; i < courses; i++) {
        const y = 0.15 + i * courseStep;
        if (i >= 3 && i <= 5) {
          addLogCourseX(g, -halfW, -0.55, -halfD, y, 0.25);
          addLogCourseX(g, 0.65, halfW, -halfD, y, 0.25);
        } else {
          addLogCourseX(g, -halfW, halfW, -halfD, y, 0.35);
        }
      }
      // Open 6-pane pioneer window with glowing daylight glass, wooden mullions, shutters & sunbeam shaft!
      const wx = 0.05, wy = 1.42, wz = -halfD;
      const topSill = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.09, 0.34), darkWoodMat);
      topSill.position.set(wx, wy + 0.48, wz);
      const botSill = new THREE.Mesh(new THREE.BoxGeometry(1.34, 0.1, 0.38), darkWoodMat);
      botSill.position.set(wx, wy - 0.48, wz);
      const leftJamb = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.96, 0.34), darkWoodMat);
      leftJamb.position.set(wx - 0.61, wy, wz);
      const rightJamb = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.96, 0.34), darkWoodMat);
      rightJamb.position.set(wx + 0.61, wy, wz);
      // 6-pane mullions (2 vertical, 1 horizontal)
      const hMul = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.045, 0.08), darkWoodMat);
      hMul.position.set(wx, wy, wz + 0.02);
      const vMul1 = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.92, 0.08), darkWoodMat);
      vMul1.position.set(wx - 0.2, wy, wz + 0.02);
      const vMul2 = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.92, 0.08), darkWoodMat);
      vMul2.position.set(wx + 0.2, wy, wz + 0.02);
      // Glowing sunlit daylight glass (warm sky-gold!)
      const glass = new THREE.Mesh(
        new THREE.PlaneGeometry(1.14, 0.88),
        new THREE.MeshBasicMaterial({ color: "#fff0c8", transparent: true, opacity: 0.78, side: THREE.DoubleSide })
      );
      glass.position.set(wx, wy, wz);
      // Open hinged interior wooden shutters
      const shutL = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.88, 0.045), woodMat);
      shutL.position.set(wx - 0.82, wy, wz + 0.22); shutL.rotation.y = 0.55;
      const shutR = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.88, 0.045), woodMat);
      shutR.position.set(wx + 0.82, wy, wz + 0.22); shutR.rotation.y = -0.55;
      // Soft diagonal window sunlight shaft spilling into the room!
      const shaftCanvas = document.createElement("canvas");
      shaftCanvas.width = 64; shaftCanvas.height = 128;
      const sctx = shaftCanvas.getContext("2d")!;
      const sg = sctx.createLinearGradient(0, 0, 0, 128);
      sg.addColorStop(0.0, "rgba(255, 236, 184, 0.0)");
      sg.addColorStop(0.18, "rgba(255, 236, 184, 0.24)");
      sg.addColorStop(0.75, "rgba(255, 232, 172, 0.08)");
      sg.addColorStop(1.0, "rgba(255, 232, 172, 0.0)");
      sctx.fillStyle = sg; sctx.fillRect(0, 0, 64, 128);
      // Soft horizontal edge feathering
      sctx.globalCompositeOperation = "destination-in";
      const hg = sctx.createLinearGradient(0, 0, 64, 0);
      hg.addColorStop(0.0, "rgba(255,255,255,0.0)");
      hg.addColorStop(0.22, "rgba(255,255,255,1.0)");
      hg.addColorStop(0.78, "rgba(255,255,255,1.0)");
      hg.addColorStop(1.0, "rgba(255,255,255,0.0)");
      sctx.fillStyle = hg; sctx.fillRect(0, 0, 64, 128);
      const shaftTex = new THREE.CanvasTexture(shaftCanvas);
      const shaft = new THREE.Mesh(
        new THREE.PlaneGeometry(1.38, 2.45),
        new THREE.MeshBasicMaterial({
          map: shaftTex, transparent: true, opacity: 0.72,
          blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
        })
      );
      shaft.position.set(wx, wy - 0.55, wz + 1.05);
      shaft.rotation.x = -0.78;
      // Subtle warm daylight bounce light right inside the window
      const winLight = new THREE.PointLight("#ffe9c2", 2.4, 5.5, 1.8);
      winLight.position.set(wx, wy - 0.1, wz + 0.65);
      g.add(topSill, botSill, leftJamb, rightJamb, hMul, vMul1, vMul2, glass, shutL, shutR, shaft, winLight);
    });

    // South wall (+Z) with doorway at x=1.45
    addWall("WallSouth", new THREE.Vector3(0, 0, 1), (g) => {
      for (let i = 0; i < courses; i++) {
        const y = 0.15 + i * courseStep;
        if (i < 6) {
          addLogCourseX(g, -halfW, 0.82, halfD, y, 0.12);
          addLogCourseX(g, 2.08, halfW, halfD, y, 0.12);
        } else {
          const upper = new THREE.Group();
          upper.name = "DoorLintel";
          addLogCourseX(upper, -halfW, halfW, halfD, y, 0.35);
          g.add(upper);
        }
      }
      for (const jx of [0.85, 2.05]) {
        const jamb = new THREE.Mesh(new THREE.BoxGeometry(0.11, 1.92, 0.34), darkWoodMat);
        jamb.position.set(jx, 0.96, halfD);
        g.add(jamb);
      }
    });

    // West wall (-X, chimney gable!)
    addWall("WallWest", new THREE.Vector3(-1, 0, 0), (g) => {
      for (let i = 0; i < courses; i++) {
        addLogCourseZ(g, -halfD, halfD, -halfW, 0.3 + i * courseStep, 0.35);
      }
    });

    // East wall (+X)
    addWall("WallEast", new THREE.Vector3(1, 0, 0), (g) => {
      for (let i = 0; i < courses; i++) {
        addLogCourseZ(g, -halfD, halfD, halfW, 0.3 + i * courseStep, 0.35);
      }
    });

    // 2. Fieldstone & Stick-and-Clay Chimney on West Gable (-X = -3.7)
    const chimneyGroup = new THREE.Group();
    // Stone firebox base & hearth slab inside West wall
    const hearthSlab = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.14, 2.05), stoneMat);
    hearthSlab.position.set(-halfW + 0.68, 0.08, 0.05);
    hearthSlab.receiveShadow = true;
    chimneyGroup.add(hearthSlab);

    const fireback = new THREE.Mesh(new THREE.BoxGeometry(0.55, 1.75, 1.75), stoneMat);
    fireback.position.set(-halfW - 0.12, 0.95, 0.05);
    fireback.castShadow = true;
    chimneyGroup.add(fireback);

    for (const side of [-1, 1]) {
      const cheek = new THREE.Mesh(new THREE.BoxGeometry(0.92, 1.55, 0.36), stoneMat);
      cheek.position.set(-halfW + 0.34, 0.85, 0.05 + side * 0.82);
      cheek.castShadow = true;
      chimneyGroup.add(cheek);
    }
    const mantel = new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.2, 2.15), darkWoodMat);
    mantel.position.set(-halfW + 0.38, 1.66, 0.05);
    mantel.castShadow = true;
    chimneyGroup.add(mantel);

    // Tapered exterior stone + stick-and-clay chimney stack rising above roof
    const stackLower = new THREE.Mesh(new THREE.BoxGeometry(1.15, 2.2, 1.65), stoneMat);
    stackLower.position.set(-halfW - 0.42, 1.15, 0.05);
    stackLower.castShadow = true;
    chimneyGroup.add(stackLower);

    const stackUpper = new THREE.Mesh(new THREE.BoxGeometry(0.86, 2.6, 1.05), chinkMat);
    stackUpper.position.set(-halfW - 0.44, 3.45, 0.05);
    stackUpper.castShadow = true;
    chimneyGroup.add(stackUpper);
    this.group.add(chimneyGroup);

    // Iron Hearth Crane + Hanging Cast-Iron Kettle & Dutch Oven inside firebox!
    const hearthX = -halfW + 0.42;
    const hearthZ = 0.05;
    const craneBar = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.045, 0.045), ironMat);
    craneBar.position.set(hearthX + 0.12, 1.18, hearthZ - 0.1);
    craneBar.rotation.y = 0.22;
    this.group.add(craneBar);

    const hook = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.46, 6), ironMat);
    hook.position.set(hearthX + 0.24, 0.94, hearthZ - 0.14);
    this.group.add(hook);

    const kettle = createCastIronCauldron({ radius: 0.16, standing: false, withStew: true, withChainHeight: 0.12 });
    kettle.position.set(hearthX + 0.24, 0.52, hearthZ - 0.14);
    this.group.add(kettle);

    const dutchOven = createCastIronDutchOven(0.16);
    dutchOven.position.set(hearthX + 0.45, 0.15, hearthZ + 0.36);
    this.group.add(dutchOven);

    this.hearthFire = createRealisticHearthFire({
      style: "log",
      radius: 0.36,
      flameHeight: 0.56,
      lightIntensity: 12.0,
      lightDistance: 12.0,
    });
    this.hearthFire.group.position.set(hearthX + 0.16, 0.14, hearthZ);
    this.group.add(this.hearthFire.group);
    this.hearthLight = this.hearthFire.light;

    const smokeTex = makeSoftCircleTex("rgba(235, 234, 232, 0.44)", "rgba(205, 208, 212, 0.2)", "rgba(185, 190, 195, 0.0)");
    for (let i = 0; i < 7; i++) {
      const sp = new THREE.Sprite(
        new THREE.SpriteMaterial({ map: smokeTex, transparent: true, depthWrite: false, opacity: 0.38 })
      );
      sp.position.set(-halfW - 0.44, 4.9 + i * 0.6, 0.05);
      this.group.add(sp);
      this.smokePuffs.push({
        sprite: sp,
        phase: i / 7,
        speed: 0.16 + (i % 3) * 0.03,
        driftX: 0.22,
        driftZ: -0.14 - (i % 2) * 0.06,
      });
    }

    // 3. Split-Gable Cedar Shake Roof (North & South halves for Sims cutaway!)
    const slopeLen = 3.55;
    const roofAngle = 0.56;
    const ridgeY = this.H + Math.sin(roofAngle) * (slopeLen * 0.5) + 0.85;

    const backSlope = new THREE.Mesh(
      new THREE.BoxGeometry(this.W + 1.15, 0.28, slopeLen),
      [shakeMat, shakeMat, shakeMat, shakeUnderMat, shakeMat, shakeMat]
    );
    backSlope.position.set(0, this.H + 0.82, -1.36);
    backSlope.rotation.x = -roofAngle;
    backSlope.castShadow = true;
    backSlope.receiveShadow = true;
    this.roofNorthGroup.add(backSlope);
    // Merged rafters + horizontal skip-sheathing lath battens (1 draw call!)
    const ontRoofWoodGeos: THREE.BufferGeometry[] = [];
    for (let rx = -3.0; rx <= 3.05; rx += 1.0) {
      const rg = new THREE.CylinderGeometry(0.058, 0.068, slopeLen - 0.2, 6);
      rg.rotateX(Math.PI * 0.5 - roofAngle);
      rg.translate(rx, this.H + 0.65, -1.3);
      ontRoofWoodGeos.push(rg);
    }
    for (let p = 0; p < 6; p++) {
      const frac = -0.42 + (p / 5) * 0.84;
      const pz = -1.36 + frac * (slopeLen - 0.4) * Math.cos(roofAngle);
      const py = this.H + 0.68 + frac * (slopeLen - 0.4) * Math.sin(roofAngle);
      const bg = new THREE.BoxGeometry(this.W + 0.75, 0.032, 0.13);
      bg.rotateX(-roofAngle);
      bg.translate(0, py, pz);
      ontRoofWoodGeos.push(bg);
    }
    this.roofNorthGroup.add(new THREE.Mesh(mergeGeometries(ontRoofWoodGeos, false), darkWoodMat));
    const ridge = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, this.W + 1.1, 8), logMat);
    ridge.rotation.z = Math.PI / 2;
    ridge.position.set(0, ridgeY - 0.15, 0);
    this.roofNorthGroup.add(ridge);

    // Log gable triangles
    const gableShape = new THREE.Shape();
    gableShape.moveTo(-halfD, 0);
    gableShape.lineTo(halfD, 0);
    gableShape.lineTo(0, 1.72);
    gableShape.closePath();
    const gableGeo = new THREE.ExtrudeGeometry(gableShape, { depth: 0.28, bevelEnabled: false });
    gableGeo.rotateY(Math.PI / 2);
    const westG = new THREE.Mesh(gableGeo, logMat);
    westG.position.set(-halfW - 0.14, this.H + 0.02, 0);
    const eastG = new THREE.Mesh(gableGeo, logMat);
    eastG.position.set(halfW - 0.14, this.H + 0.02, 0);
    this.roofNorthGroup.add(westG, eastG);
    this.group.add(this.roofNorthGroup);

    const frontSlope = new THREE.Mesh(
      new THREE.BoxGeometry(this.W + 1.15, 0.28, slopeLen),
      [shakeMat, shakeMat, shakeMat, shakeUnderMat, shakeMat, shakeMat]
    );
    frontSlope.position.set(0, this.H + 0.82, 1.36);
    frontSlope.rotation.x = roofAngle;
    frontSlope.castShadow = true;
    frontSlope.receiveShadow = true;
    this.roofSouthGroup.add(frontSlope);
    for (let rx = -3.0; rx <= 3.0; rx += 1.2) {
      const rafter = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.075, slopeLen - 0.2, 6), darkWoodMat);
      rafter.rotation.x = Math.PI * 0.5 + roofAngle;
      rafter.position.set(rx, this.H + 0.66, 1.3);
      this.roofSouthGroup.add(rafter);
    }
    this.group.add(this.roofSouthGroup);

    // 4. PERIOD 1850s UPPER CANADA INTERIOR PROPS (100% code-built + CC0 table/lantern)
    // Rope Bed with Patchwork Quilt (back-right corner x=2.15, z=-1.35)
    const bed = new THREE.Group();
    bed.position.set(2.15, 0.06, -1.35);
    for (const [px, pz] of [[-0.95, -0.58], [0.95, -0.58], [-0.95, 0.58], [0.95, 0.58]]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.06, 1.25, 8), darkWoodMat);
      post.position.set(px, 0.62, pz);
      post.castShadow = true;
      bed.add(post);
    }
    const frame = new THREE.Mesh(new THREE.BoxGeometry(1.96, 0.16, 1.22), darkWoodMat);
    frame.position.y = 0.42;
    bed.add(frame);
    const quilt = new THREE.Mesh(
      new THREE.BoxGeometry(1.86, 0.22, 1.14),
      new THREE.MeshStandardMaterial({ map: makePatchworkQuiltTex(), roughness: 0.9, envMapIntensity: 0.7 })
    );
    quilt.position.y = 0.58;
    quilt.castShadow = true;
    bed.add(quilt);
    const pillow = new THREE.Mesh(
      new THREE.BoxGeometry(0.42, 0.16, 0.76),
      new THREE.MeshStandardMaterial({ color: "#e6decb", roughness: 0.94 })
    );
    pillow.position.set(0.68, 0.72, 0);
    bed.add(pillow);
    this.group.add(bed);

    // Dining Table anchor (loads CC0 Poly Haven WoodenTable_01 + Lantern_01!) + 2 split-log benches
    // Merge static top-level same-material meshes (furniture, fireplace stones, rafters, purlins, hearth trim) to cut ~35 draw calls
    this.group.updateMatrixWorld(true);
    const staticByMat = new Map<THREE.Material, { geos: THREE.BufferGeometry[]; cast: boolean; recv: boolean }>();
    const toRemove: THREE.Object3D[] = [];
    for (const ch of this.group.children) {
      const m = ch as THREE.Mesh;
      if (m.isMesh && !Array.isArray(m.material) && m.geometry && m.geometry.attributes.position && !m.geometry.attributes.color) {
        const clone = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
        clone.applyMatrix4(m.matrix);
        if (!clone.attributes.normal) clone.computeVertexNormals();
        if (!clone.attributes.uv) clone.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(clone.attributes.position.count * 2), 2));
        for (const k of Object.keys(clone.attributes)) {
          if (k !== "position" && k !== "normal" && k !== "uv") clone.deleteAttribute(k);
        }
        let b = staticByMat.get(m.material);
        if (!b) { b = { geos: [], cast: false, recv: false }; staticByMat.set(m.material, b); }
        b.geos.push(clone);
        if (m.castShadow) b.cast = true;
        if (m.receiveShadow) b.recv = true;
        toRemove.push(ch);
      }
    }
    for (const r of toRemove) this.group.remove(r);
    for (const [mat, b] of staticByMat.entries()) {
      const mg = mergeGeometries(b.geos, false);
      if (mg) {
        const mm = new THREE.Mesh(mg, mat);
        mm.castShadow = b.cast;
        mm.receiveShadow = b.recv;
        this.group.add(mm);
      }
    }
    // Also merge static sub-group meshes (roof rafters/purlins, fireplace stones, bed/bench frames) -> saves ~25 draw calls!
    const skipNames = new Set(["WallNorth", "WallSouth", "WallEast", "WallWest"]);
    for (const sub of this.group.children) {
      if (!(sub instanceof THREE.Group) || skipNames.has(sub.name) || sub === this.tableAnchor) continue;
      sub.updateMatrixWorld(true);
      const subByMat = new Map<THREE.Material, { geos: THREE.BufferGeometry[]; cast: boolean; recv: boolean }>();
      const subKeep: THREE.Object3D[] = [];
      for (const ch of [...sub.children]) {
        const m = ch as THREE.Mesh;
        if (m.isMesh && !(m as THREE.InstancedMesh).isInstancedMesh && !Array.isArray(m.material) && m.geometry && m.geometry.attributes.position && !m.geometry.attributes.color) {
          const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
          g.applyMatrix4(m.matrix);
          if (!g.attributes.normal) g.computeVertexNormals();
          if (!g.attributes.uv) g.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
          for (const k of Object.keys(g.attributes)) if (k !== "position" && k !== "normal" && k !== "uv") g.deleteAttribute(k);
          let b = subByMat.get(m.material);
          if (!b) { b = { geos: [], cast: false, recv: false }; subByMat.set(m.material, b); }
          b.geos.push(g);
          if (m.castShadow) b.cast = true;
          if (m.receiveShadow) b.recv = true;
        } else {
          subKeep.push(ch);
        }
      }
      if (subByMat.size > 0) {
        sub.clear();
        for (const k of subKeep) sub.add(k);
        for (const [mat, b] of subByMat.entries()) {
          const mg = mergeGeometries(b.geos, false);
          if (mg) {
            const mm = new THREE.Mesh(mg, mat);
            mm.castShadow = b.cast;
            mm.receiveShadow = b.recv;
            sub.add(mm);
          }
        }
      }
    }
    this.tableAnchor.position.set(-0.2, 0.06, -1.15);
    this.group.add(this.tableAnchor);
    for (const bz of [-1.72, -0.56]) {
      const bench = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.09, 0.28), woodMat);
      bench.name = "bench_seat";
      bench.position.set(-0.2, 0.46, bz);
      bench.castShadow = true;
      this.group.add(bench);
      for (const lx of [-0.52, 0.52]) {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.04, 0.44, 6), darkWoodMat);
        leg.name = "bench_leg";
        leg.position.set(-0.2 + lx, 0.28, bz);
        this.group.add(leg);
      }
    }

    // Stave Wooden Butter Churn with dasher pole (beside table x=0.95, z=-1.05)
    const churn = new THREE.Group();
    churn.name = "butter_churn"; churn.position.set(0.95, 0.06, -1.05);
    const churnBody = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.2, 0.74, 12), woodMat);
    churnBody.position.y = 0.37;
    churnBody.castShadow = true;
    churn.add(churnBody);
    for (const hy of [0.18, 0.56]) {
      const hoop = new THREE.Mesh(new THREE.TorusGeometry(hy < 0.3 ? 0.185 : 0.155, 0.012, 6, 16), ironMat);
      hoop.rotation.x = Math.PI / 2;
      hoop.position.y = hy;
      churn.add(hoop);
    }
    const dasher = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 1.18, 6), darkWoodMat);
    dasher.position.y = 0.62;
    churn.add(dasher);
    this.group.add(churn);

    // Code-built Wooden Spinning Wheel (front-left near hearth x=-1.45, z=0.82)
    const spin = new THREE.Group();
    spin.position.set(-1.45, 0.06, 0.82);
    spin.rotation.y = 0.5;
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.07, 0.32), woodMat);
    base.position.y = 0.42;
    spin.add(base);
    for (const [lx, lz] of [[-0.3, -0.11], [-0.3, 0.11], [0.3, 0]]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.032, 0.44, 6), woodMat);
      leg.position.set(lx, 0.21, lz);
      spin.add(leg);
    }
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.035, 0.52, 6), woodMat);
    post.position.set(-0.18, 0.68, 0);
    spin.add(post);
    this.spinningWheelMesh.position.set(-0.18, 0.88, 0);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.026, 8, 20), woodMat);
    this.spinningWheelMesh.add(rim);
    for (let s = 0; s < 6; s++) {
      const spk = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.62, 5), woodMat);
      spk.rotation.z = (s * Math.PI) / 6;
      this.spinningWheelMesh.add(spk);
    }
    spin.add(this.spinningWheelMesh);
    this.group.add(spin);

    const stool = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.24, 0.42, 10), woodMat);
    stool.position.set(-1.95, 0.27, 1.0);
    stool.castShadow = true;
    this.group.add(stool);

    // Felling Axe & Broadaxe leaning beside the doorway (x=2.55, z=1.95)
    for (const [ax, az, rot, isBroad] of [[2.55, 1.92, -0.18, false], [2.78, 1.88, 0.14, true]] as const) {
      const axe = new THREE.Group();
      axe.position.set(ax, 0.06, az);
      axe.rotation.set(0.16, rot, 0.08);
      const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.026, 0.92, 6), woodMat);
      handle.position.y = 0.46;
      axe.add(handle);
      const head = new THREE.Mesh(new THREE.BoxGeometry(isBroad ? 0.28 : 0.19, isBroad ? 0.22 : 0.11, 0.04), steelMat);
      head.position.set(isBroad ? 0.08 : 0.05, 0.84, 0);
      axe.add(head);
      this.group.add(axe);
    }
    const cutCapMat = makeCutawayCapMaterial(woodMat, "#c29b70");
    for (const w of this.walls) {
      w.cutaway = new CleanCutaway(this.group, w.group, this.H + 0.1, "log", logMat, cutCapMat, chinkMat);
    }
  }

  public setWallMode(mode: WallMode): void {
    this.wallMode = mode;
  }

  public setWheelSpinning(spinning: boolean): void {
    this.isWheelSpinning = spinning;
  }

  public async loadProps(): Promise<void> {
    const loader = new GLTFLoader();
    const loadSafe = (url: string) => loader.loadAsync(url).catch(() => null);
    const [tableGltf, lanternGltf] = await Promise.all([
      loadSafe(this.mediaBase + "props/WoodenTable_01/WoodenTable_01_1k.gltf"),
      loadSafe(this.mediaBase + "props/Lantern_01/Lantern_01_1k.gltf"),
    ]);

    if (tableGltf) {
      const t = tableGltf.scene as THREE.Group;
      t.scale.setScalar(1.38);
      t.position.set(0.55, 0.06, -0.35);
      t.traverse((o) => {
        if ((o as THREE.Mesh).isMesh) {
          (o as THREE.Mesh).castShadow = true;
          (o as THREE.Mesh).receiveShadow = true;
        }
      });
      t.name = "dining_table"; this.tableAnchor.add(t);
    }
    const clutter = await populateLivedInInterior(this.group, this.mediaBase, "ontario");
    this.candleFlame = clutter.candleFlame;
    this.candleLight = clutter.candleLight;
    this.hazeSprites = clutter.hazeSprites;
    let lantern: THREE.Group | null = null;
    if (lanternGltf) { lanternGltf.scene.traverse((m) => { if ((m as THREE.Mesh).isMesh) m.castShadow = false; });
      const l = lanternGltf.scene as THREE.Group;
      l.scale.setScalar(0.9);
      l.name = "table_lantern";
      l.position.set(0.85, 0.86, -0.25);
      this.tableAnchor.add(l);
      lantern = l;
    }
    this.seatInteriorProps(clutter.candle, lantern, clutter.shelf);
  }

  /** Seat furniture on the floor and tabletop/churn-top props on their real support surfaces. */
  private seatInteriorProps(candle: THREE.Group, lantern: THREE.Group | null, shelf: THREE.Group): void {
    const floorY = 0.06;
    const table = this.tableAnchor.getObjectByName("dining_table");
    if (table) {
      placeOnSurface(table, floorY);
      const tb = new THREE.Box3().setFromObject(table);
      const cx = (tb.min.x + tb.max.x) * 0.5;
      const cz = (tb.min.z + tb.max.z) * 0.5;
      placeOnSurface(candle, table, { x: cx - 0.55, z: cz + 0.12 });
      const jug = this.group.getObjectByName("table_jug");
      if (jug) placeOnSurface(jug, table, { x: cx + 0.05, z: cz - 0.12 });
      if (lantern) placeOnSurface(lantern, table, { x: cx + 0.62, z: cz + 0.1 });
    }
    // Wooden bowl: was meant for the churn top, but the churn's dasher pole sticks up through its centre,
    // so seat the bowl on the tabletop beside the jug instead (measured table top).
    const bowl = this.group.getObjectByName("churn_bowl");
    if (table && bowl) {
      const tb = new THREE.Box3().setFromObject(table);
      const cx = (tb.min.x + tb.max.x) * 0.5;
      const cz = (tb.min.z + tb.max.z) * 0.5;
      bowl.name = "table_bowl";
      placeOnSurface(bowl, table, { x: cx + 0.78, z: cz - 0.22 });
    }
    void shelf;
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
    const camDir = new THREE.Vector3(cameraPos.x, 0, cameraPos.z).normalize();
    for (const w of this.walls) {
      const lowered = this.wallMode === "down" || (this.wallMode === "auto" && w.normal.dot(camDir) > 0.25);
      w.cutaway!.update(dt, lowered);
      w.currentScaleY = w.cutaway!.ratio;
    }

    const wantSouthOpen = this.wallMode === "down" ? 1 : this.wallMode === "up" ? 0 : camDir.z > -0.15 ? 1 : 0;
    const wantNorthOpen = this.wallMode === "down" ? 1 : this.wallMode === "up" ? 0 : camDir.z < -0.35 ? 1 : 0;
    this.roofSouthOpen = THREE.MathUtils.lerp(this.roofSouthOpen, wantSouthOpen, Math.min(1, dt * 7));
    this.roofNorthOpen = THREE.MathUtils.lerp(this.roofNorthOpen, wantNorthOpen, Math.min(1, dt * 7));
    this.roofSouthGroup.visible = this.roofSouthOpen < 0.72;
    this.roofNorthGroup.visible = this.roofNorthOpen < 0.72;

    if (this.isWheelSpinning) {
      this.spinningWheelMesh.rotation.z -= dt * 3.8;
    }

    this.hearthFire.update(elapsed, dt);
    if (this.candleFlame) this.candleFlame.scale.y = 0.86 + Math.sin(elapsed * 16.5) * 0.2;
    if (this.candleLight) this.candleLight.intensity = 1.85 + Math.sin(elapsed * 14.2) * 0.3;
    for (let i = 0; i < this.hazeSprites.length; i++) {
      this.hazeSprites[i].position.y = 1.05 + i * 0.42 + Math.sin(elapsed * 0.9 + i * 1.7) * 0.08;
    }

    for (const p of this.smokePuffs) {
      const t = (elapsed * p.speed + p.phase) % 1;
      p.sprite.position.set(-this.W * 0.5 - 0.55 + t * p.driftX, 4.15 + t * 3.4, Math.sin(elapsed + p.phase * 6) * 0.16);
      p.sprite.scale.setScalar(0.75 + t * 1.45);
      (p.sprite.material as THREE.SpriteMaterial).opacity = Math.max(0, 0.44 * (1 - t));
    }
  }
}
