import { WALK_S1 } from "./streetCoords";

/**
 * The clubhouse swimming pool between the avenue footpath and the clubhouse.
 * One shared frame for the basin geometry (site.ts), the swim physics
 * (engine.ts) and the Places stop (core.ts mirrors these numbers as literals
 * to avoid an import cycle).
 *
 * The basin is sunken: deck at 0.22 m, waterline at 0.14 m, floor at −1.5 m
 * (1.64 m of swimmable depth), with entry steps at the west end and a
 * submerged bench along the north wall.
 */
export const CLUB_POOL = {
  x0: 7.2,
  x1: 23.2,
  z0: WALK_S1 + 0.55,
  z1: WALK_S1 + 0.55 + 3.7,
  deckY: 0.22,
  waterY: 0.14,
  floorY: -1.5,
  benchY: -0.55,
  stepsX: 9.1, // entry steps occupy x0..stepsX
} as const;

export function inPool(x: number, z: number, margin = 0) {
  return (
    x >= CLUB_POOL.x0 - margin &&
    x <= CLUB_POOL.x1 + margin &&
    z >= CLUB_POOL.z0 - margin &&
    z <= CLUB_POOL.z1 + margin
  );
}

/** Basin floor height below a point inside the pool (steps / bench / floor). */
export function poolFloorAt(x: number, z: number): number {
  const { x0, z0, stepsX, deckY, floorY, benchY } = CLUB_POOL;
  if (x < stepsX) {
    // Three entry steps descending eastward from the deck.
    const t = (x - x0) / Math.max(0.1, stepsX - x0);
    if (t < 0.3) return deckY - 0.42;
    if (t < 0.62) return deckY - 0.84;
    if (t < 0.92) return deckY - 1.26;
    return floorY;
  }
  // Submerged bench along the north wall.
  if (z < z0 + 0.62) return benchY;
  return floorY;
}

/** Water depth over the basin floor at a point (0 outside the pool). */
export function poolDepthAt(x: number, z: number): number {
  if (!inPool(x, z)) return 0;
  return Math.max(0, CLUB_POOL.waterY - poolFloorAt(x, z));
}
