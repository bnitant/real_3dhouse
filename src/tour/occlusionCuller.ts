import * as THREE from "three";
import { F1, F2, GY, hx, hz } from "./core";

export type CullZone =
  | "architecture"
  | "ground-north"
  | "ground-living"
  | "ground-kitchen"
  | "first-north"
  | "first-gaming"
  | "first-theatre"
  | "terrace-detail"
  | "far-exterior";

const NEVER_CULL_NAMES =
  /realism|poisson|contact-ambient|planar|flow-|particle|pebble|weather|rain|snow|cloud|mist|rainbow|night-sky|star|moon|planet|aurora|shooting|iss|airplane|contrail|waterfall|mountain|stream|culvert|bridge|sports-car|family-car|sports-bike|road-car|wall|window|door|glass|slab|finish|stair|parapet|coping|canopy|balcony|jhula|solar|curtain|drape|lamp|sconce|light|sign|plaque|gate|carport|paver|asphalt|road|kerb|sidewalk|lawn|earth|bush|tree|flower/i;

const tmp = new THREE.Vector3();

function chainName(obj: THREE.Object3D | null): string {
  let cur: THREE.Object3D | null = obj;
  const parts: string[] = [];
  while (cur) {
    if (cur.name) parts.push(cur.name);
    if (cur.userData?.noMerge) parts.push("no-merge");
    cur = cur.parent;
  }
  return parts.join("|");
}

/**
 * Stable sectors used to partition material batches. View-dependent visibility is handled in visibility.ts.
 * Structural architecture (walls, slabs, windows, doors, stairs, roofs, balconies)
 * is ALWAYS tagged "architecture" so nothing structural can ever vanish!
 */
export function classifyCullZone(obj: THREE.Object3D): CullZone {
  if (obj.userData?.cullZone) return obj.userData.cullZone as CullZone;
  const chain = chainName(obj);
  if (obj.userData?.noMerge || chain.includes("no-merge")) return "architecture";
  if (NEVER_CULL_NAMES.test(chain)) return "architecture";

  const mat = (obj as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
  if (mat) {
    const list = Array.isArray(mat) ? mat : [mat];
    if (list.some((m) => m.transparent || (m as THREE.Material & { isShaderMaterial?: boolean }).isShaderMaterial)) return "architecture";
  }

  const mesh = obj as THREE.Mesh;
  if (mesh.isMesh && mesh.geometry) {
    if (!mesh.geometry.boundingSphere) mesh.geometry.computeBoundingSphere();
    const center = mesh.geometry.boundingSphere?.center;
    if (center) tmp.copy(center).applyMatrix4(mesh.matrixWorld);
    else obj.getWorldPosition(tmp);
  } else {
    obj.getWorldPosition(tmp);
  }

  const insideFootprint = tmp.x > hx(0) + 0.08 && tmp.x < hx(40) - 0.08 && tmp.z > hz(0) + 0.08 && tmp.z < hz(44) - 0.08;

  if (tmp.y >= F2 - 0.1) {
    return insideFootprint ? "terrace-detail" : "far-exterior";
  }
  if (tmp.y >= F1 - 0.12 && insideFootprint) {
    if (tmp.z < hz(24) + 0.05) return "first-north";
    if (tmp.x < hx(18) - 0.05) return "first-gaming";
    if (tmp.x > hx(26) + 0.05) return "first-theatre";
    return "architecture"; // stair gallery / front balcony stays visible
  }
  if (tmp.y >= GY - 0.1 && insideFootprint) {
    if (tmp.z < hz(24) + 0.05) return "ground-north";
    if (tmp.x < hx(18) + 0.05) return "ground-living";
    if (tmp.x > hx(26) - 0.05) return "ground-kitchen";
    return "architecture"; // foyer & main entrance visible from outside
  }
  if (tmp.z > 13.8 || tmp.x < -10.5 || tmp.x > 10.5 || tmp.z < -15) {
    return "far-exterior";
  }
  return "architecture";
}
