import { registerTrees } from "./ViewCutaway";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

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
  const g = ctx.createRadialGradient(64, 64, 6, 64, 64, 62);
  g.addColorStop(0, "rgba(10, 8, 5, 0.72)"); g.addColorStop(0.55, "rgba(10, 8, 5, 0.34)"); g.addColorStop(1, "rgba(10, 8, 5, 0.0)");
  ctx.fillStyle = g; ctx.fillRect(0, 0, 128, 128);
  _contactTex = new THREE.CanvasTexture(c);
  return _contactTex;
}

export function addContactShadow(
  parent: THREE.Group, x: number, y: number, z: number, sx: number, sz: number, opacity = 0.68
): void {
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(sx, sz),
    new THREE.MeshBasicMaterial({ map: getContactShadowTex(), transparent: true, opacity, depthWrite: false })
  );
  m.rotation.x = -Math.PI / 2; m.position.set(x, y, z); parent.add(m);
}

export function makeRagRugTexture(palette: string[]): THREE.CanvasTexture {
  const c = document.createElement("canvas"); c.width = 256; c.height = 160;
  const ctx = c.getContext("2d")!;
  for (let y = 0; y < 160; y += 6) {
    ctx.fillStyle = palette[(Math.floor(y / 6) * 3) % palette.length]; ctx.fillRect(0, y, 256, 6);
    ctx.fillStyle = "rgba(20,14,10,0.16)";
    for (let x = (y % 12); x < 256; x += 10) ctx.fillRect(x, y, 4, 5);
  }
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; return tex;
}

export function makeChinkingTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas"); c.width = 256; c.height = 64;
  const ctx = c.getContext("2d")!; ctx.fillStyle = "#8a7b66"; ctx.fillRect(0, 0, 256, 64);
  for (let i = 0; i < 900; i++) {
    const x = (i * 53) % 256; const y = (i * 29) % 64;
    ctx.fillStyle = i % 3 === 0 ? "rgba(62,50,36,0.34)" : i % 3 === 1 ? "rgba(155,142,122,0.28)" : "rgba(44,35,25,0.26)";
    ctx.fillRect(x, y, 4 + (i % 6), 2 + (i % 3));
  }
  const tex = new THREE.CanvasTexture(c); tex.wrapS = THREE.RepeatWrapping; tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 1); tex.colorSpace = THREE.SRGBColorSpace; return tex;
}

/**
 * High-resolution weathered hand-split cedar shake PBR set (diffuse + bump + roughness).
 * Eliminates brick/terracotta tile look on Ontario 1850s log cabins!
 */
export function makeSplitCedarShakeTextures(): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const W = 512, H = 512;
  const cDiff = document.createElement("canvas"); cDiff.width = W; cDiff.height = H;
  const cBump = document.createElement("canvas"); cBump.width = W; cBump.height = H;
  const cRough = document.createElement("canvas"); cRough.width = W; cRough.height = H;
  const dCtx = cDiff.getContext("2d")!;
  const bCtx = cBump.getContext("2d")!;
  const rCtx = cRough.getContext("2d")!;

  dCtx.fillStyle = "#2b2119"; dCtx.fillRect(0, 0, W, H);
  bCtx.fillStyle = "#303030"; bCtx.fillRect(0, 0, W, H);
  rCtx.fillStyle = "#e8e8e8"; rCtx.fillRect(0, 0, W, H);

  let seed = 1852;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };

  const courses = 8;
  const courseH = H / courses;
  const tones = [
    [98, 79, 63],
    [84, 68, 54],
    [110, 91, 74],
    [76, 65, 55],
    [92, 78, 66],
    [68, 57, 48],
    [104, 88, 73],
  ];

  for (let row = 0; row < courses; row++) {
    const y0 = row * courseH;
    let x = -Math.floor(rnd() * 28);
    while (x < W) {
      const sw = 28 + Math.floor(rnd() * 34); // irregular hand-split widths
      const [r, g, b] = tones[Math.floor(rnd() * tones.length)];
      const j = (rnd() - 0.5) * 18;
      const cr = Math.max(35, Math.min(150, Math.round(r + j)));
      const cg = Math.max(30, Math.min(135, Math.round(g + j * 0.9)));
      const cb = Math.max(25, Math.min(120, Math.round(b + j * 0.85)));

      // Vertical gradient along each shake (darker near upper overlap, weathered silver-brown near butt)
      const grad = dCtx.createLinearGradient(0, y0, 0, y0 + courseH);
      grad.addColorStop(0, `rgb(${Math.round(cr * 0.62)},${Math.round(cg * 0.62)},${Math.round(cb * 0.64)})`);
      grad.addColorStop(0.28, `rgb(${cr},${cg},${cb})`);
      grad.addColorStop(0.92, `rgb(${Math.min(165, Math.round(cr * 1.08))},${Math.min(150, Math.round(cg * 1.08))},${Math.min(135, Math.round(cb * 1.1))})`);
      grad.addColorStop(1, `rgb(${Math.round(cr * 0.45)},${Math.round(cg * 0.45)},${Math.round(cb * 0.45)})`);
      dCtx.fillStyle = grad;
      dCtx.fillRect(x + 1, y0, sw - 2, courseH - 2);

      // Bump: sloped thickness toward bottom butt edge
      const bGrad = bCtx.createLinearGradient(0, y0, 0, y0 + courseH);
      bGrad.addColorStop(0, "#505050");
      bGrad.addColorStop(0.88, "#d8d8d8");
      bGrad.addColorStop(1, "#181818");
      bCtx.fillStyle = bGrad;
      bCtx.fillRect(x + 1, y0, sw - 2, courseH - 2);

      // Hand-split vertical cedar grain & split checks
      for (let gx = x + 3; gx < x + sw - 2; gx += 3) {
        const dark = rnd() > 0.45;
        dCtx.strokeStyle = dark ? "rgba(26,18,12,0.28)" : "rgba(170,152,130,0.18)";
        dCtx.lineWidth = 1;
        dCtx.beginPath();
        dCtx.moveTo(gx, y0 + 1);
        dCtx.lineTo(gx + (rnd() - 0.5) * 2.5, y0 + courseH - 3);
        dCtx.stroke();

        bCtx.strokeStyle = dark ? "rgba(40,40,40,0.4)" : "rgba(230,230,230,0.3)";
        bCtx.beginPath();
        bCtx.moveTo(gx, y0 + 1);
        bCtx.lineTo(gx + (rnd() - 0.5) * 2.0, y0 + courseH - 3);
        bCtx.stroke();
      }

      // Deep dark butt-edge shadow line under every course
      dCtx.fillStyle = "rgba(14, 10, 6, 0.78)";
      dCtx.fillRect(x, y0 + courseH - 3, sw, 3);
      // Irregular vertical split gap between shakes
      dCtx.fillStyle = "rgba(16, 11, 7, 0.85)";
      dCtx.fillRect(x, y0, 2, courseH);
      bCtx.fillStyle = "#121212";
      bCtx.fillRect(x, y0, 2, courseH);

      // Roughness variation
      const rv = 205 + Math.floor(rnd() * 38);
      rCtx.fillStyle = `rgb(${rv},${rv},${rv})`;
      rCtx.fillRect(x + 1, y0, sw - 2, courseH - 2);

      x += sw;
    }
  }

  const prep = (canvas: HTMLCanvasElement, isColor: boolean) => {
    const t = new THREE.CanvasTexture(canvas);
    t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(3.2, 2.0);
    t.anisotropy = 4;
    if (isColor) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  return { map: prep(cDiff, true), bumpMap: prep(cBump, false), roughnessMap: prep(cRough, false) };
}

export function makeRoofUndersideTexture(kind: "thatch" | "shake"): THREE.CanvasTexture {
  const c = document.createElement("canvas"); c.width = 512; c.height = 512;
  const ctx = c.getContext("2d")!;
  let seed = kind === "thatch" ? 1841 : 1852;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };

  if (kind === "thatch") {
    // Bundled straw & heather thatch over rough turf divots + peat-smoke patina
    ctx.fillStyle = "#2b2015"; ctx.fillRect(0, 0, 512, 512);
    // Horizontal bundled straw layers (staggered sheaves)
    for (let row = 0; row < 12; row++) {
      const y0 = row * 44;
      ctx.fillStyle = row % 2 === 0 ? "rgba(74,56,36,0.35)" : "rgba(56,42,27,0.35)";
      ctx.fillRect(0, y0, 512, 42);
      ctx.fillStyle = "rgba(18,12,7,0.45)";
      ctx.fillRect(0, y0 + 40, 512, 4);
    }
    // Thousands of fine bundled straw/heather stalks running down the slope
    for (let i = 0; i < 6500; i++) {
      const x = rnd() * 512;
      const y = rnd() * 512;
      const len = 16 + rnd() * 32;
      const lean = (rnd() - 0.5) * 6;
      const palette = ["#6e583b", "#59452d", "#7d6646", "#463522", "#8a724e", "#362819"];
      ctx.strokeStyle = palette[Math.floor(rnd() * palette.length)];
      ctx.lineWidth = 0.8 + rnd() * 1.1;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + lean, y + len); ctx.stroke();
    }
    // Peat-smoke soot darkening toward the center/ridge
    const soot = ctx.createRadialGradient(256, 210, 24, 256, 230, 270);
    soot.addColorStop(0, "rgba(14, 10, 7, 0.52)");
    soot.addColorStop(0.6, "rgba(18, 13, 9, 0.22)");
    soot.addColorStop(1, "rgba(18, 13, 9, 0.0)");
    ctx.fillStyle = soot; ctx.fillRect(0, 0, 512, 512);
  } else {
    // Underside of split cedar shakes resting on horizontal rough-sawn sheathing boards
    ctx.fillStyle = "#2d2117"; ctx.fillRect(0, 0, 512, 512);
    // Horizontal sheathing planks with small gaps showing cedar shakes behind
    const boardH = 64;
    for (let row = 0; row < 8; row++) {
      const y0 = row * boardH;
      // Narrow gap showing cedar shakes above the sheathing boards
      ctx.fillStyle = "#18110b"; ctx.fillRect(0, y0, 512, 9);
      for (let sx = 0; sx < 512; sx += 26) {
        ctx.fillStyle = sx % 52 === 0 ? "#4d3927" : "#3f2e1f";
        ctx.fillRect(sx + 1, y0 + 1, 24, 7);
      }
      // Rough-sawn horizontal sheathing plank
      const tones = ["#523b28", "#483322", "#5c432e", "#432f1f", "#563e2a"];
      ctx.fillStyle = tones[row % tones.length];
      ctx.fillRect(0, y0 + 9, 512, boardH - 11);
      // Horizontal wood grain lines
      for (let g = 0; g < 18; g++) {
        const gy = y0 + 11 + rnd() * (boardH - 15);
        ctx.strokeStyle = rnd() > 0.5 ? "rgba(22,14,8,0.28)" : "rgba(125,96,68,0.18)";
        ctx.lineWidth = 1 + rnd() * 1.2;
        ctx.beginPath(); ctx.moveTo(0, gy); ctx.lineTo(512, gy + (rnd() - 0.5) * 4); ctx.stroke();
      }
      ctx.fillStyle = "rgba(12,8,5,0.65)";
      ctx.fillRect(0, y0 + boardH - 2, 512, 2);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping; tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2.4, 1.6); tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}


/**
 * High-contrast fibrous golden-grey straw & heather thatch underside PBR set
 * (diffuse + deep-relief bumpMap + roughnessMap) with horizontal bundled sheaves,
 * thousands of pale-gold/grey straw stalks, and subtle peat-smoke shading.
 * Reads unmistakably as straw/heather thatch at default game camera & close-up!
 */
export function makeFibrousThatchUndersidePBR(): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const W = 512, H = 512;
  const cD = document.createElement("canvas"); cD.width = W; cD.height = H;
  const cB = document.createElement("canvas"); cB.width = W; cB.height = H;
  const cR = document.createElement("canvas"); cR.width = W; cR.height = H;
  const dCtx = cD.getContext("2d")!;
  const bCtx = cB.getContext("2d")!;
  const rCtx = cR.getContext("2d")!;

  // Dark fibrous peat-smoke shadow base
  dCtx.fillStyle = "#342c20"; dCtx.fillRect(0, 0, W, H);
  bCtx.fillStyle = "#222222"; bCtx.fillRect(0, 0, W, H);
  rCtx.fillStyle = "#f0f0f0"; rCtx.fillRect(0, 0, W, H);

  let seed = 18419;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };

  // 7 horizontal overlapping straw/heather bundle courses with deep crevice shadows between courses
  const courses = 7;
  const ch = H / courses;
  for (let row = 0; row < courses; row++) {
    const y0 = row * ch;
    const g = dCtx.createLinearGradient(0, y0, 0, y0 + ch);
    g.addColorStop(0.0, "#241d14");
    g.addColorStop(0.18, "#6b5f48");
    g.addColorStop(0.75, "#87795d");
    g.addColorStop(1.0, "#3a3123");
    dCtx.fillStyle = g;
    dCtx.fillRect(0, y0, W, ch);

    const bg = bCtx.createLinearGradient(0, y0, 0, y0 + ch);
    bg.addColorStop(0.0, "#101010");
    bg.addColorStop(0.25, "#989898");
    bg.addColorStop(0.85, "#e2e2e2");
    bg.addColorStop(1.0, "#181818");
    bCtx.fillStyle = bg;
    bCtx.fillRect(0, y0, W, ch);
  }

  // 9,500 crisp individual golden-grey straw stalks & dark heather twigs running down the pitch
  const strawColors = [
    "#c2b38c", "#ada07c", "#968968", "#7d7155",
    "#635943", "#b8aa86", "#8c826b", "#473f2f", "#d0c29c",
  ];
  for (let i = 0; i < 9500; i++) {
    const x = rnd() * W;
    const y = rnd() * H;
    const len = 18 + rnd() * 44;
    const lean = (rnd() - 0.5) * 9.5;
    const col = strawColors[Math.floor(rnd() * strawColors.length)];
    const lw = 0.9 + rnd() * 1.6;
    dCtx.strokeStyle = col;
    dCtx.lineWidth = lw;
    dCtx.beginPath(); dCtx.moveTo(x, y); dCtx.lineTo(x + lean, y + len); dCtx.stroke();

    const bv = Math.floor(100 + rnd() * 150);
    bCtx.strokeStyle = `rgb(${bv},${bv},${bv})`;
    bCtx.lineWidth = lw;
    bCtx.beginPath(); bCtx.moveTo(x, y); bCtx.lineTo(x + lean, y + len); bCtx.stroke();
  }

  // Horizontal twine/heather-rope binding lines holding bundles to the purlins
  for (let row = 0; row < courses; row++) {
    const by = row * ch + ch * 0.24;
    dCtx.strokeStyle = "rgba(38, 30, 20, 0.72)";
    dCtx.lineWidth = 3.5;
    dCtx.beginPath(); dCtx.moveTo(0, by); dCtx.lineTo(W, by + (rnd() - 0.5) * 4); dCtx.stroke();
  }

  // Subtle organic peat-smoke soot darkening in center
  const soot = dCtx.createRadialGradient(256, 256, 28, 256, 256, 260);
  soot.addColorStop(0.0, "rgba(22, 18, 13, 0.34)");
  soot.addColorStop(0.65, "rgba(26, 22, 16, 0.12)");
  soot.addColorStop(1.0, "rgba(26, 22, 16, 0.0)");
  dCtx.fillStyle = soot; dCtx.fillRect(0, 0, W, H);

  const prep = (cv: HTMLCanvasElement, isColor: boolean) => {
    const t = new THREE.CanvasTexture(cv);
    t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(3.2, 1.8);
    t.anisotropy = 4;
    if (isColor) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  return { map: prep(cD, true), bumpMap: prep(cB, false), roughnessMap: prep(cR, false) };
}

/**
 * Flat, angular, irregular chiseled hearth curb stone (replaces smooth bulbous dodecahedron loaves!).
 */
export function createAngularHearthStone(seed: number, w = 0.28, d = 0.22, h = 0.13): THREE.BufferGeometry {
  let s = (seed * 6151 + 98317) >>> 0;
  const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };

  const verts = 6 + (seed % 2);
  const shape = new THREE.Shape();
  for (let i = 0; i < verts; i++) {
    const a = (i / verts) * Math.PI * 2 + (rnd() - 0.5) * 0.22;
    const rad = 0.80 + rnd() * 0.34;
    const px = Math.cos(a) * w * 0.5 * rad;
    const py = Math.sin(a) * d * 0.5 * rad;
    if (i === 0) shape.moveTo(px, py);
    else shape.lineTo(px, py);
  }
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: h,
    bevelEnabled: true,
    bevelThickness: 0.018,
    bevelSize: 0.022,
    bevelSegments: 1,
    curveSegments: 1,
  });
  geo.rotateX(-Math.PI / 2);

  // Subtle chiseled angularity on top vertices
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const py = pos.getY(i);
    if (py > h * 0.5) {
      pos.setY(i, py + (rnd() - 0.5) * 0.016);
    }
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * 3D bundled dried herbs tied with hemp twine (replaces flat green 2D cards!).
 * Returns merged stems/foliage + twine geometries for ultra-low draw calls.
 */
export function createDriedHerbBundle(kind: "sage" | "lavender" | "chamomile", cordTop = 0.03): THREE.Group {
  const g = new THREE.Group();
  const stemMat = new THREE.MeshStandardMaterial({ color: "#5e533e", roughness: 0.94 });
  const twineMat = new THREE.MeshStandardMaterial({ color: "#8e7350", roughness: 0.92 });
  const leafColor = kind === "sage" ? "#6d745c" : kind === "lavender" ? "#6f6473" : "#8b7b56";
  const tipColor = kind === "sage" ? "#7e8469" : kind === "lavender" ? "#7e6b85" : "#b89c5d";
  const leafMat = new THREE.MeshStandardMaterial({ color: leafColor, roughness: 0.95 });
  const tipMat = new THREE.MeshStandardMaterial({ color: tipColor, roughness: 0.92 });

  const stemGeos: THREE.BufferGeometry[] = [];
  const twineGeos: THREE.BufferGeometry[] = [];
  const leafGeos: THREE.BufferGeometry[] = [];
  const tipGeos: THREE.BufferGeometry[] = [];

  const pushGeo = (arr: THREE.BufferGeometry[], geo: THREE.BufferGeometry, px: number, py: number, pz: number, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) => {
    const ng = geo.index ? geo.toNonIndexed() : geo;
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(px, py, pz),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)),
      new THREE.Vector3(sx, sy, sz)
    );
    ng.applyMatrix4(m);
    for (const k of Object.keys(ng.attributes)) {
      if (k !== "position" && k !== "normal") ng.deleteAttribute(k);
    }
    if (!ng.attributes.normal) ng.computeVertexNormals();
    arr.push(ng);
  };

  // Hanging twine cord + 3 wrapped twine bindings around the gathered stems
  { const cordBottom = -0.11; const cordLen = Math.max(0.14, cordTop - cordBottom);
  pushGeo(twineGeos, new THREE.CylinderGeometry(0.004, 0.004, cordLen, 5), 0, cordBottom + cordLen * 0.5, 0); }
  for (let t = 0; t < 3; t++) {
    pushGeo(twineGeos, new THREE.TorusGeometry(0.028 + t * 0.002, 0.006, 5, 10), 0, -0.105 - t * 0.011, 0, Math.PI / 2, 0, 0);
  }

  // 9 angled woody stems flaring downward into a dried bouquet
  const stemCount = 9;
  for (let i = 0; i < stemCount; i++) {
    const ang = (i / stemCount) * Math.PI * 2 + (i % 2) * 0.25;
    const flare = 0.022 + (i % 3) * 0.016;
    const len = 0.24 + (i % 3) * 0.05;
    const sx = Math.cos(ang) * flare;
    const sz = Math.sin(ang) * flare;
    pushGeo(stemGeos, new THREE.CylinderGeometry(0.0035, 0.0055, len, 5), sx * 0.55, -0.11 - len * 0.48, sz * 0.55, sz * 4.5, 0, -sx * 4.5);

    // Dried foliage clusters along lower half of stem
    for (let k = 0; k < 2; k++) {
      const f = 0.48 + k * 0.34;
      pushGeo(leafGeos, new THREE.IcosahedronGeometry(0.024 + (k % 2) * 0.007, 0), sx * (0.7 + f * 0.9), -0.13 - len * f, sz * (0.7 + f * 0.9), i * 0.7, ang, k, 0.85, 1.35, 0.75);
    }
    // Dried blossom / seed tip
    pushGeo(tipGeos, new THREE.IcosahedronGeometry(0.019, 0), sx * 1.45, -0.12 - len * 0.94, sz * 1.45, 0, ang, 0, 0.75, 1.5, 0.75);
  }

  const addMerged = (arr: THREE.BufferGeometry[], mat: THREE.Material) => {
    const mg = mergeGeometries(arr, false);
    if (mg) g.add(new THREE.Mesh(mg, mat));
  };
  addMerged(stemGeos, stemMat);
  addMerged(twineGeos, twineMat);
  addMerged(leafGeos, leafMat);
  addMerged(tipGeos, tipMat);
  return g;
}

export function makeRealisticFlameTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas"); c.width = 128; c.height = 192;
  const ctx = c.getContext("2d")!; ctx.clearRect(0, 0, 128, 192);
  const g = ctx.createRadialGradient(64, 140, 8, 64, 110, 72);
  g.addColorStop(0.0, "rgba(255, 244, 196, 0.96)");
  g.addColorStop(0.35, "rgba(255, 148, 36, 0.85)");
  g.addColorStop(0.75, "rgba(210, 48, 10, 0.35)");
  g.addColorStop(1.0, "rgba(140, 16, 4, 0.0)");
  ctx.fillStyle = g; ctx.fillRect(0, 0, 128, 192);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; return tex;
}

/**
 * Custom GLSL volumetric-style animated hearth fire system:
 * - Multi-octave FBM noise animated flame shells (no cartoon triangles!)
 * - Glowing cracked ash & molten ember bed + charred peat turves or split hardwood logs
 * - Rising glowing spark particles + soft smoke wisps + flickering PointLight
 */
export interface RealisticHearthFire {
  group: THREE.Group;
  light: THREE.PointLight;
  update: (elapsed: number, dt: number) => void;
}

function makeEmberBedTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas"); c.width = 256; c.height = 256;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#16110e"; ctx.fillRect(0, 0, 256, 256);
  let seed = 404;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  // Glowing molten coals clustered toward the center
  for (let i = 0; i < 220; i++) {
    const a = rnd() * Math.PI * 2;
    const dist = Math.pow(rnd(), 0.7) * 108;
    const x = 128 + Math.cos(a) * dist;
    const y = 128 + Math.sin(a) * dist;
    const r = 4 + rnd() * 14;
    const heat = 1 - dist / 120;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    if (heat > 0.45) {
      g.addColorStop(0, "rgba(255, 220, 110, 0.95)");
      g.addColorStop(0.45, "rgba(255, 92, 16, 0.85)");
      g.addColorStop(1, "rgba(35, 16, 10, 0.0)");
    } else {
      g.addColorStop(0, "rgba(220, 62, 12, 0.75)");
      g.addColorStop(0.55, "rgba(95, 24, 8, 0.45)");
      g.addColorStop(1, "rgba(28, 22, 18, 0.0)");
    }
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  }
  // Charred grey ash chunks on top
  for (let i = 0; i < 160; i++) {
    const a = rnd() * Math.PI * 2;
    const dist = rnd() * 115;
    ctx.fillStyle = i % 2 === 0 ? "rgba(28, 24, 22, 0.85)" : "rgba(58, 52, 48, 0.55)";
    ctx.beginPath();
    ctx.ellipse(128 + Math.cos(a) * dist, 128 + Math.sin(a) * dist, 3 + rnd() * 9, 2 + rnd() * 6, rnd() * 3, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeSparkTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas"); c.width = 32; c.height = 32;
  const ctx = c.getContext("2d")!;
  const g = ctx.createRadialGradient(16, 16, 0, 16, 16, 16);
  g.addColorStop(0, "rgba(255, 248, 200, 1.0)");
  g.addColorStop(0.35, "rgba(255, 148, 32, 0.9)");
  g.addColorStop(1, "rgba(255, 64, 12, 0.0)");
  ctx.fillStyle = g; ctx.fillRect(0, 0, 32, 32);
  return new THREE.CanvasTexture(c);
}

export function createRealisticHearthFire(opts: {
  style: "peat" | "log";
  radius?: number;
  flameHeight?: number;
  lightIntensity?: number;
  lightDistance?: number;
}): RealisticHearthFire {
  const group = new THREE.Group();
  const R = opts.radius ?? 0.36;
  const FH = opts.flameHeight ?? 0.62;

  // 1. Glowing cracked ember & ash mound
  const emberTex = makeEmberBedTexture();
  const emberMat = new THREE.MeshStandardMaterial({
    map: emberTex,
    emissiveMap: emberTex,
    emissive: new THREE.Color("#e85c14"),
    emissiveIntensity: 1.35,
    roughness: 0.94,
    metalness: 0.0,
  });
  const bedGeo = new THREE.SphereGeometry(R * 0.86, 18, 10, 0, Math.PI * 2, 0, Math.PI * 0.5);
  bedGeo.scale(1.0, 0.34, 0.92);
  const bed = new THREE.Mesh(bedGeo, emberMat);
  bed.position.y = 0.02;
  group.add(bed);

  // 2. Charred peat turves (Scotland) or split charred logs (Ontario)
  const charMat = new THREE.MeshStandardMaterial({
    color: "#231a14",
    emissive: new THREE.Color("#b83a08"),
    emissiveIntensity: 0.32,
    roughness: 0.95,
  });
  if (opts.style === "peat") {
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2 + 0.2;
      const rad = i < 6 ? R * 0.44 : R * 0.78;
      const turf = new THREE.Mesh(new THREE.BoxGeometry(0.20 + (i % 3) * 0.03, 0.068, 0.10 + (i % 2) * 0.02), charMat);
      turf.position.set(Math.cos(a) * rad, 0.06 + (i % 2) * 0.035, Math.sin(a) * rad * 0.92);
      turf.rotation.set(0.26 + (i % 2) * 0.12, a + 0.4, 0.18);
      group.add(turf);
    }
  } else {
    for (let i = 0; i < 4; i++) {
      const a = i * 0.85 - 0.6;
      const log = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.068, 0.46, 8), charMat);
      log.position.set((i - 1.5) * 0.05, 0.09 + (i % 2) * 0.045, (i % 2 === 0 ? 0.05 : -0.05));
      log.rotation.set(0.18, a, Math.PI / 2 - 0.22 + (i % 2) * 0.16);
      group.add(log);
    }
  }

  // 3. Custom GLSL multi-octave FBM volumetric flame shader (5 layered curved shells)
  const uTime = { value: 0 };
  const fireMat = new THREE.ShaderMaterial({
    uniforms: { uTime },
    transparent: true,
    depthWrite: false,
    blending: THREE.NormalBlending,
    side: THREE.DoubleSide,
    vertexShader: [
      "uniform float uTime;",
      "varying vec2 vUv;",
      "varying float vSeed;",
      "attribute float aSeed;",
      "void main() {",
      "  vUv = uv;",
      "  vSeed = aSeed;",
      "  vec3 p = position;",
      "  float sway = sin(uTime * 4.8 + vSeed * 6.28 + uv.y * 5.2) * 0.055 * uv.y * uv.y;",
      "  float swayZ = cos(uTime * 3.9 + vSeed * 9.1 + uv.y * 4.4) * 0.04 * uv.y * uv.y;",
      "  p.x += sway;",
      "  p.z += swayZ;",
      "  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);",
      "}",
    ].join("\n"),
    fragmentShader: [
      "uniform float uTime;",
      "varying vec2 vUv;",
      "varying float vSeed;",
      "float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123); }",
      "float noise(vec2 p) {",
      "  vec2 i = floor(p); vec2 f = fract(p);",
      "  f = f * f * (3.0 - 2.0 * f);",
      "  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);",
      "}",
      "float fbm(vec2 p) {",
      "  float v = 0.0; float a = 0.52;",
      "  for (int i = 0; i < 4; i++) { v += a * noise(p); p *= 2.12; a *= 0.5; }",
      "  return v;",
      "}",
      "void main() {",
      "  vec2 uv = vUv;",
      "  float x = (uv.x - 0.5) * 2.0;",
      "  float y = uv.y;",
      "  float n1 = fbm(vec2(uv.x * 3.6 + vSeed * 5.3, uv.y * 4.2 - uTime * 2.4));",
      "  float n2 = fbm(vec2(uv.x * 7.5 - vSeed * 3.1, uv.y * 6.2 - uTime * 3.9));",
      "  float turb = n1 * 0.62 + n2 * 0.38;",
      "  // Sculpted licking flame tongues with visible internal orange/yellow striations",
      "  float width = mix(0.84, 0.06, pow(y, 0.75));",
      "  float tongue = sin(x * 5.2 + turb * 5.5 + vSeed * 4.0) * 0.14 * y;",
      "  float dx = abs(x + (turb - 0.5) * 0.64 * y + tongue) / max(0.06, width);",
      "  float shape = (1.0 - smoothstep(0.18, 1.0, dx)) * smoothstep(0.0, 0.12, y) * (1.0 - smoothstep(0.38, 0.96, y + (0.48 - turb) * 0.48));",
      "  float intensity = clamp(shape * (0.68 + turb * 0.72), 0.0, 1.0);",
      "  if (intensity < 0.06) discard;",
      "  // Rich fiery color ramp with ZERO clipped flat white blowout!",
      "  vec3 col = mix(vec3(0.58, 0.06, 0.01), vec3(0.92, 0.26, 0.02), smoothstep(0.06, 0.42, intensity));",
      "  col = mix(col, vec3(0.99, 0.58, 0.06), smoothstep(0.42, 0.74, intensity));",
      "  col = mix(col, vec3(1.0, 0.86, 0.28), smoothstep(0.74, 0.98, intensity) * (1.0 - y * 0.55));",
      "  gl_FragColor = vec4(col, smoothstep(0.06, 0.58, intensity) * 0.86);",
      "}",
    ].join("\n"),
  });

  const flameGeos: THREE.BufferGeometry[] = [];
  const shellSpecs = [
    { w: R * 1.45, h: FH * 1.05, ox: 0.0, oz: 0.0, rotY: 0.0, seed: 0.1 },
    { w: R * 1.38, h: FH * 0.98, ox: 0.02, oz: -0.02, rotY: Math.PI / 3, seed: 1.7 },
    { w: R * 1.32, h: FH * 0.92, ox: -0.03, oz: 0.02, rotY: (2 * Math.PI) / 3, seed: 3.1 },
    { w: R * 0.95, h: FH * 0.78, ox: 0.09, oz: 0.06, rotY: 0.55, seed: 4.9 },
    { w: R * 0.90, h: FH * 0.72, ox: -0.08, oz: -0.05, rotY: 2.15, seed: 6.4 },
  ];
  for (const s of shellSpecs) {
    const g = new THREE.PlaneGeometry(s.w, s.h, 6, 10);
    g.translate(0, s.h * 0.5, 0);
    // Subtle concave bow so planes have 3D curvature
    const pos = g.attributes.position;
    const seeds = new Float32Array(pos.count).fill(s.seed);
    for (let i = 0; i < pos.count; i++) {
      const px = pos.getX(i);
      pos.setZ(i, pos.getZ(i) + (px * px) * 0.32);
    }
    g.setAttribute("aSeed", new THREE.BufferAttribute(seeds, 1));
    g.rotateY(s.rotY);
    g.translate(s.ox, 0.08, s.oz);
    flameGeos.push(g);
  }
  const mergedFlames = mergeGeometries(flameGeos, false);
  const flameMesh = new THREE.Mesh(mergedFlames, fireMat);
  group.add(flameMesh);

  // 4. Rising glowing spark embers
  const sparkCount = 20;
  const sparkPos = new Float32Array(sparkCount * 3);
  const sparkPhases = new Float32Array(sparkCount);
  const sparkRadii = new Float32Array(sparkCount);
  for (let i = 0; i < sparkCount; i++) {
    sparkPhases[i] = i / sparkCount;
    sparkRadii[i] = 0.04 + (i % 5) * 0.032;
  }
  const sparkGeo = new THREE.BufferGeometry();
  sparkGeo.setAttribute("position", new THREE.BufferAttribute(sparkPos, 3));
  const sparkMat = new THREE.PointsMaterial({
    map: makeSparkTexture(),
    size: 0.065,
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    color: new THREE.Color("#ffba52"),
  });
  const sparks = new THREE.Points(sparkGeo, sparkMat);
  group.add(sparks);

  // 5. Warm flickering PointLight
  const baseIntensity = opts.lightIntensity ?? 10.5;
  const light = new THREE.PointLight("#ff9842", baseIntensity, opts.lightDistance ?? 11.5, 1.5);
  light.position.set(0, 0.92, 0);
  group.add(light);

  const update = (elapsed: number, _dt: number) => {
    uTime.value = elapsed;
    const flick = Math.sin(elapsed * 11.7) * 0.14 + Math.sin(elapsed * 19.3) * 0.07 + Math.sin(elapsed * 5.2) * 0.09;
    light.intensity = baseIntensity + flick * (baseIntensity * 0.22);
    emberMat.emissiveIntensity = 1.85 + Math.sin(elapsed * 4.5) * 0.28 + flick * 0.35;

    const pAttr = sparkGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < sparkCount; i++) {
      const t = (elapsed * (0.38 + (i % 4) * 0.08) + sparkPhases[i]) % 1.0;
      const a = sparkPhases[i] * 18.0 + elapsed * 1.4;
      const r = sparkRadii[i] * (0.6 + t * 1.4);
      pAttr.setXYZ(i, Math.cos(a) * r, 0.16 + t * (FH * 1.55), Math.sin(a) * r);
    }
    pAttr.needsUpdate = true;
  };

  return { group, light, update };
}

/**
 * Seasoned forged cast-iron micro-pitted bump texture.
 */
let _ironBump: THREE.CanvasTexture | null = null;
function getCastIronBump(): THREE.CanvasTexture {
  if (_ironBump) return _ironBump;
  const c = document.createElement("canvas"); c.width = 128; c.height = 128;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#808080"; ctx.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 1800; i++) {
    const x = (i * 67) % 128; const y = (i * 41) % 128;
    const v = 96 + (i % 64);
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.fillRect(x, y, 2, 2);
  }
  _ironBump = new THREE.CanvasTexture(c);
  _ironBump.wrapS = THREE.RepeatWrapping; _ironBump.wrapT = THREE.RepeatWrapping;
  _ironBump.repeat.set(4, 4);
  return _ironBump;
}

export function makeCastIronMaterial(): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color: new THREE.Color("#252423"),
    roughness: 0.56,
    metalness: 0.76,
    bumpMap: getCastIronBump(),
    bumpScale: 0.012,
    envMapIntensity: 0.95,
  });
}

/**
 * Authentic forged cast-iron 3-legged Scottish kail-pot / pioneer kettle:
 * Bellied LatheGeometry body with mold-seam band, flared pouring rim,
 * 3 tapered curved legs, forged side lugs, arched iron bail handle,
 * optional simmering stew + wooden ladle, and optional 3-legged hearth tripod + chain!
 */
export function createCastIronCauldron(opts?: {
  radius?: number;
  standing?: boolean;
  withTripod?: boolean;
  withStew?: boolean;
  withChainHeight?: number;
}): THREE.Group {
  const R = opts?.radius ?? 0.21;
  const group = new THREE.Group();
  const ironMat = makeCastIronMaterial();

  // Bellied cauldron profile via LatheGeometry (bottom at y = 0 in pot local space)
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(R * 0.48, R * 0.03),
    new THREE.Vector2(R * 0.88, R * 0.24),
    new THREE.Vector2(R * 1.02, R * 0.58),
    new THREE.Vector2(R * 1.07, R * 0.65), // raised horizontal casting seam rib
    new THREE.Vector2(R * 1.01, R * 0.72),
    new THREE.Vector2(R * 0.86, R * 1.06), // concave neck
    new THREE.Vector2(R * 0.98, R * 1.24), // flared rolled lip
    new THREE.Vector2(R * 0.90, R * 1.28),
    new THREE.Vector2(R * 0.80, R * 1.18), // inner wall thickness
    new THREE.Vector2(R * 0.78, R * 0.72),
  ];
  const bodyGeo = new THREE.LatheGeometry(pts, 20);
  const potGroup = new THREE.Group();
  const body = new THREE.Mesh(bodyGeo, ironMat);
  body.castShadow = true;
  body.receiveShadow = true;
  potGroup.add(body);

  // 3 tapered curved cast-iron legs underneath (classic Scottish kail-pot)
  const legH = R * 0.42;
  if (opts?.standing !== false) {
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + 0.4;
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(R * 0.095, R * 0.055, legH, 7), ironMat);
      leg.position.set(Math.cos(a) * R * 0.56, -legH * 0.32, Math.sin(a) * R * 0.56);
      leg.rotation.set(Math.sin(a) * -0.22, 0, Math.cos(a) * 0.22);
      leg.castShadow = true;
      potGroup.add(leg);
    }
    potGroup.position.y = legH * 0.76;
  }

  // Two forged side handle lugs (ears) + arched iron bail handle
  for (const s of [-1, 1]) {
    const lug = new THREE.Mesh(new THREE.TorusGeometry(R * 0.12, R * 0.036, 6, 10), ironMat);
    lug.position.set(s * R * 0.94, R * 1.16, 0);
    lug.rotation.y = Math.PI / 2;
    potGroup.add(lug);
  }
  const bailCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-R * 0.96, R * 1.18, 0),
    new THREE.Vector3(-R * 0.72, R * 1.72, 0),
    new THREE.Vector3(0, R * 1.94, 0),
    new THREE.Vector3(R * 0.72, R * 1.72, 0),
    new THREE.Vector3(R * 0.96, R * 1.18, 0),
  ]);
  const bail = new THREE.Mesh(new THREE.TubeGeometry(bailCurve, 16, R * 0.036, 6, false), ironMat);
  bail.castShadow = true;
  potGroup.add(bail);

  // Optional simmering broth/stew inside
  if (opts?.withStew) {
    const stew = new THREE.Mesh(
      new THREE.CircleGeometry(R * 0.80, 16),
      new THREE.MeshStandardMaterial({ color: "#5e3d1e", roughness: 0.28, metalness: 0.05 })
    );
    stew.rotation.x = -Math.PI / 2;
    stew.position.y = R * 1.04;
    potGroup.add(stew);
  }

  // Optional hanging chain links
  if (opts?.withChainHeight && opts.withChainHeight > 0) {
    const links = Math.max(2, Math.round(opts.withChainHeight / 0.055));
    for (let i = 0; i < links; i++) {
      const link = new THREE.Mesh(new THREE.TorusGeometry(0.022, 0.007, 5, 8), ironMat);
      link.position.set(0, R * 1.94 + 0.025 + i * 0.044, 0);
      link.rotation.y = (i % 2) * (Math.PI / 2);
      potGroup.add(link);
    }
  }

  group.add(potGroup);

  // Optional forged 3-legged hearth tripod suspending the cauldron over the fire
  if (opts?.withTripod) {
    const apexY = 1.08;
    const spread = 0.56;
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + 0.5;
      const foot = new THREE.Vector3(Math.cos(a) * spread, 0.04, Math.sin(a) * spread);
      const top = new THREE.Vector3(0, apexY, 0);
      const dir = top.clone().sub(foot);
      const len = dir.length();
      const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.018, len, 6), ironMat);
      rod.position.copy(foot).addScaledVector(dir, 0.5);
      rod.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
      rod.castShadow = true;
      group.add(rod);
    }
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.042, 0.011, 6, 12), ironMat);
    ring.position.set(0, apexY - 0.03, 0);
    ring.rotation.x = Math.PI / 2;
    group.add(ring);
  }

  return group;
}

/**
 * Pioneer 3-legged cast-iron Dutch oven with flanged coal-holding lid & loop handle.
 */
export function createCastIronDutchOven(radius = 0.16): THREE.Group {
  const g = new THREE.Group();
  const ironMat = makeCastIronMaterial();
  const body = new THREE.Mesh(new THREE.CylinderGeometry(radius * 1.04, radius * 0.94, radius * 0.85, 16), ironMat);
  body.position.y = radius * 0.62;
  body.castShadow = true;
  g.add(body);
  // Flanged lid (designed to hold hot coals on top)
  const lid = new THREE.Mesh(new THREE.CylinderGeometry(radius * 1.08, radius * 1.06, radius * 0.16, 16), ironMat);
  lid.position.y = radius * 1.1;
  g.add(lid);
  const lidRim = new THREE.Mesh(new THREE.TorusGeometry(radius * 1.04, radius * 0.045, 6, 16), ironMat);
  lidRim.rotation.x = Math.PI / 2;
  lidRim.position.y = radius * 1.18;
  g.add(lidRim);
  const handle = new THREE.Mesh(new THREE.TorusGeometry(radius * 0.24, radius * 0.038, 6, 12, Math.PI), ironMat);
  handle.position.y = radius * 1.18;
  g.add(handle);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.09, radius * 0.06, radius * 0.28, 6), ironMat);
    leg.position.set(Math.cos(a) * radius * 0.68, radius * 0.14, Math.sin(a) * radius * 0.68);
    g.add(leg);
  }
  return g;
}

/**
 * Irregular beveled natural flagstone slab (replaces flat disc cylinders!).
 */
export function createIrregularFlagstone(seed: number, rx = 0.34, rz = 0.28): THREE.BufferGeometry {
  let s = (seed * 7919 + 104729) >>> 0;
  const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };

  const verts = 9;
  const shape = new THREE.Shape();
  for (let i = 0; i < verts; i++) {
    const a = (i / verts) * Math.PI * 2 + (rnd() - 0.5) * 0.28;
    const rad = 0.78 + rnd() * 0.36;
    const x = Math.cos(a) * rx * rad;
    const y = Math.sin(a) * rz * rad;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.095,
    bevelEnabled: true,
    bevelThickness: 0.024,
    bevelSize: 0.028,
    bevelSegments: 2,
    curveSegments: 1,
  });
  // Lay flat horizontally with top face at +Y
  geo.rotateX(-Math.PI / 2);

  // Subtle worn stone surface undulation
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const px = pos.getX(i), py = pos.getY(i), pz = pos.getZ(i);
    if (py > 0.05) {
      const wave = Math.sin(px * 9.5 + seed) * Math.cos(pz * 8.2 - seed) * 0.011;
      pos.setY(i, py + wave);
    }
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * 3D curved tapered grass-blade tuft (7 arched blades per tuft, vertex-colored
 * dark moist root base -> natural muted olive-sage tips, upward-tilted normals
 * for seamless ground blending — ZERO flat crossed-card sticker look!).
 */
export function buildGrassTuftGeometry(): THREE.BufferGeometry {
  const blades: THREE.BufferGeometry[] = [];
  const bladeCount = 5;
  let seed = 31337;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };

  const baseCol = new THREE.Color("#2b361a");
  const midCol = new THREE.Color("#52632f");
  const tipCol = new THREE.Color("#7c874a");

  for (let b = 0; b < bladeCount; b++) {
    const angle = (b / bladeCount) * Math.PI * 2 + (rnd() - 0.5) * 0.55;
    const h = 0.14 + rnd() * 0.14;
    const w = 0.013 + rnd() * 0.009;
    const lean = 0.08 + rnd() * 0.13;
    const ox = Math.cos(angle) * (0.02 + rnd() * 0.06);
    const oz = Math.sin(angle) * (0.02 + rnd() * 0.06);

    // 3-segment tapered curved blade (7 vertices, 5 triangles)
    const positions = new Float32Array([
      -w, 0, 0,
       w, 0, 0,
      -w * 0.78, h * 0.36, lean * 0.2,
       w * 0.78, h * 0.36, lean * 0.2,
      -w * 0.42, h * 0.72, lean * 0.62,
       w * 0.42, h * 0.72, lean * 0.62,
       0, h, lean * 1.15,
    ]);
    const uvs = new Float32Array([
      0, 0,  1, 0,
      0, 0.36,  1, 0.36,
      0, 0.72,  1, 0.72,
      0.5, 1.0,
    ]);
    const colors = new Float32Array([
      baseCol.r, baseCol.g, baseCol.b,
      baseCol.r, baseCol.g, baseCol.b,
      midCol.r, midCol.g, midCol.b,
      midCol.r, midCol.g, midCol.b,
      tipCol.r, tipCol.g, tipCol.b,
      tipCol.r, tipCol.g, tipCol.b,
      tipCol.r, tipCol.g, tipCol.b,
    ]);
    // Upward-biased normals so grass blades blend naturally into terrain lighting
    const normals = new Float32Array([
      0, 1, 0.15,  0, 1, 0.15,
      0, 0.96, 0.25,  0, 0.96, 0.25,
      0, 0.92, 0.35,  0, 0.92, 0.35,
      0, 0.88, 0.42,
    ]);

    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    g.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
    g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    g.setAttribute("normal", new THREE.BufferAttribute(normals, 3));
    g.setIndex([0, 1, 2, 1, 3, 2, 2, 3, 4, 3, 5, 4, 4, 5, 6]);
    g.rotateY(angle);
    g.translate(ox, -0.015, oz);
    blades.push(g);
  }
  return mergeGeometries(blades, false);
}


/**
 * GROUNDING RULE (see docs/VISUAL_BAR.md checklist): every prop must be seated on its real support.
 * placeOnSurface() measures the object's world bounding box (so GLB origins, child offsets and scale are
 * accounted for) and moves it so its bottom rests on `surface`, which may be a world-space Y or the
 * support object itself (its top surface, or its bottom surface when `side: "underside"` is used to hang
 * something from a beam). Optional x/z move the object horizontally first.
 */
export function surfaceHeightOf(support: THREE.Object3D | number, side: "top" | "underside" = "top"): number {
  if (typeof support === "number") return support;
  updateFromRoot(support);
  const b = new THREE.Box3().setFromObject(support);
  return side === "top" ? b.max.y : b.min.y;
}

/** Refresh world matrices from the top-most ancestor (parents may not be in the scene yet / stale). */
function updateFromRoot(obj: THREE.Object3D): void {
  let root: THREE.Object3D = obj;
  while (root.parent) root = root.parent;
  root.updateMatrixWorld(true);
}

export function placeOnSurface(
  obj: THREE.Object3D,
  surface: THREE.Object3D | number,
  opts: { x?: number; z?: number; sink?: number; side?: "top" | "underside"; anchor?: "bottom" | "top" } = {}
): THREE.Object3D {
  const parent = obj.parent;
  if (opts.x !== undefined || opts.z !== undefined) {
    // x/z position the object's footprint CENTRE (GLB roots often have offset origins)
    obj.updateMatrixWorld(true);
    const bb = new THREE.Box3().setFromObject(obj);
    const c = bb.getCenter(new THREE.Vector3());
    const wp = new THREE.Vector3();
    obj.getWorldPosition(wp);
    if (opts.x !== undefined) wp.x += opts.x - c.x;
    if (opts.z !== undefined) wp.z += opts.z - c.z;
    if (parent) parent.worldToLocal(wp);
    obj.position.x = wp.x;
    obj.position.z = wp.z;
  }
  updateFromRoot(obj);
  const box = new THREE.Box3().setFromObject(obj);
  const target = surfaceHeightOf(surface, opts.side ?? "top");
  const anchor = opts.anchor ?? "bottom";
  const current = anchor === "bottom" ? box.min.y : box.max.y;
  const delta = target - (opts.sink ?? 0.001) * (anchor === "bottom" ? 1 : -1) - current;
  const wp = new THREE.Vector3();
  obj.getWorldPosition(wp);
  wp.y += delta;
  if (parent) parent.worldToLocal(wp);
  obj.position.y = wp.y;
  updateFromRoot(obj);
  return obj;
}

/** World-space top of a support (e.g. tabletop) — use instead of hardcoding surface heights. */
export function topOf(support: THREE.Object3D): number {
  return surfaceHeightOf(support, "top");
}

export async function populateLivedInInterior(
  parent: THREE.Group, mediaBase: string, setting: "scotland" | "ontario"
): Promise<{ candleFlame: THREE.Mesh; candleLight: THREE.PointLight; hazeSprites: THREE.Sprite[]; candle: THREE.Group; shelf: THREE.Group }> {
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
  const shelf = new THREE.Group(); shelf.name = "wall_shelf"; shelf.position.set(shelfX, 1.62, -2.28);
  const plank = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.06, 0.28), woodMat); plank.castShadow = false; shelf.add(plank);
  for (const bx of [-0.58, 0.58]) { const br = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.18, 0.22), darkWoodMat); br.position.set(bx, -0.11, -0.02); shelf.add(br); }
  const crockMat = new THREE.MeshStandardMaterial({ color: "#a8987c", roughness: 0.68 });
  const pewterMat = new THREE.MeshStandardMaterial({ color: "#767b82", roughness: 0.42, metalness: 0.65 });
  for (const [cx, r, h, m] of [[-0.5, 0.09, 0.2, crockMat], [-0.24, 0.075, 0.16, crockMat], [0.05, 0.06, 0.12, pewterMat], [0.24, 0.06, 0.12, pewterMat]] as const) {
    const item = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.85, r, h, 6), m); item.position.set(cx, 0.03 + h * 0.5, 0); shelf.add(item);
  }
  const bible = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.07, 0.18), leatherMat); bible.position.set(0.52, 0.065, 0.01); shelf.add(bible);
  shelf.updateMatrixWorld(true);
  const shByMat = new Map<THREE.Material, THREE.BufferGeometry[]>();
  for (const ch of [...shelf.children]) {
    const m = ch as THREE.Mesh;
    if (m.isMesh && !Array.isArray(m.material)) {
      const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
      g.applyMatrix4(m.matrix);
      for (const k of Object.keys(g.attributes)) if (k !== "position" && k !== "normal") g.deleteAttribute(k);
      if (!g.attributes.normal) g.computeVertexNormals();
      if (!shByMat.has(m.material)) shByMat.set(m.material, []);
      shByMat.get(m.material)!.push(g);
    }
  }
  shelf.clear();
  for (const [mat, geos] of shByMat.entries()) {
    const mg = mergeGeometries(geos, false);
    if (mg) shelf.add(new THREE.Mesh(mg, mat));
  }
  parent.add(shelf);
  // 3D bundled dried herbs tied with hemp twine (muted dry sage, heather-lavender, chamomile — zero flat green cards!)
  const herbAnchorX = setting === "ontario" ? -1.25 : -0.45;
  const herbKinds: Array<"sage" | "lavender" | "chamomile"> = ["sage", "lavender", "chamomile"];
  const herbRoot = new THREE.Group();
  for (let i = 0; i < 3; i++) {
    const bundle = createDriedHerbBundle(herbKinds[i], setting === "scotland" ? 1.28 : 0.95);
    bundle.position.set(herbAnchorX + i * 0.52, 2.52, -1.78 + (i % 2) * 0.2);
    bundle.rotation.y = i * 1.15;
    herbRoot.add(bundle);
  }
  // Merge all 3 bundles by color so 3 full 3D twine-tied herb bundles cost only 4 draw calls total!
  herbRoot.updateMatrixWorld(true);
  const hbByColor = new Map<string, { mat: THREE.Material; geos: THREE.BufferGeometry[] }>();
  herbRoot.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh && !Array.isArray(m.material)) {
      const key = (m.material as THREE.MeshStandardMaterial).color?.getHexString() || "x";
      const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
      g.applyMatrix4(m.matrixWorld);
      let b = hbByColor.get(key);
      if (!b) { b = { mat: m.material, geos: [] }; hbByColor.set(key, b); }
      b.geos.push(g);
    }
  });
  for (const { mat, geos } of hbByColor.values()) {
    const mg = mergeGeometries(geos, false);
    if (mg) parent.add(new THREE.Mesh(mg, mat));
  }
  const pegX = setting === "ontario" ? 1.85 : -1.55;
  const pegRail = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.08, 0.05), darkWoodMat); pegRail.position.set(pegX, 1.56, -2.35); parent.add(pegRail);
  const hungShawl = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.66, 0.07), shawlMat); hungShawl.position.set(pegX - 0.18, 1.22, -2.29); hungShawl.rotation.z = 0.04;
  const hungApron = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.58, 0.05), linenMat); hungApron.position.set(pegX + 0.18, 1.25, -2.29); hungApron.rotation.z = -0.03;
  parent.add(hungShawl, hungApron);
  const woodX = setting === "ontario" ? -2.92 : -1.05; const woodZ = setting === "ontario" ? 1.38 : -1.55;
  const logGeo = new THREE.CylinderGeometry(0.058, 0.065, 0.56, 5); logGeo.rotateZ(Math.PI / 2);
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
  const holder = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.03, 6), pewterMat); holder.name = "candle_holder"; holder.position.set(cX, cY, cZ);
  const wax = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.024, 0.14, 5), linenMat); wax.position.set(cX, cY + 0.08, cZ);
  const candleFlame = new THREE.Mesh(new THREE.ConeGeometry(0.018, 0.055, 6), new THREE.MeshBasicMaterial({ color: "#ffd875" })); candleFlame.position.set(cX, cY + 0.17, cZ);
  const candleLight = new THREE.PointLight("#ffbe6b", 2.0, 4.4, 1.8); candleLight.position.set(cX, cY + 0.24, cZ);
  const candleGroup = new THREE.Group(); candleGroup.name = "table_candle"; candleGroup.add(holder, wax, candleFlame, candleLight); parent.add(candleGroup);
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
  const tag = (name: string) => { const o = parent.children[parent.children.length - 1]; if (o) o.name = name; };
  if (setting === "ontario") {
    place(bucketG, 1.92, 0.06, 1.72, 1.15, 0.4); tag("floor_bucket"); place(potG, -2.55, 0.06, -0.78, 1.25, 0.8); tag("floor_pot");
    place(jugG, 0.55, 0.85, -0.18, 1.05, -0.5); tag("table_jug"); place(bowlG, 0.85, 0.85, -0.45, 1.15, 0.3); tag("churn_bowl"); place(axeG, -2.42, 0.06, 1.62, 1.1, 0.7); tag("floor_axe");
  } else {
    place(bucketG, 2.35, 0.06, 1.55, 1.1, -0.3); tag("floor_bucket"); place(potG, -0.55, 0.06, -0.95, 1.2, 0.5); tag("floor_pot");
    place(jugG, 1.82, 0.84, 0.12, 1.0, 0.4); tag("table_jug"); place(bowlG, 1.62, 0.84, 0.48, 1.1, -0.2); tag("table_bowl"); place(axeG, -1.55, 0.06, -1.62, 1.05, 1.1); tag("floor_axe");
  }
  return { candleFlame, candleLight, hazeSprites, candle: candleGroup, shelf };
}


/**
 * High-resolution 512x512 painted botanical leaf spray alpha texture:
 * individual serrated sugar-maple leaves, birch sprays, or Scots pine needle fans
 * on woody twigs (ZERO blocky cubes or circles!).
 */
function makeBotanicalLeafSprayTex(
  palette: [string, string, string],
  shape: "maple" | "broad" | "pine"
): THREE.CanvasTexture {
  const c = document.createElement("canvas"); c.width = 512; c.height = 512;
  const ctx = c.getContext("2d")!; ctx.clearRect(0, 0, 512, 512);
  let seed = shape === "maple" ? 1852 : shape === "pine" ? 1841 : 1860;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };

  // Delicate dark branching twig skeleton
  ctx.strokeStyle = "#2d1f15"; ctx.lineCap = "round";
  ctx.lineWidth = 6;
  ctx.beginPath(); ctx.moveTo(256, 495); ctx.quadraticCurveTo(252, 330, 256, 95); ctx.stroke();
  for (let b = 0; b < 8; b++) {
    const ty = 135 + b * 42;
    const dir = b % 2 === 0 ? 1 : -1;
    ctx.lineWidth = 3.2;
    ctx.beginPath(); ctx.moveTo(256, ty);
    ctx.quadraticCurveTo(256 + dir * 70, ty - 28, 256 + dir * (135 + (b % 3) * 26), ty - 68);
    ctx.stroke();
  }

  const drawMapleLeaf = (cx: number, cy: number, r: number, rot: number, col: string) => {
    ctx.save(); ctx.translate(cx, cy); ctx.rotate(rot);
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.moveTo(0, r * 0.42);
    // 5-lobed serrated maple leaf silhouette
    ctx.lineTo(-r * 0.48, r * 0.16);
    ctx.lineTo(-r * 0.92, -r * 0.08);
    ctx.lineTo(-r * 0.42, -r * 0.20);
    ctx.lineTo(-r * 0.70, -r * 0.68);
    ctx.lineTo(-r * 0.24, -r * 0.50);
    ctx.lineTo(0, -r * 1.05);
    ctx.lineTo(r * 0.24, -r * 0.50);
    ctx.lineTo(r * 0.70, -r * 0.68);
    ctx.lineTo(r * 0.42, -r * 0.20);
    ctx.lineTo(r * 0.92, -r * 0.08);
    ctx.lineTo(r * 0.48, r * 0.16);
    ctx.closePath();
    ctx.fill();
    // Subtle dark vein + edge shading
    ctx.strokeStyle = "rgba(25, 14, 8, 0.26)";
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(0, r * 0.38); ctx.lineTo(0, -r * 0.85);
    ctx.moveTo(0, 0); ctx.lineTo(-r * 0.55, -r * 0.48);
    ctx.moveTo(0, 0); ctx.lineTo(r * 0.55, -r * 0.48);
    ctx.stroke();
    ctx.restore();
  };

  if (shape === "pine") {
    // Layered Scots pine needle clusters radiating from twig nodes
    for (let k = 0; k < 280; k++) {
      const ty = 75 + rnd() * 380;
      const spread = (1 - Math.abs(ty - 260) / 230) * 165 + 45;
      const tx = 256 + (rnd() - 0.5) * spread * 1.65;
      const col = palette[Math.floor(rnd() * palette.length)];
      ctx.strokeStyle = col;
      ctx.lineWidth = 2.6 + rnd() * 1.4;
      const a0 = -Math.PI / 2 + (rnd() - 0.5) * 2.4;
      const len = 30 + rnd() * 32;
      ctx.beginPath(); ctx.moveTo(tx, ty); ctx.lineTo(tx + Math.cos(a0) * len, ty + Math.sin(a0) * len); ctx.stroke();
    }
  } else if (shape === "maple") {
    for (let k = 0; k < 68; k++) {
      const t = k / 68;
      const a = k * 2.39996;
      const rad = Math.sqrt(t) * 195;
      const lx = 256 + Math.cos(a) * rad + (rnd() - 0.5) * 22;
      const ly = 252 + Math.sin(a) * rad * 0.96 + (rnd() - 0.5) * 22;
      const size = 34 + rnd() * 26;
      drawMapleLeaf(lx, ly, size, a + Math.PI / 2 + (rnd() - 0.5) * 0.8, palette[k % 3]);
    }
  } else {
    // Birch / alder serrated ovate leaf cluster
    for (let k = 0; k < 115; k++) {
      const t = k / 115;
      const a = k * 2.39996;
      const rad = Math.sqrt(t) * 198;
      const lx = 256 + Math.cos(a) * rad + (rnd() - 0.5) * 18;
      const ly = 252 + Math.sin(a) * rad * 0.96 + (rnd() - 0.5) * 18;
      ctx.save(); ctx.translate(lx, ly); ctx.rotate(a + (rnd() - 0.5) * 0.8);
      ctx.fillStyle = palette[k % 3];
      ctx.beginPath();
      ctx.moveTo(0, 22);
      ctx.quadraticCurveTo(-18, 4, 0, -26);
      ctx.quadraticCurveTo(18, 4, 0, 22);
      ctx.fill();
      ctx.strokeStyle = "rgba(25,18,10,0.22)"; ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.moveTo(0, 20); ctx.lineTo(0, -22); ctx.stroke();
      ctx.restore();
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Builds an organic curved, tapered woody tube with optional 5-lobe root flare at base.
 * All branches across the grove are merged into 1 single draw call!
 */
function buildTaperedBranchGeometry(
  curve: THREE.CatmullRomCurve3,
  rBottom: number,
  rTop: number,
  tubularSegs: number,
  radialSegs: number,
  rootFlareStrength = 0,
  uvScaleV = 2.0
): THREE.BufferGeometry {
  tubularSegs = Math.max(4, Math.round(tubularSegs * 0.62));
  radialSegs = Math.max(5, Math.round(radialSegs * 0.62));
  const frames = curve.computeFrenetFrames(tubularSegs, false);
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= tubularSegs; i++) {
    const t = i / tubularSegs;
    const pt = curve.getPointAt(t);
    const N = frames.normals[i];
    const B = frames.binormals[i];
    const baseR = THREE.MathUtils.lerp(rBottom, rTop, Math.pow(t, 0.82));

    for (let j = 0; j <= radialSegs; j++) {
      const u = j / radialSegs;
      const theta = u * Math.PI * 2;
      // Smooth sinusoidal 5-lobe buttress root flare near the ground (t < 0.24)
      let r = baseR;
      if (rootFlareStrength > 0 && t < 0.26) {
        const f = Math.pow(1 - t / 0.26, 2.0);
        const lobe = 0.55 + 0.45 * Math.cos(theta * 5.0 + 0.4);
        r += baseR * rootFlareStrength * f * lobe;
      }
      const sin = Math.sin(theta), cos = Math.cos(theta);
      const nx = cos * N.x + sin * B.x;
      const ny = cos * N.y + sin * B.y;
      const nz = cos * N.z + sin * B.z;

      positions.push(pt.x + r * nx, pt.y + r * ny, pt.z + r * nz);
      normals.push(nx, ny, nz);
      uvs.push(u * 2.0, t * uvScaleV);
    }
  }

  const stride = radialSegs + 1;
  for (let i = 0; i < tubularSegs; i++) {
    for (let j = 0; j < radialSegs; j++) {
      const a = i * stride + j;
      const b = (i + 1) * stride + j;
      const c = (i + 1) * stride + (j + 1);
      const d = i * stride + (j + 1);
      indices.push(a, b, d, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Multi-plane bowed botanical foliage cluster with outward spherical normals
 * so light wraps softly across the whole tree crown (zero flat card edges or cubes!).
 */
function buildFoliageClusterGeo(size = 1.65): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const specs = [
    { rx: 0.14, ry: 0.0, rz: 0.08, s: 1.0 },
    { rx: -0.18, ry: Math.PI / 3, rz: -0.12, s: 0.96 },
    { rx: 0.22, ry: (2 * Math.PI) / 3, rz: 0.1, s: 0.92 },
    { rx: Math.PI / 2 - 0.35, ry: 0.5, rz: 0.25, s: 0.85 },
  ];
  for (const sp of specs) {
    const p = new THREE.PlaneGeometry(size * sp.s, size * sp.s, 1, 1);
    // Gentle dome bow on each card
    const pos = p.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i);
      pos.setZ(i, -(x * x + y * y) * 0.18);
    }
    p.rotateX(sp.rx);
    p.rotateY(sp.ry);
    p.rotateZ(sp.rz);
    // Spherical outward normals from cluster center for lush 3D volume shading
    const norm = p.attributes.normal;
    for (let i = 0; i < pos.count; i++) {
      const v = new THREE.Vector3(pos.getX(i), pos.getY(i) + 0.35, pos.getZ(i)).normalize();
      norm.setXYZ(i, v.x, v.y, v.z);
    }
    parts.push(p);
  }
  return mergeGeometries(parts, false);
}

/**
 * True multi-level curved-branch procedural trees with flared root buttresses,
 * real Poly Haven bark PBR (diffuse + normal + roughness), and lush spherical-normal
 * botanical leaf sprays (ZERO plain cylinders, ZERO root stubs, ZERO blocky cubes!).
 */
export function buildRealisticTrees(
  parent: THREE.Object3D,
  barkTexUrl: string,
  setting: "scotland" | "ontario",
  getGroundY: (x: number, z: number) => number
): { updateWind: (elapsed: number) => void } {
  const loader = new THREE.TextureLoader();
  const baseUrl = barkTexUrl.replace(/_diff.jpg$/, "");
  const loadTex = (url: string, isColor: boolean) => {
    const t = loader.load(url);
    t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 4;
    if (isColor) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };

  const barkMat = applyAntiTilingAndGrime(new THREE.MeshStandardMaterial({
    map: loadTex(barkTexUrl, true),
    normalMap: loadTex(baseUrl + "_nor.jpg", false),
    normalScale: new THREE.Vector2(1.4, 1.4),
    roughnessMap: loadTex(baseUrl + "_rough.jpg", false),
    color: new THREE.Color(setting === "ontario" ? "#7e6550" : "#6b5a4b"),
    roughness: 0.94,
    envMapIntensity: 0.58,
  }), { grimeHeight: 0.95, grimeStrength: 0.42, noiseScale: 1.6, noiseStrength: 0.16 });

  const windUniform = { value: 0 };
  const speciesDefs: Array<{ palette: [string, string, string]; shape: "maple" | "broad" | "pine" }> =
    setting === "ontario"
      ? [
          { palette: ["#b8461c", "#d67724", "#8c2b12"], shape: "maple" },  // autumn sugar maple (crimson-amber)
          { palette: ["#c99628", "#e0b642", "#9e6d1c"], shape: "broad" },  // golden yellow birch
          { palette: ["#314b26", "#456333", "#23381b"], shape: "pine" },   // eastern white pine
        ]
      : [
          { palette: ["#2c4223", "#3d5730", "#203319"], shape: "pine" },   // Highland Scots pine
          { palette: ["#566c33", "#708542", "#3e5225"], shape: "broad" },  // silver birch
          { palette: ["#965424", "#b87630", "#6e3d1a"], shape: "broad" },  // autumn Highland rowan
        ];

  const leafMats = speciesDefs.map((s, idx) => {
    const mat = new THREE.MeshStandardMaterial({
      map: makeBotanicalLeafSprayTex(s.palette, s.shape),
      alphaTest: 0.36,
      side: THREE.DoubleSide,
      roughness: 0.84,
      envMapIntensity: 0.72,
    });
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uTreeWind = windUniform;
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", "#include <common>\nuniform float uTreeWind;")
        .replace(
          "#include <begin_vertex>",
          "#include <begin_vertex>\nfloat tw = sin(uTreeWind * 1.45 + instanceMatrix[3][0] * 0.45 + instanceMatrix[3][2] * 0.35) * 0.085;\ntransformed.x += tw * (uv.y * 0.8 + 0.2);\ntransformed.z += tw * 0.4;"
        );
    };
    mat.customProgramCacheKey = () => "vb-leaf-v4-" + setting + "-" + idx;
    return mat;
  });

  const placements: Array<[number, number, number, number]> = setting === "ontario"
    ? [
        [-6.6, -7.2, 1.18, 0], [-1.8, -8.5, 1.12, 1], [3.6, -8.0, 1.24, 0], [8.8, -6.5, 1.14, 2],
        [-11.8, -4.5, 1.15, 2], [-12.6, 1.8, 1.05, 0], [11.8, -1.6, 1.10, 1], [12.4, 5.2, 1.02, 0],
        [-9.2, -10.8, 1.32, 0], [0.8, -11.6, 1.35, 2], [7.2, -10.5, 1.28, 1], [-14.2, -9.2, 1.25, 2],
        [14.0, -7.8, 1.22, 0], [-4.5, -12.8, 1.40, 1], [11.0, -11.2, 1.30, 2],
      ]
    : [
        [8.4, -7.4, 1.06, 0], [11.6, -4.2, 1.00, 1], [10.4, -10.2, 1.14, 0],
        [-12.2, -5.8, 1.02, 1], [13.2, 2.2, 0.94, 2], [-14.0, 1.8, 0.96, 0],
        [5.8, -11.8, 1.18, 0], [14.5, -8.5, 1.10, 1],
      ];

  const woodGeos: THREE.BufferGeometry[] = [];
  const clustersBySpecies: Array<Array<{ pos: THREE.Vector3; scale: number; rot: THREE.Euler; tint: THREE.Color; tree?: number }>> = [[], [], []];

  let seed = setting === "ontario" ? 18521 : 18411;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };

  placements.forEach(([tx, tz, sc, sp], treeIndex) => {
    const woodStart = woodGeos.length;
    const gy = getGroundY(tx, tz);
    const isPine = speciesDefs[sp].shape === "pine";
    const trunkH = (isPine ? 5.2 : 4.1) * sc;
    const baseR = (isPine ? 0.24 : 0.29) * sc;
    const leanX = (rnd() - 0.5) * 0.55 * sc;
    const leanZ = (rnd() - 0.5) * 0.55 * sc;

    // 1. Curved organic main trunk with true 5-lobe flared root buttress
    const trunkCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(tx, gy - 0.28, tz),
      new THREE.Vector3(tx + leanX * 0.25, gy + trunkH * 0.34, tz + leanZ * 0.25),
      new THREE.Vector3(tx + leanX * 0.75, gy + trunkH * 0.70, tz + leanZ * 0.75),
      new THREE.Vector3(tx + leanX, gy + trunkH, tz + leanZ),
    ]);
    woodGeos.push(buildTaperedBranchGeometry(trunkCurve, baseR, baseR * (isPine ? 0.22 : 0.42), 9, 8, 0.88, 3.2));

    // 2. Surface spreading gnarled roots merging smoothly into the soil
    for (let r = 0; r < 4; r++) {
      const ra = (r / 4) * Math.PI * 2 + rnd() * 0.7;
      const rLen = (0.72 + rnd() * 0.48) * sc;
      const rCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(tx + Math.cos(ra) * baseR * 0.5, gy + 0.26 * sc, tz + Math.sin(ra) * baseR * 0.5),
        new THREE.Vector3(tx + Math.cos(ra) * rLen * 0.55, gy + 0.05 * sc, tz + Math.sin(ra) * rLen * 0.55),
        new THREE.Vector3(tx + Math.cos(ra) * rLen, gy - 0.14, tz + Math.sin(ra) * rLen),
      ]);
      woodGeos.push(buildTaperedBranchGeometry(rCurve, baseR * 0.44, baseR * 0.10, 4, 5, 0, 1.0));
    }

    // 3. Multi-level branching (Primary boughs -> Secondary limbs -> Leaf sprig clusters)
    const boughCount = isPine ? 7 : 5;
    for (let b = 0; b < boughCount; b++) {
      const bt = isPine ? 0.38 + (b / boughCount) * 0.56 : 0.56 + (b / boughCount) * 0.38;
      const origin = trunkCurve.getPointAt(Math.min(0.95, bt));
      const az = (b / boughCount) * Math.PI * 2 + rnd() * 0.65;
      const bLen = (isPine ? (2.1 - (bt - 0.35) * 1.9) : (1.9 + rnd() * 0.9)) * sc;
      const rise = isPine ? (0.15 + rnd() * 0.25) * sc : (1.15 + rnd() * 0.85) * sc;

      const mid = new THREE.Vector3(
        origin.x + Math.cos(az) * bLen * 0.52,
        origin.y + rise * 0.58,
        origin.z + Math.sin(az) * bLen * 0.52
      );
      const tip = new THREE.Vector3(
        origin.x + Math.cos(az) * bLen,
        origin.y + rise,
        origin.z + Math.sin(az) * bLen
      );
      const bCurve = new THREE.CatmullRomCurve3([origin, mid, tip]);
      const bRad = baseR * (isPine ? 0.30 : 0.46) * (1.15 - bt * 0.45);
      woodGeos.push(buildTaperedBranchGeometry(bCurve, bRad, bRad * 0.26, 5, 5, 0, 1.6));

      // Secondary sub-branches forking off each primary bough
      const subCount = isPine ? 2 : 3;
      for (let sb = 0; sb < subCount; sb++) {
        const st = 0.42 + (sb / subCount) * 0.48;
        const sOrig = bCurve.getPointAt(st);
        const sAz = az + (sb % 2 === 0 ? 0.65 : -0.65) + (rnd() - 0.5) * 0.35;
        const sLen = bLen * (0.48 + rnd() * 0.22);
        const sTip = new THREE.Vector3(
          sOrig.x + Math.cos(sAz) * sLen,
          sOrig.y + (isPine ? 0.12 : 0.55 + rnd() * 0.42) * sc,
          sOrig.z + Math.sin(sAz) * sLen
        );
        const sCurve = new THREE.CatmullRomCurve3([
          sOrig,
          sOrig.clone().lerp(sTip, 0.5).add(new THREE.Vector3(0, 0.14 * sc, 0)),
          sTip,
        ]);
        woodGeos.push(buildTaperedBranchGeometry(sCurve, bRad * 0.48, bRad * 0.12, 3, 4, 0, 1.0));

        // Botanical leaf cluster anchored at secondary branch tip & mid-crown
        const shade = 0.84 + rnd() * 0.32;
        clustersBySpecies[sp].push({
          pos: sTip.clone(),
          scale: (isPine ? 0.92 : 1.02) * sc * (0.82 + rnd() * 0.38),
          rot: new THREE.Euler((rnd() - 0.5) * 0.4, rnd() * Math.PI * 2, (rnd() - 0.5) * 0.4),
          tint: new THREE.Color(shade, shade * (0.95 + rnd() * 0.1), shade * (0.9 + rnd() * 0.12)),
        });
      }

      // Primary bough tip leaf cluster
      const shade2 = 0.88 + rnd() * 0.26;
      clustersBySpecies[sp].push({
        pos: tip.clone(),
        scale: (isPine ? 1.05 : 1.18) * sc * (0.88 + rnd() * 0.32),
        rot: new THREE.Euler((rnd() - 0.5) * 0.35, rnd() * Math.PI * 2, (rnd() - 0.5) * 0.35),
        tint: new THREE.Color(shade2, shade2, shade2),
      });
    }

    // Crown apex clusters (full natural dome silhouette)
    const apex = trunkCurve.getPointAt(1.0);
    for (let c = 0; c < 3; c++) {
      const ca = (c / 3) * Math.PI * 2 + rnd();
      clustersBySpecies[sp].push({
        pos: apex.clone().add(new THREE.Vector3(Math.cos(ca) * 0.55 * sc, (0.45 + c * 0.25) * sc, Math.sin(ca) * 0.55 * sc)),
        scale: (isPine ? 0.95 : 1.24) * sc,
        rot: new THREE.Euler((rnd() - 0.5) * 0.3, rnd() * Math.PI * 2, (rnd() - 0.5) * 0.3),
        tint: new THREE.Color(1.04, 1.02, 0.98),
      });
    }
    for (let wi = woodStart; wi < woodGeos.length; wi++) {
      const wg = woodGeos[wi];
      wg.setAttribute("aViewFade", new THREE.BufferAttribute(new Float32Array(wg.attributes.position.count).fill(treeIndex), 1));
    }
    for (const list of clustersBySpecies) {
      for (const item of list) if (item.tree === undefined) item.tree = treeIndex;
    }
  });

  // Single merged draw call for ALL trunks, root buttresses, and multi-level branches!
  const mergedWood = mergeGeometries(woodGeos, false);
  const woodMesh = new THREE.Mesh(mergedWood, barkMat);
  woodMesh.castShadow = true;
  woodMesh.receiveShadow = true;
  parent.add(woodMesh);

  // Instanced spherical-normal botanical leaf clusters (1 draw call per species!)
  const leafMeshes: THREE.InstancedMesh[] = [];
  const leafTrees: number[][] = [];
  const clusterGeo = buildFoliageClusterGeo(1.75);
  const dummy = new THREE.Object3D();
  clustersBySpecies.forEach((list, sp) => {
    if (!list.length) return;
    const im = new THREE.InstancedMesh(clusterGeo, leafMats[sp], list.length);
    im.castShadow = false;
    im.receiveShadow = true;
    list.forEach((item, idx) => {
      dummy.position.copy(item.pos);
      dummy.rotation.copy(item.rot);
      dummy.scale.setScalar(item.scale);
      dummy.updateMatrix();
      im.setMatrixAt(idx, dummy.matrix);
      im.setColorAt(idx, item.tint);
    });
    im.instanceMatrix.needsUpdate = true;
    if (im.instanceColor) im.instanceColor.needsUpdate = true;
    parent.add(im);
    leafMeshes.push(im);
    leafTrees.push(list.map((item) => item.tree ?? 0));
  });
  parent.updateMatrixWorld(true);
  registerTrees(woodMesh, leafMeshes, leafTrees, placements.map(([x, z, scale]) => ({ x, y: getGroundY(x, z), z, scale })));

  return { updateWind: (elapsed: number) => { windUniform.value = elapsed; } };
}

let _furBump: THREE.CanvasTexture | null = null;
function getFurBumpTex(): THREE.CanvasTexture {
  if (_furBump) return _furBump;
  const c = document.createElement("canvas"); c.width = 128; c.height = 128;
  const ctx = c.getContext("2d")!; ctx.fillStyle = "#808080"; ctx.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 1600; i++) {
    const x = (i * 47) % 128; const y = (i * 31) % 128;
    ctx.strokeStyle = i % 2 === 0 ? "rgba(215,215,215,0.48)" : "rgba(45,45,45,0.48)";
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

/**
 * Upgrades rigged CC0 animal materials:
 * - Welded smooth normals + directional fur micro-bump
 * - Kills cartoon white googly eyes (Eye_White -> dark natural sclera/eyelid)
 * - Injects 3D dappled heritage Ayrshire/Shorthorn cattle coat FBM shader on cows!
 */
export function upgradeAnimalShading(root: THREE.Object3D, kind?: "cow" | "horse" | "dog" | "sheep"): void {
  const furBump = getFurBumpTex();
  root.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) {
      const m = o as THREE.Mesh;
      if (m.geometry && m.geometry.attributes.position) smoothSplitNormals(m.geometry);
      const mats = Array.isArray(m.material) ? m.material : [m.material];
      for (const mat of mats) {
        if (!mat || !("roughness" in mat)) continue;
        const std = mat as THREE.MeshStandardMaterial;
        const nm = (std.name || "").toLowerCase();
        std.flatShading = false;

        if (nm.includes("eye_white") || nm.includes("eyewhite")) {
          // Kill stark white cartoon ping-pong ball sclera -> natural dark bovine eyelid/sclera
          std.color.set("#261c15");
          std.roughness = 0.36;
          std.metalness = 0.0;
          std.envMapIntensity = 0.9;
        } else if (nm.includes("eye_black") || nm.includes("eyeblack") || nm.includes("pupil")) {
          std.color.set("#0a0705");
          std.roughness = 0.12;
          std.metalness = 0.05;
          std.envMapIntensity = 1.45;
        } else if (nm.includes("muzzle") || nm.includes("nose")) {
          std.color.set("#4a362d");
          std.roughness = 0.42;
          std.bumpMap = furBump; std.bumpScale = 0.01;
          std.envMapIntensity = 0.95;
        } else if (nm.includes("hoov") || nm.includes("hoof")) {
          std.color.set("#241d17");
          std.roughness = 0.62;
          std.envMapIntensity = 0.7;
        } else if (nm.includes("horn")) {
          std.color.set("#b5a688");
          std.roughness = 0.54;
          std.envMapIntensity = 0.85;
        } else {
          std.bumpMap = furBump; std.bumpScale = 0.022;
          std.roughness = Math.max(0.84, std.roughness ?? 0.9);
          std.metalness = 0.0;
          std.envMapIntensity = 0.72;

          // 1850s Upper Canada Red Shorthorn / Red Devon dairy cow coat (natural rich red/chestnut with subtle strawberry-roan variation, no oversized toy patches)
          if (kind === "cow" && (nm === "main" || nm === "main_light" || nm === "")) {
            const isLight = nm === "main_light";
            std.color.set(isLight ? "#8f5236" : "#6c361d");
            std.onBeforeCompile = (shader) => {
              shader.vertexShader = shader.vertexShader
                .replace("#include <common>", "#include <common>\nvarying vec3 vCowObjPos;")
                .replace("#include <begin_vertex>", "#include <begin_vertex>\nvCowObjPos = position;");
              shader.fragmentShader = shader.fragmentShader
                .replace("#include <common>", [
                  "#include <common>",
                  "varying vec3 vCowObjPos;",
                  "float cwHash(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }",
                  "float cwNoise(vec3 p) {",
                  "  vec3 i = floor(p); vec3 f = fract(p); f = f*f*(3.0-2.0*f);",
                  "  return mix(",
                  "    mix(mix(cwHash(i), cwHash(i+vec3(1,0,0)), f.x), mix(cwHash(i+vec3(0,1,0)), cwHash(i+vec3(1,1,0)), f.x), f.y),",
                  "    mix(mix(cwHash(i+vec3(0,0,1)), cwHash(i+vec3(1,0,1)), f.x), mix(cwHash(i+vec3(0,1,1)), cwHash(i+vec3(1,1,1)), f.x), f.y), f.z);",
                  "}",
                ].join("\n"))
                .replace("#include <color_fragment>", [
                  "#include <color_fragment>",
                  "vec3 cp = length(vCowObjPos) < 0.25 ? vCowObjPos * 85.0 : vCowObjPos * 1.25;",
                  "float p1 = cwNoise(cp * 1.4 + vec3(1.4, 0.3, 2.2));",
                  "float p2 = cwNoise(cp * 3.6 + vec3(4.1, 1.7, 0.8));",
                  "float hair = cwNoise(cp * 32.0);",
                  "float roanFleck = smoothstep(0.68, 0.88, cwNoise(cp * 6.5 + vec3(2.1, 0.9, 5.2)));",
                  "vec3 darkMahogany = vec3(0.24, 0.10, 0.045);",
                  "vec3 richRed = vec3(0.42, 0.19, 0.085);",
                  "vec3 warmChestnut = vec3(0.54, 0.28, 0.14);",
                  "vec3 roanLight = vec3(0.68, 0.52, 0.40);",
                  "vec3 coat = mix(darkMahogany, richRed, smoothstep(0.25, 0.72, p1));",
                  "coat = mix(coat, warmChestnut, p2 * 0.48);",
                  "coat = mix(coat, roanLight, roanFleck * " + (isLight ? "0.34" : "0.18") + ");",
                  "float bellyAo = mix(0.68, 1.04, smoothstep(-1.4, 2.1, cp.z));",
                  "coat *= bellyAo * (0.91 + hair * 0.18);",
                  "diffuseColor.rgb = coat;",
                ].join("\n"));
            };
            std.customProgramCacheKey = () => "vb-shorthorn-cow-r5-" + (isLight ? "light" : "main");
          }
        }
        std.needsUpdate = true;
      }
    }
  });
}
