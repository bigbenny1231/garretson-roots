import * as THREE from "three";

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d")!;
  return [c, ctx];
}

function toTexture(canvas: HTMLCanvasElement, repeatX = 1, repeatY = 1, isColor = true): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  if (isColor) tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export function createSmokePuffTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(64, 64);
  const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  g.addColorStop(0, "rgba(235, 232, 224, 0.55)");
  g.addColorStop(0.5, "rgba(220, 218, 212, 0.25)");
  g.addColorStop(1, "rgba(220, 218, 212, 0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  return toTexture(c, 1, 1);
}

export function createStoneTexture(base = "#7b7a75", repeatX = 2, repeatY = 2): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = "#3f3e3a";
  ctx.fillRect(0, 0, 256, 256);
  const rows = 8;
  const rh = 256 / rows;
  for (let r = 0; r < rows; r++) {
    let x = (r % 2) * -22;
    while (x < 256) {
      const w = 36 + ((r * 19 + x * 7) % 28);
      const shade = ((r * 31 + x * 13) % 32) - 16;
      ctx.fillStyle = shiftColor(base, shade);
      ctx.beginPath();
      ctx.roundRect(x + 2, r * rh + 2, w - 4, rh - 4, 5);
      ctx.fill();
      x += w;
    }
  }
  addNoise(ctx, 256, 256, 18);
  return toTexture(c, repeatX, repeatY);
}

export function createLogTexture(base = "#6d4c33", repeatX = 2, repeatY = 2): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = "#2b1c12";
  ctx.fillRect(0, 0, 256, 256);
  const logs = 8;
  const lh = 256 / logs;
  for (let i = 0; i < logs; i++) {
    const grad = ctx.createLinearGradient(0, i * lh, 0, (i + 1) * lh);
    grad.addColorStop(0, shiftColor(base, -22));
    grad.addColorStop(0.4, shiftColor(base, 14));
    grad.addColorStop(0.85, shiftColor(base, -18));
    grad.addColorStop(1, "#24170e");
    ctx.fillStyle = grad;
    ctx.fillRect(0, i * lh + 1, 256, lh - 2);
    ctx.strokeStyle = "rgba(30,18,10,0.22)";
    for (let g = 0; g < 6; g++) {
      ctx.beginPath();
      const y = i * lh + 4 + g * ((lh - 8) / 6);
      ctx.moveTo(0, y);
      ctx.bezierCurveTo(85, y + (g % 2 ? 2 : -2), 170, y - 1, 256, y);
      ctx.stroke();
    }
  }
  addNoise(ctx, 256, 256, 12);
  return toTexture(c, repeatX, repeatY);
}

export function createClapboardTexture(base = "#ebe6da", repeatX = 2, repeatY = 2): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 256);
  const boards = 12;
  const bh = 256 / boards;
  for (let i = 0; i < boards; i++) {
    const grad = ctx.createLinearGradient(0, i * bh, 0, (i + 1) * bh);
    grad.addColorStop(0, shiftColor(base, 6));
    grad.addColorStop(0.88, shiftColor(base, -8));
    grad.addColorStop(1, shiftColor(base, -38));
    ctx.fillStyle = grad;
    ctx.fillRect(0, i * bh, 256, bh);
  }
  addNoise(ctx, 256, 256, 8);
  return toTexture(c, repeatX, repeatY);
}

export function createThatchOrRoofTexture(base = "#7b6844", repeatX = 3, repeatY = 3): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 650; i++) {
    const x = (i * 47) % 256;
    const y = (i * 89) % 256;
    ctx.strokeStyle = i % 2 === 0 ? shiftColor(base, 18) : shiftColor(base, -22);
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + ((i % 5) - 2), y + 16);
    ctx.stroke();
  }
  return toTexture(c, repeatX, repeatY);
}

export function createTerrainTexture(primary: string, secondary: string): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(512, 512);
  ctx.fillStyle = primary;
  ctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 260; i++) {
    const x = (i * 137.5) % 512;
    const y = (i * 293.1) % 512;
    const r = 24 + (i % 48);
    const col = i % 3 === 0 ? secondary : shiftColor(primary, i % 2 ? 12 : -12);
    for (const ox of [-512, 0, 512]) {
      for (const oy of [-512, 0, 512]) {
        if (x + ox + r < 0 || x + ox - r > 512 || y + oy + r < 0 || y + oy - r > 512) continue;
        const grad = ctx.createRadialGradient(x + ox, y + oy, 2, x + ox, y + oy, r);
        grad.addColorStop(0, col);
        grad.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(x + ox, y + oy, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  addNoise(ctx, 512, 512, 10);
  return toTexture(c, 7, 7);
}

export function createVistaAlphaMap(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(64, 256);
  const g = ctx.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0, "#000000");
  g.addColorStop(0.28, "#ffffff");
  g.addColorStop(0.85, "#ffffff");
  g.addColorStop(1, "#000000");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 256);
  return toTexture(c, 1, 1, false);
}

export function createHeadstoneTexture(lines: string[]): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 320);
  ctx.fillStyle = "#9d9e99";
  ctx.fillRect(0, 0, 256, 320);
  addNoise(ctx, 256, 320, 16);
  ctx.strokeStyle = "#62645f";
  ctx.lineWidth = 4;
  ctx.strokeRect(14, 14, 228, 292);
  ctx.fillStyle = "#2f312e";
  ctx.textAlign = "center";
  ctx.font = "bold 17px Georgia, serif";
  lines.forEach((line, idx) => {
    ctx.fillText(line, 128, 72 + idx * 34);
  });
  return toTexture(c, 1, 1);
}

export function createSkyDomeTexture(topHex: string, horizonHex: string): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(512, 256);
  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, topHex);
  grad.addColorStop(0.52, horizonHex);
  grad.addColorStop(1, shiftColor(horizonHex, -25));
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 256);
  for (let i = 0; i < 45; i++) {
    const x = (i * 73) % 512;
    const y = 38 + ((i * 29) % 85);
    const rx = 28 + (i % 45);
    const ry = 8 + (i % 14);
    const g = ctx.createRadialGradient(x, y, 2, x, y, rx);
    g.addColorStop(0, "rgba(255,250,240,0.16)");
    g.addColorStop(1, "rgba(255,250,240,0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  return toTexture(c, 1, 1);
}

function addNoise(ctx: CanvasRenderingContext2D, w: number, h: number, amount: number) {
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  let seed = 1337;
  for (let i = 0; i < d.length; i += 4) {
    seed = (seed * 16807) % 2147483647;
    const n = ((seed / 2147483647) - 0.5) * amount * 2;
    d[i] = Math.max(0, Math.min(255, d[i] + n));
    d[i + 1] = Math.max(0, Math.min(255, d[i + 1] + n));
    d[i + 2] = Math.max(0, Math.min(255, d[i + 2] + n));
  }
  ctx.putImageData(img, 0, 0);
}

function shiftColor(hex: string, delta: number): string {
  const n = parseInt(hex.replace("#", ""), 16);
  const r = Math.max(0, Math.min(255, ((n >> 16) & 255) + delta));
  const g = Math.max(0, Math.min(255, ((n >> 8) & 255) + delta));
  const b = Math.max(0, Math.min(255, (n & 255) + delta));
  return `rgb(${r},${g},${b})`;
}
