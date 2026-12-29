import * as THREE from "three";

export interface DemMeta {
  source: string;
  centerLat: number;
  centerLon: number;
  size: number;
  metersPerPixel: number;
  extentMeters: number;
  playableRadiusMeters: number;
  minHeight: number;
  maxHeight: number;
  seaLevel: number;
  centerElevation: number;
  nearestSeaOffset: [number, number];
}

export interface CroftPadSpec {
  x: number;
  z: number;
  radiusFlat: number;
  radiusBlend: number;
  targetY: number;
}

export class KilmartinTerrain {
  public readonly group = new THREE.Group();
  public meta!: DemMeta;
  private heights!: Float32Array;
  private size = 512;
  private extent = 5452;
  private pad: CroftPadSpec | null = null;
  private waterMat: THREE.ShaderMaterial | null = null;
  private terrainMesh: THREE.Mesh | null = null;
  private horizonMesh: THREE.Mesh | null = null;

  constructor() {
    this.group.name = "KilmartinRealTerrain";
  }

  public getTerrainMesh(): THREE.Mesh | null {
    return this.terrainMesh;
  }

  public async load(segments: number, maxAniso: number): Promise<void> {
    const [metaRes, demImg] = await Promise.all([
      fetch("media/terrain/kilmartin_dem.json").then((r) => r.json() as Promise<DemMeta>),
      new Promise<HTMLImageElement>((resolve, reject) => {
        const img = new Image();
        img.crossOrigin = "anonymous";
        img.onload = () => resolve(img);
        img.onerror = reject;
        img.src = "media/terrain/kilmartin_dem_512.png";
      }),
    ]);

    this.meta = metaRes;
    this.size = metaRes.size;
    this.extent = metaRes.extentMeters;

    const c = document.createElement("canvas");
    c.width = this.size;
    c.height = this.size;
    const ctx = c.getContext("2d")!;
    ctx.drawImage(demImg, 0, 0);
    const data = ctx.getImageData(0, 0, this.size, this.size).data;

    this.heights = new Float32Array(this.size * this.size);
    const range = metaRes.maxHeight - metaRes.minHeight;
    for (let i = 0; i < this.size * this.size; i++) {
      const hi = data[i * 4];
      const lo = data[i * 4 + 1];
      const norm = (hi * 256 + lo) / 65535.0;
      this.heights[i] = metaRes.minHeight + norm * range;
    }

    const rawPadY = this.sampleRawDem(0, -14);
    this.pad = {
      x: 0,
      z: -14,
      radiusFlat: 8.5,
      radiusBlend: 18.0,
      targetY: rawPadY,
    };

    await this.buildTerrainMeshes(segments, maxAniso);
    this.buildSeaLochWater();
  }

  public getCroftPad(): CroftPadSpec {
    return this.pad!;
  }

  private sampleRawDem(x: number, z: number): number {
    const u = x / this.extent + 0.5;
    const v = z / this.extent + 0.5;
    const fx = Math.max(0, Math.min(this.size - 1.001, u * (this.size - 1)));
    const fz = Math.max(0, Math.min(this.size - 1.001, v * (this.size - 1)));
    const x0 = Math.floor(fx);
    const z0 = Math.floor(fz);
    const tx = fx - x0;
    const tz = fz - z0;

    const h00 = this.heights[z0 * this.size + x0];
    const h10 = this.heights[z0 * this.size + x0 + 1];
    const h01 = this.heights[(z0 + 1) * this.size + x0];
    const h11 = this.heights[(z0 + 1) * this.size + x0 + 1];

    const h0 = h00 + (h10 - h00) * tx;
    const h1 = h01 + (h11 - h01) * tx;
    return h0 + (h1 - h0) * tz;
  }

  private microDetail(x: number, z: number): number {
    return (
      Math.sin(x * 0.095 + z * 0.065) * 0.16 +
      Math.cos(x * 0.17 - z * 0.13) * 0.09 +
      Math.sin(x * 0.34 + z * 0.29) * 0.04
    );
  }

  public getHeightAt(x: number, z: number): number {
    let h = this.sampleRawDem(x, z);
    if (h > this.meta.seaLevel + 0.3) {
      h += this.microDetail(x, z);
    }
    if (this.pad) {
      const dx = x - this.pad.x;
      const dz = z - this.pad.z;
      const d = Math.hypot(dx, dz);
      if (d < this.pad.radiusBlend) {
        const t = Math.max(0, Math.min(1, (d - this.pad.radiusFlat) / (this.pad.radiusBlend - this.pad.radiusFlat)));
        const smooth = t * t * (3 - 2 * t);
        h = this.pad.targetY * (1 - smooth) + h * smooth;
      }
    }
    return h;
  }

  public getSlopeAt(x: number, z: number): number {
    const eps = 1.5;
    const hx = (this.getHeightAt(x + eps, z) - this.getHeightAt(x - eps, z)) / (2 * eps);
    const hz = (this.getHeightAt(x, z + eps) - this.getHeightAt(x, z - eps)) / (2 * eps);
    return Math.hypot(hx, hz);
  }

  public isDeepWater(x: number, z: number): boolean {
    return this.getHeightAt(x, z) < this.meta.seaLevel - 0.35;
  }

  /** Continuous footpath weight [0..1] for narrow weathered Highland sheep-tracks. */
  public getFootpathWeight(x: number, z: number): number {
    let w = 0;
    const wobble = Math.sin(x * 0.65 + z * 0.48) * 0.18;
    const dMain = Math.abs(x - Math.sin(z * 0.14) * 1.1) + wobble;
    if (z >= -11 && z <= 14) {
      w = Math.max(w, 1.0 - Math.max(0, Math.min(1, (dMain - 0.22) / 0.48)));
    }
    // Narrow track from SE hillside spawn (11, -3) to croft front (0, -9)
    const ts = Math.max(0, Math.min(1, ((x - 11) * -11 + (z + 3) * -6) / (11 * 11 + 6 * 6)));
    const sx = 11 - 11 * ts;
    const sz = -3 - 6 * ts;
    const ds = Math.hypot(x - sx, z - sz) + wobble;
    w = Math.max(w, 1.0 - Math.max(0, Math.min(1, (ds - 0.18) / 0.46)));

    // Track to standing stones
    const t = Math.max(0, Math.min(1, ((-x) * 26 + (-z - 2) * 30) / (26 * 26 + 30 * 30)));
    const px = -26 * t;
    const pz = -2 - 30 * t;
    const dp = Math.hypot(x - px, z - pz) + wobble;
    w = Math.max(w, 1.0 - Math.max(0, Math.min(1, (dp - 0.20) / 0.48)));

    // Track down to sea loch
    const tw = Math.max(0, Math.min(1, (-x) / 115));
    const wz = 4 * (1 - tw) + Math.sin(tw * Math.PI * 2) * 4.5;
    const dw = Math.hypot(x - -115 * tw, z - wz) + wobble;
    w = Math.max(w, 1.0 - Math.max(0, Math.min(1, (dw - 0.24) / 0.55)));
    return Math.max(0, Math.min(1, w));
  }

  public isOnFootpath(x: number, z: number): boolean {
    return this.getFootpathWeight(x, z) > 0.55;
  }

  private loadTiledTex(loader: THREE.TextureLoader, url: string, srgb: boolean, maxAniso: number): THREE.Texture {
    const t = loader.load(url);
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = Math.min(8, maxAniso);
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }

  private async buildTerrainMeshes(segments: number, maxAniso: number) {
    const loader = new THREE.TextureLoader();
    // Poly Haven CC0 PBR texture sets: diffuse + normal + roughness
    const texGrass = this.loadTiledTex(loader, "media/textures/aerial_grass_rock_diff.jpg", true, maxAniso);
    const texGrassNor = this.loadTiledTex(loader, "media/textures/aerial_grass_rock_nor.jpg", false, maxAniso);
    const texHeather = this.loadTiledTex(loader, "media/textures/forest_ground_04_diff.jpg", true, maxAniso);
    const texHeatherNor = this.loadTiledTex(loader, "media/textures/forest_ground_04_nor.jpg", false, maxAniso);
    const texRock = this.loadTiledTex(loader, "media/textures/cliff_side_diff.jpg", true, maxAniso);
    const texRockNor = this.loadTiledTex(loader, "media/textures/cliff_side_nor.jpg", false, maxAniso);
    const texMud = this.loadTiledTex(loader, "media/textures/brown_mud_rocks_01_diff.jpg", true, maxAniso);
    const texMudNor = this.loadTiledTex(loader, "media/textures/brown_mud_rocks_01_nor.jpg", false, maxAniso);
    const texShingle = this.loadTiledTex(loader, "media/textures/dry_river_pebbles_diff.jpg", true, maxAniso);

    const terrainMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.92,
      metalness: 0.02,
      vertexColors: true,
    });

    const seaLevel = this.meta.seaLevel;
    terrainMat.onBeforeCompile = (shader) => {
      shader.uniforms.uGrass = { value: texGrass };
      shader.uniforms.uGrassNor = { value: texGrassNor };
      shader.uniforms.uHeather = { value: texHeather };
      shader.uniforms.uHeatherNor = { value: texHeatherNor };
      shader.uniforms.uRock = { value: texRock };
      shader.uniforms.uRockNor = { value: texRockNor };
      shader.uniforms.uMud = { value: texMud };
      shader.uniforms.uMudNor = { value: texMudNor };
      shader.uniforms.uShingle = { value: texShingle };
      shader.uniforms.uSeaLevel = { value: seaLevel };
      shader.uniforms.uMistColor = { value: new THREE.Color("#8a959e") };
      shader.uniforms.uSunDir = { value: new THREE.Vector3(-0.68, 0.22, -0.69).normalize() };

      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", [
          "#include <common>",
          "varying vec3 vWorldPos;",
          "varying vec3 vWorldNorm;",
          "varying float vPathWeight;",
        ].join("\n"))
        .replace("#include <begin_vertex>", [
          "#include <begin_vertex>",
          "vec4 wp = modelMatrix * vec4(transformed, 1.0);",
          "vWorldPos = wp.xyz;",
          "vWorldNorm = normalize(mat3(modelMatrix) * objectNormal);",
          "vPathWeight = color.r;",
        ].join("\n"));

      shader.fragmentShader = shader.fragmentShader
        .replace("#include <common>", [
          "#include <common>",
          "uniform sampler2D uGrass;",
          "uniform sampler2D uGrassNor;",
          "uniform sampler2D uHeather;",
          "uniform sampler2D uHeatherNor;",
          "uniform sampler2D uRock;",
          "uniform sampler2D uRockNor;",
          "uniform sampler2D uMud;",
          "uniform sampler2D uMudNor;",
          "uniform sampler2D uShingle;",
          "uniform float uSeaLevel;",
          "uniform vec3 uMistColor;",
          "uniform vec3 uSunDir;",
          "varying vec3 vWorldPos;",
          "varying vec3 vWorldNorm;",
          "varying float vPathWeight;",
          "float hash21(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }",
          "float vnoise(vec2 p){ vec2 i=floor(p); vec2 f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(hash21(i),hash21(i+vec2(1,0)),f.x),mix(hash21(i+vec2(0,1)),hash21(i+vec2(1,1)),f.x),f.y); }",
          "vec3 sampleTriplanar(sampler2D tex, vec3 wp, vec3 wn, float scale) {",
          "  vec3 w = abs(wn);",
          "  w = pow(w, vec3(4.0));",
          "  w /= max(0.0001, w.x + w.y + w.z);",
          "  vec3 cx = texture2D(tex, wp.zy * scale).rgb;",
          "  vec3 cy = texture2D(tex, wp.xz * scale).rgb;",
          "  vec3 cz = texture2D(tex, wp.xy * scale).rgb;",
          "  return cx * w.x + cy * w.y + cz * w.z;",
          "}",
        ].join("\n"))
        .replace("#include <color_fragment>", [
          "// Multi-scale world UVs: crisp close-up detail + macro anti-tiling",
          "vec2 uvNear = vWorldPos.xz * 0.34;",
          "vec2 uvMid  = vWorldPos.xz * 0.095;",
          "vec2 uvFar  = vWorldPos.xz * 0.024;",
          "float camDist = length(cameraPosition - vWorldPos);",
          "float nearFade = 1.0 - smoothstep(18.0, 95.0, camDist);",
          "float nMacro  = vnoise(vWorldPos.xz * 0.018) * 0.62 + vnoise(vWorldPos.xz * 0.055) * 0.38;",
          "float nPatch  = vnoise(vWorldPos.xz * 0.14);",
          "float nDetail = vnoise(vWorldPos.xz * 0.42);",
          "",
          "// 1. Highland moorland sedge & golden-olive turf (matching scene_scotland.jpg)",
          "vec3 gNear = texture2D(uGrass, uvNear).rgb;",
          "vec3 gMid  = texture2D(uGrass, uvMid).rgb;",
          "vec3 gFar  = texture2D(uGrass, uvFar).rgb;",
          "vec3 colGrass = mix(mix(gFar, gMid, 0.55), gNear, nearFade * 0.68);",
          "vec3 turfTint = mix(vec3(0.54, 0.52, 0.32), vec3(0.76, 0.64, 0.38), smoothstep(0.28, 0.78, nMacro));",
          "colGrass *= turfTint * (0.76 + nPatch * 0.38);",
          "",
          "// 2. Peat-dark soil & dusty-purple heather moorland",
          "vec3 hNear = texture2D(uHeather, uvNear * 1.15).rgb;",
          "vec3 hMid  = texture2D(uHeather, uvMid * 1.2).rgb;",
          "vec3 colHeather = mix(hMid, hNear, nearFade * 0.7);",
          "vec3 heatherTint = mix(vec3(0.36, 0.28, 0.22), vec3(0.52, 0.34, 0.44), smoothstep(0.35, 0.76, nPatch * 0.65 + nMacro * 0.35));",
          "colHeather *= heatherTint * (0.82 + nDetail * 0.32);",
          "",
          "// 3. Triplanar mossy Highland crag / slate rock on steep slopes",
          "vec3 colRock = sampleTriplanar(uRock, vWorldPos, vWorldNorm, 0.22) * vec3(0.56, 0.58, 0.57);",
          "colRock = mix(colRock, colRock * vec3(0.72, 0.78, 0.62), smoothstep(0.35, 0.8, nPatch) * 0.4);",
          "",
          "// 4. Worn peat-mud & gravel footpath + shore shingle",
          "vec3 colMud = mix(texture2D(uMud, uvMid * 1.5).rgb, texture2D(uMud, uvNear * 1.25).rgb, nearFade * 0.72) * vec3(0.46, 0.39, 0.31);",
          "vec3 colShingle = texture2D(uShingle, uvNear * 1.15).rgb * vec3(0.54, 0.53, 0.50);",
          "",
          "float h = vWorldPos.y;",
          "float slope = 1.0 - clamp(vWorldNorm.y, 0.0, 1.0);",
          "float heatherW = clamp(smoothstep(4.0, 26.0, h + (nMacro - 0.5) * 14.0) * 0.62 + smoothstep(0.44, 0.80, nMacro) * 0.42, 0.0, 0.86);",
          "vec3 surf = mix(colGrass, colHeather, heatherW);",
          "float rockW = smoothstep(0.16, 0.38, slope + (nDetail - 0.5) * 0.10);",
          "surf = mix(surf, colRock, rockW);",
          "float shoreW = 1.0 - smoothstep(uSeaLevel + 0.15, uSeaLevel + 2.0, h);",
          "surf = mix(surf, colShingle, shoreW);",
          "float wetBand = 1.0 - smoothstep(uSeaLevel - 0.2, uSeaLevel + 0.85, h);",
          "surf *= mix(1.0, 0.46, wetBand);",
          "float pathW = clamp(vPathWeight * (0.58 + nDetail * 0.36), 0.0, 0.78);",
          "surf = mix(surf, colMud, pathW);",
          "// Subtle peat-dark micro-crevice AO",
          "surf *= (0.86 + 0.24 * nDetail);",
          "diffuseColor.rgb = surf;",
        ].join("\n"))
        .replace("#include <roughnessmap_fragment>", [
          "#include <roughnessmap_fragment>",
          "// Wet shoreline is glossy, mud paths slightly damp, heather/turf matte",
          "float rSlope = 1.0 - clamp(vWorldNorm.y, 0.0, 1.0);",
          "float rWet = 1.0 - smoothstep(uSeaLevel - 0.1, uSeaLevel + 0.9, vWorldPos.y);",
          "float rRock = smoothstep(0.16, 0.38, rSlope);",
          "roughnessFactor = mix(0.95, 0.78, clamp(vPathWeight, 0.0, 1.0));",
          "roughnessFactor = mix(roughnessFactor, 0.84, rRock);",
          "roughnessFactor = mix(roughnessFactor, 0.24, rWet);",
        ].join("\n"))
        .replace("#include <normal_fragment_maps>", [
          "#include <normal_fragment_maps>",
          "// World-space blended CC0 normal detail (eliminates smooth plastic ground!)",
          "vec2 nUv = vWorldPos.xz * 0.34;",
          "float nDistFade = 1.0 - smoothstep(14.0, 80.0, length(cameraPosition - vWorldPos));",
          "if (nDistFade > 0.01) {",
          "  vec3 nG = texture2D(uGrassNor, nUv).xyz * 2.0 - 1.0;",
          "  vec3 nH = texture2D(uHeatherNor, nUv * 1.15).xyz * 2.0 - 1.0;",
          "  vec3 nR = texture2D(uRockNor, nUv * 0.65).xyz * 2.0 - 1.0;",
          "  vec3 nM = texture2D(uMudNor, nUv * 1.25).xyz * 2.0 - 1.0;",
          "  float nSlope = 1.0 - clamp(vWorldNorm.y, 0.0, 1.0);",
          "  vec3 nBlend = mix(nG, nH, 0.45);",
          "  nBlend = mix(nBlend, nR, smoothstep(0.16, 0.38, nSlope));",
          "  nBlend = mix(nBlend, nM, clamp(vPathWeight * 0.8, 0.0, 0.8));",
          "  vec3 perturb = normalize(vec3(nBlend.x * 1.15, nBlend.y * 1.15, 1.0));",
          "  vec3 worldPerturb = normalize(vec3(perturb.x, perturb.z, perturb.y));",
          "  vec3 viewPerturb = normalize((viewMatrix * vec4(worldPerturb, 0.0)).xyz);",
          "  normal = normalize(mix(normal, normalize(normal + viewPerturb * 0.65), nDistFade * 0.72));",
          "}",
        ].join("\n"))
        .replace("#include <fog_fragment>", [
          "// Layered Highland height + distance atmospheric haze (matches moody valley mist in scene_scotland.jpg)",
          "float fDist = length(cameraPosition - vWorldPos);",
          "float heightFactor = exp(-max(0.0, vWorldPos.y - uSeaLevel) * 0.022);",
          "float valleyMist = (1.0 - exp(-fDist * 0.0022)) * (0.45 + 0.55 * heightFactor);",
          "float distHaze = 1.0 - exp(-pow(fDist * 0.00145, 1.65));",
          "float totalFog = clamp(max(valleyMist * 0.72, distHaze), 0.0, 0.96);",
          "vec3 viewDirW = normalize(vWorldPos - cameraPosition);",
          "float sunScatter = pow(max(dot(viewDirW, uSunDir), 0.0), 4.0) * 0.28;",
          "vec3 fogCol = mix(uMistColor, vec3(0.92, 0.84, 0.70), sunScatter * totalFog);",
          "gl_FragColor.rgb = mix(gl_FragColor.rgb, fogCol, totalFog);",
        ].join("\n"));
    };

    const playableSize = 2000;
    const geo = new THREE.PlaneGeometry(playableSize, playableSize, segments, segments);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      pos.setY(i, this.getHeightAt(x, z));
      let pathW = this.getFootpathWeight(x, z);
      // Only a tight worn threshold right in front of the croft doorway (not a giant 18m mud pit!)
      const distDoor = Math.hypot(x - 0.3, z + 10.2);
      if (distDoor < 3.4) pathW = Math.max(pathW, 1.0 - Math.max(0, (distDoor - 1.2) / 2.2));
      colors[i * 3] = pathW;
    }
    geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();

    this.terrainMesh = new THREE.Mesh(geo, terrainMat);
    this.terrainMesh.receiveShadow = true;
    this.terrainMesh.name = "PlayableTerrain";
    this.group.add(this.terrainMesh);

    const farGeo = new THREE.PlaneGeometry(this.extent, this.extent, 96, 96);
    farGeo.rotateX(-Math.PI / 2);
    const fPos = farGeo.attributes.position;
    const fCols = new Float32Array(fPos.count * 3);
    for (let i = 0; i < fPos.count; i++) {
      const x = fPos.getX(i);
      const z = fPos.getZ(i);
      let y = this.sampleRawDem(x, z);
      if (Math.abs(x) < 960 && Math.abs(z) < 960) y -= 1.5;
      fPos.setY(i, y);
    }
    farGeo.setAttribute("color", new THREE.BufferAttribute(fCols, 3));
    farGeo.computeVertexNormals();

    this.horizonMesh = new THREE.Mesh(farGeo, terrainMat);
    this.horizonMesh.receiveShadow = false;
    this.horizonMesh.name = "FarHorizonTerrain";
    this.group.add(this.horizonMesh);
  }

  private buildSeaLochWater() {
    const waterGeo = new THREE.PlaneGeometry(this.extent * 1.4, this.extent * 1.4, 96, 96);
    waterGeo.rotateX(-Math.PI / 2);

    this.waterMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: {
        uTime: { value: 0 },
        uSunDir: { value: new THREE.Vector3(-0.68, 0.22, -0.69).normalize() },
        uSkyDark: { value: new THREE.Color("#3a4652") },
        uSkyLight: { value: new THREE.Color("#a8b4bc") },
        uSunGlow: { value: new THREE.Color("#ffe1ad") },
        uDeepColor: { value: new THREE.Color("#0b1822") },
        uShallowColor: { value: new THREE.Color("#1c323d") },
        uFogColor: { value: new THREE.Color("#8a959e") },
      },
      vertexShader: [
        "uniform float uTime;",
        "varying vec3 vWorldPos;",
        "varying float vWave;",
        "void main() {",
        "  vec4 wp = modelMatrix * vec4(position, 1.0);",
        "  float w1 = sin(wp.x * 0.14 + uTime * 1.10 + wp.z * 0.06) * 0.07;",
        "  float w2 = cos(wp.z * 0.19 - uTime * 0.85 + wp.x * 0.08) * 0.05;",
        "  float w3 = sin((wp.x - wp.z) * 0.36 + uTime * 1.55) * 0.025;",
        "  wp.y += w1 + w2 + w3;",
        "  vWave = w1 + w2 + w3;",
        "  vWorldPos = wp.xyz;",
        "  gl_Position = projectionMatrix * viewMatrix * wp;",
        "}",
      ].join("\n"),
      fragmentShader: [
        "uniform float uTime;",
        "uniform vec3 uSunDir;",
        "uniform vec3 uSkyDark;",
        "uniform vec3 uSkyLight;",
        "uniform vec3 uSunGlow;",
        "uniform vec3 uDeepColor;",
        "uniform vec3 uShallowColor;",
        "uniform vec3 uFogColor;",
        "varying vec3 vWorldPos;",
        "varying float vWave;",
        "void main() {",
        "  vec2 p = vWorldPos.xz;",
        "  // 4-octave wind-driven Loch Craignish wave & capillary normals",
        "  float nx = cos(p.x * 0.42 + uTime * 1.15) * 0.085 + sin(p.y * 0.92 - uTime * 1.65 + p.x * 0.32) * 0.048 + cos((p.x + p.y) * 2.1 + uTime * 2.4) * 0.022;",
        "  float nz = sin(p.y * 0.48 - uTime * 0.95) * 0.085 + cos(p.x * 0.85 + uTime * 1.45) * 0.048 + sin((p.x - p.y) * 2.3 - uTime * 2.2) * 0.022;",
        "  vec3 N = normalize(vec3(nx, 1.0, nz));",
        "  vec3 V = normalize(cameraPosition - vWorldPos);",
        "  vec3 R = reflect(-V, N);",
        "  // Procedural overcast sky + warm low sun-break reflection",
        "  float rElev = clamp(R.y, 0.0, 1.0);",
        "  vec3 skyRefl = mix(uFogColor, mix(uSkyLight, uSkyDark, smoothstep(0.06, 0.55, rElev)), smoothstep(0.0, 0.18, rElev));",
        "  float sunRefl = pow(max(dot(R, uSunDir), 0.0), 8.0);",
        "  skyRefl += uSunGlow * sunRefl * 0.55;",
        "  float fresnel = clamp(0.08 + pow(1.0 - max(dot(N, V), 0.0), 4.0) * 0.86, 0.0, 0.94);",
        "  vec3 H = normalize(uSunDir + V);",
        "  float spec = pow(max(dot(N, H), 0.0), 140.0) * 1.65 + pow(max(dot(N, H), 0.0), 22.0) * 0.28;",
        "  vec3 waterCol = mix(uDeepColor, uShallowColor, clamp(0.45 + vWave * 2.5, 0.0, 1.0));",
        "  vec3 col = mix(waterCol, skyRefl, fresnel) + uSunGlow * spec;",
        "  // Subtle wind-chop crest highlights",
        "  col = mix(col, vec3(0.80, 0.84, 0.88), smoothstep(0.09, 0.15, vWave) * 0.14);",
        "  // Height + distance mist matching the terrain and sky",
        "  float dist = length(cameraPosition - vWorldPos);",
        "  float distFog = 1.0 - exp(-pow(dist * 0.00165, 1.65));",
        "  float sunScatter = pow(max(dot(-V, uSunDir), 0.0), 4.0) * 0.28;",
        "  vec3 fogCol = mix(uFogColor, vec3(0.92, 0.84, 0.70), sunScatter * distFog);",
        "  col = mix(col, fogCol, clamp(distFog, 0.0, 0.96));",
        "  gl_FragColor = vec4(col, 0.95);",
        "  #include <tonemapping_fragment>",
        "  #include <colorspace_fragment>",
        "}",
      ].join("\n"),
    });

    const waterMesh = new THREE.Mesh(waterGeo, this.waterMat);
    waterMesh.position.y = this.meta.seaLevel;
    waterMesh.name = "SeaLochWater";
    this.group.add(waterMesh);
  }

  public update(elapsed: number) {
    if (this.waterMat) this.waterMat.uniforms.uTime.value = elapsed;
  }
}
