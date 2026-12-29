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

function createTuftGeometry(): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  let vIdx = 0;

  const bladeCount = 6;
  for (let b = 0; b < bladeCount; b++) {
    const angle = (b / bladeCount) * Math.PI * 1.9 + b * 0.41;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const w = 0.032;
    const h = 0.22 + (b % 3) * 0.095;
    const lean = 0.085 + (b % 2) * 0.045;
    const ox = Math.cos(b * 2.1) * 0.095;
    const oz = Math.sin(b * 2.1) * 0.095;

    const pts = [
      [-w * cos + ox, 0, -w * sin + oz, 0, 0],
      [w * cos + ox, 0, w * sin + oz, 1, 0],
      [-w * 0.56 * cos + ox + lean * 0.35 * sin, h * 0.54, -w * 0.56 * sin + oz + lean * 0.35 * cos, 0, 0.55],
      [w * 0.56 * cos + ox + lean * 0.35 * sin, h * 0.54, w * 0.56 * sin + oz + lean * 0.35 * cos, 1, 0.55],
      [ox + lean * sin, h, oz + lean * cos, 0.5, 1.0],
    ];
    for (const p of pts) {
      positions.push(p[0], p[1], p[2]);
      normals.push(0, 1, 0);
      uvs.push(p[3], p[4]);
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
  private grassCount = 9500;
  private grassRadius = 42;
  private grassOffsets!: Float32Array;
  private lastSnapX = 1e9;
  private lastSnapZ = 1e9;
  private dummy = new THREE.Object3D();

  constructor(terrain: KilmartinTerrain, grassCount: number, grassRadius: number, maxAniso: number) {
    this.terrain = terrain;
    this.grassCount = grassCount;
    this.grassRadius = grassRadius;
    this.group.name = "HighlandVegetationAndRocks";

    this.standingStonesCenter.y = terrain.getHeightAt(this.standingStonesCenter.x, this.standingStonesCenter.z);

    this.buildCameraFollowingGrass();
    this.buildDistantWindBentTrees(maxAniso);
  }

  /** Load photoreal fal standing stones, instanced fal dry-stone dykes, rowing boat, and Poly Haven rocks/ferns */
  public async loadAssets(): Promise<void> {
    await Promise.all([
      this.loadFalStandingStones(),
      this.loadFalDryStoneDykes(),
      this.loadFalRowingBoat(),
    ]);
    // Secondary rocks & ferns can stream in right after hero fal assets
    void this.loadScannedRocksAndFerns();
  }

  private buildCameraFollowingGrass() {
    const geo = createTuftGeometry();
    this.grassMat = new THREE.ShaderMaterial({
      side: THREE.DoubleSide,
      uniforms: {
        uTime: { value: 0 },
        uSunDir: { value: new THREE.Vector3(-0.68, 0.24, -0.69).normalize() },
        uFogColor: { value: new THREE.Color("#7a858d") },
        uFogDensity: { value: 0.0021 },
        uFadeRadius: { value: this.grassRadius },
        uFocusPos: { value: new THREE.Vector3() },
      },
      vertexShader: [
        "uniform float uTime;",
        "uniform float uFadeRadius;",
        "uniform vec3 uFocusPos;",
        "varying vec2 vUv;",
        "varying vec3 vColor;",
        "varying float vFogDist;",
        "void main() {",
        "  vUv = uv;",
        "  #ifdef USE_INSTANCING_COLOR",
        "    vColor = instanceColor;",
        "  #else",
        "    vColor = vec3(0.08, 0.11, 0.04);",
        "  #endif",
        "  vec4 worldBase = modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);",
        "  float distFocus = length(worldBase.xz - uFocusPos.xz);",
        "  float lodScale = 1.0 - smoothstep(uFadeRadius * 0.70, uFadeRadius * 0.98, distFocus);",
        "  vec3 pos = position * vec3(1.0, max(0.001, lodScale), 1.0);",
        "  float swayMask = uv.y * uv.y;",
        "  float wind = sin(uTime * 2.1 + worldBase.x * 0.35 + worldBase.z * 0.25) * 0.14 + sin(uTime * 3.7 + worldBase.x * 0.8) * 0.045;",
        "  pos.x += wind * swayMask;",
        "  pos.z += wind * 0.55 * swayMask;",
        "  vec4 wp = modelMatrix * instanceMatrix * vec4(pos, 1.0);",
        "  vFogDist = length(cameraPosition - wp.xyz);",
        "  gl_Position = projectionMatrix * viewMatrix * wp;",
        "}"
      ].join("\n"),
      fragmentShader: [
        "uniform vec3 uSunDir;",
        "uniform vec3 uFogColor;",
        "uniform float uFogDensity;",
        "varying vec2 vUv;",
        "varying vec3 vColor;",
        "varying float vFogDist;",
        "void main() {",
        "  // Deep root AO and muted overcast Highland tip sheen",
        "  float ao = mix(0.32, 1.15, vUv.y);",
        "  vec3 col = vColor * ao;",
        "  col += vec3(0.035, 0.028, 0.014) * pow(vUv.y, 2.2);",
        "  float fogF = 1.0 - exp(-pow(vFogDist * uFogDensity, 2.0));",
        "  col = mix(col, uFogColor, clamp(fogF, 0.0, 1.0));",
        "  gl_FragColor = vec4(col, 1.0);",
        "  #include <tonemapping_fragment>",
        "  #include <colorspace_fragment>",
        "}"
      ].join("\n"),
    });

    this.grassMesh = new THREE.InstancedMesh(geo, this.grassMat, this.grassCount);
    this.grassMesh.frustumCulled = false;
    this.grassMesh.name = "HighlandGrassAndHeather";

    const rand = mulberry32(1841);
    this.grassOffsets = new Float32Array(this.grassCount * 5);
    const col = new THREE.Color();

    for (let i = 0; i < this.grassCount; i++) {
      const isInner = i < this.grassCount * 0.62;
      const rMax = isInner ? this.grassRadius * 0.48 : this.grassRadius;
      const rMin = isInner ? 0.35 : this.grassRadius * 0.44;
      const r = Math.sqrt(rand()) * (rMax - rMin) + rMin;
      const a = rand() * Math.PI * 2;
      const rx = Math.cos(a) * r;
      const rz = Math.sin(a) * r;
      const sc = isInner ? 0.78 + rand() * 0.78 : 1.0 + rand() * 0.9;
      const rotY = rand() * Math.PI * 2;
      const type = rand();
      this.grassOffsets[i * 5] = rx;
      this.grassOffsets[i * 5 + 1] = rz;
      this.grassOffsets[i * 5 + 2] = sc;
      this.grassOffsets[i * 5 + 3] = rotY;
      this.grassOffsets[i * 5 + 4] = type;

      // Authentic linear RGB Highland palette (matching quality_bar_scene_scotland.jpg)
      if (type < 0.24) {
        // Deep muted moorland plum-heather (never neon)
        col.setRGB(0.085 + rand() * 0.045, 0.042 + rand() * 0.024, 0.068 + rand() * 0.036);
      } else if (type < 0.54) {
        // Warm golden-russet Highland moorland sedge
        col.setRGB(0.145 + rand() * 0.065, 0.105 + rand() * 0.048, 0.038 + rand() * 0.022);
      } else {
        // Dark damp olive-moss Highland turf
        col.setRGB(0.055 + rand() * 0.042, 0.082 + rand() * 0.050, 0.032 + rand() * 0.022);
      }
      this.grassMesh.setColorAt(i, col);
    }
    if (this.grassMesh.instanceColor) this.grassMesh.instanceColor.needsUpdate = true;
    this.group.add(this.grassMesh);
  }

  public updateGrassAround(focusX: number, focusZ: number, elapsed: number) {
    if (!this.grassMesh || !this.grassMat) return;
    this.grassMat.uniforms.uTime.value = elapsed;
    this.grassMat.uniforms.uFocusPos.value.set(focusX, 0, focusZ);

    const snapStep = 2.5;
    const sx = Math.round(focusX / snapStep) * snapStep;
    const sz = Math.round(focusZ / snapStep) * snapStep;
    if (sx === this.lastSnapX && sz === this.lastSnapZ) return;
    this.lastSnapX = sx;
    this.lastSnapZ = sz;

    const sea = this.terrain.meta.seaLevel;
    for (let i = 0; i < this.grassCount; i++) {
      const wx = sx + this.grassOffsets[i * 5];
      const wz = sz + this.grassOffsets[i * 5 + 1];
      const sc = this.grassOffsets[i * 5 + 2];
      const rotY = this.grassOffsets[i * 5 + 3];

      const inCroft = Math.abs(wx) < 4.1 && wz > -18.0 && wz < -10.1;
      const y = this.terrain.getHeightAt(wx, wz);
      if (inCroft || y < sea + 0.9 || this.terrain.isOnFootpath(wx, wz)) {
        this.dummy.position.set(wx, y - 5, wz);
        this.dummy.scale.set(0.001, 0.001, 0.001);
      } else {
        this.dummy.position.set(wx, y - 0.03, wz);
        this.dummy.rotation.set(0, rotY, 0);
        this.dummy.scale.set(sc, sc * (0.85 + Math.sin(wx * 0.4 + wz * 0.3) * 0.2), sc);
      }
      this.dummy.updateMatrix();
      this.grassMesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.grassMesh.instanceMatrix.needsUpdate = true;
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

      // Bake world transform (including glTF Z-up->Y-up root node rotation & scale) into geometry!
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
        // Croft yard enclosure (wraps SE, E, and SW of croft with open footpath gateway, like quality bar!)
        [4.8, -8.8, 12.2, -9.8],
        [12.2, -9.8, 13.6, -18.5],
        // West hillside dyke overlooking the sea loch (Dugald's patrol area)
        [-6.5, -9.0, -14.8, -2.5],
        [-14.8, -2.5, -24.5, 4.0],
        // North paddock wall behind the croft
        [-10.5, -21.5, 11.5, -22.2],
      ];

      const matrices: THREE.Matrix4[] = [];
      const dummy = new THREE.Object3D();

      for (const [x0, z0, x1, z1] of dykeRuns) {
        const len = Math.hypot(x1 - x0, z1 - z0);
        const count = Math.max(1, Math.round(len / sectionLen));
        const dx = (x1 - x0) / count;
        const dz = (z1 - z0) / count;
        // Dyke geometry runs along local +X, so atan2(-dz, dx) aligns +X with segment direction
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

          // Two collision boxes per 3.3m wall section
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

      // Scan west toward the sea loch to find the exact shingle waterline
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

  /** Distant wind-bent Highland Scots pines kept far in the glen so the croft hillside stays authentic open moorland */
  private buildDistantWindBentTrees(maxAniso: number) {
    const loader = new THREE.TextureLoader();
    const barkDiff = loader.load("media/textures/brown_planks_03_diff.jpg");
    barkDiff.colorSpace = THREE.SRGBColorSpace;
    barkDiff.wrapS = barkDiff.wrapT = THREE.RepeatWrapping;
    barkDiff.anisotropy = Math.min(8, maxAniso);

    const barkMat = new THREE.MeshStandardMaterial({ map: barkDiff, color: "#423428", roughness: 0.96 });
    const pc = document.createElement("canvas");
    pc.width = 256;
    pc.height = 256;
    const pctx = pc.getContext("2d")!;
    pctx.clearRect(0, 0, 256, 256);
    pctx.strokeStyle = "#2d231a";
    pctx.lineWidth = 5;
    pctx.beginPath();
    pctx.moveTo(128, 240);
    pctx.quadraticCurveTo(124, 140, 128, 35);
    pctx.stroke();
    for (let i = 0; i < 160; i++) {
      const a = (i / 160) * Math.PI * 2 + (i % 7) * 0.2;
      const r = 20 + ((i * 37) % 88);
      const bx = 128 + Math.cos(a) * r * 0.92;
      const by = 126 + Math.sin(a) * r * 0.78;
      pctx.strokeStyle = i % 3 === 0 ? "#192618" : i % 3 === 1 ? "#23331f" : "#2c3d24";
      pctx.lineWidth = 2.4;
      for (let n = 0; n < 4; n++) {
        const na = a + (n - 1.5) * 0.35;
        pctx.beginPath();
        pctx.moveTo(bx, by);
        pctx.lineTo(bx + Math.cos(na) * 24, by + Math.sin(na) * 20);
        pctx.stroke();
      }
    }
    const pineTex = new THREE.CanvasTexture(pc);
    pineTex.colorSpace = THREE.SRGBColorSpace;
    const canopyMat = new THREE.MeshStandardMaterial({
      map: pineTex,
      alphaTest: 0.35,
      side: THREE.DoubleSide,
      roughness: 0.94,
    });

    // Placed back in the distant glen (>35m from croft & spawn) so they frame the valley without blocking views
    const treeCoords: Array<[number, number, number]> = [
      [34, -36, 1.15], [42, -16, 1.05], [-38, -44, 1.2], [-46, -18, 0.95],
      [28, -52, 1.25], [-18, -56, 1.1], [48, 12, 1.1], [-48, 22, 0.95],
      [16, -62, 1.2], [-56, -34, 1.15],
    ];

    const rand = mulberry32(1796);
    for (const [tx, tz, sc] of treeCoords) {
      const ty = this.terrain.getHeightAt(tx, tz);
      if (ty < this.terrain.meta.seaLevel + 2.0) continue;
      const tree = new THREE.Group();
      tree.position.set(tx, ty - 0.15, tz);
      tree.scale.setScalar(sc);

      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(0.28, 1.7, (rand() - 0.5) * 0.25),
        new THREE.Vector3(0.75, 3.6, (rand() - 0.5) * 0.4),
        new THREE.Vector3(1.15, 5.1, (rand() - 0.5) * 0.35),
      ]);
      const trunk = new THREE.Mesh(new THREE.TubeGeometry(curve, 8, 0.20, 6, false), barkMat);
      trunk.castShadow = true;
      tree.add(trunk);

      const boughGeo = new THREE.PlaneGeometry(3.2, 2.2);
      const boughCenters: Array<[number, number, number, number]> = [
        [1.15, 5.25, 0.0, 1.15],
        [1.95, 4.75, 0.45, 0.95],
        [0.45, 4.55, -0.5, 0.9],
        [1.35, 5.85, -0.15, 0.82],
      ];
      for (const [cx, cy, cz, bsc] of boughCenters) {
        for (let k = 0; k < 3; k++) {
          const card = new THREE.Mesh(boughGeo, canopyMat);
          card.position.set(cx, cy + (k - 1) * 0.18, cz);
          card.rotation.set((rand() - 0.5) * 0.45, (k / 3) * Math.PI + rand() * 0.4, (rand() - 0.5) * 0.28);
          card.scale.setScalar(bsc);
          tree.add(card);
        }
      }

      this.group.add(tree);
      this.colliders.push({ minX: tx - 0.5, maxX: tx + 0.5, minZ: tz - 0.5, maxZ: tz + 0.5 });
    }
  }

  /** Scanned Poly Haven boulders & bracken ferns, kept strictly clear of spawn vista, croft yard & footpaths */
  private async loadScannedRocksAndFerns() {
    const loader = new GLTFLoader();
    const extractFirstMesh = (scene: THREE.Object3D): THREE.Mesh | null => {
      let found: THREE.Mesh | null = null;
      scene.traverse((o) => {
        if (!found && (o as THREE.Mesh).isMesh) found = o as THREE.Mesh;
      });
      return found;
    };

    const isClearZone = (wx: number, wz: number, extraPad = 0): boolean => {
      if (this.terrain.isOnFootpath(wx, wz)) return true;
      if (Math.hypot(wx - 0, wz + 14) < 26.0 + extraPad) return true;      // Croft yard & approaches
      if (Math.hypot(wx - 14.0, wz - 0.0) < 22.0 + extraPad) return true;  // Spawn hillside vista
      if (Math.hypot(wx - 0, wz - 6) < 15.0 + extraPad) return true;       // South approach
      if (Math.hypot(wx + 24, wz + 30) < 16.0 + extraPad) return true;     // Standing stones clearing
      return false;
    };

    const [boulderGltf, coastRockGltf, fernGltf] = await Promise.allSettled([
      loader.loadAsync("media/props/boulder_01/boulder_01_1k.gltf"),
      loader.loadAsync("media/props/coast_rocks_01/coast_rocks_01_1k.gltf"),
      loader.loadAsync("media/props/fern_02/fern_02_1k.gltf"),
    ]);

    const rand = mulberry32(1849);
    const dummy = new THREE.Object3D();

    if (boulderGltf.status === "fulfilled") {
      const src = extractFirstMesh(boulderGltf.value.scene);
      if (src) {
        const matrices: THREE.Matrix4[] = [];
        for (let i = 0; i < 65; i++) {
          const a = rand() * Math.PI * 2;
          const r = 16 + rand() * 140;
          const wx = Math.cos(a) * r;
          const wz = Math.sin(a) * r - 10;
          if (isClearZone(wx, wz)) continue;
          const wy = this.terrain.getHeightAt(wx, wz);
          if (wy < this.terrain.meta.seaLevel - 0.3) continue;
          const sc = 0.55 + rand() * 1.45;
          dummy.position.set(wx, wy + sc * 0.12, wz);
          dummy.rotation.set(rand() * 0.4, rand() * Math.PI * 2, rand() * 0.4);
          dummy.scale.set(sc * (0.8 + rand() * 0.4), sc * (0.5 + rand() * 0.35), sc * (0.8 + rand() * 0.4));
          dummy.updateMatrix();
          matrices.push(dummy.matrix.clone());
        }
        if (matrices.length > 0) {
          const inst = new THREE.InstancedMesh(src.geometry, src.material, matrices.length);
          inst.castShadow = true;
          inst.receiveShadow = true;
          matrices.forEach((m, idx) => inst.setMatrixAt(idx, m));
          inst.instanceMatrix.needsUpdate = true;
          this.group.add(inst);
        }
      }
    }

    if (coastRockGltf.status === "fulfilled") {
      const src = extractFirstMesh(coastRockGltf.value.scene);
      if (src) {
        const matrices: THREE.Matrix4[] = [];
        for (let i = 0; i < 30; i++) {
          const wx = -150 + rand() * 230;
          const wz = -110 + rand() * 195;
          if (isClearZone(wx, wz, 28)) continue;
          const wy = this.terrain.getHeightAt(wx, wz);
          if (wy < this.terrain.meta.seaLevel - 0.6) continue;
          const sc = 0.35 + rand() * 0.45;
          dummy.position.set(wx, wy - 0.15, wz);
          dummy.rotation.set((rand() - 0.5) * 0.25, rand() * Math.PI * 2, (rand() - 0.5) * 0.25);
          dummy.scale.setScalar(sc);
          dummy.updateMatrix();
          matrices.push(dummy.matrix.clone());
        }
        if (matrices.length > 0) {
          const inst = new THREE.InstancedMesh(src.geometry, src.material, matrices.length);
          inst.castShadow = true;
          inst.receiveShadow = true;
          matrices.forEach((m, idx) => inst.setMatrixAt(idx, m));
          inst.instanceMatrix.needsUpdate = true;
          this.group.add(inst);
        }
      }
    }

    if (fernGltf.status === "fulfilled") {
      const src = extractFirstMesh(fernGltf.value.scene);
      if (src) {
        const fernCount = 85;
        const inst = new THREE.InstancedMesh(src.geometry, src.material, fernCount);
        inst.receiveShadow = true;
        for (let i = 0; i < fernCount; i++) {
          const a = rand() * Math.PI * 2;
          const r = 9.0 + rand() * 52;
          const wx = Math.cos(a) * r - 4;
          const wz = Math.sin(a) * r - 14;
          const wy = this.terrain.getHeightAt(wx, wz);
          if (wy < this.terrain.meta.seaLevel + 1.5 || this.terrain.isOnFootpath(wx, wz) || Math.hypot(wx, wz + 14) < 8.5) {
            dummy.position.set(0, -100, 0);
            dummy.scale.setScalar(0.001);
          } else {
            const sc = 0.72 + rand() * 0.85;
            dummy.position.set(wx, wy - 0.04, wz);
            dummy.rotation.set(0, rand() * Math.PI * 2, 0);
            dummy.scale.setScalar(sc);
          }
          dummy.updateMatrix();
          inst.setMatrixAt(i, dummy.matrix);
        }
        inst.instanceMatrix.needsUpdate = true;
        this.group.add(inst);
      }
    }
  }
}
