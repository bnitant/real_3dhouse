import * as THREE from "three";
import { batchRigidPart } from "./rigidBatch";
import { F1, F2, FH, GY, LOUNGE, STAIR, TELESCOPE, WALL_H, hx, hz, sx, sz } from "./core";
import type { Ctx } from "./context";
import { balconyChair, curtains, loungeChair, pottedPlant, sofa } from "./furniture";
import { TAU, ball, box, cyl, group, makeRng, materialCache, mesh, planeMesh, pointLight, rbox, textures } from "./lib";
import { realTex } from "./realtex";
import { addPlanarMirror } from "./realism";
import { addRealisticBush } from "./bushSystem";

/**
 * Finishing layer: photo frames, decorative lighting for the house, garden and
 * garage, the living-room mirror, the two bedroom balconies and the terrace
 * sky lounge. Everything here is placed against real wall faces.
 */

type Facing = "north" | "south" | "east" | "west";
/** Direction a wall-mounted item faces (i.e. the side it is seen from). */
const yawOf = (f: Facing) => (f === "south" ? 0 : f === "north" ? Math.PI : f === "east" ? Math.PI / 2 : -Math.PI / 2);

/* ------------------------------------------------------------------ */
/*  Photo frames                                                       */
/* ------------------------------------------------------------------ */

const PALS: string[][] = [
  ["#27324f", "#d98a5e", "#f3c98b", "#fff0d0", "#8a5a50", "#5c3b3c", "#2f2227", "#1b1417"],
  ["#0f1c33", "#3f6a94", "#c5d8e6", "#f6f1e2", "#6b8aa5", "#3f5b77", "#22364c", "#101a26"],
  ["#cfdccf", "#e8e3cf", "#f5efdf", "#fffbe9", "#9db08f", "#6f8a68", "#465f48", "#27352b"],
  ["#8d8377", "#c9bfae", "#ebe3d3", "#fbf6ea", "#9a8f80", "#6b6154", "#40382f", "#1f1a15"],
  ["#3a2a45", "#b36a7b", "#f0bfa5", "#ffe9d0", "#7a4e62", "#4f3145", "#2a1a28", "#150d14"],
];
const photoMats = new Map<string, THREE.Material>();

function person(g: CanvasRenderingContext2D, x: number, ground: number, hgt: number, col: string) {
  g.fillStyle = col;
  const head = hgt * 0.13;
  g.beginPath();
  g.arc(x, ground - hgt + head, head, 0, TAU);
  g.fill();
  g.beginPath();
  g.moveTo(x - hgt * 0.16, ground);
  g.quadraticCurveTo(x - hgt * 0.2, ground - hgt * 0.62, x, ground - hgt * 0.74);
  g.quadraticCurveTo(x + hgt * 0.2, ground - hgt * 0.62, x + hgt * 0.16, ground);
  g.closePath();
  g.fill();
}

function photoMat(kind: number, lit: boolean) {
  const key = `${kind}|${lit ? 1 : 0}`;
  const hit = photoMats.get(key);
  if (hit) return hit;
  const c = document.createElement("canvas");
  c.width = 320;
  c.height = 400;
  const g = c.getContext("2d")!;
  const w = c.width;
  const h = c.height;
  const rnd = makeRng(900 + kind * 17);
  const P = PALS[kind % PALS.length];
  const sky = g.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, P[0]);
  sky.addColorStop(0.55, P[1]);
  sky.addColorStop(1, P[2]);
  g.fillStyle = sky;
  g.fillRect(0, 0, w, h);
  g.fillStyle = P[3];
  g.beginPath();
  g.arc(w * (0.3 + rnd() * 0.4), h * (0.28 + rnd() * 0.14), 20 + rnd() * 18, 0, TAU);
  g.fill();
  for (let l = 0; l < 3; l++) {
    g.fillStyle = P[4 + l];
    const y0 = h * (0.56 + l * 0.12);
    g.beginPath();
    g.moveTo(0, h);
    g.lineTo(0, y0);
    for (let x = 0; x <= w; x += 32) g.lineTo(x, y0 + (rnd() - 0.5) * h * (0.11 - l * 0.03));
    g.lineTo(w, h);
    g.fill();
  }
  const mode = kind % 4;
  const ground = h * 0.93;
  if (mode === 0) {
    person(g, w * 0.3, ground, h * 0.42, P[7]);
    person(g, w * 0.47, ground, h * 0.38, P[7]);
    person(g, w * 0.61, ground, h * 0.25, P[7]);
    person(g, w * 0.73, ground, h * 0.2, P[7]);
  } else if (mode === 1) {
    person(g, w * 0.42, ground, h * 0.44, P[7]);
    person(g, w * 0.58, ground, h * 0.4, P[7]);
  } else if (mode === 2) {
    g.fillStyle = P[7];
    g.fillRect(w * 0.66, h * 0.5, 9, h * 0.43);
    for (let i = 0; i < 7; i++) {
      g.beginPath();
      g.arc(w * 0.67 + (rnd() - 0.5) * 90, h * 0.46 + (rnd() - 0.5) * 70, 26 + rnd() * 20, 0, TAU);
      g.fill();
    }
  } else {
    g.strokeStyle = P[7];
    g.lineWidth = 2.5;
    for (let i = 0; i < 5; i++) {
      const bx = w * (0.2 + rnd() * 0.6);
      const by = h * (0.15 + rnd() * 0.25);
      g.beginPath();
      g.moveTo(bx - 9, by);
      g.quadraticCurveTo(bx - 4, by - 7, bx, by);
      g.quadraticCurveTo(bx + 4, by - 7, bx + 9, by);
      g.stroke();
    }
  }
  if (lit) {
    g.fillStyle = "#ffffff";
    g.font = "700 32px Arial, sans-serif";
    g.textAlign = "center";
    g.fillText(["NEON RUN", "GRAND PRIX", "THE VOYAGE", "MOONRISE"][kind % 4], w / 2, h * 0.13);
  }
  const v = g.createRadialGradient(w / 2, h / 2, h * 0.3, w / 2, h / 2, h * 0.75);
  v.addColorStop(0, "rgba(0,0,0,0)");
  v.addColorStop(1, "rgba(0,0,0,0.28)");
  g.fillStyle = v;
  g.fillRect(0, 0, w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  const mat = lit
    ? new THREE.MeshBasicMaterial({ map: tex, toneMapped: false })
    : new THREE.MeshStandardMaterial({ map: tex, roughness: 0.55, envMapIntensity: 0.3 });
  photoMats.set(key, mat);
  return mat;
}

/** A matted photo frame. (x, y, z) is the point on the wall face behind its centre. */
function photoFrame(ctx: Ctx, x: number, y: number, z: number, w: number, h: number, kind: number, facing: Facing, lit = false) {
  const M = ctx.mats;
  const g = group(ctx.root, x, y, z, yawOf(facing));
  const frameMat = lit ? M.black : kind % 3 === 0 ? M.walnutDark : kind % 3 === 1 ? M.brassDark : M.black;
  box(g, w + 0.05, h + 0.05, 0.03, frameMat, 0, 0, 0.015, { cast: false });
  box(g, w, h, 0.008, lit ? M.charcoal : M.linenWhite, 0, 0, 0.032, { cast: false });
  planeMesh(g, w * (lit ? 0.92 : 0.74), h * (lit ? 0.94 : 0.76), photoMat(kind, lit), 0, 0, 0.0375);
  return g;
}

/** A row of frames with a slim brass picture light washing them from above. */
function gallery(ctx: Ctx, facing: Facing, wallAt: number, centre: number, y: number, kinds: number[], w = 0.36, h = 0.46, gap = 0.2) {
  const M = ctx.mats;
  const n = kinds.length;
  const span = n * w + (n - 1) * gap;
  const alongX = facing === "north" || facing === "south";
  kinds.forEach((k, i) => {
    const along = centre - span / 2 + w / 2 + i * (w + gap);
    if (alongX) photoFrame(ctx, along, y, wallAt, w, h, k, facing);
    else photoFrame(ctx, wallAt, y, along, w, h, k, facing);
  });
  const g = group(ctx.root, alongX ? centre : wallAt, y + h / 2 + 0.15, alongX ? wallAt : centre, yawOf(facing));
  box(g, span * 0.8, 0.022, 0.022, M.brass, 0, 0, 0.11, { cast: false });
  box(g, span * 0.78, 0.008, 0.014, materialCache.ledWarm, 0, -0.014, 0.11, { cast: false, receive: false });
  for (const s of [-1, 1]) box(g, 0.012, 0.012, 0.11, M.brass, s * span * 0.3, 0, 0.055, { cast: false });
}

function buildPhotos(ctx: Ctx) {
  // The wizard bedroom has its own artwork; the other bedrooms keep their galleries.
  [GY, F1].forEach((base, fi) => {
    if (base === GY) gallery(ctx, "west", hx(15) - 0.09, -8.75, base + 1.55, [fi * 5, fi * 5 + 1, fi * 5 + 2]);
    gallery(ctx, "east", hx(25) + 0.09, -8.75, base + 1.55, [fi * 5 + 3, fi * 5 + 4, fi * 5 + 6]);
  });
  // living room: gallery beside the door + a single frame by the foyer arch
  gallery(ctx, "south", hz(24) + 0.09, -5.1, GY + 1.6, [2, 8, 4], 0.32, 0.4, 0.14);
  photoFrame(ctx, hx(18) - 0.09, GY + 1.55, 0.98, 0.36, 0.46, 7, "west");
  // foyer / lobby: long gallery on the wall beside the stair
  gallery(ctx, "east", hx(18) + 0.09, -2.75, GY + 1.55, [1, 3, 9, 6], 0.36, 0.46, 0.24);
  // ground-floor hall
  gallery(ctx, "north", hz(24) - 0.09, -1.83, GY + 1.55, [5, 0, 10]);
  // kitchen & dining
  gallery(ctx, "east", hx(26) + 0.09, -2.3, GY + 1.6, [4, 11, 2]);
  // prayer room: two quiet landscapes
  gallery(ctx, "east", hx(15) + 0.09, -8.25, GY + 1.6, [7, 11], 0.3, 0.38, 0.2);
  // first-floor lobby: above the console, and either side of the stair shelf
  gallery(ctx, "north", hz(24) - 0.09, -1.83, F1 + 1.62, [6, 9, 1]);
  photoFrame(ctx, hx(18) + 0.09, F1 + 1.6, -3.65, 0.32, 0.4, 3, "east");
  photoFrame(ctx, hx(18) + 0.09, F1 + 1.6, -1.72, 0.32, 0.4, 8, "east");
  // study / lounge: above the sofa
  gallery(ctx, "south", hz(8) + 0.09, -0.45, F1 + 1.75, [10, 4, 7], 0.32, 0.4, 0.16);
  // gaming room: two backlit posters
  photoFrame(ctx, -5.0, F1 + 1.62, hz(24) + 0.112, 0.5, 0.66, 14, "south", true);
  photoFrame(ctx, hx(18) - 0.112, F1 + 1.62, -0.15, 0.5, 0.66, 15, "west", true);
  // mini theatre: backlit film posters down both side walls
  for (const pz of [-3.6, -0.75]) {
    photoFrame(ctx, hx(26) + 0.15, F1 + 1.72, pz, 0.5, 0.7, pz < -2 ? 16 : 17, "east", true);
    photoFrame(ctx, hx(40) - 0.21, F1 + 1.72, pz, 0.5, 0.7, pz < -2 ? 18 : 19, "west", true);
  }
  // laundry
  photoFrame(ctx, hx(40) - 0.152, F1 + 1.6, -4.96, 0.26, 0.34, 5, "west");
}

/* ------------------------------------------------------------------ */
/*  Light fittings                                                     */
/* ------------------------------------------------------------------ */

const led = (ctx: Ctx, w: number, d: number, x: number, y: number, z: number, mat: THREE.Material = materialCache.ledWarm) =>
  box(ctx.root, w, 0.014, d, mat, x, y, z, { cast: false, receive: false });

/** Brass wall sconce with a glowing opal shade. (x, y, z) is on the wall face. */
function sconce(ctx: Ctx, x: number, y: number, z: number, facing: Facing) {
  const M = ctx.mats;
  const g = group(ctx.root, x, y, z, yawOf(facing));
  rbox(g, 0.09, 0.22, 0.02, M.brass, 0, 0, 0.01, 0.008, { cast: false });
  box(g, 0.016, 0.016, 0.08, M.brass, 0, -0.04, 0.05, { cast: false });
  cyl(g, 0.045, 0.045, 0.012, M.brass, 0, -0.062, 0.09, { seg: 14, cast: false });
  cyl(g, 0.04, 0.05, 0.17, materialCache.bulb, 0, 0.03, 0.09, { seg: 14, cast: false, receive: false });
  cyl(g, 0.043, 0.043, 0.01, M.brass, 0, 0.12, 0.09, { seg: 14, cast: false });
}

let washMatCache: THREE.MeshBasicMaterial | null = null;
function washMaterial() {
  if (washMatCache) return washMatCache;
  const c = document.createElement("canvas");
  c.width = 64;
  c.height = 128;
  const g = c.getContext("2d")!;
  const grd = g.createRadialGradient(32, 128, 2, 32, 128, 122);
  grd.addColorStop(0, "rgba(255,214,150,0.9)");
  grd.addColorStop(0.35, "rgba(255,205,140,0.34)");
  grd.addColorStop(1, "rgba(255,200,130,0)");
  g.fillStyle = grd;
  g.beginPath();
  g.moveTo(32, 128);
  g.lineTo(0, 0);
  g.lineTo(64, 0);
  g.closePath();
  g.fill();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  washMatCache = new THREE.MeshBasicMaterial({
    map: tex,
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    opacity: 0.6,
    blending: THREE.AdditiveBlending,
  });
  return washMatCache;
}

/** Architectural up/down wall light with a soft wash of light on the wall. */
function washer(ctx: Ctx, x: number, y: number, z: number, facing: Facing, up = true, down = true) {
  const M = ctx.mats;
  const g = group(ctx.root, x, y, z, yawOf(facing));
  rbox(g, 0.075, 0.2, 0.075, M.charcoal, 0, 0, 0.05, 0.012, { cast: false });
  if (up) {
    box(g, 0.05, 0.006, 0.05, materialCache.bulb, 0, 0.102, 0.05, { cast: false, receive: false });
    planeMesh(g, 0.75, 1.25, washMaterial(), 0, 0.725, 0.012).renderOrder = 3;
  }
  if (down) {
    box(g, 0.05, 0.006, 0.05, materialCache.bulb, 0, -0.102, 0.05, { cast: false, receive: false });
    planeMesh(g, 0.75, 1.25, washMaterial(), 0, -0.725, 0.012, 0, 0, Math.PI).renderOrder = 3;
  }
}

/** Two-tier brass and crystal chandelier hung from the ceiling. */
function chandelier(ctx: Ctx, x: number, ceilY: number, z: number, r = 0.3, drop = 0.55) {
  const M = ctx.mats;
  const g = group(ctx.root, x, ceilY, z);
  cyl(g, 0.07, 0.07, 0.02, M.brass, 0, -0.01, 0, { seg: 18, cast: false });
  cyl(g, 0.008, 0.008, drop, M.brass, 0, -drop / 2, 0, { seg: 8, cast: false });
  for (const [rr, yy, n] of [
    [r, -drop, 8],
    [r * 0.58, -drop + 0.17, 5],
  ] as [number, number, number][]) {
    const ring = mesh(g, new THREE.TorusGeometry(rr, 0.012, 8, 36), M.brass, 0, yy, 0, { rx: Math.PI / 2, cast: false });
    ring.receiveShadow = false;
    box(g, rr * 2, 0.006, 0.006, M.brass, 0, yy, 0, { cast: false });
    box(g, 0.006, 0.006, rr * 2, M.brass, 0, yy, 0, { cast: false });
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU;
      cyl(g, 0.012, 0.014, 0.07, materialCache.bulb, Math.cos(a) * rr, yy + 0.045, Math.sin(a) * rr, { seg: 8, cast: false, receive: false });
      ball(g, 0.018, M.chrome, Math.cos(a) * rr, yy - 0.06, Math.sin(a) * rr, { sy: 1.8, seg: 8, cast: false, receive: false });
    }
  }
  ball(g, 0.034, M.chrome, 0, -drop - 0.1, 0, { sy: 1.6, seg: 10, cast: false, receive: false });
}

/** Low garden bollard: stone foot, bronze stem, glowing lens under a brass cap. */
function bollard(ctx: Ctx, x: number, z: number, y = 0) {
  const M = ctx.mats;
  cyl(ctx.root, 0.09, 0.1, 0.04, M.stoneDark, x, y + 0.04, z, { seg: 16, cast: false });
  cyl(ctx.root, 0.042, 0.046, 0.4, M.brassDark, x, y + 0.26, z, { seg: 14, cast: false });
  cyl(ctx.root, 0.058, 0.058, 0.1, materialCache.ledWarm, x, y + 0.51, z, { seg: 16, cast: false, receive: false });
  const cap = mesh(ctx.root, new THREE.SphereGeometry(0.115, 20, 10, 0, TAU, 0, Math.PI / 2), M.brassDark, x, y + 0.555, z, { cast: false });
  cap.receiveShadow = false;
}

let beamGeo: THREE.ConeGeometry | null = null;
let beamMat: THREE.MeshBasicMaterial | null = null;
/** Ground spike uplight with a faint beam, used under trees. */
function uplight(ctx: Ctx, x: number, z: number, beam = 2.6) {
  const M = ctx.mats;
  cyl(ctx.root, 0.06, 0.075, 0.09, M.charcoal, x, 0.065, z, { seg: 12, cast: false });
  cyl(ctx.root, 0.045, 0.045, 0.012, materialCache.bulb, x, 0.115, z, { seg: 12, cast: false, receive: false });
  if (!beamGeo) beamGeo = new THREE.ConeGeometry(0.6, 1, 18, 1, true);
  if (!beamMat)
    beamMat = new THREE.MeshBasicMaterial({
      color: 0xffd9a0,
      transparent: true,
      opacity: 0.055,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    });
  const m = new THREE.Mesh(beamGeo, beamMat);
  m.position.set(x, 0.12 + beam / 2, z);
  m.scale.set(1, beam, 1);
  m.rotation.x = Math.PI;
  m.renderOrder = 3;
  ctx.root.add(m);
}

/** Floor lantern with a candle. */
function lantern(ctx: Ctx, x: number, y: number, z: number, s = 1) {
  const M = ctx.mats;
  const g = group(ctx.root, x, y, z);
  g.scale.setScalar(s);
  box(g, 0.2, 0.03, 0.2, M.brassDark, 0, 0.015, 0, { cast: false });
  for (const a of [-1, 1]) for (const b of [-1, 1]) box(g, 0.016, 0.34, 0.016, M.brassDark, a * 0.085, 0.2, b * 0.085, { cast: false });
  box(g, 0.2, 0.03, 0.2, M.brassDark, 0, 0.385, 0, { cast: false });
  cyl(g, 0.035, 0.035, 0.16, materialCache.bulb, 0, 0.11, 0, { seg: 10, cast: false, receive: false });
  mesh(g, new THREE.TorusGeometry(0.06, 0.008, 6, 16), M.brassDark, 0, 0.45, 0, { cast: false });
}

/** Lantern hung on a rod from a beam with a ceiling rose and flared brass shade hood. */
function pendantLantern(ctx: Ctx, x: number, topY: number, z: number, drop = 0.45) {
  const M = ctx.mats;
  const g = group(ctx.root, x, topY, z);
  cyl(g, 0.048, 0.036, 0.022, M.brassDark, 0, -0.01, 0, { seg: 16, cast: false });
  cyl(g, 0.007, 0.007, drop, M.brassDark, 0, -drop / 2, 0, { seg: 8, cast: false });
  // Flared architectural brass shade hood seated squarely over the lantern frame
  mesh(g, new THREE.ConeGeometry(0.175, 0.075, 24, 1, true), M.brassDark, 0, -drop + 0.022, 0, { cast: false });
  box(g, 0.2, 0.022, 0.2, M.brassDark, 0, -drop, 0, { cast: false });
  for (const a of [-1, 1]) for (const b of [-1, 1]) box(g, 0.014, 0.26, 0.014, M.brassDark, a * 0.09, -drop - 0.14, b * 0.09, { cast: false });
  box(g, 0.2, 0.022, 0.2, M.brassDark, 0, -drop - 0.28, 0, { cast: false });
  cyl(g, 0.042, 0.052, 0.15, materialCache.bulb, 0, -drop - 0.14, 0, { seg: 12, cast: false, receive: false });
}

function buildHouseLighting(ctx: Ctx) {
  // bedrooms: crystal chandelier over the foot of each bed, with a warm pool of light
  for (const base of [GY, F1]) {
    for (const bx of [hx(7.5), hx(32.5)]) {
      if (base === F1 && bx === hx(7.5)) continue;
      chandelier(ctx, bx, base + WALL_H, -9.35, 0.3, 0.55);
      pointLight(ctx.root, 0xffd9b0, 8.5, 6.5, bx, base + WALL_H - 0.75, -9.3);
    }
  }
  // sconces down both passages, in the gaps between doors and artwork
  for (const px of [-3.18, -0.96, 1.75]) sconce(ctx, px, GY + 1.85, hz(16) + 0.09, "south");
  for (const px of [-3.18, -0.98, 0.87, 2.56]) sconce(ctx, px, F1 + 1.85, hz(16) + 0.09, "south");
  // glowing strip following both stair flights along the wall
  const run = STAIR.zBot - STAIR.zTop;
  const slope = Math.atan2(FH, run);
  for (const base of [GY, F1]) {
    box(ctx.root, 0.012, 0.022, Math.hypot(run, FH), materialCache.ledWarm, STAIR.x1 + 0.03, base + FH / 2 + 0.3, (STAIR.zTop + STAIR.zBot) / 2, {
      rx: slope,
      cast: false,
      receive: false,
    });
  }
  // living room: back-lit TV wall and sconces either side of the mirror
  for (const pz of [-3.9, -1.54]) box(ctx.root, 0.012, 1.8, 0.03, materialCache.ledWarm, hx(18) - 0.102, GY + 1.55, pz, { cast: false, receive: false });
  sconce(ctx, -2.56, GY + 1.8, hz(24) + 0.09, "south");
  sconce(ctx, -1.34, GY + 1.8, hz(24) + 0.09, "south");
  // kitchen island toe-kick glow
  led(ctx, 1.5, 0.014, 3.97, GY + 0.03, -2.87);
  led(ctx, 1.5, 0.014, 3.97, GY + 0.03, -1.95);
  // front elevation: door sconces, wall washers on both storeys and two light lines
  const zf = hz(44) + 0.15;
  sconce(ctx, -0.62, 2.05, zf, "south");
  sconce(ctx, 1.23, 2.05, zf, "south");
  for (const fx of [-5.62, -1.5, 5.45]) {
    washer(ctx, fx, 1.95, zf, "south");
    washer(ctx, fx, F1 + 1.75, zf, "south");
  }
  led(ctx, 12.3, 0.02, 0, F1 - 0.13, hz(44) + 0.2);
  led(ctx, 12.3, 0.02, 0, F2 + 1.03, hz(44) + 0.012);
  // front balcony: light under the handrail and two candle lanterns
  led(ctx, 2.3, 0.012, hx(22), F1 + 1.045, hz(44) + 0.03);
  // terrace: continuous glow at the foot of the parapet
  const x0 = hx(0) + 0.2;
  const x1 = hx(40) - 0.2;
  const z0 = hz(0) + 0.2;
  const z1 = hz(44) - 0.2;
  led(ctx, x1 - x0, 0.014, 0, F2 + 0.075, z0);
  led(ctx, x1 - x0, 0.014, 0, F2 + 0.075, z1);
  led(ctx, 0.014, z1 - z0, x0, F2 + 0.075, (z0 + z1) / 2);
  led(ctx, 0.014, z1 - z0, x1, F2 + 0.075, (z0 + z1) / 2);
}

function buildGardenLighting(ctx: Ctx) {
  // bollards neatly lining the garden stepping-stone walks (outside kerbs, beds & jhula pad)
  for (const [bx, bz] of [
    [-1.12, 8.68],
    [-2.24, 8.68],
    [-1.12, 11.28],
    [-3.76, 11.28],
  ] as [number, number][]) bollard(ctx, bx, bz);
  const M = ctx.mats;
  // uplights under the garden trees
  for (const [tx, tz] of [
    [sx(2.7), sz(84.2)],
    [sx(2.5), sz(56.4)],
    [sx(2.6), sz(74.2)],
    [sx(2.7), sz(63.5)],
  ] as [number, number][]) uplight(ctx, tx + 0.5, tz + 0.15, 3.0);
  uplight(ctx, sx(20.6) + 0.35, sz(79.6) - 0.3, 2.4);
  // light grazing up the boundary walls behind the planting
  for (const pz of [2.4, 4.55, 7.3, 10.4]) washer(ctx, sx(0) + 0.252, 0.8, pz, "east", true, false);
  for (const px of [-7.2, -4.6, -2.0]) washer(ctx, px, 0.8, sz(90) - 0.127, "north", true, false);
  // halo round the jhula's stone pad and light lines along the drive kerbs
  // halo round the garden jhula's stone pad, plus a brass uplight under each side plate
  mesh(ctx.root, new THREE.TorusGeometry(2.4, 0.014, 6, 72), materialCache.ledWarm, -5.1, 0.03, 8.1, { rx: Math.PI / 2, cast: false, receive: false });
  for (const s of [-1, 1]) {
    cyl(ctx.root, 0.075, 0.09, 0.16, M.brassDark, -5.1 + s * 1.55, 0.1, 8.1, { seg: 14, cast: false });
    cyl(ctx.root, 0.055, 0.055, 0.05, materialCache.ledWarm, -5.1 + s * 1.55, 0.2, 8.1, { seg: 14, cast: false, receive: false });
  }
  led(ctx, 0.02, 9.3, sx(28) - 0.07, 0.102, 8.35);
  led(ctx, 0.02, 9.3, sx(34) + 0.07, 0.102, 8.35);
}

function buildGarageLighting(ctx: Ctx) {
  const px0 = 2.25;
  const px1 = 8.35;
  const pz0 = 3.75;
  const pz1 = 9.85;
  // lanterns hung from the central beam, well clear of the car roofs
  for (const pz of [5.0, 6.8, 8.6]) pendantLantern(ctx, (px0 + px1) / 2, 3.13, pz, 0.34);
  // sconces on the inner faces of all four posts
  for (const pz of [pz0, pz1]) {
    sconce(ctx, px0 + 0.086, 1.9, pz, "east");
    sconce(ctx, px1 - 0.086, 1.9, pz, "west");
  }
  // wall washers behind the vehicles and a light line at the head of the bays
  for (const pz of [4.6, 6.8, 9.0]) washer(ctx, sx(60) - 0.252, 0.7, pz, "west", true, false);
  led(ctx, 6.3, 0.03, 5.19, 0.05, 3.56);
}

/* ------------------------------------------------------------------ */
/*  Living-room mirror                                                 */
/* ------------------------------------------------------------------ */

function buildLivingMirror(ctx: Ctx) {
  const M = ctx.mats;
  // tall brass mirror fixed flat to the north wall, between the door and the ficus — real planar reflection
  const g = group(ctx.root, -1.95, GY + 1.3, hz(24) + 0.09);
  box(g, 0.9, 1.6, 0.006, materialCache.ledWarm, 0, 0, 0.003, { cast: false, receive: false });
  rbox(g, 0.86, 1.56, 0.03, M.brass, 0, 0, 0.018, 0.012, { cast: false });
  addPlanarMirror(ctx, g, new THREE.PlaneGeometry(0.78, 1.48), [0, 0, 0.04], [0, 0, 0], {
    size: 256,
    tint: 0xc8cfd2,
    floorY: GY,
    maxDist: 8.5,
    zone: [-6.1, -0.5, -4.6, 1.5],
    name: "living-planar-mirror",
  });
}

/* ------------------------------------------------------------------ */
/*  Bedroom 3 and 4 balconies                                          */
/* ------------------------------------------------------------------ */

function buildBedroomBalconies(ctx: Ctx) {
  const M = ctx.mats;
  const z0 = hz(2);
  const z1 = hz(12);
  const zc = (z0 + z1) / 2;
  const len = z1 - z0;
  const turf = new THREE.MeshStandardMaterial({ map: realTex.grass([2, 4]), normalMap: realTex.grassNormal([2, 4]), normalScale: new THREE.Vector2(0.5, 0.5), roughness: 0.97, envMapIntensity: 0.2 });
  const petals = [0xb8324a, 0xf2b02c, 0xe7a5b1, 0xf3ecdf, 0x9483c9].map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.8 }));
  for (const s of [-1, 1] as const) {
    const wallOut = s * (hx(40) + 0.15);
    const edge = s * hx(45);
    const mid = (wallOut + edge) / 2;
    const depth = Math.abs(edge - wallOut);
    const lo = (a: number, b: number) => Math.min(a, b);
    const hi = (a: number, b: number) => Math.max(a, b);
    // slab, stone fascia, two corbels and a light line under the edge
    box(ctx.root, depth, 0.16, len, M.exterior, mid, F1 - 0.08, zc, { cast: true });
    box(ctx.root, 0.06, 0.2, len + 0.06, M.stone, edge + s * 0.01, F1 - 0.08, zc, { cast: false });
    for (const pz of [z0, z1]) box(ctx.root, depth, 0.2, 0.06, M.stone, mid, F1 - 0.08, pz, { cast: false });
    for (const pz of [z0 + 0.55, z1 - 0.55]) box(ctx.root, depth - 0.25, 0.26, 0.14, M.exteriorAccent, mid - s * 0.1, F1 - 0.29, pz, { cast: true });
    box(ctx.root, 0.02, 0.014, len - 0.2, materialCache.ledWarm, edge - s * 0.06, F1 - 0.17, zc, { cast: false, receive: false });
    // stone border with a lawn inset
    box(ctx.root, depth, 0.012, len, M.stone, mid, F1 + 0.006, zc, { cast: false });
    planeMesh(ctx.root, depth - 0.5, len - 0.3, turf, mid - s * 0.07, F1 + 0.022, zc, -Math.PI / 2);
    ctx.world.floor(lo(s * 6.0, edge), hi(s * 6.0, edge), z0, z1, F1, "first");
    // glass balustrade with a walnut handrail on three sides
    const rx = edge - s * 0.06;
    box(ctx.root, 0.02, 1.0, len - 0.12, M.glass, rx, F1 + 0.52, zc, { cast: false }).renderOrder = 2;
    box(ctx.root, 0.07, 0.05, len - 0.04, M.walnut, rx, F1 + 1.05, zc, {});
    box(ctx.root, 0.012, 0.01, len - 0.2, materialCache.ledWarm, rx - s * 0.03, F1 + 1.02, zc, { cast: false, receive: false });
    ctx.world.box(lo(rx - 0.05, rx + 0.05), hi(rx - 0.05, rx + 0.05), z0, z1, F1, F1 + 1.1, "balcony rail");
    for (const pz of [z0 + 0.06, z1 - 0.06]) {
      box(ctx.root, depth - 0.1, 1.0, 0.02, M.glass, mid - s * 0.03, F1 + 0.52, pz, { cast: false }).renderOrder = 2;
      box(ctx.root, depth - 0.02, 0.05, 0.07, M.walnut, mid, F1 + 1.05, pz, {});
      ctx.world.box(lo(wallOut, edge), hi(wallOut, edge), pz - 0.05, pz + 0.05, F1, F1 + 1.1, "balcony rail");
    }
    for (const pz of [z0 + 0.06, zc, z1 - 0.06]) cyl(ctx.root, 0.026, 0.026, 1.05, M.brass, rx, F1 + 0.525, pz, { seg: 12, cast: false });
    // flower trough along the outer rail
    const px = edge - s * 0.25;
    box(ctx.root, 0.24, 0.3, len - 0.5, M.stoneDark, px, F1 + 0.17, zc, {});
    box(ctx.root, 0.2, 0.02, len - 0.54, M.soil, px, F1 + 0.325, zc, { cast: false });
    const rnd = makeRng(s > 0 ? 71 : 37);
    // Dense realistic leafy balcony troughs with blossoms; sprays are globally batched.
    for (let i = 0; i < 10; i++) {
      const pz = z0 + 0.48 + (i / 9) * (len - 0.96);
      addRealisticBush(ctx, px + (rnd() - 0.5) * 0.04, F1 + 0.47 + rnd() * 0.04, pz, 0.18 + rnd() * 0.045, 0.34 + rnd() * 0.08, (s > 0 ? 6100 : 6200) + i, "green", 12);
      ball(ctx.root, 0.038, petals[i % petals.length], px + (rnd() - 0.5) * 0.14, F1 + 0.59 + rnd() * 0.05, pz + (rnd() - 0.5) * 0.12, { seg: 7, cast: false });
      if (i % 2 === 0) ball(ctx.root, 0.032, petals[(i + 2) % petals.length], px + (rnd() - 0.5) * 0.14, F1 + 0.55 + rnd() * 0.05, pz + (rnd() - 0.5) * 0.12, { seg: 7, cast: false });
    }
    ctx.world.box(lo(px - 0.13, px + 0.13), hi(px - 0.13, px + 0.13), z0 + 0.25, z1 - 0.25, F1, F1 + 0.6, "balcony planter");
    // two chairs at the ends, facing the view, leaving the doorway clear
    const cx = wallOut + s * 0.5;
    for (const pz of [z0 + 0.5, z1 - 0.5]) {
      balconyChair(ctx, ctx.root, cx, F1 + 0.01, pz, (-s * Math.PI) / 2, M.linenWhite, M.teak);
      ctx.world.box(cx - 0.31, cx + 0.31, pz - 0.31, pz + 0.31, F1, F1 + 0.9, "balcony chair");
    }
    // sconces on the house wall either side of the sliding door
    for (const pz of [hz(4) - 0.32, hz(10) + 0.32]) sconce(ctx, wallOut, F1 + 1.95, pz, s > 0 ? "east" : "west");
    // full-height drapes inside, tied back clear of the sliding door
    curtains(ctx, ctx.root, s * (hx(40) - 0.15), F1 + WALL_H - 0.14, (hz(4) + hz(10)) / 2, hz(10) - hz(4), Math.PI / 2, WALL_H - 0.18, 0.02, undefined, {
      color: s < 0 ? 0x63212b : 0x9b5a42,
      sheer: false,
      tieback: true,
      inwardSign: s < 0 ? 1 : -1,
    });
  }
}

/* ------------------------------------------------------------------ */
/*  Tiled rain canopies over the two first-floor bedroom balconies     */
/* ------------------------------------------------------------------ */

/**
 * Each bedroom balcony (west off Bedroom 3, east off Bedroom 4) gets a sloped,
 * tiled canopy on carved teak brackets. The canopy tucks under the second-floor
 * slab at the bedroom wall and overhangs the glass rail, with a timber soffit,
 * a concealed LED line, recessed warm downlights, a brass gutter/downpipe and a
 * pair of real point lights so the balcony stays usable and inviting after rain.
 */
function buildBedroomBalconyRoofs(ctx: Ctx) {
  const M = ctx.mats;
  const z0 = hz(2);
  const z1 = hz(12);
  const zc = (z0 + z1) / 2;
  const bayLen = z1 - z0;
  const wallOut = hx(40) + 0.15; // outer face of the bedroom wall / inner edge of balcony
  const edge = hx(45); // outer glass rail line
  const depth = edge - wallOut;
  const roofLen = bayLen + 0.56;

  // Real photographic clay roof tiles (Poly Haven clay_roof_tiles, CC0).
  const tileMat = new THREE.MeshStandardMaterial({ map: realTex.roofTiles([2, 3]), normalMap: realTex.roofTilesNormal([2, 3]), normalScale: new THREE.Vector2(0.9, 0.9), color: 0xf0e4d4, roughness: 0.82, envMapIntensity: 0.35 });
  const soffitMat = new THREE.MeshStandardMaterial({ map: realTex.woodTeak([3, 1]), bumpMap: realTex.woodTeak([3, 1]), bumpScale: 0.012, roughness: 0.66, envMapIntensity: 0.35 });

  for (const s of [-1, 1] as const) {
    const g = new THREE.Group();
    g.name = "bedroom balcony rain canopy";
    ctx.root.add(g);
    g.position.set(s * wallOut, 6.34, zc);
    g.rotation.y = s > 0 ? 0 : Math.PI; // local +X always points outward, away from the bedroom wall
    const slope = new THREE.Group();
    slope.rotation.z = -0.078; // falls away from the house so rain runs into the gutter
    g.add(slope);

    const inner = -0.12;
    const outer = depth + 0.34;
    const width = outer - inner;
    const cx = (inner + outer) / 2;

    // tiled slab + stone fascia + timber soffit
    rbox(slope, width, 0.13, roofLen, tileMat, cx, 0, 0, 0.04, { cast: true });
    box(slope, width - 0.08, 0.035, roofLen - 0.08, soffitMat, cx, -0.083, 0, { cast: false });
    box(slope, 0.075, 0.17, roofLen + 0.02, M.stoneDark, outer, -0.005, 0, { cast: false });
    // half-round brass gutter along the low edge
    cyl(slope, 0.055, 0.055, roofLen, M.brassDark, outer + 0.055, -0.06, 0, { rx: Math.PI / 2, seg: 14, cast: false });

    // exposed teak rafters under the soffit
    for (const rz of [-roofLen * 0.36, 0, roofLen * 0.36]) {
      box(slope, width - 0.16, 0.075, 0.075, M.teak, cx, -0.12, rz, { cast: true });
    }
    // carved teak brackets tying the canopy back into the wall
    for (const rz of [-bayLen / 2 + 0.36, bayLen / 2 - 0.36]) {
      box(slope, 0.82, 0.085, 0.1, M.teak, 0.3, -0.15, rz, { rz: 0.16, cast: true });
    }

    // concealed warm LED lines: one under the wall plate, one inside the fascia
    box(slope, 0.016, 0.01, roofLen - 0.22, materialCache.ledWarm, inner + 0.14, -0.105, 0, { cast: false, receive: false });
    box(slope, 0.012, 0.01, roofLen - 0.16, materialCache.ledWarm, outer - 0.035, -0.094, 0, { cast: false, receive: false });

    // recessed downlights across the soffit
    const lightX = inner + width * 0.58;
    for (const lz of [-bayLen * 0.31, 0, bayLen * 0.31]) {
      cyl(slope, 0.065, 0.065, 0.022, M.trim, lightX, -0.108, lz, { seg: 16, cast: false });
      cyl(slope, 0.05, 0.05, 0.012, materialCache.ledWarm, lightX, -0.124, lz, { seg: 16, cast: false, receive: false });
    }
    // Two real warm pools per balcony (kept low for performance), placed below the soffit.
    for (const lz of [-bayLen * 0.27, bayLen * 0.27]) {
      pointLight(ctx.root, 0xffd2a0, 2.3, 4.2, s * (wallOut + lightX), 6.02, zc + s * lz, 2);
    }

    // rain chain: a slim brass downpipe from the gutter to the side-path drain
    const pipeX = s * (hx(40) + 0.23);
    const pipeZ = z0 + 0.12;
    cyl(ctx.root, 0.032, 0.036, 6.05, M.brassDark, pipeX, 3.16, pipeZ, { seg: 12, cast: false });
    for (const by of [F1 + 0.42, F1 + 1.7, 5.92]) {
      box(ctx.root, 0.1, 0.035, 0.06, M.brassDark, s * (hx(40) + 0.2), by, pipeZ, { cast: false });
    }
    ctx.world.box(pipeX - 0.045, pipeX + 0.045, pipeZ - 0.045, pipeZ + 0.045, 0, 6.25, "balcony rain pipe");
  }
}

/* ------------------------------------------------------------------ */
/*  Terrace sky lounge                                                 */
/* ------------------------------------------------------------------ */

function listeningScreen() {
  const c = document.createElement("canvas");
  c.width = 640;
  c.height = 400;
  const g = c.getContext("2d")!;
  const bg = g.createLinearGradient(0, 0, c.width, c.height);
  bg.addColorStop(0, "#1b1530");
  bg.addColorStop(0.55, "#2c1f3f");
  bg.addColorStop(1, "#0f2a2e");
  g.fillStyle = bg;
  g.fillRect(0, 0, c.width, c.height);
  g.beginPath();
  g.arc(470, 200, 120, 0, TAU);
  g.fillStyle = "#0b0b0d";
  g.fill();
  for (let r = 40; r < 118; r += 9) {
    g.beginPath();
    g.arc(470, 200, r, 0, TAU);
    g.strokeStyle = "rgba(255,255,255,0.05)";
    g.lineWidth = 2;
    g.stroke();
  }
  g.beginPath();
  g.arc(470, 200, 34, 0, TAU);
  g.fillStyle = "#e0b872";
  g.fill();
  g.fillStyle = "#f6ecda";
  g.font = "600 46px Georgia, serif";
  g.fillText("Listening", 48, 120);
  g.fillStyle = "#d8bd93";
  g.font = "500 26px Arial, sans-serif";
  g.fillText("Terrace · Sky lounge", 48, 165);
  g.fillStyle = "rgba(246,236,218,0.8)";
  g.font = "500 22px Arial, sans-serif";
  g.fillText("Press T to play", 48, 300);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/** High-resolution terrace telescope on a tripod; the engine aims its tube in 360°. */
function buildTerraceTelescope(ctx: Ctx) {
  const M = ctx.mats;
  // Turned to face north, over the solar array, where the planets are.
  const g = group(ctx.root, TELESCOPE.x, F2, TELESCOPE.z, Math.PI, "terrace telescope");
  const strut = (a: THREE.Vector3, b: THREE.Vector3, r: number, mat: THREE.Material) => {
    const dir = new THREE.Vector3().subVectors(b, a);
    const len = dir.length();
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 10), mat);
    m.position.copy(a).addScaledVector(dir, 0.5);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    m.castShadow = true;
    g.add(m);
    return m;
  };
  cyl(g, 0.58, 0.64, 0.045, M.stoneDark, 0, 0.023, 0, { seg: 28, cast: false });
  cyl(g, 0.095, 0.11, 0.2, M.steel, 0, 1.06, 0, { seg: 18, cast: true });
  for (let i = 0; i < 3; i++) {
    const a = Math.PI / 2 + (i * TAU) / 3;
    const foot = new THREE.Vector3(Math.sin(a) * 0.54, 0.045, Math.cos(a) * 0.54);
    strut(new THREE.Vector3(0, 1.02, 0), foot, 0.034, M.charcoal);
    cyl(g, 0.055, 0.065, 0.045, M.rubber, foot.x, 0.03, foot.z, { seg: 12, cast: false });
  }
  cyl(g, 0.16, 0.18, 0.12, M.brassDark, 0, 1.21, 0, { seg: 20, cast: true });
  box(g, 0.24, 0.2, 0.24, M.walnutDark, 0, 1.34, 0, { rx: -0.5, cast: true });
  ball(g, 0.045, M.brass, 0.17, 1.24, 0, { seg: 12, cast: false });
  ball(g, 0.04, M.brass, -0.17, 1.3, 0.08, { seg: 12, cast: false });
  // counterweight shaft and weight, opposite the tube's balance point
  cyl(g, 0.018, 0.018, 0.58, M.steel, 0, 1.08, -0.2, { rx: 0.52, seg: 10, cast: false });
  cyl(g, 0.075, 0.075, 0.13, M.charcoal, 0, 0.86, -0.32, { rx: 0.52, seg: 18, cast: true });

  const tube = group(g, 0, 1.42, 0, 0, "telescope-tube");
  tube.rotation.x = -0.62;
  const pearl = new THREE.MeshStandardMaterial({ color: 0xf2f0ea, metalness: 0.18, roughness: 0.24, envMapIntensity: 1.1 });
  const tubeGeo = new THREE.CylinderGeometry(0.105, 0.115, 1.18, 28);
  tubeGeo.rotateX(Math.PI / 2);
  const mainTube = new THREE.Mesh(tubeGeo, pearl);
  mainTube.position.z = 0.08;
  mainTube.castShadow = true;
  tube.add(mainTube);
  const frontGeo = new THREE.CylinderGeometry(0.12, 0.12, 0.09, 28);
  frontGeo.rotateX(Math.PI / 2);
  const front = new THREE.Mesh(frontGeo, M.charcoal);
  front.position.z = 0.66;
  tube.add(front);
  const lens = new THREE.Mesh(new THREE.CircleGeometry(0.095, 32), M.glassDark);
  lens.position.z = 0.706;
  tube.add(lens);
  for (const tz of [-0.28, 0.3]) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.126, 0.017, 10, 36), M.brassDark);
    ring.position.z = tz;
    tube.add(ring);
  }
  const finderGeo = new THREE.CylinderGeometry(0.032, 0.036, 0.46, 16);
  finderGeo.rotateX(Math.PI / 2);
  const finder = new THREE.Mesh(finderGeo, M.charcoal);
  finder.position.set(0, 0.145, 0.18);
  tube.add(finder);
  box(tube, 0.04, 0.05, 0.05, M.steel, 0, 0.125, 0.02, { cast: false });
  box(tube, 0.04, 0.05, 0.05, M.steel, 0, 0.125, 0.34, { cast: false });
  const focuserGeo = new THREE.CylinderGeometry(0.036, 0.036, 0.16, 16);
  focuserGeo.rotateX(Math.PI / 2);
  const focuser = new THREE.Mesh(focuserGeo, M.steel);
  focuser.position.z = -0.6;
  tube.add(focuser);
  const eyeGeo = new THREE.CylinderGeometry(0.027, 0.032, 0.13, 16);
  eyeGeo.rotateX(Math.PI / 2);
  const eye = new THREE.Mesh(eyeGeo, M.black);
  eye.position.z = -0.78;
  tube.add(eye);
  const cupGeo = new THREE.CylinderGeometry(0.042, 0.03, 0.05, 16);
  cupGeo.rotateX(Math.PI / 2);
  const cup = new THREE.Mesh(cupGeo, M.rubber);
  cup.position.z = -0.87;
  tube.add(cup);
  const eyepiece = new THREE.Object3D();
  eyepiece.name = "telescope-eyepiece";
  eyepiece.position.set(0, 0, -0.95);
  tube.add(eyepiece);
  ctx.world.box(TELESCOPE.x - 0.56, TELESCOPE.x + 0.56, TELESCOPE.z - 0.56, TELESCOPE.z + 0.56, F2, F2 + 1.58, "terrace telescope");
  batchRigidPart(tube);
  ctx.telescopes.push({ group: g, tube, eyepiece, x: TELESCOPE.x, z: TELESCOPE.z, floor: F2 });
}

function buildTerraceLounge(ctx: Ctx) {
  const M = ctx.mats;
  const y = F2 + 0.02;
  const L = LOUNGE;
  const rugMat = new THREE.MeshStandardMaterial({ map: textures.rug("#8a7a63", "#e6d8be", "#4a4032", 1), roughness: 1 });
  planeMesh(ctx.root, 3, 2.5, rugMat, L.rug.x, F2 + 0.036, L.rug.z, -Math.PI / 2);

  // Properly framed sky-lounge shade pergola: symmetric around sofa, chair, table & fire bowl
  const x0 = 2.82, x1 = 5.62, z0 = -2.35, z1 = 0.95, h = 2.52;
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  for (const x of [x0, x1]) for (const z of [z0, z1]) {
    box(ctx.root, 0.2, 0.08, 0.2, M.stoneDark, x, y + 0.04, z, { cast: false });
    box(ctx.root, 0.14, 0.12, 0.14, M.brassDark, x, y + 0.14, z, { cast: false });
    box(ctx.root, 0.1, h, 0.1, M.teak, x, y + h / 2, z);
    ctx.world.box(x - 0.1, x + 0.1, z - 0.1, z + 0.1, F2, y + h, "sky lounge post");
  }
  // Longitudinal side beams resting squarely on the 4 post heads
  for (const x of [x0, x1]) box(ctx.root, 0.11, 0.12, z1 - z0 + 0.48, M.teak, x, y + h + 0.03, cz);
  // Three transverse cross beams housed cleanly onto the side beams (middle beam directly over fire bowl)
  for (const z of [z0, L.fire.z, z1]) box(ctx.root, x1 - x0 + 0.44, 0.12, 0.1, M.teak, cx, y + h + 0.03, z);
  // Fifteen evenly spaced shade rafters spanning the whole pergola + recessed linen canopy shade over the fireplace lounge
  const slats = 15;
  for (let i = 0; i < slats; i++) {
    const sx = x0 - 0.1 + (i / (slats - 1)) * (x1 - x0 + 0.2);
    box(ctx.root, 0.05, 0.07, z1 - z0 + 0.52, M.teak, sx, y + h + 0.125, cz);
  }
  // Linen shade laid cleanly ON TOP of the rafter frame (rafter tops at y + h + 0.16),
  // so no cross beam or rafter cuts in between the fabric anymore — every support now
  // reads properly underneath the shade.
  const shadeMat = new THREE.MeshStandardMaterial({ color: 0xebe3d3, roughness: 0.95, side: THREE.DoubleSide });
  box(ctx.root, x1 - x0 - 0.06, 0.015, z1 - z0 + 0.06, shadeMat, cx, y + h + 0.2, cz, { cast: true });
  // slim teak batten trim pinning the shade edges down onto the frame
  for (const z of [cz - (z1 - z0) / 2, cz + (z1 - z0) / 2]) {
    box(ctx.root, x1 - x0 + 0.02, 0.03, 0.05, M.teak, cx, y + h + 0.185, z, { cast: false });
  }
  // Three pendant lanterns hung cleanly from the middle cross beam, centre lantern centred over the fireplace
  for (const x of [3.45, L.fire.x, 5.05]) pendantLantern(ctx, x, y + h - 0.03, L.fire.z, 0.26);
  pointLight(ctx.root, 0xffdaae, 4.4, 5.2, L.fire.x, y + 1.84, L.fire.z);
  festoon(ctx, new THREE.Vector3(5.88, F2 + 1.1, -4.25), new THREE.Vector3(5.88, F2 + 1.1, 1.15), 0.19, 11);
  // Planter tucked neatly beside the SW corner post, clear of the path
  pottedPlant(ctx, ctx.root, 2.46, y, 0.72, 0.92, M.terracotta, 2);
  ctx.world.box(2.28, 2.64, 0.54, 0.9, F2, F2 + 0.65, "lounge planter");

  // Both seating builders register their own accurately rotated colliders.
  sofa(ctx, ctx.root, L.sofa.x, y, L.sofa.z, L.sofa.ry, 2.3, 0.9, M.linenWhite, M.velvetOlive, 3);
  loungeChair(ctx, ctx.root, 5, y, L.table.z, Math.PI / 2, M.linenWhite, M.teak);
  // Coffee table shifted west so the fireplace hearth no longer sits inside the table
  // base — bowl, ember bed and rim now stand clear beside it, nothing in between.
  const tableX = 3.42;
  rbox(ctx.root, 0.8, 0.06, 0.56, M.stone, tableX, y + 0.4, L.table.z, 0.02);
  box(ctx.root, 0.66, 0.34, 0.42, M.teak, tableX, y + 0.2, L.table.z);
  ctx.world.box(tableX - 0.4, tableX + 0.4, L.table.z - 0.28, L.table.z + 0.28, F2, F2 + 0.46, "sky lounge table");
  // Fireplace hearth plinth, ember bed, brass fire bowl and wind-guard rim
  cyl(ctx.root, 0.19, 0.2, 0.02, M.stoneDark, L.fire.x, y + 0.44, L.fire.z, { seg: 28, cast: false });
  cyl(ctx.root, 0.15, 0.11, 0.08, M.brassDark, L.fire.x, y + 0.49, L.fire.z, { seg: 24 });
  cyl(ctx.root, 0.132, 0.132, 0.015, M.charcoal, L.fire.x, y + 0.525, L.fire.z, { seg: 20, cast: false });
  mesh(ctx.root, new THREE.TorusGeometry(0.15, 0.01, 8, 28), M.brass, L.fire.x, y + 0.532, L.fire.z, { rx: Math.PI / 2, cast: false });
  const flameMat = new THREE.MeshBasicMaterial({ color: 0xffa743, toneMapped: false });
  const flames = group(ctx.root, L.fire.x, y + 0.535, L.fire.z, 0, "brass fire bowl");
  for (let i = 0; i < 5; i++) {
    const a = i * 1.3;
    mesh(flames, new THREE.ConeGeometry(0.03 + (i % 2) * 0.01, 0.11 + (i % 3) * 0.03, 8), flameMat,
      Math.cos(a) * 0.05, 0.055, Math.sin(a) * 0.05, { cast: false, receive: false, rz: Math.sin(a) * 0.19 });
  }
  ctx.anim.push({ update(t) { flames.scale.y = 1 + Math.sin(t * 9) * 0.12 + Math.sin(t * 5.3) * 0.08; } });

  const tab = group(ctx.root, L.tablet.x, L.tablet.y, L.tablet.z, 0, "listening tablet");
  tab.rotation.x = -0.9;
  rbox(tab, 0.36, 0.24, 0.014, M.charcoal, 0, 0.12, 0, 0.012);
  planeMesh(tab, 0.33, 0.21, new THREE.MeshBasicMaterial({ map: listeningScreen(), toneMapped: false }), 0, 0.12, 0.0075);
  box(ctx.root, 0.2, 0.012, 0.13, M.charcoal, L.tablet.x, y + 0.435, L.tablet.z - 0.065, { cast: false });
  box(ctx.root, 0.14, 0.082, 0.008, M.charcoal, L.tablet.x, y + 0.477, L.tablet.z - 0.11, { rx: 0.37 });
}

export function buildLuxury(ctx: Ctx) {
  buildPhotos(ctx);
  buildHouseName(ctx);
  buildTelevisions(ctx);
  buildBalconyGardens(ctx);
  buildHouseLighting(ctx);
  buildGardenLighting(ctx);
  buildGarageLighting(ctx);
  buildLivingMirror(ctx);
  buildBedroomBalconies(ctx);
  buildBedroomBalconyRoofs(ctx);
  buildTerraceLounge(ctx);
  buildTerraceTelescope(ctx);
}

/* ------------------------------------------------------------------ */
/*  Brass signage                                                      */
/* ------------------------------------------------------------------ */

const signMats = new Map<string, THREE.MeshStandardMaterial>();

/**
 * Engraved brass lettering on a transparent ground. Registered as a "sign" so the
 * atmosphere rig can make it glow after dark and settle back to metal by day.
 */
export function brassSignMaterial(text: string, sub = "", wide = 2048) {
  const key = `${text}|${sub}|${wide}`;
  const hit = signMats.get(key);
  if (hit) return hit;
  const c = document.createElement("canvas");
  c.width = wide;
  c.height = sub ? 512 : 256;
  const g = c.getContext("2d")!;
  const h = c.height;
  const draw = (label: string, y: number, size: number, track: number) => {
    g.font = `600 ${size}px Georgia, "Times New Roman", serif`;
    g.textBaseline = "middle";
    const chars = [...label];
    const widths = chars.map((ch) => g.measureText(ch).width + track);
    const total = widths.reduce((a, b) => a + b, 0) - track;
    let x = (c.width - total) / 2;
    const grad = g.createLinearGradient(0, y - size * 0.6, 0, y + size * 0.6);
    grad.addColorStop(0, "#fff3d2");
    grad.addColorStop(0.42, "#e2bd7c");
    grad.addColorStop(0.55, "#b98f4c");
    grad.addColorStop(1, "#f4dfae");
    chars.forEach((ch, i) => {
      g.fillStyle = "rgba(28,20,10,0.55)";
      g.fillText(ch, x + 2.5, y + 3);
      g.fillStyle = grad;
      g.fillText(ch, x, y);
      x += widths[i];
    });
  };
  if (sub) {
    draw(text, h * 0.36, 190, 6);
    draw(sub, h * 0.74, 92, 26);
    g.strokeStyle = "rgba(226,189,124,0.75)";
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(c.width * 0.3, h * 0.55);
    g.lineTo(c.width * 0.7, h * 0.55);
    g.stroke();
  } else {
    draw(text, h * 0.52, 132, 12);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  const mat = new THREE.MeshStandardMaterial({
    map: tex,
    emissive: 0xffffff,
    emissiveMap: tex,
    emissiveIntensity: 1.2,
    transparent: true,
    roughness: 0.3,
    metalness: 0.65,
    envMapIntensity: 0.8,
    depthWrite: false,
  });
  mat.userData.sign = true;
  signMats.set(key, mat);
  return mat;
}

/** Vertical address plaque for the gate pier. */
export function gatePlaqueMaterial() {
  const key = "gate-plaque";
  const hit = signMats.get(key);
  if (hit) return hit;
  const c = document.createElement("canvas");
  c.width = 384;
  c.height = 512;
  const g = c.getContext("2d")!;
  g.strokeStyle = "rgba(226,189,124,0.85)";
  g.lineWidth = 5;
  g.strokeRect(22, 22, c.width - 44, c.height - 44);
  g.lineWidth = 2;
  g.strokeRect(36, 36, c.width - 72, c.height - 72);
  const grad = g.createLinearGradient(0, 90, 0, 420);
  grad.addColorStop(0, "#fff3d2");
  grad.addColorStop(0.5, "#dcb877");
  grad.addColorStop(1, "#f2dda9");
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillStyle = grad;
  g.font = '600 104px Georgia, serif';
  g.fillText("R & N's", c.width / 2, 176);
  g.font = '600 44px Georgia, serif';
  g.fillText("RESIDENCY", c.width / 2, 268);
  g.strokeStyle = "rgba(226,189,124,0.7)";
  g.lineWidth = 3;
  g.beginPath();
  g.moveTo(96, 320);
  g.lineTo(c.width - 96, 320);
  g.stroke();
  g.font = '500 30px Manrope, Arial, sans-serif';
  g.fillStyle = "rgba(240,222,186,0.9)";
  g.fillText("DIKU", c.width / 2, 368);
  g.font = '500 24px Manrope, Arial, sans-serif';
  g.fillText("PLOT 12", c.width / 2, 412);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.MeshStandardMaterial({
    map: tex,
    emissive: 0xffffff,
    emissiveMap: tex,
    emissiveIntensity: 1.1,
    transparent: true,
    roughness: 0.32,
    metalness: 0.6,
    depthWrite: false,
  });
  mat.userData.sign = true;
  signMats.set(key, mat);
  return mat;
}

/** The illuminated house name, high on the front parapet where the avenue sees it. */
function buildHouseName(ctx: Ctx) {
  const M = ctx.mats;
  const cx = hx(22);
  const zFace = hz(44) + 0.152;
  const y = F2 + 0.63;
  const w = 4.5;
  const h = 0.66;
  box(ctx.root, w + 0.16, h + 0.16, 0.05, M.stoneDark, cx, y, zFace + 0.01, { cast: false });
  box(ctx.root, w + 0.06, h + 0.06, 0.03, M.brassDark, cx, y, zFace + 0.04, { cast: false });
  box(ctx.root, w, h, 0.02, M.charcoal, cx, y, zFace + 0.055, { cast: false });
  planeMesh(ctx.root, w - 0.1, h - 0.08, brassSignMaterial("R & N's RESIDENCY"), cx, y, zFace + 0.07);
  // two hooded picture lights and a warm line under the panel
  for (const s of [-1, 1]) {
    cyl(ctx.root, 0.018, 0.018, 0.24, M.brassDark, cx + s * 1.35, y + h / 2 + 0.2, zFace + 0.12, { rx: Math.PI / 2, seg: 10, cast: false });
    const hood = mesh(ctx.root, new THREE.CylinderGeometry(0.055, 0.075, 0.2, 16, 1, true), M.brassDark, cx + s * 1.35, y + h / 2 + 0.17, zFace + 0.24, { rx: 0.9, cast: false });
    hood.receiveShadow = false;
    box(ctx.root, 0.1, 0.012, 0.05, materialCache.ledWarm, cx + s * 1.35, y + h / 2 + 0.12, zFace + 0.26, { cast: false, receive: false });
  }
  box(ctx.root, w - 0.2, 0.014, 0.03, materialCache.ledWarm, cx, y - h / 2 - 0.1, zFace + 0.05, { cast: false, receive: false });
}

/* ------------------------------------------------------------------ */
/*  Televisions                                                        */
/* ------------------------------------------------------------------ */

const tvMats = new Map<number, THREE.MeshStandardMaterial>();
function tvMaterial(kind: number) {
  const hit = tvMats.get(kind);
  if (hit) return hit;
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 288;
  const g = c.getContext("2d")!;
  const pal = PALS[kind % PALS.length];
  const grd = g.createLinearGradient(0, 0, 0, c.height);
  grd.addColorStop(0, pal[0]);
  grd.addColorStop(0.55, pal[1]);
  grd.addColorStop(1, pal[2]);
  g.fillStyle = grd;
  g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = pal[3];
  g.beginPath();
  g.arc(c.width * 0.7, c.height * 0.4, 30, 0, TAU);
  g.fill();
  for (let l = 0; l < 3; l++) {
    g.fillStyle = pal[4 + l];
    g.beginPath();
    g.moveTo(0, c.height);
    g.lineTo(0, c.height * (0.6 + l * 0.11));
    for (let x = 0; x <= c.width; x += 40) g.lineTo(x, c.height * (0.6 + l * 0.11) + Math.sin(x * 0.02 + l) * 14);
    g.lineTo(c.width, c.height);
    g.fill();
  }
  g.fillStyle = "rgba(255,255,255,0.82)";
  g.font = "600 17px Manrope, Arial, sans-serif";
  g.fillText("DIKU TV", 20, 32);
  g.font = "500 13px Manrope, Arial, sans-serif";
  g.fillStyle = "rgba(255,255,255,0.6)";
  g.fillText(["Nature · 4K", "Cinema", "Live · Cricket", "Evening News"][kind % 4], 20, 54);
  g.fillStyle = "rgba(0,0,0,0.35)";
  g.fillRect(0, c.height - 26, c.width, 26);
  g.fillStyle = "rgba(255,255,255,0.5)";
  g.fillRect(20, c.height - 15, c.width * 0.42, 3);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.MeshStandardMaterial({
    map: tex,
    emissive: 0xffffff,
    emissiveMap: tex,
    emissiveIntensity: 0.62,
    roughness: 0.22,
    metalness: 0.15,
    envMapIntensity: 0.5,
  });
  mat.userData.sign = true;
  tvMats.set(kind, mat);
  return mat;
}

/**
 * Flush wall-mounted television with a full steel VESA mounting plate, twin
 * vertical rails, horizontal spacer arms, corner bolts, slim vertical cable
 * conduit, subtle warm bias LED backlight, and an optional wall-anchored shelf.
 * `(x, y, z)` is the exact point on the finished wall face behind the mount.
 */
function television(
  ctx: Ctx,
  x: number,
  y: number,
  z: number,
  yaw: number,
  w: number,
  h: number,
  kind: number,
  shelf = true,
) {
  const M = ctx.mats;
  const g = group(ctx.root, x, y, z, yaw);
  // 1) Flush steel wall-mount backplate anchored flat to the wall face (z = 0)
  const plateW = Math.min(0.46, w * 0.52);
  const plateH = Math.min(0.26, h * 0.48);
  box(g, plateW, plateH, 0.018, M.iron, 0, 0, 0.009, { cast: false });
  for (const sxr of [-1, 1]) {
    for (const syr of [-1, 1]) {
      cyl(g, 0.011, 0.011, 0.014, M.steel, sxr * (plateW / 2 - 0.035), syr * (plateH / 2 - 0.035), 0.019, { rx: Math.PI / 2, seg: 8, cast: false });
    }
    // 2) Heavy vertical VESA steel bracket rails + horizontal arms supporting the TV chassis
    box(g, 0.032, Math.min(0.38, h * 0.68), 0.022, M.charcoal, sxr * (plateW * 0.36), 0, 0.031, { cast: false });
    box(g, 0.04, 0.04, 0.038, M.steel, sxr * (plateW * 0.36), 0, 0.032, { cast: false });
  }
  // 3) Warm bias halo strip softly mounted behind the chassis
  box(g, w * 0.88, h * 0.82, 0.006, materialCache.ledWarm, 0, 0, 0.043, { cast: false, receive: false });
  // 4) Ultra-slim flat TV bezel & glowing display resting squarely on the steel rails
  rbox(g, w + 0.036, h + 0.036, 0.034, M.black, 0, 0, 0.062, 0.008, { cast: true });
  planeMesh(g, w, h, tvMaterial(kind), 0, 0, 0.0805);
  box(g, 0.032, 0.006, 0.006, materialCache.ledWarm, w / 2 - 0.06, -h / 2 - 0.012, 0.08, { cast: false, receive: false });
  if (shelf) {
    const sy = -h / 2 - 0.25;
    // Concealed cable conduit connecting mount straight down into the shelf
    box(g, 0.045, Math.abs(sy) - 0.02, 0.016, M.plasterBright, 0, sy / 2, 0.008, { cast: false });
    // Floating walnut media shelf anchored squarely into the wall face (z = 0)
    rbox(g, w * 0.9, 0.046, 0.22, M.walnut, 0, sy, 0.11, 0.012, { cast: true });
    for (const s of [-1, 1]) {
      box(g, 0.022, 0.11, 0.016, M.brassDark, s * w * 0.34, sy - 0.065, 0.008, { cast: false });
      box(g, 0.022, 0.018, 0.16, M.brassDark, s * w * 0.34, sy - 0.028, 0.08, { cast: false });
    }
    // Slim streaming set-top box & accent planter
    rbox(g, 0.24, 0.042, 0.13, M.charcoal, -w * 0.2, sy + 0.044, 0.1, 0.012, { cast: false });
    box(g, 0.045, 0.005, 0.005, materialCache.ledCool, -w * 0.2, sy + 0.066, 0.165, { cast: false, receive: false });
    cyl(g, 0.045, 0.055, 0.1, M.stoneDark, w * 0.28, sy + 0.072, 0.11, { seg: 14, cast: false });
    ball(g, 0.055, M.leafLight, w * 0.28, sy + 0.15, 0.11, { sy: 0.8, seg: 10, cast: false });
  } else {
    // Neat slim vertical conduit running straight down into a brushed wall socket box
    const drop = 0.34;
    box(g, 0.032, drop, 0.014, M.charcoal, 0, -h / 2 - drop / 2, 0.007, { cast: false });
    box(g, 0.075, 0.075, 0.018, M.brassDark, 0, -h / 2 - drop, 0.009, { cast: false });
  }
  return g;
}

function buildTelevisions(ctx: Ctx) {
  // All TVs are mounted straight and flush against exact finished wall faces — ZERO tilting in air!
  // Bedroom south walls inner face: hz(16) - 0.09 = -7.1004, facing north (yaw = Math.PI)
  const bedWallZ = hz(16) - 0.09;
  for (const base of [GY, F1]) {
    // The wizard bedroom has no television.
    if (base === GY) television(ctx, -2.56, base + 1.52, bedWallZ, Math.PI, 1.04, 0.58, 0, true);
    // Bedroom 2 & 4 (east rooms): centered neatly between door D6/D12 and east wardrobe
    television(ctx, 4.73, base + 1.52, bedWallZ, Math.PI, 0.98, 0.56, base === GY ? 1 : 3, true);
  }
  // Study / Lounge: flush on east wall face hx(25) - 0.09 = 1.434, centered above the writing desk
  television(ctx, hx(25) - 0.09, F1 + 1.66, -7.8, -Math.PI / 2, 0.84, 0.48, 4, false);
  // Kitchen: flush on the east wall backsplash surface (5.908) between window and upper cabinets
  television(ctx, 5.908, GY + 1.62, -1.08, -Math.PI / 2, 0.64, 0.36, 5, false);
}

/* ------------------------------------------------------------------ */
/*  Balcony planting: climbers, roses, festoons                        */
/* ------------------------------------------------------------------ */

const petalMats = new Map<number, THREE.MeshStandardMaterial>();
function petal(col: number) {
  let m = petalMats.get(col);
  if (!m) {
    m = new THREE.MeshStandardMaterial({ color: col, roughness: 0.78, envMapIntensity: 0.3 });
    petalMats.set(col, m);
  }
  return m;
}
const ROSE = [0xb8324a, 0xe7a5b1, 0xf3ecdf, 0xf2b02c, 0x9483c9];

/** A leafy run with roses along an arbitrary straight line, sagging in the middle. */
function vine(ctx: Ctx, a: THREE.Vector3, b: THREE.Vector3, sag: number, seed: number, density = 14, blooms = 8) {
  const M = ctx.mats;
  const rnd = makeRng(seed);
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i <= 10; i++) {
    const t = i / 10;
    const p = a.clone().lerp(b, t);
    p.y -= Math.sin(t * Math.PI) * sag;
    pts.push(p);
  }
  const curve = new THREE.CatmullRomCurve3(pts);
  const stem = new THREE.Mesh(new THREE.TubeGeometry(curve, 26, 0.012, 5, false), M.bark);
  stem.castShadow = false;
  ctx.root.add(stem);
  for (let i = 0; i < density; i++) {
    const p = curve.getPoint((i + 0.5) / density);
    const leaf = ball(ctx.root, 0.075 + rnd() * 0.045, i % 3 ? M.leaf : M.leafLight, p.x + (rnd() - 0.5) * 0.09, p.y - 0.04 - rnd() * 0.06, p.z + (rnd() - 0.5) * 0.09, {
      sx: 1.15,
      sy: 0.5,
      sz: 0.85,
      seg: 8,
      cast: false,
    });
    leaf.rotation.set(rnd() * 0.6, rnd() * TAU, rnd() * 0.6);
  }
  for (let i = 0; i < blooms; i++) {
    const p = curve.getPoint((i + 0.35) / blooms);
    const col = ROSE[Math.floor(rnd() * ROSE.length)];
    ball(ctx.root, 0.045, petal(col), p.x + (rnd() - 0.5) * 0.07, p.y - 0.02, p.z + (rnd() - 0.5) * 0.07, { seg: 8, cast: false });
    ball(ctx.root, 0.026, petal(0xfff0d8), p.x + (rnd() - 0.5) * 0.05, p.y + 0.03, p.z + (rnd() - 0.5) * 0.05, { seg: 6, cast: false });
  }
}

/** Warm festoon bulbs on a visible cable. */
function festoon(ctx: Ctx, a: THREE.Vector3, b: THREE.Vector3, sag: number, count: number) {
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i <= 10; i++) {
    const t = i / 10;
    const p = a.clone().lerp(b, t);
    p.y -= Math.sin(t * Math.PI) * sag;
    pts.push(p);
  }
  const curve = new THREE.CatmullRomCurve3(pts);
  const cable = new THREE.Mesh(new THREE.TubeGeometry(curve, 24, 0.006, 5, false), materialCache.trim);
  cable.castShadow = false;
  ctx.root.add(cable);
  for (let i = 1; i <= count; i++) {
    const p = curve.getPoint(i / (count + 1));
    cyl(ctx.root, 0.012, 0.014, 0.028, materialCache.brassDark, p.x, p.y - 0.016, p.z, { seg: 8, cast: false });
    ball(ctx.root, 0.03, materialCache.bulb, p.x, p.y - 0.05, p.z, { seg: 10, cast: false, receive: false });
  }
}

/** Rose climber spiralling up a post. */
function climber(ctx: Ctx, x: number, y0: number, y1: number, z: number, seed: number) {
  const M = ctx.mats;
  const rnd = makeRng(seed);
  const turns = 3.2;
  const steps = 22;
  for (let i = 0; i < steps; i++) {
    const t = i / (steps - 1);
    const a = t * turns * TAU;
    const px = x + Math.cos(a) * 0.075;
    const pz = z + Math.sin(a) * 0.075;
    const py = y0 + t * (y1 - y0);
    ball(ctx.root, 0.06 + rnd() * 0.03, i % 3 ? M.leaf : M.leafLight, px, py, pz, { sx: 1.2, sy: 0.55, sz: 0.9, seg: 7, cast: false });
    if (i % 3 === 1) {
      ball(ctx.root, 0.042, petal(ROSE[Math.floor(rnd() * 3)]), px * 1.0, py + 0.05, pz, { seg: 8, cast: false });
    }
  }
}

/** Hanging pot on a brass hook. */
function hangingPot(ctx: Ctx, x: number, y: number, z: number, seed: number) {
  const M = ctx.mats;
  const rnd = makeRng(seed);
  cyl(ctx.root, 0.006, 0.006, 0.2, M.brassDark, x, y - 0.1, z, { seg: 6, cast: false });
  cyl(ctx.root, 0.11, 0.085, 0.14, M.terracotta, x, y - 0.27, z, { seg: 16 });
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * TAU;
    ball(ctx.root, 0.06, i % 2 ? M.leaf : M.leafLight, x + Math.cos(a) * 0.08, y - 0.2, z + Math.sin(a) * 0.08, { sy: 0.7, seg: 7, cast: false });
    ball(ctx.root, 0.032, petal(ROSE[i % ROSE.length]), x + Math.cos(a) * 0.11, y - 0.24 - rnd() * 0.05, z + Math.sin(a) * 0.11, { seg: 6, cast: false });
  }
  for (let i = 0; i < 5; i++) {
    const a = rnd() * TAU;
    ball(ctx.root, 0.045, M.leaf, x + Math.cos(a) * 0.09, y - 0.34 - i * 0.05, z + Math.sin(a) * 0.09, { sy: 0.7, seg: 6, cast: false });
  }
}

function buildBalconyGardens(ctx: Ctx) {
  const M = ctx.mats;
  const z0 = hz(2);
  const z1 = hz(12);
  for (const s of [-1, 1] as const) {
    const edge = s * hx(45);
    const rx = edge - s * 0.06;
    const wallOut = s * (hx(40) + 0.15);
    // vines spilling over the outer handrail and along both returns
    vine(ctx, new THREE.Vector3(rx, F1 + 1.08, z0 + 0.2), new THREE.Vector3(rx, F1 + 1.08, z1 - 0.2), 0.16, s > 0 ? 11 : 22, 26, 16);
    vine(ctx, new THREE.Vector3(wallOut, F1 + 1.08, z0 + 0.06), new THREE.Vector3(edge, F1 + 1.08, z0 + 0.06), 0.1, s > 0 ? 33 : 44, 10, 6);
    vine(ctx, new THREE.Vector3(wallOut, F1 + 1.08, z1 - 0.06), new THREE.Vector3(edge, F1 + 1.08, z1 - 0.06), 0.1, s > 0 ? 55 : 66, 10, 6);
    // climbers up the corner posts
    climber(ctx, rx, F1 + 0.1, F1 + 1.02, z0 + 0.06, s > 0 ? 7 : 8);
    climber(ctx, rx, F1 + 0.1, F1 + 1.02, z1 - 0.06, s > 0 ? 9 : 10);
    // festoon between the house wall and the rail head
    // High overhead festoons safely above head height, anchored to the wall & corner brass posts
    festoon(ctx, new THREE.Vector3(wallOut, F1 + 2.48, z0 + 0.08), new THREE.Vector3(rx, F1 + 2.28, z0 + 0.08), 0.14, 4);
    festoon(ctx, new THREE.Vector3(wallOut, F1 + 2.48, z1 - 0.08), new THREE.Vector3(rx, F1 + 2.28, z1 - 0.08), 0.14, 4);
    // Slim brass corner light posts carry the overhead festoon cleanly above head height
    for (const pz of [z0 + 0.06, z1 - 0.06]) {
      cyl(ctx.root, 0.018, 0.022, 1.25, M.brassDark, rx, F1 + 1.67, pz, { seg: 10, cast: false });
      ball(ctx.root, 0.03, M.brass, rx, F1 + 2.31, pz, { seg: 10, cast: false });
    }
    // Hanging flower pots neatly mounted on the OUTSIDE face of the outer rail so walking inside stays wide open
    for (const pz of [z0 + 0.85, (z0 + z1) / 2, z1 - 0.85]) hangingPot(ctx, rx + s * 0.14, F1 + 1.05, pz, Math.round(pz * 31) + s);
    // Floor lanterns tucked cleanly against the house wall at the OUTER ends (never in front of the sliding door!)
    for (const lz of [z0 + 0.25, z1 - 0.25]) lantern(ctx, wallOut + s * 0.18, F1 + 0.015, lz, 0.82);
    // Rose bowls tucked neatly in the outer rail corners beside each chair, leaving center lawn totally clear
    const bowlX = rx - s * 0.45;
    for (const bz of [z0 + 0.26, z1 - 0.26]) {
      cyl(ctx.root, 0.14, 0.11, 0.15, M.stoneDark, bowlX, F1 + 0.095, bz, { seg: 16 });
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * TAU;
        ball(ctx.root, 0.048, i % 2 ? M.leaf : M.leafLight, bowlX + Math.cos(a) * 0.085, F1 + 0.19, bz + Math.sin(a) * 0.085, { sy: 0.7, seg: 7, cast: false });
        ball(ctx.root, 0.032, petal(ROSE[i % ROSE.length]), bowlX + Math.cos(a) * 0.1, F1 + 0.23, bz + Math.sin(a) * 0.1, { seg: 7, cast: false });
      }
    }
  }

  /* front balcony over the porch — wide clear middle walkway straight to the glass rail */
  const railZ = hz(44) + 0.06;
  const rx0 = hx(18) - 0.05;
  const rx1 = hx(26) + 0.05;
  const y = F1 + 1.08;
  vine(ctx, new THREE.Vector3(rx0 + 0.1, y, railZ), new THREE.Vector3(rx1 - 0.1, y, railZ), 0.16, 77, 24, 15);
  vine(ctx, new THREE.Vector3(rx0 + 0.1, y - 0.02, railZ + 0.05), new THREE.Vector3(rx1 - 0.1, y - 0.02, railZ + 0.05), 0.22, 88, 18, 10);
  climber(ctx, rx0 + 0.03, F1 + 0.1, F1 + 1.02, railZ, 91);
  climber(ctx, rx1 - 0.03, F1 + 0.1, F1 + 1.02, railZ, 92);
  // Festoon raised cleanly overhead between the balcony side walls
  festoon(ctx, new THREE.Vector3(rx0 + 0.12, F1 + 2.55, hz(36) + 0.24), new THREE.Vector3(rx1 - 0.12, F1 + 2.55, hz(36) + 0.24), 0.22, 9);
  // Hanging pots mounted on the OUTSIDE edge of the front glass rail
  for (const px of [rx0 + 0.55, rx1 - 0.55]) hangingPot(ctx, px, y, railZ + 0.14, Math.round(px * 41));
  // Two rose urns tucked neatly against the far side jamb walls (leaving central opening completely wide clear!)
  for (const px of [-0.4, 1.62]) {
    cyl(ctx.root, 0.12, 0.095, 0.2, M.brassDark, px, F1 + 0.12, hz(36) + 0.36, { seg: 18 });
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU;
      ball(ctx.root, 0.048, i % 2 ? M.leaf : M.leafLight, px + Math.cos(a) * 0.085, F1 + 0.26, hz(36) + 0.36 + Math.sin(a) * 0.085, { sy: 0.75, seg: 7, cast: false });
      ball(ctx.root, 0.032, petal(ROSE[i % ROSE.length]), px + Math.cos(a) * 0.1, F1 + 0.31, hz(36) + 0.36 + Math.sin(a) * 0.1, { seg: 7, cast: false });
    }
    // Corner floor lanterns neatly beside the balcony chairs
    lantern(ctx, px, F1 + 0.015, 0.12, 0.85);
  }
}
