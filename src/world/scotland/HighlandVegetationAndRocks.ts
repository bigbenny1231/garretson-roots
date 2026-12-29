import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import type { KilmartinTerrain } from "./KilmartinTerrain";
import type { ColliderBox } from "./HighlandCroft";

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Ghost-of-Tsushima inspired Highland sedge & moorland grass tussock:
 * 9 arched 3-segment curved blades radiating from a 24cm clump so every instance
 * reads as a lush, natural Scottish tussock rather than sparse stiff triangles.
 */
function createHighlandTuftGeometry(): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  let vIdx = 0;

  // 7 slender arched 2-segment Highland sedge blades (21 tris/tuft) — wispy natural silhouette up close
  const bladeCount = 7;
  for (let b = 0; b < bladeCount; b++) {
    const angle = (b / bladeCount) * Math.PI * 2.0 + (b % 2) * 0.29;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const w = 0.026 + (b % 2) * 0.008;
    const h = 0.34 + (b % 3) * 0.11;
    const lean = 0.18 + (b % 3) * 0.065;
    const rad = b === 0 ? 0.015 : 0.08 + (b % 3) * 0.045;
    const ox = Math.cos(b * 2.39996) * rad;
    const oz = Math.sin(b * 2.39996) * rad;

    const pts: Array<[number, number, number, number, number]> = [
      [-w * cos + ox, 0, -w * sin + oz, 0, 0],
      [w * cos + ox, 0, w * sin + oz, 1, 0],
      [-w * 0.52 * cos + ox + lean * 0.36 * sin, h * 0.52, -w * 0.52 * sin + oz + lean * 0.36 * cos, 0, 0.52],
      [w * 0.52 * cos + ox + lean * 0.36 * sin, h * 0.52, w * 0.52 * sin + oz + lean * 0.36 * cos, 1, 0.52],
      [ox + lean * sin, h, oz + lean * cos, 0.5, 1.0],
    ];
    for (const pt of pts) {
      positions.push(pt[0], pt[1], pt[2]);
      normals.push(sin * 0.45, 0.89, cos * 0.45);
      uvs.push(pt[3], pt[4]);
    }
    indices.push(vIdx, vIdx + 1, vIdx + 2, vIdx + 1, vIdx + 3, vIdx + 2);
    indices.push(vIdx + 2, vIdx + 3, vIdx + 4);
    vIdx += 5;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

/**
 * Organic Highland purple heather & russet bracken shrub:
 * 7 crossed arched feathery floral sprigs (21 tris/clump) — zero faceted pyramids,
 * reads as genuine low flowering moorland heather bushes with woody bases and soft purple blossom tips.
 */
function createHeatherClumpGeometry(): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  let vIdx = 0;

  const sprigCount = 7;
  for (let b = 0; b < sprigCount; b++) {
    const angle = (b / sprigCount) * Math.PI * 2.0 + (b % 2) * 0.37;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const w = 0.055 + (b % 2) * 0.018;
    const h = 0.24 + (b % 3) * 0.075;
    const lean = 0.16 + (b % 2) * 0.08;
    const rad = b === 0 ? 0.02 : 0.09 + (b % 3) * 0.055;
    const ox = Math.cos(b * 2.39996) * rad;
    const oz = Math.sin(b * 2.39996) * rad;

    const pts: Array<[number, number, number, number, number]> = [
      [-w * 0.65 * cos + ox, 0, -w * 0.65 * sin + oz, 0, 0],
      [w * 0.65 * cos + ox, 0, w * 0.65 * sin + oz, 1, 0],
      [-w * cos + ox + lean * 0.42 * sin, h * 0.56, -w * sin + oz + lean * 0.42 * cos, 0, 0.56],
      [w * cos + ox + lean * 0.42 * sin, h * 0.56, w * sin + oz + lean * 0.42 * cos, 1, 0.56],
      [ox + lean * sin, h, oz + lean * cos, 0.5, 1.0],
    ];
    for (const pt of pts) {
      positions.push(pt[0], pt[1], pt[2]);
      normals.push(sin * 0.5, 0.86, cos * 0.5);
      uvs.push(pt[3], pt[4]);
    }
    indices.push(vIdx, vIdx + 1, vIdx + 2, vIdx + 1, vIdx + 3, vIdx + 2);
    indices.push(vIdx + 2, vIdx + 3, vIdx + 4);
    vIdx += 5;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

/** Normalize a GLB scene so its horizontal center is (0,0) and bottom sits at y = sinkOffset */
function normalizeAndStyleFalObject(
  scene: THREE.Object3D,
  uniformScale: number,
  sinkY = -0.05,
  roughMin = 0.78
): THREE.Group {
  const holder = new THREE.Group();
  scene.scale.setScalar(uniformScale);
  scene.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(scene);
  const c = box.getCenter(new THREE.Vector3());
  scene.position.x -= c.x;
  scene.position.z -= c.z;
  scene.position.y -= box.min.y - sinkY;
  scene.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) {
      const m = o as THREE.Mesh;
      m.castShadow = true;
      m.receiveShadow = true;
      const mats = Array.isArray(m.material) ? m.material : [m.material];
      for (const mat of mats) {
        if (mat && "roughness" in mat) {
          const std = mat as THREE.MeshStandardMaterial;
          std.roughness = Math.max(roughMin, std.roughness ?? 0.85);
          std.envMapIntensity = 0.55;
        }
      }
    }
  });
  holder.add(scene);
  return holder;
}

export class HighlandVegetationAndRocks {
  public readonly group = new THREE.Group();
  public readonly colliders: ColliderBox[] = [];
  public readonly cameraOccluders: THREE.Object3D[] = [];
  public readonly standingStonesCenter = new THREE.Vector3(-24, 0, -30);

  private terrain: KilmartinTerrain;
  private grassMesh: THREE.InstancedMesh | null = null;
  private grassMat: THREE.ShaderMaterial | null = null;
  private heatherMesh: THREE.InstancedMesh | null = null;
  private heatherMat: THREE.ShaderMaterial | null = null;
  private canopyMats: THREE.ShaderMaterial[] = [];
  private grassCount = 14000;
  private grassRadius = 36;
  private heatherCount = 1800;
  private grassOffsets!: Float32Array;
  private heatherOffsets!: Float32Array;
  private lastSnapX = 1e9;
  private lastSnapZ = 1e9;
  private dummy = new THREE.Object3D();

  constructor(
    terrain: KilmartinTerrain,
    grassCount: number,
    grassRadius: number,
    maxAniso: number,
    heatherCount = 1800
  ) {
    this.terrain = terrain;
    this.grassCount = grassCount;
    this.grassRadius = grassRadius;
    this.heatherCount = heatherCount;
    this.group.name = "HighlandVegetationAndRocks";

    this.buildCameraFollowingGrass();
    this.buildCameraFollowingHeather();
    this.build3DHighlandTrees(maxAniso);
  }

  /** Load photoreal fal standing stones, instanced fal dry-stone dykes, rowing boat, and Poly Haven rocks/ferns */
  public async loadAssets(): Promise<void> {
    await Promise.all([
      this.loadFalStandingStones(),
      this.loadFalDryStoneDykes(),
      this.loadFalRowingBoat(),
    ]);
    void this.loadScannedRocksAndFerns();
  }

  private buildCameraFollowingGrass() {
    const geo = createHighlandTuftGeometry();
    this.grassMat = new THREE.ShaderMaterial({
      side: THREE.DoubleSide,
      uniforms: {
        uTime: { value: 0 },
        uSunDir: { value: new THREE.Vector3(-0.68, 0.22, -0.69).normalize() },
        uFogColor: { value: new THREE.Color("#8a959e") },
        uSeaLevel: { value: this.terrain.meta.seaLevel },
        uFadeRadius: { value: this.grassRadius },
        uFocusPos: { value: new THREE.Vector3() },
      },
      vertexShader: [
        "uniform float uTime;",
        "uniform float uFadeRadius;",
        "uniform vec3 uFocusPos;",
        "varying vec2 vUv;",
        "varying vec3 vColor;",
        "varying vec3 vWorldPos;",
        "varying vec3 vWorldNormal;",
        "void main() {",
        "  vUv = uv;",
        "  #ifdef USE_INSTANCING_COLOR",
        "    vColor = instanceColor;",
        "  #else",
        "    vColor = vec3(0.24, 0.22, 0.10);",
        "  #endif",
        "  vec4 worldBase = modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);",
        "  float distFocus = length(worldBase.xz - uFocusPos.xz);",
        "  float lodScale = 1.0 - smoothstep(uFadeRadius * 0.68, uFadeRadius * 0.98, distFocus);",
        "  vec3 pos = position * vec3(1.0, max(0.001, lodScale), 1.0);",
        "  // Coherent 2-octave Highland wind wave traveling across world XZ",
        "  float swayMask = uv.y * uv.y;",
        "  float gustWave = sin(uTime * 1.85 + worldBase.x * 0.22 + worldBase.z * 0.16) * 0.19;",
        "  float gustPulse = sin(uTime * 0.75 + worldBase.x * 0.08 - worldBase.z * 0.11) * 0.10 + 0.06;",
        "  float flutter = sin(uTime * 4.4 + worldBase.x * 1.15 + worldBase.z * 0.95) * 0.042;",
        "  float bend = (gustWave + gustPulse + flutter) * swayMask;",
        "  pos.x += bend;",
        "  pos.z += bend * 0.58;",
        "  pos.y -= abs(bend) * 0.26 * swayMask;",
        "  vec4 wp = modelMatrix * instanceMatrix * vec4(pos, 1.0);",
        "  vWorldPos = wp.xyz;",
        "  vWorldNormal = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * normal);",
        "  gl_Position = projectionMatrix * viewMatrix * wp;",
        "}",
      ].join("\n"),
      fragmentShader: [
        "uniform vec3 uSunDir;",
        "uniform vec3 uFogColor;",
        "uniform float uSeaLevel;",
        "varying vec2 vUv;",
        "varying vec3 vColor;",
        "varying vec3 vWorldPos;",
        "varying vec3 vWorldNormal;",
        "void main() {",
        "  vec3 N = normalize(vWorldNormal);",
        "  vec3 V = normalize(cameraPosition - vWorldPos);",
        "  // Deep peat-matched root AO + directional Highland overcast lighting",
        "  float ao = mix(0.26, 1.12, smoothstep(0.0, 0.88, vUv.y));",
        "  float ndl = max(dot(N, uSunDir), 0.0) * 0.65 + 0.35;",
        "  vec3 col = vColor * ao * (0.68 + ndl * 0.56);",
        "  // Ghost-of-Tsushima warm low-sun tip translucency / subsurface scatter",
        "  float backlit = pow(clamp(dot(V, -uSunDir), 0.0, 1.0), 3.0);",
        "  float tipMask = pow(vUv.y, 1.9);",
        "  col += vec3(0.46, 0.34, 0.16) * backlit * tipMask * 0.52;",
        "  col += vec3(0.11, 0.09, 0.045) * tipMask * ndl;",
        "  // Matched Highland height + distance haze",
        "  float fDist = length(cameraPosition - vWorldPos);",
        "  float heightFactor = exp(-max(0.0, vWorldPos.y - uSeaLevel) * 0.022);",
        "  float valleyMist = (1.0 - exp(-fDist * 0.0022)) * (0.45 + 0.55 * heightFactor);",
        "  float distHaze = 1.0 - exp(-pow(fDist * 0.00145, 1.65));",
        "  float totalFog = clamp(max(valleyMist * 0.72, distHaze), 0.0, 0.95);",
        "  float sunScatter = pow(max(dot(-V, uSunDir), 0.0), 4.0) * 0.28;",
        "  vec3 fogCol = mix(uFogColor, vec3(0.92, 0.84, 0.70), sunScatter * totalFog);",
        "  col = mix(col, fogCol, totalFog);",
        "  gl_FragColor = vec4(col, 1.0);",
        "  #include <tonemapping_fragment>",
        "  #include <colorspace_fragment>",
        "}",
      ].join("\n"),
    });

    this.grassMesh = new THREE.InstancedMesh(geo, this.grassMat, this.grassCount);
    this.grassMesh.frustumCulled = false;
    this.grassMesh.name = "HighlandGrassAndSedge";

    const rand = mulberry32(1841);
    this.grassOffsets = new Float32Array(this.grassCount * 5);
    const col = new THREE.Color();

    // Rich Scottish moorland palette matching scene_scotland.jpg:
    // golden-russet sedge, olive-moss grass, weathered ochre stalks, dark bracken tips
    const palette = [
      new THREE.Color("#5a4c28"), // warm Highland golden-ochre sedge
      new THREE.Color("#494a24"), // moody olive moor grass
      new THREE.Color("#684e2b"), // russet deer-grass
      new THREE.Color("#3c4323"), // deep wet moss grass
      new THREE.Color("#735a32"), // sun-bleached straw sedge
      new THREE.Color("#4c3a25"), // dark peat-stalk bracken
    ];

    for (let i = 0; i < this.grassCount; i++) {
      // 70% packed densely within the inner 18m around the player, 30% fading smoothly out
      const isInner = i < this.grassCount * 0.70;
      const innerR = Math.min(18.5, this.grassRadius * 0.54);
      const rMin = isInner ? 0.25 : innerR * 0.88;
      const rMax = isInner ? innerR : this.grassRadius;
      const r = Math.sqrt(rand()) * (rMax - rMin) + rMin;
      const a = rand() * Math.PI * 2;
      const rx = Math.cos(a) * r;
      const rz = Math.sin(a) * r;
      const sc = isInner ? 0.76 + rand() * 0.72 : 1.0 + rand() * 0.88;
      const rotY = rand() * Math.PI * 2;
      const hash = rand();

      this.grassOffsets[i * 5] = rx;
      this.grassOffsets[i * 5 + 1] = rz;
      this.grassOffsets[i * 5 + 2] = sc;
      this.grassOffsets[i * 5 + 3] = rotY;
      this.grassOffsets[i * 5 + 4] = hash;

      const base = palette[Math.floor(rand() * palette.length)];
      col.copy(base);
      col.offsetHSL((rand() - 0.5) * 0.03, (rand() - 0.5) * 0.08, (rand() - 0.5) * 0.06);
      this.grassMesh.setColorAt(i, col);
    }
    if (this.grassMesh.instanceColor) this.grassMesh.instanceColor.needsUpdate = true;
    this.group.add(this.grassMesh);
  }

  /** Second single-draw-call InstancedMesh: dense purple Highland heather & russet bracken mounds */
  private buildCameraFollowingHeather() {
    const geo = createHeatherClumpGeometry();
    this.heatherMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uSunDir: { value: new THREE.Vector3(-0.68, 0.22, -0.69).normalize() },
        uFogColor: { value: new THREE.Color("#8a959e") },
        uSeaLevel: { value: this.terrain.meta.seaLevel },
        uFadeRadius: { value: this.grassRadius * 1.1 },
        uFocusPos: { value: new THREE.Vector3() },
      },
      vertexShader: [
        "uniform float uTime;",
        "uniform float uFadeRadius;",
        "uniform vec3 uFocusPos;",
        "varying vec2 vUv;",
        "varying vec3 vColor;",
        "varying vec3 vWorldPos;",
        "varying vec3 vWorldNormal;",
        "void main() {",
        "  vUv = uv;",
        "  #ifdef USE_INSTANCING_COLOR",
        "    vColor = instanceColor;",
        "  #else",
        "    vColor = vec3(0.28, 0.16, 0.25);",
        "  #endif",
        "  vec4 worldBase = modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);",
        "  float distFocus = length(worldBase.xz - uFocusPos.xz);",
        "  float lodScale = 1.0 - smoothstep(uFadeRadius * 0.72, uFadeRadius * 0.98, distFocus);",
        "  vec3 pos = position * max(0.001, lodScale);",
        "  // Subtle shrub shudder in the Highland breeze",
        "  float sway = sin(uTime * 1.6 + worldBase.x * 0.3 + worldBase.z * 0.2) * 0.025 * uv.y;",
        "  pos.x += sway;",
        "  pos.z += sway * 0.6;",
        "  vec4 wp = modelMatrix * instanceMatrix * vec4(pos, 1.0);",
        "  vWorldPos = wp.xyz;",
        "  vWorldNormal = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * normal);",
        "  gl_Position = projectionMatrix * viewMatrix * wp;",
        "}",
      ].join("\n"),
      fragmentShader: [
        "uniform vec3 uSunDir;",
        "uniform vec3 uFogColor;",
        "uniform float uSeaLevel;",
        "varying vec2 vUv;",
        "varying vec3 vColor;",
        "varying vec3 vWorldPos;",
        "varying vec3 vWorldNormal;",
        "void main() {",
        "  vec3 N = normalize(vWorldNormal);",
        "  vec3 V = normalize(cameraPosition - vWorldPos);",
        "  // Micro-blossom speckle so heather clumps read as fine flowering twigs, not smooth spheres",
        "  float speck = fract(sin(dot(floor(vWorldPos.xz * 26.0), vec2(127.1, 311.7))) * 43758.5453);",
        "  float ao = mix(0.24, 1.05, smoothstep(0.0, 0.9, vUv.y));",
        "  float ndl = max(dot(N, uSunDir), 0.0) * 0.72 + 0.28;",
        "  // Dusty purple-plum heather flowers on top crown, woody dark stems underneath",
        "  vec3 woodyBase = vec3(0.11, 0.085, 0.065);",
        "  vec3 col = mix(woodyBase, vColor * (0.78 + speck * 0.48), smoothstep(0.15, 0.68, vUv.y));",
        "  col *= ao * (0.62 + ndl * 0.62);",
        "  float rim = pow(1.0 - max(dot(N, V), 0.0), 2.5) * max(dot(N, uSunDir), 0.0);",
        "  col += vec3(0.28, 0.20, 0.24) * rim * 0.35;",
        "  float fDist = length(cameraPosition - vWorldPos);",
        "  float heightFactor = exp(-max(0.0, vWorldPos.y - uSeaLevel) * 0.022);",
        "  float valleyMist = (1.0 - exp(-fDist * 0.0022)) * (0.45 + 0.55 * heightFactor);",
        "  float distHaze = 1.0 - exp(-pow(fDist * 0.00145, 1.65));",
        "  float totalFog = clamp(max(valleyMist * 0.72, distHaze), 0.0, 0.95);",
        "  float sunScatter = pow(max(dot(-V, uSunDir), 0.0), 4.0) * 0.28;",
        "  vec3 fogCol = mix(uFogColor, vec3(0.92, 0.84, 0.70), sunScatter * totalFog);",
        "  col = mix(col, fogCol, totalFog);",
        "  gl_FragColor = vec4(col, 1.0);",
        "  #include <tonemapping_fragment>",
        "  #include <colorspace_fragment>",
        "}",
      ].join("\n"),
    });

    this.heatherMesh = new THREE.InstancedMesh(geo, this.heatherMat, this.heatherCount);
    this.heatherMesh.frustumCulled = false;
    this.heatherMesh.name = "HighlandHeatherAndBracken";

    const rand = mulberry32(1847);
    this.heatherOffsets = new Float32Array(this.heatherCount * 5);
    const col = new THREE.Color();

    // Signature scene_scotland.jpg foreground heather & russet bracken tones
    const heatherPalette = [
      new THREE.Color("#5c3a4e"), // dusty Scottish heather mauve
      new THREE.Color("#4d3042"), // deep bell-heather plum
      new THREE.Color("#6b4558"), // pale lilac moor heather
      new THREE.Color("#593a24"), // russet autumn bracken
      new THREE.Color("#3b4024"), // mossy bilberry shrub
    ];

    const maxR = this.grassRadius * 1.1;
    for (let i = 0; i < this.heatherCount; i++) {
      const isInner = i < this.heatherCount * 0.62;
      const rMin = isInner ? 1.2 : maxR * 0.42;
      const rMax = isInner ? maxR * 0.48 : maxR;
      const r = Math.sqrt(rand()) * (rMax - rMin) + rMin;
      const a = rand() * Math.PI * 2;
      this.heatherOffsets[i * 5] = Math.cos(a) * r;
      this.heatherOffsets[i * 5 + 1] = Math.sin(a) * r;
      this.heatherOffsets[i * 5 + 2] = 0.72 + rand() * 0.95;
      this.heatherOffsets[i * 5 + 3] = rand() * Math.PI * 2;
      this.heatherOffsets[i * 5 + 4] = rand();

      const base = heatherPalette[Math.floor(rand() * heatherPalette.length)];
      col.copy(base);
      col.offsetHSL((rand() - 0.5) * 0.025, (rand() - 0.5) * 0.08, (rand() - 0.5) * 0.05);
      this.heatherMesh.setColorAt(i, col);
    }
    if (this.heatherMesh.instanceColor) this.heatherMesh.instanceColor.needsUpdate = true;
    this.group.add(this.heatherMesh);
  }

  public updateGrassAround(px: number, pz: number, elapsed: number) {
    if (this.grassMat) {
      this.grassMat.uniforms.uTime.value = elapsed;
      this.grassMat.uniforms.uFocusPos.value.set(px, 0, pz);
    }
    if (this.heatherMat) {
      this.heatherMat.uniforms.uTime.value = elapsed;
      this.heatherMat.uniforms.uFocusPos.value.set(px, 0, pz);
    }
    for (const cm of this.canopyMats) {
      cm.uniforms.uTime.value = elapsed;
    }

    const snap = 2.0;
    const sx = Math.round(px / snap) * snap;
    const sz = Math.round(pz / snap) * snap;
    if (sx === this.lastSnapX && sz === this.lastSnapZ) return;
    this.lastSnapX = sx;
    this.lastSnapZ = sz;

    const sea = this.terrain.meta.seaLevel;

    if (this.grassMesh) {
      for (let i = 0; i < this.grassCount; i++) {
        const wx = sx + this.grassOffsets[i * 5];
        const wz = sz + this.grassOffsets[i * 5 + 1];
        const sc = this.grassOffsets[i * 5 + 2];
        const rotY = this.grassOffsets[i * 5 + 3];
        const hash = this.grassOffsets[i * 5 + 4];

        const inCroft = Math.abs(wx) < 3.9 && wz > -17.8 && wz < -10.3;
        const y = this.terrain.getHeightAt(wx, wz);
        const pathW = this.terrain.getFootpathWeight(wx, wz);
        // Organic feathered footpath edge: dense grass right up to the worn track, sparse tufts on shoulders
        const pathClear = pathW > 0.78 || (pathW > 0.42 && hash < pathW * 0.95);
        if (inCroft || y < sea + 0.85 || pathClear) {
          this.dummy.position.set(wx, y - 5, wz);
          this.dummy.scale.set(0.001, 0.001, 0.001);
        } else {
          const shoulderShrink = pathW > 0.15 ? 1.0 - pathW * 0.55 : 1.0;
          const heightVar = 0.82 + Math.sin(wx * 0.31 + wz * 0.27) * 0.24;
          this.dummy.position.set(wx, y - 0.03, wz);
          this.dummy.rotation.set(0, rotY, 0);
          this.dummy.scale.set(sc * shoulderShrink, sc * heightVar * shoulderShrink, sc * shoulderShrink);
        }
        this.dummy.updateMatrix();
        this.grassMesh.setMatrixAt(i, this.dummy.matrix);
      }
      this.grassMesh.instanceMatrix.needsUpdate = true;
    }

    if (this.heatherMesh) {
      for (let i = 0; i < this.heatherCount; i++) {
        const wx = sx + this.heatherOffsets[i * 5];
        const wz = sz + this.heatherOffsets[i * 5 + 1];
        const sc = this.heatherOffsets[i * 5 + 2];
        const rotY = this.heatherOffsets[i * 5 + 3];
        const hash = this.heatherOffsets[i * 5 + 4];

        const inCroft = Math.abs(wx) < 5.0 && wz > -18.8 && wz < -9.2;
        const y = this.terrain.getHeightAt(wx, wz);
        const pathW = this.terrain.getFootpathWeight(wx, wz);
        // Cluster heather naturally in hillside moor patches rather than uniformly
        const cluster = Math.sin(wx * 0.13 + wz * 0.09) * Math.cos(wx * 0.07 - wz * 0.15);
        if (inCroft || y < sea + 1.3 || pathW > 0.22 || cluster + (hash - 0.5) * 0.65 < -0.18) {
          this.dummy.position.set(wx, y - 6, wz);
          this.dummy.scale.set(0.001, 0.001, 0.001);
        } else {
          this.dummy.position.set(wx, y - 0.04, wz);
          this.dummy.rotation.set(0, rotY, 0);
          this.dummy.scale.set(sc * 1.15, sc * (0.75 + hash * 0.45), sc * 1.15);
        }
        this.dummy.updateMatrix();
        this.heatherMesh.setMatrixAt(i, this.dummy.matrix);
      }
      this.heatherMesh.instanceMatrix.needsUpdate = true;
    }
  }

  /** Photoreal fal.ai Kilmartin Glen Standing Stones alignment */
  private async loadFalStandingStones() {
    const loader = new GLTFLoader();
    const [s1, s2, s3] = await Promise.allSettled([
      loader.loadAsync("media/fal/standing_stone_1.glb"),
      loader.loadAsync("media/fal/standing_stone_2.glb"),
      loader.loadAsync("media/fal/standing_stone_3.glb"),
    ]);

    const cx = this.standingStonesCenter.x;
    const cz = this.standingStonesCenter.z;

    const specs: Array<{
      res: PromiseSettledResult<{ scene: THREE.Group }>;
      dx: number;
      dz: number;
      scale: number;
      ry: number;
      tilt: number;
      clone?: boolean;
    }> = [
      { res: s1, dx: 0.0, dz: 0.0, scale: 2.95, ry: 0.35, tilt: 0.04 },
      { res: s2, dx: -4.4, dz: -2.6, scale: 2.68, ry: 0.65, tilt: -0.06 },
      { res: s3, dx: 4.5, dz: 2.0, scale: 2.40, ry: -0.25, tilt: 0.05 },
      { res: s2, dx: -2.5, dz: 4.8, scale: 2.10, ry: 1.95, tilt: -0.04, clone: true },
      { res: s3, dx: 3.4, dz: -4.8, scale: 2.15, ry: -1.4, tilt: 0.06, clone: true },
    ];

    for (const sp of specs) {
      if (sp.res.status !== "fulfilled") continue;
      const src = sp.clone ? sp.res.value.scene.clone(true) : sp.res.value.scene;
      const holder = normalizeAndStyleFalObject(src, sp.scale, -0.18, 0.85);
      const wx = cx + sp.dx;
      const wz = cz + sp.dz;
      const wy = this.terrain.getHeightAt(wx, wz);
      holder.position.set(wx, wy, wz);
      holder.rotation.set(sp.tilt, sp.ry, sp.tilt * 0.5);
      this.group.add(holder);
      this.cameraOccluders.push(holder);
      this.colliders.push({ minX: wx - 0.72, maxX: wx + 0.72, minZ: wz - 0.72, maxZ: wz + 0.72 });
    }
  }

  /** Instanced photoreal fal.ai dry_stone_dyke.glb sections along croft enclosure & hillside */
  private async loadFalDryStoneDykes() {
    const loader = new GLTFLoader();
    try {
      const gltf = await loader.loadAsync("media/fal/dry_stone_dyke.glb");
      const root = gltf.scene;
      root.scale.setScalar(3.132);
      root.updateMatrixWorld(true);

      let mesh: THREE.Mesh | null = null;
      root.traverse((o) => {
        if (!mesh && (o as THREE.Mesh).isMesh) mesh = o as THREE.Mesh;
      });
      if (!mesh) return;

      const bakedGeo = (mesh as THREE.Mesh).geometry.clone();
      bakedGeo.applyMatrix4((mesh as THREE.Mesh).matrixWorld);
      bakedGeo.computeBoundingBox();
      const bb = bakedGeo.boundingBox!;
      const c = bb.getCenter(new THREE.Vector3());
      bakedGeo.translate(-c.x, -bb.min.y - 0.08, -c.z);
      bakedGeo.computeBoundingBox();
      const sectionLen = Math.max(2.4, (bakedGeo.boundingBox!.max.x - bakedGeo.boundingBox!.min.x) * 0.87);

      const mat = (mesh as THREE.Mesh).material;
      const mats = Array.isArray(mat) ? mat : [mat];
      for (const m of mats) {
        if (m && "roughness" in m) {
          const std = m as THREE.MeshStandardMaterial;
          std.roughness = Math.max(0.84, std.roughness ?? 0.9);
          std.envMapIntensity = 0.5;
        }
      }

      const dykeRuns: Array<[number, number, number, number]> = [
        [4.8, -8.8, 12.2, -9.8],
        [12.2, -9.8, 13.6, -18.5],
        [-6.5, -9.0, -14.8, -2.5],
        [-14.8, -2.5, -24.5, 4.0],
        [-10.5, -21.5, 11.5, -22.2],
      ];

      const matrices: THREE.Matrix4[] = [];
      const dummy = new THREE.Object3D();

      for (const [x0, z0, x1, z1] of dykeRuns) {
        const len = Math.hypot(x1 - x0, z1 - z0);
        const count = Math.max(1, Math.round(len / sectionLen));
        const dx = (x1 - x0) / count;
        const dz = (z1 - z0) / count;
        const yaw = Math.atan2(-dz, dx);

        for (let i = 0; i < count; i++) {
          const wx = x0 + dx * (i + 0.5);
          const wz = z0 + dz * (i + 0.5);
          const wy = this.terrain.getHeightAt(wx, wz);
          const hPrev = this.terrain.getHeightAt(wx - dx * 0.45, wz - dz * 0.45);
          const hNext = this.terrain.getHeightAt(wx + dx * 0.45, wz + dz * 0.45);
          const slopeRoll = Math.atan2(hNext - hPrev, Math.hypot(dx * 0.9, dz * 0.9));

          dummy.position.set(wx, wy - 0.04, wz);
          dummy.rotation.set(0, yaw, slopeRoll);
          dummy.scale.set(1.02, 1.0, 1.0);
          dummy.updateMatrix();
          matrices.push(dummy.matrix.clone());

          for (const f of [-0.25, 0.25]) {
            const cx = wx + dx * f;
            const cz = wz + dz * f;
            this.colliders.push({ minX: cx - 0.65, maxX: cx + 0.65, minZ: cz - 0.65, maxZ: cz + 0.65 });
          }
        }
      }

      const inst = new THREE.InstancedMesh(bakedGeo, mat, matrices.length);
      inst.castShadow = true;
      inst.receiveShadow = true;
      inst.name = "FalDryStoneDykes";
      matrices.forEach((m, idx) => inst.setMatrixAt(idx, m));
      inst.instanceMatrix.needsUpdate = true;
      this.group.add(inst);
      this.cameraOccluders.push(inst);
    } catch {
      // non-fatal
    }
  }

  /** Photoreal fal.ai wooden rowing boat pulled onto the loch shingle shore */
  private async loadFalRowingBoat() {
    const loader = new GLTFLoader();
    try {
      const gltf = await loader.loadAsync("media/fal/rowing_boat.glb");
      const holder = normalizeAndStyleFalObject(gltf.scene, 3.584, -0.05, 0.8);

      let shoreX = -114;
      const shoreZ = 2.0;
      for (let x = -70; x >= -160; x -= 1.5) {
        const h = this.terrain.getHeightAt(x, shoreZ);
        if (h <= this.terrain.meta.seaLevel + 0.28) {
          shoreX = x + 1.2;
          break;
        }
      }
      const wy = Math.max(this.terrain.meta.seaLevel + 0.04, this.terrain.getHeightAt(shoreX, shoreZ));
      holder.position.set(shoreX, wy, shoreZ);
      holder.rotation.set(0.06, 1.35, -0.04);
      holder.name = "FalRowingBoat";
      this.group.add(holder);
      this.colliders.push({ minX: shoreX - 2.0, maxX: shoreX + 2.0, minZ: shoreZ - 1.2, maxZ: shoreZ + 1.2 });
    } catch {
      // non-fatal
    }
  }

  /**
   * True 3D wind-sculpted Highland Scots pines & gnarled downy birches (NO 2D card cutouts!).
   * 1841 Argyll coastal moorland was mostly open windswept heather, so only 6 sparse, gnarled 3D
   * trees sit in sheltered hollows well back from the croft vista.
   */
  private build3DHighlandTrees(maxAniso: number) {
    const loader = new THREE.TextureLoader();
    const barkDiff = loader.load("media/textures/brown_planks_03_diff.jpg");
    const barkNor = loader.load("media/textures/brown_planks_03_nor.jpg");
    barkDiff.colorSpace = THREE.SRGBColorSpace;
    barkDiff.wrapS = barkDiff.wrapT = THREE.RepeatWrapping;
    barkNor.wrapS = barkNor.wrapT = THREE.RepeatWrapping;
    barkDiff.anisotropy = Math.min(8, maxAniso);

    const pineBarkMat = new THREE.MeshStandardMaterial({
      map: barkDiff,
      normalMap: barkNor,
      normalScale: new THREE.Vector2(1.1, 1.1),
      color: "#523d2d",
      roughness: 0.95,
    });
    const birchBarkMat = new THREE.MeshStandardMaterial({
      map: barkDiff,
      normalMap: barkNor,
      color: "#9a9588",
      roughness: 0.88,
    });

    const makeCanopyMat = (baseHex: string, tipHex: string) => {
      const m = new THREE.ShaderMaterial({
        uniforms: {
          uTime: { value: 0 },
          uSunDir: { value: new THREE.Vector3(-0.68, 0.22, -0.69).normalize() },
          uBaseColor: { value: new THREE.Color(baseHex) },
          uTipColor: { value: new THREE.Color(tipHex) },
          uFogColor: { value: new THREE.Color("#8a959e") },
          uSeaLevel: { value: this.terrain.meta.seaLevel },
        },
        vertexShader: [
          "uniform float uTime;",
          "varying vec3 vWorldPos;",
          "varying vec3 vWorldNormal;",
          "varying float vHeight;",
          "void main() {",
          "  vHeight = clamp(position.y * 0.5 + 0.5, 0.0, 1.0);",
          "  vec4 wp = modelMatrix * vec4(position, 1.0);",
          "  float sway = sin(uTime * 1.45 + wp.x * 0.25 + wp.z * 0.2) * 0.075 * vHeight;",
          "  wp.x += sway;",
          "  wp.z += sway * 0.5;",
          "  vWorldPos = wp.xyz;",
          "  vWorldNormal = normalize(mat3(modelMatrix) * normal);",
          "  gl_Position = projectionMatrix * viewMatrix * wp;",
          "}",
        ].join("\n"),
        fragmentShader: [
          "uniform vec3 uSunDir;",
          "uniform vec3 uBaseColor;",
          "uniform vec3 uTipColor;",
          "uniform vec3 uFogColor;",
          "uniform float uSeaLevel;",
          "varying vec3 vWorldPos;",
          "varying vec3 vWorldNormal;",
          "varying float vHeight;",
          "float hash31(vec3 p){ return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }",
          "void main() {",
          "  vec3 N = normalize(vWorldNormal);",
          "  vec3 V = normalize(cameraPosition - vWorldPos);",
          "  float needleGrain = hash31(floor(vWorldPos * 14.0));",
          "  float ndl = max(dot(N, uSunDir), 0.0);",
          "  float ao = mix(0.32, 1.05, vHeight);",
          "  vec3 col = mix(uBaseColor, uTipColor, clamp(vHeight * 0.65 + ndl * 0.45, 0.0, 1.0));",
          "  col *= (0.78 + needleGrain * 0.36) * ao * (0.48 + ndl * 0.72);",
          "  float backlit = pow(clamp(dot(V, -uSunDir), 0.0, 1.0), 3.0) * vHeight;",
          "  col += uTipColor * backlit * 0.32;",
          "  float fDist = length(cameraPosition - vWorldPos);",
          "  float heightFactor = exp(-max(0.0, vWorldPos.y - uSeaLevel) * 0.022);",
          "  float valleyMist = (1.0 - exp(-fDist * 0.0022)) * (0.45 + 0.55 * heightFactor);",
          "  float distHaze = 1.0 - exp(-pow(fDist * 0.00145, 1.65));",
          "  float totalFog = clamp(max(valleyMist * 0.72, distHaze), 0.0, 0.95);",
          "  col = mix(col, uFogColor, totalFog);",
          "  gl_FragColor = vec4(col, 1.0);",
          "  #include <tonemapping_fragment>",
          "  #include <colorspace_fragment>",
          "}",
        ].join("\n"),
      });
      this.canopyMats.push(m);
      return m;
    };

    const pineCanopyMat = makeCanopyMat("#1d2b1d", "#3d4d2c");
    const birchCanopyMat = makeCanopyMat("#3f4421", "#786932");

    // Organic displaced 3D bough-cluster geometry (zero flat cards!)
    const makeBoughGeo = (seed: number) => {
      const g = new THREE.IcosahedronGeometry(1.0, 2);
      const pos = g.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i);
        const y = pos.getY(i);
        const z = pos.getZ(i);
        const n =
          1.0 +
          0.26 * Math.sin(x * 3.8 + seed) * Math.cos(z * 3.4 - seed) +
          0.14 * Math.sin(y * 6.2 + x * 4.1);
        // Flatten vertically like a windswept Scottish pine/birch bough crown
        pos.setXYZ(i, x * n * 1.35, y * n * 0.58, z * n * 1.2);
      }
      g.computeVertexNormals();
      return g;
    };
    const boughGeoA = makeBoughGeo(1.7);
    const boughGeoB = makeBoughGeo(4.3);

    // Sparse, period-plausible placement in sheltered distant hollows (>42m from croft & spawn)
    const treeSpecs: Array<[number, number, number, "pine" | "birch"]> = [
      [44, -38, 1.15, "pine"],
      [52, -14, 1.0, "birch"],
      [-46, -48, 1.2, "pine"],
      [32, -58, 1.18, "pine"],
      [-58, -32, 1.05, "birch"],
      [54, 16, 1.08, "pine"],
    ];

    const rand = mulberry32(1796);
    for (const [tx, tz, sc, species] of treeSpecs) {
      const ty = this.terrain.getHeightAt(tx, tz);
      if (ty < this.terrain.meta.seaLevel + 2.5) continue;

      const tree = new THREE.Group();
      tree.position.set(tx, ty - 0.18, tz);
      tree.scale.setScalar(sc);
      const isBirch = species === "birch";
      const barkMat = isBirch ? birchBarkMat : pineBarkMat;
      const canopyMat = isBirch ? birchCanopyMat : pineCanopyMat;

      // Tapered, wind-swept 3D main trunk (bent slightly east away from Loch Craignish gales)
      const trunkCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(0.32, 1.65, (rand() - 0.5) * 0.28),
        new THREE.Vector3(0.88, 3.45, (rand() - 0.5) * 0.42),
        new THREE.Vector3(1.32, 4.95, (rand() - 0.5) * 0.35),
      ]);
      const trunk = new THREE.Mesh(new THREE.TubeGeometry(trunkCurve, 10, isBirch ? 0.14 : 0.22, 7, false), barkMat);
      trunk.castShadow = true;
      trunk.receiveShadow = true;
      tree.add(trunk);

      // 3 forked 3D primary limbs reaching outward into layered 3D foliage pads
      const limbs: Array<[THREE.Vector3, THREE.Vector3, number]> = [
        [new THREE.Vector3(0.78, 3.2, 0.0), new THREE.Vector3(2.25, 4.25, 0.65), 1.05],
        [new THREE.Vector3(0.95, 3.7, -0.05), new THREE.Vector3(-0.35, 4.55, -0.95), 0.92],
        [new THREE.Vector3(1.2, 4.55, 0.05), new THREE.Vector3(1.95, 5.45, -0.55), 0.88],
      ];

      for (let li = 0; li < limbs.length; li++) {
        const [p0, p1, bsc] = limbs[li];
        const mid = p0.clone().lerp(p1, 0.5).add(new THREE.Vector3(0, 0.32, 0));
        const limbCurve = new THREE.CatmullRomCurve3([p0, mid, p1]);
        const limbMesh = new THREE.Mesh(new THREE.TubeGeometry(limbCurve, 6, isBirch ? 0.06 : 0.09, 5, false), barkMat);
        limbMesh.castShadow = true;
        tree.add(limbMesh);

        // Two overlapping 3D foliage pads per limb
        for (let k = 0; k < 2; k++) {
          const pad = new THREE.Mesh((li + k) % 2 === 0 ? boughGeoA : boughGeoB, canopyMat);
          pad.position.copy(p1).add(new THREE.Vector3((k - 0.5) * 0.65, k * 0.32, (rand() - 0.5) * 0.55));
          pad.rotation.set((rand() - 0.5) * 0.25, rand() * Math.PI * 2, (rand() - 0.5) * 0.2);
          pad.scale.setScalar(bsc * (1.05 - k * 0.18));
          pad.castShadow = true;
          pad.receiveShadow = true;
          tree.add(pad);
        }
      }

      // Crown cap pad at trunk top
      const crown = new THREE.Mesh(boughGeoA, canopyMat);
      crown.position.set(1.38, 5.35, 0.0);
      crown.rotation.y = rand() * Math.PI * 2;
      crown.scale.setScalar(1.22);
      crown.castShadow = true;
      tree.add(crown);

      this.group.add(tree);
      this.colliders.push({ minX: tx - 0.5, maxX: tx + 0.5, minZ: tz - 0.5, maxZ: tz + 0.5 });
    }
  }

  /** Scanned Poly Haven boulders & bracken ferns, kept strictly clear of spawn vista, croft yard & footpaths */
  private async loadScannedRocksAndFerns() {
    // Poly Haven's raw boulder_01 (66k tris) and coast_rocks_01 (680k tris) were costing ~19.9M instanced
    // triangles on mobile. Use organically displaced 320-tri PBR Highland granite rocks with CC0 cliff_side
    // diffuse + normal maps (99.5% fewer triangles, crisp rocky look), plus lightweight instanced ferns.
    const texLoader = new THREE.TextureLoader();
    const rockDiff = texLoader.load("media/textures/cliff_side_diff.jpg");
    rockDiff.wrapS = rockDiff.wrapT = THREE.RepeatWrapping;
    rockDiff.colorSpace = THREE.SRGBColorSpace;
    rockDiff.repeat.set(2, 2);
    const rockNor = texLoader.load("media/textures/cliff_side_nor.jpg");
    rockNor.wrapS = rockNor.wrapT = THREE.RepeatWrapping;
    rockNor.repeat.set(2, 2);

    const rockMat = new THREE.MeshStandardMaterial({
      map: rockDiff,
      normalMap: rockNor,
      normalScale: new THREE.Vector2(1.2, 1.2),
      color: new THREE.Color("#8a8f88"),
      roughness: 0.92,
      metalness: 0.04,
    });

    const makeRockGeo = (seed: number) => {
      const geo = new THREE.IcosahedronGeometry(1.0, 2); // 320 tris
      const pos = geo.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const vx = pos.getX(i);
        const vy = pos.getY(i);
        const vz = pos.getZ(i);
        const n =
          1.0 +
          0.22 * Math.sin(vx * 3.1 + seed) * Math.cos(vz * 2.9 - seed) +
          0.12 * Math.sin(vy * 5.2 + vx * 4.1);
        pos.setXYZ(i, vx * n, vy * n * 0.72, vz * n);
      }
      geo.computeVertexNormals();
      return geo;
    };

    const rand = mulberry32(91042);
    const sea = this.terrain.meta.seaLevel;

    // 65 hillside granite boulders (320 tris x 65 = 20.8k tris instead of 4.3M!)
    const boulderGeo = makeRockGeo(1.7);
    const boulderMats: THREE.Matrix4[] = [];
    for (let i = 0; i < 65; i++) {
      const r = 10 + rand() * 82;
      const a = rand() * Math.PI * 2;
      const wx = Math.cos(a) * r;
      const wz = Math.sin(a) * r;
      if (Math.abs(wx) < 8 && wz > -20 && wz < -6) continue;
      const y = this.terrain.getHeightAt(wx, wz);
      if (y < sea + 0.6 || this.terrain.isOnFootpath(wx, wz)) continue;
      const sc = 0.5 + rand() * 1.4;
      this.dummy.position.set(wx, y - 0.14 * sc, wz);
      this.dummy.rotation.set((rand() - 0.5) * 0.3, rand() * Math.PI * 2, (rand() - 0.5) * 0.3);
      this.dummy.scale.set(sc * (0.9 + rand() * 0.35), sc * (0.65 + rand() * 0.4), sc * (0.9 + rand() * 0.35));
      this.dummy.updateMatrix();
      boulderMats.push(this.dummy.matrix.clone());
    }
    if (boulderMats.length > 0) {
      const inst = new THREE.InstancedMesh(boulderGeo, rockMat, boulderMats.length);
      inst.name = "HighlandGraniteBoulders";
      boulderMats.forEach((m, idx) => inst.setMatrixAt(idx, m));
      inst.instanceMatrix.needsUpdate = true;
      inst.castShadow = true;
      inst.receiveShadow = true;
      this.group.add(inst);
    }

    // 28 coastal shoreline outcrops (320 tris x 28 = 9.0k tris instead of 15.6M!)
    const coastGeo = makeRockGeo(4.3);
    const coastMats: THREE.Matrix4[] = [];
    for (let i = 0; i < 28; i++) {
      const wx = -92 - rand() * 44;
      const wz = (rand() - 0.5) * 125;
      const y = this.terrain.getHeightAt(wx, wz);
      if (y < sea - 0.5 || y > sea + 5.0) continue;
      const sc = 1.6 + rand() * 2.8;
      this.dummy.position.set(wx, y - 0.35, wz);
      this.dummy.rotation.set(0, rand() * Math.PI * 2, 0);
      this.dummy.scale.set(sc * 1.3, sc * 0.75, sc);
      this.dummy.updateMatrix();
      coastMats.push(this.dummy.matrix.clone());
    }
    if (coastMats.length > 0) {
      const inst = new THREE.InstancedMesh(coastGeo, rockMat, coastMats.length);
      inst.name = "LochCraignishShoreRocks";
      coastMats.forEach((m, idx) => inst.setMatrixAt(idx, m));
      inst.instanceMatrix.needsUpdate = true;
      inst.receiveShadow = true;
      this.group.add(inst);
    }

    // Keep scanned Poly Haven ferns (lightweight 2.3k tris each, capped for mobile)
    try {
      const loader = new GLTFLoader();
      const fernGltf = await loader.loadAsync("media/props/fern_02/fern_02_1k.gltf");
      const fernMeshes: THREE.Mesh[] = [];
      fernGltf.scene.traverse((o) => {
        if ((o as THREE.Mesh).isMesh) fernMeshes.push(o as THREE.Mesh);
      });
      const fernCount = this.grassCount <= 5000 ? 40 : 80;
      const fernMatrices: THREE.Matrix4[] = [];
      for (let i = 0; i < fernCount; i++) {
        const r = 4 + rand() * 34;
        const a = rand() * Math.PI * 2;
        const wx = Math.cos(a) * r;
        const wz = Math.sin(a) * r;
        if (Math.abs(wx) < 4.5 && wz > -18 && wz < -10) continue;
        const y = this.terrain.getHeightAt(wx, wz);
        if (y < sea + 1.0 || this.terrain.isOnFootpath(wx, wz)) continue;
        const sc = 0.7 + rand() * 0.9;
        this.dummy.position.set(wx, y - 0.02, wz);
        this.dummy.rotation.set(0, rand() * Math.PI * 2, 0);
        this.dummy.scale.set(sc, sc, sc);
        this.dummy.updateMatrix();
        fernMatrices.push(this.dummy.matrix.clone());
      }
      for (const fm of fernMeshes) {
        const inst = new THREE.InstancedMesh(fm.geometry, fm.material, fernMatrices.length);
        inst.name = "HighlandBrackenFerns";
        fernMatrices.forEach((m, idx) => inst.setMatrixAt(idx, m));
        inst.instanceMatrix.needsUpdate = true;
        inst.receiveShadow = true;
        this.group.add(inst);
      }
    } catch (e) {
      console.warn("Fern load skipped:", e);
    }
  }
}
