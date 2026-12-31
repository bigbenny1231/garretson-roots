import * as THREE from "three";
import { OutdoorViewCutaway } from "./ViewCutaway";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { RGBELoader } from "three/examples/jsm/loaders/RGBELoader.js";
import { CutawayCroft, type WallMode } from "./CutawayCroft";
import { DioramaAnimals } from "./DioramaAnimals";
import { OntarioLogCabin } from "./OntarioLogCabin";
import { OntarioHomestead } from "./OntarioHomestead";
import { OntarioAnimals } from "./OntarioAnimals";
import {
  applyModularClothingSwap,
  applyAntiTilingAndGrime,
  buildRealisticTrees,
  createIrregularFlagstone,
  buildGrassTuftGeometry,
  type ModularCharacterSpec,
} from "./VisualBarHelpers";

export type HouseholdSetting = "scotland" | "ontario";
import { DioramaCamera, type TapEvent } from "./DioramaCamera";
import { MeshoptSimplifier } from "meshoptimizer/meshopt_simplifier.module.js";
import type { HouseholdPerson } from "./gedcomParser";
import { INTERACTABLES, type ChoreDef, type InteractableDef, type SeasonId } from "./ChapterEngine";

export interface CharacterTask {
  label: string; x: number; z: number; duration: number;
  faceX?: number; faceZ?: number; spinsWheel?: boolean; carriesPeat?: boolean;
}

export interface HouseholdCharacter {
  id: string; person: HouseholdPerson; roleLabel: string; portraitUrl?: string; spokenLine: string;
  root: THREE.Group; hitbox: THREE.Mesh; peatBasket?: THREE.Mesh;
  mixer: THREE.AnimationMixer | null; idleAction: THREE.AnimationAction | null; walkAction: THREE.AnimationAction | null;
  activeAnim: "idle" | "walk"; tasks: CharacterTask[]; taskIdx: number; taskTimer: number;
  waypoints: Array<[number, number]>; isManualWalk: boolean; activityText: string; facingYaw: number;
  warmth: number; energy: number; taskProgress: number;
  activeChore?: ChoreDef | null;
  choreQueue: ChoreDef[];
}

export interface ScenePerfStats {
  calls: number; triangles: number; geometries: number; textures: number; dpr: number; width: number; height: number;
}

export interface HouseholdCallbacks {
  onSelectCharacter: (char: HouseholdCharacter) => void;
  onCharacterActivity: (char: HouseholdCharacter) => void;
  onGroundWalkCommand: (char: HouseholdCharacter, x: number, z: number) => void;
  onChoreComplete?: (char: HouseholdCharacter, chore: ChoreDef) => void;
  onTapInteractable?: (item: InteractableDef, screenX: number, screenY: number) => void;
  onQueueChanged?: (char: HouseholdCharacter) => void;
}

function makeCrossedCardGeo(w: number, h: number): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  const hw = w * 0.5;
  const pos = new Float32Array([
    -hw, 0, 0,  hw, 0, 0,  hw, h, 0,  -hw, h, 0,
    0, 0, -hw,  0, 0, hw,  0, h, hw,  0, h, -hw,
  ]);
  const uv = new Float32Array([
    0, 0, 1, 0, 1, 1, 0, 1,
    0, 0, 1, 0, 1, 1, 0, 1,
  ]);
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

function makeGrassCardTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 128; c.height = 128;
  const ctx = c.getContext("2d")!;
  ctx.clearRect(0, 0, 128, 128);
  // 44 fine, tapered, naturally curving meadow blades in deep natural olive/moss tones (no pale spiky cutouts!)
  for (let i = 0; i < 44; i++) {
    const bx = 10 + (i / 43) * 108 + ((i % 3) - 1) * 2;
    const lean = ((i % 7) - 3) * 9;
    const h = 38 + ((i * 31) % 62);
    const grad = ctx.createLinearGradient(bx, 128, bx + lean, 128 - h);
    grad.addColorStop(0, "#4b5e28");
    grad.addColorStop(0.5, i % 3 === 0 ? "#687d38" : "#788c42");
    grad.addColorStop(1, i % 4 === 0 ? "#ada458" : "#8fa04c");
    ctx.strokeStyle = grad;
    ctx.lineWidth = 1.8 + (i % 2) * 0.9;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(bx, 128);
    ctx.quadraticCurveTo(bx + lean * 0.5, 128 - h * 0.55, bx + lean, 128 - h);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeHeatherCardTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 128; c.height = 128;
  const ctx = c.getContext("2d")!;
  ctx.clearRect(0, 0, 128, 128);
  for (let i = 0; i < 18; i++) {
    const bx = 20 + (i / 17) * 88;
    const lean = ((i % 5) - 2) * 13;
    const h = 52 + ((i * 23) % 54);
    ctx.strokeStyle = "#484d2a";
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(bx, 128);
    ctx.quadraticCurveTo(bx + lean * 0.5, 128 - h * 0.5, bx + lean, 128 - h);
    ctx.stroke();
    for (let b = 0; b < 5; b++) {
      const t = 0.42 + b * 0.14;
      const px = bx + lean * t + ((b % 2) * 4 - 2);
      const py = 128 - h * t;
      ctx.fillStyle = b % 2 === 0 ? "#9c629a" : "#bd7eb8";
      ctx.beginPath();
      ctx.arc(px, py, 4.5 + (b % 2), 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeCabbageTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 128; c.height = 128;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#4b753e";
  ctx.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 10; i++) {
    ctx.strokeStyle = i % 2 === 0 ? "#7da868" : "#3a5c2f";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(64, 64, 12 + i * 5.5, i * 0.4, i * 0.4 + Math.PI * 1.4);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class HouseholdScene {
  public readonly renderer: THREE.WebGLRenderer;
  public readonly scene: THREE.Scene;
  public readonly camera: THREE.PerspectiveCamera;
  public readonly dioramaCam: DioramaCamera;
  public readonly setting: HouseholdSetting;
  public readonly croft: CutawayCroft | OntarioLogCabin;
  public readonly animals: DioramaAnimals | OntarioAnimals;
  private ontarioHomestead: OntarioHomestead | null = null;
  private outdoorView: OutdoorViewCutaway | null = null;
  private scotlandTreeWind: ((elapsed: number) => void) | null = null;
  private grassWindUniform = { value: 0 };
  public readonly characters: HouseholdCharacter[] = [];
  public selectedCharId = "annabella-mcpherson";
  public timeOfDay = 0.56;
  public elapsed = 0;

  private container: HTMLElement;
  private callbacks: HouseholdCallbacks;
  private mediaBase: string;
  private sunLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private fog: THREE.FogExp2;
  private skyMat: THREE.ShaderMaterial;
  private waterMesh: THREE.Mesh;
  private mistSprites: Array<{ sprite: THREE.Sprite; baseX: number; baseZ: number; speed: number; phase: number }> = [];
  private groundMesh: THREE.Mesh;
  private selectionGroup: THREE.Group;
  private plumbobMesh: THREE.Mesh;
  private destRipple: THREE.Mesh;
  private destRippleAge = 99;
  private walkPathLine: THREE.Line;
  private walkPathGoal: THREE.Mesh;
  private interactableNodes: Array<{
    def: InteractableDef;
    hitbox: THREE.Mesh;
    ring: THREE.Mesh;
    beacon: THREE.Mesh;
  }> = [];
  private activeInteractableId: string | null = null;
  private hoveredInteractableId: string | null = null;
  private outlineShells: Array<{ id: string; mat: THREE.MeshBasicMaterial; width: number }> = [];
  private edgeHighlights: Array<{ id: string; mat: THREE.LineBasicMaterial }> = [];
  private rimUniforms: Array<{ id: string; uRim: { value: number } }> = [];
  private raycaster = new THREE.Raycaster();
  private loadPromise: Promise<void>;
  private rafId: number | null = null;
  private lastTs = 0;
  private captureMode: boolean;

  constructor(
    container: HTMLElement,
    initialCouple: [HouseholdPerson, HouseholdPerson],
    callbacks: HouseholdCallbacks,
    options?: { captureMode?: boolean; mediaBase?: string; setting?: HouseholdSetting }
  ) {
    this.container = container;
    this.callbacks = callbacks;
    this.setting = options?.setting ?? "scotland";
    this.captureMode = Boolean(options?.captureMode);
    this.mediaBase = options?.mediaBase ?? "../media/";

    const dpr = this.captureMode ? 1 : Math.min(window.devicePixelRatio || 1, 1.5);
    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: "high-performance",
      preserveDrawingBuffer: this.captureMode,
    });
    this.renderer.localClippingEnabled = true;
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(container.clientWidth || 390, container.clientHeight || 844);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.22;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.fog = new THREE.FogExp2("#bfa58a", 0.0078);
    this.scene.fog = this.fog;

    // Narrow-FOV closer three-quarter diorama camera matching Concept Image 1
    const aspect = (container.clientWidth || 390) / Math.max(1, container.clientHeight || 844);
    this.camera = new THREE.PerspectiveCamera(34, aspect, 0.4, 260);
    this.dioramaCam = new DioramaCamera({
      target: [0.2, 1.55, 0.25],
      yaw: 0.26,
      pitch: 0.30,
      distance: 17.2,
    });
    this.dioramaCam.minPitch = 0.20;
    this.dioramaCam.minDist = 6.8;
    this.dioramaCam.attach(
      this.renderer.domElement,
      (ev) => this.handleTap(ev),
      () => this.focusOnSelected(),
      (ev) => this.handleHover(ev)
    );
    this.dioramaCam.update(1, this.camera);

    // Dramatic Golden-Hour Cloudy Sky Dome with Sunbeams
    this.skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        uTopColor: { value: new THREE.Color("#3b495c") },
        uMidColor: { value: new THREE.Color("#9e8b7d") },
        uHorizonColor: { value: new THREE.Color("#f7cfa0") },
        uSunDir: { value: new THREE.Vector3(0.42, 0.26, -0.87).normalize() },
        uSunColor: { value: new THREE.Color("#fff1cc") },
        uCloudTint: { value: new THREE.Color("#4e5968") },
        uTime: { value: 0 },
      },
      vertexShader: [
        "varying vec3 vWorldPos;",
        "void main() {",
        "  vec4 wp = modelMatrix * vec4(position, 1.0);",
        "  vWorldPos = wp.xyz;",
        "  gl_Position = projectionMatrix * viewMatrix * wp;",
        "}"
      ].join("\n"),
      fragmentShader: [
        "uniform vec3 uTopColor; uniform vec3 uMidColor; uniform vec3 uHorizonColor;",
        "uniform vec3 uSunDir; uniform vec3 uSunColor; uniform vec3 uCloudTint; uniform float uTime;",
        "varying vec3 vWorldPos;",
        "float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }",
        "float noise(vec2 p){",
        "  vec2 i = floor(p); vec2 f = fract(p); f = f*f*(3.0-2.0*f);",
        "  return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y);",
        "}",
        "float fbm(vec2 p){",
        "  float v = 0.0; float a = 0.5;",
        "  for(int i=0;i<4;i++){ v += a*noise(p); p *= 2.04; a *= 0.5; }",
        "  return v;",
        "}",
        "void main() {",
        "  vec3 dir = normalize(vWorldPos);",
        "  float h = clamp(dir.y, 0.0, 1.0);",
        "  vec3 col = mix(uHorizonColor, uMidColor, smoothstep(0.0, 0.24, h));",
        "  col = mix(col, uTopColor, smoothstep(0.18, 0.68, h));",
        "  vec2 uv = dir.xz / (abs(dir.y) + 0.22) * 1.85 + vec2(uTime * 0.006, 0.0);",
        "  float c = fbm(uv);",
        "  float cloudMask = smoothstep(0.36, 0.74, c) * smoothstep(0.0, 0.08, h);",
        "  float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);",
        "  vec3 cloudCol = mix(uCloudTint, uSunColor, pow(sunDot, 2.5) * 0.82 + 0.14);",
        "  col = mix(col, cloudCol, cloudMask * 0.72);",
        "  col += uSunColor * pow(sunDot, 12.0) * 0.52;",
        "  col += uSunColor * pow(sunDot, 140.0) * 1.15;",
        "  gl_FragColor = vec4(col, 1.0);",
        "}"
      ].join("\n"),
    });
    this.scene.add(new THREE.Mesh(new THREE.SphereGeometry(160, 28, 18), this.skyMat));

    // Warm Key Sun + Cool Sky Fill
    this.hemiLight = new THREE.HemisphereLight("#dce8f8", "#4d543c", 1.25);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight("#ffe0a8", 3.45);
    this.sunLight.position.set(14, 10, -18);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(1024, 1024);
    this.sunLight.shadow.camera.near = 2;
    this.sunLight.shadow.camera.far = 56;
    this.sunLight.shadow.camera.left = -16;
    this.sunLight.shadow.camera.right = 16;
    this.sunLight.shadow.camera.top = 16;
    this.sunLight.shadow.camera.bottom = -16;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.03;
    this.scene.add(this.sunLight);

    this.groundMesh = this.buildTerrain();
    this.scene.add(this.groundMesh);
    this.waterMesh = this.buildLoch();
    this.scene.add(this.waterMesh);
    if (this.setting === "ontario") {
      this.buildDistantHills();
      this.buildInstancedFoliage();
      this.croft = new OntarioLogCabin(this.mediaBase);
      this.scene.add(this.croft.group);
      this.ontarioHomestead = new OntarioHomestead(this.mediaBase, (x, z) => this.getGroundY(x, z));
      this.scene.add(this.ontarioHomestead.group);
      this.animals = new OntarioAnimals((x, z) => this.getGroundY(x, z));
      this.scene.add(this.animals.group);
    } else {
      this.buildDistantHills();
      this.buildKailyardAndPath();
      this.buildInstancedFoliage();
      this.buildMist();

      this.croft = new CutawayCroft(this.mediaBase);
      this.scene.add(this.croft.group);

      const scTrees = buildRealisticTrees(this.scene, this.mediaBase + "textures/ontario/bark_brown_02_diff.jpg", "scotland", (x, z) => this.getGroundY(x, z));
      this.scotlandTreeWind = scTrees.updateWind;
      this.animals = new DioramaAnimals((x, z) => this.getGroundY(x, z));
      this.scene.add(this.animals.group);
    }

    // Crisp delicate double-ring golden selection marker
    this.selectionGroup = new THREE.Group();
    const outerRing = new THREE.Mesh(
      new THREE.RingGeometry(0.46, 0.51, 32),
      new THREE.MeshBasicMaterial({ color: "#f6d48b", transparent: true, opacity: 0.92, side: THREE.DoubleSide, depthWrite: false })
    );
    outerRing.rotation.x = -Math.PI / 2;
    const innerRing = new THREE.Mesh(
      new THREE.RingGeometry(0.36, 0.385, 32),
      new THREE.MeshBasicMaterial({ color: "#fff2cc", transparent: true, opacity: 0.65, side: THREE.DoubleSide, depthWrite: false })
    );
    innerRing.rotation.x = -Math.PI / 2;
    this.selectionGroup.add(outerRing, innerRing);
    this.selectionGroup.position.y = 0.06;
    this.scene.add(this.selectionGroup);

    this.destRipple = new THREE.Mesh(
      new THREE.RingGeometry(0.24, 0.31, 28),
      new THREE.MeshBasicMaterial({ color: "#ffe4a3", transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false })
    );
    this.destRipple.rotation.x = -Math.PI / 2;
    this.destRipple.visible = false;
    this.scene.add(this.destRipple);

    // Sims-style period amber-gold Plumbob diamond over selected character
    const plumbobGeo = new THREE.OctahedronGeometry(0.14, 0);
    plumbobGeo.scale(0.85, 1.65, 0.85);
    const plumbobMat = new THREE.MeshStandardMaterial({
      color: "#f6cf74",
      emissive: "#d99b2e",
      emissiveIntensity: 0.72,
      roughness: 0.18,
      metalness: 0.35,
      transparent: true,
      opacity: 0.94,
    });
    this.plumbobMesh = new THREE.Mesh(plumbobGeo, plumbobMat);
    this.plumbobMesh.position.set(0, 2.22, 0);
    this.scene.add(this.plumbobMesh);

    // Walk-to dashed path & grounded destination marker
    const pathGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
    const pathMat = new THREE.LineDashedMaterial({
      color: "#f6d48b",
      dashSize: 0.28,
      gapSize: 0.18,
      transparent: true,
      opacity: 0.82,
    });
    this.walkPathLine = new THREE.Line(pathGeo, pathMat);
    this.walkPathLine.visible = false;
    this.scene.add(this.walkPathLine);

    this.walkPathGoal = new THREE.Mesh(
      new THREE.RingGeometry(0.24, 0.36, 28),
      new THREE.MeshBasicMaterial({ color: "#ffe19e", transparent: true, opacity: 0.85, side: THREE.DoubleSide })
    );
    this.walkPathGoal.rotation.x = -Math.PI / 2;
    this.walkPathGoal.visible = false;
    this.scene.add(this.walkPathGoal);

    // Tappable interactable station highlights (Scotland croft)
    if (this.setting === "scotland") {
      this.buildInteractableHighlights();
    }

    this.initCharacters(initialCouple);
    this.applyTimeOfDay(this.timeOfDay);
    this.loadPromise = this.loadAllAssets();

    window.addEventListener("resize", this.handleResize);
    if (!this.captureMode) this.startLoop();
  }

  public ready(): Promise<void> { return this.loadPromise; }


  /** Walking surface under a character: terrain outside, the cabin floorboards / croft floor inside. */
  private characterGroundY(x: number, z: number): number {
    const ontario = !!this.ontarioHomestead;
    const inside = ontario
      ? Math.abs(x) < 3.5 && Math.abs(z) < 2.4
      : Math.abs(x) < 3.5 && Math.abs(z) < 2.3;
    if (inside) return ontario ? 0.071 : 0.05;
    return this.getGroundY(x, z);
  }

  public getGroundY(x: number, z: number): number {
    const distCroft = Math.hypot(x * 0.85, z * 0.95);
    const flatBlend = THREE.MathUtils.smoothstep(distCroft, 5.2, 12.5);
    // Left-rear standing stone ridge (lowered slightly so sky & clouds shine above!)
    const ridge = Math.exp(-Math.pow((x + 11) / 9.5, 2) - Math.pow((z + 14) / 8.0, 2)) * 2.55;
    // Broad open right-rear valley dipping down into the sunlit Loch
    const lochDip =
      x > 2 && z < -6
        ? -THREE.MathUtils.smoothstep(Math.hypot(x - 16, z + 22), 20, 4) * 2.5
        : 0;
    const gentle = Math.sin(x * 0.09) * Math.cos(z * 0.08) * 0.65;
    return (ridge + gentle + lochDip) * flatBlend;
  }

  private buildTerrain(): THREE.Mesh {
    const loader = new THREE.TextureLoader();
    const prep = (url: string, isColor: boolean) => {
      const t = loader.load(url);
      t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(16, 16); t.anisotropy = 4;
      if (isColor) t.colorSpace = THREE.SRGBColorSpace;
      return t;
    };
    const diff = prep(this.mediaBase + "textures/aerial_grass_rock_diff.jpg", true);
    const nor = prep(this.mediaBase + "textures/aerial_grass_rock_nor.jpg", false);
    const rough = prep(this.mediaBase + "textures/aerial_grass_rock_rough.jpg", false);

    const geo = new THREE.PlaneGeometry(110, 110, 76, 76);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const cMeadow = new THREE.Color(this.setting === "ontario" ? "#7b9352" : "#9aa868");
    const cHeather = new THREE.Color(this.setting === "ontario" ? "#8c9c56" : "#9b6f93");
    const cPath = new THREE.Color("#7f6c56");
    const cShore = new THREE.Color("#6b6252");
    const tmp = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i); const z = pos.getZ(i);
      const y = this.getGroundY(x, z);
      pos.setY(i, y);
      tmp.copy(cMeadow);
      const heatherPatch = Math.sin(x * 0.22 + 0.9) * Math.cos(z * 0.21 - 0.5);
      if (heatherPatch > 0.1 && Math.hypot(x, z) > 5.0) {
        tmp.lerp(cHeather, THREE.MathUtils.clamp((heatherPatch - 0.1) * 0.9, 0, 0.55));
      }
      const pathDist = Math.abs(x - (1.6 + Math.max(0, z - 2.4) * 0.2));
      if (z > 2.2 && z < 12 && pathDist < 1.25) tmp.lerp(cPath, (1 - pathDist / 1.25) * 0.65);
      if (y < -0.2) tmp.lerp(cShore, 0.72);
      colors[i * 3] = tmp.r; colors[i * 3 + 1] = tmp.g; colors[i * 3 + 2] = tmp.b;
    }
    geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();

    const mesh = new THREE.Mesh(
      geo,
      new THREE.MeshStandardMaterial({
        map: diff, normalMap: nor, normalScale: new THREE.Vector2(0.85, 0.85),
        roughnessMap: rough, roughness: 0.92, envMapIntensity: 0.75, vertexColors: true,
      })
    );
    mesh.receiveShadow = true;
    mesh.name = "KilmartinTerrain";
    return mesh;
  }

  private buildLoch(): THREE.Mesh {
    const geo = new THREE.PlaneGeometry(54, 42, 20, 20);
    geo.rotateX(-Math.PI / 2);
    const water = new THREE.Mesh(
      geo,
      new THREE.MeshStandardMaterial({
        color: new THREE.Color("#68869a"),
        roughness: 0.14,
        metalness: 0.68,
        envMapIntensity: 1.35,
        transparent: true,
        opacity: 0.94,
      })
    );
    water.position.set(16, -0.35, -24);
    water.receiveShadow = true;
    return water;
  }

  private buildDistantHills(): void {
    const hillNear = new THREE.MeshStandardMaterial({ color: "#68706a", roughness: 0.95, envMapIntensity: 0.5 });
    const hillFar = new THREE.MeshStandardMaterial({ color: "#7d8896", roughness: 0.96, envMapIntensity: 0.45 });
    const specs: Array<[number, number, number, number, number, boolean]> = [
      [-42, -52, 34, 7.2, 20, false],
      [-8, -62, 40, 8.2, 22, true],
      [30, -58, 36, 7.6, 20, true],
      [58, -42, 28, 6.8, 24, false],
      [-56, -20, 26, 6.4, 28, false],
    ];
    for (const [x, z, sx, sy, sz, isFar] of specs) {
      const m = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 10), isFar ? hillFar : hillNear);
      m.scale.set(sx, sy, sz);
      m.position.set(x, -3.4, z);
      this.scene.add(m);
    }
  }

  private buildKailyardAndPath(): void {
    const texLoader = new THREE.TextureLoader();
    const stTex = texLoader.load(this.mediaBase + "textures/castle_wall_slates_diff.jpg");
    stTex.wrapS = THREE.RepeatWrapping; stTex.wrapT = THREE.RepeatWrapping; stTex.repeat.set(1.4, 1.4);
    stTex.colorSpace = THREE.SRGBColorSpace;
    const stNor = texLoader.load(this.mediaBase + "textures/castle_wall_slates_nor.jpg");
    stNor.wrapS = THREE.RepeatWrapping; stNor.wrapT = THREE.RepeatWrapping; stNor.repeat.set(1.4, 1.4);
    const stoneMat = applyAntiTilingAndGrime(new THREE.MeshStandardMaterial({
      map: stTex,
      normalMap: stNor,
      normalScale: new THREE.Vector2(1.4, 1.4),
      color: "#7a7468",
      roughness: 0.94,
      envMapIntensity: 0.55,
    }), { grimeHeight: 0.16, grimeStrength: 0.35, noiseScale: 2.6, noiseStrength: 0.22 });

    // Irregular beveled natural flagstones sunk into the grass (merged into 1 draw call!)
    const flagGeos: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 9; i++) {
      const z = 2.75 + i * 0.84;
      const x = 1.52 + i * 0.19 + (i % 2 === 0 ? -0.15 : 0.17);
      const rx = 0.30 + ((i * 7) % 4) * 0.045;
      const rz = 0.24 + ((i * 5) % 4) * 0.038;
      const fg = createIrregularFlagstone(i + 11, rx, rz);
      fg.rotateX(((i % 3) - 1) * 0.045);
      fg.rotateY(i * 1.15);
      fg.rotateZ(((i % 2) - 0.5) * 0.04);
      fg.translate(x, this.getGroundY(x, z) - 0.055, z);
      flagGeos.push(fg);
    }
    const flagMesh = new THREE.Mesh(mergeGeometries(flagGeos, false), stoneMat);
    flagMesh.receiveShadow = true;
    this.scene.add(flagMesh);

    const bed = new THREE.Mesh(
      new THREE.BoxGeometry(3.4, 0.14, 2.6),
      new THREE.MeshStandardMaterial({ color: "#57412e", roughness: 0.96 })
    );
    bed.position.set(-5.6, this.getGroundY(-5.6, 4.6) + 0.04, 4.6);
    bed.receiveShadow = true;
    this.scene.add(bed);

    const cabbageGeo = new THREE.SphereGeometry(0.24, 10, 8);
    const cabbageMat = new THREE.MeshStandardMaterial({
      map: makeCabbageTexture(), roughness: 0.82, envMapIntensity: 0.75,
    });
    const cabbages = new THREE.InstancedMesh(cabbageGeo, cabbageMat, 18);
    cabbages.castShadow = true;
    const dummy = new THREE.Object3D();
    let idx = 0;
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 6; c++) {
        const cx = -6.8 + c * 0.48; const cz = 3.8 + r * 0.78;
        dummy.position.set(cx, this.getGroundY(cx, cz) + 0.2, cz);
        dummy.scale.set(1.15, 0.68, 1.15);
        dummy.rotation.y = idx * 1.1;
        dummy.updateMatrix();
        cabbages.setMatrixAt(idx++, dummy.matrix);
      }
    }
    this.scene.add(cabbages);
  }

  private buildInstancedFoliage(): void {
    // 3D curved tapered grass-blade tufts (zero flat crossed-card stickers, natural Highland/Ontario olive-sage palette!)
    const grassGeo = buildGrassTuftGeometry();
    const grassMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      side: THREE.DoubleSide,
      roughness: 0.88,
      metalness: 0.0,
      envMapIntensity: 0.65,
    });
    grassMat.onBeforeCompile = (shader) => {
      shader.uniforms.uGrassWind = this.grassWindUniform;
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", "#include <common>\nuniform float uGrassWind;")
        .replace(
          "#include <begin_vertex>",
          "#include <begin_vertex>\nfloat gw = sin(uGrassWind * 1.85 + instanceMatrix[3][0] * 0.65 + instanceMatrix[3][2] * 0.55) * 0.055 * uv.y * uv.y;\ntransformed.x += gw;\ntransformed.z += gw * 0.35;"
        );
    };
    grassMat.customProgramCacheKey = () => "vb-3d-grass-tufts-v4";

    const grassCount = 1500;
    const grass = new THREE.InstancedMesh(grassGeo, grassMat, grassCount);
    const dummy = new THREE.Object3D();
    const gCol = new THREE.Color();

    let seed = 1841;
    const rand = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };

    let placed = 0;
    while (placed < grassCount) {
      // Concentrate 68% of tufts within 14m of the house/courtyard for lush foreground density!
      const near = placed < Math.floor(grassCount * 0.88);
      const x = near ? (rand() - 0.5) * 24 : (rand() - 0.5) * 44;
      const z = near ? (rand() - 0.5) * 22 : (rand() - 0.5) * 38;
      if (Math.abs(x) < 4.15 && Math.abs(z) < 3.05) continue;
      if (this.setting === "scotland" && x > -7.5 && x < -3.7 && z > 3.1 && z < 6.1) continue;
      // Leave narrow worn footpath down the center of stepping stones, but let tufts hug the edges!
      const pathDist = Math.abs(x - (1.58 + Math.max(0, z - 2.4) * 0.19));
      if (z > 2.3 && z < 9.5 && pathDist < 0.42) continue;
      const y = this.getGroundY(x, z);
      if (y < -0.18) continue;
      dummy.position.set(x, y - 0.015, z);
      dummy.rotation.set((rand() - 0.5) * 0.18, rand() * Math.PI * 2, (rand() - 0.5) * 0.18);
      const s = 0.62 + rand() * 0.98;
      dummy.scale.set(s, s * (0.68 + rand() * 0.65), s);
      dummy.updateMatrix();
      grass.setMatrixAt(placed, dummy.matrix);
      // Muted natural olive/sage/straw variation (never bright neon yellow-green!)
      const isDry = rand() < 0.16;
      if (isDry) {
        gCol.setHSL(0.13 + rand() * 0.04, 0.28 + rand() * 0.10, 0.44 + rand() * 0.12);
      } else {
        gCol.setHSL(0.22 + (rand() - 0.5) * 0.05, 0.28 + rand() * 0.12, 0.36 + rand() * 0.16);
      }
      grass.setColorAt(placed, gCol);
      placed++;
    }
    grass.instanceMatrix.needsUpdate = true;
    if (grass.instanceColor) grass.instanceColor.needsUpdate = true;
    grass.name = "Grass";
    grass.userData.viewOccluder = "foliage";
    this.scene.add(grass);

    // Soft feathered damp worn earth & subtle puddle sheen outside doorway (zero hard rim!)
    const pc = document.createElement("canvas"); pc.width = 128; pc.height = 128;
    const pctx = pc.getContext("2d")!;
    const pg = pctx.createRadialGradient(64, 64, 10, 64, 64, 60);
    pg.addColorStop(0, "rgba(62, 54, 42, 0.65)");
    pg.addColorStop(0.55, "rgba(74, 62, 48, 0.32)");
    pg.addColorStop(1, "rgba(74, 62, 48, 0.0)");
    pctx.fillStyle = pg; pctx.fillRect(0, 0, 128, 128);
    const pTex = new THREE.CanvasTexture(pc);
    const puddle = new THREE.Mesh(
      new THREE.PlaneGeometry(2.1, 1.35),
      new THREE.MeshStandardMaterial({ map: pTex, roughness: 0.22, metalness: 0.25, transparent: true, depthWrite: false })
    );
    puddle.rotation.x = -Math.PI * 0.5;
    puddle.position.set(2.15, this.getGroundY(2.15, 3.65) + 0.022, 3.65);
    this.scene.add(puddle);

    const heatherGeo = makeCrossedCardGeo(0.78, 0.52);
    const heatherMat = new THREE.MeshStandardMaterial({
      map: makeHeatherCardTexture(),
      alphaTest: 0.42,
      alphaToCoverage: true,
      side: THREE.DoubleSide,
      roughness: 0.92,
      envMapIntensity: 0.75,
    });
    if (this.setting === "ontario") return;
    const heatherCount = 130;
    const heather = new THREE.InstancedMesh(heatherGeo, heatherMat, heatherCount);
    let hPlaced = 0;
    while (hPlaced < heatherCount) {
      const x = (rand() - 0.5) * 46;
      const z = (rand() - 0.5) * 40;
      if (Math.hypot(x, z) < 5.2) continue;
      const y = this.getGroundY(x, z);
      if (y < -0.15) continue;
      dummy.position.set(x, y - 0.02, z);
      dummy.rotation.set(0, rand() * Math.PI, 0);
      const s = 0.75 + rand() * 0.95;
      dummy.scale.set(s, s * (0.8 + rand() * 0.4), s);
      dummy.updateMatrix();
      heather.setMatrixAt(hPlaced++, dummy.matrix);
    }
    heather.instanceMatrix.needsUpdate = true;
    heather.name = "Heather";
    heather.userData.viewOccluder = "foliage";
    this.scene.add(heather);
  }

  private buildMist(): void {
    const c = document.createElement("canvas");
    c.width = 128; c.height = 128;
    const ctx = c.getContext("2d")!;
    const g = ctx.createRadialGradient(64, 64, 6, 64, 64, 60);
    g.addColorStop(0, "rgba(248, 238, 224, 0.30)");
    g.addColorStop(0.55, "rgba(225, 218, 210, 0.14)");
    g.addColorStop(1, "rgba(215, 210, 205, 0.0)");
    ctx.fillStyle = g; ctx.fillRect(0, 0, 128, 128);
    const tex = new THREE.CanvasTexture(c);

    const spots: Array<[number, number, number]> = [
      [-11, 2.8, -13], [-3, 2.4, -17], [7, 2.0, -18], [16, 1.8, -20], [-15, 3.0, -11],
    ];
    for (let i = 0; i < spots.length; i++) {
      const [mx, my, mz] = spots[i];
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, opacity: 0.52 }));
      sp.position.set(mx, my, mz);
      sp.scale.set(16 + (i % 3) * 4, 5.2 + (i % 2) * 1.8, 1);
      this.scene.add(sp);
      this.mistSprites.push({ sprite: sp, baseX: mx, baseZ: mz, speed: 0.14 + i * 0.03, phase: i * 1.3 });
    }
  }

  private initCharacters(couple: [HouseholdPerson, HouseholdPerson]): void {
    const [personA, personB] = couple;
    const defs = this.setting === "ontario" ? [
      {
        person: personA,
        roleLabel: "Lot 5, Con. 2 · Aldborough, 1850s",
        portraitUrl: this.mediaBase + "npc_nancy.jpg",
        spokenLine:
          "I am Nancy (Ann) McLean, daughter of Dugald McLean and Annabella McPherson (likely born in Kilmartin Parish, Scotland, abt. 1820–1824). Around 1848 I married John Kennedy, and we cleared this homestead at Lot 5, Concession 2 in Aldborough Township, Elgin County, Ontario, raising our six children.",
        startPos: [-1.42, 0.56] as [number, number],
        tasks: [
          { label: "Spinning wool by the stone hearth", x: -1.42, z: 0.56, duration: 7.5, faceX: -1.1, faceZ: 0.55, spinsWheel: true },
          { label: "Churning butter in the cabin", x: -2.05, z: -1.05, duration: 5.5, faceX: -2.4, faceZ: -1.35 },
          { label: "Drawing water at the well sweep", x: -4.2, z: 2.3, duration: 6.0, faceX: -5.6, faceZ: 1.6 },
          { label: "Checking the hearth iron crane", x: -2.15, z: 0.05, duration: 5.5, faceX: -3.2, faceZ: 0.0 },
        ] as CharacterTask[],
      },
      {
        person: personB,
        roleLabel: "Farmer · Lot 5, Con. 2, Aldborough",
        portraitUrl: this.mediaBase + "npc_john_kennedy.jpg",
        spokenLine:
          "I am John Kennedy, born in Scotland about 1811 to 1817 — my exact Scottish parish and parents remain unproven in records. On this Aldborough Township farm near Clachan and Lake Erie, Nancy and I cleared the maple and beech woods, fenced our wheat field, and raised Donald, Mary, Dougald, Margaret, Roderick, and Malcolm John.",
        startPos: [2.25, 3.35] as [number, number],
        tasks: [
          { label: "Tending the maple-sugar kettle", x: 4.5, z: -0.2, duration: 6.5, faceX: 5.5, faceZ: -0.8 },
          { label: "Checking the cleared wheat & stump field", x: -3.8, z: 5.2, duration: 6.0, faceX: -7.0, faceZ: 5.5 },
          { label: "Tending the horse & milk cows", x: 4.8, z: 4.6, duration: 6.0, faceX: 5.2, faceZ: 5.2 },
          { label: "Warming by the cabin hearth", x: -1.9, z: -0.35, duration: 5.0, faceX: -3.2, faceZ: 0.0 },
        ] as CharacterTask[],
      },
    ] : [
      // Scotland 1841 (Torranmore)
      {
        person: personA,
        roleLabel: "Torranmore · 1841 census",
        portraitUrl: this.mediaBase + "npc_annabella.jpg",
        spokenLine:
          "On the 1841 Scotland census at Torranmore in Kilmartin Parish, Dugald and I are recorded here with John and Jane. Years later in Aldborough Township, Ontario, my stone names me Annabella McPherson, native of Kilmartin Parish.",
        startPos: [-1.52, 0.58] as [number, number],
        tasks: [
          { label: "Spinning wool by the peat hearth", x: -1.52, z: 0.58, duration: 7.5, faceX: -1.1, faceZ: 0.55, spinsWheel: true },
          { label: "Tending the kailyard cabbages", x: -4.6, z: 4.5, duration: 6.5, faceX: -5.6, faceZ: 4.6 },
          { label: "Checking the hearth cauldron", x: 0.88, z: 0.62, duration: 5.5, faceX: 0.25, faceZ: 0.15 },
        ] as CharacterTask[],
      },
      {
        person: personB,
        roleLabel: "Farmer · Torranmore, 1841",
        portraitUrl: this.mediaBase + "npc_dugald.jpg",
        spokenLine:
          "I am Dugald McLean, farmer at Torranmore in Kilmartin Parish on the 1841 census. Before 1849 we crossed to Aldborough Township, Elgin County, Ontario, where my 1877 estate file 711 names our daughter Ann, wife of John Kennedy.",
        startPos: [2.05, 3.05] as [number, number],
        tasks: [
          { label: "Carrying peat to the croft doorway", x: 2.05, z: 3.05, duration: 5.0, faceX: 1.45, faceZ: 2.1, carriesPeat: true },
          { label: "Gathering peat at the peat stack", x: 5.6, z: -1.4, duration: 6.5, faceX: 6.6, faceZ: -2.2, carriesPeat: true },
          { label: "Tending the sheep & collie", x: 4.5, z: 4.8, duration: 6.0, faceX: 4.0, faceZ: 5.4 },
          { label: "Warming by the peat hearth", x: 1.15, z: -0.25, duration: 5.0, faceX: 0.25, faceZ: 0.15 },
        ] as CharacterTask[],
      },
    ];

    for (const d of defs) {
      const root = new THREE.Group();
      root.position.set(d.startPos[0], this.characterGroundY(d.startPos[0], d.startPos[1]), d.startPos[1]);
      const hitbox = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 0.72, 2.2, 10), new THREE.MeshBasicMaterial({ visible: false }));
      hitbox.position.y = 1.1;
      hitbox.userData.charId = d.person.id;
      root.add(hitbox);

      const peatBasket: THREE.Mesh | undefined = undefined;

      this.scene.add(root);
      this.characters.push({
        id: d.person.id, person: d.person, roleLabel: d.roleLabel, portraitUrl: d.portraitUrl, spokenLine: d.spokenLine,
        root, hitbox, peatBasket, mixer: null, idleAction: null, walkAction: null, activeAnim: "idle",
        tasks: d.tasks, taskIdx: 0, taskTimer: d.tasks[0].duration, waypoints: [], isManualWalk: false,
        activityText: d.tasks[0].label, facingYaw: 0, warmth: 0.86, energy: 0.8, taskProgress: 0.35, choreQueue: [],
      });
    }
    this.selectedCharId = this.characters[0].id;
  }

  private async loadAllAssets(): Promise<void> {
    const loader = new GLTFLoader();
    const rgbe = new RGBELoader();
    const fal = this.mediaBase + "fal/";
    const props = this.mediaBase + "props/";
    const loadSafe = (url: string) => loader.loadAsync(url).catch(() => null);

    const isOnt = this.setting === "ontario";
    const [
      hdrEnv, annGltf, dugGltf, stone1, stone2, stone3, peatGltf, dykeGltf, boatGltf, boulderGltf, fernGltf,
    ] = await Promise.all([
      rgbe.loadAsync(this.mediaBase + "hdri/kloofendal_48d_partly_cloudy_puresky_2k.hdr").catch(() => null),
      loadSafe(fal + "npc_annabella_mcpherson.glb"),
      loadSafe(fal + "npc_dugald_mclean.glb"),
      isOnt ? Promise.resolve(null) : loadSafe(fal + "standing_stone_1.glb"),
      isOnt ? Promise.resolve(null) : loadSafe(fal + "standing_stone_2.glb"),
      isOnt ? Promise.resolve(null) : loadSafe(fal + "standing_stone_3.glb"),
      isOnt ? Promise.resolve(null) : loadSafe(fal + "peat_stack.glb"),
      isOnt ? Promise.resolve(null) : loadSafe(fal + "dry_stone_dyke.glb"),
      isOnt ? Promise.resolve(null) : loadSafe(fal + "rowing_boat.glb"),
      Promise.resolve(null),
      loadSafe(props + "fern_02/fern_02_1k.gltf"),
      this.animals.loadModels(this.mediaBase),
      this.croft.loadProps(),
    ]);

    if (hdrEnv) {
      hdrEnv.mapping = THREE.EquirectangularReflectionMapping;
      this.scene.environment = hdrEnv;
      (this.scene as any).environmentIntensity = 0.72;
    }

    const mountRig = (char: HouseholdCharacter | undefined, gltf: any, targetHeight: number, modularSpec?: ModularCharacterSpec) => {
      if (!char || !gltf) return;
      const model = gltf.scene as THREE.Group;
      model.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(model);
      model.scale.setScalar(targetHeight / Math.max(0.1, box.getSize(new THREE.Vector3()).y));
      model.updateMatrixWorld(true);
      model.position.y = -new THREE.Box3().setFromObject(model).min.y;
      model.traverse((o) => {
        if ((o as THREE.Mesh).isMesh) {
          const m = o as THREE.Mesh;
          m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false;
          const mats = Array.isArray(m.material) ? m.material : [m.material];
          for (const mat of mats) {
            if (mat && "envMapIntensity" in mat) {
              const baseStd = mat as THREE.MeshStandardMaterial;
              baseStd.envMapIntensity = 0.92;
              baseStd.roughness = Math.max(0.66, baseStd.roughness ?? 0.78);
              if (modularSpec) {
                const swapped = applyModularClothingSwap(baseStd, modularSpec);
                if (!Array.isArray(m.material)) m.material = swapped;
              }
            }
          }
        }
      });
      char.root.add(model);
      if (gltf.animations && gltf.animations.length > 0) {
        const mixer = new THREE.AnimationMixer(model);
        const idleClip = gltf.animations.find((c: THREE.AnimationClip) => /idle/i.test(c.name)) || gltf.animations[0];
        const walkClip = gltf.animations.find((c: THREE.AnimationClip) => /walk|run/i.test(c.name)) || gltf.animations[0];
        char.mixer = mixer;
        char.idleAction = mixer.clipAction(idleClip);
        char.walkAction = mixer.clipAction(walkClip);
        char.idleAction.play();
        char.activeAnim = "idle";
      }
    };

    // Slightly larger diorama scale (1.88m / 1.98m) so characters read clearly on phones!
    mountRig(
      this.characters[0],
      annGltf,
      1.88,
      isOnt
        ? {
            id: "nancy-ann-mclean",
            body: "female_rigged_base",
            eraOutfit: "ontario_1850s_pioneer_woman",
            primaryClothHex: "#3e5878",   // 1850s indigo-blue pioneer calico
            secondaryClothHex: "#e8dfc8", // warm unbleached cream linen apron & cap
            skinWarmth: 1.04,
            age: "middle",
          }
        : undefined
    );
    mountRig(
      this.characters[1],
      dugGltf,
      1.98,
      isOnt
        ? {
            id: "john-kennedy",
            body: "male_rigged_base",
            eraOutfit: "ontario_1850s_pioneer_man",
            primaryClothHex: "#4d453d",   // dark charcoal/walnut homespun coat
            secondaryClothHex: "#8c9aa8", // muted slate-blue pioneer shirt
            skinWarmth: 1.03,
            age: "middle",
          }
        : undefined
    );

    const placeProp = (gltf: any, x: number, z: number, scale: number, rotY: number, yOffset = -0.06, clone = false, skipShadow = false) => {
      if (!gltf) return;
      const root = (clone ? gltf.scene.clone(true) : gltf.scene) as THREE.Group;
      root.scale.setScalar(scale);
      root.rotation.y = rotY;
      root.updateMatrixWorld(true);
      const b = new THREE.Box3().setFromObject(root);
      const c = b.getCenter(new THREE.Vector3());
      root.position.set(x - c.x, this.getGroundY(x, z) - b.min.y + yOffset, z - c.z);
      root.traverse((o) => { if ((o as THREE.Mesh).isMesh) { (o as THREE.Mesh).castShadow = !skipShadow && Math.hypot(x, z) < 10.0; (o as THREE.Mesh).receiveShadow = true; } });
      root.userData.outdoorProp = true;
      if (gltf === fernGltf) root.traverse((o) => { o.userData.viewOccluder = "foliage"; });
      this.scene.add(root);
    };

    // 5 Standing stones silhouetted along left-rear misty ridge (matching Concept Image 1!)
    placeProp(stone1, -8.2, -13.2, 2.35, 0.3, -0.18, false, true);
    placeProp(stone2, -11.4, -14.2, 2.95, 1.1, -0.18, false, true);
    placeProp(stone3, -5.6, -14.0, 2.05, -0.4, -0.18, false, true);

    // Peat stack & dry-stone dyke
    placeProp(peatGltf, 6.4, -2.0, 1.45, 0.52, -0.08, false, true);
    placeProp(dykeGltf, 7.8, 3.2, 2.0, 1.25, -0.1, false, true);

    // Rowing boat on the sunlit Loch
    if (boatGltf) {
      const boat = boatGltf.scene as THREE.Group;
      boat.scale.setScalar(1.9);
      boat.position.set(11.5, -0.28, -17.5);
      boat.rotation.y = -0.65;
      boat.userData.outdoorProp = true;
      this.scene.add(boat);
    }

    // Real Poly Haven boulders & bracken ferns framing the moorland & courtyard
    const rockTex = new THREE.TextureLoader().load(this.mediaBase + "textures/castle_wall_slates_diff.jpg");
    rockTex.colorSpace = THREE.SRGBColorSpace;
    const rockMat = new THREE.MeshStandardMaterial({ map: rockTex, color: "#8e8b82", roughness: 0.94, envMapIntensity: 0.7 });
    for (const [bx, bz, bs, br] of [[-5.2, -6.2, 0.75, 0.4], [5.8, 2.6, 0.55, 1.8], [-4.4, 2.4, 0.46, 2.7], [-7.2, -11.5, 0.85, 0.9]]) {
      const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(bs, 1), rockMat);
      rock.scale.set(1.25, 0.68, 1.0);
      rock.position.set(bx, this.getGroundY(bx, bz) + bs * 0.28, bz);
      rock.rotation.set(0.15, br, 0.1);
      rock.castShadow = true; rock.receiveShadow = true;
      rock.userData.outdoorProp = true;
      this.scene.add(rock);
    }
    if (fernGltf) {
      for (const [fx, fz, fs, fr] of [[-4.2, 3.1, 1.2, 0.3], [-3.8, 5.8, 1.35, 1.4], [4.6, 2.8, 1.25, 2.2], [5.9, 6.2, 1.3, 0.8], [-5.8, -4.2, 1.4, 1.9]]) {
        placeProp(fernGltf, fx, fz, fs, fr, -0.02, true, true);
      }
    }
    await this.decimateHeavyMeshes();
    if (this.setting === "scotland") this.bindPropHighlights();
    this.outdoorView = new OutdoorViewCutaway(
      this.scene,
      this.croft.group,
      this.ontarioHomestead ? this.ontarioHomestead.group : null,
      [this.animals.group, ...this.characters.map((c) => c.root), this.groundMesh, this.waterMesh]
    );
  }

  /** Cut triangle cost on heavy scanned props without removing walls, roof or other structure. */
  private async decimateHeavyMeshes(): Promise<void> {
    try { await MeshoptSimplifier.ready; } catch { return; }
    if (!MeshoptSimplifier.supported) return;
    const jobs: Array<{ match: (name: string, tris: number) => boolean; ratio: number }> = [
      // Peat stack is left intact: meshopt simplification broke its stacked turves into shards.
      
      { match: (n, t) => n.includes("Lantern_01<") && t > 20000, ratio: 0.28 },
      { match: (n, t) => n.includes("wooden_bowl_01") && t > 8000, ratio: 0.36 },
      { match: (n, t) => n.includes("jug_01") && t > 4000, ratio: 0.45 },
      { match: (n, t) => n.includes("material<convert") && t > 10000, ratio: 0.38 },
      { match: (n, t) => n.includes("geometry_0<world") && t > 8000 && t < 20000, ratio: 0.42 },
    ];
    const chainName = (m: THREE.Object3D) => {
      const names: string[] = [];
      let p: THREE.Object3D | null = m;
      while (p) { if (p.name) names.push(p.name); p = p.parent; }
      return names.join("<");
    };
    const done = new Set<THREE.BufferGeometry>();
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh || (m as any).isSkinnedMesh || !m.geometry) return;
      const g = m.geometry;
      if (done.has(g) || !g.index || !g.attributes.position) return;
      const tris = g.index.count / 3;
      const nm = chainName(m);
      const job = jobs.find((j) => j.match(nm, tris));
      if (!job) return;
      const srcIdx = g.index.array;
      const indices = srcIdx instanceof Uint32Array ? srcIdx : new Uint32Array(srcIdx);
      const posAttr = g.attributes.position;
      const positions = posAttr.array instanceof Float32Array ? posAttr.array : new Float32Array(posAttr.array as ArrayLike<number>);
      const target = Math.max(3, Math.floor(indices.length * job.ratio / 3) * 3);
      let simplified: Uint32Array = new Uint32Array(0);
      try {
        [simplified] = MeshoptSimplifier.simplify(indices, positions, posAttr.itemSize, target, 0.02);
      } catch (err) {
        console.warn("simplify failed", nm, tris, posAttr.itemSize, posAttr.array.constructor.name, indices.length, err);
        return;
      }
      if (simplified.length >= 3 && simplified.length < indices.length) {
        g.setIndex(new THREE.BufferAttribute(simplified, 1));
        done.add(g);
      }
    });
  }

  public setWallMode(mode: WallMode): void { this.croft.wallMode = mode; }
  public getStructureState(): unknown {
    const c = this.croft as CutawayCroft | OntarioLogCabin;
    const st = c.getCutawayState();
    return {
      ...st,
      camera: this.camera.position.toArray(),
      setting: this.setting,
      fade: c.roofCutaway.state(),
      interiorBlockers: this.getInteriorBlockers(),
    };
  }

  private getInteriorBlockers(): string[] {
    this.scene.updateMatrixWorld(true);
    const origin = this.camera.position.clone();
    const target = this.croft.group.localToWorld(new THREE.Vector3(0, 0.12, 0));
    const direction = target.clone().sub(origin);
    const distance = direction.length();
    const ray = new THREE.Raycaster(origin, direction.normalize(), 0, distance);
    const blockers: string[] = [];
    const visit = (o: THREE.Object3D) => {
      if (!o.visible) return;
      const mesh = o as THREE.Mesh;
      const kind = o.userData.viewOccluder as string | undefined;
      if (mesh.isMesh && kind) {
        const hits: THREE.Intersection[] = [];
        mesh.raycast(ray, hits);
        if (hits.some((h) => h.distance < distance)) blockers.push(kind + ":" + (o.name || o.parent?.name || o.type));
      }
      for (const child of o.children) visit(child);
    };
    visit(this.scene);
    return blockers;
  }

  public applyTimeOfDay(t: number): void {
    this.timeOfDay = THREE.MathUtils.clamp(t, 0, 1);
    type Key = {
      t: number; top: string; mid: string; hor: string; cloud: string; sunCol: string; sunInt: number;
      hemiSky: string; hemiGnd: string; hemiInt: number; fogCol: string; sunAz: number; sunEl: number; exp: number; envInt: number;
    };
    const keys: Key[] = [
      { t: 0.0, top: "#2d3c56", mid: "#857a8e", hor: "#f0b698", cloud: "#625b70", sunCol: "#ffca96", sunInt: 2.1, hemiSky: "#e6c8bc", hemiGnd: "#3c4440", hemiInt: 0.95, fogCol: "#968582", sunAz: -0.75, sunEl: 0.24, exp: 1.08, envInt: 0.62 },
      { t: 0.28, top: "#426f9e", mid: "#9cb6cb", hor: "#e6ecec", cloud: "#c5d2dc", sunCol: "#fff6e2", sunInt: 3.1, hemiSky: "#dff0ff", hemiGnd: "#4e5c42", hemiInt: 1.35, fogCol: "#a8bcc8", sunAz: -0.15, sunEl: 0.72, exp: 1.12, envInt: 0.85 },
      { t: 0.56, top: "#384658", mid: "#9c8778", hor: "#f8cfa0", cloud: "#505a68", sunCol: "#ffe0a8", sunInt: 3.45, hemiSky: "#dce8f8", hemiGnd: "#4d543c", hemiInt: 1.25, fogCol: "#bfa58a", sunAz: 0.45, sunEl: 0.26, exp: 1.22, envInt: 0.74 },
      { t: 0.78, top: "#1e2a42", mid: "#6c4e64", hor: "#e68e5e", cloud: "#3b354a", sunCol: "#ff9d5c", sunInt: 1.75, hemiSky: "#c89690", hemiGnd: "#2a3038", hemiInt: 0.76, fogCol: "#634c59", sunAz: 0.82, sunEl: 0.14, exp: 1.06, envInt: 0.48 },
      { t: 1.0, top: "#0d1526", mid: "#1d2b44", hor: "#344662", cloud: "#1a2438", sunCol: "#a8c4f0", sunInt: 0.7, hemiSky: "#5a7498", hemiGnd: "#161c24", hemiInt: 0.48, fogCol: "#1e2a3d", sunAz: 1.15, sunEl: 0.38, exp: 0.94, envInt: 0.3 },
    ];
    let a = keys[0]; let b = keys[keys.length - 1];
    for (let i = 0; i < keys.length - 1; i++) {
      if (this.timeOfDay >= keys[i].t && this.timeOfDay <= keys[i + 1].t) { a = keys[i]; b = keys[i + 1]; break; }
    }
    const f = a.t === b.t ? 0 : (this.timeOfDay - a.t) / (b.t - a.t);
    const lerpCol = (c1: string, c2: string) => new THREE.Color(c1).lerp(new THREE.Color(c2), f);
    this.skyMat.uniforms.uTopColor.value.copy(lerpCol(a.top, b.top));
    this.skyMat.uniforms.uMidColor.value.copy(lerpCol(a.mid, b.mid));
    this.skyMat.uniforms.uHorizonColor.value.copy(lerpCol(a.hor, b.hor));
    this.skyMat.uniforms.uCloudTint.value.copy(lerpCol(a.cloud, b.cloud));
    this.skyMat.uniforms.uSunColor.value.copy(lerpCol(a.sunCol, b.sunCol));
    const az = THREE.MathUtils.lerp(a.sunAz, b.sunAz, f);
    const el = THREE.MathUtils.lerp(a.sunEl, b.sunEl, f);
    const sunDir = new THREE.Vector3(Math.cos(el) * Math.sin(az), Math.sin(el), -Math.cos(el) * Math.cos(az)).normalize();
    this.skyMat.uniforms.uSunDir.value.copy(sunDir);
    this.sunLight.position.copy(sunDir).multiplyScalar(24);
    this.sunLight.color.copy(lerpCol(a.sunCol, b.sunCol));
    this.sunLight.intensity = THREE.MathUtils.lerp(a.sunInt, b.sunInt, f);
    this.hemiLight.color.copy(lerpCol(a.hemiSky, b.hemiSky));
    this.hemiLight.groundColor.copy(lerpCol(a.hemiGnd, b.hemiGnd));
    this.hemiLight.intensity = THREE.MathUtils.lerp(a.hemiInt, b.hemiInt, f);
    this.fog.color.copy(lerpCol(a.fogCol, b.fogCol));
    this.renderer.toneMappingExposure = THREE.MathUtils.lerp(a.exp, b.exp, f);
    (this.scene as any).environmentIntensity = THREE.MathUtils.lerp(a.envInt, b.envInt, f);
  }

  public applyTimelineYear(year: number): void {
    if (year <= 1841) {
      this.applyTimeOfDay(THREE.MathUtils.lerp(0.22, 0.56, THREE.MathUtils.clamp((year - 1790) / (1841 - 1790), 0, 1)));
    } else {
      this.applyTimeOfDay(THREE.MathUtils.lerp(0.56, 0.88, THREE.MathUtils.clamp((year - 1841) / (1940 - 1841), 0, 1)));
    }
  }

  public applySeason(season: SeasonId): void {
    if (this.setting !== "scotland") return;
    const cfg: Record<SeasonId, { tod: number; gndTint: string; fogMix: string; fogAmt: number; density: number }> = {
      spring: { tod: 0.28, gndTint: "#eef8e6", fogMix: "#b8d0c8", fogAmt: 0.20, density: 0.0085 },
      summer: { tod: 0.42, gndTint: "#fff6d8", fogMix: "#d8cfa8", fogAmt: 0.16, density: 0.0075 },
      autumn: { tod: 0.60, gndTint: "#e8c49a", fogMix: "#c89668", fogAmt: 0.26, density: 0.0098 },
      winter: { tod: 0.80, gndTint: "#bcc8d8", fogMix: "#788aa4", fogAmt: 0.36, density: 0.0125 },
      census: { tod: 0.34, gndTint: "#f6faee", fogMix: "#c6d8e4", fogAmt: 0.14, density: 0.0072 },
    };
    const c = cfg[season];
    this.applyTimeOfDay(c.tod);
    const mat = this.groundMesh.material as THREE.MeshStandardMaterial;
    if (mat && mat.color) mat.color.set(c.gndTint);
    this.fog.color.lerp(new THREE.Color(c.fogMix), c.fogAmt);
    this.fog.density = c.density;
  }

  private buildInteractableHighlights(): void {
    for (const def of INTERACTABLES) {
      const gy = this.characterGroundY(def.x, def.z);
      const hitbox = new THREE.Mesh(
        new THREE.CylinderGeometry(def.radius * 0.72, def.radius * 0.72, 1.35, 12),
        new THREE.MeshBasicMaterial({ visible: false })
      );
      hitbox.position.set(def.x, gy + 0.68, def.z);
      hitbox.userData.interactableId = def.id;
      this.scene.add(hitbox);

      const ring = new THREE.Mesh(
        new THREE.RingGeometry(def.radius * 0.52, def.radius * 0.66, 28),
        new THREE.MeshBasicMaterial({
          color: "#f6d48b",
          transparent: true,
          opacity: 0.32,
          side: THREE.DoubleSide,
          depthWrite: false,
        })
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(def.x, gy + 0.045, def.z);
      this.scene.add(ring);

      (ring.material as THREE.MeshBasicMaterial).opacity = 0.16;
      this.interactableNodes.push({ def, hitbox, ring, beacon: ring });
    }
  }


  /** Phone-cheap highlight: inverted-hull shells on the real prop meshes, plus a fresnel rim on the same materials. */
  private bindPropHighlights(): void {
    this.scene.updateMatrixWorld(true);
    const meshes: THREE.Mesh[] = [];
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh || (m as any).isSkinnedMesh) return;
      if (m.userData.outlineShell || m.userData.interactableId) return;
      meshes.push(m);
    });
    const info = (m: THREE.Mesh) => {
      const b = new THREE.Box3().setFromObject(m);
      return { c: b.getCenter(new THREE.Vector3()), s: b.getSize(new THREE.Vector3()) };
    };
    const chainName = (m: THREE.Object3D) => {
      const names: string[] = [];
      let p: THREE.Object3D | null = m;
      while (p) { if (p.name) names.push(p.name); p = p.parent; }
      return names.join("<");
    };
    const buckets: Record<string, THREE.Mesh[]> = {
      spinning_wheel: [], peat_hearth: [], mending_bench: [], peat_stack: [], kailyard: [], sheep_brae: [], water_burn: [],
    };
    for (const m of meshes) {
      const { c, s: sz } = info(m);
      const nm = chainName(m);
      if (nm.includes("tripo_node") && Math.hypot(c.x + 1.12, c.z - 0.55) < 0.7 && sz.y > 0.6) buckets.spinning_wheel.push(m);
      if (nm.includes("KilmartinCutawayCroft") && Math.hypot(c.x - 0.25, c.z - 0.15) < 0.85 && c.y > 0.18 && c.y < 1.15 && sz.y > 0.12 && sz.x < 1.6) buckets.peat_hearth.push(m);
      if (nm.includes("KilmartinCutawayCroft") && Math.hypot(c.x + 1.68, c.z - 0.66) < 0.45 && sz.y > 0.25 && sz.y < 0.7) buckets.mending_bench.push(m);
      if (nm.includes("geometry_0") && Math.hypot(c.x - 6.4, c.z + 2.0) < 1.2) buckets.peat_stack.push(m);
      if (Math.hypot(c.x + 5.6, c.z - 4.6) < 0.4 && sz.x > 2.5 && sz.y < 0.3) buckets.kailyard.push(m);
      if ((m as any).isInstancedMesh && (m as any).count === 18) buckets.kailyard.push(m);
      if (nm.includes("DioramaAnimals") && nm.includes("tripo_node_d47c071c") && c.z > 3.6 && c.x > 1.5 && sz.y > 0.7) buckets.sheep_brae.push(m);
      if (nm.includes("floor_bucket")) buckets.water_burn.push(m);
    }

    for (const [id, list] of Object.entries(buckets)) {
      for (const src of list) {
        // Fresnel rim on the prop's own material (no extra draw call)
        const mats = Array.isArray(src.material) ? src.material : [src.material];
        for (const base of mats) {
          if (!base || !(base as THREE.MeshStandardMaterial).isMeshStandardMaterial) continue;
          const rim = (base as THREE.MeshStandardMaterial).clone();
          const uRim = { value: 0.12 };
          rim.onBeforeCompile = (shader) => {
            shader.uniforms.uRim = uRim;
            shader.fragmentShader = "uniform float uRim;\n" + shader.fragmentShader.replace(
              "#include <dithering_fragment>",
              "float rimF = pow(1.0 - clamp(dot(normalize(normal), normalize(vViewPosition)), 0.0, 1.0), 2.2);\ngl_FragColor.rgb += vec3(1.0, 0.82, 0.42) * rimF * uRim;\n#include <dithering_fragment>"
            );
          };
          rim.customProgramCacheKey = () => "fresnel-rim-" + (base as THREE.Material).uuid;
          if (Array.isArray(src.material)) {
            src.material = (src.material as THREE.Material[]).map((mm) => (mm === base ? rim : mm));
          } else {
            src.material = rim;
          }
          this.rimUniforms.push({ id, uRim });
        }
      }
    }
  }

  public setQueuedInteractables(_ids: string[]): void {}

  public setActiveInteractable(id: string | null): void {
    this.activeInteractableId = id;
  }

  public getInteractableScreenPos(id: string): { x: number; y: number; visible: boolean } {
    const node = this.interactableNodes.find((n) => n.def.id === id);
    if (!node) return { x: 206, y: 420, visible: false };
    const v = node.beacon.position.clone().project(this.camera);
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    return {
      x: (v.x * 0.5 + 0.5) * w,
      y: (-v.y * 0.5 + 0.5) * h,
      visible: v.z >= -1 && v.z <= 1,
    };
  }

  public focusOnSelected(): void {
    const sel = this.getSelectedCharacter();
    if (!sel) return;
    this.dioramaCam.focusTo({
      target: [sel.root.position.x, Math.max(0.85, sel.root.position.y + 0.85), sel.root.position.z],
      distance: 13.5,
      pitch: 0.44,
    });
  }

  public queueChore(charId: string, chore: ChoreDef): boolean {
    const ch = this.characters.find((c) => c.id === charId);
    if (!ch) return false;
    if (!ch.activeChore) {
      const ok = this.assignChore(charId, chore);
      this.callbacks.onQueueChanged?.(ch);
      return ok;
    }
    if (ch.choreQueue.length >= 2) {
      // Max 3 total (1 active + 2 queued): replace last queued slot
      ch.choreQueue[ch.choreQueue.length - 1] = chore;
    } else {
      ch.choreQueue.push(chore);
    }
    this.callbacks.onQueueChanged?.(ch);
    return true;
  }

  public cancelQueuedChore(charId: string, slotIndex: number): boolean {
    const ch = this.characters.find((c) => c.id === charId);
    if (!ch) return false;
    if (slotIndex === 0) {
      ch.activeChore = null;
      ch.waypoints = [];
      if (ch.choreQueue.length > 0) {
        const next = ch.choreQueue.shift()!;
        this.assignChore(charId, next);
      } else {
        ch.activityText = "Idle — ready for a chore";
        this.callbacks.onCharacterActivity(ch);
      }
      this.callbacks.onQueueChanged?.(ch);
      return true;
    }
    const qIdx = slotIndex - 1;
    if (qIdx >= 0 && qIdx < ch.choreQueue.length) {
      ch.choreQueue.splice(qIdx, 1);
      this.callbacks.onQueueChanged?.(ch);
      return true;
    }
    return false;
  }

  public getCharQueue(charId: string): ChoreDef[] {
    const ch = this.characters.find((c) => c.id === charId);
    if (!ch) return [];
    return ch.activeChore ? [ch.activeChore, ...ch.choreQueue] : [...ch.choreQueue];
  }

  public assignChore(charId: string, chore: ChoreDef): boolean {
    const ch = this.characters.find((c) => c.id === charId);
    if (!ch) return false;
    ch.activeChore = chore;
    ch.isManualWalk = false;
    ch.taskTimer = chore.duration;
    ch.taskProgress = 0;
    ch.waypoints = this.buildPathWaypoints(ch.root.position.x, ch.root.position.z, chore.x, chore.z);
    ch.activityText = "Heading to: " + chore.label;
    this.callbacks.onCharacterActivity(ch);
    return true;
  }

  public fastForwardChore(charId: string): boolean {
    const ch = this.characters.find((c) => c.id === charId);
    if (!ch || !ch.activeChore) return false;
    const chore = ch.activeChore;
    ch.waypoints = [];
    ch.root.position.set(chore.x, this.characterGroundY(chore.x, chore.z), chore.z);
    ch.taskTimer = 0.01;
    ch.taskProgress = 0.99;
    return true;
  }

  public getCharacterScreenPos(charId: string): {
    x: number; y: number; visible: boolean; progress: number; working: boolean; choreLabel: string; choreIcon: string;
  } {
    const ch = this.characters.find((c) => c.id === charId);
    if (!ch) return { x: 0, y: 0, visible: false, progress: 0, working: false, choreLabel: "", choreIcon: "" };
    const v = new THREE.Vector3(ch.root.position.x, ch.root.position.y + 1.92, ch.root.position.z);
    v.project(this.camera);
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    const visible = v.z >= -1 && v.z <= 1;
    return {
      x: (v.x * 0.5 + 0.5) * w,
      y: (-v.y * 0.5 + 0.5) * h,
      visible,
      progress: ch.taskProgress,
      working: Boolean(ch.activeChore),
      choreLabel: ch.activeChore ? ch.activeChore.shortName : "",
      choreIcon: ch.activeChore ? ch.activeChore.icon : "",
    };
  }

  public selectCharacter(id: string): HouseholdCharacter | null {
    const ch = this.characters.find((c) => c.id === id);
    if (!ch) return null;
    this.selectedCharId = ch.id;
    this.callbacks.onSelectCharacter(ch);
    return ch;
  }

  public getSelectedCharacter(): HouseholdCharacter {
    return this.characters.find((c) => c.id === this.selectedCharId) || this.characters[0];
  }

  public commandWalkTo(x: number, z: number): void {
    const cur = this.getSelectedCharacter();
    if (cur) cur.activeChore = null;
    const ch = this.getSelectedCharacter();
    const clampedX = THREE.MathUtils.clamp(x, -12, 12);
    const clampedZ = THREE.MathUtils.clamp(z, -9, 11);
    ch.waypoints = this.buildPathWaypoints(ch.root.position.x, ch.root.position.z, clampedX, clampedZ);
    ch.isManualWalk = true; ch.taskTimer = 5.5; ch.activityText = "Walking to selected spot";
    this.destRipple.position.set(clampedX, this.getGroundY(clampedX, clampedZ) + 0.08, clampedZ);
    this.destRipple.visible = true; this.destRippleAge = 0;
    this.callbacks.onGroundWalkCommand(ch, clampedX, clampedZ);
    this.callbacks.onCharacterActivity(ch);
  }

  public applyImportedHousehold(people: HouseholdPerson[]): void {
    if (people.length === 0) return;
    const first = people[0];
    const second = (first.spouses?.length ? people.find((p) => p.id === first.spouses![0]) : null) || people[1] || first;
    const pair = [first, second];
    for (let i = 0; i < Math.min(2, this.characters.length); i++) {
      const ch = this.characters[i]; const p = pair[i];
      ch.person = p;
      ch.roleLabel = p.occupation || (p.places[0] && p.places[0] !== "Unknown" ? p.places[0] : "Imported GEDCOM");
      ch.spokenLine = p.story || p.name + " — imported from local GEDCOM file.";
      ch.portraitUrl = p.portraitUrl;
    }
    this.callbacks.onSelectCharacter(this.getSelectedCharacter());
  }

  private isInsideCroft(x: number, z: number): boolean { return Math.abs(x) < 3.45 && Math.abs(z) < 2.25; }

  private buildPathWaypoints(sx: number, sz: number, tx: number, tz: number): Array<[number, number]> {
    const startIn = this.isInsideCroft(sx, sz); const endIn = this.isInsideCroft(tx, tz);
    if (startIn !== endIn) return startIn ? [[1.45, 1.8], [1.45, 3.0], [tx, tz]] : [[1.45, 3.0], [1.45, 1.8], [tx, tz]];
    return [[tx, tz]];
  }

  public handleHover(ev: TapEvent): void {
    if (this.interactableNodes.length === 0) return;
    this.raycaster.setFromCamera(new THREE.Vector2(ev.ndcX, ev.ndcY), this.camera);
    const hits = this.raycaster.intersectObjects(this.interactableNodes.map((n) => n.hitbox), false);
    this.hoveredInteractableId = hits.length > 0 ? hits[0].object.userData.interactableId : null;
  }

  public handleTap(ev: TapEvent): void {
    this.raycaster.setFromCamera(new THREE.Vector2(ev.ndcX, ev.ndcY), this.camera);
    const charHits = this.raycaster.intersectObjects(this.characters.map((c) => c.hitbox), false);
    if (charHits.length > 0 && charHits[0].object.userData.charId) {
      this.activeInteractableId = null;
      this.selectCharacter(charHits[0].object.userData.charId);
      return;
    }
    if (this.interactableNodes.length > 0) {
      const objHits = this.raycaster.intersectObjects(this.interactableNodes.map((n) => n.hitbox), false);
      if (objHits.length > 0) {
        const id = objHits[0].object.userData.interactableId as string;
        const node = this.interactableNodes.find((n) => n.def.id === id);
        if (node) {
          this.activeInteractableId = id;
          const sp = this.getInteractableScreenPos(id);
          this.callbacks.onTapInteractable?.(node.def, sp.x, sp.y);
          return;
        }
      }
    }
    this.activeInteractableId = null;
    const groundHits = this.raycaster.intersectObject(this.groundMesh, false);
    if (groundHits.length > 0) this.commandWalkTo(groundHits[0].point.x, groundHits[0].point.z);
  }

  private setCharAnim(ch: HouseholdCharacter, anim: "idle" | "walk"): void {
    if (ch.activeAnim === anim) return;
    ch.activeAnim = anim;
    if (!ch.idleAction || !ch.walkAction) return;
    const from = anim === "walk" ? ch.idleAction : ch.walkAction;
    const to = anim === "walk" ? ch.walkAction : ch.idleAction;
    to.reset().fadeIn(0.22).play(); from.fadeOut(0.22);
  }

  public step(dt: number): void {
    const safeDt = Math.min(Math.max(dt, 0.001), 0.1);
    this.elapsed += safeDt;
    this.skyMat.uniforms.uTime.value = this.elapsed;
    this.dioramaCam.update(safeDt, this.camera);
    this.croft.update(safeDt, this.elapsed, this.camera.position);
    this.animals.update(safeDt, this.elapsed, (x, z) => this.getGroundY(x, z));
    this.grassWindUniform.value = this.elapsed;
    if (this.ontarioHomestead) this.ontarioHomestead.update(safeDt, this.elapsed);
    if (this.scotlandTreeWind) this.scotlandTreeWind(this.elapsed);

    let wheelSpinning = false;
    for (const ch of this.characters) {
      if (ch.mixer) ch.mixer.update(safeDt);
      if (ch.waypoints.length > 0) {
        const [wx, wz] = ch.waypoints[0];
        const dx = wx - ch.root.position.x; const dz = wz - ch.root.position.z;
        const dist = Math.hypot(dx, dz);
        if (dist > 0.14) {
          const move = Math.min(dist, 1.72 * safeDt);
          ch.root.position.x += (dx / dist) * move;
          ch.root.position.z += (dz / dist) * move;
          ch.root.position.y = this.characterGroundY(ch.root.position.x, ch.root.position.z);
          let diff = Math.atan2(dx, dz) - ch.facingYaw;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          ch.facingYaw += diff * Math.min(1, safeDt * 8);
          ch.root.rotation.y = ch.facingYaw;
          this.setCharAnim(ch, "walk");
        } else {
          ch.waypoints.shift();
          if (ch.waypoints.length === 0) {
            this.setCharAnim(ch, "idle");
            ch.activityText = ch.activeChore
              ? ch.activeChore.label
              : ch.isManualWalk
              ? "Standing at destination"
              : ch.tasks[ch.taskIdx].label;
            this.callbacks.onCharacterActivity(ch);
          }
        }
      } else {
        this.setCharAnim(ch, "idle");
        const chore = ch.activeChore || null;
        const task = chore || ch.tasks[ch.taskIdx];
        if (!ch.isManualWalk && task.faceX !== undefined && task.faceZ !== undefined) {
          let diff = Math.atan2(task.faceX - ch.root.position.x, task.faceZ - ch.root.position.z) - ch.facingYaw;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          ch.facingYaw += diff * Math.min(1, safeDt * 5);
          ch.root.rotation.y = ch.facingYaw;
        }
        if (!ch.isManualWalk && task.spinsWheel) {
          wheelSpinning = true;
          ch.root.rotation.z = Math.sin(this.elapsed * 3.4) * 0.028;
        } else if (chore) {
          ch.root.rotation.z = Math.sin(this.elapsed * 4.2) * 0.035;
        } else {
          ch.root.rotation.z *= 0.85;
        }
        if (ch.peatBasket) ch.peatBasket.visible = !ch.isManualWalk && Boolean(task.carriesPeat);
        ch.taskTimer -= safeDt;
        ch.taskProgress = THREE.MathUtils.clamp(1 - ch.taskTimer / Math.max(1, task.duration), 0.05, 1);
        if (ch.taskTimer <= 0) {
          if (chore) {
            ch.activeChore = null;
            ch.activityText = "Finished: " + chore.shortName;
            this.callbacks.onChoreComplete?.(ch, chore);
            if (ch.choreQueue.length > 0) {
              const nextChore = ch.choreQueue.shift()!;
              this.assignChore(ch.id, nextChore);
            } else {
              this.callbacks.onCharacterActivity(ch);
              ch.taskTimer = 4.5;
            }
            this.callbacks.onQueueChanged?.(ch);
          } else {
            ch.isManualWalk = false;
            ch.taskIdx = (ch.taskIdx + 1) % ch.tasks.length;
            const next = ch.tasks[ch.taskIdx];
            ch.taskTimer = next.duration;
            ch.waypoints = this.buildPathWaypoints(ch.root.position.x, ch.root.position.z, next.x, next.z);
            ch.activityText = "Heading to: " + next.label;
            this.callbacks.onCharacterActivity(ch);
          }
        }
      }
      const nearHearth = Math.hypot(ch.root.position.x - 0.25, ch.root.position.z - 0.15) < 3.6;
      ch.warmth = THREE.MathUtils.clamp(ch.warmth + (nearHearth ? 0.018 : -0.008) * safeDt, 0.45, 0.98);
      ch.energy = THREE.MathUtils.clamp(ch.energy + (ch.activeAnim === "walk" ? -0.006 : 0.004) * safeDt, 0.52, 0.96);
    }
    this.croft.isWheelSpinning = wheelSpinning;

    const sel = this.getSelectedCharacter();
    this.selectionGroup.position.set(sel.root.position.x, sel.root.position.y + 0.07, sel.root.position.z);
    const pulse = 1 + Math.sin(this.elapsed * 3.4) * 0.06;
    this.selectionGroup.scale.set(pulse, 1, pulse);

    // Bobbing & rotating period Plumbob above selected person
    this.plumbobMesh.position.set(
      sel.root.position.x,
      sel.root.position.y + 2.18 + Math.sin(this.elapsed * 3.2) * 0.07,
      sel.root.position.z
    );
    this.plumbobMesh.rotation.y = this.elapsed * 1.45;

    // Walk-to path line & destination marker for selected person
    if (sel.waypoints.length > 0) {
      const pts: THREE.Vector3[] = [
        new THREE.Vector3(sel.root.position.x, sel.root.position.y + 0.09, sel.root.position.z),
      ];
      for (const [wx, wz] of sel.waypoints) {
        pts.push(new THREE.Vector3(wx, this.characterGroundY(wx, wz) + 0.09, wz));
      }
      this.walkPathLine.geometry.dispose();
      this.walkPathLine.geometry = new THREE.BufferGeometry().setFromPoints(pts);
      this.walkPathLine.computeLineDistances();
      this.walkPathLine.visible = true;
      const lastPt = pts[pts.length - 1];
      this.walkPathGoal.position.set(lastPt.x, lastPt.y + 0.01, lastPt.z);
      const gp = 0.92 + Math.sin(this.elapsed * 5.0) * 0.14;
      this.walkPathGoal.scale.set(gp, gp, 1);
      this.walkPathGoal.visible = true;
    } else {
      this.walkPathLine.visible = false;
      this.walkPathGoal.visible = false;
    }

    const queuedIds = new Set<string>();
    for (const ch of this.characters) {
      const list = ch.activeChore ? [ch.activeChore, ...ch.choreQueue] : [...ch.choreQueue];
      for (const chore of list) {
        const primary: Record<string, string> = {
          annabella_spin: "spinning_wheel",
          annabella_card: "spinning_wheel",
          annabella_mend: "mending_bench",
          annabella_cook: "peat_hearth",
          annabella_warm: "peat_hearth",
          dugald_peat: "peat_stack",
          dugald_kail: "kailyard",
          annabella_kail: "kailyard",
          dugald_sheep: "sheep_brae",
          dugald_shear: "sheep_brae",
          dugald_water: "water_burn",
        };
        const hit = primary[chore.id] || INTERACTABLES.find((d) => d.choreIds.includes(chore.id))?.id;
        if (hit) queuedIds.add(hit);
      }
    }
    const queuedPulse = 0.5 + 0.5 * Math.sin(this.elapsed * 5.2);
    for (const node of this.interactableNodes) {
      const hot = node.def.id === this.activeInteractableId || node.def.id === this.hoveredInteractableId;
      const queued = queuedIds.has(node.def.id);
      const rMat = node.ring.material as THREE.MeshBasicMaterial;
      rMat.opacity = hot ? 0.42 : queued ? 0.18 + queuedPulse * 0.28 : 0.10;
      rMat.color.set(hot ? "#fff0b8" : "#f0ca7a");
    }
    for (const shell of this.outlineShells) {
      const hot = shell.id === this.activeInteractableId || shell.id === this.hoveredInteractableId;
      const queued = queuedIds.has(shell.id);
      shell.mat.opacity = hot ? 1.0 : queued ? 0.48 + queuedPulse * 0.48 : 0.42;
      const u = shell.mat.userData.uOutlineWidth as { value: number } | undefined;
      if (u) u.value = shell.width * (hot ? 1.7 : queued ? 1.25 : 1.0);
    }
    for (const shell of this.outlineShells) {
      if (shell.id === "kailyard" || shell.id === "mending_bench") {
        const hot = shell.id === this.activeInteractableId || shell.id === this.hoveredInteractableId;
        const queued = queuedIds.has(shell.id);
        shell.mat.opacity = hot ? 1.0 : queued ? 0.62 + queuedPulse * 0.35 : 0.62;
        shell.mat.color.set(hot ? "#fff4c8" : "#ffd978");
      }
    }
    for (const edge of this.edgeHighlights) {
      const hot = edge.id === this.activeInteractableId || edge.id === this.hoveredInteractableId;
      const queued = queuedIds.has(edge.id);
      edge.mat.opacity = hot ? 1.0 : queued ? 0.55 + queuedPulse * 0.4 : 0.48;
      edge.mat.color.set(hot ? "#fff4c8" : "#ffd978");
    }
    for (const rim of this.rimUniforms) {
      const hot = rim.id === this.activeInteractableId || rim.id === this.hoveredInteractableId;
      const queued = queuedIds.has(rim.id);
      rim.uRim.value = hot ? 1.45 : queued ? 0.55 + queuedPulse * 0.85 : 0.28;
    }

    if (this.destRipple.visible) {
      this.destRippleAge += safeDt;
      const t = this.destRippleAge / 1.1;
      if (t >= 1) this.destRipple.visible = false;
      else { const s = 0.7 + t * 1.9; this.destRipple.scale.set(s, s, 1); (this.destRipple.material as THREE.MeshBasicMaterial).opacity = (1 - t) * 0.85; }
    }

    for (const m of this.mistSprites) m.sprite.position.x = m.baseX + Math.sin(this.elapsed * m.speed + m.phase) * 2.2;
    (this.waterMesh.material as THREE.MeshStandardMaterial).roughness = 0.13 + Math.sin(this.elapsed * 1.8) * 0.03;
    this.outdoorView?.update(safeDt, this.camera, this.croft.wallMode);
    this.renderer.render(this.scene, this.camera);
  }

  public getPerfStats(): ScenePerfStats {
    return {
      calls: this.renderer.info.render.calls, triangles: this.renderer.info.render.triangles,
      geometries: this.renderer.info.memory.geometries, textures: this.renderer.info.memory.textures,
      dpr: this.renderer.getPixelRatio(), width: this.renderer.domElement.width, height: this.renderer.domElement.height,
    };
  }

  private startLoop(): void {
    this.lastTs = performance.now();
    const tick = (now: number) => { this.rafId = requestAnimationFrame(tick); const dt = (now - this.lastTs) / 1000; this.lastTs = now; this.step(dt); };
    this.rafId = requestAnimationFrame(tick);
  }

  private handleResize = (): void => {
    const w = this.container.clientWidth || window.innerWidth; const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / Math.max(1, h); this.camera.updateProjectionMatrix(); this.renderer.setSize(w, h);
  };

  public dispose(): void {
    if (this.rafId !== null) cancelAnimationFrame(this.rafId);
    window.removeEventListener("resize", this.handleResize);
    this.dioramaCam.detach(); this.renderer.dispose(); this.renderer.domElement.remove();
  }
}
