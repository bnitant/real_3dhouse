import * as THREE from "three";
import { proceduralHeight } from "./proceduralTextures";
import { applyTextureSplatting } from "./realism";
import { realTex } from "./realtex";

const wallMats = new Map<string, THREE.MeshStandardMaterial>();

/** Displaced stucco/plaster material with architectural patina splatting and baked edge AO. */
export function wallReliefMaterial(base: THREE.Material, exterior: boolean): THREE.MeshStandardMaterial {
  const key = `${base.uuid}|${exterior ? "ext" : "int"}`;
  const hit = wallMats.get(key);
  if (hit) return hit;
  const mat = (base as THREE.MeshStandardMaterial).clone();
  mat.displacementMap = proceduralHeight("plaster", [1, 1]);
  mat.displacementScale = exterior ? 0.016 : 0.008;
  // Carve subtle stucco relief into the wall face so doors and artwork never clip.
  mat.displacementBias = -mat.displacementScale;
  // No aoMap: wall UVs are metre-scaled (1 unit = 2.4 m), so the old edge-AO
  // map repeated every tile and drew a dark grid of lines over every wall.
  applyTextureSplatting(mat, realTex.concreteFloor([2, 2]), {
    tintB: exterior ? 0xefe6d6 : 0xf4eee4,
    scaleB: [0.55, 0.55],
    maskScale: 0.42,
    strength: exterior ? 0.17 : 0.15,
    tag: exterior ? "wall-ext" : "wall-int",
  });
  mat.needsUpdate = true;
  wallMats.set(key, mat);
  return mat;
}

/**
 * Lean subdivided wall geometry for displacement relief (~18× fewer vertices
 * than hyper-dense grids so viewing the house from outside runs smoothly)
 * with metre-scaled UVs (~2.4 m per tile).
 */
export function subdividedWallGeometry(w: number, h: number, d: number) {
  const sx = Math.max(1, Math.min(10, Math.round(w / 0.85)));
  const sy = Math.max(1, Math.min(6, Math.round(h / 0.65)));
  const sz = Math.max(1, Math.min(10, Math.round(d / 0.85)));
  const geo = new THREE.BoxGeometry(w, h, d, sx, sy, sz);
  const pos = geo.getAttribute("position") as THREE.BufferAttribute;
  const nor = geo.getAttribute("normal") as THREE.BufferAttribute;
  const uv = geo.getAttribute("uv") as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) {
    const nx = Math.abs(nor.getX(i)), ny = Math.abs(nor.getY(i));
    let u: number, v: number;
    if (ny > 0.5) {
      u = pos.getX(i) / 2.4;
      v = pos.getZ(i) / 2.4;
    } else if (nx > 0.5) {
      u = pos.getZ(i) / 2.4;
      v = pos.getY(i) / 2.4;
    } else {
      u = pos.getX(i) / 2.4;
      v = pos.getY(i) / 2.4;
    }
    uv.setXY(i, u, v);
  }
  uv.needsUpdate = true;
  return geo;
}
