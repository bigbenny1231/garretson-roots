import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { CutawayCroft, type WallMode } from "./CutawayCroft";
import { DioramaAnimals } from "./DioramaAnimals";
import { DioramaCamera, type TapEvent } from "./DioramaCamera";
import type { HouseholdPerson } from "./gedcomParser";

export interface CharacterTask {
  label: string;
  x: number;
  z: number;
  duration: number;
  faceX?: number;
  faceZ?: number;
  spinsWheel?: boolean;
  carriesPeat?: boolean;
}

export interface HouseholdCharacter {
  id: string;
  person: HouseholdPerson;
  roleLabel: string;
  portraitUrl?: string;
  spokenLine: string;
  root: THREE.Group;
  hitbox: THREE.Mesh;
  peatBasket?: THREE.Mesh;
  mixer: THREE.AnimationMixer | null;
  idleAction: THREE.AnimationAction | null;
  walkAction: THREE.AnimationAction | null;
  activeAnim: "idle" | "walk";
  tasks: CharacterTask[];
  taskIdx: number;
  taskTimer: number;
  waypoints: Array<[number, number]>;
  isManualWalk: boolean;
  activityText: string;
  facingYaw: number;
  warmth: number;
  energy: number;
  taskProgress: number;
}

export interface ScenePerfStats {
  calls: number;
  triangles: number;
  geometries: number;
  textures: number;
  dpr: number;
  width: number;
  height: number;
}

export interface HouseholdCallbacks {
  onSelectCharacter: (char: HouseholdCharacter) => void;
  onCharacterActivity: (char: HouseholdCharacter) => void;
  onGroundWalkCommand: (char: HouseholdCharacter, x: number, z: number) => void;
}

export class HouseholdScene {
  public readonly renderer: THREE.WebGLRenderer;
  public readonly scene: THREE.Scene;
  public readonly camera: THREE.PerspectiveCamera;
  public readonly dioramaCam: DioramaCamera;
  public readonly croft: CutawayCroft;
  public readonly animals: DioramaAnimals;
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
  private selectionRing: THREE.Mesh;
  private destRipple: THREE.Mesh;
  private destRippleAge = 99;
  private raycaster = new THREE.Raycaster();
  private loadPromise: Promise<void>;
  private rafId: number | null = null;
  private lastTs = 0;
  private captureMode: boolean;

  constructor(
    container: HTMLElement,
    initialCouple: [HouseholdPerson, HouseholdPerson],
    callbacks: HouseholdCallbacks,
    options?: { captureMode?: boolean; mediaBase?: string }
  ) {
    this.container = container;
    this.callbacks = callbacks;
    this.captureMode = Boolean(options?.captureMode);
    this.mediaBase = options?.mediaBase ?? "../media/";

    const dpr = this.captureMode ? 1 : Math.min(window.devicePixelRatio || 1, 1.5);
    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: "high-performance",
      preserveDrawingBuffer: this.captureMode,
    });
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(container.clientWidth || 390, container.clientHeight || 844);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.fog = new THREE.FogExp2("#8b7462", 0.0115);
    this.scene.fog = this.fog;

    const aspect = (container.clientWidth || 390) / Math.max(1, container.clientHeight || 844);
    this.camera = new THREE.PerspectiveCamera(36, aspect, 0.4, 240);
    this.dioramaCam = new DioramaCamera({
      target: [0.0, 1.55, -0.4],
      yaw: 0.34,
      pitch: 0.34,
      distance: 19.2,
    });
    this.dioramaCam.attach(this.renderer.domElement, (ev) => this.handleTap(ev));
    this.dioramaCam.update(1, this.camera);

    this.skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        uTopColor: { value: new THREE.Color("#2b3646") },
        uMidColor: { value: new THREE.Color("#7f6e66") },
        uHorizonColor: { value: new THREE.Color("#f0b575") },
        uSunDir: { value: new THREE.Vector3(0.62, 0.24, -0.74).normalize() },
        uSunColor: { value: new THREE.Color("#ffe2a8") },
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
        "uniform vec3 uTopColor;",
        "uniform vec3 uMidColor;",
        "uniform vec3 uHorizonColor;",
        "uniform vec3 uSunDir;",
        "uniform vec3 uSunColor;",
        "varying vec3 vWorldPos;",
        "void main() {",
        "  vec3 dir = normalize(vWorldPos);",
        "  float h = clamp(dir.y, 0.0, 1.0);",
        "  vec3 col = mix(uHorizonColor, uMidColor, smoothstep(0.0, 0.28, h));",
        "  col = mix(col, uTopColor, smoothstep(0.22, 0.78, h));",
        "  float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);",
        "  col += uSunColor * pow(sunDot, 22.0) * 0.55;",
        "  col += uSunColor * pow(sunDot, 220.0) * 1.1;",
        "  gl_FragColor = vec4(col, 1.0);",
        "}"
      ].join("\n"),
    });
    this.scene.add(new THREE.Mesh(new THREE.SphereGeometry(140, 24, 16), this.skyMat));

    this.hemiLight = new THREE.HemisphereLight("#ffd8a8", "#2d353d", 0.85);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight("#ffcf92", 2.4);
    this.sunLight.position.set(16, 11, -14);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(1024, 1024);
    this.sunLight.shadow.camera.near = 2;
    this.sunLight.shadow.camera.far = 56;
    this.sunLight.shadow.camera.left = -16;
    this.sunLight.shadow.camera.right = 16;
    this.sunLight.shadow.camera.top = 16;
    this.sunLight.shadow.camera.bottom = -16;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.035;
    this.scene.add(this.sunLight);

    this.groundMesh = this.buildTerrain();
    this.scene.add(this.groundMesh);
    this.waterMesh = this.buildLoch();
    this.scene.add(this.waterMesh);
    this.buildDistantHills();
    this.buildKailyardAndPath();
    this.buildInstancedVegetation();
    this.buildMist();

    this.croft = new CutawayCroft(this.mediaBase);
    this.scene.add(this.croft.group);

    this.animals = new DioramaAnimals((x, z) => this.getGroundY(x, z));
    this.scene.add(this.animals.group);

    this.selectionRing = new THREE.Mesh(
      new THREE.RingGeometry(0.46, 0.58, 28),
      new THREE.MeshBasicMaterial({ color: "#f2c97d", transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false })
    );
    this.selectionRing.rotation.x = -Math.PI / 2;
    this.selectionRing.position.y = 0.06;
    this.scene.add(this.selectionRing);

    this.destRipple = new THREE.Mesh(
      new THREE.RingGeometry(0.22, 0.34, 24),
      new THREE.MeshBasicMaterial({ color: "#ffe09a", transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false })
    );
    this.destRipple.rotation.x = -Math.PI / 2;
    this.destRipple.visible = false;
    this.scene.add(this.destRipple);

    this.initCharacters(initialCouple);
    this.applyTimeOfDay(this.timeOfDay);
    this.loadPromise = this.loadFalAssets();

    window.addEventListener("resize", this.handleResize);
    if (!this.captureMode) this.startLoop();
  }

  public ready(): Promise<void> {
    return this.loadPromise;
  }

  public getGroundY(x: number, z: number): number {
    const distCroft = Math.hypot(x * 0.85, z * 0.95);
    const flatBlend = THREE.MathUtils.smoothstep(distCroft, 5.4, 13.5);
    const ridge = Math.exp(-Math.pow((x + 14) / 11, 2) - Math.pow((z + 15) / 10, 2)) * 4.4;
    const hill = Math.sin(x * 0.09) * Math.cos(z * 0.08) * 1.4 + Math.sin((x + z) * 0.16) * 0.45;
    const lochDip =
      x > 8 && z < -4
        ? -THREE.MathUtils.smoothstep(Math.hypot(x - 22, z + 18), 18, 5) * 2.6
        : 0;
    return (ridge + hill + lochDip) * flatBlend;
  }

  private buildTerrain(): THREE.Mesh {
    const loader = new THREE.TextureLoader();
    const prep = (url: string, isColor: boolean) => {
      const t = loader.load(url);
      t.wrapS = THREE.RepeatWrapping;
      t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(14, 14);
      t.anisotropy = 4;
      if (isColor) t.colorSpace = THREE.SRGBColorSpace;
      return t;
    };
    const diff = prep(this.mediaBase + "textures/aerial_grass_rock_diff.jpg", true);
    const nor = prep(this.mediaBase + "textures/aerial_grass_rock_nor.jpg", false);
    const rough = prep(this.mediaBase + "textures/aerial_grass_rock_rough.jpg", false);

    const geo = new THREE.PlaneGeometry(96, 96, 72, 72);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const cMeadow = new THREE.Color("#88945e");
    const cHeather = new THREE.Color("#8d6580");
    const cPath = new THREE.Color("#665645");
    const cShore = new THREE.Color("#524a3e");
    const tmp = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const y = this.getGroundY(x, z);
      pos.setY(i, y);
      tmp.copy(cMeadow);
      const heatherPatch = Math.sin(x * 0.24 + 1.1) * Math.cos(z * 0.22 - 0.6);
      if (heatherPatch > 0.15 && Math.hypot(x, z) > 5.5) {
        tmp.lerp(cHeather, THREE.MathUtils.clamp((heatherPatch - 0.15) * 0.85, 0, 0.55));
      }
      const pathDist = Math.abs(x - (1.6 + Math.max(0, z - 2.4) * 0.22));
      if (z > 2.2 && z < 12 && pathDist < 1.3) {
        tmp.lerp(cPath, (1 - pathDist / 1.3) * 0.72);
      }
      if (y < -0.25) tmp.lerp(cShore, 0.75);
      colors[i * 3] = tmp.r;
      colors[i * 3 + 1] = tmp.g;
      colors[i * 3 + 2] = tmp.b;
    }
    geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();

    const mat = new THREE.MeshStandardMaterial({
      map: diff,
      normalMap: nor,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughnessMap: rough,
      roughness: 0.94,
      vertexColors: true,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    mesh.name = "KilmartinTerrain";
    return mesh;
  }

  private buildLoch(): THREE.Mesh {
    const geo = new THREE.PlaneGeometry(42, 34, 16, 16);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshStandardMaterial({
      color: new THREE.Color("#2b4252"),
      roughness: 0.18,
      metalness: 0.52,
      transparent: true,
      opacity: 0.92,
    });
    const water = new THREE.Mesh(geo, mat);
    water.position.set(22, -0.42, -18);
    water.receiveShadow = true;
    return water;
  }

  private buildDistantHills(): void {
    const hillMat = new THREE.MeshStandardMaterial({ color: new THREE.Color("#3a424c"), roughness: 0.96 });
    const specs: Array<[number, number, number, number, number]> = [
      [-38, -56, 34, 8.5, 22],
      [-4, -64, 42, 10.0, 24],
      [36, -58, 36, 9.0, 22],
      [-52, -16, 26, 7.0, 32],
      [52, -14, 24, 7.0, 30],
    ];
    for (const [x, z, sx, sy, sz] of specs) {
      const m = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 10), hillMat);
      m.scale.set(sx, sy, sz);
      m.position.set(x, -1.2, z);
      m.rotation.y = x * 0.13;
      this.scene.add(m);
    }
  }

  private buildKailyardAndPath(): void {
    const stoneMat = new THREE.MeshStandardMaterial({ color: "#76736c", roughness: 0.92 });
    for (let i = 0; i < 8; i++) {
      const z = 2.9 + i * 0.95;
      const x = 1.55 + i * 0.22 + (i % 2 === 0 ? -0.14 : 0.16);
      const st = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.36, 0.08, 7), stoneMat);
      st.scale.set(1.15, 1, 0.82);
      st.position.set(x, this.getGroundY(x, z) + 0.03, z);
      st.rotation.y = i * 0.9;
      st.receiveShadow = true;
      this.scene.add(st);
    }

    const soilMat = new THREE.MeshStandardMaterial({ color: "#473526", roughness: 0.96 });
    const bed = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.14, 2.6), soilMat);
    bed.position.set(-5.6, this.getGroundY(-5.6, 4.6) + 0.04, 4.6);
    bed.receiveShadow = true;
    this.scene.add(bed);

    const cabbageGeo = new THREE.DodecahedronGeometry(0.22, 0);
    const cabbageMat = new THREE.MeshStandardMaterial({ color: "#4f7a44", roughness: 0.85 });
    const cabbages = new THREE.InstancedMesh(cabbageGeo, cabbageMat, 18);
    cabbages.castShadow = true;
    const dummy = new THREE.Object3D();
    let idx = 0;
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 6; c++) {
        const cx = -6.8 + c * 0.48;
        const cz = 3.8 + r * 0.78;
        dummy.position.set(cx, this.getGroundY(cx, cz) + 0.2, cz);
        dummy.scale.set(1.1, 0.72, 1.1);
        dummy.rotation.y = idx * 1.1;
        dummy.updateMatrix();
        cabbages.setMatrixAt(idx++, dummy.matrix);
      }
    }
    this.scene.add(cabbages);
  }

  private buildInstancedVegetation(): void {
    const bladeGeo = new THREE.DodecahedronGeometry(0.22, 0);
    bladeGeo.scale(1.15, 0.58, 1.15);
    bladeGeo.translate(0, 0.1, 0);
    const grassMat = new THREE.MeshStandardMaterial({ color: "#7f8c4e", roughness: 0.92 });
    const grassCount = 380;
    const grass = new THREE.InstancedMesh(bladeGeo, grassMat, grassCount);
    const dummy = new THREE.Object3D();

    let seed = 731;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };

    let placed = 0;
    while (placed < grassCount) {
      const x = (rand() - 0.5) * 44;
      const z = (rand() - 0.5) * 40;
      if (Math.abs(x) < 4.5 && Math.abs(z) < 3.4) continue;
      if (x > -7.6 && x < -3.6 && z > 3.0 && z < 6.2) continue;
      const y = this.getGroundY(x, z);
      if (y < -0.2) continue;
      dummy.position.set(x, y - 0.02, z);
      dummy.rotation.set((rand() - 0.5) * 0.25, rand() * Math.PI * 2, (rand() - 0.5) * 0.25);
      const s = 0.65 + rand() * 0.85;
      dummy.scale.set(s, s * (0.8 + rand() * 0.6), s);
      dummy.updateMatrix();
      grass.setMatrixAt(placed++, dummy.matrix);
    }
    grass.instanceMatrix.needsUpdate = true;
    this.scene.add(grass);

    const heatherGeo = new THREE.DodecahedronGeometry(0.28, 0);
    const heatherMat = new THREE.MeshStandardMaterial({ color: "#7f5579", roughness: 0.94 });
    const heatherCount = 150;
    const heather = new THREE.InstancedMesh(heatherGeo, heatherMat, heatherCount);
    let hPlaced = 0;
    while (hPlaced < heatherCount) {
      const x = (rand() - 0.5) * 46;
      const z = (rand() - 0.5) * 42;
      if (Math.hypot(x, z) < 5.6) continue;
      const y = this.getGroundY(x, z);
      if (y < -0.15) continue;
      dummy.position.set(x, y + 0.08, z);
      dummy.rotation.set(0, rand() * Math.PI * 2, 0);
      const s = 0.65 + rand() * 0.95;
      dummy.scale.set(s * 1.25, s * 0.55, s * 1.1);
      dummy.updateMatrix();
      heather.setMatrixAt(hPlaced++, dummy.matrix);
    }
    heather.instanceMatrix.needsUpdate = true;
    this.scene.add(heather);
  }

  private buildMist(): void {
    const c = document.createElement("canvas");
    c.width = 128;
    c.height = 128;
    const ctx = c.getContext("2d")!;
    const g = ctx.createRadialGradient(64, 64, 6, 64, 64, 60);
    g.addColorStop(0, "rgba(235, 226, 212, 0.24)");
    g.addColorStop(0.55, "rgba(210, 206, 202, 0.1)");
    g.addColorStop(1, "rgba(200, 200, 200, 0.0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    const tex = new THREE.CanvasTexture(c);

    const spots: Array<[number, number, number]> = [
      [-12, 3.2, -13], [-4, 2.8, -16], [6, 2.4, -15],
      [16, 1.8, -14], [-16, 3.6, -9], [11, 2.2, -19],
    ];
    for (let i = 0; i < spots.length; i++) {
      const [mx, my, mz] = spots[i];
      const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, opacity: 0.42 });
      const sp = new THREE.Sprite(mat);
      sp.position.set(mx, my, mz);
      sp.scale.set(14 + (i % 3) * 4, 5.5 + (i % 2) * 2, 1);
      this.scene.add(sp);
      this.mistSprites.push({ sprite: sp, baseX: mx, baseZ: mz, speed: 0.16 + i * 0.03, phase: i * 1.3 });
    }
  }

  private initCharacters(couple: [HouseholdPerson, HouseholdPerson]): void {
    const [annabella, dugald] = couple;

    const makePlaceholder = (coatColor: string, accentColor: string): THREE.Group => {
      const g = new THREE.Group();
      g.name = "PlaceholderRig";
      const body = new THREE.Mesh(
        new THREE.CapsuleGeometry(0.22, 0.72, 6, 10),
        new THREE.MeshStandardMaterial({ color: coatColor, roughness: 0.88 })
      );
      body.position.y = 0.78;
      body.castShadow = true;
      g.add(body);
      const head = new THREE.Mesh(
        new THREE.SphereGeometry(0.16, 10, 8),
        new THREE.MeshStandardMaterial({ color: "#d8b394", roughness: 0.82 })
      );
      head.position.y = 1.46;
      head.castShadow = true;
      g.add(head);
      const hat = new THREE.Mesh(
        new THREE.CylinderGeometry(0.17, 0.19, 0.1, 10),
        new THREE.MeshStandardMaterial({ color: accentColor, roughness: 0.9 })
      );
      hat.position.y = 1.58;
      g.add(hat);
      return g;
    };

    const defs = [
      {
        person: annabella,
        roleLabel: "Torranmore · 1841 census",
        portraitUrl: this.mediaBase + "npc_annabella.jpg",
        spokenLine:
          "On the 1841 Scotland census at Torranmore in Kilmartin Parish, Dugald and I are recorded here with John and Jane. Years later in Aldborough Township, Ontario, my stone names me Annabella McPherson, native of Kilmartin Parish.",
        startPos: [-1.55, 0.56] as [number, number],
        coat: "#6a3a35",
        accent: "#d6cebe",
        tasks: [
          { label: "Spinning wool by the peat hearth", x: -1.55, z: 0.56, duration: 7.5, faceX: -1.1, faceZ: 0.5, spinsWheel: true },
          { label: "Tending the kailyard cabbages", x: -4.6, z: 4.5, duration: 6.5, faceX: -5.6, faceZ: 4.6 },
          { label: "Checking the hearth cauldron", x: 0.88, z: 0.62, duration: 5.5, faceX: 0.25, faceZ: 0.15 },
        ] as CharacterTask[],
      },
      {
        person: dugald,
        roleLabel: "Farmer · Torranmore, 1841",
        portraitUrl: this.mediaBase + "npc_dugald.jpg",
        spokenLine:
          "I am Dugald McLean, farmer at Torranmore in Kilmartin Parish on the 1841 census. Before 1849 we crossed to Aldborough Township, Elgin County, Ontario, where my 1877 estate file 711 names our daughter Ann, wife of John Kennedy.",
        startPos: [2.2, 3.2] as [number, number],
        coat: "#2b4257",
        accent: "#28394f",
        tasks: [
          { label: "Carrying peat to the croft doorway", x: 2.2, z: 3.2, duration: 5.0, faceX: 1.5, faceZ: 2.2, carriesPeat: true },
          { label: "Gathering peat at the peat stack", x: 5.6, z: -1.4, duration: 6.5, faceX: 6.6, faceZ: -2.2, carriesPeat: true },
          { label: "Tending the sheep & collie", x: 4.8, z: 5.0, duration: 6.0, faceX: 6.0, faceZ: 5.2 },
          { label: "Warming by the peat hearth", x: 1.15, z: -0.25, duration: 5.0, faceX: 0.25, faceZ: 0.15 },
        ] as CharacterTask[],
      },
    ];

    for (const d of defs) {
      const root = new THREE.Group();
      root.position.set(d.startPos[0], this.getGroundY(d.startPos[0], d.startPos[1]), d.startPos[1]);
      root.add(makePlaceholder(d.coat, d.accent));

      const hitbox = new THREE.Mesh(
        new THREE.CylinderGeometry(0.68, 0.68, 2.0, 10),
        new THREE.MeshBasicMaterial({ visible: false })
      );
      hitbox.position.y = 1.0;
      hitbox.userData.charId = d.person.id;
      root.add(hitbox);

      let peatBasket: THREE.Mesh | undefined;
      if (d.person.id === "dugald-mclean") {
        peatBasket = new THREE.Mesh(
          new THREE.CylinderGeometry(0.24, 0.18, 0.42, 8),
          new THREE.MeshStandardMaterial({ color: "#5e452b", roughness: 0.94 })
        );
        peatBasket.position.set(0, 1.12, -0.26);
        peatBasket.castShadow = true;
        root.add(peatBasket);
      }

      this.scene.add(root);
      this.characters.push({
        id: d.person.id,
        person: d.person,
        roleLabel: d.roleLabel,
        portraitUrl: d.portraitUrl,
        spokenLine: d.spokenLine,
        root,
        hitbox,
        peatBasket,
        mixer: null,
        idleAction: null,
        walkAction: null,
        activeAnim: "idle",
        tasks: d.tasks,
        taskIdx: 0,
        taskTimer: d.tasks[0].duration,
        waypoints: [],
        isManualWalk: false,
        activityText: d.tasks[0].label,
        facingYaw: 0,
        warmth: 0.84,
        energy: 0.78,
        taskProgress: 0.35,
      });
    }
    this.selectedCharId = this.characters[0].id;
  }

  private async loadFalAssets(): Promise<void> {
    const loader = new GLTFLoader();
    const fal = this.mediaBase + "fal/";
    const loadSafe = (file: string) => loader.loadAsync(fal + file).catch(() => null);

    const [annGltf, dugGltf, stone1, stone2, stone3, peatGltf, dykeGltf, boatGltf] = await Promise.all([
      loadSafe("npc_annabella_mcpherson.glb"),
      loadSafe("npc_dugald_mclean.glb"),
      loadSafe("standing_stone_1.glb"),
      loadSafe("standing_stone_2.glb"),
      loadSafe("standing_stone_3.glb"),
      loadSafe("peat_stack.glb"),
      loadSafe("dry_stone_dyke.glb"),
      loadSafe("rowing_boat.glb"),
    ]);

    const mountRig = (char: HouseholdCharacter | undefined, gltf: any, targetHeight: number) => {
      if (!char || !gltf) return;
      const ph = char.root.getObjectByName("PlaceholderRig");
      if (ph) char.root.remove(ph);
      const model = gltf.scene as THREE.Group;
      model.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(model);
      const size = box.getSize(new THREE.Vector3());
      model.scale.setScalar(targetHeight / Math.max(0.1, size.y));
      model.updateMatrixWorld(true);
      const scaledBox = new THREE.Box3().setFromObject(model);
      model.position.y = -scaledBox.min.y;
      model.traverse((o) => {
        if ((o as THREE.Mesh).isMesh) {
          const m = o as THREE.Mesh;
          m.castShadow = true;
          m.receiveShadow = true;
          m.frustumCulled = false;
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

    mountRig(this.characters[0], annGltf, 1.68);
    mountRig(this.characters[1], dugGltf, 1.8);

    const placeProp = (gltf: any, x: number, z: number, scale: number, rotY: number, yOffset = -0.06) => {
      if (!gltf) return;
      const root = gltf.scene as THREE.Group;
      root.scale.setScalar(scale);
      root.rotation.y = rotY;
      root.updateMatrixWorld(true);
      const b = new THREE.Box3().setFromObject(root);
      const c = b.getCenter(new THREE.Vector3());
      root.position.set(x - c.x, this.getGroundY(x, z) - b.min.y + yOffset, z - c.z);
      root.traverse((o) => {
        if ((o as THREE.Mesh).isMesh) {
          (o as THREE.Mesh).castShadow = true;
          (o as THREE.Mesh).receiveShadow = true;
        }
      });
      this.scene.add(root);
    };

    placeProp(stone1, -11.5, -13.5, 2.3, 0.3, -0.15);
    placeProp(stone2, -14.4, -14.8, 2.8, 1.1, -0.15);
    placeProp(stone3, -8.8, -14.6, 2.0, -0.4, -0.15);
    if (stone1) {
      const clone = stone1.scene.clone(true);
      clone.position.set(-16.8, this.getGroundY(-16.8, -13.2) - 0.1, -13.2);
      clone.scale.setScalar(1.8);
      clone.rotation.y = 2.1;
      this.scene.add(clone);
    }
    placeProp(peatGltf, 6.8, -2.2, 1.45, 0.52, -0.08);
    placeProp(dykeGltf, 8.6, 3.6, 2.0, 1.25, -0.1);
    if (boatGltf) {
      const boat = boatGltf.scene as THREE.Group;
      boat.scale.setScalar(1.7);
      boat.position.set(15.2, -0.35, -13.8);
      boat.rotation.y = -0.65;
      this.scene.add(boat);
    }
  }

  public setWallMode(mode: WallMode): void {
    this.croft.wallMode = mode;
  }

  public applyTimeOfDay(t: number): void {
    this.timeOfDay = THREE.MathUtils.clamp(t, 0, 1);
    type Key = {
      t: number; top: string; mid: string; hor: string; sunCol: string; sunInt: number;
      hemiSky: string; hemiGnd: string; hemiInt: number; fogCol: string; sunAz: number; sunEl: number; exp: number;
    };
    const keys: Key[] = [
      { t: 0.0, top: "#243048", mid: "#706b82", hor: "#e6a78a", sunCol: "#ffbe8c", sunInt: 1.5, hemiSky: "#d8b4a8", hemiGnd: "#2a313a", hemiInt: 0.72, fogCol: "#6d6066", sunAz: -0.9, sunEl: 0.22, exp: 0.98 },
      { t: 0.28, top: "#3a618c", mid: "#8ea8bd", hor: "#d8e0df", sunCol: "#fff4de", sunInt: 2.3, hemiSky: "#d2e5f5", hemiGnd: "#3e4a38", hemiInt: 1.05, fogCol: "#8fa2ad", sunAz: -0.2, sunEl: 0.76, exp: 1.04 },
      { t: 0.56, top: "#2c394b", mid: "#8c7668", hor: "#f5bd7a", sunCol: "#ffd699", sunInt: 3.15, hemiSky: "#ffe0b4", hemiGnd: "#3e4644", hemiInt: 1.22, fogCol: "#8b7462", sunAz: 0.62, sunEl: 0.25, exp: 1.15 },
      { t: 0.78, top: "#192338", mid: "#5c435a", hor: "#d87e55", sunCol: "#ff9254", sunInt: 1.55, hemiSky: "#b88480", hemiGnd: "#232833", hemiInt: 0.68, fogCol: "#48394a", sunAz: 1.08, sunEl: 0.14, exp: 1.02 },
      { t: 1.0, top: "#0b1120", mid: "#172236", hor: "#27354a", sunCol: "#9cb8e8", sunInt: 0.55, hemiSky: "#4c6282", hemiGnd: "#12171e", hemiInt: 0.38, fogCol: "#141d2b", sunAz: 1.45, sunEl: 0.42, exp: 0.86 },
    ];
    let a = keys[0];
    let b = keys[keys.length - 1];
    for (let i = 0; i < keys.length - 1; i++) {
      if (this.timeOfDay >= keys[i].t && this.timeOfDay <= keys[i + 1].t) { a = keys[i]; b = keys[i + 1]; break; }
    }
    const f = a.t === b.t ? 0 : (this.timeOfDay - a.t) / (b.t - a.t);
    const lerpCol = (c1: string, c2: string) => new THREE.Color(c1).lerp(new THREE.Color(c2), f);
    this.skyMat.uniforms.uTopColor.value.copy(lerpCol(a.top, b.top));
    this.skyMat.uniforms.uMidColor.value.copy(lerpCol(a.mid, b.mid));
    this.skyMat.uniforms.uHorizonColor.value.copy(lerpCol(a.hor, b.hor));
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
  }

  public applyTimelineYear(year: number): void {
    if (year <= 1841) {
      const f = THREE.MathUtils.clamp((year - 1790) / (1841 - 1790), 0, 1);
      this.applyTimeOfDay(THREE.MathUtils.lerp(0.18, 0.56, f));
    } else {
      const f = THREE.MathUtils.clamp((year - 1841) / (1940 - 1841), 0, 1);
      this.applyTimeOfDay(THREE.MathUtils.lerp(0.56, 0.9, f));
    }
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
    const ch = this.getSelectedCharacter();
    const clampedX = THREE.MathUtils.clamp(x, -12, 12);
    const clampedZ = THREE.MathUtils.clamp(z, -9, 11);
    ch.waypoints = this.buildPathWaypoints(ch.root.position.x, ch.root.position.z, clampedX, clampedZ);
    ch.isManualWalk = true;
    ch.taskTimer = 5.5;
    ch.activityText = "Walking to selected spot";
    this.destRipple.position.set(clampedX, this.getGroundY(clampedX, clampedZ) + 0.08, clampedZ);
    this.destRipple.visible = true;
    this.destRippleAge = 0;
    this.callbacks.onGroundWalkCommand(ch, clampedX, clampedZ);
    this.callbacks.onCharacterActivity(ch);
  }

  public applyImportedHousehold(people: HouseholdPerson[]): void {
    if (people.length === 0) return;
    const first = people[0];
    const second =
      (first.spouses && first.spouses.length > 0 ? people.find((p) => p.id === first.spouses![0]) : null) ||
      people[1] ||
      first;
    const pair = [first, second];
    for (let i = 0; i < Math.min(2, this.characters.length); i++) {
      const ch = this.characters[i];
      const p = pair[i];
      ch.person = p;
      ch.roleLabel = p.occupation || (p.places[0] && p.places[0] !== "Unknown" ? p.places[0] : "Imported GEDCOM");
      ch.spokenLine = p.story || p.name + " — imported from local GEDCOM file.";
      ch.portraitUrl = p.portraitUrl;
    }
    this.callbacks.onSelectCharacter(this.getSelectedCharacter());
  }

  private isInsideCroft(x: number, z: number): boolean {
    return Math.abs(x) < 3.45 && Math.abs(z) < 2.25;
  }

  private buildPathWaypoints(sx: number, sz: number, tx: number, tz: number): Array<[number, number]> {
    const startIn = this.isInsideCroft(sx, sz);
    const endIn = this.isInsideCroft(tx, tz);
    if (startIn !== endIn) {
      return startIn ? [[1.45, 1.8], [1.45, 3.0], [tx, tz]] : [[1.45, 3.0], [1.45, 1.8], [tx, tz]];
    }
    return [[tx, tz]];
  }

  public handleTap(ev: TapEvent): void {
    this.raycaster.setFromCamera(new THREE.Vector2(ev.ndcX, ev.ndcY), this.camera);
    const hitboxes = this.characters.map((c) => c.hitbox);
    const charHits = this.raycaster.intersectObjects(hitboxes, false);
    if (charHits.length > 0) {
      const charId = charHits[0].object.userData.charId as string;
      if (charId) { this.selectCharacter(charId); return; }
    }
    const groundHits = this.raycaster.intersectObject(this.groundMesh, false);
    if (groundHits.length > 0) {
      const pt = groundHits[0].point;
      this.commandWalkTo(pt.x, pt.z);
    }
  }

  private setCharAnim(ch: HouseholdCharacter, anim: "idle" | "walk"): void {
    if (ch.activeAnim === anim) return;
    ch.activeAnim = anim;
    if (!ch.idleAction || !ch.walkAction) return;
    const from = anim === "walk" ? ch.idleAction : ch.walkAction;
    const to = anim === "walk" ? ch.walkAction : ch.idleAction;
    to.reset().fadeIn(0.22).play();
    from.fadeOut(0.22);
  }

  public step(dt: number): void {
    const safeDt = Math.min(Math.max(dt, 0.001), 0.1);
    this.elapsed += safeDt;
    this.dioramaCam.update(safeDt, this.camera);
    this.croft.update(safeDt, this.elapsed, this.camera.position);
    this.animals.update(safeDt, this.elapsed, (x, z) => this.getGroundY(x, z));

    let wheelSpinning = false;
    for (const ch of this.characters) {
      if (ch.mixer) ch.mixer.update(safeDt);
      if (ch.waypoints.length > 0) {
        const [wx, wz] = ch.waypoints[0];
        const dx = wx - ch.root.position.x;
        const dz = wz - ch.root.position.z;
        const dist = Math.hypot(dx, dz);
        if (dist > 0.14) {
          const move = Math.min(dist, 1.65 * safeDt);
          ch.root.position.x += (dx / dist) * move;
          ch.root.position.z += (dz / dist) * move;
          ch.root.position.y = this.getGroundY(ch.root.position.x, ch.root.position.z);
          const targetYaw = Math.atan2(dx, dz);
          let diff = targetYaw - ch.facingYaw;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          ch.facingYaw += diff * Math.min(1, safeDt * 8);
          ch.root.rotation.y = ch.facingYaw;
          this.setCharAnim(ch, "walk");
        } else {
          ch.waypoints.shift();
          if (ch.waypoints.length === 0) {
            this.setCharAnim(ch, "idle");
            ch.activityText = ch.isManualWalk ? "Standing at destination" : ch.tasks[ch.taskIdx].label;
            this.callbacks.onCharacterActivity(ch);
          }
        }
      } else {
        this.setCharAnim(ch, "idle");
        const task = ch.tasks[ch.taskIdx];
        if (!ch.isManualWalk && task.faceX !== undefined && task.faceZ !== undefined) {
          const targetYaw = Math.atan2(task.faceX - ch.root.position.x, task.faceZ - ch.root.position.z);
          let diff = targetYaw - ch.facingYaw;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          ch.facingYaw += diff * Math.min(1, safeDt * 5);
          ch.root.rotation.y = ch.facingYaw;
        }
        if (!ch.isManualWalk && task.spinsWheel) wheelSpinning = true;
        if (ch.peatBasket) ch.peatBasket.visible = !ch.isManualWalk && Boolean(task.carriesPeat);
        ch.taskTimer -= safeDt;
        ch.taskProgress = THREE.MathUtils.clamp(1 - ch.taskTimer / Math.max(1, task.duration), 0.08, 1);
        if (ch.taskTimer <= 0) {
          ch.isManualWalk = false;
          ch.taskIdx = (ch.taskIdx + 1) % ch.tasks.length;
          const next = ch.tasks[ch.taskIdx];
          ch.taskTimer = next.duration;
          ch.waypoints = this.buildPathWaypoints(ch.root.position.x, ch.root.position.z, next.x, next.z);
          ch.activityText = "Heading to: " + next.label;
          this.callbacks.onCharacterActivity(ch);
        }
      }
      const nearHearth = Math.hypot(ch.root.position.x - 0.25, ch.root.position.z - 0.15) < 3.6;
      ch.warmth = THREE.MathUtils.clamp(ch.warmth + (nearHearth ? 0.018 : -0.008) * safeDt, 0.45, 0.98);
      ch.energy = THREE.MathUtils.clamp(ch.energy + (ch.activeAnim === "walk" ? -0.006 : 0.004) * safeDt, 0.52, 0.96);
    }
    this.croft.isWheelSpinning = wheelSpinning;

    const sel = this.getSelectedCharacter();
    this.selectionRing.position.set(sel.root.position.x, sel.root.position.y + 0.07, sel.root.position.z);
    const pulse = 1 + Math.sin(this.elapsed * 3.6) * 0.06;
    this.selectionRing.scale.set(pulse, pulse, 1);

    if (this.destRipple.visible) {
      this.destRippleAge += safeDt;
      const t = this.destRippleAge / 1.1;
      if (t >= 1) this.destRipple.visible = false;
      else {
        const s = 0.7 + t * 1.9;
        this.destRipple.scale.set(s, s, 1);
        (this.destRipple.material as THREE.MeshBasicMaterial).opacity = (1 - t) * 0.85;
      }
    }

    for (const m of this.mistSprites) {
      m.sprite.position.x = m.baseX + Math.sin(this.elapsed * m.speed + m.phase) * 2.4;
    }
    (this.waterMesh.material as THREE.MeshStandardMaterial).roughness = 0.16 + Math.sin(this.elapsed * 1.9) * 0.04;
    this.renderer.render(this.scene, this.camera);
  }

  public getPerfStats(): ScenePerfStats {
    return {
      calls: this.renderer.info.render.calls,
      triangles: this.renderer.info.render.triangles,
      geometries: this.renderer.info.memory.geometries,
      textures: this.renderer.info.memory.textures,
      dpr: this.renderer.getPixelRatio(),
      width: this.renderer.domElement.width,
      height: this.renderer.domElement.height,
    };
  }

  private startLoop(): void {
    this.lastTs = performance.now();
    const tick = (now: number) => {
      this.rafId = requestAnimationFrame(tick);
      const dt = (now - this.lastTs) / 1000;
      this.lastTs = now;
      this.step(dt);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  private handleResize = (): void => {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / Math.max(1, h);
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  };

  public dispose(): void {
    if (this.rafId !== null) cancelAnimationFrame(this.rafId);
    window.removeEventListener("resize", this.handleResize);
    this.dioramaCam.detach();
    this.renderer.dispose();
  }
}