import * as THREE from "three";
import type { Ctx } from "./context";
import { crossCardGeometry } from "./botany";
import { foliageMaps } from "./proceduralTextures";

type BushVariant = "green" | "dark" | "blossom";

interface BushInstance {
  matrix: THREE.Matrix4;
  color: THREE.Color;
  variant: BushVariant;
}

const queues: Record<BushVariant, BushInstance[]> = {
  green: [],
  dark: [],
  blossom: [],
};

let sharedMaterial: THREE.MeshStandardMaterial | null = null;

function bushMaterial(variant: BushVariant) {
  if (sharedMaterial && variant !== "blossom") return sharedMaterial;
  const maps = foliageMaps(variant === "blossom" ? "blossom" : "broad");
  const mat = new THREE.MeshStandardMaterial({
    map: maps.map,
    alphaMap: maps.alphaMap,
    alphaTest: 0.42,
    side: THREE.DoubleSide,
    roughness: 0.92,
    metalness: 0,
    envMapIntensity: 0.32,
  });
  if (variant !== "blossom") sharedMaterial = mat;
  return mat;
}

/** Reset queued bushes when the world is rebuilt (React StrictMode / HMR). */
export function resetBushSystem() {
  queues.green.length = 0;
  queues.dark.length = 0;
  queues.blossom.length = 0;
}

/**
 * Adds one realistic leafy bush/clipped hedge clump. Every clump is several
 * alpha-cut leaf sprays distributed through an irregular ellipsoid; all sprays
 * are later batched into one InstancedMesh per palette for very low draw cost.
 * `x/y/z` is the ellipsoid centre.
 */
export function addRealisticBush(
  ctx: Ctx,
  x: number,
  y: number,
  z: number,
  radius = 0.32,
  height = radius * 1.35,
  seed = 1,
  variant: BushVariant = "green",
  sprays = 15,
) {
  const rand = mulberry32(seed >>> 0);
  const dummy = new THREE.Object3D();
  const baseColor = new THREE.Color(variant === "dark" ? 0x78935f : variant === "blossom" ? 0x9bb77a : 0x86a965);

  for (let i = 0; i < sprays; i++) {
    // Volume distribution keeps the centre full but breaks the smooth sphere silhouette.
    const a = rand() * Math.PI * 2;
    const radial = Math.sqrt(rand()) * radius * (0.18 + rand() * 0.82);
    const px = x + Math.cos(a) * radial;
    const pz = z + Math.sin(a) * radial;
    const py = y + (rand() - 0.42) * height * 0.72;
    const s = radius * (0.72 + rand() * 0.72);
    dummy.position.set(px, py, pz);
    dummy.rotation.set((rand() - 0.5) * 0.55, rand() * Math.PI * 2, (rand() - 0.5) * 0.45);
    dummy.scale.set(s * (0.9 + rand() * 0.35), s * (0.82 + rand() * 0.42), s);
    dummy.updateMatrix();
    const color = baseColor.clone();
    color.offsetHSL((rand() - 0.5) * 0.035, (rand() - 0.5) * 0.12, (rand() - 0.5) * 0.13);
    queues[variant].push({ matrix: dummy.matrix.clone(), color, variant });
  }
  // ctx is accepted for call-site symmetry and future LOD registration.
  void ctx;
}

/** Builds the three global bush InstancedMeshes after all builders have queued clumps. */
export function flushBushSystem(ctx: Ctx) {
  const geo = crossCardGeometry(false);
  (Object.keys(queues) as BushVariant[]).forEach((variant) => {
    const items = queues[variant];
    if (!items.length) return;
    const mesh = new THREE.InstancedMesh(geo, bushMaterial(variant), items.length);
    mesh.name = `realistic-${variant}-bushes`;
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    mesh.frustumCulled = true;
    items.forEach((item, i) => {
      mesh.setMatrixAt(i, item.matrix);
      mesh.setColorAt(i, item.color);
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    ctx.root.add(mesh);
    items.length = 0;
  });
}

function mulberry32(seed: number) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
