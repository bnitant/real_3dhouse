import * as THREE from "three";
import { F1, WALL_H, hx, hz } from "./core";
import type { Ctx } from "./context";
import { buildBath, buildBedroom } from "./roomsGround";
import {
  balconyChair,
  closedDrape,
  diningChair,
  pottedPlant,
  rug,
  sideboard,
  sofa,
  vase,
} from "./furniture";
import { coveRing, downlight, finishFloor, framedArt, ringPendant } from "./finishes";
import { TAU, ball, box, cyl, group, makeRng, materialCache, mesh, planeMesh, pointLight, rbox, textures } from "./lib";
import { buildWizardBedroom } from "./wizardBedroom";

const X = hx;
const Z = hz;
const B = F1;
const C = B + WALL_H;

/* ------------------------------------------------------------------ */
/*  Neon screen texture for the gaming room                            */
/* ------------------------------------------------------------------ */

function neonTexture(kind: "game" | "monitor"): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = kind === "game" ? 1024 : 512;
  c.height = kind === "game" ? 576 : 320;
  const ctx = c.getContext("2d")!;
  const w = c.width;
  const h = c.height;
  const rnd = makeRng(kind === "game" ? 71 : 72);
  const bg = ctx.createLinearGradient(0, 0, w, h);
  if (kind === "game") {
    bg.addColorStop(0, "#08061a");
    bg.addColorStop(0.45, "#2b1552");
    bg.addColorStop(0.72, "#b3366f");
    bg.addColorStop(1, "#1b1030");
  } else {
    bg.addColorStop(0, "#08151a");
    bg.addColorStop(0.5, "#0d2a33");
    bg.addColorStop(1, "#1c2440");
  }
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);
  // sun/moon disc
  ctx.fillStyle = kind === "game" ? "rgba(255,180,120,0.9)" : "rgba(120,240,240,0.8)";
  ctx.beginPath();
  ctx.arc(w * 0.7, h * 0.36, h * 0.17, 0, TAU);
  ctx.fill();
  // perspective grid
  ctx.strokeStyle = kind === "game" ? "rgba(255,110,200,0.65)" : "rgba(80,230,230,0.55)";
  ctx.lineWidth = kind === "game" ? 2 : 1.5;
  for (let i = -12; i <= 12; i++) {
    ctx.beginPath();
    ctx.moveTo(w / 2 + i * 12, h * 0.56);
    ctx.lineTo(w / 2 + i * 150, h);
    ctx.stroke();
  }
  for (let i = 0; i < 10; i++) {
    const y = h * 0.58 + Math.pow(i / 10, 2.1) * h * 0.42;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
  }
  // silhouetted hills / city
  ctx.fillStyle = "rgba(5,4,12,0.92)";
  ctx.beginPath();
  ctx.moveTo(0, h);
  ctx.lineTo(0, h * 0.6);
  for (let x = 0; x <= w; x += 42) ctx.lineTo(x, h * 0.58 + rnd() * h * 0.12);
  ctx.lineTo(w, h);
  ctx.fill();
  // stylised sports car silhouette for the game screen
  if (kind === "game") {
    ctx.fillStyle = "#0a0a10";
    ctx.beginPath();
    ctx.moveTo(w * 0.22, h * 0.86);
    ctx.lineTo(w * 0.28, h * 0.77);
    ctx.lineTo(w * 0.4, h * 0.73);
    ctx.lineTo(w * 0.5, h * 0.66);
    ctx.lineTo(w * 0.62, h * 0.66);
    ctx.lineTo(w * 0.72, h * 0.76);
    ctx.lineTo(w * 0.8, h * 0.79);
    ctx.lineTo(w * 0.84, h * 0.86);
    ctx.lineTo(w * 0.74, h * 0.87);
    ctx.lineTo(w * 0.3, h * 0.87);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "#b3204a";
    ctx.fillRect(w * 0.32, h * 0.79, w * 0.46, h * 0.045);
    ctx.fillStyle = "#0d0d12";
    for (const wx of [0.32, 0.72]) {
      ctx.beginPath();
      ctx.arc(w * wx, h * 0.86, h * 0.065, 0, TAU);
      ctx.fill();
    }
    ctx.fillStyle = "#fff0c9";
    ctx.fillRect(w * 0.23, h * 0.81, w * 0.055, h * 0.022);
    ctx.fillRect(w * 0.8, h * 0.81, w * 0.045, h * 0.022);
    ctx.font = "600 34px Georgia, serif";
    ctx.fillStyle = "#ffe9f2";
    ctx.fillText("MIDNIGHT  RUN", 60, 94);
    ctx.font = "16px Arial, sans-serif";
    ctx.fillStyle = "rgba(255,225,240,0.7)";
    ctx.fillText("CHAPTER II  ·  NEON DISTRICT", 62, 124);
  } else {
    ctx.font = "600 24px Arial, sans-serif";
    ctx.fillStyle = "#c8fbff";
    ctx.fillText(kind === "monitor" ? "NIGHT OPS // 04" : "GAME", 28, 44);
    ctx.fillStyle = "rgba(190,250,255,0.65)";
    for (let i = 0; i < 6; i++) ctx.fillRect(28, 70 + i * 26, 120 + rnd() * 220, 7);
    // minimap
    ctx.strokeStyle = "rgba(120,230,255,0.8)";
    ctx.strokeRect(w - 150, h - 140, 118, 104);
    ctx.fillStyle = "rgba(255,90,170,0.85)";
    ctx.fillRect(w - 120, h - 100, 8, 8);
    ctx.fillRect(w - 90, h - 70, 8, 8);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/* ================================================================== */
/*  Upper hall and stair gallery                                       */
/* ================================================================== */

function buildUpperHall(ctx: Ctx) {
  const M = ctx.mats;
  finishFloor(ctx, -5.946, 4.1772, -6.9204, -4.662, B, "oakPale");
  // long runner in the passage
  rug(ctx, -0.9, B + 0.02, -5.79, 7.1, 1.08, 1, ["#b1a48f", "#e3d7c6", "#5d5549"]);
  // two large works on the passage wall
  framedArt(ctx, ctx.root, -2.12, B + 1.86, Z(16) + 0.096, 1.5, 0.98, 0, "south");
  framedArt(ctx, ctx.root, 1.68, B + 1.82, Z(16) + 0.096, 0.78, 1.02, 2, "south");
  // runner along the gallery at first floor
  rug(ctx, -0.02, B + 0.02, (hz(25) + hz(36)) / 2 - 0.15, 0.72, 2.5, 2, ["#45413a", "#bba78d", "#262421"]);
  // Relocated library console east of the theatre door so the full-width top-of-stairs landing is unobstructed
  sideboard(ctx, ctx.root, -1.83, B, Z(24) - 0.27, 1.4, 0.34, 0.7, M.walnut, M.fluted, 0);
  vase(ctx, ctx.root, -2.32, B + 0.835, Z(24) - 0.25, 0.2, M.stoneDark);
  // sconces and ceiling
  for (const sx of [-4.1, -1.9, 0.9, 3.3]) downlight(ctx, ctx.root, sx, C, -5.8, 0.06);
  for (const sx of [-4.1, 3.3]) {
    downlight(ctx, ctx.root, sx, C, -5.15, 0.06);
    downlight(ctx, ctx.root, sx, C, -6.45, 0.06);
  }
  // light wash at the stair gallery
  downlight(ctx, ctx.root, -0.2, C, (hz(25) + hz(36)) / 2, 0.065);
  downlight(ctx, ctx.root, 0.7, C, -4.2, 0.06);
  downlight(ctx, ctx.root, 0.4, C, -1.2, 0.06);
  ringPendant(ctx, ctx.root, -0.25, C, -5.65, C - 0.5, 0.18, M.brass);
  // a slim console on the gallery wall could block the fire egress, so keep it clear
  pointLight(ctx.root, 0xffd3a6, 8.5, 7.0, -0.6, C - 0.55, -5.7);
  // backlit art light for the large work
  box(ctx.root, 1.5, 0.02, 0.07, materialCache.ledWarm, -2.12, B + 2.4, Z(16) + 0.17, { cast: false, receive: false });
}

/* ================================================================== */
/*  Reading lounge / study                                             */
/* ================================================================== */

function buildLounge(ctx: Ctx) {
  const M = ctx.mats;
  const xW = -1.434;
  const xE = 1.434;
  const zN = -9.3588;
  const zS = -7.1004;
  finishFloor(ctx, xW, xE, zN, zS, B, "oakWarm");
  coveRing(ctx, ctx.root, xW + 0.06, xE - 0.06, zN + 0.06, zS - 0.06, C, materialCache.ledWarm);
  box(ctx.root, xE - xW - 0.5, 0.035, Math.abs(zS - zN) - 0.5, M.plasterBright, 0, C - 0.065, (zN + zS) / 2, { cast: false });
  rug(ctx, -0.3, B + 0.02, -8.0, 1.9, 1.35, 1, ["#8b6f52", "#e3d4be", "#3f382f"]);
  // Two-seat sofa on the north-west wall facing the open entrance arch (O5)
  const sofaX = -0.58;
  sofa(ctx, ctx.root, sofaX, B, -8.95, Math.PI, 1.44, 0.78, M.velvetCream, M.velvetOlive, 2);
  // Extra camel velvet cushion on the left side when walking in from the arch
  rbox(ctx.root, 0.4, 0.38, 0.13, M.velvetCamel, sofaX - 0.38, B + 0.8, -9.0, 0.075, { rx: -0.2, ry: -0.16, cast: false });
  // Slim bookcase along the south-west wall, clear of both sofa and entry arch
  const shelfZ = -7.75;
  const shelf = group(ctx.root, -1.3, B, shelfZ);
  const shelfW = 0.24;
  const shelfD = 1.04;
  box(shelf, 0.035, 2.3, shelfD, M.walnutDark, -shelfW / 2 + 0.02, 1.15, 0, { cast: false });
  for (const zz of [-shelfD / 2 + 0.02, shelfD / 2 - 0.02]) box(shelf, shelfW, 2.3, 0.035, M.walnutDark, 0, 1.15, zz, { cast: false });
  const rnd = makeRng(44);
  const bookCols = [M.olive, M.linen, M.terracotta, M.linenLight, M.brass, M.velvetCamel, M.velvetOlive, M.rust];
  for (let i = 0; i < 6; i++) {
    const y = 0.08 + i * 0.39;
    box(shelf, shelfW, 0.035, shelfD, M.walnutDark, 0, y, 0, { cast: false });
    let z = -shelfD / 2 + 0.09;
    let n = 0;
    while (z < shelfD / 2 - 0.13) {
      if (rnd() > 0.14) {
        const bw = 0.028 + rnd() * 0.04;
        const bh = 0.19 + rnd() * 0.11;
        box(shelf, shelfW - 0.11, bh, bw, bookCols[Math.floor(rnd() * bookCols.length)], -0.01, y + 0.018 + bh / 2, z + bw / 2, { cast: false });
        z += bw + 0.006;
        n++;
      } else {
        z += 0.13;
        if (n % 3 === 0) ball(shelf, 0.055, M.stoneDark, 0, y + 0.075, z - 0.06, { sx: 1, sy: 1.15, sz: 1, cast: false, seg: 10 });
      }
    }
  }
  ctx.world.box(-1.43, -1.16, shelfZ - 0.54, shelfZ + 0.54, B, B + 2.32, "bookcase");
  // Writing desk moved south along the east wall so the chair pulls out into >1.5m of clear room
  const deskZ = -7.8;
  box(ctx.root, 0.48, 0.05, 1.06, M.walnut, 1.18, B + 0.76, deskZ, { cast: true });
  for (const s of [-1, 1]) {
    box(ctx.root, 0.05, 0.72, 0.05, M.brassDark, 0.98, B + 0.38, deskZ + s * 0.47, { cast: false });
    box(ctx.root, 0.05, 0.72, 0.05, M.brassDark, 1.38, B + 0.38, deskZ + s * 0.47, { cast: false });
  }
  box(ctx.root, 0.44, 0.13, 0.96, M.walnutDark, 1.18, B + 0.67, deskZ, { cast: false });
  ctx.world.box(0.92, 1.43, deskZ - 0.55, deskZ + 0.55, B, B + 0.8, "desk");
  const laptop = group(ctx.root, 1.12, B + 0.8, deskZ - 0.04, -Math.PI / 2);
  box(laptop, 0.34, 0.015, 0.24, M.steel, 0, 0, 0, { cast: false });
  box(laptop, 0.34, 0.22, 0.012, M.charcoal, 0, 0.11, -0.118, { rx: -0.22, cast: false });
  box(laptop, 0.31, 0.17, 0.004, materialCache.ledCool, 0, 0.125, -0.102, { rx: -0.22, cast: false, receive: false });
  cyl(ctx.root, 0.07, 0.09, 0.025, M.brassDark, 1.26, B + 0.805, deskZ + 0.38, { seg: 20 });
  cyl(ctx.root, 0.014, 0.014, 0.32, M.brass, 1.26, B + 0.97, deskZ + 0.38, { seg: 10 });
  cyl(ctx.root, 0.13, 0.1, 0.18, M.linenLight, 1.26, B + 1.18, deskZ + 0.38, { seg: 22, cast: false, receive: false });
  ball(ctx.root, 0.04, M.bulb, 1.26, B + 1.14, deskZ + 0.38, { cast: false });
  cylinderBooks(ctx, 1.18, B + 0.79, deskZ - 0.38);
  // Chair stands completely clear in front of the desk with 1.5+ m room west & north to walk around
  const chair = diningChair(ctx, ctx.root, 0.62, B, deskZ, -Math.PI / 2, M.leatherCognac, M.charcoal);
  chair.scale.set(1.06, 1.05, 1.06);
  ctx.world.box(0.41, 0.83, deskZ - 0.22, deskZ + 0.22, B, B + 0.95, "desk chair");
  // Floor lamp neatly tucked in the empty north-east corner lighting both sofa & desk
  const lampGroup = group(ctx.root, 1.12, B, -9.04);
  cyl(lampGroup, 0.15, 0.17, 0.025, M.brassDark, 0, 0.012, 0, { seg: 20 });
  cyl(lampGroup, 0.014, 0.014, 1.5, M.brass, 0, 0.75, 0, { seg: 10 });
  cyl(lampGroup, 0.22, 0.15, 0.28, M.linenLight, 0, 1.56, 0, { seg: 22, cast: false, receive: false });
  ball(lampGroup, 0.05, M.bulb, 0, 1.46, 0, { cast: false });
  ctx.world.box(0.95, 1.29, -9.21, -8.87, B, B + 1.7, "floor lamp");
  for (const [px, pz] of [
    [-0.9, -8.7],
    [0.7, -8.5],
    [-0.2, -7.5],
  ] as [number, number][]) downlight(ctx, ctx.root, px, C, pz, 0.06);
  pointLight(ctx.root, 0xffd0a0, 7.5, 5.0, -0.1, C - 0.45, -8.2);
}

function cylinderBooks(ctx: Ctx, x: number, y: number, z: number) {
  const g = group(ctx.root, x, y, z);
  const mats = [ctx.mats.linen, ctx.mats.olive, ctx.mats.terracotta];
  for (let i = 0; i < 3; i++) box(g, 0.3 - i * 0.03, 0.028, 0.22, mats[i], 0, 0.014 + i * 0.028, 0, { ry: i * 0.2, cast: false });
  return g;
}

/* ================================================================== */
/*  Laundry & store                                                    */
/* ================================================================== */

function frontLoader(ctx: Ctx, x: number, y: number, z: number, machineMat: THREE.Material = ctx.mats.whitePlastic) {
  rbox(ctx.root, 0.6, 0.82, 0.6, machineMat, x, y + 0.41, z, 0.025);
  const door = cyl(ctx.root, 0.21, 0.21, 0.035, ctx.mats.charcoal, x, y + 0.45, z + 0.31, { rx: Math.PI / 2, seg: 30 });
  door.castShadow = false;
  const glass = cyl(ctx.root, 0.15, 0.15, 0.04, ctx.mats.glassDark, x, y + 0.45, z + 0.325, { rx: Math.PI / 2, seg: 30 });
  glass.castShadow = false;
  box(ctx.root, 0.4, 0.022, 0.02, ctx.mats.steel, x, y + 0.78, z + 0.3, { cast: false });
  ball(ctx.root, 0.018, ctx.mats.ledCool, x + 0.2, y + 0.76, z + 0.302, { cast: false, seg: 8 });
}

function buildLaundry(ctx: Ctx) {
  const M = ctx.mats;
  const xW = 4.3572;
  const xE = 5.946;
  const zN = -6.9204;
  const zS = Z(24) - 0.11;
  finishFloor(ctx, xW, xE, zN, zS, B, "stoneKota");
  // folding counter along the north wall
  box(ctx.root, 0.28, 0.88, 0.58, M.walnutDark, xE - 0.16, B + 0.44, zN + 0.31, { cast: true });
  box(ctx.root, xE - xW - 0.1, 0.055, 0.62, M.stone, (xW + xE) / 2, B + 0.93, zN + 0.32, { cast: true });
  // wall cabinet above
  // (now just a small two-drawer wall unit)
  box(ctx.root, 0.84, 0.3, 0.26, M.walnut, xE - 0.55, B + 1.72, zN + 0.13, { cast: false });
  for (const s of [-1, 1]) {
    box(ctx.root, 0.38, 0.22, 0.02, M.fluted, xE - 0.55 + s * 0.2, B + 1.72, zN + 0.27, { cast: false });
    box(ctx.root, 0.12, 0.016, 0.02, M.brass, xE - 0.55 + s * 0.2, B + 1.72, zN + 0.285, { cast: false });
  }
  // appliances with doors facing into the room (+Z)
  frontLoader(ctx, xW + 0.35, B, zN + 0.3);
  frontLoader(ctx, xW + 0.98, B, zN + 0.3, M.steel);
  ctx.world.box(xW + 0.02, xE - 0.05, zN, zN + 0.62, B, B + 0.98, "laundry counter");
  // low three-drawer chest under the window (replaces the tall cupboard)
  box(ctx.root, 0.36, 0.6, 0.8, M.walnut, xE - 0.18, B + 0.36, -5.75, { cast: true });
  box(ctx.root, 0.38, 0.03, 0.84, M.stone, xE - 0.18, B + 0.675, -5.75, { cast: false });
  for (let i = 0; i < 3; i++) {
    box(ctx.root, 0.02, 0.16, 0.74, M.fluted, xE - 0.37, B + 0.17 + i * 0.19, -5.75, { cast: false });
    box(ctx.root, 0.016, 0.016, 0.16, M.brass, xE - 0.385, B + 0.17 + i * 0.19, -5.75, { cast: false });
  }
  ctx.world.box(xE - 0.4, xE, -6.17, -5.33, B, B + 0.7, "laundry drawers");
  // utility sink on a short cabinet by the door-side wall
  box(ctx.root, 0.62, 0.8, 0.5, M.walnutDark, 4.63, B + 0.4, zS - 0.27, { cast: true });
  box(ctx.root, 0.66, 0.05, 0.54, M.stone, 4.63, B + 0.85, zS - 0.27, { cast: true });
  const sink = box(ctx.root, 0.42, 0.03, 0.34, M.steel, 4.63, B + 0.875, zS - 0.27, { cast: false });
  sink.receiveShadow = false;
  box(ctx.root, 0.36, 0.015, 0.28, M.charcoal, 4.63, B + 0.895, zS - 0.27, { cast: false });
  cyl(ctx.root, 0.016, 0.018, 0.24, M.brass, 4.63, B + 1.02, zS - 0.1, { seg: 10 });
  ctx.world.box(4.31, 4.97, zS - 0.56, zS, B, B + 0.92, "utility sink");
  // wall-mounted drying rail
  for (const sy of [B + 2.15, B + 2.28]) {
    cyl(ctx.root, 0.012, 0.012, 1.25, M.chrome, 5.0, sy, zS - 0.03, { rz: Math.PI / 2, seg: 8, cast: false });
  }
  // towels and a laundry basket
  for (let i = 0; i < 3; i++) {
    box(ctx.root, 0.34, 0.5, 0.028, i === 1 ? M.linen : M.linenWhite, 4.7 + i * 0.35, B + 1.86, zS - 0.06, { cast: false });
  }
  const basket = cyl(ctx.root, 0.24, 0.2, 0.42, M.terracotta, 5.18, B + 0.21, -5.02, { seg: 20 });
  basket.castShadow = true;
  for (let i = 0; i < 5; i++) ball(ctx.root, 0.12, i % 2 ? M.linen : M.linenWhite, 5.18 + (i - 2) * 0.04, B + 0.42 + (i % 2) * 0.04, -5.02 + (i - 2) * 0.035, { cast: false, sy: 0.6, seg: 10 });
  ctx.world.box(4.92, 5.44, -5.28, -4.76, B, B + 0.56, "laundry basket");
  // ceiling flush light, spots
  const flush = cyl(ctx.root, 0.24, 0.24, 0.055, M.linenWhite, (xW + xE) / 2, C - 0.035, -5.75, { seg: 28, cast: false });
  flush.receiveShadow = false;
  cyl(ctx.root, 0.18, 0.18, 0.02, materialCache.ledWarm, (xW + xE) / 2, C - 0.07, -5.75, { seg: 28, cast: false });
  for (const [px, pz] of [
    [xW + 0.4, -5.0],
    [xE - 0.6, -5.0],
  ] as [number, number][]) downlight(ctx, ctx.root, px, C, pz, 0.055);
  fillLight(ctx, 0xfff0de, 4.2, 4.9, 5.1, C - 0.25, -5.8);
}

function fillLight(ctx: Ctx, color: number, intensity: number, distance: number, x: number, y: number, z: number, decay = 2) {
  return pointLight(ctx.root, color, intensity, distance, x, y, z, decay);
}

/* ================================================================== */
/*  Gaming room                                                        */
/* ================================================================== */

function buildGaming(ctx: Ctx) {
  const M = ctx.mats;
  const xW = -5.946;
  const xE = -0.6996;
  const zN = Z(24) + 0.09;
  const zS = Z(44) - 0.17;
  const ceilY = C;
  const cx = (xW + xE) / 2;
  const cz = (zN + zS) / 2;
  const roomW = xE - xW;
  const roomD = zS - zN;

  const neon = (c: number) => new THREE.MeshBasicMaterial({ color: c, toneMapped: false });
  const violet = neon(0x9a7bff);
  const teal = neon(0x45e6ee);
  const pink = neon(0xff4fa8);
  const psBlue = neon(0x3b8bff);
  const seatRed = new THREE.MeshStandardMaterial({ color: 0xa3202c, roughness: 0.6 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x131219, roughness: 0.94, envMapIntensity: 0.06 });
  const darkFloor = new THREE.MeshStandardMaterial({ color: 0x17161c, roughness: 0.96, envMapIntensity: 0.05 });
  const blindMat = new THREE.MeshStandardMaterial({ color: 0x24232c, roughness: 0.85, envMapIntensity: 0.1 });

  /* ------------------------------------------------------------------ */
  /*  Blacked-out shell (keeps the room dark and stops the sun)          */
  /* ------------------------------------------------------------------ */
  finishFloor(ctx, xW, xE, zN, zS, B, "oakDark");
  planeMesh(ctx.root, roomW - 0.01, roomD - 0.01, darkFloor, cx, B + 0.018, cz, -Math.PI / 2);
  box(ctx.root, roomW, 0.03, roomD, dark, cx, ceilY - 0.016, cz, { cast: true });
  const doorX0 = Math.min(X(6), X(10));
  const doorX1 = Math.max(X(6), X(10));
  // north wall, open only at the acoustic door D17 (X 6'..10')
  box(ctx.root, doorX0 - xW, WALL_H, 0.02, dark, (xW + doorX0) / 2, B + WALL_H / 2, zN + 0.011, { cast: false });
  box(ctx.root, xE - doorX1, WALL_H, 0.02, dark, (doorX1 + xE) / 2, B + WALL_H / 2, zN + 0.011, { cast: false });
  box(ctx.root, doorX1 - doorX0, WALL_H - 2.4, 0.02, dark, (doorX0 + doorX1) / 2, B + 2.4 + (WALL_H - 2.4) / 2, zN + 0.011, { cast: false });
  box(ctx.root, 0.02, WALL_H, roomD, dark, xW + 0.011, B + WALL_H / 2, cz, { cast: true });
  box(ctx.root, 0.02, WALL_H, roomD, dark, xE - 0.011, B + WALL_H / 2, cz, { cast: false });
  box(ctx.root, roomW, WALL_H, 0.02, dark, cx, B + WALL_H / 2, zS - 0.011, { cast: true });

  // South window: flush blackout roller blind. The battle station sits in front of it.
  const winX0 = Math.min(X(3), X(13));
  const winX1 = Math.max(X(3), X(13));
  const winW = winX1 - winX0;
  const winCx = (winX0 + winX1) / 2;
  box(ctx.root, winW + 0.12, 1.98, 0.012, blindMat, winCx, B + 1.62, zS - 0.028, { cast: false });
  box(ctx.root, winW + 0.18, 0.07, 0.05, M.charcoal, winCx, B + 2.64, zS - 0.045, { cast: false });
  box(ctx.root, winW + 0.12, 0.03, 0.03, M.brassDark, winCx, B + 0.64, zS - 0.035, { cast: false });
  // West window: full-height blackout drapes; the sofa backs onto them.
  closedDrape(ctx, ctx.root, xW + 0.03, B + WALL_H - 0.1, (Z(28) + Z(38)) / 2, Z(38) - Z(28) + 0.9, Math.PI / 2, WALL_H - 0.14, 0x2b2a36, 1);

  rug(ctx, -3.45, B + 0.026, -1.62, 2.75, 2.95, 1, ["#1d1c24", "#5d4d80", "#121117"]);

  /* ------------------------------------------------------------------ */
  /*  STATION 1 — media wall (east): OLED, PS5, soundbar                 */
  /*  Sofa zone x -5.77..-4.78, z -2.92..-0.32 · console x -1.16..-0.72  */
  /* ------------------------------------------------------------------ */
  const tvZ = -1.62;
  const tvW = 2.34;
  box(ctx.root, 0.05, 1.72, tvW + 0.42, M.brassDark, xE - 0.028, B + 1.56, tvZ, { cast: false });
  box(ctx.root, 0.022, 1.62, tvW + 0.32, M.flutedDark, xE - 0.064, B + 1.56, tvZ, { cast: false });
  rbox(ctx.root, 0.055, 1.37, tvW, M.black, xE - 0.108, B + 1.56, tvZ, 0.02);
  const screenMat = new THREE.MeshBasicMaterial({ map: neonTexture("game"), toneMapped: false });
  planeMesh(ctx.root, tvW - 0.08, 1.32, screenMat, xE - 0.139, B + 1.56, tvZ, 0, -Math.PI / 2);
  box(ctx.root, 0.018, 0.03, tvW + 0.04, violet, xE - 0.078, B + 0.84, tvZ, { cast: false, receive: false });
  for (const s of [-1, 1]) {
    box(ctx.root, 0.018, 1.46, 0.055, s < 0 ? teal : pink, xE - 0.078, B + 1.56, tvZ + s * (tvW / 2 + 0.09), { cast: false, receive: false });
  }
  sideboard(ctx, ctx.root, xE - 0.21, B, tvZ, 2.4, 0.42, 0.48, M.walnutDark, M.flutedDark, Math.PI / 2);
  ctx.world.box(xE - 0.46, xE - 0.01, tvZ - 1.2, tvZ + 1.2, B, B + 0.64, "media console");
  // soundbar on the console
  rbox(ctx.root, 0.14, 0.085, 1.1, M.charcoal, xE - 0.3, B + 0.664, tvZ, 0.03, { cast: false });
  // GAME ON neon sign above the screen
  const signC = document.createElement("canvas");
  signC.width = 512;
  signC.height = 128;
  const sg = signC.getContext("2d")!;
  sg.font = "700 84px Arial, sans-serif";
  sg.textAlign = "center";
  sg.textBaseline = "middle";
  sg.shadowColor = "#ff4fa8";
  sg.shadowBlur = 24;
  sg.fillStyle = "#ffd6ec";
  sg.fillText("GAME ON", 256, 68);
  sg.fillText("GAME ON", 256, 68);
  const signTex = new THREE.CanvasTexture(signC);
  signTex.colorSpace = THREE.SRGBColorSpace;
  planeMesh(ctx.root, 1.5, 0.375, new THREE.MeshBasicMaterial({ map: signTex, transparent: true, toneMapped: false, depthWrite: false }), xE - 0.03, B + 2.64, tvZ, 0, -Math.PI / 2);
  // PS5 standing on the console, controller on charge
  const psX = xE - 0.3;
  const psZ = tvZ + 0.98;
  const psY = B + 0.625;
  rbox(ctx.root, 0.2, 0.03, 0.3, M.black, psX, psY + 0.015, psZ, 0.012, { cast: false });
  rbox(ctx.root, 0.05, 0.38, 0.25, M.black, psX, psY + 0.22, psZ, 0.015);
  for (const s of [-1, 1]) rbox(ctx.root, 0.022, 0.4, 0.27, M.whitePlastic, psX + s * 0.04, psY + 0.23, psZ, 0.01, { rz: s * -0.04 });
  box(ctx.root, 0.008, 0.3, 0.012, psBlue, psX - 0.03, psY + 0.24, psZ - 0.128, { cast: false, receive: false });

  /* slim three-seat sofa opposite the TV, walkway behind the coffee table kept clear */
  sofa(ctx, ctx.root, -5.28, B, -1.62, -Math.PI / 2, 2.55, 0.93, M.leatherCharcoal, M.terracotta, 3);
  box(ctx.root, 0.02, 0.014, 2.35, violet, -4.83, B + 0.085, -1.62, { cast: false, receive: false });
  ctx.world.box(-5.77, -4.78, -2.92, -0.32, B, B + 0.92, "gaming sofa");

  /* coffee table ± controller pad between sofa and TV (keeps 1.9 m in front of the TV) */
  rbox(ctx.root, 0.56, 0.065, 1.05, M.charcoal, -4.08, B + 0.39, -1.62, 0.03, { cast: true });
  for (const a of [-1, 1]) for (const b of [-1, 1]) rbox(ctx.root, 0.045, 0.36, 0.045, M.brassDark, -4.08 + a * 0.2, B + 0.18, -1.62 + b * 0.42, 0.02, { cast: false });
  ctx.world.box(-4.36, -3.8, -2.15, -1.1, B, B + 0.45, "gaming table");
  rbox(ctx.root, 0.24, 0.02, 0.32, M.linenLight, -4.08, B + 0.436, -1.86, 0.012, { cast: false });
  const padAt = (px: number, py: number, pz: number, ry: number) => {
    const g = group(ctx.root, px, py, pz, ry);
    rbox(g, 0.16, 0.04, 0.085, M.whitePlastic, 0, 0.02, 0, 0.018, { cast: false });
    for (const s of [-1, 1]) rbox(g, 0.05, 0.045, 0.1, M.whitePlastic, s * 0.07, 0.016, 0.04, 0.02, { cast: false, ry: s * -0.25 });
    box(g, 0.06, 0.006, 0.035, M.black, 0, 0.042, -0.012, { cast: false });
    box(g, 0.05, 0.004, 0.006, psBlue, 0, 0.041, -0.036, { cast: false, receive: false });
    for (const s of [-1, 1]) cyl(g, 0.012, 0.012, 0.012, M.black, s * 0.035, 0.046, 0.018, { seg: 10, cast: false });
  };
  padAt(-4.06, B + 0.423, -1.45, 0.4);
  padAt(-4.1, B + 0.423, -1.78, 2.0);

  /* bean bag in the north-west lounge corner, 0.6 m clear of the door swing */
  ball(ctx.root, 0.38, neonBagMaterial(false), -5.18, B + 0.3, -3.62, { sy: 0.72, sx: 1.02, sz: 0.9, seg: 18 });
  ball(ctx.root, 0.2, neonBagMaterial(false), -5.18, B + 0.56, -3.62, { sy: 0.35, seg: 14, cast: false });
  ctx.world.box(-5.56, -4.8, -4.0, -3.24, B, B + 0.55, "bean bag");

  /* ------------------------------------------------------------------ */
  /*  STATION 2 — three-screen battle station (south wall, west half)    */
  /*  Desk x -5.13..-2.77, z 0.70..1.36 · chair z 0.05..0.67             */
  /* ------------------------------------------------------------------ */
  const desX = -3.95;
  const deskZ = zS - 0.34;
  const deskW = 2.36;
  const deskDepth = 0.66;
  const deskTopY = B + 0.772;
  rbox(ctx.root, deskW, 0.05, deskDepth, M.walnutDark, desX, deskTopY - 0.025, deskZ, 0.03, { cast: true });
  for (const s of [-1, 1]) {
    rbox(ctx.root, 0.42, 0.62, 0.52, M.charcoal, desX + s * (deskW / 2 - 0.28), B + 0.31, deskZ + 0.02, 0.03, { cast: true });
    for (let d = 0; d < 2; d++) box(ctx.root, 0.34, 0.015, 0.012, M.brassDark, desX + s * (deskW / 2 - 0.28), B + 0.31 + d * 0.22, deskZ - 0.245, { cast: false });
  }
  ctx.world.box(desX - deskW / 2, desX + deskW / 2, deskZ - deskDepth / 2, zS, B, B + 0.82, "gaming desk");
  // cable tray and under-desk ambient strip
  box(ctx.root, deskW - 0.34, 0.03, 0.06, M.charcoal, desX, B + 0.69, deskZ + 0.22, { cast: false });
  box(ctx.root, deskW - 0.3, 0.012, 0.02, teal, desX, B + 0.725, deskZ - 0.3, { cast: false, receive: false });

  const monMat = new THREE.MeshBasicMaterial({ map: neonTexture("monitor"), toneMapped: false });
  const standH = 0.15;
  for (const sc of [
    { dx: 0, w: 0.92, h: 0.5, ang: 0, dz: 0.17 },
    { dx: -0.78, w: 0.74, h: 0.42, ang: 0.3, dz: 0.11 },
    { dx: 0.78, w: 0.74, h: 0.42, ang: -0.3, dz: 0.11 },
  ]) {
    const cy = deskTopY + 0.035 + standH + sc.h / 2;
    const mg = group(ctx.root, desX + sc.dx, cy, deskZ + sc.dz, Math.PI + sc.ang);
    rbox(mg, sc.w + 0.03, sc.h + 0.035, 0.035, M.black, 0, 0, 0, 0.012, { cast: true });
    planeMesh(mg, sc.w, sc.h, monMat, 0, 0, 0.02);
    box(mg, sc.w * 0.35, 0.006, 0.006, violet, 0, -sc.h / 2 - 0.012, 0.022, { cast: false, receive: false });
    box(mg, 0.055, standH, 0.05, M.charcoal, 0, -sc.h / 2 - standH / 2 - 0.018, -0.005, { cast: false });
    rbox(mg, 0.26, 0.016, 0.18, M.charcoal, 0, -sc.h / 2 - standH - 0.012, -0.005, 0.006, { cast: false });
  }
  // tower on the floor at the right-hand end of the desk, glass side toward the room
  const towX = desX + deskW / 2 + 0.16;
  const towZ = deskZ + 0.06;
  rbox(ctx.root, 0.24, 0.52, 0.48, M.charcoal, towX, B + 0.27, towZ, 0.02, { cast: true });
  box(ctx.root, 0.012, 0.44, 0.4, M.glassDark, towX - 0.126, B + 0.28, towZ, { cast: false });
  for (const fy of [0.16, 0.32]) {
    mesh(ctx.root, new THREE.TorusGeometry(0.062, 0.011, 8, 24), teal, towX - 0.132, B + fy, towZ - 0.09, { ry: Math.PI / 2, cast: false, receive: false });
    mesh(ctx.root, new THREE.TorusGeometry(0.062, 0.011, 8, 24), violet, towX - 0.132, B + fy, towZ + 0.09, { ry: Math.PI / 2, cast: false, receive: false });
  }
  box(ctx.root, 0.008, 0.3, 0.012, pink, towX - 0.132, B + 0.3, towZ + 0.2, { cast: false, receive: false });
  ctx.world.box(towX - 0.14, towX + 0.14, towZ - 0.26, towZ + 0.26, B, B + 0.55, "pc tower");

  // desk mat, keyboard, mouse, headset hook and a mug
  box(ctx.root, 0.95, 0.006, 0.3, M.flutedDark, desX - 0.08, deskTopY + 0.004, deskZ - 0.12, { cast: false });
  box(ctx.root, 0.5, 0.02, 0.17, M.charcoal, desX - 0.1, deskTopY + 0.014, deskZ - 0.13, { cast: false });
  for (let r = 0; r < 3; r++) box(ctx.root, 0.44, 0.008, 0.028, violet, desX - 0.1, deskTopY + 0.028, deskZ - 0.175 + r * 0.045, { cast: false, receive: false });
  ball(ctx.root, 0.055, M.charcoal, desX + 0.36, deskTopY + 0.028, deskZ - 0.12, { sx: 0.9, sy: 0.42, sz: 1.25, seg: 12, cast: false });
  cyl(ctx.root, 0.075, 0.09, 0.016, M.charcoal, desX - 1.0, deskTopY + 0.008, deskZ - 0.06, { seg: 16, cast: false });
  cyl(ctx.root, 0.012, 0.012, 0.3, M.charcoal, desX - 1.0, deskTopY + 0.16, deskZ - 0.06, { seg: 10, cast: false });
  mesh(ctx.root, new THREE.TorusGeometry(0.085, 0.016, 8, 20, Math.PI), M.leatherCharcoal, desX - 1.0, deskTopY + 0.3, deskZ - 0.06, { rz: Math.PI, cast: false });
  for (const s of [-1, 1]) rbox(ctx.root, 0.035, 0.1, 0.075, M.leatherCharcoal, desX - 1.0 + s * 0.085, deskTopY + 0.26, deskZ - 0.06, 0.02, { cast: false });
  cyl(ctx.root, 0.038, 0.032, 0.09, M.ceramic, desX - 0.56, deskTopY + 0.045, deskZ + 0.1, { seg: 16, cast: false });

  // racing-style gaming chair, fully clear of the desk front edge and the walkway
  const chairX = desX;
  const chairZ = deskZ - 0.67;
  rbox(ctx.root, 0.55, 0.1, 0.55, M.leatherCharcoal, chairX, B + 0.47, chairZ, 0.06, { cast: true });
  rbox(ctx.root, 0.52, 0.78, 0.12, M.leatherCharcoal, chairX, B + 0.93, chairZ - 0.27, 0.06, { rx: -0.1, cast: true });
  rbox(ctx.root, 0.2, 0.16, 0.1, seatRed, chairX, B + 1.36, chairZ - 0.32, 0.04, { rx: -0.1, cast: false });
  for (const s of [-1, 1]) {
    rbox(ctx.root, 0.08, 0.055, 0.36, seatRed, chairX + s * 0.3, B + 0.7, chairZ - 0.02, 0.03, { cast: false });
    rbox(ctx.root, 0.05, 0.24, 0.08, M.charcoal, chairX + s * 0.3, B + 0.58, chairZ - 0.08, 0.02, { cast: false });
    rbox(ctx.root, 0.06, 0.42, 0.14, seatRed, chairX + s * 0.24, B + 1.0, chairZ - 0.27, 0.03, { rx: -0.1, cast: false });
  }
  cyl(ctx.root, 0.045, 0.045, 0.38, M.iron, chairX, B + 0.24, chairZ, { seg: 14 });
  for (let i = 0; i < 5; i++) {
    const a2 = (i / 5) * TAU;
    box(ctx.root, 0.48, 0.045, 0.06, M.charcoal, chairX + Math.cos(a2) * 0.22, B + 0.08, chairZ + Math.sin(a2) * 0.22, { ry: -a2, cast: false });
    ball(ctx.root, 0.045, M.rubber, chairX + Math.cos(a2) * 0.43, B + 0.048, chairZ + Math.sin(a2) * 0.43, { seg: 10, cast: false });
  }
  ctx.world.box(chairX - 0.32, chairX + 0.32, chairZ - 0.36, chairZ + 0.32, B, B + 1.3, "gaming chair");

  /* ------------------------------------------------------------------ */
  /*  STATION 3 — racing simulator (south-east corner)                   */
  /*  Footprint x -2.38..-1.26, z -0.56..1.24 · 0.10 m clear of console  */
  /* ------------------------------------------------------------------ */
  const simX = -1.82;
  const simZ = 0.3;
  const sim = group(ctx.root, simX, B, simZ, 0);
  box(sim, 0.6, 0.05, 1.6, M.charcoal, 0, 0.06, 0, {});
  for (const s of [-1, 1]) box(sim, 0.05, 0.09, 1.6, M.iron, s * 0.3, 0.075, 0, { cast: false });
  box(sim, 0.5, 0.012, 1.5, teal, 0, 0.028, 0, { cast: false, receive: false });
  rbox(sim, 0.5, 0.12, 0.5, M.leatherCharcoal, 0, 0.3, -0.45, 0.05);
  rbox(sim, 0.5, 0.78, 0.12, M.leatherCharcoal, 0, 0.72, -0.72, 0.05, { rx: -0.16 });
  for (const s of [-1, 1]) {
    rbox(sim, 0.07, 0.2, 0.46, seatRed, s * 0.25, 0.4, -0.45, 0.03);
    rbox(sim, 0.07, 0.5, 0.1, seatRed, s * 0.25, 0.8, -0.7, 0.03, { rx: -0.16 });
    box(sim, 0.06, 0.64, 0.06, M.iron, s * 0.25, 0.4, 0.34, { rx: 0.22 });
  }
  rbox(sim, 0.26, 0.16, 0.08, seatRed, 0, 1.17, -0.8, 0.03, { rx: -0.16 });
  box(sim, 0.56, 0.05, 0.3, M.charcoal, 0, 0.72, 0.38, {});
  cyl(sim, 0.035, 0.035, 0.24, M.charcoal, 0, 0.8, 0.22, { rx: Math.PI / 2 - 0.3, seg: 12 });
  mesh(sim, new THREE.TorusGeometry(0.155, 0.02, 10, 30), M.rubber, 0, 0.84, 0.09, { rx: 0.3 });
  box(sim, 0.28, 0.03, 0.016, M.charcoal, 0, 0.84, 0.09, { rx: 0.3, cast: false });
  box(sim, 0.03, 0.15, 0.016, M.charcoal, 0, 0.78, 0.11, { rx: 0.3, cast: false });
  box(sim, 0.03, 0.012, 0.01, pink, 0, 0.99, 0.045, { cast: false, receive: false });
  box(sim, 0.56, 0.04, 0.26, M.iron, 0, 0.1, 0.62, { cast: false });
  for (let i = 0; i < 3; i++) box(sim, 0.08, 0.16, 0.02, M.steel, -0.16 + i * 0.16, 0.2, 0.62, { rx: -0.6, cast: false });
  box(sim, 0.1, 0.3, 0.12, M.charcoal, -0.36, 0.5, 0.02, {});
  cyl(sim, 0.012, 0.012, 0.16, M.steel, -0.36, 0.72, 0.02, { seg: 8, cast: false });
  ball(sim, 0.03, seatRed, -0.36, 0.81, 0.02, { seg: 10, cast: false });
  for (const s of [-1, 1]) {
    box(sim, 0.05, 1.5, 0.05, M.iron, s * 0.53, 0.75, 0.86, {});
    box(sim, 0.16, 0.04, 0.3, M.iron, s * 0.53, 0.03, 0.8, { cast: false });
  }
  box(sim, 1.11, 0.05, 0.05, M.iron, 0, 1.48, 0.86, { cast: false });
  box(sim, 1.11, 0.04, 0.05, M.iron, 0, 1.0, 0.86, { cast: false });
  for (const s of [-1, 1]) box(sim, 0.04, 0.04, 0.42, M.iron, s * 0.53, 1.24, 0.66, { cast: false });
  rbox(sim, 1.04, 0.46, 0.04, M.black, 0, 1.24, 0.845, 0.012);
  planeMesh(sim, 1.0, 0.42, monMat, 0, 1.24, 0.822, 0, Math.PI);
  box(sim, 1.0, 0.01, 0.012, teal, 0, 0.995, 0.822, { cast: false, receive: false });
  ctx.world.box(simX - 0.56, simX + 0.56, simZ - 0.88, simZ + 0.96, B, B + 1.5, "racing simulator");

  /* ------------------------------------------------------------------ */
  /*  STATION 4 — arcade cabinet (north wall, east of the door)          */
  /*  Cabinet z -4.48..-3.74, facing south · play mat z -3.17             */
  /* ------------------------------------------------------------------ */
  const arcX = -1.3;
  const arcZ = zN + 0.36;
  const arcade = group(ctx.root, arcX, B, arcZ, Math.PI);
  rbox(arcade, 0.78, 1.82, 0.64, M.charcoal, 0, 0.91, 0, 0.035);
  box(arcade, 0.74, 0.24, 0.035, M.black, 0, 1.7, -0.33, { cast: false });
  box(arcade, 0.68, 0.18, 0.014, pink, 0, 1.7, -0.352, { cast: false, receive: false });
  for (const s of [-1, 1]) box(arcade, 0.02, 1.78, 0.02, teal, s * 0.38, 0.9, -0.32, { cast: false, receive: false });
  planeMesh(arcade, 0.58, 0.38, monMat, 0, 1.3, -0.327, 0, Math.PI);
  box(arcade, 0.66, 0.075, 0.34, M.walnutDark, 0, 0.98, -0.4, { rx: 0.25, cast: false });
  for (const jx of [-0.2, 0.04]) {
    cyl(arcade, 0.016, 0.022, 0.14, M.chrome, jx, 1.07, -0.46, { rz: 0.08 });
    ball(arcade, 0.03, jx < 0 ? pink : teal, jx, 1.15, -0.46, { cast: false, seg: 12 });
  }
  for (let i = 0; i < 3; i++) ball(arcade, 0.022, [teal, violet, pink][i], 0.16 + i * 0.055, 1.045, -0.47, { cast: false, seg: 10 });
  box(arcade, 0.72, 0.42, 0.02, M.flutedDark, 0, 0.46, -0.33, { cast: false });
  ctx.world.box(arcX - 0.44, arcX + 0.44, zN, arcZ + 0.36, B, B + 1.85, "arcade");
  box(ctx.root, 1.15, 0.008, 0.85, M.charcoal, arcX, B + 0.024, arcZ + 0.95, { cast: false, receive: true });
  box(ctx.root, 1.19, 0.006, 0.025, teal, arcX, B + 0.025, arcZ + 0.53, { cast: false, receive: false });
  box(ctx.root, 1.19, 0.006, 0.025, pink, arcX, B + 0.025, arcZ + 1.37, { cast: false, receive: false });

  /* ------------------------------------------------------------------ */
  /*  Layers of neon: cove rings, corner bars and soft fill lights       */
  /* ------------------------------------------------------------------ */
  coveRing(ctx, ctx.root, xW + 0.1, xE - 0.1, zN + 0.1, zS - 0.1, ceilY - 0.03, violet);
  coveRing(ctx, ctx.root, xW + 1.0, xE - 1.0, zN + 1.0, zS - 1.0, ceilY - 0.03, teal);
  for (const [bx, bz, m] of [
    [xW + 0.08, zN + 0.08, pink],
    [xE - 0.08, zN + 0.08, teal],
    [xE - 0.08, zS - 0.08, pink],
    [xW + 0.08, zS - 0.08, teal],
  ] as [number, number, THREE.Material][]) {
    box(ctx.root, 0.03, WALL_H - 0.3, 0.03, m, bx, B + WALL_H / 2, bz, { cast: false, receive: false });
  }
  fillLight(ctx, 0x9c84ff, 6.0, 7.5, -3.2, ceilY - 0.5, -1.8);
  fillLight(ctx, 0xff4fa8, 2.8, 4.5, -1.5, B + 1.5, -3.2);
  fillLight(ctx, 0xffc48a, 1.4, 3.0, desX, B + 1.25, deskZ - 0.4);
}

function neonBagMaterial(teal: boolean) {
  return new THREE.MeshStandardMaterial({ color: teal ? 0x1e3d48 : 0x5a2c52, roughness: 0.96 });
}

/* ================================================================== */
/*  Eight-seat mini theatre                                            */
/* ================================================================== */

function theatreSeat(ctx: Ctx, parent: THREE.Object3D, x: number, y: number, z: number, ry = 0) {
  const M = ctx.mats;
  const g = group(parent, x, y, z, ry);
  const leather = M.leatherCharcoal;
  // Compact luxury recliner: total width ~0.71m so two pairs flank a wide central aisle
  rbox(g, 0.54, 0.14, 0.56, M.black, 0, 0.09, 0.02, 0.03);
  rbox(g, 0.46, 0.1, 0.26, M.brassDark, 0, 0.34, 0.24, 0.03);
  rbox(g, 0.51, 0.2, 0.6, leather, 0, 0.43, 0.02, 0.07);
  // reclined back and channel headrest
  rbox(g, 0.52, 0.82, 0.2, leather, 0, 0.84, -0.26, 0.09, { rx: -0.16 });
  rbox(g, 0.34, 0.2, 0.11, leather, 0, 1.16, -0.34, 0.05, { rx: -0.16 });
  // sleek armrests with brushed-brass cup holders
  for (const s of [-1, 1]) {
    rbox(g, 0.095, 0.34, 0.64, leather, s * 0.305, 0.59, 0.02, 0.035);
    box(g, 0.105, 0.045, 0.46, M.brassDark, s * 0.305, 0.77, 0.08, { cast: false });
    cyl(g, 0.044, 0.044, 0.025, M.black, s * 0.305, 0.8, -0.09, { seg: 16, cast: false });
    const rim = mesh(g, new THREE.TorusGeometry(0.044, 0.008, 8, 20), M.brass, s * 0.305, 0.815, -0.09, { rx: Math.PI / 2, cast: false });
    rim.receiveShadow = false;
  }
  box(g, 0.62, 0.03, 0.08, M.velvetOlive, 0, 0.2, -0.22, { cast: false });
  return g;
}

function buildTheatre(ctx: Ctx) {
  const M = ctx.mats;
  const ceilY = C;
  const xW = X(26) + 0.11;
  const xE = hx(40) - 0.17;
  const zN = Z(24) + 0.11;
  const zS = Z(44) - 0.17;
  const zc = (zN + zS) / 2;
  finishFloor(ctx, xW, xE, zN, zS, B, "oakDark");
  // deep charcoal carpet
  const carpet = new THREE.MeshStandardMaterial({ map: textures.rug("#1e1c1b", "#2b2826", "#151413", 2), roughness: 1, envMapIntensity: 0.1 });
  planeMesh(ctx.root, xE - xW - 0.02, zS - zN - 0.02, carpet, (xW + xE) / 2, B + 0.03, zc, -Math.PI / 2);
  // acoustic wall panelling, leaving door D18 clear on the north wall
  for (const [px, pw] of [
    [xW + 0.02, 0.035],
    [xE - 0.02, 0.035],
  ] as [number, number][]) {
    box(ctx.root, pw, 2.78, zS - zN - 0.1, M.flutedDark, px, B + 1.4, zc, { cast: false });
  }
  // brass inlay lines on the acoustic panels
  for (const px of [xW + 0.045, xE - 0.045]) {
    box(ctx.root, 0.014, 2.6, 0.035, M.brassDark, px, B + 1.45, -1.9, { cast: false });
    box(ctx.root, 0.014, 2.6, 0.035, M.brassDark, px, B + 1.45, 0.3, { cast: false });
  }
  // north wall panels either side of the door
  for (const [a, b] of [
    [xW, X(28) - 0.02],
    [X(32) + 0.02, xE],
  ] as [number, number][]) {
    box(ctx.root, b - a, 2.78, 0.035, M.flutedDark, (a + b) / 2, B + 1.4, zN + 0.02, { cast: false });
    box(ctx.root, 0.035, 2.6, 0.02, M.brassDark, (a + b) / 2, B + 1.45, zN + 0.045, { cast: false });
  }
  // south wall behind the screen
  box(ctx.root, xE - xW, 2.86, 0.04, M.charcoal, (xW + xE) / 2, B + 1.44, zS - 0.025, { cast: false });
  // screen surround
  const scx = (X(28.2) + X(37.2)) / 2;
  const scrW = 2.92;
  const scrH = 1.64;
  const scrY = B + 1.46;
  const scrZ = zS - 0.075;
  box(ctx.root, scrW + 0.12, scrH + 0.12, 0.07, M.black, scx, scrY, scrZ + 0.035, { cast: false });
  const front = new THREE.MeshBasicMaterial({ map: textures.screenFrame(), toneMapped: false });
  ctx.screenMaterial = front;
  planeMesh(ctx.root, scrW, scrH, front, scx, scrY, scrZ - 0.004, 0, Math.PI);
  // emissive glow line under the screen fascia
  box(ctx.root, scrW + 0.3, 0.022, 0.03, materialCache.ledWarm, scx, B + 0.56, zS - 0.12, { cast: false, receive: false });
  // Two pairs of recliners per row flanking a wide 0.87 m central walkway straight to the front screen
  const leftPairX = [2.42, 3.14];
  const rightPairX = [4.73, 5.45];
  const allRowX = [...leftPairX, ...rightPairX];
  const rowZ = [Z(30), Z(35)];
  const aisleL = 3.53;
  const aisleR = 4.34;
  // Split second-row dais (west & east raised platforms) keeping the central aisle flat and unobstructed
  for (const [dx0, dx1] of [
    [2.02, aisleL],
    [aisleR, 5.85],
  ] as [number, number][]) {
    rbox(ctx.root, dx1 - dx0, 0.18, 1.24, M.charcoal, (dx0 + dx1) / 2, B + 0.09, -1.22, 0.02);
    ctx.world.box(dx0, dx1, -1.84, -0.6, B, B + 0.2, "theatre dais");
    // glowing warm amber step riser bar on the front edge of each dais
    box(ctx.root, dx1 - dx0 - 0.1, 0.016, 0.02, materialCache.ledWarm, (dx0 + dx1) / 2, B + 0.19, -1.84, { cast: false, receive: false });
  }
  // Subtle glowing warm aisle guide strips running from the back right up to the front screen
  for (const ax of [aisleL + 0.03, aisleR - 0.03]) {
    box(ctx.root, 0.025, 0.012, 4.4, materialCache.ledWarm, ax, B + 0.036, -1.5, { cast: false, receive: false });
  }
  // Place all 8 luxury cinema recliners (4 west pair, 4 east pair)
  allRowX.forEach((sx) => {
    theatreSeat(ctx, ctx.root, sx, B, rowZ[0], 0);
    theatreSeat(ctx, ctx.root, sx, B + 0.18, rowZ[1], 0);
  });
  // Separate colliders for each pair — central aisle (x = 3.51 .. 4.36) stays WIDE OPEN!
  ctx.world.box(2.06, 3.5, -3.22, -2.28, B, B + 1.36, "theatre row 1 west");
  ctx.world.box(4.37, 5.81, -3.22, -2.28, B, B + 1.36, "theatre row 1 east");
  ctx.world.box(2.06, 3.5, -1.68, -0.76, B + 0.18, B + 1.54, "theatre row 2 west");
  ctx.world.box(4.37, 5.81, -1.68, -0.76, B + 0.18, B + 1.54, "theatre row 2 east");
  // Low brushed-brass aisle marker bollards mounted cleanly against the seat flanks
  for (const [ax, tz, ty] of [
    [3.51, rowZ[0] + 0.18, B],
    [4.36, rowZ[0] + 0.18, B],
    [3.51, rowZ[1] + 0.18, B + 0.18],
    [4.36, rowZ[1] + 0.18, B + 0.18],
  ] as [number, number, number][]) {
    cyl(ctx.root, 0.028, 0.032, 0.34, M.brassDark, ax, ty + 0.17, tz, { seg: 12, cast: false });
    ball(ctx.root, 0.028, M.bulb, ax, ty + 0.36, tz, { cast: false, seg: 10 });
  }
  // dark ceiling and a quiet field of fibre-optic stars
  box(ctx.root, xE - xW - 0.1, 0.045, zS - zN - 0.1, M.charcoal, (xW + xE) / 2, ceilY - 0.045, zc, { cast: true });
  coveRing(ctx, ctx.root, xW + 0.2, xE - 0.2, zN + 0.2, zS - 0.25, ceilY - 0.065, materialCache.ledWarm);
  const rnd = makeRng(82);
  for (let i = 0; i < 46; i++) {
    const sx = xW + 0.35 + rnd() * (xE - xW - 0.7);
    const sz = -3.4 + rnd() * 4.2;
    ball(ctx.root, 0.014 + rnd() * 0.008, materialCache.bulb, sx, ceilY - 0.075, sz, { cast: false, receive: false, seg: 6 });
  }
  // 4K projector on a ceiling bracket, lens focused on the screen
  const pg = group(ctx.root, scx, ceilY - 0.32, -3.52, 0);
  rbox(pg, 0.4, 0.14, 0.46, M.black, 0, 0, 0, 0.025);
  cyl(pg, 0.02, 0.02, 0.26, M.charcoal, 0, 0.2, -0.04, { seg: 8 });
  box(pg, 0.26, 0.03, 0.3, M.charcoal, 0, 0.325, -0.04, { cast: false });
  cyl(pg, 0.052, 0.052, 0.07, M.charcoal, 0, -0.015, 0.245, { rx: Math.PI / 2, seg: 22 });
  const lens = cyl(pg, 0.038, 0.038, 0.012, materialCache.ledCool, 0, -0.015, 0.283, { rx: Math.PI / 2, seg: 22, cast: false });
  lens.receiveShadow = false;
  // Clean projection without volumetric fog cones.
  // speakers below the screen edge
  for (const s of [-1, 1]) {
    const sp = group(ctx.root, scx + s * 1.52, B + 0.82, zS - 0.28);
    rbox(sp, 0.28, 1.46, 0.3, M.charcoal, 0, 0, 0, 0.025);
    for (const dy of [-0.4, 0.06, 0.42]) cyl(sp, 0.095, 0.085, 0.035, M.black, 0, dy, -0.16, { rx: Math.PI / 2, seg: 20, cast: false });
    ctx.world.box(scx + s * 1.52 - 0.18, scx + s * 1.52 + 0.18, zS - 0.46, zS - 0.12, B, B + 1.56, "speaker");
  }
  // a low credenza / projector base on the north-east side wall
  const glow = fillLight(ctx, 0xffb987, 3.6, 5.5, scx, B + 1.8, -1.0);
  void glow;
  // wall-wash lights in each corner
  for (const [px, pz] of [
    [xW + 0.35, -4.0],
    [xE - 0.35, -4.0],
    [xW + 0.35, 0.9],
    [xE - 0.35, 0.9],
  ] as [number, number][]) {
    downlight(ctx, ctx.root, px, ceilY - 0.07, pz, 0.05);
  }
  // push the screen into the scene's context
  void scrW;
  void scrH;
  void B;
}

/* ================================================================== */
/*  Recessed balcony overlooking the society                           */
/* ================================================================== */

function buildBalcony(ctx: Ctx) {
  const M = ctx.mats;
  finishFloor(ctx, X(18) + 0.15, X(26) - 0.15, Z(36) + 0.12, Z(44) - 0.17, B, "terraceTile");
  // runner down the clear middle, leading to the railing
  rug(ctx, 0.61, B + 0.02, 0.4, 0.78, 1.7, 1, ["#7b6b57", "#dec9ac", "#3d362e"]);
  // two slim chairs facing the avenue, with a walkway between them
  for (const px of [-0.14, 1.36]) {
    balconyChair(ctx, ctx.root, px, B + 0.012, 0.55, Math.PI, M.linenWhite, M.teak);
    ctx.world.box(px - 0.31, px + 0.31, 0.24, 0.87, B, B + 0.9, "balcony chair");
  }
  // planters tucked into the two front corners
  pottedPlant(ctx, ctx.root, -0.31, B, 1.36, 0.7, M.terracotta, 2);
  ctx.world.box(-0.47, -0.15, 1.2, 1.5, B, B + 0.6, "balcony plant");
  pottedPlant(ctx, ctx.root, 1.53, B, 1.36, 0.7, M.stone, 1);
  ctx.world.box(1.37, 1.69, 1.2, 1.5, B, B + 0.6, "balcony plant");
  // glass balustrade at the open edge
  const railZ = Z(44) + 0.06;
  const railX0 = X(18) - 0.05;
  const railX1 = X(26) + 0.05;
  const glass = box(ctx.root, railX1 - railX0, 1.04, 0.02, M.glass, (railX0 + railX1) / 2, B + 0.54, railZ, { cast: false });
  glass.renderOrder = 2;
  box(ctx.root, railX1 - railX0, 0.055, 0.075, M.walnut, (railX0 + railX1) / 2, B + 1.08, railZ, { cast: true });
  for (const px of [railX0 + 0.03, (railX0 + railX1) / 2, railX1 - 0.03]) {
    cyl(ctx.root, 0.028, 0.028, 1.08, M.brass, px, B + 0.54, railZ, { seg: 12, cast: false });
  }
  ctx.world.box(railX0, railX1, railZ - 0.05, railZ + 0.05, B, B + 1.12, "balcony railing");
  ctx.world.floor(-0.68, 0.68, Z(36) - 0.2, Z(36) + 0.2, B, "first");
  for (const px of [0.15, 1.15]) downlight(ctx, ctx.root, px, C, 0.35, 0.055);
  downlight(ctx, ctx.root, 0.75, C, 1.05, 0.055);
  fillLight(ctx, 0xffcfa5, 3.2, 4.0, 0.7, C - 0.3, 0.4);
}

/* ================================================================== */
/*  Public entry point                                                 */
/* ================================================================== */

export function buildFirstFloor(ctx: Ctx) {
  // floor finishes in the north bedroom block
  finishFloor(ctx, -5.946, -1.614, -11.737, -7.1004, B, "oakDark");
  finishFloor(ctx, 1.614, 5.946, -11.737, -7.1004, B, "oakWarm");

  buildWizardBedroom(ctx);
  buildBedroom(ctx, B, "east", "first", "rust");
  buildBath(ctx, B, "west", 2);
  buildBath(ctx, B, "east", 3);

  buildUpperHall(ctx);
  buildLounge(ctx);
  buildLaundry(ctx);
  buildGaming(ctx);
  buildTheatre(ctx);
  buildBalcony(ctx);

  // Walnut display shelf properly mounted onto the SOLID west stairwell wall beside the stairs
  // (previously floated inside the open arch at Z(25)!)
  const galleryWallX = X(18) + 0.09; // east face of the solid west gallery wall
  const shelfZ = -2.65;
  box(ctx.root, 0.2, 0.045, 0.92, ctx.mats.walnut, galleryWallX + 0.1, B + 1.32, shelfZ, { cast: true });
  for (const dz of [-0.34, 0.34]) {
    // Slim brushed-brass wall brackets supporting the shelf from underneath
    box(ctx.root, 0.18, 0.018, 0.025, ctx.mats.brassDark, galleryWallX + 0.09, B + 1.29, shelfZ + dz, { cast: false });
    box(ctx.root, 0.022, 0.14, 0.025, ctx.mats.brassDark, galleryWallX + 0.014, B + 1.23, shelfZ + dz, { cast: false });
  }
  // Sculptural stone piece resting flush on top of the walnut shelf + small artwork above
  ball(ctx.root, 0.11, ctx.mats.stoneDark, galleryWallX + 0.1, B + 1.465, shelfZ, { sx: 0.75, sy: 1.15, sz: 0.95, seg: 16 });
  framedArt(ctx, ctx.root, galleryWallX + 0.012, B + 1.98, shelfZ, 0.56, 0.68, 2, "east");
  void TAU;
}
