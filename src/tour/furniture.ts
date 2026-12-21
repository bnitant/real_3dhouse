import * as THREE from "three";
import type { Ctx } from "./context";
import {
  ball,
  box,
  clamp,
  cyl,
  group,
  mesh,
  planeMesh,
  rbox,
  textures,
} from "./lib";
import { buildPottedBotanical } from "./botany";
import { applySubsurface, applyTextureSplatting } from "./realism";
import { realTex } from "./realtex";

type M = THREE.Material;

/** Register all opaque parts of a furniture group as a walkable collider. */
export function collide(ctx: Ctx, g: THREE.Object3D, pad = 0, tag = "furniture") {
  ctx.world.boxFromObject(g, pad, tag);
}

export function rug(
  ctx: Ctx,
  x: number,
  y: number,
  z: number,
  w: number,
  d: number,
  style: 0 | 1 | 2 = 0,
  colors: [string, string, string] = ["#5f6a55", "#c8b79b", "#3c3c36"],
  ry = 0,
) {
  const m = new THREE.MeshStandardMaterial({
    map: textures.rug(colors[0], colors[1], colors[2], style),
    roughness: 0.98,
    envMapIntensity: 0.22,
  });
  applyTextureSplatting(m, realTex.fabric([4, 4]), { tintB: 0xdfd3be, scaleB: [1.2, 1.2], maskScale: 0.7, strength: 0.28, tag: "rug" });
  const mesh = planeMesh(ctx.root, w, d, m, x, y + 0.012, z, -Math.PI / 2, 0, ry);
  mesh.receiveShadow = true;
  mesh.castShadow = false;
  return mesh;
}

/* ------------------------------------------------------------------ */
/*  Seating                                                            */
/* ------------------------------------------------------------------ */

export function sofa(
  ctx: Ctx,
  parent: THREE.Object3D,
  x: number,
  y: number,
  z: number,
  ry: number,
  len = 2.7,
  depth = 0.95,
  upholstery: M = ctx.mats.sofaGrey,
  accent: M = ctx.mats.olive,
  seats = 3,
) {
  const g = group(parent, x, y, z, ry);
  const solid = group(g);
  // face = -Z; backrest at +Z
  rbox(solid, len, 0.2, depth, ctx.mats.walnut, 0, 0.18, 0, 0.05);
  rbox(solid, len, 0.26, depth - 0.08, upholstery, 0, 0.38, -0.02, 0.07);
  const cw = (len - 0.36) / seats;
  for (let i = 0; i < seats; i++) {
    const cx = -len / 2 + 0.18 + cw * (i + 0.5);
    rbox(solid, cw - 0.035, 0.15, depth - 0.3, upholstery, cx, 0.555, -0.12, 0.07);
    rbox(g, cw - 0.045, 0.46, 0.16, upholstery, cx, 0.78, depth / 2 - 0.24, 0.07, { rx: -0.12 });
    // back cushions lean against the back
    rbox(g, cw - 0.07, 0.44, 0.2, upholstery, cx, 0.9, depth / 2 - 0.08, 0.07, { rx: -0.06 });
  }
  rbox(solid, len, 0.66, 0.18, upholstery, 0, 0.72, depth / 2 - 0.02, 0.06);
  for (const s of [-1, 1]) {
    rbox(solid, 0.18, 0.52, depth, upholstery, s * (len / 2 - 0.09), 0.6, 0, 0.06);
    for (const l of [-1, 1]) {
      cyl(g, 0.025, 0.022, 0.12, ctx.mats.brassDark, s * (len / 2 - 0.18), 0.06, l * (depth / 2 - 0.14), { seg: 10 });
    }
  }
  // throw pillows
  for (let i = 0; i < seats; i++) {
    if (i === Math.floor(seats / 2)) continue;
    const px = -len / 2 + 0.42 + ((len - 0.84) * i) / Math.max(1, seats - 1);
    const p = rbox(g, 0.42, 0.4, 0.14, i % 2 === 0 ? accent : ctx.mats.linenLight, px, 0.82, depth / 2 - 0.34, 0.08, {
      rx: -0.22,
      ry: i % 2 === 0 ? 0.18 : -0.15,
    });
    p.castShadow = false;
  }
  // folded throw on the end cushion
  box(g, 0.46, 0.03, depth - 0.35, ctx.mats.linenLight, seats % 2 ? -len / 2 + 0.46 : len / 2 - 0.46, 0.645, -0.12, {
    ry: 0.05,
    cast: false,
  });
  collide(ctx, solid, 0, "sofa");
  return g;
}

export function loungeChair(
  ctx: Ctx,
  parent: THREE.Object3D,
  x: number,
  y: number,
  z: number,
  ry: number,
  upholstery: M = ctx.mats.leatherCognac,
  frameMat: M = ctx.mats.walnut,
) {
  const g = group(parent, x, y, z, ry);
  const solid = group(g);
  rbox(solid, 0.82, 0.2, 0.8, frameMat, 0, 0.3, 0, 0.05);
  rbox(solid, 0.72, 0.16, 0.68, upholstery, 0, 0.48, -0.02, 0.07);
  rbox(solid, 0.72, 0.68, 0.16, upholstery, 0, 0.8, 0.34, 0.07, { rx: -0.18 });
  for (const s of [-1, 1]) {
    rbox(solid, 0.1, 0.3, 0.76, frameMat, s * 0.4, 0.56, 0, 0.04);
    box(g, 0.075, 0.075, 0.8, frameMat, s * 0.45, 0.7, 0, {});
  }
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    box(g, 0.045, 0.24, 0.045, ctx.mats.walnut, sx * 0.34, 0.12, sz * 0.3, { rx: sz * 0.08, rz: -sx * 0.06 });
  }
  collide(ctx, solid, 0, "chair");
  return g;
}

export function diningChair(
  ctx: Ctx,
  parent: THREE.Object3D,
  x: number,
  y: number,
  z: number,
  ry: number,
  seatMat: M = ctx.mats.leatherCognac,
  frameMat: M = ctx.mats.walnutDark,
) {
  const g = group(parent, x, y, z, ry);
  rbox(g, 0.45, 0.06, 0.44, seatMat, 0, 0.47, 0, 0.05);
  rbox(g, 0.44, 0.42, 0.06, seatMat, 0, 0.74, 0.2, 0.05, { rx: -0.1 });
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const leg = box(g, 0.035, 0.47, 0.035, frameMat, sx * 0.19, 0.235, sz * 0.18, {});
      leg.castShadow = true;
      if (sz > 0) leg.scale.y = 1.35;
    }
  }
  box(g, 0.4, 0.025, 0.025, frameMat, 0, 0.16, -0.18, { cast: false });
  return g;
}

/* ------------------------------------------------------------------ */
/*  Tables, storage, rugs                                              */
/* ------------------------------------------------------------------ */

export function coffeeTable(
  ctx: Ctx,
  parent: THREE.Object3D,
  x: number,
  y: number,
  z: number,
  w: number,
  d: number,
  h: number,
  topMat: M = ctx.mats.stone,
  baseMat: M = ctx.mats.brassDark,
) {
  const g = group(parent, x, y, z);
  rbox(g, w, 0.075, d, topMat, 0, h, 0, 0.035);
  const legX = w / 2 - 0.12;
  const legZ = d / 2 - 0.12;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    cyl(g, 0.026, 0.026, h - 0.02, baseMat, sx * legX, (h - 0.02) / 2, sz * legZ, { seg: 10 });
  }
  rbox(g, w - 0.25, 0.025, d - 0.25, topMat, 0, 0.19, 0, 0.01);
  // decor: two books + a small bowl
  rbox(g, 0.32, 0.035, 0.24, ctx.mats.linen, -w / 2 + 0.34, h + 0.07, 0.02, 0.012, { ry: 0.18 });
  rbox(g, 0.28, 0.03, 0.2, ctx.mats.olive, -w / 2 + 0.35, h + 0.105, 0.03, 0.012, { ry: -0.06 });
  cyl(g, 0.14, 0.1, 0.07, ctx.mats.stoneDark, w / 2 - 0.3, h + 0.075, -d / 2 + 0.26, { seg: 20 });
  collide(ctx, g, 0.02, "coffee table");
  return g;
}

export function sideboard(
  ctx: Ctx,
  parent: THREE.Object3D,
  x: number,
  y: number,
  z: number,
  w: number,
  d: number,
  h: number,
  bodyMat: M = ctx.mats.walnut,
  faceMat: M = ctx.mats.fluted,
  ry = 0,
) {
  const g = group(parent, x, y, z, ry);
  const solid = group(g);
  box(solid, w, h, d, bodyMat, 0, h / 2 + 0.1, 0, {});
  box(solid, w - 0.08, 0.035, d - 0.04, ctx.mats.stone, 0, h + 0.125, 0, {});
  const doors = Math.max(2, Math.round(w / 0.7));
  for (let i = 0; i < doors; i++) {
    const dx = -w / 2 + (w * (i + 0.5)) / doors;
    box(g, w / doors - 0.04, h - 0.12, 0.028, faceMat, dx, h / 2 + 0.1, -d / 2 - 0.017, { cast: false });
    box(g, 0.022, 0.16, 0.03, ctx.mats.brass, dx + w / doors / 2 - 0.08, h / 2 + 0.1, -d / 2 - 0.045, { cast: false });
  }
  for (const s of [-1, 1]) {
    cyl(g, 0.02, 0.016, 0.1, ctx.mats.brassDark, s * (w / 2 - 0.14), 0.05 + 0.0, -d / 2 + 0.12, { seg: 10 });
    cyl(g, 0.02, 0.016, 0.1, ctx.mats.brassDark, s * (w / 2 - 0.14), 0.05 + 0.0, d / 2 - 0.12, { seg: 10 });
  }
  collide(ctx, solid, 0, "sideboard");
  return g;
}

export function wardrobe(
  ctx: Ctx,
  parent: THREE.Object3D,
  x: number,
  y: number,
  z: number,
  ry: number,
  width: number,
  depth: number,
  height: number,
  bodyMat: M = ctx.mats.walnut,
) {
  const g = group(parent, x, y, z, ry);
  box(g, width, height, depth, bodyMat, 0, height / 2, 0, {});
  // fluted / tall doors on the face nearest the room (-Z by default)
  const n = Math.max(2, Math.round(width / 0.55));
  for (let i = 0; i < n; i++) {
    const dx = -width / 2 + (width * (i + 0.5)) / n;
    box(g, width / n - 0.035, height - 0.12, 0.025, ctx.mats.fluted, dx, height / 2, -depth / 2 - 0.015, { cast: false });
    box(g, 0.018, 0.38, 0.03, ctx.mats.brass, dx + width / n / 2 - 0.07, height * 0.55, -depth / 2 - 0.04, { cast: false });
  }
  box(g, width + 0.04, 0.05, depth + 0.05, ctx.mats.trim, 0, height + 0.01, 0, { cast: false });
  collide(ctx, g, 0, "wardrobe");
  return g;
}

export function floorLamp(ctx: Ctx, parent: THREE.Object3D, x: number, y: number, z: number, shade: M = ctx.mats.linenLight) {
  const g = group(parent, x, y, z);
  cyl(g, 0.16, 0.18, 0.03, ctx.mats.brassDark, 0, 0.015, 0, { seg: 24 });
  cyl(g, 0.015, 0.015, 1.62, ctx.mats.brass, 0, 0.82, 0, { seg: 10 });
  const sh = cyl(g, 0.25, 0.17, 0.3, shade, 0, 1.7, 0, { seg: 24, cast: false });
  sh.material = shade;
  ball(g, 0.055, ctx.mats.bulb, 0, 1.6, 0, { cast: false });
  return g;
}

/* ------------------------------------------------------------------ */
/*  Bed, nightstand and headboard                                      */
/* ------------------------------------------------------------------ */

export function bed(
  ctx: Ctx,
  parent: THREE.Object3D,
  x: number,
  y: number,
  z: number,
  ry: number,
  width: number,
  length: number,
  opt: {
    upholstery?: M;
    cover?: M;
    throwMat?: M;
    accent?: M;
    headboardMat?: M;
    frameMat?: M;
    headboardHeight?: number;
  } = {},
) {
  const M = ctx.mats;
  const upholstery = opt.upholstery ?? M.linen;
  const cover = opt.cover ?? M.linenLight;
  const throwMat = opt.throwMat ?? M.velvetOlive;
  const accent = opt.accent ?? M.velvetCamel;
  const hbMat = opt.headboardMat ?? M.fluted;
  const hbH = opt.headboardHeight ?? 1.28;
  const g = group(parent, x, y, z, ry);
  const solid = group(g);
  // recessed plinth + upholstered base
  rbox(solid, width - 0.12, 0.14, length - 0.16, M.walnutDark, 0, 0.07, 0, 0.03);
  rbox(solid, width, 0.25, length, upholstery, 0, 0.27, 0, 0.07);
  // mattress and topper
  rbox(solid, width - 0.06, 0.24, length - 0.08, M.linenWhite, 0, 0.5, -0.01, 0.08);
  // fitted cover with soft folded edge
  rbox(g, width + 0.035, 0.09, length - 0.5, cover, 0, 0.655, 0.22, 0.07);
  rbox(g, width + 0.055, 0.035, 0.34, cover, 0, 0.69, length / 2 - 0.36, 0.03);
  // runner and throw
  rbox(g, width + 0.085, 0.045, 0.48, throwMat, 0, 0.7, length / 2 - 0.62, 0.035);
  rbox(g, 0.5, 0.05, length * 0.52, accent, width / 2 - 0.44, 0.705, 0.36, 0.035);
  box(g, 0.58, 0.022, 0.38, accent, width / 2 - 0.42, 0.6, length / 2 - 0.2, { cast: false });

  // pillows (two sleeping + two Euro shams)
  for (const s of [-1, 1]) {
    const p = rbox(g, width / 2 - 0.18, 0.16, 0.56, M.linenWhite, s * (width / 4 - 0.03), 0.76, -length / 2 + 0.42, 0.095, { rx: -0.1 });
    p.castShadow = true;
    rbox(g, width / 2 - 0.26, 0.36, 0.13, s < 0 ? M.linenLight : M.linen, s * (width / 4 - 0.03), 0.84, -length / 2 + 0.19, 0.055, { rx: 0.17 });
  }
  // channel-tufted headboard
  const hbHt = hbH;
  rbox(solid, width + 0.26, hbHt, 0.16, opt.frameMat ?? M.walnutDark, 0, hbHt / 2, -length / 2 - 0.07, 0.04);
  const channels = 5;
  for (let i = 0; i < channels; i++) {
    const cw = (width + 0.02) / channels;
    rbox(g, cw - 0.02, hbHt - 0.06, 0.09, hbMat, -width / 2 - 0.08 + cw * (i + 0.5), hbHt / 2 + 0.02, -length / 2 + 0.06, 0.045);
  }
  // brass inlay line across the headboard
  box(g, width + 0.06, 0.018, 0.012, M.brass, 0, hbHt - 0.11, -length / 2 + 0.112, { cast: false });
  void solid;
  collide(ctx, solid, 0.03, "bed");
  return g;
}

export function nightstand(ctx: Ctx, parent: THREE.Object3D, x: number, y: number, z: number, mat: M = ctx.mats.walnut, ry = 0) {
  const g = group(parent, x, y, z, ry);
  box(g, 0.48, 0.42, 0.42, mat, 0, 0.42, 0, {});
  box(g, 0.5, 0.035, 0.45, ctx.mats.stone, 0, 0.652, 0, {});
  for (const sy of [0.29, 0.52]) box(g, 0.4, 0.012, 0.012, ctx.mats.brass, 0, sy, -0.212, { cast: false });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    box(g, 0.035, 0.21, 0.035, ctx.mats.walnutDark, sx * 0.2, 0.105, sz * 0.17, {});
  }
  // lamp: turned brass stem with linen drum
  const lamp = group(g, 0, 0.67, -0.02);
  cyl(lamp, 0.055, 0.075, 0.035, ctx.mats.brass, 0, 0.0, 0, { seg: 18 });
  cyl(lamp, 0.018, 0.022, 0.3, ctx.mats.brass, 0, 0.18, 0, { seg: 12 });
  const shade = cyl(lamp, 0.145, 0.19, 0.24, ctx.mats.linenWhite, 0, 0.39, 0, { seg: 24, cast: false });
  shade.receiveShadow = false;
  ball(lamp, 0.035, ctx.mats.bulb, 0, 0.35, 0, { cast: false });
  collide(ctx, g, 0, "nightstand");
  return g;
}

/* ------------------------------------------------------------------ */
/*  Plants and small styling                                           */
/* ------------------------------------------------------------------ */

export function pottedPlant(
  ctx: Ctx,
  parent: THREE.Object3D,
  x: number,
  y: number,
  z: number,
  scale = 1,
  potMat: M = ctx.mats.stone,
  style = 0,
) {
  return buildPottedBotanical(ctx, parent, x, y, z, scale, potMat, style);
}

export function vase(ctx: Ctx, parent: THREE.Object3D, x: number, y: number, z: number, h = 0.36, mat: M = ctx.mats.stone) {
  const g = group(parent, x, y, z);
  cyl(g, 0.06, 0.1, h, mat, 0, h / 2, 0, { seg: 20 });
  ball(g, 0.075, mat, 0, h * 0.55, 0, { sy: 0.7, seg: 16 });
  for (let i = 0; i < 5; i++) {
    const a = i * 1.3;
    cyl(g, 0.008, 0.008, (0.55 + (i % 2) * 0.2) * (h / 0.36), ctx.mats.bark, Math.cos(a) * 0.03, h + 0.24 * (h / 0.36), Math.sin(a) * 0.03, { rz: Math.cos(a) * 0.32, rx: Math.sin(a) * 0.32, seg: 6 });
    ball(g, 0.07 * (h / 0.36), i % 2 ? ctx.mats.leaf : ctx.mats.leafLight, Math.cos(a) * 0.18 * (h / 0.36), h + (0.42 + (i % 2) * 0.13) * (h / 0.36), Math.sin(a) * 0.18 * (h / 0.36), { sx: 1.2, sy: 0.7, sz: 0.6, seg: 8 });
  }
  return g;
}

/** Wall-mounted split AC with a tiny lit display. */
export function splitAC(ctx: Ctx, parent: THREE.Object3D, x: number, y: number, z: number, ry = 0, width = 0.98) {
  const g = group(parent, x, y, z, ry);
  rbox(g, width, 0.3, 0.22, ctx.mats.whitePlastic, 0, 0, 0, 0.07, { cast: false });
  box(g, width - 0.12, 0.018, 0.2, ctx.mats.steel, 0, -0.1, -0.015, { rx: 0.24, cast: false });
  box(g, width - 0.22, 0.035, 0.014, ctx.mats.ceiling, 0, -0.045, 0.115, { cast: false });
  box(g, 0.055, 0.022, 0.008, ctx.mats.ledCool, width / 2 - 0.14, 0.07, 0.113, { cast: false, receive: false });
  return g;
}

/* ------------------------------------------------------------------ */
/*  Luxurious pleated window drapery (sheer voile + heavy drape)       */
/* ------------------------------------------------------------------ */

const drapeSheerCache = new Map<string, THREE.MeshPhysicalMaterial>();
const drapeFabricCache = new Map<number, THREE.MeshStandardMaterial>();

function getSheerMat() {
  const k = "ivory";
  if (!drapeSheerCache.has(k)) {
    drapeSheerCache.set(
      k,
      new THREE.MeshPhysicalMaterial({
        color: 0xf7f2e8,
        roughness: 0.92,
        metalness: 0,
        transparent: true,
        opacity: 0.42,
        side: THREE.DoubleSide,
        depthWrite: false,
        sheen: 0.35,
        sheenRoughness: 0.85,
        sheenColor: new THREE.Color(0xfffaf0),
      }),
    );
  }
  return drapeSheerCache.get(k)!;
}

function getDrapeMat(colorHex: number) {
  if (!drapeFabricCache.has(colorHex)) {
    const m = new THREE.MeshStandardMaterial({
      color: colorHex,
      map: realTex.fabric([2, 3]),
      roughness: 0.92,
      metalness: 0.0,
      side: THREE.DoubleSide,
      envMapIntensity: 0.35,
    });
    const warmTint = new THREE.Color(colorHex).lerp(new THREE.Color(0xffe1b5), 0.55).getHex();
    applySubsurface(m, warmTint, 0.38, `drape-${colorHex}`);
    drapeFabricCache.set(colorHex, m);
  }
  return drapeFabricCache.get(colorHex)!;
}

/**
 * Generates a realistic 3D pleated drapery panel with sinusoidal folds,
 * optional waist cinch for tied-back side drapes, and gentle bottom flare.
 */
function buildPleatGeo(
  width: number,
  height: number,
  folds = 6,
  amp = 0.048,
  pinch = 0.18,
  pinchToward: -1 | 0 | 1 = 0,
) {
  const segX = Math.max(24, folds * 8);
  const segY = 14;
  const geo = new THREE.PlaneGeometry(width, height, segX, segY);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const u = (pos.getX(i) + width / 2) / width; // 0..1 across panel
    const v = 1 - (pos.getY(i) + height / 2) / height; // 0 top .. 1 bottom
    const wave = Math.sin(u * folds * Math.PI * 2);
    const wave2 = Math.cos(u * folds * Math.PI * 4) * 0.16;
    // gentle drape fullness & cinch at ~62% down the height
    const cinchEnv = pinch > 0 ? Math.exp(-Math.pow((v - 0.62) / 0.19, 2)) : 0;
    const widthScale = 1 - cinchEnv * pinch;
    const anchorX = pinchToward === -1 ? -width / 2 : pinchToward === 1 ? width / 2 : 0;
    const baseX = pos.getX(i);
    const cinchedX = anchorX + (baseX - anchorX) * widthScale;
    // softly flare folds wider toward the floor and compress slightly at the tieback
    const depth = (0.82 + v * 0.42 - cinchEnv * 0.32) * (wave * amp + wave2 * amp);
    // subtle graceful vertical billow
    const billow = Math.sin(v * Math.PI) * 0.015;
    pos.setXYZ(i, cinchedX, pos.getY(i), depth + billow);
  }
  geo.computeVertexNormals();
  return geo;
}

export interface CurtainOptions {
  /** Hex colour of the heavy outer velvet/linen panels. */
  color?: number;
  /** Whether to draw the translucent inner sheer voile curtains. */
  sheer?: boolean;
  /** Width of each outer heavy drape panel (metres). */
  panelWidth?: number;
  /** Whether to include subtle brushed-brass tiebacks. */
  tieback?: boolean;
  /** Normal direction facing into the room: +1 or -1 on local Z before yaw. */
  inwardSign?: 1 | -1;
}

/**
 * Architectural double-rod curtain assembly with brushed-brass rod, turned
 * finials, wall brackets, translucent pleated sheer voiles, heavy pleated
 * outer drapes, and subtle brass tiebacks.
 *
 * `ry = 0` runs along the X axis (north/south walls).
 * `ry = Math.PI / 2` runs along the Z axis (east/west walls).
 */
export function curtains(
  ctx: Ctx,
  parent: THREE.Object3D,
  x: number,
  yTop: number,
  z: number,
  length: number,
  ry: number = 0,
  drop = 2.55,
  inset = 0.12,
  _mat?: M,
  opts: CurtainOptions = {},
) {
  const M = ctx.mats;
  const g = group(parent, x, 0, z, ry);
  const inward = opts.inwardSign ?? 1;
  const overhang = Math.min(0.32, Math.max(0.18, length * 0.12));
  const rodLen = length + overhang * 2;
  const panelW = opts.panelWidth ?? Math.min(0.72, Math.max(0.38, length * 0.25));
  const fabricMat = getDrapeMat(opts.color ?? 0xd7cbb7);
  const sheerMat = getSheerMat();
  const useSheer = opts.sheer !== false;
  const useTieback = opts.tieback ?? drop > 1.75;
  const rodZ = inset + inward * 0.08;
  const sheerZ = inset + inward * 0.028;

  // Pelmet/valance slim brass architectural fascia + main rod
  cyl(g, 0.015, 0.015, rodLen, M.brass, 0, yTop, rodZ, { rz: Math.PI / 2, seg: 12, cast: false });
  if (useSheer) {
    cyl(g, 0.009, 0.009, rodLen - 0.06, M.brassDark, 0, yTop - 0.018, sheerZ, { rz: Math.PI / 2, seg: 10, cast: false });
  }
  // Turned spherical finials at both ends
  for (const s of [-1, 1]) {
    ball(g, 0.032, M.brass, s * (rodLen / 2 + 0.016), yTop, rodZ, { sx: 1.15, sy: 0.9, sz: 0.9, cast: false, seg: 12 });
    cyl(g, 0.02, 0.014, 0.028, M.brassDark, s * (rodLen / 2 - 0.008), yTop, rodZ, { rz: Math.PI / 2, seg: 10, cast: false });
  }
  // Wall brackets (left, right, and centre for wide windows)
  const bracketXs = length > 2.0 ? [-rodLen / 2 + 0.1, 0, rodLen / 2 - 0.1] : [-rodLen / 2 + 0.1, rodLen / 2 - 0.1];
  for (const bx of bracketXs) {
    cyl(g, 0.022, 0.022, 0.016, M.brassDark, bx, yTop, inset - inward * 0.012, { rx: Math.PI / 2, seg: 10, cast: false });
    box(g, 0.014, 0.024, Math.abs(rodZ - inset) + 0.03, M.brassDark, bx, yTop, (inset + rodZ) / 2, { cast: false });
  }

  // Inner sheer voile layer covering most of the glass gently
  if (useSheer) {
    const sheerDrop = Math.max(0.4, drop - 0.045);
    const sheerHalfW = Math.max(0.28, (length + 0.04) * 0.44);
    for (const s of [-1, 1]) {
      const sheerGeo = buildPleatGeo(sheerHalfW, sheerDrop, Math.max(5, Math.round(sheerHalfW * 7)), 0.024, 0, 0);
      const sm = mesh(g, sheerGeo, sheerMat, s * (sheerHalfW * 0.52 + 0.02), yTop - 0.045 - sheerDrop / 2, sheerZ, {
        cast: false,
        receive: false,
      });
      sm.renderOrder = 3;
    }
  }

  // Outer pleated heavy drapes framing left and right edges
  for (const s of [-1, 1]) {
    const edgeCenterX = s * (rodLen / 2 - panelW / 2 - 0.04);
    const outerGeo = buildPleatGeo(
      panelW,
      drop,
      Math.max(5, Math.round(panelW * 9)),
      drop > 1.5 ? 0.046 : 0.032,
      useTieback ? 0.24 : 0.0,
      s < 0 ? -1 : 1,
    );
    const panel = mesh(g, outerGeo, fabricMat, edgeCenterX, yTop - 0.03 - drop / 2, rodZ + inward * 0.012, {
      cast: true,
      receive: true,
    });
    panel.rotation.y = inward < 0 ? Math.PI : 0;

    // Brass eyelet rings along the top of the panel
    const ringCount = Math.max(5, Math.round(panelW * 8));
    for (let i = 0; i < ringCount; i++) {
      const rx = edgeCenterX - panelW / 2 + 0.035 + ((panelW - 0.07) * i) / (ringCount - 1);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.02, 0.004, 6, 14), M.brass);
      ring.position.set(rx, yTop - 0.004, rodZ);
      ring.rotation.y = Math.PI / 2;
      g.add(ring);
    }

    // Refined brass tieback band around the cinched waist on full-length drapes
    if (useTieback) {
      const tieY = yTop - 0.03 - drop * 0.62;
      const anchorX = s * (rodLen / 2 - 0.04);
      const bandW = panelW * 0.78;
      const bandX = s < 0 ? anchorX + bandW / 2 : anchorX - bandW / 2;
      rbox(g, bandW, 0.028, 0.125, M.brass, bandX, tieY, rodZ + inward * 0.012, 0.01, { cast: false });
      ball(g, 0.018, M.brassDark, anchorX - s * 0.005, tieY, inset + inward * 0.01, { cast: false, seg: 8 });
    }
  }

  return g;
}

/** One continuous pleated drape drawn fully closed across a window. */
export function closedDrape(
  ctx: Ctx,
  parent: THREE.Object3D,
  x: number,
  yTop: number,
  z: number,
  length: number,
  ry: number,
  drop: number,
  color: number,
  inwardSign: 1 | -1 = 1,
) {
  const g = group(parent, x, 0, z, ry);
  const rodZ = inwardSign * 0.09;
  cyl(g, 0.015, 0.015, length + 0.2, ctx.mats.brassDark, 0, yTop, rodZ, { rz: Math.PI / 2, seg: 10, cast: false });
  const geo = buildPleatGeo(length, drop, Math.max(8, Math.round(length * 6)), 0.05, 0, 0);
  return mesh(g, geo, getDrapeMat(color), 0, yTop - 0.03 - drop / 2, rodZ, { cast: true, receive: true });
}

/** Slim teak balcony chair, 0.6 m square. Faces -Z; the back is at +Z. */
export function balconyChair(
  ctx: Ctx,
  parent: THREE.Object3D,
  x: number,
  y: number,
  z: number,
  ry: number,
  cushion: M = ctx.mats.linenWhite,
  frame: M = ctx.mats.teak,
) {
  const g = group(parent, x, y, z, ry);
  for (const sx of [-1, 1]) {
    box(g, 0.045, 0.6, 0.045, frame, sx * 0.275, 0.3, -0.27, {});
    box(g, 0.045, 0.88, 0.045, frame, sx * 0.275, 0.44, 0.27, {});
    box(g, 0.05, 0.035, 0.6, frame, sx * 0.275, 0.6, 0, { cast: false });
  }
  box(g, 0.6, 0.045, 0.6, frame, 0, 0.36, 0, {});
  rbox(g, 0.5, 0.1, 0.5, cushion, 0, 0.432, -0.01, 0.04);
  for (let i = 0; i < 5; i++) box(g, 0.03, 0.42, 0.03, frame, -0.2 + i * 0.1, 0.63, 0.27, { cast: false });
  box(g, 0.6, 0.05, 0.05, frame, 0, 0.86, 0.27, {});
  rbox(g, 0.48, 0.34, 0.09, cushion, 0, 0.66, 0.2, 0.04, { rx: 0.1 });
  return g;
}

export { clamp, mesh };
