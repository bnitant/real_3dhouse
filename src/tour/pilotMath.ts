export type RandomSource = () => number;

export function seededRandom(seed: number): RandomSource {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash(ix: number, iy: number, period: number, seed: number) {
  const x = ((ix % period) + period) % period;
  const y = ((iy % period) + period) % period;
  let h = (Math.imul(x + 17, 374761393) + Math.imul(y + 31, 668265263) + Math.imul(seed, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

function smooth(t: number) {
  return t * t * (3 - 2 * t);
}

function noise(x: number, y: number, period: number, seed: number) {
  const ix = Math.floor(x), iy = Math.floor(y);
  const fx = smooth(x - ix), fy = smooth(y - iy);
  const a = hash(ix, iy, period, seed), b = hash(ix + 1, iy, period, seed);
  const c = hash(ix, iy + 1, period, seed), d = hash(ix + 1, iy + 1, period, seed);
  return (a + (b - a) * fx) * (1 - fy) + (c + (d - c) * fx) * fy;
}

export function fbm(x: number, y: number, seed = 1, octaves = 4) {
  let value = 0, amplitude = 0.55, norm = 0, frequency = 4;
  for (let i = 0; i < octaves; i++) {
    value += noise(x * frequency, y * frequency, frequency, seed + i * 19) * amplitude;
    norm += amplitude;
    amplitude *= 0.5;
    frequency *= 2;
  }
  return value / norm;
}

/** Tileable flow direction + turbulent density used by the pilot's data textures. */
export function turbulenceField(u: number, v: number, seed = 91): [number, number, number, number] {
  const eps = 1 / 128;
  const n = fbm(u, v, seed, 5);
  const dx = fbm(u + eps, v, seed, 4) - fbm(u - eps, v, seed, 4);
  const dy = fbm(u, v + eps, seed, 4) - fbm(u, v - eps, seed, 4);
  const angle = (n - 0.5) * Math.PI * 5 + Math.atan2(dy, dx) * 0.65;
  const detail = fbm(u, v, seed + 43, 5);
  const turbulence = Math.min(1, Math.max(0, Math.hypot(dx, dy) * 5.5 + detail * 0.42));
  return [Math.cos(angle), Math.sin(angle), turbulence, n * 0.65 + detail * 0.35];
}

export interface PoissonPoint { x: number; y: number }

/**
 * Bridson Poisson-disk sampling. Returns deterministic, non-clumped points with
 * at least minDistance between every pair (within floating point tolerance).
 */
export function poissonDisk2D(
  width: number,
  height: number,
  minDistance: number,
  seed = 1,
  maxPoints = 256,
  random: RandomSource = seededRandom(seed),
): PoissonPoint[] {
  if (width <= 0 || height <= 0 || minDistance <= 0 || maxPoints <= 0) return [];
  const cell = minDistance / Math.SQRT2;
  const cols = Math.ceil(width / cell), rows = Math.ceil(height / cell);
  const grid = new Int32Array(cols * rows).fill(-1);
  const points: PoissonPoint[] = [];
  const active: number[] = [];

  const fits = (x: number, y: number) => {
    if (x < 0 || y < 0 || x >= width || y >= height) return false;
    const gx = Math.floor(x / cell), gy = Math.floor(y / cell);
    for (let yy = Math.max(0, gy - 2); yy <= Math.min(rows - 1, gy + 2); yy++) {
      for (let xx = Math.max(0, gx - 2); xx <= Math.min(cols - 1, gx + 2); xx++) {
        const index = grid[xx + yy * cols];
        if (index < 0) continue;
        const p = points[index];
        if (Math.hypot(p.x - x, p.y - y) < minDistance) return false;
      }
    }
    return true;
  };

  const add = (x: number, y: number) => {
    const index = points.length;
    points.push({ x, y });
    active.push(index);
    grid[Math.floor(x / cell) + Math.floor(y / cell) * cols] = index;
  };

  add(random() * width, random() * height);
  while (active.length > 0 && points.length < maxPoints) {
    const activeIndex = Math.floor(random() * active.length);
    const source = points[active[activeIndex]];
    let accepted = false;
    for (let attempt = 0; attempt < 28; attempt++) {
      const angle = random() * Math.PI * 2;
      const radius = minDistance * (1 + random());
      const x = source.x + Math.cos(angle) * radius;
      const y = source.y + Math.sin(angle) * radius;
      if (!fits(x, y)) continue;
      add(x, y);
      accepted = true;
      break;
    }
    if (!accepted) {
      active[activeIndex] = active[active.length - 1];
      active.pop();
    }
  }
  return points;
}
