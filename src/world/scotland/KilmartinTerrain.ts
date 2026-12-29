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
        h = this.pad.targetY + (h - this.pad.targetY) * smooth;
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

  public isOnFootpath(x: number, z: number): boolean {
    const dMain = Math.abs(x - Math.sin(z * 0.14) * 1.1);
    if (z >= -11 && z <= 14 && dMain < 1.35) return true;
    // Path from SE hillside spawn (11, -3) to croft front (0, -9)
    const ts = Math.max(0, Math.min(1, ((x - 11) * -11 + (z + 3) * -6) / (11 * 11 + 6 * 6)));
    const sx = 11 - 11 * ts;
    const sz = -3 - 6 * ts;
    if (Math.hypot(x - sx, z - sz) < 1.15) return true;
    // Path to standing stones
    const t = Math.max(0, Math.min(1, ((-x) * 26 + (-z - 2) * 30) / (26 * 26 + 30 * 30)));
    const px = -26 * t;
    const pz = -2 - 30 * t;
    if (Math.hypot(x - px, z - pz) < 1.25) return true;
    // Path down to sea loch
    const tw = Math.max(0, Math.min(1, (-x) / 115));
    const wz = 4 * (1 - tw) + Math.sin(tw * Math.PI * 2) * 4.5;
    if (Math.hypot(x - -115 * tw, z - wz) < 1.4) return true;
    return false;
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
    const texGrass = this.loadTiledTex(loader, "media/textures/aerial_grass_rock_diff.jpg", true, maxAniso);
    const texGrassNor = this.loadTiledTex(loader, "media/textures/aerial_grass_rock_nor.jpg", false, maxAniso);
    const texHeather = this.loadTiledTex(loader, "media/textures/forest_ground_04_diff.jpg", true, maxAniso);
    const texRock = this.loadTiledTex(loader, "media/textures/cliff_side_diff.jpg", true, maxAniso);
    const texMud = this.loadTiledTex(loader, "media/textures/brown_mud_rocks_01_diff.jpg", true, maxAniso);
    const texShingle = this.loadTiledTex(loader, "media/textures/dry_river_pebbles_diff.jpg", true, maxAniso);

    const terrainMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.94,
      metalness: 0.02,
      normalMap: texGrassNor,
      normalScale: new THREE.Vector2(0.95, 0.95),
      vertexColors: true,
    });

    const seaLevel = this.meta.seaLevel;
    terrainMat.onBeforeCompile = (shader) => {
      shader.uniforms.uGrass = { value: texGrass };
      shader.uniforms.uHeather = { value: texHeather };
      shader.uniforms.uRock = { value: texRock };
      shader.uniforms.uMud = { value: texMud };
      shader.uniforms.uShingle = { value: texShingle };
      shader.uniforms.uSeaLevel = { value: seaLevel };

      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", [
          "#include <common>",
          "varying vec3 vWorldPos;",
          "varying vec3 vWorldNorm;",
          "varying float vPathWeight;"
        ].join("\n"))
        .replace("#include <begin_vertex>", [
          "#include <begin_vertex>",
          "vec4 wp = modelMatrix * vec4(transformed, 1.0);",
          "vWorldPos = wp.xyz;",
          "vWorldNorm = normalize(mat3(modelMatrix) * objectNormal);",
          "vPathWeight = color.r;"
        ].join("\n"));

      shader.fragmentShader = shader.fragmentShader
        .replace("#include <common>", [
          "#include <common>",
          "uniform sampler2D uGrass;",
          "uniform sampler2D uHeather;",
          "uniform sampler2D uRock;",
          "uniform sampler2D uMud;",
          "uniform sampler2D uShingle;",
          "uniform float uSeaLevel;",
          "varying vec3 vWorldPos;",
          "varying vec3 vWorldNorm;",
          "varying float vPathWeight;",
          "float hash21(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }",
          "float vnoise(vec2 p){ vec2 i=floor(p); vec2 f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(hash21(i),hash21(i+vec2(1,0)),f.x),mix(hash21(i+vec2(0,1)),hash21(i+vec2(1,1)),f.x),f.y); }"
        ].join("\n"))
        .replace("#include <color_fragment>", [
          "vec2 uvNear = vWorldPos.xz * 0.14;",
          "vec2 uvFar = vWorldPos.xz * 0.032;",
          "float nMacro = vnoise(vWorldPos.xz * 0.022) * 0.65 + vnoise(vWorldPos.xz * 0.07) * 0.35;",
          "float nDetail = vnoise(vWorldPos.xz * 0.25);",
          "// Rich moody Scottish Highland olive-russet turf & deep moorland heather",
          "vec3 colGrass = mix(texture2D(uGrass, uvNear).rgb, texture2D(uGrass, uvFar).rgb, 0.35) * vec3(0.56, 0.58, 0.38) * (0.80 + nMacro * 0.34);",
          "vec3 colHeather = texture2D(uHeather, uvNear * 1.1).rgb * (0.82 + nMacro * 0.28);",
          "vec3 heatherTint = mix(vec3(0.50, 0.38, 0.26), vec3(0.42, 0.27, 0.34), smoothstep(0.42, 0.80, nMacro));",
          "colHeather *= heatherTint;",
          "vec3 colRock = texture2D(uRock, uvNear * 0.85).rgb * vec3(0.52, 0.54, 0.52);",
          "vec3 colMud = texture2D(uMud, uvNear * 1.2).rgb * vec3(0.48, 0.41, 0.33);",
          "vec3 colShingle = texture2D(uShingle, uvNear * 1.3).rgb * vec3(0.50, 0.49, 0.45);",
          "float h = vWorldPos.y;",
          "float slope = 1.0 - clamp(vWorldNorm.y, 0.0, 1.0);",
          "float heatherW = smoothstep(8.0, 32.0, h + (nMacro - 0.5) * 16.0) * 0.72 + smoothstep(0.52, 0.84, nMacro) * 0.36;",
          "vec3 surf = mix(colGrass, colHeather, clamp(heatherW, 0.0, 0.88));",
          "float rockW = smoothstep(0.18, 0.42, slope + (nDetail - 0.5) * 0.08);",
          "surf = mix(surf, colRock, rockW);",
          "float shoreW = 1.0 - smoothstep(uSeaLevel + 0.2, uSeaLevel + 2.1, h);",
          "surf = mix(surf, colShingle, shoreW);",
          "float wetBand = 1.0 - smoothstep(uSeaLevel - 0.2, uSeaLevel + 0.9, h);",
          "surf *= mix(1.0, 0.48, wetBand);",
          "float pathW = clamp(vPathWeight * (0.72 + nDetail * 0.30), 0.0, 0.85);",
          "surf = mix(surf, colMud, pathW);",
          "diffuseColor.rgb = surf;"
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
      let pathW = this.isOnFootpath(x, z) ? 1.0 : 0.0;
      const distCroft = Math.hypot(x, z + 14);
      if (distCroft < 9.0) pathW = Math.max(pathW, 1.0 - Math.max(0, (distCroft - 5.2) / 3.8));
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
        uSunDir: { value: new THREE.Vector3(-0.68, 0.24, -0.69).normalize() },
        uSkyColor: { value: new THREE.Color("#88939a") },
        uDeepColor: { value: new THREE.Color("#0c1820") },
        uShallowColor: { value: new THREE.Color("#1d313a") },
        uFogColor: { value: new THREE.Color("#7a858d") },
        uFogDensity: { value: 0.0021 },
      },
      vertexShader: [
        "uniform float uTime;",
        "varying vec3 vWorldPos;",
        "varying float vWave;",
        "void main() {",
        "  vec4 wp = modelMatrix * vec4(position, 1.0);",
        "  float w1 = sin(wp.x * 0.14 + uTime * 1.15 + wp.z * 0.06) * 0.08;",
        "  float w2 = cos(wp.z * 0.19 - uTime * 0.90 + wp.x * 0.08) * 0.06;",
        "  float w3 = sin((wp.x - wp.z) * 0.36 + uTime * 1.6) * 0.025;",
        "  wp.y += w1 + w2 + w3;",
        "  vWave = w1 + w2 + w3;",
        "  vWorldPos = wp.xyz;",
        "  gl_Position = projectionMatrix * viewMatrix * wp;",
        "}"
      ].join("\n"),
      fragmentShader: [
        "uniform float uTime;",
        "uniform vec3 uSunDir;",
        "uniform vec3 uSkyColor;",
        "uniform vec3 uDeepColor;",
        "uniform vec3 uShallowColor;",
        "uniform vec3 uFogColor;",
        "uniform float uFogDensity;",
        "varying vec3 vWorldPos;",
        "varying float vWave;",
        "void main() {",
        "  vec2 p = vWorldPos.xz;",
        "  float nx = cos(p.x * 0.45 + uTime * 1.2) * 0.11 + sin(p.y * 0.9 - uTime * 1.7 + p.x * 0.3) * 0.05;",
        "  float nz = sin(p.y * 0.52 - uTime * 1.0) * 0.11 + cos(p.x * 0.85 + uTime * 1.5) * 0.05;",
        "  vec3 N = normalize(vec3(nx, 1.0, nz));",
        "  vec3 V = normalize(cameraPosition - vWorldPos);",
        "  float fresnel = clamp(0.16 + pow(1.0 - max(dot(N, V), 0.0), 3.4) * 0.78, 0.0, 0.92);",
        "  vec3 H = normalize(uSunDir + V);",
        "  float spec = pow(max(dot(N, H), 0.0), 84.0) * 1.25 + pow(max(dot(N, H), 0.0), 14.0) * 0.24;",
        "  vec3 waterCol = mix(uDeepColor, uShallowColor, clamp(0.45 + vWave * 2.2, 0.0, 1.0));",
        "  vec3 col = mix(waterCol, uSkyColor * (0.88 + vWave * 0.5), fresnel) + vec3(1.0, 0.90, 0.72) * spec;",
        "  col = mix(col, vec3(0.76, 0.80, 0.84), smoothstep(0.11, 0.17, vWave) * 0.16);",
        "  float dist = length(cameraPosition - vWorldPos);",
        "  float fogFactor = 1.0 - exp(-pow(dist * uFogDensity, 2.0));",
        "  col = mix(col, uFogColor, clamp(fogFactor, 0.0, 1.0));",
        "  gl_FragColor = vec4(col, 0.94);",
        "  #include <tonemapping_fragment>",
        "  #include <colorspace_fragment>",
        "}"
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
