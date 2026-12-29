import * as THREE from "three";
import { RGBELoader } from "three/examples/jsm/loaders/RGBELoader.js";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { ShaderPass } from "three/examples/jsm/postprocessing/ShaderPass.js";
import { FXAAShader } from "three/examples/jsm/shaders/FXAAShader.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { SCOTLAND_NPCS, type ScotlandNpcDef } from "../data/globeData";
import type { WorldDef, WorldNode } from "../data/worlds";
import { getAppConfig } from "../config";
import { KilmartinTerrain } from "./scotland/KilmartinTerrain";
import { HighlandCroft, type ColliderBox } from "./scotland/HighlandCroft";
import { HighlandVegetationAndRocks } from "./scotland/HighlandVegetationAndRocks";
import { HighlandCharacters } from "./scotland/HighlandCharacters";
import { FalPhotorealLayer } from "./scotland/falPhotorealHook";
import {
  QUALITY_TIERS,
  detectInitialQualityTier,
  type QualityTierName,
  type QualityTierSpec,
} from "./scotland/qualityTiers";

interface HotspotRuntime {
  node: WorldNode;
  pos: THREE.Vector3;
  beacon: THREE.Mesh;
  el: HTMLButtonElement;
  interiorOnly: boolean;
}

function makeMistTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext("2d")!;
  const g = ctx.createRadialGradient(64, 64, 8, 64, 64, 62);
  g.addColorStop(0, "rgba(218, 224, 228, 0.42)");
  g.addColorStop(0.5, "rgba(194, 204, 210, 0.20)");
  g.addColorStop(1, "rgba(175, 188, 196, 0.0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

export class PhotorealScotlandWorld {
  private container: HTMLElement;
  private overlayLayer: HTMLDivElement;
  private fadeOverlay: HTMLDivElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private composer: EffectComposer | null = null;
  private fxaaPass: ShaderPass | null = null;
  private sunLight!: THREE.DirectionalLight;
  private skyMat: THREE.ShaderMaterial | null = null;

  private clock = new THREE.Clock();
  private rafId = 0;
  private active = false;
  public ready = false;

  // Quality & perf tracking
  private qualityName: QualityTierName = detectInitialQualityTier();
  private qualitySpec: QualityTierSpec = QUALITY_TIERS[this.qualityName];
  public frameTimes: number[] = [];
  public lastAvgFrameMs = 16.7;

  // World subsystems
  private terrain = new KilmartinTerrain();
  private croft: HighlandCroft | null = null;
  private veg: HighlandVegetationAndRocks | null = null;
  public chars = new HighlandCharacters();
  private falLayer = new FalPhotorealLayer();
  private hotspots: HotspotRuntime[] = [];
  private mistSprites: Array<{ sprite: THREE.Sprite; baseX: number; baseY: number; baseZ: number; speed: number; phase: number }> = [];

  // Camera & player state (default first-person with smooth head-bob; optional third-person with raycast collision)
  private cameraMode: "first" | "third" = "first";
  private playerPos = new THREE.Vector3(14.2, 18.8, 0.2);
  private camYaw = 0.60; // Looking NW across dyke, heather & full croft toward misty sea loch
  private targetCamYaw = 0.60;
  private camPitch = 0.03;
  private targetCamPitch = 0.03;
  private headBobPhase = 0;
  private headBobAmp = 0;
  private joyX = 0;
  private joyY = 0;
  private keys = new Set<string>();
  private walkTarget: THREE.Vector3 | null = null;
  private walkMarker: THREE.Mesh;
  private doorCooldownUntil = 0;
  private transitioningDoor = false;

  // Pointer drag / tap state
  private dragActive = false;
  private dragMoved = false;
  private downX = 0;
  private downY = 0;
  private lastPtrX = 0;
  private lastPtrY = 0;
  private raycaster = new THREE.Raycaster();
  private camRaycaster = new THREE.Raycaster();
  private pointer = new THREE.Vector2();

  // Audio (ambient + NPC voice + procedural WebAudio footsteps)
  private ambientAudio: HTMLAudioElement | null = null;
  private voiceAudio: HTMLAudioElement | null = null;
  private audioCtx: AudioContext | null = null;
  private muted = false;
  private stepDistAccum = 0;

  // Callbacks
  public onSelectNpc: ((npc: ScotlandNpcDef) => void) | null = null;
  public onSelectNode: ((node: WorldNode) => void) | null = null;
  public onLoaded: (() => void) | null = null;
  public onQualityChanged: ((tier: QualityTierSpec) => void) | null = null;

  constructor(container: HTMLElement, worldDef: WorldDef) {
    this.container = container;

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.qualitySpec.usePostProcessing,
      powerPreference: "high-performance",
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.qualitySpec.maxDpr));
    this.renderer.setSize(container.clientWidth || 390, container.clientHeight || 844);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.AgXToneMapping;
    this.renderer.toneMappingExposure = 1.04;
    this.renderer.shadowMap.enabled = this.qualitySpec.shadowsEnabled;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.domElement.style.display = "block";
    this.renderer.domElement.style.width = "100%";
    this.renderer.domElement.style.height = "100%";
    container.appendChild(this.renderer.domElement);

    this.overlayLayer = document.createElement("div");
    this.overlayLayer.className = "photoreal-overlay-layer";
    container.appendChild(this.overlayLayer);

    this.fadeOverlay = document.createElement("div");
    this.fadeOverlay.style.cssText =
      "position:absolute;inset:0;background:#0d1014;opacity:0;pointer-events:none;transition:opacity 220ms ease;z-index:18;";
    container.appendChild(this.fadeOverlay);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color("#8a959e");
    this.scene.fog = new THREE.FogExp2("#8a959e", 0.0024);

    this.camera = new THREE.PerspectiveCamera(
      56,
      (container.clientWidth || 390) / Math.max(1, container.clientHeight || 844),
      0.15,
      3600
    );

    const mkGeo = new THREE.RingGeometry(0.28, 0.42, 24);
    mkGeo.rotateX(-Math.PI / 2);
    this.walkMarker = new THREE.Mesh(
      mkGeo,
      new THREE.MeshBasicMaterial({ color: "#e5c158", transparent: true, opacity: 0.85, side: THREE.DoubleSide })
    );
    this.walkMarker.visible = false;
    this.scene.add(this.walkMarker);

    this.setupLightingAndSky();
    this.setupPostProcessing();
    this.bindInputs();
    window.addEventListener("resize", this.handleResize);

    (window as unknown as Record<string, unknown>).__scotlandWorld = this;

    void this.initWorld(worldDef);
  }

  private setupLightingAndSky() {
    // Moody overcast Scottish Highland ambient + low warm sun break matching scene_scotland.jpg
    const hemi = new THREE.HemisphereLight("#9fb0bc", "#31291f", 0.92);
    this.scene.add(hemi);

    this.sunLight = new THREE.DirectionalLight("#ffd9a0", 2.35);
    this.sunLight.position.set(-68, 25, -69);
    this.sunLight.castShadow = this.qualitySpec.shadowsEnabled;
    this.sunLight.shadow.mapSize.set(this.qualitySpec.shadowMapSize, this.qualitySpec.shadowMapSize);
    this.sunLight.shadow.camera.near = 5;
    this.sunLight.shadow.camera.far = 220;
    const d = 44;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0005;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    // Layered Highland overcast storm-cloud sky dome with directional cloud self-shadowing & warm silver-gold sun break
    this.skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        uTime: { value: 0 },
        uSunDir: { value: new THREE.Vector3(-0.68, 0.22, -0.69).normalize() },
        uHorizonColor: { value: new THREE.Color("#8a959e") },
        uZenithColor: { value: new THREE.Color("#2c3742") },
        uCloudLight: { value: new THREE.Color("#c8cfd4") },
        uCloudDark: { value: new THREE.Color("#2b333c") },
        uSunGlow: { value: new THREE.Color("#ffe0a6") },
      },
      vertexShader: [
        "varying vec3 vWorldDir;",
        "void main() {",
        "  vWorldDir = normalize(position);",
        "  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);",
        "}",
      ].join("\n"),
      fragmentShader: [
        "uniform float uTime;",
        "uniform vec3 uSunDir;",
        "uniform vec3 uHorizonColor;",
        "uniform vec3 uZenithColor;",
        "uniform vec3 uCloudLight;",
        "uniform vec3 uCloudDark;",
        "uniform vec3 uSunGlow;",
        "varying vec3 vWorldDir;",
        "float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }",
        "float noise(vec2 p){",
        "  vec2 i = floor(p); vec2 f = fract(p);",
        "  f = f*f*(3.0-2.0*f);",
        "  return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y);",
        "}",
        "float fbm(vec2 p){",
        "  float v = 0.0; float a = 0.52;",
        "  mat2 m = mat2(1.6, 1.2, -1.2, 1.6);",
        "  for(int i=0;i<5;i++){ v += a * noise(p); p = m * p; a *= 0.48; }",
        "  return v;",
        "}",
        "void main() {",
        "  vec3 dir = normalize(vWorldDir);",
        "  float elev = clamp(dir.y, 0.0, 1.0);",
        "  // Rayleigh-like moody Highland sky gradient",
        "  vec3 skyBase = mix(uHorizonColor, uZenithColor, pow(elev, 0.62));",
        "  // Projected high & low cloud decks with directional self-shadowing toward the sun",
        "  vec2 skyUv = dir.xz / (elev + 0.14) * 0.85 + vec2(uTime * 0.006, uTime * 0.003);",
        "  float cBase = fbm(skyUv);",
        "  float cDetail = fbm(skyUv * 2.35 - vec2(uTime * 0.009, 0.0));",
        "  float cloudDensity = smoothstep(0.32, 0.86, cBase * 0.72 + cDetail * 0.28);",
        "  // Sample slightly toward sun direction for silver-gold cloud rim & dark brooding bellies",
        "  vec2 sunStep = normalize(uSunDir.xz) * 0.16;",
        "  float cShadow = fbm(skyUv + sunStep);",
        "  float edgeLight = clamp((cBase - cShadow) * 2.4 + 0.5, 0.0, 1.0);",
        "  vec3 cloudCol = mix(uCloudDark, uCloudLight, edgeLight);",
        "  vec3 col = mix(skyBase, cloudCol, cloudDensity * (0.94 - 0.18 * elev));",
        "  // Dramatic low silver-gold sun breaking through storm clouds over Loch Craignish",
        "  float sunAmt = max(dot(dir, uSunDir), 0.0);",
        "  float breakMask = 1.0 - smoothstep(0.45, 0.88, cloudDensity);",
        "  float silverLining = pow(sunAmt, 4.0) * (0.35 + 0.85 * edgeLight);",
        "  float sunHalo = pow(sunAmt, 14.0) * (0.45 + 0.65 * breakMask);",
        "  float sunCore = pow(sunAmt, 96.0) * (0.55 + 0.85 * breakMask);",
        "  col += uSunGlow * (silverLining * 0.36 + sunHalo * 0.55 + sunCore * 0.95);",
        "  // Smooth valley mist band blending sky into distant misty Highland ridges",
        "  float mistBand = 1.0 - smoothstep(0.0, 0.22, elev);",
        "  vec3 mistCol = mix(uHorizonColor, vec3(0.92, 0.84, 0.70), pow(sunAmt, 4.0) * 0.32);",
        "  col = mix(col, mistCol, mistBand * 0.94);",
        "  gl_FragColor = vec4(col, 1.0);",
        "  #include <tonemapping_fragment>",
        "  #include <colorspace_fragment>",
        "}",
      ].join("\n"),
    });
    const skyMesh = new THREE.Mesh(new THREE.SphereGeometry(2800, 32, 20), this.skyMat);
    skyMesh.name = "HighlandOvercastSky";
    this.scene.add(skyMesh);

    // Load Poly Haven HDRI strictly for subtle PBR IBL reflections (never as sunny background!)
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    pmrem.compileEquirectangularShader();
    new RGBELoader().load(
      "media/hdri/kloofendal_48d_partly_cloudy_puresky_2k.hdr",
      (hdr) => {
        hdr.mapping = THREE.EquirectangularReflectionMapping;
        const envRT = pmrem.fromEquirectangular(hdr);
        this.scene.environment = envRT.texture;
        (this.scene as unknown as { environmentIntensity?: number }).environmentIntensity = 0.46;
        pmrem.dispose();
      },
      undefined,
      () => {
        pmrem.dispose();
      }
    );
  }

  private setupPostProcessing() {
    if (!this.qualitySpec.usePostProcessing) {
      this.composer = null;
      this.fxaaPass = null;
      return;
    }
    const w = this.container.clientWidth || 390;
    const h = this.container.clientHeight || 844;
    const pr = this.renderer.getPixelRatio();

    const composer = new EffectComposer(this.renderer);
    composer.addPass(new RenderPass(this.scene, this.camera));

    if (this.qualitySpec.useBloom) {
      const bloom = new UnrealBloomPass(new THREE.Vector2(w, h), 0.18, 0.5, 0.9);
      composer.addPass(bloom);
    }

    // Single-pass moody Highland filmic color grade + subtle vignette (tuned to scene_scotland.jpg)
    const highlandGrade = new ShaderPass({
      uniforms: {
        tDiffuse: { value: null },
      },
      vertexShader: [
        "varying vec2 vUv;",
        "void main() {",
        "  vUv = uv;",
        "  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);",
        "}",
      ].join("\n"),
      fragmentShader: [
        "uniform sampler2D tDiffuse;",
        "varying vec2 vUv;",
        "void main() {",
        "  vec4 tex = texture2D(tDiffuse, vUv);",
        "  vec3 col = tex.rgb;",
        "  // Cool slate-blue shadows, warm amber-ochre highlights (split-tone matching main menu)",
        "  float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));",
        "  vec3 shadowTint = vec3(0.93, 0.97, 1.05);",
        "  vec3 highTint   = vec3(1.05, 1.01, 0.93);",
        "  col *= mix(shadowTint, highTint, smoothstep(0.12, 0.78, lum));",
        "  // Gentle filmic S-curve contrast & controlled saturation",
        "  col = mix(vec3(lum), col, 1.08);",
        "  col = col * 1.03 - 0.012;",
        "  // Subtle atmospheric edge vignette",
        "  vec2 d = vUv - 0.5;",
        "  float vig = 1.0 - dot(d, d) * 0.42;",
        "  col *= clamp(vig, 0.68, 1.0);",
        "  gl_FragColor = vec4(max(col, 0.0), tex.a);",
        "}",
      ].join("\n"),
    });
    composer.addPass(highlandGrade);

    const fxaa = new ShaderPass(FXAAShader);
    fxaa.material.uniforms["resolution"].value.set(1 / (w * pr), 1 / (h * pr));
    composer.addPass(fxaa);

    composer.addPass(new OutputPass());
    this.composer = composer;
    this.fxaaPass = fxaa;
  }

  private async initWorld(worldDef: WorldDef) {
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();

    // 1. Real Kilmartin / Loch Craignish Argyll DEM terrain + sea-loch water
    await this.terrain.load(this.qualitySpec.terrainSegments, maxAniso);
    this.scene.add(this.terrain.group);

    // 2. Photoreal fal Blackhouse Croft exterior + full walkable peat-hearth interior
    const pad = this.terrain.getCroftPad();
    this.croft = new HighlandCroft(pad.x, pad.targetY, pad.z, maxAniso, this.qualitySpec.smokeCount);
    this.scene.add(this.croft.group);

    // 3. Instanced grass & heather, fal standing stones, fal instanced dykes, fal rowing boat, scanned rocks/ferns
    this.veg = new HighlandVegetationAndRocks(
      this.terrain,
      this.qualitySpec.grassCount,
      this.qualitySpec.grassRadius,
      maxAniso,
      this.qualitySpec.heatherCount
    );
    this.scene.add(this.veg.group);

    // Load hero fal architectural & landscape assets before revealing the world
    await Promise.all([
      this.croft.loadFalExterior(),
      this.veg.loadAssets(),
    ]);

    // 4. Drifting low Highland mist over the sea loch & glen
    this.buildMist();

    // 5. Spawn player at composed SE hillside vista overlooking dyke, fal croft & misty sea loch
    this.playerPos.set(13.6, this.terrain.getHeightAt(14.2, 0.2), -1.2);
    this.camYaw = this.targetCamYaw = 0.60;
    this.camPitch = this.targetCamPitch = 0.03;
    this.veg.updateGrassAround(this.playerPos.x, this.playerPos.z, 0);

    // 6. Record hotspots placed at real 3D landmarks
    this.buildHotspots(worldDef);

    // 7. Lazy-load the 3 rigged photoreal fal NPCs so first paint is snappy on mobile
    this.scene.add(this.chars.group);
    void this.chars.loadAndSpawn(this.terrain, SCOTLAND_NPCS, this.overlayLayer, (def) => {
      this.activateNpc(def);
    });

    // 8. Optional fal.ai upgrade hook
    const cfg = getAppConfig();
    this.scene.add(this.falLayer.group);
    void this.falLayer.attachIfConfigured(cfg.falPhotoreal, (x, z) => this.terrain.getHeightAt(x, z));

    this.ready = true;
    this.onQualityChanged?.(this.qualitySpec);
    this.onLoaded?.();
  }

  private buildMist() {
    const tex = makeMistTexture();
    const count = this.qualitySpec.mistCount;
    for (let i = 0; i < count; i++) {
      const sp = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: tex,
          transparent: true,
          opacity: 0.28 + (i % 3) * 0.08,
          depthWrite: false,
        })
      );
      // Concentrate atmospheric mist banks over the western sea loch & glen slopes
      const bx = -165 + (i / count) * 145 + Math.sin(i * 4.1) * 22;
      const bz = -105 + Math.cos(i * 2.7) * 85;
      const by = Math.max(this.terrain.meta.seaLevel + 5.5, this.terrain.getHeightAt(bx, bz) + 5.0);
      sp.position.set(bx, by, bz);
      const w = 36 + (i % 4) * 18;
      sp.scale.set(w, w * 0.32, 1);
      this.scene.add(sp);
      this.mistSprites.push({
        sprite: sp,
        baseX: bx,
        baseY: by,
        baseZ: bz,
        speed: 0.65 + (i % 3) * 0.4,
        phase: i * 1.3,
      });
    }
  }

  private buildHotspots(worldDef: WorldDef) {
    const landmarkCoords: Array<[number, number, number, boolean]> = [
      [2.2, 1.35, -14.7, true],   // Inside the croft by the wooden table (1841 Census)
      [-11.5, 1.5, 0.5, false],   // By the dry-stone dyke overlooking the loch (Purcell Stones)
      [-26.5, 2.4, -32.0, false], // At the Kilmartin Standing Stones (OPR 521 Brick Wall)
      [-48.0, 1.6, -4.0, false],  // Down the hillside toward the sea loch (Dugald's Estate)
    ];

    const beaconGeo = new THREE.OctahedronGeometry(0.22, 0);
    const beaconMat = new THREE.MeshStandardMaterial({
      color: "#e8c45e",
      emissive: new THREE.Color("#c9972b"),
      emissiveIntensity: 1.1,
      roughness: 0.3,
      metalness: 0.6,
    });

    worldDef.nodes.forEach((node, idx) => {
      const [lx, hOff, lz, interiorOnly] = landmarkCoords[idx % landmarkCoords.length];
      const wy = this.terrain.getHeightAt(lx, lz) + hOff;
      const pos = new THREE.Vector3(lx, wy, lz);

      const beacon = new THREE.Mesh(beaconGeo, beaconMat);
      beacon.position.copy(pos);
      this.scene.add(beacon);

      const el = document.createElement("button");
      el.className = "photoreal-hotspot-pin";
      el.innerHTML = '<span class="pin-orb"></span><span class="pin-title">' + node.title + "</span>";
      el.addEventListener("click", (e) => {
        e.stopPropagation();
        this.onSelectNode?.(node);
      });
      this.overlayLayer.appendChild(el);
      this.hotspots.push({ node, pos, beacon, el, interiorOnly });
    });
  }

  private bindInputs() {
    const dom = this.renderer.domElement;
    dom.style.touchAction = "none";
    this.container.style.touchAction = "none";

    // All touch / mouse look & tap routing is done by TwinStickControls (src/world/TwinStickControls.ts),
    // which tracks each finger by pointerId so the left thumb can move while the right thumb looks.
    window.addEventListener("keydown", (e) => {
      if (!this.active) return;
      const k = e.key.toLowerCase();
      if (["w", "a", "s", "d", "arrowup", "arrowdown", "arrowleft", "arrowright"].includes(k)) {
        this.keys.add(k);
        this.walkTarget = null;
        this.walkMarker.visible = false;
      } else if (k === "shift") {
        this.keys.add("shift");
      } else if (k === "v") {
        this.toggleCameraMode();
      }
    });
    window.addEventListener("keyup", (e) => {
      this.keys.delete(e.key.toLowerCase());
    });
  }

  /**
   * Look input. yawRad > 0 turns the view right; pitchRad > 0 looks downward.
   * Applied straight to the camera angles (no target/lerp), so the view follows the finger 1:1 with no lag.
   */
  public applyLookDelta(yawRad: number, pitchRad: number, _source: "touch" | "mouse") {
    if (!this.active) return;
    this.camYaw -= yawRad;
    // Keep yaw bounded so float precision never degrades after many turns.
    if (this.camYaw > Math.PI) this.camYaw -= Math.PI * 2;
    else if (this.camYaw < -Math.PI) this.camYaw += Math.PI * 2;
    this.targetCamYaw = this.camYaw;
    const minPitch = this.cameraMode === "first" ? -0.55 : -0.22;
    const maxPitch = this.cameraMode === "first" ? 0.7 : 0.95;
    // In Scotland positive pitch looks down (first person) / raises the orbit camera (third person).
    this.camPitch = Math.max(minPitch, Math.min(maxPitch, this.camPitch + pitchRad));
    this.targetCamPitch = this.camPitch;
    this.ensureMediaUnlocked();
  }

  public getCameraMode(): "first" | "third" {
    return this.cameraMode;
  }

  /** Debug snapshot for automated control tests. */
  public getControlState() {
    return {
      x: this.playerPos.x,
      y: this.playerPos.y,
      z: this.playerPos.z,
      yaw: this.camYaw,
      targetYaw: this.targetCamYaw,
      pitch: this.camPitch,
      targetPitch: this.targetCamPitch,
      joyX: this.joyX,
      joyY: this.joyY,
      mode: this.cameraMode,
      playerFacing: this.chars.player?.facingYaw ?? null,
      interior: Boolean(this.croft?.isInteriorMode),
      walkTarget: this.walkTarget ? { x: this.walkTarget.x, z: this.walkTarget.z } : null,
      ready: this.ready,
    };
  }

  /** Nearest NPC or record hotspot within reach, for the on-screen interact button. */
  public getNearbyInteractable(): { kind: "npc" | "node"; label: string; dist: number } | null {
    if (!this.ready) return null;
    let best: { kind: "npc" | "node"; label: string; dist: number; run: () => void } | null = null;
    const inside = Boolean(this.croft?.isInteriorMode);
    if (!inside) {
      for (const npc of this.chars.npcs) {
        const d = Math.hypot(npc.root.position.x - this.playerPos.x, npc.root.position.z - this.playerPos.z);
        if (d < 5.0 && (!best || d < best.dist)) {
          best = { kind: "npc", label: "Talk to " + npc.def.name, dist: d, run: () => this.activateNpc(npc.def) };
        }
      }
    }
    for (const hs of this.hotspots) {
      if (hs.interiorOnly !== inside) continue;
      const d = Math.hypot(hs.pos.x - this.playerPos.x, hs.pos.z - this.playerPos.z);
      if (d < 4.2 && (!best || d < best.dist)) {
        best = { kind: "node", label: "Inspect: " + hs.node.title, dist: d, run: () => this.onSelectNode?.(hs.node) };
      }
    }
    this.nearbyAction = best ? best.run : null;
    return best ? { kind: best.kind, label: best.label, dist: best.dist } : null;
  }

  private nearbyAction: (() => void) | null = null;

  public interactNearby(): boolean {
    this.getNearbyInteractable();
    if (!this.nearbyAction) return false;
    this.nearbyAction();
    return true;
  }

  public handleTap(clientX: number, clientY: number) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointer, this.camera);

    const npcHits = this.raycaster.intersectObjects(this.chars.getRaycastTargets(), false);
    if (npcHits.length > 0) {
      const def = npcHits[0].object.userData.npcDef as ScotlandNpcDef | undefined;
      if (def) {
        this.activateNpc(def);
        return;
      }
    }

    const targets: THREE.Object3D[] = [this.terrain.group];
    if (this.croft) targets.push(this.croft.group);
    const groundHits = this.raycaster.intersectObjects(targets, true);
    if (groundHits.length > 0) {
      const pt = groundHits[0].point;
      if (!this.terrain.isDeepWater(pt.x, pt.z) && Math.hypot(pt.x, pt.z) < 950) {
        this.walkTarget = new THREE.Vector3(pt.x, pt.y, pt.z);
        this.walkMarker.position.set(pt.x, pt.y + 0.08, pt.z);
        this.walkMarker.visible = true;
      }
    }
  }

  private playFootstep(inside: boolean) {
    if (this.muted) return;
    try {
      if (!this.audioCtx) {
        const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!AC) return;
        this.audioCtx = new AC();
      }
      if (this.audioCtx.state === "suspended") void this.audioCtx.resume();
      const now = this.audioCtx.currentTime;
      const len = Math.floor(this.audioCtx.sampleRate * 0.07);
      const buf = this.audioCtx.createBuffer(1, len, this.audioCtx.sampleRate);
      const ch = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        const env = Math.exp(-i / (len * 0.28));
        ch[i] = (Math.random() * 2 - 1) * env * 0.35;
      }
      const src = this.audioCtx.createBufferSource();
      src.buffer = buf;
      const filter = this.audioCtx.createBiquadFilter();
      filter.type = "bandpass";
      filter.frequency.value = inside ? 420 : 680 + Math.random() * 220;
      filter.Q.value = inside ? 1.8 : 1.1;
      const gain = this.audioCtx.createGain();
      gain.gain.value = inside ? 0.14 : 0.11;
      src.connect(filter).connect(gain).connect(this.audioCtx.destination);
      src.start(now);
    } catch {
      // AudioContext blocked until gesture
    }
  }

  private getActiveColliders(): ColliderBox[] {
    const out: ColliderBox[] = [];
    if (this.croft) out.push(...this.croft.getActiveColliders());
    if (this.veg && !this.croft?.isInteriorMode) out.push(...this.veg.colliders);
    return out;
  }

  private resolveCollisions(nx: number, nz: number): [number, number] {
    const maxR = 960;
    const r = Math.hypot(nx, nz);
    if (r > maxR) {
      nx = (nx / r) * maxR;
      nz = (nz / r) * maxR;
    }

    if (this.terrain.isDeepWater(nx, nz)) {
      return [this.playerPos.x, this.playerPos.z];
    }

    const rad = 0.42;
    const boxes = this.getActiveColliders();
    for (const box of boxes) {
      const cx = Math.max(box.minX, Math.min(nx, box.maxX));
      const cz = Math.max(box.minZ, Math.min(nz, box.maxZ));
      const dx = nx - cx;
      const dz = nz - cz;
      const d2 = dx * dx + dz * dz;
      if (d2 < rad * rad) {
        const d = Math.sqrt(d2);
        if (d > 0.0001) {
          nx = cx + (dx / d) * rad;
          nz = cz + (dz / d) * rad;
        } else {
          nx = this.playerPos.x;
          nz = this.playerPos.z;
        }
      }
    }
    return [nx, nz];
  }

  private transitionCroftInterior(enter: boolean, instant = false) {
    if (!this.croft || this.transitioningDoor) return;
    this.walkTarget = null;
    this.walkMarker.visible = false;
    this.doorCooldownUntil = performance.now() + 1800;

    const apply = () => {
      if (!this.croft) return;
      this.croft.setInteriorMode(enter);
      if (enter) {
        const ix = 0.85;
        const iz = -11.55;
        this.playerPos.set(ix, this.croft.center.y, iz);
        this.camYaw = this.targetCamYaw = 0.22;
        this.camPitch = this.targetCamPitch = 0.08;
      } else {
        const ox = 0.8;
        const oz = -8.6;
        this.playerPos.set(ox, this.terrain.getHeightAt(ox, oz), oz);
        this.camYaw = this.targetCamYaw = Math.PI;
        this.camPitch = this.targetCamPitch = 0.04;
      }
      if (this.chars.player) {
        this.chars.player.root.position.copy(this.playerPos);
      }
    };

    if (instant) {
      apply();
      return;
    }

    this.transitioningDoor = true;
    this.fadeOverlay.style.opacity = "1";
    window.setTimeout(() => {
      apply();
      this.fadeOverlay.style.opacity = "0";
      window.setTimeout(() => {
        this.transitioningDoor = false;
      }, 240);
    }, 230);
  }

  // --- PUBLIC API ---

  public setCameraMode(mode: "first" | "third") {
    this.cameraMode = mode;
    this.chars.ensureThirdPersonAvatarVisible(mode === "third");
  }

  public toggleCameraMode(): "first" | "third" {
    const next = this.cameraMode === "first" ? "third" : "first";
    this.setCameraMode(next);
    return next;
  }

  public getQualityTier(): QualityTierSpec {
    return this.qualitySpec;
  }

  public cycleQualityTier(): QualityTierSpec {
    const order: QualityTierName[] = ["low", "medium", "high"];
    const next = order[(order.indexOf(this.qualityName) + 1) % order.length];
    this.setQualityTier(next);
    return this.qualitySpec;
  }

  public setQualityTier(name: QualityTierName) {
    if (name === this.qualityName) return;
    this.qualityName = name;
    this.qualitySpec = QUALITY_TIERS[name];
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.qualitySpec.maxDpr));
    this.renderer.shadowMap.enabled = this.qualitySpec.shadowsEnabled;
    if (this.sunLight) {
      this.sunLight.castShadow = this.qualitySpec.shadowsEnabled;
      this.sunLight.shadow.mapSize.set(this.qualitySpec.shadowMapSize, this.qualitySpec.shadowMapSize);
      this.sunLight.shadow.map?.dispose();
      this.sunLight.shadow.map = null;
    }
    this.setupPostProcessing();
    this.handleResize();
    this.onQualityChanged?.(this.qualitySpec);
  }

  public activateNpc(def: ScotlandNpcDef) {
    this.ensureMediaUnlocked();
    this.playVoice(def.voiceUrl);
    this.onSelectNpc?.(def);
  }

  public focusView(preset: "croft" | "dyke" | "glen" | "loch" | "inside" | "stones") {
    this.walkTarget = null;
    this.walkMarker.visible = false;
    if (!this.ready) return;

    if (preset === "inside") {
      this.transitionCroftInterior(true, true);
      return;
    }

    if (this.croft?.isInteriorMode) {
      this.croft.setInteriorMode(false);
    }

    const place = (x: number, z: number, yaw: number, pitch = 0.05) => {
      const y = this.terrain.getHeightAt(x, z);
      this.playerPos.set(x, y, z);
      if (this.chars.player) {
        this.chars.player.root.position.copy(this.playerPos);
        this.chars.player.facingYaw = yaw + Math.PI;
        this.chars.player.root.rotation.y = this.chars.player.facingYaw;
      }
      this.camYaw = this.targetCamYaw = yaw;
      this.camPitch = this.targetCamPitch = pitch;
    };

    if (preset === "croft") {
      place(14.2, 0.2, 0.60, 0.02);
    } else if (preset === "dyke") {
      place(-7.2, 2.2, 0.85, 0.08);
    } else if (preset === "loch") {
      place(-76.0, 2.5, 1.48, 0.06);
    } else if (preset === "stones" || preset === "glen") {
      place(-16.5, -22.0, 0.76, 0.04);
    }
  }

  /** Helper for scripted camera inspection / screenshots */
  public setCameraPoseForShot(playerX: number, playerZ: number, yaw: number, pitch: number, camDistOverride?: number) {
    if (!this.ready) return;
    if (this.croft) {
      const b = this.croft.interiorBounds;
      const inside = playerX >= b.minX && playerX <= b.maxX && playerZ >= b.minZ && playerZ <= b.maxZ;
      this.croft.setInteriorMode(inside);
    }
    const y = this.croft?.isInteriorMode ? this.croft.center.y : this.terrain.getHeightAt(playerX, playerZ);
    this.playerPos.set(playerX, y, playerZ);
    if (this.chars.player) {
      this.chars.player.root.position.copy(this.playerPos);
      this.chars.player.facingYaw = yaw + Math.PI;
      this.chars.player.root.rotation.y = this.chars.player.facingYaw;
    }
    this.camYaw = this.targetCamYaw = yaw;
    this.camPitch = this.targetCamPitch = pitch;
    (this as unknown as { _shotCamDist?: number })._shotCamDist = camDistOverride;
    this.veg?.updateGrassAround(this.playerPos.x, this.playerPos.z, this.clock.getElapsedTime());
  }

  public setJoystick(x: number, y: number) {
    this.joyX = x;
    this.joyY = y;
    if (Math.hypot(x, y) > 0.08) {
      this.walkTarget = null;
      this.walkMarker.visible = false;
    }
  }

  public ensureMediaUnlocked() {
    if (!this.ambientAudio) {
      this.ambientAudio = new Audio("media/kilmartin_ambient.mp3");
      this.ambientAudio.loop = true;
      this.ambientAudio.volume = 0.32;
    }
    if (!this.muted && this.ambientAudio.paused) {
      void this.ambientAudio.play().catch(() => {});
    }
  }

  public playVoice(url: string) {
    if (this.muted) return;
    this.stopVoice();
    this.voiceAudio = new Audio(url);
    this.voiceAudio.volume = 0.95;
    if (this.ambientAudio) this.ambientAudio.volume = 0.12;
    this.voiceAudio.addEventListener("ended", () => {
      if (this.ambientAudio && !this.muted) this.ambientAudio.volume = 0.32;
    });
    void this.voiceAudio.play().catch(() => {});
  }

  public stopVoice() {
    if (this.voiceAudio) {
      this.voiceAudio.pause();
      this.voiceAudio.currentTime = 0;
      this.voiceAudio = null;
    }
    if (this.ambientAudio && !this.muted) this.ambientAudio.volume = 0.32;
  }

  public toggleMute(): boolean {
    this.muted = !this.muted;
    if (this.ambientAudio) this.ambientAudio.muted = this.muted;
    if (this.voiceAudio) this.voiceAudio.muted = this.muted;
    return this.muted;
  }

  public setVisible(visible: boolean) {
    this.active = visible;
    this.container.style.display = visible ? "block" : "none";
    if (visible) {
      this.handleResize();
      this.clock.getDelta();
      this.ensureMediaUnlocked();
      if (!this.rafId) this.loop();
    } else {
      this.stopVoice();
      if (this.ambientAudio) this.ambientAudio.pause();
      if (this.rafId) {
        cancelAnimationFrame(this.rafId);
        this.rafId = 0;
      }
    }
  }

  private handleResize = () => {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    if (w < 10 || h < 10) return;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    if (this.composer) {
      this.composer.setSize(w, h);
      if (this.fxaaPass) {
        const pr = this.renderer.getPixelRatio();
        this.fxaaPass.material.uniforms["resolution"].value.set(1 / (w * pr), 1 / (h * pr));
      }
    }
  };

  private loop = () => {
    if (!this.active) return;
    this.rafId = requestAnimationFrame(this.loop);

    const t0 = performance.now();
    const dt = Math.min(0.05, this.clock.getDelta());
    const elapsed = this.clock.getElapsedTime();

    if (this.ready) {
      if (this.skyMat) this.skyMat.uniforms.uTime.value = elapsed;
      this.updatePlayerAndCamera(dt, elapsed);
      this.terrain.update(elapsed);
      this.croft?.update(elapsed);
      this.veg?.updateGrassAround(this.playerPos.x, this.playerPos.z, elapsed);

      for (const m of this.mistSprites) {
        m.sprite.position.x = m.baseX + Math.sin(elapsed * 0.08 * m.speed + m.phase) * 18;
        m.sprite.position.y = m.baseY + Math.cos(elapsed * 0.14 + m.phase) * 0.9;
      }

      const w = this.container.clientWidth || 390;
      const h = this.container.clientHeight || 844;
      const inInterior = Boolean(this.croft?.isInteriorMode);
      this.chars.group.visible = !inInterior;
      if (!inInterior) {
        this.chars.updateNpcs(dt, elapsed, this.playerPos, this.terrain, this.camera, w, h);
      } else {
        for (const npc of this.chars.npcs) npc.labelEl.style.display = "none";
      }

      const tmp = new THREE.Vector3();
      for (const hs of this.hotspots) {
        const allowHere = hs.interiorOnly === inInterior;
        hs.beacon.visible = allowHere;
        if (!allowHere) {
          hs.el.style.display = "none";
          continue;
        }
        hs.beacon.rotation.y = elapsed * 1.4;
        hs.beacon.position.y = hs.pos.y + Math.sin(elapsed * 2.5) * 0.1;
        tmp.copy(hs.beacon.position).add(new THREE.Vector3(0, 0.42, 0));
        tmp.project(this.camera);
        const dist = hs.pos.distanceTo(this.playerPos);
        if (tmp.z < 1 && dist < 18) {
          hs.el.style.display = "flex";
          hs.el.style.left = (tmp.x * 0.5 + 0.5) * w + "px";
          hs.el.style.top = (-tmp.y * 0.5 + 0.5) * h + "px";
        } else {
          hs.el.style.display = "none";
        }
      }

      // Follow player with low warm Highland sun shadow frustum
      this.sunLight.target.position.copy(this.playerPos);
      this.sunLight.position.set(this.playerPos.x - 68, this.playerPos.y + 28, this.playerPos.z - 69);
    }

    if (!this.ready) return;
    if (this.composer) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }

    const frameMs = performance.now() - t0;
    this.frameTimes.push(frameMs);
    if (this.frameTimes.length > 45) this.frameTimes.shift();
    if (this.frameTimes.length >= 4) {
      this.lastAvgFrameMs = this.frameTimes.reduce((a, b) => a + b, 0) / this.frameTimes.length;
    }
  };

  private updatePlayerAndCamera(dt: number, elapsed: number) {
    // Look is applied directly in applyLookDelta (raw, no smoothing). Keep targets in sync for scripted moves.
    this.targetCamYaw = this.camYaw;
    this.targetCamPitch = this.camPitch;

    let inX = this.joyX;
    let inY = this.joyY;
    if (this.keys.has("w") || this.keys.has("arrowup")) inY -= 1;
    if (this.keys.has("s") || this.keys.has("arrowdown")) inY += 1;
    if (this.keys.has("a") || this.keys.has("arrowleft")) inX -= 1;
    if (this.keys.has("d") || this.keys.has("arrowright")) inX += 1;

    const fwdX = -Math.sin(this.camYaw);
    const fwdZ = -Math.cos(this.camYaw);
    const rightX = Math.cos(this.camYaw);
    const rightZ = -Math.sin(this.camYaw);

    let moveX = 0;
    let moveZ = 0;
    let moving = false;
    const walkSpeed = 4.0;

    const inputMag = Math.hypot(inX, inY);
    if (inputMag > 0.02) {
      const clamped = Math.min(1, inputMag);
      const nx = inX / inputMag;
      const ny = inY / inputMag;
      // Analog speed: light push walks (~1.6 m/s), full push jogs (4.0), held at the edge sprints (6.0).
      // Keyboard input has magnitude 1, so WASD jogs; Shift sprints.
      let speed = 1.6 + (walkSpeed - 1.6) * clamped;
      if (clamped >= 0.97 || this.keys.has("shift")) speed = 6.0;
      moveX = (fwdX * -ny + rightX * nx) * speed;
      moveZ = (fwdZ * -ny + rightZ * nx) * speed;
      moving = true;
    } else if (this.walkTarget) {
      const dx = this.walkTarget.x - this.playerPos.x;
      const dz = this.walkTarget.z - this.playerPos.z;
      const d = Math.hypot(dx, dz);
      if (d < 0.45) {
        this.walkTarget = null;
        this.walkMarker.visible = false;
      } else {
        moveX = (dx / d) * walkSpeed * 0.92;
        moveZ = (dz / d) * walkSpeed * 0.92;
        moving = true;
        this.walkMarker.scale.setScalar(0.9 + Math.sin(elapsed * 6) * 0.12);
      }
    }

    if (moving) {
      const prevX = this.playerPos.x;
      const prevZ = this.playerPos.z;
      const [rx, rz] = this.resolveCollisions(prevX + moveX * dt, prevZ + moveZ * dt);
      const movedDist = Math.hypot(rx - prevX, rz - prevZ);
      this.playerPos.x = rx;
      this.playerPos.z = rz;
      this.playerPos.y = this.croft?.isInteriorMode ? this.croft.center.y : this.terrain.getHeightAt(rx, rz);

      if (this.chars.player) {
        this.chars.player.root.position.copy(this.playerPos);
      }

      const moveYaw = Math.atan2(moveX, moveZ);
      this.chars.updatePlayerAnimation(dt, movedDist / Math.max(0.001, dt), moveYaw, movedDist > 0.002);

      // Subtle walking head-bob
      if (movedDist > 0.002) {
        this.headBobPhase += movedDist * 3.8;
        this.headBobAmp = Math.min(1, this.headBobAmp + dt * 6);
      }

      this.stepDistAccum += movedDist;
      if (this.stepDistAccum >= 1.25) {
        this.stepDistAccum = 0;
        this.playFootstep(Boolean(this.croft?.isInteriorMode));
      }

      // Seamless doorway transition between fal croft exterior and walkable interior
      if (this.croft && performance.now() > this.doorCooldownUntil) {
        if (!this.croft.isInteriorMode && this.croft.isNearExteriorDoor(rx, rz)) {
          this.transitionCroftInterior(true, false);
        } else if (this.croft.isInteriorMode && this.croft.isNearInteriorExit(rx, rz)) {
          this.transitionCroftInterior(false, false);
        }
      }
    } else {
      this.headBobAmp = Math.max(0, this.headBobAmp - dt * 7);
      this.chars.updatePlayerAnimation(dt, 0, this.chars.player?.facingYaw || 0, false);
    }

    const insideCroft = Boolean(this.croft?.isInteriorMode);
    const shotDist = (this as unknown as { _shotCamDist?: number })._shotCamDist;
    const useFirstPerson = this.cameraMode === "first" && (shotDist === undefined || shotDist <= 0.25);

    if (useFirstPerson) {
      const eyeH = insideCroft ? 1.52 : 1.62;
      const bobY = Math.sin(this.headBobPhase) * 0.036 * this.headBobAmp;
      const bobX = Math.cos(this.headBobPhase * 0.5) * 0.016 * this.headBobAmp;
      const cx = this.playerPos.x + rightX * bobX;
      const cy = this.playerPos.y + eyeH + bobY;
      const cz = this.playerPos.z + rightZ * bobX;

      const lookDist = 10.0;
      const lx = cx + fwdX * Math.cos(this.camPitch) * lookDist;
      const ly = cy - Math.sin(this.camPitch) * lookDist;
      const lz = cz + fwdZ * Math.cos(this.camPitch) * lookDist;

      this.camera.position.set(cx, cy, cz);
      this.camera.lookAt(lx, ly, lz);
      return;
    }

    // Third-person camera with raycast collision against terrain & props so nothing ever blocks view
    const desiredDist = shotDist !== undefined ? shotDist : insideCroft ? 2.1 : 4.2;
    const lookTarget = new THREE.Vector3(
      this.playerPos.x,
      this.playerPos.y + (insideCroft ? 1.25 : 1.48),
      this.playerPos.z
    );

    const dir = new THREE.Vector3(
      Math.sin(this.camYaw) * Math.cos(this.camPitch),
      Math.sin(this.camPitch),
      Math.cos(this.camYaw) * Math.cos(this.camPitch)
    ).normalize();

    let finalDist = desiredDist;
    if (!insideCroft) {
      const occluders: THREE.Object3D[] = [];
      const tm = this.terrain.getTerrainMesh();
      if (tm) occluders.push(tm);
      if (this.croft) occluders.push(...this.croft.cameraOccluders);
      if (this.veg) occluders.push(...this.veg.cameraOccluders);

      if (occluders.length > 0) {
        this.camRaycaster.set(lookTarget, dir);
        this.camRaycaster.near = 0.2;
        this.camRaycaster.far = desiredDist + 0.4;
        const hits = this.camRaycaster.intersectObjects(occluders, true);
        if (hits.length > 0 && hits[0].distance < desiredDist) {
          finalDist = Math.max(0.75, hits[0].distance - 0.35);
        }
      }
    }

    let cx = lookTarget.x + dir.x * finalDist;
    let cy = lookTarget.y + dir.y * finalDist + (insideCroft ? 0.15 : 0.25);
    let cz = lookTarget.z + dir.z * finalDist;

    const groundAtCam = this.terrain.getHeightAt(cx, cz);
    if (cy < groundAtCam + 0.55) cy = groundAtCam + 0.55;

    if (insideCroft && this.croft) {
      const padY = this.croft.center.y;
      cy = Math.min(cy, padY + 1.85);
      cx = Math.max(this.croft.interiorBounds.minX + 0.25, Math.min(this.croft.interiorBounds.maxX - 0.25, cx));
      cz = Math.max(this.croft.interiorBounds.minZ + 0.25, Math.min(this.croft.interiorBounds.maxZ - 0.25, cz));
    }

    this.camera.position.set(cx, cy, cz);
    this.camera.lookAt(lookTarget);
  }
}
