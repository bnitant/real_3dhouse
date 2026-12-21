import * as THREE from "three";
import { proceduralHeight, type SurfaceKind } from "./proceduralTextures";
import type { Ctx } from "./context";
import { box, cyl, group, materialCache, mesh, planeMesh, textures } from "./lib";
import { realTex } from "./realtex";

let cache: Map<string, THREE.MeshStandardMaterial> | null = null;

export function floorMat(key: string): THREE.MeshStandardMaterial {
  if (!cache) cache = new Map();
  const hit = cache.get(key);
  if (hit) return hit;
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.8, envMapIntensity: 0.35 });
  switch (key) {
    case "oakWarm": // real herringbone parquet in the principal rooms
      mat.map = realTex.parquet([2.8, 2.8]);
      mat.normalMap = realTex.parquetNormal([2.8, 2.8]);
      mat.normalScale.set(0.5, 0.5);
      mat.roughnessMap = realTex.parquetRoughness([2.8, 2.8]);
      mat.roughness = 0.55;
      mat.envMapIntensity = 0.5;
      break;
    case "oakPale":
      mat.map = realTex.floorPale();
      mat.roughness = 0.52;
      break;
    case "oakDark":
      mat.map = realTex.floorDark();
      mat.roughness = 0.5;
      break;
    case "marbleCream":
    case "marbleGrey":
      mat.map = realTex.marble([3, 3]);
      mat.color.set(key === "marbleCream" ? 0xf2eadc : 0xb9bcba);
      mat.normalMap = realTex.marbleNormal([3, 3]);
      mat.normalScale.set(0.32, 0.32);
      mat.roughnessMap = realTex.marbleRoughness([3, 3]);
      mat.roughness = key === "marbleCream" ? 0.24 : 0.28;
      break;
    case "bathTile": // real small-format stone mosaic tiles
      mat.map = realTex.marbleTiles([1.7, 1.7]);
      mat.color.set(0xf6f3ec);
      mat.normalMap = realTex.marbleTilesNormal([1.7, 1.7]);
      mat.normalScale.set(0.42, 0.42);
      mat.roughnessMap = realTex.marbleTilesRoughness([1.7, 1.7]);
      mat.roughness = 0.42;
      break;
    case "stoneKota":
    case "terraceTile": { // real granite-look stone tiles
      const rep: [number, number] = key === "stoneKota" ? [4.2, 4.2] : [3.4, 3.4];
      mat.map = realTex.stoneTiles(rep);
      mat.color.set(key === "stoneKota" ? 0xd9d2bf : 0xdfd8c8);
      mat.normalMap = realTex.stoneTilesNormal(rep);
      mat.normalScale.set(0.6, 0.6);
      mat.roughnessMap = realTex.stoneTilesRoughness(rep);
      mat.roughness = key === "stoneKota" ? 0.78 : 0.84;
      break;
    }
    case "carpetCharcoal":
      mat.map = textures.rug("#242220", "#302e2b", "#181716", 2);
      mat.roughness = 0.95;
      break;
    default:
      mat.map = textures.stoneFloor();
      mat.color.set(0x8a8a8a);
  }
  const dKind: SurfaceKind = key.startsWith("oak") ? "wood" : key === "carpetCharcoal" ? "weave" : "plaster";
  const dRep: [number, number] = key === "carpetCharcoal" ? [10, 10] : mat.map ? [mat.map.repeat.x, mat.map.repeat.y] : [2, 2];
  mat.displacementMap = proceduralHeight(dKind, dRep);
  mat.displacementScale = key.startsWith("oak") ? 0.008 : key === "carpetCharcoal" ? 0.009 : 0.006;
  mat.displacementBias = -mat.displacementScale;
  cache.set(key, mat);
  return mat;
}

/** Horizontal plane at yTop + a hair, so it never z-fights with the slab beneath. */
export function finishFloor(
  ctx: Ctx,
  xMin: number,
  xMax: number,
  zMin: number,
  zMax: number,
  yTop: number,
  key: string,
  emissiveGlow = false,
) {
  const m = mesh(
    ctx.root,
    new THREE.PlaneGeometry(xMax - xMin, zMax - zMin, Math.max(1, Math.min(10, Math.ceil((xMax - xMin) / 0.65))), Math.max(1, Math.min(10, Math.ceil((zMax - zMin) / 0.65)))),
    floorMat(key),
    (xMin + xMax) / 2,
    yTop + 0.013,
    (zMin + zMax) / 2,
    { rx: -Math.PI / 2, cast: false, receive: !emissiveGlow },
  );
  m.name = "floor finish";
  return m;
}

/** Small recessed downlight: dark trim ring with a warm emissive core. */
export function downlight(_ctx: Ctx, parent: THREE.Object3D, x: number, ceilY: number, z: number, r = 0.07) {
  const g = group(parent, x, ceilY, z);
  cyl(g, r * 1.35, r * 1.35, 0.012, materialCache.trim, 0, -0.006, 0, { seg: 20, cast: false });
  const d = cyl(g, r, r, 0.014, materialCache.bulb, 0, -0.013, 0, { seg: 20, cast: false });
  d.receiveShadow = false;
  return g;
}

/** Slim cove strip with a warm LED face, sitting just under the ceiling. */
export function coveRing(
  _ctx: Ctx,
  parent: THREE.Object3D,
  xMin: number,
  xMax: number,
  zMin: number,
  zMax: number,
  ceilY: number,
  mat: THREE.Material = materialCache.ledWarm,
) {
  const t = 0.045;
  const y = ceilY - 0.055;
  box(parent, xMax - xMin, 0.02, t, mat, (xMin + xMax) / 2, y, zMin + t / 2, { cast: false, receive: false });
  box(parent, xMax - xMin, 0.02, t, mat, (xMin + xMax) / 2, y, zMax - t / 2, { cast: false, receive: false });
  box(parent, t, 0.02, zMax - zMin, mat, xMin + t / 2, y, (zMin + zMax) / 2, { cast: false, receive: false });
  box(parent, t, 0.02, zMax - zMin, mat, xMax - t / 2, y, (zMin + zMax) / 2, { cast: false, receive: false });
}

/** Framed art on a wall. `facing` is the direction the art faces. */
export function framedArt(
  _ctx: Ctx,
  parent: THREE.Object3D,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  kind: number,
  facing: "north" | "south" | "east" | "west" = "south",
) {
  const g = group(parent, x, y, z);
  const ry = facing === "south" ? 0 : facing === "north" ? Math.PI : facing === "east" ? Math.PI / 2 : -Math.PI / 2;
  g.rotation.y = ry;
  box(g, w + 0.09, h + 0.09, 0.045, materialCache.brassDark, 0, 0, -0.02, { cast: false });
  box(g, w, h, 0.02, materialCache.linenWhite, 0, 0, 0.006, { cast: false });
  const art = new THREE.MeshStandardMaterial({ map: textures.painting(kind), roughness: 0.85 });
  planeMesh(g, w - 0.05, h - 0.05, art, 0, 0, 0.02);
  return g;
}

/** Add a white ceiling rosette + hanging pendant made from thin brass rings. */
export function ringPendant(ctx: Ctx, parent: THREE.Object3D, x: number, ceilY: number, z: number, dropTo: number, radius = 0.32, mat: THREE.Material = materialCache.brass) {
  const g = group(parent, x, ceilY, z);
  cyl(g, 0.055, 0.055, 0.02, mat, 0, -0.01, 0, { seg: 16, cast: false });
  cyl(g, 0.008, 0.008, ceilY - dropTo, mat, 0, -(ceilY - dropTo) / 2, 0, { seg: 8, cast: false });
  const ring = mesh(g, new THREE.TorusGeometry(radius, 0.014, 10, 40), mat, 0, -(ceilY - dropTo), 0, { rx: Math.PI / 2, cast: false });
  ring.receiveShadow = false;
  const ring2 = mesh(g, new THREE.TorusGeometry(radius * 0.62, 0.011, 10, 36), mat, 0, -(ceilY - dropTo) - 0.12, 0, { rx: Math.PI / 2, cast: false });
  ring2.receiveShadow = false;
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.045, 12, 10), materialCache.bulb);
    bulb.position.set(Math.cos(a) * radius * 0.62, -(ceilY - dropTo) - 0.07, Math.sin(a) * radius * 0.62);
    g.add(bulb);
  }
  void ctx;
  return g;
}
