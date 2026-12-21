import type { Ctx } from "./context";
import { group } from "./lib";
import { buildTreeCanopy } from "./botany";
import { generateSkeleton } from "./treeSkeleton";

export interface FractalTreeOptions {
  baseY?: number;
  seed?: number;
  upright?: boolean;
  collider?: boolean;
  leafKind?: "broad" | "slender" | "blossom" | "fern";
}

/**
 * Outdoor fractal tree built from a recursive branching skeleton and shared
 * alpha-masked foliage instances with subsurface translucency. Only foreground
 * plot trees cast branch shadows so exterior views stay smooth.
 */
export function buildFractalTree(ctx: Ctx, x: number, z: number, scale = 1, opts: FractalTreeOptions = {}) {
  const baseY = opts.baseY ?? 0;
  const root = group(ctx.root, x, baseY, z, 0, "fractal garden tree");
  const seed = opts.seed ?? (814 + Math.round(Math.abs(x * 197 + z * 313)));
  const isForeground = opts.collider !== false;
  const skel = generateSkeleton({
    soilY: 0,
    trunkLength: (opts.upright ? 2.8 : 2.25) * scale,
    trunkRadius: (opts.upright ? 0.17 : 0.22) * scale,
    depth: isForeground ? 4 : 3,
    spread: opts.upright ? 0.34 : 0.68,
    upBias: opts.upright ? 0.48 : 0.22,
    seed,
    maxCanopyHeight: (opts.upright ? 5.8 : 4.6) * scale,
    maxSpread: (opts.upright ? 1.65 : 2.95) * scale,
    leafCardSize: (opts.upright ? 1.04 : 1.34) * scale,
    richCanopy: true,
  });
  buildTreeCanopy(root, skel, opts.leafKind ?? (opts.upright ? "slender" : "broad"), seed, isForeground ? 3 : 2, isForeground);

  if (isForeground) {
    ctx.world.box(x - 0.3, x + 0.3, z - 0.3, z + 0.3, baseY, baseY + 2.4, "tree");
    const phase = x * 0.7 + z * 0.4;
    ctx.anim.push({ update(t) { root.rotation.z = Math.sin(t * 0.42 + phase) * 0.004; } });
  }
  return root;
}
