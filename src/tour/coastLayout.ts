/** One coordinate frame for the coast, its collision, shaders and audio. */
export const COAST = {
  originX: 67,
  originZ: 6,
  waterLevel: 0.18,
  maxWadeDepth: 0.78,
  /** Past this depth the walker starts swimming instead of wading. */
  swimEnterDepth: 0.82,
  /** Swimmable offshore limit (coast-local x); the reef lives inside it. */
  swimOffshoreMax: 148,
  alongMin: 40,
  alongMax: 116,
  entryAlong: 69,
  seatOffshore: 51.2,
  seatAlong: 72,
} as const;

// Local +x points offshore; world +z points offshore. The mountain is west.
export function coastToWorld(offshore: number, along: number) {
  return { x: COAST.originX - along, z: COAST.originZ + offshore };
}

export function worldToCoast(x: number, z: number) {
  return { x: z - COAST.originZ, z: COAST.originX - x };
}

export function shoreX(along: number) {
  return 63 + Math.sin(along * 0.055) * 2.4 + Math.sin(along * 0.17) * 0.55;
}

const smooth = (a: number, b: number, v: number) => {
  const t = Math.max(0, Math.min(1, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** A gently sloping wading shelf before the offshore drop-off. */
export function beachHeight(x: number, z: number) {
  const d = x - shoreX(z);
  if (d < 0) {
    const rise = Math.min(1.45, -d * 0.065);
    const dune = (Math.sin(x * 0.43 + z * 0.17) + Math.sin(z * 0.61 - x * 0.13)) * 0.035 * smooth(1, 9, -d);
    return (COAST.waterLevel + rise + dune) * smooth(35, 47, x);
  }
  const shelf = Math.min(d, 12) * 0.085;
  const drop = Math.max(0, d - 12);
  return COAST.waterLevel - shelf - 6 * (1 - Math.exp(-drop * 0.09));
}

export function inCoast(x: number, z: number) {
  const p = worldToCoast(x, z);
  return p.x >= 35 && p.x <= 300 && p.z >= COAST.alongMin && p.z <= COAST.alongMax;
}

/** Also owns the open sea to either side, so district floors cannot bypass safety. */
export function coastalDomain(x: number, z: number) {
  return inCoast(x, z) || (x > -49 && z >= 64);
}

export function waterDepth(x: number, z: number) {
  if (!inCoast(x, z)) return 0;
  const p = worldToCoast(x, z);
  return Math.max(0, COAST.waterLevel - beachHeight(p.x, p.z));
}

/** Shared clock for visible cliff impacts and their audio envelopes. */
export const SURF_PERIOD = 7.4;
export const CLIFF_IMPACTS = [
  { offshore: 69, along: 102, phase: 0 },
  { offshore: 79, along: 106, phase: 1.8 },
  { offshore: 88, along: 104, phase: 3.4 },
] as const;

export const BEACH_ARRIVAL = coastToWorld(52.2, 69);