import * as THREE from "three";
import { F1, GY, WALL_H, hx, hz } from "./core";
import type { Ctx } from "./context";
import {
  bed,
  coffeeTable,
  collide,
  diningChair,
  floorLamp,
  loungeChair,
  nightstand,
  pottedPlant,
  rug,
  sideboard,
  sofa,
  splitAC,
  vase,
  wardrobe,
} from "./furniture";
import { coveRing, downlight, finishFloor, framedArt, ringPendant } from "./finishes";
import { TAU, ball, box, cyl, group, materialCache, mesh, planeMesh, rbox, textures } from "./lib";
import { pointLight } from "./lib";
import { addPlanarMirror } from "./realism";

const X = hx;
const Z = hz;
const R = (x: number, y: number, z: number) => [x, y, z] as const;

/* ================================================================== */
/*  Bedrooms (reused on both floors)                                   */
/* ================================================================== */

export function buildBedroom(
  ctx: Ctx,
  base: number,
  side: "west" | "east",
  floorLevel: "ground" | "first",
  accent: "sage" | "camel" | "olive" | "rust",
) {
  const M = ctx.mats;
  const west = side === "west";
  const bx = west ? X(7.5) : X(32.5);
  const wall = M.plaster;
  void wall;
  const linens: Record<string, [THREE.Material, THREE.Material, THREE.Material, THREE.Material]> = {
    sage: [M.linen, M.linenLight, M.velvetOlive, M.velvetCamel],
    camel: [M.linen, M.linenLight, M.velvetCamel, M.velvetOlive],
    olive: [M.velvetOlive, M.linenLight, M.velvetOlive, M.linen],
    rust: [M.linen, M.linenWhite, M.terracotta, M.velvetCamel],
  };
  const [uph, cover, thr, acc] = linens[accent];
  // rug – goes under the bed and out to the sides
  rug(
    ctx,
    bx + (west ? -0.08 : 0.08),
    base + 0.02,
    -9.7,
    3.2,
    2.9,
    0,
    west ? ["#756b5d", "#d9cdbb", "#4b453d"] : ["#5b5f50", "#d4c6b0", "#3a3a33"],
  );
  // bed, facing south with head on the north wall
  bed(ctx, ctx.root, bx, base, -10.575, 0, 1.9, 2.15, {
    upholstery: uph,
    cover,
    throwMat: thr,
    accent: acc,
    headboardMat: accent === "rust" ? M.flutedLight : M.fluted,
    headboardHeight: 1.28,
  });
  // arched wall panel behind the headboard, adds depth and hides the window reveal
  const panelMat = accent === "olive" ? M.flutedDark : M.fluted;
  box(ctx.root, 2.56, 2.34, 0.05, panelMat, bx, base + 1.34, -11.7, { cast: false });
  box(ctx.root, 0.03, 2.3, 0.055, M.brass, bx - 1.24, base + 1.34, -11.665, { cast: false });
  box(ctx.root, 0.03, 2.3, 0.055, M.brass, bx + 1.24, base + 1.34, -11.665, { cast: false });
  // nightstands and lamps
  nightstand(ctx, ctx.root, bx - 1.2, base, -11.36);
  nightstand(ctx, ctx.root, bx + 1.2, base, -11.36);
  // wardrobe on the outer wall
  wardrobe(
    ctx,
    ctx.root,
    west ? -5.646 : 5.646,
    base,
    -7.87,
    west ? -Math.PI / 2 : Math.PI / 2,
    1.5,
    0.6,
    2.36,
    accent === "olive" ? M.walnutDark : M.walnut,
  );
  // Bedroom AC centered cleanly on the inner ensuite wall above the photo gallery
  // — balanced in the middle of the room, never shoved into a corner or hiding any plaque/TV.
  const acWallX = west ? hx(15) - 0.205 : hx(25) + 0.205;
  splitAC(ctx, ctx.root, acWallX, base + 2.58, -8.75, west ? -Math.PI / 2 : Math.PI / 2, 0.98);
  // foot-of-bed bench
  const bench = group(ctx.root, bx, base, -9.38);
  rbox(bench, 1.5, 0.12, 0.42, M.velvetCamel, 0, 0.45, 0, 0.05);
  rbox(bench, 1.42, 0.07, 0.36, accent === "rust" ? M.velvetCream : M.velvetOlive, 0, 0.53, 0, 0.03, { cast: false });
  for (const s of [-1, 1]) for (const s2 of [-1, 1]) {
    cyl(bench, 0.016, 0.016, 0.4, M.brassDark, s * 0.64, 0.2, s2 * 0.13, { seg: 8 });
  }
  collide(ctx, bench.children.length ? bench : bench, 0, "bed bench");
  // small lounge chair in the east bedrooms
  if (!west) {
    loungeChair(ctx, ctx.root, 4.55, base, -8.02, -2.45, accent === "rust" ? M.velvetCamel : M.leatherCognac, M.walnutDark);
  }
  // ceiling spots + properly positioned interior cove ring (previously leaked outside above the garden!)
  for (const sx of [-1.25, 1.25]) for (const sz of [-10.35, -8.3]) downlight(ctx, ctx.root, bx + sx, base + WALL_H, sz);
  downlight(ctx, ctx.root, bx - 1.25, base + WALL_H, -11.0);
  downlight(ctx, ctx.root, bx + 1.25, base + WALL_H, -11.0);
  coveRing(ctx, ctx.root, bx - 2.0, bx + 2.0, -11.45, -7.35, base + WALL_H, M.ledWarm);
  void floorLevel;
}

/* ================================================================== */
/*  Bathrooms (wet-room ensuites for Bedrooms 1–4)                     */
/* ================================================================== */

export function buildBath(ctx: Ctx, base: number, side: "west" | "east", variant: number) {
  const M = ctx.mats;
  const west = side === "west";
  const xW = west ? -1.434 : 0.09;
  const xE = west ? -0.09 : 1.434;
  const zN = -11.737;
  const zS = -9.5388;
  finishFloor(ctx, xW, xE, zN, zS, base, "bathTile");
  // stone wainscot on the solid north wall and the long partition wall
  box(ctx.root, xE - xW, 2.5, 0.022, materialCache.stone, (xW + xE) / 2, base + 1.25, zS - 0.012, { cast: false });
  const partWall = west ? xE - 0.012 : xW + 0.012;
  box(ctx.root, 0.022, 2.5, Math.abs(zN - zS) - 0.05, materialCache.stone, partWall, base + 1.25, (zS + zN) / 2 - 0.02, {
    cast: true,
    receive: true,
  });
  // floor-inlaid border line
  box(ctx.root, xE - xW - 0.12, 0.008, 0.03, M.brass, (xW + xE) / 2, base + 0.022, zN + 0.3, { cast: false });
  box(ctx.root, xE - xW - 0.12, 0.008, 0.03, M.brass, (xW + xE) / 2, base + 0.022, zS - 0.3, { cast: false });

  // wall-hung WC at the north wall
  const wcX = west ? -0.92 : 0.92;
  const wc = group(ctx.root, wcX, base, zN);
  rbox(wc, 0.37, 0.34, 0.54, M.ceramic, 0, 0.28, 0.33, 0.14);
  rbox(wc, 0.36, 0.06, 0.46, M.whitePlastic, 0, 0.47, 0.34, 0.06);
  rbox(wc, 0.41, 0.1, 0.5, M.ceramic, 0, 0.1, 0.31, 0.1);
  rbox(wc, 0.42, 0.56, 0.16, M.whitePlastic, 0, 0.42, 0.09, 0.04);
  box(wc, 0.05, 0.08, 0.012, M.chrome, 0.1, 0.55, 0.08, { cast: false });
  ctx.world.box(wcX - 0.24, wcX + 0.24, zN, zN + 0.62, base, base + 0.6, "wc");

  // floating vanity on the long partition wall
  const vz0 = -11.28;
  const vz1 = -10.42;
  const vcx = west ? xE - 0.22 : xW + 0.22;
  box(ctx.root, 0.44, 0.34, vz1 - vz0, west ? M.fluted : M.flutedLight, vcx, base + 0.7, (vz0 + vz1) / 2, { cast: true });
  box(ctx.root, 0.48, 0.055, vz1 - vz0 + 0.06, M.stone, vcx, base + 0.9, (vz0 + vz1) / 2, { cast: true });
  // vessel basin
  const bz = (vz0 + vz1) / 2;
  const b = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0.02, 0),
      new THREE.Vector2(0.14, 0),
      new THREE.Vector2(0.19, 0.05),
      new THREE.Vector2(0.18, 0.14),
      new THREE.Vector2(0.16, 0.16),
    ],
    24,
  );
  const basin = mesh(ctx.root, b, M.ceramic, vcx - (west ? 0.04 : -0.04), base + 0.94, bz, { cast: true });
  basin.scale.set(1, 1, 1.2);
  // wall-mounted brass spout & mixer
  const wx = west ? xE - 0.015 : xW + 0.015;
  cyl(ctx.root, 0.014, 0.014, 0.26, M.brass, wx - (west ? 0.13 : -0.13), base + 1.12, bz, { rz: Math.PI / 2, seg: 10 });
  for (const s of [-1, 1]) {
    cyl(ctx.root, 0.036, 0.036, 0.055, M.brass, wx - (west ? 0.1 : -0.1), base + 1.05, bz + s * 0.12, { rx: Math.PI / 2, seg: 14 });
  }
  ctx.world.box(Math.min(vcx - 0.26, vcx + 0.26), Math.max(vcx - 0.26, vcx + 0.26), vz0 - 0.03, vz1 + 0.03, base, base + 0.98, "vanity");
  // backlit mirror on the partition wall — real planar reflection
  const mx = west ? xE - 0.026 : xW + 0.026;
  const mirrorW = 0.92;
  const mirrorH = 0.9;
  box(ctx.root, 0.025, mirrorH + 0.055, mirrorW + 0.055, M.brass, mx, base + 1.55, (vz0 + vz1) / 2, { cast: false });
  addPlanarMirror(
    ctx,
    ctx.root,
    new THREE.PlaneGeometry(mirrorW, mirrorH),
    [mx - (west ? 0.028 : -0.028), base + 1.55, (vz0 + vz1) / 2],
    [0, west ? -Math.PI / 2 : Math.PI / 2, 0],
    {
      size: 256,
      tint: 0xcbd2d5,
      floorY: base,
      maxDist: 5.5,
      zone: [xW - 0.3, xE + 0.3, zN - 0.3, zS + 0.3],
      name: `bath-${variant}-planar-mirror`,
    },
  );
  const stripMat = materialCache.ledWarm;
  box(ctx.root, 0.02, 0.028, mirrorW, stripMat, mx - (west ? 0.04 : -0.04), base + 1.085, (vz0 + vz1) / 2, {
    cast: false,
    receive: false,
  });

  // walk-in wet zone with brass rain shower and a half glass screen
  const screenZ = -10.32;
  const glass = box(ctx.root, 0.56, 2.05, 0.016, M.glass, west ? xE - 0.29 : xW + 0.29, base + 1.04, screenZ, { cast: false });
  glass.renderOrder = 2;
  ctx.world.box(west ? xE - 0.58 : xW + 0.01, west ? xE - 0.0 : xW + 0.58, screenZ - 0.03, screenZ + 0.03, base, base + 2.0, "shower screen");
  // teak duckboard
  for (let i = 0; i < 9; i++) {
    box(ctx.root, xE - xW - 0.22, 0.025, 0.055, M.teak, (xW + xE) / 2, base + 0.035, zS - 0.12 - i * 0.07, { cast: false });
  }
  // drain
  box(ctx.root, 0.34, 0.008, 0.06, M.steel, (xW + xE) / 2, base + 0.024, zS - 0.42, { cast: false });
  // shower arm + rose
  const sx = west ? xE - 0.35 : xW + 0.35;
  cyl(ctx.root, 0.014, 0.014, 0.38, M.brass, sx, base + 2.34, zS - 0.19, { rx: Math.PI / 2, seg: 12 });
  cyl(ctx.root, 0.015, 0.015, 0.14, M.brass, sx, base + 2.27, zS - 0.38, { seg: 12 });
  cyl(ctx.root, 0.15, 0.15, 0.022, M.brass, sx, base + 2.2, zS - 0.38, { seg: 28 });
  // wall mixer
  cyl(ctx.root, 0.055, 0.055, 0.04, M.brass, sx + (west ? -0.28 : 0.28), base + 1.15, zS - 0.035, {
    rx: Math.PI / 2,
    seg: 18,
  });
  // towel rail on the north wall, clear of the door and the shower screen
  const towelX = west ? xW + 0.18 : xE - 0.18;
  cyl(ctx.root, 0.012, 0.012, 0.3, M.brass, towelX, base + 1.42, zN + 0.07, { rz: Math.PI / 2, seg: 10, cast: false });
  box(ctx.root, 0.24, 0.52, 0.035, M.linenWhite, towelX, base + 1.15, zN + 0.075, { cast: false });
  box(ctx.root, 0.24, 0.05, 0.04, M.olive, towelX, base + 0.94, zN + 0.078, { cast: false });
  // accessories / small greenery
  pottedPlant(ctx, ctx.root, vcx, base + 0.93, vz1 - 0.12, 0.42, M.stone, 1);
  for (const [yy, lab] of [
    [base + 1.3, "wash"],
    [base + 0.42, "wc"],
  ] as [number, string][]) {
    void yy;
    void lab;
  }
  // wall sconce beside mirror
  const scX = west ? xE - 0.02 : xW + 0.02;
  cyl(ctx.root, 0.04, 0.04, 0.1, M.brass, scX, base + 2.08, vz0 - 0.12, { rz: Math.PI / 2, seg: 12 });
  ball(ctx.root, 0.055, M.bulb, scX - (west ? 0.08 : -0.08), base + 2.08, vz0 - 0.12, { cast: false });
  // tile panel on shower wall (thin overlay at the south wall)
  box(ctx.root, xE - xW - 0.02, 2.35, 0.014, M.plasterBright, (xW + xE) / 2, base + 1.18, zS - 0.018, { cast: false });
  // darker mosaic strip
  box(ctx.root, xE - xW - 0.02, 0.16, 0.02, materialCache.charcoal, (xW + xE) / 2, base + 0.16, zS - 0.025, { cast: false });
  void variant;
}

/* ================================================================== */
/*  Prayer room                                                        */
/* ================================================================== */

function buildPrayerRoom(ctx: Ctx, base: number) {
  const M = ctx.mats;
  const xW = X(15) + 0.11;
  const xE = X(25) - 0.11;
  const zN = Z(8) + 0.1;
  const zS = Z(16) - 0.11;
  finishFloor(ctx, xW, xE, zN, zS, base, "marbleCream");
  // warm teak / travertine panelling on the three non-door walls
  box(ctx.root, xE - xW, 2.62, 0.05, M.fluted, (xW + xE) / 2, base + 1.36, zN - 0.02, { cast: false });
  // ceiling coffer with hidden warm light
  coveRing(ctx, ctx.root, xW + 0.12, xE - 0.12, zN + 0.12, zS - 0.12, base + 2.96, M.ledWarm);
  box(ctx.root, xE - xW - 0.5, 0.03, Math.abs(zN - zS) - 0.55, M.plasterBright, (xW + xE) / 2, base + 2.975, (zN + zS) / 2, { cast: false });
  // mandir: carved teak plinth, arched marble niche, brass pillars
  const mandirZ = zN + 0.06;
  const g = group(ctx.root, (xW + xE) / 2, base, mandirZ);
  rbox(g, 1.95, 0.52, 0.62, M.teak, 0, 0.26, 0.31, 0.04);
  box(g, 2.05, 0.06, 0.7, M.stone, 0, 0.555, 0.32, {});
  // back panel with glowing Om
  box(g, 1.62, 1.75, 0.05, M.walnutDark, 0, 1.45, 0.035, { cast: false });
  box(g, 1.38, 1.52, 0.028, M.brass, 0, 1.46, 0.07, { cast: false });
  box(g, 1.26, 1.4, 0.02, M.plasterBright, 0, 1.46, 0.09, { cast: false });
  const omMat = new THREE.MeshBasicMaterial({
    map: textures.omSymbol(),
    transparent: true,
    toneMapped: false,
    depthWrite: false,
  });
  planeMesh(g, 0.85, 0.85, omMat, 0, 1.72, 0.105);
  // arch top (torus half) in brass
  const archGeo = new THREE.TorusGeometry(0.69, 0.035, 10, 40, Math.PI);
  mesh(g, archGeo, M.brass, 0, 2.2, 0.1, { rz: 0, cast: false });
  for (const s of [-1, 1]) {
    cyl(g, 0.035, 0.035, 1.5, M.brass, s * 0.7, 1.5, 0.1, { seg: 12 });
    // oil lamp / diya
    const lx = s * 0.62;
    cyl(g, 0.075, 0.05, 0.035, M.brass, lx, 0.62, 0.44, { seg: 20 });
    cyl(g, 0.022, 0.03, 0.05, M.brass, lx, 0.66, 0.44, { seg: 12 });
    ball(g, 0.026, M.bulb, lx, 0.715, 0.44, { cast: false });
    // brass bell hanging from the arch
    if (s < 0) {
      cyl(g, 0.008, 0.008, 0.22, M.brass, -0.22, 2.0, 0.42, { seg: 8 });
      const bellGeo = new THREE.LatheGeometry(
        [new THREE.Vector2(0.015, 0.2), new THREE.Vector2(0.055, 0.16), new THREE.Vector2(0.085, 0.03), new THREE.Vector2(0.07, 0.0)],
        20,
      );
      mesh(g, bellGeo, M.brass, -0.22, 1.75, 0.42, { cast: true });
      ball(g, 0.022, M.brassDark, -0.22, 1.74, 0.42, {});
    }
  }
  // marigold toran across the arch
  for (let i = 0; i < 19; i++) {
    const t = (i / 18) * Math.PI;
    ball(g, 0.038, i % 2 ? M.velvetCamel : M.terracotta, -Math.cos(t) * 0.69, 2.16 + Math.sin(t) * 0.2, 0.16, { seg: 8 });
  }
  for (let i = 0; i < 7; i++) ball(g, 0.045, i % 2 ? M.terracotta : M.velvetCamel, 0, 2.2 - i * 0.07, 0.2, { seg: 8 });
  // marble steps and floor cushions for sitting
  rbox(ctx.root, 2.3, 0.12, 0.8, M.stone, (xW + xE) / 2, base + 0.06, zN + 1.25, 0.02);
  const cushMat = new THREE.MeshStandardMaterial({ color: 0x6d3b2c, roughness: 0.94 });
  for (const s of [-1, 0, 1]) {
    if (s === 0) continue;
    const c = rbox(ctx.root, 0.62, 0.14, 0.56, cushMat, (xW + xE) / 2 + s * 0.5, base + 0.19, zN + 1.28, 0.09);
    rbox(ctx.root, 0.62, 0.035, 0.56, M.brassDark, (xW + xE) / 2 + s * 0.5, base + 0.265, zN + 1.28, 0.05, { cast: false });
    c.castShadow = true;
  }
  // brass thali and book
  const thali = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.15, 0.025, 28), M.brass);
  thali.position.set((xW + xE) / 2, base + 0.145, zN + 1.24);
  thali.receiveShadow = true;
  ctx.root.add(thali);
  box(ctx.root, 0.3, 0.035, 0.22, M.velvetOlive, (xW + xE) / 2 + 0.98, base + 0.19, zN + 1.25, { ry: 0.2, cast: false });
  ctx.world.box((xW + xE) / 2 - 1.05, (xW + xE) / 2 + 1.05, zN, zN + 0.68, base, base + 0.9, "mandir");
  for (const s of [-1, 1]) downlight(ctx, ctx.root, (xW + xE) / 2 + s * 0.65, base + WALL_H, zN + 1.35, 0.055);
  // small potted mogra in the corner
  pottedPlant(ctx, ctx.root, xW + 0.22, base, zS - 0.28, 0.62, M.brassDark, 0);
  // an excerpt of a mantra, letter-spaced on the marble frieze
  const quoteMat = new THREE.MeshBasicMaterial({ color: 0x846b44, transparent: true, opacity: 0.8 });
  const c = document.createElement("canvas");
  c.width = 1024;
  c.height = 96;
  const cx = c.getContext("2d")!;
  cx.clearRect(0, 0, 1024, 96);
  cx.font = "500 38px Georgia, serif";
  cx.textAlign = "center";
  cx.fillStyle = "#7b6444";
  cx.fillText("शान्ति  ·  PEACE WITHIN", 512, 62);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  quoteMat.map = tex;
  // lettered frieze on the solid east wall (it used to hang across the open archway)
  planeMesh(ctx.root, 1.5, 0.14, quoteMat, xE + 0.012, base + 2.25, (zN + zS) / 2, 0, -Math.PI / 2);
  pointLight(ctx.root, 0xffc887, 5.5, 3.4, (xW + xE) / 2, base + 2.25, zN + 1.1);
}

/* ================================================================== */
/*  Guest washroom                                                     */
/* ================================================================== */

function buildGuestWC(ctx: Ctx, base: number) {
  const M = ctx.mats;
  const xW = X(34) + 0.11;
  const xE = hx(40) - 0.17;
  const zN = Z(16) + 0.11;
  const zS = Z(24) - 0.11;
  const d8Start = Z(19);
  const d8End = Z(22);

  // Stone wainscot on the west wall — cleanly SPLIT around door D8 (no stone slab blocking the door!)
  box(ctx.root, 0.02, 2.48, d8Start - zN, M.stone, xW + 0.012, base + 1.24, (zN + d8Start) / 2, { cast: false });
  box(ctx.root, 0.02, 2.48, zS - d8End, M.stone, xW + 0.012, base + 1.24, (d8End + zS) / 2, { cast: false });
  // Stone header band cleanly above door D8 (y = 2.40 .. 2.48)
  box(ctx.root, 0.02, 0.12, d8End - d8Start, M.stone, xW + 0.012, base + 2.46, (d8Start + d8End) / 2, { cast: false });

  // Stone feature wall cladding on the north wall and south vanity wall
  box(ctx.root, xE - xW, 2.52, 0.022, M.stone, (xW + xE) / 2, base + 1.26, zN + 0.012, { cast: false });
  box(ctx.root, xE - xW, 2.52, 0.022, M.stone, (xW + xE) / 2, base + 1.26, zS - 0.012, { cast: false });
  // Subtle horizontal brass inlay line across the stone walls
  box(ctx.root, xE - xW, 0.018, 0.026, M.brass, (xW + xE) / 2, base + 2.52, zN + 0.016, { cast: false });
  box(ctx.root, xE - xW, 0.018, 0.026, M.brass, (xW + xE) / 2, base + 2.52, zS - 0.016, { cast: false });

  // 1) Wall-hung WC on the north-west wall, with concealed cistern shelf & dual-flush plate
  const wcX = 4.74;
  box(ctx.root, 0.72, 1.08, 0.16, M.stone, wcX, base + 0.54, zN + 0.09, { cast: true });
  box(ctx.root, 0.74, 0.032, 0.19, M.brassDark, wcX, base + 1.09, zN + 0.1, { cast: false });
  const wc = group(ctx.root, wcX, base, zN + 0.17);
  rbox(wc, 0.36, 0.34, 0.52, M.ceramic, 0, 0.28, 0.26, 0.14);
  rbox(wc, 0.35, 0.05, 0.46, M.whitePlastic, 0, 0.465, 0.27, 0.05);
  box(wc, 0.2, 0.13, 0.016, M.brass, 0, 0.9, -0.004, { cast: false });
  for (const s of [-0.04, 0.04]) box(wc, 0.06, 0.075, 0.02, M.brassDark, s, 0.9, -0.008, { cast: false });
  // Fluted walnut art panel above cistern shelf
  box(ctx.root, 0.68, 0.62, 0.025, M.fluted, wcX, base + 1.56, zN + 0.035, { cast: false });
  // Brass toilet-paper holder mounted on the west wall (north of door D8)
  cyl(ctx.root, 0.01, 0.01, 0.16, M.brass, xW + 0.055, base + 0.68, zN + 0.42, { rx: Math.PI / 2, seg: 8, cast: false });
  cyl(ctx.root, 0.055, 0.055, 0.11, M.linenWhite, xW + 0.075, base + 0.68, zN + 0.42, { rx: Math.PI / 2, seg: 16, cast: false });
  ctx.world.box(wcX - 0.24, wcX + 0.24, zN, zN + 0.72, base, base + 0.62, "guest wc");

  // 2) Walk-in Rain Shower in the north-east corner (cleanly aligned with the north stone wall, clear of the east window!)
  const shX0 = 5.18;
  const shX1 = xE - 0.02;
  const shZ0 = zN + 0.02;
  const shZ1 = -6.08;
  const shCX = (shX0 + shX1) / 2;
  const shCZ = (shZ0 + shZ1) / 2;
  // Raised marble shower curb on the west and south edges
  box(ctx.root, 0.06, 0.055, shZ1 - shZ0, M.stoneDark, shX0, base + 0.028, shCZ, { cast: false });
  box(ctx.root, shX1 - shX0, 0.055, 0.06, M.stoneDark, shCX, base + 0.028, shZ1, { cast: false });
  // Recessed teak duckboard slats + stainless linear drain
  for (let i = 0; i < 7; i++) {
    box(ctx.root, shX1 - shX0 - 0.12, 0.022, 0.065, M.teak, shCX + 0.02, base + 0.03, shZ0 + 0.12 + i * 0.095, { cast: false });
  }
  box(ctx.root, shX1 - shX0 - 0.18, 0.008, 0.055, M.steel, shCX + 0.02, base + 0.044, shZ0 + 0.09, { cast: false });
  // Fixed tempered glass shower screen on the south edge (clear of east window at -6.40..-5.49)
  const sg = box(ctx.root, 0.56, 2.08, 0.018, M.glass, shX1 - 0.28, base + 1.09, shZ1, { cast: false });
  sg.renderOrder = 2;
  // Brushed-brass frame channel & stabilizing bar mounted firmly to wall
  box(ctx.root, 0.58, 0.032, 0.032, M.brass, shX1 - 0.28, base + 2.13, shZ1, { cast: false });
  box(ctx.root, 0.03, 2.08, 0.03, M.brass, shX1 - 0.01, base + 1.09, shZ1, { cast: false });
  ctx.world.box(shX1 - 0.58, shX1, shZ1 - 0.03, shZ1 + 0.03, base, base + 2.1, "guest shower screen");
  // Overhead brass rain shower arm & head firmly emerging from the north stone wall
  const shHeadX = shCX + 0.02;
  cyl(ctx.root, 0.028, 0.028, 0.025, M.brass, shHeadX, base + 2.34, zN + 0.03, { rx: Math.PI / 2, seg: 14, cast: false });
  cyl(ctx.root, 0.014, 0.014, 0.42, M.brass, shHeadX, base + 2.34, zN + 0.24, { rx: Math.PI / 2, seg: 12, cast: false });
  cyl(ctx.root, 0.014, 0.014, 0.1, M.brass, shHeadX, base + 2.29, zN + 0.44, { seg: 12, cast: false });
  cyl(ctx.root, 0.145, 0.145, 0.022, M.brass, shHeadX, base + 2.23, zN + 0.44, { seg: 28, cast: false });
  // Thermostatic mixer plate + knobs + hand-shower wand on the north stone wall
  box(ctx.root, 0.22, 0.095, 0.024, M.brassDark, shHeadX, base + 1.15, zN + 0.032, { cast: false });
  for (const s of [-0.06, 0.06]) cyl(ctx.root, 0.024, 0.024, 0.048, M.brass, shHeadX + s, base + 1.15, zN + 0.056, { rx: Math.PI / 2, seg: 14, cast: false });
  cyl(ctx.root, 0.012, 0.012, 0.16, M.brass, shHeadX + 0.18, base + 1.24, zN + 0.06, { seg: 10, cast: false });
  // Shampoo niche recessed on the north wall
  box(ctx.root, 0.42, 0.28, 0.035, M.charcoal, shHeadX, base + 1.56, zN + 0.032, { cast: false });
  box(ctx.root, 0.44, 0.022, 0.06, M.brass, shHeadX, base + 1.42, zN + 0.042, { cast: false });
  cyl(ctx.root, 0.028, 0.028, 0.16, M.ceramic, shHeadX - 0.1, base + 1.51, zN + 0.05, { seg: 12, cast: false });
  cyl(ctx.root, 0.028, 0.028, 0.13, M.olive, shHeadX + 0.04, base + 1.495, zN + 0.05, { seg: 12, cast: false });

  // 3) Floating walnut vanity + framed backlit mirror + twin brass sconces on the south wall
  const vX = 5.34;
  box(ctx.root, 1.0, 0.36, 0.44, M.fluted, vX, base + 0.7, zS - 0.24, { cast: true });
  box(ctx.root, 1.06, 0.05, 0.48, M.stone, vX, base + 0.905, zS - 0.24, { cast: true });
  const basin = mesh(ctx.root, new THREE.CylinderGeometry(0.18, 0.13, 0.13, 28), M.ceramic, vX, base + 0.995, zS - 0.24, { cast: true });
  basin.scale.z = 0.82;
  // Wall-mounted brass spout + mixer handles on the south wall
  cyl(ctx.root, 0.026, 0.026, 0.02, M.brass, vX, base + 1.14, zS - 0.03, { rx: Math.PI / 2, seg: 12, cast: false });
  cyl(ctx.root, 0.013, 0.013, 0.2, M.brass, vX, base + 1.14, zS - 0.13, { rx: Math.PI / 2, seg: 10, cast: false });
  for (const s of [-0.1, 0.1]) cyl(ctx.root, 0.022, 0.022, 0.04, M.brass, vX + s, base + 1.14, zS - 0.045, { rx: Math.PI / 2, seg: 12, cast: false });
  pottedPlant(ctx, ctx.root, vX + 0.38, base + 0.93, zS - 0.22, 0.36, M.stone, 1);
  cyl(ctx.root, 0.03, 0.03, 0.13, M.brassDark, vX - 0.34, base + 0.995, zS - 0.22, { seg: 12, cast: false });
  ctx.world.box(4.82, 5.86, zS - 0.49, zS, base + 0.34, base + 0.98, "guest vanity");
  // Framed backlit brass mirror — real planar reflection
  box(ctx.root, 0.92, 0.88, 0.025, M.brass, vX, base + 1.56, zS - 0.024, { cast: false });
  addPlanarMirror(
    ctx,
    ctx.root,
    new THREE.PlaneGeometry(0.84, 0.8),
    [vX, base + 1.56, zS - 0.046],
    [0, Math.PI, 0],
    {
      size: 256,
      tint: 0xcbd2d5,
      floorY: base,
      maxDist: 5.5,
      zone: [xW - 0.3, xE + 0.3, zN - 0.3, zS + 0.3],
      name: "guest-wc-planar-mirror",
    },
  );
  box(ctx.root, 0.84, 0.025, 0.02, materialCache.ledWarm, vX, base + 1.11, zS - 0.055, { cast: false, receive: false });
  // Twin proper wall sconces mounted firmly on the south stone wall (either side of mirror)
  for (const s of [-0.54, 0.54]) {
    cyl(ctx.root, 0.045, 0.045, 0.024, M.brass, vX + s, base + 1.62, zS - 0.03, { rx: Math.PI / 2, seg: 16, cast: false });
    cyl(ctx.root, 0.012, 0.012, 0.08, M.brass, vX + s, base + 1.62, zS - 0.07, { rx: Math.PI / 2, seg: 10, cast: false });
    ball(ctx.root, 0.052, M.linenWhite, vX + s, base + 1.69, zS - 0.095, { cast: false, seg: 14 });
    ball(ctx.root, 0.032, M.bulb, vX + s, base + 1.69, zS - 0.095, { cast: false, seg: 10 });
  }
  // Towel bar mounted cleanly on the east wall SOUTH of the window (z = -5.22, clear of window -6.40..-5.49)
  cyl(ctx.root, 0.012, 0.012, 0.34, M.brass, xE - 0.06, base + 1.38, -5.22, { rx: Math.PI / 2, seg: 10, cast: false });
  box(ctx.root, 0.03, 0.52, 0.28, M.linenWhite, xE - 0.07, base + 1.12, -5.22, { cast: false });

  // Proper ceiling fixtures — NO floating naked bulbs anywhere!
  downlight(ctx, ctx.root, 4.95, base + WALL_H, -5.25, 0.06);
  downlight(ctx, ctx.root, 4.88, base + WALL_H, -6.28, 0.06);
  // Enclosed frosted wet-zone ceiling light centered over the rain shower
  cyl(ctx.root, 0.14, 0.14, 0.04, M.brassDark, shHeadX, base + WALL_H - 0.02, shCZ, { seg: 22, cast: false });
  cyl(ctx.root, 0.11, 0.11, 0.02, materialCache.ledWarm, shHeadX, base + WALL_H - 0.045, shCZ, { seg: 22, cast: false });
  pointLight(ctx.root, 0xffe4c2, 6.2, 4.8, 5.15, base + WALL_H - 0.3, -5.75);
}

/* ================================================================== */
/*  Living room                                                        */
/* ================================================================== */

function buildLiving(ctx: Ctx, base: number) {
  const M = ctx.mats;
  const ceilY = base + WALL_H;
  // TV feature on the foyer wall (the long, window-free stretch at the north-east of the room)
  const tvX = -0.6996; // west face of the wall at local x = 18'; the room is to the west
  const tvZ = -2.72;
  // Wall build-up, from the wall out towards the room: bronze back panel, fluted
  // timber, television body, then the glass screen. Everything steps west (-X).
  box(ctx.root, 0.05, 1.86, 2.3, M.brassDark, tvX - 0.028, base + 1.55, tvZ, { cast: false });
  box(ctx.root, 0.022, 1.76, 2.2, M.fluted, tvX - 0.064, base + 1.55, tvZ, { cast: false });
  // television
  rbox(ctx.root, 0.055, 1.08, 1.9, M.black, tvX - 0.108, base + 1.55, tvZ, 0.02);
  const screenMat = new THREE.MeshStandardMaterial({ color: 0x07090c, roughness: 0.12, metalness: 0.4, envMapIntensity: 1.4 });
  planeMesh(ctx.root, 1.82, 1.0, screenMat, tvX - 0.139, base + 1.55, tvZ, 0, -Math.PI / 2);
  // slim art-mode light line under the screen
  box(ctx.root, 0.012, 0.024, 1.4, materialCache.ledCool, tvX - 0.08, base + 0.955, tvZ, { cast: false, receive: false });
  // soundbar sits on the floating console
  rbox(ctx.root, 0.14, 0.08, 1.2, M.charcoal, tvX - 0.3, base + 0.69, tvZ, 0.03);
  // floating walnut console
  sideboard(ctx, ctx.root, tvX - 0.21, base, tvZ, 2.2, 0.42, 0.52, M.walnut, M.fluted, Math.PI / 2);
  // rug, sofa facing the TV wall, coffee table
  rug(ctx, -2.95, base + 0.02, -1.95, 3.35, 4.3, 0, ["#5f6a55", "#d4c8b4", "#34342e"]);
  sofa(ctx, ctx.root, -4.78, base, -2.02, -Math.PI / 2, 2.9, 0.96, M.sofaGrey, M.velvetOlive, 3);
  coffeeTable(ctx, ctx.root, -2.95, base, -1.95, 0.78, 1.32, 0.38, M.stone, M.brassDark);
  // pair of low lounge chairs along the garden window
  loungeChair(ctx, ctx.root, -4.5, base, 0.72, 0.12, M.leatherCognac, M.walnutDark);
  loungeChair(ctx, ctx.root, -3.1, base, 0.8, -0.18, M.velvetOlive, M.walnutDark);
  // slim side table between them, on the rug
  const st = group(ctx.root, -3.8, base, 1.0);
  cyl(st, 0.23, 0.23, 0.035, M.stone, 0, 0.52, 0, { seg: 24 });
  cyl(st, 0.028, 0.028, 0.5, M.brassDark, 0, 0.26, 0, { seg: 10 });
  cyl(st, 0.15, 0.17, 0.025, M.brassDark, 0, 0.02, 0, { seg: 20 });
  vase(ctx, st, 0.06, 0.54, 0.02, 0.16, M.stoneDark);
  ctx.world.box(-4.07, -3.53, 0.74, 1.26, base + 0.46, base + 0.6, "side table");
  // floor lamp in the west corner, ficus by the window
  floorLamp(ctx, ctx.root, -5.35, base, -3.62, M.linenLight);
  ctx.world.box(-5.55, -5.15, -3.82, -3.42, base, base + 1.8, "floor lamp");
  pottedPlant(ctx, ctx.root, -1.25, base, -4.05, 1.12, M.stone, 0);
  ctx.world.box(-1.47, -1.03, -4.27, -3.83, base, base + 0.8, "potted plant");
  // (Luxurious pleated curtains on both garden windows are now hung automatically by buildWindow)
  // ceiling: a restrained cove, a ring pendant and a few spots
  coveRing(ctx, ctx.root, -5.55, -1.0, -4.28, 0.95, ceilY, materialCache.ledWarm);
  ringPendant(ctx, ctx.root, -3.05, ceilY, -1.95, ceilY - 0.95, 0.36, M.brass);
  for (const [dx, dz] of [
    [-5.2, -4.0],
    [-1.4, -4.0],
    [-5.2, 0.9],
    [-1.4, 0.9],
    [-5.2, -1.2],
  ] as [number, number][]) {
    downlight(ctx, ctx.root, dx, ceilY, dz, 0.062);
  }
  pointLight(ctx.root, 0xffd7ad, 17, 8.5, -3.25, ceilY - 0.55, -1.8);
  pointLight(ctx.root, 0xffcf9e, 5, 4.5, -1.0, base + 1.7, -2.7).intensity = 4.5;
}

/* ================================================================== */
/*  Foyer, passage and stair hall                                      */
/* ================================================================== */

function buildGroundFoyerAndHall(ctx: Ctx, base: number) {
  const M = ctx.mats;
  const ceilY = base + WALL_H;
  // foyer inlay medallion (marble with a brass ring)
  const fx = 0.56;
  const fz = 0.55;
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.72, 0.76, 48), M.brass);
  ring.rotation.x = -Math.PI / 2;
  ring.position.set(fx, base + 0.024, fz);
  ctx.root.add(ring);
  const medallion = new THREE.Mesh(new THREE.CircleGeometry(0.72, 48), floorMatForInlay());
  medallion.rotation.x = -Math.PI / 2;
  medallion.position.set(fx, base + 0.0205, fz);
  ctx.root.add(medallion);
  // runner in the passage
  rug(ctx, -0.9, base + 0.018, -5.79, 8.6, 1.12, 1, ["#b7a994", "#e6dbca", "#5c554a"]);
  // console and artwork in the passage (north wall, clear of D5 and D7)
  sideboard(ctx, ctx.root, -2.07, base, -6.69, 2.36, 0.36, 0.76, M.walnut, M.fluted, Math.PI);
  framedArt(ctx, ctx.root, -2.07, base + 1.86, -6.905, 1.55, 0.98, 0, "south");
  vase(ctx, ctx.root, -2.98, base + 0.955, -6.63, 0.34, M.stoneDark);
  const bowl = mesh(ctx.root, new THREE.SphereGeometry(0.16, 20, 12, 0, TAU, 0, Math.PI / 2), M.brass, -1.2, base + 0.88, -6.62, {
    cast: false,
  });
  bowl.rotation.x = Math.PI;
  // console lamps
  for (const s of [-1, 1]) {
    cyl(ctx.root, 0.07, 0.09, 0.025, M.brassDark, -2.07 + s * 0.92, base + 0.965, -6.63, { seg: 20 });
    cyl(ctx.root, 0.012, 0.012, 0.28, M.brass, -2.07 + s * 0.92, base + 1.1, -6.63, { seg: 10 });
    const sh = cyl(ctx.root, 0.11, 0.145, 0.18, M.linenLight, -2.07 + s * 0.92, base + 1.29, -6.63, { seg: 22, cast: false });
    sh.receiveShadow = false;
  }
  // slim upholstered bench under a round mirror on the west return wall
  box(ctx.root, 0.3, 0.07, 0.68, M.velvetOlive, X(18) + 0.06 + 0.18, base + 0.46, 0.95, { cast: false });
  box(ctx.root, 0.26, 0.06, 0.62, M.walnutDark, X(18) + 0.06 + 0.18, base + 0.41, 0.95, { cast: false });
  for (const bx of [0.68, 1.22]) {
    box(ctx.root, 0.04, 0.4, 0.04, M.brassDark, X(18) + 0.06 + 0.16, base + 0.2, bx, { cast: false });
  }
  ctx.world.box(X(18) + 0.11, X(18) + 0.38, 0.58, 1.32, base, base + 0.55, "foyer bench");
  addPlanarMirror(
    ctx,
    ctx.root,
    new THREE.CircleGeometry(0.36, 36),
    [X(18) + 0.108, base + 1.62, 0.95],
    [0, Math.PI / 2, 0],
    {
      size: 256,
      tint: 0xcbd2d5,
      floorY: base,
      maxDist: 7.0,
      zone: [-0.7, 2.0, -4.6, 1.5],
      name: "foyer-planar-mirror",
    },
  );
  const fMirrorFrame = new THREE.Mesh(new THREE.TorusGeometry(0.37, 0.018, 10, 48), M.brass);
  fMirrorFrame.rotation.y = Math.PI / 2;
  fMirrorFrame.position.set(X(18) + 0.1, base + 1.62, 0.95);
  ctx.root.add(fMirrorFrame);
  // tall palm in the south-east corner, away from the main door axis
  pottedPlant(ctx, ctx.root, 1.32, base, 1.02, 1.24, M.stoneDark, 0);
  ctx.world.box(1.1, 1.54, 0.8, 1.24, base, base + 0.9, "plant");
  // gallery runner alongside the stairs
  rug(ctx, -0.05, base + 0.018, -2.6, 0.86, 2.5, 2, ["#3f3c36", "#b4a086", "#25231f"]);
  // foyer pendant cluster
  ringPendant(ctx, ctx.root, fx, ceilY, 0.35, ceilY - 0.85, 0.26, M.brass);
  for (const s of [-1, 1]) {
    cyl(ctx.root, 0.008, 0.008, 0.6 + (s > 0 ? 0.18 : 0), M.brass, fx + s * 0.32, ceilY - 0.3 - (s > 0 ? 0.09 : 0), 0.25, { seg: 8, cast: false });
    ball(ctx.root, 0.055, M.bulb, fx + s * 0.32, ceilY - 0.62 - (s > 0 ? 0.18 : 0), 0.25, { cast: false });
  }
  for (const [dx, dz] of [
    [18.6, 42.4],
    [25.4, 42.4],
    [21.8, 39.2],
    [19.0, 30.4],
    [19.0, 26.5],
    [25.2, 26.0],
  ] as [number, number][]) {
    downlight(ctx, ctx.root, X(dx), ceilY, Z(dz), 0.06);
  }
  // wall sconces on the foyer west wall (south of the living arch)
  for (const sz of [0.92, 1.16]) {
    const a = (sz - 0.92) * 4;
    void a;
  }
  pointLight(ctx.root, 0xffd2a4, 11, 6.5, fx, ceilY - 0.8, 0.55);
  pointLight(ctx.root, 0xffd2a4, 7.5, 6.8, -1.2, ceilY - 0.75, -5.8);

  // passage ceiling spots
  for (const dx of [-4.9, -1.3, 2.3, 3.9]) {
    downlight(ctx, ctx.root, X(20 + dx), ceilY, Z(20), 0.055);
    downlight(ctx, ctx.root, X(20 + dx), ceilY, Z(20) - 1.15, 0.055);
  }
}

let inlayCache: THREE.MeshStandardMaterial | null = null;
function floorMatForInlay() {
  if (!inlayCache)
    inlayCache = new THREE.MeshStandardMaterial({
      map: textures.marble("#2c2b29", "#d7c8a8", "#8b8377", [1, 1], 12),
      roughness: 0.2,
      envMapIntensity: 0.6,
    });
  return inlayCache;
}

/* ================================================================== */
/*  Kitchen & dining                                                   */
/* ================================================================== */

function handle(ctx: Ctx, parent: THREE.Object3D, x: number, y: number, z: number, vertical = true, len = 0.22) {
  if (vertical) box(parent, 0.018, len, 0.025, ctx.mats.brass, x, y, z, { cast: false });
  else box(parent, len, 0.018, 0.025, ctx.mats.brass, x, y, z, { cast: false });
}

function buildKitchen(ctx: Ctx, base: number) {
  const M = ctx.mats;
  const ceilY = base + WALL_H;
  const xW = X(26) + 0.11; // inner face, 1.94
  const xE = hx(40) - 0.17; // 5.93
  const zN = Z(24) + 0.11; // -4.47
  const zS = Z(44) - 0.17; // 1.354
  // Upper stone cladding on the north wall — cleanly split around door D4 (X(28)..X(32))
  // so there is NO floating stone block across the kitchen-to-lobby doorway!
  const d4Start = X(28);
  const d4End = X(32);
  box(ctx.root, d4Start - xW, 1.3, 0.02, M.stone, (xW + d4Start) / 2, base + 1.95, zN + 0.012, { cast: false });
  box(ctx.root, xE - d4End, 1.3, 0.02, M.stone, (d4End + xE) / 2, base + 1.95, zN + 0.012, { cast: false });
  // fridge and oven tower (north-east corner)
  const tallX = xE - 0.31; // cabinet centre (0.62 deep)
  box(ctx.root, 0.64, 2.35, 1.03, M.walnut, tallX, base + 1.175, zN + 0.53, { cast: true });
  // fridge with an arched graphite door
  rbox(ctx.root, 0.66, 1.92, 0.56, M.steel, tallX, base + 1.02, zN + 0.32, 0.03, { cast: true });
  box(ctx.root, 0.012, 0.62, 0.75, M.black, tallX - 0.345, base + 1.16, zN + 0.32, { cast: false });
  box(ctx.root, 0.012, 0.18, 0.04, M.brass, tallX - 0.35, base + 1.3, zN + 0.53, { cast: false });
  box(ctx.root, 0.012, 0.65, 0.75, M.black, tallX - 0.345, base + 0.46, zN + 0.32, { cast: false });
  box(ctx.root, 0.012, 0.18, 0.04, M.brass, tallX - 0.35, base + 0.55, zN + 0.52, { cast: false });
  // tall pantry column next to the fridge
  box(ctx.root, 0.64, 2.35, 0.56, M.walnut, tallX, base + 1.175, zN + 0.96, { cast: true });
  // built-in oven and microwave in the tall unit
  for (const [oy, oh] of [
    [0.78, 0.56],
    [1.38, 0.42],
  ] as [number, number][]) {
    box(ctx.root, 0.02, oh, 0.52, M.black, tallX - 0.325, base + oy, zN + 0.96, { cast: false });
    box(ctx.root, 0.03, oh - 0.12, 0.4, M.glassDark, tallX - 0.335, base + oy - 0.02, zN + 0.96, { cast: false, receive: false });
    box(ctx.root, 0.025, 0.03, 0.46, M.steel, tallX - 0.33, base + oy + oh / 2 - 0.06, zN + 0.96, { cast: false });
    box(ctx.root, 0.02, 0.045, 0.16, materialCache.ledCool, tallX - 0.345, base + oy + oh / 2 - 0.06, zN + 0.84, { cast: false, receive: false });
  }
  box(ctx.root, 0.65, 2.35, 0.77, M.walnut, tallX, base + 1.175, zN + 0.46, { cast: false });
  void handle;
  // base run along the east wall
  const runZ0 = -2.82;
  const runZ1 = zS;
  const baseCenterX = xE - 0.3;
  box(ctx.root, 0.6, 0.86, runZ1 - runZ0, M.walnut, baseCenterX, base + 0.43, (runZ0 + runZ1) / 2, { cast: true });
  // toe-kick
  box(ctx.root, 0.56, 0.1, runZ1 - runZ0, M.charcoal, baseCenterX + 0.02, base + 0.05, (runZ0 + runZ1) / 2, { cast: false });
  // quartz worktop
  box(ctx.root, 0.64, 0.055, runZ1 - runZ0 + 0.03, M.granite, baseCenterX, base + 0.955, (runZ0 + runZ1) / 2, { cast: true });
  // backsplash
  box(ctx.root, 0.02, 0.64, runZ1 - runZ0, M.granite, xE - 0.012, base + 1.28, (runZ0 + runZ1) / 2, { cast: false });
  // lower door fronts (horizontal grain, fluted at intervals)
  const nDoors = 6;
  for (let i = 0; i < nDoors; i++) {
    const dz0 = runZ0 + ((runZ1 - runZ0) * i) / nDoors;
    const dz1 = runZ0 + ((runZ1 - runZ0) * (i + 1)) / nDoors;
    const zc = (dz0 + dz1) / 2;
    if (i === 4) continue; // washing machine bay, built below
    box(ctx.root, 0.022, 0.72, dz1 - dz0 - 0.025, i % 2 ? M.fluted : M.walnutDark, baseCenterX - 0.31, base + 0.49, zc, { cast: false });
    box(ctx.root, 0.018, 0.018, 0.2, M.brass, baseCenterX - 0.335, base + 0.79, zc, { cast: false });
  }
  // counter-top induction hob
  box(ctx.root, 0.55, 0.008, 0.6, M.black, baseCenterX - 0.02, base + 0.986, -2.46, { cast: false });
  for (const [dx, dz] of [
    [-0.13, -0.15],
    [0.13, -0.15],
    [-0.13, 0.15],
    [0.13, 0.15],
  ] as [number, number][]) {
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.065, 0.075, 24), materialCache.ledWarm);
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(baseCenterX - 0.02 + dx, base + 0.991, -2.46 + dz);
    ctx.root.add(ring);
  }
  // pot filler and a hanging rail with pans on the splash
  for (const s of [-1, 1]) {
    const rail = mesh(ctx.root, new THREE.TorusGeometry(0.16, 0.012, 8, 22, Math.PI), M.brass, baseCenterX - 0.19, base + 1.85, -2.46 + s * 0.22, {
      ry: Math.PI / 2,
      rz: Math.PI,
      cast: false,
    });
    rail.rotation.z = Math.PI;
  }
  cyl(ctx.root, 0.018, 0.018, 0.5, M.brass, baseCenterX - 0.3, base + 1.9, -2.46, { rz: Math.PI / 2, seg: 10 });
  // sink under the east window
  const sinkZ = Z(34);
  rbox(ctx.root, 0.48, 0.035, 0.78, M.steel, baseCenterX - 0.02, base + 0.965, sinkZ, 0.02, { cast: false });
  box(ctx.root, 0.4, 0.02, 0.7, M.charcoal, baseCenterX - 0.02, base + 0.976, sinkZ, { cast: false });
  // brass gooseneck tap
  cyl(ctx.root, 0.02, 0.022, 0.3, M.brass, baseCenterX + 0.15, base + 1.13, sinkZ, { seg: 12 });
  const neck = mesh(ctx.root, new THREE.TorusGeometry(0.1, 0.019, 10, 24, Math.PI), M.brass, baseCenterX + 0.06, base + 1.28, sinkZ, {
    rz: 0,
    ry: 0,
  });
  neck.rotation.z = 0;
  // under-sink cabinet drawers
  box(ctx.root, 0.022, 0.66, 0.72, M.fluted, baseCenterX - 0.315, base + 0.49, sinkZ, { cast: false });
  // washing machine bay at the south end
  const wmZ = 0.88;
  rbox(ctx.root, 0.6, 0.85, 0.6, M.whitePlastic, baseCenterX, base + 0.44, wmZ, 0.025);
  const wmDoor = cyl(ctx.root, 0.21, 0.21, 0.035, M.charcoal, baseCenterX - 0.315, base + 0.46, wmZ, { rz: Math.PI / 2, seg: 30 });
  wmDoor.castShadow = false;
  const wmGlass = cyl(ctx.root, 0.15, 0.15, 0.04, M.glassDark, baseCenterX - 0.335, base + 0.46, wmZ, { rz: Math.PI / 2, seg: 30 });
  wmGlass.castShadow = false;
  box(ctx.root, 0.035, 0.02, 0.4, M.whitePlastic, baseCenterX - 0.31, base + 0.8, wmZ, { cast: false });
  box(ctx.root, 0.025, 0.05, 0.12, materialCache.ledCool, baseCenterX - 0.325, base + 0.8, wmZ - 0.24, { cast: false, receive: false });
  // wall cabinets, south of the window
  const upZ0 = Z(36.9);
  const upZ1 = zS - 0.02;
  box(ctx.root, 0.37, 0.8, upZ1 - upZ0, M.walnutDark, xE - 0.195, base + 2.17, (upZ0 + upZ1) / 2, { cast: false });
  for (let i = 0; i < 2; i++) {
    box(ctx.root, 0.022, 0.72, (upZ1 - upZ0) / 2 - 0.025, M.fluted, xE - 0.39, base + 2.17, upZ0 + ((upZ1 - upZ0) * (i + 0.5)) / 2, { cast: false });
    box(ctx.root, 0.018, 0.2, 0.018, M.brass, xE - 0.41, base + 2.01, upZ0 + ((upZ1 - upZ0) * (i + 0.5)) / 2, { cast: false });
  }
  // under-cabinet warm strip
  box(ctx.root, 0.03, 0.015, upZ1 - upZ0 - 0.1, materialCache.ledWarm, xE - 0.4, base + 1.755, (upZ0 + upZ1) / 2, { cast: false, receive: false });
  // south return: base cabinets + stone top under the window
  const sX0 = xW + 0.74;
  const sX1 = xE - 0.62;
  box(ctx.root, sX1 - sX0, 0.86, 0.56, M.walnut, (sX0 + sX1) / 2, base + 0.43, zS - 0.29, { cast: true });
  box(ctx.root, sX1 - sX0 + 0.02, 0.055, 0.6, M.stone, (sX0 + sX1) / 2, base + 0.955, zS - 0.3, { cast: true });
  box(ctx.root, sX1 - sX0, 0.16, 0.02, M.charcoal, (sX0 + sX1) / 2, base + 0.14, zS - 0.575, { cast: false });
  for (let i = 0; i < 3; i++) {
    const cw = (sX1 - sX0) / 3;
    box(ctx.root, cw - 0.025, 0.68, 0.022, i === 1 ? M.fluted : M.walnutDark, sX0 + cw * (i + 0.5), base + 0.49, zS - 0.585, { cast: false });
    box(ctx.root, 0.18, 0.018, 0.018, M.brass, sX0 + cw * (i + 0.5), base + 0.78, zS - 0.605, { cast: false });
  }
  // south window gets a stone sill/ledge
  const wS0 = X(30);
  const wS1 = X(36);
  box(ctx.root, wS1 - wS0, 0.055, 0.34, M.stone, (wS0 + wS1) / 2, base + 1.36, zS - 0.12, { cast: false });
  // open walnut shelf on the south wall, with jars and a trailing plant
  box(ctx.root, wS1 - wS0 + 0.3, 0.045, 0.24, M.teak, (wS0 + wS1) / 2, base + 2.03, zS - 0.14, { cast: true });
  box(ctx.root, wS1 - wS0 + 0.3, 0.045, 0.24, M.teak, (wS0 + wS1) / 2, base + 2.34, zS - 0.14, { cast: true });
  for (let i = 0; i < 4; i++) {
    const bx = wS0 + 0.22 + i * 0.56;
    if (i === 1) {
      pottedPlant(ctx, ctx.root, bx, base + 2.06, zS - 0.14, 0.42, M.stone, 0);
    } else {
      cyl(ctx.root, 0.075, 0.07, 0.22 + (i % 2) * 0.05, M.glassDark, bx, base + 2.18 + (i % 2) * 0.025, zS - 0.14, { seg: 18, cast: false });
      cyl(ctx.root, 0.075, 0.075, 0.03, M.teak, bx, base + 2.295 + (i % 2) * 0.05, zS - 0.14, { seg: 18, cast: false });
    }
    if (i < 3) cyl(ctx.root, 0.085, 0.06, 0.16, M.stone, wS0 + 0.5 + i * 0.56, base + 2.115, zS - 0.14, { seg: 20, cast: false });
  }
  // island with waterfall quartz top
  const islX0 = 3.16;
  const islX1 = 4.78;
  const islZ0 = -2.84;
  const islZ1 = -1.98;
  const icx = (islX0 + islX1) / 2;
  const icz = (islZ0 + islZ1) / 2;
  box(ctx.root, islX1 - islX0, 0.84, islZ1 - islZ0, M.walnutDark, icx, base + 0.43, icz, { cast: true });
  box(ctx.root, islX1 - islX0 + 0.07, 0.075, islZ1 - islZ0 + 0.09, M.granite, icx, base + 0.985, icz, { cast: true });
  for (const s of [-1, 1]) box(ctx.root, 0.075, 0.98, islZ1 - islZ0 + 0.09, M.granite, s < 0 ? islX0 - 0.035 : islX1 + 0.035, base + 0.49, icz, { cast: true });
  for (let i = 0; i < 3; i++) {
    box(ctx.root, (islX1 - islX0) / 3 - 0.025, 0.72, 0.022, i === 1 ? M.fluted : M.walnutDark, islX0 + ((islX1 - islX0) * (i + 0.5)) / 3, base + 0.49, islZ0 - 0.015, { cast: false });
    box(ctx.root, 0.18, 0.018, 0.018, M.brass, islX0 + ((islX1 - islX0) * (i + 0.5)) / 3, base + 0.77, islZ0 - 0.04, { cast: false });
  }
  ctx.world.box(islX0 - 0.07, islX1 + 0.07, islZ0 - 0.05, islZ1 + 0.05, base, base + 1.02, "island");
  // island styling: a bowl of lemons, a chopping board, a carafe
  const bowlGeo = new THREE.SphereGeometry(0.19, 24, 14, 0, TAU, Math.PI / 2, Math.PI / 2);
  mesh(ctx.root, bowlGeo, M.stoneDark, icx - 0.35, base + 1.14, icz, { cast: false, rz: 0 });
  for (let i = 0; i < 6; i++) {
    ball(ctx.root, 0.045, new THREE.MeshStandardMaterial({ color: 0xd9ac36, roughness: 0.6 }), icx - 0.35 + Math.cos(i * 2.1) * 0.08, base + 1.1 + (i % 3) * 0.035, icz + Math.sin(i * 2.1) * 0.07, {
      cast: false,
      seg: 12,
      sx: 1,
      sy: 0.9,
      sz: 1.15,
    });
  }
  box(ctx.root, 0.5, 0.025, 0.3, M.teak, icx + 0.35, base + 1.05, icz + 0.1, { ry: 0.25, cast: false });
  cyl(ctx.root, 0.055, 0.075, 0.24, M.glassDark, icx + 0.05, base + 1.15, icz - 0.22, { seg: 20, cast: false });
  vase(ctx, ctx.root, icx + 0.48, base + 1.13, icz - 0.2, 0.2, M.stone);
  // pendant lights over the island
  for (let i = 0; i < 3; i++) {
    const px = icx + (i - 1) * 0.55;
    cyl(ctx.root, 0.01, 0.01, 0.8, M.brassDark, px, ceilY - 0.4, icz, { seg: 8, cast: false });
    const shade = mesh(ctx.root, new THREE.SphereGeometry(0.095, 20, 14, 0, TAU, 0, Math.PI * 0.62), M.brassDark, px, ceilY - 0.82, icz, {
      rx: Math.PI,
      cast: false,
    });
    shade.receiveShadow = false;
    ball(ctx.root, 0.038, M.bulb, px, ceilY - 0.83, icz, { cast: false });
  }
  // dining table and six chairs
  const dx = 3.86;
  const dz = -0.62;
  const tw = 1.56;
  const td = 0.9;
  const tableTopMat = M.stone;
  rbox(ctx.root, tw, 0.07, td, tableTopMat, dx, base + 0.75, dz, 0.035);
  rbox(ctx.root, tw - 0.25, 0.08, td - 0.25, M.walnutDark, dx, base + 0.68, dz, 0.02);
  for (const s of [-1, 1]) {
    rbox(ctx.root, 0.12, 0.66, td - 0.16, M.walnutDark, dx + s * (tw / 2 - 0.22), base + 0.33, dz, 0.025);
  }
  // The table collider (inset so chairs still feel roomy)
  ctx.world.box(dx - tw / 2, dx + tw / 2, dz - td / 2, dz + td / 2, base + 0.65, base + 0.8, "dining top");
  for (const s of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      const cx = dx + (i - 1) * 0.5;
      const cz = dz + s * (td / 2 + 0.2);
      diningChair(ctx, ctx.root, cx, base, cz, s > 0 ? 0 : Math.PI, i === 1 ? M.leatherCognac : M.sofaGrey, M.walnutDark);
    }
  }
  // table styling: a long linen runner, low bowl, candlesticks
  box(ctx.root, tw - 0.14, 0.012, 0.34, M.linen, dx, base + 0.795, dz, { cast: false });
  const fruitBowl = mesh(ctx.root, new THREE.CylinderGeometry(0.17, 0.11, 0.09, 26, 1, true), M.stone, dx, base + 0.84, dz, { cast: false });
  fruitBowl.material = M.stone;
  for (let i = 0; i < 5; i++) ball(ctx.root, 0.04, new THREE.MeshStandardMaterial({ color: i % 2 ? 0xb48b3f : 0x83944f, roughness: 0.7 }), dx + Math.cos(i * 1.9) * 0.075, base + 0.855 + (i % 2) * 0.025, dz + Math.sin(i * 1.9) * 0.065, { seg: 12, cast: false });
  for (const s of [-1, 1]) {
    cyl(ctx.root, 0.02, 0.03, 0.2, M.brass, dx + s * 0.5, base + 0.885, dz + s * 0.12, { seg: 14, cast: false });
    box(ctx.root, 0.012, 0.16, 0.012, M.ceiling, dx + s * 0.5, base + 1.04, dz + s * 0.12, { cast: false });
  }
  // dining pendant (three low globes over the table)
  for (let i = 0; i < 3; i++) {
    const glx = dx + (i - 1) * 0.48;
    cyl(ctx.root, 0.008, 0.008, 0.84, M.brassDark, glx, ceilY - 0.42, dz - 0.06, { seg: 8, cast: false });
    const globe = ball(ctx.root, 0.09, M.linenWhite, glx, ceilY - 0.88, dz - 0.06, { cast: false, sy: 1.05, seg: 22 });
    globe.receiveShadow = false;
    ball(ctx.root, 0.032, M.bulb, glx, ceilY - 0.9, dz - 0.06, { cast: false });
  }
  // ceiling: cove, spots and a warm point light
  coveRing(ctx, ctx.root, xW + 0.15, xE - 0.15, zN + 0.15, zS - 0.15, ceilY, materialCache.ledWarm);
  for (const [px, pz] of [
    [3.3, -3.7],
    [5.3, -3.9],
    [2.5, 0.7],
    [5.55, 0.3],
    [5.5, -3.3],
  ] as [number, number][]) {
    downlight(ctx, ctx.root, px, ceilY, pz, 0.06);
  }
  pointLight(ctx.root, 0xffd7b0, 13, 7.5, 4.6, ceilY - 0.45, -0.5);
  // tall window sill for the south kitchen window (the frame sits in the wall opening)
  // herbs on the sill
  pottedPlant(ctx, ctx.root, X(31.1), base + 1.39, zS - 0.12, 0.34, M.terracotta, 1);
  pottedPlant(ctx, ctx.root, X(35.2), base + 1.39, zS - 0.12, 0.38, M.terracotta, 0);
}

/* ================================================================== */
/*  Public entry point for the ground floor                            */
/* ================================================================== */

export function buildGroundFloor(ctx: Ctx) {
  const M = ctx.mats;
  const B = GY;

  /* floors */
  finishFloor(ctx, -5.946, -1.614, -11.737, -7.1004, B, "oakWarm"); // Bed 1
  finishFloor(ctx, 1.614, 5.946, -11.737, -7.1004, B, "oakWarm"); // Bed 2
  finishFloor(ctx, X(15) + 0.11, X(25) - 0.11, -9.3588, -7.1004, B, "marbleCream"); // prayer
  finishFloor(ctx, -5.946, X(34) - 0.11, -6.9204, -4.662, B, "marbleCream"); // passage
  finishFloor(ctx, -5.946, -0.6996, -4.482, 1.374, B, "oakWarm"); // living
  finishFloor(ctx, -0.5196, 1.7388, -4.662, 1.374, B, "marbleCream"); // foyer & stair hall
  finishFloor(ctx, 1.9188, 5.946, -4.482, 1.374, B, "stoneKota"); // kitchen
  finishFloor(ctx, 4.3672, 5.946, -6.9204, -4.662, B, "bathTile"); // guest WC

  /* outer band under the perimeter walls (stone threshold strips) */
  // entrance threshold in brass
  box(ctx.root, X(23) - X(19) + 0.06, 0.035, 0.16, M.brass, (X(19) + X(23)) / 2, B + 0.03, hz(44) - 0.17 - 0.06, { cast: false });

  buildBedroom(ctx, B, "west", "ground", "sage");
  buildBedroom(ctx, B, "east", "ground", "camel");
  buildBath(ctx, B, "west", 0);
  buildBath(ctx, B, "east", 1);
  buildPrayerRoom(ctx, B);
  buildGuestWC(ctx, B);
  buildGroundFoyerAndHall(ctx, B);
  buildLiving(ctx, B);
  buildKitchen(ctx, B);

  void F1;
  void Z(44);
  void M;
  void R;
}
