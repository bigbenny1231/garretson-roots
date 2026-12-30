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
  const grimeH = opts?.grimeHeight ?? 0.68;
  const grimeS = opts?.grimeStrength ?? 0.45;
  const nScale = opts?.noiseScale ?? 1.45;
  const nStrength = opts?.noiseStrength ?? 0.18;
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

let _fabricBump: THREE.CanvasTexture | null = null;
export function getFabricMicroBump(): THREE.CanvasTexture {
  if (_fabricBump) return _fabricBump;
  const c = document.createElement("canvas"); c.width = 128; c.height = 128;
  const ctx = c.getContext("2d")!; ctx.fillStyle = "#808080"; ctx.fillRect(0, 0, 128, 128);
  for (let y = 0; y < 128; y += 2) {
    for (let x = 0; x < 128; x += 2) {
      const v = ((x + y) % 4 === 0) ? 148 : 112;
      ctx.fillStyle = "rgb(" + v + "," + v + "," + v + ")";
      ctx.fillRect(x, y, 2, 2);
    }
  }
  _fabricBump = new THREE.CanvasTexture(c);
  _fabricBump.wrapS = THREE.RepeatWrapping; _fabricBump.wrapT = THREE.RepeatWrapping;
  _fabricBump.repeat.set(14, 14);
  return _fabricBump;
}

export function applyModularClothingSwap(
  mat: THREE.MeshStandardMaterial, spec: ModularCharacterSpec
): THREE.MeshStandardMaterial {
  const cloned = mat.clone();
  cloned.bumpMap = getFabricMicroBump(); cloned.bumpScale = 0.008;
  const cPrimary = new THREE.Color(spec.primaryClothHex);
  const cSecondary = new THREE.Color(spec.secondaryClothHex);
  const skinWarm = spec.skinWarmth ?? 1.03;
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
  const c = document.createElement("canvas"); c.width = 128; c.height = 128;
  const ctx = c.getContext("2d")!;
  const g = ctx.createRadialGradient(64, 64, 12, 64, 64, 62);
  g.addColorStop(0, "rgba(10, 7, 4, 0.68)");
  g.addColorStop(0.55, "rgba(14, 10, 6, 0.36)");
  g.addColorStop(1, "rgba(14, 10, 6, 0.0)");
  ctx.fillStyle = g; ctx.fillRect(0, 0, 128, 128);
  _contactTex = new THREE.CanvasTexture(c); return _contactTex;
}

export function addContactShadow(
  parent: THREE.Group, x: number, y: number, z: number, sx: number, sz: number, opacity = 0.68
): THREE.Mesh {
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(sx, sz),
    new THREE.MeshBasicMaterial({ map: getContactShadowTex(), transparent: true, opacity, depthWrite: false })
  );
  m.rotation.x = -Math.PI / 2; m.position.set(x, y, z); parent.add(m); return m;
}

export function makeRagRugTexture(palette: string[]): THREE.CanvasTexture {
  const c = document.createElement("canvas"); c.width = 256; c.height = 160;
  const ctx = c.getContext("2d")!; const stripes = 26; const sh = c.height / stripes;
  for (let i = 0; i < stripes; i++) {
    ctx.fillStyle = palette[i % palette.length]; ctx.fillRect(0, i * sh, c.width, sh + 1);
    ctx.fillStyle = "rgba(0,0,0,0.14)";
    for (let x = (i % 2) * 4; x < c.width; x += 8) ctx.fillRect(x, i * sh, 3, sh);
  }
  ctx.strokeStyle = "rgba(25,18,12,0.45)"; ctx.lineWidth = 8; ctx.strokeRect(4, 4, c.width - 8, c.height - 8);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; return tex;
}

export function makeChinkingTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas"); c.width = 256; c.height = 64;
  const ctx = c.getContext("2d")!; ctx.fillStyle = "#7a6d59"; ctx.fillRect(0, 0, 256, 64);
  for (let i = 0; i < 650; i++) {
    const x = (i * 37) % 256; const y = (i * 53) % 64; const r = 2 + (i % 7);
    ctx.fillStyle = i % 3 === 0 ? "rgba(52,42,30,0.34)" : i % 3 === 1 ? "rgba(154,140,118,0.24)" : "rgba(96,82,64,0.26)";
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c); tex.wrapS = THREE.RepeatWrapping; tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 1); tex.colorSpace = THREE.SRGBColorSpace; return tex;
}

export function makeRoofUndersideTexture(kind: "thatch" | "shake"): THREE.CanvasTexture {
  const c = document.createElement("canvas"); c.width = 512; c.height = 512;
  const ctx = c.getContext("2d")!;
  if (kind === "thatch") {
    ctx.fillStyle = "#221810"; ctx.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 3200; i++) {
      const x = (i * 79) % 512; const y = (i * 131) % 512; const len = 34 + (i % 46); const lean = ((i % 11) - 5) * 1.4;
      ctx.strokeStyle = i % 5 === 0 ? "#4d3c28" : i % 5 === 1 ? "#3a2b1c" : i % 5 === 2 ? "#5e4a32" : i % 5 === 3 ? "#2b2016" : "#1a130c";
      ctx.lineWidth = 1.2 + (i % 3) * 0.65;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + lean, y + len); ctx.stroke();
    }
    const soot = ctx.createRadialGradient(256, 220, 20, 256, 240, 260);
    soot.addColorStop(0, "rgba(10, 8, 6, 0.72)"); soot.addColorStop(0.55, "rgba(16, 12, 9, 0.36)"); soot.addColorStop(1, "rgba(16, 12, 9, 0.0)");
    ctx.fillStyle = soot; ctx.fillRect(0, 0, 512, 512);
  } else {
    ctx.fillStyle = "#312217"; ctx.fillRect(0, 0, 512, 512);
    for (let col = 0; col < 18; col++) {
      const bx = col * 29; const bw = 27 + (col % 3);
      for (let row = 0; row < 4; row++) {
        const by = row * 128 + ((col % 2) * 32) - 16;
        const tones = ["#4a3423", "#3d2a1b", "#573f2b", "#443020", "#352417"];
        ctx.fillStyle = tones[(col * 3 + row) % tones.length]; ctx.fillRect(bx, by, bw, 126);
        ctx.strokeStyle = "rgba(18, 12, 7, 0.28)"; ctx.lineWidth = 1;
        for (let g = 3; g < bw; g += 4) { ctx.beginPath(); ctx.moveTo(bx + g, by); ctx.lineTo(bx + g + ((g % 3) - 1), by + 126); ctx.stroke(); }
        ctx.fillStyle = "rgba(14, 9, 5, 0.65)"; ctx.fillRect(bx, by + 124, bw, 3);
      }
    }
  }
  const tex = new THREE.CanvasTexture(c); tex.wrapS = THREE.RepeatWrapping; tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2.2, 1.4); tex.colorSpace = THREE.SRGBColorSpace; return tex;
}

export function makeRealisticFlameTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas"); c.width = 128; c.height = 192;
  const ctx = c.getContext("2d")!; ctx.clearRect(0, 0, 128, 192);
  const drawTongue = (cx: number, w: number, h: number, lean: number) => {
    const g = ctx.createLinearGradient(cx, 186, cx + lean, 186 - h);
    g.addColorStop(0.0, "rgba(255, 224, 122, 0.92)");
    g.addColorStop(0.28, "rgba(255, 130, 22, 0.88)");
    g.addColorStop(0.68, "rgba(214, 52, 8, 0.62)");
    g.addColorStop(1.0, "rgba(155, 20, 4, 0.0)");
    ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(cx - w, 186);
    ctx.quadraticCurveTo(cx - w * 0.9, 186 - h * 0.55, cx + lean, 186 - h);
    ctx.quadraticCurveTo(cx + w * 0.9, 186 - h * 0.55, cx + w, 186); ctx.closePath(); ctx.fill();
  };
  drawTongue(40, 22, 128, -10); drawTongue(86, 20, 118, 12); drawTongue(64, 28, 166, 3);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; return tex;
}

export async function populateLivedInInterior(
  parent: THREE.Group, mediaBase: string, setting: "scotland" | "ontario"
): Promise<{ candleFlame: THREE.Mesh; candleLight: THREE.PointLight; hazeSprites: THREE.Sprite[] }> {
  const woodMat = new THREE.MeshStandardMaterial({ color: "#5e4128", roughness: 0.88, envMapIntensity: 0.72 });
  const darkWoodMat = new THREE.MeshStandardMaterial({ color: "#3d2919", roughness: 0.9, envMapIntensity: 0.65 });
  const linenMat = new THREE.MeshStandardMaterial({ color: "#cfc4ae", roughness: 0.92 });
  const shawlMat = new THREE.MeshStandardMaterial({ color: setting === "ontario" ? "#3c4e66" : "#6b382c", roughness: 0.92 });
  const leatherMat = new THREE.MeshStandardMaterial({ color: "#402315", roughness: 0.82 });
  const rugPalette = setting === "ontario" ? ["#6b3328", "#c2aa84", "#3d526b", "#7a5b38", "#b38d58"] : ["#5c2c24", "#46573b", "#8a6d43", "#362b23", "#a89372"];
  const rug = new THREE.Mesh(new THREE.PlaneGeometry(2.05, 1.32), new THREE.MeshStandardMaterial({ map: makeRagRugTexture(rugPalette), roughness: 0.96 }));
  rug.rotation.x = -Math.PI / 2; rug.position.set(setting === "ontario" ? -0.55 : 0.05, 0.072, setting === "ontario" ? 0.55 : 0.85); rug.receiveShadow = true; parent.add(rug);
  addContactShadow(parent, setting === "ontario" ? 0.55 : 1.75, 0.068, setting === "ontario" ? -0.35 : 0.3, 2.3, 1.6, 0.66);
  addContactShadow(parent, setting === "ontario" ? 2.45 : -2.2, 0.068, -1.25, 2.4, 1.9, 0.72);
  addContactShadow(parent, -1.65, 0.068, 0.65, 1.35, 1.35, 0.58);
  const edgeMat = new THREE.MeshBasicMaterial({ color: "#0e0905", transparent: true, opacity: 0.45, depthWrite: false });
  const northEdge = new THREE.Mesh(new THREE.PlaneGeometry(7.0, 0.58), edgeMat); northEdge.rotation.x = -Math.PI / 2; northEdge.position.set(0, 0.066, -2.25); parent.add(northEdge);
  const westEdge = new THREE.Mesh(new THREE.PlaneGeometry(0.58, 4.8), edgeMat); westEdge.rotation.x = -Math.PI / 2; westEdge.position.set(-3.35, 0.066, 0); parent.add(westEdge);
  const shelfX = setting === "ontario" ? -1.85 : 1.35;
  const shelf = new THREE.Group(); shelf.position.set(shelfX, 1.62, -2.28);
  const plank = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.06, 0.28), woodMat); plank.castShadow = true; shelf.add(plank);
  for (const bx of [-0.58, 0.58]) { const br = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.18, 0.22), darkWoodMat); br.position.set(bx, -0.11, -0.02); shelf.add(br); }
  const crockMat = new THREE.MeshStandardMaterial({ color: "#a8987c", roughness: 0.68 });
  const pewterMat = new THREE.MeshStandardMaterial({ color: "#767b82", roughness: 0.42, metalness: 0.65 });
  for (const [cx, r, h, m] of [[-0.5, 0.09, 0.2, crockMat], [-0.24, 0.075, 0.16, crockMat], [0.05, 0.06, 0.12, pewterMat], [0.24, 0.06, 0.12, pewterMat]] as const) {
    const item = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.85, r, h, 9), m); item.position.set(cx, 0.03 + h * 0.5, 0); shelf.add(item);
  }
  const bible = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.07, 0.18), leatherMat); bible.position.set(0.52, 0.065, 0.01); shelf.add(bible); parent.add(shelf);
  const hc = document.createElement("canvas"); hc.width = 64; hc.height = 128;
  const hctx2 = hc.getContext("2d")!; hctx2.clearRect(0, 0, 64, 128);
  hctx2.strokeStyle = "#4d3c28"; hctx2.lineWidth = 3; hctx2.beginPath(); hctx2.moveTo(32, 4); hctx2.lineTo(32, 42); hctx2.stroke();
  for (let k = 0; k < 28; k++) {
    const lx = 32 + ((k % 7) - 3) * 6; const ly = 36 + (k / 28) * 82;
    hctx2.fillStyle = k % 3 === 0 ? "#4c5935" : k % 3 === 1 ? "#635b3c" : "#3a4528";
    hctx2.beginPath(); hctx2.ellipse(lx, ly, 7, 13, ((k % 5) - 2) * 0.25, 0, Math.PI * 2); hctx2.fill();
  }
  const herbTex = new THREE.CanvasTexture(hc); herbTex.colorSpace = THREE.SRGBColorSpace;
  const herbCardMat = new THREE.MeshStandardMaterial({ map: herbTex, alphaTest: 0.35, side: THREE.DoubleSide, roughness: 0.94 });
  const herbAnchorX = setting === "ontario" ? -1.25 : -0.45;
  for (let i = 0; i < 3; i++) {
    const hGrp = new THREE.Group(); hGrp.position.set(herbAnchorX + i * 0.52, 2.38, -1.78 + (i % 2) * 0.2);
    const p1 = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 0.48), herbCardMat);
    const p2 = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 0.48), herbCardMat); p2.rotation.y = Math.PI * 0.5;
    hGrp.add(p1, p2); parent.add(hGrp);
  }
  const pegX = setting === "ontario" ? 1.85 : -1.55;
  const pegRail = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.08, 0.05), darkWoodMat); pegRail.position.set(pegX, 1.56, -2.35); parent.add(pegRail);
  const hungShawl = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.66, 0.07), shawlMat); hungShawl.position.set(pegX - 0.18, 1.22, -2.29); hungShawl.rotation.z = 0.04;
  const hungApron = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.58, 0.05), linenMat); hungApron.position.set(pegX + 0.18, 1.25, -2.29); hungApron.rotation.z = -0.03;
  parent.add(hungShawl, hungApron);
  const woodX = setting === "ontario" ? -2.92 : -1.05; const woodZ = setting === "ontario" ? 1.38 : -1.55;
  const logGeo = new THREE.CylinderGeometry(0.058, 0.065, 0.56, 7); logGeo.rotateZ(Math.PI / 2);
  const woodLogs = new THREE.InstancedMesh(logGeo, woodMat, 11); woodLogs.castShadow = true;
  const d = new THREE.Object3D(); let idx = 0;
  [4, 4, 3].forEach((cnt, r) => {
    for (let c = 0; c < cnt; c++) {
      d.position.set(woodX, 0.12 + r * 0.105, woodZ + (c - (cnt - 1) * 0.5) * 0.125);
      d.rotation.set(0, ((idx % 3) - 1) * 0.06, 0); d.updateMatrix(); woodLogs.setMatrixAt(idx++, d.matrix);
    }
  });
  parent.add(woodLogs);
  const cX = setting === "ontario" ? 0.15 : 1.55; const cZ = setting === "ontario" ? -0.45 : 0.25; const cY = 0.85;
  const holder = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.03, 10), pewterMat); holder.position.set(cX, cY, cZ);
  const wax = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.024, 0.14, 8), linenMat); wax.position.set(cX, cY + 0.08, cZ);
  const candleFlame = new THREE.Mesh(new THREE.ConeGeometry(0.018, 0.055, 6), new THREE.MeshBasicMaterial({ color: "#ffd875" })); candleFlame.position.set(cX, cY + 0.17, cZ);
  const candleLight = new THREE.PointLight("#ffbe6b", 2.0, 4.4, 1.8); candleLight.position.set(cX, cY + 0.24, cZ);
  parent.add(holder, wax, candleFlame, candleLight);
  const hazeCanvas = document.createElement("canvas"); hazeCanvas.width = 96; hazeCanvas.height = 96;
  const hctx = hazeCanvas.getContext("2d")!; const hg = hctx.createRadialGradient(48, 48, 4, 48, 48, 46);
  hg.addColorStop(0, "rgba(255, 224, 178, 0.20)"); hg.addColorStop(0.55, "rgba(225, 200, 170, 0.09)"); hg.addColorStop(1, "rgba(210, 195, 180, 0.0)");
  hctx.fillStyle = hg; hctx.fillRect(0, 0, 96, 96);
  const hazeTex = new THREE.CanvasTexture(hazeCanvas); const hazeSprites: THREE.Sprite[] = [];
  const hearthX = setting === "ontario" ? -2.75 : 0.25;
  for (let i = 0; i < 3; i++) {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: hazeTex, transparent: true, depthWrite: false, opacity: 0.32 }));
    sp.position.set(hearthX + (i - 1) * 0.45, 1.05 + i * 0.42, 0.1); sp.scale.setScalar(1.65 + i * 0.38); parent.add(sp); hazeSprites.push(sp);
  }
  const loader = new GLTFLoader(); const loadSafe = (url: string) => loader.loadAsync(url).catch(() => null); const pBase = mediaBase + "props/";
  const [bucketG, potG, jugG, bowlG, axeG] = await Promise.all([
    loadSafe(pBase + "wooden_bucket_01/wooden_bucket_01_1k.gltf"),
    loadSafe(pBase + "ceramic_pot/ceramic_pot_1k.gltf"),
    loadSafe(pBase + "jug_01/jug_01_1k.gltf"),
    loadSafe(pBase + "wooden_bowl_01/wooden_bowl_01_1k.gltf"),
    loadSafe(pBase + "wooden_axe_02/wooden_axe_02_1k.gltf"),
  ]);
  const place = (gltf: any, x: number, y: number, z: number, scale: number, rotY = 0) => {
    if (!gltf) return; const r = gltf.scene.clone(true) as THREE.Group;
    r.scale.setScalar(scale); r.rotation.y = rotY; r.updateMatrixWorld(true);
    const b = new THREE.Box3().setFromObject(r); r.position.set(x, y - b.min.y, z);
    r.traverse((o) => { if ((o as THREE.Mesh).isMesh) { (o as THREE.Mesh).castShadow = true; (o as THREE.Mesh).receiveShadow = true; } });
    parent.add(r);
  };
  if (setting === "ontario") {
    place(bucketG, 1.92, 0.06, 1.72, 1.15, 0.4); place(potG, -2.55, 0.06, -0.78, 1.25, 0.8);
    place(jugG, 0.55, 0.85, -0.18, 1.05, -0.5); place(bowlG, 0.85, 0.85, -0.45, 1.15, 0.3); place(axeG, -2.42, 0.06, 1.62, 1.1, 0.7);
  } else {
    place(bucketG, 2.35, 0.06, 1.55, 1.1, -0.3); place(potG, -0.55, 0.06, -0.95, 1.2, 0.5);
    place(jugG, 1.82, 0.84, 0.12, 1.0, 0.4); place(bowlG, 1.62, 0.84, 0.48, 1.1, -0.2); place(axeG, -1.55, 0.06, -1.62, 1.05, 1.1);
  }
  return { candleFlame, candleLight, hazeSprites };
}

function makeBotanicalLeafSprayTex(palette: [string, string, string], shape: "maple" | "broad" | "pine"): THREE.CanvasTexture {
  const c = document.createElement("canvas"); c.width = 512; c.height = 512;
  const ctx = c.getContext("2d")!; ctx.clearRect(0, 0, 512, 512);
  ctx.strokeStyle = "#3a2819"; ctx.lineWidth = 6; ctx.lineCap = "round";
  ctx.beginPath(); ctx.moveTo(256, 470); ctx.quadraticCurveTo(252, 260, 256, 56); ctx.stroke();
  for (let b = 0; b < 8; b++) {
    const side = b % 2 === 0 ? 1 : -1; const y0 = 420 - b * 46; ctx.lineWidth = 3.5;
    ctx.beginPath(); ctx.moveTo(256, y0); ctx.quadraticCurveTo(256 + side * 68, y0 - 24, 256 + side * 145, y0 - 72); ctx.stroke();
  }
  for (let i = 0; i < 240; i++) {
    const a = (i * 2.39996) % (Math.PI * 2); const rad = 18 + Math.sqrt(i / 240) * 208;
    const lx = 256 + Math.cos(a) * rad * 0.96; const ly = 256 + Math.sin(a) * rad * 0.92;
    ctx.save(); ctx.translate(lx, ly); ctx.rotate(a + ((i % 5) - 2) * 0.25);
    ctx.fillStyle = palette[i % 3];
    if (shape === "pine") {
      ctx.strokeStyle = palette[i % 3]; ctx.lineWidth = 2.2;
      for (let n = -3; n <= 3; n++) { ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(18 + (i % 6), n * 4.5); ctx.stroke(); }
    } else if (shape === "maple") {
      ctx.beginPath(); ctx.moveTo(-10, 0); ctx.lineTo(-2, -13); ctx.lineTo(4, -5); ctx.lineTo(18, -10); ctx.lineTo(12, 0);
      ctx.lineTo(18, 10); ctx.lineTo(4, 5); ctx.lineTo(-2, 13); ctx.closePath(); ctx.fill();
    } else {
      ctx.beginPath(); ctx.moveTo(-14, 0); ctx.quadraticCurveTo(0, -9, 16, 0); ctx.quadraticCurveTo(0, 9, -14, 0); ctx.fill();
    }
    ctx.restore();
  }
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; return tex;
}

export function buildRealisticTrees(
  parent: THREE.Object3D, barkTexUrl: string, setting: "scotland" | "ontario", getGroundY: (x: number, z: number) => number
): { updateWind: (elapsed: number) => void } {
  const loader = new THREE.TextureLoader();
  const barkMap = loader.load(barkTexUrl);
  barkMap.wrapS = THREE.RepeatWrapping; barkMap.wrapT = THREE.RepeatWrapping; barkMap.colorSpace = THREE.SRGBColorSpace;
  const barkMat = new THREE.MeshStandardMaterial({ map: barkMap, color: setting === "scotland" ? "#b4ada0" : "#6e543c", roughness: 0.94, envMapIntensity: 0.68 });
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
  const limbGeo = new THREE.CylinderGeometry(0.095, 0.23, 3.4, 8); limbGeo.translate(0, 1.7, 0);
  const limbsMesh = new THREE.InstancedMesh(limbGeo, barkMat, spots.length * 9);
  limbsMesh.castShadow = true; limbsMesh.receiveShadow = true;
  const cardGeo = new THREE.BufferGeometry(); const s = 1.42;
  const pos = new Float32Array([-s,-s,0, s,-s,0, s,s,0, -s,s,0, 0,-s,-s, 0,-s,s, 0,s,s, 0,s,-s]);
  const uv = new Float32Array([0,0,1,0,1,1,0,1, 0,0,1,0,1,1,0,1]);
  const norm = new Float32Array([0,0.65,0.75, 0,0.65,0.75, 0,0.65,0.75, 0,0.65,0.75, 0.75,0.65,0, 0.75,0.65,0, 0.75,0.65,0, 0.75,0.65,0]);
  cardGeo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  cardGeo.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  cardGeo.setAttribute("normal", new THREE.BufferAttribute(norm, 3));
  cardGeo.setIndex([0,1,2,0,2,3, 4,5,6,4,6,7]);
  const windUniform = { value: 0 };
  const speciesCfg: Array<{ pal: [string, string, string]; shape: "maple" | "broad" | "pine" }> = setting === "ontario" ? [
    { pal: ["#a84f1e", "#c9742a", "#7f3615"], shape: "maple" },
    { pal: ["#395c28", "#507834", "#28451b"], shape: "broad" },
    { pal: ["#526b2d", "#728a3a", "#3d5220"], shape: "broad" },
  ] : [
    { pal: ["#627a3c", "#839952", "#485e2b"], shape: "broad" },
    { pal: ["#506632", "#9e4028", "#3e5225"], shape: "broad" },
    { pal: ["#27422a", "#385738", "#1a301e"], shape: "pine" },
  ];
  const leafMats = speciesCfg.map((cfg, idx) => {
    const m = new THREE.MeshStandardMaterial({ map: makeBotanicalLeafSprayTex(cfg.pal, cfg.shape), alphaTest: 0.34, side: THREE.DoubleSide, roughness: 0.86, envMapIntensity: 0.75 });
    m.onBeforeCompile = (shader) => {
      shader.uniforms.uWindTime = windUniform;
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", "#include <common>\nuniform float uWindTime;")
        .replace("#include <begin_vertex>", "#include <begin_vertex>\nfloat wPhase = uWindTime * 1.55 + instanceMatrix[3][0] * 0.45 + instanceMatrix[3][2] * 0.35;\ntransformed.x += sin(wPhase) * 0.10 * (position.y + 1.4) * 0.35;");
      shader.fragmentShader = shader.fragmentShader.replace("#include <dithering_fragment>", "gl_FragColor.rgb += vec3(0.06, 0.045, 0.015) * gl_FragColor.rgb;\n#include <dithering_fragment>");
    };
    m.customProgramCacheKey = () => "vb-botanical-tree-" + setting + "-" + idx;
    return m;
  });
  const clustersBySpecies: Array<Array<[number, number, number, number, number]>> = [[], [], []];
  const dummy = new THREE.Object3D(); let lIdx = 0;
  spots.forEach(([tx, tz, sc, sp], i) => {
    const gy = getGroundY(tx, tz);
    dummy.position.set(tx, gy - 0.18, tz); dummy.rotation.set(((i % 3) - 1) * 0.04, i * 1.2, ((i % 2) - 0.5) * 0.04);
    dummy.scale.set(sc * 1.05, sc * 1.18, sc * 1.05); dummy.updateMatrix(); limbsMesh.setMatrixAt(lIdx++, dummy.matrix);
    // 4 Flared buttress roots sloping DOWNWARD from lower trunk smoothly into terrain!
    for (let r = 0; r < 4; r++) {
      const ra = (r / 4) * Math.PI * 2 + i * 0.5;
      dummy.position.set(tx + Math.cos(ra) * 0.32 * sc, gy - 0.16, tz + Math.sin(ra) * 0.32 * sc);
      dummy.rotation.set(Math.sin(ra) * -0.45, ra, Math.cos(ra) * 0.45);
      dummy.scale.set(sc * 0.58, sc * 0.22, sc * 0.58); dummy.updateMatrix(); limbsMesh.setMatrixAt(lIdx++, dummy.matrix);
    }
    for (let b = 0; b < 4; b++) {
      const a = (b / 4) * Math.PI * 2 + i * 0.7;
      dummy.position.set(tx, gy + (2.15 + (b % 2) * 0.35) * sc, tz);
      dummy.rotation.set(Math.sin(a) * 0.68, a, -Math.cos(a) * 0.68);
      dummy.scale.set(sc * 0.52, sc * 0.66, sc * 0.52); dummy.updateMatrix(); limbsMesh.setMatrixAt(lIdx++, dummy.matrix);
      clustersBySpecies[sp].push([tx + Math.cos(a) * 1.35 * sc, gy + (3.45 + (b % 2) * 0.45) * sc, tz + Math.sin(a) * 1.35 * sc, sc * 0.86, a]);
      clustersBySpecies[sp].push([tx + Math.cos(a + 0.42) * 0.95 * sc, gy + (4.25 + (b % 2) * 0.35) * sc, tz + Math.sin(a + 0.42) * 0.95 * sc, sc * 0.78, a + 1.0]);
      clustersBySpecies[sp].push([tx + Math.cos(a - 0.35) * 1.65 * sc, gy + (3.15 + (b % 2) * 0.3) * sc, tz + Math.sin(a - 0.35) * 1.65 * sc, sc * 0.72, a + 2.1]);
    }
    clustersBySpecies[sp].push([tx, gy + 4.95 * sc, tz, sc * 0.92, i * 0.7]);
  });
  parent.add(limbsMesh);
  clustersBySpecies.forEach((list, sp) => {
    if (!list.length) return; const im = new THREE.InstancedMesh(cardGeo, leafMats[sp], list.length);
    im.castShadow = true; im.receiveShadow = true;
    list.forEach(([cx, cy, cz, cs, rot], i) => {
      dummy.position.set(cx, cy, cz); dummy.rotation.set(((i % 3) - 1) * 0.18, rot, ((i % 2) - 0.5) * 0.16);
      dummy.scale.set(cs, cs * 0.9, cs); dummy.updateMatrix(); im.setMatrixAt(i, dummy.matrix);
    });
    parent.add(im);
  });
  return { updateWind: (elapsed: number) => { windUniform.value = elapsed; } };
}

let _furBump: THREE.CanvasTexture | null = null;
function getFurBumpTex(): THREE.CanvasTexture {
  if (_furBump) return _furBump;
  const c = document.createElement("canvas"); c.width = 128; c.height = 128;
  const ctx = c.getContext("2d")!; ctx.fillStyle = "#808080"; ctx.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 1600; i++) {
    const x = (i * 37) % 128; const y = (i * 73) % 128;
    ctx.strokeStyle = i % 2 === 0 ? "rgba(215,215,215,0.45)" : "rgba(45,45,45,0.45)";
    ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + 2, y + 6); ctx.stroke();
  }
  _furBump = new THREE.CanvasTexture(c); _furBump.wrapS = THREE.RepeatWrapping; _furBump.wrapT = THREE.RepeatWrapping; _furBump.repeat.set(8, 8);
  return _furBump;
}

function smoothSplitNormals(geo: THREE.BufferGeometry): void {
  geo.computeVertexNormals();
  const pos = geo.attributes.position; const norm = geo.attributes.normal;
  if (!pos || !norm) return;
  const acc = new Map<string, [number, number, number]>();
  const keys: string[] = new Array(pos.count);
  for (let i = 0; i < pos.count; i++) {
    const k = Math.round(pos.getX(i) * 500) + "," + Math.round(pos.getY(i) * 500) + "," + Math.round(pos.getZ(i) * 500);
    keys[i] = k; const cur = acc.get(k);
    if (cur) { cur[0] += norm.getX(i); cur[1] += norm.getY(i); cur[2] += norm.getZ(i); }
    else acc.set(k, [norm.getX(i), norm.getY(i), norm.getZ(i)]);
  }
  for (let i = 0; i < pos.count; i++) {
    const v = acc.get(keys[i])!; const len = Math.hypot(v[0], v[1], v[2]) || 1;
    norm.setXYZ(i, v[0] / len, v[1] / len, v[2] / len);
  }
  norm.needsUpdate = true;
}

export function upgradeAnimalShading(root: THREE.Object3D): void {
  const furBump = getFurBumpTex();
  root.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) {
      const m = o as THREE.Mesh;
      if (m.geometry && m.geometry.attributes.position) smoothSplitNormals(m.geometry);
      const mats = Array.isArray(m.material) ? m.material : [m.material];
      for (const mat of mats) {
        if (mat && "roughness" in mat) {
          const std = mat as THREE.MeshStandardMaterial;
          std.flatShading = false; std.bumpMap = furBump; std.bumpScale = 0.018;
          std.roughness = Math.max(0.86, std.roughness ?? 0.9); std.metalness = 0.0;
          std.envMapIntensity = 0.72; std.needsUpdate = true;
        }
      }
    }
  });
}
