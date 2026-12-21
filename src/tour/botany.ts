import * as THREE from "three";
import type { Ctx } from "./context";
import { group, makeRng } from "./lib";
import { foliageMaps, latticeMask, proceduralHeight } from "./proceduralTextures";
import { applyEdgeWear, applySubsurface } from "./realism";
import { generateSkeleton, type Skeleton } from "./treeSkeleton";

let barkMat: THREE.MeshStandardMaterial | null = null;
let sharedBranchGeo: THREE.CylinderGeometry | null = null;
let cardGeoBase: THREE.BufferGeometry | null = null;
let cardGeoCentered: THREE.BufferGeometry | null = null;
const leafMats = new Map<string, THREE.MeshStandardMaterial>();

function getBarkMat() {
  if (!barkMat) {
    const height = proceduralHeight("wood", [2, 4]);
    barkMat = new THREE.MeshStandardMaterial({ color: 0x5c4938, roughness: 0.94, bumpMap: height, bumpScale: 0.025 });
    applyEdgeWear(barkMat, { wearColor: 0x87745d, strength: 0.3, aoIntensity: 0.25, tag: "bark" });
  }
  return barkMat;
}

function getBranchGeo() {
  if (!sharedBranchGeo) sharedBranchGeo = new THREE.CylinderGeometry(0.58, 1, 1, 7);
  return sharedBranchGeo;
}

function getLeafMat(kind: "broad" | "slender" | "blossom" | "fern") {
  const hit = leafMats.get(kind);
  if (hit) return hit;
  const maps = foliageMaps(kind);
  const mat = new THREE.MeshStandardMaterial({
    map: maps.map,
    alphaMap: maps.alphaMap,
    alphaTest: 0.46,
    transparent: false,
    side: THREE.DoubleSide,
    roughness: 0.86,
    metalness: 0,
    envMapIntensity: 0.38,
  });
  // Realistic translucent leaf glow when backlit by sun or lamps.
  applySubsurface(mat, kind === "blossom" ? 0xc8d97c : 0x8cb84e, 0.36, `leaf-${kind}`);
  leafMats.set(kind, mat);
  return mat;
}

/** Three vertical cards rotated 60° apart into one cached instanced geometry. */
export function crossCardGeometry(baseAtZero = false): THREE.BufferGeometry {
  if (baseAtZero && cardGeoBase) return cardGeoBase;
  if (!baseAtZero && cardGeoCentered) return cardGeoCentered;
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const blade = new THREE.PlaneGeometry(1, 1);
  if (baseAtZero) blade.translate(0, 0.5, 0);
  const angleStep = Math.PI / 3;
  for (let b = 0; b < 3; b++) {
    const r = blade.clone().rotateY(b * angleStep);
    const pos = r.getAttribute("position");
    const nor = r.getAttribute("normal");
    const uv = r.getAttribute("uv");
    const base = positions.length / 3;
    for (let i = 0; i < pos.count; i++) {
      positions.push(pos.getX(i), pos.getY(i), pos.getZ(i));
      normals.push(nor.getX(i), nor.getY(i), nor.getZ(i));
      uvs.push(uv.getX(i), uv.getY(i));
    }
    const idx = r.getIndex()!;
    for (let i = 0; i < idx.count; i++) indices.push(base + idx.getX(i));
    r.dispose();
  }
  blade.dispose();
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeBoundingSphere();
  if (baseAtZero) cardGeoBase = geo;
  else cardGeoCentered = geo;
  return geo;
}

export function buildTreeCanopy(
  groupTarget: THREE.Object3D,
  skeleton: Skeleton,
  leafKind: "broad" | "slender" | "blossom" | "fern",
  seed: number,
  density = 1,
  castBranchShadow = true,
) {
  const up = new THREE.Vector3(0, 1, 0);
  const wood = new THREE.InstancedMesh(getBranchGeo(), getBarkMat(), skeleton.twigs.length);
  const dummy = new THREE.Object3D();
  skeleton.twigs.forEach((tw, i) => {
    const delta = tw.end.clone().sub(tw.start);
    const len = delta.length();
    dummy.position.copy(tw.start).addScaledVector(delta, 0.5);
    dummy.quaternion.setFromUnitVectors(up, len > 0.0001 ? delta.normalize() : up);
    dummy.scale.set(tw.radius, len + tw.radius * 0.6, tw.radius);
    dummy.updateMatrix();
    wood.setMatrixAt(i, dummy.matrix);
  });
  wood.instanceMatrix.needsUpdate = true;
  wood.castShadow = castBranchShadow;
  wood.receiveShadow = true;
  wood.name = "procedural tree branches";
  const close = new THREE.Group();
  close.add(wood);

  // One fuller multi-plane spray per tip keeps canopies lush while cutting alpha overdraw by ~3×.
  // Alpha-tested leaf cards skip shadow-map passes (trunks + contact AO cast soft ground shadows fast).
  const perAnchor = Math.max(1, density);
  const leaves = new THREE.InstancedMesh(crossCardGeometry(false), getLeafMat(leafKind), skeleton.anchors.length * perAnchor);
  const rnd = makeRng(seed + 99);
  const tint = new THREE.Color();
  let index = 0;
  let minY = Infinity, maxY = -Infinity;
  for (const a of skeleton.anchors) {
    if (a.pos.y < minY) minY = a.pos.y;
    if (a.pos.y > maxY) maxY = a.pos.y;
  }
  const spanY = Math.max(0.25, maxY - minY);
  const boost = perAnchor === 1 ? 1.34 : perAnchor === 2 ? 1.12 : 1.04;
  skeleton.anchors.forEach((a) => {
    const crownT = (a.pos.y - minY) / spanY;
    const radialDist = Math.hypot(a.pos.x, a.pos.z);
    for (let k = 0; k < perAnchor; k++) {
      dummy.position.copy(a.pos).add(new THREE.Vector3((rnd() - 0.5) * a.scale * 0.36, (rnd() - 0.35) * a.scale * 0.28, (rnd() - 0.5) * a.scale * 0.36));
      dummy.rotation.set((rnd() - 0.5) * 0.62, (k / perAnchor) * Math.PI + rnd() * 1.3, (rnd() - 0.5) * 0.48);
      const s = a.scale * boost * (0.86 + rnd() * 0.28);
      dummy.scale.set(s, s * (leafKind === "fern" ? 1.05 : 0.94), s);
      dummy.updateMatrix();
      leaves.setMatrixAt(index, dummy.matrix);
      // Darker shaded interior foliage, sunlit warm green outer & upper crown.
      const sunLift = 0.72 + crownT * 0.24 + Math.min(0.14, radialDist * 0.05) + rnd() * 0.14;
      tint.setRGB(sunLift * 0.94, sunLift * 1.02, sunLift * 0.88);
      leaves.setColorAt(index, tint);
      index++;
    }
  });
  leaves.instanceMatrix.needsUpdate = true;
  if (leaves.instanceColor) leaves.instanceColor.needsUpdate = true;
  leaves.castShadow = false;
  leaves.receiveShadow = true;
  leaves.name = "alpha-masked foliage";
  close.add(leaves);
  // Keep the complete trunk and canopy at every distance. Replacing these with
  // a crown-only billboard made trees visibly shrink as soon as the LOD switched.
  // Frustum culling still skips trees outside the view without changing their size.
  groupTarget.add(close);
}

/** Shared pot builder: tapered lathe-style pot with rim and real soil disc. */
function addPot(g: THREE.Group, rTop: number, rBottom: number, h: number, potMat: THREE.Material, soilMat: THREE.Material) {
  const pts = [
    new THREE.Vector2(0.001, 0.002),
    new THREE.Vector2(rBottom * 0.92, 0.002),
    new THREE.Vector2(rBottom, h * 0.12),
    new THREE.Vector2(rTop, h * 0.92),
    new THREE.Vector2(rTop * 1.08, h * 0.95),
    new THREE.Vector2(rTop * 1.08, h),
    new THREE.Vector2(rTop * 0.88, h),
  ];
  const pot = new THREE.Mesh(new THREE.LatheGeometry(pts, 18), potMat);
  pot.castShadow = false;
  pot.receiveShadow = true;
  pot.name = "procedural planter pot";
  g.add(pot);
  cylMesh(g, rTop * 0.87, 0.016, soilY(h), soilMat);
}

function soilY(h: number) {
  return h * 0.9;
}

function cylMesh(g: THREE.Group, r: number, h: number, y: number, mat: THREE.Material) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 14), mat);
  m.position.y = y;
  m.castShadow = false;
  m.receiveShadow = true;
  g.add(m);
}

export function buildPottedBotanical(
  ctx: Ctx,
  parent: THREE.Object3D,
  x: number,
  y: number,
  z: number,
  scale = 1,
  potMat?: THREE.Material,
  style = 0,
) {
  const soilMat = ctx.mats.soil;
  const mat = potMat ?? ctx.mats.stone;
  const g = group(parent, x, y, z);
  g.scale.setScalar(scale);
  const seed = 1103 + Math.abs(Math.round(x * 137 + y * 71 + z * 53));

  if (scale < 0.62) {
    const potH = 0.2, potR = 0.14;
    addPot(g, potR, potR * 0.74, potH, mat, soilMat);
    const skel = generateSkeleton({
      soilY: soilY(potH),
      trunkLength: 0.09,
      trunkRadius: 0.013,
      depth: 3,
      spread: style === 2 ? 0.85 : 0.56,
      upBias: style === 1 ? 0.3 : 0.12,
      seed,
      maxCanopyHeight: 0.17,
      maxSpread: 0.15,
      leafCardSize: 0.11,
    });
    buildTreeCanopy(g, skel, style === 2 ? "blossom" : "broad", seed, 1, false);
  } else {
    const isFlowering = style === 2;
    const isSlender = style === 1;
    const potH = isFlowering ? 0.25 : 0.29;
    const potR = isFlowering ? 0.18 : 0.165;
    addPot(g, potR, potR * 0.72, potH, mat, soilMat);
    const skel = generateSkeleton({
      soilY: soilY(potH),
      trunkLength: isFlowering ? 0.22 : isSlender ? 0.42 : 0.34,
      trunkRadius: 0.036,
      depth: 3,
      spread: isFlowering ? 0.92 : isSlender ? 0.36 : 0.58,
      upBias: isFlowering ? 0.12 : isSlender ? 0.42 : 0.24,
      seed,
      maxCanopyHeight: isFlowering ? 0.46 : isSlender ? 0.88 : 0.82,
      maxSpread: isFlowering ? 0.38 : isSlender ? 0.3 : 0.42,
      leafCardSize: isFlowering ? 0.26 : isSlender ? 0.24 : 0.27,
    });
    buildTreeCanopy(g, skel, isFlowering ? "blossom" : isSlender ? "slender" : "broad", seed, 2, false);
  }
  g.name = "potted fractal tree";
  return g;
}

export interface BonsaiOptions {
  potRadius?: number;
  potHeight?: number;
  canopyHeight?: number;
  maxSpread?: number;
  potMat?: THREE.Material;
  style?: 0 | 1 | 2;
  seed?: number;
  leafCardSize?: number;
  floorCollider?: boolean;
  parent?: THREE.Object3D;
}

export function buildStandaloneBonsai(ctx: Ctx, x: number, baseY: number, z: number, opts: BonsaiOptions = {}) {
  const potR = opts.potRadius ?? 0.14;
  const potH = opts.potHeight ?? 0.2;
  const canopyH = opts.canopyHeight ?? 0.6;
  const style = opts.style ?? 0;
  const g = group(opts.parent ?? ctx.root, x, baseY, z);
  const seed = opts.seed ?? Math.abs(Math.round(x * 173 + z * 291 + baseY * 51)) + 411;
  addPot(g, potR, potR * 0.74, potH, opts.potMat ?? ctx.mats.terracotta, ctx.mats.soil);
  const skel = generateSkeleton({
    soilY: soilY(potH),
    trunkLength: canopyH * 0.36,
    trunkRadius: potR * 0.2,
    depth: 3,
    spread: style === 1 ? 0.36 : style === 2 ? 0.88 : 0.62,
    upBias: style === 1 ? 0.4 : 0.16,
    seed,
    maxCanopyHeight: canopyH,
    maxSpread: opts.maxSpread ?? potR * 2.1,
    leafCardSize: opts.leafCardSize ?? Math.min(0.24, canopyH * 0.34),
  });
  buildTreeCanopy(g, skel, style === 2 ? "blossom" : style === 1 ? "slender" : "broad", seed, 2, false);
  g.name = "indoor bonsai tree";
  if (opts.floorCollider) {
    ctx.world.box(x - potR, x + potR, z - potR, z + potR, baseY, baseY + potH + 0.05, "bonsai pot");
  }
  return g;
}

/** Instanced alpha-cutout shrubs/flowers for hedges and flower troughs. */
export function addFoliageCloud(ctx: Ctx, x: number, y: number, z: number, sx: number, sy: number, sz: number, count: number, seed: number, kind: "broad" | "blossom" | "fern" = "broad") {
  const m = new THREE.InstancedMesh(crossCardGeometry(true), getLeafMat(kind), count);
  const rnd = makeRng(seed);
  const dummy = new THREE.Object3D();
  const col = new THREE.Color();
  for (let i = 0; i < count; i++) {
    const u = (i / Math.max(1, count - 1)) - 0.5;
    dummy.position.set(x + (sx > sz ? u * sx : (rnd() - 0.5) * sx), y, z + (sx <= sz ? u * sz : (rnd() - 0.5) * sz));
    const s = Math.min(sx, sy, Math.max(sz, sy)) * (0.55 + rnd() * 0.35);
    dummy.rotation.set(0, rnd() * Math.PI, 0);
    dummy.scale.set(Math.max(0.25, s), Math.max(0.22, sy * (0.8 + rnd() * 0.4)), Math.max(0.25, s));
    dummy.updateMatrix();
    m.setMatrixAt(i, dummy.matrix);
    col.setRGB(0.85 + rnd() * 0.15, 0.88 + rnd() * 0.12, 0.85 + rnd() * 0.15);
    m.setColorAt(i, col);
  }
  m.instanceMatrix.needsUpdate = true;
  if (m.instanceColor) m.instanceColor.needsUpdate = true;
  m.castShadow = false;
  m.receiveShadow = true;
  m.name = "alpha-masked shrub foliage";
  ctx.root.add(m);
  return m;
}

let latticeMat: THREE.MeshStandardMaterial | null = null;

/** Carved wooden jaali wall panel with real see-through alpha-masked cut-outs. */
export function addLatticePanel(ctx: Ctx, x: number, y: number, z: number, w: number, h: number, ry: number) {
  if (!latticeMat) {
    latticeMat = new THREE.MeshStandardMaterial({
      color: 0x5b3c26,
      roughness: 0.68,
      bumpMap: proceduralHeight("wood", [1, 1]),
      bumpScale: 0.008,
      alphaMap: latticeMask(),
      alphaTest: 0.5,
      side: THREE.DoubleSide,
    });
    applyEdgeWear(latticeMat, { wearColor: 0x99734d, strength: 0.4, tag: "lattice" });
  }
  const panel = group(ctx.root, x, y, z, ry);
  panel.name = "alpha-masked carved lattice";
  const geo = new THREE.PlaneGeometry(w, h);
  const uv = geo.getAttribute("uv") as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * (w / 0.45), uv.getY(i) * (h / 0.45));
  const m = new THREE.Mesh(geo, latticeMat);
  m.castShadow = false;
  m.receiveShadow = true;
  panel.add(m);
  const frameMat = ctx.mats.walnutDark;
  boxFrame(panel, w, h, frameMat);
  return panel;
}

function boxFrame(g: THREE.Group, w: number, h: number, mat: THREE.Material) {
  const t = 0.035, d = 0.035;
  const parts: [number, number, number, number][] = [
    [0, h / 2 + t / 2, w + t * 2, t],
    [0, -h / 2 - t / 2, w + t * 2, t],
    [-w / 2 - t / 2, 0, t, h],
    [w / 2 + t / 2, 0, t, h],
  ];
  for (const [px, py, bw, bh] of parts) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, d), mat);
    m.position.set(px, py, -0.012);
    m.castShadow = false;
    g.add(m);
  }
}
