import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";

export interface ModularCharacterSpec {
  id: string;
  body: "female_rigged_base" | "male_rigged_base";
  eraOutfit: "scotland_1841_crofter" | "ontario_1850s_pioneer_woman" | "ontario_1850s_pioneer_man";
  primaryClothHex: string;
  secondaryClothHex: string;
  hairTintHex?: string;
  skinWarmth?: number;
  age: "young" | "middle" | "elder";
}

export function applyAntiTilingAndGrime(
  mat: THREE.MeshStandardMaterial,
  opts?: { grimeHeight?: number; grimeStrength?: number; noiseScale?: number; noiseStrength?: number }
): THREE.MeshStandardMaterial {
  const grimeH = opts?.grimeHeight ?? 0.65;
  const grimeS = opts?.grimeStrength ?? 0.42;
  const nScale = opts?.noiseScale ?? 1.45;
  const nStrength = opts?.noiseStrength ?? 0.16;

  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vVbWorldPos;")
      .replace("#include <worldpos_vertex>", "#include <worldpos_vertex>\nvVbWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;");

    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", [
        "#include <common>",
        "varying vec3 vVbWorldPos;",
        "float vbHash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }",
        "float vbNoise(vec2 p){ vec2 i = floor(p); vec2 f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(vbHash(i), vbHash(i+vec2(1,0)), f.x), mix(vbHash(i+vec2(0,1)), vbHash(i+vec2(1,1)), f.x), f.y); }",
      ].join("\n"))
      .replace("#include <color_fragment>", [
        "#include <color_fragment>",
        "float vbN1 = vbNoise(vVbWorldPos.xz * " + nScale.toFixed(2) + " + vVbWorldPos.y * 1.1);",
        "float vbN2 = vbNoise(vVbWorldPos.xy * " + (nScale * 2.3).toFixed(2) + " + vec2(4.2, 1.7));",
        "float vbVar = 1.0 + ((vbN1 * 0.6 + vbN2 * 0.4) - 0.5) * " + (nStrength * 2.0).toFixed(3) + ";",
        "float vbGrime = mix(" + (1.0 - grimeS).toFixed(3) + ", 1.0, smoothstep(0.02, " + grimeH.toFixed(2) + ", vVbWorldPos.y));",
        "diffuseColor.rgb *= vbVar * vbGrime;",
        "diffuseColor.r *= 1.0 + (vbN1 - 0.5) * 0.08;",
        "diffuseColor.b *= 1.0 - (vbN1 - 0.5) * 0.06;",
      ].join("\n"));
  };
  mat.customProgramCacheKey = () => "vb-antitile-" + grimeH + "-" + grimeS + "-" + nScale + "-" + nStrength;
  return mat;
}

export function applyModularClothingSwap(
  mat: THREE.MeshStandardMaterial,
  spec: ModularCharacterSpec
): THREE.MeshStandardMaterial {
  const cloned = mat.clone();
  const cPrimary = new THREE.Color(spec.primaryClothHex);
  const cSecondary = new THREE.Color(spec.secondaryClothHex);
  const skinWarm = spec.skinWarmth ?? 1.02;

  cloned.onBeforeCompile = (shader) => {
    shader.uniforms.uClothPrimary = { value: cPrimary };
    shader.uniforms.uClothSecondary = { value: cSecondary };
    shader.uniforms.uSkinWarm = { value: skinWarm };

    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying float vCharWorldY;")
      .replace("#include <worldpos_vertex>", "#include <worldpos_vertex>\nvCharWorldY = (modelMatrix * vec4(transformed, 1.0)).y;");

    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", [
        "#include <common>",
        "uniform vec3 uClothPrimary;",
        "uniform vec3 uClothSecondary;",
        "uniform float uSkinWarm;",
        "varying float vCharWorldY;",
      ].join("\n"))
      .replace("#include <map_fragment>", [
        "#include <map_fragment>",
        "float luma = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));",
        "float skinHue = smoothstep(0.02, 0.08, diffuseColor.r - diffuseColor.g) * smoothstep(0.005, 0.06, diffuseColor.g - diffuseColor.b);",
        "float belowNeck = 1.0 - smoothstep(1.34, 1.46, vCharWorldY);",
        "float isLightApron = smoothstep(0.56, 0.78, luma);",
        "float isCloth = belowNeck * (1.0 - skinHue);",
        "vec3 targetTint = mix(uClothPrimary, uClothSecondary, isLightApron);",
        "vec3 recolored = vec3(luma * 1.18) * targetTint;",
        "diffuseColor.rgb = mix(diffuseColor.rgb * vec3(uSkinWarm, 1.0, 0.98), mix(diffuseColor.rgb, recolored, 0.80), isCloth);",
      ].join("\n"));
  };
  cloned.customProgramCacheKey = () => "vb-char-" + spec.eraOutfit + "-" + spec.primaryClothHex + "-" + spec.secondaryClothHex;
  return cloned;
}

let _contactTex: THREE.CanvasTexture | null = null;
export function getContactShadowTex(): THREE.CanvasTexture {
  if (_contactTex) return _contactTex;
  const c = document.createElement("canvas");
  c.width = 128; c.height = 128;
  const ctx = c.getContext("2d")!;
  const g = ctx.createRadialGradient(64, 64, 12, 64, 64, 62);
  g.addColorStop(0, "rgba(10, 7, 4, 0.65)");
  g.addColorStop(0.55, "rgba(14, 10, 6, 0.35)");
  g.addColorStop(1, "rgba(14, 10, 6, 0.0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  _contactTex = new THREE.CanvasTexture(c);
  return _contactTex;
}

export function addContactShadow(
  parent: THREE.Group, x: number, y: number, z: number, sx: number, sz: number, opacity = 0.68
): THREE.Mesh {
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(sx, sz),
    new THREE.MeshBasicMaterial({ map: getContactShadowTex(), transparent: true, opacity, depthWrite: false })
  );
  m.rotation.x = -Math.PI / 2;
  m.position.set(x, y, z);
  parent.add(m);
  return m;
}

export function makeRagRugTexture(palette: string[]): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 256; c.height = 160;
  const ctx = c.getContext("2d")!;
  const stripes = 26;
  const sh = c.height / stripes;
  for (let i = 0; i < stripes; i++) {
    ctx.fillStyle = palette[i % palette.length];
    ctx.fillRect(0, i * sh, c.width, sh + 1);
    ctx.fillStyle = "rgba(0,0,0,0.14)";
    for (let x = (i % 2) * 4; x < c.width; x += 8) ctx.fillRect(x, i * sh, 3, sh);
  }
  ctx.strokeStyle = "rgba(25,18,12,0.45)";
  ctx.lineWidth = 8;
  ctx.strokeRect(4, 4, c.width - 8, c.height - 8);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function makeChinkingTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 256; c.height = 64;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#7a6d59";
  ctx.fillRect(0, 0, 256, 64);
  for (let i = 0; i < 650; i++) {
    const x = (i * 37) % 256;
    const y = (i * 53) % 64;
    const r = 2 + (i % 7);
    ctx.fillStyle = i % 3 === 0 ? "rgba(52,42,30,0.32)" : i % 3 === 1 ? "rgba(154,140,118,0.24)" : "rgba(96,82,64,0.26)";
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping; tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 1); tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function makeRoofUndersideTexture(kind: "thatch" | "shake"): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 256; c.height = 256;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = kind === "thatch" ? "#2a2017" : "#362619";
  ctx.fillRect(0, 0, 256, 256);
  if (kind === "thatch") {
    for (let i = 0; i < 950; i++) {
      const x = (i * 41) % 256; const y = (i * 73) % 256;
      ctx.strokeStyle = i % 3 === 0 ? "#4d3c29" : i % 3 === 1 ? "#695439" : "#201710";
      ctx.lineWidth = 1.5 + (i % 2);
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + ((i % 7) - 3) * 3, y + 18 + (i % 14)); ctx.stroke();
    }
    ctx.fillStyle = "rgba(26,18,11,0.75)";
    for (let y = 16; y < 256; y += 32) ctx.fillRect(0, y, 256, 6);
  } else {
    for (let row = 0; row < 12; row++) {
      const y = row * 22;
      for (let col = 0; col < 10; col++) {
        const x = col * 26 + (row % 2) * 11;
        ctx.fillStyle = (row + col) % 3 === 0 ? "#4a3524" : (row + col) % 3 === 1 ? "#5e4631" : "#38281b";
        ctx.fillRect(x, y, 24, 20);
      }
      ctx.fillStyle = "rgba(18,12,8,0.72)"; ctx.fillRect(0, y + 19, 256, 3);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping; tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 2); tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export async function populateLivedInInterior(
  parent: THREE.Group, mediaBase: string, setting: "scotland" | "ontario"
): Promise<{ candleFlame: THREE.Mesh; candleLight: THREE.PointLight; hazeSprites: THREE.Sprite[] }> {
  const woodMat = new THREE.MeshStandardMaterial({ color: "#5e4128", roughness: 0.88, envMapIntensity: 0.72 });
  const darkWoodMat = new THREE.MeshStandardMaterial({ color: "#3d2919", roughness: 0.9, envMapIntensity: 0.65 });
  const linenMat = new THREE.MeshStandardMaterial({ color: "#cfc4ae", roughness: 0.92 });
  const shawlMat = new THREE.MeshStandardMaterial({ color: setting === "ontario" ? "#455a75" : "#6b382c", roughness: 0.92 });
  const leatherMat = new THREE.MeshStandardMaterial({ color: "#402315", roughness: 0.82 });

  const rugPalette = setting === "ontario"
    ? ["#6b3328", "#c2aa84", "#3d526b", "#7a5b38", "#b38d58"]
    : ["#5c2c24", "#46573b", "#8a6d43", "#362b23", "#a89372"];
  const rug = new THREE.Mesh(
    new THREE.PlaneGeometry(2.05, 1.32),
    new THREE.MeshStandardMaterial({ map: makeRagRugTexture(rugPalette), roughness: 0.96 })
  );
  rug.rotation.x = -Math.PI / 2;
  rug.position.set(setting === "ontario" ? -0.55 : 0.05, 0.072, setting === "ontario" ? 0.55 : 0.85);
  rug.receiveShadow = true;
  parent.add(rug);

  addContactShadow(parent, setting === "ontario" ? 0.55 : 1.75, 0.068, setting === "ontario" ? -0.35 : 0.3, 2.3, 1.6, 0.64);
  addContactShadow(parent, setting === "ontario" ? 2.45 : -2.2, 0.068, -1.25, 2.4, 1.9, 0.70);
  addContactShadow(parent, -1.65, 0.068, 0.65, 1.35, 1.35, 0.58);
  const edgeMat = new THREE.MeshBasicMaterial({ color: "#100a06", transparent: true, opacity: 0.42, depthWrite: false });
  const northEdge = new THREE.Mesh(new THREE.PlaneGeometry(7.0, 0.56), edgeMat);
  northEdge.rotation.x = -Math.PI / 2; northEdge.position.set(0, 0.066, -2.25);
  parent.add(northEdge);
  const westEdge = new THREE.Mesh(new THREE.PlaneGeometry(0.56, 4.8), edgeMat);
  westEdge.rotation.x = -Math.PI / 2; westEdge.position.set(-3.35, 0.066, 0);
  parent.add(westEdge);

  const shelfX = setting === "ontario" ? -1.85 : 1.35;
  const shelf = new THREE.Group();
  shelf.position.set(shelfX, 1.62, -2.28);
  const plank = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.06, 0.28), woodMat);
  plank.castShadow = true; shelf.add(plank);
  for (const bx of [-0.58, 0.58]) {
    const br = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.18, 0.22), darkWoodMat);
    br.position.set(bx, -0.11, -0.02); shelf.add(br);
  }
  const crockMat = new THREE.MeshStandardMaterial({ color: "#a8987c", roughness: 0.68 });
  const pewterMat = new THREE.MeshStandardMaterial({ color: "#767b82", roughness: 0.42, metalness: 0.65 });
  for (const [cx, r, h, m] of [[-0.5, 0.09, 0.2, crockMat], [-0.24, 0.075, 0.16, crockMat], [0.05, 0.06, 0.12, pewterMat], [0.24, 0.06, 0.12, pewterMat]] as const) {
    const item = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.85, r, h, 9), m);
    item.position.set(cx, 0.03 + h * 0.5, 0); shelf.add(item);
  }
  const bible = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.07, 0.18), leatherMat);
  bible.position.set(0.52, 0.065, 0.01); shelf.add(bible);
  parent.add(shelf);

  // Natural dried-herb bundles (alpha-tested ragged foliage cards, muted sage & dried heather!)
  const hc = document.createElement("canvas");
  hc.width = 64; hc.height = 128;
  const hctx2 = hc.getContext("2d")!;
  hctx2.clearRect(0, 0, 64, 128);
  hctx2.strokeStyle = "#4d3c28"; hctx2.lineWidth = 3;
  hctx2.beginPath(); hctx2.moveTo(32, 4); hctx2.lineTo(32, 42); hctx2.stroke();
  for (let k = 0; k < 28; k++) {
    const lx = 32 + ((k % 7) - 3) * 6;
    const ly = 36 + (k / 28) * 82;
    hctx2.fillStyle = k % 3 === 0 ? "#4c5935" : k % 3 === 1 ? "#635b3c" : "#3a4528";
    hctx2.beginPath(); hctx2.ellipse(lx, ly, 7, 13, ((k % 5) - 2) * 0.25, 0, Math.PI * 2); hctx2.fill();
  }
  const herbTex = new THREE.CanvasTexture(hc);
  herbTex.colorSpace = THREE.SRGBColorSpace;
  const herbCardMat = new THREE.MeshStandardMaterial({ map: herbTex, alphaTest: 0.35, side: THREE.DoubleSide, roughness: 0.94 });
  const herbAnchorX = setting === "ontario" ? -1.25 : -0.45;
  for (let i = 0; i < 3; i++) {
    const hGrp = new THREE.Group();
    hGrp.position.set(herbAnchorX + i * 0.52, 2.38, -1.78 + (i % 2) * 0.2);
    const p1 = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 0.48), herbCardMat);
    const p2 = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 0.48), herbCardMat);
    p2.rotation.y = Math.PI * 0.5;
    hGrp.add(p1, p2); parent.add(hGrp);
  }

  // Muted folded linen & homespun shawl on wooden wall pegs (no geometric cones!)
  const pegX = setting === "ontario" ? 1.85 : -1.55;
  const pegRail = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.08, 0.05), darkWoodMat);
  pegRail.position.set(pegX, 1.56, -2.35); parent.add(pegRail);
  const hungShawl = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.66, 0.07), shawlMat);
  hungShawl.position.set(pegX - 0.18, 1.22, -2.29); hungShawl.rotation.z = 0.04;
  const hungApron = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.58, 0.05), linenMat);
  hungApron.position.set(pegX + 0.18, 1.25, -2.29); hungApron.rotation.z = -0.03;
  parent.add(hungShawl, hungApron);

  const woodX = setting === "ontario" ? -2.92 : -1.05;
  const woodZ = setting === "ontario" ? 1.38 : -1.55;
  const logGeo = new THREE.CylinderGeometry(0.058, 0.065, 0.56, 7);
  logGeo.rotateZ(Math.PI / 2);
  const woodLogs = new THREE.InstancedMesh(logGeo, woodMat, 11);
  woodLogs.castShadow = true;
  const d = new THREE.Object3D();
  let idx = 0;
  [4, 4, 3].forEach((cnt, r) => {
    for (let c = 0; c < cnt; c++) {
      d.position.set(woodX, 0.12 + r * 0.105, woodZ + (c - (cnt - 1) * 0.5) * 0.125);
      d.rotation.set(0, ((idx % 3) - 1) * 0.06, 0); d.updateMatrix();
      woodLogs.setMatrixAt(idx++, d.matrix);
    }
  });
  parent.add(woodLogs);

  const cX = setting === "ontario" ? 0.15 : 1.55;
  const cZ = setting === "ontario" ? -0.45 : 0.25;
  const cY = 0.85;
  const holder = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.03, 10), pewterMat);
  holder.position.set(cX, cY, cZ);
  const wax = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.024, 0.14, 8), linenMat);
  wax.position.set(cX, cY + 0.08, cZ);
  const candleFlame = new THREE.Mesh(new THREE.ConeGeometry(0.018, 0.055, 6), new THREE.MeshBasicMaterial({ color: "#ffe394" }));
  candleFlame.position.set(cX, cY + 0.17, cZ);
  const candleLight = new THREE.PointLight("#ffbe6b", 1.9, 4.2, 1.8);
  candleLight.position.set(cX, cY + 0.24, cZ);
  parent.add(holder, wax, candleFlame, candleLight);

  const hazeCanvas = document.createElement("canvas");
  hazeCanvas.width = 96; hazeCanvas.height = 96;
  const hctx = hazeCanvas.getContext("2d")!;
  const hg = hctx.createRadialGradient(48, 48, 4, 48, 48, 46);
  hg.addColorStop(0, "rgba(255, 224, 178, 0.22)");
  hg.addColorStop(0.55, "rgba(225, 200, 170, 0.10)");
  hg.addColorStop(1, "rgba(210, 195, 180, 0.0)");
  hctx.fillStyle = hg; hctx.fillRect(0, 0, 96, 96);
  const hazeTex = new THREE.CanvasTexture(hazeCanvas);
  const hazeSprites: THREE.Sprite[] = [];
  const hearthX = setting === "ontario" ? -2.75 : 0.25;
  for (let i = 0; i < 3; i++) {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: hazeTex, transparent: true, depthWrite: false, opacity: 0.34 }));
    sp.position.set(hearthX + (i - 1) * 0.45, 1.05 + i * 0.42, 0.1);
    sp.scale.setScalar(1.65 + i * 0.38);
    parent.add(sp); hazeSprites.push(sp);
  }

  const loader = new GLTFLoader();
  const loadSafe = (url: string) => loader.loadAsync(url).catch(() => null);
  const pBase = mediaBase + "props/";
  const [bucketG, potG, jugG, bowlG, axeG] = await Promise.all([
    loadSafe(pBase + "wooden_bucket_01/wooden_bucket_01_1k.gltf"),
    loadSafe(pBase + "ceramic_pot/ceramic_pot_1k.gltf"),
    loadSafe(pBase + "jug_01/jug_01_1k.gltf"),
    loadSafe(pBase + "wooden_bowl_01/wooden_bowl_01_1k.gltf"),
    loadSafe(pBase + "wooden_axe_02/wooden_axe_02_1k.gltf"),
  ]);
  const place = (gltf: any, x: number, y: number, z: number, scale: number, rotY = 0) => {
    if (!gltf) return;
    const r = gltf.scene.clone(true) as THREE.Group;
    r.scale.setScalar(scale); r.rotation.y = rotY; r.updateMatrixWorld(true);
    const b = new THREE.Box3().setFromObject(r);
    r.position.set(x, y - b.min.y, z);
    r.traverse((o) => { if ((o as THREE.Mesh).isMesh) { (o as THREE.Mesh).castShadow = true; (o as THREE.Mesh).receiveShadow = true; } });
    parent.add(r);
  };
  if (setting === "ontario") {
    place(bucketG, 1.92, 0.06, 1.72, 1.15, 0.4);
    place(potG, -2.55, 0.06, -0.78, 1.25, 0.8);
    place(jugG, 0.55, 0.85, -0.18, 1.05, -0.5);
    place(bowlG, 0.85, 0.85, -0.45, 1.15, 0.3);
    place(axeG, -2.42, 0.06, 1.62, 1.1, 0.7);
  } else {
    place(bucketG, 2.35, 0.06, 1.55, 1.1, -0.3);
    place(potG, -0.55, 0.06, -0.95, 1.2, 0.5);
    place(jugG, 1.82, 0.84, 0.12, 1.0, 0.4);
    place(bowlG, 1.62, 0.84, 0.48, 1.1, -0.2);
    place(axeG, -1.55, 0.06, -1.62, 1.05, 1.1);
  }
  return { candleFlame, candleLight, hazeSprites };
}

function makeLeafClusterTex(palette: [string, string, string]): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 256; c.height = 256;
  const ctx = c.getContext("2d")!;
  ctx.clearRect(0, 0, 256, 256);
  ctx.strokeStyle = "#3c2a1c"; ctx.lineWidth = 4;
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.3;
    ctx.beginPath(); ctx.moveTo(128, 128); ctx.lineTo(128 + Math.cos(a) * 86, 128 + Math.sin(a) * 86); ctx.stroke();
  }
  for (let i = 0; i < 52; i++) {
    const a = (i * 2.39996) % (Math.PI * 2);
    const rad = 16 + Math.sqrt(i / 52) * 94;
    const lx = 128 + Math.cos(a) * rad; const ly = 128 + Math.sin(a) * rad;
    ctx.save(); ctx.translate(lx, ly); ctx.rotate(a + (i % 3) * 0.4);
    ctx.fillStyle = palette[i % 3];
    ctx.beginPath(); ctx.ellipse(0, 0, 20 + (i % 6) * 2, 11 + (i % 4) * 2, 0, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function buildRealisticTrees(
  parent: THREE.Object3D, barkTexUrl: string, setting: "scotland" | "ontario", getGroundY: (x: number, z: number) => number
): { updateWind: (elapsed: number) => void } {
  const loader = new THREE.TextureLoader();
  const barkMap = loader.load(barkTexUrl);
  barkMap.wrapS = THREE.RepeatWrapping; barkMap.wrapT = THREE.RepeatWrapping; barkMap.colorSpace = THREE.SRGBColorSpace;
  const barkMat = new THREE.MeshStandardMaterial({
    map: barkMap, color: setting === "scotland" ? "#b6afa2" : "#7a5e44", roughness: 0.92, envMapIntensity: 0.72,
  });
  const spots: Array<[number, number, number, 0 | 1 | 2]> = setting === "ontario" ? [
    [-13.5, -10.5, 1.25, 0], [-9.5, -12.6, 1.35, 1], [-5.2, -13.2, 1.18, 0],
    [-0.8, -13.8, 1.38, 2], [3.8, -13.4, 1.22, 1], [8.4, -12.8, 1.3, 0],
    [13.5, -11.2, 1.28, 2], [-15.2, -4.5, 1.2, 1], [-15.6, 1.8, 1.15, 0],
    [15.4, -5.8, 1.26, 0], [15.8, 2.2, 1.18, 2], [-14.2, -15.5, 1.45, 0],
    [-7.4, -16.8, 1.4, 2], [1.5, -17.5, 1.35, 0], [10.8, -16.5, 1.42, 1],
  ] : [
    [-14.5, -7.5, 1.05, 0], [-11.8, -9.8, 0.95, 1], [11.5, -9.2, 1.15, 2],
    [14.2, -5.4, 1.05, 0], [-15.2, 3.2, 0.92, 1], [13.8, 3.6, 1.1, 2],
  ];
  const limbGeo = new THREE.CylinderGeometry(0.11, 0.24, 3.4, 7);
  limbGeo.translate(0, 1.7, 0);
  const limbsMesh = new THREE.InstancedMesh(limbGeo, barkMat, spots.length * 4);
  limbsMesh.castShadow = true; limbsMesh.receiveShadow = true;

  const cardGeo = new THREE.BufferGeometry();
  const s = 1.65;
  const pos = new Float32Array([-s,-s,0, s,-s,0, s,s,0, -s,s,0, 0,-s,-s, 0,-s,s, 0,s,s, 0,s,-s, -s,0,-s, s,0,-s, s,0,s, -s,0,s]);
  const uv = new Float32Array([0,0,1,0,1,1,0,1, 0,0,1,0,1,1,0,1, 0,0,1,0,1,1,0,1]);
  const norm = new Float32Array([0,0.6,0.8,0,0.6,0.8,0,0.6,0.8,0,0.6,0.8, 0.8,0.6,0,0.8,0.6,0,0.8,0.6,0,0.8,0.6,0, 0,1,0,0,1,0,0,1,0,0,1,0]);
  cardGeo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  cardGeo.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  cardGeo.setAttribute("normal", new THREE.BufferAttribute(norm, 3));
  cardGeo.setIndex([0,1,2,0,2,3, 4,5,6,4,6,7, 8,9,10,8,10,11]);

  const windUniform = { value: 0 };
  const palettes: Array<[string, string, string]> = setting === "ontario" ? [
    ["#b35c26", "#d17e32", "#8c421c"], ["#3e632c", "#567d39", "#2e4d20"], ["#5c7532", "#7c9140", "#455924"],
  ] : [
    ["#6a8244", "#8aa158", "#506633"], ["#5a7038", "#9c442c", "#47592c"], ["#2d4a30", "#3d5e3e", "#1e3622"],
  ];
  const leafMats = palettes.map((pal, idx) => {
    const m = new THREE.MeshStandardMaterial({ map: makeLeafClusterTex(pal), alphaTest: 0.36, alphaToCoverage: true, side: THREE.DoubleSide, roughness: 0.88, envMapIntensity: 0.78 });
    m.onBeforeCompile = (shader) => {
      shader.uniforms.uWindTime = windUniform;
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", "#include <common>\nuniform float uWindTime;")
        .replace("#include <begin_vertex>", "#include <begin_vertex>\nfloat wPhase = uWindTime * 1.45 + instanceMatrix[3][0] * 0.4 + instanceMatrix[3][2] * 0.3;\ntransformed.x += sin(wPhase) * 0.11 * (position.y + 1.5) * 0.35;");
    };
    m.customProgramCacheKey = () => "vb-tree-wind-" + setting + "-" + idx;
    return m;
  });

  const clustersBySpecies: Array<Array<[number, number, number, number, number]>> = [[], [], []];
  const dummy = new THREE.Object3D();
  let lIdx = 0;
  spots.forEach(([tx, tz, sc, sp], i) => {
    const gy = getGroundY(tx, tz);
    dummy.position.set(tx, gy - 0.15, tz);
    dummy.rotation.set(((i % 3) - 1) * 0.04, i * 1.2, ((i % 2) - 0.5) * 0.04);
    dummy.scale.set(sc, sc * 1.15, sc); dummy.updateMatrix();
    limbsMesh.setMatrixAt(lIdx++, dummy.matrix);
    for (let b = 0; b < 3; b++) {
      const a = (b / 3) * Math.PI * 2 + i * 0.9;
      dummy.position.set(tx, gy + 2.3 * sc, tz);
      dummy.rotation.set(Math.sin(a) * 0.62, a, -Math.cos(a) * 0.62);
      dummy.scale.set(sc * 0.55, sc * 0.68, sc * 0.55); dummy.updateMatrix();
      limbsMesh.setMatrixAt(lIdx++, dummy.matrix);
      clustersBySpecies[sp].push([tx + Math.cos(a) * 1.25 * sc, gy + (3.6 + (b % 2) * 0.55) * sc, tz + Math.sin(a) * 1.25 * sc, sc * 0.88, a]);
      clustersBySpecies[sp].push([tx + Math.cos(a + 0.55) * 0.85 * sc, gy + (4.35 + (b % 2) * 0.4) * sc, tz + Math.sin(a + 0.55) * 0.85 * sc, sc * 0.78, a + 1.1]);
    }
    clustersBySpecies[sp].push([tx, gy + 4.9 * sc, tz, sc * 0.92, i * 0.7]);
  });
  parent.add(limbsMesh);
  clustersBySpecies.forEach((list, sp) => {
    if (!list.length) return;
    const im = new THREE.InstancedMesh(cardGeo, leafMats[sp], list.length);
    im.castShadow = true; im.receiveShadow = true;
    list.forEach(([cx, cy, cz, cs, rot], i) => {
      dummy.position.set(cx, cy, cz); dummy.rotation.set(((i % 3) - 1) * 0.14, rot, ((i % 2) - 0.5) * 0.12);
      dummy.scale.set(cs, cs * 0.92, cs); dummy.updateMatrix(); im.setMatrixAt(i, dummy.matrix);
    });
    parent.add(im);
  });
  return { updateWind: (elapsed: number) => { windUniform.value = elapsed; } };
}

export function upgradeAnimalShading(root: THREE.Object3D): void {
  root.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) {
      const m = o as THREE.Mesh;
      if (m.geometry && m.geometry.attributes.position) m.geometry.computeVertexNormals();
      const mats = Array.isArray(m.material) ? m.material : [m.material];
      for (const mat of mats) {
        if (mat && "roughness" in mat) {
          const std = mat as THREE.MeshStandardMaterial;
          std.flatShading = false;
          std.roughness = Math.max(0.84, std.roughness ?? 0.88);
          std.metalness = 0.0;
          std.envMapIntensity = 0.78;
          std.needsUpdate = true;
        }
      }
    }
  });
}
