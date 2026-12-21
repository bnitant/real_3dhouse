import * as THREE from "three";

export type SurfaceKind = "plaster" | "wood" | "stone" | "weave" | "soil" | "grass" | "aggregate";

const cache = new Map<string, THREE.DataTexture>();

function hash(ix: number, iy: number, period: number, seed: number): number {
  const x = ((ix % period) + period) % period;
  const y = ((iy % period) + period) % period;
  let h = (Math.imul(x + 101, 374761393) + Math.imul(y + 71, 668265263) + Math.imul(seed + 13, 2147483647)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967295;
}

function smooth(t: number) {
  return t * t * (3 - 2 * t);
}

/** Tileable value noise: lattice wraps at `period` so RepeatWrapping is seamless. */
function noise(x: number, y: number, period: number, seed: number) {
  const ix = Math.floor(x), iy = Math.floor(y);
  const fx = smooth(x - ix), fy = smooth(y - iy);
  const a = hash(ix, iy, period, seed);
  const b = hash(ix + 1, iy, period, seed);
  const c = hash(ix, iy + 1, period, seed);
  const d = hash(ix + 1, iy + 1, period, seed);
  return (a + (b - a) * fx) * (1 - fy) + (c + (d - c) * fx) * fy;
}

function fbm(x: number, y: number, baseFreq: number, octaves: number, seed: number) {
  let sum = 0, amp = 0.55, norm = 0, freq = baseFreq;
  for (let o = 0; o < octaves; o++) {
    sum += noise(x * freq, y * freq, freq, seed + o * 37) * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2;
  }
  return sum / norm;
}

/** Evaluate a tileable procedural heightfield in [0, 1]. Pure math, also used by tests. */
export function heightValue(kind: SurfaceKind, u: number, v: number): number {
  const seed = kind === "plaster" ? 11 : kind === "wood" ? 23 : kind === "stone" ? 37 : kind === "weave" ? 41 : kind === "soil" ? 53 : kind === "grass" ? 67 : 79;
  if (kind === "wood") {
    const grain = 0.5 + 0.5 * Math.sin(u * Math.PI * 28 + fbm(u, v, 4, 4, seed) * 9 + v * 2);
    const fine = fbm(u * 3, v * 0.4, 16, 3, seed + 3);
    return Math.min(1, Math.max(0, grain * 0.55 + fine * 0.45));
  }
  if (kind === "weave") {
    const wx = 0.5 + 0.5 * Math.sin(u * Math.PI * 96);
    const wy = 0.5 + 0.5 * Math.sin(v * Math.PI * 96);
    const warp = ((Math.floor(u * 96) + Math.floor(v * 96)) % 2 === 0) ? wx : wy;
    return Math.min(1, Math.max(0, warp * 0.7 + fbm(u, v, 16, 2, seed) * 0.3));
  }
  if (kind === "stone") {
    const rows = 5, cols = 3;
    const row = Math.floor(v * rows);
    const off = row % 2 ? 0.37 : 0;
    const cu = (u * cols + off) % 1;
    const cv = (v * rows) % 1;
    const edge = Math.min(cu, 1 - cu) * cols;
    const edgeY = Math.min(cv, 1 - cv) * rows;
    const joint = Math.min(1, Math.min(edge, edgeY) / 0.085);
    const bevel = 0.55 + 0.45 * Math.min(1, joint);
    const blockShade = 0.84 + 0.16 * hash(Math.floor(u * cols + off), row, cols * 3, seed);
    const rough = fbm(u, v, 24, 4, seed) * 0.42;
    const mortar = fbm(u, v, 32, 2, seed + 9) * 0.2;
    return Math.min(1, Math.max(0, (bevel * blockShade * (0.62 + rough) + (1 - joint) * mortar)));
  }
  if (kind === "grass") {
    return Math.min(1, Math.max(0, fbm(u, v, 32, 4, seed) * 0.72 + fbm(u, v, 96, 2, seed + 4) * 0.28));
  }
  if (kind === "soil" || kind === "aggregate") {
    return Math.min(1, Math.max(0, fbm(u, v, 24, 4, seed) * 0.65 + fbm(u, v, 64, 3, seed + 2) * 0.35));
  }
  // plaster: soft trowel clouds plus fine sandy pores
  const trowel = fbm(u, v, 6, 4, seed);
  const pores = fbm(u, v, 48, 3, seed + 8);
  return Math.min(1, Math.max(0, trowel * 0.78 + pores * 0.22));
}

export function proceduralHeight(kind: SurfaceKind, repeat: [number, number] = [1, 1]): THREE.DataTexture {
  const key = `${kind}|${repeat[0]}x${repeat[1]}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const base = cache.get(`height-source-${kind}`);
  if (base) {
    const variant = base.clone(); variant.repeat.set(...repeat); cache.set(key,variant); return variant;
  }
  const size = 256;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const h = heightValue(kind, x / size, y / size);
      const val = Math.round(h * 255);
      const i = (x + y * size) * 4;
      data[i] = data[i + 1] = data[i + 2] = val;
      data[i + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat[0], repeat[1]);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  cache.set(`height-source-${kind}`, tex);
  cache.set(key, tex);
  return tex;
}

/** Grayscale normal map derived from the procedural height gradient. */
export function proceduralNormal(kind: SurfaceKind, strength = 1): THREE.DataTexture {
  const key = `normal|${kind}|${strength}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const size = 256;
  const data = new Uint8Array(size * size * 4);
  const h = (x: number, y: number) => heightValue(kind, ((x % size) + size) % size / size, ((y % size) + size) % size / size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (h(x + 1, y) - h(x - 1, y)) * strength * 3.2;
      const dy = (h(x, y + 1) - h(x, y - 1)) * strength * 3.2;
      const len = Math.hypot(dx, dy, 1);
      const i = (x + y * size) * 4;
      data[i] = Math.round(((-dx / len) * 0.5 + 0.5) * 255);
      data[i + 1] = Math.round(((dy / len) * 0.5 + 0.5) * 255);
      data[i + 2] = Math.round(((1 / len) * 0.5 + 0.5) * 255);
      data[i + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  cache.set(key, tex);
  return tex;
}

interface LeafMaps {
  map: THREE.CanvasTexture;
  alphaMap: THREE.CanvasTexture;
}

const leafCache = new Map<string, LeafMaps>();

/**
 * Alpha-mapped foliage sprays: `map` supplies colour and veins, `alphaMap`
 * is a dedicated black/white matte so alphaTest cuts clean silhouettes.
 */
export function foliageMaps(variant: "broad" | "slender" | "blossom" | "fern" = "broad"): LeafMaps {
  const key = `leaf|${variant}`;
  const hit = leafCache.get(key);
  if (hit) return hit;
  const c = document.createElement("canvas");
  const m = document.createElement("canvas");
  c.width = c.height = m.width = m.height = 256;
  const g = c.getContext("2d")!;
  const a = m.getContext("2d")!;
  g.fillStyle = "#3e5a33";
  g.fillRect(0, 0, 256, 256);
  a.fillStyle = "#000";
  a.fillRect(0, 0, 256, 256);

  const drawLeaf = (ctx: CanvasRenderingContext2D, x: number, y: number, angle: number, len: number, wid: number, fill: string) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.moveTo(0, len * 0.42);
    ctx.bezierCurveTo(-wid, len * 0.18, -wid * 0.82, -len * 0.28, 0, -len * 0.58);
    ctx.bezierCurveTo(wid * 0.82, -len * 0.28, wid, len * 0.18, 0, len * 0.42);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  };

  const palettes: Record<string, string[]> = {
    broad: ["#3b612e", "#4d7839", "#608f44", "#2e4e24", "#729e4f", "#537d3d"],
    slender: ["#385934", "#4a6f42", "#5d8452", "#2d482b", "#6f9660"],
    fern: ["#3f6b33", "#52823f", "#669c4c", "#325728", "#79ad59"],
    blossom: ["#446d37", "#568344", "#6b9651", "#35572c", "#7ba45a"],
  };
  const pal = palettes[variant];

  // Slender branching stems on the matte keep the silhouette connected to twigs.
  const stem = (ctx: CanvasRenderingContext2D, sx: number, sy: number, ex: number, ey: number, w: number, col: string) => {
    ctx.strokeStyle = col;
    ctx.lineWidth = w;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.quadraticCurveTo((sx + ex) * 0.5 + 3, (sy + ey) * 0.5, ex, ey);
    ctx.stroke();
  };

  for (let s = 0; s < 7; s++) {
    const ang = -Math.PI * 0.5 + (s - 3) * 0.37;
    const sx = 128 + (s - 3) * 7, sy = 238;
    const reach = 104 - Math.abs(s - 3) * 8;
    const ex = 128 + Math.cos(ang) * reach, ey = 148 + Math.sin(ang) * (reach * 0.85);
    stem(a, sx, sy, ex, ey, 3.6, "#ffffff");
    stem(g, sx, sy, ex, ey, 3.6, "#445730");
    for (let k = 1; k <= 5; k++) {
      const t = k / 5.4;
      const bx = sx + (ex - sx) * t, by = sy + (ey - sy) * t;
      for (const side of [-1, 1]) {
        const la = ang + side * (variant === "fern" ? 1.08 : 0.82) + side * 0.08;
        const len = (variant === "fern" ? 38 : variant === "slender" ? 50 : 52) - k * 3.5;
        const wid = variant === "slender" ? len * 0.17 : variant === "fern" ? len * 0.21 : len * 0.3;
        const px = bx + Math.cos(la) * len * 0.28, py = by + Math.sin(la) * len * 0.28;
        drawLeaf(a, px, py, la + Math.PI / 2, len, wid, "#ffffff");
        drawLeaf(g, px, py, la + Math.PI / 2, len, wid, pal[(s * 2 + k + (side > 0 ? 1 : 0)) % pal.length]);
        g.save();
        g.translate(px, py);
        g.rotate(la + Math.PI / 2);
        g.strokeStyle = "rgba(212,232,165,0.34)";
        g.lineWidth = 1.0;
        g.beginPath();
        g.moveTo(0, len * 0.3);
        g.lineTo(0, -len * 0.44);
        g.stroke();
        g.restore();
      }
    }
    drawLeaf(a, ex, ey - 10, ang + Math.PI / 2, 42, variant === "slender" ? 9 : 14, "#ffffff");
    drawLeaf(g, ex, ey - 10, ang + Math.PI / 2, 42, variant === "slender" ? 9 : 14, pal[s % pal.length]);
  }

  if (variant === "blossom") {
    const blooms: [number, number, string][] = [[66, 102, "#d95f79"], [188, 86, "#f0a1b2"], [116, 64, "#f4d27a"], [176, 166, "#c94c64"], [76, 168, "#f5efe0"]];
    for (const [bx, by, col] of blooms) {
      for (let p = 0; p < 5; p++) {
        const pa = p * (Math.PI * 2 / 5);
        for (const ctx of [g, a]) {
          ctx.fillStyle = ctx === a ? "#ffffff" : col;
          ctx.beginPath();
          ctx.arc(bx + Math.cos(pa) * 7, by + Math.sin(pa) * 7, 6.2, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      g.fillStyle = "#f6cf5e";
      g.beginPath(); g.arc(bx, by, 3.8, 0, Math.PI * 2); g.fill();
    }
  }

  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  const alphaMap = new THREE.CanvasTexture(m);
  alphaMap.colorSpace = THREE.NoColorSpace;
  alphaMap.anisotropy = 8;
  const pair = { map, alphaMap };
  leafCache.set(key, pair);
  return pair;
}

let latticeCache: THREE.CanvasTexture | null = null;

/** Geometric carved jaali lattice alpha mask (white = solid wood, black = open cut-out). */
export function latticeMask(): THREE.CanvasTexture {
  if (latticeCache) return latticeCache;
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const g = c.getContext("2d")!;
  g.fillStyle = "#ffffff";
  g.fillRect(0, 0, 256, 256);
  g.fillStyle = "#000000";
  const cell = 64;
  for (let y = 0; y < 256; y += cell) {
    for (let x = 0; x < 256; x += cell) {
      const cx = x + cell / 2, cy = y + cell / 2;
      // 8-point star cut-out
      g.beginPath();
      for (let i = 0; i < 16; i++) {
        const r = i % 2 === 0 ? 24 : 11;
        const a = i * Math.PI / 8;
        const px = cx + Math.cos(a) * r, py = cy + Math.sin(a) * r;
        if (i === 0) g.moveTo(px, py); else g.lineTo(px, py);
      }
      g.closePath();
      g.fill();
      // small corner quatrefoil dots
      for (const [dx, dy] of [[-26, -26], [26, -26], [-26, 26], [26, 26]]) {
        g.beginPath(); g.arc(cx + dx, cy + dy, 6.5, 0, Math.PI * 2); g.fill();
      }
    }
  }
  latticeCache = new THREE.CanvasTexture(c);
  latticeCache.colorSpace = THREE.NoColorSpace;
  latticeCache.wrapS = latticeCache.wrapT = THREE.RepeatWrapping;
  latticeCache.anisotropy = 8;
  return latticeCache;
}
