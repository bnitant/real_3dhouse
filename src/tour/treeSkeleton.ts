import * as THREE from "three";

export interface Twig {
  start: THREE.Vector3;
  end: THREE.Vector3;
  radius: number;
}

export interface LeafAnchor {
  pos: THREE.Vector3;
  scale: number;
}

export interface SkeletonOptions {
  soilY: number;
  trunkLength: number;
  trunkRadius: number;
  depth: number;
  /** Horizontal spread factor: low = upright sapling, high = spreading bonsai. */
  spread: number;
  /** Tendency to bend back toward vertical (bonsai < 0.1, upright sapling > 0.4). */
  upBias: number;
  seed: number;
  /** Maximum horizontal foliage spread from the trunk centre (world/local units). */
  maxSpread?: number;
  /** Maximum canopy height above soilY; skeleton is fitted to this exact envelope. */
  maxCanopyHeight?: number;
  leafCardSize: number;
  /** Adds extra inner sub-branch leaf clusters for fuller outdoor tree crowns. */
  richCanopy?: boolean;
}

export interface Skeleton {
  twigs: Twig[];
  anchors: LeafAnchor[];
}

function makeRng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Pure recursive branching generator (no DOM required). Branches fork by angle in
 * 3D, radii taper downward through levels, and twig ends carry leaf-card anchors.
 */
export function generateSkeleton(opts: SkeletonOptions): Skeleton {
  const rnd = makeRng(opts.seed);
  const twigs: Twig[] = [];
  const tips: THREE.Vector3[] = [];
  const up = new THREE.Vector3(0, 1, 0);

  const grow = (start: THREE.Vector3, dir: THREE.Vector3, len: number, radius: number, depth: number, phase: number) => {
    // Slight natural curve in mid-branch, then continue upward along new heading.
    const end = start.clone().addScaledVector(dir, len);
    twigs.push({ start: start.clone(), end: end.clone(), radius });
    if (depth === 0) {
      tips.push(end);
      tips.push(start.clone().lerp(end, 0.56));
      if (opts.richCanopy) tips.push(start.clone().lerp(end, 0.22));
      return;
    }
    if (opts.richCanopy && depth === 1) {
      tips.push(start.clone().lerp(end, 0.72));
    }
    const ref = Math.abs(dir.y) > 0.92 ? new THREE.Vector3(1, 0, 0) : up;
    const side = new THREE.Vector3().crossVectors(dir, ref).normalize();
    const ortho = new THREE.Vector3().crossVectors(dir, side).normalize();
    const count = depth === opts.depth ? 3 : 2;
    for (let i = 0; i < count; i++) {
      const angle = phase + (i / count) * Math.PI * 2 + (rnd() - 0.5) * 0.65;
      const spread = opts.spread * (depth === opts.depth ? 0.95 : 0.7) * (0.85 + rnd() * 0.3);
      const next = dir.clone().multiplyScalar(0.82)
        .addScaledVector(side, Math.cos(angle) * spread)
        .addScaledVector(ortho, Math.sin(angle) * spread)
        .addScaledVector(up, opts.upBias).normalize();
      grow(end, next, len * (0.65 + rnd() * 0.1), radius * (0.6 + rnd() * 0.06), depth - 1, angle + 0.9);
    }
  };

  const origin = new THREE.Vector3(0, opts.soilY, 0);
  const lean = new THREE.Vector3((rnd() - 0.5) * 0.1, 1, (rnd() - 0.5) * 0.1).normalize();
  grow(origin, lean, opts.trunkLength, opts.trunkRadius, opts.depth, rnd() * Math.PI * 2);

  // Fit the skeleton mathematically to its requested envelope so bonsais never poke
  // into shelves or walls, regardless of random forks.
  let highest = opts.soilY + 0.1;
  for (const t of twigs) highest = Math.max(highest, t.end.y);
  for (const p of tips) highest = Math.max(highest, p.y);
  if (opts.maxCanopyHeight !== undefined) {
    const sy = (opts.maxCanopyHeight * 0.92) / Math.max(0.001, highest - opts.soilY);
    const mapY = (p: THREE.Vector3) => { p.y = opts.soilY + (p.y - opts.soilY) * sy; };
    twigs.forEach((t) => { mapY(t.start); mapY(t.end); });
    tips.forEach(mapY);
  }

  // Constrain horizontal reach (leaving room for half a leaf card around each anchor).
  const fitXz = (p: THREE.Vector3, limit: number) => {
    const d = Math.hypot(p.x, p.z);
    if (d > limit) { p.x = (p.x / d) * limit; p.z = (p.z / d) * limit; }
  };
  if (opts.maxSpread !== undefined) {
    const twigLimit = Math.max(0.02, opts.maxSpread - opts.leafCardSize * 0.34);
    twigs.forEach((t) => fitXz(t.end, twigLimit));
    tips.forEach((p) => fitXz(p, twigLimit));
  }

  const anchors: LeafAnchor[] = tips.map((pos, i) => ({
    pos,
    scale: (0.82 + ((i * 37) % 11) / 28) * opts.leafCardSize,
  }));
  return { twigs, anchors };
}
