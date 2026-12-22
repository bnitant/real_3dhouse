import * as THREE from "three";
import { F2, GY, S, STAIR, hx, hz, sx, sz } from "./core";
import type { Ctx, SwingRide } from "./context";
import { addDoorLeaf, addDoorPlaque } from "./shell";
import { pottedPlant } from "./furniture";
import { gatePlaqueMaterial } from "./luxury";
import {
  TAU,
  ball,
  box,
  cyl,
  group,
  makeRng,
  materialCache,
  mesh,
  planeMesh,
  pointLight,
  rbox,
  textures,
} from "./lib";
import { buildFamilyCar, buildSportsBike, buildSportsCar } from "./vehicles";
import { buildAvenue } from "./avenue";
import { realTex } from "./realtex";
import { ROAD0, WALK_S1 } from "./streetCoords";
import { buildFractalTree } from "./fractalTree";
import { foliageMaps, proceduralHeight } from "./proceduralTextures";
import { poissonDisk2D } from "./pilotMath";
import { addPlanarMirror, applySubsurface, applyTextureSplatting, createCleanWaterMaterial } from "./realism";
import { addRealisticBush } from "./bushSystem";
import { buildParkMountainAndWaterfall } from "./parkWaterfall";
import { CLUB_POOL } from "./poolLayout";

export interface PoolController {
  splash(x: number, z: number, strength?: number): void;
  info: typeof CLUB_POOL;
}
import { batchRigidPart } from './rigidBatch';

const PX0 = sx(0);
const PX1 = sx(60);
const PZ0 = sz(0);
const PZ1 = sz(90);
const GX = sx(31); // centre of the gate and the house's entry axis

interface GroundMats {
  lawn: THREE.MeshStandardMaterial;
  lawnDark: THREE.MeshStandardMaterial;
  asphalt: THREE.MeshStandardMaterial;
  pavers: THREE.MeshStandardMaterial;
  paving: THREE.MeshStandardMaterial;
  earth: THREE.MeshStandardMaterial;
  bayLine: THREE.MeshStandardMaterial;
  roadLine: THREE.MeshStandardMaterial;
}
let groundCache: GroundMats | null = null;
function groundMats(): GroundMats {
  if (groundCache) return groundCache;
  groundCache = {
    lawn: new THREE.MeshStandardMaterial({
      map: realTex.grass([16, 12]),
      displacementMap: proceduralHeight("grass", [16, 12]),
      displacementScale: 0.05,
      displacementBias: -0.038,
      normalMap: realTex.grassNormal([16, 12]),
      normalScale: new THREE.Vector2(0.55, 0.55),
      roughness: 0.96,
      envMapIntensity: 0.18,
    }),
    lawnDark: new THREE.MeshStandardMaterial({
      map: realTex.grass([18, 14]),
      displacementMap: proceduralHeight("grass", [18, 14]),
      displacementScale: 0.05,
      displacementBias: -0.038,
      color: 0xb9c9a4,
      normalMap: realTex.grassNormal([18, 14]),
      normalScale: new THREE.Vector2(0.5, 0.5),
      roughness: 0.97,
      envMapIntensity: 0.18,
    }),
    asphalt: new THREE.MeshStandardMaterial({
      map: realTex.asphalt([26, 4]),
      normalMap: realTex.asphaltNormal([26, 4]),
      normalScale: new THREE.Vector2(0.75, 0.75),
      roughnessMap: realTex.asphaltRoughness([26, 4]),
      roughness: 1,
      envMapIntensity: 0.2,
    }),
    pavers: new THREE.MeshStandardMaterial({
      map: realTex.pavers([2, 10]),
      color: 0xcbc2b3,
      normalMap: realTex.paversNormal([2, 10]),
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughnessMap: realTex.paversRoughness([2, 10]),
      roughness: 0.94,
      envMapIntensity: 0.26,
    }),
    paving: new THREE.MeshStandardMaterial({
      map: realTex.pavers([5, 6]),
      color: 0xc8beac,
      normalMap: realTex.paversNormal([5, 6]),
      normalScale: new THREE.Vector2(0.75, 0.75),
      roughnessMap: realTex.paversRoughness([5, 6]),
      roughness: 0.92,
      envMapIntensity: 0.26,
    }),
    earth: new THREE.MeshStandardMaterial({
      map: realTex.soil([10, 10]),
      displacementMap: proceduralHeight("soil", [10, 10]),
      displacementScale: 0.07,
      displacementBias: -0.04,
      color: 0xc0af98,
      normalMap: realTex.soilNormal([10, 10]),
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughness: 1,
    }),
    bayLine: new THREE.MeshStandardMaterial({ color: 0xd7cdbb, roughness: 0.8 }),
    roadLine: new THREE.MeshStandardMaterial({ color: 0xe8e2d6, roughness: 0.82 }),
  };
  // Realistic multi-layer texture splatting on lawns, pavers and asphalt so zero outdoor surfaces look tiled.
  applyTextureSplatting(groundCache.lawn, realTex.soil([8, 8]), { tintB: 0x6f844e, scaleB: [0.48, 0.48], maskScale: 0.25, strength: 0.42, tag: "lawn" });
  applyTextureSplatting(groundCache.lawnDark, realTex.soil([8, 8]), { tintB: 0x5c7143, scaleB: [0.5, 0.5], maskScale: 0.25, strength: 0.45, tag: "lawn-dark" });
  applyTextureSplatting(groundCache.pavers, realTex.concreteFloor([3, 3]), { tintB: 0xd3cab9, scaleB: [0.55, 0.55], maskScale: 0.3, strength: 0.34, tag: "pavers" });
  applyTextureSplatting(groundCache.paving, realTex.concreteFloor([3, 3]), { tintB: 0xcfc4b0, scaleB: [0.55, 0.55], maskScale: 0.3, strength: 0.34, tag: "paving" });
  applyTextureSplatting(groundCache.asphalt, realTex.concreteFloor([6, 2]), { tintB: 0x45464a, scaleB: [0.4, 0.7], maskScale: 0.22, strength: 0.28, tag: "asphalt" });
  return groundCache;
}

function plane(ctx: Ctx, mat: THREE.Material, x0: number, x1: number, z0: number, z1: number, y: number, ry = 0) {
  const hasDisp = !!((mat as THREE.MeshStandardMaterial).displacementMap);
  const geo = hasDisp
    ? new THREE.PlaneGeometry(x1 - x0, z1 - z0, Math.max(1, Math.min(18, Math.round((x1 - x0) / 1.15))), Math.max(1, Math.min(18, Math.round((z1 - z0) / 1.15))))
    : new THREE.PlaneGeometry(x1 - x0, z1 - z0);
  const m = new THREE.Mesh(geo, mat);
  m.rotation.x = -Math.PI / 2;
  m.rotation.z = ry;
  m.position.set((x0 + x1) / 2, y, (z0 + z1) / 2);
  m.receiveShadow = true;
  ctx.root.add(m);
  return m;
}

function lowBox(ctx: Ctx, w: number, h: number, d: number, mat: THREE.Material, x: number, y: number, z: number, ry = 0) {
  return box(ctx.root, w, h, d, mat, x, y + h / 2, z, { ry, cast: false, receive: true });
}

/* ------------------------------------------------------------------ */
/*  Trees, flowers & softscape                                         */
/* ------------------------------------------------------------------ */

function tree(
  ctx: Ctx,
  x: number,
  z: number,
  scale = 1,
  kind: "neem" | "mango" | "frangipani" | "ashoka" | "plain" = "plain",
  collider = true,
  baseY = 0,
) {
  const traits = {
    neem: { factor: 1.12, upright: false, leaf: "broad" as const },
    mango: { factor: 0.96, upright: false, leaf: "broad" as const },
    frangipani: { factor: 0.88, upright: false, leaf: "blossom" as const },
    ashoka: { factor: 1.05, upright: true, leaf: "slender" as const },
    plain: { factor: 1.0, upright: false, leaf: "broad" as const },
  }[kind];
  return buildFractalTree(ctx, x, z, scale * traits.factor, {
    baseY,
    collider,
    upright: traits.upright,
    leafKind: traits.leaf,
    seed: 500 + Math.abs(Math.round(x * 97 + z * 61)),
  });
}

function tubeLocal(parent: THREE.Object3D, a: [number, number, number], b: [number, number, number], r: number, mat: THREE.Material) {
  const va = new THREE.Vector3(...a);
  const vb = new THREE.Vector3(...b);
  const dir = vb.clone().sub(va);
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, dir.length(), 8), mat);
  m.position.copy(va).add(dir.clone().multiplyScalar(0.5));
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
  m.castShadow = true;
  parent.add(m);
  return m;
}

const PALETTES: Record<string, number[]> = {
  rose: [0x9f1e38, 0xb8324a, 0xe7a5b1, 0xf1ddcf, 0xd9677e, 0x7f1529],
  marigold: [0xe38a21, 0xf2b02c, 0xd96f1b, 0xf6c24c],
  lavender: [0x7d6bb5, 0x9483c9, 0x6a5aa0],
  mixed: [0xb8324a, 0xf2b02c, 0xe7a5b1, 0x9483c9, 0xf1ddcf, 0xd96f1b],
  white: [0xf3ecdf, 0xe9dfce, 0xf7f2e8],
  hibiscus: [0xb6231f, 0xd13a2a, 0xe9664e],
};

let sharedBushGeo: THREE.BufferGeometry | null = null;
let sharedBushMat: THREE.MeshStandardMaterial | null = null;

function makeCrossBushGeometry() {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  for (let b = 0; b < 3; b++) {
    const plane = new THREE.PlaneGeometry(1, 1).rotateY(b * Math.PI / 3).translate(0, 0.5, 0);
    const pos = plane.getAttribute("position");
    const nor = plane.getAttribute("normal");
    const uv = plane.getAttribute("uv");
    const off = positions.length / 3;
    for (let i = 0; i < pos.count; i++) {
      positions.push(pos.getX(i), pos.getY(i), pos.getZ(i));
      normals.push(nor.getX(i), nor.getY(i), nor.getZ(i));
      uvs.push(uv.getX(i), uv.getY(i));
    }
    const idx = plane.getIndex()!;
    for (let i = 0; i < idx.count; i++) indices.push(off + idx.getX(i));
    plane.dispose();
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(indices);
  g.computeBoundingSphere();
  return g;
}

function flowerBed(
  ctx: Ctx,
  x0: number,
  x1: number,
  z0: number,
  z1: number,
  palette: number[],
  seed: number,
  density = 15,
  height = 0.5,
  edging = true,
) {
  const M = ctx.mats;
  const w = x1 - x0;
  const d = z1 - z0;
  const rnd = makeRng(seed);
  // mulch / soil
  lowBox(ctx, w, 0.08, d, M.soil, (x0 + x1) / 2, 0.01, (z0 + z1) / 2);
  if (edging) {
    lowBox(ctx, w + 0.08, 0.015, 0.045, M.stone, (x0 + x1) / 2, 0.075, z0 - 0.02);
    lowBox(ctx, w + 0.08, 0.015, 0.045, M.stone, (x0 + x1) / 2, 0.075, z1 + 0.02);
  }
  const area = w * d;
  const targetCount = Math.max(8, Math.min(96, Math.round(area * density * 0.72)));
  const minDist = Math.max(0.22, Math.sqrt(area / Math.max(1, targetCount)) * 0.78);
  const pts = poissonDisk2D(Math.max(0.2, w - 0.32), Math.max(0.2, d - 0.28), minDist, seed * 13 + 7, targetCount, rnd);
  const bushes = pts.length;
  if (!sharedBushGeo) sharedBushGeo = makeCrossBushGeometry();
  if (!sharedBushMat) {
    const fm = foliageMaps("broad");
    sharedBushMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: fm.map,
      roughness: 0.92,
      alphaMap: fm.alphaMap,
      alphaTest: 0.45,
      side: THREE.DoubleSide,
    });
    applySubsurface(sharedBushMat, 0x8db94e, 0.34, "flowerbed-bush");
  }
  const bushMesh = new THREE.InstancedMesh(sharedBushGeo, sharedBushMat, bushes);
  const dummy = new THREE.Object3D();
  const greens = [new THREE.Color(0x95b37c), new THREE.Color(0xa6c48a), new THREE.Color(0x7d9e69), new THREE.Color(0xb2cc92)];
  const flowerList: { x: number; y: number; z: number; col: number; s: number }[] = [];
  for (let i = 0; i < bushes; i++) {
    const px = x0 + 0.16 + pts[i].x;
    const pz = z0 + 0.14 + pts[i].y;
    const rr = 0.17 + rnd() * 0.15;
    const sy = 0.55 + rnd() * 0.45;
    dummy.position.set(px, 0.06, pz);
    dummy.scale.set(rr * 3.1, rr * sy * 3.1, rr * 3.1);
    dummy.rotation.set(rnd() * 0.3, rnd() * TAU, rnd() * 0.25);
    dummy.updateMatrix();
    bushMesh.setMatrixAt(i, dummy.matrix);
    bushMesh.setColorAt(i, greens[Math.floor(rnd() * greens.length)]);
    const fl = 1 + Math.floor(rnd() * 3);
    for (let f = 0; f < fl; f++) {
      flowerList.push({
        x: px + (rnd() - 0.5) * 0.25,
        y: 0.16 + rr * sy + 0.05 + rnd() * (height - 0.2),
        z: pz + (rnd() - 0.5) * 0.25,
        col: palette[Math.floor(rnd() * palette.length)],
        s: 0.042 + rnd() * 0.035,
      });
    }
  }
  bushMesh.instanceMatrix.needsUpdate = true;
  if (bushMesh.instanceColor) bushMesh.instanceColor.needsUpdate = true;
  bushMesh.receiveShadow = true;
  bushMesh.castShadow = false;
  ctx.root.add(bushMesh);

  const flowerGeo = new THREE.IcosahedronGeometry(1, 0);
  const flowerMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.82, flatShading: true });
  const flowerMesh = new THREE.InstancedMesh(flowerGeo, flowerMat, flowerList.length);
  flowerList.forEach((fl, i) => {
    dummy.position.set(fl.x, fl.y, fl.z);
    dummy.scale.setScalar(fl.s);
    dummy.rotation.set(rnd() * TAU, rnd() * TAU, rnd() * TAU);
    dummy.updateMatrix();
    flowerMesh.setMatrixAt(i, dummy.matrix);
    flowerMesh.setColorAt(i, new THREE.Color(fl.col));
  });
  flowerMesh.instanceMatrix.needsUpdate = true;
  if (flowerMesh.instanceColor) flowerMesh.instanceColor.needsUpdate = true;
  flowerMesh.castShadow = false;
  flowerMesh.receiveShadow = false;
  ctx.root.add(flowerMesh);

  // a few taller lavender / bud spikes for a second layer
  const spikes = Math.round(area * 5);
  const spikeGeo = new THREE.ConeGeometry(0.018, 0.24, 6);
  const spikeMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9 });
  const spikeMesh = new THREE.InstancedMesh(spikeGeo, spikeMat, spikes);
  for (let i = 0; i < spikes; i++) {
    dummy.position.set(x0 + 0.2 + rnd() * (w - 0.4), 0.14 + height * 0.72, z0 + 0.18 + rnd() * (d - 0.36));
    dummy.scale.setScalar(0.7 + rnd() * 0.6);
    dummy.rotation.set(rnd() * 0.2, rnd() * TAU, rnd() * 0.2);
    dummy.updateMatrix();
    spikeMesh.setMatrixAt(i, dummy.matrix);
    spikeMesh.setColorAt(i, new THREE.Color(palette[Math.floor(rnd() * palette.length)]));
  }
  spikeMesh.instanceMatrix.needsUpdate = true;
  if (spikeMesh.instanceColor) spikeMesh.instanceColor.needsUpdate = true;
  ctx.root.add(spikeMesh);
}

function steppingPath(ctx: Ctx, pts: [number, number][], w = 0.95, d = 0.55) {
  const expanded: [number, number][] = [];
  // Perfect alignment: stones sit exactly on the path line (no zig-zag jitter),
  // on a strict pitch of d + 140 mm, each stone rotated to the path direction.
  const spacing = d + 0.14;
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, az] = pts[i];
    const [bx, bz] = pts[i + 1];
    const n = Math.max(1, Math.round(Math.hypot(bx - ax, bz - az) / spacing));
    for (let j = 0; j < n; j++) expanded.push([ax + ((bx - ax) * j) / n, az + ((bz - az) * j) / n]);
  }
  expanded.push(pts[pts.length - 1]);
  expanded.forEach(([x, z], i) => {
    const [nx, nz] = expanded[Math.min(i + 1, expanded.length - 1)];
    const [px, pz] = expanded[Math.max(i - 1, 0)];
    const ry = Math.atan2(nx - px, nz - pz);
    lowBox(ctx, w, 0.035, d, ctx.mats.stone, x, 0.045, z, ry);
  });
}

/**
 * Perfect entrance walkway: individual 600 × 400 mm paver blocks on a strict
 * 610 × 410 mm pitch (10 mm joints), every block snapped to the grid so the
 * joints form continuous straight lines gate → porch. A dark grout base shows
 * through the joints; per-block tone variation is deterministic (seeded), so
 * the pattern is identical on every load. Brass expansion lines sit exactly
 * on joint lines every 5 rows (2.05 m).
 */
function perfectPaverWalkway(ctx: Ctx, x0: number, x1: number, z0: number, z1: number, y: number) {
  const cols = Math.max(1, Math.round((x1 - x0) / 0.6));
  const rows = Math.max(1, Math.round((z1 - z0) / 0.4));
  const PITCH_X = (x1 - x0) / cols;
  const PITCH_Z = (z1 - z0) / rows;
  const BLOCK_W = Math.max(0.1, PITCH_X - 0.014);
  const BLOCK_D = Math.max(0.1, PITCH_Z - 0.014);
  const BLOCK_H = 0.035;
  const startX = x0 + PITCH_X / 2;
  const startZ = z0 + PITCH_Z / 2;
  // Grout base (visible in the 10 mm joints)
  plane(ctx, new THREE.MeshStandardMaterial({ color: 0x6f675a, roughness: 1 }), x0, x1, z0, z1, y - 0.006);
  const geo = new THREE.BoxGeometry(BLOCK_W, BLOCK_H, BLOCK_D);
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.92, envMapIntensity: 0.25 });
  const inst = new THREE.InstancedMesh(geo, mat, cols * rows);
  inst.name = "entrance paver blocks — 600×400 on strict grid";
  const dummy = new THREE.Object3D();
  const rnd = makeRng(2024);
  const base = new THREE.Color(0xded7c9);
  const tint = new THREE.Color();
  let idx = 0;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      dummy.position.set(startX + c * PITCH_X, y + BLOCK_H / 2, startZ + r * PITCH_Z);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      inst.setMatrixAt(idx, dummy.matrix);
      // Subtle deterministic tone variation per block (±4%)
      const v = 0.96 + rnd() * 0.08;
      tint.copy(base).multiplyScalar(v);
      inst.setColorAt(idx, tint);
      idx++;
    }
  }
  inst.count = idx;
  inst.instanceMatrix.needsUpdate = true;
  if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
  inst.receiveShadow = true;
  ctx.root.add(inst);
  return { startX, startZ, cols, rows, PITCH_X, PITCH_Z };
}

/* ------------------------------------------------------------------ */
/*  Jhula – a suspended two-seat swing                                */
/* ------------------------------------------------------------------ */

/** Square timber member running between two points (knee braces). */
function strut(parent: THREE.Object3D, a: [number, number, number], b: [number, number, number], size: number, mat: THREE.Material) {
  const va = new THREE.Vector3(...a);
  const vb = new THREE.Vector3(...b);
  const dir = vb.clone().sub(va);
  const m = new THREE.Mesh(new THREE.BoxGeometry(size, dir.length(), size), mat);
  m.position.copy(va).add(vb).multiplyScalar(0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  m.castShadow = true;
  parent.add(m);
  return m;
}

/**
 * A jhula with a load path you can read: four posts on stone footings carry side
 * plates; two hanger beams span between the plates directly above the seat; four
 * equal brass chains drop from eye-bolts in those beams to brackets on the seat's
 * armrests. Because the chains are equal and parallel the seat swings level.
 */
function jhula(
  ctx: Ctx,
  x: number,
  z: number,
  yBase: number,
  ry: number,
  width = 1.75,
  depth = 0.82,
  pergola = true,
  outdoor = true,
  withPad = true,
) {
  const M = ctx.mats;
  const g = group(ctx.root, x, yBase, z, ry, "jhula");
  const frameMat = outdoor ? M.teak : M.walnut;
  const H = 2.62;
  const POST = 0.13;
  const postX = width / 2 + 0.42;
  const postZ = depth / 2 + 0.42;
  // foundation: a round stone pad for the garden swing, a timber deck for the terrace
  if (withPad) {
    const pad = mesh(ctx.root, new THREE.CylinderGeometry(1.42, 1.48, 0.09, 40), M.concrete, x, yBase + 0.04, z, { cast: false });
    pad.receiveShadow = true;
    pad.name = "jhula pad";
  }
  // Terrace deck is built cleanly to exact bay bounds inside buildTerrace() with zero Z-fighting.

  /* ----------------------------- supporting frame ----------------------------- */
  for (const s of [-1, 1]) {
    for (const zz of [-postZ, postZ]) {
      const px = s * postX;
      const inZ = zz > 0 ? -1 : 1;
      // footing, brass shoe and post
      box(g, 0.3, 0.14, 0.3, M.stoneDark, px, 0.07, zz, { cast: false });
      box(g, POST + 0.036, 0.16, POST + 0.036, M.brassDark, px, 0.22, zz, { cast: false });
      box(g, POST, H, POST, frameMat, px, H / 2, zz, { cast: true });
      // knee braces under the tie beam (along X) and under the side plate (along Z)
      strut(g, [px, H - 0.8, zz], [px - s * 0.5, H - 0.3, zz], 0.08, frameMat);
      strut(g, [px, H - 0.6, zz], [px, H - 0.07, zz + inZ * 0.5], 0.08, frameMat);
    }
    // side plates sit on the post heads
    box(g, 0.16, 0.14, postZ * 2 + 0.36, frameMat, s * postX, H, 0, { cast: true });
  }
  // front and back tie beams, housed through the posts just below the plates
  for (const zz of [-postZ, postZ]) box(g, postX * 2 + 0.36, 0.12, 0.12, frameMat, 0, H - 0.24, zz, { cast: true });

  // Hanger beams: these carry the swing. They span plate to plate, directly over the chains.
  const zRear = -depth / 2 + 0.05;
  const zFront = depth / 2 - 0.06;
  const chainX = width / 2 + 0.035;
  const yAnchor = H - 0.13;
  for (const hz0 of [zRear, zFront]) {
    box(g, postX * 2 + 0.16, 0.15, 0.13, frameMat, 0, H, hz0, { cast: true });
    for (const s of [-1, 1]) {
      // brass bearing plate and eye-bolt under the beam
      box(g, 0.1, 0.02, 0.1, M.brassDark, s * chainX, H - 0.085, hz0, { cast: false });
      cyl(g, 0.012, 0.012, 0.05, M.brass, s * chainX, H - 0.11, hz0, { seg: 8, cast: false });
    }
  }
  if (pergola) {
    for (let i = 0; i < 9; i++) {
      const px = -postX - 0.15 + (i / 8) * (postX * 2 + 0.3);
      box(g, 0.06, 0.075, postZ * 2 + 0.5, frameMat, px, H + 0.09, 0, { cast: true });
    }
    box(g, 0.06, 0.06, postZ * 2 + 0.6, materialCache.brassDark, 0, H + 0.16, 0, { cast: false });
  }

  /* ---------------------------------- seat ---------------------------------- */
  const seatBase = 0.34; // underside of the seat frame above the floor
  const armY = 0.5; // chain brackets sit on the armrests
  const chainLen = yAnchor - (seatBase + armY);
  const seat = group(g, 0, seatBase, 0);
  seat.userData.noMerge = true;
  const id = outdoor ? "garden" : "terrace";
  const approach = new THREE.Vector3(0, 0, depth / 2 + 0.83).applyAxisAngle(new THREE.Vector3(0, 1, 0), ry);
  const ride: SwingRide = { id, root: g, seat, floor: yBase > 3 ? F2 : 0, centerX: x, centerZ: z,
    approachX: x + approach.x, approachZ: z + approach.z, occupied: false };
  ctx.swings.push(ride);
  // teak seat frame
  box(seat, width, 0.085, depth, frameMat, 0, 0.06, 0, { cast: true });
  box(seat, width, 0.06, 0.08, frameMat, 0, -0.02, -depth / 2 + 0.04, { cast: false });
  box(seat, width, 0.06, 0.08, frameMat, 0, -0.02, depth / 2 - 0.04, { cast: false });
  // backrest frame and spindles
  for (const s of [-1, 1]) {
    const ax = s * (width / 2 - 0.05);
    box(seat, 0.09, 0.95, 0.09, frameMat, ax, 0.5, zRear, { cast: true });
    // front arm post and armrest tying it back to the rear post
    box(seat, 0.08, 0.4, 0.08, frameMat, ax, 0.3, zFront, { cast: true });
    box(seat, 0.1, 0.05, zFront - zRear + 0.08, frameMat, ax, armY + 0.005, (zFront + zRear) / 2, { cast: true });
    // brass chain brackets on the outer face of each armrest end
    for (const bz of [zRear, zFront]) box(seat, 0.05, 0.07, 0.06, M.brass, s * (width / 2 + 0.022), armY, bz, { cast: false });
  }
  box(seat, width, 0.085, 0.1, frameMat, 0, 0.97, zRear, { cast: true });
  for (let i = 0; i < 9; i++) {
    box(seat, 0.035, 0.82, 0.035, frameMat, -width / 2 + 0.2 + i * ((width - 0.4) / 8), 0.5, zRear, { cast: false });
  }
  // plush seat and back cushions
  rbox(seat, width - 0.24, 0.16, depth - 0.12, M.linenWhite, 0, 0.18, 0.02, 0.06);
  rbox(seat, width - 0.24, 0.62, 0.14, M.linen, 0, 0.62, -depth / 2 + 0.17, 0.06, { rx: -0.12 });
  for (const s of [-1, 1]) {
    rbox(seat, 0.42, 0.4, 0.13, s < 0 ? M.velvetOlive : M.velvetCamel, s * (width / 4 - 0.02), 0.57, -depth / 2 + 0.28, 0.07, { rx: -0.22, ry: s * 0.12 });
  }

  /* --------------------------------- chains --------------------------------- */
  batchRigidPart(seat);
  const chains: THREE.Group[] = [];
  for (const s of [-1, 1]) {
    for (const cz of [zRear, zFront]) {
      const link = group(g, s * chainX, yAnchor, cz);
      link.userData.noMerge = true;
      cyl(link, 0.011, 0.011, chainLen, M.brass, 0, -chainLen / 2, 0, { seg: 8, cast: true });
      mesh(link, new THREE.TorusGeometry(0.026, 0.007, 6, 14), M.brass, 0, -0.012, 0, { ry: Math.PI / 2, cast: false });
      mesh(link, new THREE.TorusGeometry(0.026, 0.007, 6, 14), M.brass, 0, -chainLen + 0.02, 0, { ry: Math.PI / 2, cast: false });
      const beads = Math.floor(chainLen / 0.27);
      for (let i = 1; i < beads; i++) ball(link, 0.024, M.brass, 0, -(i / beads) * chainLen, 0, { sy: 1.35, seg: 8, cast: false });
      batchRigidPart(link);
      chains.push(link);
    }
  }

  // Proper catenary string lights anchored cleanly to the front and back tie beams
  const bulbs = group(g);
  for (const zz of [-postZ + 0.06, postZ - 0.06]) {
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= 12; i++) {
      const t = i / 12;
      const bx = -postX + t * postX * 2;
      const sag = Math.sin(t * Math.PI) * 0.22;
      pts.push(new THREE.Vector3(bx, H - 0.31 - sag, zz));
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    const wire = new THREE.Mesh(new THREE.TubeGeometry(curve, 24, 0.007, 6, false), materialCache.trim);
    bulbs.add(wire);
    for (let i = 1; i <= 5; i++) {
      const p = curve.getPoint(i / 6);
      cyl(bulbs, 0.014, 0.016, 0.032, materialCache.brassDark, p.x, p.y - 0.016, p.z, { seg: 8, cast: false });
      ball(bulbs, 0.032, materialCache.bulb, p.x, p.y - 0.052, p.z, { cast: false, seg: 10 });
    }
  }
  // trailing leafy climbers + roses on the front posts for the garden jhula
  if (outdoor) {
    const rnd = makeRng(19);
    for (const s of [-1, 1]) {
      for (let k = 0; k < 6; k++) {
        const px = x + Math.cos(ry) * (s * postX) + Math.sin(ry) * postZ;
        const pz = z - Math.sin(ry) * (s * postX) + Math.cos(ry) * postZ;
        addRealisticBush(ctx, px + (rnd() - 0.5) * 0.12, yBase + H - 0.48 - k * 0.34, pz + (rnd() - 0.5) * 0.12, 0.16, 0.34, 1900 + k + (s > 0 ? 20 : 0), "blossom", 10);
      }
      for (let k = 0; k < 8; k++) {
        ball(g, 0.044, new THREE.MeshStandardMaterial({ color: k % 3 === 0 ? 0xe8b1b9 : 0xb8324a, roughness: 0.85 }), s * postX + (rnd() - 0.5) * 0.18, H - 0.4 - k * 0.24, postZ + 0.11 + rnd() * 0.08, {
          seg: 8,
          cast: false,
        });
      }
    }
  }
  // Pendulum: every chain turns about its own eye-bolt and the seat rides the arc, staying level.
  const phase = x * 0.4 + z * 0.3;
  let lastSign = 1;
  ctx.anim.push({
    update(t, _dt, px, py, pz) {
      const speed = ride.occupied ? 1.72 : 1.22;
      const s = Math.sin(t * speed + phase);
      const theta = s * (ride.occupied ? 0.165 : 0.04);
      for (const link of chains) link.rotation.x = theta;
      seat.position.set(0, yAnchor - chainLen * Math.cos(theta) - armY, -chainLen * Math.sin(theta));
      const curSign = s >= 0 ? 1 : -1;
      if (curSign !== lastSign) {
        lastSign = curSign;
        const dist = Math.hypot(px - x, py - yBase, pz - z);
        if (dist < 6.5) ctx.sfx?.swingCreak(Math.max(0.15, 1 - dist / 6.5));
      }
    },
  });
  // colliders: footings/posts and the seat (with its swing travel)
  for (const sxr of [-1, 1]) for (const szr of [-1, 1]) {
    const wx = x + (sxr * postX) * Math.cos(ry) + (szr * postZ) * Math.sin(ry);
    const wz = z - (sxr * postX) * Math.sin(ry) + (szr * postZ) * Math.cos(ry);
    ctx.world.box(wx - 0.15, wx + 0.15, wz - 0.15, wz + 0.15, yBase, yBase + H, "jhula post");
  }
  const halfX = (width / 2 + 0.12) * Math.abs(Math.cos(ry)) + (depth / 2 + 0.22) * Math.abs(Math.sin(ry));
  const halfZ = (width / 2 + 0.12) * Math.abs(Math.sin(ry)) + (depth / 2 + 0.22) * Math.abs(Math.cos(ry));
  ctx.world.box(x - halfX, x + halfX, z - halfZ, z + halfZ, yBase + 0.2, yBase + 1.4, "jhula seat");
  return g;
}

/* ------------------------------------------------------------------ */
/*  Garden                                                             */
/* ------------------------------------------------------------------ */

function buildGarden(ctx: Ctx) {
  const G = groundMats();
  const M = ctx.mats;
  // front lawn (site plan garden block)
  plane(ctx, G.lawn, PX0 + 0.25, sx(28) - 0.4, sz(51), sz(86), 0.02);
  // extra lawn bands flanking the house and at the back
  plane(ctx, G.lawnDark, PX0 + 0.3, hx(0) - 0.2, PZ0 + 0.3, sz(51), 0.018);
  plane(ctx, G.lawnDark, hx(40) + 0.2, PX1 - 0.3, PZ0 + 0.3, sz(51), 0.018);
  plane(ctx, G.lawnDark, PX0 + 0.3, PX1 - 0.3, PZ0 + 0.3, hz(0) - 0.2, 0.018);
  // Paved service paths keep the sides and rear from reading as leftover grass.
  plane(ctx, G.paving, -7.02, -6.24, -12.65, 2.65, 0.026);
  plane(ctx, G.paving, 6.24, 7.02, -12.65, 2.65, 0.026);
  plane(ctx, G.paving, -7.02, 7.02, -12.65, -12.05, 0.027);
  for (let i = 0; i < 9; i++) {
    const pz = -11.4 + i * 1.55;
    addRealisticBush(ctx, -8.48, 0.34, pz, 0.34, 0.58, 710 + i, i % 2 ? "dark" : "green", 17);
    addRealisticBush(ctx, 8.48, 0.34, pz + 0.35, 0.34, 0.58, 740 + i, i % 2 ? "green" : "dark", 17);
  }
  for (let i = 0; i < 7; i++) addRealisticBush(ctx, -6.6 + i * 2.2, 0.3, -13.18, 0.42, 0.52, 780 + i, "dark", 18);
  // Outdoor AC condensers, tucked against the east service wall.
  for (const pz of [-9.6, -6.2, -2.8]) {
    box(ctx.root, 0.34, 0.72, 0.9, M.steel, 6.38, 0.42, pz, { cast: true });
    cyl(ctx.root, 0.27, 0.27, 0.025, M.charcoal, 6.57, 0.45, pz, { rz: Math.PI / 2, seg: 24, cast: false });
    ctx.world.box(6.18, 6.58, pz - 0.48, pz + 0.48, 0, 0.82, "AC condenser");
  }
  // Garden stepping-stone blocks: arranged on straight lawn axes completely clear
  // of the entrance walkway (kerb at x = -0.74), flower beds and the jhula stone pad.
  // 1) Main garden approach from the entrance kerb straight west to the jhula pad (z = 8.10)
  for (const px of [-1.26, -1.98]) lowBox(ctx, 0.6, 0.03, 0.5, M.stone, px, 0.016, 8.1);
  // 2) South lawn walk between the hibiscus bed and front marigold bed (z = 11.76)
  for (const px of [-1.26, -1.98, -2.7, -3.42, -4.14, -4.86]) lowBox(ctx, 0.6, 0.03, 0.5, M.stone, px, 0.016, 11.76);
  // 3) North lawn walk from the entrance kerb to the moon-garden water basin (z = 3.55)
  for (const px of [-1.26, -1.98, -2.7, -3.42]) lowBox(ctx, 0.6, 0.03, 0.5, M.stone, px, 0.016, 3.55);
  // layered flower beds
  flowerBed(ctx, PX0 + 0.62, PX0 + 1.42, sz(57), sz(86), PALETTES.rose, 11, 17, 0.6);
  flowerBed(ctx, PX0 + 1.25, sx(28) - 0.5, sz(86), sz(89.4), PALETTES.marigold, 12, 20, 0.48);
  flowerBed(ctx, sx(3.4), sx(9.4), sz(60.5), sz(65.5), PALETTES.rose, 13, 20, 0.58);
  flowerBed(ctx, sx(3.0), sx(8.2), sz(76.4), sz(80.6), PALETTES.lavender, 14, 17, 0.44);
  flowerBed(ctx, sx(19.5), sx(24.2), sz(60), sz(64.4), PALETTES.mixed, 15, 19, 0.55);
  flowerBed(ctx, sx(21.4), sx(26.8), sz(77.4), sz(81.2), PALETTES.hibiscus, 16, 12, 0.7);
  flowerBed(ctx, sx(3.0), sx(10.8), sz(67.2), sz(68.4), PALETTES.white, 17, 18, 0.38, false);
  // Low realistic clipped hedges edging the driveway near the house.
  for (let i = 0; i < 11; i++) {
    const hz0 = 2.05 + i * 0.31;
    addRealisticBush(ctx, sx(27) - 0.25, 0.27, hz0, 0.23, 0.42, 820 + i, "dark", 13);
    if (i % 2 === 0) addRealisticBush(ctx, sx(35) + 0.05, 0.27, hz0, 0.22, 0.4, 850 + i, "green", 13);
  }
  // Garden jhula: centred in the west garden, between the rose bed and the car court,
  // on its own round stone apron, turned to face the cars in the carport.
  const gjx = -5.1;
  const gjz = 8.1;
  jhula(ctx, gjx, gjz, 0.0, Math.PI / 2, 2.2, 0.92, true, true);
  const apron = mesh(ctx.root, new THREE.CylinderGeometry(2.35, 2.42, 0.055, 44), M.stone, gjx, 0.03, gjz, { cast: false });
  apron.receiveShadow = true;
  // Keep the lawn behind the garden swing and the front wall open and uncluttered.
  // Straight stepping-stone link from the north edge of the jhula pad to the moon-garden basin
  for (const pz of [5.32, 4.64]) lowBox(ctx, 0.56, 0.03, 0.5, M.stone, gjx, 0.016, pz, 0);
  // clipped hedge corners around the swing, with rose clusters
  for (const [bx, bz] of [
    [gjx - 2.5, gjz - 2.6],
    [gjx - 2.5, gjz + 2.6],
    [gjx + 2.3, gjz - 2.7],
    [gjx + 2.3, gjz + 2.7],
  ] as [number, number][]) {
    addRealisticBush(ctx, bx, 0.34, bz, 0.42, 0.62, Math.round(bx * 91 + bz * 57), "green", 20);
    ctx.world.box(bx - 0.38, bx + 0.38, bz - 0.32, bz + 0.32, 0, 0.55, "garden hedge");
  }
  // moon-garden sculptural basin centred cleanly in the north lawn pocket (clear of jhula pad & flower beds)
  const basinX = -4.85;
  const basinZ = 3.55;
  const basin = group(ctx.root, basinX, 0.0, basinZ);
  // Carved stone basin with recessed dark slate floor, sculpted circular rim & glistening flow-map water
  cyl(basin, 0.72, 0.78, 0.38, M.stone, 0, 0.19, 0, { seg: 32 });
  cyl(basin, 0.64, 0.64, 0.02, M.basalt, 0, 0.385, 0, { seg: 30, cast: false });
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.68, 0.065, 10, 32), M.stone);
  rim.rotation.x = Math.PI / 2;
  rim.position.y = 0.415;
  rim.castShadow = true;
  rim.receiveShadow = true;
  basin.add(rim);
  const basinWater = new THREE.Mesh(
    new THREE.CircleGeometry(0.63, 32),
    createCleanWaterMaterial({ deep: 0x0b3c4a, shallow: 0x3f9db0, speed: 0.55, scale: 2.2, opacity: 0.88, circularFade: true }),
  );
  basinWater.rotation.x = -Math.PI / 2;
  basinWater.position.y = 0.422;
  basinWater.name = "garden-basin-flow-water";
  basin.add(basinWater);
  ctx.world.box(basinX - 0.78, basinX + 0.78, basinZ - 0.78, basinZ + 0.78, 0, 0.45, "basin");
  // stone bench seated neatly north of the jhula stepping-stone axis, well clear of the walkway kerb
  const bench = group(ctx.root, -1.48, 0, 6.75, Math.PI / 2);
  rbox(bench, 1.4, 0.1, 0.46, M.stone, 0, 0.45, 0, 0.04);
  for (const s of [-1, 1]) box(bench, 0.2, 0.42, 0.38, M.stoneDark, s * 0.46, 0.21, 0, { cast: false });
  ctx.world.box(-1.72, -1.24, 6.02, 7.48, 0, 0.5, "garden bench");
  // trees: frangipani near the jhula, mangos and neem at the edges
  tree(ctx, sx(2.7), sz(84.2), 1.0, "frangipani");
  buildFractalTree(ctx, sx(2.5), sz(56.4), 0.92);
  tree(ctx, sx(2.6), sz(74.2), 1.1, "ashoka");
  tree(ctx, sx(2.7), sz(63.5), 1.0, "ashoka");
  tree(ctx, sx(20.6), sz(79.6), 0.95, "frangipani");
  // side/back garden trees
  tree(ctx, -8.45, -12.9, 0.9, "ashoka");
  tree(ctx, 8.45, -12.9, 0.9, "ashoka");
  tree(ctx, sx(57.2), sz(27.5), 0.9, "ashoka");
  tree(ctx, -8.45, -5.6, 0.85, "ashoka");
  // potted plants symmetrically flanking the entrance canopy & porch steps, completely clear of the walkway & kerbs
  pottedPlant(ctx, ctx.root, -1.55, 0.02, 2.7, 1.24, M.stoneDark, 0);
  pottedPlant(ctx, ctx.root, 2.16, 0.02, 2.7, 1.24, M.stone, 0);
  pottedPlant(ctx, ctx.root, -1.02, 0.02, 2.08, 0.9, M.terracotta, 2);
  pottedPlant(ctx, ctx.root, 1.62, 0.02, 2.08, 0.9, M.terracotta, 2);
  // sculptural name plate at the gate pier
  box(ctx.root, 0.34, 0.2, 0.025, M.brass, sx(27) - 0.1, 1.58, sz(88.0) - 0.02, { cast: false });
  // colliders for pots blocking paths
  ctx.world.box(-1.79, -1.31, 2.46, 2.94, 0, 0.6, "planter");
  ctx.world.box(1.92, 2.4, 2.46, 2.94, 0, 0.6, "planter");
  // Grounded garden bollard path lamps: tucked cleanly outside flower beds & blocks
  for (const [lx, lz] of [
    [-2.74, 11.28],
    [-2.87, 4.12],
    [-1.16, 12.2],
    [-3.81, 12.2],
  ] as [number, number][]) {
    cyl(ctx.root, 0.09, 0.1, 0.04, M.stoneDark, lx, 0.04, lz, { seg: 16, cast: false });
    cyl(ctx.root, 0.042, 0.046, 0.4, M.brassDark, lx, 0.26, lz, { seg: 14, cast: false });
    // Glowing lantern lens tucked cleanly INSIDE between stem and top cap
    cyl(ctx.root, 0.058, 0.058, 0.1, materialCache.ledWarm, lx, 0.51, lz, { seg: 16, cast: false });
    // Brass mushroom cap seated firmly on top of the lens
    const cap = mesh(ctx.root, new THREE.SphereGeometry(0.115, 20, 10, 0, TAU, 0, Math.PI / 2), M.brassDark, lx, 0.555, lz, { cast: false });
    cap.receiveShadow = false;
  }
}


/* ------------------------------------------------------------------ */
/*  Parking court, gate and boundary                                   */
/* ------------------------------------------------------------------ */

function buildEnclosure(ctx: Ctx) {
  const M = ctx.mats;
  const G = groundMats();
  const wallH = 1.76;
  const th = 0.25;
  // boundary walls — leaving BOTH Gate G1 (main entrance) AND big Gate G2 (car entry/exit) completely open!
  const seg: [number, number, number, number, number][] = [
    // x0, x1, z, thickness, height
    [PX0, -1.2192, PZ1, th, wallH],
    [sx(59.5), PX1, PZ1, th, wallH],
    [PX0, PX1, PZ0, th, 2.0],
  ];
  for (const [x0, x1, z, t, h] of seg) {
    box(ctx.root, x1 - x0, h, t, M.exterior, (x0 + x1) / 2, h / 2, z + (z === PZ0 ? t / 2 : 0), { cast: true });
    ctx.world.box(x0, x1, z - t / 2, z + t / 2, 0, h, "boundary wall");
    box(ctx.root, x1 - x0 + 0.06, 0.06, t + 0.08, M.stone, (x0 + x1) / 2, h + 0.03, z, { cast: false });
    box(ctx.root, x1 - x0, 0.035, 0.035, M.brassDark, (x0 + x1) / 2, 1.05, z - 0.14, { cast: false });
  }
  // side walls (vertical runs)
  for (const [x, z0, z1] of [
    [PX0 + th / 2, PZ0, PZ1],
    [PX1 - th / 2, PZ0, PZ1],
  ] as [number, number, number][]) {
    box(ctx.root, th, wallH, z1 - z0, M.exterior, x, wallH / 2, (z0 + z1) / 2, { cast: true });
    ctx.world.box(x - th / 2, x + th / 2, z0, z1, 0, wallH, "boundary wall");
    box(ctx.root, th + 0.08, 0.06, z1 - z0 + 0.06, M.stone, x, wallH + 0.03, (z0 + z1) / 2, { cast: false });
  }
  // back wall (visual double + collision handled above)
  box(ctx.root, PX1 - PX0, 2.0, th, M.exterior, 0, 1.0, PZ0 - th / 2, { cast: true });
  ctx.world.box(PX0, PX1, PZ0 - th, PZ0, 0, 2.0, "boundary wall");

  // Three stone gate piers framing BOTH G1 (main gate: 28'–34') AND big car gate G2 (36'–57.5')
  for (const [px0, px1, name] of [
    [sx(26), sx(28), "left"],
    [sx(34), sx(36), "center"],
    [sx(57.5), sx(59.5), "right"],
  ] as [number, number, string][]) {
    const cx = (px0 + px1) / 2;
    const pz0 = sz(88);
    const pz1 = sz(90);
    const pz = (pz0 + pz1) / 2;
    const H = 2.42;
    box(ctx.root, px1 - px0, H, pz1 - pz0, M.exterior, cx, H / 2, pz, { cast: true });
    box(ctx.root, px1 - px0 + 0.1, 0.1, pz1 - pz0 + 0.1, M.stone, cx, H + 0.05, pz, { cast: false });
    box(ctx.root, px1 - px0 + 0.14, 0.08, pz1 - pz0 + 0.14, M.stoneDark, cx, 0.1, pz, { cast: false });
    box(ctx.root, px1 - px0, 0.04, 0.03, M.brassDark, cx, 1.22, pz0 + 0.0, { cast: false });
    // lantern on top of each pier with a proper brass stem connecting cap to bulb (never floating)
    cyl(ctx.root, 0.09, 0.11, 0.08, M.brassDark, cx, H + 0.16, pz, { seg: 16, cast: false });
    box(ctx.root, 0.26, 0.34, 0.26, M.glass ?? M.glassDark, cx, H + 0.39, pz, { cast: false });
    for (const sxr of [-1, 1]) for (const szr of [-1, 1]) box(ctx.root, 0.03, 0.35, 0.03, M.brassDark, cx + sxr * 0.12, H + 0.39, pz + szr * 0.12, { cast: false });
    box(ctx.root, 0.32, 0.035, 0.32, M.brassDark, cx, H + 0.58, pz, { cast: false });
    cyl(ctx.root, 0.012, 0.012, 0.17, M.brassDark, cx, H + 0.48, pz, { seg: 8, cast: false });
    const glow = new THREE.MeshBasicMaterial({ color: 0xffe3b4, toneMapped: false });
    ball(ctx.root, 0.06, glow, cx, H + 0.37, pz, { seg: 12, cast: false, receive: false });
    ctx.world.box(px0, px1, pz0, pz1, 0, H, "gate pier");
    if (name === "left" || name === "right") pointLight(ctx.root, 0xffcf93, 4.8, 6.2, cx, H + 0.4, pz + 0.4);
  }

  // Gate G1 — automatic teak double gate leaves (main pedestrian & foyer entry)
  const gz = sz(88) + 0.12;
  const gap0 = sx(28);
  const gap1 = sx(34);
  const leafW = (gap1 - gap0 - 0.02) / 2;
  addDoorLeaf(ctx, new THREE.Vector3(gap0, 0.04, gz), leafW, 2.15, 1, 0, 1, M.teak, { range: 4.4, thick: 0.075, knob: false, away: true });
  addDoorLeaf(ctx, new THREE.Vector3(gap1, 0.04, gz), leafW, 2.15, -1, 0, -1, M.teak, { range: 4.4, thick: 0.075, knob: false, away: true });

  // Gate G2 — wide second automatic double-swing vehicle gate (21'-6" wide for cars to drive straight in & out!)
  const carGap0 = sx(36);
  const carGap1 = sx(57.5);
  const carLeafW = (carGap1 - carGap0 - 0.04) / 2;
  // the car gate only opens when someone is close to the middle of the two leaves
  const carMid = new THREE.Vector3((carGap0 + carGap1) / 2, 0.04, gz);
  addDoorLeaf(ctx, new THREE.Vector3(carGap0, 0.04, gz), carLeafW, 2.15, 1, 0, 1, M.fluted, { range: 2.7, thick: 0.08, knob: false, trigger: carMid, away: true });
  addDoorLeaf(ctx, new THREE.Vector3(carGap1, 0.04, gz), carLeafW, 2.15, -1, 0, -1, M.fluted, { range: 2.7, thick: 0.08, knob: false, trigger: carMid, away: true });

  // Brushed-brass gate signage plaques mounted cleanly on the outer face of the stone piers
  addDoorPlaque(ctx, "G1 · Main Gate", (sx(26) + sx(28)) / 2, 2.16, PZ1 + 0.02, 0, 0.56, 0.14);
  addDoorPlaque(ctx, "G2 · Car Gate", (sx(34) + sx(36)) / 2, 2.16, PZ1 + 0.02, 0, 0.56, 0.14);
  addDoorPlaque(ctx, "Diku · Parking", (sx(57.5) + sx(59.5)) / 2, 2.16, PZ1 + 0.02, 0, 0.58, 0.14);
  void G;
}

function buildDriveway(ctx: Ctx) {
  const M = ctx.mats;
  const G = groundMats();
  const gateZ = sz(88) + 0.2;
  const pathX0 = gapLeft();
  const pathX1 = gapRight();
  const walkZ0 = hz(44) + 0.1;
  // Perfect blocks: individual 600×400 pavers on a strict grid (replaces the
  // stretched texture plane, whose blocks drifted and never lined up).
  const grid = perfectPaverWalkway(ctx, pathX0, pathX1, walkZ0, gateZ, 0.03);
  // stone kerbs both sides of the main entry drive — continuous, perfectly straight,
  // their inner faces exactly on the paver grid edges
  for (const x of [pathX0 - 0.07, pathX1 + 0.07]) {
    lowBox(ctx, 0.12, 0.075, gateZ - walkZ0 - 0.5, M.stoneDark, x, 0.02, (gateZ + walkZ0) / 2 + 0.15);
  }
  // central darker inlay strip — exactly centred on the walkway axis
  lowBox(ctx, 0.38, 0.012, gateZ - walkZ0 - 0.9, M.stoneDark, (pathX0 + pathX1) / 2, 0.068, (gateZ + walkZ0) / 2 + 0.2);
  // brass expansion lines — snapped to paver joint lines every 5 rows (2.05 m)
  for (let i = 1; i < grid.rows / 5; i++) {
    const jointZ = grid.startZ + i * 5 * grid.PITCH_Z - grid.PITCH_Z / 2;
    lowBox(ctx, (pathX1 - pathX0) - 0.3, 0.012, 0.035, M.brass, (pathX0 + pathX1) / 2, 0.068, jointZ);
  }
  // entry apron, parking court AND full-width paved vehicle drive straight out through big car gate G2!
  // Parking court: same perfect-block treatment as the entrance walkway, on a strict 600×400 grid.
  perfectPaverWalkway(ctx, sx(36) - 0.1, sx(58), sz(56), sz(84), 0.028);
  // Edged soil planter bed for the ornamental grasses separating walkway from parking court
  box(ctx.root, 0.36, 0.05, 8.0, M.stoneDark, (pathX1 + 0.13 + sx(36) - 0.1) / 2, 0.025, 7.45, { cast: false });
  box(ctx.root, 0.28, 0.055, 7.88, M.soil, (pathX1 + 0.13 + sx(36) - 0.1) / 2, 0.032, 7.45, { cast: false });
  // Smooth paver vehicle apron: parking court -> boundary line, then a low crossing apron
  // laid over the footpath and dropped kerb so cars can drive straight in from the avenue.
  plane(ctx, G.paving, sx(36), sx(57.5), sz(84) - 0.1, PZ1, 0.028);
  plane(ctx, G.paving, sx(36), sx(57.5), PZ1 - 0.02, ROAD0 + 0.05, 0.052);
  // G1 pedestrian gate: flush threshold paving from the gate leaves to the dropped kerb.
  plane(ctx, G.paving, gapLeft(), gapRight(), sz(88) + 0.05, PZ1, 0.03);
  plane(ctx, G.paving, gapLeft(), gapRight(), PZ1 - 0.02, ROAD0 + 0.05, 0.052);
  for (let i = 0; i < 4; i++) {
    lowBox(ctx, sx(57.5) - sx(36) - 0.4, 0.012, 0.035, M.brass, (sx(36) + sx(57.5)) / 2, 0.032, sz(85.2) + i * 1.15);
  }
  // rear stone edge along north of parking court only (leaving south side open to G2 for cars!)
  lowBox(ctx, sx(58) - (sx(36) - 0.15), 0.05, 0.12, M.stone, (sx(36) - 0.15 + sx(58)) / 2, 0.02, sz(56));
  // bay lines – three generous bays, vehicles nose towards the carport wall
  // (raised to sit proud of the new 35 mm paver blocks, top at 0.063)
  for (const bx of [2.0, 4.32, 6.72, 8.38]) {
    lowBox(ctx, 0.045, 0.012, 6.25, G.bayLine, bx, 0.067, 6.75);
  }
  lowBox(ctx, 6.38, 0.012, 0.045, G.bayLine, 5.19, 0.067, 3.62);
  // planting strip between driveway and court, with low ornamental grasses centred in the soil strip
  const stripX = (pathX1 + 0.13 + sx(36) - 0.1) / 2;
  for (let i = 0; i < 6; i++) addRealisticBush(ctx, stripX, 0.27, 4.1 + i * 1.32, 0.25, 0.48, 900 + i, "green", 14);
}

function gapLeft() {
  return sx(28);
}
function gapRight() {
  return sx(34);
}

function buildCarport(ctx: Ctx) {
  const M = ctx.mats;
  const y = 0.035;
  // cars – offset from the bay lines and clear of the canopy posts
  buildSportsCar(ctx, 3.02, 6.75, Math.PI / 2);
  buildFamilyCar(ctx, 5.55, 6.75, Math.PI / 2);
  buildSportsBike(ctx, 7.62, 7.05, Math.PI / 2);
  // slatted teak canopy over the eastern half of the court
  const px0 = 2.25;
  const px1 = 8.35;
  const pz0 = 3.75;
  const pz1 = 9.85;
  const H = 3.02;
  for (const px of [px0, px1]) for (const pz of [pz0, pz1]) {
    box(ctx.root, 0.17, H, 0.17, M.walnutDark, px, y + H / 2, pz, { cast: true });
    box(ctx.root, 0.24, 0.075, 0.24, M.brassDark, px, y + 0.04, pz, { cast: false });
    ctx.world.box(px - 0.11, px + 0.11, pz - 0.11, pz + 0.11, y, y + H, "carport post");
  }
  for (const pz of [pz0, pz1]) box(ctx.root, px1 - px0 + 0.5, 0.2, 0.18, M.walnutDark, (px0 + px1) / 2, y + H + 0.02, pz, { cast: true });
  for (const px of [px0, (px0 + px1) / 2, px1]) box(ctx.root, 0.12, 0.15, pz1 - pz0 + 0.5, M.walnutDark, px, y + H + 0.18, (pz0 + pz1) / 2, { cast: true });
  for (let i = 0; i < 18; i++) {
    const sx0 = px0 + 0.08 + i * ((px1 - px0 - 0.16) / 17);
    box(ctx.root, 0.06, 0.07, pz1 - pz0 + 0.55, M.teak, sx0, y + H + 0.3, (pz0 + pz1) / 2, { cast: true });
  }
  // Brushed-brass shade rods & linear warm LED fixtures mounted FLUSH underneath the walnut cross-beams (zero floating!)
  for (const pz of [pz0 + 0.4, pz1 - 0.4]) box(ctx.root, px1 - px0 - 0.15, 0.02, 0.03, M.brassDark, (px0 + px1) / 2, y + H + 0.095, pz, { cast: false });
  for (const bx of [px0, (px0 + px1) / 2, px1]) {
    for (const bz of [pz0 + 1.5, pz1 - 1.5]) {
      box(ctx.root, 0.07, 0.028, 0.68, M.brassDark, bx, y + H + 0.095, bz, { cast: false });
      box(ctx.root, 0.04, 0.016, 0.62, materialCache.ledWarm, bx, y + H + 0.078, bz, { cast: false, receive: false });
    }
  }
  pointLight(ctx.root, 0xffcf9c, 12.0, 9.0, 5.3, y + 2.65, 6.8, 2);
  // bay number plates on the posts
}

/* ------------------------------------------------------------------ */
/*  Terrace occupation                                                 */
/* ------------------------------------------------------------------ */

function solarPanel(ctx: Ctx, x: number, z: number, y: number, w: number, d: number) {
  const M = ctx.mats;
  const g = group(ctx.root, x, y, z);
  const tilt = 0.26;
  g.rotation.x = -Math.PI / 2 + tilt;
  // glare-resistant backsheet, glass face, dark cells
  const panelMat = new THREE.MeshStandardMaterial({
    map: textures.solar(),
    roughness: 0.25,
    metalness: 0.25,
    envMapIntensity: 0.8,
    side: THREE.DoubleSide,
  });
  rbox(g, w, d, 0.045, M.steel, 0, 0, -0.02, 0.012, { cast: true });
  planeMesh(g, w - 0.03, d - 0.03, panelMat, 0, 0, 0.006, 0, 0, 0);
  for (const s of [-1, 1]) box(g, w - 0.04, 0.025, 0.045, M.steel, 0, s * (d / 2 - 0.03), 0.018, { cast: false });
  // support rails & legs
  for (const s of [-1, 1]) box(ctx.root, 0.07, 0.84, 0.07, M.steel, x + s * (w / 2 - 0.18), y - 0.42, z - d * 0.28, { cast: true });
  for (const s of [-1, 1]) box(ctx.root, 0.07, 0.58, 0.07, M.steel, x + s * (w / 2 - 0.18), y - 0.29, z + d * 0.28, { cast: true });
  return g;
}

function buildTerrace(ctx: Ctx) {
  const M = ctx.mats;
  const y = F2 + 0.016;
  // Non-slip terrace paving strictly CUT OUT around the stairwell opening (x = 0.62..1.73, z = STAIR.zTop..STAIR.zBot)
  // so climbing stairs from first floor to terrace has ZERO blocking layer above!
  const tX0 = hx(0) + 0.35;
  const tX1 = hx(40) - 0.35;
  const tZ0 = hz(0) + 0.35;
  const tZ1 = hz(44) - 0.35;
  for (const [ax0, ax1, az0, az1] of [
    [tX0, tX1, tZ0, hz(24)],
    [tX0, 0.6, hz(24), tZ1],
    [0.6, 1.75, hz(24), STAIR.zTop],
    [0.6, 1.75, STAIR.zBot, tZ1],
    [1.75, tX1, hz(24), tZ1],
  ] as [number, number, number, number][]) {
    const p = plane(ctx, groundMats().paving, ax0, ax1, az0, az1, y - 0.003);
    p.receiveShadow = true;
  }
  // Thin expansion joint lines on the open terrace north of the mumty (never crossing the stairwell)
  for (let i = 1; i < 4; i++) lowBox(ctx, tX1 - tX0 - 0.3, 0.004, 0.018, M.stoneDark, 0, y - 0.002, hz(0) + i * 1.7);
  // solar array on the north strip as drawn: 4 × 7′ × 3′-6″
  for (let i = 0; i < 4; i++) {
    solarPanel(ctx, hx(6.5 + i * 9), hz(4.75), y + 0.82, 2.08, 1.02);
  }
  ctx.world.box(hx(3), hx(37), hz(2.9), hz(6.4), F2, F2 + 1.25, "solar array");
  // water tank on an elevated galvanised stand (north-east)
  const tx = hx(34);
  const tz = hz(12);
  for (const s of [-1, 1]) for (const s2 of [-1, 1]) {
    box(ctx.root, 0.07, 1.05, 0.07, M.steel, tx + s * 0.45, F2 + 0.53, tz + s2 * 0.45, { cast: true });
  }
  box(ctx.root, 1.2, 0.09, 1.2, M.steel, tx, F2 + 1.1, tz, { cast: true });
  const tank = cyl(ctx.root, 0.65, 0.65, 1.5, M.steel, tx, F2 + 1.9, tz, { seg: 28, cast: true });
  tank.name = "water tank";
  ball(ctx.root, 0.66, M.steel, tx, F2 + 2.65, tz, { sy: 0.18, seg: 24, cast: false });
  for (const s of [-1, 1]) cyl(ctx.root, 0.03, 0.03, 1.6, M.brassDark, tx + s * 0.3, F2 + 1.85, tz + 0.68, { seg: 8, cast: false });
  tubeLocal(ctx.root, [tx + 0.66, F2 + 1.4, tz], [tx + 0.66, F2 + 1.05, tz], 0.035, M.steel);
  tubeLocal(ctx.root, [tx + 0.66, F2 + 1.05, tz], [hx(38), F2 + 0.08, tz - 0.4], 0.028, M.steel);
  ctx.world.box(tx - 0.72, tx + 0.72, tz - 0.72, tz + 0.72, F2, F2 + 2.8, "water tank");
  // Exact architectural bounds for the west terrace bay (strictly inside west parapet & flush to mumty/doorway wall):
  const bayW0 = hx(0) + 0.18; // -5.916 m (inner face of west terrace parapet)
  const bayMumtyW = hx(18) - 0.10; // -0.710 m (outer west face of mumty / doorway tower)
  const bayZSouth = hz(44) - 0.18; // +1.344 m (inner face of south terrace parapet)
  const bayZNorth = hz(24); // -4.572 m (north face of mumty where D20 terrace doorway sits)
  const jhX = (bayW0 + bayMumtyW) / 2; // -3.313 m (perfectly centred in the 5.206 m bay)
  const jhZ = -2.35;

  jhula(ctx, jhX, jhZ, F2 + 0.02, Math.PI, 2.55, 0.8, true, false, false);

  // Single clean teak jhula deck strictly inside the bay (zero overlap with parapet, mumty wall, or planters!)
  const deckW = 3.88; // -5.253 .. -1.373
  const deckD = 3.74; // -4.22 .. -0.48
  box(ctx.root, deckW + 0.08, 0.024, deckD + 0.08, M.stoneDark, jhX, F2 + 0.022, jhZ, { cast: false });
  for (let i = 0; i < 16; i++) {
    const sx0 = jhX - deckW / 2 + 0.12 + i * ((deckW - 0.24) / 15);
    box(ctx.root, 0.2, 0.036, deckD - 0.04, M.teak, sx0, F2 + 0.048, jhZ, { cast: false });
  }
  // Low teak step at the north approach edge of the deck
  box(ctx.root, 2.2, 0.045, 0.32, M.teak, jhX, F2 + 0.035, jhZ - deckD / 2 - 0.18, { cast: true });
  // Brass lantern neatly seated on the north-west deck corner
  cyl(ctx.root, 0.09, 0.11, 0.28, M.brassDark, jhX - deckW / 2 + 0.25, F2 + 0.2, jhZ - deckD / 2 + 0.25, { seg: 14, cast: false });
  cyl(ctx.root, 0.065, 0.065, 0.18, materialCache.bulb, jhX - deckW / 2 + 0.25, F2 + 0.2, jhZ - deckD / 2 + 0.25, { seg: 14, cast: false, receive: false });

  // Soft terrace lawn cleanly surrounding the deck without ever clipping parapet/mumty walls or Z-fighting
  const lawnX0 = bayW0 + 0.56;
  const lawnX1 = bayMumtyW - 0.56;
  const lawnZ0 = bayZNorth + 0.06;
  const lawnZ1 = bayZSouth - 0.56;
  plane(ctx, groundMats().lawn, lawnX0, lawnX1, lawnZ0, lawnZ1, F2 + 0.024);

  // Flower pots neatly aligned inside the parapets (zero wall clipping) and cleanly framing the terrace gate (D20)
  const pots: [number, number, number, number][] = [
    [hx(2.5), hz(42.1), 1.0, 2],
    [hx(13.0), hz(42.1), 0.95, 2],
    [hx(27.5), hz(42.1), 0.95, 2],
    [hx(37.5), hz(42.1), 1.0, 2],
    [hx(1.8), hz(22.0), 0.95, 0],
    [hx(1.6), hz(4.8), 0.9, 2],
    [hx(38.2), hz(19.2), 1.0, 2],
    [0.3, hz(24) - 0.36, 1.02, 2],
    [hx(26) + 0.3, hz(24) - 0.36, 1.02, 2],
  ];
  for (const [px, pz, sc, style] of pots) {
    pottedPlant(ctx, ctx.root, px, F2 + 0.02, pz, sc, style === 2 ? M.terracotta : M.stone, style);
    const r = 0.21 * sc;
    ctx.world.box(px - r, px + r, pz - r, pz + r, F2, F2 + 0.55 * sc, "terrace planter");
  }
  pointLight(ctx.root, 0xffc991, 5.5, 6.0, jhX, F2 + 2.3, jhZ, 2);

  /* ------------------------------------------------------------------ */
  /*  Terrace pergola & architectural planter walls                      */
  /* ------------------------------------------------------------------ */
  const jx = jhX;
  const jz = jhZ;
  const pergX0 = jx - 1.92;
  const pergX1 = jx + 1.92;
  const pergZ0 = jz - 1.45;
  const pergZ1 = jz + 1.45;
  const pergH = 3.18;
  for (const px of [pergX0, pergX1]) for (const pz of [pergZ0, pergZ1]) {
    box(ctx.root, 0.14, pergH, 0.14, M.teak, px, y + pergH / 2, pz, { cast: true });
    box(ctx.root, 0.24, 0.09, 0.24, M.stoneDark, px, y + 0.055, pz, { cast: false });
    ctx.world.box(px - 0.12, px + 0.12, pz - 0.12, pz + 0.12, F2, F2 + pergH, "terrace pergola post");
  }
  for (const pz of [pergZ0, pergZ1]) box(ctx.root, pergX1 - pergX0 + 0.45, 0.14, 0.16, M.teak, jx, y + pergH, pz, { cast: true });
  for (const px of [pergX0, jx, pergX1]) box(ctx.root, 0.12, 0.16, pergZ1 - pergZ0 + 0.4, M.teak, px, y + pergH + 0.08, jz, { cast: true });
  for (let i = 0; i < 13; i++) {
    box(ctx.root, 0.055, 0.07, pergZ1 - pergZ0 + 0.5, M.teak, pergX0 + 0.12 + i * ((pergX1 - pergX0 - 0.24) / 12), y + pergH + 0.2, jz, { cast: true });
  }
  for (const lx of [pergX0 + 0.45, pergX1 - 0.45]) {
    cyl(ctx.root, 0.012, 0.012, 0.3, M.brassDark, lx, y + pergH + 0.1, pergZ0 + 0.2, { seg: 8, cast: false });
    cyl(ctx.root, 0.075, 0.1, 0.2, M.brassDark, lx, y + pergH - 0.02, pergZ0 + 0.2, { seg: 14, cast: false });
    cyl(ctx.root, 0.06, 0.06, 0.14, materialCache.bulb, lx, y + pergH - 0.02, pergZ0 + 0.2, { seg: 14, cast: false, receive: false });
  }

  // Architectural stone planter troughs strictly inside the west/south parapets and extending flush
  // right up to the mumty/doorway wall (-0.710 m), with recessed soil (zero Z-fighting!) and dense foliage:
  const addPlanterWall = (x0: number, x1: number, z0: number, z1: number) => {
    const px = (x0 + x1) / 2;
    const pz = (z0 + z1) / 2;
    const w = x1 - x0;
    const d = z1 - z0;
    const wallH = 0.46;
    const lipT = 0.08;
    // Recessed soil bed (top at y + 0.42 — 4 cm below the stone rim so zero Z-fighting!)
    box(ctx.root, w - lipT * 2, 0.42, d - lipT * 2, M.soil, px, y + 0.21, pz, { cast: false });
    // Four perimeter stone trough walls forming a real hollow planter box (top at y + 0.46)
    box(ctx.root, w, wallH, lipT, M.stone, px, y + wallH / 2, z0 + lipT / 2, { cast: true });
    box(ctx.root, w, wallH, lipT, M.stone, px, y + wallH / 2, z1 - lipT / 2, { cast: true });
    box(ctx.root, lipT, wallH, Math.max(0.05, d - lipT * 2), M.stone, x0 + lipT / 2, y + wallH / 2, pz, { cast: true });
    box(ctx.root, lipT, wallH, Math.max(0.05, d - lipT * 2), M.stone, x1 - lipT / 2, y + wallH / 2, pz, { cast: true });
    // Stone coping cap along all 4 sides of the top rim (zero gaps, zero Z-fighting)
    box(ctx.root, w + 0.02, 0.03, lipT + 0.02, M.stoneDark, px, y + wallH + 0.015, z0 + lipT / 2, { cast: false });
    box(ctx.root, w + 0.02, 0.03, lipT + 0.02, M.stoneDark, px, y + wallH + 0.015, z1 - lipT / 2, { cast: false });
    box(ctx.root, lipT + 0.02, 0.03, Math.max(0.05, d - lipT * 2), M.stoneDark, x0 + lipT / 2, y + wallH + 0.015, pz, { cast: false });
    box(ctx.root, lipT + 0.02, 0.03, Math.max(0.05, d - lipT * 2), M.stoneDark, x1 - lipT / 2, y + wallH + 0.015, pz, { cast: false });

    const rnd = makeRng(Math.round(px * 71 + pz * 37) + 17);
    const alongX = w >= d;
    const span = alongX ? w - 0.26 : d - 0.26;
    const count = Math.max(4, Math.round(span * 2.8));
    for (let i = 0; i < count; i++) {
      const t = (i + 0.5) / count - 0.5;
      const bx = px + (alongX ? t * span : (rnd() - 0.5) * Math.max(0.04, w - 0.24));
      const bz = pz + (alongX ? (rnd() - 0.5) * Math.max(0.04, d - 0.24) : t * span);
      addRealisticBush(ctx, bx, y + 0.58 + rnd() * 0.06, bz, 0.22 + rnd() * 0.05, 0.44 + rnd() * 0.14, 1000 + Math.round(bx * 31 + bz * 17) + i, i % 2 ? "green" : "blossom", 14);
      if (i % 2 === 0) {
        for (let k = 0; k < 2; k++) {
          ball(ctx.root, 0.036, i % 4 === 0 ? M.petalRose : M.petalWhite, bx + (rnd() - 0.5) * 0.14, y + 0.72 + rnd() * 0.16, bz + (rnd() - 0.5) * 0.14, { seg: 7, cast: false });
        }
      }
    }
    ctx.world.box(x0, x1, z0, z1, F2, F2 + 0.72, "terrace planter wall");
  };

  // West planter hugging the west parapet inner face (bayW0 = -5.916), zero overhang outside wall!
  addPlanterWall(bayW0, bayW0 + 0.54, bayZNorth + 0.12, bayZSouth - 0.56);
  // East planter extending flush to the mumty / terrace doorway wall (bayMumtyW = -0.710)!
  addPlanterWall(bayMumtyW - 0.54, bayMumtyW, bayZNorth + 0.05, hz(36) - 0.05);
  // South border planters flanking the jhula viewpoint, extending cleanly from west parapet to mumty/doorway wall
  addPlanterWall(bayW0, -4.15, bayZSouth - 0.54, bayZSouth);
  addPlanterWall(-2.55, bayMumtyW, bayZSouth - 0.54, bayZSouth);

  // Floor-level warm LED strips neatly framing the lounge and deck edges
  for (const [fx, fz, w, d] of [
    [4.05, 1.05, 3.4, 0.03],
    [jx, jz - deckD / 2 - 0.06, deckW - 0.2, 0.03],
    [jx, jz + deckD / 2 + 0.06, deckW - 0.2, 0.03],
  ] as [number, number, number, number][]) {
    box(ctx.root, w, 0.02, d, M.charcoal, fx, y + 0.01, fz, { cast: false });
    box(ctx.root, w - 0.1, 0.012, 0.018, materialCache.ledWarm, fx, y + 0.026, fz, { cast: false, receive: false });
  }
  // low water feature in the north-west corner of the terrace
  const wx = hx(2.6);
  const wz = hz(9.6);
  box(ctx.root, 2.6, 0.5, 1.3, M.stone, wx, y + 0.25, wz, { cast: true });
  box(ctx.root, 2.3, 0.06, 1.0, M.stoneDark, wx, y + 0.49, wz, { cast: false });
  // Subtle planar reflection layer beneath flow-map distorted water for a real reflecting pool.
  addPlanarMirror(ctx, ctx.root, new THREE.PlaneGeometry(2.18, 0.88), [wx, y + 0.502, wz], [-Math.PI / 2, 0, 0], {
    size: 256,
    tint: 0x4b7480,
    floorY: F2,
    maxDist: 10.5,
    name: "terrace-pool-planar-reflection",
  });
  const pond = planeMesh(
    ctx.root,
    2.2,
    0.9,
    createCleanWaterMaterial({ deep: 0x0d3642, shallow: 0x3f96a4, speed: 0.6, scale: 1.5, opacity: 0.6 }),
    wx,
    y + 0.515,
    wz,
    -Math.PI / 2,
  );
  pond.name = "terrace reflecting pool";
  // three stacked slate spill stones
  for (let i = 0; i < 3; i++) {
    const sz = wz - 0.42 + i * 0.4;
    cyl(ctx.root, 0.34 - i * 0.05, 0.4 - i * 0.05, 0.12, M.basalt, wx - 0.8, y + 0.56 + i * 0.1, sz, { seg: 16, cast: true });
  }
  ctx.world.box(wx - 1.4, wx + 1.4, wz - 0.75, wz + 0.75, F2, F2 + 0.55, "terrace pool");
  // rain-water downpipes at the two front corners (outside facade, read from the garden)
  for (const px of [hx(0) - 0.19, hx(40) + 0.19]) {
    cyl(ctx.root, 0.055, 0.055, 9.85, M.stoneDark, px, 4.95, hz(0) + 0.2, { seg: 12, cast: false });
  }
}

/* ------------------------------------------------------------------ */
/*  Surrounding society                                                */
/* ------------------------------------------------------------------ */

function neighbourVilla(
  ctx: Ctx,
  xc: number,
  halfW: number,
  frontZ: number,
  body: THREE.Material,
  accent: THREE.Material,
  floors: 2 | 3,
  litSeed: number,
) {
  const G = groundMats();
  const M = ctx.mats;
  const rnd = makeRng(litSeed);
  const x0 = xc - halfW;
  const x1 = xc + halfW;
  const h = floors === 2 ? 6.6 : 9.2;
  // compound wall
  const wh = 1.8;
  for (const [a, b] of [
    [x0, xc - 2.3],
    [xc + 2.3, x1],
  ] as [number, number][]) {
    box(ctx.root, b - a, wh, 0.24, M.exterior, (a + b) / 2, wh / 2, frontZ, { cast: true });
    ctx.world.box(a, b, frontZ - 0.12, frontZ + 0.12, 0, wh, "neighbour wall");
    box(ctx.root, b - a + 0.05, 0.055, 0.32, M.stone, (a + b) / 2, wh + 0.03, frontZ, { cast: false });
  }
  for (const x of [x0, x1]) {
    box(ctx.root, 0.24, wh, 30, M.exterior, x, wh / 2, frontZ - 15, { cast: true });
    ctx.world.box(x - 0.12, x + 0.12, frontZ - 30, frontZ, 0, wh, "neighbour wall");
  }
  // closed gate (static)
  box(ctx.root, 4.2, 2.1, 0.07, M.fluted, xc, 1.06, frontZ - 0.03, { cast: true });
  box(ctx.root, 4.4, 0.2, 0.16, M.stone, xc, 2.25, frontZ, { cast: false });
  for (const sxr of [-1, 1]) box(ctx.root, 0.5, 2.35, 0.5, M.exterior, xc + sxr * 2.3, 1.17, frontZ, { cast: true });
  // lawn and driveway inside the plot
  plane(ctx, G.lawnDark, x0 + 0.3, xc - 1.1, frontZ - 11.5, frontZ - 0.3, 0.022);
  plane(ctx, G.pavers, xc - 1.05, xc + 1.05, frontZ - 9.8, frontZ - 0.2, 0.03);
  plane(ctx, G.lawnDark, xc + 1.1, x1 - 0.3, frontZ - 11.5, frontZ - 0.3, 0.022);
  // main mass: a simple two-storey flat-roofed villa with deep shadows and warm interiors implied by a few lit windows
  const bodyW = halfW * 1.08;
  const bodyD = 10.4;
  const zc = frontZ - 9.2 - bodyD / 2 + 1.3;
  box(ctx.root, bodyW, h, bodyD, body, xc, h / 2 + 0.25, zc, { cast: true, receive: true });
  box(ctx.root, bodyW + 0.5, 0.28, bodyD + 0.5, M.stone, xc, h + 0.36, zc, { cast: true });
  box(ctx.root, bodyW + 0.1, 0.22, bodyD + 0.1, M.stone, xc, 3.45, zc, { cast: false });
  // parapet
  for (const s of [-1, 1]) {
    box(ctx.root, bodyW + 0.5, 0.62, 0.16, body, xc, h + 0.72, zc + s * (bodyD / 2 + 0.18), { cast: false });
    box(ctx.root, 0.16, 0.62, bodyD + 0.5, body, xc + s * (bodyW / 2 + 0.18), h + 0.72, zc, { cast: false });
  }
  // shaded balcony cut into the upper floor
  box(ctx.root, bodyW * 0.46, 1.05, 0.1, M.glassDark, xc - bodyW * 0.16, 4.72, zc + bodyD / 2 + 0.02, { cast: false, receive: false });
  box(ctx.root, bodyW * 0.5, 0.11, 1.0, body, xc - bodyW * 0.16, 4.15, zc + bodyD / 2 + 0.5, { cast: true });
  // vertical teak fins on the upper-right volume
  for (let i = 0; i < 7; i++) box(ctx.root, 0.055, 2.8, 0.24, accent, xc + bodyW * 0.19 + i * 0.19, 5.15, zc + bodyD / 2 + 0.12, { cast: false });
  // window bands on the front
  const floorsCount = floors;
  for (let fl = 0; fl < floorsCount; fl++) {
    const wy = 1.55 + fl * 3.15;
    for (let i = 0; i < 4; i++) {
      if (fl === 0 && i === 1) continue;
      const wx = xc - bodyW / 2 + (i + 0.5) * (bodyW / 4);
      const ww = bodyW / 4 - 0.55;
      const isLit = rnd() > 0.58;
      const wm = isLit
        ? new THREE.MeshBasicMaterial({ color: 0xffd7a3, toneMapped: false })
        : new THREE.MeshStandardMaterial({ color: 0x1b2328, roughness: 0.12, metalness: 0.5, envMapIntensity: 1.2 });
      box(ctx.root, ww, 1.55, 0.04, wm, wx, wy + 0.35, zc + bodyD / 2 + 0.07, { cast: false, receive: false });
      box(ctx.root, ww + 0.18, 0.08, 0.2, M.trim, wx, wy + 0.35, zc + bodyD / 2 + 0.08, { cast: false });
      if (isLit) {
        // curtain silhouette
        box(ctx.root, ww * 0.35, 1.5, 0.03, new THREE.MeshStandardMaterial({ color: 0x7b5c3f, roughness: 0.9 }), wx - ww * 0.28, wy + 0.35, zc + bodyD / 2 + 0.09, { cast: false });
      }
    }
  }
  // entry door, steps and a porch canopy
  box(ctx.root, 1.25, 2.35, 0.1, M.walnut, xc + bodyW * 0.06, 1.5, zc + bodyD / 2 + 0.06, { cast: false });
  box(ctx.root, 2.7, 0.14, 1.5, body, xc + bodyW * 0.06, 3.05, zc + bodyD / 2 + 0.72, { cast: true });
  box(ctx.root, 2.9, 0.11, 0.5, M.stone, xc + bodyW * 0.06, 0.08, zc + bodyD / 2 + 1.1, { cast: false });
  ctx.world.box(xc - bodyW / 2, xc + bodyW / 2, zc - bodyD / 2, zc + bodyD / 2, 0, h, "neighbour house");
  // side mass
  box(ctx.root, bodyW * 0.36, h * 0.72, bodyD * 0.7, accent, xc + bodyW * 0.64, h * 0.36 + 0.25, zc - 1.5, { cast: false });
  const sideX = xc + bodyW * 0.64;
  ctx.world.box(sideX - bodyW * 0.18, sideX + bodyW * 0.18, zc - 1.5 - bodyD * 0.35, zc - 1.5 + bodyD * 0.35, 0, h * 0.72, "neighbour wing");
  // a couple of garden trees and clipped shrubs
  tree(ctx, xc - halfW + 1.7, frontZ - 4.8, 0.95, "neem", false);
  tree(ctx, xc + halfW - 1.8, frontZ - 6.2, 1.0, "mango", false);
  for (let i = 0; i < 5; i++) addRealisticBush(ctx, x0 + 1.2 + i * (2 * halfW - 2.4) / 4, 0.48, frontZ - 0.55, 0.48, 0.62, 1100 + i, "dark", 18);
  // roof-top solar water heater silhouette + a rain-water tank makes the skyline feel inhabited
  cyl(ctx.root, 0.55, 0.55, 1.1, M.steel, xc + bodyW * 0.25, h + 1.2, zc - bodyD * 0.2, { seg: 18, cast: false });
  tubeLocal(ctx.root, [xc + bodyW * 0.25, h + 0.9, zc - bodyD * 0.2], [xc + bodyW * 0.25 + 1.3, h + 1.75, zc - bodyD * 0.2 + 0.2], 0.03, M.steel);
  void G;
}

/** Aqua mosaic tile for the pool basin walls. */
function poolMosaicTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 256;
  const g = canvas.getContext("2d")!;
  const rnd = makeRng(717);
  g.fillStyle = "#cfe9ea";
  g.fillRect(0, 0, 256, 256);
  const tile = 16;
  for (let y = 0; y < 256; y += tile) {
    for (let x = 0; x < 256; x += tile) {
      const l = 52 + rnd() * 14;
      g.fillStyle = `hsl(${188 + rnd() * 10}, ${38 + rnd() * 14}%, ${l}%)`;
      g.fillRect(x + 1, y + 1, tile - 2, tile - 2);
      if (rnd() > 0.86) {
        g.fillStyle = "hsla(210, 30%, 92%, 0.5)";
        g.fillRect(x + 2, y + 2, tile - 4, 3);
      }
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(16, 2);
  tex.anisotropy = 8;
  return tex;
}

/** Pale tiled pool floor with painted lane lines and end crosses. */
function poolFloorTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 256;
  const g = canvas.getContext("2d")!;
  const rnd = makeRng(919);
  g.fillStyle = "#dceff0";
  g.fillRect(0, 0, 1024, 256);
  const tile = 32;
  for (let y = 0; y < 256; y += tile) {
    for (let x = 0; x < 1024; x += tile) {
      g.fillStyle = `hsl(186, ${26 + rnd() * 10}%, ${80 + rnd() * 8}%)`;
      g.fillRect(x + 1, y + 1, tile - 2, tile - 2);
    }
  }
  g.fillStyle = "rgba(8,84,104,0.9)";
  for (const fy of [0.25, 0.5, 0.75]) {
    g.fillRect(36, fy * 256 - 5, 1024 - 72, 10);
    g.fillRect(30, fy * 256 - 17, 12, 34);
    g.fillRect(1024 - 42, fy * 256 - 17, 12, 34);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function parkAndClub(ctx: Ctx) {
  const G = groundMats();
  const M = ctx.mats;
  // park lawn across the avenue (extending seamlessly beneath and around the entire mountain base)
  plane(ctx, G.lawn, -102, 2.5, WALK_S1 + 0.06, 49, 0.018);
  plane(ctx, G.lawnDark, 2.5, 6, WALK_S1 + 0.06, 27, 0.019);
  // pale gravel promenade winding through the park
  steppingPath(ctx, [
    [-3, WALK_S1 + 1.0],
    [-7, 24.5],
    [-12, 26.6],
    [-15, 30.5],
    [-18, 35],
    [-22, 40],
  ], 2.1, 1.05);
  steppingPath(ctx, [
    [-12, 26.6],
    [-7.5, 31],
    [-3, 37],
  ], 1.5, 0.85);
  // fountain: circular stone basin, still water and a simple brass centrepiece
  const fx = -13.6;
  const fz = 30.2;
  cyl(ctx.root, 2.35, 2.45, 0.42, M.stone, fx, 0.21, fz, { seg: 44 });
  const parkWater = new THREE.Mesh(
    new THREE.CircleGeometry(2.15, 36),
    createCleanWaterMaterial({ deep: 0x0e4452, shallow: 0x3c919e, speed: 0.85, scale: 2.8, opacity: 0.88, circularFade: true }),
  );
  parkWater.rotation.x = -Math.PI / 2;
  parkWater.position.set(fx, 0.41, fz);
  parkWater.name = "park-fountain-flow-water";
  ctx.root.add(parkWater);
  cyl(ctx.root, 0.24, 0.34, 1.35, M.stone, fx, 0.72, fz, { seg: 26 });
  cyl(ctx.root, 0.9, 0.9, 0.12, M.stone, fx, 1.44, fz, { seg: 34 });
  cyl(ctx.root, 0.05, 0.05, 0.65, M.brassDark, fx, 1.8, fz, { seg: 12 });
  ball(ctx.root, 0.19, M.brass, fx, 2.16, fz, { seg: 22 });
  const jetMat = new THREE.MeshBasicMaterial({ color: 0xdfeef2, transparent: true, opacity: 0.32, depthWrite: false });
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU;
    const j = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.95, 10, 1, true), jetMat);
    j.position.set(fx + Math.cos(a) * 0.66, 1.95, fz + Math.sin(a) * 0.66);
    j.rotation.z = Math.cos(a) * 0.5;
    j.rotation.x = -Math.sin(a) * 0.5;
    ctx.root.add(j);
  }
  ctx.world.box(fx - 2.5, fx + 2.5, fz - 2.5, fz + 2.5, 0, 0.55, "park fountain");
  // park benches
  for (const [bx, bz, ry] of [
    [-9.5, 28.4, 0.6],
    [-18.4, 34.3, -0.4],
    [-6.4, 37.6, 0.3],
    [-23.6, 26.4, 1.1],
  ] as [number, number, number][]) {
    const g = group(ctx.root, bx, 0.02, bz, ry);
    rbox(g, 1.7, 0.09, 0.48, M.teak, 0, 0.46, 0, 0.03);
    rbox(g, 1.7, 0.46, 0.08, M.teak, 0, 0.74, -0.23, 0.03, { rx: -0.15 });
    for (const s of [-1, 1]) box(g, 0.08, 0.42, 0.42, M.iron, s * 0.62, 0.21, 0, { cast: true });
    ctx.world.box(bx - 0.95, bx + 0.95, bz - 0.45, bz + 0.45, 0, 0.85, "park bench");
  }
  // Scenic mountain, multi-tier waterfall, real physics splashes, and winding stream flowing out of town
  buildParkMountainAndWaterfall(ctx);
  // park trees and flower drifts (positioned cleanly clear of the mountain, waterfall shore & stream)
  tree(ctx, -17.8, 43.4, 1.25, "neem", false);
  tree(ctx, -9.5, 41, 1.3, "mango", false);
  tree(ctx, -2.7, 39.5, 1.05, "frangipani", false);
  tree(ctx, -18.8, 25.2, 1.0, "ashoka", false);
  flowerBed(ctx, -17.0, -10.0, 42.2, 43.9, PALETTES.mixed, 22, 14, 0.5);
  flowerBed(ctx, -8.4, -2.8, 43.4, 44.6, PALETTES.marigold, 23, 16, 0.45);
  flowerBed(ctx, -16.6, -10.6, WALK_S1 + 1.95, WALK_S1 + 3.15, PALETTES.rose, 24, 16, 0.5);
  // clubhouse pavilion, set back on the east side with a pool on the avenue edge
  const cbx = 19.5;
  const cbz = 34.0;
  const cbw = 22.5;
  const cbd = 11.0;
  box(ctx.root, cbw, 0.22, cbd + 2.4, M.stoneDark, cbx, 0.11, cbz + 0.3, { cast: false });
  box(ctx.root, cbw - 0.8, 4.2, cbd - 0.6, M.glassDark, cbx, 2.3, cbz, { cast: false, receive: false });
  // columns and white portal frame
  for (let i = 0; i < 5; i++) {
    for (const s of [-1, 1]) box(ctx.root, 0.28, 4.2, 0.28, M.exterior, cbx - cbw / 2 + 0.6 + i * ((cbw - 1.2) / 4), 2.2, cbz + s * (cbd / 2 - 0.1), { cast: true });
  }
  // deep roof with a floating edge and timber soffit
  box(ctx.root, cbw + 1.8, 0.3, cbd + 2.6, M.exterior, cbx, 4.52, cbz, { cast: true });
  box(ctx.root, cbw + 1.2, 0.12, cbd + 2.0, M.teak, cbx, 4.33, cbz, { cast: false });
  for (let i = 0; i < 9; i++) box(ctx.root, 0.075, 0.24, cbd + 1.7, M.teak, cbx - cbw / 2 + i * (cbw / 8), 4.3, cbz, { cast: false });
  ctx.world.box(cbx - cbw / 2, cbx + cbw / 2, cbz - cbd / 2, cbz + cbd / 2, 0, 4.8, "clubhouse");
  // warm club interior glow seen through the glazing
  for (let i = 0; i < 5; i++) {
    const x = cbx - cbw / 2 + 2.4 + i * 3.9;
    const gl = new THREE.MeshStandardMaterial({ color: 0x2a221a, roughness: 0.2, emissive: 0xffb774, emissiveIntensity: 0.55 });
    box(ctx.root, 2.2, 2.4, 0.04, gl, x, 2.1, cbz - cbd / 2 + 0.29, { cast: false, receive: false });
    box(ctx.root, 2.5, 0.09, 0.1, M.trim, x, 3.4, cbz - cbd / 2 + 0.3, { cast: false });
    cyl(ctx.root, 0.11, 0.11, 0.56, materialCache.ledWarm, x, 4.18, cbz - cbd / 2 + 0.45, { ry: 0, seg: 20, cast: false });
  }
  // hotel-style sign on the clubhouse fascia
  const signText = "THE CLUB";
  const signTex = canvasText(signText);
  const signMat = new THREE.MeshBasicMaterial({ map: signTex, transparent: true, toneMapped: false });
  planeMesh(ctx.root, 4.2, 0.62, signMat, cbx - 3.0, 4.54, cbz - cbd / 2 - 1.48, 0, Math.PI);
  // Swimming pool between club and road: a real sunken basin you can dive
  // into and swim laps in — tiled floor with lane lines, entry steps at the
  // west end, a submerged bench and a chrome ladder at the east end.
  const P = CLUB_POOL;
  const pX0 = P.x0, pX1 = P.x1, pZ0 = P.z0, pZ1 = P.z1;
  const poolW = pX1 - pX0, poolD = pZ1 - pZ0;
  const apron = 1.7;
  const deckMat = G.pavers;
  const apronBox = (x0: number, x1: number, z0: number, z1: number) => {
    box(ctx.root, x1 - x0, P.deckY + 0.06, z1 - z0, deckMat, (x0 + x1) / 2, (P.deckY - 0.06) / 2, (z0 + z1) / 2, { cast: false });
    ctx.world.floor(x0, x1, z0, z1, P.deckY, "outer");
  };
  apronBox(pX0 - apron, pX1 + apron, pZ0 - apron, pZ0);
  apronBox(pX0 - apron, pX1 + apron, pZ1, pZ1 + apron);
  apronBox(pX0 - apron, pX0, pZ0, pZ1);
  apronBox(pX1, pX1 + apron, pZ0, pZ1);
  // Pale stone coping around the rim.
  const copingMat = M.stone;
  const copingH = 0.045;
  const coping = (x0: number, x1: number, z0: number, z1: number) => {
    box(ctx.root, x1 - x0, copingH, z1 - z0, copingMat, (x0 + x1) / 2, P.deckY + copingH / 2 - 0.012, (z0 + z1) / 2, { cast: false });
  };
  coping(pX0 - 0.34, pX1 + 0.34, pZ0 - 0.34, pZ0 + 0.02);
  coping(pX0 - 0.34, pX1 + 0.34, pZ1 - 0.02, pZ1 + 0.34);
  coping(pX0 - 0.34, pX0 + 0.02, pZ0, pZ1);
  coping(pX1 - 0.02, pX1 + 0.34, pZ0, pZ1);
  // Basin walls + floor.
  const wallMat = new THREE.MeshStandardMaterial({
    map: poolMosaicTexture(), roughness: 0.32, envMapIntensity: 0.5,
  });
  const wallH = P.deckY - P.floorY + 0.08;
  const wallY = (P.deckY + P.floorY) / 2;
  const wallBox = (w: number, d: number, x: number, z: number) => {
    const m = box(ctx.root, w, wallH, d, wallMat, x, wallY, z, { cast: false });
    m.receiveShadow = true;
  };
  wallBox(poolW + 0.12, 0.08, (pX0 + pX1) / 2, pZ0 + 0.02);
  wallBox(poolW + 0.12, 0.08, (pX0 + pX1) / 2, pZ1 - 0.02);
  wallBox(0.08, poolD, pX0 + 0.02, (pZ0 + pZ1) / 2);
  wallBox(0.08, poolD, pX1 - 0.02, (pZ0 + pZ1) / 2);
  const poolTimeU = { value: 0 };
  const poolFloorMat = new THREE.MeshStandardMaterial({ map: poolFloorTexture(), roughness: 0.38, envMapIntensity: 0.45 });
  // Animated caustic shimmer dancing on the tiled floor, like sunlight
  // refracted through real pool water.
  poolFloorMat.onBeforeCompile = (sh) => {
    sh.uniforms.uPoolTime = poolTimeU;
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vPoolW;")
      .replace("#include <worldpos_vertex>", "#include <worldpos_vertex>\nvPoolW = (modelMatrix * vec4(transformed, 1.0)).xyz;");
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform float uPoolTime; varying vec3 vPoolW;")
      .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>
        {
          float ca = pow(abs(sin(vPoolW.x * 2.6 + uPoolTime * 0.9 + sin(vPoolW.z * 2.2 - uPoolTime * 0.7) * 1.3) * sin(vPoolW.z * 3.1 - uPoolTime * 0.8 + sin(vPoolW.x * 1.9 + uPoolTime * 0.5) * 1.1)), 3.0);
          totalEmissiveRadiance += vec3(0.3, 0.5, 0.55) * ca * 0.32;
        }`);
  };
  poolFloorMat.customProgramCacheKey = () => "club-pool-floor-caustics";
  const poolFloor = new THREE.Mesh(
    new THREE.PlaneGeometry(poolW + 0.16, poolD + 0.16),
    poolFloorMat,
  );
  poolFloor.rotation.x = -Math.PI / 2;
  poolFloor.position.set((pX0 + pX1) / 2, P.floorY, (pZ0 + pZ1) / 2);
  poolFloor.receiveShadow = true;
  poolFloor.name = "clubhouse-pool-floor";
  ctx.root.add(poolFloor);
  ctx.world.floor(pX0, pX1, pZ0, pZ1, P.floorY, "outer");
  // Entry steps at the west end: six treads, each rising ~0.29 m (under
  // the walker's step-up limit) so they are walkable in and back out.
  const stepCount = 6;
  const treadW = (P.stepsX - pX0) / stepCount;
  for (let i = 1; i < stepCount; i++) {
    const top = P.deckY - (P.deckY - P.floorY) * (i / stepCount);
    const sx0 = pX0 + (i - 1) * treadW, sx1 = sx0 + treadW;
    const h = top - P.floorY;
    box(ctx.root, sx1 - sx0 + 0.04, h, poolD - 0.04, wallMat, (sx0 + sx1) / 2, P.floorY + h / 2, (pZ0 + pZ1) / 2, { cast: false });
    ctx.world.floor(sx0, sx1, pZ0, pZ1, top, "outer");
  }
  // Submerged bench along the north wall.
  {
    const bx0 = P.stepsX, bx1 = pX1 - 0.3;
    const h = P.benchY - P.floorY;
    box(ctx.root, bx1 - bx0, h, 0.56, wallMat, (bx0 + bx1) / 2, P.floorY + h / 2, pZ0 + 0.34, { cast: false });
    ctx.world.floor(bx0, bx1, pZ0 + 0.06, pZ0 + 0.62, P.benchY, "outer");
  }
  // Chrome ladder at the east end.
  {
    const ladderZs = [pZ1 - 0.95, pZ1 - 0.5];
    for (const lz of ladderZs) {
      cyl(ctx.root, 0.026, 0.026, P.deckY - P.floorY + 0.55, M.steel, pX1 - 0.2, (P.deckY + P.floorY) / 2 + 0.18, lz, { seg: 10, cast: false });
    }
    for (let i = 0; i < 5; i++) {
      const rung = cyl(ctx.root, 0.02, 0.02, Math.abs(ladderZs[1] - ladderZs[0]), M.steel, pX1 - 0.2, P.floorY + 0.35 + i * 0.34, (ladderZs[0] + ladderZs[1]) / 2, { seg: 8, cast: false });
      rung.rotation.x = Math.PI / 2;
    }
  }
  const poolWater = createCleanWaterMaterial({ deep: 0x0a6d8a, shallow: 0x86dcea, speed: 0.7, scale: 1.6, opacity: 0.55 });
  const water = plane(ctx, poolWater, pX0, pX1, pZ0, pZ1, P.waterY);
  water.name = "clubhouse-pool-flow-water";
  water.receiveShadow = true;
  // Rim colliders keep walkers out of the basin except over the west steps.
  ctx.world.box(pX0 - 0.12, pX1 + 0.12, pZ0 - 0.14, pZ0 + 0.04, P.floorY, P.deckY + 0.05, "pool rim");
  ctx.world.box(pX0 - 0.12, pX1 + 0.12, pZ1 - 0.04, pZ1 + 0.14, P.floorY, P.deckY + 0.05, "pool rim");
  ctx.world.box(pX1 - 0.04, pX1 + 0.14, pZ0 - 0.12, pZ1 + 0.12, P.floorY, P.deckY + 0.05, "pool rim");
  // Expanding splash rings for strokes (driven by the engine through the
  // PoolController returned from buildSite).
  const ringPool: { mesh: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>; born: number; strength: number }[] = [];
  for (let i = 0; i < 10; i++) {
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.82, 1, 40),
      new THREE.MeshBasicMaterial({ color: 0xe2f7ff, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = P.waterY + 0.015;
    ring.visible = false;
    ring.renderOrder = 5;
    ring.name = "clubhouse-pool-splash-ring";
    ctx.root.add(ring);
    ringPool.push({ mesh: ring, born: -10, strength: 1 });
  }
  let ringCursor = 0;
  let poolClock = 0;
  ctx.anim.push({
    update(t) {
      poolClock = t;
      poolTimeU.value = t;
      for (const r of ringPool) {
        const age = t - r.born;
        if (age < 0 || age > 1.3) { r.mesh.visible = false; continue; }
        const k = age / 1.3;
        const s = (0.25 + k * 2.1) * r.strength;
        r.mesh.scale.set(s, s, s);
        r.mesh.material.opacity = 0.55 * (1 - k) * (1 - k);
        r.mesh.visible = true;
      }
    },
  });
  const poolController: PoolController = {
    info: P,
    splash(x, z, strength = 1) {
      const r = ringPool[ringCursor++ % ringPool.length];
      r.mesh.position.x = x;
      r.mesh.position.z = z;
      r.born = poolClock;
      r.strength = THREE.MathUtils.clamp(strength, 0.5, 1.8);
      ctx.sfx?.waterSplash?.(strength, 0);
    },
  };
  // loungers / umbrellas
  for (let i = 0; i < 4; i++) {
    const lx = pX0 + 1.4 + i * 4.0;
    const g = group(ctx.root, lx, P.deckY, pZ1 + 1.1, 0.0);
    rbox(g, 0.7, 0.08, 1.7, M.linenWhite, 0, 0.36, 0, 0.03);
    box(g, 0.7, 0.35, 0.08, M.brassDark, 0, 0.52, 0.82, { rx: 0.6, cast: false });
    box(g, 0.04, 0.4, 0.04, M.brassDark, 0, 0.2, 0, {});
    // umbrella
    cyl(g, 0.025, 0.03, 2.2, M.brassDark, 0.75, 1.1, -0.25, { seg: 10, cast: false });
    const canopy = mesh(g, new THREE.ConeGeometry(1.15, 0.38, 24, 1, true), i % 2 ? M.linen : M.stone, 0.75, 2.35, -0.25, { cast: false });
    canopy.receiveShadow = false;
  }
  // clubhouse trees
  tree(ctx, 31.0, 24.2, 1.2, "mango", false);
  tree(ctx, 33.4, 41.0, 1.35, "neem", false);
  tree(ctx, 6.0, 42.5, 1.2, "plain", false);
  tree(ctx, 30.5, 32.0, 1.05, "frangipani", false);
  void G;
  return poolController;
}

function canvasText(text: string) {
  const c = document.createElement("canvas");
  c.width = 1024;
  c.height = 160;
  const x = c.getContext("2d")!;
  x.clearRect(0, 0, c.width, c.height);
  x.fillStyle = "#f1dcb8";
  x.font = "500 104px Georgia, 'Times New Roman', serif";
  x.textAlign = "center";
  x.textBaseline = "middle";
  x.fillText(text.split("").join("\u2009"), 512, 84);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/* ------------------------------------------------------------------ */
/*  Public entry point                                                 */
/* ------------------------------------------------------------------ */

export function buildSite(ctx: Ctx) {
  const G = groundMats();
  const M = ctx.mats;
  // lawn inside the whole plot, then hardscape on top
  plane(ctx, G.lawnDark, PX0, PX1, PZ0, PZ1, 0.005);
  buildGarden(ctx);
  buildEnclosure(ctx);
  buildDriveway(ctx);
  buildCarport(ctx);
  buildTerrace(ctx);
  buildAvenue(ctx);

  // Ground base under the whole district so the horizon never shows a seam.
  // Leave the coastal basin open: a flat earth plane here would hide the
  // shallow seabed and make the clear water look opaque. The club pool
  // basin is likewise cut out so its sunken floor stays open to swimmers.
  {
    const hx0 = CLUB_POOL.x0 - 0.4, hx1 = CLUB_POOL.x1 + 0.4;
    const hz0 = CLUB_POOL.z0 - 0.4, hz1 = CLUB_POOL.z1 + 0.4;
    plane(ctx, G.earth, -128, 92, -62, hz0, -0.06);
    plane(ctx, G.earth, -128, 92, hz1, 47, -0.06);
    plane(ctx, G.earth, -128, hx0, hz0, hz1, -0.06);
    plane(ctx, G.earth, hx1, 92, hz0, hz1, -0.06);
  }
  plane(ctx, G.earth, -190, -49, 47, 125, -0.06);
  plane(ctx, G.earth, 29, 130, 47, 60, -0.06);
  // Avenue trees sit on the park verge and beside the neighbouring frontages — never on a footpath.
  for (const [tx0, tz0, kind, sc] of [
    [-29, WALK_S1 + 1.25, "neem", 1.05],
    [-16, WALK_S1 + 1.2, "ashoka", 0.98],
    [31, WALK_S1 + 1.15, "frangipani", 0.96],
    [36.5, WALK_S1 + 1.05, "neem", 1.08],
    [-30, PZ1 - 1.1, "mango", 0.98],
    [30, PZ1 - 1.1, "neem", 1.02],
  ] as [number, number, string, number][]) {
    tree(ctx, tx0, tz0, sc, kind as "neem" | "ashoka" | "mango" | "frangipani", false);
  }
  // Low hedge and society wall closing the park horizon, anchoring into the mountain's SE granite flank
  // with a stone culvert opening at x = -31.8..-26.6 so the waterfall stream flows cleanly out of town.
  for (let i = 0; i < 42; i++) {
    const hxp = -54 + i * 2.65;
    if (hxp < -32.2 || (hxp > -4.5 && hxp < 1) || (hxp > -32.8 && hxp < -26.0)) continue;
    addRealisticBush(ctx, hxp, 0.52, 45.8, 0.62, 0.78, 1200 + i, "dark", 18);
  }
  // The huge natural massif closes the west horizon; only the culvert and east wall remain built.
  // Stone culvert arch (-31.8 .. -26.6) + East wall (-26.6 .. 55)
  // A coastal opening at x = 47.5..53.5 leads to the boardwalk and beach.
  box(ctx.root, 22.1, 1.25, 0.28, M.exterior, -15.55, 0.62, 46.2, { cast: false });
  box(ctx.root, 54.0, 1.25, 0.28, M.exterior, 28, 0.62, 46.2, { cast: false });
  for (const px of [-4.5, 1]) box(ctx.root, 0.42, 1.55, 0.48, M.stoneDark, px, 0.77, 46.2, { cast: false });
  for (const cx0 of [-31.8, -26.6]) box(ctx.root, 0.65, 1.45, 0.55, M.stoneDark, cx0, 0.72, 46.2, { cast: false });
  box(ctx.root, 5.8, 0.36, 0.48, M.stone, -29.2, 1.28, 46.2, { cast: false });
  ctx.world.box(-26.9, -4.5, 46.0, 46.4, 0, 1.3, "society wall");
  ctx.world.box(1, 55, 46.0, 46.4, 0, 1.3, "society wall");
  // Cheap far-distance massing behind the neighbouring plots.
  for (let i = 0; i < 12; i++) {
    const bx = -52 + i * 9.6;
    const bh = 5.5 + ((i * 7) % 5) * 1.5;
    const bz = -26 - (i % 3) * 3;
    if (Math.abs(bx) < 10) continue;
    box(ctx.root, 7.4, bh, 9, i % 3 === 0 ? M.exteriorAccent : M.exterior, bx, bh / 2, bz, { cast: false });
    box(ctx.root, 7.8, 0.2, 9.4, M.stone, bx, bh + 0.1, bz, { cast: false });
    for (let w = 0; w < 2; w++) {
      box(ctx.root, 1.6, 1.2, 0.06, (i + w) % 3 === 0 ? materialCache.bulb : M.glassDark, bx - 1.7 + w * 3.4, bh - 1.5, bz + 4.53, { cast: false, receive: false });
    }
  }

  // the society around us
  neighbourVilla(ctx, -22, 9.5, PZ1, M.exterior, M.exteriorAccent, 2, 201);
  neighbourVilla(ctx, 22, 9.5, PZ1, M.exteriorAccent, M.exterior, 3, 202);
  neighbourVilla(ctx, -42, 9.0, PZ1, M.exterior, M.plaster, 2, 203);
  neighbourVilla(ctx, 42, 9.0, PZ1, M.plaster, M.exteriorAccent, 2, 204);
  const pool = parkAndClub(ctx);

  // The loose stone block that used to sit in the gateway is gone; the address
  // now lives on the pier itself, where nothing can walk into it.
  const plaqueX = (sx(26) + sx(28)) / 2;
  // Everything is fixed to the pier face (z = PZ1), stacked with clear gaps:
  // name plate 0.97–1.71 m · picture light 1.86–1.92 m · gate label 2.09–2.23 m.
  box(ctx.root, 0.56, 0.74, 0.05, M.stoneDark, plaqueX, 1.34, PZ1 + 0.026, { cast: false });
  box(ctx.root, 0.5, 0.68, 0.02, M.brassDark, plaqueX, 1.34, PZ1 + 0.06, { cast: false });
  planeMesh(ctx.root, 0.44, 0.6, gatePlaqueMaterial(), plaqueX, 1.34, PZ1 + 0.072);
  // brass picture light: wall rose, arm and a slim shade washing down over the plate
  cyl(ctx.root, 0.034, 0.034, 0.016, M.brassDark, plaqueX, 1.9, PZ1 + 0.008, { rx: Math.PI / 2, seg: 14, cast: false });
  cyl(ctx.root, 0.011, 0.011, 0.16, M.brassDark, plaqueX, 1.9, PZ1 + 0.08, { rx: Math.PI / 2, seg: 10, cast: false });
  box(ctx.root, 0.34, 0.036, 0.085, M.brassDark, plaqueX, 1.888, PZ1 + 0.175, { cast: false });
  box(ctx.root, 0.3, 0.01, 0.055, materialCache.ledWarm, plaqueX, 1.866, PZ1 + 0.175, { cast: false, receive: false });
  // a pair of clipped pots flanking the gateway, clear of the opening
  for (const px of [sx(25.1), sx(36.9)]) {
    cyl(ctx.root, 0.24, 0.19, 0.44, M.stoneDark, px, 0.22, PZ1 - 0.5, { seg: 20 });
    addRealisticBush(ctx, px, 0.68, PZ1 - 0.5, 0.32, 0.58, 1300 + Math.round(px), "green", 18);
    ctx.world.box(px - 0.26, px + 0.26, PZ1 - 0.76, PZ1 - 0.24, 0, 0.9, "gate pot");
  }
  // site-level subtle cool fill from the sky reflected in the paving (no shadows, cheap)
  // warm evening glow over the lawn and jhula
  pointLight(ctx.root, 0xffd9a8, 7.5, 11, -4.2, 2.8, 8.6, 2);
  pointLight(ctx.root, 0xffd2a0, 6.0, 8.0, -5.1, 2.6, 8.1, 2);
  pointLight(ctx.root, 0xffd2a0, 6.0, 7.5, -5.15, 2.5, 7.7, 2);
  void PZ0;
  void GX;
  void GY;
  void S;
  return pool;
}

