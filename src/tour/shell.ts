import * as THREE from "three";
import { wallReliefMaterial, subdividedWallGeometry } from "./worldRelief";
import {
  ARCH_H,
  DOOR_H,
  EXT_T,
  F1,
  F2,
  FH,
  GY,
  HOUSE,
  INT_T,
  MAIN_DOOR_H,
  ROOF_TOP,
  STAIR,
  WALL_H,
  hx,
  hz,
} from "./core";
import type { Ctx } from "./context";
import { curtains } from "./furniture";
import { batchRigidPart } from './rigidBatch';
import { box, cyl, group, planeMesh, rbox } from "./lib";
import { CLUB_POOL } from "./poolLayout";

type Axis = "x" | "z";
type OpenKind = "door" | "window" | "arch";
type LeafKind = "single" | "double" | "glass" | "main" | "arch" | "slide";

interface CurtainSpec {
  color: number;
  inward: 1 | -1;
  fullDrop?: boolean;
  sheer?: boolean;
  tieback?: boolean;
  offsetFromWall?: number;
}

interface Opening {
  start: number;
  end: number;
  bottom: number;
  top: number;
  kind: OpenKind;
  leaf?: LeafKind;
  hinge?: "start" | "end";
  swing?: 1 | -1;
  mat?: THREE.Material;
  range?: number;
  mullions?: number;
  label?: string;
  backLabel?: string;
  trimMat?: THREE.Material;
  curtain?: CurtainSpec;
}

interface WallSpec {
  axis: Axis;
  at: number;
  from: number;
  to: number;
  thick: number;
  yBase: number;
  height: number;
  mat: THREE.Material;
  openings?: Opening[];
  tag?: string;
  noCollide?: boolean;
}

const win = (
  start: number,
  end: number,
  sill: number,
  head: number,
  mullions = 2,
  opt: { mat?: THREE.Material; curtain?: CurtainSpec } = {},
): Opening => ({
  start,
  end,
  bottom: sill,
  top: head,
  kind: "window",
  mullions,
  mat: opt.mat,
  curtain: opt.curtain,
});
const arch = (
  start: number,
  end: number,
  yBase: number,
  top = ARCH_H,
  opt: { label?: string; backLabel?: string; trimMat?: THREE.Material } = {},
): Opening => ({
  start,
  end,
  bottom: yBase,
  top: yBase + top,
  kind: "arch",
  leaf: "arch",
  label: opt.label,
  backLabel: opt.backLabel,
  trimMat: opt.trimMat,
});
const door = (
  start: number,
  end: number,
  yBase: number,
  opt: {
    leaf?: LeafKind;
    hinge?: "start" | "end";
    swing?: 1 | -1;
    mat?: THREE.Material;
    height?: number;
    range?: number;
    label?: string;
    backLabel?: string;
  } = {},
): Opening => ({
  start,
  end,
  bottom: yBase,
  top: yBase + (opt.height ?? DOOR_H),
  kind: "door",
  leaf: opt.leaf ?? "single",
  hinge: opt.hinge ?? "start",
  swing: opt.swing ?? 1,
  mat: opt.mat,
  range: opt.range,
  label: opt.label,
  backLabel: opt.backLabel,
});

/* ------------------------------------------------------------------ */
/*  Architectural door signage plaques (brushed brass on dark bronze)  */
/* ------------------------------------------------------------------ */

const plaqueTexCache = new Map<string, THREE.CanvasTexture>();

function makePlaqueTexture(text: string): THREE.CanvasTexture {
  if (plaqueTexCache.has(text)) return plaqueTexCache.get(text)!;
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 112;
  const ctx = c.getContext("2d")!;
  // Rich espresso-bronze background
  ctx.fillStyle = "#1f1a15";
  ctx.fillRect(0, 0, c.width, c.height);
  // Double brushed-brass hairline border
  ctx.strokeStyle = "#c9a566";
  ctx.lineWidth = 6;
  ctx.strokeRect(8, 8, c.width - 16, c.height - 16);
  ctx.strokeStyle = "rgba(201,165,102,0.42)";
  ctx.lineWidth = 2;
  ctx.strokeRect(18, 18, c.width - 36, c.height - 36);
  // Corner rivets
  ctx.fillStyle = "#c9a566";
  for (const [rx, ry] of [
    [28, 56],
    [c.width - 28, 56],
  ]) {
    ctx.beginPath();
    ctx.arc(rx, ry, 4.5, 0, Math.PI * 2);
    ctx.fill();
  }
  // Crisp uppercase text
  ctx.fillStyle = "#f4e5c7";
  ctx.font = "600 32px Manrope, Arial, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text.toUpperCase(), c.width / 2, c.height / 2 + 1, c.width - 90);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  plaqueTexCache.set(text, tex);
  return tex;
}

export function addDoorPlaque(
  ctx: Ctx,
  text: string,
  x: number,
  y: number,
  z: number,
  facingYaw: number,
  width = 0.62,
  height = 0.135,
) {
  const g = group(ctx.root, x, y, z, facingYaw);
  // a solid block that stands proud of any wall cladding, so the lettering is never buried
  rbox(g, width + 0.018, height + 0.018, 0.05, ctx.mats.brassDark, 0, 0, 0.02, 0.006, { cast: false });
  const mat = new THREE.MeshBasicMaterial({ map: makePlaqueTexture(text), toneMapped: false });
  planeMesh(g, width, height, mat, 0, 0, 0.0465, 0, 0, 0);
  return g;
}

/* ------------------------------------------------------------------ */
/*  Door leaves (auto-opening, so the plan's D1–D20 readings are live) */
/* ------------------------------------------------------------------ */

export function addDoorLeaf(
  ctx: Ctx,
  hinge: THREE.Vector3,
  width: number,
  height: number,
  dirX: number,
  dirZ: number,
  rotSign: 1 | -1,
  mat: THREE.Material,
  opt: { glass?: boolean; range?: number; thick?: number; knob?: boolean; trigger?: THREE.Vector3; away?: boolean; sfxKind?: "wood" | "gate" } = {},
) {
  const pivot = new THREE.Group();
  pivot.userData.noMerge = true;
  pivot.position.copy(hinge);
  const closedYaw = Math.atan2(-dirZ, dirX);
  pivot.rotation.y = closedYaw;
  ctx.root.add(pivot);

  const thick = opt.thick ?? 0.055;
  const leaf = group(pivot, 0, 0, 0);
  const g = opt.glass ? ctx.mats.glass : mat;
  const panel = rbox(leaf, width - 0.015, height - 0.02, thick, g, width / 2, height / 2, 0, 0.012);
  panel.castShadow = !opt.glass;
  if (!opt.glass) {
    // shallow routed panels for a joinery feel — rounded and nearly flush:
    // the sharp-edged proud boxes caught a 1px highlight/shadow line along
    // every panel border, which read as stray black lines across the door.
    for (const side of [-1, 1]) {
      const zoff = side * (thick / 2 + 0.0015);
      rbox(leaf, width * 0.64, height * 0.34, 0.005, mat, width / 2, height * 0.63, zoff, 0.0024, { cast: false });
      rbox(leaf, width * 0.64, height * 0.24, 0.005, mat, width / 2, height * 0.25, zoff, 0.0024, { cast: false });
    }
    if (opt.knob !== false) {
      for (const side of [-1, 1]) {
        const z = side * (thick / 2 + 0.035);
        cyl(leaf, 0.012, 0.012, 0.16, ctx.mats.brass, width - 0.11, height * 0.47, z, { rz: Math.PI / 2, cast: false });
        cyl(leaf, 0.022, 0.022, 0.05, ctx.mats.brass, width - 0.11, height * 0.47, z * 1.45, { rz: Math.PI / 2, cast: false });
      }
    }
  } else {
    // slim bronze stiles around the glass
    box(leaf, width, 0.06, thick + 0.01, mat, width / 2, 0.03, 0, { cast: false });
    box(leaf, width, 0.06, thick + 0.01, mat, width / 2, height - 0.03, 0, { cast: false });
    box(leaf, 0.06, height, thick + 0.01, mat, 0.03, height / 2, 0, { cast: false });
    box(leaf, 0.06, height, thick + 0.01, mat, width - 0.03, height / 2, 0, { cast: false });
  }

  // A custom trigger point lets wide gates open only when someone stands at their middle.
  batchRigidPart(leaf);
  pivot.userData.motionBounds = new THREE.Box3(new THREE.Vector3(hinge.x-width-.13,hinge.y-.1,hinge.z-width-.13),new THREE.Vector3(hinge.x+width+.13,hinge.y+height+.1,hinge.z+width+.13));
  const range = opt.trigger ? (opt.range ?? 2.35) : Math.max(opt.range ?? 2.35, 2.35);
  const mid = opt.trigger ?? hinge.clone().add(new THREE.Vector3((dirX * width) / 2, 0, (dirZ * width) / 2));
  let open = 0;
  let dirSign = 1;
  let wasNear = false;
  let readySfx = false;
  const sfxKind = opt.sfxKind ?? (opt.away ? "gate" : "wood");
  ctx.anim.push({
    update(_t, dt, px, py, pz) {
      const dx = px - mid.x;
      const dz = pz - mid.z;
      const near = dx * dx + dz * dz < range * range && Math.abs(py - hinge.y) < 2.2;
      if (!readySfx) {
        wasNear = near;
        readySfx = true;
      } else if (near !== wasNear) {
        wasNear = near;
        ctx.sfx?.door(near, sfxKind, px, py, pz, mid.x, hinge.y, mid.z);
      }
      if (opt.away && near && Math.abs(open) < 0.06) {
        // swing away from whichever side the visitor is standing on
        const side = ((px - hinge.x) * dirZ - (pz - hinge.z) * dirX) * rotSign;
        dirSign = side > 0 ? -1 : 1;
      }
      const target = near ? dirSign * rotSign * (Math.PI / 2) * 0.94 : 0;
      open += (target - open) * (1 - Math.exp(-(near ? 10.5 : 4.2) * dt));
      pivot.rotation.y = closedYaw + open;
    },
  });
  return pivot;
}

/* ------------------------------------------------------------------ */
/*  Windows                                                            */
/* ------------------------------------------------------------------ */

/**
 * Two glass shutters that slide apart horizontally into the wall when someone
 * approaches, then close again behind them.
 */
function addSlidingDoor(ctx: Ctx, spec: WallSpec, a: number, b: number, bottom: number, h: number) {
  const M = ctx.mats;
  const w = (b - a) / 2;
  const mid = (a + b) / 2;
  const alongX = spec.axis === "x";
  const place = (g: THREE.Object3D, along: number) => {
    if (alongX) g.position.set(along, bottom, spec.at);
    else {
      g.position.set(spec.at, bottom, along);
      g.rotation.y = -Math.PI / 2;
    }
  };
  const frame = new THREE.Group();
  place(frame, mid);
  ctx.root.add(frame);
  box(frame, b - a + 0.1, 0.07, spec.thick + 0.04, M.trim, 0, h - 0.035, 0, { cast: false });
  box(frame, b - a, 0.012, 0.09, M.brass, 0, 0.012, 0, { cast: false });
  for (const s of [-1, 1]) box(frame, 0.04, h, spec.thick + 0.04, M.trim, s * (w + 0.012), h / 2, 0, { cast: false });
  const panels: THREE.Group[] = [];
  for (const s of [-1, 1]) {
    const p = new THREE.Group();
    p.userData.noMerge = true;
    place(p, mid + (s * w) / 2);
    ctx.root.add(p);
    const ph = h - 0.09;
    const glass = box(p, w - 0.02, ph, 0.024, M.glass, 0, ph / 2 + 0.015, 0, { cast: false, receive: false });
    glass.renderOrder = 2;
    box(p, w, 0.07, 0.045, M.trim, 0, 0.05, 0, { cast: false });
    box(p, w, 0.06, 0.045, M.trim, 0, ph - 0.01, 0, { cast: false });
    for (const e of [-1, 1]) box(p, 0.05, ph, 0.045, M.trim, e * (w / 2 - 0.025), ph / 2 + 0.015, 0, { cast: false });
    for (const f of [-1, 1]) box(p, 0.02, 0.5, 0.02, M.brass, -s * (w / 2 - 0.09), 1.05, f * 0.04, { cast: false });
    batchRigidPart(p);
    panels.push(p);
  }
  const cx = alongX ? mid : spec.at;
  const cz = alongX ? spec.at : mid;
  let open = 0;
  let wasNear = false;
  let readySfx = false;
  ctx.anim.push({
    update(_t, dt, px, py, pz) {
      const near = (px - cx) * (px - cx) + (pz - cz) * (pz - cz) < 2.1 * 2.1 && Math.abs(py - bottom) < 2.0;
      if (!readySfx) {
        wasNear = near;
        readySfx = true;
      } else if (near !== wasNear) {
        wasNear = near;
        ctx.sfx?.door(near, "slide", px, py, pz, cx, bottom, cz);
      }
      open += ((near ? 1 : 0) - open) * (1 - Math.exp(-(near ? 7 : 3.5) * dt));
      panels.forEach((p, i) => {
        const s = i === 0 ? -1 : 1;
        const along = mid + s * (w / 2 + open * (w - 0.03));
        if (alongX) p.position.x = along;
        else p.position.z = along;
      });
    },
  });
}

function buildWindow(ctx: Ctx, spec: WallSpec, o: Opening) {
  const { mats } = ctx;
  const along = o.end - o.start;
  const height = o.top - o.bottom;
  const cy = (o.bottom + o.top) / 2;
  const c = (o.start + o.end) / 2;
  const frameMat = o.mat ?? mats.trim;
  const g = group(ctx.root);
  if (spec.axis === "x") {
    ctx.world.box(o.start, o.end, spec.at - spec.thick / 2, spec.at + spec.thick / 2, o.bottom, o.top, "window glazing");
  } else {
    ctx.world.box(spec.at - spec.thick / 2, spec.at + spec.thick / 2, o.start, o.end, o.bottom, o.top, "window glazing");
  }
  const frameT = 0.055;
  const depth = Math.min(0.12, spec.thick);
  const horizontal = spec.axis === "x";

  const addBar = (len: number, h: number, d: number, x: number, y: number, z: number) =>
    box(g, len, h, d, frameMat, x, y, z, { cast: false, receive: false });

  if (horizontal) {
    // wall along x at z = spec.at
    const z = spec.at;
    addBar(along, frameT, depth, c, o.bottom + frameT / 2, z);
    addBar(along, frameT, depth, c, o.top - frameT / 2, z);
    addBar(frameT, height, depth, o.start + frameT / 2, cy, z);
    addBar(frameT, height, depth, o.end - frameT / 2, cy, z);
    const count = o.mullions ?? Math.max(1, Math.round(along / 0.85));
    for (let i = 1; i < count; i++) {
      addBar(0.045, height, depth * 0.72, o.start + (along * i) / count, cy, z);
    }
    addBar(along, 0.032, depth * 0.6, c, cy + 0.02, z);
    box(g, along + 0.08, 0.055, spec.thick + 0.12, mats.stone, c, o.bottom - 0.028, z, { cast: false });
    box(g, along, height, 0.016, mats.glass, c, cy, z, { cast: false, receive: false });
  } else {
    const x = spec.at;
    addBar(depth, frameT, along, x, o.bottom + frameT / 2, c);
    addBar(depth, frameT, along, x, o.top - frameT / 2, c);
    addBar(depth, height, frameT, x, cy, o.start + frameT / 2);
    addBar(depth, height, frameT, x, cy, o.end - frameT / 2);
    const count = o.mullions ?? Math.max(1, Math.round(along / 0.85));
    for (let i = 1; i < count; i++) {
      addBar(depth * 0.72, height, 0.045, x, cy, o.start + (along * i) / count);
    }
    addBar(depth * 0.6, 0.032, along, x, cy + 0.02, c);
    box(g, spec.thick + 0.12, 0.055, along + 0.08, mats.stone, x, o.bottom - 0.028, c, { cast: false });
    box(g, 0.016, height, along, mats.glass, x, cy, c, { cast: false, receive: false });
  }
  // Automatically hang bespoke pleated curtains on the inside face of every window.
  if (o.curtain) {
    const cs = o.curtain;
    const wallHalf = spec.thick / 2 + (cs.offsetFromWall ?? 0);
    const full = cs.fullDrop ?? false;
    const yTop = full ? spec.yBase + WALL_H - 0.14 : Math.min(spec.yBase + WALL_H - 0.12, o.top + 0.16);
    const drop = full
      ? Math.max(1.2, yTop - spec.yBase - 0.04)
      : Math.max(0.75, yTop - o.bottom + 0.18);
    if (horizontal) {
      curtains(ctx, ctx.root, c, yTop, spec.at + cs.inward * wallHalf, along, 0, drop, 0.02, undefined, {
        color: cs.color,
        sheer: cs.sheer ?? true,
        tieback: cs.tieback ?? full,
        inwardSign: cs.inward,
      });
    } else {
      curtains(ctx, ctx.root, spec.at + cs.inward * wallHalf, yTop, c, along, Math.PI / 2, drop, 0.02, undefined, {
        color: cs.color,
        sheer: cs.sheer ?? true,
        tieback: cs.tieback ?? full,
        inwardSign: cs.inward,
      });
    }
  }
}

/* ------------------------------------------------------------------ */
/*  Walls with openings                                                */
/* ------------------------------------------------------------------ */

function buildWall(ctx: Ctx, spec: WallSpec) {
  const from = Math.min(spec.from, spec.to);
  const to = Math.max(spec.from, spec.to);
  const ops = (spec.openings ?? []).slice().sort((a, b) => a.start - b.start);
  const y0 = spec.yBase;
  const y1 = spec.yBase + spec.height;

  const piece = (a: number, b: number, bottom: number, top: number) => {
    if (b - a < 0.004 || top - bottom < 0.004) return;
    const len = b - a;
    const cy = (bottom + top) / 2;
    let m: THREE.Mesh;
    const w = spec.axis === "x" ? len : spec.thick;
    const d = spec.axis === "x" ? spec.thick : len;
    const px = spec.axis === "x" ? (a + b) / 2 : spec.at;
    const pz = spec.axis === "x" ? spec.at : (a + b) / 2;
    const relief = spec.mat === ctx.mats.plaster || spec.mat === ctx.mats.exterior;
    if (relief) {
      m = new THREE.Mesh(subdividedWallGeometry(w, top - bottom, d), wallReliefMaterial(spec.mat, spec.mat === ctx.mats.exterior));
      m.position.set(px, cy, pz);
      m.castShadow = true;
      m.receiveShadow = true;
      ctx.root.add(m);
    } else {
      m = box(ctx.root, w, top - bottom, d, spec.mat, px, cy, pz, { cast: true, receive: true });
    }
    if (!spec.noCollide) ctx.world.box(px - w / 2, px + w / 2, pz - d / 2, pz + d / 2, bottom, top, spec.tag ?? "wall");
    m.name = spec.tag ?? "wall";
    m.userData.traceSolid = !spec.mat.transparent;
  };

  let cursor = from;
  for (const o of ops) {
    const a = Math.max(from, o.start);
    const b = Math.min(to, o.end);
    if (b <= cursor) continue;
    if (a > cursor + 0.001) piece(cursor, a, y0, y1);
    if (o.bottom > y0 + 0.002) piece(a, b, y0, o.bottom);
    if (o.top < y1 - 0.002) piece(a, b, o.top, y1);
    cursor = Math.max(cursor, b);
  }
  if (cursor < to - 0.001) piece(cursor, to, y0, y1);

  for (const o of ops) {
    const a = Math.max(from, o.start);
    const b = Math.min(to, o.end);
    if (b - a < 0.02) continue;
    if (o.kind === "window") {
      buildWindow(ctx, spec, o);
    } else if (o.kind === "door") {
      const leaf = o.leaf ?? "single";
      const h = o.top - o.bottom;
      const mid = spec.axis === "x" ? new THREE.Vector3(0, o.bottom, spec.at) : new THREE.Vector3(spec.at, o.bottom, 0);
      const atStart = (): THREE.Vector3 =>
        spec.axis === "x" ? new THREE.Vector3(a, o.bottom, spec.at) : new THREE.Vector3(spec.at, o.bottom, a);
      const atEnd = (): THREE.Vector3 =>
        spec.axis === "x" ? new THREE.Vector3(b, o.bottom, spec.at) : new THREE.Vector3(spec.at, o.bottom, b);
      const dirAlong: [number, number] = spec.axis === "x" ? [1, 0] : [0, 1];
      const w = b - a;
      const mat = o.mat ?? ctx.mats.walnut;
      const swing = (o.swing ?? 1) as 1 | -1;
      if (leaf === "slide") {
        addSlidingDoor(ctx, spec, a, b, o.bottom, h);
      } else if (leaf === "double" || leaf === "main") {
        const r = leaf === "main" ? 2.9 : 2.0;
        addDoorLeaf(ctx, atStart(), w / 2 - 0.008, h, dirAlong[0], dirAlong[1], swing, mat, {
          range: r,
          thick: 0.075,
          knob: true,
          glass: false,
        });
        addDoorLeaf(
          ctx,
          atEnd(),
          w / 2 - 0.008,
          h,
          -dirAlong[0],
          -dirAlong[1],
          swing === 1 ? -1 : 1,
          mat,
          { range: r, thick: 0.075, knob: true, glass: false },
        );
      } else {
        const hinge = o.hinge === "end" ? atEnd() : atStart();
        const sign = o.hinge === "end" ? -1 : 1;
        addDoorLeaf(ctx, hinge, w - 0.016, h, dirAlong[0] * sign, dirAlong[1] * sign, swing, mat, {
          range: o.range ?? (leaf === "glass" ? 2.2 : 1.9),
          thick: leaf === "glass" ? 0.05 : 0.055,
          knob: leaf !== "glass",
          glass: leaf === "glass",
        });
      }
      if (leaf === "glass") {
        // glass door leaf material is the bronze/steel frame; keep a visible threshold
        void mid;
      }
    } else if (o.kind === "arch" && o.trimMat) {
      // Elegant wood/teak architrave casing framing open doorways (no door leaf)
      const h = o.top - o.bottom;
      const tDepth = spec.thick + 0.05;
      const jambT = 0.06;
      if (spec.axis === "x") {
        box(ctx.root, jambT, h, tDepth, o.trimMat, a + jambT / 2, o.bottom + h / 2, spec.at, { cast: false });
        box(ctx.root, jambT, h, tDepth, o.trimMat, b - jambT / 2, o.bottom + h / 2, spec.at, { cast: false });
        box(ctx.root, b - a + 0.06, 0.075, tDepth + 0.02, o.trimMat, (a + b) / 2, o.top - 0.015, spec.at, { cast: false });
      } else {
        box(ctx.root, tDepth, h, jambT, o.trimMat, spec.at, o.bottom + h / 2, a + jambT / 2, { cast: false });
        box(ctx.root, tDepth, h, jambT, o.trimMat, spec.at, o.bottom + h / 2, b - jambT / 2, { cast: false });
        box(ctx.root, tDepth + 0.02, 0.075, b - a + 0.06, o.trimMat, spec.at, o.top - 0.015, (a + b) / 2, { cast: false });
      }
    }

    // Add brushed-brass & bronze header plaques above doors / openings
    if ((o.kind === "door" || o.kind === "arch") && (o.label || o.backLabel)) {
      const c = (a + b) / 2;
      // centred in the band of wall above the opening
      const lintel = spec.yBase + spec.height - o.top;
      const py = o.top + Math.min(0.2, Math.max(0.07, lintel / 2));
      const off = spec.thick / 2 + 0.002;
      if (spec.axis === "x") {
        if (o.label) addDoorPlaque(ctx, o.label, c, py, spec.at + off, 0, Math.min(0.84, Math.max(0.56, (b - a) * 0.56)));
        if (o.backLabel) addDoorPlaque(ctx, o.backLabel, c, py, spec.at - off, Math.PI, Math.min(0.84, Math.max(0.56, (b - a) * 0.56)));
      } else {
        if (o.label) addDoorPlaque(ctx, o.label, spec.at + off, py, c, Math.PI / 2, Math.min(0.84, Math.max(0.56, (b - a) * 0.56)));
        if (o.backLabel) addDoorPlaque(ctx, o.backLabel, spec.at - off, py, c, -Math.PI / 2, Math.min(0.84, Math.max(0.56, (b - a) * 0.56)));
      }
    }
  }
}

/* ------------------------------------------------------------------ */
/*  Stairs                                                             */
/* ------------------------------------------------------------------ */

function buildFlight(ctx: Ctx, base: number, solid: boolean) {
  const g = group(ctx.root);
  const L = STAIR.zBot - STAIR.zTop;
  const tread = L / STAIR.treads;
  const rise = FH / STAIR.risers;
  const width = STAIR.x1 - STAIR.x0;
  const xc = (STAIR.x0 + STAIR.x1) / 2;
  for (let i = 0; i < STAIR.treads; i++) {
    const top = base + (i + 1) * rise;
    const zFar = STAIR.zBot - i * tread;
    const zNear = STAIR.zBot - (i + 1) * tread;
    const bottom = solid ? base : top - 0.17;
    const h = top - bottom;
    rbox(g, width, h, tread + 0.012, ctx.mats.stone, xc, bottom + h / 2, (zFar + zNear) / 2, 0.012, {
      cast: true,
      receive: true,
    });
    // walnut nosing catches the light on every tread
    box(g, width - 0.02, 0.028, 0.035, ctx.mats.walnut, xc, top + 0.003, zFar - 0.004, { cast: false });
    if (i % 2 === 0) {
      box(g, width - 0.02, 0.008, tread * 0.55, ctx.mats.velvetOlive, xc, top + 0.012, (zFar + zNear) / 2, {
        cast: false,
      });
    }
  }
  // slim teak handrail, both wall side and open side
  const slope = Math.atan2(FH, L);
  const railLen = Math.hypot(L, FH);
  for (const x of [STAIR.x0 - 0.045, STAIR.x1 + 0.045]) {
    const rail = box(g, 0.055, 0.06, railLen + 0.25, ctx.mats.walnut, x, base + FH / 2 + 0.96, (STAIR.zTop + STAIR.zBot) / 2, {
      rx: slope,
    });
    rail.castShadow = true;
  }
  // brass brackets on the wall side
  for (let i = 0; i < 4; i++) {
    const z = STAIR.zTop + ((i + 0.5) / 4) * L;
    const t = (STAIR.zBot - z) / L;
    const y = base + t * FH + 0.9;
    cyl(g, 0.015, 0.015, 0.11, ctx.mats.brass, STAIR.x1 + 0.02, y, z, { rz: Math.PI / 2, cast: false });
  }
  // glass guarding on the open west side of the stairwell. The upper flight's
  // guard stops short of the foot so the bridge from the gallery can step onto
  // the first treads. (The support model still prevents any fall into the well.)
  const guardBottom = solid ? GY + 0.15 : F1;
  const guardTop = solid ? F1 + 0.02 : F2 + 0.02;
  const guardStartZ = STAIR.zTop + 0.3;
  const guardEndZ = solid ? STAIR.zBot : -2.2;
  const guardLen = guardEndZ - guardStartZ;
  const guardMid = (guardStartZ + guardEndZ) / 2;
  const guard = box(g, 0.022, guardTop - guardBottom, guardLen, ctx.mats.glass, STAIR.x0 - 0.055, (guardBottom + guardTop) / 2, guardMid, { cast: false });
  guard.renderOrder = 2;
  for (let i = 0; i <= 4; i++) {
    const gz = guardStartZ + (i / 4) * guardLen;
    cyl(g, 0.022, 0.022, guardTop - guardBottom, ctx.mats.brass, STAIR.x0 - 0.055, (guardBottom + guardTop) / 2, gz, { cast: false });
  }
  ctx.world.box(STAIR.x0 - 0.085, STAIR.x0 - 0.03, guardStartZ, guardEndZ, guardBottom, guardTop, "stair guard");
  void xc;
}

function buildStairs(ctx: Ctx) {
  buildFlight(ctx, GY, true);
  buildFlight(ctx, F1, false);
  // open west gallery guard at first floor (between gallery and the double-height stairwell)
  const g = group(ctx.root);
  const gStartZ = STAIR.zTop + 0.3;
  const gEndZ = -2.2;
  const len = gEndZ - gStartZ;
  const zMid = (gStartZ + gEndZ) / 2;
  const glass = box(g, 0.022, 1.0, len, ctx.mats.glass, STAIR.x0 - 0.075, F1 + 0.5, zMid, { cast: false });
  glass.renderOrder = 2;
  box(g, 0.07, 0.05, len + 0.05, ctx.mats.walnut, STAIR.x0 - 0.075, F1 + 1.03, zMid, { cast: true });
  for (let i = 0; i <= 4; i++) {
    cyl(g, 0.024, 0.024, 1.02, ctx.mats.brass, STAIR.x0 - 0.075, F1 + 0.51, gStartZ + (i / 4) * len, { cast: false });
  }
  ctx.world.box(STAIR.x0 - 0.11, STAIR.x0 - 0.04, gStartZ, gEndZ, F1, F1 + 1.08, "gallery guard");

  // terrace-level guard around the stair opening inside the mumty
  const tg = group(ctx.root);
  const terraceLen = STAIR.zBot - gStartZ;
  const terraceMid = (gStartZ + STAIR.zBot) / 2;
  box(tg, 0.022, 1.0, terraceLen, ctx.mats.glass, STAIR.x0 - 0.075, F2 + 0.5, terraceMid, { cast: false });
  box(tg, 0.07, 0.05, terraceLen + 0.05, ctx.mats.walnut, STAIR.x0 - 0.075, F2 + 1.03, terraceMid, { cast: true });
  box(tg, STAIR.x1 - STAIR.x0, 1.0, 0.022, ctx.mats.glass, (STAIR.x0 + STAIR.x1) / 2, F2 + 0.5, STAIR.zBot + 0.06, { cast: false });
  box(tg, STAIR.x1 - STAIR.x0 + 0.1, 0.05, 0.07, ctx.mats.walnut, (STAIR.x0 + STAIR.x1) / 2, F2 + 1.03, STAIR.zBot + 0.06);
  ctx.world.box(STAIR.x0 - 0.11, STAIR.x0 - 0.04, gStartZ, STAIR.zBot, F2, F2 + 1.08, "terrace stair guard");
  ctx.world.box(STAIR.x0, STAIR.x1, STAIR.zBot + 0.02, STAIR.zBot + 0.11, F2, F2 + 1.08, "terrace stair guard");
}

/* ------------------------------------------------------------------ */
/*  Slabs, finishes and the roof terrace                               */
/* ------------------------------------------------------------------ */

function slabPiece(
  ctx: Ctx,
  xMin: number,
  xMax: number,
  zMin: number,
  zMax: number,
  yTop: number,
  thick: number,
  mat: THREE.Material,
  topMat?: THREE.Material,
) {
  const g = group(ctx.root);
  const b = box(g, xMax - xMin, thick, zMax - zMin, mat, (xMin + xMax) / 2, yTop - thick / 2, (zMin + zMax) / 2, {
    cast: false,
    receive: true,
  });
  b.name = "slab";
  b.userData.traceSolid = !mat.transparent;
  if (topMat) {
    const t = box(g, xMax - xMin, 0.008, zMax - zMin, topMat, (xMin + xMax) / 2, yTop + 0.004, (zMin + zMax) / 2, {
      cast: false,
      receive: true,
    });
    t.name = "finish";
  }
}

export function buildShell(ctx: Ctx) {
  const M = ctx.mats;
  const { x0, x1, z0, z1 } = HOUSE;
  const xo0 = x0 - EXT_T / 2;
  const xo1 = x1 + EXT_T / 2;
  const zo0 = z0 - EXT_T / 2;
  const zo1 = z1 + EXT_T / 2;
  const gY = GY;
  const f1 = F1;
  const f2 = F2;

  /* ---------------- slabs & floor finishes ---------------- */
  // plinth / ground floor
  slabPiece(ctx, xo0, xo1, zo0, zo1, gY, 0.22, M.concrete, M.stone);

  // first-floor slab pieces around the stairwell void
  slabPiece(ctx, xo0, xo1, zo0, hz(24), f1, 0.15, M.plaster, M.stone);
  slabPiece(ctx, xo0, -0.52, hz(24), zo1, f1, 0.15, M.plaster, M.stone);
  slabPiece(ctx, -0.52, 0.62, hz(24), zo1, f1, 0.15, M.plaster, M.stone);
  slabPiece(ctx, 0.62, 1.73, hz(24), STAIR.zTop, f1, 0.15, M.plaster, M.stone);
  slabPiece(ctx, 0.62, 1.73, STAIR.zBot, zo1, f1, 0.15, M.plaster, M.stone);
  slabPiece(ctx, 1.73, xo1, hz(24), zo1, f1, 0.15, M.plaster, M.stone);

  // terrace slab (top of the first floor) with stair opening
  slabPiece(ctx, xo0, xo1, zo0, hz(24), f2, 0.15, M.plaster, M.stone);
  slabPiece(ctx, xo0, 0.62, hz(24), zo1, f2, 0.15, M.plaster, M.stone);
  slabPiece(ctx, 0.62, 1.73, hz(24), STAIR.zTop, f2, 0.15, M.plaster, M.stone);
  slabPiece(ctx, 0.62, 1.73, STAIR.zBot, zo1, f2, 0.15, M.plaster, M.stone);
  slabPiece(ctx, 1.73, xo1, hz(24), zo1, f2, 0.15, M.plaster, M.stone);

  /* ---------------- ground floor walls ---------------- */
  const X = hx;
  const Z = hz;

  // exterior — every window receives bespoke pleated luxury curtains facing into its room
  buildWall(ctx, {
    axis: "x", at: z0, from: x0, to: x1, thick: EXT_T, yBase: gY, height: WALL_H, mat: M.exterior, tag: "north exterior G",
    openings: [
      win(X(4), X(11), gY + 1.0, gY + 2.5, 2, { curtain: { color: 0x6f7a62, inward: 1, fullDrop: false, sheer: true, tieback: false, offsetFromWall: 0.08 } }), // Bedroom 1 (sage)
      win(X(16), X(19), gY + 1.35, gY + 2.45, 1, { curtain: { color: 0xe7dfd1, inward: 1, fullDrop: false, sheer: true, tieback: false } }), // Bath 1
      win(X(21), X(24), gY + 1.35, gY + 2.45, 1, { curtain: { color: 0xe7dfd1, inward: 1, fullDrop: false, sheer: true, tieback: false } }), // Bath 2
      win(X(29), X(36), gY + 1.0, gY + 2.5, 2, { curtain: { color: 0xb6936a, inward: 1, fullDrop: false, sheer: true, tieback: false, offsetFromWall: 0.08 } }), // Bedroom 2 (camel)
    ],
  });
  buildWall(ctx, {
    axis: "x", at: z1, from: x0, to: x1, thick: EXT_T, yBase: gY, height: WALL_H, mat: M.exterior, tag: "south exterior G",
    openings: [
      win(X(3), X(13), gY + 0.42, gY + 2.55, 3, { curtain: { color: 0xcabaa0, inward: -1, fullDrop: true, sheer: true, tieback: true } }), // Living room (champagne)
      door(X(19), X(23), gY, { leaf: "main", swing: 1, mat: M.fluted, height: MAIN_DOOR_H, range: 3.0, label: "D1 · Main Entrance", backLabel: "Exit · Garden & Gate" }),
      win(X(30), X(36), gY + 1.15, gY + 2.42, 2, { curtain: { color: 0xded4c3, inward: -1, fullDrop: false, sheer: true, tieback: false } }), // Kitchen south
    ],
  });
  buildWall(ctx, {
    axis: "z", at: x0, from: z0, to: z1, thick: EXT_T, yBase: gY, height: WALL_H, mat: M.exterior, tag: "west exterior G",
    openings: [
      win(Z(4), Z(10), gY + 1.0, gY + 2.5, 2, { curtain: { color: 0x6f7a62, inward: 1, fullDrop: true, sheer: true, tieback: true } }), // Bedroom 1 west
      win(Z(18), Z(22), gY + 1.25, gY + 2.42, 1, { curtain: { color: 0xcabaa0, inward: 1, fullDrop: false, sheer: true, tieback: false } }), // Ground passage west
      win(Z(28), Z(38), gY + 0.42, gY + 2.55, 3, { curtain: { color: 0xcabaa0, inward: 1, fullDrop: true, sheer: true, tieback: true } }), // Living room west
    ],
  });
  buildWall(ctx, {
    axis: "z", at: x1, from: z0, to: z1, thick: EXT_T, yBase: gY, height: WALL_H, mat: M.exterior, tag: "east exterior G",
    openings: [
      win(Z(4), Z(10), gY + 1.0, gY + 2.5, 2, { curtain: { color: 0xb6936a, inward: -1, fullDrop: true, sheer: true, tieback: true } }), // Bedroom 2 east
      win(Z(18), Z(21), gY + 1.35, gY + 2.42, 1, { curtain: { color: 0xe7dfd1, inward: -1, fullDrop: false, sheer: true, tieback: false } }), // Guest WC east
      win(Z(28), Z(34), gY + 1.15, gY + 2.42, 2, { curtain: { color: 0xded4c3, inward: -1, fullDrop: false, sheer: true, tieback: false } }), // Kitchen east
    ],
  });

  // interior ground floor
  const IN: Omit<WallSpec, "mat"> = { axis: "z", at: 0, from: 0, to: 0, thick: INT_T, yBase: gY, height: WALL_H };
  buildWall(ctx, { ...IN, axis: "x", at: Z(8), from: X(15), to: X(25), mat: M.plaster, tag: "bath / prayer G" });
  buildWall(ctx, {
    ...IN, axis: "x", at: Z(16), from: X(0), to: X(40), mat: M.plaster, tag: "bedroom / hall G",
    openings: [
      door(X(5), X(8.5), gY, { hinge: "start", swing: 1, label: "D5 · Bedroom 1", backLabel: "Hall / Lobby" }),
      // Prayer Room: door removed per request — open ceremonial teak arch
      arch(X(18), X(21.5), gY, ARCH_H, { label: "O4 · Prayer Room", backLabel: "Hall / Lobby", trimMat: M.teak }),
      door(X(30), X(33.5), gY, { hinge: "end", swing: -1, label: "D6 · Bedroom 2", backLabel: "Hall / Lobby" }),
    ],
  });
  buildWall(ctx, {
    ...IN, axis: "x", at: Z(24), from: X(0), to: X(40), mat: M.plaster, tag: "hall / south G",
    openings: [
      door(X(6), X(10), gY, { hinge: "end", swing: 1, label: "Hall / Lobby", backLabel: "D2 · Living Room" }),
      // Full-width foyer/stair opening so stairs and lobby flow seamlessly
      arch(X(18), X(26), gY, ARCH_H, { label: "Hall / Lobby", backLabel: "O1 · Foyer & Stairs" }),
      door(X(28), X(32), gY, { hinge: "start", swing: -1, label: "Hall / Lobby", backLabel: "D4 · Kitchen & Dining" }),
    ],
  });
  buildWall(ctx, {
    ...IN, axis: "z", at: X(15), from: Z(0), to: Z(16), mat: M.plaster, tag: "bed1 / bath G",
    openings: [door(Z(1.5), Z(4.5), gY, { hinge: "start", swing: -1, mat: M.oak, label: "Bedroom 1", backLabel: "D9 · Bath 1" })],
  });
  buildWall(ctx, { ...IN, axis: "z", at: X(20), from: Z(0), to: Z(8), mat: M.plaster, tag: "bath split G" });
  buildWall(ctx, {
    ...IN, axis: "z", at: X(25), from: Z(0), to: Z(16), mat: M.plaster, tag: "bed2 / bath G",
    openings: [door(Z(1.5), Z(4.5), gY, { hinge: "start", swing: 1, mat: M.oak, label: "D10 · Bath 2", backLabel: "Bedroom 2" })],
  });
  buildWall(ctx, {
    ...IN, axis: "z", at: X(18), from: Z(24), to: Z(44), mat: M.plaster, tag: "living / foyer G",
    openings: [arch(Z(35), Z(41), gY, ARCH_H, { label: "O2 · Living Room", backLabel: "Foyer & Stairs" })],
  });
  buildWall(ctx, {
    ...IN, axis: "z", at: X(26), from: Z(24), to: Z(44), mat: M.plaster, tag: "foyer / kitchen G",
    openings: [door(Z(37), Z(41), gY, { hinge: "end", swing: -1, mat: M.oak, label: "Foyer & Stairs", backLabel: "D3 · Kitchen" })],
  });
  buildWall(ctx, {
    ...IN, axis: "z", at: X(34), from: Z(16), to: Z(24), mat: M.plaster, tag: "hall / WC G",
    openings: [door(Z(19), Z(22), gY, { hinge: "start", swing: -1, mat: M.oak, label: "Hall / Lobby", backLabel: "D8 · Guest WC" })],
  });

  /* ---------------- first floor walls ---------------- */
  // exterior (balcony bay x18–26 is intentionally absent at the south wall)
  buildWall(ctx, {
    axis: "x", at: z0, from: x0, to: x1, thick: EXT_T, yBase: f1, height: WALL_H, mat: M.exterior, tag: "north exterior F1",
    openings: [
      win(X(4), X(11), f1 + 1.0, f1 + 2.5, 2, { curtain: { color: 0x63212b, inward: 1, fullDrop: false, sheer: true, tieback: true, offsetFromWall: 0.08 } }), // Bedroom 3
      win(X(16), X(19), f1 + 1.35, f1 + 2.45, 1, { curtain: { color: 0xe7dfd1, inward: 1, fullDrop: false, sheer: true, tieback: false } }), // Bath 3
      win(X(21), X(24), f1 + 1.35, f1 + 2.45, 1, { curtain: { color: 0xe7dfd1, inward: 1, fullDrop: false, sheer: true, tieback: false } }), // Bath 4
      win(X(29), X(36), f1 + 1.0, f1 + 2.5, 2, { curtain: { color: 0x9b5a42, inward: 1, fullDrop: false, sheer: true, tieback: false, offsetFromWall: 0.08 } }), // Bedroom 4 (rust)
    ],
  });
  buildWall(ctx, {
    axis: "x", at: z1, from: x0, to: X(18), thick: EXT_T, yBase: f1, height: WALL_H, mat: M.exterior, tag: "south exterior F1 west",
    openings: [win(X(3), X(13), f1 + 0.72, f1 + 2.52, 3)], // Gaming south
  });
  buildWall(ctx, {
    axis: "x", at: z1, from: X(26), to: x1, thick: EXT_T, yBase: f1, height: WALL_H, mat: M.exterior, tag: "south exterior F1 east",
    openings: [win(X(30), X(36), f1 + 1.15, f1 + 2.42, 2)], // Theatre south behind acoustic screen (sealed)
  });
  buildWall(ctx, {
    axis: "z", at: x0, from: z0, to: z1, thick: EXT_T, yBase: f1, height: WALL_H, mat: M.exterior, tag: "west exterior F1",
    openings: [
      door(Z(4), Z(10), f1, { leaf: "slide", height: 2.4, label: "D21 · Balcony", backLabel: "Bedroom 3" }), // Bedroom 3 west
      win(Z(28), Z(38), f1 + 0.72, f1 + 2.52, 3), // Gaming west
    ],
  });
  buildWall(ctx, {
    axis: "z", at: x1, from: z0, to: z1, thick: EXT_T, yBase: f1, height: WALL_H, mat: M.exterior, tag: "east exterior F1",
    openings: [
      door(Z(4), Z(10), f1, { leaf: "slide", height: 2.4, label: "Bedroom 4", backLabel: "D22 · Balcony" }), // Bedroom 4 east
      win(Z(18), Z(21), f1 + 1.35, f1 + 2.42, 1, { curtain: { color: 0xded4c3, inward: -1, fullDrop: false, sheer: true, tieback: false } }), // Laundry east
    ],
  });
  // Open transition between first-floor stair bay/gallery and Balcony (wall & door D19 removed!)
  // Thin architectural soffit header only — full 8 ft wide walkable clearance below.
  box(ctx.root, X(26) - X(18), 0.16, 0.2, M.exterior, (X(18) + X(26)) / 2, f1 + WALL_H - 0.08, Z(36), { cast: true });
  box(ctx.root, X(26) - X(18), 0.012, 0.12, M.brass, (X(18) + X(26)) / 2, f1 + 0.018, Z(36), { cast: false });
  addDoorPlaque(ctx, "O6 · Balcony", (X(18) + X(26)) / 2, f1 + WALL_H - 0.1, Z(36) - 0.105, Math.PI, 0.64);
  addDoorPlaque(ctx, "Stairs / Landing", (X(18) + X(26)) / 2, f1 + WALL_H - 0.1, Z(36) + 0.105, 0, 0.68);

  // interior first floor
  const IN1: Omit<WallSpec, "mat"> = { axis: "z", at: 0, from: 0, to: 0, thick: INT_T, yBase: f1, height: WALL_H };
  buildWall(ctx, { ...IN1, axis: "x", at: Z(8), from: X(15), to: X(25), mat: M.plaster, tag: "bath / lounge F1" });
  buildWall(ctx, {
    ...IN1, axis: "x", at: Z(16), from: X(0), to: X(40), mat: M.plaster, tag: "bedroom / hall F1",
    openings: [
      door(X(5), X(8.5), f1, { hinge: "start", swing: 1, mat: M.walnutDark, label: "D11 · Bedroom 3", backLabel: "Upper Hall" }),
      // Study / Lounge: door removed per request — open framed teak arch
      arch(X(18), X(21.5), f1, ARCH_H, { label: "O5 · Study / Lounge", backLabel: "Upper Hall", trimMat: M.teak }),
      door(X(30), X(33.5), f1, { hinge: "end", swing: -1, label: "D12 · Bedroom 4", backLabel: "Upper Hall" }),
    ],
  });
  buildWall(ctx, {
    ...IN1, axis: "x", at: Z(24), from: X(0), to: X(40), mat: M.plaster, tag: "hall / south F1",
    openings: [
      door(X(6), X(10), f1, { hinge: "end", swing: 1, mat: M.oak, label: "Upper Hall", backLabel: "D17 · Gaming Room" }),
      // Full-width open landing across the top of the stairs — NO wall blocking you while climbing!
      arch(X(18), X(26), f1, ARCH_H, { label: "O3 · Upper Hall", backLabel: "Stairs · Balcony" }),
      door(X(28), X(32), f1, { hinge: "start", swing: -1, mat: M.flutedDark, label: "Upper Hall", backLabel: "D18 · Mini Theatre" }),
    ],
  });
  buildWall(ctx, {
    ...IN1, axis: "z", at: X(15), from: Z(0), to: Z(16), mat: M.plaster, tag: "bed3 / bath F1",
    openings: [door(Z(1.5), Z(4.5), f1, { hinge: "start", swing: -1, mat: M.walnutDark, label: "Bedroom 3", backLabel: "D13 · Bath 3" })],
  });
  buildWall(ctx, { ...IN1, axis: "z", at: X(20), from: Z(0), to: Z(8), mat: M.plaster, tag: "bath split F1" });
  buildWall(ctx, {
    ...IN1, axis: "z", at: X(25), from: Z(0), to: Z(16), mat: M.plaster, tag: "bed4 / bath F1",
    openings: [door(Z(1.5), Z(4.5), f1, { hinge: "start", swing: 1, mat: M.oak, label: "D14 · Bath 4", backLabel: "Bedroom 4" })],
  });
  buildWall(ctx, { ...IN1, axis: "z", at: X(18), from: Z(24), to: Z(44), mat: M.plaster, tag: "gaming / landing F1" });
  buildWall(ctx, { ...IN1, axis: "z", at: X(26), from: Z(24), to: Z(44), mat: M.plaster, tag: "landing / theatre F1" });
  buildWall(ctx, {
    ...IN1, axis: "z", at: X(34), from: Z(16), to: Z(24), mat: M.plaster, tag: "hall / laundry F1",
    openings: [door(Z(19), Z(22), f1, { hinge: "start", swing: -1, mat: M.oak, label: "Upper Hall", backLabel: "D16 · Laundry" })],
  });

  /* ---------------- mumty & terrace parapet ---------------- */
  const mBase = f2;
  buildWall(ctx, {
    axis: "x", at: Z(24), from: X(18), to: X(26), thick: 0.2, yBase: mBase, height: WALL_H, mat: M.exterior, tag: "mumty north",
    openings: [door(X(22), X(26), mBase, { leaf: "single", hinge: "start", swing: 1, mat: M.teak, range: 2.2, label: "D20 · Terrace", backLabel: "Stairs Down" })],
  });
  buildWall(ctx, {
    axis: "x", at: Z(36), from: X(18), to: X(26), thick: 0.2, yBase: mBase, height: WALL_H, mat: M.exterior, tag: "mumty south",
  });
  buildWall(ctx, {
    axis: "z", at: X(18), from: Z(24), to: Z(36), thick: 0.2, yBase: mBase, height: WALL_H, mat: M.exterior, tag: "mumty west",
  });
  buildWall(ctx, {
    axis: "z", at: X(26), from: Z(24), to: Z(36), thick: 0.2, yBase: mBase, height: WALL_H, mat: M.exterior, tag: "mumty east",
  });
  // mumty ceiling + little projecting chajja
  slabPiece(ctx, X(18) - 0.52, X(26) + 0.52, Z(24) - 0.36, Z(36) + 0.5, mBase + WALL_H + 0.14, 0.18, M.exterior, M.concrete);
  box(ctx.root, X(26) - X(18) + 0.8, 0.1, Z(36) - Z(24) + 0.62, M.ceiling, (X(18) + X(26)) / 2, mBase + WALL_H - 0.02, (Z(24) + Z(36)) / 2, {
    cast: false,
  });

  // parapet around the open terrace
  const pH = 1.02;
  const pBase = f2;
  const pq = M.exterior;
  const t = 0.18;
  // north
  box(ctx.root, x1 - x0 + 0.3, pH + 0.12, t, pq, (x0 + x1) / 2, pBase + pH / 2, z0 + t / 2, { cast: true });
  ctx.world.box(x0 - 0.15, x1 + 0.15, z0 - 0.12, z0 + t + 0.02, pBase, pBase + pH + 0.12, "parapet");
  // south
  box(ctx.root, x1 - x0 + 0.3, pH + 0.12, t, pq, (x0 + x1) / 2, pBase + pH / 2, z1 - t / 2, { cast: true });
  ctx.world.box(x0 - 0.15, x1 + 0.15, z1 - t - 0.02, z1 + 0.12, pBase, pBase + pH + 0.12, "parapet");
  // west
  box(ctx.root, t, pH + 0.12, z1 - z0, pq, x0 + t / 2, pBase + pH / 2, (z0 + z1) / 2, { cast: true });
  ctx.world.box(x0 - 0.12, x0 + t + 0.02, z0, z1, pBase, pBase + pH + 0.12, "parapet");
  // east
  box(ctx.root, t, pH + 0.12, z1 - z0, pq, x1 - t / 2, pBase + pH / 2, (z0 + z1) / 2, { cast: true });
  ctx.world.box(x1 - t - 0.02, x1 + 0.12, z0, z1, pBase, pBase + pH + 0.12, "parapet");
  // stone coping
  for (const [w, d, x, z] of [
    [x1 - x0 + 0.36, 0.24, (x0 + x1) / 2, z0 + t / 2],
    [x1 - x0 + 0.36, 0.24, (x0 + x1) / 2, z1 - t / 2],
    [0.24, z1 - z0, x0 + t / 2, (z0 + z1) / 2],
    [0.24, z1 - z0, x1 - t / 2, (z0 + z1) / 2],
  ] as [number, number, number, number][]) {
    box(ctx.root, w, 0.055, d, M.stone, x, pBase + pH + 0.085, z, { cast: false });
  }

  // Thin stone waterproofing strips strictly around the stairwell opening —
  // never sealing across the stairs from first floor to terrace!
  for (const [ax0, ax1, az0, az1] of [
    [x0, x1, z0, hz(24)],
    [x0, 0.62, hz(24), z1],
    [0.62, 1.73, hz(24), STAIR.zTop],
    [0.62, 1.73, STAIR.zBot, z1],
    [1.73, x1, hz(24), z1],
  ] as [number, number, number, number][]) {
    box(ctx.root, ax1 - ax0, 0.012, az1 - az0, M.stone, (ax0 + ax1) / 2, f2 + 0.008, (az0 + az1) / 2, {
      cast: false,
      receive: true,
    });
  }

  // glazed slot over the north stair window: a tall vertical light
  // (small architectural detail, adds scale to the entrance frame)
  box(ctx.root, 0.09, 2.8, 0.09, M.brass, X(19) - 0.12, gY + 1.4, z1 + 0.06, { cast: false });
  box(ctx.root, 0.09, 2.8, 0.09, M.brass, X(23) + 0.12, gY + 1.4, z1 + 0.06, { cast: false });

  /* ---------------- entrance canopy & step ---------------- */
  // Everything below is measured from the centre of the double door, so the
  // porch, its posts, its light lines and its steps are all truly symmetrical.
  const cx = X(21);
  const cw = 3.36;
  const cd = 1.34;
  const half = cw / 2;
  box(ctx.root, cw, 0.16, cd, M.exterior, cx, f1 - 0.09, z1 + cd / 2, { cast: true });
  box(ctx.root, cw - 0.18, 0.035, cd - 0.14, M.fluted, cx, f1 - 0.185, z1 + cd / 2, { cast: false });
  box(ctx.root, cw + 0.08, 0.08, 0.07, M.stoneDark, cx, f1 - 0.18, z1 + cd - 0.035, { cast: false });
  for (const s of [-1, 1]) box(ctx.root, 0.07, 0.08, cd, M.stoneDark, cx + s * (half + 0.005), f1 - 0.18, z1 + cd / 2, { cast: false });
  for (let i = 0; i < 4; i++) {
    box(ctx.root, cw - 0.44, 0.016, 0.03, M.ledWarm, cx, f1 - 0.205, z1 + 0.26 + i * ((cd - 0.52) / 3), { cast: false, receive: false });
  }
  // two slim posts, mirrored about the door
  for (const s of [-1, 1]) {
    const px = cx + s * (half - 0.19);
    box(ctx.root, 0.1, f1 - 0.18, 0.1, M.stoneDark, px, (f1 - 0.18) / 2, z1 + cd - 0.16, { cast: true });
    box(ctx.root, 0.17, 0.05, 0.17, M.brassDark, px, 0.025, z1 + cd - 0.16, { cast: false });
    ctx.world.box(px - 0.06, px + 0.06, z1 + cd - 0.22, z1 + cd - 0.1, 0, f1 - 0.18, "canopy post");
  }
  // two treads, both centred on the door
  box(ctx.root, cw - 0.36, 0.075, 0.92, M.stone, cx, 0.038, z1 + cd + 0.44, { cast: false, receive: true });
  box(ctx.root, cw - 0.72, 0.075, 0.46, M.stone, cx, 0.113, z1 + cd + 0.21, { cast: false, receive: true });
  box(ctx.root, cw - 0.72, 0.012, 0.03, M.brass, cx, 0.152, z1 + cd + 0.02, { cast: false, receive: false });

  /* ---------------- vertical joinery accents on the front ---------------- */
  // teak fins wrap the balcony opening's jambs
  for (const fx of [X(18) + 0.2, X(26) - 0.2]) {
    for (let k = 0; k < 7; k++) {
      box(ctx.root, 0.045, 2.8, 0.11, M.fluted, fx + (k - 3) * 0.075 - (fx < 0 ? 0.3 : -0.3), f1 + 1.4, z1 - 0.16, {
        cast: false,
      });
    }
  }
  // a narrow stone string-course at first-floor level on the street facade
  box(ctx.root, x1 - x0 + 0.14, 0.12, 0.08, M.stone, (x0 + x1) / 2, f1 - 0.06, z1 + 0.19, { cast: false });

  /* ---------------- stairs ---------------- */
  buildStairs(ctx);

  /* ---------------- support surfaces ---------------- */
  const W = ctx.world;
  // outer ground surface (edges of the walkable site)
  // Outer ground, with the clubhouse pool basin cut out so the sunken
  // floor and entry steps are the support there — one slab at y=0 would
  // let walkers stroll across the water on an invisible plane.
  const phx0 = CLUB_POOL.x0 - 0.4, phx1 = CLUB_POOL.x1 + 0.4;
  const phz0 = CLUB_POOL.z0 - 0.4, phz1 = CLUB_POOL.z1 + 0.4;
  W.floor(-52, phx0, -32, 66, 0, "outer");
  W.floor(phx1, 52, -32, 66, 0, "outer");
  W.floor(phx0, phx1, -32, phz0, 0, "outer");
  W.floor(phx0, phx1, phz1, 66, 0, "outer");
  // ground-floor interior
  W.floor(x0, x1, z0, z1, GY, "ground");
  // first floor
  W.floor(x0, x1, z0, z(24), F1, "first"); // north block
  W.floor(x0, X(18), z(24), z1, F1, "first"); // gaming room
  W.floor(X(26), x1, z(24), z1, F1, "first"); // theatre
  W.floor(X(18), X(26), z(36), z1, F1, "first"); // recessed balcony
  W.floor(STAIR.xL - 0.12, STAIR.xR + 0.12, hz(24) - 0.05, STAIR.zTop + 0.01, F1, "first"); // stair landing strip
  W.floor(STAIR.xL - 0.12, STAIR.x0 + 0.05, STAIR.zTop, hz(36) + 0.1, F1, "first"); // gallery strip (connects to balcony)
  W.floor(STAIR.x0 - 0.06, STAIR.x1 + 0.12, STAIR.zBot - 0.08, hz(36) + 0.1, F1, "first"); // foot-of-stair strip (connects to balcony)
  // terrace
  W.floor(x0, x1, z0, z1, F2, "terrace");
  W.addRamp();

  void ROOF_TOP;
  void F2;
}

// helper that stops TypeScript from complaining about the intentionally unused Z alias above
function z(v: number) {
  return hz(v);
}

export { buildWindow };
export type { Opening, WallSpec };
