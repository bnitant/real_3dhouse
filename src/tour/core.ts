import * as THREE from "three";
import { BEACH_ARRIVAL } from "./coastLayout";

/** One foot, in metres. Everything in the 3D world is metric. */
export const S = 0.3048;
export const f = (feet: number) => feet * S;

/** Section origin of the supplied 60' × 90' plot: x = 30', y = 45'. */
export const sx = (siteFeetX: number) => (siteFeetX - 30) * S;
export const sz = (siteFeetY: number) => (siteFeetY - 45) * S;

/** House-local plan coordinates (0–40' east, 0–44' south) to world x/z. */
export const hx = (localFeetX: number) => (localFeetX - 20) * S;
export const hz = (localFeetY: number) => (localFeetY - 39) * S;

/** Finished floor levels. */
export const GY = 0.15;
export const FH = 3.15;
export const F1 = GY + FH;
export const F2 = F1 + FH;
export const WALL_H = 3.0;
export const EXT_T = 0.3;
export const INT_T = 0.18;
export const ROOF_TOP = F2 + 3.05;

/** The stair core shares the plan's 8' × 12' Foyer/Stairs bay. */
export const STAIR = {
  x0: 0.64,
  x1: 1.7,
  zTop: -3.95, // north end of the flight; 0.53 m landing to the wall at hz(24)
  zBot: -1.28, // south end of the flight, clear of the y = 36' wall
  risers: 18,
  treads: 17,
  width: 1.06,
  xL: -0.5, // west edge of the gallery strip
  xR: 1.7,
};

export const HOUSE = {
  x0: hx(0),
  x1: hx(40),
  z0: hz(0),
  z1: hz(44),
  xc: hx(20),
  zc: hz(22),
};

export const DOOR_H = 2.4;
export const MAIN_DOOR_H = 2.72;
export const ARCH_H = 2.72;
export const PLAYER_RADIUS = 0.23;
export const EYE = 1.64;
export const STEP_UP = 0.34;
export const STEP_DOWN = 0.46;

export const LOUNGE = {
  rug: { x: 4.25, z: -0.9 },
  sofa: { x: 4.2, z: 0.25, ry: 0 },
  table: { x: 4.0, z: -1.05 },
  tablet: { x: 3.7, y: F2 + 0.46, z: -1.05 },
  fire: { x: 4.25, z: -1.05 },
  seat: { x: 4.2, z: 0.18, y: F2 + 0.02, yaw: 0, standZ: -0.5 },
} as const;

/**
 * Terrace telescope: centred in front (south) of the solar array, straight ahead of the
 * stair-tower door, looking north over the panels at the arc of planets.
 */
export const TELESCOPE = { x: 0, z: -8.5, floor: F2 } as const;

export interface Collider {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  minY: number;
  maxY: number;
  tag?: string;
}

export interface FloorRect {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  y: number;
  kind?: "ground" | "first" | "terrace" | "outer";
}

export interface Ramps {
  x0: number;
  x1: number;
  zTop: number;
  zBot: number;
}

/**
 * Shared collision + support registry. The builder pushes every solid box here,
 * so the walker can never walk through a wall, sofa, car or plant.
 */
export class CollisionWorld {
  boxes: Collider[] = [];
  floors: FloorRect[] = [];
  ramps: Ramps[] = [];
  terrainHeight?: (x:number,z:number) => number | null;
  /** In a terrain-owned region, flat district floors must not cover the seabed. */
  terrainExclusive?: (x: number, z: number) => boolean;

  box(
    minX: number,
    maxX: number,
    minZ: number,
    maxZ: number,
    minY: number,
    maxY: number,
    tag = "",
  ) {
    if (maxX - minX < 0.005 || maxZ - minZ < 0.005 || maxY - minY < 0.005) return;
    this.boxes.push({ minX, maxX, minZ, maxZ, minY, maxY, tag });
  }

  boxFromObject(obj: THREE.Object3D, pad = 0, tag = "") {
    obj.updateWorldMatrix(true, true);
    const b = new THREE.Box3().setFromObject(obj);
    this.box(
      b.min.x - pad,
      b.max.x + pad,
      b.min.z - pad,
      b.max.z + pad,
      b.min.y,
      b.max.y,
      tag,
    );
  }

  floor(minX: number, maxX: number, minZ: number, maxZ: number, y: number, kind?: FloorRect["kind"]) {
    this.floors.push({ minX, maxX, minZ, maxZ, y, kind });
  }

  addRamp(): Ramps {
    const r = { x0: STAIR.x0 - 0.02, x1: STAIR.x1 + 0.02, zTop: STAIR.zTop, zBot: STAIR.zBot };
    this.ramps.push(r);
    return r;
  }

  private inStairHole(x: number, z: number) {
    return x > STAIR.x0 - 0.035 && x < STAIR.x1 + 0.035 && z > STAIR.zTop + 0.001 && z < STAIR.zBot - 0.001;
  }

  /**
   * Support height at a point, allowing stair-like steps less than STEP_UP.
   * Choosing the highest feasible surface means you automatically climb ramps
   * when walking toward them and never teleport up to a first-floor slab.
   */
  supportAt(x: number, z: number, feetY: number): number | null {
    if (x < -190 || x > 130 || z < -60 || z > 125) return null;
    let best = -Infinity;
    let found = false;
    const stair = this.inStairHole(x, z);
    const land = this.terrainHeight?.(x, z) ?? null;
    if (this.terrainExclusive?.(x, z)) {
      if (land === null || land > feetY + STEP_UP || feetY - land > STEP_DOWN) return null;
      return land;
    }
    if (land !== null && land > feetY + STEP_UP) return null;

    const consider = (h: number) => {
      if (h > feetY + STEP_UP) return;
      if (h > best) {
        best = h;
        found = true;
      }
    };

    if (land !== null) consider(land);
    for (const fl of this.floors) {
      if (x < fl.minX || x > fl.maxX || z < fl.minZ || z > fl.maxZ) continue;
      if (stair && Math.abs(fl.y - GY) < 0.02) continue;
      if (stair && Math.abs(fl.y - F2) < 0.02) continue;
      consider(fl.y);
    }
    for (const r of this.ramps) {
      if (x < r.x0 || x > r.x1 || z > r.zBot || z < r.zTop) continue;
      const t = Math.max(0, Math.min(1, (r.zBot - z) / (r.zBot - r.zTop)));
      consider(GY + t * FH);
      consider(F1 + t * FH);
    }
    if (!found) return null;
    if (feetY - best > STEP_DOWN) return null;
    return best;
  }

  /** Whether a walker cylinder can stand at x/z for the current feet height. */
  blocked(x: number, z: number, feetY: number, radius = PLAYER_RADIUS): boolean {
    const low = feetY + 0.42;
    const high = feetY + 1.74;
    for (const b of this.boxes) {
      if (high <= b.minY + 0.02 || low >= b.maxY - 0.02) continue;
      const nx = Math.max(b.minX, Math.min(x, b.maxX));
      const nz = Math.max(b.minZ, Math.min(z, b.maxZ));
      const dx = x - nx;
      const dz = z - nz;
      if (dx * dx + dz * dz < radius * radius) return true;
    }
    return false;
  }

  /**
   * Try a horizontal step with axis-separated sliding. Returns the valid
   * position + new support height, or null when entirely blocked.
   */
  tryMove(
    x: number,
    z: number,
    nx: number,
    nz: number,
    feetY: number,
    radius = PLAYER_RADIUS,
  ): { x: number; z: number; y: number } | null {
    const test = (tx: number, tz: number) => {
      const sup = this.supportAt(tx, tz, feetY);
      if (sup === null) return null;
      if (this.blocked(tx, tz, sup, radius)) return null;
      return { x: tx, z: tz, y: sup };
    };
    const both = test(nx, nz);
    if (both) return both;
    const onlyX = test(nx, z);
    if (onlyX) return onlyX;
    const onlyZ = test(x, nz);
    if (onlyZ) return onlyZ;
    return null;
  }
}

export interface TeleportStop {
  id: string;
  label: string;
  group: string;
  x: number;
  z: number;
  floor: number;
  yaw: number;
  pitch?: number;
  blurb?: string;
  /** Curated camera stops are reachable from code but hidden from the Places rail. */
  hidden?: boolean;
}

/** Degrees, north = -z. View direction yaw: 0 looks toward -z. */
export const yawTo = (dx: number, dz: number) => Math.atan2(-dx, -dz);

/**
 * Curated stops, reached by the "Places" rail. Each one is positioned on a real
 * support surface so landing there is safe. The tour itself begins at the first.
 */
export const STOPS: TeleportStop[] = [
  { id: "arrival", label: "Society avenue", group: "Outside", x: 0.75, z: 14.64, floor: 0, yaw: yawTo(-0.9, -15), pitch: 0.02, blurb: "The arrival: plot 60′ × 90′ on a tree-lined society avenue, with a proper footpath, zebra crossing west of the main gate and neighbours out walking." },
  { id: "cinematic", label: "Cinematic arrival", group: "Outside", x: 18.5, z: 23.6, floor: 0, yaw: yawTo(-34, 16), pitch: -0.035, hidden: true, blurb: "A composed view across the avenue: the courtyard house glows on the right while the alpine waterfall and forest rise to the left." },
  { id: "gate", label: "Main gate", group: "Outside", x: 0.3, z: sz(86), floor: 0, yaw: yawTo(0.1, -8), blurb: "G1 main entrance ahead. The garden lies west, the wide car gate G2 east." },
  { id: "car_gate", label: "Car gate", group: "Outside", x: 5.1, z: 14.64, floor: 0, yaw: yawTo(0.05, -9), pitch: 0.01, blurb: "Wide second gate (G2) with its own paved apron across the footpath — no signpost or lamp stands in its way. It swings open as you approach." },
  { id: "garden", label: "Garden & jhula", group: "Garden", x: -4.6, z: 9.6, floor: 0, yaw: yawTo(-1.2, -1.9), pitch: -0.02, blurb: "A lawn, layered rose beds and a teak jhula tucked between the plants and the cars — and turned to face them." },
  { id: "fractal-tree", label: "Garden tree", group: "Garden", x: -3.0, z: 6.2, floor: 0, yaw: yawTo(-5.38, -2.73), pitch: 0.19, blurb: "A branching garden tree with textured bark and individually masked leaves." },
  { id: "waterfall", label: "Park waterfall", group: "Outside", x: -6.4, z: 32, floor: 0, yaw: yawTo(-36, 10), pitch: 0.43, blurb: "A 48 m cascade drops through three granite ledges into a forest of spruce, pine, larch and ferns. Follow the water down to the stone footbridge." },
  { id: "beach", label: "Crystal beach", group: "Mountain coast", x: BEACH_ARRIVAL.x, z: BEACH_ARRIVAL.z, floor: 0.85, yaw: Math.PI, pitch: -0.06, blurb: "The mountain-side bay: big surf against granite cliffs, grainy rippled sand and safe shallows. Wade out and keep going — you start swimming over the reef of coral, seagrass and fish, Space/C to rise and dive. At night every stroke lights the water bioluminescent blue. F sits anywhere on sand." },
  // Pool rect mirrors poolLayout.CLUB_POOL (kept literal to avoid an import cycle).
  { id: "pool", label: "Clubhouse swimming pool", group: "Outside", x: 15.2, z: 28.2, floor: 0.22, yaw: 0, pitch: -0.12, blurb: "A lap pool between the clubhouse and the road. Wade down the west steps and swim; Space rises, C dives under to the tiled floor, and the rim hauls you out anywhere." },
  { id: "parking", label: "Carport", group: "Garden", x: 6.8, z: 11.7, floor: 0, yaw: yawTo(-2.2, -5.2), pitch: -0.02, blurb: "A grand tourer, the family SUV and a superbike share a slatted teak carport." },
  { id: "entrance", label: "Main entrance", group: "Ground floor", x: hx(20.6), z: hz(48.3), floor: 0, yaw: yawTo(0.2, -5), blurb: "Double teak doors open into a stone foyer, with the living room to the west." },
  { id: "foyer", label: "Foyer & stairs", group: "Ground floor", x: 0.05, z: 0.1, floor: GY, yaw: yawTo(0.2, -4), blurb: "The stair rises ahead-right. The wide hall arch leads to the private rooms." },
  { id: "living", label: "Living room", group: "Ground floor", x: -1.72, z: -1.65, floor: GY, yaw: yawTo(-2.4, 1.9), blurb: "A quiet lounge: stone, walnut and olive, with pleated drapes and a view of the lawn." },
  { id: "kitchen", label: "Kitchen & dining", group: "Ground floor", x: 2.8, z: -3.29, floor: GY, yaw: yawTo(6.5, 3), blurb: "Walnut cabinetry, a quartz island and a six-seat dining table under low brass pendants." },
  { id: "bed1", label: "Bedroom 1", group: "Ground floor", x: -2.15, z: -8.35, floor: GY, yaw: yawTo(-1.66, -2.05), blurb: "A garden-facing suite with a king bed, banquette, AC and ensuite." },
  { id: "bath1", label: "Ensuite bath", group: "Ground floor", x: -1.16, z: -11.02, floor: GY, yaw: yawTo(0.85, 0.95), pitch: -0.07, blurb: "Book-matched stone, a rain shower, floating oak vanity and warm brass." },
  { id: "prayer", label: "Prayer room", group: "Ground floor", x: 0.0, z: -6.2, floor: GY, yaw: yawTo(0, -3.5), pitch: -0.04, blurb: "An open teak-framed sanctum with a carved mandir — no door." },
  { id: "bed2", label: "Bedroom 2", group: "Ground floor", x: 2.05, z: -8.2, floor: GY, yaw: yawTo(1.7, -2.2), blurb: "The second garden-facing master, with its own bath." },
  { id: "guest", label: "Guest WC", group: "Ground floor", x: 4.72, z: -5.55, floor: GY, yaw: yawTo(0.85, -1.15), pitch: -0.04, blurb: "Repaired guest washroom with walk-in rain shower, floating vanity and sconces." },
  { id: "hall", label: "Passage", group: "Ground floor", x: 2.83, z: -5.4, floor: GY, yaw: yawTo(-9.3, 0.4), blurb: "The private spine of the ground floor." },
  { id: "landing", label: "Stair landing", group: "First floor", x: 0.15, z: -4.25, floor: F1, yaw: yawTo(0.75, 3.2), pitch: -0.02, blurb: "Open first-floor arrival linking bedrooms, gaming, theatre and balcony." },
  { id: "gaming", label: "Gaming", group: "First floor", x: -3.45, z: -3.15, floor: F1, yaw: yawTo(2.4, 4.2), pitch: -0.03, blurb: "Blacked-out and neon-lit, with every station given its own clear footprint: OLED wall with PS5, arcade cabinet in the north-east corner, racing simulator and the three-screen battle station." },
  { id: "theatre", label: "Theatre", group: "First floor", x: 3.93, z: -3.8, floor: F1, yaw: yawTo(0, 5.2), pitch: 0.02, blurb: "Eight recliners split around a wide central aisle to walk straight to the 120-inch screen." },
  { id: "bed3", label: "Bedroom 3", group: "First floor", x: -3.8, z: -7.47, floor: F1, yaw: yawTo(0, -3), pitch: -0.06, blurb: "A Harry Potter-inspired bedroom with a scarlet four-poster bed, castle stone, candlelight, a writing desk and wizarding keepsakes." },
  { id: "bed4", label: "Bedroom 4", group: "First floor", x: 2.05, z: -8.2, floor: F1, yaw: yawTo(1.7, -2.2), blurb: "The fourth bedroom, with warm rust accents and a quiet garden view." },
  { id: "bal3", label: "Bed 3 balcony", group: "First floor", x: -6.85, z: -9.75, floor: F1, yaw: yawTo(-3, 1.4), pitch: -0.06, blurb: "A lawned balcony with flowers, chairs and a glass rail, now sheltered by a tiled canopy with warm downlights and a teak soffit." },
  { id: "bal4", label: "Bed 4 balcony", group: "First floor", x: 6.85, z: -9.75, floor: F1, yaw: yawTo(3, 1.4), pitch: -0.06, blurb: "The matching east balcony under its own tiled canopy, with festoon lights, sconces and a rain-friendly teak soffit." },
  { id: "lounge", label: "Study / Lounge", group: "First floor", x: 0.0, z: -6.2, floor: F1, yaw: yawTo(0, -3.5), pitch: -0.02, blurb: "An open reading lounge and study with a desk and bookcase — no door." },
  { id: "laundry", label: "Laundry", group: "First floor", x: 5.05, z: -5.55, floor: F1, yaw: yawTo(-0.7, -1.2), pitch: -0.34, blurb: "Washer, dryer, folding counter and linen storage, tucked off the upper hall." },
  { id: "balcony", label: "Balcony", group: "First floor", x: 0.61, z: -0.4, floor: F1, yaw: yawTo(0, 6), pitch: -0.04, blurb: "Two chairs with a clear walk between them, straight to the glass rail." },
  { id: "terrace", label: "Terrace door", group: "Terrace", x: 1.22, z: -5.38, floor: F2, yaw: yawTo(2.95, 3.9), pitch: -0.02, blurb: "Follow the east side of the stair tower to the listening lounge." },
  { id: "telescope", label: "Telescope", group: "Terrace", x: 0.0, z: -7.15, floor: F2, yaw: yawTo(-0.35, -1), pitch: 0.46, blurb: "The telescope stands in front of the solar array. At night the live orbiting ISS, Gargantua, galaxies, Earth and the planets arc overhead: G looks through it, drag turns the target, scroll or pinch zooms." },
  { id: "jhula", label: "Terrace jhula", group: "Terrace", x: -3.5, z: 0.3, floor: F2, yaw: yawTo(0, -2.2), pitch: -0.01, blurb: "The long three-seat jhula on its own lawn, under a slatted pergola with string lights." },
  { id: "skylounge", label: "Sky lounge", group: "Terrace", x: 3.55, z: -5.2, floor: F2, yaw: yawTo(0.082, 1), pitch: -0.04, blurb: "Step under the pergola. F seats you on the sofa; T opens the listening tablet beside the fire bowl." },
];
